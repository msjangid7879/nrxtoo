import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query } from '../../database/db.js';
import { checkTabPermission } from '../../config/modulePermissionsConfig.js';
import {
  ATTENDANCE_STATUSES,
  DEFAULT_PAYROLL_SETTINGS,
  DEFAULT_SHIFT_CONFIG,
  STANDARD_DEPARTMENTS,
  canonicalizeAttendanceStatus,
  computeAttendanceMetrics,
  computeExecutiveHrAnalytics,
  computeIndianPayrollLine,
  countWorkforceStatus,
  deduplicateRoster,
  formatTimestampToHHMM,
  getDaysInMonth,
  normalizeMobile,
  summarizeMonthlyAttendance,
} from '../../utils/hrCalculations.js';
import { emitFmsDomainEvent, resolveGatesForEntity } from '../fms/fmsAutomationService.js';
import {
  ensureAuditColumnsForTables,
  getAuditActor,
  resolveSessionActor,
} from '../../utils/auditTrail.js';

const HR_AUDIT_TABLES = [
  'family_employees',
  'family_attendance',
  'family_leaves',
  'family_gatepasses',
  'hr_shift_configs',
  'hr_attendance_entries',
  'hr_payroll_settings',
  'hr_staff_salary_structures',
  'hr_payroll',
  'accounting_expenses',
];

const JWT_SECRET = process.env.JWT_SECRET || 'nrxtoo_dev_secret_key_change_me';

let familyTablesEnsured = false;
let hrExtendedTablesEnsured = false;

