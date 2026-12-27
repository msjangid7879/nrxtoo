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

const JWT_SECRET = process.env.JWT_SECRET || 'nrxtoo_dev_secret_key_change_me';

let tablesEnsured = false;

export const ensureStorefrontCustomerTables = async () => {
  if (tablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS storefront_customers (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(180),
      user_id VARCHAR(120),
      phone VARCHAR(40),
      city VARCHAR(120),
      preference TEXT,
      client_source VARCHAR(30) DEFAULT 'ONLINE',
      password_hash TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS user_id VARCHAR(120)`);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS city VARCHAR(120)`);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS preference TEXT`);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS client_source VARCHAR(30) DEFAULT 'ONLINE'`);
  await query(`ALTER TABLE storefront_customers ALTER COLUMN email DROP NOT NULL`);
  await query(`ALTER TABLE storefront_customers ALTER COLUMN password_hash DROP NOT NULL`);
  await query(
    `UPDATE storefront_customers SET user_id = email WHERE (user_id IS NULL OR user_id = '') AND email IS NOT NULL AND email <> ''`
  );
  await query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_storefront_customers_shop_user_id
     ON storefront_customers (shop_id, LOWER(user_id))
     WHERE user_id IS NOT NULL AND user_id <> ''`
  );
  await query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_storefront_customers_shop_client_code
     ON storefront_customers (shop_id, UPPER(client_code))
     WHERE client_code IS NOT NULL AND client_code <> ''`
  );
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS offer_note TEXT`);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS offer_updated_at TIMESTAMP`);

  await query(`
    CREATE TABLE IF NOT EXISTS storefront_customer_carts (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES storefront_customers(id) ON DELETE CASCADE,
      item_id VARCHAR(36) NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1,
      selected_variant VARCHAR(120) DEFAULT '',
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(customer_id, item_id, selected_variant)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS storefront_inquiries (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      customer_id INTEGER NULL REFERENCES storefront_customers(id) ON DELETE SET NULL,
      customer_name VARCHAR(150) NOT NULL,
      email VARCHAR(180),
      phone VARCHAR(40) NOT NULL,
      item_id VARCHAR(36) NULL REFERENCES inventory_items(id) ON DELETE SET NULL,
      subject VARCHAR(255),
      message TEXT NOT NULL,
      status VARCHAR(40) DEFAULT 'NEW',
      owner_reply TEXT,
      reference_image TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS reference_image TEXT`);
  await query(`
    CREATE TABLE IF NOT EXISTS storefront_orders (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      customer_id INTEGER NULL REFERENCES storefront_customers(id) ON DELETE SET NULL,
      customer_name VARCHAR(150),
      customer_phone VARCHAR(40),
      items JSONB NOT NULL,
      total_amount NUMERIC(12,2) DEFAULT 0,
      offer_note TEXT,
      status VARCHAR(40) DEFAULT 'CONFIRMED',
      payment_method VARCHAR(40) DEFAULT 'INQUIRY',
      payment_status VARCHAR(40) DEFAULT 'PENDING',
      razorpay_order_id VARCHAR(120),
      razorpay_payment_id VARCHAR(120),
      accounting_invoice_no VARCHAR(80),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) DEFAULT 'INQUIRY'`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(40) DEFAULT 'PENDING'`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(120)`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(120)`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS accounting_invoice_no VARCHAR(80)`);
  await query(`
    CREATE TABLE IF NOT EXISTS storefront_payment_transactions (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES storefront_customers(id) ON DELETE CASCADE,
      storefront_order_id INTEGER NULL REFERENCES storefront_orders(id) ON DELETE SET NULL,
      razorpay_order_id VARCHAR(120) NOT NULL,
      razorpay_payment_id VARCHAR(120),
      razorpay_signature TEXT,
      amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
      amount_paise BIGINT NOT NULL DEFAULT 0,
      currency VARCHAR(10) DEFAULT 'INR',
      items_json JSONB DEFAULT '[]'::jsonb,
      notes TEXT,
      status VARCHAR(30) DEFAULT 'CREATED',
      paid_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_store_pay_shop ON storefront_payment_transactions (shop_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_store_pay_rzp_order ON storefront_payment_transactions (razorpay_order_id)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_stock_txns_shop_client ON stock_transactions (shop_id, client_id)`
  );
  await backfillMissingClientCodes();
  await ensureAuditColumnsForTables(['storefront_customers', 'storefront_inquiries', 'storefront_orders']);
  tablesEnsured = true;
};

