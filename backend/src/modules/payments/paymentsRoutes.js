import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireRole, requireTabPermission } from '../../middleware/roleGuard.js';
import {
  createPlatformBillingOrder,
  getPlatformBillingStatus,
  getStorefrontPaymentSettings,
  handleRazorpayWebhook,
  updateStorefrontPaymentSettings,
  verifyPlatformBillingPayment,
} from './paymentsController.js';

const router = Router();

// Razorpay server-to-server webhook (HMAC verified, unauthenticated)
router.post('/platform/webhook', handleRazorpayWebhook);

// Authenticated shop-scoped Platform Billing & Storefront Gateway Configuration
router.use(authGuard);

router.get('/platform/status', requireTabPermission('admin', 'modules', 'read'), getPlatformBillingStatus);
router.post('/platform/create-order', requireRole(['ADMIN']), createPlatformBillingOrder);
router.post('/platform/verify', requireRole(['ADMIN']), verifyPlatformBillingPayment);

router.get(
  '/storefront/settings',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'modules', action: 'read' },
    { moduleKey: 'ecommerce', tabKey: 'catalog', action: 'read' },
  ]),
  getStorefrontPaymentSettings
);

router.put(
  '/storefront/settings',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'modules', action: 'update' },
    { moduleKey: 'ecommerce', tabKey: 'catalog', action: 'update' },
  ]),
  updateStorefrontPaymentSettings
);

export default router;
