import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { query } from '../database/db.js';
import { resolveSessionActor } from '../utils/auditTrail.js';

let tabPermsColEnsured = false;

export const ensureUserTabPermissionsColumn = async () => {
  if (tabPermsColEnsured) return;
  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS tab_permissions JSONB DEFAULT NULL`);
  tabPermsColEnsured = true;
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

    // Refresh live shop staff role & tab permissions so Admin revocations take immediate effect
    if (decoded?.userId && decoded?.shopId && (!decoded.type || decoded.type === 'staff')) {
      await ensureUserTabPermissionsColumn();
      const userRes = await query(
        `SELECT id, shop_id, user_id, email, full_name, role, hr_level, permissions, tab_permissions, is_active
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
