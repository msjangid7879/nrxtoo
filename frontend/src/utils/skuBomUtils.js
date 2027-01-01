export const MAX_SKU_IMAGES = 5;

export const IMAGE_SLOT_LABELS = [
  'Primary Image (Main)',
  'Additional Image 1',
  'Additional Image 2',
  'Additional Image 3',
  'Additional Image 4',
];

export const LABOUR_BASIS_OPTIONS = [
  { value: 'NET_WT', label: 'Net Wt' },
  { value: 'GROSS_WT', label: 'Gross Wt' },
  { value: 'PCS', label: 'Per Pc' },
  { value: 'PER_CT', label: 'Per Ct' },
  { value: 'FIXED', label: 'Flat' },
];

export const COMPONENT_RATE_IN_OPTIONS = [
  { value: 'WEIGHT_G', label: 'Weight (g)' },
  { value: 'PER_PC', label: 'Per Pc' },
  { value: 'FLAT', label: 'Flat' },
];

export const normalizeComponentRateIn = (rawRateIn, weight = 0, meta = null) => {
  const clean = String(rawRateIn || '').toUpperCase().trim();
  if (clean === 'WEIGHT_G' || clean === 'WT' || clean === 'G' || clean === 'GMS' || clean === 'GRAM' || clean === 'GRAMS') {
    return 'WEIGHT_G';
  }
  if (clean === 'PER_PC' || clean === 'PCS' || clean === 'PC' || clean === 'PIECE' || clean === 'QTY') {
    return 'PER_PC';
  }
  if (clean === 'FLAT' || clean === 'FIXED' || clean === 'LUMPSUM') {
    return 'FLAT';
  }
  const hasWt = Number(weight || 0) > 0;
  const hasMetal = Boolean(meta?.metal);
  if (hasWt || hasMetal) return 'WEIGHT_G';
  return 'PER_PC';
};

export const MOULD_TYPE_OPTIONS = [
  'Rubber',
  'CAM / Wax',
  'Metal Die',
  'Silicone',
  'CNC / Casting',
];

export const formatMasterPermissionDenied = (masterName = 'Master Record') =>
  `Permission Denied: You do not have rights to create ${masterName}`;

/**
 * Normalizes an arbitrary array of SKU image URLs into a fixed 5-slot positional array.
 * Index 0 is always the Primary (Main) Image.
 */
export const normalizeSkuImageSlots = (images = []) => {
  const seen = new Set();
  const clean = [];
  for (const raw of Array.isArray(images) ? images : []) {
    const s = String(raw || '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      clean.push(s);
    }
    if (clean.length >= MAX_SKU_IMAGES) break;
  }
  const slots = Array(MAX_SKU_IMAGES).fill('');
  for (let i = 0; i < clean.length; i += 1) {
    slots[i] = clean[i];
  }
  return slots;
};

/**
 * Packs a 5-slot gallery array into a deduped compact array (max 5 URLs),
 * guaranteeing the first non-empty image sits at index 0 as Primary Main.
 */
export const packSkuImagesFromSlots = (slots = []) => {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(slots) ? slots : []) {
    const s = String(raw || '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
    if (out.length >= MAX_SKU_IMAGES) break;
  }
  return out;
};

export const promoteImageSlotToMain = (slots = [], idx) => {
  const next = Array.from({ length: MAX_SKU_IMAGES }, (_, i) => String(slots[i] || '').trim());
  if (idx <= 0 || idx >= MAX_SKU_IMAGES || !next[idx]) return next;
  const chosen = next[idx];
  const prevMain = next[0];
  next[0] = chosen;
  next[idx] = prevMain;
  return next;
};

export const swapImageSlots = (slots = [], fromIdx, toIdx) => {
  const next = Array.from({ length: MAX_SKU_IMAGES }, (_, i) => String(slots[i] || '').trim());
  if (
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= MAX_SKU_IMAGES ||
    toIdx >= MAX_SKU_IMAGES ||
    fromIdx === toIdx
  ) {
    return next;
  }
  const tmp = next[fromIdx];
  next[fromIdx] = next[toIdx];
  next[toIdx] = tmp;
  return next;
};

