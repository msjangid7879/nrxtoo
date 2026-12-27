import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query } from '../../database/db.js';
import { ALL_USER_PERMISSIONS } from '../../config/modulesCatalog.js';
import { ensureUserTabPermissionsColumn } from '../../middleware/authGuard.js';
import {
  buildRolePresetMatrix,
  deriveLegacyPermissionsFromMatrix,
  normalizeMatrixWithRegistry,
} from '../../config/modulePermissionsConfig.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let roleTemplatesEnsured = false;

const ensureRolePermissionTables = async () => {
  await ensureUserTabPermissionsColumn();
  if (roleTemplatesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS shop_role_permission_templates (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      role VARCHAR(40) NOT NULL,
      tab_permissions JSONB NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, role)
    )
  `);
  await ensureAuditColumnsForTables(['users', 'shop_role_permission_templates']);
  roleTemplatesEnsured = true;
};

const getDefaultPermissionsForRole = (role) => {
  if (role === 'ADMIN') {
    return [...ALL_USER_PERMISSIONS];
  }
  if (role === 'SENIOR_HR') {
    return ['inventory:view', 'hr:view', 'hr:manage', 'hr:salary', 'clients:view', 'fms:view', 'fms:manage'];
  }
  if (role === 'JUNIOR_HR') {
    return ['inventory:view', 'hr:view', 'clients:view', 'fms:view'];
  }
  return ['inventory:view', 'inventory:sale', 'clients:view', 'fms:view'];
};

export const getShopUsers = async (req, res) => {
  try {
    await ensureRolePermissionTables();
    const shopId = req.shopId;
    const [usersResult, templatesRes] = await Promise.all([
      query(
        `SELECT id, shop_id, user_id, full_name, email, role, hr_level, permissions, tab_permissions, is_active, phone, designation, last_login,
                created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
         FROM users 
         WHERE shop_id = $1
         ORDER BY 
           CASE role 
             WHEN 'ADMIN' THEN 1 
             WHEN 'SENIOR_HR' THEN 2 
             WHEN 'JUNIOR_HR' THEN 3 
             WHEN 'STAFF' THEN 4 
             ELSE 5 
           END, full_name ASC`,
        [shopId]
      ),
      query(
        `SELECT role, tab_permissions, updated_at FROM shop_role_permission_templates WHERE shop_id = $1`,
        [shopId]
      ),
    ]);

    const role_templates = {};
    for (const r of templatesRes.rows || []) {
      role_templates[r.role] = r.tab_permissions;
    }

    res.json({
      success: true,
      users: usersResult.rows,
      role_templates,
      current_user_role: req.user?.role,
      current_user_hr_level: req.user?.hrLevel,
    });
  } catch (err) {
    console.error('[getShopUsers Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve staff members', error: err.message });
  }
};

export const createShopUser = async (req, res) => {
  try {
    await ensureRolePermissionTables();
    const shopId = req.shopId;
    const {
      full_name,
      user_id,
      email,
      password,
      role,
      hr_level,
      permissions,
      tab_permissions,
      designation,
      phone,
    } = req.body;

    if (!full_name || !user_id || !password || !role) {
      return res.status(400).json({
        success: false,
        message: 'Full name, unique User ID, password, and role are required.',
      });
    }

    const cleanUserId = String(user_id).trim().toLowerCase();

    const checkUserId = await query(`SELECT id FROM users WHERE LOWER(user_id) = LOWER($1)`, [cleanUserId]);
    if (checkUserId.rowCount > 0) {
      return res.status(409).json({
        success: false,
        message: `User ID '${cleanUserId}' is already taken. Please choose another ID.`,
      });
    }

    const callerRole = req.user?.role;
    if (callerRole === 'SENIOR_HR' && role === 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Senior HR cannot create Admin users.' });
    }
    if (callerRole === 'JUNIOR_HR' || callerRole === 'STAFF') {
      return res.status(403).json({ success: false, message: 'Insufficient privileges to create users.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const userId = `usr-${Date.now()}`;

    let resolvedTabPerms = null;
    if (tab_permissions && typeof tab_permissions === 'object') {
      resolvedTabPerms = normalizeMatrixWithRegistry(tab_permissions, role, permissions || []);
    } else {
      const tplRes = await query(
        `SELECT tab_permissions FROM shop_role_permission_templates WHERE shop_id = $1 AND role = $2 LIMIT 1`,
        [shopId, role]
      );
      if (tplRes.rowCount > 0 && tplRes.rows[0].tab_permissions) {
        resolvedTabPerms = normalizeMatrixWithRegistry(tplRes.rows[0].tab_permissions, role);
      } else {
        resolvedTabPerms = buildRolePresetMatrix(role, permissions || []);
      }
    }

    const assignedPermissions =
      Array.isArray(permissions) && permissions.length > 0
        ? permissions
        : tab_permissions
          ? deriveLegacyPermissionsFromMatrix(resolvedTabPerms)
          : getDefaultPermissionsForRole(role);

    const resolvedHrLevel =
      hr_level ||
      (role === 'ADMIN'
        ? 'DIRECTOR'
        : role === 'SENIOR_HR'
        ? 'SENIOR'
        : role === 'JUNIOR_HR'
        ? 'JUNIOR'
        : 'NONE');

    const actor = getAuditActor(req);
    const createdUserRes = await query(
      `INSERT INTO users (id, shop_id, user_id, full_name, email, password_hash, role, hr_level, permissions, tab_permissions, designation, phone, is_active, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, TRUE, $13, $14)
       RETURNING id, shop_id, user_id, full_name, email, role, hr_level, permissions, tab_permissions, designation, phone, is_active, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
      [
        userId,
        shopId,
        cleanUserId,
        full_name.trim(),
        email ? email.toLowerCase().trim() : '',
        passwordHash,
        role,
        resolvedHrLevel,
        assignedPermissions,
        JSON.stringify(resolvedTabPerms),
        designation || '',
        phone || '',
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({
      success: true,
      message: `Staff user created successfully with User ID: ${cleanUserId}`,
      user: createdUserRes.rows[0],
    });
  } catch (err) {
    console.error('[createShopUser Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create user', error: err.message });
  }
};

