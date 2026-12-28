/**
 * Shared Pure Calculations for NRXTOO Purchase Vouchers
 * (Diamond / Stone Purchase, Metal Purchase, Tools Purchase, Bottom Accounts & Bill-Wise Ledgers).
 * Keep identical to frontend/src/utils/purchaseCalculations.js.
 */

export const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
export const round3 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 1000) / 1000;
export const round4 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 10000) / 10000;

export const PURCHASE_MODES = [
  { key: 'STONE', label: 'Diamond / Stone Purchase', category: 'Stones', defaultHsn: '7102', defaultGst: 1.5, defaultPrefix: 'STP' },
  { key: 'METAL', label: 'Metal Purchase', category: 'Metals & Components', defaultHsn: '7108', defaultGst: 3, defaultPrefix: 'MTP' },
  { key: 'TOOLS', label: 'Tools Purchase', category: 'Tools & Equipment', defaultHsn: '8205', defaultGst: 18, defaultPrefix: 'TLP' },
];

export const PURCHASE_MODE_MAP = new Map(PURCHASE_MODES.map((m) => [m.key, m]));

export const normalizePurchaseMode = (mode) => {
  const clean = String(mode || 'STONE').trim().toUpperCase();
  if (clean === 'DIAMOND' || clean === 'STONES' || clean === 'DIAMOND_STONE') return 'STONE';
  if (clean === 'METALS' || clean === 'METAL_COMPONENT' || clean === 'METALS_COMPONENTS') return 'METAL';
  if (clean === 'TOOL' || clean === 'TOOLS_EQUIPMENT') return 'TOOLS';
  return PURCHASE_MODE_MAP.has(clean) ? clean : 'STONE';
};

export const parseMetalPurityPct = (title = '') => {
  const s = String(title || '').toUpperCase().trim();
  if (!s) return 100;
  const paren = s.match(/\((\d+(?:\.\d+)?)\)/);
  if (paren) {
    const n = parseFloat(paren[1]);
    if (n > 100 && n <= 1000) return round3(n / 10);
    if (n > 0 && n <= 100) return round3(n);
  }
  if (/24K|999|PURE|FINE|995/.test(s)) return s.includes('995') ? 99.5 : 99.9;
  if (/22K|916/.test(s)) return 91.6;
  if (/18K|750/.test(s)) return 75;
  if (/14K|585/.test(s)) return 58.5;
  if (/925/.test(s)) return 92.5;
  if (/950/.test(s)) return 95;
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  if (Number.isFinite(num) && num > 0 && num <= 100) return round3(num);
  return 100;
};

const computeDiscountPair = (grossAmt, discountPctRaw, discountAmtRaw, preferAmt = false) => {
  const g = Math.max(0, round2(grossAmt));
  const pct = Math.max(0, Math.min(100, Number(discountPctRaw || 0)));
  const amt = Math.max(0, Number(discountAmtRaw || 0));

  if (!preferAmt && pct > 0) {
    const calcAmt = Math.min(g, round2((g * pct) / 100));
    return { discount_pct: round3(pct), discount_amt: calcAmt };
  }
  if (amt > 0) {
    const clampedAmt = Math.min(g, round2(amt));
    const calcPct = g > 0 ? round3((clampedAmt / g) * 100) : 0;
    return { discount_pct: calcPct, discount_amt: clampedAmt };
  }
  return { discount_pct: 0, discount_amt: 0 };
};

