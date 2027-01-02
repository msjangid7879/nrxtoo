import { Router } from 'express';
import multer from 'multer';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireTabPermission } from '../../middleware/roleGuard.js';
import { checkModuleAnyRead, checkTabPermission } from '../../config/modulePermissionsConfig.js';
import { query } from '../../database/db.js';
import {
  createNpdRequest,
  decideNpdApproval,
  getApprovalMatrix,
  getNpdBootstrap,
  getNpdRequestDetail,
  listNpdRequests,
  saveApprovalMatrix,
  submitNpdStage,
  updateNpdRequest,
  uploadNpdMedia,
} from './npdController.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB for CorelDRAW / 3D CAD assets
  },
});

const requireNpdWorkspaceModule = async (req, res, next) => {
  try {
    const modRes = await query(
      `SELECT module_key, is_enabled
       FROM shop_modules
       WHERE shop_id = $1 AND module_key IN ('inventory', 'production')`,
      [req.shopId]
    );
    const rows = modRes.rows || [];
    const invRow = rows.find((r) => r.module_key === 'inventory');
    const prodRow = rows.find((r) => r.module_key === 'production');
    const invEnabled = invRow ? invRow.is_enabled !== false : true;
    const prodEnabled = prodRow ? prodRow.is_enabled !== false : true;
    if (!invEnabled && !prodEnabled) {
      return res.status(403).json({
        success: false,
        message: 'Design Master & Production modules are disabled for this shop.',
      });
    }

    const user = req.user || {};
    if (user.role !== 'ADMIN' && user.role !== 'PLATFORM_SUPER_ADMIN') {
      const hasTabMatrix = user.tab_permissions && Object.keys(user.tab_permissions).length > 0;
      const canReadNpd = hasTabMatrix
        ? checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' }) ||
          checkTabPermission({ user, moduleKey: 'production', tabKey: 'npd', action: 'read' }) ||
          checkModuleAnyRead({ user, moduleKey: 'production' })
        : true;
      if (!canReadNpd) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_NPD_ACCESS',
          message: 'Forbidden: Design Master Pipeline workspace access is not enabled for your role.',
        });
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

router.use(authGuard);
router.use(requireNpdWorkspaceModule);

// Admin RBAC Approval Matrix endpoints (accessible from Admin & Design Master Settings)
router.get(
  '/approval-matrix',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'npd_approval_matrix', action: 'read' },
    { moduleKey: 'admin', tabKey: 'permissions', action: 'read' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'read' },
  ]),
  getApprovalMatrix
);
router.put(
  '/approval-matrix',
  requireAnyTabPermission([
    { moduleKey: 'admin', tabKey: 'npd_approval_matrix', action: 'update' },
    { moduleKey: 'admin', tabKey: 'permissions', action: 'update' },
  ]),
  saveApprovalMatrix
);

// NPD Workspace endpoints (department field & action policies strictly enforced inside controller)
router.get('/bootstrap', getNpdBootstrap);
router.get('/requests', listNpdRequests);
router.get('/requests/:id', getNpdRequestDetail);
router.post('/requests', createNpdRequest);
router.put('/requests/:id', updateNpdRequest);
router.patch('/requests/:id', updateNpdRequest);
router.post(
  '/requests/:id/media',
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'files', maxCount: 10 },
  ]),
  uploadNpdMedia
);
router.post('/requests/:id/submit', submitNpdStage);
router.post('/requests/:id/decision', decideNpdApproval);
router.post('/requests/:id/approve', decideNpdApproval);

// Guarded admin route alias in case of direct tab permission checks
router.get('/matrix', requireTabPermission('admin', 'npd_approval_matrix', 'read'), getApprovalMatrix);

export default router;