export const updateShopUser = async (req, res) => {
  try {
    await ensureRolePermissionTables();
    const shopId = req.shopId;
    const { id } = req.params;
    const {
      full_name,
      email,
      role,
      hr_level,
      permissions,
      tab_permissions,
      designation,
      phone,
      is_active,
      password,
    } = req.body;

    const existingRes = await query(
      `SELECT * FROM users WHERE id = $1 AND shop_id = $2`,
      [id, shopId]
    );
    if (existingRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Staff user not found in this shop.' });
    }

    const targetUser = existingRes.rows[0];
    if (req.user?.userId === targetUser.id && is_active === false) {
      return res.status(400).json({ success: false, message: 'You cannot deactivate your own Admin account.' });
    }
    if (req.user?.userId === targetUser.id && role && role !== targetUser.role && targetUser.role === 'ADMIN') {
      return res.status(400).json({ success: false, message: 'You cannot demote your own Admin role.' });
    }

    // Prevent leaving the shop without an active ADMIN
    if (targetUser.role === 'ADMIN' && ((role && role !== 'ADMIN') || is_active === false)) {
      const adminCountRes = await query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND role = 'ADMIN' AND is_active = TRUE AND id <> $2`,
        [shopId, targetUser.id]
      );
      if ((adminCountRes.rows[0]?.cnt || 0) === 0) {
        return res.status(400).json({
          success: false,
          message: 'At least one active Admin must remain enabled for this shop.',
        });
      }
    }

    let passwordHash = targetUser.password_hash;
    if (password && String(password).trim().length >= 6) {
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(String(password), salt);
    }

    const nextRole = role || targetUser.role;
    const nextHrLevel =
      hr_level !== undefined
        ? hr_level
        : nextRole === 'ADMIN'
        ? 'DIRECTOR'
        : nextRole === 'SENIOR_HR'
        ? 'SENIOR'
        : nextRole === 'JUNIOR_HR'
        ? 'JUNIOR'
        : 'NONE';

    let nextTabPermissions = targetUser.tab_permissions || null;
    let nextPermissions = Array.isArray(permissions) ? permissions : targetUser.permissions || [];

    if (tab_permissions && typeof tab_permissions === 'object') {
      nextTabPermissions = normalizeMatrixWithRegistry(tab_permissions, nextRole, nextPermissions);
      // Owner safety: prevent currently signed-in ADMIN from locking out Admin Panel tabs
      if (req.user?.userId === targetUser.id && nextRole === 'ADMIN') {
        nextTabPermissions.admin = {
          flags: { ...(nextTabPermissions.admin?.flags || {}) },
          tabs: {
            dashboard: { read: true, create: true, update: true, delete: true },
            users: { read: true, create: true, update: true, delete: true },
            permissions: { read: true, create: true, update: true, delete: true },
            masters: { read: true, create: true, update: true, delete: true },
            modules: { read: true, create: true, update: true, delete: true },
          },
        };
      }
      const derived = deriveLegacyPermissionsFromMatrix(nextTabPermissions);
      // Preserve explicit custom keys not generated by matrix, while letting matrix drive module/type/tab keys
      nextPermissions = derived;
    }

    const nextIsActive = typeof is_active === 'boolean' ? is_active : targetUser.is_active;

    const updActor = getAuditActor(req);
    const updated = await query(
      `UPDATE users
       SET full_name = $1,
           email = $2,
           role = $3,
           hr_level = $4,
           permissions = $5,
           tab_permissions = $6::jsonb,
           designation = $7,
           phone = $8,
           is_active = $9,
           password_hash = $10,
           updated_by_id = $13,
           updated_by_name = $14,
           updated_at = NOW()
       WHERE id = $11 AND shop_id = $12
       RETURNING id, shop_id, user_id, full_name, email, role, hr_level, permissions, tab_permissions, is_active, phone, designation, last_login, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
      [
        full_name !== undefined ? full_name.trim() : targetUser.full_name,
        email !== undefined ? email.toLowerCase().trim() : targetUser.email,
        nextRole,
        nextHrLevel,
        nextPermissions,
        nextTabPermissions ? JSON.stringify(nextTabPermissions) : null,
        designation !== undefined ? designation : targetUser.designation,
        phone !== undefined ? phone : targetUser.phone,
        nextIsActive,
        passwordHash,
        id,
        shopId,
        updActor.id,
        updActor.name,
      ]
    );

    res.json({
      success: true,
      message: 'User role and permissions updated.',
      user: updated.rows[0],
    });
  } catch (err) {
    console.error('[updateShopUser Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update user', error: err.message });
  }
};

