import {
  computeComponentBreakdownTotals,
  computeLabourAmount,
  computeStoneBreakdownTotals,
  parsePurityFactor,
  round2,
  round3,
} from './orderCalculations.js';
import { deriveTargetReadyDate, formatDateIso } from './productionScheduleUtils.js';

export { parsePurityFactor, round2, round3 };

export const normalizeCostingJobNo = (val) =>
  String(val || '').replace(/^JOB-/i, '').trim();

export const isJobPipelineCompleted = (job) =>
  Boolean(job && String(job.status || '').trim().toUpperCase() === 'COMPLETED');

export const buildPostedJobIndex = (
  costings = [],
  excludeCostingId = null,
  { includeDrafts = false, jobRepairCycleMap = null } = {}
) => {
  const postedJobIds = new Set();
  const postedJobNos = new Set();
  for (const c of costings || []) {
    if (!c || (excludeCostingId && c.id === excludeCostingId)) continue;
    const st = String(c.status || '').trim().toUpperCase();
    const isPostedOrSaved =
      Boolean(c.inventory_posted) ||
      st === 'POSTED' ||
      (includeDrafts && (st === 'DRAFT' || Boolean(c.voucher_id)));
    if (!isPostedOrSaved) continue;

    if (jobRepairCycleMap && c.job_id && jobRepairCycleMap.has(String(c.job_id))) {
      const activeCycle = Number(jobRepairCycleMap.get(String(c.job_id)) || 0);
      const costingCycle = Number(c.repair_cycle || 0);
      if (costingCycle < activeCycle) continue;
    }

    if (c.job_id) postedJobIds.add(String(c.job_id));
    const cleanNo = normalizeCostingJobNo(c.job_no).toUpperCase();
    if (cleanNo) postedJobNos.add(cleanNo);
  }
  return { postedJobIds, postedJobNos };
};

export const isJobEligibleForCosting = ({
  job,
  postedJobIds = new Set(),
  postedJobNos = new Set(),
} = {}) => {
  if (!isJobPipelineCompleted(job)) return false;
  if (String(job.costing_status || '').trim().toUpperCase() === 'POSTED') return false;
  if (job.costing_voucher_id) return false;
  const jid = String(job.id || '');
  const jno = normalizeCostingJobNo(job.job_no).toUpperCase();
  if (jid && postedJobIds.has(jid)) return false;
  if (jno && postedJobNos.has(jno)) return false;
  return true;
};

export const extractLockedJobSpecs = ({
  job,
  orderItem = null,
  orderRow = null,
  bom = null,
} = {}) => {
  if (!job) return {};
  const sku = String(job.sku || orderItem?.sku || bom?.sku || '').toUpperCase().trim();
  const purity = String(job.fineness || orderItem?.fineness || bom?.fineness || '22K (916)');
  const fine_pct = round3(parsePurityFactor(purity) * 100);
  return {
    job_id: job.id,
    job_no: normalizeCostingJobNo(job.job_no),
    order_no: String(job.order_no || orderRow?.order_no || ''),
    sku_bom_id: job.sku_bom_id || bom?.id || '',
    sku,
    design_no: String(job.design_no || orderItem?.design_no || bom?.design_no || ''),
    item_name: String(job.item_name || orderItem?.item_name || bom?.item_name || sku),
    client_id: job.client_id ?? orderRow?.client_id ?? bom?.assigned_client_id ?? null,
    client_code: String(job.client_code || orderRow?.client_code || bom?.assigned_client_code || ''),
    client_name: String(job.client_name || orderRow?.client_name || bom?.assigned_client_name || ''),
    metal: String(job.metal || orderItem?.metal || bom?.metal || 'Gold'),
    purity,
    fine_pct,
    color: String(job.color || orderItem?.color || bom?.color || 'Yellow'),
    size: String(job.size || orderItem?.size || bom?.size || ''),
  };
};

