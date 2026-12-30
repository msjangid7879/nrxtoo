/**
 * Shared pure utilities for Multi-Job Stage Issue & Return Vouchers
 * (Jewellery Production / production?tab=floor).
 * Zero side effects; safe for both backend API controllers/tests and React UI.
 */

export function round3(n) {
  return Number(Number(n || 0).toFixed(3));
}

export function round2(n) {
  return Number(Number(n || 0).toFixed(2));
}

export function computeJobSubgridSummary(row = {}) {
  const metals = Array.isArray(row.metals) ? row.metals : [];
  const stones = Array.isArray(row.stones) ? row.stones : [];
  const components = Array.isArray(row.components) ? row.components : [];

  const metalPcs = metals.reduce((s, m) => s + Number(m.pcs || 0), 0);
  const metalGrossWt = metals.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
  const metalNetWt = metals.reduce((s, m) => s + Number(m.net_wt ?? m.gross_wt ?? 0), 0);
  const metalScrapWt = metals.reduce((s, m) => s + Number(m.scrap_wt || 0), 0);
  const metalDustWt = metals.reduce((s, m) => s + Number(m.dust_wt || 0), 0);

  const stonePcs = stones.reduce((s, st) => s + Number(st.pcs || 0), 0);
  const stoneCts = stones.reduce((s, st) => s + Number(st.stone_wt_ct ?? st.carat_wt ?? 0), 0);
  const stoneGrossWt = stones.reduce((s, st) => {
    const cts = Number(st.stone_wt_ct ?? st.carat_wt ?? 0);
    const gms = st.gross_wt != null && st.gross_wt !== '' ? Number(st.gross_wt) : cts * 0.2;
    return s + gms;
  }, 0);

  const compPcs = components.reduce((s, c) => s + Number(c.pcs || 0), 0);
  const compWt = components.reduce((s, c) => s + Number(c.gross_wt ?? c.net_wt ?? 0), 0);

  return {
    metalPcs,
    metalGrossWt: round3(metalGrossWt),
    metalNetWt: round3(metalNetWt),
    metalScrapWt: round3(metalScrapWt),
    metalDustWt: round3(metalDustWt),
    stonePcs,
    stoneCts: round3(stoneCts),
    stoneGrossWt: round3(stoneGrossWt),
    compPcs,
    compWt: round3(compWt),
  };
}

export function normalizeStageVoucherRow(row = {}, voucherType = 'ISSUE', defaultAllowLossPct = 0) {
  const type = String(voucherType || 'ISSUE').toUpperCase() === 'RETURN' ? 'RETURN' : 'ISSUE';
  const sub = computeJobSubgridSummary(row);
  const pcs = Math.max(1, parseInt(row.pcs ?? 1, 10) || 1);

  const subGross = sub.metalGrossWt + sub.stoneGrossWt + sub.compWt;
  const rawGross =
    row.gross_wt !== undefined && row.gross_wt !== '' && Number(row.gross_wt) > 0
      ? Number(row.gross_wt)
      : subGross > 0
      ? subGross
      : Number(row.gross_wt || 0);
  const grossWt = round3(Math.max(0, rawGross));

  const inferredNetFromSub = sub.metalNetWt + sub.compWt;
  const defaultNet =
    row.net_wt !== undefined && row.net_wt !== '' && Number(row.net_wt) >= 0
      ? Number(row.net_wt)
      : inferredNetFromSub > 0
      ? inferredNetFromSub
      : Math.max(0, grossWt - sub.stoneGrossWt);
  const netWt = round3(Math.max(0, Math.min(grossWt > 0 ? grossWt : defaultNet, defaultNet)));

  const scrapWt = round3(Math.max(0, Number(row.scrap_wt ?? sub.metalScrapWt ?? 0)));
  const dustWt = round3(Math.max(0, Number(row.dust_wt ?? sub.metalDustWt ?? 0)));
  const issuedBaseWt = round3(Math.max(0, Number(row.issued_base_wt || 0)));

  let lossWt = 0;
  let lossPct = 0;
  if (type === 'RETURN') {
    if (issuedBaseWt > 0) {
      lossWt = round3(Math.max(0, issuedBaseWt - (grossWt + scrapWt + dustWt)));
      lossPct = round2((lossWt / issuedBaseWt) * 100);
    } else if (row.loss_wt !== undefined && row.loss_wt !== '') {
      lossWt = round3(Math.max(0, Number(row.loss_wt || 0)));
      const denom = grossWt + scrapWt + dustWt + lossWt;
      lossPct = denom > 0 ? round2((lossWt / denom) * 100) : 0;
    }
  }

  const allowLossPct = round2(Math.max(0, Number(row.allow_loss_pct ?? defaultAllowLossPct ?? 0)));
  const overLoss = type === 'RETURN' && allowLossPct > 0 && lossPct > allowLossPct;

  const labourRate = round2(Math.max(0, Number(row.labour_rate || 0)));
  const rawLabourAmt = row.labour_amt !== undefined && row.labour_amt !== '' ? Number(row.labour_amt) : null;
  const labourAmt = round2(rawLabourAmt !== null ? Math.max(0, rawLabourAmt) : labourRate * pcs);

  return {
    ...row,
    pcs,
    gross_wt: grossWt,
    net_wt: netWt,
    scrap_wt: scrapWt,
    dust_wt: dustWt,
    issued_base_wt: issuedBaseWt,
    loss_wt: lossWt,
    loss_pct: lossPct,
    allow_loss_pct: allowLossPct,
    over_loss: overLoss,
    labour_rate: labourRate,
    labour_amt: labourAmt,
    subgrid_summary: sub,
  };
}

