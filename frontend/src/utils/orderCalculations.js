export const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
export const round3 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;

export const parsePurityFactor = (fineness) => {
  const raw = String(fineness || '').trim();
  if (!raw) return 0.916;
  const parenMatch = raw.match(/\((\d{3})\)/);
  if (parenMatch) {
    return Math.min(1, parseInt(parenMatch[1], 10) / 1000);
  }
  const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    return Math.min(1, parseFloat(pctMatch[1]) / 100);
  }
  const karatMatch = raw.match(/(\d+(?:\.\d+)?)\s*K/i);
  if (karatMatch) {
    return Math.min(1, parseFloat(karatMatch[1]) / 24);
  }
  const numOnly = parseFloat(raw.replace(/[^0-9.]/g, ''));
  if (Number.isFinite(numOnly) && numOnly > 0) {
    if (numOnly > 100 && numOnly <= 1000) return Math.min(1, numOnly / 1000);
    if (numOnly <= 100 && numOnly > 1) return Math.min(1, numOnly / 100);
    if (numOnly <= 1) return numOnly;
  }
  return 0.916;
};

export const computeStoneBreakdownTotals = (stoneBom = []) => {
  const list = Array.isArray(stoneBom) ? stoneBom : [];
  let total_pcs = 0;
  let total_ct = 0;
  let stone_amt = 0;
  let setting_amt = 0;

  for (const row of list) {
    const pcs = Number(row?.pcs || 0);
    const wtPerPc = Number(row?.wt_per_pcs || 0);
    const rowCt =
      row?.total_ct !== undefined && row?.total_ct !== '' && Number(row.total_ct) > 0
        ? Number(row.total_ct)
        : pcs * wtPerPc;
    const ratePerCt = Number(row?.rate_per_ct || row?.stone_rate || 0);
    const rowStoneAmt =
      row?.amount !== undefined && row?.amount !== ''
        ? Number(row.amount || 0)
        : rowCt * ratePerCt;
    const settingRate = Number(row?.setting_rate || 0);
    const rowSettingAmt =
      row?.setting_amt !== undefined && row?.setting_amt !== ''
        ? Number(row.setting_amt || 0)
        : pcs * settingRate;

    total_pcs += pcs;
    total_ct += rowCt;
    stone_amt += rowStoneAmt;
    setting_amt += rowSettingAmt;
  }

  return {
    total_pcs,
    total_ct: round3(total_ct),
    stone_wt_g: round3(total_ct * 0.2),
    stone_amt: round2(stone_amt),
    setting_amt: round2(setting_amt),
  };
};

export const computeComponentLineAmt = (row = {}) => {
  if (row?.amount !== undefined && row?.amount !== '') {
    return round2(Number(row.amount || 0));
  }
  const qty = Number(row?.qty ?? row?.pcs ?? 1);
  const wt = Number(row?.wt ?? row?.weight ?? 0);
  const lossPct = Math.max(0, Number(row?.loss_pct || 0));
  const applyLoss = Boolean(row?.apply_loss_to_amt ?? row?.loss_on_amt);
  const rate = Number(row?.rate || 0);
  const rawIn = String(row?.rate_in ?? row?.basis ?? '').toUpperCase().trim();
  const rateIn =
    rawIn === 'WEIGHT_G' || rawIn === 'WT' || rawIn === 'G' || rawIn === 'GMS'
      ? 'WEIGHT_G'
      : rawIn === 'FLAT' || rawIn === 'FIXED'
        ? 'FLAT'
        : rawIn === 'PER_PC' || rawIn === 'PCS'
          ? 'PER_PC'
          : 'PER_PC';

  let baseAmt = 0;
  if (rateIn === 'WEIGHT_G') {
    baseAmt = wt * rate;
  } else if (rateIn === 'FLAT') {
    baseAmt = rate;
  } else {
    baseAmt = qty * rate;
  }
  return round2(applyLoss && lossPct > 0 ? baseAmt * (1 + lossPct / 100) : baseAmt);
};

export const computeComponentBreakdownTotals = (componentBom = []) => {
  const list = Array.isArray(componentBom) ? componentBom : [];
  let total_qty = 0;
  let comp_wt = 0;
  let comp_amt = 0;

  for (const row of list) {
    const qty = Number(row?.qty ?? row?.pcs ?? 0);
    const wt = Number(row?.wt ?? row?.weight ?? 0);
    const rowAmt = computeComponentLineAmt(row);

    total_qty += qty;
    comp_wt += wt;
    comp_amt += rowAmt;
  }

  return {
    total_qty,
    comp_wt: round3(comp_wt),
    comp_amt: round2(comp_amt),
  };
};

