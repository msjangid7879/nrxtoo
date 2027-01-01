import { deriveTargetReadyDate, formatDateIso, getStageDueStatus, getTodayLocalIso, resolveStageDueDate } from './productionScheduleUtils.js';

const CHART_PALETTE = [
  '#b45309', // NRXTOO Amber
  '#0284c7', // Sky
  '#059669', // Emerald
  '#7c3aed', // Violet
  '#e11d48', // Rose
  '#d97706', // Warm Amber
  '#0d9488', // Teal
  '#4f46e5', // Indigo
  '#65a30d', // Lime
  '#db2777', // Pink
  '#0891b2', // Cyan
  '#525252', // Neutral
];

const METAL_FILLING_STAGES = new Set([
  'CA',
  'CASTING',
  'FL',
  'FILING',
  'GH',
  'GHAT',
  'PD-GHAT',
  'FP',
  'POLISH',
  'FINAL POLISH',
  'DIECUTTING',
  'RH',
  'RHODIUM',
  'PUWAI',
]);

export const matchesNumericFilter = (val, op = '>', rawTarget = '') => {
  if (rawTarget === '' || rawTarget === null || rawTarget === undefined) return true;
  const target = Number(rawTarget);
  if (!Number.isFinite(target)) return true;
  const num = Number(val || 0);
  if (op === '>=') return num >= target;
  if (op === '<') return num < target;
  if (op === '<=') return num <= target;
  if (op === '=') return num === target;
  return num > target;
};

export const filterPmsJobs = (jobs = [], filters = {}) => {
  const list = Array.isArray(jobs) ? jobs : [];
  const stoneQ = String(filters.stone_details_q || '').trim().toLowerCase();
  const remQ = String(filters.remarks_q || '').trim().toLowerCase();
  const globalQ = String(filters.search_q || '').trim().toLowerCase();

  return list.filter((j) => {
    if (filters.job_no && filters.job_no !== 'ALL' && String(j.job_no) !== String(filters.job_no)) return false;
    if (filters.client && filters.client !== 'ALL' && String(j.client_display) !== String(filters.client)) return false;
    if (filters.item && filters.item !== 'ALL' && String(j.item_category) !== String(filters.item)) return false;
    if (filters.design && filters.design !== 'ALL' && String(j.design_no || j.sku) !== String(filters.design)) return false;
    if (filters.mfg_status && filters.mfg_status !== 'ALL' && String(j.mfg_status) !== String(filters.mfg_status)) return false;
    if (filters.stone_req && filters.stone_req !== 'ALL' && String(j.stone_requirement_status) !== String(filters.stone_req)) return false;
    if (filters.required_action && filters.required_action !== 'ALL' && String(j.required_action) !== String(filters.required_action)) return false;
    if (filters.repeat_repair && filters.repeat_repair !== 'ALL') {
      if (filters.repeat_repair === 'Repair' && !j.is_repair_job) return false;
      if (filters.repeat_repair === 'Fresh' && j.is_repair_job) return false;
    }
    if (filters.priority && filters.priority !== 'ALL') {
      if (filters.priority === 'Overdue' && !j.is_overdue) return false;
      if (filters.priority === 'Due Today' && !j.is_due_today) return false;
      if (
        filters.priority !== 'Overdue' &&
        filters.priority !== 'Due Today' &&
        String(j.priority || 'Normal').toLowerCase() !== String(filters.priority).toLowerCase()
      ) {
        return false;
      }
    }
    if (filters.pending_stone && filters.pending_stone !== 'ALL') {
      if (filters.pending_stone === 'Pending' && Number(j.stone_pending_issue_pcs || 0) <= 0) return false;
      if (filters.pending_stone === 'Setting Pending' && Number(j.stone_pending_setting_pcs || 0) <= 0) return false;
      if (filters.pending_stone === 'Zero Pending' && Number(j.stone_pending_issue_pcs || 0) > 0) return false;
    }
    if (filters.stage && filters.stage !== 'ALL' && String(j.current_process) !== String(filters.stage)) return false;
    if (filters.purity && filters.purity !== 'ALL' && String(j.purity_label) !== String(filters.purity)) return false;
    if (filters.hold_reason && filters.hold_reason !== 'ALL' && String(j.hold_reason) !== String(filters.hold_reason)) return false;

    if (!matchesNumericFilter(j.hold_days, filters.hold_days_op, filters.hold_days_val)) return false;
    if (!matchesNumericFilter(j.stone_pending_issue_pcs, filters.pending_stone_op, filters.pending_stone_val)) return false;

    if (stoneQ && !String(j.stone_details_text || '').toLowerCase().includes(stoneQ)) return false;
    if (remQ) {
      const remHay = `${j.remarks || ''} ${j.active_stage_remark || ''} ${j.hold_reason || ''}`.toLowerCase();
      if (!remHay.includes(remQ)) return false;
    }
    if (globalQ) {
      const gHay = `${j.job_no} ${j.sku} ${j.design_no} ${j.item_name} ${j.client_display} ${j.order_no} ${j.current_process}`.toLowerCase();
      if (!gHay.includes(globalQ)) return false;
    }

    if (filters.quick_kpi) {
      if (filters.quick_kpi === 'WORKING' && j.mfg_status !== 'WORKING') return false;
      if (filters.quick_kpi === 'HOLD' && j.mfg_status !== 'HOLD') return false;
      if (filters.quick_kpi === 'FILLING_METAL') {
        const proc = String(j.current_process || '').toUpperCase();
        if (!METAL_FILLING_STAGES.has(proc) || j.mfg_status === 'COMPLETED' || j.mfg_status === 'COSTED') return false;
      }
      if (filters.quick_kpi === 'PENDING_SETTING' && Number(j.stone_pending_setting_pcs || 0) <= 0) return false;
      if (filters.quick_kpi === 'PENDING_ISSUE' && Number(j.stone_pending_issue_pcs || 0) <= 0) return false;
      if (filters.quick_kpi === 'REQUIRED_STONE' && Number(j.stone_required_pcs || 0) <= 0) return false;
    }

    return true;
  });
};

