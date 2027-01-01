import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query, getClient } from '../../database/db.js';
import { ensureSkuBomTables } from '../inventory/skuBomController.js';
import { ensureDesignCatalogueTables } from '../inventory/designCatalogueController.js';
import { ensureProductionTables } from '../production/productionController.js';
import { isClientPiiAuthorized } from '../../utils/clientMasking.js';
import {
  createRazorpayOrderRemote,
  decryptSecret,
  verifyRazorpayPaymentSignature,
} from '../../utils/razorpayHelpers.js';
import { linkPaidStorefrontOrderToAccounting } from '../payments/paymentsController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { emitFmsDomainEvent } from '../fms/fmsAutomationService.js';
import {
  buildClientAccountStatement,
  sanitizeDesignRequestForClient,
  sanitizeOutwardMemoForClient,
} from '../../utils/clientPortalHelpers.js';
import {
  computeApprovalLineState,
  computeApprovalMemoSummary,
  computeInventoryApprovalStatus,
  round2,
  round3,
} from '../../utils/approvalMemoUtils.js';
import { computeDesignPipelineStages, MAX_REFERENCE_IMAGES, normalizeShareVisibilityMode } from '../../utils/designPipeline.js';
import {
  isCustomDesignInquiryPayload,
  routeClientPortalDesignToNpdAndPipeline,
} from '../manufacturing/npdClientIntake.js';
import { buildAccountingVouchers } from '../../utils/accountingCalculations.js';

import {
  allocateNextClientIntegerId,
  ensureCanonicalAccountsSchema,
  generateNextAccountSeqAndCode,
  generateNextClientCode,
} from '../accounts/accountsSchema.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nrxtoo_dev_secret_key_change_me';

export { generateNextClientCode };

export const ensureStorefrontCustomerTables = async () => {
  await ensureCanonicalAccountsSchema();
};

const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
};

const verifyPassword = (password, stored) => {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
};

const signCustomerToken = (customer) =>
  jwt.sign(
    {
      type: 'storefront_customer',
      customerId: customer.id,
      shopId: customer.shop_id,
      email: customer.email || '',
      userId: customer.user_id || customer.email || '',
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );

const resolveShopBySlug = async (rawSlug) => {
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!slug) return null;
  let res = await query(
    `SELECT id, name, slug FROM shops WHERE LOWER(slug) = LOWER($1) AND is_active = TRUE`,
    [slug]
  );
  if (res.rowCount === 0) {
    res = await query(
      `SELECT id, name, slug FROM shops WHERE LOWER($1) = ANY(previous_slugs) AND is_active = TRUE LIMIT 1`,
      [slug]
    );
  }
  return res.rowCount > 0 ? res.rows[0] : null;
};

const sanitizePublicClientRow = (row) => {
  if (!row) return null;
  const loginVal = row.login_id || row.user_id || '';
  const hasCreds = Boolean(row.password_hash && (loginVal || row.email));
  const numericId = row.client_id !== undefined && row.client_id !== null ? Number(row.client_id) : row.id;
  return {
    id: numericId,
    account_id: typeof row.id === 'string' ? row.id : row.account_id || '',
    account_code: row.account_code || '',
    shop_id: row.shop_id,
    client_code: row.client_code || '',
    full_name: row.account_name || row.full_name || '',
    email: row.email || '',
    user_id: loginVal,
    login_id: loginVal,
    phone: row.mobile || row.phone || '',
    city: row.billing_city || row.city || '',
    preference: row.preference || '',
    client_source: row.client_source || 'ONLINE',
    offer_note: row.offer_note || '',
    offer_updated_at: row.offer_updated_at || null,
    has_portal_credentials: hasCreds,
    created_at: row.created_at,
  };
};

const normalizePhoneDigits = (val) => String(val || '').replace(/[^0-9]/g, '');

export const ensureClientForOfflineSale = async ({
  dbQuery = query,
  shopId,
  clientId = null,
  partyName = '',
  partyContact = '',
}) => {
  if (!shopId) return null;
  await ensureStorefrontCustomerTables();

  if (clientId) {
    const existingById = await dbQuery(
      `SELECT client_id AS id FROM shop_accounts WHERE client_id = $1 AND shop_id = $2 LIMIT 1`,
      [Number(clientId), shopId]
    );
    if (existingById.rowCount > 0) return existingById.rows[0].id;
  }

  const cleanName = String(partyName || '').trim();
  const cleanPhone = String(partyContact || '').trim();
  const digits = normalizePhoneDigits(cleanPhone);

  if ((!cleanName || cleanName.toLowerCase() === 'walk-in customer') && !digits) {
    return null;
  }

  const ensureClientIdOnRow = async (accRow) => {
    if (accRow.client_id) return Number(accRow.client_id);
    const cid = await allocateNextClientIntegerId(dbQuery);
    const ccode = accRow.client_code || (await generateNextClientCode(shopId, dbQuery));
    await dbQuery(
      `UPDATE shop_accounts SET client_id = COALESCE(client_id, $1), client_code = COALESCE(NULLIF(client_code, ''), $2) WHERE id = $3`,
      [cid, ccode, accRow.id]
    );
    return cid;
  };

  if (digits.length >= 6) {
    const byPhone = await dbQuery(
      `SELECT id, client_id, client_code FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', '', 'g') = $2
       ORDER BY created_at ASC
       LIMIT 1`,
      [shopId, digits]
    );
    if (byPhone.rowCount > 0) return ensureClientIdOnRow(byPhone.rows[0]);
  }

  if (cleanName && cleanName.toLowerCase() !== 'walk-in customer') {
    const byName = await dbQuery(
      `SELECT id, client_id, client_code FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND LOWER(TRIM(account_name)) = LOWER($2)
       ORDER BY created_at ASC
       LIMIT 1`,
      [shopId, cleanName]
    );
    if (byName.rowCount > 0) return ensureClientIdOnRow(byName.rows[0]);
  }

  const nextClientCode = await generateNextClientCode(shopId, dbQuery);
  const nextClientId = await allocateNextClientIntegerId(dbQuery);
  const { nextSeq, nextCode } = await generateNextAccountSeqAndCode(shopId, dbQuery);
  const inserted = await dbQuery(
    `INSERT INTO shop_accounts (
       id, shop_id, account_seq, account_code, account_name, account_group, account_type,
       client_id, client_code, mobile, client_source, is_active
     )
     VALUES ($1,$2,$3,$4,$5,'SUNDRY_DEBTORS','CLIENT',$6,$7,$8,'OFFLINE',TRUE)
     RETURNING client_id AS id`,
    [
      crypto.randomUUID(),
      shopId,
      nextSeq,
      nextCode,
      cleanName || `Client ${cleanPhone}`,
      nextClientId,
      nextClientCode,
      cleanPhone || null,
    ]
  );
  return inserted.rows[0]?.id || nextClientId;
};

export const syncOfflineSalesIntoClients = async (shopId) => {
  if (!shopId) return;
  await ensureStorefrontCustomerTables();
  const txns = await query(
    `SELECT id, party_name, party_contact
     FROM stock_transactions
     WHERE shop_id = $1 AND transaction_type = 'SALE' AND (client_id IS NULL OR client_id = 0)
     ORDER BY transaction_date ASC`,
    [shopId]
  );
  for (const txn of txns.rows || []) {
    const resolvedId = await ensureClientForOfflineSale({
      shopId,
      partyName: txn.party_name,
      partyContact: txn.party_contact,
    });
    if (resolvedId) {
      await query(
        `UPDATE stock_transactions SET client_id = $1 WHERE id = $2 AND shop_id = $3 AND client_id IS NULL`,
        [resolvedId, txn.id, shopId]
      );
    }
  }
};

const fetchCustomerCart = async (customerId) => {
  const res = await query(
    `SELECT c.id, c.item_id, c.sku_bom_id, c.quantity, c.selected_variant, c.updated_at,
            c.catalogue_id, c.source_catalogue_token, c.catalogue_title,
            COALESCE(NULLIF(c.item_name, ''), i.name, b.item_name, b.sku, 'Catalogue Piece') AS name,
            COALESCE(NULLIF(c.sku, ''), i.sku, b.sku, '') AS sku,
            COALESCE(NULLIF(c.unit_price, 0), i.selling_price, b.selling_price, 0) AS selling_price,
            COALESCE(NULLIF(c.image_url, ''), i.image_url, (b.images->>0), '') AS image_url,
            COALESCE(i.category, b.category, 'Jewellery') AS category,
            COALESCE(i.metal_type, b.metal, 'Gold') AS metal,
            COALESCE(i.purity, b.fineness, '22K (916)') AS fineness,
            COALESCE(i.gross_weight, b.gross_wt, 0) AS gross_wt,
            COALESCE(i.net_weight, b.net_wt, 0) AS net_wt
     FROM storefront_customer_carts c
     LEFT JOIN inventory_items i ON i.id = c.item_id
     LEFT JOIN production_sku_boms b ON b.shop_id = c.shop_id
       AND (b.id = c.sku_bom_id OR b.id = c.item_id OR (COALESCE(c.sku, '') <> '' AND UPPER(TRIM(b.sku)) = UPPER(TRIM(c.sku))))
     WHERE c.customer_id = $1
     ORDER BY c.updated_at DESC`,
    [customerId]
  );
  return res.rows || [];
};

const resolveCatalogueAttribution = async ({
  dbQuery = query,
  shopId,
  catalogueId = null,
  catalogueToken = '',
}) => {
  const cleanId = String(catalogueId || '').trim();
  const cleanToken = String(catalogueToken || '').trim();
  if (!shopId || (!cleanId && !cleanToken)) {
    return { catalogue_id: null, source_catalogue_token: null, catalogue_title: null, visibility_mode: null };
  }
  await ensureDesignCatalogueTables();
  const res = await dbQuery(
    `SELECT id, token, title, COALESCE(visibility_mode, 'FULL') AS visibility_mode, is_active, expires_at
     FROM design_catalogue_shares
     WHERE shop_id = $1
       AND (($2 <> '' AND id = $2) OR ($3 <> '' AND token = $3))
     LIMIT 1`,
    [shopId, cleanId, cleanToken]
  );
  if (res.rowCount === 0) {
    return { catalogue_id: null, source_catalogue_token: null, catalogue_title: null, visibility_mode: null };
  }
  const r = res.rows[0];
  return {
    catalogue_id: r.id,
    source_catalogue_token: r.token,
    catalogue_title: r.title || 'Private Selection',
    visibility_mode: normalizeShareVisibilityMode(r.visibility_mode),
    is_active: r.is_active !== false,
    expires_at: r.expires_at,
  };
};

const resolveStorefrontItemCandidate = async ({
  dbQuery = query,
  shopId,
  itemId = '',
  skuBomId = '',
  sku = '',
}) => {
  const cleanItemId = String(itemId || '').trim();
  const cleanBomId = String(skuBomId || '').trim();
  const cleanSku = String(sku || '').trim().toUpperCase();
  if (!shopId || (!cleanItemId && !cleanBomId && !cleanSku)) return null;

  const invRes = await dbQuery(
    `SELECT id, sku, name, category, metal_type, purity, gross_weight, net_weight,
            selling_price, image_url, images, sku_bom_id
     FROM inventory_items
     WHERE shop_id = $1
       AND (($2 <> '' AND id = $2) OR ($3 <> '' AND UPPER(TRIM(sku)) = $3))
     ORDER BY created_at DESC
     LIMIT 1`,
    [shopId, cleanItemId, cleanSku]
  );
  const inv = invRes.rows[0] || null;

  const bomRes = await dbQuery(
    `SELECT id, inventory_item_id, sku, item_name, category, metal, fineness,
            gross_wt, net_wt, selling_price, images
     FROM production_sku_boms
     WHERE shop_id = $1
       AND (($2 <> '' AND id = $2) OR ($3 <> '' AND id = $3) OR ($4 <> '' AND UPPER(TRIM(sku)) = $4))
     ORDER BY updated_at DESC
     LIMIT 1`,
    [shopId, cleanBomId, inv?.sku_bom_id || cleanItemId, cleanSku || String(inv?.sku || '').toUpperCase()]
  );
  const bom = bomRes.rows[0] || null;

  if (!inv && !bom) return null;

  const canonicalItemId = inv?.id || bom?.inventory_item_id || bom?.id;
  const resolvedSkuBomId = bom?.id || inv?.sku_bom_id || null;
  const resolvedSku = inv?.sku || bom?.sku || cleanSku;
  const resolvedName = inv?.name || bom?.item_name || resolvedSku || 'Jewellery Piece';
  const resolvedImg = inv?.image_url || (Array.isArray(inv?.images) && inv.images[0]) || (Array.isArray(bom?.images) && bom.images[0]) || '';
  const resolvedPrice = round2(Number(inv?.selling_price || 0) > 0 ? inv.selling_price : bom?.selling_price || 0);

  return {
    canonicalItemId,
    skuBomId: resolvedSkuBomId,
    sku: resolvedSku,
    name: resolvedName,
    image_url: resolvedImg,
    selling_price: resolvedPrice,
    category: inv?.category || bom?.category || 'Jewellery',
    metal: inv?.metal_type || bom?.metal || 'Gold',
    fineness: inv?.purity || bom?.fineness || '22K (916)',
    gross_wt: round3(inv?.gross_weight || bom?.gross_wt || 0),
    net_wt: round3(inv?.net_weight || bom?.net_wt || 0),
  };
};

const extractAttributionFromItems = (items = [], fallbackMeta = {}) => {
  const firstWithCat = (Array.isArray(items) ? items : []).find(
    (x) => x && (x.catalogue_id || x.source_catalogue_token)
  );
  return {
    catalogue_id: firstWithCat?.catalogue_id || fallbackMeta?.catalogue_id || null,
    source_catalogue_token: firstWithCat?.source_catalogue_token || fallbackMeta?.source_catalogue_token || null,
    catalogue_title: firstWithCat?.catalogue_title || fallbackMeta?.catalogue_title || null,
  };
};

