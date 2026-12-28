import crypto from 'crypto';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const round3 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;

export const RATE_PREFERENCES = [
  { key: 'PRICE_ON_SALE', label: 'Price on Sale' },
  { key: 'NET_PRICE', label: 'Net / Cost Price' },
  { key: 'STOCK_PRICE', label: 'Stock Price' },
  { key: 'TAG_PRICE', label: 'Tag Price' },
  { key: 'WCS_PRICE', label: 'W.C.S. Price' },
  { key: 'MS_PRICE', label: 'M.S. Price' },
];

export const OPENING_ENTRY_TYPES = [
  { key: 'NEW_REF', label: 'New Ref' },
  { key: 'AGAINST_BILL', label: 'Against Bill' },
  { key: 'ON_ACCOUNT', label: 'On Account' },
  { key: 'STOCK_OPENING', label: 'Stock / Metal Opening' },
];

export const CREDIT_SIDE_ACCOUNT_TYPES = new Set([
  'VENDOR',
  'LIABILITY',
  'CAPITAL',
  'LOAN',
  'INCOME',
]);

export const ACCOUNT_TYPE_LABELS = {
  CLIENT: 'Client / Customer',
  VENDOR: 'Vendor / Supplier',
  KARIGAR: 'Karigar / Job-Work',
  BANK_CASH: 'Bank / Cash',
  EXPENSE: 'Expense',
  INCOME: 'Income',
  ASSET: 'Asset',
  LIABILITY: 'Liability',
  CAPITAL: 'Capital',
  LOAN: 'Loan',
  REFINERY: 'Refinery',
  DESIGNER: 'Designer',
  SALESMAN: 'Salesman / Associate',
  FREIGHT: 'Freight / Logistics',
};

export const normalizeAccountRows = (rows = [], defaultCurrency = 'INR', defaultExchRate = 1) => {
  if (!Array.isArray(rows)) return [];
  return rows.map((r, idx) => {
    const qtyCurrency = String(r.currency || defaultCurrency || 'INR').trim() || 'INR';
    const exRate = Math.max(0.0001, Number(r.exchange_rate ?? defaultExchRate ?? 1) || 1);
    const amt = Math.max(0, Number(r.amount || 0) || 0);
    const baseAmt = round2(amt * exRate);
    const drcr = String(r.drcr || 'Dr').toUpperCase() === 'CR' ? 'Cr' : 'Dr';
    const wtVal = Math.max(0, Number(r.weight_value || 0) || 0);
    const wtUnit = ['g', 'ct', 'kg'].includes(String(r.weight_unit || 'g').toLowerCase())
      ? String(r.weight_unit || 'g').toLowerCase()
      : 'g';
    const pcs = Math.max(0, Math.round(Number(r.pcs || 0) || 0));

    return {
      id: r.id ? String(r.id) : null,
      row_order: idx + 1,
      entry_type: OPENING_ENTRY_TYPES.some((t) => t.key === String(r.entry_type || '').toUpperCase())
        ? String(r.entry_type).toUpperCase()
        : 'NEW_REF',
      bill_no: String(r.bill_no || '').trim(),
      ref_no: String(r.ref_no || '').trim(),
      entry_date: r.entry_date ? String(r.entry_date).slice(0, 10) : null,
      currency: qtyCurrency,
      exchange_rate: exRate,
      amount: round2(amt),
      base_amount: baseAmt,
      drcr,
      weight_value: round3(wtVal),
      weight_unit: wtUnit,
      pcs,
      linked_item_id: r.linked_item_id ? String(r.linked_item_id).trim() : null,
      remarks: String(r.remarks || '').trim(),
    };
  });
};

