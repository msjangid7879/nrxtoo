import { Router } from 'express';
import {
  getTransactions,
  recordPurchase,
  recordSale,
  updateSale,
  returnSale,
  deleteSale,
} from './transactionsController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get(
  '/',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'dashboard', action: 'read' },
  ]),
  getTransactions
);
router.post(
  '/purchase',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'PURCHASES', action: 'create' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  recordPurchase
);
router.post(
  '/sale',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'create' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  recordSale
);
router.put(
  '/sale/:id',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'update' },
  ]),
  updateSale
);
router.post(
  '/sale/:id/return',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'update' },
  ]),
  returnSale
);
router.delete(
  '/sale/:id',
  requireAnyTabPermission([
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'delete' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'delete' },
  ]),
  deleteSale
);

export default router;
