import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../../database/db.js';
import { config } from '../../config/index.js';
import {
  DEFAULT_SHOP_MODULES,
  ALL_USER_PERMISSIONS,
  ensureShopModules,
} from '../../config/modulesCatalog.js';
import {
  adminAdjustShopTrial,
  adminGetShopPaymentsAndTrials,
  enrichShopsWithSubscriptionsAndUsage,
} from '../payments/paymentsController.js';
import { DEFAULT_TRIAL_DAYS } from '../../utils/razorpayHelpers.js';

let defaultPlatformAdminEnsured = false;

const ensureDefaultPlatformAdmin = async () => {
  if (defaultPlatformAdminEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS platform_users (
      id VARCHAR(36) PRIMARY KEY,
      user_id VARCHAR(100) UNIQUE NOT NULL,
      email VARCHAR(180),
      full_name VARCHAR(255),
      password_hash TEXT NOT NULL,
      role VARCHAR(60) DEFAULT 'PLATFORM_SUPER_ADMIN',
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE platform_users ADD COLUMN IF NOT EXISTS user_id VARCHAR(100)`);
  await query(`ALTER TABLE platform_users ADD COLUMN IF NOT EXISTS email VARCHAR(180)`);
  await query(`ALTER TABLE platform_users ADD COLUMN IF NOT EXISTS full_name VARCHAR(255)`);
  await query(`ALTER TABLE platform_users ADD COLUMN IF NOT EXISTS role VARCHAR(60) DEFAULT 'PLATFORM_SUPER_ADMIN'`);
  await query(`ALTER TABLE platform_users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE`);

  const existing = await query(`SELECT id FROM platform_users LIMIT 1`);
  if (existing.rowCount === 0) {
    const hash = await bcrypt.hash('admin', 10);
    await query(
      `INSERT INTO platform_users (id, user_id, email, full_name, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5, 'PLATFORM_SUPER_ADMIN', TRUE)
       ON CONFLICT (user_id) DO NOTHING`,
      [crypto.randomUUID(), 'admin', 'admin@nrxtoo.com', 'Platform Super Admin', hash]
    );
  }
  defaultPlatformAdminEnsured = true;
};

export const platformLogin = async (req, res) => {
  try {
    await ensureDefaultPlatformAdmin();
    const { user_id, password } = req.body;

    if (!user_id || !password) {
      return res.status(400).json({ success: false, message: 'Platform Super Admin User ID and password are required.' });
    }

    const cleanUserId = String(user_id).trim().toLowerCase();

    const result = await query(
      `SELECT * FROM platform_users WHERE LOWER(user_id) = LOWER($1) OR LOWER(email) = LOWER($1)`,
      [cleanUserId]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        success: false,
        message: `Invalid credentials. No Platform Super Admin account with User ID '${cleanUserId}'.`,
      });
    }

    const admin = result.rows[0];
    const passwordMatch = await bcrypt.compare(password, admin.password_hash);

    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid platform super admin password.',
      });
    }

    const payload = {
      userId: admin.id,
      user_id: admin.user_id,
      email: admin.email,
      shopId: 'PLATFORM_GLOBAL',
      role: 'PLATFORM_SUPER_ADMIN',
      hrLevel: 'DIRECTOR',
      permissions: ['*'],
      isPlatformAdmin: true,
    };

    const token = jwt.sign(payload, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn,
    });

    res.json({
      success: true,
      message: 'Platform Super Admin authenticated.',
      token,
      platform_user: {
        id: admin.id,
        user_id: admin.user_id,
        email: admin.email,
        full_name: admin.full_name,
        role: admin.role,
      },
    });
  } catch (err) {
    console.error('[Platform Login Error]:', err);
    res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
  }
};

export const updatePlatformCredentials = async (req, res) => {
  try {
    const { user_id, new_password } = req.body || {};
    if (!user_id || !String(user_id).trim()) {
      return res.status(400).json({ success: false, message: 'User ID is required.' });
    }
    if (!new_password || String(new_password).length < 4) {
      return res.status(400).json({ success: false, message: 'New password must be at least 4 characters.' });
    }
    const cleanUserId = String(user_id).trim().toLowerCase();
    const hash = await bcrypt.hash(String(new_password), 10);
    const updated = await query(
      `UPDATE platform_users SET user_id = $1, password_hash = $2 WHERE id = $3 RETURNING id, user_id, email, full_name, role`,
      [cleanUserId, hash, req.user.userId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Platform admin account not found.' });
    }
    res.json({ success: true, message: 'Credentials updated successfully.', admin: updated.rows[0] });
  } catch (err) {
    console.error('[updatePlatformCredentials Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update credentials', error: err.message });
  }
};

export const getPlatformMe = async (req, res) => {
  try {
    if (!req.user || !req.user.isPlatformAdmin) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const result = await query(
      `SELECT id, user_id, email, full_name, role FROM platform_users WHERE id = $1`,
      [req.user.userId]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Platform user not found.' });
    }

    res.json({ success: true, platform_user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error', error: err.message });
  }
};

export const getShops = async (_req, res) => {
  try {
    const shopIdsRes = await query(`SELECT id FROM shops`);
    for (const row of shopIdsRes.rows) {
      await ensureShopModules(row.id);
    }

    const shopsResult = await query(
      `SELECT s.*, 
        COUNT(DISTINCT u.id) as user_count,
        COUNT(DISTINCT i.id) as item_count,
        COALESCE(
          json_agg(DISTINCT jsonb_build_object(
            'module_key', sm.module_key,
            'module_name', sm.module_name,
            'is_enabled', sm.is_enabled
          )) FILTER (WHERE sm.module_key IS NOT NULL),
          '[]'
        ) as modules
       FROM shops s
       LEFT JOIN users u ON u.shop_id = s.id
       LEFT JOIN inventory_items i ON i.shop_id = s.id
       LEFT JOIN shop_modules sm ON sm.shop_id = s.id
       GROUP BY s.id
       ORDER BY s.created_at DESC`
    );

    const enriched = await enrichShopsWithSubscriptionsAndUsage(shopsResult.rows || []);
    res.json({ success: true, shops: enriched });
  } catch (err) {
    console.error('[Platform getShops Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve shops', error: err.message });
  }
};

export const adjustShopTrialPlatformAdmin = async (req, res) => {
  try {
    const { shopId } = req.params;
    const { extend_days, trial_ends_at, reason, allowed_user_limit } = req.body || {};
    const updatedShop = await adminAdjustShopTrial({
      shopId,
      extendDays: extend_days,
      trialEndsAt: trial_ends_at,
      reason,
      allowedUserLimit: allowed_user_limit,
      actor: req.user?.user_id || req.user?.userId || 'platform_admin',
    });
    res.json({ success: true, message: 'Trial & subscription settings updated.', shop: updatedShop });
  } catch (err) {
    console.error('[Platform adjustShopTrial Error]:', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Failed to adjust trial' });
  }
};

export const getShopPaymentHistoryPlatformAdmin = async (req, res) => {
  try {
    const { shopId } = req.params;
    const data = await adminGetShopPaymentsAndTrials(shopId);
    res.json({ success: true, ...data });
  } catch (err) {
    console.error('[Platform getShopPaymentHistory Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load payment history', error: err.message });
  }
};

export const createShop = async (req, res) => {
  try {
    const { name, slug, tagline, logo_url, banner_url, address, phone, email, gstin, currency, currency_symbol, initial_admin } = req.body;

    if (!name || !slug) {
      return res.status(400).json({ success: false, message: 'Shop name and slug are required.' });
    }

    const shopId = `shop-${Date.now()}`;
    const trialEndsAt = new Date(Date.now() + DEFAULT_TRIAL_DAYS * 86400000);

    await query(
      `INSERT INTO shops (id, name, slug, tagline, logo_url, banner_url, address, phone, email, gstin, currency, currency_symbol, is_active, trial_ends_at, plan_status, subscription_plan, current_period_start)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, $13, 'TRIAL', 'free_trial', NOW())`,
      [shopId, name, slug.toLowerCase().trim(), tagline || '', logo_url || '', banner_url || '', address || '', phone || '', email || '', gstin || '', currency || 'INR', currency_symbol || '₹', trialEndsAt]
    );

    for (const mod of DEFAULT_SHOP_MODULES) {
      await query(
        `INSERT INTO shop_modules (id, shop_id, module_key, module_name, description, icon_name, is_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [`mod-${shopId}-${mod.key}`, shopId, mod.key, mod.name, mod.description, mod.icon, mod.defaultEnabled]
      );
    }

    if (initial_admin && initial_admin.user_id && initial_admin.password) {
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(initial_admin.password, salt);
      const userId = `usr-admin-${Date.now()}`;

      await query(
        `INSERT INTO users (id, shop_id, user_id, full_name, email, password_hash, role, hr_level, permissions, is_active, designation)
         VALUES ($1, $2, $3, $4, $5, $6, 'ADMIN', 'DIRECTOR', $7, TRUE, 'Managing Director')`,
        [
          userId,
          shopId,
          String(initial_admin.user_id).trim().toLowerCase(),
          initial_admin.full_name || `${name} Admin`,
          initial_admin.email || '',
          hashedPassword,
          [...ALL_USER_PERMISSIONS],
        ]
      );
    }

    const createdShop = await query(`SELECT * FROM shops WHERE id = $1`, [shopId]);

    res.status(201).json({
      success: true,
      message: 'New shop created successfully.',
      shop: createdShop.rows[0],
    });
  } catch (err) {
    console.error('[createShop Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create shop.', error: err.message });
  }
};