export function computeStageVoucherTotals(rows = [], voucherType = 'ISSUE', defaultAllowLossPct = 0) {
  const safeRows = Array.isArray(rows) ? rows : [];
  let totalPcs = 0;
  let totalGrossWt = 0;
  let totalNetWt = 0;
  let totalMetalWt = 0;
  let totalStonePcs = 0;
  let totalStoneCts = 0;
  let totalCompPcs = 0;
  let totalCompWt = 0;
  let totalScrapWt = 0;
  let totalDustWt = 0;
  let totalLossWt = 0;
  let totalLabourAmt = 0;
  let overLossCount = 0;

  for (const raw of safeRows) {
    const r = normalizeStageVoucherRow(raw, voucherType, defaultAllowLossPct);
    const sub = r.subgrid_summary;
    totalPcs += r.pcs;
    totalGrossWt += r.gross_wt;
    totalNetWt += r.net_wt;
    totalMetalWt += sub.metalGrossWt > 0 ? sub.metalGrossWt : r.net_wt;
    totalStonePcs += sub.stonePcs;
    totalStoneCts += sub.stoneCts;
    totalCompPcs += sub.compPcs;
    totalCompWt += sub.compWt;
    totalScrapWt += r.scrap_wt;
    totalDustWt += r.dust_wt;
    totalLossWt += r.loss_wt;
    totalLabourAmt += r.labour_amt;
    if (r.over_loss) overLossCount += 1;
  }

  return {
    totalJobs: safeRows.length,
    totalPcs,
    totalGrossWt: round3(totalGrossWt),
    totalNetWt: round3(totalNetWt),
    totalMetalWt: round3(totalMetalWt),
    totalStonePcs,
    totalStoneCts: round3(totalStoneCts),
    totalCompPcs,
    totalCompWt: round3(totalCompWt),
    totalScrapWt: round3(totalScrapWt),
    totalDustWt: round3(totalDustWt),
    totalLossWt: round3(totalLossWt),
    totalLabourAmt: round2(totalLabourAmt),
    overLossCount,
  };
}

