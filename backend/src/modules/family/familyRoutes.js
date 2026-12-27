import { Router } from 'express';
import {
  loginFamilyEmployee,
  familyAuthGuard,
  getFamilyDashboard,
  checkInFamilyAttendance,
  checkOutFamilyAttendance,
  createFamilyLeave,
  createFamilyGatepass,
} from './familyController.js';
import {
  getChatOverview,
  createChatRoom,
  getRoomMessages,
  sendChatMessage,
} from '../chats/chatsController.js';
import { listFamilyMasters } from '../masters/mastersController.js';
import { query } from '../../database/db.js';

const attachFamilyChatContext = async (req, _res, next) => {
  req.shopId = req.familyShopId;
  const empRes = await query(`SELECT full_name, designation FROM family_employees WHERE id = $1`, [req.familyEmployeeId]);
  const emp = empRes.rows[0] || {};
  req.user = {
    userId: `fam-${req.familyEmployeeId}`,
    user_id: `fam-${req.familyEmployeeId}`,
    full_name: emp.full_name || 'Employee',
    role: 'EMPLOYEE',
    shopId: req.familyShopId,
  };
  next();
};

const router = Router();

router.post('/login', loginFamilyEmployee);
router.get('/me', familyAuthGuard, getFamilyDashboard);
router.post('/attendance/check-in', familyAuthGuard, checkInFamilyAttendance);
router.post('/attendance/check-out', familyAuthGuard, checkOutFamilyAttendance);
router.post('/leaves', familyAuthGuard, createFamilyLeave);
router.post('/gatepasses', familyAuthGuard, createFamilyGatepass);
router.get('/masters', familyAuthGuard, listFamilyMasters);

router.get('/chats/overview', familyAuthGuard, attachFamilyChatContext, getChatOverview);
router.post('/chats/rooms', familyAuthGuard, attachFamilyChatContext, createChatRoom);
router.get('/chats/rooms/:roomId/messages', familyAuthGuard, attachFamilyChatContext, getRoomMessages);
router.post('/chats/messages', familyAuthGuard, attachFamilyChatContext, sendChatMessage);

export default router;