export const computeCostingStoneRollup = (stoneBom = []) => {
  const list = Array.isArray(stoneBom) ? stoneBom : [];
  let total_pcs = 0;
  let total_ct = 0;
  let dia_wt_ct = 0;
  let cs_wt_ct = 0;
  let break_pcs = 0;
  let break_wt_ct = 0;
  let lost_pcs = 0;
  let lost_wt_ct = 0;
  let stone_amt = 0;
  let setting_amt = 0;

  for (const row of list) {
    const pcs = Number(row?.pcs || 0);
    const wtPerPc = Number(row?.wt_per_pcs || 0);
    const rowCt =
      row?.total_ct !== undefined && row?.total_ct !== '' && Number(row.total_ct) > 0
        ? Number(row.total_ct)
        : pcs * wtPerPc;
    const rateIn = String(row?.rate_in || 'Cts').trim().toLowerCase();
    const unitRate = Number(row?.cost_rate ?? row?.rate_per_ct ?? row?.stone_rate ?? row?.rate ?? 0);
    const breakPct = Number(row?.breakage_pct || 0);
    const calcCostAmt = rateIn.startsWith('pc')
      ? pcs * unitRate
      : rateIn.startsWith('gm')
      ? rowCt * 0.2 * unitRate
      : rowCt * unitRate;
    const rowStoneAmt =
      row?.amount !== undefined && row?.amount !== ''
        ? Number(row.amount || 0)
        : round2(calcCostAmt * (1 + breakPct / 100));
    const settingRate = Number(row?.setting_rate || 0);
    const rowSettingAmt =
      row?.setting_amt !== undefined && row?.setting_amt !== ''
        ? Number(row.setting_amt || 0)
        : pcs * settingRate;

    const stoneLabel = String(row?.stone_type || row?.stone || row?.stone_sku || '').toUpperCase();
    if (stoneLabel.includes('DIAMOND') || /\bDIA\b/.test(stoneLabel) || stoneLabel.startsWith('DIR')) {
      dia_wt_ct += rowCt;
    } else {
      cs_wt_ct += rowCt;
    }

    total_pcs += pcs;
    total_ct += rowCt;
    break_pcs += Number(row?.break_pcs || 0);
    break_wt_ct += Number(row?.break_wt_ct || 0);
    lost_pcs += Number(row?.lost_pcs || 0);
    lost_wt_ct += Number(row?.lost_wt_ct || 0);
    stone_amt += rowStoneAmt;
    setting_amt += rowSettingAmt;
  }

  return {
    total_pcs,
    total_ct: round3(total_ct),
    dia_wt_ct: round3(dia_wt_ct),
    cs_wt_ct: round3(cs_wt_ct),
    stone_wt_g: round3(total_ct * 0.2),
    break_pcs,
    break_wt_ct: round3(break_wt_ct),
    lost_pcs,
    lost_wt_ct: round3(lost_wt_ct),
    stone_amt: round2(stone_amt),
    setting_amt: round2(setting_amt),
  };
};

export const mapBomLabourBasisToCosting = (basis = 'FIXED') => {
  const b = String(basis || 'FIXED').toUpperCase().trim();
  if (b === 'NET_WT' || b === 'MWT') return 'MWt';
  if (b === 'GROSS_WT' || b === 'GWT') return 'GWt';
  if (b === 'PCS' || b === 'PER_PC') return 'Pcs';
  if (b === 'PER_CT' || b === 'PERCT' || b === 'CTS') return 'PerCt';
  if (b === 'FINE_WT' || b === 'FINEWT') return 'FineWt';
  if (b === 'PCT' || b === 'PER' || b === 'PERCENT_METAL') return 'Per';
  return 'Fixed';
};

export const computeCostingLabourLines = (
  labourLines = [],
  { net_wt = 0, gross_wt = 0, fine_wt = 0, stone_ct = 0, pcs = 1, metal_amt = 0 } = {}
) => {
  const list = Array.isArray(labourLines) ? labourLines : [];
  let total = 0;
  const lines = list.map((line) => {
    const rate = Number(line?.rate || 0);
    const basis = String(line?.basis || 'MWt').trim();
    const upper = basis.toUpperCase();
    let amt = 0;
    if (upper === 'PCS' || upper === 'PER_PC') {
      amt = round2(Number(pcs || 1) * rate);
    } else if (upper === 'FIXED') {
      amt = round2(rate);
    } else if (upper === 'GWT' || upper === 'GROSS_WT') {
      amt = round2(Number(gross_wt || 0) * rate);
    } else if (upper === 'PERCT' || upper === 'PER_CT' || upper === 'CTS') {
      amt = round2(Number(stone_ct || 0) * rate);
    } else if (upper === 'FINEWT' || upper === 'FINE_WT') {
      amt = round2(Number(fine_wt || 0) * rate);
    } else if (upper === 'PER' || upper === '%' || upper === 'PERCENT_METAL' || upper === 'PCT') {
      amt = round2((Number(metal_amt || 0) * rate) / 100);
    } else {
      // MWt / NWt / PER_GRAM
      amt = round2(Number(net_wt || 0) * rate);
    }
    total += amt;
    return { ...line, rate, basis, amount: amt };
  });
  return { total: round2(total), lines };
};

