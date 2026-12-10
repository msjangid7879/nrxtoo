import bcrypt from 'bcryptjs';
import { query } from '../../database/db.js';
import { ALL_USER_PERMISSIONS } from '../../config/modulesCatalog.js';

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
    const shopId = req.shopId;
    const usersResult = await query(
      `SELECT id, shop_id, user_id, full_name, email, role, hr_level, permissions, is_active, phone, designation, last_login, created_at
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
    );

    res.json({
      success: true,
      users: usersResult.rows,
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
    const shopId = req.shopId;
    const { full_name, user_id, email, password, role, hr_level, permissions, designation, phone } = req.body;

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

    const assignedPermissions =
      Array.isArray(permissions) && permissions.length > 0
        ? permissions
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

    await query(
      `INSERT INTO users (id, shop_id, user_id, full_name, email, password_hash, role, hr_level, permissions, designation, phone, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE)`,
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
        designation || '',
        phone || '',
      ]
    );

    res.status(201).json({
      success: true,
      message: `Staff user created successfully with User ID: ${cleanUserId}`,
      user: {
        id: userId,
        shop_id: shopId,
        user_id: cleanUserId,
        full_name: full_name.trim(),
        email: email ? email.toLowerCase().trim() : '',
        role,
        hr_level: resolvedHrLevel,
        permissions: assignedPermissions,
        designation: designation || '',
        phone: phone || '',
        is_active: true,
      },
    });
  } catch (err) {
    console.error('[createShopUser Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create user', error: err.message });
  }
};

export const updateShopUser = async (req, res) => {
  try {
    const shopId = req.shopId;
    const { id } = req.params;
    const { full_name, email, role, hr_level, permissions, designation, phone, is_active, password } = req.body;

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

    const nextPermissions = Array.isArray(permissions) ? permissions : targetUser.permissions || [];
    const nextIsActive = typeof is_active === 'boolean' ? is_active : targetUser.is_active;

    const updated = await query(
      `UPDATE users
       SET full_name = $1,
           email = $2,
           role = $3,
           hr_level = $4,
           permissions = $5,
           designation = $6,
           phone = $7,
           is_active = $8,
           password_hash = $9,
           updated_at = NOW()
       WHERE id = $10 AND shop_id = $11
       RETURNING id, shop_id, user_id, full_name, email, role, hr_level, permissions, is_active, phone, designation, last_login, created_at`,
      [
        full_name !== undefined ? full_name.trim() : targetUser.full_name,
        email !== undefined ? email.toLowerCase().trim() : targetUser.email,
        nextRole,
        nextHrLevel,
        nextPermissions,
        designation !== undefined ? designation : targetUser.designation,
        phone !== undefined ? phone : targetUser.phone,
        nextIsActive,
        passwordHash,
        id,
        shopId,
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

export const deleteShopUser = async (req, res) => {
  try {
    const shopId = req.shopId;
    const { id } = req.params;

    if (req.user?.userId === id) {
      return res.status(400).json({ success: false, message: 'Cannot delete your currently signed-in account.' });
    }

    const result = await query(
      `DELETE FROM users WHERE id = $1 AND shop_id = $2 RETURNING id, user_id`,
      [id, shopId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    res.json({
      success: true,
      message: `Removed user '${result.rows[0].user_id}'.`,
    });
  } catch (err) {
    console.error('[deleteShopUser Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete user', error: err.message });
  }
};