export const computeOrderLabourLineAmt = (
  line,
  { net_wt = 0, gross_wt = 0, fine_wt = 0, stone_ct = 0, pcs = 1, metal_amt = 0 } = {}
) => {
  const rate = Number(line?.rate || 0);
  const basis = String(line?.basis || line?.rate_type || 'FIXED').toUpperCase().trim();
  if (basis === 'NET_WT' || basis === 'MWT' || basis === 'PER_GRAM') return round2(Number(net_wt || 0) * rate);
  if (basis === 'GROSS_WT' || basis === 'GWT') return round2(Number(gross_wt || 0) * rate);
  if (basis === 'FINE_WT' || basis === 'FINEWT') return round2(Number(fine_wt || 0) * rate);
  if (basis === 'PER_CT' || basis === 'PERCT' || basis === 'CTS') return round2(Number(stone_ct || 0) * rate);
  if (basis === 'PCS' || basis === 'PER_PC') return round2(Math.max(1, Number(pcs || 1)) * rate);
  if (basis === 'PCT' || basis === 'PER' || basis === 'PERCENT_METAL') return round2((Number(metal_amt || 0) * rate) / 100);
  return round2(rate);
};

export const computeLabourAmount = ({
  net_wt = 0,
  gross_wt = 0,
  fine_wt = 0,
  stone_ct = 0,
  pcs = 1,
  metal_amt = 0,
  labour_details = {},
  direct_labour_amt = null,
}) => {
  const ld = labour_details && typeof labour_details === 'object' ? labour_details : {};
  const extra = Number(ld.extra_charges || 0);
  const labourLines = Array.isArray(ld.labour_lines) ? ld.labour_lines : [];

  if (labourLines.length > 0) {
    const linesSum = labourLines.reduce(
      (s, l) => s + computeOrderLabourLineAmt(l, { net_wt, gross_wt, fine_wt, stone_ct, pcs, metal_amt }),
      0
    );
    return round2(linesSum + extra);
  }

  const rate = Number(ld.rate || 0);
  const rateType = String(ld.rate_type || 'PER_GRAM').toUpperCase();

  if (rate <= 0 && extra <= 0 && direct_labour_amt !== null && direct_labour_amt !== '' && Number(direct_labour_amt) > 0) {
    return round2(Number(direct_labour_amt));
  }

  let base = 0;
  if (rateType === 'PER_PC' || rateType === 'PCS') {
    base = Number(pcs || 1) * rate;
  } else if (rateType === 'FIXED') {
    base = rate;
  } else if (rateType === 'PERCENT_METAL' || rateType === 'PCT' || rateType === 'PER') {
    base = (Number(metal_amt || 0) * rate) / 100;
  } else if (rateType === 'GROSS_WT' || rateType === 'GWT') {
    base = Number(gross_wt || 0) * rate;
  } else if (rateType === 'FINE_WT' || rateType === 'FINEWT') {
    base = Number(fine_wt || 0) * rate;
  } else if (rateType === 'PER_CT' || rateType === 'PERCT' || rateType === 'CTS') {
    base = Number(stone_ct || 0) * rate;
  } else {
    base = Number(net_wt || 0) * rate;
  }

  return round2(base + extra);
};

