import { Router } from 'express';
import {
  getFlows,
  createFlow,
  updateFlow,
  deleteFlow,
  getRuns,
  getRunDetail,
  startRun,
  advanceRun,
} from './fmsController.js';
import {
  getTriggersBootstrap,
  createAutomationRule,
  updateAutomationRule,
  deleteAutomationRule,
  getWorkspaceAlerts,
  markNotificationRead,
  markAllNotificationsRead,
  decideApprovalGate,
} from './fmsAutomationService.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireAnyTabPermission } from '../../middleware/roleGuard.js';
import {
  getJobCardByRun,
  updateJobCardMeta,
  issueJobCardMaterial,
  returnJobCardMaterial,
  recordJobCardQc,
  issueStoneToJobCard,
  returnStoneFromJobCard,
  getJobCardStoneRegister,
} from './jobCardController.js';

const router = Router();

router.use(authGuard);

// Flows & Step Configuration
router.get(
  '/flows',
  requireAnyTabPermission([
    { moduleKey: 'fms', tabKey: 'builder', action: 'read' },
    { moduleKey: 'fms', tabKey: 'runs', action: 'read' },
  ]),
  getFlows
);
router.post('/flows', requireTabPermission('fms', 'builder', 'create'), createFlow);
router.put('/flows/:id', requireTabPermission('fms', 'builder', 'update'), updateFlow);
router.delete('/flows/:id', requireTabPermission('fms', 'builder', 'delete'), deleteFlow);

// Flow Execution & Runs
router.get('/runs', requireTabPermission('fms', 'runs', 'read'), getRuns);
router.get('/runs/:runId', requireTabPermission('fms', 'runs', 'read'), getRunDetail);
router.post('/runs', requireTabPermission('fms', 'runs', 'create'), startRun);
router.post('/runs/:runId/advance', requireTabPermission('fms', 'runs', 'update'), advanceRun);

router.get(
  '/job-cards/by-run/:runId',
  requireAnyTabPermission([
    { moduleKey: 'fms', tabKey: 'runs', action: 'read' },
    { moduleKey: 'production', tabKey: 'floor', action: 'read' },
    { moduleKey: 'production', tabKey: 'job_status', action: 'read' },
  ]),
  getJobCardByRun
);
router.put(
  '/job-cards/:runId',
  requireAnyTabPermission([
    { moduleKey: 'fms', tabKey: 'runs', action: 'update' },
    { moduleKey: 'production', tabKey: 'floor', action: 'update' },
  ]),
  updateJobCardMeta
);
router.post(
  '/job-cards/:runId/issue',
  requireAnyTabPermission([
    { moduleKey: 'fms', tabKey: 'runs', action: 'create' },
    { moduleKey: 'production', tabKey: 'floor', action: 'create' },
  ]),
  issueJobCardMaterial
);
router.post(
  '/job-cards/:runId/return',
  requireAnyTabPermission([
    { moduleKey: 'fms', tabKey: 'runs', action: 'update' },
    { moduleKey: 'production', tabKey: 'floor', action: 'update' },
  ]),
  returnJobCardMaterial
);
router.post(
  '/job-cards/:runId/qc',
  requireAnyTabPermission([
    { moduleKey: 'fms', tabKey: 'runs', action: 'update' },
    { moduleKey: 'production', tabKey: 'floor', action: 'update' },
  ]),
  recordJobCardQc
);
router.post(
  '/job-cards/stone-issue',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'STONE_REG', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'METAL_REG', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Metals & Components', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'update' },
  ]),
  issueStoneToJobCard
);
router.post(
  '/job-cards/stone-return',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'STONE_REG', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'METAL_REG', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Metals & Components', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'update' },
  ]),
  returnStoneFromJobCard
);
router.get(
  '/job-cards/stone-register',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'STONE_REG', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'METAL_REG', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' },
  ]),
  getJobCardStoneRegister
);

// FMS Triggers & Actions Builder (Permission Gated)
router.get('/triggers/bootstrap', requireTabPermission('fms', 'triggers', 'read'), getTriggersBootstrap);
router.post('/triggers', requireTabPermission('fms', 'triggers', 'create'), createAutomationRule);
router.put('/triggers/:id', requireTabPermission('fms', 'triggers', 'update'), updateAutomationRule);
router.delete('/triggers/:id', requireTabPermission('fms', 'triggers', 'delete'), deleteAutomationRule);

// Workspace Notification Center & Approval Gates (Shop-scoped across all ERP users; approval auth checked inside controller)
router.get('/workspace-alerts', getWorkspaceAlerts);
router.post('/notifications/read-all', markAllNotificationsRead);
router.post('/notifications/:id/read', markNotificationRead);
router.post('/approvals/:id/decide', decideApprovalGate);

export default router;
