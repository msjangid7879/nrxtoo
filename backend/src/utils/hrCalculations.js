/**
 * Pure HR Calculation Helpers for Indian Jewellery Businesses:
 * - Roster deduplication by normalized mobile number / identity
 * - Shift & Grace calculations (Late Minutes, Early Exit, Working Hrs, Overtime Hrs)
 * - Monthly Muster Roll aggregation (P / A / H / L / LOP / WO / HD)
 * - Indian Statutory Payroll calculation (Basic/HRA/Special, EPF w/ 15k cap, ESI <= 21k, PT, TDS, LOP, Advances, OT)
 */

export const ATTENDANCE_STATUSES = [
  'Present',
  'Absent',
  'Half-Day',
  'Paid Leave',
  'Unpaid Leave (LOP)',
  'Weekly Off',
  'Holiday',
];

export const DEFAULT_SHIFT_CONFIG = {
  shift_start: '10:00',
  shift_end: '20:00',
  grace_minutes: 15,
  half_day_hours: 4.5,
  weekly_off_day: 0, // 0 = Sunday
};

export const DEFAULT_PAYROLL_SETTINGS = {
  pf_enabled_default: true,
  pf_employee_rate: 12,
  pf_employer_rate: 12,
  pf_cap_enabled: true,
  pf_wage_ceiling: 15000,
  esi_enabled_default: true,
  esi_employee_rate: 0.75,
  esi_employer_rate: 3.25,
  esi_wage_ceiling: 21000,
  pt_enabled_default: true,
  pt_default_amount: 200,
  working_days_basis: 'CALENDAR_DAYS', // 'CALENDAR_DAYS' | 'FIXED_30' | 'FIXED_26'
};

export const STANDARD_DEPARTMENTS = ['Production', 'QC', 'Sales', 'Accounts', 'Back Office'];

export const inferDepartment = (explicitDept = '', designation = '', role = '') => {
  const clean = String(explicitDept || '').trim();
  if (clean) return clean;
  const hay = `${designation || ''} ${role || ''}`.toLowerCase();
  if (/qc|quality|assay|hallmark|inspect|cert/.test(hay)) return 'QC';
  if (/karigar|prod|cast|polish|setter|wax|cad|mfg|artisan|jewel/.test(hay)) return 'Production';
  if (/account|bill|gst|finance|audit|ca/.test(hay)) return 'Accounts';
  if (/hr|admin|director|owner|manage|office|back/.test(hay)) return 'Back Office';
  return 'Sales';
};

export const normalizeMobile = (raw) => {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
};

export const normalizeName = (raw) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/**
 * Deduplicate family_employees and shop users into a single canonical roster.
 * Priority: active family_employees row (`fam-<id>`) merged with matching web user (`user_id`),
 * followed by web-only users (`usr-<id>`) who do not duplicate an existing employee by mobile or name.
 */
