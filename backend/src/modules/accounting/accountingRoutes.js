import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireTabPermission } from '../../middleware/roleGuard.js';
import {
  convertChallanToInvoice,
  createAccountingNote,
  createChallan,
  createExpense,
  deleteExpense,
  exportHsnScheduleCsv,
  getAccountingOverview,
  recordVoucherPayment,
  updateChallan,
  updateExpenseStatus,
  upsertPartyOpening,
} from './accountingController.js';

const router = Router();

router.use(authGuard);

router.get(
  '/overview',
  requireAnyTabPermission([
    { moduleKey: 'accounting', tabKey: 'dashboard', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'expenses', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'challans', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'ledgers', action: 'read' },
    { moduleKey: 'accounting', tabKey: 'hsn', action: 'read' },
  ]),
  getAccountingOverview
);

router.post(
  '/payments',
  requireAnyTabPermission([
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'ledgers', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  recordVoucherPayment
);

router.post('/notes', requireTabPermission('accounting', 'vouchers', 'create'), createAccountingNote);

router.post('/expenses', requireTabPermission('accounting', 'expenses', 'create'), createExpense);
router.put('/expenses/:id/status', requireTabPermission('accounting', 'expenses', 'update'), updateExpenseStatus);
router.delete('/expenses/:id', requireTabPermission('accounting', 'expenses', 'delete'), deleteExpense);

router.post('/challans', requireTabPermission('accounting', 'challans', 'create'), createChallan);
router.put('/challans/:id', requireTabPermission('accounting', 'challans', 'update'), updateChallan);
router.post(
  '/challans/:id/convert',
  requireAnyTabPermission([
    { moduleKey: 'accounting', tabKey: 'challans', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  convertChallanToInvoice
);

router.put('/ledgers/opening', requireTabPermission('accounting', 'ledgers', 'update'), upsertPartyOpening);
router.get('/hsn/csv', requireTabPermission('accounting', 'hsn', 'read'), exportHsnScheduleCsv);

export default router;
