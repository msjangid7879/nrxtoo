import express from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireTabPermission } from '../../middleware/roleGuard.js';
import { vendorAuthGuard } from './vendorAuthMiddleware.js';
import {
  adminCreateRequirementHandler,
  adminListRequirementsHandler,
  adminListVendorsHandler,
  adminUpdateRequirementStatusHandler,
  adminUpdateVendorStatusHandler,
  getVendorMeta,
  vendorDashboardHandler,
  vendorLoginHandler,
  vendorMeHandler,
  vendorRegisterHandler,
  vendorRespondRequirementHandler,
  vendorUpdateResponseStatusHandler,
} from './vendorController.js';

const router = express.Router();

// Public metadata
router.get('/meta', getVendorMeta);

// Vendor Portal Auth & Dashboard (/vendor/*)
router.post('/portal/register', vendorRegisterHandler);
router.post('/portal/login', vendorLoginHandler);
router.get('/portal/me', vendorAuthGuard, vendorMeHandler);
router.get('/portal/dashboard', vendorAuthGuard, vendorDashboardHandler);
router.post('/portal/requirements/:id/respond', vendorAuthGuard, vendorRespondRequirementHandler);
router.patch('/portal/responses/:id/status', vendorAuthGuard, vendorUpdateResponseStatusHandler);

// Company Admin Internal ERP Routes (multi-company isolated via req.shopId)
router.use('/admin', authGuard);

router.get(
  '/admin/vendors',
  requireAnyTabPermission([
    { moduleKey: 'vendor', tabKey: 'vendors', action: 'read' },
    { moduleKey: 'vendor', tabKey: 'post_requirement', action: 'read' },
  ]),
  adminListVendorsHandler
);
router.patch(
  '/admin/vendors/:vendorId/status',
  requireTabPermission('vendor', 'vendors', 'update'),
  adminUpdateVendorStatusHandler
);

router.get(
  '/admin/requirements',
  requireAnyTabPermission([
    { moduleKey: 'vendor', tabKey: 'requirements', action: 'read' },
    { moduleKey: 'vendor', tabKey: 'post_requirement', action: 'read' },
  ]),
  adminListRequirementsHandler
);
router.post(
  '/admin/requirements',
  requireTabPermission('vendor', 'post_requirement', 'create'),
  adminCreateRequirementHandler
);
router.patch(
  '/admin/requirements/:id/status',
  requireTabPermission('vendor', 'requirements', 'update'),
  adminUpdateRequirementStatusHandler
);

export default router;
