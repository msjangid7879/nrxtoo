/**
 * Shared pure utilities for PND / WIP Register filtering, process filter pills,
 * status highlighting, totals calculation, and Job Status drill-down breakdowns.
 * Zero side effects; safe for both backend verification and React UI.
 */

export const CORE_PROCESS_PILL_ORDER = [
  { key: 'ALL', label: 'ALL', aliases: [] },
  { key: 'BG', label: 'BG', aliases: ['BG', 'BAGGING', 'BAGGING[ST]', 'BAGGING[DI]'] },
  { key: 'CAD', label: 'CAD', aliases: ['CAD', 'CADCAM'] },
  { key: 'CPX', label: 'CPX', aliases: ['CPX', 'WAX', 'CAM'] },
  { key: 'CASTING', label: 'CASTING', aliases: ['CASTING', 'CA', 'CAST'] },
  { key: 'GRINDING', label: 'GRINDING', aliases: ['GRINDING', 'GD', 'GR', 'GRIND'] },
  { key: 'FILING', label: 'FILING', aliases: ['FILING', 'FL', 'FIL', 'GHAT'] },
  { key: 'SETTING', label: 'SETTING', aliases: ['SETTING', 'ST', 'SET'] },
  { key: 'QC', label: 'QC', aliases: ['QC', 'QUALITY'] },
  { key: 'COSTING', label: 'COSTING', aliases: ['COSTING'] },
];

const ALIAS_TO_CANONICAL = (() => {
  const map = new Map();
  for (const def of CORE_PROCESS_PILL_ORDER) {
    if (def.key === 'ALL') continue;
    map.set(def.key, def.key);
    for (const a of def.aliases) {
      map.set(String(a).toUpperCase(), def.key);
    }
  }
  return map;
})();

export function normalizeProcessKey(code, name = '') {
  const c = String(code || '').trim().toUpperCase();
  if (ALIAS_TO_CANONICAL.has(c)) return ALIAS_TO_CANONICAL.get(c);
  const n = String(name || '').trim().toUpperCase();
  if (n.includes('CAST')) return 'CASTING';
  if (n.includes('GRIND')) return 'GRINDING';
  if (n.includes('FIL')) return 'FILING';
  if (n.includes('SET')) return 'SETTING';
  if (n.includes('BAG')) return 'BG';
  if (n.includes('CAD')) return 'CAD';
  if (n.includes('CPX')) return 'CPX';
  if (n === 'QC' || n.includes('QUALITY CHECK')) return 'QC';
  if (n.includes('COST')) return 'COSTING';
  return c || '';
}

export function matchesProcessPill(row, pillKey) {
  const key = String(pillKey || 'ALL').trim().toUpperCase();
  if (!key || key === 'ALL') return true;
  if (key === 'COSTING') {
    return (
      normalizeProcessKey(row?.process_code, row?.process_name) === 'COSTING' ||
      String(row?.costing_status || '').toUpperCase() === 'POSTED' ||
      String(row?.job_status || '').toUpperCase() === 'COMPLETED'
    );
  }
  const rowCode = String(row?.process_code || '').trim().toUpperCase();
  if (rowCode === key) return true;
  const canonicalRow = normalizeProcessKey(row?.process_code, row?.process_name);
  return canonicalRow === key;
}

