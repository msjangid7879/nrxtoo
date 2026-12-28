import { Router } from 'express';
import {
  getCurrentShop,
  updateCurrentShop,
  updateStorefrontConfig,
  toggleCurrentShopModule,
} from './shopsController.js';
import {
  getShopStorefrontCustomers,
  getShopStorefrontInquiries,
  updateShopStorefrontInquiry,
  saveCustomerCartOffer,
  createOrderFromCustomerCart,
  getEcommerceDashboardOverview,
  updateClientCredentials,
  getClientPassport,
} from '../storefront/storefrontCustomerController.js';
import { saveClientAccount } from '../accounts/accountsController.js';
import {
  listShopFamilyEmployees,
  upsertShopFamilyEmployee,
  updateShopFamilyEmployeeStatus,
  getShopHrAnalytics,
  getShopFamilyHrOverview,
  updateShopFamilyLeaveStatus,
  updateShopFamilyGatepassStatus,
  updateShopFamilyAttendanceStatus,
  getShopFamilyAttendanceRegister,
  getShopHrShiftConfig,
  updateShopHrShiftConfig,
  getShopHrDailyAttendance,
  upsertShopHrDailyAttendance,
  markAllShopAttendancePresent,
  copyPreviousDayAttendance,
  getShopHrPayrollSettings,
  updateShopHrPayrollSettings,
  upsertShopStaffSalaryStructure,
  generateShopMonthlyPayroll,
  getShopHrPayroll,
  upsertShopHrPayroll,
  updateShopHrPayrollStatus,
  getShopAccountingExpenses,
} from '../family/familyController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireAnyTabPermission } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/current', getCurrentShop);
router.get(
  '/current/storefront-customers',
  requireAnyTabPermission([
    { moduleKey: 'clients', tabKey: 'clients', action: 'read' },
    { moduleKey: 'clients', tabKey: 'passport', action: 'read' },
    { moduleKey: 'clients', tabKey: 'catalogues', action: 'read' },
    { moduleKey: 'ecommerce', tabKey: 'orders', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'SALES', action: 'create' },
    { moduleKey: 'admin', tabKey: 'accounts', action: 'read' },
  ]),
  getShopStorefrontCustomers
);
router.post('/current/clients', requireTabPermission('clients', 'clients', 'create'), saveClientAccount);
router.put('/current/clients/:id', requireTabPermission('clients', 'clients', 'update'), saveClientAccount);
router.put('/current/clients/:customerId/credentials', requireTabPermission('clients', 'clients', 'update'), updateClientCredentials);
router.get('/current/clients/:customerId/passport', requireTabPermission('clients', 'passport', 'read'), getClientPassport);
router.get(
  '/current/storefront-inquiries',
  requireAnyTabPermission([
    { moduleKey: 'clients', tabKey: 'messages', action: 'read' },
    { moduleKey: 'ecommerce', tabKey: 'orders', action: 'read' },
  ]),
  getShopStorefrontInquiries
);
router.put(
  '/current/storefront-inquiries/:id',
  requireAnyTabPermission([
    { moduleKey: 'clients', tabKey: 'messages', action: 'update' },
    { moduleKey: 'ecommerce', tabKey: 'orders', action: 'update' },
  ]),
  updateShopStorefrontInquiry
);
router.put(
  '/current/storefront-customers/:customerId/offer',
  requireAnyTabPermission([
    { moduleKey: 'clients', tabKey: 'clients', action: 'update' },
    { moduleKey: 'clients', tabKey: 'passport', action: 'update' },
  ]),
  saveCustomerCartOffer
);
router.post(
  '/current/storefront-customers/:customerId/create-order',
  requireAnyTabPermission([
    { moduleKey: 'clients', tabKey: 'clients', action: 'create' },
    { moduleKey: 'clients', tabKey: 'passport', action: 'create' },
    { moduleKey: 'ecommerce', tabKey: 'orders', action: 'create' },
  ]),
  createOrderFromCustomerCart
);
router.get('/current/ecommerce-overview', requireTabPermission('ecommerce', '__ANY_READ__', 'read'), getEcommerceDashboardOverview);
router.get('/current/family-employees', requireTabPermission('hr', 'directory', 'read'), listShopFamilyEmployees);
router.post(
  '/current/family-employees',
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'directory', action: 'create' },
    { moduleKey: 'hr', tabKey: 'directory', action: 'update' },
  ]),
  upsertShopFamilyEmployee
);
router.put(
  '/current/family-employees/:id/status',
  requireTabPermission('hr', 'directory', 'update'),
  updateShopFamilyEmployeeStatus
);
router.get(
  '/current/hr-analytics',
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'dashboard', action: 'read' },
    { moduleKey: 'hr', tabKey: 'attendance', action: 'read' },
    { moduleKey: 'hr', tabKey: 'salary', action: 'read' },
    { moduleKey: 'hr', tabKey: 'directory', action: 'read' },
  ]),
  getShopHrAnalytics
);
router.get(
  '/current/family-hr-overview',
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'attendance', action: 'read' },
    { moduleKey: 'hr', tabKey: 'leave', action: 'read' },
    { moduleKey: 'hr', tabKey: 'gatepass', action: 'read' },
    { moduleKey: 'hr', tabKey: 'dashboard', action: 'read' },
  ]),
  getShopFamilyHrOverview
);
router.put('/current/family-leaves/:id', requireTabPermission('hr', 'leave', 'update'), updateShopFamilyLeaveStatus);
router.put('/current/family-gatepasses/:id', requireTabPermission('hr', 'gatepass', 'update'), updateShopFamilyGatepassStatus);
router.put('/current/family-attendance/:id', requireTabPermission('hr', 'attendance', 'update'), updateShopFamilyAttendanceStatus);
router.get('/current/family-attendance-register', requireTabPermission('hr', 'attendance', 'read'), getShopFamilyAttendanceRegister);
router.get('/current/hr-shift-config', requireTabPermission('hr', 'attendance', 'read'), getShopHrShiftConfig);
router.put('/current/hr-shift-config', requireTabPermission('hr', 'attendance', 'update'), updateShopHrShiftConfig);
router.get('/current/hr-daily-attendance', requireTabPermission('hr', 'attendance', 'read'), getShopHrDailyAttendance);
router.put('/current/hr-daily-attendance', requireTabPermission('hr', 'attendance', 'update'), upsertShopHrDailyAttendance);
router.post('/current/hr-attendance/mark-all-present', requireTabPermission('hr', 'attendance', 'update'), markAllShopAttendancePresent);
router.post('/current/hr-attendance/copy-previous-day', requireTabPermission('hr', 'attendance', 'update'), copyPreviousDayAttendance);
router.get('/current/hr-payroll-settings', requireTabPermission('hr', 'salary', 'read'), getShopHrPayrollSettings);
router.put('/current/hr-payroll-settings', requireTabPermission('hr', 'salary', 'update'), updateShopHrPayrollSettings);
router.put(
  '/current/hr-staff-salary/:staffKey',
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'directory', action: 'update' },
    { moduleKey: 'hr', tabKey: 'salary', action: 'update' },
  ]),
  upsertShopStaffSalaryStructure
);
router.post(
  '/current/hr-payroll/generate',
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'salary', action: 'create' },
    { moduleKey: 'hr', tabKey: 'salary', action: 'update' },
  ]),
  generateShopMonthlyPayroll
);
router.get('/current/hr-payroll', requireTabPermission('hr', 'salary', 'read'), getShopHrPayroll);
router.put(
  '/current/hr-payroll',
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'salary', action: 'create' },
    { moduleKey: 'hr', tabKey: 'salary', action: 'update' },
  ]),
  upsertShopHrPayroll
);
router.put('/current/hr-payroll/:id/status', requireTabPermission('hr', 'salary', 'update'), updateShopHrPayrollStatus);
router.get('/current/accounting-expenses', requireTabPermission('accounting', 'expenses', 'read'), getShopAccountingExpenses);
router.put('/current', requireTabPermission('admin', 'modules', 'update'), updateCurrentShop);
router.put(
  '/current/storefront',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'modules', action: 'update' },
    { moduleKey: 'ecommerce', tabKey: 'catalog', action: 'update' },
  ]),
  updateStorefrontConfig
);
router.post('/current/modules/toggle', requireTabPermission('admin', 'modules', 'update'), toggleCurrentShopModule);

export default router;