export const computeStonePurchaseRow = (raw = {}) => {
  const lineType = String(raw.line_type || 'Actual').trim().toLowerCase() === 'approval' ? 'Approval' : 'Actual';
  const pcs = Math.max(0, round3(raw.pcs || 0));
  const wtPerPcsInput = Math.max(0, round4(raw.wt_per_pcs || 0));
  const rawCts = Math.max(0, round3(raw.weight_cts ?? raw.weight ?? 0));
  const rawGms = Math.max(0, round3(raw.weight_gms || 0));

  let weightCts = rawCts;
  if (weightCts <= 0 && pcs > 0 && wtPerPcsInput > 0) {
    weightCts = round3(pcs * wtPerPcsInput);
  }
  let weightGms = rawGms;
  if (weightGms <= 0 && weightCts > 0) {
    weightGms = round3(weightCts * 0.2);
  } else if (weightCts <= 0 && weightGms > 0) {
    weightCts = round3(weightGms * 5);
  }

  const avgWt =
    pcs > 0 && weightCts > 0
      ? round4(weightCts / pcs)
      : wtPerPcsInput > 0
      ? wtPerPcsInput
      : round4(raw.avg_wt || 0);
  const wtPerPcs = wtPerPcsInput > 0 ? wtPerPcsInput : avgWt;
  const grossWt = Math.max(0, round3(raw.gross_wt > 0 ? raw.gross_wt : weightGms));
  const netRatioPct =
    raw.net_ratio_pct !== undefined && raw.net_ratio_pct !== '' && Number(raw.net_ratio_pct) > 0
      ? Math.min(100, Math.max(0, round3(raw.net_ratio_pct)))
      : grossWt > 0 && weightGms > 0
      ? Math.min(100, round3((weightGms / grossWt) * 100))
      : 100;

  const rateInRaw = String(raw.rate_in || 'Cts').trim();
  const rateIn = ['Gms', 'Pcs'].includes(rateInRaw) ? rateInRaw : 'Cts';
  const costRate = Math.max(0, round2(raw.cost_rate || 0));
  const qtyForCost = rateIn === 'Gms' ? weightGms : rateIn === 'Pcs' ? pcs : weightCts;
  const grossAmt = round2(qtyForCost * costRate);
  const disc = computeDiscountPair(
    grossAmt,
    raw.discount_pct,
    raw.discount_amt,
    raw.discount_mode === 'AMT' || (Number(raw.discount_pct || 0) === 0 && Number(raw.discount_amt || 0) > 0)
  );
  const costAmt = round2(Math.max(0, grossAmt - disc.discount_amt));
  const finalRate = qtyForCost > 0 ? round2(costAmt / qtyForCost) : costRate;
  const stockQty = rateIn === 'Pcs' && weightCts <= 0 ? pcs : weightCts > 0 ? weightCts : pcs;

  return {
    ...raw,
    line_type: lineType,
    lot_no: String(raw.lot_no || '').toUpperCase().trim(),
    stone_sku: String(raw.stone_sku || raw.sku || '').toUpperCase().trim(),
    sku: String(raw.stone_sku || raw.sku || '').toUpperCase().trim(),
    stone: String(raw.stone || raw.stone_type || '').trim(),
    item_name: String(raw.item_name || raw.stone || raw.stone_sku || 'Stone Lot').trim(),
    stone_group: String(raw.stone_group || raw.item_group || '').trim(),
    shape: String(raw.shape || raw.shape_cut || '').trim(),
    color: String(raw.color || '').trim(),
    quality: String(raw.quality || raw.clarity || '').trim(),
    origin: String(raw.origin || '').trim(),
    treatment: String(raw.treatment || 'Untreated').trim(),
    size: String(raw.size || raw.size_len || '').trim(),
    avg_wt: avgWt,
    wt_per_pcs: wtPerPcs,
    pcs,
    weight_cts: weightCts,
    weight_gms: weightGms,
    gross_wt: grossWt,
    net_ratio_pct: netRatioPct,
    rate_in: rateIn,
    cost_rate: costRate,
    discount_pct: disc.discount_pct,
    discount_amt: disc.discount_amt,
    gross_amt: grossAmt,
    cost_amt: costAmt,
    final_rate: finalRate,
    final_amt: costAmt,
    stock_delta: stockQty,
    stock_unit: rateIn === 'Pcs' && weightCts <= 0 ? 'pcs' : 'ct',
    update_masters: Boolean(raw.update_masters),
  };
};