export const deduplicateRoster = (familyRows = [], userRows = []) => {
  const roster = [];
  const seenFamilyIds = new Set();
  const seenMobiles = new Set();
  const seenUserIds = new Set();
  const seenNames = new Set();

  for (const f of familyRows || []) {
    if (f.is_active === false) continue;
    const fIdStr = String(f.id);
    if (seenFamilyIds.has(fIdStr)) continue;
    seenFamilyIds.add(fIdStr);

    const normMob = normalizeMobile(f.mobile_number);
    const normName = normalizeName(f.full_name);
    if (normMob && seenMobiles.has(normMob)) continue;

    const matchedUser = (userRows || []).find((u) => {
      const uMob = normalizeMobile(u.phone);
      const uName = normalizeName(u.full_name);
      return (normMob && uMob && normMob === uMob) || (normName && uName && normName === uName);
    });

    if (normMob) seenMobiles.add(normMob);
    if (normName) seenNames.add(normName);
    if (matchedUser?.id) seenUserIds.add(String(matchedUser.id));

    roster.push({
      staff_key: `fam-${f.id}`,
      family_employee_id: Number(f.id),
      web_user_record_id: matchedUser?.id ? String(matchedUser.id) : null,
      web_user_id: matchedUser?.user_id || null,
      full_name: String(f.full_name || '').trim(),
      mobile_number: String(f.mobile_number || '').trim(),
      normalized_mobile: normMob,
      designation: f.designation || matchedUser?.designation || matchedUser?.role || 'Staff',
      department: inferDepartment(f.department || matchedUser?.department, f.designation || matchedUser?.designation, matchedUser?.role),
      hr_level: matchedUser?.hr_level || 'NONE',
      has_family_pin: true,
      is_active: f.is_active !== false,
      created_by_id: f.created_by_id || matchedUser?.created_by_id || null,
      created_by_name: f.created_by_name || matchedUser?.created_by_name || null,
      created_at: f.created_at || matchedUser?.created_at || null,
      updated_by_id: f.updated_by_id || matchedUser?.updated_by_id || null,
      updated_by_name: f.updated_by_name || matchedUser?.updated_by_name || null,
      updated_at: f.updated_at || matchedUser?.updated_at || null,
    });
  }

  for (const u of userRows || []) {
    if (u.is_active === false) continue;
    const uIdStr = String(u.id);
    if (seenUserIds.has(uIdStr)) continue;

    const normMob = normalizeMobile(u.phone);
    const normName = normalizeName(u.full_name);
    if ((normMob && seenMobiles.has(normMob)) || (normName && seenNames.has(normName))) {
      continue;
    }

    if (normMob) seenMobiles.add(normMob);
    if (normName) seenNames.add(normName);
    seenUserIds.add(uIdStr);

    roster.push({
      staff_key: `usr-${u.id}`,
      family_employee_id: null,
      web_user_record_id: uIdStr,
      web_user_id: u.user_id || null,
      full_name: String(u.full_name || '').trim(),
      mobile_number: String(u.phone || '').trim(),
      normalized_mobile: normMob,
      designation: u.designation || u.role || 'Staff',
      department: inferDepartment(u.department, u.designation, u.role),
      hr_level: u.hr_level || 'NONE',
      has_family_pin: false,
      is_active: true,
      created_by_id: u.created_by_id || null,
      created_by_name: u.created_by_name || null,
      created_at: u.created_at || null,
      updated_by_id: u.updated_by_id || null,
      updated_by_name: u.updated_by_name || null,
      updated_at: u.updated_at || null,
    });
  }

  return roster.sort((a, b) => a.full_name.localeCompare(b.full_name));
};

export const countWorkforceStatus = (familyAllRows = [], userAllRows = [], activeRoster = null) => {
  const resolvedActive = Array.isArray(activeRoster)
    ? activeRoster
    : deduplicateRoster(familyAllRows, userAllRows);
  const activeCount = resolvedActive.length;
  const activeMobiles = new Set(resolvedActive.map((r) => r.normalized_mobile).filter(Boolean));
  const activeNames = new Set(resolvedActive.map((r) => normalizeName(r.full_name)).filter(Boolean));

  const seenInactiveMobs = new Set();
  const seenInactiveNames = new Set();
  let inactiveCount = 0;

  for (const f of familyAllRows || []) {
    if (f.is_active !== false) continue;
    const mob = normalizeMobile(f.mobile_number);
    const nm = normalizeName(f.full_name);
    if ((mob && (activeMobiles.has(mob) || seenInactiveMobs.has(mob))) || (!mob && nm && (activeNames.has(nm) || seenInactiveNames.has(nm)))) {
      continue;
    }
    if (mob) seenInactiveMobs.add(mob);
    if (nm) seenInactiveNames.add(nm);
    inactiveCount += 1;
  }

  for (const u of userAllRows || []) {
    if (u.is_active !== false) continue;
    const mob = normalizeMobile(u.phone);
    const nm = normalizeName(u.full_name);
    if ((mob && (activeMobiles.has(mob) || seenInactiveMobs.has(mob))) || (nm && (activeNames.has(nm) || seenInactiveNames.has(nm)))) {
      continue;
    }
    if (mob) seenInactiveMobs.add(mob);
    if (nm) seenInactiveNames.add(nm);
    inactiveCount += 1;
  }

  return {
    active: activeCount,
    inactive: inactiveCount,
    total: activeCount + inactiveCount,
  };
};

