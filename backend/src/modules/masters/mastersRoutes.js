import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireMasterPermission } from '../../middleware/roleGuard.js';
import { query } from '../../database/db.js';
import {
  createMaster,
  deleteMaster,
  listMasters,
  reorderMasters,
  restoreDefaultMasters,
  updateMaster,
} from './mastersController.js';

const router = Router();

router.use(authGuard);

const resolveMasterTargetById = async (req) => {
  if (req._resolvedMasterRow) return req._resolvedMasterRow;
  const r = await query(
    `SELECT module_key, master_type FROM shop_masters WHERE id = $1 AND shop_id = $2 LIMIT 1`,
    [req.params.id, req.shopId]
  );
  req._resolvedMasterRow = r.rows[0] || {};
  return req._resolvedMasterRow;
};

router.get('/', listMasters);

router.post(
  '/',
  requireMasterPermission(
    (req) => req.body?.module_key,
    (req) => req.body?.master_type,
    'master_create'
  ),
  createMaster
);

router.put(
  '/reorder',
  requireMasterPermission(
    (req) => req.body?.module_key,
    (req) => req.body?.master_type,
    'master_update'
  ),
  reorderMasters
);

router.post(
  '/restore-defaults',
  requireMasterPermission(
    (req) => req.body?.module_key || 'inventory',
    null,
    'master_create'
  ),
  restoreDefaultMasters
);

router.put(
  '/:id',
  requireMasterPermission(
    async (req) => (await resolveMasterTargetById(req)).module_key,
    async (req) => (await resolveMasterTargetById(req)).master_type,
    'master_update'
  ),
  updateMaster
);

router.delete(
  '/:id',
  requireMasterPermission(
    async (req) => (await resolveMasterTargetById(req)).module_key,
    async (req) => (await resolveMasterTargetById(req)).master_type,
    'master_delete'
  ),
  deleteMaster
);

export default router;
