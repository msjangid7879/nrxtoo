import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireVoucherPermission } from '../../middleware/roleGuard.js';
import {
  createOrderEndpoint,
  deleteOrderEndpoint,
  getOrderById,
  getOrdersBootstrap,
  listOrders,
  updateOrderEndpoint,
} from './ordersController.js';
import { openOrderToWorkshop } from '../production/workshopController.js';

const router = Router();

router.use(authGuard);

const READ_ORDER_PERMS = [
  { moduleKey: 'production', tabKey: 'orders', action: 'read' },
  { moduleKey: 'production', tabKey: 'jobs', action: 'read' },
  { moduleKey: 'clients', tabKey: 'orders', action: 'read' },
  { moduleKey: 'clients', tabKey: 'clients', action: 'read' },
  { moduleKey: 'clients', tabKey: 'passport', action: 'read' },
];

const CREATE_ORDER_PERMS = [
  { moduleKey: 'production', tabKey: 'orders', action: 'create' },
  { moduleKey: 'clients', tabKey: 'orders', action: 'create' },
  { moduleKey: 'clients', tabKey: 'clients', action: 'create' },
  { moduleKey: 'clients', tabKey: 'passport', action: 'create' },
];

const UPDATE_ORDER_PERMS = [
  { moduleKey: 'production', tabKey: 'orders', action: 'update' },
  { moduleKey: 'clients', tabKey: 'orders', action: 'update' },
];

const DELETE_ORDER_PERMS = [
  { moduleKey: 'production', tabKey: 'orders', action: 'delete' },
  { moduleKey: 'clients', tabKey: 'orders', action: 'delete' },
];

router.get('/bootstrap', requireAnyTabPermission(READ_ORDER_PERMS), requireVoucherPermission('PRODUCTION_ORDER', 'read'), getOrdersBootstrap);
router.get('/', requireAnyTabPermission(READ_ORDER_PERMS), requireVoucherPermission('PRODUCTION_ORDER', 'read'), listOrders);
router.get('/:id', requireAnyTabPermission(READ_ORDER_PERMS), requireVoucherPermission('PRODUCTION_ORDER', 'read'), getOrderById);
router.post('/', requireAnyTabPermission(CREATE_ORDER_PERMS), requireVoucherPermission('PRODUCTION_ORDER', 'create'), createOrderEndpoint);
router.post('/:id/open', requireAnyTabPermission(CREATE_ORDER_PERMS), openOrderToWorkshop);
router.put('/:id', requireAnyTabPermission(UPDATE_ORDER_PERMS), requireVoucherPermission('PRODUCTION_ORDER', 'update'), updateOrderEndpoint);
router.delete('/:id', requireAnyTabPermission(DELETE_ORDER_PERMS), requireVoucherPermission('PRODUCTION_ORDER', 'delete'), deleteOrderEndpoint);

export default router;