export const ensureFamilyTables = async () => {
  if (familyTablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS family_employees (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      full_name VARCHAR(150) NOT NULL,
      mobile_number VARCHAR(30) NOT NULL,
      designation VARCHAR(120) DEFAULT 'Staff',
      pin_hash TEXT NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, mobile_number)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS family_attendance (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES family_employees(id) ON DELETE CASCADE,
      att_date DATE NOT NULL DEFAULT CURRENT_DATE,
      check_in TIMESTAMP,
      check_out TIMESTAMP,
      status VARCHAR(30) DEFAULT 'Present',
      UNIQUE(employee_id, att_date)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS family_leaves (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES family_employees(id) ON DELETE CASCADE,
      leave_type VARCHAR(60) NOT NULL,
      from_date DATE NOT NULL,
      to_date DATE NOT NULL,
      reason TEXT,
      status VARCHAR(30) DEFAULT 'Pending',
      hr_remarks TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS family_gatepasses (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES family_employees(id) ON DELETE CASCADE,
      purpose VARCHAR(120) NOT NULL,
      out_time VARCHAR(30) NOT NULL,
      expected_return_time VARCHAR(30) NOT NULL,
      reason TEXT,
      status VARCHAR(30) DEFAULT 'Pending',
      hr_remarks TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await ensureAuditColumnsForTables(HR_AUDIT_TABLES);
  familyTablesEnsured = true;
};

export const ensureHrExtendedTables = async () => {
  await ensureFamilyTables();
  if (hrExtendedTablesEnsured) return;

  await query(`
    CREATE TABLE IF NOT EXISTS hr_shift_configs (
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      staff_key VARCHAR(80) NOT NULL DEFAULT '__SHOP_DEFAULT__',
      shift_start VARCHAR(10) NOT NULL DEFAULT '10:00',
      shift_end VARCHAR(10) NOT NULL DEFAULT '20:00',
      grace_minutes INTEGER NOT NULL DEFAULT 15,
      half_day_hours NUMERIC(4,2) NOT NULL DEFAULT 4.5,
      weekly_off_day INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (shop_id, staff_key)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS hr_attendance_entries (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      staff_key VARCHAR(80) NOT NULL,
      family_employee_id INTEGER REFERENCES family_employees(id) ON DELETE CASCADE,
      att_date DATE NOT NULL,
      check_in_time VARCHAR(10) DEFAULT '',
      check_out_time VARCHAR(10) DEFAULT '',
      check_in_ts TIMESTAMP,
      check_out_ts TIMESTAMP,
      status VARCHAR(40) NOT NULL DEFAULT 'Present',
      late_minutes INTEGER NOT NULL DEFAULT 0,
      early_exit_minutes INTEGER NOT NULL DEFAULT 0,
      working_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
      overtime_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
      remarks TEXT DEFAULT '',
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, staff_key, att_date)
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_hr_att_entries_shop_date ON hr_attendance_entries(shop_id, att_date)`);

  await query(`
    CREATE TABLE IF NOT EXISTS hr_payroll_settings (
      shop_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
      pf_enabled_default BOOLEAN DEFAULT TRUE,
      pf_employee_rate NUMERIC(5,2) DEFAULT 12,
      pf_employer_rate NUMERIC(5,2) DEFAULT 12,
      pf_cap_enabled BOOLEAN DEFAULT TRUE,
      pf_wage_ceiling NUMERIC(12,2) DEFAULT 15000,
      esi_enabled_default BOOLEAN DEFAULT TRUE,
      esi_employee_rate NUMERIC(5,2) DEFAULT 0.75,
      esi_employer_rate NUMERIC(5,2) DEFAULT 3.25,
      esi_wage_ceiling NUMERIC(12,2) DEFAULT 21000,
      pt_enabled_default BOOLEAN DEFAULT TRUE,
      pt_default_amount NUMERIC(10,2) DEFAULT 200,
      working_days_basis VARCHAR(30) DEFAULT 'CALENDAR_DAYS',
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS hr_staff_salary_structures (
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      staff_key VARCHAR(80) NOT NULL,
      basic_pay NUMERIC(12,2) DEFAULT 0,
      hra NUMERIC(12,2) DEFAULT 0,
      special_allowance NUMERIC(12,2) DEFAULT 0,
      overtime_rate NUMERIC(10,2) DEFAULT 0,
      pf_enabled BOOLEAN DEFAULT TRUE,
      pf_cap_applied BOOLEAN DEFAULT TRUE,
      esi_enabled BOOLEAN DEFAULT TRUE,
      pt_enabled BOOLEAN DEFAULT TRUE,
      pt_amount NUMERIC(10,2) DEFAULT 200,
      tds_monthly NUMERIC(12,2) DEFAULT 0,
      advance_emi_default NUMERIC(12,2) DEFAULT 0,
      uan_number VARCHAR(40) DEFAULT '',
      esi_number VARCHAR(40) DEFAULT '',
      pan_number VARCHAR(30) DEFAULT '',
      bank_account VARCHAR(60) DEFAULT '',
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (shop_id, staff_key)
    )
  `);

  await query(`ALTER TABLE family_employees ADD COLUMN IF NOT EXISTS department VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS department VARCHAR(80) DEFAULT ''`);

  await ensurePayrollTables();
  hrExtendedTablesEnsured = true;
};

let payrollTablesEnsured = false;

const ensurePayrollTables = async () => {
  if (payrollTablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS hr_payroll (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      employee_key VARCHAR(80) NOT NULL,
      employee_name VARCHAR(150) NOT NULL,
      designation VARCHAR(120) DEFAULT 'Staff',
      period VARCHAR(20) NOT NULL,
      base_pay NUMERIC(12,2) DEFAULT 0,
      commission NUMERIC(12,2) DEFAULT 0,
      deductions NUMERIC(12,2) DEFAULT 0,
      net_payable NUMERIC(12,2) DEFAULT 0,
      status VARCHAR(20) DEFAULT 'draft',
      payment_method VARCHAR(40) DEFAULT 'BANK_TRANSFER',
      paid_at TIMESTAMP,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, employee_key, period)
    )
  `);

  const alterCols = [
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS basis_days NUMERIC(6,2) DEFAULT 30`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS paid_days NUMERIC(6,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS lop_days NUMERIC(6,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS fixed_gross NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS earned_basic NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS earned_hra NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS earned_special_allowance NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS earned_gross NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS lop_deduction_info NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS overtime_hours NUMERIC(6,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS overtime_pay NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pf_employee NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS pf_employer NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS esi_employee NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS esi_employer NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS professional_tax NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS tds NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS advance_emi NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS late_deduction NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS total_deductions NUMERIC(12,2) DEFAULT 0`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP`,
    `ALTER TABLE hr_payroll ADD COLUMN IF NOT EXISTS remarks TEXT DEFAULT ''`,
  ];
  for (const sql of alterCols) {
    await query(sql);
  }

  await query(`
    CREATE TABLE IF NOT EXISTS accounting_expenses (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      expense_type VARCHAR(60) DEFAULT 'Salary Expense',
      title VARCHAR(255) NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      period VARCHAR(40),
      payment_method VARCHAR(40) DEFAULT 'BANK_TRANSFER',
      status VARCHAR(20) DEFAULT 'paid',
      source_ref VARCHAR(80),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await ensureAuditColumnsForTables(HR_AUDIT_TABLES);
  payrollTablesEnsured = true;
};

const hashPin = (pin) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(pin), salt, 64).toString('hex');
  return `${salt}:${derived}`;
};

const verifyPin = (pin, stored) => {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(pin), salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
};

const signFamilyToken = (emp) =>
  jwt.sign(
    {
      type: 'family_employee',
      employeeId: emp.id,
      shopId: emp.shop_id,
      mobileNumber: emp.mobile_number,
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );

export const loadShopRoster = async (shopId) => {
  await ensureHrExtendedTables();
  const [famRes, usersRes, structRes, shiftRes] = await Promise.all([
    query(
      `SELECT id, full_name, mobile_number, designation, department, is_active,
              created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       FROM family_employees
       WHERE shop_id = $1
       ORDER BY full_name ASC`,
      [shopId]
    ),
    query(
      `SELECT id, full_name, user_id, phone, role, hr_level, designation, department, is_active,
              created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       FROM users
       WHERE shop_id = $1
       ORDER BY full_name ASC`,
      [shopId]
    ),
    query(`SELECT * FROM hr_staff_salary_structures WHERE shop_id = $1`, [shopId]),
    query(`SELECT * FROM hr_shift_configs WHERE shop_id = $1`, [shopId]),
  ]);

  const allFam = famRes.rows || [];
  const allUsers = usersRes.rows || [];
  const roster = deduplicateRoster(allFam, allUsers);
  const workforceMix = countWorkforceStatus(allFam, allUsers, roster);
  const structByKey = {};
  (structRes.rows || []).forEach((s) => {
    structByKey[s.staff_key] = s;
  });

  const shiftByKey = {};
  (shiftRes.rows || []).forEach((sh) => {
    shiftByKey[sh.staff_key] = sh;
  });
  const shopShift = shiftByKey.__SHOP_DEFAULT__
    ? {
        shift_start: shiftByKey.__SHOP_DEFAULT__.shift_start,
        shift_end: shiftByKey.__SHOP_DEFAULT__.shift_end,
        grace_minutes: Number(shiftByKey.__SHOP_DEFAULT__.grace_minutes ?? 15),
        half_day_hours: Number(shiftByKey.__SHOP_DEFAULT__.half_day_hours ?? 4.5),
        weekly_off_day: Number(shiftByKey.__SHOP_DEFAULT__.weekly_off_day ?? 0),
      }
    : { ...DEFAULT_SHIFT_CONFIG };

  return { roster, workforceMix, allFam, allUsers, structByKey, shiftByKey, shopShift };
};

export const getEffectiveShiftForStaff = (shopShift, shiftByKey, staffKey) => {
  const override = shiftByKey?.[staffKey];
  if (!override) return shopShift;
  return {
    shift_start: override.shift_start || shopShift.shift_start,
    shift_end: override.shift_end || shopShift.shift_end,
    grace_minutes: Number(override.grace_minutes ?? shopShift.grace_minutes),
    half_day_hours: Number(override.half_day_hours ?? shopShift.half_day_hours),
    weekly_off_day: Number(override.weekly_off_day ?? shopShift.weekly_off_day),
  };
};

const loadMergedAttendanceEntries = async ({ shopId, fromDate, toDate, shopShift, shiftByKey }) => {
  const [entriesRes, legacyRes] = await Promise.all([
    query(
      `SELECT * FROM hr_attendance_entries
       WHERE shop_id = $1 AND att_date >= $2::date AND att_date <= $3::date
       ORDER BY att_date ASC, id ASC`,
      [shopId, fromDate, toDate]
    ),
    query(
      `SELECT a.id AS legacy_id, a.employee_id, a.att_date, a.check_in, a.check_out, a.status
       FROM family_attendance a
       WHERE a.shop_id = $1 AND a.att_date >= $2::date AND a.att_date <= $3::date
       ORDER BY a.att_date ASC`,
      [shopId, fromDate, toDate]
    ),
  ]);

  const byKeyDate = new Map();
  for (const row of entriesRes.rows || []) {
    const dStr =
      typeof row.att_date === 'string'
        ? row.att_date.slice(0, 10)
        : new Date(row.att_date).toISOString().slice(0, 10);
    byKeyDate.set(`${row.staff_key}__${dStr}`, {
      ...row,
      att_date: dStr,
      status: canonicalizeAttendanceStatus(row.status),
      late_minutes: Number(row.late_minutes || 0),
      early_exit_minutes: Number(row.early_exit_minutes || 0),
      working_hours: Number(row.working_hours || 0),
      overtime_hours: Number(row.overtime_hours || 0),
    });
  }

  for (const leg of legacyRes.rows || []) {
    const staffKey = `fam-${leg.employee_id}`;
    const dStr =
      typeof leg.att_date === 'string'
        ? leg.att_date.slice(0, 10)
        : new Date(leg.att_date).toISOString().slice(0, 10);
    const mapKey = `${staffKey}__${dStr}`;
    if (byKeyDate.has(mapKey)) continue;

    const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, staffKey);
    const checkInTime = formatTimestampToHHMM(leg.check_in);
    const checkOutTime = formatTimestampToHHMM(leg.check_out);
    const metrics = computeAttendanceMetrics({
      check_in_time: checkInTime,
      check_out_time: checkOutTime,
      status: leg.status,
      ...shift,
    });

    byKeyDate.set(mapKey, {
      id: null,
      legacy_id: leg.legacy_id,
      shop_id: shopId,
      staff_key: staffKey,
      family_employee_id: leg.employee_id,
      att_date: dStr,
      check_in_time: checkInTime,
      check_out_time: checkOutTime,
      check_in_ts: leg.check_in,
      check_out_ts: leg.check_out,
      status: metrics.status,
      late_minutes: metrics.late_minutes,
      early_exit_minutes: metrics.early_exit_minutes,
      working_hours: metrics.working_hours,
      overtime_hours: metrics.overtime_hours,
      remarks: '',
    });
  }

  return Array.from(byKeyDate.values());
};

const syncPayrollToAccounting = async (shopId, payrollRow, actorInput = null) => {
  const actor = resolveSessionActor(actorInput || {});
  const sourceRef = `hr_payroll_${payrollRow.id}`;
  const st = String(payrollRow.status || 'draft').toLowerCase();
  const isBooked = st === 'approved' || st === 'paid';
  const amount = Number(payrollRow.net_payable || 0);

  if (isBooked && amount >= 0) {
    const existingExp = await query(
      `SELECT id FROM accounting_expenses WHERE shop_id = $1 AND source_ref = $2`,
      [shopId, sourceRef]
    );
    const title = `Salary: ${payrollRow.employee_name} (${payrollRow.period})`;
    if (existingExp.rowCount > 0) {
      await query(
        `UPDATE accounting_expenses
         SET amount = $1, payment_method = $2, title = $3, status = $4,
             updated_by_id = COALESCE($5, updated_by_id),
             updated_by_name = COALESCE($6, updated_by_name),
             updated_at = NOW()
         WHERE id = $7`,
        [
          amount,
          String(payrollRow.payment_method || 'BANK_TRANSFER'),
          title,
          st,
          actor.id,
          actor.name,
          existingExp.rows[0].id,
        ]
      );
    } else {
      await query(
        `INSERT INTO accounting_expenses (
           shop_id, expense_type, title, amount, period, payment_method, status, source_ref,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         )
         VALUES ($1, 'Salary Expense', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          shopId,
          title,
          amount,
          String(payrollRow.period),
          String(payrollRow.payment_method || 'BANK_TRANSFER'),
          st,
          sourceRef,
          actor.id,
          actor.name,
          actor.id,
          actor.name,
        ]
      );
    }
  } else {
    await query(
      `DELETE FROM accounting_expenses WHERE shop_id = $1 AND source_ref = $2`,
      [shopId, sourceRef]
    );
  }
};

// =========================================================================
// FAMILY SELF-SERVICE PORTAL ENDPOINTS (PRESERVED + SYNCED)
// =========================================================================

export const familyAuthGuard = async (req, res, next) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded?.type !== 'family_employee') {
      return res.status(401).json({ success: false, message: 'Invalid employee token.' });
    }
    req.familyEmployeeId = decoded.employeeId;
    req.familyShopId = decoded.shopId;
    const empRes = await query(
      `SELECT id, full_name FROM family_employees WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [decoded.employeeId, decoded.shopId]
    );
    const empRow = empRes.rows[0];
    req.familyActor = {
      userId: `fam-${decoded.employeeId}`,
      full_name: empRow?.full_name || `Staff #${decoded.employeeId}`,
      role: 'EMPLOYEE',
    };
    req.auditActor = resolveSessionActor(req);
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Session expired. Please sign in again.' });
  }
};

export const loginFamilyEmployee = async (req, res) => {
  try {
    await ensureFamilyTables();
    const { mobile_number, pin, shop_id = null } = req.body || {};
    const cleanMobile = String(mobile_number || '').trim();
    if (!cleanMobile || !pin) {
      return res.status(400).json({ success: false, message: 'Mobile number and Password / PIN are required.' });
    }

    const normInput = normalizeMobile(cleanMobile);
    const empRes = await query(
      `SELECT e.id, e.shop_id, e.full_name, e.mobile_number, e.designation, e.pin_hash, e.is_active,
              s.name AS shop_name, s.logo_url AS shop_logo
       FROM family_employees e
       JOIN shops s ON s.id = e.shop_id
       WHERE e.is_active = TRUE`,
      []
    );

    const matchingMobile = (empRes.rows || []).filter((row) => {
      const rowMob = String(row.mobile_number || '').trim();
      return rowMob === cleanMobile || (normInput && normalizeMobile(rowMob) === normInput);
    });

    const validMatches = matchingMobile.filter((row) => verifyPin(pin, row.pin_hash));
    if (validMatches.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid mobile number or Password / PIN.' });
    }

    let selected = null;
    if (shop_id) {
      selected = validMatches.find((m) => String(m.shop_id) === String(shop_id));
      if (!selected) {
        return res.status(404).json({ success: false, message: 'Selected shop not found for this account.' });
      }
    } else if (validMatches.length > 1) {
      return res.json({
        success: true,
        requires_shop_selection: true,
        shops: validMatches.map((m) => ({
          shop_id: m.shop_id,
          shop_name: m.shop_name,
          designation: m.designation,
        })),
      });
    } else {
      selected = validMatches[0];
    }

    const token = signFamilyToken(selected);
    const { pin_hash, ...employee } = selected;
    res.json({
      success: true,
      token,
      employee,
    });
  } catch (err) {
    console.error('[loginFamilyEmployee Error]:', err);
    res.status(500).json({ success: false, message: 'Login failed', error: err.message });
  }
};

export const getFamilyDashboard = async (req, res) => {
  try {
    await ensureFamilyTables();
    const empRes = await query(
      `SELECT e.id, e.shop_id, e.full_name, e.mobile_number, e.designation,
              s.name AS shop_name, s.logo_url AS shop_logo
       FROM family_employees e
       JOIN shops s ON s.id = e.shop_id
       WHERE e.id = $1 AND e.shop_id = $2`,
      [req.familyEmployeeId, req.familyShopId]
    );
    if (empRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const attRes = await query(
      `SELECT id, att_date, check_in, check_out, status,
              created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       FROM family_attendance
       WHERE employee_id = $1 AND shop_id = $2
       ORDER BY att_date DESC
       LIMIT 30`,
      [req.familyEmployeeId, req.familyShopId]
    );

    const leaveRes = await query(
      `SELECT id, leave_type, from_date, to_date, reason, status, hr_remarks,
              created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       FROM family_leaves
       WHERE employee_id = $1 AND shop_id = $2
       ORDER BY created_at DESC`,
      [req.familyEmployeeId, req.familyShopId]
    );

    const gateRes = await query(
      `SELECT id, purpose, out_time, expected_return_time, reason, status, hr_remarks,
              created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
       FROM family_gatepasses
       WHERE employee_id = $1 AND shop_id = $2
       ORDER BY created_at DESC`,
      [req.familyEmployeeId, req.familyShopId]
    );

    res.json({
      success: true,
      employee: empRes.rows[0],
      attendance: attRes.rows || [],
      leaves: leaveRes.rows || [],
      gatepasses: gateRes.rows || [],
    });
  } catch (err) {
    console.error('[getFamilyDashboard Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load dashboard', error: err.message });
  }
};

export const checkInFamilyAttendance = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const resRow = await query(
      `INSERT INTO family_attendance (
         shop_id, employee_id, att_date, check_in, status,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       )
       VALUES ($1, $2, CURRENT_DATE, NOW(), 'Present', $3, $4, $3, $4)
       ON CONFLICT (employee_id, att_date)
       DO UPDATE SET
         check_in = COALESCE(family_attendance.check_in, NOW()),
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, family_attendance.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, family_attendance.updated_by_name),
         updated_at = NOW()
       RETURNING *`,
      [req.familyShopId, req.familyEmployeeId, actor.id, actor.name]
    );
    const rec = resRow.rows[0];
    const staffKey = `fam-${req.familyEmployeeId}`;
    const attDate = new Date(rec.att_date).toISOString().slice(0, 10);

    const { shiftByKey, shopShift } = await loadShopRoster(req.familyShopId);
    const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, staffKey);
    const inHHMM = formatTimestampToHHMM(rec.check_in);
    const outHHMM = formatTimestampToHHMM(rec.check_out);
    const metrics = computeAttendanceMetrics({
      check_in_time: inHHMM,
      check_out_time: outHHMM,
      status: 'Present',
      ...shift,
    });

    await query(
      `INSERT INTO hr_attendance_entries (
         shop_id, staff_key, family_employee_id, att_date, check_in_time, check_out_time,
         check_in_ts, check_out_ts, status, late_minutes, early_exit_minutes, working_hours, overtime_hours,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $14, $15, NOW())
       ON CONFLICT (shop_id, staff_key, att_date)
       DO UPDATE SET
         check_in_time = CASE WHEN hr_attendance_entries.check_in_time = '' THEN EXCLUDED.check_in_time ELSE hr_attendance_entries.check_in_time END,
         check_in_ts = COALESCE(hr_attendance_entries.check_in_ts, EXCLUDED.check_in_ts),
         late_minutes = EXCLUDED.late_minutes,
         status = CASE WHEN hr_attendance_entries.status IN ('Absent', '') THEN EXCLUDED.status ELSE hr_attendance_entries.status END,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_attendance_entries.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_attendance_entries.updated_by_name),
         updated_at = NOW()`,
      [
        req.familyShopId,
        staffKey,
        req.familyEmployeeId,
        attDate,
        inHHMM,
        outHHMM,
        rec.check_in,
        rec.check_out,
        metrics.status,
        metrics.late_minutes,
        metrics.early_exit_minutes,
        metrics.working_hours,
        metrics.overtime_hours,
        actor.id,
        actor.name,
      ]
    );

    res.json({ success: true, record: rec });
  } catch (err) {
    console.error('[checkInFamilyAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Check-in failed', error: err.message });
  }
};

