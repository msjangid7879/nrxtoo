import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../../database/db.js';
import { config } from '../../config/index.js';
import {
  DEFAULT_SHOP_MODULES,
  ALL_USER_PERMISSIONS,
  MODULE_ORDER_SQL,
  ensureShopModules,
} from '../../config/modulesCatalog.js';
import { ensureUserTabPermissionsColumn } from '../../middleware/authGuard.js';
import { buildFullAccessMatrix } from '../../config/modulePermissionsConfig.js';
import { ensureShopThemeColumn, sanitizeThemeConfig } from '../../utils/shopTheme.js';
import { ensurePaymentAndSubscriptionTables, syncExpiredShopStatuses } from '../payments/paymentsController.js';
import { computeShopValidityState } from '../../utils/razorpayHelpers.js';

/**
 * 1. SIGNUP FLOW (Only Shop Owner / Admin)
 * Creates new shop tenant, enables all 4 core modules, and registers Owner Admin with unique user_id.
 */
export const signup = async (req, res) => {
  try {
    const {
      shop_name,
      slug,
      tagline,
      address,
      phone,
      gstin,
      currency = 'INR',
      currency_symbol = '₹',
      trial_days,
      selected_bundle = 'all',
      billing_cycle = 'monthly',
      selected_user_tier = '1_user',
      selected_storage_tier = 'storage_free',
      full_name,
      email,
      user_id,
      password,
    } = req.body;

    // Validation
    if (!shop_name || !slug || !full_name || !email || !user_id || !password) {
      return res.status(400).json({
        success: false,
        message: 'Shop Name, Shop Code/Slug, Owner Name, Email, User ID, and Password are required.',
      });
    }

    const cleanUserId = String(user_id).trim().toLowerCase();
    const cleanSlug = String(slug).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');

    // Check if user_id is already taken
    const existingUser = await query(
      `SELECT id FROM users WHERE LOWER(user_id) = LOWER($1)`,
      [cleanUserId]
    );
    if (existingUser.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: `User ID '${cleanUserId}' is already taken. Please choose a different unique User ID.`,
      });
    }

    // Check if shop slug is already taken
    const existingShop = await query(
      `SELECT id FROM shops WHERE LOWER(slug) = LOWER($1)`,
      [cleanSlug]
    );
    if (existingShop.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Shop Code/Slug '${cleanSlug}' is already registered. Please choose a different code.`,
      });
    }

    // Ensure trial & bundle columns exist safely
    await ensurePaymentAndSubscriptionTables();
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMP;`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS selected_bundle VARCHAR(60) DEFAULT 'all';`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(30) DEFAULT 'monthly';`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS selected_user_tier VARCHAR(40) DEFAULT '1_user';`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS selected_storage_tier VARCHAR(40) DEFAULT 'storage_free';`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS plan_status VARCHAR(30) DEFAULT 'TRIAL';`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(80) DEFAULT 'free_trial';`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMP;`);

    const defaultTrialDays = parseInt(process.env.FREE_TRIAL_DAYS || '14', 10);
    const parsedTrialDays = Math.min(30, Math.max(7, parseInt(trial_days || defaultTrialDays, 10) || 14));
    const trialEndsAt = new Date(Date.now() + parsedTrialDays * 24 * 60 * 60 * 1000);

    // 1. Create Shop Record
    const shopId = `shop-${Date.now()}`;
    await query(
      `INSERT INTO shops (
        id, name, slug, tagline, address, phone, email, gstin, currency, currency_symbol, is_active,
        trial_ends_at, selected_bundle, billing_cycle, selected_user_tier, selected_storage_tier,
        plan_status, subscription_plan, current_period_start
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12, $13, $14, $15, 'TRIAL', 'free_trial', NOW())`,
      [
        shopId,
        shop_name.trim(),
        cleanSlug,
        tagline || 'Finest Hallmark Jewellery & Certified Stones',
        address || '',
        phone || '',
        email.trim().toLowerCase(),
        gstin ? gstin.toUpperCase().trim() : '',
        currency,
        currency_symbol,
        trialEndsAt,
        String(selected_bundle || 'all').slice(0, 60),
        billing_cycle === 'yearly' ? 'yearly' : 'monthly',
        String(selected_user_tier || '1_user').slice(0, 40),
        String(selected_storage_tier || 'storage_free').slice(0, 40),
      ]
    );

    // 2. Initialize all core modules for this shop
    for (const mod of DEFAULT_SHOP_MODULES) {
      await query(
        `INSERT INTO shop_modules (id, shop_id, module_key, module_name, description, icon_name, is_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [`mod-${shopId}-${mod.key}`, shopId, mod.key, mod.name, mod.description, mod.icon, mod.defaultEnabled]
      );
    }

    // 3. Create Owner / Admin User
    await ensureUserTabPermissionsColumn();
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const userId = `usr-admin-${Date.now()}`;
    const allPermissions = [...ALL_USER_PERMISSIONS];
    const ownerTabPermissions = buildFullAccessMatrix({ revealClientNames: true });

    await query(
      `INSERT INTO users (
        id, shop_id, user_id, full_name, email, password_hash, role, hr_level, permissions, tab_permissions, is_active, designation
      ) VALUES ($1, $2, $3, $4, $5, $6, 'ADMIN', 'DIRECTOR', $7, $8::jsonb, TRUE, 'Shop Owner & Managing Director')`,
      [
        userId,
        shopId,
        cleanUserId,
        full_name.trim(),
        email.trim().toLowerCase(),
        passwordHash,
        allPermissions,
        JSON.stringify(ownerTabPermissions),
      ]
    );

    // 4. Generate JWT
    const tokenPayload = {
      userId,
      user_id: cleanUserId,
      shopId,
      role: 'ADMIN',
      hrLevel: 'DIRECTOR',
      permissions: allPermissions,
    };

    const token = jwt.sign(tokenPayload, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn,
    });

    await ensureShopThemeColumn(query);
    const shopResult = await query(`SELECT * FROM shops WHERE id = $1`, [shopId]);
    const activeShopRow = shopResult.rows[0]
      ? {
          ...shopResult.rows[0],
          theme_config: sanitizeThemeConfig(shopResult.rows[0].theme_config),
          validity: computeShopValidityState(shopResult.rows[0]),
        }
      : null;

    res.status(201).json({
      success: true,
      message: `Shop '${shop_name}' created successfully. Registered as Shop Owner with User ID: ${cleanUserId}`,
      token,
      user: {
        id: userId,
        shop_id: shopId,
        user_id: cleanUserId,
        full_name,
        email,
        role: 'ADMIN',
        hr_level: 'DIRECTOR',
        permissions: allPermissions,
        tab_permissions: ownerTabPermissions,
        designation: 'Shop Owner & Managing Director',
      },
      user_id: cleanUserId,
      active_shop_id: shopId,
      active_shop: activeShopRow,
      role: 'ADMIN',
      enabled_modules: DEFAULT_SHOP_MODULES.filter((m) => m.defaultEnabled).map((m) => m.key),
    });
  } catch (err) {
    console.error('[Signup Error]:', err);
    res.status(500).json({ success: false, message: 'Server error during signup.', error: err.message });
  }
};