const syncStorefrontOrderToErpOrderAndFms = async ({
  dbQuery = query,
  shopId,
  storefrontOrder,
  items = [],
  customer = {},
  catalogueMeta = {},
  actor = {},
}) => {
  if (!shopId || !storefrontOrder?.id) return null;
  const { computeNextSequentialOrderNo } = await import('../orders/ordersController.js');

  const existingRes = await dbQuery(
    `SELECT id, order_no FROM production_orders WHERE shop_id = $1 AND source_storefront_order_id = $2 LIMIT 1`,
    [shopId, storefrontOrder.id]
  );
  if (existingRes.rowCount > 0) {
    return existingRes.rows[0];
  }

  const nextSeq = await computeNextSequentialOrderNo(shopId, dbQuery);
  const erpOrderId = crypto.randomUUID();
  const lines = Array.isArray(items) ? items : [];
  const totalPcs = lines.reduce((s, l) => s + Math.max(1, Number(l.quantity || l.pcs || 1)), 0);
  const totalGrossWt = round3(lines.reduce((s, l) => s + Number(l.gross_wt || l.gross_weight || 0) * Math.max(1, Number(l.quantity || 1)), 0));
  const totalNetWt = round3(lines.reduce((s, l) => s + Number(l.net_wt || l.net_weight || 0) * Math.max(1, Number(l.quantity || 1)), 0));
  const totalAmt = round2(storefrontOrder.total_amount || lines.reduce((s, l) => s + Number(l.selling_price || 0) * Math.max(1, Number(l.quantity || 1)), 0));

  const catId = catalogueMeta?.catalogue_id || storefrontOrder.catalogue_id || null;
  const catToken = catalogueMeta?.source_catalogue_token || storefrontOrder.source_catalogue_token || null;
  const catTitle = catalogueMeta?.catalogue_title || storefrontOrder.catalogue_title || null;
  const srcModule = catId || catToken ? 'catalogue' : 'storefront';

  const insOrd = await dbQuery(
    `INSERT INTO production_orders (
       id, shop_id, order_no, order_seq, order_date, order_type,
       client_id, client_code, client_name, location_vault, currency, exchange_rate,
       price_type, ref_no, remarks, source_module,
       catalogue_id, source_catalogue_token, catalogue_title, source_storefront_order_id,
       status, total_pcs, total_gross_wt, total_net_wt, total_amount,
       created_by_id, created_by_name
     ) VALUES (
       $1,$2,$3,$4,CURRENT_DATE,'Client Order',
       $5,$6,$7,'MAIN_VAULT','INR',1.0000,
       'Retail',$8,$9,$10,
       $11,$12,$13,$14,
       $15,$16,$17,$18,$19,
       $20,$21
     ) RETURNING *`,
    [
      erpOrderId,
      shopId,
      nextSeq.orderNo,
      nextSeq.seq,
      customer.id ? Number(customer.id) : null,
      customer.client_code || (customer.id ? `CL-${1000 + Number(customer.id)}` : null),
      customer.full_name || storefrontOrder.customer_name || 'Client',
      `ORD-${storefrontOrder.id}`,
      storefrontOrder.offer_note || (catTitle ? `Private Catalogue: ${catTitle}` : 'Online Storefront Order'),
      srcModule,
      catId,
      catToken,
      catTitle,
      storefrontOrder.id,
      String(storefrontOrder.status || 'CONFIRMED').toUpperCase(),
      totalPcs || 1,
      totalGrossWt,
      totalNetWt,
      totalAmt,
      actor.id || (customer.id ? `client-${customer.id}` : 'storefront'),
      actor.name || customer.full_name || storefrontOrder.customer_name || 'Client',
    ]
  );

  for (let i = 0; i < lines.length; i += 1) {
    const it = lines[i];
    const pcs = Math.max(1, Number(it.quantity || it.pcs || 1));
    const unitAmt = round2(it.selling_price || 0);
    await dbQuery(
      `INSERT INTO production_order_items (
         id, shop_id, order_id, line_no, sku, design_no, item_name, metal, fineness,
         gross_wt, net_wt, pcs, assigned_pcs, net_amt, order_remarks, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$13,$14,$15,$16)`,
      [
        crypto.randomUUID(),
        shopId,
        erpOrderId,
        i + 1,
        String(it.sku || it.item_id || `SKU-${i + 1}`).trim(),
        String(it.design_no || ''),
        String(it.name || it.item_name || 'Jewellery Piece'),
        String(it.metal || 'Gold'),
        String(it.fineness || '22K (916)'),
        round3(it.gross_wt || it.gross_weight || 0),
        round3(it.net_wt || it.net_weight || 0),
        pcs,
        round2(unitAmt * pcs),
        catTitle ? `Catalogue: ${catTitle}` : `Storefront #ORD-${storefrontOrder.id}`,
        actor.id || (customer.id ? `client-${customer.id}` : 'storefront'),
        actor.name || customer.full_name || storefrontOrder.customer_name || 'Client',
      ]
    );
  }

  return insOrd.rows[0];
};

const extractCustomerFromAuth = (req) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded?.type !== 'storefront_customer') return null;
    return decoded;
  } catch {
    return null;
  }
};

export const registerStorefrontCustomer = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shop = await resolveShopBySlug(req.params.slug);
    if (!shop) {
      return res.status(404).json({ success: false, message: 'Boutique storefront not found.' });
    }

    const { full_name, email, user_id = '', phone = '', password } = req.body || {};
    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!email || !String(email).trim()) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }
    if (!password || String(password).length < 4) {
      return res.status(400).json({ success: false, message: 'Password must be at least 4 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanUserId = String(user_id || normalizedEmail).trim();

    const existing = await query(
      `SELECT id FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND (LOWER(COALESCE(email, '')) = $2 OR LOWER(COALESCE(login_id, '')) = LOWER($3))`,
      [shop.id, normalizedEmail, cleanUserId]
    );
    if (existing.rowCount > 0) {
      return res.status(409).json({ success: false, message: 'An account with this email or User ID already exists.' });
    }

    const passwordHash = hashPassword(password);
    const nextClientCode = await generateNextClientCode(shop.id);
    const nextClientId = await allocateNextClientIntegerId();
    const { nextSeq, nextCode } = await generateNextAccountSeqAndCode(shop.id);
    const trimmedName = String(full_name).trim();
    const insertRes = await query(
      `INSERT INTO shop_accounts (
         id, shop_id, account_seq, account_code, account_name, account_group, account_type,
         client_id, client_code, email, login_id, mobile, client_source, password_hash, is_active,
         created_by_id, created_by_name
       )
       VALUES ($1,$2,$3,$4,$5,'SUNDRY_DEBTORS','CLIENT',$6,$7,$8,$9,$10,'ONLINE',$11,TRUE,$12,$13)
       RETURNING *`,
      [
        crypto.randomUUID(),
        shop.id,
        nextSeq,
        nextCode,
        trimmedName,
        nextClientId,
        nextClientCode,
        normalizedEmail,
        cleanUserId,
        String(phone || '').trim() || null,
        passwordHash,
        'storefront-self',
        trimmedName,
      ]
    );

    const customer = sanitizePublicClientRow(insertRes.rows[0]);
    const token = signCustomerToken(customer);

    res.status(201).json({
      success: true,
      token,
      customer,
      cart: [],
    });
  } catch (err) {
    console.error('[registerStorefrontCustomer Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create account', error: err.message });
  }
};

export const loginStorefrontCustomer = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shop = await resolveShopBySlug(req.params.slug);
    if (!shop) {
      return res.status(404).json({ success: false, message: 'Boutique storefront not found.' });
    }

    const { identifier, email, user_id, password } = req.body || {};
    const rawLogin = String(identifier || user_id || email || '').trim().toLowerCase();
    if (!rawLogin || !password) {
      return res.status(400).json({ success: false, message: 'User ID (or email) and password are required.' });
    }

    const custRes = await query(
      `SELECT * FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND COALESCE(is_active, TRUE) = TRUE
         AND (LOWER(COALESCE(login_id, '')) = $2 OR LOWER(COALESCE(email, '')) = $2)
       ORDER BY created_at ASC
       LIMIT 1`,
      [shop.id, rawLogin]
    );

    if (
      custRes.rowCount === 0 ||
      !custRes.rows[0].password_hash ||
      !verifyPassword(password, custRes.rows[0].password_hash)
    ) {
      return res.status(401).json({ success: false, message: 'Invalid User ID / email or password.' });
    }

    const customer = sanitizePublicClientRow(custRes.rows[0]);
    const token = signCustomerToken(customer);
    const cart = await fetchCustomerCart(customer.id);

    res.json({
      success: true,
      token,
      customer,
      cart,
    });
  } catch (err) {
    console.error('[loginStorefrontCustomer Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to sign in', error: err.message });
  }
};

export const getStorefrontCustomerMe = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    await ensureSkuBomTables();
    await ensureDesignCatalogueTables();
    const [{ ensureApprovalMemoTables }, { ensureDesignRequestTables }, { ensureAccountingTables }] =
      await Promise.all([
        import('../inventory/approvalMemoController.js'),
        import('../inventory/designRequestsController.js'),
        import('../accounting/accountingController.js'),
      ]);
    await Promise.all([ensureApprovalMemoTables(), ensureDesignRequestTables(), ensureAccountingTables()]);

    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    if (req.params?.slug) {
      const slugShop = await resolveShopBySlug(req.params.slug);
      if (!slugShop || slugShop.id !== decoded.shopId) {
        return res.status(401).json({ success: false, message: 'Unauthorized for this boutique' });
      }
    }

    const custRes = await query(
      `SELECT * FROM shop_accounts WHERE client_id = $1 AND shop_id = $2`,
      [decoded.customerId, decoded.shopId]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client account not found' });
    }

    const rawCust = custRes.rows[0];
    const customer = sanitizePublicClientRow(rawCust);
    const cart = await fetchCustomerCart(customer.id);

    // 1. Custom Designs & Storefront Inquiries
    const inqRes = await query(
      `SELECT id, subject, message, status, owner_reply, reference_image, item_id, sku_bom_id, sku,
              catalogue_id, source_catalogue_token, catalogue_title, created_at
       FROM storefront_inquiries
       WHERE shop_id = $1
         AND (
           customer_id = $2
           OR ($3 <> '' AND LOWER(COALESCE(email, '')) = LOWER($3))
           OR ($4 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $4)
         )
       ORDER BY created_at DESC`,
      [
        customer.shop_id,
        customer.id,
        customer.email || '',
        normalizePhoneDigits(customer.phone || ''),
      ]
    );

    // 2. Storefront Orders
    const onlineOrdersRes = await query(
      `SELECT id, items, total_amount, offer_note, status, payment_method, payment_status,
              razorpay_payment_id, accounting_invoice_no,
              catalogue_id, source_catalogue_token, catalogue_title, created_at
       FROM storefront_orders
       WHERE shop_id = $1 AND customer_id = $2
       ORDER BY created_at DESC`,
      [customer.shop_id, customer.id]
    );

    // 3. Offline / Historical Shop Purchases (from stock_transactions SALE scoped to client_id + shop_id)
    const cleanPhone = normalizePhoneDigits(customer.phone || '');
    const offlineSalesRes = await query(
      `SELECT t.id, t.item_id, t.invoice_no, t.quantity, t.unit_price, t.total_amount, t.payment_method,
              t.gst_percent, t.supply_type, t.paid_amount, t.returned_quantity, t.party_gstin,
              t.notes, t.transaction_date, t.created_at, t.party_name,
              i.sku, i.name AS item_name, i.image_url, i.category, i.hsn_code AS item_hsn_code
       FROM stock_transactions t
       LEFT JOIN inventory_items i ON i.id = t.item_id
       WHERE t.shop_id = $1
         AND t.transaction_type = 'SALE'
         AND (
           t.client_id = $2
           OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(t.party_contact, ''), '[^0-9]', '', 'g') = $3)
           OR ($4 <> '' AND LOWER(TRIM(COALESCE(t.party_name, ''))) = LOWER(TRIM($4)))
         )
       ORDER BY t.transaction_date DESC`,
      [customer.shop_id, customer.id, cleanPhone, customer.full_name || '']
    );

    // Group offline sales by invoice_no so invoice lines present cleanly like orders
    const offlineGroupedMap = new Map();
    for (const row of offlineSalesRes.rows || []) {
      const invKey = row.invoice_no || `TXN-${row.id}`;
      if (!offlineGroupedMap.has(invKey)) {
        offlineGroupedMap.set(invKey, {
          id: `offline-${invKey}`,
          order_source: 'OFFLINE',
          order_number: invKey,
          status: 'COMPLETED',
          payment_method: row.payment_method || 'SHOWROOM',
          notes: row.notes || '',
          created_at: row.transaction_date,
          items: [],
          total_amount: 0,
        });
      }
      const grp = offlineGroupedMap.get(invKey);
      const lineTotal = Number(row.total_amount || 0);
      grp.items.push({
        item_id: row.item_id || null,
        sku: row.sku || '',
        name: row.item_name || 'Showroom Piece',
        quantity: Number(row.quantity || 1),
        selling_price: Number(row.unit_price || 0),
        image_url: row.image_url || '',
        category: row.category || 'Jewellery',
      });
      grp.total_amount += lineTotal;
    }

    const orders = [
      ...(onlineOrdersRes.rows || []).map((o) => ({
        id: `online-${o.id}`,
        order_source: 'ONLINE',
        order_number: `ORD-${o.id}`,
        status: o.status || 'CONFIRMED',
        payment_method: o.payment_method || 'Online Request',
        payment_status: o.payment_status || 'PENDING',
        razorpay_payment_id: o.razorpay_payment_id || '',
        accounting_invoice_no: o.accounting_invoice_no || '',
        catalogue_id: o.catalogue_id || null,
        source_catalogue_token: o.source_catalogue_token || null,
        catalogue_title: o.catalogue_title || null,
        offer_note: o.offer_note || '',
        created_at: o.created_at,
        items: Array.isArray(o.items) ? o.items : [],
        total_amount: Number(o.total_amount || 0),
      })),
      ...Array.from(offlineGroupedMap.values()),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    // 4. Exclusive / Assigned Designs mapped to this client (never expose internal costs!)
    const exclusiveRes = await query(
      `SELECT b.id, b.sku, b.design_no, b.item_name, b.category, b.collection,
              b.metal, b.fineness, b.color, b.size, b.gross_wt, b.net_wt,
              b.is_public, b.images, b.selling_price AS bom_selling_price,
              inv.id AS linked_item_id, inv.selling_price AS inv_selling_price,
              inv.image_url AS inv_image_url, inv.images AS inv_images,
              inv.current_stock, inv.status AS stock_status
       FROM production_sku_boms b
       LEFT JOIN LATERAL (
         SELECT id, selling_price, image_url, images, current_stock, status
         FROM inventory_items i
         WHERE i.shop_id = b.shop_id
           AND (i.id = b.inventory_item_id OR UPPER(TRIM(i.sku)) = UPPER(TRIM(b.sku)))
         ORDER BY i.created_at DESC
         LIMIT 1
       ) inv ON TRUE
       WHERE b.shop_id = $1
         AND b.is_active = TRUE
         AND (
           b.assigned_client_id = $2
           OR EXISTS (
             SELECT 1 FROM inventory_items ii
             WHERE ii.shop_id = $1 AND ii.assigned_client_id = $2
               AND (ii.id = b.inventory_item_id OR UPPER(TRIM(ii.sku)) = UPPER(TRIM(b.sku)))
           )
         )
       ORDER BY b.updated_at DESC`,
      [customer.shop_id, customer.id]
    );

    const exclusiveDesigns = (exclusiveRes.rows || []).map((r) => {
      const mergedImgs = Array.from(
        new Set(
          [
            ...(Array.isArray(r.images) ? r.images : []),
            r.inv_image_url,
            ...(Array.isArray(r.inv_images) ? r.inv_images : []),
          ].filter(Boolean)
        )
      );
      return {
        id: r.id,
        sku: r.sku,
        design_no: r.design_no || '',
        item_name: r.item_name || r.sku,
        category: r.category || 'Jewellery',
        collection: r.collection || '',
        metal: r.metal || '',
        fineness: r.fineness || '',
        color: r.color || '',
        size: r.size || '',
        gross_wt: Number(r.gross_wt || 0),
        net_wt: Number(r.net_wt || 0),
        selling_price: Number(r.inv_selling_price || r.bom_selling_price || 0),
        in_stock: Number(r.current_stock || 0) > 0,
        is_public: r.is_public !== false,
        images: mergedImgs,
        linked_item_id: r.linked_item_id || null,
      };
    });

    // 5. Outward Approval Memos across Jewellery, Stones & Metals (client-safe; never expose cost_price)
    const cleanCodeUpper = String(customer.client_code || '').trim().toUpperCase();
    const accIdStr = String(customer.account_id || rawCust.id || '').trim();
    const approvalsRes = await query(
      `SELECT id, shop_id, memo_no, direction, memo_date, due_date, status, total_qty, pending_qty,
              total_value, pending_value, converted_ref, client_action_status, client_action_notes,
              client_requested_at, notes, created_by_name, updated_by_name, created_at, updated_at
       FROM approval_memos
       WHERE shop_id = $1
         AND direction = 'OUTWARD'
         AND (
           client_id = $2
           OR ($3 <> '' AND account_id = $3)
           OR ($4 <> '' AND UPPER(COALESCE(client_code, '')) = $4)
           OR ($5 <> '' AND REGEXP_REPLACE(COALESCE(party_contact, ''), '[^0-9]', '', 'g') = $5)
         )
       ORDER BY memo_date DESC, created_at DESC`,
      [customer.shop_id, customer.id, accIdStr, cleanCodeUpper, cleanPhone]
    );

    const memoIds = (approvalsRes.rows || []).map((m) => m.id);
    const itemsByMemo = new Map();
    if (memoIds.length > 0) {
      const appItemsRes = await query(
        `SELECT ami.id, ami.memo_id, ami.inventory_item_id, ami.sku, ami.item_name, ami.category,
                ami.qty, ami.converted_qty, ami.returned_qty, ami.gross_wt, ami.net_wt, ami.carat_wt,
                ami.unit, ami.unit_price, ami.selling_price, ami.specs_json, ami.status, ami.converted_voucher_no,
                i.image_url AS inv_image_url, i.images AS inv_images
         FROM approval_memo_items ami
         LEFT JOIN inventory_items i ON i.id = ami.inventory_item_id AND i.shop_id = ami.shop_id
         WHERE ami.shop_id = $1 AND ami.memo_id = ANY($2::text[])
         ORDER BY ami.created_at ASC`,
        [customer.shop_id, memoIds]
      );
      for (const it of appItemsRes.rows || []) {
        if (!itemsByMemo.has(it.memo_id)) itemsByMemo.set(it.memo_id, []);
        itemsByMemo.get(it.memo_id).push({
          ...it,
          image_url: it.inv_image_url || '',
          images: Array.isArray(it.inv_images) ? it.inv_images : [],
        });
      }
    }

    const approvals = (approvalsRes.rows || []).map((m) =>
      sanitizeOutwardMemoForClient(m, itemsByMemo.get(m.id) || [])
    );

    // 6. Live Custom Design Requests (Design Pipeline progress & renders, stripped of internal notes)
    const inqIdStrings = (inqRes.rows || []).map((r) => String(r.id));
    const drRes = await query(
      `SELECT id, request_no, title, request_type, base_sku, source_inquiry_id, is_stone_based,
              workflow_stages, current_stage, status, category, metal, fineness, color, size,
              target_gross_wt, target_net_wt, design_brief, reference_images, render_images,
              resulting_sku, created_at, updated_at
       FROM design_requests
       WHERE shop_id = $1
         AND (
           client_id = $2
           OR ($3 <> '' AND UPPER(COALESCE(client_code, '')) = $3)
           OR (COALESCE(source_inquiry_id, '') <> '' AND source_inquiry_id = ANY($4::varchar[]))
         )
       ORDER BY updated_at DESC, created_at DESC`,
      [customer.shop_id, customer.id, cleanCodeUpper, inqIdStrings.length > 0 ? inqIdStrings : ['__none__']]
    );
    const designRequests = (drRes.rows || []).map((r) => sanitizeDesignRequestForClient(r));
    const drByInqId = new Map(
      designRequests.filter((d) => d.source_inquiry_id).map((d) => [String(d.source_inquiry_id), d])
    );
    const enrichedInquiries = (inqRes.rows || []).map((inq) => ({
      ...inq,
      design_pipeline: drByInqId.get(String(inq.id)) || null,
    }));

    // 7. Client-mapped Private / Shared Catalogues (active, non-expired only; client-safe)
    const shopInfoRes = await query(`SELECT slug, gstin FROM shops WHERE id = $1 LIMIT 1`, [customer.shop_id]);
    const shopSlug = shopInfoRes.rows[0]?.slug || '';
    const shopGstin = shopInfoRes.rows[0]?.gstin || '';

    const privCatRes = await query(
      `SELECT id, token, title,
              COALESCE(visibility_mode, 'FULL') AS visibility_mode,
              COALESCE(visibility_scope, 'PRIVATE_CLIENT') AS visibility_scope,
              jsonb_array_length(COALESCE(sku_snapshot, '[]'::jsonb)) AS item_count,
              expires_at, created_at
       FROM design_catalogue_shares
       WHERE shop_id = $1
         AND is_active = TRUE
         AND (expires_at IS NULL OR expires_at > NOW())
         AND (
           ($3 <> '' AND (client_account_id = $3 OR account_id = $3))
           OR client_id = $2
           OR ($4 <> '' AND UPPER(COALESCE(client_code, '')) = $4)
         )
       ORDER BY created_at DESC`,
      [customer.shop_id, customer.id, accIdStr, cleanCodeUpper]
    );
    const privateCatalogues = (privCatRes.rows || []).map((c) => ({
      ...c,
      public_path: shopSlug ? `/shop/${shopSlug}/catalogue/${c.token}` : `/catalogue/${c.token}`,
    }));

    // 8. Read-only Client Account Statement / Credit & Due Summary
    const partyKeys = [`CLIENT:client:${Number(customer.id)}`];
    if (accIdStr) partyKeys.push(`ACCOUNT:${accIdStr}`);

    const [openingsRes, notesRes, paysRes] = await Promise.all([
      query(
        `SELECT opening_balance FROM accounting_party_openings WHERE shop_id = $1 AND party_key = ANY($2::varchar[])`,
        [customer.shop_id, partyKeys]
      ),
      query(
        `SELECT id, note_no, note_type, linked_voucher_ref, total_amount, paid_amount, reason, status, is_return_note, issue_date, created_at
         FROM accounting_notes
         WHERE shop_id = $1 AND party_type = 'CLIENT' AND client_id = $2
         ORDER BY created_at DESC`,
        [customer.shop_id, customer.id]
      ),
      query(
        `SELECT id, voucher_ref, amount, payment_method, reference_no, payment_date, notes, created_at
         FROM accounting_voucher_payments
         WHERE shop_id = $1 AND party_type = 'CLIENT' AND (client_id = $2 OR party_key = ANY($3::varchar[]))
         ORDER BY created_at DESC`,
        [customer.shop_id, customer.id, partyKeys]
      ),
    ]);

    const offlineSaleVouchers = buildAccountingVouchers({
      stockTransactions: (offlineSalesRes.rows || []).map((r) => ({
        ...r,
        transaction_type: 'SALE',
        client_id: customer.id,
        client_code: customer.client_code,
        hsn_code: r.item_hsn_code || '',
      })),
      accountingNotes: [],
      oldGoldRows: [],
      payments: paysRes.rows || [],
      shopGstin,
      canSeeClientNames: true,
    }).filter((v) => v.voucher_kind === 'SALE_INVOICE');

    const rawOpening =
      (openingsRes.rows || []).reduce((s, r) => s + Number(r.opening_balance || 0), 0) ||
      (String(rawCust.opening_drcr || 'Dr') === 'Cr'
        ? -Number(rawCust.opening_base_amount || rawCust.opening_amount || 0)
        : Number(rawCust.opening_base_amount || rawCust.opening_amount || 0));

    const pendingOnlineOrders = (onlineOrdersRes.rows || [])
      .filter((o) => !o.accounting_invoice_no && String(o.status || '').toUpperCase() !== 'CANCELLED')
      .map((o) => ({
        id: o.id,
        order_number: `ORD-${o.id}`,
        total_amount: Number(o.total_amount || 0),
        payment_status: o.payment_status || 'PENDING',
        status: o.status || 'CONFIRMED',
        offer_note: o.offer_note || '',
        created_at: o.created_at,
      }));

    const accountStatement = buildClientAccountStatement({
      openingBalance: rawOpening,
      creditLimit: Number(rawCust.credit_limit || 0),
      creditDays: Number(rawCust.credit_days || 0),
      currency: rawCust.currency || 'INR',
      saleVouchers: offlineSaleVouchers,
      accountingNotes: notesRes.rows || [],
      payments: paysRes.rows || [],
      pendingStorefrontOrders: pendingOnlineOrders,
    });

    res.json({
      success: true,
      customer,
      cart,
      orders,
      inquiries: enrichedInquiries,
      design_requests: designRequests,
      exclusive_designs: exclusiveDesigns,
      private_catalogues: privateCatalogues,
      shared_catalogues: privateCatalogues,
      approvals,
      account_statement: accountStatement,
    });
  } catch (err) {
    console.error('[getStorefrontCustomerMe Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load profile', error: err.message });
  }
};