export const checkOutFamilyAttendance = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const resRow = await query(
      `UPDATE family_attendance
       SET check_out = NOW(),
           updated_by_id = COALESCE($3, updated_by_id),
           updated_by_name = COALESCE($4, updated_by_name),
           updated_at = NOW()
       WHERE employee_id = $1 AND shop_id = $2 AND att_date = CURRENT_DATE
       RETURNING *`,
      [req.familyEmployeeId, req.familyShopId, actor.id, actor.name]
    );
    if (resRow.rowCount === 0) {
      return res.status(400).json({ success: false, message: 'Please check in first today.' });
    }
    const rec = resRow.rows[0];
    const staffKey = `fam-${req.familyEmployeeId}`;
    const attDate = new Date(rec.att_date).toISOString().slice(0, 10);

    const { shiftByKey, shopShift } = await loadShopRoster(req.familyShopId);
    const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, staffKey);
    const inHHMM = formatTimestampToHHMM(rec.check_in);
    const outHHMM = formatTimestampToHHMM(rec.check_out);
    const metrics = computeAttendanceMetrics({
      check_in_time: inHHMM,
      check_out_time: outHHMM,
      status: rec.status || 'Present',
      ...shift,
    });

    await query(
      `INSERT INTO hr_attendance_entries (
         shop_id, staff_key, family_employee_id, att_date, check_in_time, check_out_time,
         check_in_ts, check_out_ts, status, late_minutes, early_exit_minutes, working_hours, overtime_hours,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $14, $15, NOW())
       ON CONFLICT (shop_id, staff_key, att_date)
       DO UPDATE SET
         check_out_time = EXCLUDED.check_out_time,
         check_out_ts = EXCLUDED.check_out_ts,
         late_minutes = EXCLUDED.late_minutes,
         early_exit_minutes = EXCLUDED.early_exit_minutes,
         working_hours = EXCLUDED.working_hours,
         overtime_hours = EXCLUDED.overtime_hours,
         status = EXCLUDED.status,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_attendance_entries.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_attendance_entries.updated_by_name),
         updated_at = NOW()`,
      [
        req.familyShopId,
        staffKey,
        req.familyEmployeeId,
        attDate,
        inHHMM,
        outHHMM,
        rec.check_in,
        rec.check_out,
        metrics.status,
        metrics.late_minutes,
        metrics.early_exit_minutes,
        metrics.working_hours,
        metrics.overtime_hours,
        actor.id,
        actor.name,
      ]
    );

    res.json({ success: true, record: rec });
  } catch (err) {
    console.error('[checkOutFamilyAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Check-out failed', error: err.message });
  }
};

export const createFamilyLeave = async (req, res) => {
  try {
    await ensureFamilyTables();
    const actor = getAuditActor(req);
    const { leave_type, from_date, to_date, reason = '' } = req.body || {};
    if (!leave_type || !from_date || !to_date) {
      return res.status(400).json({ success: false, message: 'Leave type, from date, and to date are required.' });
    }
    const insertRes = await query(
      `INSERT INTO family_leaves (
         shop_id, employee_id, leave_type, from_date, to_date, reason,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8)
       RETURNING *`,
      [
        req.familyShopId,
        req.familyEmployeeId,
        String(leave_type).trim(),
        from_date,
        to_date,
        String(reason || '').trim(),
        actor.id,
        actor.name,
      ]
    );
    const empInfo = await query(`SELECT full_name FROM family_employees WHERE id = $1`, [req.familyEmployeeId]);
    const empName = empInfo.rows[0]?.full_name || `Staff #${req.familyEmployeeId}`;
    await emitFmsDomainEvent({
      shopId: req.familyShopId,
      eventKey: `hr-leave-req-${insertRes.rows[0].id}`,
      eventType: 'LEAVE_GATEPASS_REQUESTED',
      payload: {
        module_key: 'hr',
        entity_type: 'LEAVE',
        entity_id: String(insertRes.rows[0].id),
        entity_ref: `LV-${insertRes.rows[0].id}`,
        category: String(leave_type).trim(),
        origin_type: 'HR',
        title: `Leave Request (${leave_type}): ${empName}`,
        summary: `${from_date} to ${to_date}${reason ? ` • ${String(reason).trim()}` : ''}`,
        deep_link: '/hr?tab=leave',
      },
      actor: { userId: `fam-${req.familyEmployeeId}`, full_name: empName },
    }).catch(() => {});
    res.status(201).json({ success: true, leave: insertRes.rows[0] });
  } catch (err) {
    console.error('[createFamilyLeave Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit leave', error: err.message });
  }
};

export const createFamilyGatepass = async (req, res) => {
  try {
    await ensureFamilyTables();
    const actor = getAuditActor(req);
    const { purpose, out_time, expected_return_time, reason = '' } = req.body || {};
    if (!purpose || !out_time || !expected_return_time) {
      return res.status(400).json({ success: false, message: 'Purpose, out time, and expected return time are required.' });
    }
    const insertRes = await query(
      `INSERT INTO family_gatepasses (
         shop_id, employee_id, purpose, out_time, expected_return_time, reason,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8)
       RETURNING *`,
      [
        req.familyShopId,
        req.familyEmployeeId,
        String(purpose).trim(),
        String(out_time).trim(),
        String(expected_return_time).trim(),
        String(reason || '').trim(),
        actor.id,
        actor.name,
      ]
    );
    const empInfo = await query(`SELECT full_name FROM family_employees WHERE id = $1`, [req.familyEmployeeId]);
    const empName = empInfo.rows[0]?.full_name || `Staff #${req.familyEmployeeId}`;
    await emitFmsDomainEvent({
      shopId: req.familyShopId,
      eventKey: `hr-gp-req-${insertRes.rows[0].id}`,
      eventType: 'LEAVE_GATEPASS_REQUESTED',
      payload: {
        module_key: 'hr',
        entity_type: 'GATEPASS',
        entity_id: String(insertRes.rows[0].id),
        entity_ref: `GP-${insertRes.rows[0].id}`,
        category: String(purpose).trim(),
        origin_type: 'HR',
        title: `Gate-Pass Request (${purpose}): ${empName}`,
        summary: `Out ${out_time} • Return ${expected_return_time}${reason ? ` • ${String(reason).trim()}` : ''}`,
        deep_link: '/hr?tab=gatepass',
      },
      actor: { userId: `fam-${req.familyEmployeeId}`, full_name: empName },
    }).catch(() => {});
    res.status(201).json({ success: true, gatepass: insertRes.rows[0] });
  } catch (err) {
    console.error('[createFamilyGatepass Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit gatepass', error: err.message });
  }
};

