import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureAccountingTables } from '../accounting/accountingController.js';
import { ensureInventoryOpsTables } from '../inventory/inventoryOpsController.js';
import { ensureCanonicalAccountsSchema } from '../accounts/accountsSchema.js';
import { ensureMastersTables, ensureShopMastersSeeded } from '../masters/mastersController.js';
import { ensureExtendedOrderTables } from '../orders/ordersController.js';
import { emitFmsDomainEvent } from '../fms/fmsAutomationService.js';
import {
  checkLocationScope,
  checkMasterPermission,
  checkTabPermission,
  getEffectiveSecurityControls,
  redactCostingAndValuation,
} from '../../config/modulePermissionsConfig.js';
import { enforceBackdateWindow } from '../../middleware/roleGuard.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import {
  computePurchaseVoucherTotals,
  normalizePurchaseMode,
  PURCHASE_MODE_MAP,
  round2,
  round3,
} from '../../utils/purchaseCalculations.js';
import { resolveHsnCode } from '../../utils/accountingCalculations.js';

let purchaseSchemaReady = false;
let purchaseSchemaPromise = null;

export const ensurePurchaseVoucherTables = async () => {
  if (purchaseSchemaReady) return;
  if (purchaseSchemaPromise) return purchaseSchemaPromise;

  purchaseSchemaPromise = (async () => {
    await ensureInventoryOpsTables();
    await ensureCanonicalAccountsSchema();
    await ensureMastersTables();
    await ensureExtendedOrderTables();
    await ensureAccountingTables();

    await query(`
      CREATE TABLE IF NOT EXISTS purchase_vouchers (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        vr_seq INTEGER NOT NULL DEFAULT 1,
        vr_no VARCHAR(80) NOT NULL,
        vr_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        purchase_mode VARCHAR(20) NOT NULL DEFAULT 'STONE',
        supplier_account_id VARCHAR(36),
        supplier_name VARCHAR(255) NOT NULL,
        vendor_name VARCHAR(255) DEFAULT '',
        party_contact VARCHAR(80) DEFAULT '',
        party_gstin VARCHAR(30) DEFAULT '',
        salesman_name VARCHAR(150) DEFAULT '',
        associate_name VARCHAR(150) DEFAULT '',
        ref_no VARCHAR(100) DEFAULT '',
        ref_date DATE,
        currency VARCHAR(20) DEFAULT 'INR',
        exchange_rate NUMERIC(12,6) DEFAULT 1,
        location_vault VARCHAR(60) DEFAULT 'MAIN_VAULT',
        po_id VARCHAR(36),
        po_no VARCHAR(80) DEFAULT '',
        approval_memo_id VARCHAR(36),
        approval_memo_no VARCHAR(80) DEFAULT '',
        pay_mode VARCHAR(40) DEFAULT 'CREDIT',
        cheque_no VARCHAR(80) DEFAULT '',
        cheque_date DATE,
        bank_name VARCHAR(150) DEFAULT '',
        settlement_mode VARCHAR(20) DEFAULT 'UNPAID',
        paid_amount NUMERIC(14,2) DEFAULT 0,
        gst_percent NUMERIC(5,2) DEFAULT 0,
        supply_type VARCHAR(20) DEFAULT 'INTRA',
        subtotal NUMERIC(14,2) DEFAULT 0,
        accounts_delta NUMERIC(14,2) DEFAULT 0,
        total_amount NUMERIC(14,2) DEFAULT 0,
        base_total_amount NUMERIC(14,2) DEFAULT 0,
        total_pcs NUMERIC(12,3) DEFAULT 0,
        total_weight NUMERIC(14,3) DEFAULT 0,
        total_fine_wt NUMERIC(14,3) DEFAULT 0,
        remarks TEXT DEFAULT '',
        attachments JSONB DEFAULT '[]'::jsonb,
        idempotency_key VARCHAR(120),
        status VARCHAR(30) DEFAULT 'POSTED',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_vouchers_shop_vr ON purchase_vouchers (shop_id, UPPER(vr_no))`
    );
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_vouchers_idemp ON purchase_vouchers (shop_id, idempotency_key) WHERE idempotency_key IS NOT NULL AND idempotency_key <> ''`
    );
    await query(
      `CREATE INDEX IF NOT EXISTS idx_purchase_vouchers_shop_mode ON purchase_vouchers (shop_id, purchase_mode, vr_date DESC)`
    );

    await query(`
      CREATE TABLE IF NOT EXISTS purchase_voucher_items (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        voucher_id VARCHAR(36) NOT NULL REFERENCES purchase_vouchers(id) ON DELETE CASCADE,
        line_no INTEGER NOT NULL DEFAULT 1,
        purchase_mode VARCHAR(20) NOT NULL,
        inventory_item_id VARCHAR(36),
        stock_txn_id VARCHAR(64),
        approval_memo_line_id VARCHAR(36),
        po_item_id VARCHAR(36),
        line_type VARCHAR(20) DEFAULT 'Actual',
        lot_no VARCHAR(80),
        sku VARCHAR(120),
        item_name VARCHAR(255) NOT NULL,
        item_group VARCHAR(120),
        metal_or_stone VARCHAR(120),
        title_purity VARCHAR(80),
        shape VARCHAR(80),
        color VARCHAR(80),
        quality VARCHAR(80),
        origin VARCHAR(120),
        treatment VARCHAR(120),
        size_len VARCHAR(80),
        unit VARCHAR(20) DEFAULT 'pcs',
        location_vault VARCHAR(60) DEFAULT 'MAIN_VAULT',
        pcs NUMERIC(12,3) DEFAULT 0,
        wt_per_pcs NUMERIC(12,4) DEFAULT 0,
        weight NUMERIC(14,3) DEFAULT 0,
        weight_gms NUMERIC(14,3) DEFAULT 0,
        gross_wt NUMERIC(14,3) DEFAULT 0,
        fine_wt NUMERIC(14,3) DEFAULT 0,
        net_ratio_pct NUMERIC(8,3) DEFAULT 100,
        wastage_pct NUMERIC(8,3) DEFAULT 0,
        final_fine_pct NUMERIC(8,3) DEFAULT 100,
        rate_in VARCHAR(20) DEFAULT 'Cts',
        cost_rate NUMERIC(14,2) DEFAULT 0,
        discount_pct NUMERIC(8,3) DEFAULT 0,
        discount_amt NUMERIC(14,2) DEFAULT 0,
        final_rate NUMERIC(14,2) DEFAULT 0,
        cost_amt NUMERIC(14,2) DEFAULT 0,
        margin_pct NUMERIC(8,3) DEFAULT 0,
        mtm_lrate NUMERIC(14,2) DEFAULT 0,
        stock_delta NUMERIC(14,3) DEFAULT 0,
        update_masters BOOLEAN DEFAULT FALSE,
        specs_json JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
    await query(
      `CREATE INDEX IF NOT EXISTS idx_purchase_voucher_items_v ON purchase_voucher_items (shop_id, voucher_id, line_no)`
    );

    await query(`
      CREATE TABLE IF NOT EXISTS purchase_voucher_accounts (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        voucher_id VARCHAR(36) NOT NULL REFERENCES purchase_vouchers(id) ON DELETE CASCADE,
        row_order INTEGER DEFAULT 1,
        dr_cr VARCHAR(4) NOT NULL DEFAULT 'Dr',
        account_id VARCHAR(36),
        ledger_name VARCHAR(255) NOT NULL,
        pct NUMERIC(8,3) DEFAULT 0,
        amount NUMERIC(14,2) DEFAULT 0,
        metal VARCHAR(80) DEFAULT '',
        dr_cr_wt NUMERIC(14,3) DEFAULT 0,
        remarks TEXT DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS purchase_voucher_bills (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        voucher_id VARCHAR(36) NOT NULL REFERENCES purchase_vouchers(id) ON DELETE CASCADE,
        row_order INTEGER DEFAULT 1,
        ref_type VARCHAR(30) NOT NULL DEFAULT 'New Ref',
        ref_no VARCHAR(100) NOT NULL,
        due_days INTEGER DEFAULT 0,
        due_date DATE,
        amount NUMERIC(14,2) DEFAULT 0,
        currency VARCHAR(20) DEFAULT 'INR',
        status VARCHAR(30) DEFAULT 'OPEN',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);

    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS purchase_voucher_id VARCHAR(36)`);
    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS voucher_extra_amount NUMERIC(14,2) DEFAULT 0`);
    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS stock_delta_applied NUMERIC(14,3) DEFAULT 0`);
    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS stock_delta_pcs NUMERIC(12,3) DEFAULT 0`);
    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS stock_delta_cts NUMERIC(12,3) DEFAULT 0`);
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS tool_type VARCHAR(120)`);
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS brand_model VARCHAR(160)`);
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS serial_code VARCHAR(120)`);
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS department_custodian VARCHAR(120)`);
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS metal_color VARCHAR(60)`);
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS stone_group VARCHAR(120)`);
    await query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);
    await query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_status_check`);

    await ensureAuditColumnsForTables([
      'purchase_vouchers',
      'purchase_voucher_items',
      'purchase_voucher_accounts',
      'purchase_voucher_bills',
      'inventory_items',
      'stock_transactions',
    ]);

    purchaseSchemaReady = true;
  })();

  try {
    await purchaseSchemaPromise;
  } finally {
    purchaseSchemaPromise = null;
  }
};

const hasCategoryStockAccess = (user, category, crudAction = 'create') => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const typeKey = String(category || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const hasTypeRestrictions = perms.some((p) => String(p).startsWith('inventory:type:'));
  if (hasTypeRestrictions && !perms.some((p) => String(p).startsWith(`inventory:type:${typeKey}:`))) {
    return false;
  }
  const catTab = user.tab_permissions?.inventory?.tabs?.[category];
  if (catTab && !catTab.read && !catTab.create && !catTab.update && !catTab.delete) {
    return false;
  }
  return (
    checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'PURCHASES', action: crudAction }) ||
    checkTabPermission({ user, moduleKey: 'accounting', tabKey: 'vouchers', action: crudAction })
  );
};

const computeStockStatus = (stock, minStock = 1) => {
  if (stock <= 0) return 'OUT_OF_STOCK';
  if (stock <= minStock) return 'LOW_STOCK';
  return 'IN_STOCK';
};

const nextVoucherSeqAndNo = async (shopId, mode = 'STONE', dbExec = query) => {
  const cleanMode = normalizePurchaseMode(mode);
  const meta = PURCHASE_MODE_MAP.get(cleanMode) || { defaultPrefix: 'PUR' };
  const res = await dbExec(
    `SELECT COALESCE(MAX(vr_seq), 0)::int AS max_seq FROM purchase_vouchers WHERE shop_id = $1`,
    [shopId]
  );
  let seq = Number(res.rows[0]?.max_seq || 0) + 1;
  let candidate = `${meta.defaultPrefix}-${seq}`;
  while (true) {
    const dup = await dbExec(
      `SELECT 1 FROM purchase_vouchers WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2) LIMIT 1`,
      [shopId, candidate]
    );
    if (dup.rowCount === 0) break;
    seq += 1;
    candidate = `${meta.defaultPrefix}-${seq}`;
  }
  return { vr_seq: seq, vr_no: candidate };
};

const sanitizeAttachments = (list) => {
  if (!Array.isArray(list)) return [];
  return list
    .filter((f) => f && (f.stored_key || f.url || f.file_id))
    .slice(0, 12)
    .map((f) => ({
      id: String(f.id || f.file_id || crypto.randomUUID()),
      name: String(f.name || f.original_name || 'Attachment').slice(0, 180),
      stored_key: String(f.stored_key || ''),
      url: String(f.url || f.public_url || ''),
      mime_type: String(f.mime_type || ''),
      size_bytes: Number(f.size_bytes || 0),
    }));
};

const redactVoucherIfRestricted = (voucher, user) => {
  const controls = getEffectiveSecurityControls(user);
  if (!controls.hide_costing && !controls.hide_valuation) return voucher;
  return {
    ...redactCostingAndValuation(voucher, user),
    items: Array.isArray(voucher.items)
      ? voucher.items.map((it) => redactCostingAndValuation(it, user))
      : [],
  };
};

const hydratePurchaseVouchers = async (shopId, voucherRows = []) => {
  if (!voucherRows.length) return [];
  const ids = voucherRows.map((v) => v.id);
  const [itemsRes, accountsRes, billsRes] = await Promise.all([
    query(
      `SELECT * FROM purchase_voucher_items WHERE shop_id = $1 AND voucher_id = ANY($2::varchar[]) ORDER BY line_no ASC`,
      [shopId, ids]
    ),
    query(
      `SELECT * FROM purchase_voucher_accounts WHERE shop_id = $1 AND voucher_id = ANY($2::varchar[]) ORDER BY row_order ASC`,
      [shopId, ids]
    ),
    query(
      `SELECT * FROM purchase_voucher_bills WHERE shop_id = $1 AND voucher_id = ANY($2::varchar[]) ORDER BY row_order ASC`,
      [shopId, ids]
    ),
  ]);

  const itemsByV = new Map();
  for (const r of itemsRes.rows || []) {
    if (!itemsByV.has(r.voucher_id)) itemsByV.set(r.voucher_id, []);
    itemsByV.get(r.voucher_id).push({
      ...r,
      ...(r.specs_json && typeof r.specs_json === 'object' ? r.specs_json : {}),
      stone_sku: r.sku || '',
      metal_code: r.sku || '',
      stone: r.metal_or_stone || '',
      metal: r.metal_or_stone || '',
      tools_name: r.item_name || '',
      stone_group: r.item_group || '',
      tools_group: r.item_group || '',
      title: r.title_purity || '',
      weight_cts: r.weight,
      cost_amt: r.cost_amt,
      final_amt: r.cost_amt,
      location: r.location_vault || 'MAIN_VAULT',
    });
  }

  const accByV = new Map();
  for (const r of accountsRes.rows || []) {
    if (!accByV.has(r.voucher_id)) accByV.set(r.voucher_id, []);
    accByV.get(r.voucher_id).push(r);
  }

  const billByV = new Map();
  for (const r of billsRes.rows || []) {
    if (!billByV.has(r.voucher_id)) billByV.set(r.voucher_id, []);
    billByV.get(r.voucher_id).push(r);
  }

  return voucherRows.map((v) => ({
    ...v,
    items: itemsByV.get(v.id) || [],
    accounts_details: accByV.get(v.id) || [],
    bill_wise_details: billByV.get(v.id) || [],
  }));
};

const upsertMasterValueIfAllowed = async ({ db, shopId, user, moduleKey, masterType, rawVal, actor }) => {
  const clean = String(rawVal || '').trim().replace(/\s+/g, ' ');
  if (!clean) return;
  if (!checkMasterPermission({ user, moduleKey, masterType, action: 'master_create' })) {
    return;
  }
  const existing = await db.query(
    `SELECT id FROM shop_masters
     WHERE shop_id = $1 AND module_key = $2 AND master_type = $3
       AND (UPPER(code) = UPPER($4) OR LOWER(label) = LOWER($4))
     LIMIT 1`,
    [shopId, moduleKey, masterType, clean]
  );
  if (existing.rowCount > 0) return;

  await db.query(
    `INSERT INTO shop_masters (
       id, shop_id, module_key, master_type, code, label, meta, is_active, sort_order, is_system_default,
       created_by, created_by_id, created_by_name
     ) VALUES ($1,$2,$3,$4,$5,$6,'{}'::jsonb,TRUE,100,FALSE,$7,$8,$9)
     ON CONFLICT DO NOTHING`,
    [crypto.randomUUID(), shopId, moduleKey, masterType, clean, clean, actor.name || actor.id, actor.id, actor.name]
  );
};

export const getPurchaseVoucherBootstrap = async (req, res) => {
  try {
    await ensurePurchaseVoucherTables();
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [
      stoneSeq,
      metalSeq,
      toolsSeq,
      shopRes,
      accountsRes,
      usersRes,
      invRes,
      ordersRes,
      pendingAppRes,
      vouchersRes,
    ] = await Promise.all([
      nextVoucherSeqAndNo(shopId, 'STONE'),
      nextVoucherSeqAndNo(shopId, 'METAL'),
      nextVoucherSeqAndNo(shopId, 'TOOLS'),
      query(`SELECT id, name, currency, currency_symbol, gstin, state_code FROM shops WHERE id = $1 LIMIT 1`, [shopId]),
      query(
        `SELECT id, account_code, account_name, account_group, account_type, client_id, client_code,
                mobile, gstin, currency, credit_days, location, opening_amount, opening_drcr
         FROM shop_accounts
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY
           CASE WHEN UPPER(account_type) IN ('VENDOR','REFINERY','KARIGAR') THEN 0 ELSE 1 END,
           account_name ASC`,
        [shopId]
      ),
      query(
        `SELECT id, user_id, full_name, designation, role FROM users WHERE shop_id = $1 AND is_active = TRUE ORDER BY full_name ASC`,
        [shopId]
      ),
      query(
        `SELECT id, sku, name, category, description, unit, vault_location, current_stock, minimum_stock,
                cost_price, selling_price, metal_type, purity, metal_color, gross_weight, net_weight,
                stone_type, stone_group, shape_cut, color, clarity, carat_weight, treatment_origin,
                lot_code, is_parcel, pcs_balance, carat_balance, avg_rate_per_ct,
                tool_type, brand_model, serial_code, department_custodian, hsn_code
         FROM inventory_items
         WHERE shop_id = $1 AND category IN ('Stones', 'Metals & Components', 'Tools & Equipment')
         ORDER BY updated_at DESC NULLS LAST, name ASC`,
        [shopId]
      ),
      query(
        `SELECT id, order_no, order_date, del_date, order_type, client_id, client_code, client_name,
                po_no, location_vault, currency, exchange_rate, associate_name, remarks, status, total_amount
         FROM production_orders
         WHERE shop_id = $1 AND UPPER(COALESCE(status,'')) NOT IN ('CANCELLED','CLOSED')
         ORDER BY created_at DESC LIMIT 50`,
        [shopId]
      ),
      query(
        `SELECT ami.*, m.memo_no, m.memo_date, m.party_name AS memo_party_name, m.party_contact AS memo_party_contact, m.party_gstin AS memo_party_gstin
         FROM approval_memo_items ami
         JOIN approval_memos m ON m.id = ami.memo_id AND m.shop_id = ami.shop_id
         WHERE ami.shop_id = $1 AND ami.direction = 'INWARD'
           AND (ami.qty - ami.converted_qty - ami.returned_qty) > 0.0001
         ORDER BY m.memo_date DESC, ami.created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT * FROM purchase_vouchers WHERE shop_id = $1 ORDER BY vr_date DESC, created_at DESC LIMIT 100`,
        [shopId]
      ),
    ]);

    const accounts = (accountsRes.rows || [])
      .filter((a) => checkLocationScope({ user: req.user, location: a.location || 'MAIN_VAULT' }))
      .map((a) => {
        if (String(a.account_type || '').toUpperCase() === 'CLIENT' && !canSeeNames) {
          return {
            ...a,
            account_name: a.client_code || a.account_code,
            mobile: '',
            gstin: '',
          };
        }
        return a;
      });

    const items = (invRes.rows || [])
      .filter((it) => checkLocationScope({ user: req.user, location: it.vault_location || 'MAIN_VAULT' }))
      .map((it) => redactCostingAndValuation(it, req.user));

    const orderIds = (ordersRes.rows || []).map((o) => o.id);
    let orderItemsByOrder = new Map();
    if (orderIds.length > 0) {
      const oiRes = await query(
        `SELECT * FROM production_order_items WHERE shop_id = $1 AND order_id = ANY($2::varchar[]) ORDER BY line_no ASC`,
        [shopId, orderIds]
      );
      for (const r of oiRes.rows || []) {
        if (!orderItemsByOrder.has(r.order_id)) orderItemsByOrder.set(r.order_id, []);
        orderItemsByOrder.get(r.order_id).push(r);
      }
    }

    const pos = (ordersRes.rows || []).map((o) =>
      maskClientNameForRole({ ...o, items: orderItemsByOrder.get(o.id) || [] }, canSeeNames)
    );

    const hydratedVouchers = (await hydratePurchaseVouchers(shopId, vouchersRes.rows || [])).map((v) =>
      redactVoucherIfRestricted(v, req.user)
    );

    res.json({
      success: true,
      shop: shopRes.rows[0] || {},
      next_vr_nos: {
        STONE: stoneSeq.vr_no,
        METAL: metalSeq.vr_no,
        TOOLS: toolsSeq.vr_no,
      },
      accounts,
      staff: usersRes.rows || [],
      items,
      pos,
      pending_approvals: (pendingAppRes.rows || []).map((r) => ({
        ...r,
        pending_qty: round3(Math.max(0, Number(r.qty || 0) - Number(r.converted_qty || 0) - Number(r.returned_qty || 0))),
      })),
      vouchers: hydratedVouchers,
    });
  } catch (err) {
    console.error('[getPurchaseVoucherBootstrap Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load purchase voucher workspace', error: err.message });
  }
};

export const listPurchaseVouchers = async (req, res) => {
  try {
    await ensurePurchaseVoucherTables();
    const { mode } = req.query || {};
    const params = [req.shopId];
    let sql = `SELECT * FROM purchase_vouchers WHERE shop_id = $1`;
    if (mode && ['STONE', 'METAL', 'TOOLS'].includes(String(mode).toUpperCase())) {
      params.push(String(mode).toUpperCase());
      sql += ` AND purchase_mode = $2`;
    }
    sql += ` ORDER BY vr_date DESC, created_at DESC LIMIT 120`;
    const vRes = await query(sql, params);
    const hydrated = (await hydratePurchaseVouchers(req.shopId, vRes.rows || []))
      .filter((v) => checkLocationScope({ user: req.user, location: v.location_vault || 'MAIN_VAULT' }))
      .map((v) => redactVoucherIfRestricted(v, req.user));
    res.json({ success: true, vouchers: hydrated });
  } catch (err) {
    console.error('[listPurchaseVouchers Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to list purchase vouchers', error: err.message });
  }
};

export const getPurchaseVoucherById = async (req, res) => {
  try {
    await ensurePurchaseVoucherTables();
    const { id } = req.params;
    const vRes = await query(`SELECT * FROM purchase_vouchers WHERE id = $1 AND shop_id = $2 LIMIT 1`, [
      id,
      req.shopId,
    ]);
    if (vRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Purchase voucher not found.' });
    }
    if (!checkLocationScope({ user: req.user, location: vRes.rows[0].location_vault || 'MAIN_VAULT' })) {
      return res.status(403).json({ success: false, code: 'FORBIDDEN_LOCATION_SCOPE', message: 'Location scope restricted.' });
    }
    const [voucher] = await hydratePurchaseVouchers(req.shopId, vRes.rows);
    res.json({ success: true, voucher: redactVoucherIfRestricted(voucher, req.user) });
  } catch (err) {
    console.error('[getPurchaseVoucherById Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load purchase voucher', error: err.message });
  }
};

const reverseExistingVoucherEffects = async ({ client, shopId, voucherRow, actor }) => {
  const prevItemsRes = await client.query(
    `SELECT * FROM purchase_voucher_items WHERE shop_id = $1 AND voucher_id = $2 FOR UPDATE`,
    [shopId, voucherRow.id]
  );

  for (const prev of prevItemsRes.rows || []) {
    if (prev.line_type === 'Approval' || !prev.inventory_item_id || Number(prev.stock_delta || 0) <= 0) {
      continue;
    }

    const invRes = await client.query(
      `SELECT id, sku, name, current_stock, minimum_stock, pcs_balance, carat_balance, vault_location
       FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [prev.inventory_item_id, shopId]
    );
    if (invRes.rowCount > 0) {
      const inv = invRes.rows[0];
      if (!checkLocationScope({ user: actor.rawUser, location: inv.vault_location || 'MAIN_VAULT' })) {
        const err = new Error(`Forbidden: Missing write scope for vault '${inv.vault_location || 'MAIN_VAULT'}'.`);
        err.statusCode = 403;
        throw err;
      }
      const curStock = round3(inv.current_stock || 0);
      const delta = round3(prev.stock_delta || 0);
      if (curStock + 0.0001 < delta) {
        const err = new Error(
          `Cannot modify or delete ${voucherRow.vr_no}: stock (${delta} ${prev.unit}) from '${inv.name || inv.sku}' has already been sold, issued, or transferred (remaining: ${curStock}).`
        );
        err.statusCode = 409;
        err.code = 'PURCHASE_STOCK_CONSUMED';
        throw err;
      }
      const nextStock = Math.max(0, round3(curStock - delta));
      const nextPcs = Math.max(0, round3(Number(inv.pcs_balance || 0) - Number(prev.pcs || 0)));
      const nextCts = Math.max(
        0,
        round3(Number(inv.carat_balance || 0) - (prev.purchase_mode === 'STONE' ? Number(prev.weight || 0) : 0))
      );
      await client.query(
        `UPDATE inventory_items
         SET current_stock = $1,
             pcs_balance = $2,
             carat_balance = $3,
             status = $4,
             updated_by_id = $7,
             updated_by_name = $8,
             updated_at = NOW()
         WHERE id = $5 AND shop_id = $6`,
        [
          nextStock,
          nextPcs,
          nextCts,
          computeStockStatus(nextStock, Number(inv.minimum_stock || 1)),
          inv.id,
          shopId,
          actor.id,
          actor.name,
        ]
      );
    }

    if (prev.approval_memo_line_id) {
      const appLineRes = await client.query(
        `SELECT id, memo_id, converted_qty, qty, returned_qty FROM approval_memo_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [prev.approval_memo_line_id, shopId]
      );
      if (appLineRes.rowCount > 0) {
        const al = appLineRes.rows[0];
        const nextConv = Math.max(0, round3(Number(al.converted_qty || 0) - Number(prev.stock_delta || 0)));
        const nextStatus =
          nextConv <= 0.0001 && Number(al.returned_qty || 0) <= 0.0001
            ? 'PENDING_APPROVAL'
            : Number(al.qty || 0) - nextConv - Number(al.returned_qty || 0) <= 0.0001
            ? 'CONVERTED'
            : 'PARTIAL';
        await client.query(
          `UPDATE approval_memo_items
           SET converted_qty = $1, status = $2, converted_voucher_no = NULL, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [nextConv, nextStatus, al.id, shopId, actor.id, actor.name]
        );
      }
    }
  }

  await client.query(`DELETE FROM stock_transactions WHERE shop_id = $1 AND purchase_voucher_id = $2`, [
    shopId,
    voucherRow.id,
  ]);
  await client.query(`DELETE FROM purchase_voucher_items WHERE shop_id = $1 AND voucher_id = $2`, [
    shopId,
    voucherRow.id,
  ]);
  await client.query(`DELETE FROM purchase_voucher_accounts WHERE shop_id = $1 AND voucher_id = $2`, [
    shopId,
    voucherRow.id,
  ]);
  await client.query(`DELETE FROM purchase_voucher_bills WHERE shop_id = $1 AND voucher_id = $2`, [
    shopId,
    voucherRow.id,
  ]);
};