export const computeOrderLineCalculations = (line = {}) => {
  const stoneBom = Array.isArray(line.stone_bom) ? line.stone_bom : [];
  const compBom = Array.isArray(line.component_bom) ? line.component_bom : [];

  const stoneRollup = computeStoneBreakdownTotals(stoneBom);
  const compRollup = computeComponentBreakdownTotals(compBom);

  const pcs = Math.max(1, parseInt(line.pcs || 1, 10) || 1);
  const gross_wt = round3(Math.max(0, Number(line.gross_wt || 0)));
  const stone_wt =
    stoneBom.length > 0 ? stoneRollup.stone_wt_g : round3(Math.max(0, Number(line.stone_wt || 0)));
  const comp_wt =
    compBom.length > 0 ? compRollup.comp_wt : round3(Math.max(0, Number(line.comp_wt || 0)));

  let net_wt = round3(Math.max(0, Number(line.net_wt || 0)));
  if (net_wt === 0 && gross_wt > 0) {
    net_wt = round3(Math.max(0, gross_wt - stone_wt - comp_wt));
  }

  const loss_pct = Math.max(0, Number(line.loss_pct || 0));
  const purityFactor = parsePurityFactor(line.fineness);
  const fine_wt = round3(net_wt * purityFactor * (1 + loss_pct / 100));

  const metal_rate = Math.max(0, Number(line.metal_rate || 0));
  const metal_amt =
    metal_rate > 0
      ? round2(net_wt * (1 + loss_pct / 100) * metal_rate)
      : round2(Math.max(0, Number(line.metal_amt || 0)));

  const stone_amt =
    stoneBom.length > 0 ? stoneRollup.stone_amt : round2(Math.max(0, Number(line.stone_amt || 0)));
  const setting_amt =
    stoneBom.length > 0 ? stoneRollup.setting_amt : round2(Math.max(0, Number(line.setting_amt || 0)));
  const comp_amt =
    compBom.length > 0 ? compRollup.comp_amt : round2(Math.max(0, Number(line.comp_amt || 0)));

  const labour_amt = computeLabourAmount({
    net_wt,
    gross_wt,
    fine_wt,
    stone_ct: stoneRollup.total_ct,
    pcs,
    metal_amt,
    labour_details: line.labour_details,
    direct_labour_amt: line.labour_amt,
  });

  const net_amt = round2(metal_amt + comp_amt + stone_amt + setting_amt + labour_amt);

  return {
    ...line,
    pcs,
    gross_wt,
    net_wt,
    comp_wt,
    stone_wt,
    loss_pct,
    fine_wt,
    metal_rate,
    metal_amt,
    comp_amt,
    stone_amt,
    setting_amt,
    labour_amt,
    net_amt,
  };
};

export const computeOrderTotals = (items = [], fallbackDelDate = null) => {
  const normalized = (Array.isArray(items) ? items : []).map(computeOrderLineCalculations);
  let total_pcs = 0;
  let total_gross_wt = 0;
  let total_net_wt = 0;
  let total_fine_wt = 0;
  let total_comp_wt = 0;
  let total_stone_wt = 0;
  let total_metal_amt = 0;
  let total_comp_amt = 0;
  let total_stone_amt = 0;
  let total_setting_amt = 0;
  let total_labour_amt = 0;
  let total_amount = 0;
  let total_advance_cash = 0;
  let total_advance_gold_wt = 0;
  let approx_delivery_date = fallbackDelDate || '';

  for (const row of normalized) {
    total_pcs += row.pcs;
    total_gross_wt += row.gross_wt;
    total_net_wt += row.net_wt;
    total_fine_wt += row.fine_wt;
    total_comp_wt += row.comp_wt;
    total_stone_wt += row.stone_wt;
    total_metal_amt += row.metal_amt;
    total_comp_amt += row.comp_amt;
    total_stone_amt += row.stone_amt;
    total_setting_amt += row.setting_amt;
    total_labour_amt += row.labour_amt;
    total_amount += row.net_amt;

    const adv = row.advance_details && typeof row.advance_details === 'object' ? row.advance_details : {};
    total_advance_cash += Number(adv.cash_amount || 0);
    total_advance_gold_wt += Number(adv.metal_wt || 0);

    if (row.del_date && (!approx_delivery_date || String(row.del_date) > String(approx_delivery_date))) {
      approx_delivery_date = row.del_date;
    }
  }

  return {
    items: normalized,
    total_pcs,
    total_gross_wt: round3(total_gross_wt),
    total_net_wt: round3(total_net_wt),
    total_fine_wt: round3(total_fine_wt),
    total_comp_wt: round3(total_comp_wt),
    total_stone_wt: round3(total_stone_wt),
    total_metal_amt: round2(total_metal_amt),
    total_comp_amt: round2(total_comp_amt),
    total_stone_amt: round2(total_stone_amt),
    total_setting_amt: round2(total_setting_amt),
    total_labour_amt: round2(total_labour_amt),
    total_amount: round2(total_amount),
    total_advance_cash: round2(total_advance_cash),
    total_advance_gold_wt: round3(total_advance_gold_wt),
    approx_delivery_date: approx_delivery_date || null,
  };
};