/**
 * 2. LOGIN FLOW (User ID + Password for Everyone)
 * No email requested on the standard login form!
 */
export const login = async (req, res) => {
  try {
    await ensureUserTabPermissionsColumn();
    const { user_id, password } = req.body;

    if (!user_id || !password) {
      return res.status(400).json({
        success: false,
        message: 'User ID and Password are required.',
      });
    }

    const cleanUserId = String(user_id).trim().toLowerCase();

    // Look up user by unique user_id
    const userResult = await query(
      `SELECT * FROM users WHERE LOWER(user_id) = LOWER($1) AND is_active = TRUE`,
      [cleanUserId]
    );

    if (userResult.rowCount === 0) {
      return res.status(401).json({
        success: false,
        message: `Invalid credentials. No active account found for User ID '${cleanUserId}'.`,
      });
    }

    const userRecord = userResult.rows[0];

    // Validate password
    const passwordMatch = await bcrypt.compare(password, userRecord.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials. Incorrect password.',
      });
    }

    // Fetch active shop
    await ensurePaymentAndSubscriptionTables();
    await syncExpiredShopStatuses(userRecord.shop_id);
    await ensureShopThemeColumn(query);
    const shopResult = await query(
      `SELECT * FROM shops WHERE id = $1 AND is_active = TRUE`,
      [userRecord.shop_id]
    );

    if (shopResult.rowCount === 0) {
      return res.status(403).json({
        success: false,
        message: 'The associated shop is currently suspended or inactive.',
      });
    }
    const shop = {
      ...shopResult.rows[0],
      theme_config: sanitizeThemeConfig(shopResult.rows[0].theme_config),
      validity: computeShopValidityState(shopResult.rows[0]),
    };

    // Ensure all 6 core modules are present for this shop
    await ensureShopModules(shop.id);

    // Fetch enabled modules for this shop
    const modulesResult = await query(
      `SELECT module_key, module_name, description, icon_name, is_enabled 
       FROM shop_modules 
       WHERE shop_id = $1 AND is_enabled = TRUE
       ORDER BY ${MODULE_ORDER_SQL}`,
      [shop.id]
    );

    const enabledModules = modulesResult.rows.map((m) => m.module_key);

    // Update last_login
    await query(`UPDATE users SET last_login = NOW() WHERE id = $1`, [userRecord.id]);

    // Issue JWT
    const payload = {
      userId: userRecord.id,
      user_id: userRecord.user_id,
      email: userRecord.email,
      shopId: shop.id,
      role: userRecord.role,
      hrLevel: userRecord.hr_level,
      permissions: userRecord.permissions || [],
    };

    const token = jwt.sign(payload, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn,
    });

    res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: userRecord.id,
        shop_id: userRecord.shop_id,
        user_id: userRecord.user_id,
        full_name: userRecord.full_name,
        email: userRecord.email,
        role: userRecord.role,
        hr_level: userRecord.hr_level,
        permissions: userRecord.permissions || [],
        tab_permissions: userRecord.tab_permissions || null,
        user_group: userRecord.user_group || '',
        department: userRecord.department || '',
        assigned_locations: Array.isArray(userRecord.assigned_locations) ? userRecord.assigned_locations : [],
        allow_edit_days: userRecord.allow_edit_days ?? null,
        allow_data_export: userRecord.allow_data_export !== undefined ? Boolean(userRecord.allow_data_export) : true,
        hide_costing: Boolean(userRecord.hide_costing),
        hide_valuation: Boolean(userRecord.hide_valuation),
        designation: userRecord.designation,
        phone: userRecord.phone,
      },
      user_id: userRecord.user_id,
      active_shop_id: shop.id,
      active_shop: shop,
      role: userRecord.role,
      enabled_modules: enabledModules,
      modules_details: modulesResult.rows,
    });
  } catch (err) {
    console.error('[Login Error]:', err);
    res.status(500).json({ success: false, message: 'Server error during login.', error: err.message });
  }
};