export const savePurchaseVoucher = async (req, res) => {
  const client = await getClient();
  try {
    await ensurePurchaseVoucherTables();
    const shopId = req.shopId;
    const isEdit = Boolean(req.params?.id);
    const body = req.body || {};
    const purchaseMode = normalizePurchaseMode(body.purchase_mode);
    const modeMeta = PURCHASE_MODE_MAP.get(purchaseMode);

    if (!hasCategoryStockAccess(req.user, modeMeta.category, isEdit ? 'update' : 'create')) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Missing stock/purchase permission for '${modeMeta.category}'.`,
      });
    }

    const headerVault = String(body.location_vault || 'MAIN_VAULT').trim() || 'MAIN_VAULT';
    if (!checkLocationScope({ user: req.user, location: headerVault })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Forbidden: Missing write access for vault '${headerVault}'.`,
      });
    }

    const vrDateStr = body.vr_date || new Date().toISOString();
    if (!enforceBackdateWindow(req.user, vrDateStr, res)) return;

    const rawRows = Array.isArray(body.items || body.rows) ? body.items || body.rows : [];
    if (rawRows.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one item line to save this purchase voucher.' });
    }

    const idempotencyKey = String(body.idempotency_key || '').trim();
    if (!isEdit && idempotencyKey) {
      const existingIdemp = await query(
        `SELECT * FROM purchase_vouchers WHERE shop_id = $1 AND idempotency_key = $2 LIMIT 1`,
        [shopId, idempotencyKey]
      );
      if (existingIdemp.rowCount > 0) {
        const [hydrated] = await hydratePurchaseVouchers(shopId, existingIdemp.rows);
        return res.json({
          success: true,
          idempotent: true,
          message: `Voucher ${hydrated.vr_no} already posted.`,
          voucher: redactVoucherIfRestricted(hydrated, req.user),
        });
      }
    }

    const calc = computePurchaseVoucherTotals({
      purchase_mode: purchaseMode,
      rows: rawRows,
      accounts_details: body.accounts_details || [],
      bill_wise_details: body.bill_wise_details || [],
      exchange_rate: body.exchange_rate || 1,
    });

    for (let i = 0; i < calc.rows.length; i += 1) {
      const r = calc.rows[i];
      if (!r.item_name && !r.stone && !r.metal && !r.tools_name) {
        return res.status(400).json({ success: false, message: `Row ${i + 1}: Item / Stone / Metal / Tool name is required.` });
      }
      if (Number(r.stock_delta || 0) <= 0) {
        return res.status(400).json({ success: false, message: `Row ${i + 1}: Enter positive Pcs or Weight.` });
      }
    }

    if (calc.bill_wise_details.length > 0 && calc.bill_wise_total > 0) {
      const diff = Math.abs(calc.bill_wise_total - calc.total_amount);
      if (diff > 1) {
        return res.status(400).json({
          success: false,
          message: `Bill-wise allocations total (${calc.bill_wise_total}) must match Net Voucher Total (${calc.total_amount}).`,
        });
      }
    }

    const actor = getAuditActor(req);
    const actorCtx = { ...actor, rawUser: req.user };
    const cleanAttachments = sanitizeAttachments(body.attachments);

    await client.query('BEGIN');

    let existingVoucher = null;
    if (isEdit) {
      const vRes = await client.query(
        `SELECT * FROM purchase_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [req.params.id, shopId]
      );
      if (vRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Purchase voucher not found.' });
      }
      existingVoucher = vRes.rows[0];
      if (!enforceBackdateWindow(req.user, existingVoucher.vr_date || existingVoucher.created_at, res)) {
        await client.query('ROLLBACK');
        return;
      }
      if (!checkLocationScope({ user: req.user, location: existingVoucher.location_vault || 'MAIN_VAULT' })) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_LOCATION_SCOPE',
          message: `Forbidden: Missing access for vault '${existingVoucher.location_vault}'.`,
        });
      }
    }

    // Resolve supplier strictly from this shop's Account Master when supplier_account_id is given
    let supplierAccountId = body.supplier_account_id || null;
    let supplierName = String(body.supplier_name || '').trim();
    let partyContact = String(body.party_contact || '').trim();
    let partyGstin = String(body.party_gstin || '').trim();

    if (supplierAccountId) {
      const accRes = await client.query(
        `SELECT id, account_name, mobile, gstin FROM shop_accounts WHERE id = $1 AND shop_id = $2 LIMIT 1`,
        [supplierAccountId, shopId]
      );
      if (accRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Selected Supplier account not found in this shop.' });
      }
      supplierName = supplierName || accRes.rows[0].account_name;
      partyContact = partyContact || accRes.rows[0].mobile || '';
      partyGstin = partyGstin || accRes.rows[0].gstin || '';
    }
    if (!supplierName) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Supplier name or Account Master selection is required.' });
    }

    const seqInfo = await nextVoucherSeqAndNo(shopId, purchaseMode, (t, p) => client.query(t, p));
    const finalVrNo = String(body.vr_no || '').trim().toUpperCase() || (existingVoucher?.vr_no || seqInfo.vr_no);
    const finalVrSeq = existingVoucher?.vr_seq || seqInfo.vr_seq;

    const dupVr = await client.query(
      `SELECT id FROM purchase_vouchers WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2) ${isEdit ? 'AND id <> $3' : ''} LIMIT 1`,
      isEdit ? [shopId, finalVrNo, existingVoucher.id] : [shopId, finalVrNo]
    );
    if (dupVr.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: `Purchase Vr No '${finalVrNo}' already exists in this shop.` });
    }

    if (isEdit && existingVoucher.vr_no !== finalVrNo) {
      const payLock = await client.query(
        `SELECT 1 FROM accounting_voucher_payments WHERE shop_id = $1 AND voucher_ref = $2 LIMIT 1`,
        [shopId, existingVoucher.vr_no]
      );
      if (payLock.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          code: 'PURCHASE_LOCKED',
          message: `Cannot rename Vr No '${existingVoucher.vr_no}': payment receipt(s) exist in Accounting.`,
        });
      }
    }

    if (isEdit) {
      await reverseExistingVoucherEffects({
        client,
        shopId,
        voucherRow: existingVoucher,
        actor: actorCtx,
      });
    }

    const voucherId = isEdit ? existingVoucher.id : crypto.randomUUID();
    const gstPercent =
      body.gst_percent !== undefined && body.gst_percent !== ''
        ? Math.max(0, Number(body.gst_percent))
        : calc.inferred_gst_percent > 0
        ? calc.inferred_gst_percent
        : 0;
    const supplyType = String(body.supply_type || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA';
    const settlementMode = ['FULL', 'PARTIAL', 'UNPAID'].includes(String(body.settlement_mode || 'UNPAID').toUpperCase())
      ? String(body.settlement_mode || 'UNPAID').toUpperCase()
      : 'UNPAID';
    const payMode = String(body.pay_mode || (settlementMode === 'UNPAID' ? 'CREDIT' : 'BANK_TRANSFER')).trim() || 'CREDIT';
    const resolvedPaid =
      settlementMode === 'FULL'
        ? calc.total_amount
        : settlementMode === 'UNPAID'
        ? 0
        : Math.max(0, Math.min(calc.total_amount, Number(body.paid_amount || 0)));

    // Header Non-Tax extra adjustments from Bottom Accounts Details
    // (When GST is encoded as Accounts % rows, calc.inferred_gst_percent handles tax; remaining delta becomes voucher_extra_amount)
    const gstFromAccountsAmt = round2((calc.subtotal * calc.inferred_gst_percent) / 100);
    const nonTaxAccountsDelta = round2(calc.accounts_delta - gstFromAccountsAmt);

    if (isEdit) {
      await client.query(
        `UPDATE purchase_vouchers
         SET vr_no = $1, vr_date = $2::timestamptz, purchase_mode = $3,
             supplier_account_id = $4, supplier_name = $5, vendor_name = $6,
             party_contact = $7, party_gstin = $8, salesman_name = $9, associate_name = $10,
             ref_no = $11, ref_date = $12, currency = $13, exchange_rate = $14, location_vault = $15,
             po_id = $16, po_no = $17, approval_memo_id = $18, approval_memo_no = $19,
             pay_mode = $20, cheque_no = $21, cheque_date = $22, bank_name = $23,
             settlement_mode = $24, paid_amount = $25, gst_percent = $26, supply_type = $27,
             subtotal = $28, accounts_delta = $29, total_amount = $30, base_total_amount = $31,
             total_pcs = $32, total_weight = $33, total_fine_wt = $34,
             remarks = $35, attachments = $36::jsonb, updated_by_id = $39, updated_by_name = $40, updated_at = NOW()
         WHERE id = $37 AND shop_id = $38`,
        [
          finalVrNo,
          vrDateStr,
          purchaseMode,
          supplierAccountId,
          supplierName,
          String(body.vendor_name || '').trim(),
          partyContact,
          partyGstin,
          String(body.salesman_name || '').trim(),
          String(body.associate_name || actor.name || '').trim(),
          String(body.ref_no || '').trim(),
          body.ref_date || null,
          String(body.currency || 'INR').trim() || 'INR',
          Number(body.exchange_rate || 1),
          headerVault,
          body.po_id || null,
          String(body.po_no || '').trim(),
          body.approval_memo_id || null,
          String(body.approval_memo_no || '').trim(),
          payMode,
          String(body.cheque_no || '').trim(),
          body.cheque_date || null,
          String(body.bank_name || '').trim(),
          settlementMode,
          resolvedPaid,
          gstPercent,
          supplyType,
          calc.subtotal,
          calc.accounts_delta,
          calc.total_amount,
          calc.base_total_amount,
          calc.total_pcs,
          calc.total_weight,
          calc.total_fine_wt,
          String(body.remarks || '').trim(),
          JSON.stringify(cleanAttachments),
          voucherId,
          shopId,
          actor.id,
          actor.name,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO purchase_vouchers (
           id, shop_id, vr_seq, vr_no, vr_date, purchase_mode,
           supplier_account_id, supplier_name, vendor_name, party_contact, party_gstin,
           salesman_name, associate_name, ref_no, ref_date, currency, exchange_rate, location_vault,
           po_id, po_no, approval_memo_id, approval_memo_no, pay_mode, cheque_no, cheque_date, bank_name,
           settlement_mode, paid_amount, gst_percent, supply_type,
           subtotal, accounts_delta, total_amount, base_total_amount,
           total_pcs, total_weight, total_fine_wt, remarks, attachments, idempotency_key,
           created_by_id, created_by_name
         ) VALUES (
           $1,$2,$3,$4,$5::timestamptz,$6,
           $7,$8,$9,$10,$11,
           $12,$13,$14,$15,$16,$17,$18,
           $19,$20,$21,$22,$23,$24,$25,$26,
           $27,$28,$29,$30,
           $31,$32,$33,$34,
           $35,$36,$37,$38,$39::jsonb,$40,
           $41,$42
         )`,
        [
          voucherId,
          shopId,
          finalVrSeq,
          finalVrNo,
          vrDateStr,
          purchaseMode,
          supplierAccountId,
          supplierName,
          String(body.vendor_name || '').trim(),
          partyContact,
          partyGstin,
          String(body.salesman_name || '').trim(),
          String(body.associate_name || actor.name || '').trim(),
          String(body.ref_no || '').trim(),
          body.ref_date || null,
          String(body.currency || 'INR').trim() || 'INR',
          Number(body.exchange_rate || 1),
          headerVault,
          body.po_id || null,
          String(body.po_no || '').trim(),
          body.approval_memo_id || null,
          String(body.approval_memo_no || '').trim(),
          payMode,
          String(body.cheque_no || '').trim(),
          body.cheque_date || null,
          String(body.bank_name || '').trim(),
          settlementMode,
          resolvedPaid,
          gstPercent,
          supplyType,
          calc.subtotal,
          calc.accounts_delta,
          calc.total_amount,
          calc.base_total_amount,
          calc.total_pcs,
          calc.total_weight,
          calc.total_fine_wt,
          String(body.remarks || '').trim(),
          JSON.stringify(cleanAttachments),
          idempotencyKey || null,
          actor.id,
          actor.name,
        ]
      );
    }

    const billableCount = Math.max(1, calc.rows.filter((r) => r.line_type !== 'Approval').length);
    const createdItemIds = [];

    for (let idx = 0; idx < calc.rows.length; idx += 1) {
      const r = calc.rows[idx];
      const lineVault = String(r.location || headerVault || 'MAIN_VAULT').trim() || 'MAIN_VAULT';
      if (!checkLocationScope({ user: req.user, location: lineVault })) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_LOCATION_SCOPE',
          message: `Forbidden: Line ${idx + 1} targets vault '${lineVault}' outside your scope.`,
        });
      }

      if (purchaseMode === 'STONE' && r.update_masters) {
        await upsertMasterValueIfAllowed({ db: client, shopId, user: req.user, moduleKey: 'inventory', masterType: 'stone_type', rawVal: r.stone, actor });
        await upsertMasterValueIfAllowed({ db: client, shopId, user: req.user, moduleKey: 'inventory', masterType: 'stone_group', rawVal: r.stone_group, actor });
        await upsertMasterValueIfAllowed({ db: client, shopId, user: req.user, moduleKey: 'inventory', masterType: 'stone_shape', rawVal: r.shape, actor });
        await upsertMasterValueIfAllowed({ db: client, shopId, user: req.user, moduleKey: 'inventory', masterType: 'stone_color', rawVal: r.color, actor });
        await upsertMasterValueIfAllowed({ db: client, shopId, user: req.user, moduleKey: 'inventory', masterType: 'stone_clarity', rawVal: r.quality, actor });
        await upsertMasterValueIfAllowed({ db: client, shopId, user: req.user, moduleKey: 'inventory', masterType: 'stone_treatment', rawVal: r.treatment, actor });
      }

      let invId = r.inventory_item_id || null;
      let stockTxnId = null;
      const isActualLine = r.line_type !== 'Approval';

      if (isActualLine) {
        if (r.approval_memo_line_id) {
          const alRes = await client.query(
            `SELECT * FROM approval_memo_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
            [r.approval_memo_line_id, shopId]
          );
          if (alRes.rowCount === 0 || alRes.rows[0].direction !== 'INWARD') {
            await client.query('ROLLBACK');
            return res.status(400).json({ success: false, message: `Row ${idx + 1}: Linked Approval In item not found.` });
          }
          const al = alRes.rows[0];
          const pending = round3(Math.max(0, Number(al.qty || 0) - Number(al.converted_qty || 0) - Number(al.returned_qty || 0)));
          if (r.stock_delta > pending + 0.0001) {
            await client.query('ROLLBACK');
            return res.status(409).json({
              success: false,
              message: `Row ${idx + 1}: Cannot purchase ${r.stock_delta} against Approval In; pending is ${pending}.`,
            });
          }
          const nextConv = round3(Number(al.converted_qty || 0) + r.stock_delta);
          const nextRem = round3(Math.max(0, Number(al.qty || 0) - nextConv - Number(al.returned_qty || 0)));
          await client.query(
            `UPDATE approval_memo_items
             SET converted_qty = $1, status = $2, converted_voucher_no = $3, updated_by_id = $6, updated_by_name = $7, updated_at = NOW()
             WHERE id = $4 AND shop_id = $5`,
            [nextConv, nextRem <= 0.0001 ? 'CONVERTED' : 'PARTIAL', finalVrNo, al.id, shopId, actor.id, actor.name]
          );
          if (!invId && al.inventory_item_id) invId = al.inventory_item_id;
        }

        const candidateSku = String(r.sku || r.stone_sku || r.metal_code || r.lot_no || '').toUpperCase().trim();
        if (!invId && candidateSku) {
          const skuMatch = await client.query(
            `SELECT id FROM inventory_items WHERE shop_id = $1 AND UPPER(sku) = UPPER($2) LIMIT 1`,
            [shopId, candidateSku]
          );
          if (skuMatch.rowCount > 0) invId = skuMatch.rows[0].id;
        }

        const stockQty = round3(r.stock_delta);
        const unitCost = round2(r.final_rate || r.cost_rate || 0);

        if (invId) {
          const invLock = await client.query(
            `SELECT * FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
            [invId, shopId]
          );
          if (invLock.rowCount > 0) {
            const cur = invLock.rows[0];
            const nextStock = round3(Number(cur.current_stock || 0) + stockQty);
            const nextPcs = round3(Number(cur.pcs_balance || 0) + Number(r.pcs || 0));
            const nextCts = round3(Number(cur.carat_balance || 0) + (purchaseMode === 'STONE' ? Number(r.weight_cts || 0) : 0));
            await client.query(
              `UPDATE inventory_items
               SET current_stock = $1,
                   pcs_balance = $2,
                   carat_balance = $3,
                   status = $4,
                   cost_price = $5,
                   lot_code = COALESCE(NULLIF($6, ''), lot_code),
                   vault_location = $7,
                   origin_type = 'PURCHASE',
                   origin_ref = $8,
                   updated_by_id = $11,
                   updated_by_name = $12,
                   updated_at = NOW()
               WHERE id = $9 AND shop_id = $10`,
              [
                nextStock,
                nextPcs,
                nextCts,
                computeStockStatus(nextStock, Number(cur.minimum_stock || 1)),
                unitCost,
                r.lot_no || candidateSku,
                lineVault,
                finalVrNo,
                invId,
                shopId,
                actor.id,
                actor.name,
              ]
            );
          } else {
            invId = null;
          }
        }

        if (!invId) {
          invId = `item-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`;
          const baseSku =
            candidateSku ||
            `${modeMeta.defaultPrefix}-${Date.now().toString().slice(-5)}-${idx + 1}`;
          let finalSku = baseSku;
          const dupSku = await client.query(`SELECT 1 FROM inventory_items WHERE shop_id = $1 AND UPPER(sku) = UPPER($2)`, [
            shopId,
            finalSku,
          ]);
          if (dupSku.rowCount > 0) {
            finalSku = `${baseSku}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          }

          const sellingEst =
            purchaseMode === 'METAL' && Number(r.margin_pct || 0) > 0
              ? round2(unitCost * (1 + Number(r.margin_pct) / 100))
              : round2(unitCost * 1.25);

          await client.query(
            `INSERT INTO inventory_items (
               id, shop_id, sku, name, category, description,
               cost_price, selling_price, current_stock, minimum_stock, unit, status,
               metal_type, purity, metal_color, gross_weight, net_weight,
               stone_type, stone_group, shape_cut, color, clarity, carat_weight, treatment_origin,
               tool_type, serial_code,
               vault_location, lot_code, is_parcel, pcs_balance, carat_balance, avg_rate_per_ct,
               origin_type, origin_ref, hsn_code, created_by_id, created_by_name
             ) VALUES (
               $1,$2,$3,$4,$5,$6,
               $7,$8,$9,1,$10,$11,
               $12,$13,$14,$15,$16,
               $17,$18,$19,$20,$21,$22,$23,
               $24,$25,
               $26,$27,$28,$29,$30,$31,
               'PURCHASE',$32,$33,$34,$35
             )`,
            [
              invId,
              shopId,
              finalSku,
              r.item_name || finalSku,
              modeMeta.category,
              r.remark || `Purchased via ${finalVrNo}`,
              unitCost,
              sellingEst,
              stockQty,
              r.stock_unit || r.unit || 'pcs',
              computeStockStatus(stockQty, 1),
              purchaseMode === 'METAL' ? r.metal : null,
              purchaseMode === 'METAL' ? r.title : null,
              purchaseMode === 'METAL' ? r.metal_color : null,
              purchaseMode === 'METAL' ? r.weight : purchaseMode === 'STONE' ? r.gross_wt : null,
              purchaseMode === 'METAL' ? r.fine_wt : purchaseMode === 'STONE' ? r.weight_gms : null,
              purchaseMode === 'STONE' ? r.stone : null,
              purchaseMode === 'STONE' ? r.stone_group : null,
              purchaseMode === 'STONE' ? r.shape : purchaseMode === 'METAL' ? r.mt_type : null,
              purchaseMode === 'STONE' ? r.color : null,
              purchaseMode === 'STONE' ? r.quality : null,
              purchaseMode === 'STONE' ? r.weight_cts : null,
              purchaseMode === 'STONE' ? [r.origin, r.treatment].filter(Boolean).join(' • ') : null,
              purchaseMode === 'TOOLS' ? r.tools_group : null,
              purchaseMode === 'TOOLS' ? r.lot_no : null,
              lineVault,
              r.lot_no || finalSku,
              purchaseMode === 'STONE' && Number(r.pcs || 0) > 1,
              Number(r.pcs || 0),
              purchaseMode === 'STONE' ? Number(r.weight_cts || 0) : 0,
              purchaseMode === 'STONE' ? unitCost : 0,
              finalVrNo,
              modeMeta.defaultHsn,
              actor.id,
              actor.name,
            ]
          );
        }

        stockTxnId = `txn-purv-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`;
        const shareRatio = calc.subtotal > 0 ? Number(r.cost_amt || 0) / calc.subtotal : 1 / billableCount;
        const linePaid = round2(resolvedPaid * shareRatio);
        const lineExtra = idx === 0 ? nonTaxAccountsDelta : 0;

        await client.query(
          `INSERT INTO stock_transactions (
             id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
             party_name, party_contact, party_gstin, invoice_no, payment_method, gst_percent,
             supply_type, hsn_code, paid_amount, voucher_extra_amount, purchase_voucher_id,
             stock_delta_applied, stock_delta_pcs, stock_delta_cts,
             origin_type, origin_ref, notes, performed_by, transaction_date,
             created_by_id, created_by_name
           ) VALUES (
             $1,$2,$3,'PURCHASE',$4,$5,$6,
             $7,$8,$9,$10,$11,$12,
             $13,$14,$15,$16,$17,
             $18,$19,$20,
             'PURCHASE',$21,$22,$23,$24::timestamptz,
             $25,$26
           )`,
          [
            stockTxnId,
            shopId,
            invId,
            stockQty,
            unitCost,
            round2(r.cost_amt || 0),
            supplierName,
            partyContact,
            partyGstin,
            finalVrNo,
            r.pay_mode || payMode,
            gstPercent,
            supplyType,
            resolveHsnCode(modeMeta.category, r.item_name, modeMeta.defaultHsn),
            linePaid,
            lineExtra,
            voucherId,
            stockQty,
            Number(r.pcs || 0),
            purchaseMode === 'STONE' ? Number(r.weight_cts || 0) : 0,
            finalVrNo,
            r.remark || body.remarks || `${modeMeta.label} ${finalVrNo}`,
            actor.id || req.user?.userId || null,
            vrDateStr,
            actor.id,
            actor.name,
          ]
        );
      }

      createdItemIds.push(invId);

      await client.query(
        `INSERT INTO purchase_voucher_items (
           id, shop_id, voucher_id, line_no, purchase_mode,
           inventory_item_id, stock_txn_id, approval_memo_line_id, po_item_id,
           line_type, lot_no, sku, item_name, item_group, metal_or_stone,
           title_purity, shape, color, quality, origin, treatment, size_len,
           unit, location_vault, pcs, wt_per_pcs, weight, weight_gms, gross_wt, fine_wt,
           net_ratio_pct, wastage_pct, final_fine_pct, rate_in, cost_rate,
           discount_pct, discount_amt, final_rate, cost_amt, margin_pct, mtm_lrate,
           stock_delta, update_masters, specs_json, created_by_id, created_by_name
         ) VALUES (
           $1,$2,$3,$4,$5,
           $6,$7,$8,$9,
           $10,$11,$12,$13,$14,$15,
           $16,$17,$18,$19,$20,$21,$22,
           $23,$24,$25,$26,$27,$28,$29,$30,
           $31,$32,$33,$34,$35,
           $36,$37,$38,$39,$40,$41,
           $42,$43,$44::jsonb,$45,$46
         )`,
        [
          crypto.randomUUID(),
          shopId,
          voucherId,
          idx + 1,
          purchaseMode,
          invId,
          stockTxnId,
          r.approval_memo_line_id || null,
          r.po_item_id || null,
          r.line_type || 'Actual',
          r.lot_no || '',
          r.sku || r.stone_sku || r.metal_code || '',
          r.item_name || 'Purchase Item',
          r.stone_group || r.tools_group || '',
          purchaseMode === 'STONE' ? r.stone || '' : purchaseMode === 'METAL' ? r.metal || '' : r.tools_name || '',
          r.title || '',
          r.shape || r.mt_type || '',
          r.color || r.metal_color || '',
          r.quality || '',
          r.origin || '',
          r.treatment || '',
          r.size || r.size_len || '',
          r.stock_unit || r.unit || 'pcs',
          lineVault,
          Number(r.pcs || 0),
          Number(r.wt_per_pcs || 0),
          purchaseMode === 'STONE' ? Number(r.weight_cts || 0) : Number(r.weight || 0),
          Number(r.weight_gms || 0),
          Number(r.gross_wt || 0),
          Number(r.fine_wt || 0),
          Number(r.net_ratio_pct || 100),
          Number(r.wastage_pct || 0),
          Number(r.final_fine_pct || 100),
          r.rate_in || 'Cts',
          Number(r.cost_rate || 0),
          Number(r.discount_pct || 0),
          Number(r.discount_amt || 0),
          Number(r.final_rate || r.cost_rate || 0),
          Number(r.cost_amt || r.final_amt || 0),
          Number(r.margin_pct || 0),
          Number(r.mtm_lrate || 0),
          Number(r.stock_delta || 0),
          Boolean(r.update_masters),
          JSON.stringify(r),
          actor.id,
          actor.name,
        ]
      );
    }

    for (let i = 0; i < calc.accounts_details.length; i += 1) {
      const a = calc.accounts_details[i];
      if (!a.ledger_name && Number(a.amount || 0) === 0 && Number(a.dr_cr_wt || 0) === 0) continue;
      await client.query(
        `INSERT INTO purchase_voucher_accounts (
           id, shop_id, voucher_id, row_order, dr_cr, account_id, ledger_name,
           pct, amount, metal, dr_cr_wt, remarks, created_by_id, created_by_name
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          crypto.randomUUID(),
          shopId,
          voucherId,
          i + 1,
          a.dr_cr,
          a.account_id || null,
          a.ledger_name || 'Ledger Adjustment',
          Number(a.pct || 0),
          Number(a.amount || 0),
          a.metal || '',
          Number(a.dr_cr_wt || 0),
          a.remarks || '',
          actor.id,
          actor.name,
        ]
      );
    }

    const billsToSave =
      calc.bill_wise_details.length > 0
        ? calc.bill_wise_details
        : [
            {
              ref_type: 'New Ref',
              ref_no: finalVrNo,
              due_days: 0,
              due_date: String(vrDateStr).slice(0, 10),
              amount: calc.total_amount,
              currency: String(body.currency || 'INR').trim() || 'INR',
            },
          ];

    for (let i = 0; i < billsToSave.length; i += 1) {
      const b = billsToSave[i];
      if (!b.ref_no && Number(b.amount || 0) === 0) continue;
      await client.query(
        `INSERT INTO purchase_voucher_bills (
           id, shop_id, voucher_id, row_order, ref_type, ref_no, due_days, due_date,
           amount, currency, status, created_by_id, created_by_name
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          crypto.randomUUID(),
          shopId,
          voucherId,
          i + 1,
          b.ref_type || 'New Ref',
          b.ref_no || finalVrNo,
          Number(b.due_days || 0),
          b.due_date || null,
          Number(b.amount || 0),
          b.currency || String(body.currency || 'INR').trim() || 'INR',
          settlementMode === 'FULL' ? 'SETTLED' : 'OPEN',
          actor.id,
          actor.name,
        ]
      );
    }

    await client.query('COMMIT');

    if (!isEdit) {
      await emitFmsDomainEvent({
        shopId,
        eventKey: `inv-in-pv-${voucherId}`,
        eventType: 'INVENTORY_STOCK_IN',
        payload: {
          module_key: 'inventory',
          entity_type: 'PURCHASE_VOUCHER',
          entity_id: voucherId,
          entity_ref: finalVrNo,
          category: modeMeta.category,
          origin_type: 'PURCHASE',
          value_amount: calc.total_amount,
          weight_g: calc.total_weight,
          title: `${modeMeta.label} ${finalVrNo}`,
          summary: `${calc.rows.length} line(s) • ${supplierName} • Total ₹${Math.round(calc.total_amount).toLocaleString('en-IN')}`,
          deep_link: '/inventory?tab=PURCHASES',
        },
        actor: req.user,
      }).catch(() => {});
    }

    const savedRes = await query(`SELECT * FROM purchase_vouchers WHERE id = $1 AND shop_id = $2 LIMIT 1`, [
      voucherId,
      shopId,
    ]);
    const [hydrated] = await hydratePurchaseVouchers(shopId, savedRes.rows || []);

    res.status(isEdit ? 200 : 201).json({
      success: true,
      message: `${modeMeta.label} ${finalVrNo} ${isEdit ? 'updated' : 'saved'} and posted atomically.`,
      voucher: redactVoucherIfRestricted(hydrated, req.user),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[savePurchaseVoucher Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || 'PURCHASE_VOUCHER_ERROR',
      message: err.message || 'Failed to save purchase voucher',
    });
  } finally {
    client.release();
  }
};

export const deletePurchaseVoucher = async (req, res) => {
  const client = await getClient();
  try {
    await ensurePurchaseVoucherTables();
    const shopId = req.shopId;
    const { id } = req.params;

    await client.query('BEGIN');
    const vRes = await client.query(
      `SELECT * FROM purchase_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (vRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Purchase voucher not found.' });
    }
    const voucherRow = vRes.rows[0];
    const modeMeta = PURCHASE_MODE_MAP.get(normalizePurchaseMode(voucherRow.purchase_mode));

    if (!hasCategoryStockAccess(req.user, modeMeta.category, 'delete')) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: `Access denied for deleting '${modeMeta.category}' purchases.` });
    }
    if (!checkLocationScope({ user: req.user, location: voucherRow.location_vault || 'MAIN_VAULT' })) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Forbidden: Missing access for vault '${voucherRow.location_vault || 'MAIN_VAULT'}'.`,
      });
    }
    if (!enforceBackdateWindow(req.user, voucherRow.vr_date || voucherRow.created_at, res)) {
      await client.query('ROLLBACK');
      return;
    }

    const payRes = await client.query(
      `SELECT id FROM accounting_voucher_payments WHERE shop_id = $1 AND voucher_ref = $2 LIMIT 1`,
      [shopId, voucherRow.vr_no]
    );
    if (payRes.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        code: 'PURCHASE_LOCKED',
        message: `Cannot delete ${voucherRow.vr_no}: payment entries exist against this bill in Accounting.`,
      });
    }

    const noteRes = await client.query(
      `SELECT note_no FROM accounting_notes WHERE shop_id = $1 AND linked_voucher_ref = $2 LIMIT 1`,
      [shopId, voucherRow.vr_no]
    );
    if (noteRes.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        code: 'PURCHASE_LOCKED',
        message: `Cannot delete ${voucherRow.vr_no}: linked accounting note ${noteRes.rows[0].note_no} exists.`,
      });
    }

    const actor = getAuditActor(req);
    await reverseExistingVoucherEffects({
      client,
      shopId,
      voucherRow,
      actor: { ...actor, rawUser: req.user },
    });

    await client.query(`DELETE FROM purchase_vouchers WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    await client.query('COMMIT');

    res.json({
      success: true,
      message: `Purchase voucher ${voucherRow.vr_no} deleted and stock/accounting entries reversed.`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[deletePurchaseVoucher Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || 'PURCHASE_DELETE_ERROR',
      message: err.message || 'Failed to delete purchase voucher',
    });
  } finally {
    client.release();
  }
};
