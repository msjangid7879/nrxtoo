import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query } from '../../database/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nrxtoo_dev_secret_key_change_me';

let familyTablesEnsured = false;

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
  familyTablesEnsured = true;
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

export const familyAuthGuard = (req, res, next) => {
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

    const empRes = await query(
      `SELECT e.id, e.shop_id, e.full_name, e.mobile_number, e.designation, e.pin_hash, e.is_active,
              s.name AS shop_name, s.logo_url AS shop_logo
       FROM family_employees e
       JOIN shops s ON s.id = e.shop_id
       WHERE e.mobile_number = $1 AND e.is_active = TRUE`,
      [cleanMobile]
    );

    const validMatches = (empRes.rows || []).filter((row) => verifyPin(pin, row.pin_hash));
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
      `SELECT id, att_date, check_in, check_out, status
       FROM family_attendance
       WHERE employee_id = $1 AND shop_id = $2
       ORDER BY att_date DESC
       LIMIT 30`,
      [req.familyEmployeeId, req.familyShopId]
    );

    const leaveRes = await query(
      `SELECT id, leave_type, from_date, to_date, reason, status, hr_remarks, created_at
       FROM family_leaves
       WHERE employee_id = $1 AND shop_id = $2
       ORDER BY created_at DESC`,
      [req.familyEmployeeId, req.familyShopId]
    );

    const gateRes = await query(
      `SELECT id, purpose, out_time, expected_return_time, reason, status, hr_remarks, created_at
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
    await ensureFamilyTables();
    const resRow = await query(
      `INSERT INTO family_attendance (shop_id, employee_id, att_date, check_in, status)
       VALUES ($1, $2, CURRENT_DATE, NOW(), 'Present')
       ON CONFLICT (employee_id, att_date)
       DO UPDATE SET check_in = COALESCE(family_attendance.check_in, NOW())
       RETURNING *`,
      [req.familyShopId, req.familyEmployeeId]
    );
    res.json({ success: true, record: resRow.rows[0] });
  } catch (err) {
    console.error('[checkInFamilyAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Check-in failed', error: err.message });
  }
};

export const checkOutFamilyAttendance = async (req, res) => {
  try {
    await ensureFamilyTables();
    const resRow = await query(
      `UPDATE family_attendance
       SET check_out = NOW()
       WHERE employee_id = $1 AND shop_id = $2 AND att_date = CURRENT_DATE
       RETURNING *`,
      [req.familyEmployeeId, req.familyShopId]
    );
    if (resRow.rowCount === 0) {
      return res.status(400).json({ success: false, message: 'Please check in first today.' });
    }
    res.json({ success: true, record: resRow.rows[0] });
  } catch (err) {
    console.error('[checkOutFamilyAttendance Error]:', err);
    res.status(500).json({ success: false, message: 'Check-out failed', error: err.message });
  }
};

export const createFamilyLeave = async (req, res) => {
  try {
    await ensureFamilyTables();
    const { leave_type, from_date, to_date, reason = '' } = req.body || {};
    if (!leave_type || !from_date || !to_date) {
      return res.status(400).json({ success: false, message: 'Leave type, from date, and to date are required.' });
    }
    const insertRes = await query(
      `INSERT INTO family_leaves (shop_id, employee_id, leave_type, from_date, to_date, reason)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [req.familyShopId, req.familyEmployeeId, String(leave_type).trim(), from_date, to_date, String(reason || '').trim()]
    );
    res.status(201).json({ success: true, leave: insertRes.rows[0] });
  } catch (err) {
    console.error('[createFamilyLeave Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit leave', error: err.message });
  }
};