export const extractJobCostingLineDefaults = ({
  job,
  orderItem = null,
  orderRow = null,
  bom = null,
  prodLossWt = 0,
} = {}) => {
  if (!job) return null;
  const locked = extractLockedJobSpecs({ job, orderItem, orderRow, bom });
  const stoneBom =
    Array.isArray(orderItem?.stone_bom) && orderItem.stone_bom.length > 0
      ? orderItem.stone_bom
      : Array.isArray(bom?.stone_bom)
      ? bom.stone_bom
      : [];
  const compBom =
    Array.isArray(orderItem?.component_bom) && orderItem.component_bom.length > 0
      ? orderItem.component_bom
      : Array.isArray(bom?.component_bom)
      ? bom.component_bom
      : [];

  const orderLabourLines = Array.isArray(orderItem?.labour_details?.labour_lines)
    ? orderItem.labour_details.labour_lines
    : [];
  const bomLabourLines = Array.isArray(bom?.labour_bom) ? bom.labour_bom : [];
  const sourceLines = orderLabourLines.length > 0 ? orderLabourLines : bomLabourLines;

  let labourLines = [];
  if (sourceLines.length > 0) {
    labourLines = sourceLines.map((l) => ({
      labour_type: String(l?.labour_type || 'LABOUR').trim(),
      rate: Number(l?.rate || 0),
      basis: mapBomLabourBasisToCosting(l?.basis || 'FIXED'),
      amount: 0,
    }));
  } else {
    const labourRate = Number(orderItem?.labour_details?.rate || bom?.labour_rate || 0);
    const rawBasis = String(
      orderItem?.labour_details?.rate_type || (labourRate > 0 ? 'FIXED' : 'MWt')
    ).toUpperCase();
    const mappedBasis = mapBomLabourBasisToCosting(rawBasis);
    if (labourRate > 0) {
      labourLines = [{ labour_type: 'LABOUR', rate: labourRate, basis: mappedBasis, amount: 0 }];
    }
  }

  return {
    ...locked,
    category_item: String(job.category || bom?.category || orderItem?.category || 'Jewellery'),
    collection: String(bom?.collection || job.collection || orderItem?.collection || ''),
    loss_pct: Number(orderItem?.loss_pct ?? bom?.wastage_pct ?? 0),
    pcs: Math.max(1, Number(job.job_pcs || job.ord_pcs || 1)),
    gross_wt: Number(job.gross_wt || bom?.gross_wt || 0),
    net_wt: '',
    stone_wt: '',
    stone_wt_manual: false,
    prod_loss_wt: round3(Math.max(0, Number(prodLossWt || 0))),
    ghat_wt: '',
    metal_rate: Number(orderItem?.metal_rate || bom?.metal_rate_per_g || 0),
    metal_crate: Number(orderItem?.metal_rate || bom?.metal_rate_per_g || 0),
    vault_location: 'MAIN_VAULT',
    selling_price:
      Number(bom?.catalogue_price || bom?.selling_price || 0) > 0
        ? Number(bom?.catalogue_price || bom?.selling_price)
        : '',
    stone_bom: stoneBom,
    component_bom: compBom,
    labour_lines: labourLines,
    sku_images: Array.isArray(bom?.images) ? bom.images : [],
    target_ready_date:
      formatDateIso(job.target_ready_date) ||
      deriveTargetReadyDate({
        stage_schedule: job.stage_schedule || [],
        stages: job.stages || [],
        process_due_dates: job.process_due_dates || {},
        del_date: job.del_date || orderItem?.del_date || orderRow?.del_date,
      }) ||
      null,
  };
};

