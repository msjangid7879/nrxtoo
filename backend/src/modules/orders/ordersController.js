import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureProductionTables } from '../production/productionController.js';
import { ensureSkuBomTables } from '../inventory/skuBomController.js';
import { ensureStorefrontCustomerTables } from '../storefront/storefrontCustomerController.js';
import { computeOrderTotals } from '../../utils/orderCalculations.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { emitFmsDomainEvent, findMatchingApprovalRules } from '../fms/fmsAutomationService.js';
import { checkBackdateEditWindow, checkLocationScope, redactCostingAndValuation } from '../../config/modulePermissionsConfig.js';
import { enforceBackdateWindow } from '../../middleware/roleGuard.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let orderTablesExtended = false;

export const ensureExtendedOrderTables = async () => {
  if (orderTablesExtended) return;
  await ensureSkuBomTables();
  await ensureProductionTables();
  await ensureStorefrontCustomerTables();

  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE`);
  await query(`UPDATE production_orders SET tenant_id = shop_id WHERE tenant_id IS NULL AND shop_id IS NOT NULL`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS order_seq INTEGER`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS location_vault VARCHAR(80) DEFAULT 'MAIN_VAULT'`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS currency VARCHAR(16) DEFAULT 'INR'`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(12,4) DEFAULT 1.0000`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS price_type VARCHAR(60) DEFAULT 'Retail'`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS associate_name VARCHAR(150) DEFAULT ''`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS po_no VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS ship_to TEXT DEFAULT ''`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS shipping_method VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS barcode_scan VARCHAR(120) DEFAULT ''`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS terms TEXT DEFAULT ''`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS source_module VARCHAR(40) DEFAULT 'production'`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS catalogue_id VARCHAR(36)`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS source_catalogue_token VARCHAR(80)`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS catalogue_title VARCHAR(200)`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS source_storefront_order_id INTEGER`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS approx_delivery_date DATE`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS total_pcs INTEGER DEFAULT 0`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS total_gross_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS total_net_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()`);

  await query(`CREATE INDEX IF NOT EXISTS idx_prod_orders_catalogue ON production_orders(shop_id, catalogue_id) WHERE catalogue_id IS NOT NULL`);

  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS line_no INTEGER DEFAULT 1`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS design_no VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS loss_pct NUMERIC(6,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS fine_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS comp_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS stone_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS metal_rate NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS metal_amt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS comp_amt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS stone_amt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS setting_amt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS labour_amt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS net_amt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS del_date DATE`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS advance_details JSONB DEFAULT '{}'::jsonb`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS mould_details JSONB DEFAULT '{}'::jsonb`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS plating_size_details JSONB DEFAULT '{}'::jsonb`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS labour_details JSONB DEFAULT '{}'::jsonb`);
  await query(`ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36)`);

  await query(`CREATE INDEX IF NOT EXISTS idx_prod_orders_shop_date ON production_orders (shop_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_prod_order_items_order ON production_order_items (shop_id, order_id, line_no ASC)`);
  await ensureAuditColumnsForTables(['production_orders', 'production_order_items']);

  orderTablesExtended = true;
};