export const generateNextClientCode = async (shopId, dbQuery = query) => {
  const res = await dbQuery(
    `SELECT client_code FROM storefront_customers WHERE shop_id = $1 AND client_code IS NOT NULL`,
    [shopId]
  );
  const used = new Set((res.rows || []).map((r) => String(r.client_code || '').toUpperCase().trim()));
  let seq = 1001;
  for (const code of used) {
    const m = code.match(/^CL-(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= seq) seq = n + 1;
    }
  }
  while (used.has(`CL-${seq}`)) {
    seq += 1;
  }
  return `CL-${seq}`;
};

const backfillMissingClientCodes = async () => {
  const missing = await query(
    `SELECT id, shop_id FROM storefront_customers WHERE client_code IS NULL OR TRIM(client_code) = '' ORDER BY shop_id, id ASC`
  );
  for (const row of missing.rows || []) {
    const nextCode = await generateNextClientCode(row.shop_id);
    await query(
      `UPDATE storefront_customers SET client_code = $1 WHERE id = $2 AND (client_code IS NULL OR TRIM(client_code) = '')`,
      [nextCode, row.id]
    );
  }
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
  const hasCreds = Boolean(row.password_hash && (row.user_id || row.email));
  return {
    id: row.id,
    shop_id: row.shop_id,
    client_code: row.client_code || '',
    full_name: row.full_name,
    email: row.email || '',
    user_id: row.user_id || '',
    phone: row.phone || '',
    city: row.city || '',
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
      `SELECT id FROM storefront_customers WHERE id = $1 AND shop_id = $2 LIMIT 1`,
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

  if (digits.length >= 6) {
    const byPhone = await dbQuery(
      `SELECT id FROM storefront_customers
       WHERE shop_id = $1
         AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $2
       ORDER BY created_at ASC
       LIMIT 1`,
      [shopId, digits]
    );
    if (byPhone.rowCount > 0) return byPhone.rows[0].id;
  }

  if (cleanName && cleanName.toLowerCase() !== 'walk-in customer') {
    const byName = await dbQuery(
      `SELECT id FROM storefront_customers
       WHERE shop_id = $1 AND LOWER(TRIM(full_name)) = LOWER($2)
       ORDER BY created_at ASC
       LIMIT 1`,
      [shopId, cleanName]
    );
    if (byName.rowCount > 0) return byName.rows[0].id;
  }

  const nextClientCode = await generateNextClientCode(shopId, dbQuery);
  const inserted = await dbQuery(
    `INSERT INTO storefront_customers (shop_id, full_name, phone, client_code, client_source)
     VALUES ($1, $2, $3, $4, 'OFFLINE')
     RETURNING id`,
    [shopId, cleanName || `Client ${cleanPhone}`, cleanPhone || null, nextClientCode]
  );
  return inserted.rows[0]?.id || null;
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
    `SELECT c.id, c.item_id, c.quantity, c.selected_variant, c.updated_at,
            i.name, i.sku, i.selling_price, i.image_url, i.category
     FROM storefront_customer_carts c
     JOIN inventory_items i ON i.id = c.item_id
     WHERE c.customer_id = $1
     ORDER BY c.updated_at DESC`,
    [customerId]
  );
  return res.rows || [];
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
      `SELECT id FROM storefront_customers
       WHERE shop_id = $1
         AND (LOWER(COALESCE(email, '')) = $2 OR LOWER(COALESCE(user_id, '')) = LOWER($3))`,
      [shop.id, normalizedEmail, cleanUserId]
    );
    if (existing.rowCount > 0) {
      return res.status(409).json({ success: false, message: 'An account with this email or User ID already exists.' });
    }

    const passwordHash = hashPassword(password);
    const nextClientCode = await generateNextClientCode(shop.id);
    const insertRes = await query(
      `INSERT INTO storefront_customers (shop_id, full_name, email, user_id, client_code, phone, client_source, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, 'ONLINE', $7)
       RETURNING *`,
      [shop.id, String(full_name).trim(), normalizedEmail, cleanUserId, nextClientCode, String(phone || '').trim(), passwordHash]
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
      `SELECT * FROM storefront_customers
       WHERE shop_id = $1
         AND (LOWER(COALESCE(user_id, '')) = $2 OR LOWER(COALESCE(email, '')) = $2)
       ORDER BY id ASC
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
      `SELECT * FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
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
      `SELECT id, subject, message, status, owner_reply, reference_image, item_id, created_at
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
              razorpay_payment_id, accounting_invoice_no, created_at
       FROM storefront_orders
       WHERE shop_id = $1 AND customer_id = $2
       ORDER BY created_at DESC`,
      [customer.shop_id, customer.id]
    );

    // 3. Offline / Historical Shop Purchases (from stock_transactions SALE scoped to client_id + shop_id)
    const cleanPhone = normalizePhoneDigits(customer.phone || '');
    const offlineSalesRes = await query(
      `SELECT t.id, t.invoice_no, t.quantity, t.unit_price, t.total_amount, t.payment_method,
              t.gst_percent, t.notes, t.transaction_date, t.party_name,
              i.sku, i.name AS item_name, i.image_url, i.category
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

    res.json({
      success: true,
      customer,
      cart,
      orders,
      inquiries: inqRes.rows || [],
      exclusive_designs: exclusiveDesigns,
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

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    await query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [decoded.customerId]);

    for (const entry of items) {
      const itemId = String(entry.item_id || '').trim();
      const qty = Math.max(1, Number(entry.quantity || 1));
      const variant = String(entry.selected_variant || '').trim();
      if (!itemId) continue;

      await query(
        `INSERT INTO storefront_customer_carts (shop_id, customer_id, item_id, quantity, selected_variant, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (customer_id, item_id, selected_variant)
         DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()`,
        [decoded.shopId, decoded.customerId, itemId, qty, variant]
      );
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
    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const slugShop = await resolveShopBySlug(req.params.slug);
    if (!slugShop || slugShop.id !== decoded.shopId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const custRes = await query(
      `SELECT id, shop_id, full_name, phone, offer_note FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
      [decoded.customerId, decoded.shopId]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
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

    const noteSuffix = req.body?.notes ? ` | Note: ${String(req.body.notes).trim()}` : '';
    const orderRes = await query(
      `INSERT INTO storefront_orders (shop_id, customer_id, customer_name, customer_phone, items, total_amount, offer_note, status)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'PENDING_CONFIRMATION')
       RETURNING *`,
      [
        decoded.shopId,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(cartItems),
        totalAmount,
        `${customer.offer_note || ''}${noteSuffix}`.trim(),
      ]
    );

    await query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [customer.id]);

    res.status(201).json({
      success: true,
      order: orderRes.rows[0],
      cart: [],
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
      `SELECT id, shop_id, full_name, email, phone, offer_note FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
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
        id, shop_id, customer_id, razorpay_order_id, amount_inr, amount_paise, currency, items_json, notes, status
      ) VALUES ($1,$2,$3,$4,$5,$6,'INR',$7::jsonb,$8,'CREATED')`,
      [
        crypto.randomUUID(),
        slugShop.id,
        customer.id,
        rzpOrder.id,
        totalAmount,
        amountPaise,
        JSON.stringify(cartItems),
        String(req.body?.notes || '').trim(),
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
      `SELECT id, shop_id, full_name, phone, offer_note FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
      [decoded.customerId, slugShop.id]
    );
    const customer = custRes.rows[0];
    const itemsSnapshot = Array.isArray(txn.items_json) && txn.items_json.length > 0
      ? txn.items_json
      : await fetchCustomerCart(customer.id);

    const noteCombined = [customer.offer_note || '', txn.notes || notes || '']
      .map((s) => String(s).trim())
      .filter(Boolean)
      .join(' | ');

    const orderRes = await client.query(
      `INSERT INTO storefront_orders (
        shop_id, customer_id, customer_name, customer_phone, items, total_amount,
        offer_note, status, payment_method, payment_status, razorpay_order_id, razorpay_payment_id
      ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'CONFIRMED','RAZORPAY','PAID',$8,$9)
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
      `SELECT id, shop_id, client_code, full_name, email, user_id, phone, city, preference, client_source,
              offer_note, offer_updated_at, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at,
              (password_hash IS NOT NULL AND (COALESCE(user_id, '') <> '' OR COALESCE(email, '') <> '')) AS has_portal_credentials
       FROM storefront_customers
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [shopId]
    );

    const cartsRes = await query(
      `SELECT c.customer_id, c.item_id, c.quantity, c.selected_variant, c.updated_at,
              i.name, i.sku, i.selling_price, i.image_url, i.category
       FROM storefront_customer_carts c
       JOIN inventory_items i ON i.id = c.item_id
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

    const customers = (customersRes.rows || []).map((cust) => {
      const cartItems = cartsByCustomer[cust.id] || [];
      const cartTotal = cartItems.reduce(
        (sum, item) => sum + Number(item.selling_price || 0) * Number(item.quantity || 1),
        0
      );
      const lastUpdated = cartItems.length > 0 ? cartItems[0].updated_at : null;
      const off = offlineStatsMap.get(Number(cust.id)) || { purchase_count: 0, total_spent: 0 };
      const onl = onlineStatsMap.get(Number(cust.id)) || { order_count: 0, total_spent: 0 };
      const code = cust.client_code || `CL-${1000 + Number(cust.id)}`;
      return {
        ...cust,
        client_code: code,
        full_name: canSeeNames ? cust.full_name : code,
        email: canSeeNames ? cust.email || '' : '',
        phone: canSeeNames ? cust.phone || '' : '',
        user_id: canSeeNames ? cust.user_id || '' : '',
        has_portal_credentials: Boolean(cust.has_portal_credentials),
        cart_items: cartItems,
        cart_total: cartTotal,
        cart_count: cartItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0),
        cart_updated_at: lastUpdated,
        offline_purchase_count: Number(off.purchase_count || 0),
        online_order_count: Number(onl.order_count || 0),
        lifetime_value: Number(off.total_spent || 0) + Number(onl.total_spent || 0),
      };
    });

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
      `SELECT id FROM storefront_customers WHERE shop_id = $1 AND UPPER(COALESCE(client_code, '')) = UPPER($2)`,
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
        `SELECT id FROM storefront_customers
         WHERE shop_id = $1 AND (LOWER(COALESCE(user_id, '')) = LOWER($2) OR LOWER(COALESCE(email, '')) = LOWER($2))`,
        [shopId, cleanUserId]
      );
      if (dup.rowCount > 0) {
        return res.status(409).json({ success: false, message: 'A client with this User ID / Email already exists in this shop.' });
      }
    }

    if (password && String(password).length < 4) {
      return res.status(400).json({ success: false, message: 'Password must be at least 4 characters.' });
    }

    const passwordHash = password ? hashPassword(password) : null;

    const actor = getAuditActor(req);
    const inserted = await query(
      `INSERT INTO storefront_customers (
         shop_id, client_code, full_name, email, user_id, phone, city, preference, client_source, password_hash,
         created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        shopId,
        cleanCode,
        String(full_name).trim(),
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
    const customerId = Number(req.params.customerId);
    const { client_code, full_name, phone, email, city, preference } = req.body || {};

    const curRes = await query(
      `SELECT * FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
      [customerId, shopId]
    );
    if (curRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client not found in this shop.' });
    }
    const cur = curRes.rows[0];
    const nextCode =
      client_code !== undefined && String(client_code).trim() !== ''
        ? String(client_code).toUpperCase().trim().replace(/\s+/g, '-')
        : cur.client_code;

    if (nextCode) {
      const dupCode = await query(
        `SELECT id FROM storefront_customers
         WHERE shop_id = $1 AND id <> $2 AND UPPER(COALESCE(client_code, '')) = UPPER($3)`,
        [shopId, customerId, nextCode]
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
        : cur.full_name;

    const updActor = getAuditActor(req);
    const updated = await query(
      `UPDATE storefront_customers
       SET client_code = $1,
           full_name = $2,
           phone = COALESCE($3, phone),
           email = COALESCE($4, email),
           city = COALESCE($5, city),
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
        customerId,
        shopId,
        updActor.id,
        updActor.name,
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
    const customerId = Number(req.params.customerId);
    const canSeeNames = isClientPiiAuthorized(req.user);

    const custRes = await query(
      `SELECT *,
              (password_hash IS NOT NULL AND (COALESCE(user_id, '') <> '' OR COALESCE(email, '') <> '')) AS has_portal_credentials
       FROM storefront_customers
       WHERE id = $1 AND shop_id = $2`,
      [customerId, shopId]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client not found in this shop.' });
    }

    const rawCust = custRes.rows[0];
    const cleanCode = rawCust.client_code || `CL-${1000 + Number(rawCust.id)}`;
    const clientSummary = {
      id: rawCust.id,
      shop_id: rawCust.shop_id,
      client_code: cleanCode,
      full_name: canSeeNames ? rawCust.full_name : cleanCode,
      email: canSeeNames ? rawCust.email || '' : '',
      phone: canSeeNames ? rawCust.phone || '' : '',
      user_id: canSeeNames ? rawCust.user_id || '' : '',
      city: rawCust.city || '',
      preference: rawCust.preference || '',
      client_source: rawCust.client_source || 'OFFLINE',
      offer_note: rawCust.offer_note || '',
      has_portal_credentials: Boolean(rawCust.has_portal_credentials),
      created_at: rawCust.created_at,
    };

    // 1. Cart
    const cart = await fetchCustomerCart(rawCust.id);

    // 2. Orders & Purchase History
    const cleanPhone = normalizePhoneDigits(rawCust.phone || '');
    const [onlineOrdRes, offlineSalesRes] = await Promise.all([
      query(
        `SELECT id, items, total_amount, offer_note, status, created_at
         FROM storefront_orders
         WHERE shop_id = $1 AND customer_id = $2
         ORDER BY created_at DESC`,
        [shopId, rawCust.id]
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
        [shopId, rawCust.id, cleanPhone, rawCust.full_name || '']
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
        payment_method: 'Storefront',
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
        [shopId, rawCust.id, cleanCode, rawCust.full_name || '']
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
        [shopId, rawCust.id, cleanCode, rawCust.full_name || '']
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
          client_name: canSeeNames ? j.client_name || rawCust.full_name : cleanCode,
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
          client_name: canSeeNames ? po.client_name || rawCust.full_name : cleanCode,
          created_at: po.created_at,
        })),
    ];

    // 4. Custom Designs / Inquiries
    const inqRes = await query(
      `SELECT id, customer_id, customer_name, email, phone, subject, message, status, owner_reply, reference_image, created_at
       FROM storefront_inquiries
       WHERE shop_id = $1
         AND (
           customer_id = $2
           OR ($3 <> '' AND LOWER(COALESCE(email, '')) = LOWER($3))
           OR ($4 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = $4)
         )
       ORDER BY created_at DESC`,
      [shopId, rawCust.id, rawCust.email || '', cleanPhone]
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
      [shopId, rawCust.id, cleanCode]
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
      assigned_client_name: canSeeNames ? r.assigned_client_name || rawCust.full_name : cleanCode,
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
      `SELECT id, token, title, filters_json, sku_snapshot, expires_at, is_active, view_count, created_at
       FROM design_catalogue_shares
       WHERE shop_id = $1
       ORDER BY created_at DESC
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
    const customerId = Number(req.params.customerId);
    const { user_id, password } = req.body || {};

    if (!customerId) {
      return res.status(400).json({ success: false, message: 'Invalid client ID.' });
    }

    const existingRes = await query(
      `SELECT * FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
      [customerId, shopId]
    );
    if (existingRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Client not found in this shop.' });
    }

    const existing = existingRes.rows[0];
    const nextUserId =
      user_id !== undefined && String(user_id).trim() !== ''
        ? String(user_id).trim()
        : existing.user_id || existing.email || '';

    if (!nextUserId) {
      return res.status(400).json({ success: false, message: 'User ID is required for client login.' });
    }

    const dup = await query(
      `SELECT id FROM storefront_customers
       WHERE shop_id = $1 AND id <> $2
         AND (LOWER(COALESCE(user_id, '')) = LOWER($3) OR LOWER(COALESCE(email, '')) = LOWER($3))`,
      [shopId, customerId, nextUserId]
    );
    if (dup.rowCount > 0) {
      return res.status(409).json({ success: false, message: 'This User ID is already assigned to another client.' });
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
      `UPDATE storefront_customers
       SET user_id = $1, password_hash = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [nextUserId, nextPasswordHash, customerId, shopId, credActor.id, credActor.name]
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

    const { customer_id = null, customer_name, email = '', phone, item_id = null, subject = '', message, reference_image = '' } = req.body || {};
    if (!customer_name || !String(customer_name).trim()) {
      return res.status(400).json({ success: false, message: 'Name is required.' });
    }
    if (!phone || !String(phone).trim()) {
      return res.status(400).json({ success: false, message: 'Phone / WhatsApp is required.' });
    }
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Message is required.' });
    }

    const inqActorId = customer_id ? `client-${Number(customer_id)}` : null;
    const inqActorName = String(customer_name).trim();
    const insertRes = await query(
      `INSERT INTO storefront_inquiries (shop_id, customer_id, customer_name, email, phone, item_id, subject, message, reference_image, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        shop.id,
        customer_id ? Number(customer_id) : null,
        String(customer_name).trim(),
        String(email || '').trim(),
        String(phone).trim(),
        item_id ? String(item_id).trim() : null,
        String(subject || '').trim(),
        String(message).trim(),
        String(reference_image || '').trim(),
        inqActorId,
        inqActorName,
      ]
    );

    res.status(201).json({ success: true, inquiry: insertRes.rows[0] });
  } catch (err) {
    console.error('[createPublicStorefrontInquiry Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit inquiry', error: err.message });
  }
};

export const getShopStorefrontInquiries = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const resRows = await query(
      `SELECT id, customer_id, customer_name, email, phone, item_id, subject, message, status, owner_reply, reference_image,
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
      `UPDATE storefront_customers
       SET offer_note = $1, offer_updated_at = NOW(), updated_by_id = $4, updated_by_name = $5, updated_at = NOW()
       WHERE id = $2 AND shop_id = $3
       RETURNING id, offer_note, offer_updated_at, updated_by_id, updated_by_name, updated_at`,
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
      `SELECT id, full_name, phone, offer_note FROM storefront_customers WHERE id = $1 AND shop_id = $2`,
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
    const orderRes = await query(
      `INSERT INTO storefront_orders (shop_id, customer_id, customer_name, customer_phone, items, total_amount, offer_note, status, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'CONFIRMED', $8, $9)
       RETURNING *`,
      [
        req.shopId,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(cartItems),
        totalAmount,
        customer.offer_note || '',
        ordActor.id,
        ordActor.name,
      ]
    );

    await query(`DELETE FROM storefront_customer_carts WHERE customer_id = $1`, [customer.id]);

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
      `SELECT COUNT(*)::int AS total_customers FROM storefront_customers WHERE shop_id = $1`,
      [shopId]
    );

    const cartRes = await query(
      `SELECT COALESCE(SUM(COALESCE(i.selling_price, 0) * c.quantity), 0)::numeric AS active_cart_value
       FROM storefront_customer_carts c
       JOIN inventory_items i ON i.id = c.item_id
       WHERE c.shop_id = $1`,
      [shopId]
    );

    const inqRes = await query(
      `SELECT id, customer_name, phone, email, subject, message, status, reference_image, created_at
       FROM storefront_inquiries
       WHERE shop_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [shopId]
    );

    const ordRes = await query(
      `SELECT id, customer_name, customer_phone, total_amount, status, items, created_at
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
        type: 'Storefront Order',
        customer_name: o.customer_name || 'Customer',
        phone: o.customer_phone || '',
        summary: `${Array.isArray(o.items) ? o.items.length : 0} item(s)`,
        amount: Number(o.total_amount || 0),
        status: o.status || 'CONFIRMED',
        reference_image: '',
        created_at: o.created_at,
      })),
      ...inquiries.map((inq) => {
        const isCustom = !inq.subject || inq.subject.toLowerCase().includes('custom design');
        return {
          uid: `INQ-${inq.id}`,
          type: isCustom ? 'Custom Design Request' : 'Order Inquiry',
          customer_name: inq.customer_name,
          phone: inq.phone || '',
          summary: inq.subject && !isCustom ? inq.subject : inq.message,
          amount: null,
          status: inq.status || 'NEW',
          reference_image: inq.reference_image || '',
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