export function buildProcessFilterPills(rows = [], processes = []) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const safeProcs = Array.isArray(processes) ? processes : [];

  const coreKeys = new Set(CORE_PROCESS_PILL_ORDER.map((p) => p.key));
  const extraKeys = [];
  const seenExtra = new Set();

  for (const proc of safeProcs) {
    const rawCode = String(proc?.code || '').trim().toUpperCase();
    if (!rawCode) continue;
    const canon = normalizeProcessKey(rawCode, proc?.name);
    if (!coreKeys.has(rawCode) && !coreKeys.has(canon) && !seenExtra.has(rawCode)) {
      seenExtra.add(rawCode);
      extraKeys.push({ key: rawCode, label: rawCode, aliases: [rawCode] });
    }
  }
  for (const r of safeRows) {
    const rawCode = String(r?.process_code || '').trim().toUpperCase();
    if (!rawCode) continue;
    const canon = normalizeProcessKey(rawCode, r?.process_name);
    if (!coreKeys.has(rawCode) && !coreKeys.has(canon) && !seenExtra.has(rawCode)) {
      seenExtra.add(rawCode);
      extraKeys.push({ key: rawCode, label: rawCode, aliases: [rawCode] });
    }
  }

  // Place extra shop-defined stages cleanly right before QC / COSTING
  const baseStart = CORE_PROCESS_PILL_ORDER.slice(0, CORE_PROCESS_PILL_ORDER.length - 2);
  const baseEnd = CORE_PROCESS_PILL_ORDER.slice(CORE_PROCESS_PILL_ORDER.length - 2);
  const orderedDefs = [...baseStart, ...extraKeys, ...baseEnd];

  return orderedDefs.map((def) => {
    const count =
      def.key === 'ALL'
        ? safeRows.length
        : safeRows.filter((row) => matchesProcessPill(row, def.key)).length;
    return {
      key: def.key,
      label: def.label,
      count,
    };
  });
}

function toDayIso(value) {
  if (!value) return '';
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function applyPndWipBaseFilters(rows = [], filters = {}) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const {
    preset = 'WIP',
    orderNo = '',
    sku = '',
    client = '',
    dateFrom = '',
    dateTo = '',
    search = '',
    canShowNames = false,
  } = filters;

  const qOrder = String(orderNo || '').trim().toLowerCase();
  const qSku = String(sku || '').trim().toLowerCase();
  const qClient = String(client || '').trim().toLowerCase();
  const qSearch = String(search || '').trim().toLowerCase();
  const fromIso = toDayIso(dateFrom);
  const toIso = toDayIso(dateTo);

  return safeRows.filter((r) => {
    // 1. Preset / status bucket
    if (preset === 'WIP' && r.stage_status !== 'WIP') return false;
    if (preset === 'PENDING' && r.stage_status !== 'PENDING') return false;
    if (preset === 'OVERDUE' && !r.is_overdue) return false;
    if (preset === 'ISSUE' && (!r.issue_voucher || r.issue_voucher === '—')) return false;
    if (preset === 'RETURN' && (!r.return_voucher || r.return_voucher === '—')) return false;
    if (preset === 'QC' && !String(r.qc_status || '').trim() && normalizeProcessKey(r.process_code) !== 'QC') return false;
    if (preset === 'HOLD' && !r.is_hold) return false;
    if (preset === 'REPAIR' && !r.repair_flag) return false;
    if (
      preset === 'COSTING' &&
      String(r.costing_status || '').toUpperCase() !== 'POSTED' &&
      String(r.job_status || '').toUpperCase() !== 'COMPLETED'
    ) {
      return false;
    }

    // 2. Order No
    if (qOrder) {
      const ordStr = String(r.order_no || '').toLowerCase();
      if (!ordStr.includes(qOrder)) return false;
    }

    // 3. SKU
    if (qSku) {
      const skuStr = `${r.sku || ''} ${r.item_name || ''}`.toLowerCase();
      if (!skuStr.includes(qSku)) return false;
    }

    // 4. Client (respects canShowNames RBAC masking)
    if (qClient) {
      const clientHay = canShowNames
        ? `${r.client_code || ''} ${r.client_name || ''}`.toLowerCase()
        : String(r.client_code || '').toLowerCase();
      if (!clientHay.includes(qClient)) return false;
    }

    // 5. Date Range against P-Date / Target Ready / Order Date / Created At
    if (fromIso || toIso) {
      const rowDay =
        toDayIso(r.p_date) ||
        toDayIso(r.target_ready_date) ||
        toDayIso(r.ord_date) ||
        toDayIso(r.created_at);
      if (!rowDay) return false;
      if (fromIso && rowDay < fromIso) return false;
      if (toIso && rowDay > toIso) return false;
    }

    // 6. General search
    if (qSearch) {
      const clientPart = canShowNames ? `${r.client_code || ''} ${r.client_name || ''}` : String(r.client_code || '');
      const hay = [
        r.job_no,
        `#${r.job_no}`,
        r.sku,
        r.item_name,
        r.order_no,
        r.process_code,
        r.process_name,
        r.worker_name,
        r.issue_voucher,
        r.return_voucher,
        r.process_remark,
        clientPart,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(qSearch)) return false;
    }

    return true;
  });
}

