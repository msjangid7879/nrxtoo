import { Router } from 'express';
import {
  getShopUsers,
  createShopUser,
  updateShopUser,
  deleteShopUser,
  saveShopRoleTemplate,
  getMyDashboardLayout,
  saveMyDashboardLayout,
  getPermissionAuditLogs,
} from './usersController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireAnyTabPermission } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/me/dashboard-layout', getMyDashboardLayout);
router.put('/me/dashboard-layout', saveMyDashboardLayout);

router.get(
  '/audit-logs',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'users', action: 'read' },
    { moduleKey: 'admin', tabKey: 'permissions', action: 'read' },
  ]),
  getPermissionAuditLogs
);

router.get(
  '/',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'users', action: 'read' },
    { moduleKey: 'admin', tabKey: 'permissions', action: 'read' },
    { moduleKey: 'hr', tabKey: 'directory', action: 'read' },
  ]),
  getShopUsers
);
router.post('/', requireTabPermission('admin', 'users', 'create'), createShopUser);
router.put('/role-templates', requireTabPermission('admin', 'permissions', 'update'), saveShopRoleTemplate);
router.put(
  '/:id',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'users', action: 'update' },
    { moduleKey: 'admin', tabKey: 'permissions', action: 'update' },
  ]),
  updateShopUser
);
router.delete('/:id', requireTabPermission('admin', 'users', 'delete'), deleteShopUser);

export default router;
