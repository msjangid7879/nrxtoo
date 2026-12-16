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
    const rowsRes = await query(
      `SELECT id, full_name, mobile_number, designation, is_active, created_at
       FROM family_employees
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [req.shopId]
    );
    res.json({ success: true, employees: rowsRes.rows || [] });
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
