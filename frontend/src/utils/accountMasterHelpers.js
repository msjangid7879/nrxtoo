import { AUDIT_CSV_HEADERS, getAuditCsvValues } from './auditFormatters.js';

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
      id: r.id ? String(r.id) : `tmp-${idx + 1}`,
      row_order: idx + 1,
      entry_type: OPENING_ENTRY_TYPES.some((t) => t.key === String(r.entry_type || '').toUpperCase())
        ? String(r.entry_type).toUpperCase()
        : 'NEW_REF',
      bill_no: String(r.bill_no || '').trim(),
      ref_no: String(r.ref_no || '').trim(),
      entry_date: r.entry_date ? String(r.entry_date).slice(0, 10) : '',
      currency: qtyCurrency,
      exchange_rate: exRate,
      amount: round2(amt),
      base_amount: baseAmt,
      drcr,
      weight_value: round3(wtVal),
      weight_unit: wtUnit,
      pcs,
      linked_item_id: r.linked_item_id ? String(r.linked_item_id).trim() : '',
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

const escapeCsv = (val) => {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const buildAccountsCsv = (accounts = []) => {
  const headers = [
    'Seq ID',
    'Account Code',
    'Account Name',
    'Account Group',
    'Account Type',
    'Client Code',
    'Currency',
    'Opening Base Amt',
    'Dr/Cr',
    'GSTIN',
    'PAN',
    'State Code',
    'Credit Days',
    'Credit Limit',
    'Status',
    ...AUDIT_CSV_HEADERS,
  ];
  const lines = [headers.map(escapeCsv).join(',')];
  for (const a of accounts || []) {
    lines.push(
      [
        a.account_seq ?? '',
        a.account_code ?? '',
        a.account_name ?? '',
        a.account_group ?? '',
        a.account_type ?? '',
        a.client_code ?? '',
        a.currency ?? 'INR',
        Number(a.opening_base_amount || 0).toFixed(2),
        a.opening_drcr || 'Dr',
        a.is_masked ? '' : a.gstin || '',
        a.is_masked ? '' : a.pan_no || '',
        a.billing_state_code || '',
        a.credit_days ?? 0,
        Number(a.credit_limit || 0).toFixed(2),
        a.is_active !== false ? 'Active' : 'Inactive',
        ...getAuditCsvValues(a),
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\n');
};