export const syncStorefrontCustomerCart = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    if (req.params?.slug) {
      const slugShop = await resolveShopBySlug(req.params.slug);
      if (!slugShop || slugShop.id !== decoded.shopId) {
        return res.status(401).json({ success: false, message: 'Unauthorized storefront context' });
      }
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const syncMode = String(req.body?.mode || 'replace').toLowerCase();
    const topCatalogueMeta = await resolveCatalogueAttribution({
      shopId: decoded.shopId,
      catalogueId: req.body?.catalogue_id,
      catalogueToken: req.body?.source_catalogue_token || req.body?.catalogue_token,
    });

    if (syncMode !== 'merge') {
      await query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [decoded.customerId]);
    }

    for (const entry of items) {
      const itemMeta = await resolveStorefrontItemCandidate({
        shopId: decoded.shopId,
        itemId: entry.item_id,
        skuBomId: entry.sku_bom_id || entry.bom_id,
        sku: entry.sku,
      });
      if (!itemMeta) continue;

      const qty = Math.max(1, Number(entry.quantity || 1));
      const variant = String(entry.selected_variant || '').trim();
      const entryCatMeta =
        entry.catalogue_id || entry.source_catalogue_token || entry.catalogue_token
          ? await resolveCatalogueAttribution({
              shopId: decoded.shopId,
              catalogueId: entry.catalogue_id,
              catalogueToken: entry.source_catalogue_token || entry.catalogue_token,
            })
          : topCatalogueMeta;

      if (
        entryCatMeta?.visibility_mode &&
        (entryCatMeta.visibility_mode !== 'FULL' || Number(itemMeta.selling_price || 0) <= 0)
      ) {
        return res.status(403).json({
          success: false,
          message: 'Pricing is hidden or unavailable for this catalogue piece. Please submit a Quote / Inquiry instead.',
        });
      }

      if (syncMode === 'merge') {
        await query(
          `INSERT INTO storefront_customer_carts (
             shop_id, customer_id, item_id, sku_bom_id, sku, item_name, image_url, unit_price,
             catalogue_id, source_catalogue_token, catalogue_title, quantity, selected_variant, updated_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
           ON CONFLICT (customer_id, item_id, selected_variant)
           DO UPDATE SET quantity = storefront_customer_carts.quantity + EXCLUDED.quantity,
                         catalogue_id = COALESCE(EXCLUDED.catalogue_id, storefront_customer_carts.catalogue_id),
                         source_catalogue_token = COALESCE(EXCLUDED.source_catalogue_token, storefront_customer_carts.source_catalogue_token),
                         catalogue_title = COALESCE(EXCLUDED.catalogue_title, storefront_customer_carts.catalogue_title),
                         unit_price = CASE WHEN EXCLUDED.unit_price > 0 THEN EXCLUDED.unit_price ELSE storefront_customer_carts.unit_price END,
                         updated_at = NOW()`,
          [
            decoded.shopId,
            decoded.customerId,
            itemMeta.canonicalItemId,
            itemMeta.skuBomId,
            itemMeta.sku,
            itemMeta.name,
            itemMeta.image_url,
            itemMeta.selling_price,
            entryCatMeta?.catalogue_id || null,
            entryCatMeta?.source_catalogue_token || null,
            entryCatMeta?.catalogue_title || null,
            qty,
            variant,
          ]
        );
      } else {
        await query(
          `INSERT INTO storefront_customer_carts (
             shop_id, customer_id, item_id, sku_bom_id, sku, item_name, image_url, unit_price,
             catalogue_id, source_catalogue_token, catalogue_title, quantity, selected_variant, updated_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
           ON CONFLICT (customer_id, item_id, selected_variant)
           DO UPDATE SET quantity = EXCLUDED.quantity,
                         catalogue_id = COALESCE(EXCLUDED.catalogue_id, storefront_customer_carts.catalogue_id),
                         source_catalogue_token = COALESCE(EXCLUDED.source_catalogue_token, storefront_customer_carts.source_catalogue_token),
                         catalogue_title = COALESCE(EXCLUDED.catalogue_title, storefront_customer_carts.catalogue_title),
                         updated_at = NOW()`,
          [
            decoded.shopId,
            decoded.customerId,
            itemMeta.canonicalItemId,
            itemMeta.skuBomId,
            itemMeta.sku,
            itemMeta.name,
            itemMeta.image_url,
            itemMeta.selling_price,
            entryCatMeta?.catalogue_id || null,
            entryCatMeta?.source_catalogue_token || null,
            entryCatMeta?.catalogue_title || null,
            qty,
            variant,
          ]
        );
      }
    }

    const cart = await fetchCustomerCart(decoded.customerId);
    res.json({ success: true, cart });
  } catch (err) {
    console.error('[syncStorefrontCustomerCart Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to sync cart', error: err.message });
  }
};

export const checkoutStorefrontCustomerCart = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const { ensureExtendedOrderTables } = await import('../orders/ordersController.js');
    await ensureExtendedOrderTables();

    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const slugShop = await resolveShopBySlug(req.params.slug);
    if (!slugShop || slugShop.id !== decoded.shopId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const custRes = await query(
      `SELECT id AS account_id, client_id AS id, shop_id, client_code, account_name AS full_name, mobile AS phone, offer_note
       FROM shop_accounts WHERE client_id = $1 AND shop_id = $2`,
      [decoded.customerId, decoded.shopId]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }
    const customer = custRes.rows[0];

    const bodyCatMeta = await resolveCatalogueAttribution({
      shopId: decoded.shopId,
      catalogueId: req.body?.catalogue_id,
      catalogueToken: req.body?.source_catalogue_token || req.body?.catalogue_token,
    });

    const directRaw = Array.isArray(req.body?.direct_items) ? req.body.direct_items : [];
    const isDirectOrder = directRaw.length > 0;
    let checkoutItems = [];

    if (isDirectOrder) {
      for (const entry of directRaw) {
        const meta = await resolveStorefrontItemCandidate({
          shopId: decoded.shopId,
          itemId: entry.item_id,
          skuBomId: entry.sku_bom_id || entry.bom_id,
          sku: entry.sku,
        });
        if (!meta) continue;
        if (
          bodyCatMeta?.visibility_mode &&
          (bodyCatMeta.visibility_mode !== 'FULL' || Number(meta.selling_price || 0) <= 0)
        ) {
          return res.status(403).json({
            success: false,
            message: 'Pricing is disabled for this catalogue piece. Please submit a Quote / Inquiry.',
          });
        }
        checkoutItems.push({
          item_id: meta.canonicalItemId,
          sku_bom_id: meta.skuBomId,
          sku: meta.sku,
          name: meta.name,
          category: meta.category,
          metal: meta.metal,
          fineness: meta.fineness,
          gross_wt: meta.gross_wt,
          net_wt: meta.net_wt,
          quantity: Math.max(1, Number(entry.quantity || 1)),
          selling_price: meta.selling_price,
          image_url: meta.image_url,
          selected_variant: String(entry.selected_variant || (bodyCatMeta.catalogue_title ? `Cat:${bodyCatMeta.catalogue_title}` : '')),
          catalogue_id: bodyCatMeta.catalogue_id || null,
          source_catalogue_token: bodyCatMeta.source_catalogue_token || null,
          catalogue_title: bodyCatMeta.catalogue_title || null,
        });
      }
      if (checkoutItems.length === 0) {
        return res.status(400).json({ success: false, message: 'Selected design is unavailable for ordering.' });
      }
    } else {
      checkoutItems = await fetchCustomerCart(customer.id);
      if (checkoutItems.length === 0) {
        return res.status(400).json({ success: false, message: 'Your bag is empty.' });
      }
    }

    const attrMeta = extractAttributionFromItems(checkoutItems, bodyCatMeta);
    const totalAmount = checkoutItems.reduce(
      (sum, item) => sum + Number(item.selling_price || 0) * Number(item.quantity || 1),
      0
    );

    const noteSuffix = req.body?.notes ? ` | Note: ${String(req.body.notes).trim()}` : '';
    const catNotePrefix = attrMeta.catalogue_title && !String(noteSuffix).includes(attrMeta.catalogue_title)
      ? `Catalogue: ${attrMeta.catalogue_title}`
      : '';
    const combinedOfferNote = [customer.offer_note || '', catNotePrefix, req.body?.notes ? `Note: ${String(req.body.notes).trim()}` : '']
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(' | ');

    const actorId = `client-${customer.id}`;
    const orderRes = await query(
      `INSERT INTO storefront_orders (
         shop_id, customer_id, customer_name, customer_phone, items, total_amount, offer_note,
         status, catalogue_id, source_catalogue_token, catalogue_title, created_by_id, created_by_name
       )
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'PENDING_CONFIRMATION',$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        decoded.shopId,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(checkoutItems),
        totalAmount,
        combinedOfferNote,
        attrMeta.catalogue_id,
        attrMeta.source_catalogue_token,
        attrMeta.catalogue_title,
        actorId,
        customer.full_name,
      ]
    );
    const createdOrder = orderRes.rows[0];

    if (!isDirectOrder) {
      await query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [customer.id]);
    }

    const erpOrder = await syncStorefrontOrderToErpOrderAndFms({
      shopId: decoded.shopId,
      storefrontOrder: createdOrder,
      items: checkoutItems,
      customer,
      catalogueMeta: attrMeta,
      actor: { id: actorId, name: customer.full_name },
    }).catch((e) => {
      console.warn('[syncStorefrontOrderToErpOrderAndFms Warning]:', e.message);
      return null;
    });

    await emitFmsDomainEvent({
      shopId: decoded.shopId,
      eventKey: `sf-order-created-${createdOrder.id}`,
      eventType: 'ORDER_CREATED',
      payload: {
        module_key: 'orders',
        entity_type: 'ORDER',
        entity_id: erpOrder?.id || `sf-${createdOrder.id}`,
        entity_ref: erpOrder?.order_no ? `ORD-${erpOrder.order_no}` : `ORD-${createdOrder.id}`,
        category: 'Client Order',
        origin_type: attrMeta.catalogue_id ? 'CATALOGUE' : 'STOREFRONT',
        value_amount: totalAmount,
        catalogue_id: attrMeta.catalogue_id,
        source_catalogue_token: attrMeta.source_catalogue_token,
        title: `${attrMeta.catalogue_id ? 'Catalogue' : 'Storefront'} Order #ORD-${createdOrder.id}`,
        summary: `${customer.client_code || customer.full_name} placed ${checkoutItems.length} item(s) worth ₹${Math.round(totalAmount).toLocaleString('en-IN')}${attrMeta.catalogue_title ? ` from "${attrMeta.catalogue_title}"` : ''}`,
        deep_link: '/production?tab=orders',
      },
      actor: { userId: actorId, full_name: customer.full_name },
    }).catch(() => {});

    const updatedCart = isDirectOrder ? await fetchCustomerCart(customer.id) : [];

    res.status(201).json({
      success: true,
      order: createdOrder,
      erp_order_no: erpOrder?.order_no || null,
      cart: updatedCart,
    });
  } catch (err) {
    console.error('[checkoutStorefrontCustomerCart Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to place order request', error: err.message });
  }
};