export const computeMetalPurchaseRow = (raw = {}) => {
  const pcs = Math.max(0, round3(raw.pcs || 0));
  const wtPerPcs = Math.max(0, round4(raw.wt_per_pcs || 0));
  let weight = Math.max(0, round3(raw.weight || 0));
  if (weight <= 0 && pcs > 0 && wtPerPcs > 0) {
    weight = round3(pcs * wtPerPcs);
  }
  const basePurity = parseMetalPurityPct(raw.title || raw.purity || '');
  const wastagePct = Math.max(0, Math.min(100, round3(raw.wastage_pct ?? raw.wastage ?? 0)));
  const computedFinalFinePct =
    raw.final_fine_pct !== undefined && raw.final_fine_pct !== '' && Number(raw.final_fine_pct) > 0
      ? Math.min(100, Math.max(0, round3(raw.final_fine_pct)))
      : Math.min(100, round3(basePurity + wastagePct));

  const fineWt =
    raw.fine_wt !== undefined && raw.fine_wt !== '' && raw.fine_wt_manual
      ? Math.max(0, round3(raw.fine_wt))
      : round3((weight * computedFinalFinePct) / 100);

  const rateInRaw = String(raw.rate_in || 'Gms').trim();
  const rateIn = ['Kg', 'Fine Wt', 'Pcs'].includes(rateInRaw) ? rateInRaw : 'Gms';
  const costRate = Math.max(0, round2(raw.cost_rate || 0));
  const qtyForCost =
    rateIn === 'Kg' ? round4(weight / 1000) : rateIn === 'Fine Wt' ? fineWt : rateIn === 'Pcs' ? pcs : weight;
  const grossAmt = round2(qtyForCost * costRate);
  const disc = computeDiscountPair(
    grossAmt,
    raw.discount_pct,
    raw.discount_amt,
    raw.discount_mode === 'AMT' || (Number(raw.discount_pct || 0) === 0 && Number(raw.discount_amt || 0) > 0)
  );
  const finalAmt = round2(Math.max(0, grossAmt - disc.discount_amt));
  const finalRate = qtyForCost > 0 ? round2(finalAmt / qtyForCost) : costRate;
  const marginPct = Math.max(0, round3(raw.margin_pct || 0));
  const mtmLrate = Math.max(0, round2(raw.mtm_lrate || 0));
  const stockQty = weight > 0 ? (rateIn === 'Kg' ? round3(weight / 1000) : weight) : pcs;
  const stockUnit = rateIn === 'Kg' ? 'kg' : weight > 0 ? 'g' : 'pcs';

  return {
    ...raw,
    line_type: 'Actual',
    mt_type: String(raw.mt_type || 'Raw / Bullion').trim(),
    metal: String(raw.metal || 'Gold').trim(),
    metal_code: String(raw.metal_code || raw.sku || '').toUpperCase().trim(),
    sku: String(raw.metal_code || raw.sku || '').toUpperCase().trim(),
    title: String(raw.title || '24K (999)').trim(),
    item_name: String(raw.item_name || `${raw.metal || 'Gold'} ${raw.title || ''}`.trim()).trim(),
    wastage_pct: wastagePct,
    final_fine_pct: computedFinalFinePct,
    metal_color: String(raw.metal_color || 'Yellow').trim(),
    size_len: String(raw.size_len || raw.size || '').trim(),
    lot_no: String(raw.lot_no || '').toUpperCase().trim(),
    wt_per_pcs: wtPerPcs,
    pcs,
    weight,
    fine_wt: fineWt,
    rate_in: rateIn,
    cost_rate: costRate,
    discount_pct: disc.discount_pct,
    discount_amt: disc.discount_amt,
    gross_amt: grossAmt,
    final_rate: finalRate,
    final_amt: finalAmt,
    cost_amt: finalAmt,
    margin_pct: marginPct,
    mtm_lrate: mtmLrate,
    stock_delta: stockQty,
    stock_unit: stockUnit,
  };
};

export const computeToolsPurchaseRow = (raw = {}) => {
  const pcs = Math.max(0, round3(raw.pcs || 0));
  const weight = Math.max(0, round3(raw.weight || 0));
  const unit = String(raw.unit || 'pcs').trim() || 'pcs';
  const rateInRaw = String(raw.rate_in || 'Pcs').trim();
  const rateIn = rateInRaw === 'Weight' ? 'Weight' : 'Pcs';
  const costRate = Math.max(0, round2(raw.cost_rate || 0));
  const qtyForCost = rateIn === 'Weight' ? weight : pcs;
  const grossAmt = round2(qtyForCost * costRate);
  const disc = computeDiscountPair(
    grossAmt,
    raw.discount_pct,
    raw.discount_amt,
    raw.discount_mode === 'AMT' || (Number(raw.discount_pct || 0) === 0 && Number(raw.discount_amt || 0) > 0)
  );
  const finalAmt = round2(Math.max(0, grossAmt - disc.discount_amt));
  const finalRate = qtyForCost > 0 ? round2(finalAmt / qtyForCost) : costRate;
  const stockQty = rateIn === 'Weight' && weight > 0 ? weight : pcs > 0 ? pcs : weight;

  return {
    ...raw,
    line_type: 'Actual',
    tools_name: String(raw.tools_name || raw.item_name || '').trim(),
    item_name: String(raw.tools_name || raw.item_name || 'Workshop Tool').trim(),
    tools_group: String(raw.tools_group || raw.item_group || '').trim(),
    sku: String(raw.sku || raw.lot_no || '').toUpperCase().trim(),
    lot_no: String(raw.lot_no || '').toUpperCase().trim(),
    pcs,
    weight,
    unit,
    rate_in: rateIn,
    cost_rate: costRate,
    discount_pct: disc.discount_pct,
    discount_amt: disc.discount_amt,
    gross_amt: grossAmt,
    final_rate: finalRate,
    final_amt: finalAmt,
    cost_amt: finalAmt,
    location: String(raw.location || 'MAIN_VAULT').trim() || 'MAIN_VAULT',
    remark: String(raw.remark || '').trim(),
    pay_mode: String(raw.pay_mode || '').trim(),
    cheque_no: String(raw.cheque_no || '').trim(),
    cheque_date: raw.cheque_date || null,
    bank_name: String(raw.bank_name || '').trim(),
    stock_delta: stockQty,
    stock_unit: unit,
  };
};