export const saveShopRoleTemplate = async (req, res) => {
  try {
    await ensureRolePermissionTables();
    const shopId = req.shopId;
    const { role, tab_permissions, apply_to_users = false } = req.body || {};

    if (!role || !tab_permissions || typeof tab_permissions !== 'object') {
      return res.status(400).json({ success: false, message: 'Role and tab_permissions matrix are required.' });
    }

    const normalized = normalizeMatrixWithRegistry(tab_permissions, role);
    const tplActor = getAuditActor(req);
    await query(
      `INSERT INTO shop_role_permission_templates (id, shop_id, role, tab_permissions, created_by_id, created_by_name, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, NOW())
       ON CONFLICT (shop_id, role)
       DO UPDATE SET tab_permissions = EXCLUDED.tab_permissions, updated_by_id = EXCLUDED.created_by_id, updated_by_name = EXCLUDED.created_by_name, updated_at = NOW()`,
      [crypto.randomUUID(), shopId, role, JSON.stringify(normalized), tplActor.id, tplActor.name]
    );

    let updatedUsersCount = 0;
    if (apply_to_users && role !== 'ADMIN') {
      const derived = deriveLegacyPermissionsFromMatrix(normalized);
      const upd = await query(
        `UPDATE users
         SET tab_permissions = $1::jsonb, permissions = $2, updated_at = NOW()
         WHERE shop_id = $3 AND role = $4 AND id <> $5`,
        [JSON.stringify(normalized), derived, shopId, role, req.user?.userId || '']
      );
      updatedUsersCount = upd.rowCount || 0;
    }

    res.json({
      success: true,
      role,
      tab_permissions: normalized,
      updated_users_count: updatedUsersCount,
      message: apply_to_users
        ? `Saved ${role} role template and updated ${updatedUsersCount} user(s).`
        : `Saved default ${role} role template.`,
    });
  } catch (err) {
    console.error('[saveShopRoleTemplate Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save role template', error: err.message });
  }
};

