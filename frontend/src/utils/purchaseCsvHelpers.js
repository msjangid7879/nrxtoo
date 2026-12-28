import { AUDIT_CSV_HEADERS, getAuditCsvValues } from '../components/AuditBadge.jsx';
import { computePurchaseRowByMode, normalizePurchaseMode } from './purchaseCalculations.js';

export const csvCell = (val) => {
  const s = String(val ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
};

const STONE_CSV_COLUMNS = [
  ['Type', 'line_type'],
  ['Lot No', 'lot_no'],
  ['Stone SKU', 'stone_sku'],
  ['Stone', 'stone'],
  ['Group', 'stone_group'],
  ['Shape', 'shape'],
  ['Color', 'color'],
  ['Quality', 'quality'],
  ['Origin', 'origin'],
  ['Treatment', 'treatment'],
  ['Size', 'size'],
  ['Avg Wt', 'avg_wt'],
  ['Wt/Pcs', 'wt_per_pcs'],
  ['Pcs', 'pcs'],
  ['Weight (Cts)', 'weight_cts'],
  ['Weight (Gms)', 'weight_gms'],
  ['Gross Wt', 'gross_wt'],
  ['Net Ratio (%)', 'net_ratio_pct'],
  ['Rate In', 'rate_in'],
  ['Cost Rate', 'cost_rate'],
  ['Discount %', 'discount_pct'],
  ['Discount Amt', 'discount_amt'],
  ['Cost Amt', 'cost_amt'],
  ['Update Stone Masters', 'update_masters'],
];

const METAL_CSV_COLUMNS = [
  ['Mt.Type', 'mt_type'],
  ['Metal', 'metal'],
  ['Metal Code', 'metal_code'],
  ['Title', 'title'],
  ['Wastage %', 'wastage_pct'],
  ['Final Fine %', 'final_fine_pct'],
  ['Metal Color', 'metal_color'],
  ['Size/L', 'size_len'],
  ['LotNo', 'lot_no'],
  ['Wt/Pcs', 'wt_per_pcs'],
  ['Pcs', 'pcs'],
  ['Weight', 'weight'],
  ['Fine Wt', 'fine_wt'],
  ['Rate In', 'rate_in'],
  ['Cost Rate', 'cost_rate'],
  ['Discount %', 'discount_pct'],
  ['Discount Amt', 'discount_amt'],
  ['Final Rate', 'final_rate'],
  ['Final Amt', 'final_amt'],
  ['Margin %', 'margin_pct'],
  ['MtM LRate', 'mtm_lrate'],
];

const TOOLS_CSV_COLUMNS = [
  ['Tools', 'tools_name'],
  ['Tools Group', 'tools_group'],
  ['LotNo', 'lot_no'],
  ['Pcs', 'pcs'],
  ['Weight', 'weight'],
  ['Unit', 'unit'],
  ['Rate In', 'rate_in'],
  ['Cost Rate', 'cost_rate'],
  ['Discount %', 'discount_pct'],
  ['Discount Amt', 'discount_amt'],
  ['Final Rate', 'final_rate'],
  ['Final Amt', 'final_amt'],
  ['Location', 'location'],
  ['Remark', 'remark'],
  ['Pay Mode', 'pay_mode'],
  ['Cheque No', 'cheque_no'],
];

export const getColumnsForPurchaseMode = (mode) => {
  const m = normalizePurchaseMode(mode);
  if (m === 'METAL') return METAL_CSV_COLUMNS;
  if (m === 'TOOLS') return TOOLS_CSV_COLUMNS;
  return STONE_CSV_COLUMNS;
};

export const buildPurchaseModeCsv = ({ mode = 'STONE', voucher = {}, rows = [], includeAudit = true }) => {
  const cleanMode = normalizePurchaseMode(mode);
  const cols = getColumnsForPurchaseMode(cleanMode);
  const header = [
    'Vr No',
    'Vr Date',
    'Supplier',
    'Currency',
    ...cols.map(([h]) => h),
    ...(includeAudit ? AUDIT_CSV_HEADERS : []),
  ];
  const calcRows = (rows || []).map((r) => computePurchaseRowByMode(cleanMode, r));
  const lines = [header.map(csvCell).join(',')];

  for (const r of calcRows) {
    lines.push(
      [
        voucher.vr_no || '',
        voucher.vr_date ? String(voucher.vr_date).slice(0, 10) : '',
        voucher.supplier_name || '',
        voucher.currency || 'INR',
        ...cols.map(([, key]) => {
          const val = r[key];
          if (typeof val === 'boolean') return val ? 'YES' : 'NO';
          return val ?? '';
        }),
        ...(includeAudit ? getAuditCsvValues(voucher) : []),
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return '\uFEFF' + lines.join('\r\n');
};

export const buildPurchaseTemplateCsv = (mode = 'STONE') => {
  const cleanMode = normalizePurchaseMode(mode);
  const cols = getColumnsForPurchaseMode(cleanMode);
  const sampleRow =
    cleanMode === 'METAL'
      ? {
          mt_type: 'Raw / Bullion',
          metal: 'Gold',
          metal_code: 'MTL-AU-999',
          title: '24K (999)',
          wastage_pct: 0,
          final_fine_pct: 99.9,
          metal_color: 'Yellow',
          size_len: 'Bar',
          lot_no: 'AU-LOT-1',
          wt_per_pcs: 100,
          pcs: 1,
          weight: 100,
          fine_wt: 99.9,
          rate_in: 'Gms',
          cost_rate: 7600,
          discount_pct: 0,
          discount_amt: 0,
          final_rate: 7600,
          final_amt: 760000,
          margin_pct: 5,
          mtm_lrate: 7650,
        }
      : cleanMode === 'TOOLS'
      ? {
          tools_name: 'Mettler Bench Scale 0.001g',
          tools_group: 'Weighing Scale',
          lot_no: 'TOL-001',
          pcs: 1,
          weight: 1.5,
          unit: 'pcs',
          rate_in: 'Pcs',
          cost_rate: 24500,
          discount_pct: 0,
          discount_amt: 0,
          final_rate: 24500,
          final_amt: 24500,
          location: 'MAIN_VAULT',
          remark: 'Calibration cert included',
          pay_mode: 'BANK_TRANSFER',
          cheque_no: '',
        }
      : {
          line_type: 'Actual',
          lot_no: 'DIA-L1',
          stone_sku: 'STN-DIA-01',
          stone: 'Diamond',
          stone_group: 'Natural Diamond',
          shape: 'Round Brilliant',
          color: 'F',
          quality: 'VVS1',
          origin: 'Natural / Surat',
          treatment: 'Untreated',
          size: '1.50mm',
          avg_wt: 0.015,
          wt_per_pcs: 0.015,
          pcs: 100,
          weight_cts: 1.5,
          weight_gms: 0.3,
          gross_wt: 0.3,
          net_ratio_pct: 100,
          rate_in: 'Cts',
          cost_rate: 48000,
          discount_pct: 5,
          discount_amt: 3600,
          cost_amt: 68400,
          update_masters: false,
        };

  return (
    '\uFEFF' +
    [
      cols.map(([h]) => h).map(csvCell).join(','),
      cols.map(([, k]) => (typeof sampleRow[k] === 'boolean' ? (sampleRow[k] ? 'YES' : 'NO') : sampleRow[k] ?? '')).map(csvCell).join(','),
    ].join('\r\n')
  );
};

export const parseCsvTextToMatrix = (text = '') => {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => String(c).trim() !== '')) rows.push(row);
  return rows;
};

export const parsePurchaseImportCsv = (csvText = '', mode = 'STONE') => {
  const cleanMode = normalizePurchaseMode(mode);
  const cols = getColumnsForPurchaseMode(cleanMode);
  const matrix = parseCsvTextToMatrix(csvText);
  if (matrix.length < 2) {
    return { rows: [], error: 'CSV file must contain a header row and at least one data row.' };
  }

  const headerMap = new Map();
  cols.forEach(([label, key]) => {
    headerMap.set(label.toLowerCase().trim(), key);
    headerMap.set(key.toLowerCase().trim(), key);
  });

  const rawHeaders = matrix[0].map((h) => String(h || '').trim());
  const mappedKeys = rawHeaders.map((h) => headerMap.get(h.toLowerCase()) || null);
  if (!mappedKeys.some(Boolean)) {
    return { rows: [], error: 'No matching columns found. Download the sample template for this mode and retry.' };
  }

  const parsedRows = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i];
    const obj = {};
    mappedKeys.forEach((key, colIdx) => {
      if (!key) return;
      let val = String(rawRow[colIdx] ?? '').trim();
      if (/^'/.test(val)) val = val.slice(1);
      if (key === 'update_masters') {
        obj[key] = /^(true|yes|1|y)$/i.test(val);
      } else {
        obj[key] = val;
      }
    });
    parsedRows.push(computePurchaseRowByMode(cleanMode, obj));
  }

  return { rows: parsedRows, error: '' };
};