export const computeNextSequentialOrderNo = async (shopId, dbExec = query) => {
  const res = await dbExec(
    `SELECT order_no, order_seq FROM production_orders WHERE shop_id = $1`,
    [shopId]
  );
  let maxSeq = 0;
  const used = new Set();
  for (const row of res.rows || []) {
    if (Number.isFinite(Number(row.order_seq)) && Number(row.order_seq) > maxSeq) {
      maxSeq = Number(row.order_seq);
    }
    const clean = String(row.order_no || '').trim();
    if (clean) used.add(clean.toUpperCase());
    if (/^\d+$/.test(clean)) {
      const n = parseInt(clean, 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  let candidate = maxSeq + 1;
  while (used.has(String(candidate))) {
    candidate += 1;
  }
  return { seq: candidate, orderNo: String(candidate) };
};

const hydrateOrdersWithItems = async (shopId, orderRows = [], canSeeNames = false) => {
  if (!orderRows.length) return [];
  const ids = orderRows.map((o) => o.id);
  const itemsRes = await query(
    `SELECT * FROM production_order_items
     WHERE shop_id = $1 AND order_id = ANY($2::varchar[])
     ORDER BY line_no ASC, created_at ASC`,
    [shopId, ids]
  );
  const byOrder = new Map();
  for (const it of itemsRes.rows || []) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push(it);
  }
  return orderRows.map((ord) => {
    const items = byOrder.get(ord.id) || [];
    const masked = maskClientNameForRole({ ...ord, items }, canSeeNames);
    return masked;
  });
};

export const getOrdersBootstrap = async (req, res) => {
  try {
    await ensureExtendedOrderTables();
    const shopId = req.shopId;
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [seqInfo, customersRes, cartsRes, bomsRes, invRes, ordersRes] = await Promise.all([
      computeNextSequentialOrderNo(shopId),
      query(
        `SELECT client_id AS id, client_code, account_name AS full_name, mobile AS phone, email, billing_city AS city, preference
         FROM shop_accounts
         WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         ORDER BY client_code ASC NULLS LAST, account_name ASC`,
        [shopId]
      ),
      query(
        `SELECT c.customer_id, c.item_id, c.sku_bom_id, c.quantity, c.selected_variant,
                c.catalogue_id, c.source_catalogue_token, c.catalogue_title,
                COALESCE(NULLIF(c.sku, ''), i.sku, b.sku, '') AS sku,
                COALESCE(NULLIF(c.item_name, ''), i.name, b.item_name, b.sku, 'Item') AS name,
                COALESCE(i.category, b.category, 'Jewellery') AS category,
                COALESCE(i.metal_type, b.metal, 'Gold') AS metal_type,
                COALESCE(i.purity, b.fineness, '22K (916)') AS purity,
                COALESCE(i.gross_weight, b.gross_wt, 0) AS gross_weight,
                COALESCE(i.net_weight, b.net_wt, 0) AS net_weight,
                COALESCE(NULLIF(c.unit_price, 0), i.selling_price, b.selling_price, 0) AS selling_price
         FROM storefront_customer_carts c
         LEFT JOIN inventory_items i ON i.id = c.item_id
         LEFT JOIN production_sku_boms b ON b.shop_id = c.shop_id
           AND (b.id = c.sku_bom_id OR b.id = c.item_id OR (COALESCE(c.sku, '') <> '' AND UPPER(TRIM(b.sku)) = UPPER(TRIM(c.sku))))
         WHERE c.shop_id = $1
         ORDER BY c.updated_at DESC`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_sku_boms
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY updated_at DESC`,
        [shopId]
      ),
      query(
        `SELECT id, sku, name, category, metal_type, purity, gross_weight, net_weight, stone_weight,
                selling_price, cost_price, barcode_value, rfid_tag_id, image_url, images
         FROM inventory_items
         WHERE shop_id = $1
         ORDER BY created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_orders
         WHERE shop_id = $1
         ORDER BY created_at DESC`,
        [shopId]
      ),
    ]);

    const cartsByClient = new Map();
    for (const c of cartsRes.rows || []) {
      if (!cartsByClient.has(c.customer_id)) cartsByClient.set(c.customer_id, []);
      cartsByClient.get(c.customer_id).push(c);
    }

    const clients = (customersRes.rows || []).map((c) => {
      const cartItems = cartsByClient.get(c.id) || [];
      return maskClientNameForRole(
        {
          id: c.id,
          client_code: c.client_code || `CL-${1000 + Number(c.id)}`,
          client_name: c.full_name || '',
          full_name: c.full_name || '',
          city: c.city || '',
          preference: c.preference || '',
          phone: canSeeNames ? c.phone || '' : '',
          email: canSeeNames ? c.email || '' : '',
          cart_items: cartItems,
        },
        canSeeNames
      );
    });

    const orders = await hydrateOrdersWithItems(shopId, ordersRes.rows || [], canSeeNames);
    const boms = (bomsRes.rows || []).map((b) => maskClientNameForRole(b, canSeeNames));

    res.json({
      success: true,
      can_view_names: canSeeNames,
      next_order_no: seqInfo.orderNo,
      next_order_seq: seqInfo.seq,
      clients,
      boms,
      inventory_items: invRes.rows || [],
      orders,
    });
  } catch (err) {
    console.error('[getOrdersBootstrap Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load order workspace', error: err.message });
  }
};

export const listOrders = async (req, res) => {
  try {
    await ensureExtendedOrderTables();
    const shopId = req.shopId;
    const canSeeNames = isClientPiiAuthorized(req.user);
    const { client_id, order_type } = req.query || {};

    const where = ['shop_id = $1'];
    const params = [shopId];
    if (client_id) {
      params.push(Number(client_id));
      where.push(`client_id = $${params.length}`);
    }
    if (order_type && order_type !== 'ALL') {
      params.push(String(order_type));
      where.push(`order_type = $${params.length}`);
    }

    const ordRes = await query(
      `SELECT * FROM production_orders WHERE ${where.join(' AND ')} ORDER BY created_at DESC`,
      params
    );
    const orders = (await hydrateOrdersWithItems(shopId, ordRes.rows || [], canSeeNames)).map((ord) =>
      redactCostingAndValuation(ord, req.user)
    );
    res.json({ success: true, can_view_names: canSeeNames, orders });
  } catch (err) {
    console.error('[listOrders Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load orders', error: err.message });
  }
};

export const getOrderById = async (req, res) => {
  try {
    await ensureExtendedOrderTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const ordRes = await query(
      `SELECT * FROM production_orders WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [req.params.id, req.shopId]
    );
    if (ordRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    const [hydrated] = await hydrateOrdersWithItems(req.shopId, ordRes.rows, canSeeNames);
    res.json({ success: true, can_view_names: canSeeNames, order: redactCostingAndValuation(hydrated, req.user) });
  } catch (err) {
    console.error('[getOrderById Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load order details', error: err.message });
  }
};

export const saveJewelleryOrder = async ({ shopId, body = {}, orderId = null, user = {} }) => {
  await ensureExtendedOrderTables();
  const {
    order_no,
    order_date = null,
    del_date = null,
    prod_date = null,
    order_type = 'Client Order',
    client_id = null,
    client_code = '',
    client_name = '',
    location_vault = 'MAIN_VAULT',
    currency = 'INR',
    exchange_rate = 1,
    price_type = 'Retail',
    associate_name = '',
    ref_no = '',
    po_no = '',
    ship_to = '',
    shipping_method = '',
    barcode_scan = '',
    remarks = '',
    terms = '',
    source_module = 'production',
    catalogue_id = null,
    source_catalogue_token = null,
    catalogue_title = null,
    status = 'PENDING',
    items = [],
  } = body || {};

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('Add at least one SKU line item to the order.');
    err.statusCode = 400;
    throw err;
  }

  for (let i = 0; i < items.length; i++) {
    if (!String(items[i]?.sku || '').trim()) {
      const err = new Error(`Row ${i + 1}: SKU is required.`);
      err.statusCode = 400;
      throw err;
    }
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    let resolvedClientId = client_id ? Number(client_id) : null;
    let resolvedClientCode = client_code ? String(client_code).toUpperCase().trim() : '';
    let resolvedClientName = String(client_name || '').trim();

    if (order_type === 'Stock') {
      resolvedClientId = null;
      resolvedClientCode = 'STOCK';
      resolvedClientName = 'Stock';
    } else if (resolvedClientId || resolvedClientCode || resolvedClientName) {
      const custRes = await dbExec(
        `SELECT client_id AS id, client_code, account_name AS full_name
         FROM shop_accounts
         WHERE shop_id = $1
           AND (
             ($2 > 0 AND client_id = $2)
             OR ($3 <> '' AND UPPER(COALESCE(client_code, '')) = UPPER($3))
             OR ($4 <> '' AND LOWER(TRIM(account_name)) = LOWER($4))
           )
         LIMIT 1`,
        [shopId, resolvedClientId || 0, resolvedClientCode, resolvedClientName]
      );
      if (custRes.rowCount > 0) {
        resolvedClientId = custRes.rows[0].id;
        resolvedClientCode = custRes.rows[0].client_code || resolvedClientCode;
        resolvedClientName = custRes.rows[0].full_name || resolvedClientName;
      }
    }

    const computed = computeOrderTotals(items, del_date || null);
    const cleanOrdNoInput = String(order_no || '').trim();
    let finalOrderId = orderId;
    let finalOrderNo = cleanOrdNoInput;
    let finalOrderSeq = null;

    if (finalOrderId) {
      const existRes = await dbExec(
        `SELECT * FROM production_orders WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [finalOrderId, shopId]
      );
      if (existRes.rowCount === 0) {
        const err = new Error('Order not found for this shop.');
        err.statusCode = 404;
        throw err;
      }
      finalOrderNo = cleanOrdNoInput || existRes.rows[0].order_no;
      finalOrderSeq = /^\d+$/.test(finalOrderNo) ? parseInt(finalOrderNo, 10) : existRes.rows[0].order_seq;

      if (cleanOrdNoInput && cleanOrdNoInput.toUpperCase() !== String(existRes.rows[0].order_no || '').toUpperCase()) {
        const dup = await dbExec(
          `SELECT id FROM production_orders WHERE shop_id = $1 AND UPPER(order_no) = UPPER($2) AND id <> $3`,
          [shopId, finalOrderNo, finalOrderId]
        );
        if (dup.rowCount > 0) {
          const err = new Error(`Order No '${finalOrderNo}' already exists in this shop.`);
          err.statusCode = 409;
          throw err;
        }
      }
    } else {
      if (!finalOrderNo) {
        const nextSeq = await computeNextSequentialOrderNo(shopId, dbExec);
        finalOrderNo = nextSeq.orderNo;
        finalOrderSeq = nextSeq.seq;
      } else {
        const dup = await dbExec(
          `SELECT id FROM production_orders WHERE shop_id = $1 AND UPPER(order_no) = UPPER($2)`,
          [shopId, finalOrderNo]
        );
        if (dup.rowCount > 0) {
          const err = new Error(`Order No '${finalOrderNo}' already exists in this shop.`);
          err.statusCode = 409;
          throw err;
        }
        finalOrderSeq = /^\d+$/.test(finalOrderNo) ? parseInt(finalOrderNo, 10) : null;
      }
      finalOrderId = crypto.randomUUID();
    }

    const requestedUpperStatus = String(status || 'PENDING').toUpperCase().trim();
    const isConfirmRequest =
      ['CONFIRMED', 'CONFIRMATION_REQUESTED', 'ORDER_CONFIRMATION_REQUESTED'].includes(requestedUpperStatus) ||
      Boolean(body?.request_confirmation);
    const confirmRulePayload = {
      event_type: 'ORDER_CONFIRMATION_REQUESTED',
      module_key: 'orders',
      category: order_type || 'Client Order',
      origin_type: 'ORDER',
      value_amount: computed.total_amount,
      weight_g: computed.total_gross_wt,
    };
    const matchingConfirmRules = isConfirmRequest
      ? await findMatchingApprovalRules({ shopId, payload: confirmRulePayload, dbExec })
      : [];
    const confirmationPaused = isConfirmRequest && matchingConfirmRules.length > 0;
    const effectiveOrderStatus = confirmationPaused
      ? 'AWAITING_CONFIRMATION'
      : requestedUpperStatus === 'CONFIRMATION_REQUESTED' || requestedUpperStatus === 'ORDER_CONFIRMATION_REQUESTED'
      ? 'CONFIRMED'
      : requestedUpperStatus || 'PENDING';

    const actor = getAuditActor(user);
    let savedOrderRow;
    if (orderId) {
      const upd = await dbExec(
        `UPDATE production_orders
         SET order_no = $1, order_seq = $2, order_date = COALESCE($3, order_date), del_date = $4, prod_date = $5,
             order_type = $6, client_id = $7, client_code = $8, client_name = $9, location_vault = $10,
             currency = $11, exchange_rate = $12, price_type = $13, associate_name = $14,
             ref_no = $15, po_no = $16, ship_to = $17, shipping_method = $18, barcode_scan = $19,
             remarks = $20, terms = $21, approx_delivery_date = $22, status = $23,
             total_pcs = $24, total_gross_wt = $25, total_net_wt = $26, total_amount = $27,
             catalogue_id = COALESCE($32, catalogue_id),
             source_catalogue_token = COALESCE($33, source_catalogue_token),
             catalogue_title = COALESCE($34, catalogue_title),
             updated_by_id = $30, updated_by_name = $31, updated_at = NOW()
         WHERE id = $28 AND shop_id = $29
         RETURNING *`,
        [
          finalOrderNo, finalOrderSeq, order_date || null, del_date || null, prod_date || null,
          order_type, resolvedClientId, resolvedClientCode || null, resolvedClientName, location_vault || 'MAIN_VAULT',
          currency || 'INR', Number(exchange_rate || 1), price_type || 'Retail', associate_name || '',
          ref_no || '', po_no || '', ship_to || '', shipping_method || '', barcode_scan || '',
          remarks || '', terms || '', computed.approx_delivery_date || del_date || null, effectiveOrderStatus,
          computed.total_pcs, computed.total_gross_wt, computed.total_net_wt, computed.total_amount,
          finalOrderId, shopId, actor.id, actor.name,
          catalogue_id || null, source_catalogue_token || null, catalogue_title || null,
        ]
      );
      savedOrderRow = upd.rows[0];
    } else {
      const ins = await dbExec(
        `INSERT INTO production_orders (
           id, shop_id, tenant_id, order_no, order_seq, order_date, del_date, prod_date, order_type,
           client_id, client_code, client_name, location_vault, currency, exchange_rate,
           price_type, associate_name, ref_no, po_no, ship_to, shipping_method, barcode_scan,
           remarks, terms, source_module, catalogue_id, source_catalogue_token, catalogue_title,
           approx_delivery_date, status,
           total_pcs, total_gross_wt, total_net_wt, total_amount, created_by_id, created_by_name
         ) VALUES (
           $1,$2,$2,$3,$4,COALESCE($5, CURRENT_DATE),$6,$7,$8,
           $9,$10,$11,$12,$13,$14,
           $15,$16,$17,$18,$19,$20,$21,
           $22,$23,$24,$25,$26,$27,
           $28,$29,
           $30,$31,$32,$33,$34,$35
         ) RETURNING *`,
        [
          finalOrderId, shopId, finalOrderNo, finalOrderSeq, order_date || null, del_date || null, prod_date || null, order_type,
          resolvedClientId, resolvedClientCode || null, resolvedClientName, location_vault || 'MAIN_VAULT', currency || 'INR', Number(exchange_rate || 1),
          price_type || 'Retail', associate_name || '', ref_no || '', po_no || '', ship_to || '', shipping_method || '', barcode_scan || '',
          remarks || '', terms || '', catalogue_id || source_catalogue_token ? 'catalogue' : String(source_module || 'production'),
          catalogue_id || null, source_catalogue_token || null, catalogue_title || null,
          computed.approx_delivery_date || del_date || null, effectiveOrderStatus,
          computed.total_pcs, computed.total_gross_wt, computed.total_net_wt, computed.total_amount, actor.id, actor.name,
        ]
      );
      savedOrderRow = ins.rows[0];
    }

    // Reconcile line items safely preserving existing assigned_pcs when updating
    const existingItemsRes = await dbExec(
      `SELECT id, assigned_pcs FROM production_order_items WHERE shop_id = $1 AND order_id = $2`,
      [shopId, finalOrderId]
    );
    const existingAssignedMap = new Map((existingItemsRes.rows || []).map((r) => [r.id, Number(r.assigned_pcs || 0)]));
    const retainedIds = new Set();
    const savedItems = [];

    // Resolve npd_request_id for each ordered SKU from BOMs cleanly
    const skuListForNpd = Array.from(
      new Set(computed.items.map((x) => String(x?.sku || '').trim().toUpperCase()).filter(Boolean))
    );
    const bomNpdBySku = new Map();
    if (skuListForNpd.length > 0) {
      const bomNpdRes = await dbExec(
        `SELECT UPPER(TRIM(b.sku)) AS sku_key,
                COALESCE(b.npd_request_id, nr.id) AS resolved_npd_id
         FROM production_sku_boms b
         LEFT JOIN npd_requests nr
           ON nr.tenant_id = COALESCE(b.tenant_id, b.shop_id)
          AND (nr.id = b.npd_request_id OR nr.linked_sku_id = b.id)
         WHERE b.shop_id = $1 AND UPPER(TRIM(b.sku)) = ANY($2::text[])`,
        [shopId, skuListForNpd]
      ).catch(() => ({ rows: [] }));
      for (const row of bomNpdRes.rows || []) {
        if (row.sku_key && row.resolved_npd_id) {
          bomNpdBySku.set(row.sku_key, row.resolved_npd_id);
        }
      }
    }

    for (let idx = 0; idx < computed.items.length; idx++) {
      const it = computed.items[idx];
      const itemNpdRequestId =
        it.npd_request_id ||
        bomNpdBySku.get(String(it.sku || '').trim().toUpperCase()) ||
        null;
      const hasExisting = it.id && existingAssignedMap.has(it.id);
      const itemId = hasExisting ? it.id : crypto.randomUUID();
      const prevAssigned = hasExisting ? existingAssignedMap.get(it.id) : 0;
      if (it.pcs < prevAssigned) {
        const err = new Error(`Row ${idx + 1} (${it.sku}): Qty (${it.pcs}) cannot be less than already assigned Job Card qty (${prevAssigned}).`);
        err.statusCode = 409;
        throw err;
      }

      if (hasExisting) {
        retainedIds.add(itemId);
        const uRes = await dbExec(
          `UPDATE production_order_items
           SET line_no = $1, sku = $2, design_no = $3, item_name = $4, metal = $5, fineness = $6, color = $7, size = $8,
               loss_pct = $9, gross_wt = $10, net_wt = $11, fine_wt = $12, comp_wt = $13, stone_wt = $14,
               pcs = $15, metal_rate = $16, metal_amt = $17, comp_amt = $18, stone_amt = $19, setting_amt = $20,
               labour_amt = $21, net_amt = $22, del_date = $23, order_remarks = $24,
               stone_bom = $25::jsonb, component_bom = $26::jsonb, advance_details = $27::jsonb,
               attachments = $28::jsonb, mould_details = $29::jsonb, plating_size_details = $30::jsonb, labour_details = $31::jsonb,
               npd_request_id = COALESCE($37, npd_request_id),
               updated_by_id = $35, updated_by_name = $36, updated_at = NOW()
           WHERE id = $32 AND shop_id = $33 AND order_id = $34
           RETURNING *`,
          [
            idx + 1, String(it.sku).trim(), String(it.design_no || ''), String(it.item_name || ''), String(it.metal || 'Gold'),
            String(it.fineness || '22K (916)'), String(it.color || 'Yellow'), String(it.size || ''),
            it.loss_pct, it.gross_wt, it.net_wt, it.fine_wt, it.comp_wt, it.stone_wt,
            it.pcs, it.metal_rate, it.metal_amt, it.comp_amt, it.stone_amt, it.setting_amt,
            it.labour_amt, it.net_amt, it.del_date || del_date || null, String(it.order_remarks || ''),
            JSON.stringify(it.stone_bom || []), JSON.stringify(it.component_bom || []),
            JSON.stringify(it.advance_details || {}), JSON.stringify(it.attachments || []),
            JSON.stringify(it.mould_details || {}), JSON.stringify(it.plating_size_details || {}),
            JSON.stringify(it.labour_details || {}),
            itemId, shopId, finalOrderId, actor.id, actor.name, itemNpdRequestId,
          ]
        );
        savedItems.push(uRes.rows[0]);
      } else {
        const iRes = await dbExec(
          `INSERT INTO production_order_items (
             id, shop_id, order_id, line_no, sku, design_no, item_name, metal, fineness, color, size,
             loss_pct, gross_wt, net_wt, fine_wt, comp_wt, stone_wt, pcs, assigned_pcs,
             metal_rate, metal_amt, comp_amt, stone_amt, setting_amt, labour_amt, net_amt,
             del_date, order_remarks, stone_bom, component_bom, advance_details, attachments,
             mould_details, plating_size_details, labour_details, npd_request_id, created_by_id, created_by_name
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
             $12,$13,$14,$15,$16,$17,$18,0,
             $19,$20,$21,$22,$23,$24,$25,
             $26,$27,$28::jsonb,$29::jsonb,$30::jsonb,$31::jsonb,$32::jsonb,$33::jsonb,$34::jsonb,$37,$35,$36
           ) RETURNING *`,
          [
            itemId, shopId, finalOrderId, idx + 1, String(it.sku).trim(), String(it.design_no || ''), String(it.item_name || ''),
            String(it.metal || 'Gold'), String(it.fineness || '22K (916)'), String(it.color || 'Yellow'), String(it.size || ''),
            it.loss_pct, it.gross_wt, it.net_wt, it.fine_wt, it.comp_wt, it.stone_wt, it.pcs,
            it.metal_rate, it.metal_amt, it.comp_amt, it.stone_amt, it.setting_amt, it.labour_amt, it.net_amt,
            it.del_date || del_date || null, String(it.order_remarks || ''),
            JSON.stringify(it.stone_bom || []), JSON.stringify(it.component_bom || []),
            JSON.stringify(it.advance_details || {}), JSON.stringify(it.attachments || []),
            JSON.stringify(it.mould_details || {}), JSON.stringify(it.plating_size_details || {}),
            JSON.stringify(it.labour_details || {}), actor.id, actor.name, itemNpdRequestId,
          ]
        );
        savedItems.push(iRes.rows[0]);
      }
    }

    for (const [oldId, prevAssigned] of existingAssignedMap.entries()) {
      if (!retainedIds.has(oldId)) {
        if (prevAssigned > 0) {
          const err = new Error('Cannot remove an order line that already has Production Job Cards assigned.');
          err.statusCode = 409;
          throw err;
        }
        await dbExec(
          `DELETE FROM production_order_items WHERE id = $1 AND shop_id = $2 AND order_id = $3`,
          [oldId, shopId, finalOrderId]
        );
      }
    }

    await client.query('COMMIT');

    // Auto-complete any Design Pipeline / NPD request linked to an ordered SKU -> DONE
    try {
      const orderedSkus = Array.from(
        new Set(savedItems.map((it) => String(it?.sku || '').trim().toUpperCase()).filter(Boolean))
      );
      if (orderedSkus.length > 0) {
        const linkedDrRes = await query(
          `UPDATE design_requests
           SET linked_order_id = $1,
               linked_order_no = $2,
               lifecycle_status = CASE WHEN current_stage = 'APPROVED' THEN 'DONE' ELSE lifecycle_status END,
               updated_by_id = $3,
               updated_by_name = $4,
               updated_at = NOW()
           WHERE shop_id = $5
             AND UPPER(TRIM(COALESCE(resulting_sku, ''))) = ANY($6::text[])
             AND (linked_order_id IS NULL OR lifecycle_status = 'ORDER_PENDING')
           RETURNING id, current_stage, rework_count, npd_request_id`,
          [finalOrderId, finalOrderNo || null, actor.id, actor.name, shopId, orderedSkus]
        ).catch(() => ({ rowCount: 0, rows: [] }));

        for (const drRow of linkedDrRes.rows || []) {
          if (drRow.npd_request_id) {
            await query(
              `UPDATE npd_requests
               SET linked_order_id = $1, updated_by_id = $2, updated_by_name = $3, updated_at = NOW()
               WHERE id = $4 AND tenant_id = $5`,
              [finalOrderId, actor.id, actor.name, drRow.npd_request_id, shopId]
            ).catch(() => {});
          }
          await query(
            `INSERT INTO design_request_history (
               id, shop_id, request_id, action_type, from_stage, to_stage, rework_cycle, remarks,
               created_by_id, created_by_name, updated_by_id, updated_by_name
             ) VALUES ($1,$2,$3,'ORDER_CREATED',$4,$4,$5,$6,$7,$8,$7,$8)`,
            [
              crypto.randomUUID(),
              shopId,
              drRow.id,
              drRow.current_stage,
              Number(drRow.rework_count || 0),
              `Linked Order #${finalOrderNo} created -> Lifecycle DONE`,
              actor.id,
              actor.name,
            ]
          ).catch(() => {});
        }
      }
    } catch (drHookErr) {
      console.warn('[saveJewelleryOrder design_requests lifecycle sync]:', drHookErr.message);
    }

    const safeClientTag = resolvedClientCode || (order_type === 'Stock' ? 'STOCK' : 'Client');
    const orderDeepLink =
      String(source_module || 'production') === 'clients' ? '/clients?tab=orders' : '/production?tab=orders';

    if (!orderId) {
      await emitFmsDomainEvent({
        shopId,
        eventKey: `order-new-${finalOrderId}`,
        eventType: 'ORDER_CREATED',
        payload: {
          module_key: 'orders',
          entity_type: 'ORDER',
          entity_id: finalOrderId,
          entity_ref: `ORD-${finalOrderNo}`,
          category: order_type || 'Client Order',
          origin_type: 'ORDER',
          value_amount: computed.total_amount,
          weight_g: computed.total_gross_wt,
          title: `New Order #${finalOrderNo} (${safeClientTag})`,
          summary: `${computed.total_pcs} pc(s) • ${Number(computed.total_gross_wt || 0).toFixed(3)}g • ₹${Math.round(computed.total_amount || 0).toLocaleString('en-IN')}`,
          deep_link: orderDeepLink,
        },
        actor: user,
      }).catch(() => {});
    }

    if (isConfirmRequest) {
      await emitFmsDomainEvent({
        shopId,
        eventKey: `order-confirm-${finalOrderId}-${Date.now()}`,
        eventType: 'ORDER_CONFIRMATION_REQUESTED',
        payload: {
          ...confirmRulePayload,
          entity_type: 'ORDER',
          entity_id: finalOrderId,
          entity_ref: `ORD-${finalOrderNo}`,
          title: `Order Confirmation: #${finalOrderNo} (${safeClientTag})`,
          summary: `${computed.total_pcs} pc(s) • ${Number(computed.total_gross_wt || 0).toFixed(3)}g • ₹${Math.round(computed.total_amount || 0).toLocaleString('en-IN')}`,
          deep_link: orderDeepLink,
          pending_action_payload: { target_status: 'CONFIRMED' },
        },
        actor: user,
      }).catch(() => {});
    }

    const canSeeNames = isClientPiiAuthorized(user);
    return {
      order: maskClientNameForRole({ ...savedOrderRow, items: savedItems }, canSeeNames),
      items: savedItems,
      confirmation_paused: confirmationPaused,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
};

export const createOrderEndpoint = async (req, res) => {
  try {
    const result = await saveJewelleryOrder({
      shopId: req.shopId,
      body: req.body || {},
      orderId: null,
      user: req.user,
    });
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    console.error('[createOrderEndpoint Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to create order',
    });
  }
};

export const updateOrderEndpoint = async (req, res) => {
  try {
    await ensureExtendedOrderTables();
    const curOrd = await query(
      `SELECT id, created_at, order_date, location_vault FROM production_orders WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [req.params.id, req.shopId]
    );
    if (curOrd.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    const targetLoc = req.body?.location_vault || curOrd.rows[0].location_vault || 'MAIN_VAULT';
    if (!checkLocationScope({ user: req.user, location: targetLoc })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: Location/Vault '${targetLoc}' is outside your assigned location scope.`,
      });
    }
    if (!enforceBackdateWindow(req.user, curOrd.rows[0].order_date || curOrd.rows[0].created_at, res)) {
      return;
    }
    const result = await saveJewelleryOrder({
      shopId: req.shopId,
      body: req.body || {},
      orderId: req.params.id,
      user: req.user,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[updateOrderEndpoint Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to update order',
    });
  }
};

