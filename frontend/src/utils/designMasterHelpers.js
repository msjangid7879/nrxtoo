/**
 * Pure formatting, media, and catalogue-count helpers for Design Master.
 */

/**
 * Parses a number safely; returns null for null, undefined, empty strings, booleans, objects, NaN, or Infinity.
 */
export const parseFiniteNumber = (val) => {
  if (val === null || val === undefined) return null;
  if (typeof val !== 'number' && typeof val !== 'string') return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const num = typeof val === 'number' ? val : Number(val.trim());
  return Number.isFinite(num) ? num : null;
};

/**
 * Determines whether a design/BOM record's weight is explicitly verified.
 * Only explicitly verified records may render "0.00g" for zero values.
 */
export const isWeightVerified = (record, field = '') => {
  if (!record || typeof record !== 'object') return false;
  if (field && record[`${field}_verified`] === true) return true;
  return Boolean(
    record.weight_verified === true ||
      record.is_weight_verified === true ||
      record.weights_verified === true ||
      record.verified === true ||
      record.cost_breakdown_snapshot?.weight_verified === true
  );
};

/**
 * Formats a weight value in grams.
 * Returns "—" for null, undefined, empty strings, NaN, non-finite, or negative values,
 * and only formats "0.00g" when explicitly verified.
 *
 * @param {number|string|null|undefined} val
 * @param {boolean|{ verified?: boolean, decimals?: number, unit?: string, spaceBeforeUnit?: boolean }} [optionsOrVerified]
 * @returns {string}
 */
export const formatWeight = (val, optionsOrVerified = {}) => {
  const num = parseFiniteNumber(val);
  if (num === null || num < 0) return '—';

  const opts =
    typeof optionsOrVerified === 'boolean'
      ? { verified: optionsOrVerified }
      : optionsOrVerified && typeof optionsOrVerified === 'object'
        ? optionsOrVerified
        : {};

  const {
    verified = false,
    decimals = 2,
    unit = 'g',
    spaceBeforeUnit = false,
  } = opts;

  if (num === 0 && !verified) return '—';

  const safeDecimals = Number.isInteger(decimals) && decimals >= 0 ? decimals : 2;
  const sep = spaceBeforeUnit ? ' ' : '';
  return `${num.toFixed(safeDecimals)}${sep}${unit}`;
};

/**
 * Builds a clean metal + purity label without fabricating defaults for missing parts.
 */
export const getDesignMetalPurityLabel = (design = {}) => {
  const parts = [design?.metal, design?.fineness]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  if (parts.length > 0) return parts.join(' • ');
  const fallbackCategory = String(design?.category || '').trim();
  return fallbackCategory || 'Jewellery';
};

/**
 * Checks whether a design BOM record is approved via pipeline flags or linked design requests.
 */
export const isDesignApproved = (
  design,
  approvedRequestIds = new Set(),
  approvedSkus = new Set()
) => {
  if (!design || typeof design !== 'object') return false;
  if (design.is_approved === true || design.approved === true) return true;
  if (design.approved_at) return true;

  const statusFields = [
    design.approval_status,
    design.design_request_status,
    design.design_request_stage,
    design.current_stage,
    design.status,
  ];
  if (statusFields.some((s) => String(s || '').trim().toUpperCase() === 'APPROVED')) {
    return true;
  }

  if (
    design.source_design_request_id &&
    approvedRequestIds instanceof Set &&
    approvedRequestIds.has(String(design.source_design_request_id))
  ) {
    return true;
  }

  const skuUpper = String(design.sku || '').trim().toUpperCase();
  if (skuUpper && approvedSkus instanceof Set && approvedSkus.has(skuUpper)) {
    return true;
  }

  return false;
};

/**
 * Extracts lookup sets for approved design requests so SKU cards can resolve pipeline approvals.
 */
export const buildApprovedDesignIndex = (designRequests = []) => {
  const approvedRequestIds = new Set();
  const approvedSkus = new Set();

  for (const req of Array.isArray(designRequests) ? designRequests : []) {
    if (!req || typeof req !== 'object') continue;
    const isApprovedReq =
      String(req.current_stage || '').trim().toUpperCase() === 'APPROVED' ||
      String(req.status || '').trim().toUpperCase() === 'APPROVED' ||
      Boolean(req.approved_at);
    if (!isApprovedReq) continue;
    if (req.id) approvedRequestIds.add(String(req.id));
    const skuUpper = String(req.resulting_sku || '').trim().toUpperCase();
    if (skuUpper) approvedSkus.add(skuUpper);
  }

  return { approvedRequestIds, approvedSkus };
};

/**
 * Computes consistent catalogue bar counters for Design Master.
 */
export const getDesignCatalogueCounts = ({
  designs = [],
  filteredDesigns = [],
  shareTargetDesigns = [],
  selectedIds = [],
  designRequests = [],
} = {}) => {
  const activeDesigns = (Array.isArray(designs) ? designs : []).filter(
    (d) => d && d.is_active !== false
  );
  const filteredList = Array.isArray(filteredDesigns) ? filteredDesigns : [];
  const shareList = Array.isArray(shareTargetDesigns) ? shareTargetDesigns : filteredList;
  const { approvedRequestIds, approvedSkus } = buildApprovedDesignIndex(designRequests);

  const filteredIdSet = new Set(filteredList.map((d) => d.id));
  const selectedCount = (Array.isArray(selectedIds) ? selectedIds : []).filter((id) =>
    filteredIdSet.has(id)
  ).length;

  const approvedCount = filteredList.filter((d) =>
    isDesignApproved(d, approvedRequestIds, approvedSkus)
  ).length;
  const totalApprovedCount = activeDesigns.filter((d) =>
    isDesignApproved(d, approvedRequestIds, approvedSkus)
  ).length;

  return {
    totalCount: activeDesigns.length,
    showingCount: filteredList.length,
    filteredCount: filteredList.length,
    shareableCount: shareList.length,
    selectedCount,
    approvedCount,
    totalApprovedCount,
  };
};
