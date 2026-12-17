import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireRole } from '../../middleware/roleGuard.js';
import {
  getChatOverview,
  updateChatPermissions,
  createChatRoom,
  getRoomMessages,
  sendChatMessage,
  flagChatMessage,
} from './chatsController.js';

const router = Router();

router.use(authGuard);

router.get('/overview', getChatOverview);
router.put('/permissions', requireRole(['ADMIN']), updateChatPermissions);
router.post('/rooms', createChatRoom);
router.get('/rooms/:roomId/messages', getRoomMessages);
router.post('/messages', sendChatMessage);
router.post('/messages/:id/flag', flagChatMessage);

export default router;
