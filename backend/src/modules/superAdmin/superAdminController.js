import { query } from '../../database/db.js';
import {
  adminAdjustShopTrial,
  adminGetShopPaymentsAndTrials,
  enrichShopsWithSubscriptionsAndUsage,
} from '../payments/paymentsController.js';

let superAdminEnsured = false;

export const ensureSuperAdminColumn = async () => {
  if (superAdminEnsured) return;
  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false`);

  const existing = await query(`SELECT id FROM users WHERE is_super_admin = TRUE LIMIT 1`);
  if (existing.rowCount === 0) {
    const envEmail = process.env.SUPER_ADMIN_EMAIL ? String(process.env.SUPER_ADMIN_EMAIL).trim().toLowerCase() : '';
    if (envEmail) {
      await query(`UPDATE users SET is_super_admin = TRUE WHERE LOWER(email) = $1`, [envEmail]);
    } else {
      await query(`
        UPDATE users
        SET is_super_admin = TRUE
        WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)
      `);
    }
  }
  superAdminEnsured = true;
};

export const requireSuperAdmin = async (req, res, next) => {
  try {
    await ensureSuperAdminColumn();
    if (!req.userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const userRes = await query(`SELECT id, is_super_admin FROM users WHERE id = $1`, [req.userId]);
    if (userRes.rowCount === 0 || !userRes.rows[0].is_super_admin) {
      return res.status(403).json({ success: false, message: 'Forbidden: Super Admin access required' });
    }
    next();
  } catch (err) {
    console.error('[requireSuperAdmin Error]:', err);
    res.status(500).json({ success: false, message: 'Authorization check failed' });
  }
};

export const getSuperAdminOverview = async (req, res) => {
  try {
    await ensureSuperAdminColumn();

    const shopsRes = await query(`
      SELECT s.id, s.name, s.slug, s.is_active, s.created_at, s.phone, s.email,
             s.subscription_plan, s.billing_cycle, s.plan_status, s.trial_ends_at,
             s.current_period_start, s.current_period_end, s.selected_bundle,
             s.selected_user_tier, s.selected_storage_tier, s.allowed_user_limit,
             u.full_name AS owner_name, u.email AS owner_email
      FROM shops s
      LEFT JOIN users u ON u.shop_id = s.id AND u.role = 'ADMIN'
      ORDER BY s.created_at DESC
    `);

    const modulesRes = await query(`
      SELECT shop_id, module_key, module_name, is_enabled
      FROM shop_modules
      ORDER BY module_key ASC
    `);

    const invRes = await query(`SELECT COUNT(*)::int AS total FROM inventory_items`);
    let custTotal = 0;
    try {
      const custRes = await query(`SELECT COUNT(*)::int AS total FROM shop_accounts WHERE UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL`);
      custTotal = custRes.rows[0]?.total || 0;
    } catch {
      custTotal = 0;
    }

    const modulesByShop = {};
    (modulesRes.rows || []).forEach((m) => {
      if (!modulesByShop[m.shop_id]) modulesByShop[m.shop_id] = [];
      modulesByShop[m.shop_id].push(m);
    });

    // Deduplicate shops if multiple ADMIN users exist
    const seenShopIds = new Set();
    const shops = [];
    (shopsRes.rows || []).forEach((row) => {
      if (seenShopIds.has(row.id)) return;
      seenShopIds.add(row.id);
      shops.push({
        ...row,
        modules: modulesByShop[row.id] || [],
      });
    });

    const enrichedShops = await enrichShopsWithSubscriptionsAndUsage(shops);

    res.json({
      success: true,
      kpis: {
        total_shops: enrichedShops.length,
        active_shops: enrichedShops.filter((s) => s.is_active).length,
        total_inventory_items: invRes.rows[0]?.total || 0,
        total_storefront_customers: custTotal,
      },
      shops: enrichedShops,
    });
  } catch (err) {
    console.error('[getSuperAdminOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load super admin overview', error: err.message });
  }
};

export const adjustShopTrialSuperAdmin = async (req, res) => {
  try {
    const { shopId } = req.params;
    const { extend_days, trial_ends_at, reason, allowed_user_limit } = req.body || {};
    const updatedShop = await adminAdjustShopTrial({
      shopId,
      extendDays: extend_days,
      trialEndsAt: trial_ends_at,
      reason,
      allowedUserLimit: allowed_user_limit,
      actor: req.user?.user_id || req.userId || 'super_admin',
    });
    res.json({ success: true, message: 'Trial & subscription settings updated.', shop: updatedShop });
  } catch (err) {
    console.error('[SuperAdmin adjustShopTrial Error]:', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Failed to adjust trial' });
  }
};

export const getShopPaymentHistorySuperAdmin = async (req, res) => {
  try {
    const { shopId } = req.params;
    const data = await adminGetShopPaymentsAndTrials(shopId);
    res.json({ success: true, ...data });
  } catch (err) {
    console.error('[SuperAdmin getShopPaymentHistory Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load payment history', error: err.message });
  }
};

export const updateShopStatus = async (req, res) => {
  try {
    const { shopId } = req.params;
    const { is_active } = req.body || {};
    const updated = await query(
      `UPDATE shops SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING id, is_active`,
      [Boolean(is_active), shopId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Shop not found' });
    }
    res.json({ success: true, shop: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update shop status', error: err.message });
  }
};

export const updateShopModules = async (req, res) => {
  try {
    const { shopId } = req.params;
    const { module_key, is_enabled, enable_all } = req.body || {};

    if (enable_all) {
      await query(`UPDATE shop_modules SET is_enabled = TRUE WHERE shop_id = $1`, [shopId]);
    } else if (module_key) {
      await query(
        `UPDATE shop_modules SET is_enabled = $1 WHERE shop_id = $2 AND module_key = $3`,
        [Boolean(is_enabled), shopId, String(module_key)]
      );
    }

    const modulesRes = await query(
      `SELECT shop_id, module_key, module_name, is_enabled FROM shop_modules WHERE shop_id = $1 ORDER BY module_key ASC`,
      [shopId]
    );
    res.json({ success: true, modules: modulesRes.rows || [] });
  } catch (err) {
    console.error('[updateShopModules Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update shop modules', error: err.message });
  }
};
