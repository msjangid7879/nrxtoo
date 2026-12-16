import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import {
  requireSuperAdmin,
  getSuperAdminOverview,
  updateShopStatus,
  updateShopModules,
} from './superAdminController.js';

const router = Router();

router.use(authGuard);
router.use(requireSuperAdmin);

router.get('/overview', getSuperAdminOverview);
router.put('/shops/:shopId/status', updateShopStatus);
router.put('/shops/:shopId/modules', updateShopModules);

export default router;
