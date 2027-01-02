import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import {
  requireTabPermission,
  requireAnyTabPermission,
  requireVoucherPermission,
  requireNotHiddenCosting,
} from '../../middleware/roleGuard.js';
import { checkModuleAnyRead } from '../../config/modulePermissionsConfig.js';
import { query } from '../../database/db.js';
import {
  getProductionOverview,
  upsertProcess,
  deleteProcess,
  importProcesses,
  upsertSkuBom,
  createProductionOrder,
  createProductionJob,
  updateJobProcessDefinition,
  createRepairJobFromStock,
  advanceProductionJob,
  getProductionRegister,
  routeProductionJobWip,
  recordLossOrRefineryRecovery,
  updateJobNumberSequence,
} from './productionController.js';
import {
  deleteCosting,
  getCostingsBootstrap,
  listCostings,
  saveOrPostCosting,
} from './costingController.js';
import {
  deleteJobDefinitionVoucher,
  getJobDefinitionBootstrap,
  saveJobDefinitionVoucher,
} from './jobDefinitionController.js';
import {
  createJobCardTemplate,
  deleteJobCardTemplate,
  listJobCardTemplates,
  setDefaultJobCardTemplate,
  updateJobCardTemplate,
} from './jobCardTemplateController.js';
import { getProductionDashboardAnalytics } from './pmsDashboardController.js';
import {
  deleteStageVoucher,
  getStageVoucherBootstrap,
  saveStageVoucher,
} from './stageVoucherController.js';
import {
  acceptJobStage,
  acceptMaterialTransfer,
  approveJobStage,
  assignJobStageWorker,
  completeJobStage,
  createMaterialTransfer,
  createWorkshopJobCard,
  getJobCardCostingDetail,
  getLocationBalances,
  getWorkshopBootstrap,
  openOrderToWorkshop,
  postJobCardCosting,
  rejectMaterialTransfer,
  upsertProcessLocation,
} from './workshopController.js';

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
    if (user.role !== 'ADMIN' && user.role !== 'PLATFORM_SUPER_ADMIN') {
      const hasTabMatrix = user.tab_permissions && Object.keys(user.tab_permissions).length > 0;
      const canAnyProd = hasTabMatrix
        ? checkModuleAnyRead({ user, moduleKey: 'production' })
        : (() => {
            const perms = Array.isArray(user.permissions) ? user.permissions : [];
            return !(perms.some((p) => String(p).startsWith('production:')) && !perms.includes('production:view'));
          })();
      if (!canAnyProd) {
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

router.get('/overview', requireTabPermission('production', '__ANY_READ__', 'read'), getProductionOverview);
router.get('/dashboard-analytics', requireTabPermission('production', 'dashboard', 'read'), getProductionDashboardAnalytics);
router.post(
  '/processes',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'processes', action: 'create' },
    { moduleKey: 'production', tabKey: 'processes', action: 'update' },
  ]),
  upsertProcess
);
router.put(
  '/processes/:id',
  requireTabPermission('production', 'processes', 'update'),
  upsertProcess
);
router.delete(
  '/processes/:id',
  requireTabPermission('production', 'processes', 'delete'),
  deleteProcess
);
router.post(
  '/processes/import',
  requireTabPermission('production', 'processes', 'create'),
  importProcesses
);
router.post(
  '/boms',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'bom', action: 'create' },
    { moduleKey: 'production', tabKey: 'bom', action: 'update' },
  ]),
  upsertSkuBom
);
router.put(
  '/boms/:id',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'bom', action: 'update' },
    { moduleKey: 'production', tabKey: 'bom', action: 'create' },
  ]),
  upsertSkuBom
);
router.post('/orders', requireTabPermission('production', 'orders', 'create'), createProductionOrder);
router.post('/jobs', requireTabPermission('production', 'jobs', 'create'), createProductionJob);
router.put('/jobs/:id/process-definition', requireTabPermission('production', 'jobs', 'update'), updateJobProcessDefinition);
router.post(
  '/jobs/repair-from-stock',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'jobs', action: 'create' },
    { moduleKey: 'production', tabKey: 'jobs', action: 'update' },
  ]),
  createRepairJobFromStock
);
router.post(
  '/jobs/:id/advance',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'floor', action: 'update' },
    { moduleKey: 'production', tabKey: 'job_status', action: 'update' },
  ]),
  advanceProductionJob
);
router.post('/jobs/:id/wip-route', requireTabPermission('production', 'floor', 'update'), routeProductionJobWip);
router.get('/stage-vouchers/bootstrap', requireTabPermission('production', 'floor', 'read'), getStageVoucherBootstrap);
router.post('/stage-vouchers', requireTabPermission('production', 'floor', 'create'), saveStageVoucher);
router.put('/stage-vouchers/:id', requireTabPermission('production', 'floor', 'update'), saveStageVoucher);
router.delete('/stage-vouchers/:id', requireTabPermission('production', 'floor', 'delete'), deleteStageVoucher);
router.get('/vouchers/bootstrap', requireTabPermission('production', 'floor', 'read'), getStageVoucherBootstrap);
router.post('/vouchers', requireTabPermission('production', 'floor', 'create'), saveStageVoucher);
router.put('/vouchers/:id', requireTabPermission('production', 'floor', 'update'), saveStageVoucher);
router.delete('/vouchers/:id', requireTabPermission('production', 'floor', 'delete'), deleteStageVoucher);
router.put('/job-sequence', requireTabPermission('production', 'jobs', 'update'), updateJobNumberSequence);
router.get('/job-definition/bootstrap', requireTabPermission('production', 'jobs', 'read'), getJobDefinitionBootstrap);
router.post('/job-definition/vouchers', requireTabPermission('production', 'jobs', 'create'), saveJobDefinitionVoucher);
router.put('/job-definition/vouchers/:id', requireTabPermission('production', 'jobs', 'update'), saveJobDefinitionVoucher);
router.delete('/job-definition/vouchers/:id', requireTabPermission('production', 'jobs', 'delete'), deleteJobDefinitionVoucher);
router.get('/job-card-templates', requireTabPermission('production', 'jobs', 'read'), listJobCardTemplates);
router.post('/job-card-templates', requireTabPermission('production', 'jobs', 'create'), createJobCardTemplate);
router.put('/job-card-templates/:id', requireTabPermission('production', 'jobs', 'update'), updateJobCardTemplate);
router.post('/job-card-templates/:id/default', requireTabPermission('production', 'jobs', 'update'), setDefaultJobCardTemplate);
router.delete('/job-card-templates/:id', requireTabPermission('production', 'jobs', 'delete'), deleteJobCardTemplate);
router.post('/loss-refinery', requireTabPermission('production', 'floor', 'create'), recordLossOrRefineryRecovery);
router.get('/register', requireTabPermission('production', 'registers', 'read'), getProductionRegister);