export const assignUrlsToOpenImageSlots = (slots = [], newUrls = []) => {
  const next = Array.from({ length: MAX_SKU_IMAGES }, (_, i) => String(slots[i] || '').trim());
  const existing = new Set(next.filter(Boolean));
  const incoming = [];
  for (const raw of Array.isArray(newUrls) ? newUrls : []) {
    const s = String(raw || '').trim();
    if (s && !existing.has(s)) {
      existing.add(s);
      incoming.push(s);
    }
  }
  let assignedCount = 0;
  let skippedCount = 0;
  for (const url of incoming) {
    const emptyIdx = next.findIndex((x) => !x);
    if (emptyIdx === -1) {
      skippedCount += 1;
    } else {
      next[emptyIdx] = url;
      assignedCount += 1;
    }
  }
  return { slots: next, assignedCount, skippedCount };
};

export const normalizeMouldRows = (raw) => {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : typeof raw === 'object' && raw.mould_no ? [raw] : [];
  return arr
    .filter((m) => m && typeof m === 'object')
    .map((m) => ({
      mould_no: String(m.mould_no || '').trim(),
      mould_type: String(m.mould_type || m.type || 'Rubber').trim(),
      pcs: m.pcs ?? m.cavity_qty ?? 1,
      wax_wt: m.wax_wt ?? '',
      metal: String(m.metal || '').trim(),
      notes: String(m.notes || '').trim(),
      attachment_url: String(m.attachment_url || '').trim(),
      attachment_name: String(m.attachment_name || '').trim(),
    }));
};

export const normalizeLabourRows = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l) => l && typeof l === 'object')
    .map((l) => ({
      labour_type: String(l.labour_type || '').trim(),
      basis: String(l.basis || 'FIXED').toUpperCase().trim(),
      rate: l.rate ?? 0,
    }));
};

export const computeStoneLineAmount = (st = {}) => {
  const pcs = Number(st?.pcs || 0);
  const wtPerPc = Number(st?.wt_per_pcs || 0);
  const totalCt =
    st?.total_ct !== undefined && st?.total_ct !== '' && Number(st.total_ct) > 0
      ? Number(st.total_ct)
      : pcs * wtPerPc;
  const hasExplicitRatePerCt =
    st?.rate_per_ct !== undefined && st?.rate_per_ct !== '' && st?.rate_per_ct !== null;
  if (hasExplicitRatePerCt) {
    return Math.round(totalCt * Number(st.rate_per_ct || 0) + pcs * Number(st?.setting_rate || 0));
  }
  return Math.round(totalCt * Number(st?.setting_rate || 0));
};

export const computeComponentLineBreakdown = (cp = {}) => {
  const pcs = Number(cp?.pcs ?? cp?.qty ?? 1) || 0;
  const unitWt = Number(cp?.weight ?? cp?.wt ?? 0) || 0;
  const wtG = unitWt * pcs;
  const lossPct = Math.max(0, Number(cp?.loss_pct || 0));
  const applyLoss = Boolean(cp?.apply_loss_to_amt ?? cp?.loss_on_amt);
  const rate = Number(cp?.rate || 0) || 0;
  const rateIn = normalizeComponentRateIn(cp?.rate_in ?? cp?.basis, unitWt, cp);

  let baseRaw = 0;
  if (rateIn === 'WEIGHT_G') {
    baseRaw = wtG * rate;
  } else if (rateIn === 'FLAT') {
    baseRaw = rate;
  } else {
    baseRaw = pcs * rate;
  }

  const baseAmount = Math.round(baseRaw);
  const finalRaw = applyLoss && lossPct > 0 ? baseRaw * (1 + lossPct / 100) : baseRaw;
  const finalAmount = Math.round(finalRaw);
  const wastageAmount = Math.max(0, finalAmount - baseAmount);

  return {
    baseAmount,
    wastageAmount,
    finalAmount,
    rateIn,
  };
};

export const computeComponentLineAmount = (cp = {}) =>
  computeComponentLineBreakdown(cp).finalAmount;