export const deleteShopUser = async (req, res) => {
  try {
    const shopId = req.shopId;
    const { id } = req.params;

    if (req.user?.userId === id) {
      return res.status(400).json({ success: false, message: 'Cannot delete your currently signed-in account.' });
    }

    const targetRes = await query(`SELECT id, role FROM users WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (targetRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    if (targetRes.rows[0].role === 'ADMIN') {
      const adminCount = await query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND role = 'ADMIN' AND is_active = TRUE AND id <> $2`,
        [shopId, id]
      );
      if ((adminCount.rows[0]?.cnt || 0) === 0) {
        return res.status(400).json({ success: false, message: 'Cannot delete the last active shop Admin.' });
      }
    }

    const result = await query(
      `DELETE FROM users WHERE id = $1 AND shop_id = $2 RETURNING id, user_id`,
      [id, shopId]
    );

    res.json({
      success: true,
      message: `Removed user '${result.rows[0].user_id}'.`,
    });
  } catch (err) {
    console.error('[deleteShopUser Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete user', error: err.message });
  }
};

let dashboardLayoutTableEnsured = false;

const ensureDashboardLayoutTable = async () => {
  if (dashboardLayoutTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS user_dashboard_layouts (
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pinned_shortcuts JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_customized BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (shop_id, user_id)
    )
  `);
  dashboardLayoutTableEnsured = true;
};

const sanitizeShortcutIds = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const id = typeof item === 'string' ? item.trim() : String(item?.id || '').trim();
    if (!id || id.length > 100 || !id.includes(':')) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 32) break;
  }
  return out;
};

export const getMyDashboardLayout = async (req, res) => {
  try {
    await ensureDashboardLayoutTable();
    const shopId = req.shopId;
    const userId = req.user?.userId;
    if (!shopId || !userId) {
      return res.status(401).json({ success: false, message: 'Authenticated shop user required.' });
    }

    const resRow = await query(
      `SELECT pinned_shortcuts, is_customized, updated_at
       FROM user_dashboard_layouts
       WHERE shop_id = $1 AND user_id = $2
       LIMIT 1`,
      [shopId, userId]
    );

    if (resRow.rowCount === 0) {
      return res.json({
        success: true,
        layout: {
          pinned_shortcuts: [],
          is_customized: false,
          updated_at: null,
        },
      });
    }

    res.json({
      success: true,
      layout: {
        pinned_shortcuts: sanitizeShortcutIds(resRow.rows[0].pinned_shortcuts),
        is_customized: Boolean(resRow.rows[0].is_customized),
        updated_at: resRow.rows[0].updated_at,
      },
    });
  } catch (err) {
    console.error('[getMyDashboardLayout Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load dashboard layout', error: err.message });
  }
};

export const saveMyDashboardLayout = async (req, res) => {
  try {
    await ensureDashboardLayoutTable();
    const shopId = req.shopId;
    const userId = req.user?.userId;
    if (!shopId || !userId) {
      return res.status(401).json({ success: false, message: 'Authenticated shop user required.' });
    }

    const isCustomized = req.body?.is_customized !== undefined ? Boolean(req.body.is_customized) : true;
    const pinnedShortcuts = isCustomized ? sanitizeShortcutIds(req.body?.pinned_shortcuts) : [];

    const saved = await query(
      `INSERT INTO user_dashboard_layouts (shop_id, user_id, pinned_shortcuts, is_customized, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, NOW())
       ON CONFLICT (shop_id, user_id)
       DO UPDATE SET
         pinned_shortcuts = EXCLUDED.pinned_shortcuts,
         is_customized = EXCLUDED.is_customized,
         updated_at = NOW()
       RETURNING pinned_shortcuts, is_customized, updated_at`,
      [shopId, userId, JSON.stringify(pinnedShortcuts), isCustomized]
    );

    res.json({
      success: true,
      layout: {
        pinned_shortcuts: sanitizeShortcutIds(saved.rows[0].pinned_shortcuts),
        is_customized: Boolean(saved.rows[0].is_customized),
        updated_at: saved.rows[0].updated_at,
      },
    });
  } catch (err) {
    console.error('[saveMyDashboardLayout Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save dashboard layout', error: err.message });
  }
};