// Ready Jewellery Costing -> Atomic Inventory IN
router.get('/costings/bootstrap', requireTabPermission('production', 'costing', 'read'), requireNotHiddenCosting(), requireVoucherPermission('READY_JEWELLERY_COSTING', 'read'), getCostingsBootstrap);
router.get('/costings', requireTabPermission('production', 'costing', 'read'), requireNotHiddenCosting(), requireVoucherPermission('READY_JEWELLERY_COSTING', 'read'), listCostings);
router.post('/costings', requireTabPermission('production', 'costing', 'create'), requireNotHiddenCosting(), requireVoucherPermission('READY_JEWELLERY_COSTING', 'create'), saveOrPostCosting);
router.put('/costings/:id', requireTabPermission('production', 'costing', 'update'), requireNotHiddenCosting(), requireVoucherPermission('READY_JEWELLERY_COSTING', 'update'), saveOrPostCosting);
router.post('/costings/:id/post', requireTabPermission('production', 'costing', 'update'), requireNotHiddenCosting(), requireVoucherPermission('READY_JEWELLERY_COSTING', 'approve'), saveOrPostCosting);
router.delete('/costings/:id', requireTabPermission('production', 'costing', 'delete'), requireNotHiddenCosting(), requireVoucherPermission('READY_JEWELLERY_COSTING', 'delete'), deleteCosting);

