import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { query } from '../../database/db.js';
import { ensureOutsourceSchema } from './outsourceSchema.js';

export const outsourcePartnerAuthGuard = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Partner authentication required. Please sign in.',
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, config.jwtSecret);

    if (!decoded || decoded.type !== 'outsource_partner' || !decoded.partnerId) {
      return res.status(401).json({
        success: false,
        message: 'Invalid partner session token.',
      });
    }

    await ensureOutsourceSchema();
    const partnerRes = await query(
      `SELECT id, full_name, contact_identifier, mobile, email, city, partner_type, company_name,
              categories, status, is_active, created_at
       FROM outsource_partners
       WHERE id = $1
       LIMIT 1`,
      [decoded.partnerId]
    );

    if (partnerRes.rowCount === 0 || partnerRes.rows[0].is_active === false) {
      return res.status(401).json({
        success: false,
        message: 'Partner account is inactive or no longer exists.',
      });
    }

    req.outsourcePartner = partnerRes.rows[0];
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired partner token.',
      error: err.message,
    });
  }
};
