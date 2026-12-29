import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { query } from '../database/db.js';
import { resolveSessionActor } from '../utils/auditTrail.js';

let tabPermsColEnsured = false;
let userSecurityColsPromise = null;

export const ensureUserTabPermissionsColumn = async () => {
  if (tabPermsColEnsured) return;
  if (!userSecurityColsPromise) {
    userSecurityColsPromise = (async () => {
      try {
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS tab_permissions JSONB DEFAULT NULL`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS user_group VARCHAR(60) DEFAULT ''`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS department VARCHAR(120) DEFAULT ''`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_locations JSONB DEFAULT '[]'::jsonb`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_edit_days INTEGER DEFAULT NULL`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_data_export BOOLEAN DEFAULT TRUE`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_data_import BOOLEAN DEFAULT FALSE`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS hide_costing BOOLEAN DEFAULT FALSE`);
        await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS hide_valuation BOOLEAN DEFAULT FALSE`);
        tabPermsColEnsured = true;
      } finally {
        userSecurityColsPromise = null;
      }
    })();
  }
  await userSecurityColsPromise;
};

export const authGuard = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No token provided.',
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, config.jwtSecret);

    // Refresh live shop staff role, security controls & tab permissions so Admin revocations take immediate effect
    if (decoded?.userId && decoded?.shopId && (!decoded.type || decoded.type === 'staff')) {
      await ensureUserTabPermissionsColumn();
      const userRes = await query(
        `SELECT id, shop_id, user_id, email, full_name, role, hr_level, permissions, tab_permissions, is_active,
                user_group, department, assigned_locations, allow_edit_days, allow_data_export, allow_data_import,
                hide_costing, hide_valuation
         FROM users
         WHERE id = $1 AND shop_id = $2
         LIMIT 1`,
        [decoded.userId, decoded.shopId]
      );
      if (userRes.rowCount === 0 || userRes.rows[0].is_active === false) {
        return res.status(401).json({
          success: false,
          message: 'Account inactive or no longer exists.',
        });
      }
      const liveUser = userRes.rows[0];
      req.user = {
        ...decoded,
        userId: liveUser.id,
        shopId: liveUser.shop_id,
        user_id: liveUser.user_id,
        email: liveUser.email,
        full_name: liveUser.full_name,
        role: liveUser.role,
        hr_level: liveUser.hr_level,
        hrLevel: liveUser.hr_level,
        permissions: Array.isArray(liveUser.permissions) ? liveUser.permissions : [],
        tab_permissions: liveUser.tab_permissions || null,
        user_group: liveUser.user_group || '',
        department: liveUser.department || '',
        assigned_locations: Array.isArray(liveUser.assigned_locations) ? liveUser.assigned_locations : [],
        allow_edit_days: liveUser.allow_edit_days ?? null,
        allow_data_export: liveUser.allow_data_export !== undefined ? liveUser.allow_data_export : true,
        allow_data_import:
          liveUser.role === 'ADMIN'
            ? true
            : Boolean(liveUser.allow_data_import),
        hide_costing: Boolean(liveUser.hide_costing),
        hide_valuation: Boolean(liveUser.hide_valuation),
      };
      req.shopId = liveUser.shop_id;
      req.auditActor = resolveSessionActor(req.user);
      return next();
    }

    req.user = decoded;
    req.shopId = decoded.shopId;
    req.auditActor = resolveSessionActor(req.user);
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication token.',
      error: err.message,
    });
  }
};