// PART B: Workshop Control, Job Card Handshake & Location Ledger
const WORKSHOP_READ_PERMS = [
  { moduleKey: 'production', tabKey: 'handshake', action: 'read' },
  { moduleKey: 'production', tabKey: 'location_ledger', action: 'read' },
  { moduleKey: 'production', tabKey: 'floor', action: 'read' },
  { moduleKey: 'production', tabKey: 'costing', action: 'read' },
];
const HANDSHAKE_UPDATE_PERMS = [
  { moduleKey: 'production', tabKey: 'handshake', action: 'update' },
  { moduleKey: 'production', tabKey: 'floor', action: 'update' },
];
const LEDGER_CREATE_PERMS = [
  { moduleKey: 'production', tabKey: 'location_ledger', action: 'create' },
  { moduleKey: 'production', tabKey: 'handshake', action: 'create' },
  { moduleKey: 'production', tabKey: 'floor', action: 'create' },
];
const LEDGER_UPDATE_PERMS = [
  { moduleKey: 'production', tabKey: 'location_ledger', action: 'update' },
  { moduleKey: 'production', tabKey: 'handshake', action: 'update' },
  { moduleKey: 'production', tabKey: 'floor', action: 'update' },
];

router.get('/workshop/bootstrap', requireAnyTabPermission(WORKSHOP_READ_PERMS), getWorkshopBootstrap);
router.post('/workshop/process-locations', requireTabPermission('production', 'processes', 'create'), upsertProcessLocation);
router.put('/workshop/process-locations/:id', requireTabPermission('production', 'processes', 'update'), upsertProcessLocation);
router.post(
  '/workshop/orders/:orderId/open',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'orders', action: 'create' },
    { moduleKey: 'production', tabKey: 'handshake', action: 'create' },
    { moduleKey: 'production', tabKey: 'jobs', action: 'create' },
  ]),
  openOrderToWorkshop
);
router.post(
  '/workshop/job-cards',
  requireAnyTabPermission([
    { moduleKey: 'production', tabKey: 'handshake', action: 'create' },
    { moduleKey: 'production', tabKey: 'jobs', action: 'create' },
    { moduleKey: 'production', tabKey: 'floor', action: 'create' },
  ]),
  createWorkshopJobCard
);
router.post('/workshop/stages/:stageId/accept', requireAnyTabPermission(HANDSHAKE_UPDATE_PERMS), acceptJobStage);
router.post('/workshop/stages/:stageId/assign', requireAnyTabPermission(HANDSHAKE_UPDATE_PERMS), assignJobStageWorker);
router.post('/workshop/stages/:stageId/complete', requireAnyTabPermission(HANDSHAKE_UPDATE_PERMS), completeJobStage);
router.post('/workshop/stages/:stageId/approve', requireAnyTabPermission(HANDSHAKE_UPDATE_PERMS), approveJobStage);
router.post('/workshop/transfers', requireAnyTabPermission(LEDGER_CREATE_PERMS), createMaterialTransfer);
router.post('/workshop/transfers/:id/accept', requireAnyTabPermission(LEDGER_UPDATE_PERMS), acceptMaterialTransfer);
router.post('/workshop/transfers/:id/reject', requireAnyTabPermission(LEDGER_UPDATE_PERMS), rejectMaterialTransfer);
router.get('/workshop/balances', requireAnyTabPermission(WORKSHOP_READ_PERMS), getLocationBalances);
router.get('/workshop/costings/:jobCardId', requireTabPermission('production', 'costing', 'read'), requireNotHiddenCosting(), getJobCardCostingDetail);
router.post('/workshop/costings/:jobCardId/post', requireTabPermission('production', 'costing', 'update'), requireNotHiddenCosting(), postJobCardCosting);

export default router;
