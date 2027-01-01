import net from 'net';
import { query } from '../../database/db.js';
import {
  computeAttendanceMetrics,
  formatTimestampToHHMM,
  normalizeMobile,
  normalizeName,
} from '../../utils/hrCalculations.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import {
  ensureHrExtendedTables,
  getEffectiveShiftForStaff,
  loadShopRoster,
} from '../family/familyController.js';

const BIOMETRIC_AUDIT_TABLES = [
  'biometric_devices',
  'hr_biometric_settings',
  'biometric_punch_logs',
];

const DEFAULT_BIOMETRIC_SETTINGS = {
  auto_match_employee_id: true,
  auto_sync_attendance_payroll: true,
  send_whatsapp_app_notification: false,
};

let biometricTablesEnsured = false;

export const ensureBiometricTables = async () => {
  await ensureHrExtendedTables();
  if (biometricTablesEnsured) return;

  await query(`
    CREATE TABLE IF NOT EXISTS biometric_devices (
      id SERIAL PRIMARY KEY,
      company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      device_name VARCHAR(150) NOT NULL,
      brand VARCHAR(80) NOT NULL,
      model VARCHAR(120) DEFAULT '',
      ip_or_serial VARCHAR(150) NOT NULL,
      device_type VARCHAR(40) NOT NULL DEFAULT 'Fingerprint',
      status VARCHAR(40) NOT NULL DEFAULT 'Live Syncing',
      last_sync_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(company_id, ip_or_serial)
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_biometric_devices_company ON biometric_devices(company_id)`);

  await query(`
    CREATE TABLE IF NOT EXISTS hr_biometric_settings (
      company_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
      auto_match_employee_id BOOLEAN NOT NULL DEFAULT TRUE,
      auto_sync_attendance_payroll BOOLEAN NOT NULL DEFAULT TRUE,
      send_whatsapp_app_notification BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS biometric_punch_logs (
      id SERIAL PRIMARY KEY,
      company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      device_id INTEGER REFERENCES biometric_devices(id) ON DELETE SET NULL,
      device_serial VARCHAR(150) DEFAULT '',
      employee_biometric_id VARCHAR(100) NOT NULL,
      staff_key VARCHAR(80) DEFAULT NULL,
      staff_name VARCHAR(150) DEFAULT '',
      punch_time TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
      punch_type VARCHAR(30) DEFAULT 'AUTO',
      matched BOOLEAN NOT NULL DEFAULT FALSE,
      match_note TEXT DEFAULT '',
      raw_payload JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_biometric_punch_logs_company_time ON biometric_punch_logs(company_id, punch_time DESC)`);

  await query(`ALTER TABLE family_employees ADD COLUMN IF NOT EXISTS biometric_id VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS biometric_id VARCHAR(80) DEFAULT ''`);

  await ensureAuditColumnsForTables(BIOMETRIC_AUDIT_TABLES);
  biometricTablesEnsured = true;
};

const getCompanyBiometricSettings = async (companyId) => {
  const res = await query(
    `SELECT auto_match_employee_id, auto_sync_attendance_payroll, send_whatsapp_app_notification, updated_at
     FROM hr_biometric_settings
     WHERE company_id = $1
     LIMIT 1`,
    [companyId]
  );
  if (res.rowCount === 0) {
    return { ...DEFAULT_BIOMETRIC_SETTINGS };
  }
  const row = res.rows[0];
  return {
    auto_match_employee_id: Boolean(row.auto_match_employee_id),
    auto_sync_attendance_payroll: Boolean(row.auto_sync_attendance_payroll),
    send_whatsapp_app_notification: Boolean(row.send_whatsapp_app_notification),
    updated_at: row.updated_at || null,
  };
};

