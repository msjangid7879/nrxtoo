import { Router } from 'express';
import {
  getShopUsers,
  createShopUser,
  updateShopUser,
  deleteShopUser,
} from './usersController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/', getShopUsers);
router.post('/', requireRole(['ADMIN', 'SENIOR_HR']), createShopUser);
router.put('/:id', requireRole(['ADMIN']), updateShopUser);
router.delete('/:id', requireRole(['ADMIN']), deleteShopUser);

export default router;