export const deleteOrderEndpoint = async (req, res) => {
  const client = await getClient();
  try {
    await ensureExtendedOrderTables();
    await client.query('BEGIN');
    const ordRes = await client.query(
      `SELECT id, order_no, created_at, order_date FROM production_orders WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [req.params.id, req.shopId]
    );
    if (ordRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    const bdChk = checkBackdateEditWindow({
      user: req.user,
      recordDate: ordRes.rows[0].order_date || ordRes.rows[0].created_at,
    });
    if (!bdChk.allowed) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_EDIT_WINDOW',
        message: bdChk.reason,
      });
    }

    const jobsRes = await client.query(
      `SELECT id FROM production_jobs WHERE shop_id = $1 AND order_id = $2 LIMIT 1`,
      [req.shopId, req.params.id]
    );
    if (jobsRes.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Order #${ordRes.rows[0].order_no} already has Production Job Cards linked. Remove jobs before deleting.`,
      });
    }

    await client.query(
      `DELETE FROM production_order_items WHERE shop_id = $1 AND order_id = $2`,
      [req.shopId, req.params.id]
    );
    await client.query(
      `DELETE FROM production_orders WHERE shop_id = $1 AND id = $2`,
      [req.shopId, req.params.id]
    );
    await client.query('COMMIT');
    res.json({ success: true, message: `Order #${ordRes.rows[0].order_no} deleted.` });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[deleteOrderEndpoint Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete order', error: err.message });
  } finally {
    client.release();
  }
};
