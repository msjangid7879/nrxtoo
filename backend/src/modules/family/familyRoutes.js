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

const router = Router();

router.post('/login', loginFamilyEmployee);
router.get('/me', familyAuthGuard, getFamilyDashboard);
router.post('/attendance/check-in', familyAuthGuard, checkInFamilyAttendance);
router.post('/attendance/check-out', familyAuthGuard, checkOutFamilyAttendance);
router.post('/leaves', familyAuthGuard, createFamilyLeave);
router.post('/gatepasses', familyAuthGuard, createFamilyGatepass);

export default router;