export const formatTimestampToHHMM = (ts, timeZone = 'Asia/Kolkata') => {
  if (!ts) return '';
  if (typeof ts === 'string' && /^\d{1,2}:\d{2}$/.test(ts.trim())) {
    const [h, m] = ts.trim().split(':');
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  }
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(d);
    return parts === '24:00' ? '00:00' : parts;
  } catch {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
};

export const parseTimeToMinutes = (hhmm) => {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
};

export const canonicalizeAttendanceStatus = (raw) => {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'present') return 'Present';
  if (s === 'late') return 'Present'; // Late is tracked in late_minutes while status stays Present
  if (s === 'absent') return 'Absent';
  if (s === 'half-day' || s === 'half day' || s === 'half_day') return 'Half-Day';
  if (s === 'paid leave' || s === 'leave' || s === 'paid_leave') return 'Paid Leave';
  if (s === 'unpaid leave (lop)' || s === 'unpaid leave' || s === 'lop') return 'Unpaid Leave (LOP)';
  if (s === 'weekly off' || s === 'week off' || s === 'weekly_off' || s === 'wo') return 'Weekly Off';
  if (s === 'holiday' || s === 'hd') return 'Holiday';
  return 'Present';
};

export const getStatusPillMeta = (status) => {
  switch (canonicalizeAttendanceStatus(status)) {
    case 'Present':
      return { code: 'P', label: 'Present', paidFactor: 1 };
    case 'Absent':
      return { code: 'A', label: 'Absent', paidFactor: 0 };
    case 'Half-Day':
      return { code: 'H', label: 'Half-Day', paidFactor: 0.5 };
    case 'Paid Leave':
      return { code: 'L', label: 'Paid Leave', paidFactor: 1 };
    case 'Unpaid Leave (LOP)':
      return { code: 'LOP', label: 'Unpaid Leave (LOP)', paidFactor: 0 };
    case 'Weekly Off':
      return { code: 'WO', label: 'Weekly Off', paidFactor: 1 };
    case 'Holiday':
      return { code: 'HD', label: 'Holiday', paidFactor: 1 };
    default:
      return { code: 'P', label: 'Present', paidFactor: 1 };
  }
};

export const computeAttendanceMetrics = ({
  check_in_time,
  check_out_time,
  status = 'Present',
  shift_start = DEFAULT_SHIFT_CONFIG.shift_start,
  shift_end = DEFAULT_SHIFT_CONFIG.shift_end,
  grace_minutes = DEFAULT_SHIFT_CONFIG.grace_minutes,
  half_day_hours = DEFAULT_SHIFT_CONFIG.half_day_hours,
} = {}) => {
  const startMin = parseTimeToMinutes(shift_start) ?? 600;
  let endMin = parseTimeToMinutes(shift_end) ?? 1200;
  if (endMin <= startMin) endMin += 1440;
  const shiftHours = (endMin - startMin) / 60;

  const grace = Math.max(0, Number(grace_minutes) || 0);
  const halfThresh = Math.max(0.5, Number(half_day_hours) || 4.5);

  const inMin = parseTimeToMinutes(check_in_time);
  let outMin = parseTimeToMinutes(check_out_time);

  const canonStatus = canonicalizeAttendanceStatus(status);
  const isWorkDay = canonStatus === 'Present' || canonStatus === 'Half-Day';

  let late_minutes = 0;
  if (inMin !== null && isWorkDay && inMin > startMin + grace) {
    late_minutes = inMin - startMin;
  }

  let early_exit_minutes = 0;
  let working_hours = 0;
  let overtime_hours = 0;

  if (inMin !== null && outMin !== null) {
    if (outMin < inMin) outMin += 1440;
    working_hours = Number(((outMin - inMin) / 60).toFixed(2));
    if (isWorkDay && outMin < endMin) {
      early_exit_minutes = endMin - outMin;
    }
    if (canonStatus === 'Weekly Off' || canonStatus === 'Holiday') {
      overtime_hours = working_hours;
    } else if (isWorkDay && working_hours > shiftHours) {
      overtime_hours = Number((working_hours - shiftHours).toFixed(2));
    }
  }

  let computedStatus = canonStatus;
  if (inMin !== null && outMin !== null && canonStatus === 'Present' && working_hours > 0 && working_hours < halfThresh) {
    computedStatus = 'Half-Day';
  }

  return {
    status: computedStatus,
    late_minutes,
    early_exit_minutes,
    working_hours,
    overtime_hours,
    shift_hours: Number(shiftHours.toFixed(2)),
  };
};

