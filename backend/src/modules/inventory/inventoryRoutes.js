import { Router } from 'express';
import {
  getInventoryItems,
  getInventoryStats,
  getInventoryItemById,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
} from './inventoryController.js';
import {
  getToolEmployees,
  getToolsRegister,
  issueToolToDepartment,
  returnToolFromDepartment,
} from './toolsController.js';
import { authGuard } from '../../middleware/authGuard.js';
import { requireRole } from '../../middleware/roleGuard.js';

const router = Router();

router.use(authGuard);

router.get('/', getInventoryItems);
router.get('/stats', getInventoryStats);
router.get('/tools/employees', getToolEmployees);
router.get('/tools/register', getToolsRegister);
router.post('/tools/issue', issueToolToDepartment);
router.post('/tools/return', returnToolFromDepartment);
router.get('/:id', getInventoryItemById);

router.post('/', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), createInventoryItem);
router.put('/:id', requireRole(['ADMIN', 'SENIOR_HR', 'STAFF']), updateInventoryItem);
router.delete('/:id', requireRole(['ADMIN']), deleteInventoryItem);

export default router;
