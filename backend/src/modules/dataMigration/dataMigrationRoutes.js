import express from 'express';
import multer from 'multer';
import { authGuard } from '../../middleware/authGuard.js';
import {
  requireExportPermission,
  requireImportPermission,
  requireRole,
  requireTabPermission,
} from '../../middleware/roleGuard.js';
import {
  commitImportUpload,
  downloadModuleTemplate,
  exportAllShopBackupZip,
  exportModuleData,
  getMigrationOverview,
  validateImportUpload,
} from './dataMigrationController.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB spreadsheet upload cap
  },
});

router.use(authGuard);

router.get(
  '/overview',
  requireTabPermission('admin', 'data-migration', 'read'),
  getMigrationOverview
);

router.get(
  '/modules/:moduleKey/template',
  requireTabPermission('admin', 'data-migration', 'read'),
  downloadModuleTemplate
);

router.post(
  '/modules/:moduleKey/validate',
  requireTabPermission('admin', 'data-migration', 'create'),
  requireImportPermission(),
  upload.single('file'),
  validateImportUpload
);

router.post(
  '/modules/:moduleKey/commit',
  requireTabPermission('admin', 'data-migration', 'create'),
  requireImportPermission(),
  upload.single('file'),
  commitImportUpload
);

router.get(
  '/modules/:moduleKey/export',
  requireTabPermission('admin', 'data-migration', 'read'),
  requireExportPermission(),
  exportModuleData
);

router.get(
  '/backup-zip',
  requireRole(['ADMIN']),
  requireTabPermission('admin', 'data-migration', 'read'),
  requireExportPermission(),
  exportAllShopBackupZip
);

export default router;