export const createStorefrontRazorpayOrder = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Please sign in to proceed to online payment.' });
    }

    const slugShop = await resolveShopBySlug(req.params.slug);
    if (!slugShop || slugShop.id !== decoded.shopId) {
      return res.status(401).json({ success: false, message: 'Unauthorized storefront context.' });
    }

    const settingsRes = await query(
      `SELECT razorpay_key_id, razorpay_key_secret_encrypted, is_enabled
       FROM shop_payment_settings
       WHERE shop_id = $1 LIMIT 1`,
      [slugShop.id]
    );
    const settingsRow = settingsRes.rows[0];
    const keySecret = decryptSecret(settingsRow?.razorpay_key_secret_encrypted);
    if (!settingsRow?.is_enabled || !settingsRow?.razorpay_key_id || !keySecret) {
      return res.status(400).json({
        success: false,
        message: 'Online payment is not enabled for this boutique. Please place an Order Request instead.',
      });
    }

    const custRes = await query(
      `SELECT id AS account_id, client_id AS id, shop_id, account_name AS full_name, email, mobile AS phone, offer_note
       FROM shop_accounts WHERE client_id = $1 AND shop_id = $2`,
      [decoded.customerId, slugShop.id]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Customer account not found.' });
    }
    const customer = custRes.rows[0];
    const cartItems = await fetchCustomerCart(customer.id);
    if (cartItems.length === 0) {
      return res.status(400).json({ success: false, message: 'Your bag is empty.' });
    }

    const totalAmount = cartItems.reduce(
      (sum, item) => sum + Number(item.selling_price || 0) * Number(item.quantity || 1),
      0
    );
    const amountPaise = Math.round(totalAmount * 100);
    if (amountPaise < 100) {
      return res.status(400).json({
        success: false,
        message: 'Minimum payable amount for online checkout is ₹1.00. Please submit an Order Request for zero-priced items.',
      });
    }

    const bodyCatMeta = await resolveCatalogueAttribution({
      shopId: slugShop.id,
      catalogueId: req.body?.catalogue_id,
      catalogueToken: req.body?.source_catalogue_token || req.body?.catalogue_token,
    });
    const attrMeta = extractAttributionFromItems(cartItems, bodyCatMeta);

    const receipt = `str-${slugShop.id.slice(-8)}-${Date.now()}`.slice(0, 40);
    const rzpOrder = await createRazorpayOrderRemote({
      keyId: settingsRow.razorpay_key_id,
      keySecret,
      amountInr: totalAmount,
      currency: 'INR',
      receipt,
      notes: {
        shop_id: slugShop.id,
        customer_id: String(customer.id),
      },
    });

    await query(
      `INSERT INTO storefront_payment_transactions (
        id, shop_id, customer_id, razorpay_order_id, amount_inr, amount_paise, currency, items_json, notes,
        catalogue_id, source_catalogue_token, catalogue_title, status
      ) VALUES ($1,$2,$3,$4,$5,$6,'INR',$7::jsonb,$8,$9,$10,$11,'CREATED')`,
      [
        crypto.randomUUID(),
        slugShop.id,
        customer.id,
        rzpOrder.id,
        totalAmount,
        amountPaise,
        JSON.stringify(cartItems),
        String(req.body?.notes || '').trim(),
        attrMeta.catalogue_id,
        attrMeta.source_catalogue_token,
        attrMeta.catalogue_title,
      ]
    );

    res.status(201).json({
      success: true,
      key_id: settingsRow.razorpay_key_id,
      razorpay_order_id: rzpOrder.id,
      amount_paise: rzpOrder.amount || amountPaise,
      amount_inr: totalAmount,
      currency: rzpOrder.currency || 'INR',
      shop_name: slugShop.name,
      customer: {
        name: customer.full_name,
        email: customer.email || '',
        contact: customer.phone || '',
      },
    });
  } catch (err) {
    console.error('[createStorefrontRazorpayOrder Error]:', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to initiate payment' });
  }
};

export const verifyStorefrontRazorpayPayment = async (req, res) => {
  const client = await getClient();
  try {
    await ensureStorefrontCustomerTables();
    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const slugShop = await resolveShopBySlug(req.params.slug);
    if (!slugShop || slugShop.id !== decoded.shopId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, notes = '' } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, message: 'Missing Razorpay payment verification fields.' });
    }

    const settingsRes = await query(
      `SELECT razorpay_key_secret_encrypted FROM shop_payment_settings WHERE shop_id = $1 LIMIT 1`,
      [slugShop.id]
    );
    const keySecret = decryptSecret(settingsRes.rows[0]?.razorpay_key_secret_encrypted);
    if (!keySecret) {
      return res.status(400).json({ success: false, message: 'Shop payment secret is not configured.' });
    }

    const valid = verifyRazorpayPaymentSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      keySecret,
    });
    if (!valid) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature.' });
    }

    await client.query('BEGIN');
    const txnRes = await client.query(
      `SELECT * FROM storefront_payment_transactions
       WHERE shop_id = $1 AND customer_id = $2 AND razorpay_order_id = $3
       LIMIT 1 FOR UPDATE`,
      [slugShop.id, decoded.customerId, razorpay_order_id]
    );
    if (txnRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Matching Razorpay checkout transaction not found.' });
    }
    const txn = txnRes.rows[0];
    if (txn.status === 'CAPTURED' && txn.storefront_order_id) {
      const existingOrderRes = await client.query(
        `SELECT * FROM storefront_orders WHERE id = $1 AND shop_id = $2`,
        [txn.storefront_order_id, slugShop.id]
      );
      await client.query('COMMIT');
      return res.json({
        success: true,
        order: existingOrderRes.rows[0] || null,
        cart: [],
      });
    }

    const custRes = await client.query(
      `SELECT id AS account_id, client_id AS id, shop_id, client_code, account_name AS full_name, mobile AS phone, offer_note
       FROM shop_accounts WHERE client_id = $1 AND shop_id = $2`,
      [decoded.customerId, slugShop.id]
    );
    const customer = custRes.rows[0];
    const itemsSnapshot = Array.isArray(txn.items_json) && txn.items_json.length > 0
      ? txn.items_json
      : await fetchCustomerCart(customer.id);
    const attrMeta = extractAttributionFromItems(itemsSnapshot, {
      catalogue_id: txn.catalogue_id || null,
      source_catalogue_token: txn.source_catalogue_token || null,
      catalogue_title: txn.catalogue_title || null,
    });

    const noteCombined = [customer.offer_note || '', attrMeta.catalogue_title ? `Catalogue: ${attrMeta.catalogue_title}` : '', txn.notes || notes || '']
      .map((s) => String(s).trim())
      .filter(Boolean)
      .join(' | ');

    const actorId = `client-${customer.id}`;
    const orderRes = await client.query(
      `INSERT INTO storefront_orders (
        shop_id, customer_id, customer_name, customer_phone, items, total_amount,
        offer_note, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id,
        catalogue_id, source_catalogue_token, catalogue_title, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'CONFIRMED','RAZORPAY','PAID',$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        slugShop.id,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(itemsSnapshot),
        Number(txn.amount_inr || 0),
        noteCombined,
        razorpay_order_id,
        razorpay_payment_id,
        attrMeta.catalogue_id,
        attrMeta.source_catalogue_token,
        attrMeta.catalogue_title,
        actorId,
        customer.full_name,
      ]
    );
    const order = orderRes.rows[0];

    const invoiceNo = await linkPaidStorefrontOrderToAccounting({
      dbQuery: (sql, params) => client.query(sql, params),
      shopId: slugShop.id,
      order,
      customer,
      cartItems: itemsSnapshot,
      razorpayPaymentId: razorpay_payment_id,
    });

    await client.query(
      `UPDATE storefront_orders SET accounting_invoice_no = $1 WHERE id = $2`,
      [invoiceNo, order.id]
    );
    await client.query(
      `UPDATE storefront_payment_transactions
       SET status = 'CAPTURED', storefront_order_id = $1, razorpay_payment_id = $2, razorpay_signature = $3, paid_at = NOW()
       WHERE id = $4`,
      [order.id, razorpay_payment_id, razorpay_signature, txn.id]
    );
    await client.query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [customer.id]);

    const finalOrderRes = await client.query(`SELECT * FROM storefront_orders WHERE id = $1`, [order.id]);
    await client.query('COMMIT');

    const { ensureExtendedOrderTables } = await import('../orders/ordersController.js');
    await ensureExtendedOrderTables();
    const erpOrd = await syncStorefrontOrderToErpOrderAndFms({
      shopId: slugShop.id,
      storefrontOrder: finalOrderRes.rows[0] || order,
      items: itemsSnapshot,
      customer,
      catalogueMeta: attrMeta,
      actor: { id: actorId, name: customer.full_name },
    }).catch(() => null);

    await emitFmsDomainEvent({
      shopId: slugShop.id,
      eventKey: `sf-rzp-order-${order.id}`,
      eventType: 'ORDER_CREATED',
      payload: {
        module_key: 'orders',
        entity_type: 'ORDER',
        entity_id: erpOrd?.id || `sf-${order.id}`,
        entity_ref: erpOrd?.order_no ? `ORD-${erpOrd.order_no}` : `ORD-${order.id}`,
        category: 'Client Order',
        origin_type: attrMeta.catalogue_id ? 'CATALOGUE' : 'STOREFRONT',
        value_amount: Number(txn.amount_inr || 0),
        catalogue_id: attrMeta.catalogue_id,
        source_catalogue_token: attrMeta.source_catalogue_token,
        title: `Paid ${attrMeta.catalogue_id ? 'Catalogue' : 'Storefront'} Order #ORD-${order.id}`,
        summary: `${customer.client_code || customer.full_name} paid ₹${Math.round(Number(txn.amount_inr || 0)).toLocaleString('en-IN')}${attrMeta.catalogue_title ? ` from "${attrMeta.catalogue_title}"` : ''}`,
        deep_link: '/production?tab=orders',
      },
      actor: { userId: actorId, full_name: customer.full_name },
    }).catch(() => {});

    res.json({
      success: true,
      message: 'Payment verified & order confirmed!',
      order: finalOrderRes.rows[0],
      invoice_no: invoiceNo,
      cart: [],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[verifyStorefrontRazorpayPayment Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to verify payment', error: err.message });
  } finally {
    client.release();
  }
};

export const getShopStorefrontCustomers = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shopId = req.shopId;
    if (!shopId) {
      return res.status(400).json({ success: false, message: 'Shop ID context missing' });
    }

    await syncOfflineSalesIntoClients(shopId);
    const canSeeNames = isClientPiiAuthorized(req.user);

    const customersRes = await query(
      `SELECT id AS account_id, client_id, account_code, shop_id, client_code,
              account_name, email, login_id, mobile, billing_city, preference, client_source,
              opening_amount, opening_base_amount, opening_drcr, gstin, is_active,
              offer_note, offer_updated_at, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at,
              (password_hash IS NOT NULL AND (COALESCE(login_id, '') <> '' OR COALESCE(email, '') <> '')) AS has_portal_credentials
       FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
       ORDER BY created_at DESC`,
      [shopId]
    );

    const cartsRes = await query(
      `SELECT c.customer_id, c.item_id, c.sku_bom_id, c.quantity, c.selected_variant, c.updated_at,
              c.catalogue_id, c.source_catalogue_token, c.catalogue_title,
              COALESCE(NULLIF(c.item_name, ''), i.name, b.item_name, b.sku, 'Item') AS name,
              COALESCE(NULLIF(c.sku, ''), i.sku, b.sku, '') AS sku,
              COALESCE(NULLIF(c.unit_price, 0), i.selling_price, b.selling_price, 0) AS selling_price,
              COALESCE(NULLIF(c.image_url, ''), i.image_url, (b.images->>0), '') AS image_url,
              COALESCE(i.category, b.category, 'Jewellery') AS category
       FROM storefront_customer_carts c
       LEFT JOIN inventory_items i ON i.id = c.item_id
       LEFT JOIN production_sku_boms b ON b.shop_id = c.shop_id
         AND (b.id = c.sku_bom_id OR b.id = c.item_id OR (COALESCE(c.sku, '') <> '' AND UPPER(TRIM(b.sku)) = UPPER(TRIM(c.sku))))
       WHERE c.shop_id = $1
       ORDER BY c.updated_at DESC`,
      [shopId]
    );

    const offlineStatsRes = await query(
      `SELECT client_id, COUNT(DISTINCT COALESCE(invoice_no, id))::int AS purchase_count,
              COALESCE(SUM(total_amount), 0)::numeric AS total_spent
       FROM stock_transactions
       WHERE shop_id = $1 AND transaction_type = 'SALE' AND client_id IS NOT NULL
       GROUP BY client_id`,
      [shopId]
    );
    const offlineStatsMap = new Map(offlineStatsRes.rows.map((r) => [Number(r.client_id), r]));

    const onlineStatsRes = await query(
      `SELECT customer_id, COUNT(*)::int AS order_count, COALESCE(SUM(total_amount), 0)::numeric AS total_spent
       FROM storefront_orders
       WHERE shop_id = $1 AND customer_id IS NOT NULL
       GROUP BY customer_id`,
      [shopId]
    );
    const onlineStatsMap = new Map(onlineStatsRes.rows.map((r) => [Number(r.customer_id), r]));

    const cartsByCustomer = {};
    (cartsRes.rows || []).forEach((row) => {
      if (!cartsByCustomer[row.customer_id]) {
        cartsByCustomer[row.customer_id] = [];
      }
      cartsByCustomer[row.customer_id].push(row);
    });

    const customers = [];
    for (const cust of customersRes.rows || []) {
      let cid = cust.client_id ? Number(cust.client_id) : null;
      let cCode = cust.client_code || '';
      if (!cid) {
        cid = await allocateNextClientIntegerId();
        cCode = cCode || (await generateNextClientCode(shopId));
        await query(
          `UPDATE shop_accounts SET client_id = COALESCE(client_id, $1), client_code = COALESCE(NULLIF(client_code, ''), $2) WHERE id = $3`,
          [cid, cCode, cust.account_id]
        );
      }
      const cartItems = cartsByCustomer[cid] || [];
      const cartTotal = cartItems.reduce(
        (sum, item) => sum + Number(item.selling_price || 0) * Number(item.quantity || 1),
        0
      );
      const lastUpdated = cartItems.length > 0 ? cartItems[0].updated_at : null;
      const off = offlineStatsMap.get(cid) || { purchase_count: 0, total_spent: 0 };
      const onl = onlineStatsMap.get(cid) || { order_count: 0, total_spent: 0 };
      const code = cCode || `CL-${1000 + cid}`;
      customers.push({
        id: cid,
        account_id: cust.account_id,
        account_code: cust.account_code || '',
        shop_id: cust.shop_id,
        client_code: code,
        full_name: canSeeNames ? cust.account_name : code,
        email: canSeeNames ? cust.email || '' : '',
        phone: canSeeNames ? cust.mobile || '' : '',
        city: cust.billing_city || '',
        preference: cust.preference || '',
        client_source: cust.client_source || 'OFFLINE',
        user_id: canSeeNames ? cust.login_id || '' : '',
        login_id: canSeeNames ? cust.login_id || '' : '',
        opening_amount: Number(cust.opening_amount || 0),
        opening_base_amount: Number(cust.opening_base_amount || 0),
        opening_drcr: cust.opening_drcr || 'Dr',
        gstin: canSeeNames ? cust.gstin || '' : '',
        is_active: cust.is_active !== false,
        offer_note: cust.offer_note || '',
        offer_updated_at: cust.offer_updated_at || null,
        created_by_id: cust.created_by_id,
        created_by_name: cust.created_by_name,
        created_at: cust.created_at,
        updated_by_id: cust.updated_by_id,
        updated_by_name: cust.updated_by_name,
        updated_at: cust.updated_at,
        has_portal_credentials: Boolean(cust.has_portal_credentials),
        cart_items: cartItems,
        cart_total: cartTotal,
        cart_count: cartItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0),
        cart_updated_at: lastUpdated,
        offline_purchase_count: Number(off.purchase_count || 0),
        online_order_count: Number(onl.order_count || 0),
        lifetime_value: Number(off.total_spent || 0) + Number(onl.total_spent || 0),
      });
    }

    const suggested_next_client_code = await generateNextClientCode(shopId);
    res.json({ success: true, customers, suggested_next_client_code, can_view_names: canSeeNames });
  } catch (err) {
    console.error('[getShopStorefrontCustomers Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load clients', error: err.message });
  }
};

