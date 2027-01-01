import express, { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireAnyTabPermission, requireTabPermission } from '../../middleware/roleGuard.js';
import {
  deleteBiometricDevice,
  getBiometricOverview,
  pushBiometricPunch,
  syncBiometricDeviceNow,
  testAndLinkBiometricDevice,
  updateBiometricSettings,
} from './hrBiometricController.js';

const router = Router();

// Support ADMS / IClock plain-text payloads alongside JSON on push endpoints
const admsTextParser = express.text({
  type: ['text/plain', 'application/octet-stream'],
  limit: '2mb',
});

// Standardized Biometric Cloud-Push & Desktop Sync Utility Webhook
router.post('/biometric/push', admsTextParser, pushBiometricPunch);
router.all('/biometric/iclock', admsTextParser, (req, res, next) => {
  if (req.method === 'GET') {
    return res.status(200).type('text/plain').send('GET OPTION FROM: nrxtoo\nStamp=9999\nOpStamp=9999\nDelay=10\nRealtime=1\n');
  }
  return pushBiometricPunch(req, res, next);
});

// Authenticated Multi-Company HR Biometric Hub Endpoints
router.get(
  '/biometric/overview',
  authGuard,
  requireTabPermission('hr', 'biometric', 'read'),
  getBiometricOverview
);

router.post(
  '/biometric/test-link',
  authGuard,
  requireAnyTabPermission([
    { moduleKey: 'hr', tabKey: 'biometric', action: 'create' },
    { moduleKey: 'hr', tabKey: 'biometric', action: 'update' },
  ]),
  testAndLinkBiometricDevice
);

router.post(
  '/biometric/devices/:id/sync',
  authGuard,
  requireTabPermission('hr', 'biometric', 'update'),
  syncBiometricDeviceNow
);

router.delete(
  '/biometric/devices/:id',
  authGuard,
  requireTabPermission('hr', 'biometric', 'delete'),
  deleteBiometricDevice
);

router.put(
  '/biometric/settings',
  authGuard,
  requireTabPermission('hr', 'biometric', 'update'),
  updateBiometricSettings
);

export default router;