export const computePmsAggregates = (
  filteredJobs = [],
  configuredProcesses = [],
  allJobsForDaily = [],
  refDate = null
) => {
  const jobs = Array.isArray(filteredJobs) ? filteredJobs : [];
  const procs = Array.isArray(configuredProcesses) ? configuredProcesses : [];
  const allJobs = Array.isArray(allJobsForDaily) && allJobsForDaily.length > 0 ? allJobsForDaily : jobs;

  const designSet = new Set();
  let total_pcs = 0;
  let working_count = 0;
  let hold_count = 0;
  let overdue_count = 0;
  let total_metal_wt = 0;
  let filling_metal_wt = 0;
  let pending_stone_setting_pcs = 0;
  let pending_stone_issue_pcs = 0;
  let required_stone_pcs = 0;

  const stageMap = new Map();
  for (const p of procs) {
    if (p?.code) {
      stageMap.set(String(p.code), {
        code: String(p.code),
        name: p.name || String(p.code),
        job_count: 0,
        pcs_count: 0,
        wip_wt: 0,
      });
    }
  }

  const clientMap = new Map();
  const orderMonthMap = new Map();
  const issueMonthMap = new Map();
  const categoryMap = new Map();
  const purityMap = new Map();
  const holdReasonMap = new Map();
  const metalMatrixMap = new Map();

  for (const j of jobs) {
    const pcs = Number(j.job_pcs || 0);
    const grossWt = Number(j.gross_wt || j.metal_required_wt || 0);
    const wipWt = Number(j.metal_wip_wt || 0);
    const stReq = Number(j.stone_required_pcs || 0);
    const stPendIss = Number(j.stone_pending_issue_pcs || 0);
    const stPendSet = Number(j.stone_pending_setting_pcs || 0);

    total_pcs += pcs;
    if (j.design_no || j.sku) designSet.add(String(j.design_no || j.sku));
    if (j.mfg_status === 'WORKING') working_count += 1;
    if (j.mfg_status === 'HOLD') hold_count += 1;
    if (j.is_overdue) overdue_count += 1;

    total_metal_wt += grossWt;
    const stageUpper = String(j.current_process || '').toUpperCase();
    if (METAL_FILLING_STAGES.has(stageUpper) && j.mfg_status !== 'COMPLETED' && j.mfg_status !== 'COSTED') {
      filling_metal_wt += grossWt;
    }

    pending_stone_setting_pcs += stPendSet;
    pending_stone_issue_pcs += stPendIss;
    required_stone_pcs += stReq;

    const procKey = String(j.current_process || 'UNASSIGNED');
    if (!stageMap.has(procKey)) {
      stageMap.set(procKey, { code: procKey, name: procKey, job_count: 0, pcs_count: 0, wip_wt: 0 });
    }
    const stBucket = stageMap.get(procKey);
    stBucket.job_count += 1;
    stBucket.pcs_count += pcs;
    stBucket.wip_wt = Number((stBucket.wip_wt + grossWt).toFixed(3));

    const clientKey = String(j.client_display || 'Stock');
    if (!clientMap.has(clientKey)) {
      clientMap.set(clientKey, { client: clientKey, job_count: 0, pcs_count: 0 });
    }
    const cBucket = clientMap.get(clientKey);
    cBucket.job_count += 1;
    cBucket.pcs_count += pcs;

    const ordIso = formatDateIso(j.order_date || j.created_at);
    if (ordIso) {
      const mKey = ordIso.slice(0, 7);
      if (!orderMonthMap.has(mKey)) orderMonthMap.set(mKey, { month: mKey, job_count: 0, pcs_count: 0 });
      const om = orderMonthMap.get(mKey);
      om.job_count += 1;
      om.pcs_count += pcs;
    }

    const issIso = formatDateIso(j.prod_date || j.created_at);
    if (issIso) {
      const imKey = issIso.slice(0, 7);
      if (!issueMonthMap.has(imKey)) issueMonthMap.set(imKey, { month: imKey, job_count: 0, pcs_count: 0 });
      const im = issueMonthMap.get(imKey);
      im.job_count += 1;
      im.pcs_count += pcs;
    }

    const catKey = String(j.item_category || 'Jewellery');
    categoryMap.set(catKey, (categoryMap.get(catKey) || 0) + 1);

    const purKey = String(j.purity_label || j.metal || 'Uncategorized');
    purityMap.set(purKey, (purityMap.get(purKey) || 0) + 1);

    if (j.hold_reason && j.mfg_status !== 'COSTED') {
      holdReasonMap.set(j.hold_reason, (holdReasonMap.get(j.hold_reason) || 0) + 1);
    }

    if (!metalMatrixMap.has(purKey)) {
      metalMatrixMap.set(purKey, { purity: purKey, requirement_wt: 0, wip_wt: 0, job_count: 0 });
    }
    const mm = metalMatrixMap.get(purKey);
    mm.requirement_wt = Number((mm.requirement_wt + grossWt).toFixed(3));
    mm.wip_wt = Number((mm.wip_wt + wipWt).toFixed(3));
    mm.job_count += 1;
  }

  const totalFiltered = jobs.length || 1;
  const toPieList = (map) =>
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, count], idx) => ({
        label,
        count,
        pct: Number(((count / totalFiltered) * 100).toFixed(1)),
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      }));

  const metal_details = Array.from(metalMatrixMap.values()).sort((a, b) => b.requirement_wt - a.requirement_wt);
  const metal_totals = metal_details.reduce(
    (acc, r) => ({
      requirement_wt: Number((acc.requirement_wt + r.requirement_wt).toFixed(3)),
      wip_wt: Number((acc.wip_wt + r.wip_wt).toFixed(3)),
      job_count: acc.job_count + r.job_count,
    }),
    { requirement_wt: 0, wip_wt: 0, job_count: 0 }
  );

  // Daily output & setting pace strictly from real completed/costed & setting records
  const todayIso = getTodayLocalIso(refDate);
  let today_wt = 0;
  let today_pcs = 0;
  let completed_days = new Set();
  let total_completed_wt = 0;
  let today_setting_pcs = 0;

  for (const j of allJobs) {
    const doneIso = formatDateIso(j.costed_at || (j.mfg_status === 'COMPLETED' || j.mfg_status === 'COSTED' ? j.updated_at : null));
    if (doneIso) {
      completed_days.add(doneIso);
      total_completed_wt += Number(j.gross_wt || 0);
      if (doneIso === todayIso) {
        today_wt += Number(j.gross_wt || 0);
        today_pcs += Number(j.job_pcs || 0);
      }
    }
    today_setting_pcs += Number(j.today_stone_used_pcs || 0);
  }

  const dayDivisor = Math.max(1, completed_days.size);
  const avg_daily_wt = Number((total_completed_wt / dayDivisor).toFixed(2));
  const daily_pct = avg_daily_wt > 0 ? Math.min(200, Math.round((today_wt / avg_daily_wt) * 100)) : today_wt > 0 ? 100 : 0;

  const formatMonthLabel = (ym) => {
    const [y, m] = String(ym).split('-');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[(parseInt(m, 10) || 1) - 1]} ${y}`;
  };

  return {
    kpis: {
      job_count: jobs.length,
      total_pcs,
      design_count: designSet.size,
      working_count,
      hold_count,
      overdue_count,
      total_metal_wt: Number(total_metal_wt.toFixed(2)),
      filling_metal_wt: Number(filling_metal_wt.toFixed(2)),
      pending_stone_setting_pcs,
      pending_stone_issue_pcs,
      required_stone_pcs,
      daily_production: {
        today_wt: Number(today_wt.toFixed(2)),
        today_pcs,
        avg_daily_wt,
        pct: daily_pct,
      },
      daily_setting: {
        today_pcs: today_setting_pcs,
        pending_pcs: pending_stone_setting_pcs,
      },
    },
    stage_pipeline: Array.from(stageMap.values()),
    top_clients: Array.from(clientMap.values())
      .sort((a, b) => b.job_count - a.job_count)
      .slice(0, 15),
    order_trend: Array.from(orderMonthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((r) => ({ ...r, label: formatMonthLabel(r.month) })),
    issue_trend: Array.from(issueMonthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((r) => ({ ...r, label: formatMonthLabel(r.month) })),
    category_breakdown: toPieList(categoryMap),
    purity_breakdown: toPieList(purityMap),
    hold_reasons: Array.from(holdReasonMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
    metal_details,
    metal_totals,
  };
};

const TREND_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const DATE_TREND_GRANULARITIES = ['day', 'week', 'month'];

/**
 * Group job records client-side into chronologically sorted Day, Week (Monday start), or Month buckets.
 * Preserves existing ISO date fallback behavior without mutating underlying job objects or aggregates.
 */
export const buildJobDateTrendSeries = (jobs = [], dateFieldOrGetter = 'order_date', granularity = 'month') => {
  const list = Array.isArray(jobs) ? jobs : [];
  const mode = DATE_TREND_GRANULARITIES.includes(granularity) ? granularity : 'month';
  const getter =
    typeof dateFieldOrGetter === 'function'
      ? dateFieldOrGetter
      : (job) => job?.[dateFieldOrGetter];

  const bucketMap = new Map();

  for (const job of list) {
    const iso = formatDateIso(getter(job));
    if (!iso) continue;

    const [y, m, d] = iso.split('-').map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) continue;

    let bucketKey;
    let label;
    let timestamp;

    if (mode === 'day') {
      timestamp = Date.UTC(y, m - 1, d);
      bucketKey = iso;
      label = `${String(d).padStart(2, '0')} ${TREND_MONTH_NAMES[m - 1]}`;
    } else if (mode === 'week') {
      const utcDate = new Date(Date.UTC(y, m - 1, d));
      const diffToMonday = (utcDate.getUTCDay() + 6) % 7;
      const mondayUtc = new Date(Date.UTC(y, m - 1, d - diffToMonday));
      timestamp = mondayUtc.getTime();
      const wy = mondayUtc.getUTCFullYear();
      const wm = mondayUtc.getUTCMonth();
      const wd = mondayUtc.getUTCDate();
      bucketKey = `${wy}-${String(wm + 1).padStart(2, '0')}-${String(wd).padStart(2, '0')}`;
      label = `Wk of ${String(wd).padStart(2, '0')} ${TREND_MONTH_NAMES[wm]}`;
    } else {
      timestamp = Date.UTC(y, m - 1, 1);
      bucketKey = `${y}-${String(m).padStart(2, '0')}`;
      label = `${TREND_MONTH_NAMES[m - 1]} ${y}`;
    }

    if (!bucketMap.has(bucketKey)) {
      bucketMap.set(bucketKey, {
        bucketKey,
        label,
        timestamp,
        job_count: 0,
        pcs_count: 0,
      });
    }
    const bucket = bucketMap.get(bucketKey);
    bucket.job_count += 1;
    bucket.pcs_count += Number(job?.job_pcs || 0);
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.timestamp - b.timestamp);
};

export const enrichPmsJobRow = ({
  job,
  bom = null,
  orderItem = null,
  orderRow = null,
  stageRows = [],
  vouchers = [],
  materials = [],
  lossBatches = [],
  costingRow = null,
  refDate = null,
} = {}) => {
  const normSched = {
    process_sequence: job.process_sequence || [],
    process_due_dates: job.process_due_dates || {},
    stage_schedule: stageRows.length > 0 ? stageRows : job.stage_schedule || [],
  };
  const seq = Array.isArray(normSched.process_sequence) ? normSched.process_sequence : [];
  const curIdx = Math.min(Math.max(0, Number(job.current_process_idx || 0)), Math.max(0, seq.length - 1));
  const upperStatus = String(job.status || '').toUpperCase();
  const isCosted = String(job.costing_status || '').toUpperCase() === 'POSTED' || Boolean(costingRow?.inventory_posted);
  const currentProcess = isCosted
    ? 'COSTING'
    : upperStatus === 'COMPLETED'
    ? 'COSTING'
    : seq[curIdx] || 'UNASSIGNED';

  const activeStageDue = resolveStageDueDate(
    { stage_schedule: normSched.stage_schedule, process_due_dates: normSched.process_due_dates },
    currentProcess
  );
  const targetReadyDate =
    formatDateIso(job.target_ready_date) ||
    deriveTargetReadyDate({
      stage_schedule: normSched.stage_schedule,
      process_due_dates: normSched.process_due_dates,
      del_date: job.del_date || orderItem?.del_date || orderRow?.del_date,
    }) ||
    null;
  const dueState = getStageDueStatus(activeStageDue || targetReadyDate, upperStatus === 'COMPLETED', refDate);

  const stoneBom =
    Array.isArray(job.stone_bom) && job.stone_bom.length > 0
      ? job.stone_bom
      : Array.isArray(orderItem?.stone_bom) && orderItem.stone_bom.length > 0
      ? orderItem.stone_bom
      : Array.isArray(bom?.stone_bom)
      ? bom.stone_bom
      : [];

  let stoneRequiredPcs = 0;
  const stoneLines = [];
  for (const s of stoneBom) {
    const p = Number(s?.pcs || 0);
    const ct = Number(s?.total_ct || p * Number(s?.wt_per_pcs || 0) || 0);
    stoneRequiredPcs += p;
    const desc = [s?.stone_type || s?.stone || s?.stone_sku, s?.shape, s?.quality || s?.clarity, s?.size]
      .filter(Boolean)
      .join('-');
    if (desc || p > 0) {
      stoneLines.push(`${desc || 'STONE'} (${p} pcs / ${ct.toFixed(2)} ct)`);
    }
  }

  let stoneIssuedPcs = 0;
  let stoneReturnedPcs = 0;
  let stoneUsedPcs = 0;
  let todayStoneUsedPcs = 0;
  let metalIssuedWt = 0;
  let metalReturnedWt = 0;
  let scrapWt = 0;
  let dustWt = 0;
  const todayIso = getTodayLocalIso(refDate);

  for (const m of materials) {
    const matType = String(m.material_type || 'METAL').toUpperCase();
    const act = String(m.action || 'ISSUE').toUpperCase();
    if (matType === 'STONE') {
      if (act === 'ISSUE') stoneIssuedPcs += Number(m.pcs || 0);
      else if (act === 'RETURN') stoneReturnedPcs += Number(m.pcs || 0);
      else if (act === 'USED' || act === 'BREAK' || act === 'LOST') {
        stoneUsedPcs += Number(m.pcs || 0);
        if (act === 'USED' && formatDateIso(m.created_at) === todayIso) {
          todayStoneUsedPcs += Number(m.pcs || 0);
        }
      }
    } else {
      if (act === 'ISSUE') metalIssuedWt += Number(m.gross_wt || m.net_wt || 0);
      else if (act === 'RETURN') {
        metalReturnedWt += Number(m.gross_wt || m.net_wt || 0);
        scrapWt += Number(m.scrap_wt || 0);
        dustWt += Number(m.dust_wt || 0);
      }
    }
  }

  const batchLossWt = lossBatches.reduce(
    (s, b) => s + Number(b.melting_loss_wt || 0) + Number(b.ghat_wastage_wt || 0) + Number(b.breakage_wt || 0),
    0
  );
  const txnLossWt = Math.max(0, metalIssuedWt - (metalReturnedWt + scrapWt + dustWt));
  const metalLossWt = Number((txnLossWt + batchLossWt).toFixed(3));

  const openStoneOnFloor = Math.max(0, stoneIssuedPcs - stoneReturnedPcs - stoneUsedPcs);
  const stonePendingIssuePcs = Math.max(0, stoneRequiredPcs - Math.max(0, stoneIssuedPcs - stoneReturnedPcs));
  const stonePendingSettingPcs =
    upperStatus === 'COMPLETED' ? 0 : Math.max(openStoneOnFloor, String(currentProcess).toUpperCase().startsWith('ST') ? stonePendingIssuePcs : 0);

  let stoneRequirementStatus = 'Stone Not Required';
  if (stoneRequiredPcs > 0) {
    if (stonePendingIssuePcs > 0) stoneRequirementStatus = 'Pending Issue';
    else if (openStoneOnFloor > 0 && upperStatus !== 'COMPLETED') stoneRequirementStatus = 'Pending Setting';
    else stoneRequirementStatus = 'Issued Complete';
  }

  const refNow = refDate instanceof Date ? refDate : new Date();
  const stageUpdatedAt = new Date(job.stage_updated_at || job.updated_at || job.created_at || refNow);
  const orderDateObj = new Date(job.order_date || orderRow?.order_date || job.created_at || refNow);
  const daysOnStage = Math.max(0, Math.floor((refNow.getTime() - stageUpdatedAt.getTime()) / 86400000));
  const orderDays = Math.max(0, Math.floor((refNow.getTime() - orderDateObj.getTime()) / 86400000));

  const explicitHold = upperStatus === 'HOLD' || upperStatus === 'ON_HOLD' || /hold/i.test(String(job.remarks || ''));
  const mfgStatus = isCosted
    ? 'COSTED'
    : upperStatus === 'COMPLETED'
    ? 'COMPLETED'
    : explicitHold || dueState.isOverdue || stonePendingIssuePcs > 0
    ? 'HOLD'
    : 'WORKING';

  let holdReason = 'Row Material Not Pending';
  if (mfgStatus === 'HOLD' || upperStatus !== 'COMPLETED') {
    if (String(currentProcess).toUpperCase() === 'CAD') holdReason = 'CAD Pending';
    else if (stonePendingIssuePcs > 0 && metalIssuedWt <= 0) holdReason = 'Pending for Metal & Stone';
    else if (stonePendingIssuePcs > 0) holdReason = 'Pending for Stone';
    else if (metalIssuedWt <= 0 && Number(job.gross_wt || 0) > 0) holdReason = 'Pending for Metal';
    else if (dueState.isOverdue) holdReason = 'Overdue P-Date';
  }

  let requiredAction = 'Ready to Advance';
  if (isCosted) requiredAction = 'Completed';
  else if (upperStatus === 'COMPLETED') requiredAction = 'Costing Pending';
  else if (dueState.isOverdue) requiredAction = 'Overdue Follow-up';
  else if (stonePendingIssuePcs > 0) requiredAction = 'Issue Stone';
  else if (metalIssuedWt <= 0) requiredAction = 'Issue Metal';
  else if (String(currentProcess).toUpperCase() === 'QC') requiredAction = 'QC Pending';

  const metalReqWt = Number(job.gross_wt || bom?.gross_wt || orderItem?.gross_wt || 0);
  const netMetalFloor = Math.max(0, metalIssuedWt - metalReturnedWt);
  const metalWipWt =
    upperStatus === 'COMPLETED' || isCosted
      ? 0
      : netMetalFloor > 0
      ? Number(netMetalFloor.toFixed(3))
      : Number(metalReqWt.toFixed(3));

  const purityLabel = String(bom?.fineness || orderItem?.fineness || job.metal || 'Uncategorized').trim() || 'Uncategorized';
  const itemCategory = String(bom?.category || job.item_name || 'Jewellery').trim() || 'Jewellery';
  const activeStageObj = (Array.isArray(normSched.stage_schedule) ? normSched.stage_schedule : []).find(
    (s) => String(s.process_code).toUpperCase() === String(currentProcess).toUpperCase()
  );

  const lastVoucher = vouchers.length > 0 ? vouchers[0] : null;
  const holdDays = mfgStatus === 'HOLD' ? Math.max(daysOnStage, 1) : 0;

  return {
    id: job.id,
    job_no: String(job.job_no || ''),
    order_no: job.order_no || orderRow?.order_no || '',
    order_date: formatDateIso(job.order_date || orderRow?.order_date) || null,
    prod_date: formatDateIso(job.prod_date || job.created_at) || null,
    target_ready_date: targetReadyDate,
    p_date: dueState.dueDate || null,
    is_overdue: Boolean(dueState.isOverdue),
    is_due_today: Boolean(dueState.isDueToday),
    due_label: dueState.label || '',
    sku: job.sku || '',
    design_no: String(bom?.design_no || orderItem?.design_no || job.sku || ''),
    item_name: job.item_name || bom?.item_name || job.sku || '',
    item_category: itemCategory,
    metal: job.metal || bom?.metal || 'Gold',
    purity_label: purityLabel,
    color: job.color || bom?.color || '',
    size: job.size || bom?.size || '',
    job_pcs: Math.max(1, Number(job.job_pcs || 1)),
    gross_wt: Number(metalReqWt.toFixed(3)),
    net_wt: Number(Number(job.net_wt || bom?.net_wt || 0).toFixed(3)),
    metal_required_wt: Number(metalReqWt.toFixed(3)),
    metal_wip_wt: metalWipWt,
    metal_loss_wt: metalLossWt,
    current_process: currentProcess,
    status: job.status || 'IN_PROGRESS',
    costing_status: job.costing_status || 'PENDING',
    costed_at: formatDateIso(costingRow?.posted_at || costingRow?.updated_at) || null,
    mfg_status: mfgStatus,
    hold_reason: holdReason,
    hold_days: holdDays,
    days_on_stage: daysOnStage,
    order_days: orderDays,
    priority: dueState.isOverdue ? 'Overdue' : dueState.isDueToday ? 'Due Today' : 'Normal',
    is_repair_job: Boolean(job.repair_flag || job.is_repair),
    repair_cycle: Number(job.repair_cycle || 0),
    stone_required_pcs: stoneRequiredPcs,
    stone_issued_pcs: stoneIssuedPcs,
    stone_pending_issue_pcs: stonePendingIssuePcs,
    stone_pending_setting_pcs: stonePendingSettingPcs,
    today_stone_used_pcs: todayStoneUsedPcs,
    stone_requirement_status: stoneRequirementStatus,
    stone_details_text: stoneLines.join('; '),
    required_action: requiredAction,
    remarks: job.remarks || '',
    active_stage_remark: activeStageObj?.process_remark || '',
    worker_name: lastVoucher?.worker_name || job.current_karigar || '',
    issue_timestamp: lastVoucher?.created_at || job.stage_updated_at || job.created_at || null,
    image_url: job.snap_url || (Array.isArray(bom?.images) && bom.images[0]) || '',
    client_id: job.client_id ?? null,
    client_code: job.client_code || null,
    client_name: job.client_name || 'Stock',
    order_type: orderRow?.order_type || 'Client Order',
    created_by_name: job.created_by_name || null,
    created_at: job.created_at || null,
    updated_by_name: job.updated_by_name || null,
    updated_at: job.updated_at || null,
  };
};
