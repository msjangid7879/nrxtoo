import { Router } from 'express';
import {
  getInventoryItems,
  getInventoryStats,
  getInventoryItemById,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
} from './inventoryController.js';
import {
  getToolEmployees,
  getToolsRegister,
  issueToolToDepartment,
  returnToolFromDepartment,
} from './toolsController.js';
import {
  createAuditSession,
  createOldGoldIntake,
  createVaultTransfer,
  listAuditSessions,
  listOldGoldIntake,
  listVaultTransfers,
  updateOldGoldStatus,
} from './inventoryOpsController.js';
import {
  listShopSkuBoms,
  getShopSkuBomById,
  saveShopSkuBom,
  backfillShopSkuBoms,
  listShopClientCodes,
} from './skuBomController.js';
import {
  listCatalogueShares,
  createCatalogueShare,
  revokeCatalogueShare,
} from './designCatalogueController.js';
import {
  listDesignRequests,
  getDesignRequestTeam,
  getDesignRequestDetail,
  createDesignRequest,
  assignCadRequest,
  updateCadAssets,
  advanceDesignStage,
  routeDesignStage,
  updateDesignHoldCancelStatus,
  decideDesignApproval,
} from './designRequestsController.js';
import {
  listApprovalMemos,
  listPendingInwardApprovals,
  createApprovalMemo,
  convertOutwardMemoToSale,
  convertInwardApprovalsToPurchase,
  returnApprovalItems,
} from './approvalMemoController.js';
import { authGuard } from '../../middleware/authGuard.js';
import {
  requireTabPermission,
  requireAnyTabPermission,
  requireVoucherPermission,
} from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/', requireTabPermission('inventory', '__ANY_READ__', 'read'), getInventoryItems);
router.get('/stats', requireTabPermission('inventory', '__ANY_READ__', 'read'), getInventoryStats);
router.get(
  '/tools/employees',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'TOOLS_REG', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Tools & Equipment', action: 'read' },
  ]),
  getToolEmployees
);
router.get(
  '/tools/register',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'TOOLS_REG', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Tools & Equipment', action: 'read' },
  ]),
  getToolsRegister
);
router.post(
  '/tools/issue',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'TOOLS_REG', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Tools & Equipment', action: 'update' },
  ]),
  issueToolToDepartment
);
router.post(
  '/tools/return',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'TOOLS_REG', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Tools & Equipment', action: 'update' },
  ]),
  returnToolFromDepartment
);
router.get('/audits', requireTabPermission('inventory', 'STOCK_AUDIT', 'read'), requireVoucherPermission('STOCK_AUDIT_SESSION', 'read'), listAuditSessions);
router.post('/audits', requireTabPermission('inventory', 'STOCK_AUDIT', 'create'), requireVoucherPermission('STOCK_AUDIT_SESSION', 'create'), createAuditSession);
router.get('/transfers', requireTabPermission('inventory', 'VAULT_TRANSFERS', 'read'), requireVoucherPermission('VAULT_TRANSFER', 'read'), listVaultTransfers);
router.post('/transfers', requireTabPermission('inventory', 'VAULT_TRANSFERS', 'create'), requireVoucherPermission('VAULT_TRANSFER', 'create'), createVaultTransfer);
router.get('/old-gold', requireTabPermission('inventory', 'OLD_GOLD', 'read'), requireVoucherPermission('OLD_GOLD_VOUCHER', 'read'), listOldGoldIntake);
router.post('/old-gold', requireTabPermission('inventory', 'OLD_GOLD', 'create'), requireVoucherPermission('OLD_GOLD_VOUCHER', 'create'), createOldGoldIntake);
router.patch('/old-gold/:id/status', requireTabPermission('inventory', 'OLD_GOLD', 'update'), updateOldGoldStatus);
router.get(
  '/sku-boms',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'read' },
    { moduleKey: 'production', tabKey: 'bom', action: 'read' },
    { moduleKey: 'production', tabKey: 'orders', action: 'read' },
  ]),
  listShopSkuBoms
);
router.get(
  '/sku-boms/:id',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'read' },
    { moduleKey: 'production', tabKey: 'bom', action: 'read' },
    { moduleKey: 'production', tabKey: 'orders', action: 'read' },
  ]),
  getShopSkuBomById
);
router.get(
  '/client-codes',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'create' },
    { moduleKey: 'production', tabKey: 'bom', action: 'read' },
    { moduleKey: 'production', tabKey: 'orders', action: 'read' },
    { moduleKey: 'clients', tabKey: 'clients', action: 'read' },
  ]),
  listShopClientCodes
);
router.post(
  '/sku-boms/backfill',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'create' },
  ]),
  backfillShopSkuBoms
);
router.post(
  '/sku-boms',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'create' },
    { moduleKey: 'production', tabKey: 'bom', action: 'create' },
    { moduleKey: 'production', tabKey: 'bom', action: 'update' },
  ]),
  saveShopSkuBom
);
router.put(
  '/sku-boms/:id',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'update' },
    { moduleKey: 'production', tabKey: 'bom', action: 'update' },
  ]),
  saveShopSkuBom
);
router.get('/catalogue-shares', requireTabPermission('inventory', 'DESIGN_MASTER', 'read'), listCatalogueShares);
router.post('/catalogue-shares', requireTabPermission('inventory', 'DESIGN_MASTER', 'create'), createCatalogueShare);
router.delete('/catalogue-shares/:id', requireTabPermission('inventory', 'DESIGN_MASTER', 'delete'), revokeCatalogueShare);