export const computeOpeningSummary = ({
  openingAmount = 0,
  exchangeRate = 1,
  openingDrCr = 'Dr',
  maintainBillWise = false,
  openingEntries = [],
  currency = 'INR',
} = {}) => {
  const safeExch = Math.max(0.0001, Number(exchangeRate || 1) || 1);
  const headerEntered = Math.max(0, Number(openingAmount || 0) || 0);
  const headerDrCr = String(openingDrCr || 'Dr').toUpperCase() === 'CR' ? 'Cr' : 'Dr';
  const rows = normalizeAccountRows(openingEntries, currency, safeExch);

  let totalDr = 0;
  let totalCr = 0;
  let totalWeightG = 0;
  let totalWeightCt = 0;
  let totalPcs = 0;

  for (const r of rows) {
    if (r.drcr === 'Cr') totalCr = round2(totalCr + r.base_amount);
    else totalDr = round2(totalDr + r.base_amount);

    if (r.weight_unit === 'ct') totalWeightCt = round3(totalWeightCt + r.weight_value);
    else if (r.weight_unit === 'kg') totalWeightG = round3(totalWeightG + r.weight_value * 1000);
    else totalWeightG = round3(totalWeightG + r.weight_value);

    totalPcs += r.pcs;
  }

  if (maintainBillWise && rows.length > 0) {
    const netSigned = round2(totalDr - totalCr);
    return {
      mode: 'BILL_WISE',
      opening_amount: headerEntered > 0 ? round2(headerEntered) : round2(Math.abs(netSigned) / safeExch),
      opening_exchange_rate: safeExch,
      opening_base_amount: Math.abs(netSigned),
      opening_drcr: netSigned < 0 ? 'Cr' : 'Dr',
      total_dr: totalDr,
      total_cr: totalCr,
      total_weight_g: totalWeightG,
      total_weight_ct: totalWeightCt,
      total_pcs: totalPcs,
      rows,
    };
  }

  const baseAmt = round2(headerEntered * safeExch);
  return {
    mode: 'HEADER',
    opening_amount: round2(headerEntered),
    opening_exchange_rate: safeExch,
    opening_base_amount: baseAmt,
    opening_drcr: headerDrCr,
    total_dr: headerDrCr === 'Dr' ? baseAmt : 0,
    total_cr: headerDrCr === 'Cr' ? baseAmt : 0,
    total_weight_g: totalWeightG,
    total_weight_ct: totalWeightCt,
    total_pcs: totalPcs,
    rows,
  };
};

export const computePartyOpeningSignedBalance = ({
  accountType = 'CLIENT',
  effectiveBaseAmount = 0,
  effectiveDrCr = 'Dr',
} = {}) => {
  const base = Math.max(0, round2(effectiveBaseAmount));
  const drcr = String(effectiveDrCr || 'Dr').toUpperCase() === 'CR' ? 'Cr' : 'Dr';
  const typeUpper = String(accountType || 'CLIENT').toUpperCase();

  if (CREDIT_SIDE_ACCOUNT_TYPES.has(typeUpper)) {
    return drcr === 'Cr' ? base : round2(-base);
  }
  return drcr === 'Dr' ? base : round2(-base);
};

export const computeOpeningIdempotencyHash = ({
  accountCode = '',
  effectiveBaseAmount = 0,
  effectiveDrCr = 'Dr',
  maintainBillWise = false,
  rows = [],
} = {}) => {
  const payload = {
    accountCode: String(accountCode || '').toUpperCase().trim(),
    effectiveBaseAmount: round2(effectiveBaseAmount),
    effectiveDrCr: String(effectiveDrCr || 'Dr').toUpperCase() === 'CR' ? 'Cr' : 'Dr',
    maintainBillWise: Boolean(maintainBillWise),
    rows: (rows || []).map((r) => ({
      entry_type: r.entry_type,
      bill_no: r.bill_no,
      ref_no: r.ref_no,
      entry_date: r.entry_date,
      currency: r.currency,
      exchange_rate: r.exchange_rate,
      amount: r.amount,
      base_amount: r.base_amount,
      drcr: r.drcr,
      weight_value: r.weight_value,
      weight_unit: r.weight_unit,
      pcs: r.pcs,
      linked_item_id: r.linked_item_id || '',
    })),
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
};

export const maskAccountForRole = (account, canSeeClientNames = false) => {
  if (!account) return account;
  const { password_hash: _ph, ...safe } = account;
  const hasCreds = Boolean(
    safe.has_portal_credentials !== undefined
      ? safe.has_portal_credentials
      : account.password_hash && (safe.login_id || safe.email)
  );
  if (canSeeClientNames) {
    return { ...safe, has_portal_credentials: hasCreds, is_masked: false };
  }
  const typeUpper = String(safe.account_type || '').toUpperCase();
  const isClientAccount = typeUpper === 'CLIENT' || Boolean(safe.client_id);
  if (!isClientAccount) {
    return { ...safe, has_portal_credentials: hasCreds, is_masked: false };
  }
  const codeFallback = safe.client_code || safe.account_code || `CL-${safe.account_seq || '1000'}`;
  return {
    ...safe,
    account_name: codeFallback,
    billing_acc_name: codeFallback,
    contact_person: '',
    mobile: '',
    contact_no: '',
    email: '',
    login_id: '',
    has_portal_credentials: hasCreds,
    is_masked: true,
  };
};
