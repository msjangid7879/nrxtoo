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
  saveShopSkuBom,
  backfillShopSkuBoms,
  listShopClientCodes,
} from './skuBomController.js';
import {
  listCatalogueShares,
  createCatalogueShare,
  revokeCatalogueShare,
} from './designCatalogueController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireAnyTabPermission } from '../../middleware/roleGuard.js';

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
router.get('/audits', requireTabPermission('inventory', 'STOCK_AUDIT', 'read'), listAuditSessions);
router.post('/audits', requireTabPermission('inventory', 'STOCK_AUDIT', 'create'), createAuditSession);
router.get('/transfers', requireTabPermission('inventory', 'VAULT_TRANSFERS', 'read'), listVaultTransfers);
router.post('/transfers', requireTabPermission('inventory', 'VAULT_TRANSFERS', 'create'), createVaultTransfer);
router.get('/old-gold', requireTabPermission('inventory', 'OLD_GOLD', 'read'), listOldGoldIntake);
router.post('/old-gold', requireTabPermission('inventory', 'OLD_GOLD', 'create'), createOldGoldIntake);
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
router.get('/:id', requireTabPermission('inventory', '__ANY_READ__', 'read'), getInventoryItemById);

router.post('/', requireTabPermission('inventory', (req) => req.body?.category || 'Jewellery', 'create'), createInventoryItem);
router.put('/:id', requireTabPermission('inventory', '__ANY_READ__', 'read'), updateInventoryItem);
router.delete('/:id', requireTabPermission('inventory', '__ANY_READ__', 'read'), deleteInventoryItem);

export default router;
