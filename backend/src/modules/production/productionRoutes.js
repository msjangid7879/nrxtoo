import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import {
  getProductionOverview,
  upsertProcess,
  upsertSkuBom,
  createProductionOrder,
  createProductionJob,
  advanceProductionJob,
  getProductionRegister,
} from './productionController.js';

const router = Router();

router.use(authGuard);

router.get('/overview', getProductionOverview);
router.post('/processes', upsertProcess);
router.post('/boms', upsertSkuBom);
router.put('/boms/:id', upsertSkuBom);
router.post('/orders', createProductionOrder);
router.post('/jobs', createProductionJob);
router.post('/jobs/:id/advance', advanceProductionJob);
router.get('/register', getProductionRegister);

export default router;
