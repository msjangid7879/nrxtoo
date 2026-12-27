import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { requireTabPermission, requireAnyTabPermission } from '../../middleware/roleGuard.js';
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

router.get('/overview', requireTabPermission('chats', '__ANY_READ__', 'read'), getChatOverview);
router.put('/permissions', requireTabPermission('chats', 'channels', 'update'), updateChatPermissions);
router.post(
  '/rooms',
  requireAnyTabPermission([
    { moduleKey: 'chats', tabKey: 'threads', action: 'create' },
    { moduleKey: 'chats', tabKey: 'channels', action: 'create' },
  ]),
  createChatRoom
);
router.get('/rooms/:roomId/messages', requireTabPermission('chats', '__ANY_READ__', 'read'), getRoomMessages);
router.post(
  '/messages',
  requireAnyTabPermission([
    { moduleKey: 'chats', tabKey: 'threads', action: 'create' },
    { moduleKey: 'chats', tabKey: 'channels', action: 'create' },
  ]),
  sendChatMessage
);
router.post(
  '/messages/:id/flag',
  requireAnyTabPermission([
    { moduleKey: 'chats', tabKey: 'threads', action: 'update' },
    { moduleKey: 'chats', tabKey: 'channels', action: 'update' },
  ]),
  flagChatMessage
);

export default router;