export const computeReadyCostingTotals = (input = {}) => {
  const stoneBom = Array.isArray(input.stone_bom) ? input.stone_bom : [];
  const compBom = Array.isArray(input.component_bom) ? input.component_bom : [];

  const stoneRoll = computeCostingStoneRollup(stoneBom);
  const compRoll = computeComponentBreakdownTotals(compBom);

  const pcs = Math.max(1, parseInt(input.pcs || 1, 10) || 1);
  const gross_wt = round3(Math.max(0, Number(input.gross_wt || 0)));
  const ldInput = input.labour_details && typeof input.labour_details === 'object' ? input.labour_details : {};
  const hasExplicitStoneWt =
    input.stone_wt !== '' && input.stone_wt !== undefined && input.stone_wt !== null;
  const isManualStoneOverride = Boolean(input.stone_wt_manual ?? ldInput.stone_wt_manual);
  const useManualStoneWt =
    stoneBom.length === 0 ? hasExplicitStoneWt : isManualStoneOverride && hasExplicitStoneWt;
  const stone_wt = useManualStoneWt
    ? round3(Math.max(0, Number(input.stone_wt || 0)))
    : stoneBom.length > 0
    ? stoneRoll.stone_wt_g
    : 0;
  const comp_wt =
    compBom.length > 0 ? compRoll.comp_wt : round3(Math.max(0, Number(input.comp_wt || 0)));

  let net_wt = round3(Math.max(0, Number(input.net_wt || 0)));
  if (net_wt === 0 && gross_wt > 0) {
    net_wt = round3(Math.max(0, gross_wt - stone_wt - comp_wt));
  }

  const defaultFinePct = round3(parsePurityFactor(input.purity || input.fineness) * 100);
  const fine_pct =
    input.fine_pct !== undefined && input.fine_pct !== '' && Number(input.fine_pct) > 0
      ? round3(Math.min(100, Math.max(0, Number(input.fine_pct))))
      : defaultFinePct;

  const loss_pct = Math.max(0, Number(input.loss_pct || 0));
  const autoGhat = round3(net_wt * (loss_pct / 100));
  const ghat_wt =
    input.ghat_wt !== undefined && input.ghat_wt !== '' && Number(input.ghat_wt) > 0
      ? round3(Number(input.ghat_wt))
      : autoGhat;

  const fine_wt = round3((net_wt + ghat_wt) * (fine_pct / 100));
  const metal_rate = Math.max(0, Number(input.metal_rate || 0));
  const metal_crate = round3(
    Math.max(
      0,
      input.metal_crate !== undefined && input.metal_crate !== '' && Number(input.metal_crate) > 0
        ? Number(input.metal_crate)
        : metal_rate
    )
  );

  const effectiveMetalWt = round3(net_wt + ghat_wt);
  const metal_amt =
    metal_rate > 0
      ? round2(effectiveMetalWt * metal_rate)
      : round2(Math.max(0, Number(input.metal_amt || 0)));
  const metal_camt =
    metal_crate > 0
      ? round2(effectiveMetalWt * metal_crate)
      : metal_amt;

  const stone_amt =
    stoneBom.length > 0 ? stoneRoll.stone_amt : round2(Math.max(0, Number(input.stone_amt || 0)));
  const setting_amt =
    stoneBom.length > 0 ? stoneRoll.setting_amt : round2(Math.max(0, Number(input.setting_amt || 0)));
  const comp_amt =
    compBom.length > 0 ? compRoll.comp_amt : round2(Math.max(0, Number(input.comp_amt || 0)));

  const rawLabourLines = Array.isArray(input.labour_lines)
    ? input.labour_lines
    : Array.isArray(ldInput.labour_lines)
    ? ldInput.labour_lines
    : [];

  const base_labour_amt =
    rawLabourLines.length > 0
      ? computeCostingLabourLines(rawLabourLines, {
          net_wt,
          gross_wt,
          fine_wt,
          stone_ct: stoneRoll.total_ct,
          pcs,
          metal_amt,
        }).total
      : computeLabourAmount({
          net_wt,
          pcs,
          metal_amt,
          labour_details: {
            rate_type: ldInput.rate_type || 'PER_GRAM',
            rate: ldInput.rate ?? 0,
            extra_charges: ldInput.extra_charges ?? 0,
          },
          direct_labour_amt: input.labour_amt,
        });

  const hallmarking_charges = round2(Math.max(0, Number(input.hallmarking_charges ?? ldInput.hallmarking_charges ?? 0)));
  const plating_charges = round2(Math.max(0, Number(input.plating_charges ?? ldInput.plating_charges ?? 0)));
  const other_charges = round2(Math.max(0, Number(input.other_charges ?? ldInput.other_charges ?? 0)));

  const total_labour_cost = round2(
    base_labour_amt + setting_amt + hallmarking_charges + plating_charges + other_charges
  );
  const total_cost = round2(metal_amt + stone_amt + comp_amt + total_labour_cost);
  const unit_cost = round2(total_cost / pcs);
  const tot_net_wt = round3(net_wt + comp_wt);
  const prod_loss_wt = round3(Math.max(0, Number(input.prod_loss_wt || 0)));
  const prod_loss_pct =
    net_wt > 0
      ? round3((prod_loss_wt / net_wt) * 100)
      : round3(Math.max(0, Number(input.prod_loss_pct || 0)));

  const markup_pct = Math.max(0, Number(input.markup_pct ?? ldInput.markup_pct ?? 0));
  const rawSelling = Number(input.selling_price || 0);
  const selling_price =
    rawSelling > 0
      ? round2(rawSelling)
      : markup_pct > 0
      ? round2(unit_cost * (1 + markup_pct / 100))
      : unit_cost;

  return {
    pcs,
    gross_wt,
    net_wt,
    tot_net_wt,
    stone_wt,
    comp_wt,
    ghat_wt,
    prod_loss_wt,
    prod_loss_pct,
    loss_pct,
    fine_pct,
    fine_wt,
    metal_rate,
    metal_crate,
    metal_amt,
    metal_camt,
    stone_amt,
    setting_amt,
    comp_amt,
    labour_amt: base_labour_amt,
    hallmarking_charges,
    plating_charges,
    other_charges,
    total_labour_cost,
    total_cost,
    unit_cost,
    markup_pct,
    selling_price,
    stone_pcs: stoneRoll.total_pcs,
    stone_ct: stoneRoll.total_ct,
    dia_wt_ct: stoneRoll.dia_wt_ct,
    cs_wt_ct: stoneRoll.cs_wt_ct,
    break_pcs: stoneRoll.break_pcs,
    break_wt_ct: stoneRoll.break_wt_ct,
    lost_pcs: stoneRoll.lost_pcs,
    lost_wt_ct: stoneRoll.lost_wt_ct,
    cost_breakdown_snapshot: {
      metal_cost: metal_amt,
      stone_cost: round2(stone_amt + setting_amt),
      component_cost: comp_amt,
      labour_cost: round2(base_labour_amt + hallmarking_charges + plating_charges + other_charges),
      total_cost,
      unit_cost,
      gross_wt,
      net_wt,
      fine_wt,
      ghat_wt,
      updated_at: new Date().toISOString(),
    },
  };
};