// =========================================================================
// UNIFIED STAFF DIRECTORY + SALARY STRUCTURE + SHIFT CONFIG
// =========================================================================

export const listShopFamilyEmployees = async (req, res) => {
  try {
    const { roster, workforceMix, allFam, structByKey, shiftByKey, shopShift } = await loadShopRoster(req.shopId);
    const enriched = roster.map((r) => {
      const s = structByKey[r.staff_key] || null;
      const sh = shiftByKey[r.staff_key] || null;
      return {
        ...r,
        id: r.family_employee_id || r.staff_key,
        salary_structure: s
          ? {
              basic_pay: Number(s.basic_pay || 0),
              hra: Number(s.hra || 0),
              special_allowance: Number(s.special_allowance || 0),
              overtime_rate: Number(s.overtime_rate || 0),
              pf_enabled: Boolean(s.pf_enabled),
              pf_cap_applied: Boolean(s.pf_cap_applied),
              esi_enabled: Boolean(s.esi_enabled),
              pt_enabled: Boolean(s.pt_enabled),
              pt_amount: Number(s.pt_amount || 0),
              tds_monthly: Number(s.tds_monthly || 0),
              advance_emi_default: Number(s.advance_emi_default || 0),
              uan_number: s.uan_number || '',
              esi_number: s.esi_number || '',
              pan_number: s.pan_number || '',
              bank_account: s.bank_account || '',
            }
          : null,
        shift_override: sh
          ? {
              shift_start: sh.shift_start,
              shift_end: sh.shift_end,
              grace_minutes: Number(sh.grace_minutes),
              half_day_hours: Number(sh.half_day_hours),
            }
          : null,
        effective_shift: getEffectiveShiftForStaff(shopShift, shiftByKey, r.staff_key),
      };
    });
    const inactiveEmployees = allFam
      .filter((f) => f.is_active === false)
      .map((f) => ({
        id: f.id,
        staff_key: `fam-${f.id}`,
        full_name: f.full_name,
        mobile_number: f.mobile_number,
        designation: f.designation || 'Staff',
        department: f.department || '',
        is_active: false,
      }));
    res.json({
      success: true,
      employees: enriched,
      inactive_employees: inactiveEmployees,
      workforce_mix: workforceMix,
      departments: STANDARD_DEPARTMENTS,
    });
  } catch (err) {
    console.error('[listShopFamilyEmployees Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load staff directory', error: err.message });
  }
};

export const upsertShopFamilyEmployee = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const { full_name, mobile_number, designation = 'Staff', department = '', pin } = req.body || {};
    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!mobile_number || !String(mobile_number).trim()) {
      return res.status(400).json({ success: false, message: 'Mobile number is compulsory.' });
    }
    if (!pin || String(pin).length < 4) {
      return res.status(400).json({ success: false, message: 'PIN / Password must be at least 4 characters.' });
    }

    const cleanMobile = String(mobile_number).trim();
    const cleanDept = String(department || '').trim();
    const normNew = normalizeMobile(cleanMobile);

    // Check existing normalized mobile in same shop so formatted numbers update instead of duplicating
    const existingRes = await query(
      `SELECT id, mobile_number FROM family_employees WHERE shop_id = $1`,
      [req.shopId]
    );
    const existingMatch = (existingRes.rows || []).find(
      (r) => String(r.mobile_number).trim() === cleanMobile || (normNew && normalizeMobile(r.mobile_number) === normNew)
    );

    const actor = getAuditActor(req);
    const pinHash = hashPin(pin);
    let savedRow;
    if (existingMatch) {
      const upd = await query(
        `UPDATE family_employees
         SET full_name = $1, mobile_number = $2, designation = $3, department = $4, pin_hash = $5, is_active = TRUE,
             updated_by_id = COALESCE($6, updated_by_id),
             updated_by_name = COALESCE($7, updated_by_name),
             updated_at = NOW()
         WHERE id = $8 AND shop_id = $9
         RETURNING id, full_name, mobile_number, designation, department, is_active,
                   created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
        [
          String(full_name).trim(),
          cleanMobile,
          String(designation || 'Staff').trim(),
          cleanDept,
          pinHash,
          actor.id,
          actor.name,
          existingMatch.id,
          req.shopId,
        ]
      );
      savedRow = upd.rows[0];
    } else {
      const ins = await query(
        `INSERT INTO family_employees (
           shop_id, full_name, mobile_number, designation, department, pin_hash,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8)
         RETURNING id, full_name, mobile_number, designation, department, is_active,
                   created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
        [
          req.shopId,
          String(full_name).trim(),
          cleanMobile,
          String(designation || 'Staff').trim(),
          cleanDept,
          pinHash,
          actor.id,
          actor.name,
        ]
      );
      savedRow = ins.rows[0];
    }

    res.status(201).json({
      success: true,
      employee: {
        ...savedRow,
        staff_key: `fam-${savedRow.id}`,
        has_family_pin: true,
      },
    });
  } catch (err) {
    console.error('[upsertShopFamilyEmployee Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save employee credentials', error: err.message });
  }
};

export const updateShopFamilyEmployeeStatus = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const { id } = req.params;
    const nextActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : false;
    const updated = await query(
      `UPDATE family_employees
       SET is_active = $1,
           updated_by_id = COALESCE($2, updated_by_id),
           updated_by_name = COALESCE($3, updated_by_name),
           updated_at = NOW()
       WHERE id = $4 AND shop_id = $5
       RETURNING id, full_name, mobile_number, designation, department, is_active,
                 created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
      [nextActive, actor.id, actor.name, Number(id), req.shopId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Employee record not found' });
    }
    res.json({ success: true, employee: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopFamilyEmployeeStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update employee status', error: err.message });
  }
};

export const getShopHrOverview = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const shopId = req.shopId;

    const leavesRes = await query(
      `SELECT l.id, l.employee_id, l.leave_type, l.from_date, l.to_date, l.reason, l.status, l.hr_remarks,
              l.created_by_id, l.created_by_name, l.created_at, l.updated_by_id, l.updated_by_name, l.updated_at,
              e.full_name, e.mobile_number, e.designation
       FROM family_leaves l
       JOIN family_employees e ON e.id = l.employee_id
       WHERE l.shop_id = $1
       ORDER BY l.created_at DESC`,
      [shopId]
    );

    const gateRes = await query(
      `SELECT g.id, g.employee_id, g.purpose, g.out_time, g.expected_return_time, g.reason, g.status, g.hr_remarks,
              g.created_by_id, g.created_by_name, g.created_at, g.updated_by_id, g.updated_by_name, g.updated_at,
              e.full_name, e.mobile_number, e.designation
       FROM family_gatepasses g
       JOIN family_employees e ON e.id = g.employee_id
       WHERE g.shop_id = $1
       ORDER BY g.created_at DESC`,
      [shopId]
    );

    const attRes = await query(
      `SELECT a.id, a.employee_id, a.att_date, a.check_in, a.check_out, a.status,
              a.created_by_id, a.created_by_name, a.created_at, a.updated_by_id, a.updated_by_name, a.updated_at,
              e.full_name, e.mobile_number, e.designation
       FROM family_attendance a
       JOIN family_employees e ON e.id = a.employee_id
       WHERE a.shop_id = $1
       ORDER BY a.att_date DESC, a.check_in DESC
       LIMIT 100`,
      [shopId]
    );

    res.json({
      success: true,
      leaves: leavesRes.rows || [],
      gatepasses: gateRes.rows || [],
      attendance: attRes.rows || [],
    });
  } catch (err) {
    console.error('[getShopHrOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load HR overview', error: err.message });
  }
};
export { getShopHrOverview as getShopFamilyHrOverview };

export const updateShopFamilyLeaveStatus = async (req, res) => {
  try {
    await ensureFamilyTables();
    const actor = getAuditActor(req);
    const { id } = req.params;
    const { status, hr_remarks = '' } = req.body || {};
    const updated = await query(
      `UPDATE family_leaves
       SET status = $1, hr_remarks = $2,
           updated_by_id = COALESCE($5, updated_by_id),
           updated_by_name = COALESCE($6, updated_by_name),
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(status || 'Pending').trim(), String(hr_remarks || '').trim(), Number(id), req.shopId, actor.id, actor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }
    const normStatus = String(status || '').toUpperCase();
    if (normStatus === 'APPROVED' || normStatus === 'REJECTED') {
      await resolveGatesForEntity({
        shopId: req.shopId,
        entityType: 'LEAVE',
        entityId: String(id),
        status: normStatus,
        remarks: hr_remarks,
        user: req.user,
      }).catch(() => {});
    }
    res.json({ success: true, leave: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopFamilyLeaveStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update leave', error: err.message });
  }
};