// Design Pipeline / Requests & CAD HOD Workflow (mounted before /:id wildcard)
router.get(
  '/design-requests',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' },
    { moduleKey: 'clients', tabKey: 'clients', action: 'read' },
    { moduleKey: 'clients', tabKey: 'passport', action: 'read' },
  ]),
  listDesignRequests
);
router.get('/design-requests/team', requireTabPermission('inventory', 'DESIGN_MASTER', 'read'), getDesignRequestTeam);
router.get('/design-requests/:id', requireTabPermission('inventory', 'DESIGN_MASTER', 'read'), getDesignRequestDetail);
router.post(
  '/design-requests',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'create' },
    { moduleKey: 'clients', tabKey: 'clients', action: 'create' },
    { moduleKey: 'clients', tabKey: 'messages', action: 'update' },
  ]),
  createDesignRequest
);
router.post('/design-requests/:id/cad-assign', requireTabPermission('inventory', 'DESIGN_MASTER', 'update'), assignCadRequest);
router.patch('/design-requests/:id/cad-assets', requireTabPermission('inventory', 'DESIGN_MASTER', 'update'), updateCadAssets);
router.post('/design-requests/:id/advance', requireTabPermission('inventory', 'DESIGN_MASTER', 'update'), advanceDesignStage);
router.post('/design-requests/:id/route-stage', requireTabPermission('inventory', 'DESIGN_MASTER', 'update'), routeDesignStage);
router.post('/design-requests/:id/hold-cancel', requireTabPermission('inventory', 'DESIGN_MASTER', 'update'), updateDesignHoldCancelStatus);
router.post('/design-requests/:id/decision', requireTabPermission('inventory', 'DESIGN_MASTER', 'update'), decideDesignApproval);

// Bidirectional Approval / Memo Workflows (mounted before /:id wildcard)
router.get(
  '/approvals',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'STONE_REG', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'read' },
  ]),
  listApprovalMemos
);
router.get(
  '/approvals/pending-in',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'read' },
  ]),
  listPendingInwardApprovals
);
router.post(
  '/approvals',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  requireVoucherPermission((req) => (String(req.body?.direction || '').toUpperCase() === 'INWARD' ? 'APPROVAL_MEMO_IN' : 'APPROVAL_MEMO_OUT'), 'create'),
  createApprovalMemo
);
router.post(
  '/approvals/:id/convert-sale',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'create' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  requireVoucherPermission('SALE_INVOICE', 'create'),
  convertOutwardMemoToSale
);
router.post(
  '/approvals/convert-purchase',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'create' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  requireVoucherPermission('PURCHASE_BILL', 'create'),
  convertInwardApprovalsToPurchase
);
router.post(
  '/approvals/:id/convert-purchase',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'create' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  requireVoucherPermission('PURCHASE_BILL', 'create'),
  convertInwardApprovalsToPurchase
);
router.post(
  '/approvals/return',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'update' },
  ]),
  returnApprovalItems
);
router.post(
  '/approvals/:id/return',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'update' },
  ]),
  returnApprovalItems
);

router.get('/:id', requireTabPermission('inventory', '__ANY_READ__', 'read'), getInventoryItemById);

router.post('/', requireTabPermission('inventory', (req) => req.body?.category || 'Jewellery', 'create'), createInventoryItem);
router.put('/:id', requireTabPermission('inventory', '__ANY_READ__', 'read'), updateInventoryItem);
router.delete('/:id', requireTabPermission('inventory', '__ANY_READ__', 'read'), deleteInventoryItem);

export default router;
