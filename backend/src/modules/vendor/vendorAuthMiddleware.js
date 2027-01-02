import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { query } from '../../database/db.js';
import { ensureVendorSchema } from './vendorSchema.js';

export const vendorAuthGuard = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Vendor authentication required. Please sign in.',
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, config.jwtSecret);

    if (!decoded || decoded.type !== 'vendor' || !decoded.vendorId) {
      return res.status(401).json({
        success: false,
        message: 'Invalid vendor session token.',
      });
    }

    await ensureVendorSchema();
    const vendorRes = await query(
      `SELECT id, business_name, contact_person, contact_identifier, mobile, email,
              gst_number, city, categories, status, is_active, created_at
       FROM vendors
       WHERE id = $1
       LIMIT 1`,
      [decoded.vendorId]
    );

    if (vendorRes.rowCount === 0 || vendorRes.rows[0].is_active === false) {
      return res.status(401).json({
        success: false,
        message: 'Vendor account is inactive or no longer exists.',
      });
    }

    req.vendor = vendorRes.rows[0];
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired vendor token.',
      error: err.message,
    });
  }
};