export const updateShopFamilyGatepassStatus = async (req, res) => {
  try {
    await ensureFamilyTables();
    const actor = getAuditActor(req);
    const { id } = req.params;
    const { status, hr_remarks = '' } = req.body || {};
    const updated = await query(
      `UPDATE family_gatepasses
       SET status = $1, hr_remarks = $2,
           updated_by_id = COALESCE($5, updated_by_id),
           updated_by_name = COALESCE($6, updated_by_name),
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(status || 'Pending').trim(), String(hr_remarks || '').trim(), Number(id), req.shopId, actor.id, actor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Gatepass not found' });
    }
    const normStatus = String(status || '').toUpperCase();
    if (normStatus === 'APPROVED' || normStatus === 'REJECTED') {
      await resolveGatesForEntity({
        shopId: req.shopId,
        entityType: 'GATEPASS',
        entityId: String(id),
        status: normStatus,
        remarks: hr_remarks,
        user: req.user,
      }).catch(() => {});
    }
    res.json({ success: true, gatepass: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopFamilyGatepassStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update gatepass', error: err.message });
  }
};

export const updateShopFamilyAttendanceStatus = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const { id } = req.params;
    const status = canonicalizeAttendanceStatus(req.body?.status || 'Present');
    const updated = await query(
      `UPDATE family_attendance
       SET status = $1,
           updated_by_id = COALESCE($4, updated_by_id),
           updated_by_name = COALESCE($5, updated_by_name),
           updated_at = NOW()
       WHERE id = $2 AND shop_id = $3
       RETURNING *`,
      [status, Number(id), req.shopId, actor.id, actor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }
    const rec = updated.rows[0];
    const attDate = new Date(rec.att_date).toISOString().slice(0, 10);
    await query(
      `UPDATE hr_attendance_entries
       SET status = $1,
           updated_by_id = COALESCE($5, updated_by_id),
           updated_by_name = COALESCE($6, updated_by_name),
           updated_at = NOW()
       WHERE shop_id = $2 AND staff_key = $3 AND att_date = $4::date`,
      [status, req.shopId, `fam-${rec.employee_id}`, attDate, actor.id, actor.name]
    );
    res.json({ success: true, record: rec });
  } catch (err) {
    console.error('[updateShopFamilyAttendanceStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update attendance', error: err.message });
  }
};

// =========================================================================
// SHIFT & GRACE RULES + DAILY ATTENDANCE SHEET (DEDUPLICATED)
// =========================================================================

export const getShopHrShiftConfig = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const resRow = await query(
      `SELECT * FROM hr_shift_configs WHERE shop_id = $1 AND staff_key = '__SHOP_DEFAULT__' LIMIT 1`,
      [req.shopId]
    );
    const row = resRow.rows[0];
    res.json({
      success: true,
      shift_config: row
        ? {
            shift_start: row.shift_start,
            shift_end: row.shift_end,
            grace_minutes: Number(row.grace_minutes),
            half_day_hours: Number(row.half_day_hours),
            weekly_off_day: Number(row.weekly_off_day),
          }
        : { ...DEFAULT_SHIFT_CONFIG },
    });
  } catch (err) {
    console.error('[getShopHrShiftConfig Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load shift configuration', error: err.message });
  }
};

export const updateShopHrShiftConfig = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const body = req.body || {};
    const staffKey = String(body.staff_key || '__SHOP_DEFAULT__').trim();
    const shiftStart = /^\d{1,2}:\d{2}$/.test(String(body.shift_start || '')) ? String(body.shift_start) : DEFAULT_SHIFT_CONFIG.shift_start;
    const shiftEnd = /^\d{1,2}:\d{2}$/.test(String(body.shift_end || '')) ? String(body.shift_end) : DEFAULT_SHIFT_CONFIG.shift_end;
    const graceMinutes = Math.max(0, Math.min(180, Number(body.grace_minutes ?? DEFAULT_SHIFT_CONFIG.grace_minutes) || 0));
    const halfDayHours = Math.max(0.5, Math.min(12, Number(body.half_day_hours ?? DEFAULT_SHIFT_CONFIG.half_day_hours) || 4.5));
    const weeklyOffDay = Math.max(0, Math.min(6, Number(body.weekly_off_day ?? DEFAULT_SHIFT_CONFIG.weekly_off_day) || 0));

    const actor = getAuditActor(req);
    const saved = await query(
      `INSERT INTO hr_shift_configs (
         shop_id, staff_key, shift_start, shift_end, grace_minutes, half_day_hours, weekly_off_day,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $9, NOW())
       ON CONFLICT (shop_id, staff_key)
       DO UPDATE SET
         shift_start = EXCLUDED.shift_start,
         shift_end = EXCLUDED.shift_end,
         grace_minutes = EXCLUDED.grace_minutes,
         half_day_hours = EXCLUDED.half_day_hours,
         weekly_off_day = EXCLUDED.weekly_off_day,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_shift_configs.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_shift_configs.updated_by_name),
         updated_at = NOW()
       RETURNING *`,
      [req.shopId, staffKey, shiftStart, shiftEnd, graceMinutes, halfDayHours, weeklyOffDay, actor.id, actor.name]
    );
    res.json({ success: true, shift_config: saved.rows[0] });
  } catch (err) {
    console.error('[updateShopHrShiftConfig Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save shift configuration', error: err.message });
  }
};

export const getShopHrDailyAttendance = async (req, res) => {
  try {
    const shopId = req.shopId;
    const date = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const search = String(req.query.q || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'ALL').trim();

    const { roster, shiftByKey, shopShift } = await loadShopRoster(shopId);
    const entries = await loadMergedAttendanceEntries({
      shopId,
      fromDate: date,
      toDate: date,
      shopShift,
      shiftByKey,
    });

    const entryByKey = new Map();
    entries.forEach((e) => entryByKey.set(e.staff_key, e));

    let rows = roster.map((r) => {
      const existing = entryByKey.get(r.staff_key);
      const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, r.staff_key);
      return {
        staff_key: r.staff_key,
        family_employee_id: r.family_employee_id,
        full_name: r.full_name,
        mobile_number: r.mobile_number || '—',
        designation: r.designation,
        has_family_pin: r.has_family_pin,
        att_date: date,
        check_in_time: existing?.check_in_time || '',
        check_out_time: existing?.check_out_time || '',
        status: existing?.status || '',
        late_minutes: Number(existing?.late_minutes || 0),
        early_exit_minutes: Number(existing?.early_exit_minutes || 0),
        working_hours: Number(existing?.working_hours || 0),
        overtime_hours: Number(existing?.overtime_hours || 0),
        remarks: existing?.remarks || '',
        is_marked: Boolean(existing),
        created_by_id: existing?.created_by_id || null,
        created_by_name: existing?.created_by_name || null,
        created_at: existing?.created_at || null,
        updated_by_id: existing?.updated_by_id || null,
        updated_by_name: existing?.updated_by_name || null,
        updated_at: existing?.updated_at || null,
        shift,
      };
    });

    if (search) {
      rows = rows.filter(
        (r) =>
          r.full_name.toLowerCase().includes(search) ||
          String(r.mobile_number || '').toLowerCase().includes(search) ||
          String(r.designation || '').toLowerCase().includes(search)
      );
    }
    if (statusFilter && statusFilter !== 'ALL') {
      if (statusFilter === 'UNMARKED') {
        rows = rows.filter((r) => !r.is_marked);
      } else {
        rows = rows.filter((r) => r.status === statusFilter);
      }
    }

    res.json({
      success: true,
      date,
      shift_config: shopShift,
      statuses: ATTENDANCE_STATUSES,
      rows,
    });
  } catch (err) {
    console.error('[getShopHrDailyAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load daily attendance', error: err.message });
  }
};

export const upsertShopHrDailyAttendance = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const {
      staff_key,
      att_date = new Date().toISOString().slice(0, 10),
      check_in_time = '',
      check_out_time = '',
      status = 'Present',
      remarks = '',
    } = req.body || {};

    if (!staff_key) {
      return res.status(400).json({ success: false, message: 'staff_key is required.' });
    }

    const { roster, shiftByKey, shopShift } = await loadShopRoster(shopId);
    const staff = roster.find((r) => r.staff_key === String(staff_key));
    if (!staff) {
      return res.status(404).json({ success: false, message: 'Employee not found in active shop roster.' });
    }

    const cleanDate = String(att_date).slice(0, 10);
    const cleanIn = String(check_in_time || '').trim().slice(0, 10);
    const cleanOut = String(check_out_time || '').trim().slice(0, 10);
    const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, staff.staff_key);
    const metrics = computeAttendanceMetrics({
      check_in_time: cleanIn,
      check_out_time: cleanOut,
      status,
      ...shift,
    });

    const saved = await query(
      `INSERT INTO hr_attendance_entries (
         shop_id, staff_key, family_employee_id, att_date, check_in_time, check_out_time,
         status, late_minutes, early_exit_minutes, working_hours, overtime_hours, remarks,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $13, $14, NOW())
       ON CONFLICT (shop_id, staff_key, att_date)
       DO UPDATE SET
         check_in_time = EXCLUDED.check_in_time,
         check_out_time = EXCLUDED.check_out_time,
         status = EXCLUDED.status,
         late_minutes = EXCLUDED.late_minutes,
         early_exit_minutes = EXCLUDED.early_exit_minutes,
         working_hours = EXCLUDED.working_hours,
         overtime_hours = EXCLUDED.overtime_hours,
         remarks = EXCLUDED.remarks,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_attendance_entries.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_attendance_entries.updated_by_name),
         updated_at = NOW()
       RETURNING *`,
      [
        shopId,
        staff.staff_key,
        staff.family_employee_id || null,
        cleanDate,
        cleanIn,
        cleanOut,
        metrics.status,
        metrics.late_minutes,
        metrics.early_exit_minutes,
        metrics.working_hours,
        metrics.overtime_hours,
        String(remarks || '').trim(),
        actor.id,
        actor.name,
      ]
    );

    if (staff.family_employee_id) {
      await query(
        `UPDATE family_attendance
         SET status = $1,
             updated_by_id = COALESCE($5, updated_by_id),
             updated_by_name = COALESCE($6, updated_by_name),
             updated_at = NOW()
         WHERE shop_id = $2 AND employee_id = $3 AND att_date = $4::date`,
        [metrics.status, shopId, staff.family_employee_id, cleanDate, actor.id, actor.name]
      );
    }

    res.json({ success: true, entry: saved.rows[0] });
  } catch (err) {
    console.error('[upsertShopHrDailyAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save attendance record', error: err.message });
  }
};

export const markAllShopAttendancePresent = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const cleanDate = String(req.body?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const { roster, shiftByKey, shopShift } = await loadShopRoster(shopId);

    let updatedCount = 0;
    for (const staff of roster) {
      const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, staff.staff_key);
      const metrics = computeAttendanceMetrics({
        check_in_time: shift.shift_start,
        check_out_time: shift.shift_end,
        status: 'Present',
        ...shift,
      });
      await query(
        `INSERT INTO hr_attendance_entries (
           shop_id, staff_key, family_employee_id, att_date, check_in_time, check_out_time,
           status, late_minutes, early_exit_minutes, working_hours, overtime_hours, remarks,
           created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
         ) VALUES ($1, $2, $3, $4::date, $5, $6, 'Present', 0, 0, $7, 0, 'Bulk Marked Present', $8, $9, $8, $9, NOW())
         ON CONFLICT (shop_id, staff_key, att_date)
         DO UPDATE SET
           status = 'Present',
           check_in_time = CASE WHEN hr_attendance_entries.check_in_time = '' THEN EXCLUDED.check_in_time ELSE hr_attendance_entries.check_in_time END,
           check_out_time = CASE WHEN hr_attendance_entries.check_out_time = '' THEN EXCLUDED.check_out_time ELSE hr_attendance_entries.check_out_time END,
           working_hours = GREATEST(hr_attendance_entries.working_hours, EXCLUDED.working_hours),
           updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_attendance_entries.updated_by_id),
           updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_attendance_entries.updated_by_name),
           updated_at = NOW()`,
        [
          shopId,
          staff.staff_key,
          staff.family_employee_id || null,
          cleanDate,
          shift.shift_start,
          shift.shift_end,
          metrics.working_hours,
          actor.id,
          actor.name,
        ]
      );
      updatedCount += 1;
    }

    res.json({ success: true, date: cleanDate, count: updatedCount });
  } catch (err) {
    console.error('[markAllShopAttendancePresent Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to mark all present', error: err.message });
  }
};

export const copyPreviousDayAttendance = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const targetDate = String(req.body?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const dObj = new Date(`${targetDate}T00:00:00Z`);
    dObj.setUTCDate(dObj.getUTCDate() - 1);
    const prevDate = dObj.toISOString().slice(0, 10);

    const { roster, shiftByKey, shopShift } = await loadShopRoster(shopId);
    const prevEntries = await loadMergedAttendanceEntries({
      shopId,
      fromDate: prevDate,
      toDate: prevDate,
      shopShift,
      shiftByKey,
    });

    if (prevEntries.length === 0) {
      return res.json({ success: true, copied: 0, prev_date: prevDate, message: `No attendance records found on ${prevDate}.` });
    }

    const rosterMap = new Map(roster.map((r) => [r.staff_key, r]));
    let copied = 0;

    for (const prev of prevEntries) {
      const staff = rosterMap.get(prev.staff_key);
      if (!staff) continue;
      await query(
        `INSERT INTO hr_attendance_entries (
           shop_id, staff_key, family_employee_id, att_date, check_in_time, check_out_time,
           status, late_minutes, early_exit_minutes, working_hours, overtime_hours, remarks,
           created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
         ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $13, $14, NOW())
         ON CONFLICT (shop_id, staff_key, att_date)
         DO NOTHING`,
        [
          shopId,
          staff.staff_key,
          staff.family_employee_id || null,
          targetDate,
          prev.check_in_time || '',
          prev.check_out_time || '',
          prev.status || 'Present',
          Number(prev.late_minutes || 0),
          Number(prev.early_exit_minutes || 0),
          Number(prev.working_hours || 0),
          Number(prev.overtime_hours || 0),
          `Copied from ${prevDate}`,
          actor.id,
          actor.name,
        ]
      );
      copied += 1;
    }

    res.json({ success: true, copied, prev_date: prevDate, target_date: targetDate });
  } catch (err) {
    console.error('[copyPreviousDayAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to copy previous day attendance', error: err.message });
  }
};

export const getShopFamilyAttendanceRegister = async (req, res) => {
  try {
    const shopId = req.shopId;
    const now = new Date();
    const monthParam = req.query.month ? String(req.query.month).slice(0, 7) : null;

    let from;
    let to;
    if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
      const daysCount = getDaysInMonth(monthParam);
      from = `${monthParam}-01`;
      to = `${monthParam}-${String(daysCount).padStart(2, '0')}`;
    } else {
      const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      const defaultTo = now.toISOString().slice(0, 10);
      from = String(req.query.from || defaultFrom).slice(0, 10);
      to = String(req.query.to || defaultTo).slice(0, 10);
    }

    if (from > to) {
      return res.status(400).json({ success: false, message: 'From Date cannot be after To Date.' });
    }

    const staffKeyFilter = req.query.staffKey ? String(req.query.staffKey).trim() : null;
    const legacyStaffId = req.query.staffId ? String(req.query.staffId).trim() : null;
    const statusFilter = req.query.status ? String(req.query.status).trim() : null;

    const { roster, shiftByKey, shopShift } = await loadShopRoster(shopId);
    const filteredRoster = roster.filter((r) => {
      if (staffKeyFilter) return r.staff_key === staffKeyFilter;
      if (legacyStaffId) {
        return String(r.family_employee_id) === legacyStaffId || r.staff_key === legacyStaffId;
      }
      return true;
    });

    let entries = await loadMergedAttendanceEntries({
      shopId,
      fromDate: from,
      toDate: to,
      shopShift,
      shiftByKey,
    });

    if (statusFilter && statusFilter !== 'ALL') {
      const canon = canonicalizeAttendanceStatus(statusFilter);
      entries = entries.filter((e) => e.status === canon);
    }

    const summary = summarizeMonthlyAttendance(filteredRoster, entries);

    res.json({
      success: true,
      from,
      to,
      month: monthParam || from.slice(0, 7),
      shift_config: shopShift,
      logs: entries,
      summary,
    });
  } catch (err) {
    console.error('[getShopFamilyAttendanceRegister Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load attendance register', error: err.message });
  }
};

// =========================================================================
// INDIAN STATUTORY PAYROLL SETTINGS, STAFF SALARY STRUCTURE & PAYROLL SHEET
// =========================================================================

export const getShopHrPayrollSettings = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const resRow = await query(`SELECT * FROM hr_payroll_settings WHERE shop_id = $1 LIMIT 1`, [req.shopId]);
    const row = resRow.rows[0];
    res.json({
      success: true,
      settings: row
        ? {
            pf_enabled_default: Boolean(row.pf_enabled_default),
            pf_employee_rate: Number(row.pf_employee_rate),
            pf_employer_rate: Number(row.pf_employer_rate),
            pf_cap_enabled: Boolean(row.pf_cap_enabled),
            pf_wage_ceiling: Number(row.pf_wage_ceiling),
            esi_enabled_default: Boolean(row.esi_enabled_default),
            esi_employee_rate: Number(row.esi_employee_rate),
            esi_employer_rate: Number(row.esi_employer_rate),
            esi_wage_ceiling: Number(row.esi_wage_ceiling),
            pt_enabled_default: Boolean(row.pt_enabled_default),
            pt_default_amount: Number(row.pt_default_amount),
            working_days_basis: row.working_days_basis || 'CALENDAR_DAYS',
          }
        : { ...DEFAULT_PAYROLL_SETTINGS },
    });
  } catch (err) {
    console.error('[getShopHrPayrollSettings Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load payroll settings', error: err.message });
  }
};

export const updateShopHrPayrollSettings = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const b = req.body || {};
    const basis = ['CALENDAR_DAYS', 'FIXED_30', 'FIXED_26'].includes(b.working_days_basis)
      ? b.working_days_basis
      : 'CALENDAR_DAYS';

    const saved = await query(
      `INSERT INTO hr_payroll_settings (
         shop_id, pf_enabled_default, pf_employee_rate, pf_employer_rate, pf_cap_enabled, pf_wage_ceiling,
         esi_enabled_default, esi_employee_rate, esi_employer_rate, esi_wage_ceiling,
         pt_enabled_default, pt_default_amount, working_days_basis,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $14, $15, NOW())
       ON CONFLICT (shop_id)
       DO UPDATE SET
         pf_enabled_default = EXCLUDED.pf_enabled_default,
         pf_employee_rate = EXCLUDED.pf_employee_rate,
         pf_employer_rate = EXCLUDED.pf_employer_rate,
         pf_cap_enabled = EXCLUDED.pf_cap_enabled,
         pf_wage_ceiling = EXCLUDED.pf_wage_ceiling,
         esi_enabled_default = EXCLUDED.esi_enabled_default,
         esi_employee_rate = EXCLUDED.esi_employee_rate,
         esi_employer_rate = EXCLUDED.esi_employer_rate,
         esi_wage_ceiling = EXCLUDED.esi_wage_ceiling,
         pt_enabled_default = EXCLUDED.pt_enabled_default,
         pt_default_amount = EXCLUDED.pt_default_amount,
         working_days_basis = EXCLUDED.working_days_basis,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_payroll_settings.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_payroll_settings.updated_by_name),
         updated_at = NOW()
       RETURNING *`,
      [
        req.shopId,
        b.pf_enabled_default !== undefined ? Boolean(b.pf_enabled_default) : true,
        Number(b.pf_employee_rate ?? 12),
        Number(b.pf_employer_rate ?? 12),
        b.pf_cap_enabled !== undefined ? Boolean(b.pf_cap_enabled) : true,
        Number(b.pf_wage_ceiling ?? 15000),
        b.esi_enabled_default !== undefined ? Boolean(b.esi_enabled_default) : true,
        Number(b.esi_employee_rate ?? 0.75),
        Number(b.esi_employer_rate ?? 3.25),
        Number(b.esi_wage_ceiling ?? 21000),
        b.pt_enabled_default !== undefined ? Boolean(b.pt_enabled_default) : true,
        Number(b.pt_default_amount ?? 200),
        basis,
        actor.id,
        actor.name,
      ]
    );
    res.json({ success: true, settings: saved.rows[0] });
  } catch (err) {
    console.error('[updateShopHrPayrollSettings Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save payroll settings', error: err.message });
  }
};

export const upsertShopStaffSalaryStructure = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const staffKey = String(req.params.staffKey || req.body?.staff_key || '').trim();
    if (!staffKey) {
      return res.status(400).json({ success: false, message: 'staffKey is required.' });
    }

    const b = req.body || {};
    const saved = await query(
      `INSERT INTO hr_staff_salary_structures (
         shop_id, staff_key, basic_pay, hra, special_allowance, overtime_rate,
         pf_enabled, pf_cap_applied, esi_enabled, pt_enabled, pt_amount,
         tds_monthly, advance_emi_default, uan_number, esi_number, pan_number, bank_account,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $18, $19, NOW())
       ON CONFLICT (shop_id, staff_key)
       DO UPDATE SET
         basic_pay = EXCLUDED.basic_pay,
         hra = EXCLUDED.hra,
         special_allowance = EXCLUDED.special_allowance,
         overtime_rate = EXCLUDED.overtime_rate,
         pf_enabled = EXCLUDED.pf_enabled,
         pf_cap_applied = EXCLUDED.pf_cap_applied,
         esi_enabled = EXCLUDED.esi_enabled,
         pt_enabled = EXCLUDED.pt_enabled,
         pt_amount = EXCLUDED.pt_amount,
         tds_monthly = EXCLUDED.tds_monthly,
         advance_emi_default = EXCLUDED.advance_emi_default,
         uan_number = EXCLUDED.uan_number,
         esi_number = EXCLUDED.esi_number,
         pan_number = EXCLUDED.pan_number,
         bank_account = EXCLUDED.bank_account,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_staff_salary_structures.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_staff_salary_structures.updated_by_name),
         updated_at = NOW()
       RETURNING *`,
      [
        shopId,
        staffKey,
        Math.max(0, Number(b.basic_pay || 0)),
        Math.max(0, Number(b.hra || 0)),
        Math.max(0, Number(b.special_allowance || 0)),
        Math.max(0, Number(b.overtime_rate || 0)),
        b.pf_enabled !== undefined ? Boolean(b.pf_enabled) : true,
        b.pf_cap_applied !== undefined ? Boolean(b.pf_cap_applied) : true,
        b.esi_enabled !== undefined ? Boolean(b.esi_enabled) : true,
        b.pt_enabled !== undefined ? Boolean(b.pt_enabled) : true,
        Math.max(0, Number(b.pt_amount ?? 200)),
        Math.max(0, Number(b.tds_monthly || 0)),
        Math.max(0, Number(b.advance_emi_default || 0)),
        String(b.uan_number || '').trim(),
        String(b.esi_number || '').trim(),
        String(b.pan_number || '').trim().toUpperCase(),
        String(b.bank_account || '').trim(),
        actor.id,
        actor.name,
      ]
    );
    res.json({ success: true, structure: saved.rows[0] });
  } catch (err) {
    console.error('[upsertShopStaffSalaryStructure Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save staff salary structure', error: err.message });
  }
};

export const generateShopMonthlyPayroll = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const period = String(req.body?.period || new Date().toISOString().slice(0, 7)).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ success: false, message: 'Valid period (YYYY-MM) is required.' });
    }

    const daysCount = getDaysInMonth(period);
    const fromDate = `${period}-01`;
    const toDate = `${period}-${String(daysCount).padStart(2, '0')}`;

    const [{ roster, structByKey, shiftByKey, shopShift }, settingsRes, existingPayRes] = await Promise.all([
      loadShopRoster(shopId),
      query(`SELECT * FROM hr_payroll_settings WHERE shop_id = $1 LIMIT 1`, [shopId]),
      query(`SELECT * FROM hr_payroll WHERE shop_id = $1 AND period = $2`, [shopId, period]),
    ]);

    const settings = settingsRes.rows[0] || { ...DEFAULT_PAYROLL_SETTINGS };
    const existingByKey = {};
    (existingPayRes.rows || []).forEach((p) => {
      existingByKey[p.employee_key] = p;
    });

    const entries = await loadMergedAttendanceEntries({
      shopId,
      fromDate,
      toDate,
      shopShift,
      shiftByKey,
    });
    const attSummaries = summarizeMonthlyAttendance(roster, entries);
    const attByKey = new Map(attSummaries.map((a) => [a.staff_key, a]));

    let generatedCount = 0;
    let skippedFinalized = 0;

    for (const staff of roster) {
      const existing = existingByKey[staff.staff_key];
      const normalizedExistingStatus = existing ? String(existing.status || 'draft').toLowerCase() : null;
      if (normalizedExistingStatus === 'approved' || normalizedExistingStatus === 'paid') {
        skippedFinalized += 1;
        continue;
      }

      const structure = structByKey[staff.staff_key];
      if (!structure) continue; // Only generate payroll for employees with configured salary structure

      const att = attByKey.get(staff.staff_key) || { paidDays: 0, lop: daysCount, overtimeHours: 0 };
      const calc = computeIndianPayrollLine({
        structure,
        settings,
        period,
        paid_days: att.paidDays,
        lop_days: att.lop,
        overtime_hours: att.overtimeHours,
        commission: Number(existing?.commission || 0),
        late_deduction: Number(existing?.late_deduction || 0),
      });

      await query(
        `INSERT INTO hr_payroll (
           shop_id, employee_key, employee_name, designation, period,
           base_pay, commission, deductions, net_payable, status, payment_method,
           basis_days, paid_days, lop_days, fixed_gross, earned_basic, earned_hra,
           earned_special_allowance, earned_gross, lop_deduction_info,
           overtime_hours, overtime_pay, pf_employee, pf_employer, esi_employee, esi_employer,
           professional_tax, tds, advance_emi, late_deduction, total_deductions,
           created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, 'draft', COALESCE($10, 'BANK_TRANSFER'),
           $11, $12, $13, $14, $15, $16,
           $17, $18, $19,
           $20, $21, $22, $23, $24, $25,
           $26, $27, $28, $29, $30,
           $31, $32, $31, $32, NOW()
         )
         ON CONFLICT (shop_id, employee_key, period)
         DO UPDATE SET
           employee_name = EXCLUDED.employee_name,
           designation = EXCLUDED.designation,
           base_pay = EXCLUDED.base_pay,
           deductions = EXCLUDED.deductions,
           net_payable = EXCLUDED.net_payable,
           basis_days = EXCLUDED.basis_days,
           paid_days = EXCLUDED.paid_days,
           lop_days = EXCLUDED.lop_days,
           fixed_gross = EXCLUDED.fixed_gross,
           earned_basic = EXCLUDED.earned_basic,
           earned_hra = EXCLUDED.earned_hra,
           earned_special_allowance = EXCLUDED.earned_special_allowance,
           earned_gross = EXCLUDED.earned_gross,
           lop_deduction_info = EXCLUDED.lop_deduction_info,
           overtime_hours = EXCLUDED.overtime_hours,
           overtime_pay = EXCLUDED.overtime_pay,
           pf_employee = EXCLUDED.pf_employee,
           pf_employer = EXCLUDED.pf_employer,
           esi_employee = EXCLUDED.esi_employee,
           esi_employer = EXCLUDED.esi_employer,
           professional_tax = EXCLUDED.professional_tax,
           tds = EXCLUDED.tds,
           advance_emi = EXCLUDED.advance_emi,
           late_deduction = EXCLUDED.late_deduction,
           total_deductions = EXCLUDED.total_deductions,
           status = 'draft',
           updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_payroll.updated_by_id),
           updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_payroll.updated_by_name),
           updated_at = NOW()`,
        [
          shopId,
          staff.staff_key,
          staff.full_name,
          staff.designation || 'Staff',
          period,
          calc.earned_gross,
          calc.commission,
          calc.total_deductions,
          calc.net_payable,
          existing?.payment_method || 'BANK_TRANSFER',
          calc.basis_days,
          calc.paid_days,
          calc.lop_days,
          calc.fixed_gross,
          calc.earned_basic,
          calc.earned_hra,
          calc.earned_special_allowance,
          calc.earned_gross,
          calc.lop_deduction_info,
          calc.overtime_hours,
          calc.overtime_pay,
          calc.pf_employee,
          calc.pf_employer,
          calc.esi_employee,
          calc.esi_employer,
          calc.professional_tax,
          calc.tds,
          calc.advance_emi,
          calc.late_deduction,
          calc.total_deductions,
          actor.id,
          actor.name,
        ]
      );
      generatedCount += 1;
    }

    res.json({
      success: true,
      period,
      generated_count: generatedCount,
      skipped_finalized: skippedFinalized,
    });
  } catch (err) {
    console.error('[generateShopMonthlyPayroll Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to generate monthly payroll', error: err.message });
  }
};

export const getShopHrPayroll = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const shopId = req.shopId;
    const period = String(req.query.period || new Date().toISOString().slice(0, 7)).slice(0, 7);

    const [{ roster, structByKey }, payRes, settingsRes] = await Promise.all([
      loadShopRoster(shopId),
      query(`SELECT * FROM hr_payroll WHERE shop_id = $1 AND period = $2 ORDER BY employee_name ASC`, [shopId, period]),
      query(`SELECT * FROM hr_payroll_settings WHERE shop_id = $1 LIMIT 1`, [shopId]),
    ]);

    const rows = (payRes.rows || []).map((p) => {
      const s = structByKey[p.employee_key] || {};
      const st = String(p.status || 'draft').toLowerCase();
      return {
        ...p,
        status: st === 'pending' ? 'draft' : st,
        base_pay: Number(p.base_pay || 0),
        commission: Number(p.commission || 0),
        deductions: Number(p.deductions || 0),
        net_payable: Number(p.net_payable || 0),
        basis_days: Number(p.basis_days || 30),
        paid_days: Number(p.paid_days || 0),
        lop_days: Number(p.lop_days || 0),
        fixed_gross: Number(p.fixed_gross || 0),
        earned_basic: Number(p.earned_basic || 0),
        earned_hra: Number(p.earned_hra || 0),
        earned_special_allowance: Number(p.earned_special_allowance || 0),
        earned_gross: Number(p.earned_gross || 0),
        lop_deduction_info: Number(p.lop_deduction_info || 0),
        overtime_hours: Number(p.overtime_hours || 0),
        overtime_pay: Number(p.overtime_pay || 0),
        pf_employee: Number(p.pf_employee || 0),
        pf_employer: Number(p.pf_employer || 0),
        esi_employee: Number(p.esi_employee || 0),
        esi_employer: Number(p.esi_employer || 0),
        professional_tax: Number(p.professional_tax || 0),
        tds: Number(p.tds || 0),
        advance_emi: Number(p.advance_emi || 0),
        late_deduction: Number(p.late_deduction || 0),
        total_deductions: Number(p.total_deductions || 0),
        uan_number: s.uan_number || '',
        esi_number: s.esi_number || '',
        pan_number: s.pan_number || '',
        bank_account: s.bank_account || '',
      };
    });

    res.json({
      success: true,
      period,
      payroll: rows,
      settings: settingsRes.rows[0] || { ...DEFAULT_PAYROLL_SETTINGS },
      roster_count: roster.length,
      configured_structures_count: Object.keys(structByKey).length,
    });
  } catch (err) {
    console.error('[getShopHrPayroll Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load payroll', error: err.message });
  }
};

export const upsertShopHrPayroll = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const b = req.body || {};
    const {
      employee_key,
      employee_name,
      designation = 'Staff',
      period = new Date().toISOString().slice(0, 7),
      payment_method = 'BANK_TRANSFER',
    } = b;

    if (!employee_key || !employee_name) {
      return res.status(400).json({ success: false, message: 'Employee key and name are required.' });
    }

    const rawStatus = String(b.status || 'draft').toLowerCase();
    const nextStatus = ['draft', 'approved', 'paid'].includes(rawStatus)
      ? rawStatus
      : rawStatus === 'pending'
      ? 'draft'
      : 'draft';

    const earnedGross = Math.max(0, Number(b.earned_gross ?? b.base_pay ?? 0));
    const otPay = Math.max(0, Number(b.overtime_pay || 0));
    const comm = Math.max(0, Number(b.commission || 0));
    const pfEmp = Math.max(0, Number(b.pf_employee || 0));
    const pfEr = Math.max(0, Number(b.pf_employer || 0));
    const esiEmp = Math.max(0, Number(b.esi_employee || 0));
    const esiEr = Math.max(0, Number(b.esi_employer || 0));
    const pt = Math.max(0, Number(b.professional_tax || 0));
    const tds = Math.max(0, Number(b.tds || 0));
    const adv = Math.max(0, Number(b.advance_emi || 0));
    const lateDed = Math.max(0, Number(b.late_deduction || 0));

    const totalDed =
      b.total_deductions !== undefined
        ? Math.max(0, Number(b.total_deductions))
        : b.deductions !== undefined
        ? Math.max(0, Number(b.deductions))
        : pfEmp + esiEmp + pt + tds + adv + lateDed;

    const net = Math.max(0, Math.round(earnedGross + otPay + comm - totalDed));

    const savedRes = await query(
      `INSERT INTO hr_payroll (
         shop_id, employee_key, employee_name, designation, period,
         base_pay, commission, deductions, net_payable, status, payment_method,
         paid_at, approved_at,
         basis_days, paid_days, lop_days, fixed_gross, earned_basic, earned_hra,
         earned_special_allowance, earned_gross, lop_deduction_info,
         overtime_hours, overtime_pay, pf_employee, pf_employer, esi_employee, esi_employer,
         professional_tax, tds, advance_emi, late_deduction, total_deductions, remarks,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10, $11,
         $12, $13,
         $14, $15, $16, $17, $18, $19,
         $20, $21, $22,
         $23, $24, $25, $26, $27, $28,
         $29, $30, $31, $32, $33, $34,
         $35, $36, $35, $36, NOW()
       )
       ON CONFLICT (shop_id, employee_key, period)
       DO UPDATE SET
         employee_name = EXCLUDED.employee_name,
         designation = EXCLUDED.designation,
         base_pay = EXCLUDED.base_pay,
         commission = EXCLUDED.commission,
         deductions = EXCLUDED.deductions,
         net_payable = EXCLUDED.net_payable,
         status = EXCLUDED.status,
         payment_method = EXCLUDED.payment_method,
         paid_at = CASE WHEN EXCLUDED.status = 'paid' THEN COALESCE(hr_payroll.paid_at, NOW()) ELSE NULL END,
         approved_at = CASE WHEN EXCLUDED.status IN ('approved', 'paid') THEN COALESCE(hr_payroll.approved_at, NOW()) ELSE NULL END,
         basis_days = EXCLUDED.basis_days,
         paid_days = EXCLUDED.paid_days,
         lop_days = EXCLUDED.lop_days,
         fixed_gross = EXCLUDED.fixed_gross,
         earned_basic = EXCLUDED.earned_basic,
         earned_hra = EXCLUDED.earned_hra,
         earned_special_allowance = EXCLUDED.earned_special_allowance,
         earned_gross = EXCLUDED.earned_gross,
         lop_deduction_info = EXCLUDED.lop_deduction_info,
         overtime_hours = EXCLUDED.overtime_hours,
         overtime_pay = EXCLUDED.overtime_pay,
         pf_employee = EXCLUDED.pf_employee,
         pf_employer = EXCLUDED.pf_employer,
         esi_employee = EXCLUDED.esi_employee,
         esi_employer = EXCLUDED.esi_employer,
         professional_tax = EXCLUDED.professional_tax,
         tds = EXCLUDED.tds,
         advance_emi = EXCLUDED.advance_emi,
         late_deduction = EXCLUDED.late_deduction,
         total_deductions = EXCLUDED.total_deductions,
         remarks = EXCLUDED.remarks,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_payroll.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_payroll.updated_by_name),
         updated_at = NOW()
       RETURNING *`,
      [
        shopId,
        String(employee_key),
        String(employee_name),
        String(designation),
        String(period),
        earnedGross,
        comm,
        totalDed,
        net,
        nextStatus,
        String(payment_method),
        nextStatus === 'paid' ? new Date() : null,
        nextStatus === 'approved' || nextStatus === 'paid' ? new Date() : null,
        Number(b.basis_days || 30),
        Number(b.paid_days || 0),
        Number(b.lop_days || 0),
        Number(b.fixed_gross || earnedGross),
        Number(b.earned_basic || earnedGross),
        Number(b.earned_hra || 0),
        Number(b.earned_special_allowance || 0),
        earnedGross,
        Number(b.lop_deduction_info || 0),
        Number(b.overtime_hours || 0),
        otPay,
        pfEmp,
        pfEr,
        esiEmp,
        esiEr,
        pt,
        tds,
        adv,
        lateDed,
        totalDed,
        String(b.remarks || '').trim(),
        actor.id,
        actor.name,
      ]
    );

    const payrollRow = savedRes.rows[0];
    await syncPayrollToAccounting(shopId, payrollRow, actor);

    res.json({ success: true, payroll: payrollRow });
  } catch (err) {
    console.error('[upsertShopHrPayroll Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save payroll', error: err.message });
  }
};

export const updateShopHrPayrollStatus = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const actor = getAuditActor(req);
    const shopId = req.shopId;
    const { id } = req.params;
    const rawStatus = String(req.body?.status || '').toLowerCase();
    if (!['draft', 'approved', 'paid'].includes(rawStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Use draft, approved, or paid.' });
    }

    const updated = await query(
      `UPDATE hr_payroll
       SET status = $1,
           payment_method = COALESCE($2, payment_method),
           approved_at = CASE WHEN $1 IN ('approved', 'paid') THEN COALESCE(approved_at, NOW()) ELSE NULL END,
           paid_at = CASE WHEN $1 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE NULL END,
           updated_by_id = COALESCE($5, updated_by_id),
           updated_by_name = COALESCE($6, updated_by_name),
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [rawStatus, req.body?.payment_method ? String(req.body.payment_method) : null, Number(id), shopId, actor.id, actor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Payroll record not found' });
    }

    const row = updated.rows[0];
    await syncPayrollToAccounting(shopId, row, actor);
    res.json({ success: true, payroll: row });
  } catch (err) {
    console.error('[updateShopHrPayrollStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update payroll status', error: err.message });
  }
};

