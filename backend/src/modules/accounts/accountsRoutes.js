import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireVoucherPermission } from '../../middleware/roleGuard.js';
import {
  deleteAccount,
  duplicateAccount,
  getAccountById,
  getAccountFormOptions,
  listAccounts,
  saveAccount,
} from './accountsController.js';

const router = Router();

router.use(authGuard);

router.get('/', requireTabPermission('admin', 'accounts', 'read'), listAccounts);
router.get('/form-options', requireTabPermission('admin', 'accounts', 'read'), getAccountFormOptions);
router.get('/:id', requireTabPermission('admin', 'accounts', 'read'), getAccountById);
router.post('/', requireTabPermission('admin', 'accounts', 'create'), requireVoucherPermission('ACCOUNT_MASTER', 'create'), saveAccount);
router.put('/:id', requireTabPermission('admin', 'accounts', 'update'), requireVoucherPermission('ACCOUNT_MASTER', 'update'), saveAccount);
router.patch('/:id', requireTabPermission('admin', 'accounts', 'update'), requireVoucherPermission('ACCOUNT_MASTER', 'update'), saveAccount);
router.post('/:id/duplicate', requireTabPermission('admin', 'accounts', 'create'), requireVoucherPermission('ACCOUNT_MASTER', 'create'), duplicateAccount);
router.delete('/:id', requireTabPermission('admin', 'accounts', 'delete'), requireVoucherPermission('ACCOUNT_MASTER', 'delete'), deleteAccount);

export default router;
