/**
 * Shared Pure Helpers for NRXTOO Client Portal (Approvals/Memos across Jewellery/Stones/Metals,
 * Custom Design live stage tracking, Account Statement ledger, and PII/Cost sanitization).
 */

const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const round3 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 1000) / 1000;

export const classifyApprovalAssetCategory = (rawCategory = '') => {
  const s = String(rawCategory || '').toLowerCase();
  if (s.includes('metal') || s.includes('bullion') || s.includes('gold') || s.includes('silver') || s.includes('alloy')) {
    return 'METAL';
  }
  if (s.includes('stone') || s.includes('diam') || s.includes('gem') || s.includes('emerald') || s.includes('ruby') || s.includes('sapphire')) {
    return 'STONE';
  }
  return 'JEWELLERY';
};

const SAFE_CLIENT_SPEC_KEYS = [
  'metal_type',
  'purity',
  'metal_color',
  'stone_type',
  'stone_group',
  'shape_cut',
  'color',
  'clarity',
  'lot_code',
  'lab_certificate_no',
  'hsn_code',
];

export const sanitizeOutwardMemoForClient = (memo = {}, items = []) => {
  const safeItems = (Array.isArray(items) ? items : []).map((it) => {
    const qty = round3(it.qty ?? it.quantity ?? 0);
    const convertedQty = round3(it.converted_qty || 0);
    const returnedQty = round3(it.returned_qty || 0);
    const pendingQty = Math.max(0, round3(qty - convertedQty - returnedQty));
    const quotedPrice = round2(it.selling_price || it.unit_price || 0);
    const rawSpecs = it.specs_json && typeof it.specs_json === 'object' ? it.specs_json : {};
    const specs = {};
    for (const k of SAFE_CLIENT_SPEC_KEYS) {
      if (rawSpecs[k] !== undefined && rawSpecs[k] !== null && rawSpecs[k] !== '') {
        specs[k] = rawSpecs[k];
      }
    }
    const catGroup = classifyApprovalAssetCategory(it.category);
    const itemImages = Array.from(
      new Set(
        [
          it.image_url,
          ...(Array.isArray(it.images) ? it.images : []),
        ].filter(Boolean)
      )
    );

    return {
      id: it.id,
      inventory_item_id: it.inventory_item_id || null,
      sku: it.sku || '',
      item_name: it.item_name || 'Approval Item',
      category: it.category || 'Jewellery',
      category_group: catGroup,
      qty,
      converted_qty: convertedQty,
      returned_qty: returnedQty,
      pending_qty: pendingQty,
      gross_wt: round3(it.gross_wt || 0),
      net_wt: round3(it.net_wt || 0),
      carat_wt: round3(it.carat_wt || 0),
      unit: it.unit || 'pcs',
      quoted_price: quotedPrice,
      line_value: round2(qty * quotedPrice),
      pending_value: round2(pendingQty * quotedPrice),
      status: it.status || 'PENDING_APPROVAL',
      converted_voucher_no: it.converted_voucher_no || '',
      specs,
      image_url: itemImages[0] || '',
      images: itemImages,
    };
  });

  const totalQty = round3(safeItems.reduce((s, x) => s + x.qty, 0));
  const pendingQty = round3(safeItems.reduce((s, x) => s + x.pending_qty, 0));
  const totalValue = round2(safeItems.reduce((s, x) => s + x.line_value, 0));
  const pendingValue = round2(safeItems.reduce((s, x) => s + x.pending_value, 0));
  const categoryGroups = Array.from(new Set(safeItems.map((x) => x.category_group)));

  return {
    id: memo.id,
    memo_no: memo.memo_no,
    direction: 'OUTWARD',
    memo_date: memo.memo_date || memo.created_at,
    due_date: memo.due_date || null,
    status: memo.status || 'PENDING_APPROVAL',
    total_qty: totalQty || round3(memo.total_qty || 0),
    pending_qty: pendingQty,
    total_value: totalValue || round2(memo.total_value || 0),
    pending_value: pendingValue,
    converted_ref: memo.converted_ref || '',
    client_action_status: memo.client_action_status || '',
    client_action_notes: memo.client_action_notes || '',
    client_requested_at: memo.client_requested_at || null,
    notes: memo.notes || '',
    category_groups: categoryGroups,
    items: safeItems,
    created_by_name: memo.created_by_name || '',
    updated_by_name: memo.updated_by_name || '',
    created_at: memo.created_at,
    updated_at: memo.updated_at || null,
  };
};

