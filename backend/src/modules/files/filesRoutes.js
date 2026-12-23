import express from 'express';
import multer from 'multer';
import { authGuard } from '../../middleware/authGuard.js';
import { requireRole } from '../../middleware/roleGuard.js';
import {
  deleteShopFile,
  getExportManifest,
  getFilesConfig,
  listShopFiles,
  serveRawFile,
  updateFilesConfig,
  uploadShopFiles,
} from './filesController.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB
  },
});

// Public/token-validated raw media streaming (supports <img> tags & direct links)
router.get('/raw', serveRawFile);

router.use(authGuard);

router.get('/', listShopFiles);
router.post(
  '/upload',
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'files', maxCount: 10 },
  ]),
  uploadShopFiles
);
router.get('/config', getFilesConfig);
router.put('/config', requireRole(['ADMIN']), updateFilesConfig);
router.get('/export-manifest', getExportManifest);
router.delete('/:id', deleteShopFile);

export default router;
