export const HSN_DESCRIPTIONS = {
  '7113': 'Articles of Gold, Silver & Platinum Jewellery',
  '7102': 'Cut & Polished Diamonds',
  '7103': 'Precious & Semi-Precious Gemstones',
  '7108': 'Unwrought Gold Bullion, Components & Old Gold',
  '8205': 'Jewellery Bench Tools & Equipment',
  '9988': 'Jewellery Job Work & Making Services',
};

export const CREDIT_PAYMENT_METHODS = new Set(['CREDIT', 'UNPAID', 'DUE', 'ON_ACCOUNT', 'PENDING']);

export const resolveHsnCode = (category = '', hint = '', explicitHsn = '') => {
  const cleanExplicit = String(explicitHsn || '').trim();
  if (cleanExplicit) return cleanExplicit;
  const cat = String(category || '').toLowerCase();
  const text = `${cat} ${String(hint || '').toLowerCase()}`;
  if (cat.includes('jewel')) return '7113';
  if (cat.includes('stone')) {
    if (text.includes('diamond')) return '7102';
    return '7103';
  }
  if (cat.includes('metal') || cat.includes('bullion') || cat.includes('old_gold') || cat.includes('old gold')) {
    return '7108';
  }
  if (cat.includes('tool') || cat.includes('equip')) return '8205';
  return '7113';
};