export function filterPndWipRegisterRows(rows = [], filters = {}) {
  const base = applyPndWipBaseFilters(rows, filters);
  const processCode = filters?.processCode || 'ALL';
  if (!processCode || processCode === 'ALL') return base;
  return base.filter((r) => matchesProcessPill(r, processCode));
}

export function computePndWipTotals(rows = []) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const seenJobs = new Set();
  let pcs = 0;
  let grossWt = 0;
  let netWt = 0;
  let metalWt = 0;
  let issGrossWt = 0;
  let retGrossWt = 0;
  let scrapWt = 0;
  let dustWt = 0;
  let lossWt = 0;
  let overdueCount = 0;
  let holdCount = 0;
  let repairCount = 0;

  for (const r of safeRows) {
    const jobKey = String(r.job_id || r.job_no || r.row_id || '');
    if (jobKey && !seenJobs.has(jobKey)) {
      seenJobs.add(jobKey);
      pcs += Number(r.job_pcs || 0);
      grossWt += Number(r.job_gross_wt || 0);
      netWt += Number(r.job_net_wt || 0);
      metalWt += Number(r.metal_wt ?? r.job_net_wt ?? 0);
      if (r.is_hold) holdCount += 1;
      if (r.repair_flag) repairCount += 1;
    }
    issGrossWt += Number(r.iss_gross_wt || 0);
    retGrossWt += Number(r.ret_gross_wt || 0);
    scrapWt += Number(r.scrap_wt || 0);
    dustWt += Number(r.dust_wt || 0);
    lossWt += Number(r.loss_wt || 0);
    if (r.is_overdue) overdueCount += 1;
  }

  return {
    rowCount: safeRows.length,
    distinctJobs: seenJobs.size,
    pcs,
    grossWt: Number(grossWt.toFixed(3)),
    netWt: Number(netWt.toFixed(3)),
    metalWt: Number(metalWt.toFixed(3)),
    issGrossWt: Number(issGrossWt.toFixed(3)),
    retGrossWt: Number(retGrossWt.toFixed(3)),
    scrapWt: Number(scrapWt.toFixed(3)),
    dustWt: Number(dustWt.toFixed(3)),
    lossWt: Number(lossWt.toFixed(3)),
    overdueCount,
    holdCount,
    repairCount,
  };
}

export function getRegisterRowHighlight(row = {}) {
  const jobStatus = String(row.job_status || '').toUpperCase();
  const stageStatus = String(row.stage_status || '').toUpperCase();
  if (row.is_hold || jobStatus === 'QC_HOLD' || jobStatus === 'HOLD') {
    return {
      tone: 'hold',
      rowClass: 'bg-amber-50/75 hover:bg-amber-100/70',
      badgeLabel: 'HOLD',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    };
  }
  if (row.is_overdue && stageStatus !== 'COMPLETED') {
    return {
      tone: 'overdue',
      rowClass: 'bg-rose-50/80 hover:bg-rose-100/75',
      badgeLabel: 'OVERDUE',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    };
  }
  if (row.repair_flag) {
    return {
      tone: 'repair',
      rowClass: 'bg-violet-50/55 hover:bg-violet-100/65',
      badgeLabel: `REPAIR #${Math.max(1, Number(row.repair_cycle || 1))}`,
      badgeClass: 'bg-violet-100 text-violet-900 border-violet-300',
    };
  }
  if (row.is_due_today && stageStatus !== 'COMPLETED') {
    return {
      tone: 'due_today',
      rowClass: 'bg-amber-50/45 hover:bg-amber-100/50',
      badgeLabel: 'DUE TODAY',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    };
  }
  if (stageStatus === 'COMPLETED' || jobStatus === 'COMPLETED') {
    return {
      tone: 'completed',
      rowClass: 'bg-emerald-50/25 hover:bg-emerald-50/55',
      badgeLabel: row.costing_status === 'POSTED' ? 'COSTED' : 'COMPLETED',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    };
  }
  return {
    tone: 'normal',
    rowClass: 'hover:bg-neutral-50/90',
    badgeLabel: stageStatus || 'WIP',
    badgeClass: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  };
}

