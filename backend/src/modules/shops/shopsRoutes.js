import { Router } from 'express';
import {
  getCurrentShop,
  updateCurrentShop,
  toggleCurrentShopModule,
} from './shopsController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/current', getCurrentShop);
router.put('/current', requireRole(['ADMIN']), updateCurrentShop);
router.post('/current/modules/toggle', requireRole(['ADMIN']), toggleCurrentShopModule);

export default router;
