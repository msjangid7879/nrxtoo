import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireTabPermission } from '../../middleware/roleGuard.js';
import {
  getClientAccountById,
  getAccountFormOptions,
  saveClientAccount,
  deleteClientAccount,
} from '../accounts/accountsController.js';
import {
  getClientPassport,
  getShopStorefrontCustomers,
  updateClientCredentials,
} from '../storefront/storefrontCustomerController.js';

const router = Router();

router.use(authGuard);

const requireClientReadAccess = requireAnyTabPermission([
  { moduleKey: 'clients', tabKey: 'clients', action: 'read' },
  { moduleKey: 'clients', tabKey: 'passport', action: 'read' },
  { moduleKey: 'clients', tabKey: 'orders', action: 'read' },
  { moduleKey: 'clients', tabKey: 'catalogues', action: 'read' },
  { moduleKey: 'admin', tabKey: 'accounts', action: 'read' },
]);

router.get('/', requireClientReadAccess, getShopStorefrontCustomers);
router.get('/form-options', requireClientReadAccess, getAccountFormOptions);
router.get(
  '/:id',
  requireAnyTabPermission([
    { moduleKey: 'clients', tabKey: 'clients', action: 'read' },
    { moduleKey: 'clients', tabKey: 'passport', action: 'read' },
    { moduleKey: 'admin', tabKey: 'accounts', action: 'read' },
  ]),
  getClientAccountById
);
router.get('/:customerId/passport', requireTabPermission('clients', 'passport', 'read'), getClientPassport);

router.post('/', requireTabPermission('clients', 'clients', 'create'), saveClientAccount);
router.put('/:id', requireTabPermission('clients', 'clients', 'update'), saveClientAccount);
router.patch('/:id', requireTabPermission('clients', 'clients', 'update'), saveClientAccount);
router.put('/:customerId/credentials', requireTabPermission('clients', 'clients', 'update'), updateClientCredentials);
router.patch('/:customerId/credentials', requireTabPermission('clients', 'clients', 'update'), updateClientCredentials);
router.delete('/:id', requireTabPermission('clients', 'clients', 'delete'), deleteClientAccount);

export default router;
