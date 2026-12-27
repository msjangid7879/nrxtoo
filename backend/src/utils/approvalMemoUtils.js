/**
 * Shared constants, status/balance computation, and client masking helpers
 * for NRXTOO bidirectional Inventory Approval / Memo workflows.
 */

export const APPROVAL_DIRECTIONS = {
  OUTWARD: 'OUTWARD',
  INWARD: 'INWARD',
};

export const APPROVAL_STATUS_META = {
  PENDING_APPROVAL: {
    key: 'PENDING_APPROVAL',
    label: 'Pending',
    pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  PARTIAL: {
    key: 'PARTIAL',
    label: 'Partial',
    pillClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  CONVERTED: {
    key: 'CONVERTED',
    label: 'Converted',
    pillClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  RETURNED: {
    key: 'RETURNED',
    label: 'Returned',
    pillClass: 'bg-neutral-100 text-neutral-700 border-neutral-300',
  },
};

export const round3 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
export const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export const getApprovalStatusMeta = (status) => {
  const key = String(status || 'PENDING_APPROVAL').toUpperCase().trim();
  return APPROVAL_STATUS_META[key] || APPROVAL_STATUS_META.PENDING_APPROVAL;
};

/**
 * Compute status and open quantities for an individual approval memo line.
 */
export const computeApprovalLineState = (line = {}) => {
  const qty = Math.max(0, round3(line.qty ?? line.quantity ?? 0));
  const convertedQty = Math.max(0, round3(line.converted_qty ?? 0));
  const returnedQty = Math.max(0, round3(line.returned_qty ?? 0));
  const pendingQty = Math.max(0, round3(qty - convertedQty - returnedQty));

  let status = 'PENDING_APPROVAL';
  if (pendingQty <= 0.0001) {
    status = convertedQty > 0 ? 'CONVERTED' : 'RETURNED';
  } else if (convertedQty > 0 || returnedQty > 0) {
    status = 'PARTIAL';
  }

  return {
    qty,
    converted_qty: convertedQty,
    returned_qty: returnedQty,
    pending_qty: pendingQty,
    status,
  };
};

/**
 * Compute rollup totals and overall memo status across all lines.
 */
export const computeApprovalMemoSummary = (lines = []) => {
  const list = Array.isArray(lines) ? lines : [];
  let totalQty = 0;
  let convertedQty = 0;
  let returnedQty = 0;
  let pendingQty = 0;
  let totalWt = 0;
  let pendingWt = 0;
  let totalValue = 0;
  let pendingValue = 0;

  for (const raw of list) {
    const state = computeApprovalLineState(raw);
    const unitWt =
      state.qty > 0
        ? Number(raw.gross_wt || raw.carat_wt || 0) / state.qty
        : Number(raw.gross_wt || raw.carat_wt || 0);
    const unitPrice = Number(raw.unit_price || 0);

    totalQty = round3(totalQty + state.qty);
    convertedQty = round3(convertedQty + state.converted_qty);
    returnedQty = round3(returnedQty + state.returned_qty);
    pendingQty = round3(pendingQty + state.pending_qty);

    totalWt = round3(totalWt + unitWt * state.qty);
    pendingWt = round3(pendingWt + unitWt * state.pending_qty);
    totalValue = round2(totalValue + unitPrice * state.qty);
    pendingValue = round2(pendingValue + unitPrice * state.pending_qty);
  }

  let status = 'PENDING_APPROVAL';
  if (list.length > 0 && pendingQty <= 0.0001) {
    status = convertedQty > 0 ? 'CONVERTED' : 'RETURNED';
  } else if (convertedQty > 0 || returnedQty > 0) {
    status = 'PARTIAL';
  }

  return {
    line_count: list.length,
    total_qty: totalQty,
    converted_qty: convertedQty,
    returned_qty: returnedQty,
    pending_qty: pendingQty,
    total_wt: totalWt,
    pending_wt: pendingWt,
    total_value: totalValue,
    pending_value: pendingValue,
    status,
  };
};

/**
 * Compute updated inventory_items stock & status when reserving / releasing ON_APPROVAL quantities.
 */
export const computeInventoryApprovalStatus = ({ currentStock = 0, minimumStock = 0, approvalReservedQty = 0 }) => {
  const stock = round3(currentStock);
  const min = round3(minimumStock);
  const reserved = Math.max(0, round3(approvalReservedQty));

  if (stock <= 0 && reserved > 0) return 'ON_APPROVAL';
  if (stock <= 0) return 'OUT_OF_STOCK';
  if (stock <= min) return 'LOW_STOCK';
  return 'IN_STOCK';
};