export const createUnifiedClient = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shopId = req.shopId;
    const {
      full_name,
      client_code = '',
      phone = '',
      email = '',
      city = '',
      preference = '',
      client_source = 'OFFLINE',
      user_id = '',
      password = '',
    } = req.body || {};

    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({ success: false, message: 'Client name is required.' });
    }

    const cleanCode = client_code
      ? String(client_code).toUpperCase().trim().replace(/\s+/g, '-')
      : await generateNextClientCode(shopId);

    const dupCode = await query(
      `SELECT id FROM shop_accounts WHERE shop_id = $1 AND UPPER(COALESCE(client_code, '')) = UPPER($2)`,
      [shopId, cleanCode]
    );
    if (dupCode.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Client Code "${cleanCode}" is already in use in this shop.`,
      });
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const cleanUserId = user_id ? String(user_id).trim() : (cleanEmail || null);

    if (cleanUserId) {
      const dup = await query(
        `SELECT id FROM shop_accounts
         WHERE shop_id = $1
           AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
           AND (LOWER(COALESCE(login_id, '')) = LOWER($2) OR LOWER(COALESCE(email, '')) = LOWER($2))`,
        [shopId, cleanUserId]
      );
      if (dup.rowCount > 0) {
        return res.status(409).json({ success: false, message: 'A client with this Client Portal Login / Email already exists in this shop.' });
      }
    }

    if (password && String(password).length < 4) {
      return res.status(400).json({ success: false, message: 'Password must be at least 4 characters.' });
    }

    const passwordHash = password ? hashPassword(password) : null;
    const nextClientId = await allocateNextClientIntegerId();
    const { nextSeq, nextCode } = await generateNextAccountSeqAndCode(shopId);

    const actor = getAuditActor(req);
    const inserted = await query(
      `INSERT INTO shop_accounts (
         id, shop_id, account_seq, account_code, account_name, account_group, account_type,
         client_id, client_code, email, login_id, mobile, billing_city, preference, client_source, password_hash, is_active,
         created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,'SUNDRY_DEBTORS','CLIENT',$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE,$15,$16)
       RETURNING *`,
      [
        crypto.randomUUID(),
        shopId,
        nextSeq,
        nextCode,
        String(full_name).trim(),
        nextClientId,
        cleanCode,
        cleanEmail,
        cleanUserId,
        String(phone || '').trim() || null,
        String(city || '').trim() || null,
        String(preference || '').trim() || null,
        String(client_source || 'OFFLINE').trim().toUpperCase(),
        passwordHash,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({
      success: true,
      client: sanitizePublicClientRow(inserted.rows[0]),
    });
  } catch (err) {
    console.error('[createUnifiedClient Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create client', error: err.message });
  }
};

export const updateUnifiedClient = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    await ensureSkuBomTables();
    await ensureProductionTables();
    const shopId = req.shopId;
    const rawParam = String(req.params.customerId || '').trim();
    const numericCid = /^\d+$/.test(rawParam) ? Number(rawParam) : null;
    const { client_code, full_name, phone, email, city, preference } = req.body || {};

    const curRes = await query(
      `SELECT * FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND (id = $2 OR ($3::int IS NOT NULL AND client_id = $3))
       LIMIT 1`,
      [shopId, rawParam, numericCid]
    );
    if (curRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client not found in this shop.' });
    }
    const cur = curRes.rows[0];
    const customerId = cur.client_id ? Number(cur.client_id) : await allocateNextClientIntegerId();
    const nextCode =
      client_code !== undefined && String(client_code).trim() !== ''
        ? String(client_code).toUpperCase().trim().replace(/\s+/g, '-')
        : cur.client_code;

    if (nextCode) {
      const dupCode = await query(
        `SELECT id FROM shop_accounts
         WHERE shop_id = $1 AND id <> $2 AND UPPER(COALESCE(client_code, '')) = UPPER($3)`,
        [shopId, cur.id, nextCode]
      );
      if (dupCode.rowCount > 0) {
        return res.status(409).json({
          success: false,
          message: `Client Code "${nextCode}" is already assigned to another client.`,
        });
      }
    }

    const nextName =
      full_name !== undefined && String(full_name).trim() !== ''
        ? String(full_name).trim()
        : cur.account_name;

    const updActor = getAuditActor(req);
    const updated = await query(
      `UPDATE shop_accounts
       SET client_id = COALESCE(client_id, $11),
           client_code = $1,
           account_name = $2,
           mobile = COALESCE($3, mobile),
           email = COALESCE($4, email),
           billing_city = COALESCE($5, billing_city),
           preference = COALESCE($6, preference),
           updated_by_id = $9,
           updated_by_name = $10,
           updated_at = NOW()
       WHERE id = $7 AND shop_id = $8
       RETURNING *`,
      [
        nextCode,
        nextName,
        phone !== undefined ? (String(phone).trim() || null) : null,
        email !== undefined ? (String(email).trim().toLowerCase() || null) : null,
        city !== undefined ? (String(city).trim() || null) : null,
        preference !== undefined ? (String(preference).trim() || null) : null,
        cur.id,
        shopId,
        updActor.id,
        updActor.name,
        customerId,
      ]
    );

    // Keep linked records consistent with updated code & name
    await query(
      `UPDATE production_sku_boms
       SET assigned_client_code = $1, assigned_client_name = $2
       WHERE shop_id = $3 AND assigned_client_id = $4`,
      [nextCode, nextName, shopId, customerId]
    );
    await query(
      `UPDATE inventory_items
       SET assigned_client_code = $1, assigned_client_name = $2
       WHERE shop_id = $3 AND assigned_client_id = $4`,
      [nextCode, nextName, shopId, customerId]
    );
    await query(
      `UPDATE production_orders
       SET client_code = $1, client_name = $2
       WHERE shop_id = $3 AND client_id = $4`,
      [nextCode, nextName, shopId, customerId]
    );
    await query(
      `UPDATE production_jobs
       SET client_code = $1, client_name = $2
       WHERE shop_id = $3 AND client_id = $4`,
      [nextCode, nextName, shopId, customerId]
    );

    res.json({ success: true, client: sanitizePublicClientRow(updated.rows[0]) });
  } catch (err) {
    console.error('[updateUnifiedClient Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update client', error: err.message });
  }
};

export const getClientPassport = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    await ensureSkuBomTables();
    await ensureDesignCatalogueTables();
    await ensureProductionTables();

    const shopId = req.shopId;
    const rawParam = String(req.params.customerId || '').trim();
    const numericCid = /^\d+$/.test(rawParam) ? Number(rawParam) : null;
    const canSeeNames = isClientPiiAuthorized(req.user);

    const custRes = await query(
      `SELECT *,
              (password_hash IS NOT NULL AND (COALESCE(login_id, '') <> '' OR COALESCE(email, '') <> '')) AS has_portal_credentials
       FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND (id = $2 OR ($3::int IS NOT NULL AND client_id = $3))
       LIMIT 1`,
      [shopId, rawParam, numericCid]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client not found in this shop.' });
    }

    const rawCust = custRes.rows[0];
    const clientId = rawCust.client_id ? Number(rawCust.client_id) : await allocateNextClientIntegerId();
    const cleanCode = rawCust.client_code || `CL-${1000 + clientId}`;
    const fullName = rawCust.account_name || '';
    const clientSummary = {
      id: clientId,
      account_id: rawCust.id,
      account_code: rawCust.account_code || '',
      shop_id: rawCust.shop_id,
      client_code: cleanCode,
      full_name: canSeeNames ? fullName : cleanCode,
      email: canSeeNames ? rawCust.email || '' : '',
      phone: canSeeNames ? rawCust.mobile || '' : '',
      user_id: canSeeNames ? rawCust.login_id || '' : '',
      login_id: canSeeNames ? rawCust.login_id || '' : '',
      city: rawCust.billing_city || '',
      preference: rawCust.preference || '',
      client_source: rawCust.client_source || 'OFFLINE',
      offer_note: rawCust.offer_note || '',
      has_portal_credentials: Boolean(rawCust.has_portal_credentials),
      created_at: rawCust.created_at,
    };

    // 1. Cart
    const cart = await fetchCustomerCart(clientId);

    // 2. Orders & Purchase History
    const cleanPhone = normalizePhoneDigits(rawCust.mobile || '');
    const [onlineOrdRes, offlineSalesRes] = await Promise.all([
      query(
        `SELECT id, items, total_amount, offer_note, status, catalogue_id, source_catalogue_token, catalogue_title, created_at
         FROM storefront_orders
         WHERE shop_id = $1 AND customer_id = $2
         ORDER BY created_at DESC`,
        [shopId, clientId]
      ),
      query(
        `SELECT t.id, t.invoice_no, t.quantity, t.unit_price, t.total_amount, t.payment_method,
                t.notes, t.transaction_date, i.sku, i.name AS item_name, i.image_url, i.category
         FROM stock_transactions t
         LEFT JOIN inventory_items i ON i.id = t.item_id
         WHERE t.shop_id = $1
           AND t.transaction_type = 'SALE'
           AND (
             t.client_id = $2
             OR ($3 <> '' AND REGEXP_REPLACE(COALESCE(t.party_contact, ''), '[^0-9]', '', 'g') = $3)
             OR ($4 <> '' AND LOWER(TRIM(COALESCE(t.party_name, ''))) = LOWER(TRIM($4)))
           )
         ORDER BY t.transaction_date DESC`,
        [shopId, clientId, cleanPhone, fullName]
      ),
    ]);

    const offlineGrouped = new Map();
    for (const row of offlineSalesRes.rows || []) {
      const key = row.invoice_no || `TXN-${row.id}`;
      if (!offlineGrouped.has(key)) {
        offlineGrouped.set(key, {
          id: `offline-${key}`,
          order_source: 'OFFLINE',
          order_number: key,
          status: 'COMPLETED',
          payment_method: row.payment_method || 'SHOWROOM',
          notes: row.notes || '',
          created_at: row.transaction_date,
          items: [],
          total_amount: 0,
        });
      }
      const g = offlineGrouped.get(key);
      g.items.push({
        sku: row.sku || '',
        name: row.item_name || 'Showroom Piece',
        quantity: Number(row.quantity || 1),
        selling_price: Number(row.unit_price || 0),
        image_url: row.image_url || '',
      });
      g.total_amount += Number(row.total_amount || 0);
    }

    const orders = [
      ...(onlineOrdRes.rows || []).map((o) => ({
        id: `online-${o.id}`,
        order_source: 'ONLINE',
        order_number: `ORD-${o.id}`,
        status: o.status || 'CONFIRMED',
        payment_method: o.catalogue_id || o.source_catalogue_token ? 'Catalogue' : 'Storefront',
        catalogue_id: o.catalogue_id || null,
        source_catalogue_token: o.source_catalogue_token || null,
        catalogue_title: o.catalogue_title || null,
        offer_note: o.offer_note || '',
        created_at: o.created_at,
        items: Array.isArray(o.items) ? o.items : [],
        total_amount: Number(o.total_amount || 0),
      })),
      ...Array.from(offlineGrouped.values()),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    // 3. Pending / WIP Orders (linked production jobs & orders)
    const [prodOrdersRes, prodJobsRes] = await Promise.all([
      query(
        `SELECT * FROM production_orders
         WHERE shop_id = $1
           AND (
             client_id = $2
             OR UPPER(COALESCE(client_code, '')) = UPPER($3)
             OR ($4 <> '' AND LOWER(TRIM(COALESCE(client_name, ''))) = LOWER(TRIM($4)))
           )
         ORDER BY created_at DESC`,
        [shopId, clientId, cleanCode, fullName]
      ),
      query(
        `SELECT j.* FROM production_jobs j
         WHERE j.shop_id = $1
           AND (
             j.client_id = $2
             OR UPPER(COALESCE(j.client_code, '')) = UPPER($3)
             OR ($4 <> '' AND LOWER(TRIM(COALESCE(j.client_name, ''))) = LOWER(TRIM($4)))
           )
         ORDER BY j.created_at DESC`,
        [shopId, clientId, cleanCode, fullName]
      ),
    ]);

    const wip_orders = [
      ...(prodJobsRes.rows || []).map((j) => {
        const seq = Array.isArray(j.process_sequence) ? j.process_sequence : [];
        const idx = Math.min(Math.max(0, Number(j.current_process_idx || 0)), Math.max(0, seq.length - 1));
        return {
          uid: `job-${j.id}`,
          kind: 'PRODUCTION_JOB',
          job_no: j.job_no,
          order_no: j.order_no,
          sku: j.sku,
          item_name: j.item_name || j.sku,
          metal: j.metal,
          pcs: j.job_pcs,
          status: j.status || 'IN_PROGRESS',
          qc_status: j.qc_status || 'PENDING',
          current_stage: seq[idx] || 'PENDING',
          process_sequence: seq,
          current_karigar: j.current_karigar || '',
          del_date: j.del_date || null,
          client_code: j.client_code || cleanCode,
          client_name: canSeeNames ? j.client_name || fullName : cleanCode,
          created_at: j.created_at,
        };
      }),
      ...(prodOrdersRes.rows || [])
        .filter((po) => !(prodJobsRes.rows || []).some((j) => j.order_id === po.id))
        .map((po) => ({
          uid: `po-${po.id}`,
          kind: 'PRODUCTION_ORDER',
          job_no: null,
          order_no: po.order_no,
          sku: 'Pending Allocation',
          item_name: po.remarks || po.order_type || 'Production Order',
          metal: '',
          pcs: 1,
          status: po.status || 'PENDING',
          current_stage: 'AWAITING_JOB',
          process_sequence: [],
          del_date: po.del_date || null,
          client_code: po.client_code || cleanCode,
          client_name: canSeeNames ? po.client_name || fullName : cleanCode,
          created_at: po.created_at,
        })),
    ];

    // 4. Custom Designs / Inquiries
    const inqRes = await query(
      `SELECT id, customer_id, customer_name, email, phone, subject, message, status, owner_reply, reference_image,
              sku, catalogue_id, source_catalogue_token, catalogue_title, created_at
       FROM storefront_inquiries
       WHERE shop_id = $1
         AND (
           customer_id = $2
           OR ($3 <> '' AND LOWER(COALESCE(email, '')) = LOWER($3))
           OR ($4 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $4)
         )
       ORDER BY created_at DESC`,
      [shopId, clientId, rawCust.email || '', cleanPhone]
    );

    const custom_designs = (inqRes.rows || []).map((inq) => ({
      ...inq,
      customer_name: canSeeNames ? inq.customer_name : cleanCode,
      email: canSeeNames ? inq.email || '' : '',
      phone: canSeeNames ? inq.phone || '' : '',
    }));

    // 5. Assigned SKUs & Catalogues
    const assignedSkuRes = await query(
      `SELECT b.id, b.sku, b.design_no, b.item_name, b.category, b.metal, b.fineness,
              b.gross_wt, b.net_wt, b.is_public, b.assigned_client_id, b.assigned_client_code,
              b.assigned_client_name, b.selling_price AS bom_selling_price, b.images,
              inv.id AS linked_item_id, inv.selling_price AS inv_selling_price,
              inv.image_url AS inv_image_url, inv.images AS inv_images, inv.current_stock
       FROM production_sku_boms b
       LEFT JOIN LATERAL (
         SELECT id, selling_price, image_url, images, current_stock
         FROM inventory_items i
         WHERE i.shop_id = b.shop_id
           AND (i.id = b.inventory_item_id OR UPPER(TRIM(i.sku)) = UPPER(TRIM(b.sku)))
         ORDER BY i.created_at DESC
         LIMIT 1
       ) inv ON TRUE
       WHERE b.shop_id = $1
         AND (
           b.assigned_client_id = $2
           OR UPPER(COALESCE(b.assigned_client_code, '')) = UPPER($3)
         )
       ORDER BY b.updated_at DESC`,
      [shopId, clientId, cleanCode]
    );

    const assigned_skus = (assignedSkuRes.rows || []).map((r) => ({
      id: r.id,
      sku: r.sku,
      design_no: r.design_no || '',
      item_name: r.item_name || r.sku,
      category: r.category || 'Jewellery',
      metal: r.metal || '',
      fineness: r.fineness || '',
      gross_wt: Number(r.gross_wt || 0),
      net_wt: Number(r.net_wt || 0),
      selling_price: Number(r.inv_selling_price || r.bom_selling_price || 0),
      in_stock: Number(r.current_stock || 0) > 0,
      is_public: r.is_public !== false,
      assigned_client_code: r.assigned_client_code || cleanCode,
      assigned_client_name: canSeeNames ? r.assigned_client_name || fullName : cleanCode,
      images: Array.from(
        new Set(
          [
            ...(Array.isArray(r.images) ? r.images : []),
            r.inv_image_url,
            ...(Array.isArray(r.inv_images) ? r.inv_images : []),
          ].filter(Boolean)
        )
      ),
    }));

    const sharesRes = await query(
      `SELECT dcs.id, dcs.token, dcs.title, dcs.filters_json, dcs.sku_snapshot, dcs.expires_at, dcs.is_active, dcs.view_count, dcs.created_at,
              (SELECT COUNT(*)::int FROM storefront_orders so WHERE so.shop_id = dcs.shop_id AND (so.catalogue_id = dcs.id OR so.source_catalogue_token = dcs.token)) AS conversion_order_count,
              (SELECT COUNT(*)::int FROM storefront_inquiries si WHERE si.shop_id = dcs.shop_id AND (si.catalogue_id = dcs.id OR si.source_catalogue_token = dcs.token)) AS conversion_inquiry_count
       FROM design_catalogue_shares dcs
       WHERE dcs.shop_id = $1
       ORDER BY dcs.created_at DESC
       LIMIT 50`,
      [shopId]
    );
    const assignedSkuSet = new Set(assigned_skus.map((s) => String(s.sku || '').toUpperCase()));
    const now = Date.now();
    const catalogue_shares = (sharesRes.rows || [])
      .filter((sh) => {
        const fc = String(sh.filters_json?.client_code || '').toUpperCase();
        const titleHit = String(sh.title || '').toUpperCase().includes(cleanCode.toUpperCase());
        const snapHit =
          Array.isArray(sh.sku_snapshot) &&
          sh.sku_snapshot.some((item) => assignedSkuSet.has(String(item.sku || '').toUpperCase()));
        return fc === cleanCode.toUpperCase() || titleHit || snapHit;
      })
      .map((sh) => ({
        id: sh.id,
        token: sh.token,
        title: sh.title,
        item_count: Array.isArray(sh.sku_snapshot) ? sh.sku_snapshot.length : 0,
        expires_at: sh.expires_at,
        is_expired: !sh.is_active || new Date(sh.expires_at).getTime() <= now,
        view_count: sh.view_count || 0,
        conversion_order_count: Number(sh.conversion_order_count || 0),
        conversion_inquiry_count: Number(sh.conversion_inquiry_count || 0),
        public_path: `/catalogue/${sh.token}`,
      }));

    res.json({
      success: true,
      can_view_names: canSeeNames,
      client: clientSummary,
      cart,
      orders,
      wip_orders,
      custom_designs,
      assigned_skus,
      catalogue_shares,
    });
  } catch (err) {
    console.error('[getClientPassport Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load Client Passport', error: err.message });
  }
};

export const updateClientCredentials = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shopId = req.shopId;
    const rawParam = String(req.params.customerId || req.params.id || '').trim();
    const numericCid = /^\d+$/.test(rawParam) ? Number(rawParam) : null;
    const { user_id, login_id, password } = req.body || {};

    if (!rawParam) {
      return res.status(400).json({ success: false, message: 'Invalid client ID.' });
    }

    const existingRes = await query(
      `SELECT * FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND (id = $2 OR ($3::int IS NOT NULL AND client_id = $3))
       LIMIT 1`,
      [shopId, rawParam, numericCid]
    );
    if (existingRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client not found in this shop.' });
    }

    const existing = existingRes.rows[0];
    const requestedLogin = login_id !== undefined ? login_id : user_id;
    const nextUserId =
      requestedLogin !== undefined && String(requestedLogin).trim() !== ''
        ? String(requestedLogin).trim()
        : existing.login_id || existing.email || '';

    if (!nextUserId) {
      return res.status(400).json({ success: false, message: 'Client Portal Login is required for client login.' });
    }

    const dup = await query(
      `SELECT id FROM shop_accounts
       WHERE shop_id = $1 AND id <> $2
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND (LOWER(COALESCE(login_id, '')) = LOWER($3) OR LOWER(COALESCE(email, '')) = LOWER($3))`,
      [shopId, existing.id, nextUserId]
    );
    if (dup.rowCount > 0) {
      return res.status(409).json({ success: false, message: 'This Client Portal Login is already assigned to another client.' });
    }

    let nextPasswordHash = existing.password_hash;
    if (password !== undefined && String(password) !== '') {
      if (String(password).length < 4) {
        return res.status(400).json({ success: false, message: 'Password must be at least 4 characters.' });
      }
      nextPasswordHash = hashPassword(password);
    } else if (!existing.password_hash) {
      return res.status(400).json({ success: false, message: 'Password is required when setting credentials for the first time.' });
    }

    const credActor = getAuditActor(req);
    const updated = await query(
      `UPDATE shop_accounts
       SET login_id = $1, password_hash = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [nextUserId, nextPasswordHash, existing.id, shopId, credActor.id, credActor.name]
    );

    res.json({
      success: true,
      message: 'Client portal credentials saved.',
      client: sanitizePublicClientRow(updated.rows[0]),
    });
  } catch (err) {
    console.error('[updateClientCredentials Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update client credentials', error: err.message });
  }
};