export const createFamilyGatepass = async (req, res) => {
  try {
    await ensureFamilyTables();
    const { purpose, out_time, expected_return_time, reason = '' } = req.body || {};
    if (!purpose || !out_time || !expected_return_time) {
      return res.status(400).json({ success: false, message: 'Purpose, out time, and expected return time are required.' });
    }
    const insertRes = await query(
      `INSERT INTO family_gatepasses (shop_id, employee_id, purpose, out_time, expected_return_time, reason)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        req.familyShopId,
        req.familyEmployeeId,
        String(purpose).trim(),
        String(out_time).trim(),
        String(expected_return_time).trim(),
        String(reason || '').trim(),
      ]
    );
    res.status(201).json({ success: true, gatepass: insertRes.rows[0] });
  } catch (err) {
    console.error('[createFamilyGatepass Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit gatepass', error: err.message });
  }
};

// Shop Owner / HR Staff Directory Management
export const listShopFamilyEmployees = async (req, res) => {
  try {
    await ensureFamilyTables();
    const famRes = await query(
      `SELECT id, full_name, mobile_number, designation, is_active, created_at
       FROM family_employees
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [req.shopId]
    );
    const usersRes = await query(
      `SELECT id, full_name, user_id, phone, role, hr_level, designation
       FROM users
       WHERE shop_id = $1 AND is_active = TRUE
       ORDER BY full_name ASC`,
      [req.shopId]
    );

    const famList = famRes.rows || [];
    const unified = famList.map((f) => {
      const matchedUser = (usersRes.rows || []).find(
        (u) =>
          (u.phone && f.mobile_number && u.phone.trim() === f.mobile_number.trim()) ||
          String(u.full_name || '').trim().toLowerCase() === String(f.full_name || '').trim().toLowerCase()
      );
      return {
        id: f.id,
        full_name: f.full_name,
        mobile_number: f.mobile_number,
        designation: f.designation || matchedUser?.designation || matchedUser?.role || 'Staff',
        hr_level: matchedUser?.hr_level || 'NONE',
        web_user_id: matchedUser?.user_id || null,
        has_family_pin: true,
        is_active: f.is_active,
      };
    });

    (usersRes.rows || []).forEach((u) => {
      const already = unified.some(
        (x) =>
          (x.web_user_id && x.web_user_id === u.user_id) ||
          String(x.full_name || '').trim().toLowerCase() === String(u.full_name || '').trim().toLowerCase()
      );
      if (!already) {
        unified.push({
          id: `usr-${u.id}`,
          full_name: u.full_name,
          mobile_number: u.phone || '',
          designation: u.designation || u.role || 'Staff',
          hr_level: u.hr_level || 'NONE',
          web_user_id: u.user_id,
          has_family_pin: false,
          is_active: true,
        });
      }
    });

    res.json({ success: true, employees: unified });
  } catch (err) {
    console.error('[listShopFamilyEmployees Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load staff directory', error: err.message });
  }
};

export const upsertShopFamilyEmployee = async (req, res) => {
  try {
    await ensureFamilyTables();
    const { full_name, mobile_number, designation = 'Staff', pin } = req.body || {};
    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!mobile_number || !String(mobile_number).trim()) {
      return res.status(400).json({ success: false, message: 'Mobile number is compulsory.' });
    }
    if (!pin || String(pin).length < 4) {
      return res.status(400).json({ success: false, message: 'PIN / Password must be at least 4 characters.' });
    }

    const pinHash = hashPin(pin);
    const resRow = await query(
      `INSERT INTO family_employees (shop_id, full_name, mobile_number, designation, pin_hash)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (shop_id, mobile_number)
       DO UPDATE SET full_name = EXCLUDED.full_name, designation = EXCLUDED.designation, pin_hash = EXCLUDED.pin_hash, is_active = TRUE
       RETURNING id, full_name, mobile_number, designation, is_active, created_at`,
      [req.shopId, String(full_name).trim(), String(mobile_number).trim(), String(designation || 'Staff').trim(), pinHash]
    );
    res.status(201).json({ success: true, employee: resRow.rows[0] });
  } catch (err) {
    console.error('[upsertShopFamilyEmployee Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save employee credentials', error: err.message });
  }
};