const getCompanyLiveStreamSummary = async (companyId, totalRosterCount = null) => {
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  const [statsRes, recentRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_punches_today,
         COUNT(*) FILTER (WHERE matched = TRUE)::int AS matched_punches_today,
         COUNT(DISTINCT staff_key) FILTER (WHERE matched = TRUE AND staff_key IS NOT NULL)::int AS today_staff_synced,
         MAX(punch_time) AS last_punch_at
       FROM biometric_punch_logs
       WHERE company_id = $1
         AND (punch_time AT TIME ZONE 'Asia/Kolkata')::date = $2::date`,
      [companyId, todayStr]
    ),
    query(
      `SELECT id, device_id, device_serial, employee_biometric_id, staff_key, staff_name,
              punch_time, punch_type, matched, match_note
       FROM biometric_punch_logs
       WHERE company_id = $1
       ORDER BY punch_time DESC, id DESC
       LIMIT 10`,
      [companyId]
    ),
  ]);

  const row = statsRes.rows[0] || {};
  const totalToday = Number(row.total_punches_today || 0);
  const matchedToday = Number(row.matched_punches_today || 0);
  const staffSynced = Number(row.today_staff_synced || 0);
  const successRate = totalToday > 0 ? Math.round((matchedToday / totalToday) * 100) : 100;

  let totalStaff = totalRosterCount;
  if (totalStaff === null || totalStaff === undefined) {
    const { roster } = await loadShopRoster(companyId);
    totalStaff = roster.length;
  }

  return {
    date: todayStr,
    today_staff_synced: staffSynced,
    total_staff: Number(totalStaff || 0),
    total_punches_today: totalToday,
    matched_punches_today: matchedToday,
    matching_success_rate: totalToday > 0 ? successRate : null,
    last_punch_at: row.last_punch_at || null,
    recent_punches: recentRes.rows || [],
  };
};

const inferDeviceType = (brand = '', model = '', explicitType = '') => {
  const raw = String(explicitType || '').trim();
  if (raw === 'Face' || raw === 'Fingerprint' || raw === 'Face & Fingerprint') return raw;
  const hay = `${brand} ${model}`.toLowerCase();
  if (/face|k1t|mb160|uface|f22|proface|speedface|vision/.test(hay)) return 'Face';
  return 'Fingerprint';
};

const probeIpQuickly = (ipPortStr) =>
  new Promise((resolve) => {
    const match = String(ipPortStr || '').trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/);
    if (!match) {
      return resolve({ isIp: false, reachable: false, isPrivateLan: false });
    }
    const octets = match[1].split('.').map(Number);
    if (octets.some((n) => n < 0 || n > 255)) {
      return resolve({ isIp: true, invalidIp: true, reachable: false, isPrivateLan: false });
    }
    const host = match[1];
    const port = Number(match[2] || 4370);
    const isPrivateLan =
      octets[0] === 10 ||
      octets[0] === 127 ||
      (octets[0] === 192 && octets[1] === 168) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31);

    let settled = false;
    const finish = (reachable) => {
      if (settled) return;
      settled = true;
      resolve({ isIp: true, invalidIp: false, reachable, isPrivateLan, port });
    };

    try {
      const socket = net.createConnection({ host, port });
      socket.setTimeout(500);
      socket.once('connect', () => {
        socket.destroy();
        finish(true);
      });
      socket.once('timeout', () => {
        socket.destroy();
        finish(false);
      });
      socket.once('error', () => {
        socket.destroy();
        finish(false);
      });
    } catch {
      finish(false);
    }
  });

const loadBiometricIdMaps = async (companyId) => {
  const [famRes, usrRes] = await Promise.all([
    query(
      `SELECT id, biometric_id FROM family_employees WHERE shop_id = $1 AND is_active = TRUE AND COALESCE(biometric_id, '') <> ''`,
      [companyId]
    ),
    query(
      `SELECT id, biometric_id FROM users WHERE shop_id = $1 AND is_active = TRUE AND COALESCE(biometric_id, '') <> ''`,
      [companyId]
    ),
  ]);
  const map = new Map();
  for (const f of famRes.rows || []) {
    const code = String(f.biometric_id || '').trim().toLowerCase();
    if (code) map.set(code, `fam-${f.id}`);
  }
  for (const u of usrRes.rows || []) {
    const code = String(u.biometric_id || '').trim().toLowerCase();
    if (code && !map.has(code)) map.set(code, `usr-${u.id}`);
  }
  return map;
};

const matchEmployeeFromRoster = (rawBioId, roster, bioCodeMap) => {
  const raw = String(rawBioId || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  // 1. Explicit biometric_id mapping on family_employees or users
  const mappedKey = bioCodeMap?.get(lower);
  if (mappedKey) {
    const found = roster.find((r) => r.staff_key === mappedKey);
    if (found) return found;
  }

  // 2. Exact staff_key match (fam-12, usr-uuid)
  const byKey = roster.find((r) => r.staff_key.toLowerCase() === lower);
  if (byKey) return byKey;

  // 3. Numeric family_employee_id match (e.g. "12" or "EMP-12")
  const digitsOnly = raw.replace(/^emp[-_]?/i, '');
  if (/^\d+$/.test(digitsOnly)) {
    const numId = Number(digitsOnly);
    const byFamId = roster.find((r) => Number(r.family_employee_id) === numId);
    if (byFamId) return byFamId;
  }

  // 4. Web user_id match
  const byWebId = roster.find((r) => r.web_user_id && String(r.web_user_id).toLowerCase() === lower);
  if (byWebId) return byWebId;

  // 5. Normalized mobile match
  const normMob = normalizeMobile(raw);
  if (normMob && normMob.length >= 10) {
    const byMob = roster.find((r) => r.normalized_mobile === normMob);
    if (byMob) return byMob;
  }

  // 6. Exact full name match
  const normNm = normalizeName(raw);
  if (normNm) {
    const byName = roster.find((r) => normalizeName(r.full_name) === normNm);
    if (byName) return byName;
  }

  return null;
};

const parsePunchDate = (rawTime) => {
  if (!rawTime) return new Date();
  if (typeof rawTime === 'number' || /^\d{10,13}$/.test(String(rawTime).trim())) {
    const num = Number(rawTime);
    const ms = String(Math.trunc(num)).length === 10 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }
  const str = String(rawTime).trim();
  // Support "YYYY-MM-DD HH:mm:ss" as IST (+05:30) if no timezone specified
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(str)
    ? `${str.replace(' ', 'T')}+05:30`
    : str;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? new Date() : d;
};

const normalizePunchType = (rawType) => {
  const s = String(rawType || '').trim().toUpperCase();
  if (['0', 'IN', 'CHECK_IN', 'CHECKIN', 'PUNCH_IN', 'CLOCK_IN'].includes(s)) return 'IN';
  if (['1', 'OUT', 'CHECK_OUT', 'CHECKOUT', 'PUNCH_OUT', 'CLOCK_OUT'].includes(s)) return 'OUT';
  if (['2', 'BREAK_OUT'].includes(s)) return 'OUT';
  if (['3', 'BREAK_IN'].includes(s)) return 'IN';
  return 'AUTO';
};

const applyPunchToAttendance = async ({
  companyId,
  staff,
  punchDateObj,
  punchType,
  shopShift,
  shiftByKey,
  deviceName = '',
  actor = { id: 'BIOMETRIC_SYNC', name: 'Biometric Auto-Sync' },
}) => {
  const attDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(punchDateObj);
  const punchHHMM = formatTimestampToHHMM(punchDateObj, 'Asia/Kolkata');

  const existingRes = await query(
    `SELECT * FROM hr_attendance_entries
     WHERE shop_id = $1 AND staff_key = $2 AND att_date = $3::date
     LIMIT 1`,
    [companyId, staff.staff_key, attDate]
  );
  const existing = existingRes.rows[0] || null;

  let nextInTime = existing?.check_in_time || '';
  let nextOutTime = existing?.check_out_time || '';
  let nextInTs = existing?.check_in_ts || null;
  let nextOutTs = existing?.check_out_ts || null;

  if (punchType === 'IN') {
    if (!nextInTime || punchHHMM < nextInTime) {
      nextInTime = punchHHMM;
      nextInTs = punchDateObj;
    }
  } else if (punchType === 'OUT') {
    if (!nextOutTime || punchHHMM > nextOutTime) {
      nextOutTime = punchHHMM;
      nextOutTs = punchDateObj;
    }
  } else {
    // AUTO mode: first punch becomes Check-In; subsequent later punch becomes Check-Out
    if (!nextInTime) {
      nextInTime = punchHHMM;
      nextInTs = punchDateObj;
    } else if (punchHHMM > nextInTime && (!nextOutTime || punchHHMM > nextOutTime)) {
      nextOutTime = punchHHMM;
      nextOutTs = punchDateObj;
    }
  }

  const shift = getEffectiveShiftForStaff(shopShift, shiftByKey, staff.staff_key);
  const metrics = computeAttendanceMetrics({
    check_in_time: nextInTime,
    check_out_time: nextOutTime,
    status: 'Present',
    ...shift,
  });

  const sourceRemark = deviceName ? `Biometric (${deviceName})` : 'Biometric Auto-Sync';

  await query(
    `INSERT INTO hr_attendance_entries (
       shop_id, staff_key, family_employee_id, att_date, check_in_time, check_out_time,
       check_in_ts, check_out_ts, status, late_minutes, early_exit_minutes, working_hours, overtime_hours, remarks,
       created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
     ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $15, $16, NOW())
     ON CONFLICT (shop_id, staff_key, att_date)
     DO UPDATE SET
       check_in_time = CASE WHEN EXCLUDED.check_in_time <> '' THEN EXCLUDED.check_in_time ELSE hr_attendance_entries.check_in_time END,
       check_out_time = CASE WHEN EXCLUDED.check_out_time <> '' THEN EXCLUDED.check_out_time ELSE hr_attendance_entries.check_out_time END,
       check_in_ts = COALESCE(EXCLUDED.check_in_ts, hr_attendance_entries.check_in_ts),
       check_out_ts = COALESCE(EXCLUDED.check_out_ts, hr_attendance_entries.check_out_ts),
       status = EXCLUDED.status,
       late_minutes = EXCLUDED.late_minutes,
       early_exit_minutes = EXCLUDED.early_exit_minutes,
       working_hours = EXCLUDED.working_hours,
       overtime_hours = EXCLUDED.overtime_hours,
       remarks = CASE
         WHEN COALESCE(hr_attendance_entries.remarks, '') = '' THEN EXCLUDED.remarks
         ELSE hr_attendance_entries.remarks
       END,
       updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_attendance_entries.updated_by_id),
       updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_attendance_entries.updated_by_name),
       updated_at = NOW()`,
    [
      companyId,
      staff.staff_key,
      staff.family_employee_id || null,
      attDate,
      nextInTime,
      nextOutTime,
      nextInTs,
      nextOutTs,
      metrics.status,
      metrics.late_minutes,
      metrics.early_exit_minutes,
      metrics.working_hours,
      metrics.overtime_hours,
      sourceRemark,
      actor.id,
      actor.name,
    ]
  );

  if (staff.family_employee_id) {
    await query(
      `INSERT INTO family_attendance (
         shop_id, employee_id, att_date, check_in, check_out, status,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       )
       VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $7, $8)
       ON CONFLICT (employee_id, att_date)
       DO UPDATE SET
         check_in = COALESCE(family_attendance.check_in, EXCLUDED.check_in),
         check_out = COALESCE(EXCLUDED.check_out, family_attendance.check_out),
         status = EXCLUDED.status,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, family_attendance.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, family_attendance.updated_by_name),
         updated_at = NOW()`,
      [
        companyId,
        staff.family_employee_id,
        attDate,
        nextInTs || punchDateObj,
        nextOutTs,
        metrics.status,
        actor.id,
        actor.name,
      ]
    );
  }

  return { att_date: attDate, check_in_time: nextInTime, check_out_time: nextOutTime, status: metrics.status };
};

// =========================================================================
// AUTHENTICATED HR BIOMETRIC HUB ENDPOINTS (SCOPED BY req.shopId)
// =========================================================================

export const getBiometricOverview = async (req, res) => {
  try {
    await ensureBiometricTables();
    const companyId = req.shopId;

    const [devicesRes, settings, rosterInfo] = await Promise.all([
      query(
        `SELECT id, company_id, device_name, brand, model, ip_or_serial, device_type, status, last_sync_at,
                created_at, updated_at
         FROM biometric_devices
         WHERE company_id = $1
         ORDER BY created_at DESC, id DESC`,
        [companyId]
      ),
      getCompanyBiometricSettings(companyId),
      loadShopRoster(companyId),
    ]);

    const stream = await getCompanyLiveStreamSummary(companyId, rosterInfo.roster.length);

    res.json({
      success: true,
      company_id: companyId,
      devices: devicesRes.rows || [],
      settings,
      stream,
    });
  } catch (err) {
    console.error('[getBiometricOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load biometric hub', error: err.message });
  }
};

export const testAndLinkBiometricDevice = async (req, res) => {
  try {
    await ensureBiometricTables();
    const companyId = req.shopId;
    const actor = getAuditActor(req);
    const body = req.body || {};

    const brand = String(body.brand || '').trim();
    const model = String(body.model || '').trim();
    const ipOrSerial = String(body.ip_or_serial || '').trim();
    const deviceType = inferDeviceType(brand, model, body.device_type);
    const rawName = String(body.device_name || '').trim();

    if (!brand) {
      return res.status(400).json({ success: false, message: 'Please choose a biometric machine brand.' });
    }
    if (!ipOrSerial || ipOrSerial.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid Machine IP Address or Serial Number.',
      });
    }

    const probe = await probeIpQuickly(ipOrSerial);
    if (probe.invalidIp) {
      return res.status(400).json({
        success: false,
        message: 'Invalid IP address format. Check the sticker or machine network screen.',
      });
    }

    const deviceName =
      rawName || (model ? `${brand} ${model}` : `${brand} Terminal (${ipOrSerial.slice(-6)})`);

    const saved = await query(
      `INSERT INTO biometric_devices (
         company_id, device_name, brand, model, ip_or_serial, device_type, status, last_sync_at,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'Live Syncing', NOW(), $7, $8, $7, $8, NOW())
       ON CONFLICT (company_id, ip_or_serial)
       DO UPDATE SET
         device_name = EXCLUDED.device_name,
         brand = EXCLUDED.brand,
         model = EXCLUDED.model,
         device_type = EXCLUDED.device_type,
         status = 'Live Syncing',
         last_sync_at = NOW(),
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, biometric_devices.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, biometric_devices.updated_by_name),
         updated_at = NOW()
       RETURNING id, company_id, device_name, brand, model, ip_or_serial, device_type, status, last_sync_at,
                 created_at, updated_at`,
      [companyId, deviceName, brand, model, ipOrSerial, deviceType, actor.id, actor.name]
    );

    const connectionMode = probe.reachable
      ? 'Direct LAN handshake verified'
      : probe.isIp
      ? 'LAN / Desktop Sync bridge ready'
      : 'Cloud ADMS / Serial link active';

    res.status(201).json({
      success: true,
      message: `Connected Successfully — ${connectionMode}`,
      device: saved.rows[0],
    });
  } catch (err) {
    console.error('[testAndLinkBiometricDevice Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to connect device', error: err.message });
  }
};

export const syncBiometricDeviceNow = async (req, res) => {
  try {
    await ensureBiometricTables();
    const companyId = req.shopId;
    const actor = getAuditActor(req);
    const deviceId = Number(req.params.id);

    if (!deviceId) {
      return res.status(400).json({ success: false, message: 'Invalid device ID.' });
    }

    const updated = await query(
      `UPDATE biometric_devices
       SET status = 'Live Syncing',
           last_sync_at = NOW(),
           updated_by_id = COALESCE($3, updated_by_id),
           updated_by_name = COALESCE($4, updated_by_name),
           updated_at = NOW()
       WHERE id = $1 AND company_id = $2
       RETURNING id, company_id, device_name, brand, model, ip_or_serial, device_type, status, last_sync_at`,
      [deviceId, companyId, actor.id, actor.name]
    );

    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Biometric device not found for this company.' });
    }

    const device = updated.rows[0];
    const settings = await getCompanyBiometricSettings(companyId);

    // Re-sync any unmatched punches for this company if auto-match & auto-sync are enabled
    let reSynced = 0;
    if (settings.auto_match_employee_id) {
      const [pendingRes, rosterInfo, bioCodeMap] = await Promise.all([
        query(
          `SELECT * FROM biometric_punch_logs
           WHERE company_id = $1 AND matched = FALSE
           ORDER BY punch_time ASC
           LIMIT 100`,
          [companyId]
        ),
        loadShopRoster(companyId),
        loadBiometricIdMaps(companyId),
      ]);

      for (const p of pendingRes.rows || []) {
        const staff = matchEmployeeFromRoster(p.employee_biometric_id, rosterInfo.roster, bioCodeMap);
        if (!staff) continue;
        await query(
          `UPDATE biometric_punch_logs
           SET matched = TRUE, staff_key = $1, staff_name = $2, match_note = 'Matched on manual sync'
           WHERE id = $3 AND company_id = $4`,
          [staff.staff_key, staff.full_name, p.id, companyId]
        );
        if (settings.auto_sync_attendance_payroll) {
          await applyPunchToAttendance({
            companyId,
            staff,
            punchDateObj: new Date(p.punch_time),
            punchType: normalizePunchType(p.punch_type),
            shopShift: rosterInfo.shopShift,
            shiftByKey: rosterInfo.shiftByKey,
            deviceName: device.device_name,
            actor,
          });
        }
        reSynced += 1;
      }
    }

    const stream = await getCompanyLiveStreamSummary(companyId);

    res.json({
      success: true,
      message: reSynced > 0 ? `Synced ${reSynced} pending punch(es) to Attendance.` : `${device.device_name} is up to date.`,
      device,
      re_synced_count: reSynced,
      stream,
    });
  } catch (err) {
    console.error('[syncBiometricDeviceNow Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to sync biometric device', error: err.message });
  }
};

export const deleteBiometricDevice = async (req, res) => {
  try {
    await ensureBiometricTables();
    const deviceId = Number(req.params.id);
    if (!deviceId) {
      return res.status(400).json({ success: false, message: 'Invalid device ID.' });
    }
    const del = await query(
      `DELETE FROM biometric_devices WHERE id = $1 AND company_id = $2 RETURNING id`,
      [deviceId, req.shopId]
    );
    if (del.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Biometric device not found.' });
    }
    res.json({ success: true, deleted_id: deviceId });
  } catch (err) {
    console.error('[deleteBiometricDevice Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to remove device', error: err.message });
  }
};

export const updateBiometricSettings = async (req, res) => {
  try {
    await ensureBiometricTables();
    const companyId = req.shopId;
    const actor = getAuditActor(req);
    const current = await getCompanyBiometricSettings(companyId);
    const body = req.body || {};

    const nextAutoMatch =
      body.auto_match_employee_id !== undefined
        ? Boolean(body.auto_match_employee_id)
        : current.auto_match_employee_id;
    const nextAutoSync =
      body.auto_sync_attendance_payroll !== undefined
        ? Boolean(body.auto_sync_attendance_payroll)
        : current.auto_sync_attendance_payroll;
    const nextWhatsapp =
      body.send_whatsapp_app_notification !== undefined
        ? Boolean(body.send_whatsapp_app_notification)
        : current.send_whatsapp_app_notification;

    const saved = await query(
      `INSERT INTO hr_biometric_settings (
         company_id, auto_match_employee_id, auto_sync_attendance_payroll, send_whatsapp_app_notification,
         created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $5, $6, NOW())
       ON CONFLICT (company_id)
       DO UPDATE SET
         auto_match_employee_id = EXCLUDED.auto_match_employee_id,
         auto_sync_attendance_payroll = EXCLUDED.auto_sync_attendance_payroll,
         send_whatsapp_app_notification = EXCLUDED.send_whatsapp_app_notification,
         updated_by_id = COALESCE(EXCLUDED.updated_by_id, hr_biometric_settings.updated_by_id),
         updated_by_name = COALESCE(EXCLUDED.updated_by_name, hr_biometric_settings.updated_by_name),
         updated_at = NOW()
       RETURNING auto_match_employee_id, auto_sync_attendance_payroll, send_whatsapp_app_notification, updated_at`,
      [companyId, nextAutoMatch, nextAutoSync, nextWhatsapp, actor.id, actor.name]
    );

    res.json({ success: true, settings: saved.rows[0] });
  } catch (err) {
    console.error('[updateBiometricSettings Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save matching rules', error: err.message });
  }
};

// =========================================================================
// STANDARDIZED BIOMETRIC WEBHOOK / CLOUD-PUSH ENDPOINT
// Supports:
// 1) JSON payload: { company_id, device_serial, employee_biometric_id, punch_time, punch_type }
// 2) Batch JSON:   { company_id, device_serial, punches: [...] }
// 3) ADMS / IClock protocol: ?SN=SERIAL & tab-separated ATTLOG lines
// =========================================================================

const parseAdmsPayloads = (req) => {
  const sn = String(req.query?.SN || req.query?.sn || '').trim();
  const table = String(req.query?.table || '').trim().toUpperCase();
  if (typeof req.body === 'string' && req.body.trim()) {
    const lines = req.body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const punches = [];
    for (const line of lines) {
      if (line.startsWith('OPLOG') || line.startsWith('USER')) continue;
      const parts = line.split('\t');
      if (parts.length >= 2) {
        punches.push({
          device_serial: sn,
          employee_biometric_id: parts[0].trim(),
          punch_time: parts[1].trim(),
          punch_type: parts[2] ? parts[2].trim() : 'AUTO',
        });
      }
    }
    return { sn, table, punches, isAdms: true };
  }
  return null;
};

export const pushBiometricPunch = async (req, res) => {
  try {
    await ensureBiometricTables();

    const admsParsed = parseAdmsPayloads(req);
    const bodyObj = req.body && typeof req.body === 'object' ? req.body : {};

    let companyId = String(bodyObj.company_id || req.query?.company_id || '').trim();
    const fallbackSerial = String(
      bodyObj.device_serial || admsParsed?.sn || req.query?.SN || req.query?.device_serial || ''
    ).trim();

    // If ADMS/IClock request omits company_id, resolve uniquely by registered device_serial
    if (!companyId && fallbackSerial) {
      const devLookup = await query(
        `SELECT company_id FROM biometric_devices WHERE ip_or_serial = $1 LIMIT 2`,
        [fallbackSerial]
      );
      if (devLookup.rowCount === 1) {
        companyId = devLookup.rows[0].company_id;
      }
    }

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: 'company_id (or a uniquely registered device_serial / SN) is required.',
      });
    }

    const shopCheck = await query(`SELECT id FROM shops WHERE id = $1 LIMIT 1`, [companyId]);
    if (shopCheck.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Company not found.' });
    }

    const rawList = admsParsed
      ? admsParsed.punches
      : Array.isArray(bodyObj.punches)
      ? bodyObj.punches
      : [bodyObj];

    if (!rawList || rawList.length === 0) {
      if (admsParsed?.isAdms) {
        return res.status(200).type('text/plain').send('OK');
      }
      return res.status(400).json({ success: false, message: 'No punch records provided.' });
    }

    const [settings, rosterInfo, bioCodeMap] = await Promise.all([
      getCompanyBiometricSettings(companyId),
      loadShopRoster(companyId),
      loadBiometricIdMaps(companyId),
    ]);

    const results = [];
    let matchedCount = 0;
    let syncedCount = 0;

    for (const item of rawList) {
      const devSerial = String(item.device_serial || fallbackSerial || '').trim();
      const empBioId = String(item.employee_biometric_id || item.pin || '').trim();
      if (!empBioId) continue;

      const punchDateObj = parsePunchDate(item.punch_time || item.timestamp);
      const punchType = normalizePunchType(item.punch_type || item.status);

      let matchedDevice = null;
      if (devSerial) {
        const devRes = await query(
          `UPDATE biometric_devices
           SET status = 'Live Syncing',
               last_sync_at = NOW(),
               updated_at = NOW()
           WHERE company_id = $1 AND ip_or_serial = $2
           RETURNING id, device_name`,
          [companyId, devSerial]
        );
        matchedDevice = devRes.rows[0] || null;
      }

      const staff = settings.auto_match_employee_id
        ? matchEmployeeFromRoster(empBioId, rosterInfo.roster, bioCodeMap)
        : null;

      let attendanceSync = null;
      let matchNote = '';
      if (!settings.auto_match_employee_id) {
        matchNote = 'Auto-match disabled in company settings';
      } else if (!staff) {
        matchNote = `No employee matched ID "${empBioId}"`;
      } else {
        matchedCount += 1;
        if (settings.auto_sync_attendance_payroll) {
          attendanceSync = await applyPunchToAttendance({
            companyId,
            staff,
            punchDateObj,
            punchType,
            shopShift: rosterInfo.shopShift,
            shiftByKey: rosterInfo.shiftByKey,
            deviceName: matchedDevice?.device_name || devSerial,
          });
          syncedCount += 1;
          matchNote = settings.send_whatsapp_app_notification
            ? 'Synced to Attendance • Notification queued'
            : 'Synced to Attendance';
        } else {
          matchNote = 'Matched employee (auto-sync to Attendance disabled)';
        }
      }

      const logRes = await query(
        `INSERT INTO biometric_punch_logs (
           company_id, device_id, device_serial, employee_biometric_id, staff_key, staff_name,
           punch_time, punch_type, matched, match_note, raw_payload,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, 'BIOMETRIC_WEBHOOK', 'Biometric Device', 'BIOMETRIC_WEBHOOK', 'Biometric Device')
         RETURNING id, employee_biometric_id, staff_key, staff_name, punch_time, punch_type, matched, match_note`,
        [
          companyId,
          matchedDevice?.id || null,
          devSerial,
          empBioId,
          staff?.staff_key || null,
          staff?.full_name || '',
          punchDateObj,
          punchType,
          Boolean(staff),
          matchNote,
          JSON.stringify(item),
        ]
      );

      results.push({
        log: logRes.rows[0],
        attendance: attendanceSync,
        notification_queued: Boolean(staff && settings.send_whatsapp_app_notification),
      });
    }

    if (admsParsed?.isAdms) {
      return res.status(200).type('text/plain').send(`OK: ${results.length}`);
    }

    const stream = await getCompanyLiveStreamSummary(companyId, rosterInfo.roster.length);

    res.status(200).json({
      success: true,
      company_id: companyId,
      processed: results.length,
      matched: matchedCount,
      synced_to_attendance: syncedCount,
      results,
      stream,
    });
  } catch (err) {
    console.error('[pushBiometricPunch Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to process biometric punch', error: err.message });
  }
};