export const computePurchaseRowByMode = (mode, row = {}) => {
  const cleanMode = normalizePurchaseMode(mode);
  if (cleanMode === 'METAL') return computeMetalPurchaseRow(row);
  if (cleanMode === 'TOOLS') return computeToolsPurchaseRow(row);
  return computeStonePurchaseRow(row);
};

export const computePurchaseVoucherTotals = ({
  purchase_mode = 'STONE',
  rows = [],
  accounts_details = [],
  bill_wise_details = [],
  exchange_rate = 1,
} = {}) => {
  const mode = normalizePurchaseMode(purchase_mode);
  const computedRows = (Array.isArray(rows) ? rows : []).map((r) => computePurchaseRowByMode(mode, r));
  const billableRows = computedRows.filter((r) => r.line_type !== 'Approval');

  const subtotal = round2(billableRows.reduce((s, r) => s + Number(r.cost_amt ?? r.final_amt ?? 0), 0));
  const totalPcs = round3(computedRows.reduce((s, r) => s + Number(r.pcs || 0), 0));
  const totalWeight = round3(
    computedRows.reduce(
      (s, r) => s + Number(mode === 'STONE' ? r.weight_cts || 0 : r.weight || 0),
      0
    )
  );
  const totalFineWt = round3(computedRows.reduce((s, r) => s + Number(r.fine_wt || 0), 0));

  let accountsDelta = 0;
  let inferredTaxPct = 0;
  const computedAccounts = (Array.isArray(accounts_details) ? accounts_details : []).map((acc) => {
    const drCr = String(acc.dr_cr || 'Dr').trim() === 'Cr' ? 'Cr' : 'Dr';
    const pct = round3(acc.pct || 0);
    const amount = pct > 0 && (acc.amount === undefined || acc.amount === '' || acc.auto_from_pct !== false)
      ? round2((subtotal * pct) / 100)
      : Math.max(0, round2(acc.amount || 0));
    if (drCr === 'Dr') accountsDelta = round2(accountsDelta + amount);
    else accountsDelta = round2(accountsDelta - amount);

    if (/cgst|sgst|igst|gst|tax/i.test(String(acc.ledger_name || '')) && drCr === 'Dr' && pct > 0) {
      inferredTaxPct = round2(inferredTaxPct + pct);
    }

    return {
      ...acc,
      dr_cr: drCr,
      pct,
      amount,
      dr_cr_wt: round3(acc.dr_cr_wt || 0),
      ledger_name: String(acc.ledger_name || '').trim(),
      metal: String(acc.metal || '').trim(),
    };
  });

  const totalAmount = round2(Math.max(0, subtotal + accountsDelta));
  const exch = Math.max(0.0001, Number(exchange_rate || 1));
  const baseTotalAmount = round2(totalAmount * exch);

  const computedBills = (Array.isArray(bill_wise_details) ? bill_wise_details : []).map((b) => ({
    ...b,
    ref_type: ['New Ref', 'Agst Ref', 'Advance', 'On Account'].includes(b.ref_type) ? b.ref_type : 'New Ref',
    ref_no: String(b.ref_no || '').trim(),
    due_days: Math.max(0, parseInt(b.due_days || 0, 10) || 0),
    due_date: b.due_date || null,
    amount: Math.max(0, round2(b.amount || 0)),
    currency: String(b.currency || 'INR').trim() || 'INR',
  }));
  const billWiseTotal = round2(computedBills.reduce((s, b) => s + Number(b.amount || 0), 0));

  return {
    purchase_mode: mode,
    rows: computedRows,
    accounts_details: computedAccounts,
    bill_wise_details: computedBills,
    subtotal,
    accounts_delta: round2(accountsDelta),
    inferred_gst_percent: inferredTaxPct,
    total_amount: totalAmount,
    base_total_amount: baseTotalAmount,
    bill_wise_total: billWiseTotal,
    total_pcs: totalPcs,
    total_weight: totalWeight,
    total_fine_wt: totalFineWt,
  };
};