export const getShopFamilyHrOverview = async (req, res) => {
  try {
    await ensureFamilyTables();
    const shopId = req.shopId;

    const leavesRes = await query(
      `SELECT l.id, l.employee_id, l.leave_type, l.from_date, l.to_date, l.reason, l.status, l.hr_remarks, l.created_at,
              e.full_name, e.mobile_number, e.designation
       FROM family_leaves l
       JOIN family_employees e ON e.id = l.employee_id
       WHERE l.shop_id = $1
       ORDER BY l.created_at DESC`,
      [shopId]
    );

    const gateRes = await query(
      `SELECT g.id, g.employee_id, g.purpose, g.out_time, g.expected_return_time, g.reason, g.status, g.hr_remarks, g.created_at,
              e.full_name, e.mobile_number, e.designation
       FROM family_gatepasses g
       JOIN family_employees e ON e.id = g.employee_id
       WHERE g.shop_id = $1
       ORDER BY g.created_at DESC`,
      [shopId]
    );

    const attRes = await query(
      `SELECT a.id, a.employee_id, a.att_date, a.check_in, a.check_out, a.status,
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
    console.error('[getShopFamilyHrOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load HR overview', error: err.message });
  }
};

export const updateShopFamilyLeaveStatus = async (req, res) => {
  try {
    await ensureFamilyTables();
    const { id } = req.params;
    const { status, hr_remarks = '' } = req.body || {};
    const updated = await query(
      `UPDATE family_leaves
       SET status = $1, hr_remarks = $2
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(status || 'Pending').trim(), String(hr_remarks || '').trim(), Number(id), req.shopId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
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
    const { id } = req.params;
    const { status, hr_remarks = '' } = req.body || {};
    const updated = await query(
      `UPDATE family_gatepasses
       SET status = $1, hr_remarks = $2
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(status || 'Pending').trim(), String(hr_remarks || '').trim(), Number(id), req.shopId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Gatepass not found' });
    }
    res.json({ success: true, gatepass: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopFamilyGatepassStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update gatepass', error: err.message });
  }
};

export const updateShopFamilyAttendanceStatus = async (req, res) => {
  try {
    await ensureFamilyTables();
    const { id } = req.params;
    const { status = 'Present' } = req.body || {};
    const updated = await query(
      `UPDATE family_attendance
       SET status = $1
       WHERE id = $2 AND shop_id = $3
       RETURNING *`,
      [String(status).trim(), Number(id), req.shopId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }
    res.json({ success: true, record: updated.rows[0] });
  } catch (err) {
    console.error('[updateShopFamilyAttendanceStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update attendance', error: err.message });
  }
};

export const getShopFamilyAttendanceRegister = async (req, res) => {
  try {
    await ensureFamilyTables();
    const shopId = req.shopId;
    const now = new Date();
    const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const defaultTo = now.toISOString().slice(0, 10);

    const from = String(req.query.from || defaultFrom).slice(0, 10);
    const to = String(req.query.to || defaultTo).slice(0, 10);
    const staffId = req.query.staffId ? Number(req.query.staffId) : null;
    const statusFilter = req.query.status ? String(req.query.status).trim() : null;

    if (from > to) {
      return res.status(400).json({ success: false, message: 'From Date cannot be after To Date.' });
    }

    const empRes = await query(
      `SELECT id, full_name, mobile_number, designation
       FROM family_employees
       WHERE shop_id = $1 AND is_active = TRUE
       ORDER BY full_name ASC`,
      [shopId]
    );
    const usersRes = await query(
      `SELECT id, full_name, user_id, phone, role, designation
       FROM users
       WHERE shop_id = $1 AND is_active = TRUE
       ORDER BY full_name ASC`,
      [shopId]
    );

    let sql = `
      SELECT a.id, a.employee_id, a.att_date, a.check_in, a.check_out, a.status,
             e.full_name, e.mobile_number, e.designation
      FROM family_attendance a
      JOIN family_employees e ON e.id = a.employee_id
      WHERE a.shop_id = $1 AND a.att_date >= $2::date AND a.att_date <= $3::date
    `;
    const params = [shopId, from, to];
    let idx = 4;

    if (staffId) {
      sql += ` AND a.employee_id = $${idx++}`;
      params.push(staffId);
    }
    if (statusFilter && statusFilter !== 'ALL') {
      sql += ` AND a.status = $${idx++}`;
      params.push(statusFilter);
    }
    sql += ` ORDER BY a.att_date ASC, e.full_name ASC`;

    const logsRes = await query(sql, params);
    const logs = logsRes.rows || [];

    const summaryMap = {};
    (empRes.rows || []).forEach((emp) => {
      if (staffId && emp.id !== staffId) return;
      summaryMap[emp.id] = {
        employee_id: emp.id,
        full_name: emp.full_name,
        mobile_number: emp.mobile_number,
        designation: emp.designation,
        present: 0,
        late: 0,
        halfDay: 0,
        absent: 0,
        leave: 0,
        totalHours: 0,
        payableDays: 0,
        byDate: {},
      };
    });

    if (!staffId) {
      (usersRes.rows || []).forEach((u) => {
        const already = Object.values(summaryMap).some(
          (s) =>
            (u.phone && s.mobile_number && u.phone.trim() === s.mobile_number.trim()) ||
            String(s.full_name || '').trim().toLowerCase() === String(u.full_name || '').trim().toLowerCase()
        );
        if (!already) {
          summaryMap[`usr-${u.id}`] = {
            employee_id: `usr-${u.id}`,
            full_name: u.full_name,
            mobile_number: u.phone || '—',
            designation: u.designation || u.role || 'Staff',
            present: 0,
            late: 0,
            halfDay: 0,
            absent: 0,
            leave: 0,
            totalHours: 0,
            payableDays: 0,
            byDate: {},
          };
        }
      });
    }

    logs.forEach((row) => {
      const s = summaryMap[row.employee_id];
      if (!s) return;
      const dStr = new Date(row.att_date).toISOString().slice(0, 10);
      s.byDate[dStr] = {
        status: row.status,
        check_in: row.check_in,
        check_out: row.check_out,
      };
      if (row.status === 'Present') {
        s.present += 1;
        s.payableDays += 1;
      } else if (row.status === 'Late') {
        s.late += 1;
        s.payableDays += 1;
      } else if (row.status === 'Half Day') {
        s.halfDay += 1;
        s.payableDays += 0.5;
      } else if (row.status === 'Leave') {
        s.leave += 1;
        s.payableDays += 1;
      } else if (row.status === 'Absent') {
        s.absent += 1;
      }

      if (row.check_in && row.check_out) {
        const hrs = Math.max(0, (new Date(row.check_out) - new Date(row.check_in)) / 3600000);
        s.totalHours = Number((s.totalHours + hrs).toFixed(1));
      }
    });

    res.json({
      success: true,
      from,
      to,
      logs,
      summary: Object.values(summaryMap),
    });
  } catch (err) {
    console.error('[getShopFamilyAttendanceRegister Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load attendance register', error: err.message });
  }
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
      status VARCHAR(20) DEFAULT 'pending',
      payment_method VARCHAR(40) DEFAULT 'BANK_TRANSFER',
      paid_at TIMESTAMP,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, employee_key, period)
    )
  `);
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
  payrollTablesEnsured = true;
};

export const getShopHrPayroll = async (req, res) => {
  try {
    await ensureFamilyTables();
    await ensurePayrollTables();
    const shopId = req.shopId;
    const period = String(req.query.period || new Date().toISOString().slice(0, 7));

    const famRes = await query(
      `SELECT id, full_name, mobile_number, designation FROM family_employees WHERE shop_id = $1 AND is_active = TRUE`,
      [shopId]
    );
    const usersRes = await query(
      `SELECT id, full_name, user_id, phone, role, designation FROM users WHERE shop_id = $1 AND is_active = TRUE`,
      [shopId]
    );
    const payRes = await query(
      `SELECT * FROM hr_payroll WHERE shop_id = $1 AND period = $2`,
      [shopId, period]
    );

    const payByKey = {};
    (payRes.rows || []).forEach((p) => {
      payByKey[p.employee_key] = p;
    });

    const roster = [];
    (famRes.rows || []).forEach((f) => {
      roster.push({
        employee_key: `fam-${f.id}`,
        employee_name: f.full_name,
        designation: f.designation || 'Staff',
      });
    });
    (usersRes.rows || []).forEach((u) => {
      const exists = roster.some(
        (r) => String(r.employee_name).trim().toLowerCase() === String(u.full_name || '').trim().toLowerCase()
      );
      if (!exists) {
        roster.push({
          employee_key: `usr-${u.id}`,
          employee_name: u.full_name,
          designation: u.designation || u.role || 'Staff',
        });
      }
    });

    const rows = roster.map((r) => {
      const saved = payByKey[r.employee_key];
      return {
        id: saved?.id || null,
        employee_key: r.employee_key,
        employee_name: r.employee_name,
        designation: saved?.designation || r.designation,
        period,
        base_pay: Number(saved?.base_pay || 0),
        commission: Number(saved?.commission || 0),
        deductions: Number(saved?.deductions || 0),
        net_payable: Number(saved?.net_payable || 0),
        status: saved?.status || 'pending',
        payment_method: saved?.payment_method || 'BANK_TRANSFER',
        paid_at: saved?.paid_at || null,
      };
    });

    res.json({ success: true, period, payroll: rows });
  } catch (err) {
    console.error('[getShopHrPayroll Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load payroll', error: err.message });
  }
};

export const upsertShopHrPayroll = async (req, res) => {
  try {
    await ensurePayrollTables();
    const shopId = req.shopId;
    const {
      employee_key,
      employee_name,
      designation = 'Staff',
      period = new Date().toISOString().slice(0, 7),
      base_pay = 0,
      commission = 0,
      deductions = 0,
      status = 'pending',
      payment_method = 'BANK_TRANSFER',
    } = req.body || {};

    if (!employee_key || !employee_name) {
      return res.status(400).json({ success: false, message: 'Employee key and name are required.' });
    }

    const base = Number(base_pay) || 0;
    const comm = Number(commission) || 0;
    const ded = Number(deductions) || 0;
    const net = Math.max(0, base + comm - ded);
    const isPaid = status === 'paid';

    const savedRes = await query(
      `INSERT INTO hr_payroll (
         shop_id, employee_key, employee_name, designation, period,
         base_pay, commission, deductions, net_payable, status, payment_method, paid_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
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
         updated_at = NOW()
       RETURNING *`,
      [
        shopId,
        String(employee_key),
        String(employee_name),
        String(designation),
        String(period),
        base,
        comm,
        ded,
        net,
        isPaid ? 'paid' : 'pending',
        String(payment_method),
        isPaid ? new Date() : null,
      ]
    );

    const payrollRow = savedRes.rows[0];
    const sourceRef = `hr_payroll_${payrollRow.id}`;

    if (isPaid) {
      const existingExp = await query(
        `SELECT id FROM accounting_expenses WHERE shop_id = $1 AND source_ref = $2`,
        [shopId, sourceRef]
      );
      if (existingExp.rowCount > 0) {
        await query(
          `UPDATE accounting_expenses SET amount = $1, payment_method = $2, title = $3 WHERE id = $4`,
          [net, String(payment_method), `Salary: ${employee_name} (${period})`, existingExp.rows[0].id]
        );
      } else {
        await query(
          `INSERT INTO accounting_expenses (shop_id, expense_type, title, amount, period, payment_method, status, source_ref)
           VALUES ($1, 'Salary Expense', $2, $3, $4, $5, 'paid', $6)`,
          [shopId, `Salary: ${employee_name} (${period})`, net, String(period), String(payment_method), sourceRef]
        );
      }
    } else {
      await query(
        `DELETE FROM accounting_expenses WHERE shop_id = $1 AND source_ref = $2`,
        [shopId, sourceRef]
      );
    }

    res.json({ success: true, payroll: payrollRow });
  } catch (err) {
    console.error('[upsertShopHrPayroll Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save payroll', error: err.message });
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