export function extractSkuImageList(rowOrJob = {}, boms = []) {
  const urls = [];
  const seen = new Set();
  const pushUrl = (raw) => {
    const val = typeof raw === 'string' ? raw.trim() : String(raw?.url || raw?.file_url || raw?.storage_key || '').trim();
    if (!val || seen.has(val)) return;
    seen.add(val);
    urls.push(val);
  };

  if (Array.isArray(rowOrJob?.sku_images)) {
    rowOrJob.sku_images.forEach(pushUrl);
  }
  if (Array.isArray(rowOrJob?.images)) {
    rowOrJob.images.forEach(pushUrl);
  }

  const skuKey = String(rowOrJob?.sku || '').trim().toLowerCase();
  if (skuKey && Array.isArray(boms)) {
    const matched = boms.find((b) => String(b?.sku || '').trim().toLowerCase() === skuKey);
    if (matched && Array.isArray(matched.images)) {
      matched.images.forEach(pushUrl);
    }
  }

  pushUrl(rowOrJob?.snap_url);
  pushUrl(rowOrJob?.image_url);

  return urls.map((rawUrl, idx) => ({
    rawUrl,
    label: idx === 0 ? `${rowOrJob?.sku || 'SKU'}` : `${rowOrJob?.sku || 'SKU'}_${idx}`,
    index: idx,
  }));
}

function normalizeMaterialKey(code, name, size = '') {
  const c = String(code || '').trim().toUpperCase();
  const n = String(name || '').trim().toUpperCase();
  const s = String(size || '').trim().toUpperCase();
  if (c) return `${c}::${s}`;
  return `${n}::${s}`;
}

