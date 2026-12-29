import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import {
  requireSuperAdmin,
  getSuperAdminOverview,
  updateShopStatus,
  updateShopModules,
  adjustShopTrialSuperAdmin,
  getShopPaymentHistorySuperAdmin,
} from './superAdminController.js';
import {
  getAdminStorageOverview,
  saveAdminStorageConfig,
  testGcsAdminHandler,
  testGdriveAdminHandler,
} from '../files/filesController.js';

const router = Router();

router.use(authGuard);
router.use(requireSuperAdmin);

router.get('/overview', getSuperAdminOverview);
router.put('/shops/:shopId/status', updateShopStatus);
router.put('/shops/:shopId/modules', updateShopModules);
router.put('/shops/:shopId/trial', adjustShopTrialSuperAdmin);
router.get('/shops/:shopId/payments', getShopPaymentHistorySuperAdmin);
router.get('/storage-config', getAdminStorageOverview);
router.put('/storage-config', saveAdminStorageConfig);
router.post('/storage-config/test-gcs', testGcsAdminHandler);
router.post('/storage-config/test-gdrive', testGdriveAdminHandler);

export default router;
