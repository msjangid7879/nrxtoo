import express from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireTabPermission } from '../../middleware/roleGuard.js';
import { outsourcePartnerAuthGuard } from './outsourcePartnerAuthMiddleware.js';
import {
  adminCancelJobHandler,
  adminCreateJobHandler,
  adminListJobsHandler,
  adminListPartnersHandler,
  adminUpdatePartnerStatusHandler,
  getOutsourceMeta,
  partnerAcceptJobHandler,
  partnerDashboardHandler,
  partnerLoginHandler,
  partnerMeHandler,
  partnerRegisterHandler,
  partnerUpdateJobStatusHandler,
} from './outsourceController.js';

const router = express.Router();

// Public metadata
router.get('/meta', getOutsourceMeta);

// Outsource Partner Portal Auth & Dashboard
router.post('/portal/register', partnerRegisterHandler);
router.post('/portal/login', partnerLoginHandler);
router.get('/portal/me', outsourcePartnerAuthGuard, partnerMeHandler);
router.get('/portal/dashboard', outsourcePartnerAuthGuard, partnerDashboardHandler);
router.post('/portal/jobs/:id/accept', outsourcePartnerAuthGuard, partnerAcceptJobHandler);
router.patch('/portal/jobs/:id/status', outsourcePartnerAuthGuard, partnerUpdateJobStatusHandler);

// Company Admin Internal ERP Routes (multi-company isolated via req.shopId)
router.use('/admin', authGuard);

router.get(
  '/admin/partners',
  requireAnyTabPermission([
    { moduleKey: 'outsource', tabKey: 'partners', action: 'read' },
    { moduleKey: 'outsource', tabKey: 'create_job', action: 'read' },
  ]),
  adminListPartnersHandler
);
router.patch(
  '/admin/partners/:partnerId/status',
  requireTabPermission('outsource', 'partners', 'update'),
  adminUpdatePartnerStatusHandler
);

router.get(
  '/admin/jobs',
  requireAnyTabPermission([
    { moduleKey: 'outsource', tabKey: 'jobs', action: 'read' },
    { moduleKey: 'outsource', tabKey: 'create_job', action: 'read' },
  ]),
  adminListJobsHandler
);
router.post(
  '/admin/jobs',
  requireTabPermission('outsource', 'create_job', 'create'),
  adminCreateJobHandler
);
router.patch(
  '/admin/jobs/:id/cancel',
  requireTabPermission('outsource', 'jobs', 'update'),
  adminCancelJobHandler
);

export default router;