export const sanitizeDesignRequestForClient = (dr = {}) => {
  const stages = Array.isArray(dr.workflow_stages) && dr.workflow_stages.length > 0
    ? dr.workflow_stages
    : ['CAD_DEPT', 'APPROVAL'];
  const current = String(dr.current_stage || stages[0]).toUpperCase();
  const status = String(dr.status || 'IN_PROGRESS').toUpperCase();
  const idx = stages.indexOf(current);
  const progressPct =
    status === 'APPROVED' || current === 'APPROVED'
      ? 100
      : idx >= 0
      ? Math.round(((idx + 1) / (stages.length + 1)) * 100)
      : 20;

  return {
    id: dr.id,
    request_no: dr.request_no,
    title: dr.title,
    request_type: dr.request_type || 'NEW_CLIENT',
    base_sku: dr.base_sku || '',
    source_inquiry_id: dr.source_inquiry_id || null,
    is_stone_based: Boolean(dr.is_stone_based),
    workflow_stages: stages,
    current_stage: current,
    status,
    progress_pct: progressPct,
    category: dr.category || 'Jewellery',
    metal: dr.metal || '',
    fineness: dr.fineness || '',
    color: dr.color || '',
    size: dr.size || '',
    target_gross_wt: round3(dr.target_gross_wt || 0),
    target_net_wt: round3(dr.target_net_wt || 0),
    design_brief: dr.design_brief || '',
    reference_images: Array.isArray(dr.reference_images) ? dr.reference_images.filter(Boolean).slice(0, 3) : [],
    render_images: Array.isArray(dr.render_images) ? dr.render_images.filter(Boolean) : [],
    resulting_sku: dr.resulting_sku || '',
    created_at: dr.created_at,
    updated_at: dr.updated_at || null,
  };
};

export const buildClientAccountStatement = ({
  openingBalance = 0,
  creditLimit = 0,
  creditDays = 0,
  currency = 'INR',
  saleVouchers = [],
  accountingNotes = [],
  payments = [],
  pendingStorefrontOrders = [],
} = {}) => {
  const entries = [];
  let totalBilled = 0;
  let totalPaid = 0;

  for (const inv of saleVouchers || []) {
    const debit = round2(inv.total || 0);
    const paid = round2(inv.paid_amount || 0);
    totalBilled = round2(totalBilled + debit);
    totalPaid = round2(totalPaid + paid);
    entries.push({
      id: `inv-${inv.ref || inv.id}`,
      date: inv.created_at,
      ref: inv.ref || inv.invoice_no,
      kind: 'Tax Invoice',
      debit,
      credit: paid,
      balance_impact: round2(debit - paid),
      status: inv.payment_status || (debit - paid <= 0.01 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID'),
      notes: inv.notes || '',
    });
  }

  for (const ord of pendingStorefrontOrders || []) {
    const debit = round2(ord.total_amount || 0);
    const isPaid = String(ord.payment_status || '').toUpperCase() === 'PAID';
    const paid = isPaid ? debit : 0;
    totalBilled = round2(totalBilled + debit);
    totalPaid = round2(totalPaid + paid);
    entries.push({
      id: `ord-${ord.id}`,
      date: ord.created_at,
      ref: ord.order_number || `ORD-${ord.id}`,
      kind: 'Portal Order',
      debit,
      credit: paid,
      balance_impact: round2(debit - paid),
      status: isPaid ? 'PAID' : ord.status || 'CONFIRMED',
      notes: ord.offer_note || '',
    });
  }

  for (const n of accountingNotes || []) {
    if (n.is_return_note) continue;
    const isCredit = String(n.note_type || 'CREDIT_NOTE').toUpperCase() === 'CREDIT_NOTE';
    const amt = round2(n.total_amount || 0);
    if (isCredit) {
      totalPaid = round2(totalPaid + amt);
    } else {
      totalBilled = round2(totalBilled + amt);
    }
    entries.push({
      id: `note-${n.id}`,
      date: n.issue_date || n.created_at,
      ref: n.note_no,
      kind: isCredit ? 'Credit Note' : 'Debit Note',
      debit: isCredit ? 0 : amt,
      credit: isCredit ? amt : 0,
      balance_impact: isCredit ? -amt : amt,
      status: n.status || 'ISSUED',
      notes: n.reason || '',
    });
  }

  // Unlinked direct client receipts (payments not tied to an invoice already summed)
  const knownInvRefs = new Set((saleVouchers || []).map((v) => String(v.ref || v.invoice_no || '')));
  for (const p of payments || []) {
    if (p.voucher_ref && knownInvRefs.has(String(p.voucher_ref))) continue;
    const amt = round2(p.amount || 0);
    if (amt <= 0) continue;
    totalPaid = round2(totalPaid + amt);
    entries.push({
      id: `pay-${p.id}`,
      date: p.payment_date || p.created_at,
      ref: p.reference_no || p.voucher_ref || 'RECEIPT',
      kind: `Receipt (${p.payment_method || 'Payment'})`,
      debit: 0,
      credit: amt,
      balance_impact: -amt,
      status: 'RECEIVED',
      notes: p.notes || '',
    });
  }

  entries.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  const netDue = round2(Math.max(0, round2(openingBalance) + totalBilled - totalPaid));
  return {
    currency,
    opening_balance: round2(openingBalance),
    total_billed: totalBilled,
    total_paid: totalPaid,
    net_due: netDue,
    credit_limit: round2(creditLimit),
    credit_days: Math.max(0, Number(creditDays || 0)),
    available_credit: creditLimit > 0 ? round2(Math.max(0, Number(creditLimit) - netDue)) : null,
    entries,
  };
};
