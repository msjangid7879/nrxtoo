import { Router } from 'express';
import {
  platformLogin,
  updatePlatformCredentials,
  getPlatformMe,
  getShops,
  createShop,
  toggleModule,
  getPlatformStats,
  adjustShopTrialPlatformAdmin,
  getShopPaymentHistoryPlatformAdmin,
} from './platformAdminController.js';
import { platformAdminGuard } from '../../middleware/platformAdminGuard.js';
import {
  getAllHelpTicketsAdmin,
  updateHelpTicketAdmin,
} from '../helpTickets/helpTicketsController.js';
import {
  getAdminStorageOverview,
  saveAdminStorageConfig,
  testGcsAdminHandler,
  testGdriveAdminHandler,
} from '../files/filesController.js';
import { updateModulePricing } from './platformAdminController.js';

const router = Router();

router.post('/login', platformLogin);
router.put('/credentials', platformAdminGuard, updatePlatformCredentials);
router.get('/me', platformAdminGuard, getPlatformMe);
router.get('/stats', platformAdminGuard, getPlatformStats);
router.get('/shops', platformAdminGuard, getShops);
router.post('/shops', platformAdminGuard, createShop);
router.put('/shops/:shopId/trial', platformAdminGuard, adjustShopTrialPlatformAdmin);
router.get('/shops/:shopId/payments', platformAdminGuard, getShopPaymentHistoryPlatformAdmin);
router.post('/shops/:shopId/modules/toggle', platformAdminGuard, toggleModule);
router.get('/help-tickets', platformAdminGuard, getAllHelpTicketsAdmin);
router.patch('/help-tickets/:id', platformAdminGuard, updateHelpTicketAdmin);
router.put('/module-pricing', platformAdminGuard, updateModulePricing);
router.get('/storage-config', platformAdminGuard, getAdminStorageOverview);
router.put('/storage-config', platformAdminGuard, saveAdminStorageConfig);
router.post('/storage-config/test-gcs', platformAdminGuard, testGcsAdminHandler);
router.post('/storage-config/test-gdrive', platformAdminGuard, testGdriveAdminHandler);

export default router;
