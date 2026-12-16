import { Router } from 'express';
import {
  getCurrentShop,
  updateCurrentShop,
  updateStorefrontConfig,
  toggleCurrentShopModule,
} from './shopsController.js';
import {
  getShopStorefrontCustomers,
  getShopStorefrontInquiries,
  updateShopStorefrontInquiry,
  saveCustomerCartOffer,
  createOrderFromCustomerCart,
  getEcommerceDashboardOverview,
} from '../storefront/storefrontCustomerController.js';
import {
  listShopFamilyEmployees,
  upsertShopFamilyEmployee,
  getShopFamilyHrOverview,
  updateShopFamilyLeaveStatus,
  updateShopFamilyGatepassStatus,
  updateShopFamilyAttendanceStatus,
} from '../family/familyController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/current', getCurrentShop);
router.get('/current/storefront-customers', getShopStorefrontCustomers);
router.get('/current/storefront-inquiries', getShopStorefrontInquiries);
router.put('/current/storefront-inquiries/:id', updateShopStorefrontInquiry);
router.put('/current/storefront-customers/:customerId/offer', saveCustomerCartOffer);
router.post('/current/storefront-customers/:customerId/create-order', createOrderFromCustomerCart);
router.get('/current/ecommerce-overview', getEcommerceDashboardOverview);
router.get('/current/family-employees', listShopFamilyEmployees);
router.post('/current/family-employees', upsertShopFamilyEmployee);
router.get('/current/family-hr-overview', getShopFamilyHrOverview);
router.put('/current/family-leaves/:id', updateShopFamilyLeaveStatus);
router.put('/current/family-gatepasses/:id', updateShopFamilyGatepassStatus);
router.put('/current/family-attendance/:id', updateShopFamilyAttendanceStatus);
router.put('/current', requireRole(['ADMIN']), updateCurrentShop);
router.put('/current/storefront', requireRole(['ADMIN']), updateStorefrontConfig);
router.post('/current/modules/toggle', requireRole(['ADMIN']), toggleCurrentShopModule);

export default router;
