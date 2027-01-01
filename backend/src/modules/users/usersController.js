import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query } from '../../database/db.js';
import { ALL_USER_PERMISSIONS } from '../../config/modulesCatalog.js';
import { ensureUserTabPermissionsColumn } from '../../middleware/authGuard.js';
import {
  buildNamedPresetMatrix,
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
      role VARCHAR(80) NOT NULL,
      tab_permissions JSONB NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, role)
    )
  `);
  await query(`ALTER TABLE shop_role_permission_templates ALTER COLUMN role TYPE VARCHAR(80)`).catch(() => {});
  await query(`
    CREATE TABLE IF NOT EXISTS shop_permission_audit_logs (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      target_user_id VARCHAR(60),
      target_user_login VARCHAR(120),
      target_user_name VARCHAR(180),
      action_type VARCHAR(60) NOT NULL,
      changes_summary TEXT DEFAULT '',
      before_snapshot JSONB DEFAULT NULL,
      after_snapshot JSONB DEFAULT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_perm_audit_shop_date ON shop_permission_audit_logs (shop_id, created_at DESC)`);
  await ensureAuditColumnsForTables(['users', 'shop_role_permission_templates', 'shop_permission_audit_logs']);
  roleTemplatesEnsured = true;
};

const sanitizeAssignedLocations = (raw) => {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.map((v) => String(v || '').toUpperCase().trim()).filter(Boolean))
  );
};

const sanitizeAllowEditDays = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (Number.isNaN(n) || n < 0) return null;
  return Math.floor(n);
};

const summarizeUserPolicyForAudit = (u) => {
  if (!u || typeof u !== 'object') return null;
  const matrix = u.tab_permissions || {};
  const enabledTabsCount = Object.values(matrix)
    .filter((m) => m && typeof m === 'object' && m.tabs)
    .reduce((sum, m) => sum + Object.values(m.tabs).filter((t) => t?.read).length, 0);
  return {
    role: u.role,
    user_group: u.user_group || '',
    department: u.department || '',
    assigned_locations: sanitizeAssignedLocations(u.assigned_locations),
    allow_edit_days: u.allow_edit_days ?? null,
    allow_data_export: u.allow_data_export !== undefined ? Boolean(u.allow_data_export) : true,
    allow_data_import: Boolean(u.allow_data_import),
    hide_costing: Boolean(u.hide_costing),
    hide_valuation: Boolean(u.hide_valuation),
    reveal_real_client_name: Boolean(matrix?.clients?.flags?.reveal_real_client_name),
    is_active: u.is_active !== false,
    enabled_tabs_count: enabledTabsCount,
  };
};

const writePermissionAuditLog = async ({
  shopId,
  targetUserId = null,
  targetUserLogin = '',
  targetUserName = '',
  actionType,
  changesSummary = '',
  beforeSnapshot = null,
  afterSnapshot = null,
  actor = { id: null, name: null },
}) => {
  try {
    await query(
      `INSERT INTO shop_permission_audit_logs (
         id, shop_id, target_user_id, target_user_login, target_user_name,
         action_type, changes_summary, before_snapshot, after_snapshot,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$10,$11)`,
      [
        `pal-${crypto.randomUUID()}`,
        shopId,
        targetUserId ? String(targetUserId) : null,
        String(targetUserLogin || ''),
        String(targetUserName || ''),
        String(actionType || 'PERMISSIONS_UPDATED'),
        String(changesSummary || ''),
        beforeSnapshot ? JSON.stringify(beforeSnapshot) : null,
        afterSnapshot ? JSON.stringify(afterSnapshot) : null,
        actor?.id || null,
        actor?.name || 'Admin',
      ]
    );
  } catch (err) {
    console.warn('[writePermissionAuditLog warning]:', err.message);
  }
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
                user_group, department, assigned_locations, allow_edit_days, allow_data_export, allow_data_import,
                hide_costing, hide_valuation,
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
      user_group = '',
      department = '',
      assigned_locations = [],
      allow_edit_days = null,
      allow_data_export = true,
      allow_data_import = false,
      hide_costing = false,
      hide_valuation = false,
      is_active = true,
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
    const cleanGroup = String(user_group || '').trim();
    const cleanDept = String(department || '').trim();
    const cleanLocations = sanitizeAssignedLocations(assigned_locations);
    const cleanEditDays = sanitizeAllowEditDays(allow_edit_days);
    const cleanExport = allow_data_export !== undefined ? Boolean(allow_data_export) : true;
    const cleanImport =
      role === 'ADMIN'
        ? true
        : allow_data_import !== undefined
          ? Boolean(allow_data_import)
          : Boolean(resolvedTabPerms?._security?.allow_data_import);
    const cleanHideCosting = Boolean(hide_costing);
    const cleanHideValuation = Boolean(hide_valuation);
    const cleanActive = typeof is_active === 'boolean' ? is_active : true;

    let resolvedTabPerms = null;
    if (tab_permissions && typeof tab_permissions === 'object') {
      resolvedTabPerms = normalizeMatrixWithRegistry(tab_permissions, role, permissions || []);
    } else if (cleanGroup) {
      const tplRes = await query(
        `SELECT tab_permissions FROM shop_role_permission_templates WHERE shop_id = $1 AND UPPER(role) = UPPER($2) LIMIT 1`,
        [shopId, cleanGroup]
      );
      if (tplRes.rowCount > 0 && tplRes.rows[0].tab_permissions) {
        resolvedTabPerms = normalizeMatrixWithRegistry(tplRes.rows[0].tab_permissions, role);
      } else {
        resolvedTabPerms = buildNamedPresetMatrix(cleanGroup.toUpperCase().replace(/[^A-Z0-9]+/g, '_'));
      }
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

    resolvedTabPerms._security = {
      user_group: cleanGroup || resolvedTabPerms._security?.user_group || '',
      department: cleanDept || resolvedTabPerms._security?.department || '',
      assigned_locations: cleanLocations,
      allow_edit_days: cleanEditDays,
      allow_data_export: cleanExport,
      allow_data_import: cleanImport,
      hide_costing: cleanHideCosting,
      hide_valuation: cleanHideValuation,
    };

    const assignedPermissions =
      Array.isArray(permissions) && permissions.length > 0
        ? permissions
        : tab_permissions || cleanGroup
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
      `INSERT INTO users (
         id, shop_id, user_id, full_name, email, password_hash, role, hr_level, permissions, tab_permissions,
         designation, phone, user_group, department, assigned_locations, allow_edit_days, allow_data_export, allow_data_import,
         hide_costing, hide_valuation, is_active, created_by_id, created_by_name
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$21,$22,$23)
       RETURNING id, shop_id, user_id, full_name, email, role, hr_level, permissions, tab_permissions, designation, phone,
                 user_group, department, assigned_locations, allow_edit_days, allow_data_export, allow_data_import,
                 hide_costing, hide_valuation,
                 is_active, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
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
        resolvedTabPerms._security.user_group,
        resolvedTabPerms._security.department,
        JSON.stringify(cleanLocations),
        cleanEditDays,
        cleanExport,
        cleanImport,
        cleanHideCosting,
        cleanHideValuation,
        cleanActive,
        actor.id,
        actor.name,
      ]
    );

    const createdRow = createdUserRes.rows[0];
    await writePermissionAuditLog({
      shopId,
      targetUserId: createdRow.id,
      targetUserLogin: createdRow.user_id,
      targetUserName: createdRow.full_name,
      actionType: 'USER_CREATED',
      changesSummary: `Created user '${createdRow.user_id}' (${createdRow.role}${cleanGroup ? ` / ${cleanGroup}` : ''})`,
      beforeSnapshot: null,
      afterSnapshot: summarizeUserPolicyForAudit(createdRow),
      actor,
    });

    res.status(201).json({
      success: true,
      message: `Staff user created successfully with User ID: ${cleanUserId}`,
      user: createdRow,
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
      user_group,
      department,
      assigned_locations,
      allow_edit_days,
      allow_data_export,
      allow_data_import,
      hide_costing,
      hide_valuation,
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
    let passwordChanged = false;
    if (password && String(password).trim().length > 0) {
      if (String(password).trim().length < 6) {
        return res.status(400).json({
          success: false,
          message: 'New password must be at least 6 characters.',
        });
      }
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(String(password).trim(), salt);
      passwordChanged = true;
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

    const nextGroup =
      user_group !== undefined
        ? String(user_group || '').trim()
        : String(tab_permissions?._security?.user_group ?? targetUser.user_group ?? '').trim();
    const nextDept =
      department !== undefined
        ? String(department || '').trim()
        : String(tab_permissions?._security?.department ?? targetUser.department ?? '').trim();
    const nextLocations =
      assigned_locations !== undefined
        ? sanitizeAssignedLocations(assigned_locations)
        : tab_permissions?._security?.assigned_locations !== undefined
          ? sanitizeAssignedLocations(tab_permissions._security.assigned_locations)
          : sanitizeAssignedLocations(targetUser.assigned_locations);
    const nextEditDays =
      allow_edit_days !== undefined
        ? sanitizeAllowEditDays(allow_edit_days)
        : tab_permissions?._security && 'allow_edit_days' in tab_permissions._security
          ? sanitizeAllowEditDays(tab_permissions._security.allow_edit_days)
          : targetUser.allow_edit_days ?? null;
    const nextAllowExport =
      allow_data_export !== undefined
        ? Boolean(allow_data_export)
        : tab_permissions?._security && 'allow_data_export' in tab_permissions._security
          ? Boolean(tab_permissions._security.allow_data_export)
          : targetUser.allow_data_export !== undefined
            ? Boolean(targetUser.allow_data_export)
            : true;
    const nextAllowImport =
      nextRole === 'ADMIN'
        ? true
        : allow_data_import !== undefined
          ? Boolean(allow_data_import)
          : tab_permissions?._security && 'allow_data_import' in tab_permissions._security
            ? Boolean(tab_permissions._security.allow_data_import)
            : Boolean(targetUser.allow_data_import);
    const nextHideCosting =
      hide_costing !== undefined
        ? Boolean(hide_costing)
        : tab_permissions?._security && 'hide_costing' in tab_permissions._security
          ? Boolean(tab_permissions._security.hide_costing)
          : Boolean(targetUser.hide_costing);
    const nextHideValuation =
      hide_valuation !== undefined
        ? Boolean(hide_valuation)
        : tab_permissions?._security && 'hide_valuation' in tab_permissions._security
          ? Boolean(tab_permissions._security.hide_valuation)
          : Boolean(targetUser.hide_valuation);

    let nextTabPermissions = targetUser.tab_permissions || null;
    let nextPermissions = Array.isArray(permissions) ? permissions : targetUser.permissions || [];

    if (tab_permissions && typeof tab_permissions === 'object') {
      nextTabPermissions = normalizeMatrixWithRegistry(tab_permissions, nextRole, nextPermissions);
      if (req.user?.userId === targetUser.id && nextRole === 'ADMIN') {
        nextTabPermissions.admin = {
          flags: { ...(nextTabPermissions.admin?.flags || {}) },
          tabs: {
            dashboard: { read: true, create: true, update: true, delete: true },
            users: { read: true, create: true, update: true, delete: true },
            permissions: { read: true, create: true, update: true, delete: true },
            masters: { read: true, create: true, update: true, delete: true },
            accounts: { read: true, create: true, update: true, delete: true },
            'data-migration': { read: true, create: true, update: true, delete: true },
            modules: { read: true, create: true, update: true, delete: true },
          },
          prints: { ...(nextTabPermissions.admin?.prints || {}), users: true, permissions: true, accounts: true },
        };
      }
      nextPermissions = deriveLegacyPermissionsFromMatrix(nextTabPermissions);
    }

    if (nextTabPermissions && typeof nextTabPermissions === 'object') {
      nextTabPermissions._security = {
        user_group: nextGroup,
        department: nextDept,
        assigned_locations: nextLocations,
        allow_edit_days: nextEditDays,
        allow_data_export: nextAllowExport,
        allow_data_import: nextAllowImport,
        hide_costing: nextHideCosting,
        hide_valuation: nextHideValuation,
      };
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
           user_group = $15,
           department = $16,
           assigned_locations = $17::jsonb,
           allow_edit_days = $18,
           allow_data_export = $19,
           allow_data_import = $20,
           hide_costing = $21,
           hide_valuation = $22,
           updated_by_id = $13,
           updated_by_name = $14,
           updated_at = NOW()
       WHERE id = $11 AND shop_id = $12
       RETURNING id, shop_id, user_id, full_name, email, role, hr_level, permissions, tab_permissions, is_active, phone, designation,
                 user_group, department, assigned_locations, allow_edit_days, allow_data_export, allow_data_import,
                 hide_costing, hide_valuation,
                 last_login, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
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
        nextGroup,
        nextDept,
        JSON.stringify(nextLocations),
        nextEditDays,
        nextAllowExport,
        nextAllowImport,
        nextHideCosting,
        nextHideValuation,
      ]
    );

    const updatedRow = updated.rows[0];
    const diffNotes = [];
    if (nextRole !== targetUser.role) diffNotes.push(`Role: ${targetUser.role}->${nextRole}`);
    if (nextGroup !== (targetUser.user_group || '')) diffNotes.push(`Group: '${nextGroup || 'None'}'`);
    if (nextDept !== (targetUser.department || '')) diffNotes.push(`Dept: '${nextDept || 'All'}'`);
    if (nextIsActive !== targetUser.is_active) diffNotes.push(nextIsActive ? 'Activated' : 'Deactivated');
    if (passwordChanged) diffNotes.push('Password Reset');
    if (tab_permissions) diffNotes.push('Permission Matrix Updated');
    if (allow_data_export !== undefined) diffNotes.push(`Export:${nextAllowExport ? 'On' : 'Off'}`);
    if (allow_data_import !== undefined) diffNotes.push(`Import:${nextAllowImport ? 'On' : 'Off'}`);
    if (hide_costing !== undefined) diffNotes.push(`HideCosting:${nextHideCosting ? 'On' : 'Off'}`);
    if (hide_valuation !== undefined) diffNotes.push(`HideValuation:${nextHideValuation ? 'On' : 'Off'}`);

    const actionType =
      passwordChanged && !tab_permissions
        ? 'PASSWORD_RESET'
        : nextIsActive !== targetUser.is_active && !tab_permissions
          ? 'USER_STATUS_CHANGED'
          : tab_permissions
            ? 'PERMISSIONS_UPDATED'
            : 'USER_UPDATED';

    await writePermissionAuditLog({
      shopId,
      targetUserId: updatedRow.id,
      targetUserLogin: updatedRow.user_id,
      targetUserName: updatedRow.full_name,
      actionType,
      changesSummary: diffNotes.join(' | ') || 'Updated user settings',
      beforeSnapshot: summarizeUserPolicyForAudit(targetUser),
      afterSnapshot: summarizeUserPolicyForAudit(updatedRow),
      actor: updActor,
    });

    res.json({
      success: true,
      message: 'User role and permissions updated.',
      user: updatedRow,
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
      const sec = normalized._security || {};
      const upd = await query(
        `UPDATE users
         SET tab_permissions = $1::jsonb,
             permissions = $2,
             allow_edit_days = $6,
             allow_data_export = $7,
             hide_costing = $8,
             hide_valuation = $9,
             updated_by_id = $10,
             updated_by_name = $11,
             updated_at = NOW()
         WHERE shop_id = $3
           AND (role = $4 OR UPPER(COALESCE(user_group, '')) = UPPER($4))
           AND role <> 'ADMIN'
           AND id <> $5`,
        [
          JSON.stringify(normalized),
          derived,
          shopId,
          role,
          req.user?.userId || '',
          sanitizeAllowEditDays(sec.allow_edit_days),
          sec.allow_data_export !== undefined ? Boolean(sec.allow_data_export) : true,
          Boolean(sec.hide_costing),
          Boolean(sec.hide_valuation),
          tplActor.id,
          tplActor.name,
        ]
      );
      updatedUsersCount = upd.rowCount || 0;
    }

    await writePermissionAuditLog({
      shopId,
      targetUserLogin: String(role),
      targetUserName: `Group Template: ${role}`,
      actionType: 'ROLE_TEMPLATE_SAVED',
      changesSummary: apply_to_users
        ? `Saved '${role}' template and synced ${updatedUsersCount} user(s)`
        : `Saved '${role}' template`,
      afterSnapshot: { role, updated_users_count: updatedUsersCount },
      actor: tplActor,
    });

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

    const targetRes = await query(`SELECT * FROM users WHERE id = $1 AND shop_id = $2`, [id, shopId]);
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

    await writePermissionAuditLog({
      shopId,
      targetUserId: targetRes.rows[0].id,
      targetUserLogin: targetRes.rows[0].user_id,
      targetUserName: targetRes.rows[0].full_name,
      actionType: 'USER_DELETED',
      changesSummary: `Deleted user '${targetRes.rows[0].user_id}' (${targetRes.rows[0].role})`,
      beforeSnapshot: summarizeUserPolicyForAudit(targetRes.rows[0]),
      afterSnapshot: null,
      actor: getAuditActor(req),
    });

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
      show_sidebar BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (shop_id, user_id)
    )
  `);
  await query(`
    ALTER TABLE user_dashboard_layouts
    ADD COLUMN IF NOT EXISTS show_sidebar BOOLEAN NOT NULL DEFAULT TRUE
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
      `SELECT pinned_shortcuts, is_customized, COALESCE(show_sidebar, TRUE) AS show_sidebar, updated_at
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
          show_sidebar: true,
          updated_at: null,
        },
      });
    }

    res.json({
      success: true,
      layout: {
        pinned_shortcuts: sanitizeShortcutIds(resRow.rows[0].pinned_shortcuts),
        is_customized: Boolean(resRow.rows[0].is_customized),
        show_sidebar: resRow.rows[0].show_sidebar !== false,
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

    const hasShowSidebar = req.body?.show_sidebar !== undefined;
    const showSidebarVal = hasShowSidebar ? Boolean(req.body.show_sidebar) : null;
    const hasLayoutFields =
      req.body?.pinned_shortcuts !== undefined || req.body?.is_customized !== undefined;

    let saved;
    if (!hasLayoutFields && hasShowSidebar) {
      saved = await query(
        `INSERT INTO user_dashboard_layouts (shop_id, user_id, pinned_shortcuts, is_customized, show_sidebar, updated_at)
         VALUES ($1, $2, '[]'::jsonb, FALSE, $3, NOW())
         ON CONFLICT (shop_id, user_id)
         DO UPDATE SET
           show_sidebar = EXCLUDED.show_sidebar,
           updated_at = NOW()
         RETURNING pinned_shortcuts, is_customized, COALESCE(show_sidebar, TRUE) AS show_sidebar, updated_at`,
        [shopId, userId, Boolean(showSidebarVal)]
      );
    } else {
      const isCustomized = req.body?.is_customized !== undefined ? Boolean(req.body.is_customized) : true;
      const pinnedShortcuts = isCustomized ? sanitizeShortcutIds(req.body?.pinned_shortcuts) : [];

      saved = await query(
        `INSERT INTO user_dashboard_layouts (shop_id, user_id, pinned_shortcuts, is_customized, show_sidebar, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, COALESCE($5, TRUE), NOW())
         ON CONFLICT (shop_id, user_id)
         DO UPDATE SET
           pinned_shortcuts = EXCLUDED.pinned_shortcuts,
           is_customized = EXCLUDED.is_customized,
           show_sidebar = COALESCE($5, user_dashboard_layouts.show_sidebar, TRUE),
           updated_at = NOW()
         RETURNING pinned_shortcuts, is_customized, COALESCE(show_sidebar, TRUE) AS show_sidebar, updated_at`,
        [shopId, userId, JSON.stringify(pinnedShortcuts), isCustomized, showSidebarVal]
      );
    }

    res.json({
      success: true,
      layout: {
        pinned_shortcuts: sanitizeShortcutIds(saved.rows[0].pinned_shortcuts),
        is_customized: Boolean(saved.rows[0].is_customized),
        show_sidebar: saved.rows[0].show_sidebar !== false,
        updated_at: saved.rows[0].updated_at,
      },
    });
  } catch (err) {
    console.error('[saveMyDashboardLayout Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save dashboard layout', error: err.message });
  }
};

export const getPermissionAuditLogs = async (req, res) => {
  try {
    await ensureRolePermissionTables();
    const shopId = req.shopId;
    const { target_user_id = '', action_type = '', limit = 100 } = req.query || {};
    const where = [`shop_id = $1`];
    const params = [shopId];

    if (target_user_id) {
      params.push(String(target_user_id));
      where.push(`target_user_id = $${params.length}`);
    }
    if (action_type && action_type !== 'ALL') {
      params.push(String(action_type).toUpperCase());
      where.push(`UPPER(action_type) = $${params.length}`);
    }
    params.push(Math.min(250, Math.max(10, Number(limit) || 100)));

    const logsRes = await query(
      `SELECT id, shop_id, target_user_id, target_user_login, target_user_name, action_type,
              changes_summary, before_snapshot, after_snapshot,
              created_by_id, created_by_name, created_at
       FROM shop_permission_audit_logs
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params
    );
    res.json({ success: true, logs: logsRes.rows || [] });
  } catch (err) {
    console.error('[getPermissionAuditLogs Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch permission audit logs', error: err.message });
  }
};
