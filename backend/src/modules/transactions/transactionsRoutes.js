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
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/', getTransactions);
router.post('/purchase', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), recordPurchase);
router.post('/sale', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), recordSale);
router.put('/sale/:id', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), updateSale);
router.post('/sale/:id/return', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), returnSale);
router.delete('/sale/:id', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), deleteSale);

export default router;