export const getDaysInMonth = (periodYYYYMM) => {
  const match = String(periodYYYYMM || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(year, month, 0).getDate();
};

export const getWorkingDaysDenominator = (periodYYYYMM, basis = 'CALENDAR_DAYS') => {
  if (basis === 'FIXED_30') return 30;
  if (basis === 'FIXED_26') return 26;
  return getDaysInMonth(periodYYYYMM);
};

export const summarizeMonthlyAttendance = (roster = [], entries = []) => {
  const map = new Map();
  for (const r of roster) {
    map.set(r.staff_key, {
      staff_key: r.staff_key,
      family_employee_id: r.family_employee_id,
      full_name: r.full_name,
      mobile_number: r.mobile_number || '—',
      designation: r.designation || 'Staff',
      present: 0,
      absent: 0,
      halfDay: 0,
      leave: 0,
      lop: 0,
      weeklyOff: 0,
      holiday: 0,
      lateCount: 0,
      lateMinutes: 0,
      totalHours: 0,
      overtimeHours: 0,
      paidDays: 0,
      byDate: {},
    });
  }

  for (const row of entries || []) {
    const s = map.get(row.staff_key);
    if (!s) continue;
    const dStr =
      typeof row.att_date === 'string'
        ? row.att_date.slice(0, 10)
        : new Date(row.att_date).toISOString().slice(0, 10);

    const status = canonicalizeAttendanceStatus(row.status);
    const meta = getStatusPillMeta(status);
    const lateMins = Number(row.late_minutes || 0);
    const earlyMins = Number(row.early_exit_minutes || 0);
    const workHrs = Number(row.working_hours || 0);
    const otHrs = Number(row.overtime_hours || 0);

    s.byDate[dStr] = {
      status,
      code: meta.code,
      check_in_time: row.check_in_time || formatTimestampToHHMM(row.check_in_ts),
      check_out_time: row.check_out_time || formatTimestampToHHMM(row.check_out_ts),
      late_minutes: lateMins,
      early_exit_minutes: earlyMins,
      working_hours: workHrs,
      overtime_hours: otHrs,
    };

    if (status === 'Present') {
      s.present += 1;
      s.paidDays += 1;
    } else if (status === 'Half-Day') {
      s.halfDay += 1;
      s.paidDays += 0.5;
      s.lop += 0.5;
    } else if (status === 'Paid Leave') {
      s.leave += 1;
      s.paidDays += 1;
    } else if (status === 'Weekly Off') {
      s.weeklyOff += 1;
      s.paidDays += 1;
    } else if (status === 'Holiday') {
      s.holiday += 1;
      s.paidDays += 1;
    } else if (status === 'Unpaid Leave (LOP)') {
      s.lop += 1;
    } else if (status === 'Absent') {
      s.absent += 1;
      s.lop += 1;
    }

    if (lateMins > 0) {
      s.lateCount += 1;
      s.lateMinutes += lateMins;
    }
    s.totalHours = Number((s.totalHours + workHrs).toFixed(2));
    s.overtimeHours = Number((s.overtimeHours + otHrs).toFixed(2));
  }

  return Array.from(map.values()).map((s) => ({
    ...s,
    paidDays: Number(s.paidDays.toFixed(1)),
    lop: Number(s.lop.toFixed(1)),
  }));
};

/**
 * Indian Statutory Payroll Computation for one employee for a pay period.
 * Formula:
 *   Net Payable = Earned Gross (pro-rated by Paid Days) + Overtime + Bonus/Commission
 *                 - (PF Employee + ESI Employee + PT + TDS + Advance/EMI + Late Penalty)
 */
export const computeIndianPayrollLine = ({
  structure = {},
  settings = DEFAULT_PAYROLL_SETTINGS,
  period = new Date().toISOString().slice(0, 7),
  paid_days = 0,
  lop_days = 0,
  overtime_hours = 0,
  commission = 0,
  tds_override = null,
  advance_override = null,
  late_deduction = 0,
} = {}) => {
  const cfg = { ...DEFAULT_PAYROLL_SETTINGS, ...(settings || {}) };
  const basisDays = getWorkingDaysDenominator(period, cfg.working_days_basis);

  const basicMaster = Math.max(0, Number(structure.basic_pay || 0));
  const hraMaster = Math.max(0, Number(structure.hra || 0));
  const specialMaster = Math.max(0, Number(structure.special_allowance || 0));
  const otRate = Math.max(0, Number(structure.overtime_rate || 0));

  const fixedGross = basicMaster + hraMaster + specialMaster;
  const paidDaysNum = Math.max(0, Math.min(basisDays, Number(paid_days) || 0));
  const ratio = basisDays > 0 ? paidDaysNum / basisDays : 0;

  const earnedBasic = Math.round(basicMaster * ratio);
  const earnedHra = Math.round(hraMaster * ratio);
  const earnedSpecial = Math.round(specialMaster * ratio);
  const earnedGross = earnedBasic + earnedHra + earnedSpecial;
  const lopDeductionInfo = Math.max(0, Math.round(fixedGross - earnedGross));

  const otHrs = Math.max(0, Number(overtime_hours) || 0);
  const overtimePay = Math.round(otHrs * otRate);
  const bonusPay = Math.max(0, Math.round(Number(commission) || 0));

  const pfEnabled =
    structure.pf_enabled !== undefined ? Boolean(structure.pf_enabled) : Boolean(cfg.pf_enabled_default);
  const pfCapApplied =
    structure.pf_cap_applied !== undefined ? Boolean(structure.pf_cap_applied) : Boolean(cfg.pf_cap_enabled);
  const pfCeiling = Math.max(0, Number(cfg.pf_wage_ceiling || 15000));
  const pfWageBase = pfCapApplied ? Math.min(earnedBasic, pfCeiling) : earnedBasic;
  const pfEmployee = pfEnabled && earnedGross > 0 ? Math.round(pfWageBase * ((Number(cfg.pf_employee_rate) || 12) / 100)) : 0;
  const pfEmployer = pfEnabled && earnedGross > 0 ? Math.round(pfWageBase * ((Number(cfg.pf_employer_rate) || 12) / 100)) : 0;

  const esiEnabled =
    structure.esi_enabled !== undefined ? Boolean(structure.esi_enabled) : Boolean(cfg.esi_enabled_default);
  const esiCeiling = Math.max(0, Number(cfg.esi_wage_ceiling || 21000));
  const esiEligible = esiEnabled && fixedGross > 0 && fixedGross <= esiCeiling && earnedGross > 0;
  const esiEmployee = esiEligible ? Math.ceil(earnedGross * ((Number(cfg.esi_employee_rate) || 0.75) / 100)) : 0;
  const esiEmployer = esiEligible ? Math.ceil(earnedGross * ((Number(cfg.esi_employer_rate) || 3.25) / 100)) : 0;

  const ptEnabled =
    structure.pt_enabled !== undefined ? Boolean(structure.pt_enabled) : Boolean(cfg.pt_enabled_default);
  const ptConfigured =
    structure.pt_amount !== undefined && structure.pt_amount !== null
      ? Number(structure.pt_amount)
      : Number(cfg.pt_default_amount || 200);
  const ptDeduction = ptEnabled && earnedGross > 0 ? Math.max(0, Math.round(ptConfigured)) : 0;

  const tds =
    tds_override !== null && tds_override !== undefined
      ? Math.max(0, Math.round(Number(tds_override) || 0))
      : Math.max(0, Math.round(Number(structure.tds_monthly || 0)));

  const advanceEmi =
    advance_override !== null && advance_override !== undefined
      ? Math.max(0, Math.round(Number(advance_override) || 0))
      : Math.max(0, Math.round(Number(structure.advance_emi_default || 0)));

  const lateDed = Math.max(0, Math.round(Number(late_deduction) || 0));

  const totalDeductions = pfEmployee + esiEmployee + ptDeduction + tds + advanceEmi + lateDed;
  const grossPlusOt = earnedGross + overtimePay + bonusPay;
  const netPayable = Math.max(0, grossPlusOt - totalDeductions);

  return {
    basis_days: basisDays,
    paid_days: Number(paidDaysNum.toFixed(1)),
    lop_days: Number((Number(lop_days) || Math.max(0, basisDays - paidDaysNum)).toFixed(1)),
    fixed_gross: Math.round(fixedGross),
    earned_basic: earnedBasic,
    earned_hra: earnedHra,
    earned_special_allowance: earnedSpecial,
    earned_gross: earnedGross,
    lop_deduction_info: lopDeductionInfo,
    overtime_hours: otHrs,
    overtime_pay: overtimePay,
    commission: bonusPay,
    pf_employee: pfEmployee,
    pf_employer: pfEmployer,
    esi_employee: esiEmployee,
    esi_employer: esiEmployer,
    professional_tax: ptDeduction,
    tds,
    advance_emi: advanceEmi,
    late_deduction: lateDed,
    total_deductions: totalDeductions,
    net_payable: netPayable,
  };
};

/**
 * Computes strictly shop-scoped Executive HR Analytics (zero demographic/personal attributes).
 */
export const computeExecutiveHrAnalytics = ({
  activeRoster = [],
  workforceMix = { active: 0, inactive: 0, total: 0 },
  structByKey = {},
  settings = DEFAULT_PAYROLL_SETTINGS,
  dailyEntries = [],
  payrollRows = [],
  period = new Date().toISOString().slice(0, 7),
  permissions = { canReadAttendance: true, canReadSalary: true, canReadDirectory: true },
} = {}) => {
  const cfg = { ...DEFAULT_PAYROLL_SETTINGS, ...(settings || {}) };
  const basisDays = getWorkingDaysDenominator(period, cfg.working_days_basis);

  // Per-staff baseline full-month CTC & statutory calculation from salary structures
  const payByEmpKey = {};
  (payrollRows || []).forEach((p) => {
    payByEmpKey[p.employee_key] = p;
  });

  let totalMonthlyCtc = 0;
  let totalEstPfEmp = 0;
  let totalEstPfEr = 0;
  let totalEstEsiEmp = 0;
  let totalEstEsiEr = 0;
  let totalEstPt = 0;
  let configuredCount = 0;

  const deptMap = new Map();

  for (const emp of activeRoster || []) {
    const dept = emp.department || inferDepartment('', emp.designation, '');
    if (!deptMap.has(dept)) {
      deptMap.set(dept, {
        department: dept,
        headcount: 0,
        configured_count: 0,
        monthly_gross: 0,
        monthly_ctc: 0,
        avg_salary: 0,
      });
    }
    const dEntry = deptMap.get(dept);
    dEntry.headcount += 1;

    const struct = structByKey?.[emp.staff_key];
    const payRow = payByEmpKey[emp.staff_key];

    if (struct) {
      const fixedGross =
        Math.max(0, Number(struct.basic_pay || 0)) +
        Math.max(0, Number(struct.hra || 0)) +
        Math.max(0, Number(struct.special_allowance || 0));
      if (fixedGross > 0) {
        const fullMonth = computeIndianPayrollLine({
          structure: struct,
          settings: cfg,
          period,
          paid_days: basisDays,
          lop_days: 0,
          overtime_hours: 0,
        });
        const empCtc = fixedGross + fullMonth.pf_employer + fullMonth.esi_employer;
        dEntry.configured_count += 1;
        dEntry.monthly_gross += fixedGross;
        dEntry.monthly_ctc += empCtc;

        configuredCount += 1;
        totalMonthlyCtc += empCtc;
        totalEstPfEmp += fullMonth.pf_employee;
        totalEstPfEr += fullMonth.pf_employer;
        totalEstEsiEmp += fullMonth.esi_employee;
        totalEstEsiEr += fullMonth.esi_employer;
        totalEstPt += fullMonth.professional_tax;
      }
    } else if (payRow && Number(payRow.fixed_gross || payRow.earned_gross || 0) > 0) {
      const gross = Number(payRow.fixed_gross || payRow.earned_gross || 0);
      const empCtc = gross + Number(payRow.pf_employer || 0) + Number(payRow.esi_employer || 0);
      dEntry.configured_count += 1;
      dEntry.monthly_gross += gross;
      dEntry.monthly_ctc += empCtc;

      configuredCount += 1;
      totalMonthlyCtc += empCtc;
      totalEstPfEmp += Number(payRow.pf_employee || 0);
      totalEstPfEr += Number(payRow.pf_employer || 0);
      totalEstEsiEmp += Number(payRow.esi_employee || 0);
      totalEstEsiEr += Number(payRow.esi_employer || 0);
      totalEstPt += Number(payRow.professional_tax || 0);
    }
  }

  const departmentBreakdown =
    permissions.canReadDirectory || permissions.canReadSalary
      ? Array.from(deptMap.values())
          .map((d) => ({
            department: d.department,
            headcount: d.headcount,
            configured_count: permissions.canReadSalary ? d.configured_count : null,
            monthly_gross: permissions.canReadSalary ? Math.round(d.monthly_gross) : null,
            monthly_ctc: permissions.canReadSalary ? Math.round(d.monthly_ctc) : null,
            avg_salary: permissions.canReadSalary
              ? d.configured_count > 0
                ? Math.round(d.monthly_gross / d.configured_count)
                : 0
              : null,
          }))
          .sort((a, b) => (b.monthly_ctc || 0) - (a.monthly_ctc || 0) || b.headcount - a.headcount)
      : [];

  let attendanceMix = null;
  if (permissions.canReadAttendance) {
    const entryByKey = new Map();
    (dailyEntries || []).forEach((e) => entryByKey.set(e.staff_key, e));
    let present = 0;
    let late = 0;
    let leave = 0;
    let absent = 0;

    for (const emp of activeRoster || []) {
      const e = entryByKey.get(emp.staff_key);
      if (!e) {
        absent += 1;
        continue;
      }
      const st = canonicalizeAttendanceStatus(e.status);
      if (Number(e.late_minutes || 0) > 0 && (st === 'Present' || st === 'Half-Day')) {
        late += 1;
      } else if (st === 'Present' || st === 'Half-Day') {
        present += 1;
      } else if (st === 'Paid Leave' || st === 'Unpaid Leave (LOP)' || st === 'Weekly Off' || st === 'Holiday') {
        leave += 1;
      } else {
        absent += 1;
      }
    }

    attendanceMix = {
      present,
      late,
      leave,
      absent,
      total: activeRoster.length,
    };
  }

  let payrollReadiness = null;
  if (permissions.canReadSalary) {
    const hasGen = (payrollRows || []).length > 0;
    const draftCount = (payrollRows || []).filter((p) => String(p.status || 'draft').toLowerCase() === 'draft').length;
    const approvedCount = (payrollRows || []).filter((p) => String(p.status || '').toLowerCase() === 'approved').length;
    const paidCount = (payrollRows || []).filter((p) => String(p.status || '').toLowerCase() === 'paid').length;
    const totalNet = (payrollRows || []).reduce((s, r) => s + Number(r.net_payable || 0), 0);

    const genPfEmp = (payrollRows || []).reduce((s, r) => s + Number(r.pf_employee || 0), 0);
    const genPfEr = (payrollRows || []).reduce((s, r) => s + Number(r.pf_employer || 0), 0);
    const genEsiEmp = (payrollRows || []).reduce((s, r) => s + Number(r.esi_employee || 0), 0);
    const genEsiEr = (payrollRows || []).reduce((s, r) => s + Number(r.esi_employer || 0), 0);
    const genPt = (payrollRows || []).reduce((s, r) => s + Number(r.professional_tax || 0), 0);

    payrollReadiness = {
      period,
      roster_count: activeRoster.length,
      configured_structures_count: configuredCount,
      total_monthly_ctc: Math.round(totalMonthlyCtc),
      total_pf_employee: Math.round(hasGen ? genPfEmp : totalEstPfEmp),
      total_pf_employer: Math.round(hasGen ? genPfEr : totalEstPfEr),
      total_esi_employee: Math.round(hasGen ? genEsiEmp : totalEstEsiEmp),
      total_esi_employer: Math.round(hasGen ? genEsiEr : totalEstEsiEr),
      total_pt: Math.round(hasGen ? genPt : totalEstPt),
      has_generated_payroll: hasGen,
      draft_count: draftCount,
      approved_count: approvedCount,
      paid_count: paidCount,
      total_net_payable: Math.round(totalNet),
    };
  }

  return {
    department_breakdown: departmentBreakdown,
    attendance_mix: attendanceMix,
    workforce_mix: workforceMix,
    payroll_readiness: payrollReadiness,
  };
};
