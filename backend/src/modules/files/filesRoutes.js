import express from 'express';
import multer from 'multer';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireAnyTabPermission, requireExportPermission } from '../../middleware/roleGuard.js';
import {
  deleteShopFile,
  getExportManifest,
  getFilesConfig,
  listShopFiles,
  provisionShopFoldersHandler,
  serveRawFile,
  syncSkuMediaHandler,
  testGcsConnectionHandler,
  testGoogleDriveConnectionHandler,
  updateFilesConfig,
  uploadShopFiles,
} from './filesController.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB
  },
});

const handleMultipartUpload = (req, res, next) => {
  const middleware = upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'files', maxCount: 10 },
  ]);
  middleware(req, res, (err) => {
    if (!err) return next();
    const isMulter = err?.name === 'MulterError';
    const status = isMulter ? 400 : Number(err?.statusCode || 400);
    const msg = err?.message || 'Multipart upload parsing failed.';
    const details = err?.code || err?.field || 'MULTIPART_PARSE_ERROR';
    console.error('[Multipart Upload Parse Error]:', err);
    return res.status(status).json({
      success: false,
      error: msg,
      details,
      code: details,
      message: msg,
    });
  });
};

// Public/token-validated raw media streaming (supports <img> tags & direct links)
router.get('/raw', serveRawFile);

router.use(authGuard);

router.get(
  '/',
  requireAnyTabPermission([
    { moduleKey: 'files', tabKey: '__ANY_READ__', action: 'read' },
    { moduleKey: 'inventory', tabKey: '__ANY_READ__', action: 'read' },
    { moduleKey: 'production', tabKey: 'bom', action: 'read' },
  ]),
  listShopFiles
);
router.post(
  '/upload',
  requireAnyTabPermission([
    { moduleKey: 'files', tabKey: 'all', action: 'create' },
    { moduleKey: 'files', tabKey: 'branding', action: 'create' },
    { moduleKey: 'files', tabKey: 'skus_inventory', action: 'create' },
    { moduleKey: 'files', tabKey: 'production', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Stones', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Tools & Equipment', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Metals & Components', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'update' },
    { moduleKey: 'production', tabKey: 'bom', action: 'create' },
    { moduleKey: 'outsource', tabKey: 'create_job', action: 'create' },
    { moduleKey: 'vendor', tabKey: 'post_requirement', action: 'create' },
  ]),
  handleMultipartUpload,
  uploadShopFiles
);
router.get('/config', requireTabPermission('files', '__ANY_READ__', 'read'), getFilesConfig);
router.put('/config', requireTabPermission('files', 'settings', 'update'), updateFilesConfig);
router.post('/test-gcs', requireTabPermission('files', 'settings', 'update'), testGcsConnectionHandler);
router.post('/test-gdrive', requireTabPermission('files', 'settings', 'update'), testGoogleDriveConnectionHandler);
router.post('/provision-folders', requireTabPermission('files', 'settings', 'update'), provisionShopFoldersHandler);
router.post(
  '/sync-skus',
  requireAnyTabPermission([
    { moduleKey: 'files', tabKey: 'all', action: 'update' },
    { moduleKey: 'files', tabKey: 'skus_inventory', action: 'update' },
    { moduleKey: 'files', tabKey: 'skus_inventory', action: 'create' },
    { moduleKey: 'inventory', tabKey: 'Jewellery', action: 'update' },
    { moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', action: 'update' },
    { moduleKey: 'production', tabKey: 'bom', action: 'update' },
  ]),
  syncSkuMediaHandler
);
router.get('/export-manifest', requireTabPermission('files', 'settings', 'read'), requireExportPermission(), getExportManifest);
router.delete('/:id', requireTabPermission('files', 'all', 'delete'), deleteShopFile);

export default router;