export function buildStoneComponentBreakdown({
  job = {},
  matchedBom = null,
  materials = [],
} = {}) {
  const jobPcs = Math.max(1, Number(job?.job_pcs || job?.ord_pcs || 1));
  const safeMaterials = Array.isArray(materials) ? materials : [];

  // 1. STONES: BOM stone_bom vs floor job_card_materials (material_type === 'STONE')
  const stoneMap = new Map();
  const bomStones = Array.isArray(matchedBom?.stone_bom) ? matchedBom.stone_bom : [];
  for (const s of bomStones) {
    const code = s.stone_sku || s.item_code || '';
    const name = s.stone_name || s.type || s.name || 'Stone';
    const size = s.size || '';
    const key = normalizeMaterialKey(code, name, size);
    const reqPcs = Number(s.pcs || 0) * jobPcs;
    const reqCts = Number(s.wt_cts ?? s.carat_wt ?? 0) * jobPcs;
    const reqGms = Number(s.wt_gms ?? s.weight_g ?? (reqCts * 0.2)) * (s.wt_gms != null || s.weight_g != null ? jobPcs : 1);
    const existing = stoneMap.get(key) || {
      key,
      code: code || '—',
      name,
      shape: s.shape || '—',
      size: size || '—',
      quality: [s.quality, s.color].filter(Boolean).join(' ') || '—',
      req_pcs: 0,
      req_cts: 0,
      req_gms: 0,
      iss_pcs: 0,
      iss_cts: 0,
      iss_gms: 0,
      ret_pcs: 0,
      ret_cts: 0,
      ret_gms: 0,
      source: 'BOM',
    };
    existing.req_pcs += reqPcs;
    existing.req_cts += reqCts;
    existing.req_gms += reqGms;
    stoneMap.set(key, existing);
  }

  for (const m of safeMaterials) {
    if (String(m.material_type || '').toUpperCase() !== 'STONE') continue;
    const code = m.item_code || m.stone_sku || '';
    const name = m.item_name || m.stone_name || 'Stone';
    const size = m.size || '';
    const key = normalizeMaterialKey(code, name, size);
    const pcs = Number(m.pcs || m.qty || 0);
    const cts = Number(m.stone_wt_ct ?? m.carat_wt ?? 0);
    const gms = Number(m.gross_wt || m.net_wt || 0) || (cts > 0 ? cts * 0.2 : 0);
    const action = String(m.action || m.txn_type || '').toUpperCase();

    const existing = stoneMap.get(key) || {
      key,
      code: code || '—',
      name,
      shape: m.shape || '—',
      size: size || '—',
      quality: [m.quality, m.color].filter(Boolean).join(' ') || '—',
      req_pcs: 0,
      req_cts: 0,
      req_gms: 0,
      iss_pcs: 0,
      iss_cts: 0,
      iss_gms: 0,
      ret_pcs: 0,
      ret_cts: 0,
      ret_gms: 0,
      source: 'FLOOR_ADHOC',
    };
    if (action === 'RETURN') {
      existing.ret_pcs += pcs;
      existing.ret_cts += cts;
      existing.ret_gms += gms;
    } else {
      existing.iss_pcs += pcs;
      existing.iss_cts += cts;
      existing.iss_gms += gms;
    }
    stoneMap.set(key, existing);
  }

  const stoneRows = Array.from(stoneMap.values()).map((r) => {
    const netIssPcs = Math.max(0, r.iss_pcs - r.ret_pcs);
    const netIssCts = Math.max(0, r.iss_cts - r.ret_cts);
    const netIssGms = Math.max(0, r.iss_gms - r.ret_gms);
    return {
      ...r,
      req_pcs: Number(r.req_pcs.toFixed(0)),
      req_cts: Number(r.req_cts.toFixed(3)),
      req_gms: Number(r.req_gms.toFixed(3)),
      iss_pcs: Number(r.iss_pcs.toFixed(0)),
      iss_cts: Number(r.iss_cts.toFixed(3)),
      iss_gms: Number(r.iss_gms.toFixed(3)),
      ret_pcs: Number(r.ret_pcs.toFixed(0)),
      ret_cts: Number(r.ret_cts.toFixed(3)),
      ret_gms: Number(r.ret_gms.toFixed(3)),
      bal_pcs: Number((r.req_pcs - netIssPcs).toFixed(0)),
      bal_cts: Number((r.req_cts - netIssCts).toFixed(3)),
      bal_gms: Number((r.req_gms - netIssGms).toFixed(3)),
    };
  });

  const stoneTotals = stoneRows.reduce(
    (acc, r) => ({
      req_pcs: acc.req_pcs + r.req_pcs,
      req_cts: Number((acc.req_cts + r.req_cts).toFixed(3)),
      req_gms: Number((acc.req_gms + r.req_gms).toFixed(3)),
      iss_pcs: acc.iss_pcs + r.iss_pcs,
      iss_cts: Number((acc.iss_cts + r.iss_cts).toFixed(3)),
      iss_gms: Number((acc.iss_gms + r.iss_gms).toFixed(3)),
      ret_pcs: acc.ret_pcs + r.ret_pcs,
      ret_cts: Number((acc.ret_cts + r.ret_cts).toFixed(3)),
      ret_gms: Number((acc.ret_gms + r.ret_gms).toFixed(3)),
      bal_pcs: acc.bal_pcs + r.bal_pcs,
      bal_cts: Number((acc.bal_cts + r.bal_cts).toFixed(3)),
      bal_gms: Number((acc.bal_gms + r.bal_gms).toFixed(3)),
    }),
    { req_pcs: 0, req_cts: 0, req_gms: 0, iss_pcs: 0, iss_cts: 0, iss_gms: 0, ret_pcs: 0, ret_cts: 0, ret_gms: 0, bal_pcs: 0, bal_cts: 0, bal_gms: 0 }
  );

  // 2. COMPONENTS & EXTERNAL METAL
  const compMap = new Map();
  const bomComps = Array.isArray(matchedBom?.component_bom) ? matchedBom.component_bom : [];
  for (const c of bomComps) {
    const code = c.comp_sku || c.item_code || '';
    const name = c.component_name || c.item_name || c.name || 'Component';
    const key = normalizeMaterialKey(code, name, '');
    const reqPcs = Number(c.pcs || 1) * jobPcs;
    const reqWt = Number(c.wt_gms ?? c.weight_g ?? 0) * jobPcs;
    const existing = compMap.get(key) || {
      key,
      code: code || '—',
      name,
      metal: c.metal || c.purity || '—',
      req_pcs: 0,
      req_wt: 0,
      iss_pcs: 0,
      iss_wt: 0,
      ret_pcs: 0,
      ret_wt: 0,
      source: 'BOM',
    };
    existing.req_pcs += reqPcs;
    existing.req_wt += reqWt;
    compMap.set(key, existing);
  }

  for (const m of safeMaterials) {
    const mt = String(m.material_type || '').toUpperCase();
    if (mt === 'STONE' || mt === 'TOOL') continue;
    const code = m.item_code || '';
    const name = m.item_name || 'Component / Metal';
    const key = normalizeMaterialKey(code, name, '');
    const pcs = Number(m.pcs || m.qty || 0);
    const wt = Number(m.net_wt || m.gross_wt || 0);
    const existing = compMap.get(key) || {
      key,
      code: code || '—',
      name,
      metal: m.purity || m.metal || '—',
      req_pcs: 0,
      req_wt: 0,
      iss_pcs: 0,
      iss_wt: 0,
      ret_pcs: 0,
      ret_wt: 0,
      source: 'FLOOR_ADHOC',
    };
    const action = String(m.action || m.txn_type || '').toUpperCase();
    if (action === 'RETURN') {
      existing.ret_pcs += pcs;
      existing.ret_wt += wt;
    } else {
      existing.iss_pcs += pcs;
      existing.iss_wt += wt;
    }
    compMap.set(key, existing);
  }

  const componentRows = Array.from(compMap.values()).map((r) => {
    const netIssPcs = Math.max(0, r.iss_pcs - r.ret_pcs);
    const netIssWt = Math.max(0, r.iss_wt - r.ret_wt);
    return {
      ...r,
      req_pcs: Number(r.req_pcs.toFixed(0)),
      req_wt: Number(r.req_wt.toFixed(3)),
      iss_pcs: Number(r.iss_pcs.toFixed(0)),
      iss_wt: Number(r.iss_wt.toFixed(3)),
      ret_pcs: Number(r.ret_pcs.toFixed(0)),
      ret_wt: Number(r.ret_wt.toFixed(3)),
      bal_pcs: Number((r.req_pcs - netIssPcs).toFixed(0)),
      bal_wt: Number((r.req_wt - netIssWt).toFixed(3)),
    };
  });

  const componentTotals = componentRows.reduce(
    (acc, r) => ({
      req_pcs: acc.req_pcs + r.req_pcs,
      req_wt: Number((acc.req_wt + r.req_wt).toFixed(3)),
      iss_pcs: acc.iss_pcs + r.iss_pcs,
      iss_wt: Number((acc.iss_wt + r.iss_wt).toFixed(3)),
      ret_pcs: acc.ret_pcs + r.ret_pcs,
      ret_wt: Number((acc.ret_wt + r.ret_wt).toFixed(3)),
      bal_pcs: acc.bal_pcs + r.bal_pcs,
      bal_wt: Number((acc.bal_wt + r.bal_wt).toFixed(3)),
    }),
    { req_pcs: 0, req_wt: 0, iss_pcs: 0, iss_wt: 0, ret_pcs: 0, ret_wt: 0, bal_pcs: 0, bal_wt: 0 }
  );

  return {
    stones: { rows: stoneRows, totals: stoneTotals },
    components: { rows: componentRows, totals: componentTotals },
  };
}