export const createPublicStorefrontInquiry = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shop = await resolveShopBySlug(req.params.slug);
    if (!shop) {
      return res.status(404).json({ success: false, message: 'Boutique storefront not found.' });
    }

    const authCustomer = extractCustomerFromAuth(req);
    let authedRow = null;
    if (authCustomer && authCustomer.shopId === shop.id) {
      const accRes = await query(
        `SELECT client_id AS id, client_code, account_name AS full_name, email, mobile AS phone
         FROM shop_accounts WHERE client_id = $1 AND shop_id = $2 LIMIT 1`,
        [authCustomer.customerId, shop.id]
      );
      if (accRes.rowCount > 0) authedRow = accRes.rows[0];
    }

    const {
      customer_id = null,
      customer_name = '',
      email = '',
      phone = '',
      item_id = null,
      sku_bom_id = null,
      sku = '',
      catalogue_id = null,
      source_catalogue_token = '',
      catalogue_token = '',
      subject = '',
      message,
      reference_image = '',
    } = req.body || {};

    const resolvedCustId = authedRow?.id || (customer_id ? Number(customer_id) : null);
    const resolvedName = String(customer_name || authedRow?.full_name || '').trim();
    const resolvedEmail = String(email || authedRow?.email || '').trim();
    const resolvedPhone = String(phone || authedRow?.phone || (authedRow ? authedRow.client_code || 'Portal Client' : '')).trim();

    if (!resolvedName) {
      return res.status(400).json({ success: false, message: 'Name is required.' });
    }
    if (!resolvedPhone) {
      return res.status(400).json({ success: false, message: 'Phone / WhatsApp is required.' });
    }
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Message is required.' });
    }

    const catAttr = await resolveCatalogueAttribution({
      shopId: shop.id,
      catalogueId: catalogue_id,
      catalogueToken: source_catalogue_token || catalogue_token,
    });
    const itemMeta = await resolveStorefrontItemCandidate({
      shopId: shop.id,
      itemId: item_id,
      skuBomId: sku_bom_id,
      sku,
    });

    const inqActorId = resolvedCustId ? `client-${resolvedCustId}` : null;
    const insertRes = await query(
      `INSERT INTO storefront_inquiries (
         shop_id, customer_id, customer_name, email, phone,
         item_id, sku_bom_id, sku, catalogue_id, source_catalogue_token, catalogue_title,
         subject, message, reference_image, created_by_id, created_by_name
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        shop.id,
        resolvedCustId,
        resolvedName,
        resolvedEmail,
        resolvedPhone,
        itemMeta?.canonicalItemId && !String(itemMeta.canonicalItemId).startsWith('__') ? itemMeta.canonicalItemId : (item_id ? String(item_id).trim() : null),
        itemMeta?.skuBomId || (sku_bom_id ? String(sku_bom_id).trim() : null),
        itemMeta?.sku || String(sku || '').trim() || null,
        catAttr.catalogue_id,
        catAttr.source_catalogue_token,
        catAttr.catalogue_title,
        String(subject || '').trim(),
        String(message).trim(),
        String(reference_image || '').trim(),
        inqActorId,
        resolvedName,
      ]
    );
    let createdInq = insertRes.rows[0];
    let routedNpd = null;
    let routedDesign = null;

    if (isCustomDesignInquiryPayload(req.body)) {
      const rawRefs = [
        ...(Array.isArray(req.body?.reference_images) ? req.body.reference_images : []),
        ...(reference_image ? [reference_image] : []),
      ].filter(Boolean);

      try {
        const routed = await routeClientPortalDesignToNpdAndPipeline({
          shopId: shop.id,
          customer: authedRow || (resolvedCustId ? { id: resolvedCustId, full_name: resolvedName } : null),
          clientName: resolvedName,
          clientCode: authedRow?.client_code || (resolvedCustId ? `CL-${1000 + Number(resolvedCustId)}` : ''),
          title: String(subject || '').trim() || `Client Custom Design (${resolvedName})`,
          brief: String(message).trim(),
          referenceImages: rawRefs,
          baseBom: itemMeta?.skuBomId
            ? { id: itemMeta.skuBomId, sku: itemMeta.sku, category: itemMeta.category }
            : null,
          inquiryId: String(createdInq.id),
          category: itemMeta?.category || req.body?.category || 'Jewellery',
          metal: req.body?.metal || 'Gold',
          fineness: req.body?.fineness || '22K (916)',
          color: req.body?.color || 'Yellow',
          size: req.body?.size || '',
          isStoneBased: Boolean(req.body?.is_stone_based),
          sourceChannel: 'CLIENT_PORTAL',
          actor: { id: inqActorId || 'client-portal', name: resolvedName },
        });
        routedNpd = routed.npd_request;
        routedDesign = routed.design_request;

        const firstPersistedUrl = routed.persisted_media?.[0]?.file_url || '';
        if (firstPersistedUrl && firstPersistedUrl !== createdInq.reference_image) {
          const updInq = await query(
            `UPDATE storefront_inquiries SET reference_image = $1 WHERE id = $2 RETURNING *`,
            [firstPersistedUrl, createdInq.id]
          );
          if (updInq.rowCount > 0) createdInq = updInq.rows[0];
        }

        if (routedDesign?.id) {
          await emitFmsDomainEvent({
            shopId: shop.id,
            eventKey: `client-portal-design-${routedDesign.id}`,
            eventType: 'DESIGN_PIPELINE_CREATED',
            payload: {
              module_key: 'inventory',
              entity_type: 'DESIGN_REQUEST',
              entity_id: routedDesign.id,
              entity_ref: routedNpd?.request_code || routedDesign.request_no,
              category: 'NEW_CLIENT',
              origin_type: 'CLIENT_PORTAL',
              title: `Client Portal Custom Design ${routedNpd?.request_code || routedDesign.request_no}`,
              summary: `${authedRow?.client_code || resolvedName}: ${routedDesign.title}`,
              deep_link: `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&req=${encodeURIComponent(routedDesign.id)}`,
            },
            actor: { userId: inqActorId || 'client-portal', full_name: resolvedName },
          }).catch(() => {});
        }
      } catch (routeErr) {
        console.warn('[createPublicStorefrontInquiry NPD Auto-Route Warning]:', routeErr.message);
      }
    }

    await emitFmsDomainEvent({
      shopId: shop.id,
      eventKey: `sf-inq-${createdInq.id}`,
      eventType: 'CATALOGUE_QUOTE_REQUESTED',
      payload: {
        module_key: 'clients',
        entity_type: 'INQUIRY',
        entity_id: String(createdInq.id),
        entity_ref: `INQ-${createdInq.id}`,
        category: itemMeta?.category || 'Jewellery',
        origin_type: catAttr.catalogue_id ? 'CATALOGUE' : 'STOREFRONT',
        catalogue_id: catAttr.catalogue_id,
        source_catalogue_token: catAttr.source_catalogue_token,
        title: `${catAttr.catalogue_id ? 'Catalogue' : 'Storefront'} Quote / Inquiry #INQ-${createdInq.id}`,
        summary: `${authedRow?.client_code || resolvedName}: ${createdInq.subject || createdInq.message}`,
        deep_link: routedDesign?.id
          ? `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&req=${encodeURIComponent(routedDesign.id)}`
          : '/clients?tab=messages',
      },
      actor: { userId: inqActorId || 'guest', full_name: resolvedName },
    }).catch(() => {});

    res.status(201).json({
      success: true,
      inquiry: createdInq,
      ...(routedNpd ? { npd_request: routedNpd } : {}),
      ...(routedDesign ? { design_request: sanitizeDesignRequestForClient(routedDesign) } : {}),
    });
  } catch (err) {
    console.error('[createPublicStorefrontInquiry Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit inquiry', error: err.message });
  }
};