export const getMe = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    await ensureUserTabPermissionsColumn();

    const userResult = await query(
      `SELECT * FROM users WHERE id = $1 AND is_active = TRUE`,
      [req.user.userId]
    );
    if (userResult.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'User not found or inactive.' });
    }
    const userRecord = userResult.rows[0];

    await ensurePaymentAndSubscriptionTables();
    await syncExpiredShopStatuses(userRecord.shop_id);
    await ensureShopThemeColumn(query);
    const shopResult = await query(`SELECT * FROM shops WHERE id = $1`, [userRecord.shop_id]);
    const shop = shopResult.rows[0]
      ? {
          ...shopResult.rows[0],
          theme_config: sanitizeThemeConfig(shopResult.rows[0].theme_config),
          validity: computeShopValidityState(shopResult.rows[0]),
        }
      : null;

    await ensureShopModules(shop.id);

    const modulesResult = await query(
      `SELECT module_key, module_name, description, icon_name, is_enabled 
       FROM shop_modules 
       WHERE shop_id = $1 AND is_enabled = TRUE
       ORDER BY ${MODULE_ORDER_SQL}`,
      [shop.id]
    );

    res.json({
      success: true,
      user: {
        id: userRecord.id,
        shop_id: userRecord.shop_id,
        user_id: userRecord.user_id,
        full_name: userRecord.full_name,
        email: userRecord.email,
        role: userRecord.role,
        hr_level: userRecord.hr_level,
        permissions: userRecord.permissions || [],
        tab_permissions: userRecord.tab_permissions || null,
        user_group: userRecord.user_group || '',
        department: userRecord.department || '',
        assigned_locations: Array.isArray(userRecord.assigned_locations) ? userRecord.assigned_locations : [],
        allow_edit_days: userRecord.allow_edit_days ?? null,
        allow_data_export: userRecord.allow_data_export !== undefined ? Boolean(userRecord.allow_data_export) : true,
        hide_costing: Boolean(userRecord.hide_costing),
        hide_valuation: Boolean(userRecord.hide_valuation),
        designation: userRecord.designation,
        phone: userRecord.phone,
      },
      user_id: userRecord.user_id,
      active_shop_id: shop.id,
      active_shop: shop,
      role: userRecord.role,
      enabled_modules: modulesResult.rows.map((m) => m.module_key),
      modules_details: modulesResult.rows,
    });
  } catch (err) {
    console.error('[getMe Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve user profile.', error: err.message });
  }
};