export function buildStageExecutionMatrix({
  job = {},
  vouchers = [],
  materials = [],
  processes = [],
  defaultAllowLossPct = 0,
} = {}) {
  const seq = Array.isArray(job?.process_sequence) ? job.process_sequence : [];
  const curIdx = Number(job?.current_process_idx || 0);
  const safeVouchers = Array.isArray(vouchers) ? vouchers : [];
  const safeMaterials = Array.isArray(materials) ? materials : [];
  const safeProcesses = Array.isArray(processes) ? processes : [];
  const stageSched = Array.isArray(job?.stage_schedule) ? job.stage_schedule : [];
  const dueMap = job?.process_due_dates && typeof job.process_due_dates === 'object' ? job.process_due_dates : {};

  return seq.map((code, idx) => {
    const pInfo = safeProcesses.find((p) => String(p.code).toUpperCase() === String(code).toUpperCase());
    const schedRow = stageSched.find((s) => String(s.process_code).toUpperCase() === String(code).toUpperCase()) || {};
    const stageVouchers = safeVouchers.filter((v) => String(v.stage_name || '').toUpperCase() === String(code).toUpperCase());
    const issV = stageVouchers.find((v) => v.voucher_type === 'ISSUE') || null;
    const retV = stageVouchers.find((v) => v.voucher_type === 'RETURN') || null;

    const vIds = new Set(stageVouchers.map((v) => v.id));
    const stageMats = safeMaterials.filter((m) => vIds.has(m.voucher_id));
    const issMats = stageMats.filter((m) => {
      const act = String(m.action || m.txn_type || '').toUpperCase();
      return act === 'ISSUE' || (issV && m.voucher_id === issV.id && !act);
    });
    const retMats = stageMats.filter((m) => {
      const act = String(m.action || m.txn_type || '').toUpperCase();
      return act === 'RETURN' || (retV && m.voucher_id === retV.id && !act);
    });

    const issGross = issMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
    const issNet = issMats.reduce((s, m) => s + Number(m.net_wt || 0), 0);
    const issPcs = issMats.reduce((s, m) => s + Number(m.pcs || 0), 0);
    const retGross = retMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
    const retNet = retMats.reduce((s, m) => s + Number(m.net_wt || 0), 0);
    const retPcs = retMats.reduce((s, m) => s + Number(m.pcs || 0), 0);
    const scrap = retMats.reduce((s, m) => s + Number(m.scrap_wt || 0), 0);
    const dust = retMats.reduce((s, m) => s + Number(m.dust_wt || 0), 0);
    const lossWt = Math.max(0, issGross - (retGross + scrap + dust));
    const lossPct = issGross > 0 ? Number(((lossWt / issGross) * 100).toFixed(2)) : 0;

    let status = 'PENDING';
    if (String(job.status || '').toUpperCase() === 'COMPLETED' || idx < curIdx) status = 'COMPLETED';
    else if (String(job.status || '').toUpperCase() === 'QC_HOLD' && idx === curIdx) status = 'HOLD';
    else if (idx === curIdx) status = 'WIP';

    const pDate = schedRow.p_date || schedRow.stage_due_date || dueMap[code] || '';
    const allowPct = Number(schedRow.allow_loss_pct ?? pInfo?.default_loss_pct ?? defaultAllowLossPct ?? 0);

    return {
      sno: idx + 1,
      process_code: code,
      process_name: pInfo?.name || code,
      p_date: pDate ? String(pDate).slice(0, 10) : '',
      karigar_name: retV?.worker_name || issV?.worker_name || schedRow.karigar_name || '—',
      in_date: issV?.created_at || null,
      out_date: retV?.created_at || null,
      issue_voucher: issV?.voucher_no || '—',
      return_voucher: retV?.voucher_no || '—',
      pcs: retPcs > 0 ? retPcs : issPcs > 0 ? issPcs : Number(job.job_pcs || 1),
      iss_gross_wt: Number(issGross.toFixed(3)),
      ret_gross_wt: Number(retGross.toFixed(3)),
      gross_wt: Number((retGross > 0 ? retGross : issGross).toFixed(3)),
      net_wt: Number((retNet > 0 ? retNet : issNet).toFixed(3)),
      loss_wt: Number(lossWt.toFixed(3)),
      loss_pct: lossPct,
      allow_pct: allowPct,
      over_loss: allowPct > 0 && lossPct > allowPct,
      process_remark: schedRow.process_remark || '',
      status,
    };
  });
}