export const getShopStorefrontInquiries = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const resRows = await query(
      `SELECT id, customer_id, customer_name, email, phone, item_id, sku_bom_id, sku,
              catalogue_id, source_catalogue_token, catalogue_title,
              subject, message, status, owner_reply, reference_image,
              created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       FROM storefront_inquiries
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [req.shopId]
    );
    res.json({ success: true, inquiries: resRows.rows || [] });
  } catch (err) {
    console.error('[getShopStorefrontInquiries Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load inquiries', error: err.message });
  }
};

export const updateShopStorefrontInquiry = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const { id } = req.params;
    const { status = 'REPLIED', owner_reply = '' } = req.body || {};
    const actor = getAuditActor(req);
    const updated = await query(
      `UPDATE storefront_inquiries
       SET status = $1, owner_reply = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(status).trim(), String(owner_reply || '').trim(), Number(id), req.shopId, actor.id, actor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Inquiry not found' });
    }
    res.json({ success: true, inquiry: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopStorefrontInquiry Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update inquiry', error: err.message });
  }
};

export const saveCustomerCartOffer = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const { customerId } = req.params;
    const { offer_note = '' } = req.body || {};
    const offerActor = getAuditActor(req);
    const updated = await query(
      `UPDATE shop_accounts
       SET offer_note = $1, offer_updated_at = NOW(), updated_by_id = $4, updated_by_name = $5, updated_at = NOW()
       WHERE client_id = $2 AND shop_id = $3
       RETURNING client_id AS id, id AS account_id, offer_note, offer_updated_at, updated_by_id, updated_by_name, updated_at`,
      [String(offer_note || '').trim(), Number(customerId), req.shopId, offerActor.id, offerActor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }
    res.json({ success: true, customer: updated.rows[0] });
  } catch (err) {
    console.error('[saveCustomerCartOffer Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save offer', error: err.message });
  }
};

export const createOrderFromCustomerCart = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const { customerId } = req.params;
    const custRes = await query(
      `SELECT id AS account_id, client_id AS id, account_name AS full_name, mobile AS phone, offer_note
       FROM shop_accounts WHERE client_id = $1 AND shop_id = $2`,
      [Number(customerId), req.shopId]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }
    const customer = custRes.rows[0];
    const cartItems = await fetchCustomerCart(customer.id);
    if (cartItems.length === 0) {
      return res.status(400).json({ success: false, message: 'Customer cart is empty.' });
    }

    const totalAmount = cartItems.reduce(
      (sum, item) => sum + Number(item.selling_price || 0) * Number(item.quantity || 1),
      0
    );

    const ordActor = getAuditActor(req);
    const attrMeta = extractAttributionFromItems(cartItems);
    const orderRes = await query(
      `INSERT INTO storefront_orders (
         shop_id, customer_id, customer_name, customer_phone, items, total_amount, offer_note,
         status, catalogue_id, source_catalogue_token, catalogue_title, created_by_id, created_by_name
       )
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'CONFIRMED', $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        req.shopId,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(cartItems),
        totalAmount,
        customer.offer_note || '',
        attrMeta.catalogue_id,
        attrMeta.source_catalogue_token,
        attrMeta.catalogue_title,
        ordActor.id,
        ordActor.name,
      ]
    );

    await query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [customer.id]);

    const { ensureExtendedOrderTables } = await import('../orders/ordersController.js');
    await ensureExtendedOrderTables();
    const erpOrd = await syncStorefrontOrderToErpOrderAndFms({
      shopId: req.shopId,
      storefrontOrder: orderRes.rows[0],
      items: cartItems,
      customer,
      catalogueMeta: attrMeta,
      actor: ordActor,
    }).catch(() => null);

    await emitFmsDomainEvent({
      shopId: req.shopId,
      eventKey: `erp-cart-ord-${orderRes.rows[0].id}`,
      eventType: 'ORDER_CREATED',
      payload: {
        module_key: 'orders',
        entity_type: 'ORDER',
        entity_id: erpOrd?.id || `sf-${orderRes.rows[0].id}`,
        entity_ref: erpOrd?.order_no ? `ORD-${erpOrd.order_no}` : `ORD-${orderRes.rows[0].id}`,
        category: 'Client Order',
        origin_type: attrMeta.catalogue_id ? 'CATALOGUE' : 'STOREFRONT',
        value_amount: totalAmount,
        catalogue_id: attrMeta.catalogue_id,
        source_catalogue_token: attrMeta.source_catalogue_token,
        title: `Order #ORD-${orderRes.rows[0].id} Created from Bag`,
        summary: `${customer.full_name}: ${cartItems.length} item(s)`,
        deep_link: '/production?tab=orders',
      },
      actor: ordActor,
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Order created from cart.',
      order: orderRes.rows[0],
    });
  } catch (err) {
    console.error('[createOrderFromCustomerCart Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create order', error: err.message });
  }
};

export const getEcommerceDashboardOverview = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shopId = req.shopId;
    if (!shopId) {
      return res.status(400).json({ success: false, message: 'Shop ID context missing' });
    }

    const invRes = await query(
      `SELECT
         COUNT(*)::int AS total_items,
         COUNT(*) FILTER (WHERE LOWER(category) = 'jewellery')::int AS jewellery_count,
         COUNT(*) FILTER (WHERE LOWER(category) = 'stones')::int AS stones_count
       FROM inventory_items
       WHERE shop_id = $1`,
      [shopId]
    );

    const custRes = await query(
      `SELECT COUNT(*)::int AS total_customers
       FROM shop_accounts
       WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)`,
      [shopId]
    );

    const cartRes = await query(
      `SELECT COALESCE(SUM(COALESCE(NULLIF(c.unit_price, 0), i.selling_price, b.selling_price, 0) * c.quantity), 0)::numeric AS active_cart_value
       FROM storefront_customer_carts c
       LEFT JOIN inventory_items i ON i.id = c.item_id
       LEFT JOIN production_sku_boms b ON b.shop_id = c.shop_id
         AND (b.id = c.sku_bom_id OR b.id = c.item_id OR (COALESCE(c.sku, '') <> '' AND UPPER(TRIM(b.sku)) = UPPER(TRIM(c.sku))))
       WHERE c.shop_id = $1`,
      [shopId]
    );

    const inqRes = await query(
      `SELECT id, customer_name, phone, email, subject, message, status, reference_image,
              sku, catalogue_id, source_catalogue_token, catalogue_title, created_at
       FROM storefront_inquiries
       WHERE shop_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [shopId]
    );

    const ordRes = await query(
      `SELECT id, customer_name, customer_phone, total_amount, status, items,
              catalogue_id, source_catalogue_token, catalogue_title, created_at
       FROM storefront_orders
       WHERE shop_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [shopId]
    );

    const inquiries = inqRes.rows || [];
    const orders = ordRes.rows || [];

    const recent_requests = [
      ...orders.map((o) => ({
        uid: `ORD-${o.id}`,
        type: o.catalogue_id || o.source_catalogue_token ? 'Catalogue Order' : 'Storefront Order',
        customer_name: o.customer_name || 'Customer',
        phone: o.customer_phone || '',
        summary: `${Array.isArray(o.items) ? o.items.length : 0} item(s)`,
        amount: Number(o.total_amount || 0),
        status: o.status || 'CONFIRMED',
        reference_image: '',
        catalogue_id: o.catalogue_id || null,
        source_catalogue_token: o.source_catalogue_token || null,
        catalogue_title: o.catalogue_title || null,
        created_at: o.created_at,
      })),
      ...inquiries.map((inq) => {
        const isCustom = !inq.subject || inq.subject.toLowerCase().includes('custom design');
        return {
          uid: `INQ-${inq.id}`,
          type: inq.catalogue_id || inq.source_catalogue_token
            ? 'Catalogue Quote / Inquiry'
            : isCustom
            ? 'Custom Design Request'
            : 'Order Inquiry',
          customer_name: inq.customer_name,
          phone: inq.phone || '',
          summary: inq.subject && !isCustom ? inq.subject : inq.message,
          amount: null,
          status: inq.status || 'NEW',
          reference_image: inq.reference_image || '',
          catalogue_id: inq.catalogue_id || null,
          source_catalogue_token: inq.source_catalogue_token || null,
          catalogue_title: inq.catalogue_title || null,
          created_at: inq.created_at,
        };
      }),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 15);

    const inv = invRes.rows[0] || { total_items: 0, jewellery_count: 0, stones_count: 0 };

    res.json({
      success: true,
      metrics: {
        published_items: inv.total_items,
        jewellery_count: inv.jewellery_count,
        stones_count: inv.stones_count,
        active_orders_and_inquiries: orders.length + inquiries.length,
        total_customers: custRes.rows[0]?.total_customers || 0,
        active_cart_value: Number(cartRes.rows[0]?.active_cart_value || 0),
      },
      recent_requests,
    });
  } catch (err) {
    console.error('[getEcommerceDashboardOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load ecommerce overview', error: err.message });
  }
};

const verifyClientMemoOwnership = async ({ db, slug, req }) => {
  const decoded = extractCustomerFromAuth(req);
  if (!decoded) return { errorStatus: 401, errorMessage: 'Unauthorized' };
  const slugShop = await resolveShopBySlug(slug);
  if (!slugShop || slugShop.id !== decoded.shopId) {
    return { errorStatus: 401, errorMessage: 'Unauthorized for this boutique' };
  }
  const custRes = await db.query(
    `SELECT * FROM shop_accounts WHERE client_id = $1 AND shop_id = $2 LIMIT 1`,
    [decoded.customerId, decoded.shopId]
  );
  if (custRes.rowCount === 0) {
    return { errorStatus: 404, errorMessage: 'Client account not found' };
  }
  const rawCust = custRes.rows[0];
  const customer = sanitizePublicClientRow(rawCust);
  return { decoded, shop: slugShop, rawCust, customer };
};

const memoBelongsToClient = (memo, customer, cleanPhone) => {
  if (!memo || memo.direction !== 'OUTWARD') return false;
  if (memo.client_id && Number(memo.client_id) === Number(customer.id)) return true;
  if (memo.account_id && customer.account_id && String(memo.account_id) === String(customer.account_id)) return true;
  if (memo.client_code && customer.client_code && String(memo.client_code).toUpperCase().trim() === String(customer.client_code).toUpperCase().trim()) return true;
  const memoPhone = normalizePhoneDigits(memo.party_contact || '');
  if (cleanPhone && memoPhone && memoPhone === cleanPhone) return true;
  return false;
};

export const moveClientApprovalToBag = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const { ensureApprovalMemoTables } = await import('../inventory/approvalMemoController.js');
    await ensureApprovalMemoTables();

    const ctx = await verifyClientMemoOwnership({ db: { query }, slug: req.params.slug, req });
    if (ctx.errorStatus) return res.status(ctx.errorStatus).json({ success: false, message: ctx.errorMessage });
    const { customer } = ctx;
    const { memoId } = req.params;
    const { line_ids = null } = req.body || {};

    const memoRes = await query(`SELECT * FROM approval_memos WHERE id = $1 AND shop_id = $2 LIMIT 1`, [
      memoId,
      customer.shop_id,
    ]);
    if (memoRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Approval memo not found.' });
    }
    const memo = memoRes.rows[0];
    const cleanPhone = normalizePhoneDigits(customer.phone || '');
    if (!memoBelongsToClient(memo, customer, cleanPhone)) {
      return res.status(403).json({ success: false, message: 'This approval memo does not belong to your account.' });
    }

    const linesRes = await query(
      `SELECT * FROM approval_memo_items WHERE shop_id = $1 AND memo_id = $2 ORDER BY created_at ASC`,
      [customer.shop_id, memoId]
    );
    const idSet = Array.isArray(line_ids) && line_ids.length > 0 ? new Set(line_ids.map(String)) : null;

    let added = 0;
    for (const row of linesRes.rows || []) {
      if (idSet && !idSet.has(String(row.id))) continue;
      const state = computeApprovalLineState(row);
      if (state.pending_qty <= 0 || !row.inventory_item_id) continue;
      const qtyInt = Math.max(1, Math.round(state.pending_qty));
      await query(
        `INSERT INTO storefront_customer_carts (shop_id, customer_id, item_id, quantity, selected_variant, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (customer_id, item_id, selected_variant)
         DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()`,
        [customer.shop_id, customer.id, row.inventory_item_id, qtyInt, `Memo:${memo.memo_no}`]
      );
      added += 1;
    }

    if (added === 0) {
      return res.status(400).json({ success: false, message: 'No open stock-backed approval lines selected to add to bag.' });
    }

    await query(
      `UPDATE approval_memos
       SET client_action_status = COALESCE(NULLIF(client_action_status, ''), 'BAG_ADDED'),
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $1 AND shop_id = $2`,
      [memo.id, customer.shop_id, `client-${customer.id}`, customer.full_name]
    );

    const cart = await fetchCustomerCart(customer.id);
    res.json({ success: true, message: `Added ${added} approval item(s) to your bag.`, cart, added_count: added });
  } catch (err) {
    console.error('[moveClientApprovalToBag Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to move approval items to bag', error: err.message });
  }
};

