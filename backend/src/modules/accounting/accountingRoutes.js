import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import {
  requireAnyTabPermission,
  requireExportPermission,
  requireTabPermission,
  requireVoucherPermission,
} from '../../middleware/roleGuard.js';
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
  requireVoucherPermission('PAYMENT_VOUCHER', 'create'),
  recordVoucherPayment
);

router.post('/notes', requireTabPermission('accounting', 'vouchers', 'create'), requireVoucherPermission('CREDIT_DEBIT_NOTE', 'create'), createAccountingNote);

router.post('/expenses', requireTabPermission('accounting', 'expenses', 'create'), requireVoucherPermission('EXPENSE_PAYROLL_VOUCHER', 'create'), createExpense);
router.put('/expenses/:id/status', requireTabPermission('accounting', 'expenses', 'update'), requireVoucherPermission('EXPENSE_PAYROLL_VOUCHER', 'approve'), updateExpenseStatus);
router.delete('/expenses/:id', requireTabPermission('accounting', 'expenses', 'delete'), requireVoucherPermission('EXPENSE_PAYROLL_VOUCHER', 'delete'), deleteExpense);

router.post('/challans', requireTabPermission('accounting', 'challans', 'create'), requireVoucherPermission('DELIVERY_CHALLAN', 'create'), createChallan);
router.put('/challans/:id', requireTabPermission('accounting', 'challans', 'update'), requireVoucherPermission('DELIVERY_CHALLAN', 'update'), updateChallan);
router.post(
  '/challans/:id/convert',
  requireAnyTabPermission([
    { moduleKey: 'accounting', tabKey: 'challans', action: 'update' },
    { moduleKey: 'accounting', tabKey: 'vouchers', action: 'create' },
  ]),
  requireVoucherPermission('SALE_INVOICE', 'create'),
  convertChallanToInvoice
);

router.put('/ledgers/opening', requireTabPermission('accounting', 'ledgers', 'update'), requireVoucherPermission('PAYMENT_VOUCHER', 'update'), upsertPartyOpening);
router.get('/hsn/csv', requireTabPermission('accounting', 'hsn', 'read'), requireExportPermission('gst_hsn_report'), exportHsnScheduleCsv);

export default router;
