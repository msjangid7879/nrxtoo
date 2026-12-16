import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query } from '../../database/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nrxtoo_dev_secret_key_change_me';

let tablesEnsured = false;

export const ensureStorefrontCustomerTables = async () => {
  if (tablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS storefront_customers (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(180) NOT NULL,
      phone VARCHAR(40),
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, email)
    )
  `);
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
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS offer_note TEXT`);
  await query(`ALTER TABLE storefront_customers ADD COLUMN IF NOT EXISTS offer_updated_at TIMESTAMP`);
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
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  tablesEnsured = true;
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
      email: customer.email,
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

    const { full_name, email, phone = '', password } = req.body || {};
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
    const existing = await query(
      `SELECT id FROM storefront_customers WHERE shop_id = $1 AND LOWER(email) = $2`,
      [shop.id, normalizedEmail]
    );
    if (existing.rowCount > 0) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    const passwordHash = hashPassword(password);
    const insertRes = await query(
      `INSERT INTO storefront_customers (shop_id, full_name, email, phone, password_hash)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, shop_id, full_name, email, phone, created_at`,
      [shop.id, String(full_name).trim(), normalizedEmail, String(phone || '').trim(), passwordHash]
    );

    const customer = insertRes.rows[0];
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

    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const custRes = await query(
      `SELECT id, shop_id, full_name, email, phone, password_hash, created_at
       FROM storefront_customers
       WHERE shop_id = $1 AND LOWER(email) = $2`,
      [shop.id, normalizedEmail]
    );

    if (custRes.rowCount === 0 || !verifyPassword(password, custRes.rows[0].password_hash)) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const { password_hash, ...customer } = custRes.rows[0];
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
    const decoded = extractCustomerFromAuth(req);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const custRes = await query(
      `SELECT id, shop_id, full_name, email, phone, created_at
       FROM storefront_customers
       WHERE id = $1`,
      [decoded.customerId]
    );
    if (custRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }

    const customer = custRes.rows[0];
    const cart = await fetchCustomerCart(customer.id);
    const inqRes = await query(
      `SELECT id, subject, message, status, owner_reply, created_at
       FROM storefront_inquiries
       WHERE shop_id = $1
         AND (
           customer_id = $2
           OR ($3 <> '' AND LOWER(email) = LOWER($3))
           OR ($4 <> '' AND phone = $4)
         )
       ORDER BY created_at DESC`,
      [customer.shop_id, customer.id, customer.email || '', customer.phone || '']
    );
    res.json({ success: true, customer, cart, inquiries: inqRes.rows || [] });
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

export const getShopStorefrontCustomers = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    const shopId = req.shopId;
    if (!shopId) {
      return res.status(400).json({ success: false, message: 'Shop ID context missing' });
    }

    const customersRes = await query(
      `SELECT id, full_name, email, phone, offer_note, offer_updated_at, created_at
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
      return {
        ...cust,
        cart_items: cartItems,
        cart_total: cartTotal,
        cart_count: cartItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0),
        cart_updated_at: lastUpdated,
      };
    });

    res.json({ success: true, customers });
  } catch (err) {
    console.error('[getShopStorefrontCustomers Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load storefront customers', error: err.message });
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

    const insertRes = await query(
      `INSERT INTO storefront_inquiries (shop_id, customer_id, customer_name, email, phone, item_id, subject, message, reference_image)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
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
      `SELECT id, customer_id, customer_name, email, phone, item_id, subject, message, status, owner_reply, reference_image, created_at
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
    const updated = await query(
      `UPDATE storefront_inquiries
       SET status = $1, owner_reply = $2
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(status).trim(), String(owner_reply || '').trim(), Number(id), req.shopId]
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
    const updated = await query(
      `UPDATE storefront_customers
       SET offer_note = $1, offer_updated_at = NOW()
       WHERE id = $2 AND shop_id = $3
       RETURNING id, offer_note, offer_updated_at`,
      [String(offer_note || '').trim(), Number(customerId), req.shopId]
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

    const orderRes = await query(
      `INSERT INTO storefront_orders (shop_id, customer_id, customer_name, customer_phone, items, total_amount, offer_note, status)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'CONFIRMED')
       RETURNING *`,
      [
        req.shopId,
        customer.id,
        customer.full_name,
        customer.phone || '',
        JSON.stringify(cartItems),
        totalAmount,
        customer.offer_note || '',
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