export const computeLabourLineAmount = (
  line,
  { pcs = 1, net_wt = 0, gross_wt = 0, fine_wt = 0, stone_ct = 0, metal_cost = 0 } = {}
) => {
  const rate = Number(line?.rate || 0) || 0;
  const basis = String(line?.basis || 'FIXED').toUpperCase();
  if (basis === 'NET_WT' || basis === 'MWT') return Math.round(rate * Number(net_wt || 0));
  if (basis === 'GROSS_WT' || basis === 'GWT') return Math.round(rate * Number(gross_wt || 0));
  if (basis === 'FINE_WT') return Math.round(rate * Number(fine_wt || 0));
  if (basis === 'PER_CT' || basis === 'CTS') return Math.round(rate * Number(stone_ct || 0));
  if (basis === 'PCS') return Math.round(rate * Math.max(1, Number(pcs || 1)));
  if (basis === 'PCT' || basis === 'PER') return Math.round((Number(metal_cost || 0) * rate) / 100);
  return Math.round(rate);
};

export const backCalculateMarginFromSellingPrice = (totalCost = 0, sellingPrice = 0) => {
  const cost = Number(totalCost || 0);
  const price = Number(sellingPrice || 0);
  const marginAmount = Math.round(((price - cost) + Number.EPSILON) * 100) / 100;
  if (cost <= 0) {
    return { effectiveMarginPercent: 0, marginAmount };
  }
  const effectiveMarginPercent =
    Math.round((((price - cost) / cost) * 100 + Number.EPSILON) * 100) / 100;
  return { effectiveMarginPercent, marginAmount };
};

export const calculateGrossWeightFromBom = ({
  net_wt = 0,
  fineness = '',
  component_bom = [],
  stone_bom = [],
} = {}) => {
  const stoneList = Array.isArray(stone_bom) ? stone_bom : [];
  const totalStoneCt = stoneList.reduce(
    (s, st) => s + (Number(st?.total_ct || 0) || Number(st?.pcs || 0) * Number(st?.wt_per_pcs || 0)),
    0
  );
  // 1 gram = 5 carats => Stone Wt (g) = (Total Stone Ct + Total Diamond Ct) / 5
  const stoneWtG = Number((totalStoneCt / 5).toFixed(3));
  const compWtG = Number(
    (Array.isArray(component_bom) ? component_bom : [])
      .reduce((s, cp) => s + Number(cp?.weight ?? cp?.wt ?? 0) * Number(cp?.pcs ?? cp?.qty ?? 1), 0)
      .toFixed(3)
  );
  const netWtG = Number(net_wt || 0);
  const grossWtG = Number((netWtG + compWtG + totalStoneCt / 5).toFixed(3));
  const fineWtG = Number((netWtG * parsePurityFactor(fineness)).toFixed(3));
  return {
    total_stone_ct: Number(totalStoneCt.toFixed(3)),
    stone_wt_g: stoneWtG,
    comp_wt: compWtG,
    net_wt: netWtG,
    gross_wt: grossWtG,
    fine_wt: fineWtG,
  };
};