export const approveClientMemoToOrder = async (req, res) => {
  const client = await getClient();
  try {
    await ensureStorefrontCustomerTables();
    const { ensureApprovalMemoTables } = await import('../inventory/approvalMemoController.js');
    await ensureApprovalMemoTables();

    const ctx = await verifyClientMemoOwnership({ db: client, slug: req.params.slug, req });
    if (ctx.errorStatus) return res.status(ctx.errorStatus).json({ success: false, message: ctx.errorMessage });
    const { customer } = ctx;
    const { memoId } = req.params;
    const { line_ids = null, notes = '', idempotency_key = '' } = req.body || {};

    await client.query('BEGIN');

    if (idempotency_key) {
      const dup = await client.query(
        `SELECT target_ref FROM approval_memo_actions WHERE shop_id = $1 AND idempotency_key = $2 LIMIT 1`,
        [customer.shop_id, String(idempotency_key).trim()]
      );
      if (dup.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.json({
          success: true,
          idempotent: true,
          order_number: dup.rows[0].target_ref,
          message: `Approval already converted to ${dup.rows[0].target_ref}.`,
        });
      }
    }

    const memoRes = await client.query(
      `SELECT * FROM approval_memos WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [memoId, customer.shop_id]
    );
    if (memoRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Approval memo not found.' });
    }
    const memo = memoRes.rows[0];
    const cleanPhone = normalizePhoneDigits(customer.phone || '');
    if (!memoBelongsToClient(memo, customer, cleanPhone)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Access denied for this approval memo.' });
    }

    const dbLinesRes = await client.query(
      `SELECT ami.*, i.image_url AS inv_image_url
       FROM approval_memo_items ami
       LEFT JOIN inventory_items i ON i.id = ami.inventory_item_id AND i.shop_id = ami.shop_id
       WHERE ami.shop_id = $1 AND ami.memo_id = $2
       ORDER BY ami.created_at ASC
       FOR UPDATE OF ami`,
      [customer.shop_id, memoId]
    );

    const idSet = Array.isArray(line_ids) && line_ids.length > 0 ? new Set(line_ids.map(String)) : null;
    const picked = [];
    for (const row of dbLinesRes.rows || []) {
      if (idSet && !idSet.has(String(row.id))) continue;
      const state = computeApprovalLineState(row);
      if (state.pending_qty > 0.0001) {
        picked.push({ row, state, reqQty: state.pending_qty });
      }
    }

    if (picked.length === 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'No pending items remaining on this approval memo.' });
    }

    const orderItems = picked.map(({ row, reqQty }) => ({
      item_id: row.inventory_item_id || null,
      sku: row.sku || '',
      name: row.item_name || 'Approved Item',
      category: row.category || 'Jewellery',
      quantity: reqQty,
      selling_price: round2(row.selling_price || row.unit_price || 0),
      image_url: row.inv_image_url || '',
      selected_variant: `Memo:${memo.memo_no}`,
    }));
    const orderTotal = round2(orderItems.reduce((s, it) => s + Number(it.selling_price || 0) * Number(it.quantity || 1), 0));
    const noteText = `Client approved ${memo.memo_no}${notes ? ` | ${String(notes).trim()}` : ''}`;

    const ordRes = await client.query(
      `INSERT INTO storefront_orders (
         shop_id, customer_id, customer_name, customer_phone, items, total_amount,
         offer_note, status, payment_method, payment_status, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'CONFIRMED','APPROVAL_APPROVED','PENDING',$8,$9)
       RETURNING *`,
      [
        customer.shop_id,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(orderItems),
        orderTotal,
        noteText,
        `client-${customer.id}`,
        customer.full_name,
      ]
    );
    const createdOrder = ordRes.rows[0];
    const orderRef = `ORD-${createdOrder.id}`;
    const actorId = `client-${customer.id}`;

    for (const { row, state, reqQty } of picked) {
      const nextConv = round3(state.converted_qty + reqQty);
      const nextLineState = computeApprovalLineState({
        ...row,
        converted_qty: nextConv,
      });
      await client.query(
        `UPDATE approval_memo_items
         SET converted_qty = $1, status = $2, converted_voucher_no = $3,
             updated_by_id = $6, updated_by_name = $7, updated_at = NOW()
         WHERE id = $4 AND shop_id = $5`,
        [nextConv, nextLineState.status, orderRef, row.id, customer.shop_id, actorId, customer.full_name]
      );

      if (row.inventory_item_id) {
        const invRes = await client.query(
          `SELECT id, current_stock, minimum_stock, approval_reserved_qty FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [row.inventory_item_id, customer.shop_id]
        );
        if (invRes.rowCount > 0) {
          const inv = invRes.rows[0];
          const nextReserved = Math.max(0, round3(Number(inv.approval_reserved_qty || 0) - reqQty));
          const nextStatus = computeInventoryApprovalStatus({
            currentStock: inv.current_stock,
            minimumStock: inv.minimum_stock,
            approvalReservedQty: nextReserved,
          });
          await client.query(
            `UPDATE inventory_items
             SET approval_reserved_qty = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
             WHERE id = $3 AND shop_id = $4`,
            [nextReserved, nextStatus, inv.id, customer.shop_id, actorId, customer.full_name]
          );
        }
      }
    }

    const updatedLinesRes = await client.query(
      `SELECT * FROM approval_memo_items WHERE shop_id = $1 AND memo_id = $2`,
      [customer.shop_id, memo.id]
    );
    const summary = computeApprovalMemoSummary(updatedLinesRes.rows || []);
    await client.query(
      `UPDATE approval_memos
       SET status = $1, total_qty = $2, pending_qty = $3, total_value = $4, pending_value = $5,
           converted_ref = $6, client_action_status = 'APPROVED_TO_ORDER',
           client_action_notes = $7, client_requested_at = NOW(),
           updated_by_id = $8, updated_by_name = $9, updated_at = NOW()
       WHERE id = $10 AND shop_id = $11`,
      [
        summary.status,
        summary.total_qty,
        summary.pending_qty,
        summary.total_value,
        summary.pending_value,
        orderRef,
        String(notes || '').trim() || `Approved via Client Portal (${orderRef})`,
        actorId,
        customer.full_name,
        memo.id,
        customer.shop_id,
      ]
    );

    await client.query(
      `INSERT INTO approval_memo_actions (
         id, shop_id, memo_id, action_type, idempotency_key, target_ref, total_amount, payload_json, performed_by, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,'CLIENT_APPROVE_ORDER',$4,$5,$6,$7::jsonb,$8,$9,$10)`,
      [
        crypto.randomUUID(),
        customer.shop_id,
        memo.id,
        String(idempotency_key || '').trim() || null,
        orderRef,
        orderTotal,
        JSON.stringify({ line_ids: picked.map((p) => p.row.id) }),
        actorId,
        actorId,
        customer.full_name,
      ]
    );

    await client.query('COMMIT');

    await emitFmsDomainEvent({
      shopId: customer.shop_id,
      eventKey: `client-app-ord-${memo.id}-${orderRef}`,
      eventType: 'NEW_ORDER_CREATED',
      payload: {
        module_key: 'inventory',
        entity_type: 'APPROVAL_MEMO',
        entity_id: memo.id,
        entity_ref: orderRef,
        category: picked[0]?.row?.category || 'Jewellery',
        value_amount: orderTotal,
        title: `Client Approved Memo ${memo.memo_no} -> ${orderRef}`,
        summary: `${customer.client_code || customer.full_name} approved ${picked.length} item(s) worth ₹${Math.round(orderTotal).toLocaleString('en-IN')}`,
        deep_link: '/inventory?tab=SALES',
      },
      actor: { userId: actorId, full_name: customer.full_name },
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Approved memo ${memo.memo_no} and created order ${orderRef}.`,
      order_number: orderRef,
      order: createdOrder,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[approveClientMemoToOrder Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to approve memo to order', error: err.message });
  } finally {
    client.release();
  }
};

export const requestClientMemoReturn = async (req, res) => {
  const client = await getClient();
  try {
    await ensureStorefrontCustomerTables();
    const { ensureApprovalMemoTables } = await import('../inventory/approvalMemoController.js');
    await ensureApprovalMemoTables();

    const ctx = await verifyClientMemoOwnership({ db: client, slug: req.params.slug, req });
    if (ctx.errorStatus) return res.status(ctx.errorStatus).json({ success: false, message: ctx.errorMessage });
    const { customer } = ctx;
    const { memoId } = req.params;
    const { reason = '' } = req.body || {};

    await client.query('BEGIN');
    const memoRes = await client.query(
      `SELECT * FROM approval_memos WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [memoId, customer.shop_id]
    );
    if (memoRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Approval memo not found.' });
    }
    const memo = memoRes.rows[0];
    const cleanPhone = normalizePhoneDigits(customer.phone || '');
    if (!memoBelongsToClient(memo, customer, cleanPhone)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Access denied for this approval memo.' });
    }
    if (Number(memo.pending_qty || 0) <= 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'No pending items remaining on this memo.' });
    }

    const cleanReason = String(reason || '').trim() || 'Client requested pickup / return via Client Portal';
    const actorId = `client-${customer.id}`;
    await client.query(
      `UPDATE approval_memos
       SET client_action_status = 'RETURN_REQUESTED',
           client_action_notes = $1,
           client_requested_at = NOW(),
           updated_by_id = $2,
           updated_by_name = $3,
           updated_at = NOW()
       WHERE id = $4 AND shop_id = $5`,
      [cleanReason, actorId, customer.full_name, memo.id, customer.shop_id]
    );

    await client.query(
      `INSERT INTO approval_memo_actions (
         id, shop_id, memo_id, action_type, target_ref, total_amount, payload_json, performed_by, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,'CLIENT_RETURN_REQUESTED',$4,$5,$6::jsonb,$7,$8,$9)`,
      [
        crypto.randomUUID(),
        customer.shop_id,
        memo.id,
        memo.memo_no,
        Number(memo.pending_value || 0),
        JSON.stringify({ reason: cleanReason }),
        actorId,
        actorId,
        customer.full_name,
      ]
    );

    await client.query('COMMIT');

    await emitFmsDomainEvent({
      shopId: customer.shop_id,
      eventKey: `client-app-rtn-${memo.id}-${Date.now()}`,
      eventType: 'APPROVAL_RETURN_REQUESTED',
      payload: {
        module_key: 'inventory',
        entity_type: 'APPROVAL_MEMO',
        entity_id: memo.id,
        entity_ref: memo.memo_no,
        title: `Client Return Requested: ${memo.memo_no}`,
        summary: `${customer.client_code || customer.full_name}: ${cleanReason}`,
        deep_link: '/inventory?tab=SALES',
      },
      actor: { userId: actorId, full_name: customer.full_name },
    }).catch(() => {});

    res.json({
      success: true,
      message: `Return request logged for ${memo.memo_no}. The boutique team has been notified.`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[requestClientMemoReturn Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to log return request', error: err.message });
  } finally {
    client.release();
  }
};

export const reorderClientOrderToCart = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const ctx = await verifyClientMemoOwnership({ db: { query }, slug: req.params.slug, req });
    if (ctx.errorStatus) return res.status(ctx.errorStatus).json({ success: false, message: ctx.errorMessage });
    const { customer } = ctx;
    const reqItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (reqItems.length === 0) {
      return res.status(400).json({ success: false, message: 'No items selected to reorder.' });
    }

    let addedCount = 0;
    const unavailableSkus = [];

    for (const raw of reqItems) {
      const lookupId = String(raw.item_id || '').trim();
      const lookupSku = String(raw.sku || '').trim().toUpperCase();
      let invRes = null;
      if (lookupId) {
        invRes = await query(
          `SELECT id, sku, name, current_stock FROM inventory_items WHERE shop_id = $1 AND id = $2 LIMIT 1`,
          [customer.shop_id, lookupId]
        );
      }
      if ((!invRes || invRes.rowCount === 0) && lookupSku) {
        invRes = await query(
          `SELECT id, sku, name, current_stock FROM inventory_items WHERE shop_id = $1 AND UPPER(TRIM(sku)) = $2 LIMIT 1`,
          [customer.shop_id, lookupSku]
        );
      }

      if (!invRes || invRes.rowCount === 0 || Number(invRes.rows[0].current_stock || 0) <= 0) {
        unavailableSkus.push(lookupSku || raw.name || 'Item');
        continue;
      }

      const item = invRes.rows[0];
      const qty = Math.max(1, Math.min(Number(item.current_stock || 1), Math.round(Number(raw.quantity || 1))));
      await query(
        `INSERT INTO storefront_customer_carts (shop_id, customer_id, item_id, quantity, selected_variant, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (customer_id, item_id, selected_variant)
         DO UPDATE SET quantity = storefront_customer_carts.quantity + EXCLUDED.quantity, updated_at = NOW()`,
        [customer.shop_id, customer.id, item.id, qty, String(raw.selected_variant || '').trim()]
      );
      addedCount += 1;
    }

    const cart = await fetchCustomerCart(customer.id);
    res.json({
      success: true,
      added_count: addedCount,
      unavailable_skus: unavailableSkus,
      cart,
      message:
        addedCount > 0
          ? `Added ${addedCount} available piece(s) to your bag.${unavailableSkus.length > 0 ? ` Bespoke request available for: ${unavailableSkus.join(', ')}.` : ''}`
          : `Pieces (${unavailableSkus.join(', ')}) are made-to-order right now — use Request Variation to reorder as bespoke.`,
    });
  } catch (err) {
    console.error('[reorderClientOrderToCart Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to reorder items', error: err.message });
  }
};

export const requestClientDesignVariation = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const { ensureDesignRequestTables } = await import('../inventory/designRequestsController.js');
    await ensureDesignRequestTables();

    const ctx = await verifyClientMemoOwnership({ db: { query }, slug: req.params.slug, req });
    if (ctx.errorStatus) return res.status(ctx.errorStatus).json({ success: false, message: ctx.errorMessage });
    const { customer } = ctx;

    const {
      base_sku_id = null,
      base_sku = '',
      title = '',
      metal = '',
      fineness = '',
      color = '',
      size = '',
      is_stone_based = false,
      design_brief = '',
      reference_images = [],
    } = req.body || {};

    if (!String(design_brief || '').trim() && !String(title || '').trim()) {
      return res.status(400).json({ success: false, message: 'Please describe the requested variation.' });
    }

    const cleanSku = String(base_sku || '').trim().toUpperCase();
    let baseBom = null;
    if (base_sku_id || cleanSku) {
      const bomRes = await query(
        `SELECT * FROM production_sku_boms
         WHERE shop_id = $1 AND (id = $2 OR ($3 <> '' AND UPPER(TRIM(sku)) = $3))
         LIMIT 1`,
        [customer.shop_id, base_sku_id || '__none__', cleanSku]
      );
      if (bomRes.rowCount > 0) baseBom = bomRes.rows[0];
    }

    const stoneBased = Boolean(is_stone_based || (Array.isArray(baseBom?.stone_bom) && baseBom.stone_bom.length > 0));

    const refList = (
      Array.isArray(reference_images) && reference_images.length > 0
        ? reference_images
        : Array.isArray(baseBom?.images)
        ? baseBom.images
        : []
    )
      .filter(Boolean)
      .slice(0, MAX_REFERENCE_IMAGES);

    const actorId = `client-${customer.id}`;
    const finalTitle =
      String(title || '').trim() ||
      (cleanSku ? `Variation on ${cleanSku}` : 'Client Custom Design Request');
    const finalBrief = String(design_brief || finalTitle).trim();

    // Also record a client-facing inquiry entry so Customer & Concierge share the timeline
    const inqInsert = await query(
      `INSERT INTO storefront_inquiries (shop_id, customer_id, customer_name, email, phone, subject, message, reference_image, status, created_by_id, created_by_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'NEW',$9,$10)
       RETURNING id`,
      [
        customer.shop_id,
        customer.id,
        customer.full_name,
        customer.email || '',
        customer.phone || 'Portal Client',
        finalTitle,
        finalBrief,
        refList[0] || '',
        actorId,
        customer.full_name,
      ]
    );
    const inquiryId = inqInsert.rows[0]?.id ? String(inqInsert.rows[0].id) : null;

    const routed = await routeClientPortalDesignToNpdAndPipeline({
      shopId: customer.shop_id,
      customer,
      clientName: customer.full_name,
      clientCode: customer.client_code || `CL-${1000 + Number(customer.id)}`,
      title: finalTitle,
      brief: finalBrief,
      referenceImages: refList,
      baseBom,
      inquiryId,
      category: baseBom?.category || 'Jewellery',
      metal: String(metal || baseBom?.metal || 'Gold').trim(),
      fineness: String(fineness || baseBom?.fineness || '22K (916)').trim(),
      color: String(color || baseBom?.color || 'Yellow').trim(),
      size: String(size || baseBom?.size || '').trim(),
      isStoneBased: stoneBased,
      sourceChannel: 'CLIENT_PORTAL',
      actor: { id: actorId, name: customer.full_name },
    });

    const createdDesign = routed.design_request;
    const createdNpd = routed.npd_request;

    await emitFmsDomainEvent({
      shopId: customer.shop_id,
      eventKey: `client-design-var-${createdDesign?.id || createdNpd?.id}`,
      eventType: 'DESIGN_PIPELINE_CREATED',
      payload: {
        module_key: 'inventory',
        entity_type: 'DESIGN_REQUEST',
        entity_id: createdDesign?.id || createdNpd?.id,
        entity_ref: createdNpd?.request_code || createdDesign?.request_no,
        category: createdDesign?.request_type || 'NEW_CLIENT',
        origin_type: 'CLIENT_PORTAL',
        title: `Client Portal Design ${createdNpd?.request_code || createdDesign?.request_no}`,
        summary: `${customer.client_code || customer.full_name}: ${finalTitle}`,
        deep_link: `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&req=${encodeURIComponent(createdDesign?.id || createdNpd?.id)}`,
      },
      actor: { userId: actorId, full_name: customer.full_name },
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Design request ${createdNpd?.request_code || createdDesign?.request_no} sent directly to the Design Master pipeline.`,
      npd_request: createdNpd,
      design_request: sanitizeDesignRequestForClient(createdDesign),
    });
  } catch (err) {
    console.error('[requestClientDesignVariation Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit variation request', error: err.message });
  }
};
