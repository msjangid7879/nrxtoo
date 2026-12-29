export const formatDateIso = (val) => {
  if (!val) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return '';
  const y = parsed.getFullYear();
  const mo = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
};

export const getTodayLocalIso = (refDate = null) => {
  const now = refDate instanceof Date && !Number.isNaN(refDate.getTime()) ? refDate : new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const normalizeStageSchedule = ({
  process_sequence = [],
  process_due_dates = {},
  stage_schedule = [],
} = {}) => {
  const dueMap = {};
  if (process_due_dates && typeof process_due_dates === 'object' && !Array.isArray(process_due_dates)) {
    for (const [k, v] of Object.entries(process_due_dates)) {
      const code = String(k || '').trim();
      const iso = formatDateIso(v);
      if (code && iso) dueMap[code] = iso;
    }
  }

  let seqList = [];
  if (Array.isArray(stage_schedule) && stage_schedule.length > 0) {
    seqList = stage_schedule
      .map((row) => {
        if (typeof row === 'string') {
          return { code: row.trim(), due: dueMap[row.trim()] || null, remark: '', status: 'PENDING' };
        }
        const code = String(row?.process_code || row?.code || '').trim();
        const due = formatDateIso(row?.p_date ?? row?.stage_due_date ?? row?.due_date) || dueMap[code] || null;
        const remark = String(row?.process_remark ?? row?.remark ?? '').trim();
        const status = String(row?.stage_status ?? row?.status ?? 'PENDING').trim() || 'PENDING';
        return { code, due, remark, status };
      })
      .filter((r) => r.code);
  } else if (Array.isArray(process_sequence)) {
    seqList = process_sequence
      .map((item) => {
        if (item && typeof item === 'object') {
          const code = String(item.process_code || item.code || '').trim();
          const due = formatDateIso(item.p_date ?? item.stage_due_date ?? item.due_date) || dueMap[code] || null;
          const remark = String(item.process_remark ?? item.remark ?? '').trim();
          const status = String(item.stage_status ?? item.status ?? 'PENDING').trim() || 'PENDING';
          return { code, due, remark, status };
        }
        const code = String(item || '').trim();
        return { code, due: dueMap[code] || null, remark: '', status: 'PENDING' };
      })
      .filter((r) => r.code);
  }

  // Deduplicate stage codes while keeping explicit planner ordering
  const seen = new Set();
  const deduped = [];
  for (const s of seqList) {
    const key = s.code.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(s);
  }

  const processSequence = deduped.map((s) => s.code);
  const processDueDates = {};
  const stageSchedule = deduped.map((s, idx) => {
    if (s.due) processDueDates[s.code] = s.due;
    return {
      stage_order: idx + 1,
      process_code: s.code,
      p_date: s.due || null,
      stage_due_date: s.due || null,
      process_remark: s.remark || '',
      stage_status: s.status || 'PENDING',
    };
  });

  return {
    processSequence,
    processDueDates,
    stageSchedule,
  };
};

export const deriveTargetReadyDate = ({
  stage_schedule = [],
  stages = [],
  process_due_dates = {},
  del_date = null,
  due_date = null,
  tentative_pdate = null,
  target_ready_date = null,
} = {}) => {
  let maxStageIso = '';
  const inspectDate = (raw) => {
    const iso = formatDateIso(raw);
    if (iso && iso > maxStageIso) maxStageIso = iso;
  };
  const stageRows =
    Array.isArray(stage_schedule) && stage_schedule.length > 0
      ? stage_schedule
      : Array.isArray(stages)
      ? stages
      : [];
  for (const s of stageRows) {
    inspectDate(s?.p_date ?? s?.stage_due_date ?? s?.due_date);
  }
  if (process_due_dates && typeof process_due_dates === 'object' && !Array.isArray(process_due_dates)) {
    for (const v of Object.values(process_due_dates)) {
      inspectDate(v);
    }
  }
  if (maxStageIso) return maxStageIso;
  return (
    formatDateIso(del_date) ||
    formatDateIso(due_date) ||
    formatDateIso(tentative_pdate) ||
    formatDateIso(target_ready_date) ||
    null
  );
};

export const resolveStageDueDate = (job, processCode) => {
  if (!job || !processCode) return '';
  const target = String(processCode).trim().toUpperCase();
  const stageList = Array.isArray(job.stage_schedule) && job.stage_schedule.length > 0
    ? job.stage_schedule
    : Array.isArray(job.stages)
    ? job.stages
    : [];
  if (stageList.length > 0) {
    const hit = stageList.find(
      (s) => String(s?.process_code || '').trim().toUpperCase() === target
    );
    const hitIso = formatDateIso(hit?.p_date ?? hit?.stage_due_date ?? hit?.due_date);
    if (hitIso) return hitIso;
  }
  if (job.process_due_dates && typeof job.process_due_dates === 'object') {
    for (const [k, v] of Object.entries(job.process_due_dates)) {
      if (String(k || '').trim().toUpperCase() === target && v) {
        return formatDateIso(v);
      }
    }
  }
  return '';
};

export const getStageDueStatus = (dueDateVal, isStageCompleted = false, refDate = null) => {
  const dueIso = formatDateIso(dueDateVal);
  if (!dueIso) {
    return { dueDate: null, label: '', isOverdue: false, isDueToday: false };
  }
  const todayIso = getTodayLocalIso(refDate);
  const isOverdue = !isStageCompleted && dueIso < todayIso;
  const isDueToday = !isStageCompleted && dueIso === todayIso;
  const label = isOverdue
    ? `Overdue (${dueIso})`
    : isDueToday
      ? `Due Today (${dueIso})`
      : `Due ${dueIso}`;
  return {
    dueDate: dueIso,
    label,
    isOverdue,
    isDueToday,
  };
};