export const computeSkuBomCostTotals = ({
  net_wt = 0,
  gross_wt = 0,
  fine_wt = 0,
  wastage_pct = 0,
  metal_rate_per_g = 0,
  stone_bom = [],
  component_bom = [],
  labour_bom = [],
  labour_rate = 0,
  margin_percent = 0,
  selling_price = null,
  price_override = false,
} = {}) => {
  const netWtNum = Number(net_wt || 0);
  const metalRateNum = Number(metal_rate_per_g || 0);
  const wastagePct = Math.max(0, Number(wastage_pct || 0));
  const metalBaseAmount = Math.round(netWtNum * metalRateNum);
  const metalWastageAmount =
    wastagePct > 0 ? Math.round(netWtNum * (wastagePct / 100) * metalRateNum) : 0;
  const metalCost = metalBaseAmount + metalWastageAmount;

  const stoneList = Array.isArray(stone_bom) ? stone_bom : [];
  const stoneCt = stoneList.reduce(
    (s, st) => s + (Number(st?.total_ct || 0) || Number(st?.pcs || 0) * Number(st?.wt_per_pcs || 0)),
    0
  );
  const stoneCost = Math.round(stoneList.reduce((s, st) => s + computeStoneLineAmount(st), 0));

  const compList = Array.isArray(component_bom) ? component_bom : [];
  let componentBaseAmount = 0;
  let componentFinalAmount = 0;
  for (const cp of compList) {
    const bd = computeComponentLineBreakdown(cp);
    componentBaseAmount += bd.baseAmount;
    componentFinalAmount += bd.finalAmount;
  }
  componentBaseAmount = Math.round(componentBaseAmount);
  componentFinalAmount = Math.round(componentFinalAmount);
  const componentWastageAmount = Math.max(0, componentFinalAmount - componentBaseAmount);
  const componentCost = componentFinalAmount;

  const wastageAmount = metalWastageAmount + componentWastageAmount;

  const normLabour = Array.isArray(labour_bom) ? labour_bom : [];
  const labourCost =
    normLabour.length > 0
      ? Math.round(
          normLabour.reduce(
            (s, l) =>
              s +
              computeLabourLineAmount(l, {
                pcs: 1,
                net_wt,
                gross_wt,
                fine_wt,
                stone_ct: stoneCt,
                metal_cost: metalCost,
              }),
            0
          )
        )
      : Math.round(Number(labour_rate || 0));

  // Metal Base + Stone/Setting + Component Base + Wastage (Metal + Component) + Labour = exact Total Cost (zero double-counting)
  const totalCost =
    metalBaseAmount + stoneCost + componentBaseAmount + wastageAmount + labourCost;
  const marginPctInput = Math.round(((Number(margin_percent || 0)) + Number.EPSILON) * 100) / 100;
  const calculatedCataloguePrice = Math.round(totalCost * (1 + marginPctInput / 100));
  const calculatedMarginAmount = Math.round(
    ((calculatedCataloguePrice - totalCost) + Number.EPSILON) * 100
  ) / 100;

  const hasOverride =
    Boolean(price_override) &&
    selling_price !== null &&
    selling_price !== undefined &&
    selling_price !== '';
  const overridePrice = hasOverride
    ? Math.round(((Number(selling_price || 0)) + Number.EPSILON) * 100) / 100
    : calculatedCataloguePrice;
  const effectiveMargin = hasOverride
    ? backCalculateMarginFromSellingPrice(totalCost, overridePrice)
    : { effectiveMarginPercent: marginPctInput, marginAmount: calculatedMarginAmount };

  return {
    metal_base_amount: metalBaseAmount,
    metal_wastage_amount: metalWastageAmount,
    wastage_pct: wastagePct,
    component_base_amount: componentBaseAmount,
    component_wastage_amount: componentWastageAmount,
    wastage_amount: wastageAmount,
    metal_cost: metalCost,
    stone_cost: stoneCost,
    component_cost: componentCost,
    labour_cost: labourCost,
    total_cost: totalCost,
    margin_percent: effectiveMargin.effectiveMarginPercent,
    margin_amount: effectiveMargin.marginAmount,
    catalogue_price: overridePrice,
    calculated_catalogue_price: calculatedCataloguePrice,
    is_price_overridden: hasOverride,
    // CamelCase pricing & costing aliases
    metalBaseAmount,
    metalWastageAmount,
    componentBaseAmount,
    componentWastageAmount,
    wastageAmount,
    metalAmount: metalBaseAmount,
    stoneSettingAmount: stoneCost,
    componentAmount: componentBaseAmount,
    labourAmount: labourCost,
    totalCost,
    marginPercent: effectiveMargin.effectiveMarginPercent,
    marginAmount: effectiveMargin.marginAmount,
    cataloguePrice: overridePrice,
    calculatedCataloguePrice,
  };
};

export const computeSkuBomPricingTotals = computeSkuBomCostTotals;

export const parsePurityFactor = (fineness) => {
  const s = String(fineness || '').toUpperCase();
  if (s.includes('999') || s.includes('24K')) return 0.999;
  if (s.includes('916') || s.includes('22K')) return 0.916;
  if (s.includes('750') || s.includes('18K')) return 0.75;
  if (s.includes('585') || s.includes('14K')) return 0.585;
  if (s.includes('925')) return 0.925;
  if (s.includes('950')) return 0.95;
  const m = s.match(/(\d+(?:\.\d+)?)\s*%/);
  if (m) return Number(m[1]) / 100;
  return 0.916;
};

export const getSkuPopoutDraftStorageKey = (shopId = 'default') =>
  `nrx_sku_bom_popout_draft_${shopId || 'default'}`;
