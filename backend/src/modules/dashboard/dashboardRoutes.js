import express from 'express';
import multer from 'multer';
import { authGuard } from '../../middleware/authGuard.js';
import { uploadShopFiles } from '../files/filesController.js';
import {
  acceptMyWorkTask,
  attachTaskProof,
  completeMyWorkTask,
  createMyWorkTask,
  getMyWorkBootstrap,
  transferMyWorkTask,
} from './myWorkController.js';

const router = express.Router();

const uploadProof = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB
  },
});

router.use(authGuard);

router.get('/my-work', getMyWorkBootstrap);
router.post('/my-work', createMyWorkTask);
router.post('/my-work/:id/accept', acceptMyWorkTask);
router.post('/my-work/:id/transfer', transferMyWorkTask);
router.post('/my-work/:id/proof', attachTaskProof);
router.post('/my-work/:id/complete', completeMyWorkTask);

// Scoped image proof uploader using existing Files storage pipeline without opening files:create RBAC globally
router.post(
  '/my-work/upload-proof',
  uploadProof.fields([
    { name: 'files', maxCount: 5 },
    { name: 'file', maxCount: 1 },
  ]),
  (req, res, next) => {
    req.body = req.body || {};
    req.body.module = 'general';
    if (!req.body.entityRef) {
      req.body.entityRef = 'my-work-proof';
    }
    const uploadedList = [
      ...(req.files?.file || []),
      ...(req.files?.files || []),
      ...(req.file ? [req.file] : []),
    ];
    if (uploadedList.length > 0) {
      const nonImage = uploadedList.find(
        (f) => !String(f.mimetype || '').toLowerCase().startsWith('image/')
      );
      if (nonImage) {
        return res.status(400).json({
          success: false,
          message: 'Only image files (JPG, PNG, WEBP, GIF) are allowed for Picture Proof.',
        });
      }
    }
    return uploadShopFiles(req, res, next);
  }
);

export default router;