export const toggleModule = async (req, res) => {
  try {
    const { shopId } = req.params;
    const { module_key, is_enabled } = req.body;

    if (!module_key || typeof is_enabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'module_key and boolean is_enabled are required.' });
    }

    const checkMod = await query(
      `SELECT * FROM shop_modules WHERE shop_id = $1 AND module_key = $2`,
      [shopId, module_key]
    );

    if (checkMod.rowCount === 0) {
      const modDef = DEFAULT_SHOP_MODULES.find((m) => m.key === module_key);
      await query(
        `INSERT INTO shop_modules (id, shop_id, module_key, module_name, description, icon_name, is_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          `mod-${shopId}-${module_key}`,
          shopId,
          module_key,
          modDef?.name || module_key,
          modDef?.description || '',
          modDef?.icon || 'Gem',
          is_enabled,
        ]
      );
    } else {
      await query(
        `UPDATE shop_modules SET is_enabled = $1, updated_at = NOW() WHERE shop_id = $2 AND module_key = $3`,
        [is_enabled, shopId, module_key]
      );
    }

    res.json({
      success: true,
      message: `Module '${module_key}' for shop '${shopId}' set to ${is_enabled ? 'ENABLED' : 'DISABLED'}.`,
    });
  } catch (err) {
    console.error('[toggleModule Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update module status.', error: err.message });
  }
};

export const getPlatformStats = async (_req, res) => {
  try {
    const shopCount = await query(`SELECT COUNT(*) as count FROM shops WHERE is_active = TRUE`);
    const userCount = await query(`SELECT COUNT(*) as count FROM users WHERE is_active = TRUE`);
    const itemCount = await query(`SELECT COUNT(*) as count, COALESCE(SUM(current_stock * selling_price), 0) as total_val FROM inventory_items`);
    const txnCount = await query(`SELECT COUNT(*) as count, COALESCE(SUM(total_amount), 0) as total_vol FROM stock_transactions`);

    res.json({
      success: true,
      stats: {
        total_shops: parseInt(shopCount.rows[0].count, 10),
        total_users: parseInt(userCount.rows[0].count, 10),
        total_items: parseInt(itemCount.rows[0].count, 10),
        total_inventory_value: parseFloat(itemCount.rows[0].total_val),
        total_transactions: parseInt(txnCount.rows[0].count, 10),
        total_transaction_volume: parseFloat(txnCount.rows[0].total_vol),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch platform stats', error: err.message });
  }
};

let modulePricingEnsured = false;

export const DEFAULT_MODULE_PRICING = [
  { module_key: 'inventory', module_name: 'Shop & Inventory', monthly_price: 999, yearly_price: 9990, is_included_default: true, description: 'Vault, hallmark gold & gemstone stock' },
  { module_key: 'admin', module_name: 'Admin Panel', monthly_price: 0, yearly_price: 0, is_included_default: true, description: 'Roles, staff access & module visibility' },
  { module_key: 'hr', module_name: 'HR Management', monthly_price: 499, yearly_price: 4990, is_included_default: true, description: 'Attendance, payroll, leave & gatepasses' },
  { module_key: 'clients', module_name: 'Client & Catalogue Portal', monthly_price: 499, yearly_price: 4990, is_included_default: true, description: 'VIP clients, private links & inquiries' },
  { module_key: 'billing', module_name: 'Accounting & Billing', monthly_price: 799, yearly_price: 7990, is_included_default: true, description: 'GST invoices, challans & e-way bills' },
  { module_key: 'ecommerce', module_name: 'Online Shop & E-Commerce', monthly_price: 1499, yearly_price: 14990, is_included_default: true, description: 'Boutique storefront & custom orders' },
  { module_key: 'fms', module_name: 'Flow Chart Management (FMS)', monthly_price: 699, yearly_price: 6990, is_included_default: true, description: 'QC workflows & branching runs' },
  { module_key: 'family', module_name: 'Family', monthly_price: 299, yearly_price: 2990, is_included_default: true, description: 'Employee mobile login for attendance & leaves' },
  { module_key: 'chats', module_name: 'Chats', monthly_price: 299, yearly_price: 2990, is_included_default: true, description: 'Role-based team messaging & escalations' },
  { module_key: 'production', module_name: 'Production', monthly_price: 999, yearly_price: 9990, is_included_default: true, description: 'Job cards, SKU BOM, QC & jewellery production' },
  { module_key: 'files', module_name: 'Files & Media', monthly_price: 199, yearly_price: 1990, is_included_default: true, description: 'Persistent media vault for logos, SKUs & QC assets' },
];

const USER_TIERS = [
  { id: '1_user', label: '1 User', seats: 1, monthly_price: 0, yearly_price: 0, description: 'Owner / Single Operator' },
  { id: '10_users', label: '10 Users', seats: 10, monthly_price: 299, yearly_price: 2870, description: 'Showroom & Sales Team' },
  { id: '50_users', label: '50 Users', seats: 50, monthly_price: 899, yearly_price: 8630, description: 'Multi-Counter & Workshop' },
  { id: '100_plus_users', label: '100+ Users', seats: 100, monthly_price: 1699, yearly_price: 16310, description: 'Enterprise & Factory Scale' },
];

const STORAGE_COST_TIERS = [
  { id: 'storage_free', label: '5 GB Starter', capacity_gb: 5, basePaidInfraCostAfterFreeTier: 0, description: 'Included baseline media storage' },
  { id: 'storage_25', label: '25 GB Vault', capacity_gb: 25, basePaidInfraCostAfterFreeTier: 90, description: 'Logos, banners & 500+ SKU photos' },
  { id: 'storage_100', label: '100 GB Studio', capacity_gb: 100, basePaidInfraCostAfterFreeTier: 220, description: 'High-res multi-view SKUs & QC archives' },
  { id: 'storage_500', label: '500 GB Enterprise', capacity_gb: 500, basePaidInfraCostAfterFreeTier: 680, description: 'Full factory & multi-branch archive' },
];

const buildPublicStorageTiers = () =>
  STORAGE_COST_TIERS.map((tier) => {
    const monthly_price =
      tier.basePaidInfraCostAfterFreeTier === 0
        ? 0
        : Math.round(tier.basePaidInfraCostAfterFreeTier * 1.1);
    const yearly_price =
      monthly_price === 0 ? 0 : Math.round(monthly_price * 12 * 0.8);
    return {
      id: tier.id,
      label: tier.label,
      capacity_gb: tier.capacity_gb,
      monthly_price,
      yearly_price,
      is_free_baseline: monthly_price === 0,
      description: tier.description,
    };
  });

export const ensureModulePricingTable = async () => {
  if (modulePricingEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS module_pricing (
      module_key VARCHAR(60) PRIMARY KEY,
      module_name VARCHAR(120) NOT NULL,
      monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
      yearly_price NUMERIC(12, 2),
      is_included_default BOOLEAN DEFAULT TRUE,
      description TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  for (const mod of DEFAULT_MODULE_PRICING) {
    await query(
      `INSERT INTO module_pricing (module_key, module_name, monthly_price, yearly_price, is_included_default, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (module_key) DO NOTHING`,
      [mod.module_key, mod.module_name, mod.monthly_price, mod.yearly_price, mod.is_included_default, mod.description]
    );
  }
  modulePricingEnsured = true;
};

export const getModulePricing = async (_req, res) => {
  try {
    await ensureModulePricingTable();
    const rowsRes = await query(`SELECT * FROM module_pricing ORDER BY module_key ASC`);
    res.json({
      success: true,
      pricing: rowsRes.rows || [],
      user_tiers: USER_TIERS,
      storage_tiers: buildPublicStorageTiers(),
    });
  } catch (err) {
    console.error('[getModulePricing Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load module pricing', error: err.message });
  }
};

export const updateModulePricing = async (req, res) => {
  try {
    await ensureModulePricingTable();
    const { items } = req.body || {};
    const list = Array.isArray(items) ? items : [req.body];

    for (const item of list) {
      if (!item?.module_key) continue;
      await query(
        `UPDATE module_pricing
         SET monthly_price = COALESCE($1, monthly_price),
             yearly_price = COALESCE($2, yearly_price),
             is_included_default = COALESCE($3, is_included_default),
             updated_at = NOW()
         WHERE module_key = $4`,
        [
          item.monthly_price !== undefined ? Number(item.monthly_price) : null,
          item.yearly_price !== undefined ? Number(item.yearly_price) : null,
          item.is_included_default !== undefined ? Boolean(item.is_included_default) : null,
          String(item.module_key),
        ]
      );
    }

    const rowsRes = await query(`SELECT * FROM module_pricing ORDER BY module_key ASC`);
    res.json({ success: true, message: 'Module pricing updated.', pricing: rowsRes.rows || [] });
  } catch (err) {
    console.error('[updateModulePricing Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update module pricing', error: err.message });
  }
};
