import { Router } from 'express';
import {
  getFlows,
  createFlow,
  updateFlow,
  deleteFlow,
  getRuns,
  getRunDetail,
  startRun,
  advanceRun,
} from './fmsController.js';
import { authGuard } from '../../middleware/authGuard.js';
import {
  getJobCardByRun,
  updateJobCardMeta,
  issueJobCardMaterial,
  returnJobCardMaterial,
  recordJobCardQc,
} from './jobCardController.js';

const router = Router();

router.use(authGuard);

// Flows & Step Configuration
router.get('/flows', getFlows);
router.post('/flows', createFlow);
router.put('/flows/:id', updateFlow);
router.delete('/flows/:id', deleteFlow);

// Flow Execution & Runs
router.get('/runs', getRuns);
router.get('/runs/:runId', getRunDetail);
router.post('/runs', startRun);
router.post('/runs/:runId/advance', advanceRun);

router.get('/job-cards/by-run/:runId', authGuard, getJobCardByRun);
router.put('/job-cards/:runId', authGuard, updateJobCardMeta);
router.post('/job-cards/:runId/issue', authGuard, issueJobCardMaterial);
router.post('/job-cards/:runId/return', authGuard, returnJobCardMaterial);
router.post('/job-cards/:runId/qc', authGuard, recordJobCardQc);

export default router;