export const computeVoucherTotals = (rows = []) => {
  const list = Array.isArray(rows) ? rows : [];
  const sum = {
    row_count: list.length,
    pcs: 0,
    gross_wt: 0,
    net_wt: 0,
    prod_loss_wt: 0,
    fine_wt: 0,
    comp_wt: 0,
    tot_net_wt: 0,
    dia_wt_ct: 0,
    cs_wt_ct: 0,
    stone_wt: 0,
    ghat_wt: 0,
    metal_camt: 0,
    metal_amt: 0,
    stone_amt: 0,
    setting_amt: 0,
    comp_amt: 0,
    total_labour_cost: 0,
    total_cost: 0,
    selling_price: 0,
  };
  for (const r of list) {
    const c = computeReadyCostingTotals(r);
    sum.pcs += c.pcs;
    sum.gross_wt = round3(sum.gross_wt + c.gross_wt);
    sum.net_wt = round3(sum.net_wt + c.net_wt);
    sum.prod_loss_wt = round3(sum.prod_loss_wt + c.prod_loss_wt);
    sum.fine_wt = round3(sum.fine_wt + c.fine_wt);
    sum.comp_wt = round3(sum.comp_wt + c.comp_wt);
    sum.tot_net_wt = round3(sum.tot_net_wt + c.tot_net_wt);
    sum.dia_wt_ct = round3(sum.dia_wt_ct + c.dia_wt_ct);
    sum.cs_wt_ct = round3(sum.cs_wt_ct + c.cs_wt_ct);
    sum.stone_wt = round3(sum.stone_wt + c.stone_wt);
    sum.ghat_wt = round3(sum.ghat_wt + c.ghat_wt);
    sum.metal_camt = round2(sum.metal_camt + c.metal_camt);
    sum.metal_amt = round2(sum.metal_amt + c.metal_amt);
    sum.stone_amt = round2(sum.stone_amt + c.stone_amt);
    sum.setting_amt = round2(sum.setting_amt + c.setting_amt);
    sum.comp_amt = round2(sum.comp_amt + c.comp_amt);
    sum.total_labour_cost = round2(sum.total_labour_cost + c.total_labour_cost);
    sum.total_cost = round2(sum.total_cost + c.total_cost);
    sum.selling_price = round2(sum.selling_price + c.selling_price * c.pcs);
  }
  return sum;
};