export const getShopAccountingExpenses = async (req, res) => {
  try {
    await ensurePayrollTables();
    const rowsRes = await query(
      `SELECT * FROM accounting_expenses WHERE shop_id = $1 ORDER BY created_at DESC`,
      [req.shopId]
    );
    res.json({ success: true, expenses: rowsRes.rows || [] });
  } catch (err) {
    console.error('[getShopAccountingExpenses Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load expenses', error: err.message });
  }
};

export const getShopHrAnalytics = async (req, res) => {
  try {
    await ensureHrExtendedTables();
    const shopId = req.shopId;
    const today = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const period = String(req.query.period || today.slice(0, 7)).slice(0, 7);

    const canReadAttendance = checkTabPermission({ user: req.user, moduleKey: 'hr', tabKey: 'attendance', action: 'read' });
    const canReadSalary = checkTabPermission({ user: req.user, moduleKey: 'hr', tabKey: 'salary', action: 'read' });
    const canReadDirectory = checkTabPermission({ user: req.user, moduleKey: 'hr', tabKey: 'directory', action: 'read' });

    const { roster, workforceMix, structByKey, shiftByKey, shopShift } = await loadShopRoster(shopId);

    const [settingsRes, resolvedDailyEntries, payRes] = await Promise.all([
      query(`SELECT * FROM hr_payroll_settings WHERE shop_id = $1 LIMIT 1`, [shopId]),
      canReadAttendance
        ? loadMergedAttendanceEntries({ shopId, fromDate: today, toDate: today, shopShift, shiftByKey }).catch(() => [])
        : Promise.resolve([]),
      canReadSalary
        ? query(`SELECT * FROM hr_payroll WHERE shop_id = $1 AND period = $2`, [shopId, period])
        : Promise.resolve({ rows: [] }),
    ]);

    const settings = settingsRes.rows[0] || { ...DEFAULT_PAYROLL_SETTINGS };
    const analytics = computeExecutiveHrAnalytics({
      activeRoster: roster,
      workforceMix,
      structByKey,
      settings,
      dailyEntries: resolvedDailyEntries,
      payrollRows: payRes.rows || [],
      period,
      permissions: {
        canReadAttendance,
        canReadSalary,
        canReadDirectory,
      },
    });

    res.json({
      success: true,
      date: today,
      period,
      analytics,
    });
  } catch (err) {
    console.error('[getShopHrAnalytics Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load HR analytics', error: err.message });
  }
};