export const getHsnDescription = (hsnCode) =>
  HSN_DESCRIPTIONS[String(hsnCode || '').trim()] || 'Jewellery & Precious Goods';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export const computeGstSplit = ({ taxableAmount = 0, gstPercent = 0, supplyType = 'INTRA' }) => {
  const taxable = Math.max(0, round2(taxableAmount));
  const rate = Math.max(0, round2(gstPercent));
  const type = String(supplyType || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA';
  const gstAmount = round2((taxable * rate) / 100);

  if (type === 'INTER') {
    return {
      taxable,
      gst_percent: rate,
      supply_type: 'INTER',
      gst_amount: gstAmount,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: gstAmount,
      total: round2(taxable + gstAmount),
    };
  }

  const cgst = round2(gstAmount / 2);
  const sgst = round2(gstAmount - cgst);
  return {
    taxable,
    gst_percent: rate,
    supply_type: 'INTRA',
    gst_amount: gstAmount,
    cgst_amount: cgst,
    sgst_amount: sgst,
    igst_amount: 0,
    total: round2(taxable + gstAmount),
  };
};

export const inferSupplyTypeFromGstins = (shopGstin = '', partyGstin = '', explicitSupplyType = '') => {
  const exp = String(explicitSupplyType || '').toUpperCase().trim();
  if (exp === 'INTER' || exp === 'INTRA') return exp;
  const s = String(shopGstin || '').trim();
  const p = String(partyGstin || '').trim();
  if (s.length >= 2 && p.length >= 2 && /^\d{2}/.test(s) && /^\d{2}/.test(p)) {
    return s.slice(0, 2) === p.slice(0, 2) ? 'INTRA' : 'INTER';
  }
  return 'INTRA';
};

export const determineVoucherPaymentStatus = ({ totalAmount = 0, paidAmount = 0, isZeroDraft = false }) => {
  const total = round2(totalAmount);
  const paid = Math.max(0, round2(paidAmount));
  if (isZeroDraft || total <= 0) return 'UNVALUED_DRAFT';
  if (paid >= total - 0.01) return 'PAID';
  if (paid > 0.01) return 'PARTIAL';
  return 'UNPAID';
};

export const normalizePartyKey = ({ partyType = 'CLIENT', clientId = null, partyName = '' }) => {
  const type = String(partyType || 'CLIENT').toUpperCase();
  if (clientId !== null && clientId !== undefined && String(clientId).trim() !== '') {
    return `${type}:client:${Number(clientId)}`;
  }
  const cleanName = String(partyName || 'Walk-in').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${type}:name:${cleanName || 'walk-in'}`;
};

export const applyAccountingClientMask = ({
  partyType = 'CLIENT',
  clientId = null,
  clientCode = '',
  partyName = '',
  partyContact = '',
  canSeeClientNames = false,
}) => {
  const type = String(partyType || 'CLIENT').toUpperCase();
  if (canSeeClientNames || type !== 'CLIENT') {
    return {
      party_name: partyName || (clientCode ? clientCode : type === 'CLIENT' ? 'Walk-in Customer' : 'Party'),
      party_contact: partyContact || '',
      client_code: clientCode || '',
      is_masked: false,
    };
  }
  const raw = String(partyName || '').trim();
  const isWalkIn = !clientId && (!raw || raw.toLowerCase() === 'walk-in customer');
  const display = isWalkIn
    ? 'Walk-in Customer'
    : clientCode
    ? clientCode
    : clientId
    ? `CL-${1000 + Number(clientId)}`
    : 'Protected Client';

  return {
    party_name: display,
    party_contact: '',
    client_code: clientCode || (clientId ? `CL-${1000 + Number(clientId)}` : ''),
    is_masked: !isWalkIn,
  };
};

/**
 * Unifies Stock Sales, Purchases, Credit/Debit Notes, and Old Gold Vouchers into a single shop-scoped ledger set.
 */
export const buildAccountingVouchers = ({
  stockTransactions = [],
  accountingNotes = [],
  oldGoldRows = [],
  payments = [],
  shopGstin = '',
  canSeeClientNames = true,
} = {}) => {
  const paymentsByRef = new Map();
  for (const p of payments || []) {
    const key = String(p.voucher_ref || '').trim();
    if (!key) continue;
    paymentsByRef.set(key, round2((paymentsByRef.get(key) || 0) + Number(p.amount || 0)));
  }

  const voucherMap = new Map();
  const autoReturnNotes = [];
  const explicitReturnTxIds = new Set(
    (accountingNotes || [])
      .filter((n) => Boolean(n.is_return_note) && n.source_tx_id)
      .map((n) => String(n.source_tx_id))
  );

  for (const t of stockTransactions || []) {
    const txType = String(t.transaction_type || '').toUpperCase();
    if (txType !== 'SALE' && txType !== 'PURCHASE') continue;

    const ref = String(t.invoice_no || t.id).trim();
    const qty = Number(t.quantity || 0);
    const retQty = Math.max(0, Number(t.returned_quantity || 0));
    const netRatio = qty > 0 ? Math.max(0, (qty - retQty) / qty) : 1;
    const rawLineAmt = Number(t.total_amount || 0);
    const netTaxable = round2(rawLineAmt * netRatio);
    const gstPct = Number(t.gst_percent || 0);
    const supplyType = inferSupplyTypeFromGstins(shopGstin, t.party_gstin, t.supply_type);
    const gstSplit = computeGstSplit({
      taxableAmount: netTaxable,
      gstPercent: gstPct,
      supplyType,
    });

    const isSale = txType === 'SALE';
    const partyType = isSale ? 'CLIENT' : 'VENDOR';
    const masked = applyAccountingClientMask({
      partyType,
      clientId: t.client_id,
      clientCode: t.client_code,
      partyName: t.party_name || (isSale ? 'Walk-in Customer' : 'Vendor / Supplier'),
      partyContact: t.party_contact || '',
      canSeeClientNames,
    });

    const groupKey = `${txType}:${ref}`;
    if (!voucherMap.has(groupKey)) {
      voucherMap.set(groupKey, {
        id: ref,
        ref,
        voucher_kind: isSale ? 'SALE_INVOICE' : 'PURCHASE_BILL',
        type_label: isSale ? 'Sale Invoice' : 'Purchase Bill',
        transaction_type: txType,
        party_type: partyType,
        party_key: normalizePartyKey({
          partyType,
          clientId: t.client_id,
          partyName: masked.is_masked ? masked.client_code : masked.party_name,
        }),
        client_id: t.client_id || null,
        client_code: masked.client_code,
        party: masked.party_name,
        phone: masked.party_contact,
        party_gstin: t.party_gstin || '',
        supply_type: supplyType,
        mode: t.payment_method || (isSale ? 'CASH' : 'Bank Transfer'),
        gst_percent: gstPct,
        subtotal: 0,
        gst_amount: 0,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        extra_charges: 0,
        total: 0,
        baseline_paid: 0,
        extra_paid: paymentsByRef.get(ref) || 0,
        paid_amount: 0,
        balance_due: 0,
        is_zero_draft: false,
        payment_status: 'PAID',
        created_by_id: t.created_by_id || null,
        created_by_name: t.created_by_name || null,
        created_at: t.transaction_date || t.created_at,
        updated_by_id: t.updated_by_id || null,
        updated_by_name: t.updated_by_name || null,
        updated_at: t.updated_at || null,
        lines: [],
        source_table: 'stock_transactions',
        affects_revenue: true,
        is_return_note: false,
      });
    }

    const grp = voucherMap.get(groupKey);
    if (!grp.created_by_name && t.created_by_name) {
      grp.created_by_id = t.created_by_id || null;
      grp.created_by_name = t.created_by_name;
    }
    if (t.updated_by_name && (!grp.updated_at || new Date(t.updated_at) >= new Date(grp.updated_at))) {
      grp.updated_by_id = t.updated_by_id || null;
      grp.updated_by_name = t.updated_by_name;
      grp.updated_at = t.updated_at || grp.updated_at;
    }
    const lineExtraAmt = round2(Number(t.voucher_extra_amount || 0));
    grp.subtotal = round2(grp.subtotal + gstSplit.taxable);
    grp.gst_amount = round2(grp.gst_amount + gstSplit.gst_amount);
    grp.cgst_amount = round2(grp.cgst_amount + gstSplit.cgst_amount);
    grp.sgst_amount = round2(grp.sgst_amount + gstSplit.sgst_amount);
    grp.igst_amount = round2(grp.igst_amount + gstSplit.igst_amount);
    grp.extra_charges = round2(grp.extra_charges + lineExtraAmt);
    grp.total = round2(grp.total + gstSplit.total + lineExtraAmt);

    // Legacy vs explicit baseline settlement
    if (t.paid_amount !== null && t.paid_amount !== undefined) {
      grp.baseline_paid = round2(grp.baseline_paid + Number(t.paid_amount || 0));
    } else if (!CREDIT_PAYMENT_METHODS.has(String(t.payment_method || '').toUpperCase().trim())) {
      grp.baseline_paid = round2(grp.baseline_paid + gstSplit.total);
    }

    const hsnCode = resolveHsnCode(t.item_category, t.item_name, t.hsn_code);
    grp.lines.push({
      ...t,
      hsn_code: hsnCode,
      taxable_amount: gstSplit.taxable,
      cgst_amount: gstSplit.cgst_amount,
      sgst_amount: gstSplit.sgst_amount,
      igst_amount: gstSplit.igst_amount,
      line_total_with_gst: gstSplit.total,
    });

    if (isSale && retQty > 0 && !explicitReturnTxIds.has(String(t.id))) {
      const retTaxable = round2(retQty * Number(t.unit_price || 0));
      const retSplit = computeGstSplit({
        taxableAmount: retTaxable,
        gstPercent: gstPct,
        supplyType,
      });
      autoReturnNotes.push({
        id: `ret-${t.id}`,
        ref: `CN-${ref}`,
        voucher_kind: 'CREDIT_NOTE',
        type_label: 'Credit Note (Return)',
        transaction_type: 'CREDIT_NOTE',
        party_type: 'CLIENT',
        party_key: grp.party_key,
        client_id: t.client_id || null,
        client_code: masked.client_code,
        party: masked.party_name,
        phone: masked.party_contact,
        party_gstin: t.party_gstin || '',
        supply_type: supplyType,
        mode: 'RETURN_ADJUSTMENT',
        gst_percent: gstPct,
        subtotal: retSplit.taxable,
        gst_amount: retSplit.gst_amount,
        cgst_amount: retSplit.cgst_amount,
        sgst_amount: retSplit.sgst_amount,
        igst_amount: retSplit.igst_amount,
        total: retSplit.total,
        baseline_paid: retSplit.total,
        extra_paid: 0,
        paid_amount: retSplit.total,
        balance_due: 0,
        is_zero_draft: retSplit.total <= 0,
        payment_status: retSplit.total <= 0 ? 'UNVALUED_DRAFT' : 'PAID',
        created_at: t.transaction_date || t.created_at,
        lines: [
          {
            id: `ret-line-${t.id}`,
            item_name: `${t.item_name || 'Item'} (Return: ${retQty})`,
            sku: t.item_sku || t.sku || '',
            hsn_code: hsnCode,
            quantity: retQty,
            unit_price: t.unit_price,
            total_amount: retTaxable,
            taxable_amount: retSplit.taxable,
            cgst_amount: retSplit.cgst_amount,
            sgst_amount: retSplit.sgst_amount,
            igst_amount: retSplit.igst_amount,
          },
        ],
        source_table: 'stock_transactions_return',
        affects_revenue: false, // Sale Invoice total already reduced by returned_quantity
        is_return_note: true,
        notes: t.return_reason || `Goods returned against ${ref}`,
      });
    }
  }

  // Finalize stock transaction vouchers
  const vouchers = [];
  for (const grp of voucherMap.values()) {
    const isZero = grp.total <= 0;
    const paidTotal = isZero ? 0 : round2(grp.baseline_paid + grp.extra_paid);
    const bal = isZero ? 0 : round2(Math.max(0, grp.total - paidTotal));
    grp.is_zero_draft = isZero;
    grp.paid_amount = paidTotal;
    grp.balance_due = bal;
    grp.payment_status = determineVoucherPaymentStatus({
      totalAmount: grp.total,
      paidAmount: paidTotal,
      isZeroDraft: isZero,
    });
    vouchers.push(grp);
  }

  vouchers.push(...autoReturnNotes);

  // Explicit Credit / Debit Notes
  for (const n of accountingNotes || []) {
    const kind = String(n.note_type || 'CREDIT_NOTE').toUpperCase() === 'DEBIT_NOTE' ? 'DEBIT_NOTE' : 'CREDIT_NOTE';
    const partyType = String(n.party_type || (kind === 'CREDIT_NOTE' ? 'CLIENT' : 'VENDOR')).toUpperCase();
    const masked = applyAccountingClientMask({
      partyType,
      clientId: n.client_id,
      clientCode: n.client_code,
      partyName: n.party_name,
      partyContact: n.party_contact,
      canSeeClientNames,
    });
    const supplyType = inferSupplyTypeFromGstins(shopGstin, n.party_gstin, n.supply_type);
    const gstSplit = computeGstSplit({
      taxableAmount: Number(n.taxable_amount || 0),
      gstPercent: Number(n.gst_percent || 0),
      supplyType,
    });
    const total = Number(n.total_amount || 0) > 0 && Number(n.taxable_amount || 0) === 0
      ? round2(Number(n.total_amount))
      : gstSplit.total;
    const isZero = total <= 0;
    const extraPaid = paymentsByRef.get(n.note_no) || 0;
    const paidTotal = isZero ? 0 : round2(Number(n.paid_amount || 0) + extraPaid);
    const bal = isZero ? 0 : round2(Math.max(0, total - paidTotal));

    const isReturnNote = Boolean(n.is_return_note);
    vouchers.push({
      id: n.id,
      ref: n.note_no,
      voucher_kind: kind,
      type_label: isReturnNote ? 'Credit Note (Sale Return)' : kind === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note',
      transaction_type: kind,
      party_type: partyType,
      party_key: normalizePartyKey({
        partyType,
        clientId: n.client_id,
        partyName: masked.is_masked ? masked.client_code : masked.party_name,
      }),
      client_id: n.client_id || null,
      client_code: masked.client_code,
      party: masked.party_name,
      phone: masked.party_contact,
      party_gstin: n.party_gstin || '',
      supply_type: supplyType,
      mode: n.linked_voucher_ref ? `Ref: ${n.linked_voucher_ref}` : 'ADJUSTMENT',
      gst_percent: Number(n.gst_percent || 0),
      subtotal: gstSplit.taxable,
      gst_amount: gstSplit.gst_amount,
      cgst_amount: gstSplit.cgst_amount,
      sgst_amount: gstSplit.sgst_amount,
      igst_amount: gstSplit.igst_amount,
      total,
      paid_amount: paidTotal,
      balance_due: bal,
      is_zero_draft: isZero,
      payment_status: determineVoucherPaymentStatus({
        totalAmount: total,
        paidAmount: paidTotal,
        isZeroDraft: isZero,
      }),
      created_by_id: n.created_by_id || null,
      created_by_name: n.created_by_name || null,
      created_at: n.issue_date || n.created_at,
      updated_by_id: n.updated_by_id || null,
      updated_by_name: n.updated_by_name || null,
      updated_at: n.updated_at || null,
      lines: [
        {
          id: `${n.id}-line`,
          item_name: n.reason || (kind === 'CREDIT_NOTE' ? 'Credit Note Adjustment' : 'Debit Note Charge'),
          sku: n.linked_voucher_ref || '',
          hsn_code: n.hsn_code || '7113',
          quantity: 1,
          unit_price: gstSplit.taxable,
          total_amount: gstSplit.taxable,
          taxable_amount: gstSplit.taxable,
          cgst_amount: gstSplit.cgst_amount,
          sgst_amount: gstSplit.sgst_amount,
          igst_amount: gstSplit.igst_amount,
        },
      ],
      source_table: 'accounting_notes',
      affects_revenue: !isReturnNote,
      is_return_note: isReturnNote,
      source_tx_id: n.source_tx_id || null,
      notes: n.reason || '',
    });
  }

  // Old Gold Intake Vouchers
  for (const og of oldGoldRows || []) {
    const ref = og.voucher_no || `OGV-${String(og.id).slice(0, 8).toUpperCase()}`;
    const masked = applyAccountingClientMask({
      partyType: 'CLIENT',
      clientId: og.client_id,
      clientCode: og.client_code || og.customer_ref,
      partyName: og.customer_name,
      partyContact: og.customer_phone,
      canSeeClientNames,
    });
    const val = round2(Number(og.exchange_value || 0));
    const isZero = val <= 0;
    const extraPaid = paymentsByRef.get(ref) || 0;
    const paidTotal = isZero ? 0 : round2(Number(og.paid_amount || 0) + extraPaid);
    const bal = isZero ? 0 : round2(Math.max(0, val - paidTotal));

    vouchers.push({
      id: og.id,
      ref,
      voucher_kind: 'OLD_GOLD_VOUCHER',
      type_label: 'Old Gold Voucher',
      transaction_type: 'OLD_GOLD',
      party_type: 'CLIENT',
      party_key: normalizePartyKey({
        partyType: 'CLIENT',
        clientId: og.client_id,
        partyName: masked.is_masked ? masked.client_code : masked.party_name,
      }),
      client_id: og.client_id || null,
      client_code: masked.client_code,
      party: masked.party_name,
      phone: masked.party_contact,
      party_gstin: '',
      supply_type: 'INTRA',
      mode: og.status || 'IN_VAULT',
      gst_percent: 0,
      subtotal: val,
      gst_amount: 0,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      total: val,
      paid_amount: paidTotal,
      balance_due: bal,
      is_zero_draft: isZero,
      payment_status: determineVoucherPaymentStatus({
        totalAmount: val,
        paidAmount: paidTotal,
        isZeroDraft: isZero,
      }),
      created_by_id: og.created_by_id || null,
      created_by_name: og.created_by_name || null,
      created_at: og.created_at,
      updated_by_id: og.updated_by_id || null,
      updated_by_name: og.updated_by_name || null,
      updated_at: og.updated_at || null,
      lines: [
        {
          id: `${og.id}-og`,
          item_name: `${og.item_description} (${og.gross_wt}g @ ${og.tested_purity}% -> Fine ${og.estimated_fine_wt}g)`,
          sku: ref,
          hsn_code: '7108',
          quantity: Number(og.gross_wt || 0),
          unit_price: Number(og.rate_per_g || 0),
          total_amount: val,
          taxable_amount: val,
          cgst_amount: 0,
          sgst_amount: 0,
          igst_amount: 0,
        },
      ],
      source_table: 'old_gold_intake',
      affects_revenue: false,
      is_return_note: false,
      notes: og.notes || '',
    });
  }

  return vouchers.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
};

/**
 * Builds Client, Vendor, and Karigar Debit-Credit Party Ledgers (with strict client_code masking for staff).
 */
export const buildPartyLedgers = ({
  vouchers = [],
  payments = [],
  openings = [],
  challans = [],
  canSeeClientNames = true,
} = {}) => {
  const ledgerMap = new Map();

  const ensureEntry = ({ partyKey, partyType, clientId = null, clientCode = '', partyName, contact = '' }) => {
    const masked = applyAccountingClientMask({
      partyType,
      clientId,
      clientCode,
      partyName,
      partyContact: contact,
      canSeeClientNames,
    });
    const canonicalKey = partyKey || normalizePartyKey({
      partyType,
      clientId,
      partyName: masked.is_masked ? masked.client_code : masked.party_name,
    });
    if (!ledgerMap.has(canonicalKey)) {
      ledgerMap.set(canonicalKey, {
        party_key: canonicalKey,
        party_type: String(partyType || 'CLIENT').toUpperCase(),
        client_id: clientId || null,
        client_code: masked.client_code,
        party_name: masked.party_name,
        contact: masked.party_contact,
        opening: 0,
        billed: 0,
        settled: 0,
        balance: 0,
        voucher_count: 0,
        unvalued_count: 0,
        last_activity_at: null,
      });
    }
    return ledgerMap.get(canonicalKey);
  };

  for (const op of openings || []) {
    const row = ensureEntry({
      partyKey: op.party_key,
      partyType: op.party_type || 'CLIENT',
      clientId: op.client_id,
      clientCode: op.client_code,
      partyName: op.party_name,
    });
    row.opening = round2(row.opening + Number(op.opening_balance || 0));
  }

  for (const v of vouchers || []) {
    const row = ensureEntry({
      partyKey: v.party_key,
      partyType: v.party_type,
      clientId: v.client_id,
      clientCode: v.client_code,
      partyName: v.party,
      contact: v.phone,
    });
    row.voucher_count += 1;
    if (v.created_at && (!row.last_activity_at || new Date(v.created_at) > new Date(row.last_activity_at))) {
      row.last_activity_at = v.created_at;
    }
    if (v.is_zero_draft) {
      row.unvalued_count += 1;
      continue;
    }

    if (v.voucher_kind === 'SALE_INVOICE' || v.voucher_kind === 'PURCHASE_BILL' || v.voucher_kind === 'OLD_GOLD_VOUCHER') {
      row.billed = round2(row.billed + Number(v.total || 0));
      row.settled = round2(row.settled + Number(v.paid_amount || 0));
    } else if (v.voucher_kind === 'DEBIT_NOTE') {
      if (v.party_type === 'CLIENT') {
        row.billed = round2(row.billed + Number(v.total || 0));
        row.settled = round2(row.settled + Number(v.paid_amount || 0));
      } else {
        // Debit Note raised on Vendor/Karigar reduces payable balance
        row.settled = round2(row.settled + Number(v.total || 0));
      }
    } else if (v.voucher_kind === 'CREDIT_NOTE' && !v.is_return_note) {
      if (v.party_type === 'CLIENT') {
        // Unrefunded Credit Note raised for Client reduces receivable balance
        row.settled = round2(row.settled + Number(v.balance_due || 0));
      } else {
        row.billed = round2(row.billed + Number(v.total || 0));
        row.settled = round2(row.settled + Number(v.paid_amount || 0));
      }
    }
  }

  // Unlinked manual payments or karigar advances not attached to an existing voucher ref
  const knownRefs = new Set((vouchers || []).map((v) => v.ref));
  for (const p of payments || []) {
    if (p.voucher_ref && knownRefs.has(p.voucher_ref)) continue;
    const row = ensureEntry({
      partyKey: p.party_key,
      partyType: p.party_type || 'CLIENT',
      clientId: p.client_id,
      clientCode: p.client_code,
      partyName: p.party_name || 'Party',
    });
    row.settled = round2(row.settled + Number(p.amount || 0));
  }

  // Surface Karigars / Parties with active Job-Dispatch or Approval Challans
  for (const ch of challans || []) {
    if (String(ch.status || '').toUpperCase() === 'CANCELLED') continue;
    const pType = String(ch.party_type || 'CLIENT').toUpperCase();
    const row = ensureEntry({
      partyType: pType,
      clientId: ch.client_id,
      clientCode: ch.client_code,
      partyName: ch.party_name,
      contact: ch.party_contact,
    });
    if (ch.created_at && (!row.last_activity_at || new Date(ch.created_at) > new Date(row.last_activity_at))) {
      row.last_activity_at = ch.created_at;
    }
  }

  return Array.from(ledgerMap.values())
    .map((r) => ({
      ...r,
      balance: round2(r.opening + r.billed - r.settled),
    }))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || b.billed - a.billed);
};

/**
 * Aggregates non-draft GST-taxable supply lines by HSN/SAC code and GST rate.
 */
export const buildHsnSchedule = ({ vouchers = [], scope = 'ALL' } = {}) => {
  const scopeFilter = String(scope || 'ALL').toUpperCase();
  const hsnMap = new Map();

  for (const v of vouchers || []) {
    if (v.is_zero_draft || v.is_return_note) continue;
    if (scopeFilter === 'SALE' && v.voucher_kind !== 'SALE_INVOICE' && v.voucher_kind !== 'DEBIT_NOTE') continue;
    if (scopeFilter === 'PURCHASE' && v.voucher_kind !== 'PURCHASE_BILL' && v.voucher_kind !== 'OLD_GOLD_VOUCHER') continue;

    for (const line of v.lines || []) {
      const taxable = Number(line.taxable_amount ?? line.total_amount ?? 0);
      const cgst = Number(line.cgst_amount || 0);
      const sgst = Number(line.sgst_amount || 0);
      const igst = Number(line.igst_amount || 0);
      const total = round2(taxable + cgst + sgst + igst);
      if (total <= 0) continue;

      const hsn = String(line.hsn_code || '7113').trim();
      const rate = Number(v.gst_percent || 0);
      const key = `${hsn}::${rate}`;
      if (!hsnMap.has(key)) {
        hsnMap.set(key, {
          hsn_code: hsn,
          description: getHsnDescription(hsn),
          gst_rate: rate,
          voucher_refs: new Set(),
          total_qty: 0,
          taxable_value: 0,
          cgst_amount: 0,
          sgst_amount: 0,
          igst_amount: 0,
          total_gst: 0,
          total_value: 0,
        });
      }
      const bucket = hsnMap.get(key);
      bucket.voucher_refs.add(v.ref);
      bucket.total_qty = round2(bucket.total_qty + Number(line.quantity || 0));
      bucket.taxable_value = round2(bucket.taxable_value + taxable);
      bucket.cgst_amount = round2(bucket.cgst_amount + cgst);
      bucket.sgst_amount = round2(bucket.sgst_amount + sgst);
      bucket.igst_amount = round2(bucket.igst_amount + igst);
      bucket.total_gst = round2(bucket.total_gst + cgst + sgst + igst);
      bucket.total_value = round2(bucket.total_value + total);
    }
  }

  return Array.from(hsnMap.values())
    .map((b) => ({
      hsn_code: b.hsn_code,
      description: b.description,
      gst_rate: b.gst_rate,
      voucher_count: b.voucher_refs.size,
      total_qty: b.total_qty,
      taxable_value: b.taxable_value,
      cgst_amount: b.cgst_amount,
      sgst_amount: b.sgst_amount,
      igst_amount: b.igst_amount,
      total_gst: b.total_gst,
      total_value: b.total_value,
    }))
    .sort((a, b) => b.total_value - a.total_value || a.hsn_code.localeCompare(b.hsn_code));
};

export const buildAccountingDashboardMetrics = ({
  vouchers = [],
  expenses = [],
  challans = [],
} = {}) => {
  let grossRevenue = 0;
  let totalPurchases = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let receivables = 0;
  let payables = 0;
  let zeroDraftCount = 0;
  const monthlyMap = new Map();

  const touchMonth = (dt) => {
    const key = dt ? String(dt).slice(0, 7) : 'Unknown';
    if (!monthlyMap.has(key)) {
      monthlyMap.set(key, { period: key, sales: 0, purchases: 0, expenses: 0, gst: 0 });
    }
    return monthlyMap.get(key);
  };

  for (const v of vouchers || []) {
    if (v.is_zero_draft) {
      zeroDraftCount += 1;
      continue;
    }
    const m = touchMonth(v.created_at);
    if (v.voucher_kind === 'SALE_INVOICE') {
      grossRevenue = round2(grossRevenue + Number(v.subtotal || 0));
      cgst = round2(cgst + Number(v.cgst_amount || 0));
      sgst = round2(sgst + Number(v.sgst_amount || 0));
      igst = round2(igst + Number(v.igst_amount || 0));
      receivables = round2(receivables + Number(v.balance_due || 0));
      m.sales = round2(m.sales + Number(v.subtotal || 0));
      m.gst = round2(m.gst + Number(v.gst_amount || 0));
    } else if (v.voucher_kind === 'DEBIT_NOTE') {
      if (v.party_type === 'CLIENT') {
        grossRevenue = round2(grossRevenue + Number(v.subtotal || 0));
        cgst = round2(cgst + Number(v.cgst_amount || 0));
        sgst = round2(sgst + Number(v.sgst_amount || 0));
        igst = round2(igst + Number(v.igst_amount || 0));
        receivables = round2(receivables + Number(v.balance_due || 0));
        m.sales = round2(m.sales + Number(v.subtotal || 0));
        m.gst = round2(m.gst + Number(v.gst_amount || 0));
      } else {
        payables = round2(Math.max(0, payables - Number(v.balance_due || 0)));
      }
    } else if (v.voucher_kind === 'PURCHASE_BILL' || v.voucher_kind === 'OLD_GOLD_VOUCHER') {
      totalPurchases = round2(totalPurchases + Number(v.subtotal || 0));
      payables = round2(payables + Number(v.balance_due || 0));
      m.purchases = round2(m.purchases + Number(v.subtotal || 0));
    } else if (v.voucher_kind === 'CREDIT_NOTE' && !v.is_return_note) {
      if (v.party_type === 'CLIENT') {
        grossRevenue = round2(Math.max(0, grossRevenue - Number(v.subtotal || 0)));
        receivables = round2(Math.max(0, receivables - Number(v.balance_due || 0)));
      } else {
        payables = round2(payables + Number(v.balance_due || 0));
      }
    }
  }

  let expensesTotal = 0;
  let unpaidExpenses = 0;
  for (const exp of expenses || []) {
    if (String(exp.approval_status || 'APPROVED').toUpperCase() === 'REJECTED') continue;
    const amt = round2(Number(exp.amount || 0));
    if (amt <= 0) continue;
    expensesTotal = round2(expensesTotal + amt);
    if (String(exp.status || 'paid').toLowerCase() !== 'paid') {
      unpaidExpenses = round2(unpaidExpenses + amt);
    }
    const m = touchMonth(exp.expense_date || exp.created_at);
    m.expenses = round2(m.expenses + amt);
  }

  const unpaidInvoices = (vouchers || [])
    .filter((v) => !v.is_zero_draft && Number(v.balance_due || 0) > 0 && (v.voucher_kind === 'SALE_INVOICE' || v.voucher_kind === 'PURCHASE_BILL' || v.voucher_kind === 'OLD_GOLD_VOUCHER'))
    .slice(0, 8);

  const pendingChallans = (challans || [])
    .filter((c) => ['OPEN', 'DISPATCHED'].includes(String(c.status || '').toUpperCase()))
    .slice(0, 8);

  const cashflowSeries = Array.from(monthlyMap.values())
    .filter((m) => /^\d{4}-\d{2}$/.test(m.period))
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-6);

  return {
    gross_revenue: grossRevenue,
    total_purchases: totalPurchases,
    gst_collected: round2(cgst + sgst + igst),
    gst_split: { cgst, sgst, igst },
    receivables,
    payables: round2(payables + unpaidExpenses),
    voucher_payables: payables,
    unpaid_expenses: unpaidExpenses,
    expenses_total: expensesTotal,
    zero_draft_count: zeroDraftCount,
    unpaid_invoices: unpaidInvoices,
    pending_challans: pendingChallans,
    cashflow_series: cashflowSeries,
  };
};

export const sanitizeCsvCell = (val) => {
  const s = String(val ?? '');
  const escaped = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped.replace(/"/g, '""')}"`;
  }
  return escaped;
};

export const buildHsnCsv = (hsnRows = []) => {
  const headers = [
    'HSN/SAC Code',
    'Description',
    'GST Rate (%)',
    'Vouchers',
    'Quantity',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Total GST',
    'Total Value',
  ];
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const r of hsnRows || []) {
    lines.push(
      [
        r.hsn_code,
        r.description,
        r.gst_rate,
        r.voucher_count,
        r.total_qty,
        r.taxable_value,
        r.cgst_amount,
        r.sgst_amount,
        r.igst_amount,
        r.total_gst,
        r.total_value,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return lines.join('\r\n');
};
