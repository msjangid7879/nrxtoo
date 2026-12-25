import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { query } from '../../database/db.js';
import {
  getProductionOverview,
  upsertProcess,
  upsertSkuBom,
  createProductionOrder,
  createProductionJob,
  advanceProductionJob,
  getProductionRegister,
  routeProductionJobWip,
  recordLossOrRefineryRecovery,
} from './productionController.js';

const router = Router();

const requireProductionModule = async (req, res, next) => {
  try {
    const shopRes = await query(`SELECT is_manufacturing_enabled FROM shops WHERE id = $1`, [req.shopId]);
    if (!shopRes.rows[0]?.is_manufacturing_enabled) {
      return res.status(403).json({ success: false, message: 'Manufacturing workflows are disabled for this shop.' });
    }
    const modRes = await query(
      `SELECT is_enabled FROM shop_modules WHERE shop_id = $1 AND module_key = 'production'`,
      [req.shopId]
    );
    if (!modRes.rows[0]?.is_enabled) {
      return res.status(403).json({ success: false, message: 'Production module is disabled for this shop.' });
    }
    const user = req.user || {};
    if (user.role !== 'ADMIN' && user.hr_level !== 'DIRECTOR') {
      const perms = Array.isArray(user.permissions) ? user.permissions : [];
      if (perms.some((p) => String(p).startsWith('production:')) && !perms.includes('production:view')) {
        return res.status(403).json({ success: false, message: 'Forbidden: Production permission required.' });
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

router.use(authGuard);
router.use(requireProductionModule);

router.get('/overview', getProductionOverview);
router.post('/processes', upsertProcess);
router.post('/boms', upsertSkuBom);
router.put('/boms/:id', upsertSkuBom);
router.post('/orders', createProductionOrder);
router.post('/jobs', createProductionJob);
router.post('/jobs/:id/advance', advanceProductionJob);
router.post('/jobs/:id/wip-route', routeProductionJobWip);
router.post('/loss-refinery', recordLossOrRefineryRecovery);
router.get('/register', getProductionRegister);

export default router;