export function filterPendingJobsForProcess(
  jobs = [],
  {
    processCode = '',
    voucherType = 'ISSUE',
    matchMode = 'DEFINED_STAGE', // 'CURRENT_STAGE' | 'DEFINED_STAGE' | 'ALL'
    search = '',
    canShowNames = false,
    alreadyAddedJobIds = [],
  } = {}
) {
  const safeJobs = Array.isArray(jobs) ? jobs : [];
  const pCode = String(processCode || '').trim().toUpperCase();
  const type = String(voucherType || 'ISSUE').toUpperCase() === 'RETURN' ? 'RETURN' : 'ISSUE';
  const addedSet = new Set((alreadyAddedJobIds || []).map((id) => String(id)));
  const q = String(search || '').trim().toLowerCase();

  return safeJobs
    .filter((j) => {
      if (!j || !j.id) return false;
      if (addedSet.has(String(j.id))) return false;
      if (String(j.status || '').toUpperCase() === 'COMPLETED') return false;

      const seq = Array.isArray(j.process_sequence)
        ? j.process_sequence.map((c) => String(c || '').trim().toUpperCase())
        : [];
      const curIdx = Math.min(Math.max(0, Number(j.current_process_idx || 0)), Math.max(0, seq.length - 1));
      const activeStage = seq[curIdx] || '';

      if (pCode && matchMode === 'CURRENT_STAGE') {
        if (activeStage !== pCode) return false;
      } else if (pCode && matchMode === 'DEFINED_STAGE') {
        if (seq.length > 0 && !seq.includes(pCode)) return false;
      }

      if (type === 'RETURN' && pCode && matchMode !== 'ALL') {
        const stageBal = j.stage_balances?.[pCode] || null;
        const hasOpenIssued = stageBal ? Number(stageBal.open_wt || 0) > 0 || Number(stageBal.issued_wt || 0) > 0 : false;
        if (!hasOpenIssued && activeStage !== pCode) return false;
      }

      if (q) {
        const clientHay = canShowNames
          ? `${j.client_code || ''} ${j.client_name || ''}`
          : String(j.client_code || '');
        const hay = `${j.job_no || ''} #${j.job_no || ''} ${j.order_no || ''} ${j.sku || ''} ${j.item_name || ''} ${clientHay}`
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const aSeq = Array.isArray(a.process_sequence) ? a.process_sequence.map((c) => String(c).toUpperCase()) : [];
      const bSeq = Array.isArray(b.process_sequence) ? b.process_sequence.map((c) => String(c).toUpperCase()) : [];
      const aCur = aSeq[Math.min(Math.max(0, Number(a.current_process_idx || 0)), Math.max(0, aSeq.length - 1))] === pCode ? 1 : 0;
      const bCur = bSeq[Math.min(Math.max(0, Number(b.current_process_idx || 0)), Math.max(0, bSeq.length - 1))] === pCode ? 1 : 0;
      if (aCur !== bCur) return bCur - aCur;
      return Number(b.job_no || 0) - Number(a.job_no || 0);
    });
}

export function validateStageVoucherPayload(payload = {}) {
  const voucherType = String(payload.voucher_type || 'ISSUE').toUpperCase();
  if (voucherType !== 'ISSUE' && voucherType !== 'RETURN') {
    return { valid: false, message: 'Voucher type must be ISSUE or RETURN.' };
  }
  if (!String(payload.process_code || '').trim()) {
    return { valid: false, message: 'Select a Process before saving the stage voucher.' };
  }
  if (!String(payload.worker_name || '').trim()) {
    return { valid: false, message: 'Select a Worker / Karigar before saving the stage voucher.' };
  }
  if (!String(payload.vr_date || '').trim()) {
    return { valid: false, message: 'Voucher Date is required.' };
  }
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  if (rows.length === 0) {
    return { valid: false, message: 'Add at least one Job Card row using Show Pending Jobs.' };
  }
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r?.job_id || !r?.job_no) {
      return { valid: false, message: `Row ${i + 1} is missing a valid Job Card reference.` };
    }
    if (Number(r.pcs ?? 1) < 1) {
      return { valid: false, message: `Job #${r.job_no}: Pcs must be at least 1.` };
    }
    if (Number(r.gross_wt || 0) < 0 || Number(r.net_wt || 0) < 0) {
      return { valid: false, message: `Job #${r.job_no}: Weights cannot be negative.` };
    }
  }
  return { valid: true, message: 'OK' };
}
