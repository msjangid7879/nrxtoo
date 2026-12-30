/**
 * Frontend utilities for Job Card Format Designer, Excel-style grid mutations,
 * Code-39 SVG barcode rendering, live preview, and @media print HTML rendering.
 * Zero dummy data: renders real Job Card / Shop values only (or token keys when previewing blank schema).
 */

import { resolveImageUrl } from './imageUrl.js';
import { formatJobNo } from './jobNumber.js';
import { formatDateIso, normalizeStageSchedule } from './productionScheduleUtils.js';

export const MAX_JOB_CARD_TEMPLATES_PER_SHOP = 5;

export const JOB_CARD_PAGE_SIZES = ['A4', 'A5', 'Thermal/Sticker'];
export const JOB_CARD_ORIENTATIONS = ['PORTRAIT', 'LANDSCAPE'];

export const JOB_CARD_PLACEHOLDER_GROUPS = [
  {
    group: 'Job / Order',
    items: [
      { token: '{{job_no}}', label: 'Job No', defaultHeader: 'JOB NO' },
      { token: '{{order_no}}', label: 'Order No', defaultHeader: 'ORDER NO' },
      { token: '{{order_ref_no}}', label: 'Ord Ref No', defaultHeader: 'ORD REF NO' },
      { token: '{{ord_date}}', label: 'Ord Date', defaultHeader: 'ORD DATE' },
      { token: '{{due_date}}', label: 'Due Date', defaultHeader: 'DUE DATE' },
      { token: '{{prod_date}}', label: 'Prod Date', defaultHeader: 'PROD DATE' },
      { token: '{{client_code}}', label: 'Client Code', defaultHeader: 'CLIENT' },
      { token: '{{pcs}}', label: 'Job Pcs', defaultHeader: 'JOB PCS' },
      { token: '{{order_qty}}', label: 'Order Qty', defaultHeader: 'ORDER QTY' },
    ],
  },
  {
    group: 'Item / SKU',
    items: [
      { token: '{{sku}}', label: 'SKU', defaultHeader: 'SKU' },
      { token: '{{item}}', label: 'Item Name', defaultHeader: 'ITEM' },
      { token: '{{metal}}', label: 'Metal', defaultHeader: 'METAL' },
      { token: '{{color}}', label: 'Color', defaultHeader: 'COLOR' },
      { token: '{{size}}', label: 'Size', defaultHeader: 'SIZE' },
      { token: '{{plating}}', label: 'Plating', defaultHeader: 'PLATING' },
      { token: '{{remarks}}', label: 'Remarks', defaultHeader: 'REMARKS' },
      { token: '{{udf1}}', label: 'UDF 1', defaultHeader: 'UDF 1' },
      { token: '{{udf2}}', label: 'UDF 2', defaultHeader: 'UDF 2' },
      { token: '{{sku_image}}', label: 'SKU Image', defaultHeader: 'DESIGN PHOTO', kind: 'MEDIA' },
      { token: '{{barcode_qr}}', label: 'Barcode / QR', defaultHeader: 'BARCODE', kind: 'BARCODE' },
    ],
  },
  {
    group: 'Tables / Blocks',
    items: [
      { token: '{{process_schedule_table}}', label: 'Process Schedule Table', defaultHeader: 'PROCESS SCHEDULE', kind: 'BLOCK' },
      { token: '{{stone_bom_table}}', label: 'Stone BOM Table', defaultHeader: 'STONE REQUIREMENT', kind: 'BLOCK' },
      { token: '{{component_bom_table}}', label: 'Component BOM Table', defaultHeader: 'COMPONENTS / MOULD', kind: 'BLOCK' },
      { token: '{{weight_box}}', label: 'Weight Box', defaultHeader: 'WEIGHTS SUMMARY', kind: 'BLOCK' },
    ],
  },
  {
    group: 'Shop Branding',
    items: [
      { token: '{{shop_name}}', label: 'Shop Name', defaultHeader: '' },
      { token: '{{shop_logo}}', label: 'Shop Logo', defaultHeader: '', kind: 'MEDIA' },
    ],
  },
];

export const ALL_JOB_CARD_PLACEHOLDERS = JOB_CARD_PLACEHOLDER_GROUPS.flatMap((g) => g.items);

export function normalizePageSize(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'a5') return 'A5';
  if (s.includes('thermal') || s.includes('sticker')) return 'Thermal/Sticker';
  return 'A4';
}

export function normalizeOrientation(raw) {
  return String(raw || '').trim().toUpperCase() === 'LANDSCAPE' ? 'LANDSCAPE' : 'PORTRAIT';
}

export function normalizeColWidths(colCount, rawWidths = []) {
  const count = Math.min(6, Math.max(2, parseInt(colCount || 4, 10) || 4));
  const vals = Array.from({ length: count }, (_, idx) => {
    const n = Number(Array.isArray(rawWidths) ? rawWidths[idx] : 0);
    return Number.isFinite(n) && n >= 5 ? n : 100 / count;
  });
  const total = vals.reduce((s, v) => s + v, 0) || 100;
  const scaled = vals.map((v) => Number(((v / total) * 100).toFixed(2)));
  const diff = Number((100 - scaled.reduce((s, v) => s + v, 0)).toFixed(2));
  scaled[scaled.length - 1] = Number((scaled[scaled.length - 1] + diff).toFixed(2));
  return scaled;
}

export function createStarterJobCardLayout(pageSize = 'A4') {
  const size = normalizePageSize(pageSize);

  if (size === 'Thermal/Sticker') {
    return {
      version: 1,
      columns: 2,
      colWidths: [55, 45],
      showGridBorders: true,
      fontSizePx: 9,
      cellPaddingPx: 4,
      paperWidthMm: 100,
      paperHeightMm: 75,
      customTitle: 'JOB STICKER',
      footerNote: '',
      rows: [
        {
          id: 'r-brand',
          title: 'Header',
          enabled: true,
          cells: [
            { id: 'c1', colSpan: 1, enabled: true, label: '', valueTemplate: '{{shop_name}}', align: 'left', bold: true, bg: '#fafafa', kind: 'HEADER' },
            { id: 'c2', colSpan: 1, enabled: true, label: 'JOB', valueTemplate: '{{job_no}}', align: 'right', bold: true, bg: '#fef3c7', kind: 'FIELD' },
          ],
        },
        {
          id: 'r-item',
          title: 'SKU & Photo',
          enabled: true,
          cells: [
            { id: 'c3', colSpan: 1, enabled: true, label: 'SKU / ITEM', valueTemplate: '{{sku}} — {{item}}', align: 'left', bold: true, bg: '#ffffff', kind: 'FIELD' },
            { id: 'c4', colSpan: 1, enabled: true, label: '', valueTemplate: '{{sku_image}}', align: 'center', bold: false, bg: '#ffffff', kind: 'MEDIA' },
          ],
        },
        {
          id: 'r-meta',
          title: 'Specs & Weights',
          enabled: true,
          cells: [
            { id: 'c5', colSpan: 1, enabled: true, label: 'ORD / DUE', valueTemplate: '{{order_no}} • {{due_date}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
            { id: 'c6', colSpan: 1, enabled: true, label: 'METAL / PCS', valueTemplate: '{{metal}} {{color}} • {{pcs}} pcs', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          ],
        },
        {
          id: 'r-wt',
          title: 'Weights Box',
          enabled: true,
          cells: [
            { id: 'c7', colSpan: 2, enabled: true, label: '', valueTemplate: '{{weight_box}}', align: 'left', bold: false, bg: '#fafafa', kind: 'BLOCK' },
          ],
        },
        {
          id: 'r-bc',
          title: 'Barcode',
          enabled: true,
          cells: [
            { id: 'c8', colSpan: 2, enabled: true, label: '', valueTemplate: '{{barcode_qr}}', align: 'center', bold: false, bg: '#ffffff', kind: 'BARCODE' },
          ],
        },
      ],
    };
  }

  const isA5 = size === 'A5';
  return {
    version: 1,
    columns: 4,
    colWidths: [25, 25, 25, 25],
    showGridBorders: true,
    fontSizePx: isA5 ? 10 : 11,
    cellPaddingPx: isA5 ? 5 : 6,
    paperWidthMm: null,
    paperHeightMm: null,
    customTitle: 'PRODUCTION JOB CARD',
    footerNote: '',
    rows: [
      {
        id: 'r-shop',
        title: 'Shop Branding & Job No',
        enabled: true,
        cells: [
          { id: 'c-logo', colSpan: 1, enabled: true, label: '', valueTemplate: '{{shop_logo}}', align: 'center', bold: false, bg: '#ffffff', kind: 'MEDIA' },
          { id: 'c-shop', colSpan: 2, enabled: true, label: 'WORKSHOP', valueTemplate: '{{shop_name}}', align: 'left', bold: true, bg: '#fafafa', kind: 'HEADER' },
          { id: 'c-job', colSpan: 1, enabled: true, label: 'JOB CARD NO', valueTemplate: '{{job_no}}', align: 'right', bold: true, bg: '#fef3c7', kind: 'FIELD' },
        ],
      },
      {
        id: 'r-order',
        title: 'Order & Dates',
        enabled: true,
        cells: [
          { id: 'c-ord', colSpan: 1, enabled: true, label: 'ORDER NO', valueTemplate: '{{order_no}}', align: 'left', bold: true, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-ref', colSpan: 1, enabled: true, label: 'ORD REF NO', valueTemplate: '{{order_ref_no}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-cli', colSpan: 1, enabled: true, label: 'CLIENT CODE', valueTemplate: '{{client_code}}', align: 'left', bold: true, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-due', colSpan: 1, enabled: true, label: 'DUE DATE', valueTemplate: '{{due_date}}', align: 'right', bold: true, bg: '#fffbeb', kind: 'FIELD' },
        ],
      },
      {
        id: 'r-dates',
        title: 'Production Dates & Qty',
        enabled: true,
        cells: [
          { id: 'c-odate', colSpan: 1, enabled: true, label: 'ORD DATE', valueTemplate: '{{ord_date}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-pdate', colSpan: 1, enabled: true, label: 'PROD DATE', valueTemplate: '{{prod_date}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-oqty', colSpan: 1, enabled: true, label: 'ORDER QTY', valueTemplate: '{{order_qty}}', align: 'right', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-pcs', colSpan: 1, enabled: true, label: 'JOB PCS', valueTemplate: '{{pcs}}', align: 'right', bold: true, bg: '#ffffff', kind: 'FIELD' },
        ],
      },
      {
        id: 'r-sku',
        title: 'Item & SKU Specs',
        enabled: true,
        cells: [
          { id: 'c-sku', colSpan: 1, enabled: true, label: 'SKU', valueTemplate: '{{sku}}', align: 'left', bold: true, bg: '#fafafa', kind: 'FIELD' },
          { id: 'c-item', colSpan: 2, enabled: true, label: 'ITEM DESCRIPTION', valueTemplate: '{{item}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-img', colSpan: 1, enabled: true, label: 'DESIGN SNAP', valueTemplate: '{{sku_image}}', align: 'center', bold: false, bg: '#ffffff', kind: 'MEDIA' },
        ],
      },
      {
        id: 'r-specs',
        title: 'Metal, Color, Size & Plating',
        enabled: true,
        cells: [
          { id: 'c-mtl', colSpan: 1, enabled: true, label: 'METAL', valueTemplate: '{{metal}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-clr', colSpan: 1, enabled: true, label: 'COLOR', valueTemplate: '{{color}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-sz', colSpan: 1, enabled: true, label: 'SIZE', valueTemplate: '{{size}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-plt', colSpan: 1, enabled: true, label: 'PLATING', valueTemplate: '{{plating}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
        ],
      },
      {
        id: 'r-weights',
        title: 'Weights & Barcode',
        enabled: true,
        cells: [
          { id: 'c-wt', colSpan: 2, enabled: true, label: 'WEIGHTS SUMMARY', valueTemplate: '{{weight_box}}', align: 'left', bold: false, bg: '#fafafa', kind: 'BLOCK' },
          { id: 'c-bc', colSpan: 2, enabled: true, label: 'JOB BARCODE', valueTemplate: '{{barcode_qr}}', align: 'center', bold: false, bg: '#ffffff', kind: 'BARCODE' },
        ],
      },
      {
        id: 'r-remarks',
        title: 'Remarks & Custom Fields',
        enabled: true,
        cells: [
          { id: 'c-rem', colSpan: 2, enabled: true, label: 'REMARKS / INSTRUCTIONS', valueTemplate: '{{remarks}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-udf1', colSpan: 1, enabled: true, label: 'UDF 1', valueTemplate: '{{udf1}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
          { id: 'c-udf2', colSpan: 1, enabled: true, label: 'UDF 2', valueTemplate: '{{udf2}}', align: 'left', bold: false, bg: '#ffffff', kind: 'FIELD' },
        ],
      },
      {
        id: 'r-proc',
        title: 'Process Schedule Table',
        enabled: true,
        cells: [
          { id: 'c-proc', colSpan: 4, enabled: true, label: 'PROCESS SCHEDULE & DUE DATES', valueTemplate: '{{process_schedule_table}}', align: 'left', bold: false, bg: '#ffffff', kind: 'BLOCK' },
        ],
      },
      {
        id: 'r-stone',
        title: 'Stone BOM Table',
        enabled: true,
        cells: [
          { id: 'c-st', colSpan: 4, enabled: true, label: 'STONE REQUIREMENT BOM', valueTemplate: '{{stone_bom_table}}', align: 'left', bold: false, bg: '#ffffff', kind: 'BLOCK' },
        ],
      },
      {
        id: 'r-comp',
        title: 'Component BOM Table',
        enabled: true,
        cells: [
          { id: 'c-cp', colSpan: 4, enabled: true, label: 'COMPONENT / MOULD BOM', valueTemplate: '{{component_bom_table}}', align: 'left', bold: false, bg: '#ffffff', kind: 'BLOCK' },
        ],
      },
    ],
  };
}

export function normalizeJobCardLayout(rawLayout = null, pageSize = 'A4') {
  const starter = createStarterJobCardLayout(pageSize);
  const src = rawLayout && typeof rawLayout === 'object' && !Array.isArray(rawLayout) ? rawLayout : starter;
  const columns = Math.min(6, Math.max(2, parseInt(src.columns || starter.columns || 4, 10) || 4));
  const colWidths = normalizeColWidths(columns, src.colWidths);

  const rawRows = Array.isArray(src.rows) && src.rows.length > 0 ? src.rows : starter.rows;
  const rows = rawRows.map((r, rIdx) => {
    const rawCells = Array.isArray(r?.cells) && r.cells.length > 0 ? r.cells : [];
    const cells = rawCells.map((c, cIdx) => {
      const span = Math.min(columns, Math.max(1, parseInt(c?.colSpan || 1, 10) || 1));
      const align = ['left', 'center', 'right'].includes(String(c?.align || '').toLowerCase())
        ? String(c.align).toLowerCase()
        : 'left';
      return {
        id: String(c?.id || `cell-${rIdx + 1}-${cIdx + 1}`),
        colSpan: span,
        enabled: c?.enabled !== false,
        label: String(c?.label ?? ''),
        valueTemplate: String(c?.valueTemplate ?? ''),
        align,
        bold: Boolean(c?.bold),
        bg: /^#[0-9a-fA-F]{3,8}$/.test(String(c?.bg || '')) ? String(c.bg) : '#ffffff',
        kind: ['FIELD', 'HEADER', 'MEDIA', 'BARCODE', 'BLOCK'].includes(String(c?.kind || '').toUpperCase())
          ? String(c.kind).toUpperCase()
          : 'FIELD',
      };
    });
    return {
      id: String(r?.id || `row-${rIdx + 1}`),
      title: String(r?.title || `Row ${rIdx + 1}`),
      enabled: r?.enabled !== false,
      cells,
    };
  });

  const widthNum = Number(src.paperWidthMm);
  const heightNum = Number(src.paperHeightMm);

  return {
    version: 1,
    columns,
    colWidths,
    showGridBorders: src.showGridBorders !== false,
    fontSizePx: Math.min(18, Math.max(7, parseInt(src.fontSizePx || 11, 10) || 11)),
    cellPaddingPx: Math.min(16, Math.max(2, parseInt(src.cellPaddingPx || 6, 10) || 6)),
    paperWidthMm: Number.isFinite(widthNum) && widthNum >= 30 && widthNum <= 400 ? widthNum : null,
    paperHeightMm: Number.isFinite(heightNum) && heightNum >= 20 && heightNum <= 400 ? heightNum : null,
    customTitle: String(src.customTitle ?? starter.customTitle).slice(0, 120),
    footerNote: String(src.footerNote ?? '').slice(0, 300),
    rows,
  };
}

export function isPlaceholderPresent(layout, token) {
  const rows = Array.isArray(layout?.rows) ? layout.rows : [];
  for (const r of rows) {
    if (r.enabled === false) continue;
    for (const c of r.cells || []) {
      if (c.enabled === false) continue;
      if (String(c.valueTemplate || '').includes(token)) return true;
    }
  }
  return false;
}

export function togglePlaceholderInLayout(layout, item) {
  const norm = normalizeJobCardLayout(layout);
  const token = item.token;
  let foundAny = false;
  let foundEnabled = false;

  for (const r of norm.rows) {
    for (const c of r.cells) {
      if (String(c.valueTemplate || '').includes(token)) {
        foundAny = true;
        if (r.enabled !== false && c.enabled !== false) {
          foundEnabled = true;
        }
      }
    }
  }

  if (foundAny) {
    const nextEnabled = !foundEnabled;
    const nextRows = norm.rows.map((r) => {
      const matchesRow = r.cells.some((c) => String(c.valueTemplate || '').includes(token));
      if (!matchesRow) return r;
      const nextCells = r.cells.map((c) =>
        String(c.valueTemplate || '').includes(token) ? { ...c, enabled: nextEnabled } : c
      );
      const anyCellEnabled = nextCells.some((c) => c.enabled !== false);
      return {
        ...r,
        enabled: nextEnabled ? true : anyCellEnabled,
        cells: nextCells,
      };
    });
    return { ...norm, rows: nextRows };
  }

  // Not yet in grid -> append a clean row for it
  const isFullBlock = item.kind === 'BLOCK';
  const newRowId = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newCell = {
    id: `cell-${Date.now()}`,
    colSpan: isFullBlock ? norm.columns : 1,
    enabled: true,
    label: item.defaultHeader || item.label.toUpperCase(),
    valueTemplate: token,
    align: item.kind === 'MEDIA' || item.kind === 'BARCODE' ? 'center' : 'left',
    bold: false,
    bg: '#ffffff',
    kind: item.kind || 'FIELD',
  };
  const cells = isFullBlock
    ? [newCell]
    : [
        newCell,
        ...Array.from({ length: Math.max(0, norm.columns - 1) }, (_, idx) => ({
          id: `cell-${Date.now()}-pad-${idx}`,
          colSpan: 1,
          enabled: true,
          label: '',
          valueTemplate: '',
          align: 'left',
          bold: false,
          bg: '#ffffff',
          kind: 'FIELD',
        })),
      ];
  return {
    ...norm,
    rows: [
      ...norm.rows,
      {
        id: newRowId,
        title: item.label,
        enabled: true,
        cells,
      },
    ],
  };
}

export function getPaperDimensionsMm(pageSize = 'A4', orientation = 'PORTRAIT', layout = null) {
  const size = normalizePageSize(pageSize);
  const orient = normalizeOrientation(orientation);
  let w = 210;
  let h = 297;
  if (size === 'A5') {
    w = 148;
    h = 210;
  } else if (size === 'Thermal/Sticker') {
    w = Number(layout?.paperWidthMm || 100);
    h = Number(layout?.paperHeightMm || 75);
  }
  return orient === 'LANDSCAPE' && size !== 'Thermal/Sticker'
    ? { widthMm: h, heightMm: w }
    : orient === 'LANDSCAPE' && size === 'Thermal/Sticker' && w < h
    ? { widthMm: h, heightMm: w }
    : { widthMm: w, heightMm: h };
}

// Standard Code-39 patterns (0-9, A-Z, -. $/+%) for scanner-ready inline SVG barcodes
const CODE39_MAP = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', 'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw',
  'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn', 'F': 'nnwnwwnnn',
  'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww',
  'O': 'wnnnwnnwn', 'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn',
  'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn', 'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw',
  'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn', 'Z': 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn',
};

export function renderCode39BarcodeSvg(rawValue, { height = 34 } = {}) {
  const clean = String(rawValue || '')
    .toUpperCase()
    .replace(/[^0-9A-Z\-. $/+%]/g, '');
  if (!clean) return '';
  const encoded = `*${clean}*`;
  const narrow = 1.5;
  const wide = 3.5;
  const gap = 1.5;
  let x = 0;
  const rects = [];

  for (const ch of encoded) {
    const pattern = CODE39_MAP[ch];
    if (!pattern) continue;
    for (let i = 0; i < pattern.length; i += 1) {
      const w = pattern[i] === 'w' ? wide : narrow;
      if (i % 2 === 0) {
        rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#171717" />`);
      }
      x += w;
    }
    x += gap;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(10, x)} ${height}" style="max-width:100%;height:${height}px;display:block;margin:0 auto;">${rects.join('')}</svg>`;
}

const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function buildJobCardScalarMap({ job = null, shop = {}, canRevealClientNames = false } = {}) {
  if (!job) {
    return null;
  }
  const clientLabel =
    job.order_type === 'Stock'
      ? 'Stock'
      : canRevealClientNames && job.client_name
      ? job.client_code && job.client_code !== job.client_name
        ? `${job.client_code} (${job.client_name})`
        : job.client_name
      : job.client_code || 'Stock';

  return {
    '{{job_no}}': `#${formatJobNo(job.job_no)}`,
    '{{order_no}}': job.order_no || '—',
    '{{order_ref_no}}': job.ref_no || '—',
    '{{ord_date}}': formatDateIso(job.order_date) || '—',
    '{{due_date}}': formatDateIso(job.del_date) || '—',
    '{{prod_date}}': formatDateIso(job.prod_date) || '—',
    '{{client_code}}': clientLabel,
    '{{pcs}}': String(job.job_pcs ?? 1),
    '{{order_qty}}': String(job.ord_pcs ?? job.job_pcs ?? 1),
    '{{sku}}': job.sku || '—',
    '{{item}}': job.item_name || '—',
    '{{metal}}': job.metal || '—',
    '{{color}}': job.color || '—',
    '{{size}}': job.size || '—',
    '{{plating}}': job.plating || '—',
    '{{remarks}}': job.remarks || '—',
    '{{udf1}}': job.udf1 || '—',
    '{{udf2}}': job.udf2 || '—',
    '{{shop_name}}': shop?.name || '—',
  };
}

function renderJobCardCellHtml({ cell, job, shop, canRevealClientNames, scalarMap, fontSizePx }) {
  const tpl = String(cell?.valueTemplate || '');
  const labelHtml = cell?.label
    ? `<div style="font-size:${Math.max(7, fontSizePx - 2)}px;text-transform:uppercase;letter-spacing:0.04em;color:#525252;font-weight:700;margin-bottom:2px;">${escapeHtml(cell.label)}</div>`
    : '';

  // Special block/media placeholders (no dummy data: use real data or show schema token when previewing without a job)
  if (tpl.includes('{{shop_logo}}')) {
    const logoUrl = resolveImageUrl(shop?.logo_url || '');
    const inner = logoUrl
      ? `<img src="${escapeHtml(logoUrl)}" alt="Shop Logo" style="max-height:42px;max-width:100%;object-fit:contain;display:inline-block;" />`
      : `<div style="font-size:10px;color:#737373;border:1px dashed #d4d4d4;padding:4px 8px;border-radius:4px;display:inline-block;">${job ? escapeHtml(shop?.name?.slice(0, 14) || 'LOGO') : '{{shop_logo}}'}</div>`;
    return `${labelHtml}${inner}`;
  }

  if (tpl.includes('{{sku_image}}')) {
    const imgRaw = job?.snap_url || (Array.isArray(job?.sku_images) ? job.sku_images[0] : '') || '';
    const imgUrl = imgRaw ? resolveImageUrl(imgRaw) : '';
    const inner = imgUrl
      ? `<img src="${escapeHtml(imgUrl)}" alt="SKU" style="max-height:64px;max-width:100%;object-fit:contain;display:inline-block;border:1px solid #e5e5e5;border-radius:4px;background:#fff;padding:2px;" />`
      : `<div style="font-size:9px;color:#737373;border:1px dashed #d4d4d4;padding:8px 6px;border-radius:4px;">${job ? 'No Photo' : '{{sku_image}}'}</div>`;
    return `${labelHtml}${inner}`;
  }

  if (tpl.includes('{{barcode_qr}}')) {
    const code = job ? String(job.barcode_value || formatJobNo(job.job_no) || '') : '';
    const svg = code ? renderCode39BarcodeSvg(code, { height: 28 }) : '';
    const inner = code
      ? `<div style="text-align:center;">${svg}<div style="font-family:monospace;font-size:9px;font-weight:700;margin-top:2px;">${escapeHtml(code)}</div></div>`
      : `<div style="font-family:monospace;font-size:10px;color:#737373;border:1px dashed #d4d4d4;padding:6px;">{{barcode_qr}}</div>`;
    return `${labelHtml}${inner}`;
  }

  if (tpl.includes('{{weight_box}}')) {
    const inner = job
      ? `<div style="display:flex;flex-wrap:wrap;gap:10px;font-family:monospace;font-size:${Math.max(8, fontSizePx)}px;">
          <span>Gross: <strong>${Number(job.gross_wt || 0).toFixed(3)}g</strong></span>
          <span>Net: <strong>${Number(job.net_wt || 0).toFixed(3)}g</strong></span>
          <span>Pcs: <strong>${Number(job.job_pcs || 1)}</strong></span>
          ${job.repair_flag ? `<span style="color:#9f1239;font-weight:700;">REPAIR C${Number(job.repair_cycle || 1)}</span>` : ''}
        </div>`
      : `<div style="font-family:monospace;font-size:10px;color:#525252;">Gross: {{gross_wt}} • Net: {{net_wt}} • Pcs: {{pcs}}</div>`;
    return `${labelHtml}${inner}`;
  }

  if (tpl.includes('{{process_schedule_table}}')) {
    if (!job) {
      return `${labelHtml}<div style="font-size:10px;color:#525252;font-family:monospace;border:1px dashed #d4d4d4;padding:6px;">{{process_schedule_table}} (# | Process | P-Date | Remark | Sign)</div>`;
    }
    const sched = normalizeStageSchedule({
      process_sequence: job.process_sequence || [],
      process_due_dates: job.process_due_dates || {},
      stage_schedule: job.stage_schedule || [],
    }).stageSchedule;
    const rowsHtml =
      sched.length === 0
        ? `<tr><td colspan="5" style="padding:4px 6px;text-align:center;color:#737373;">No stages assigned</td></tr>`
        : sched
            .map(
              (st, idx) => `<tr>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;font-family:monospace;">${idx + 1}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;font-family:monospace;font-weight:700;">${escapeHtml(st.process_code)}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;font-family:monospace;">${escapeHtml(st.p_date || st.stage_due_date || '—')}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;">${escapeHtml(st.process_remark || '—')}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;font-size:9px;">${escapeHtml(st.stage_status || 'PENDING')}</td>
              </tr>`
            )
            .join('');
    return `${labelHtml}<table style="width:100%;border-collapse:collapse;font-size:${Math.max(8, fontSizePx - 1)}px;margin-top:2px;">
      <thead>
        <tr style="background:#f5f5f5;">
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;width:24px;">#</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Stage</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">P-Date</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Instruction</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Sign / Status</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
  }

  if (tpl.includes('{{stone_bom_table}}')) {
    if (!job) {
      return `${labelHtml}<div style="font-size:10px;color:#525252;font-family:monospace;border:1px dashed #d4d4d4;padding:6px;">{{stone_bom_table}} (Stone | Shape | Pcs | Carat | Setting)</div>`;
    }
    const mult = Math.max(1, Number(job.job_pcs || 1));
    const stones = Array.isArray(job.stone_bom) ? job.stone_bom : [];
    const rowsHtml =
      stones.length === 0
        ? `<tr><td colspan="5" style="padding:4px 6px;text-align:center;color:#737373;">No stone BOM lines</td></tr>`
        : stones
            .map(
              (sb) => `<tr>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;font-weight:600;">${escapeHtml(sb.stone_sku || sb.stone_name || sb.stone_type || 'Stone')}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;">${escapeHtml(sb.shape || '—')}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;font-family:monospace;">${Math.round(Number(sb.pcs || 0) * mult)}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;font-family:monospace;">${(Number(sb.total_ct ?? sb.wt_cts ?? 0) * mult).toFixed(3)}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;">${escapeHtml(sb.setting_type || '—')}</td>
              </tr>`
            )
            .join('');
    return `${labelHtml}<table style="width:100%;border-collapse:collapse;font-size:${Math.max(8, fontSizePx - 1)}px;margin-top:2px;">
      <thead>
        <tr style="background:#f5f5f5;">
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Stone / SKU</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Shape</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;">Pcs</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;">Carat (ct)</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Setting</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
  }

  if (tpl.includes('{{component_bom_table}}')) {
    if (!job) {
      return `${labelHtml}<div style="font-size:10px;color:#525252;font-family:monospace;border:1px dashed #d4d4d4;padding:6px;">{{component_bom_table}} (Component | Metal | Qty | Wt)</div>`;
    }
    const mult = Math.max(1, Number(job.job_pcs || 1));
    const comps = Array.isArray(job.component_bom) ? job.component_bom : [];
    const rowsHtml =
      comps.length === 0
        ? `<tr><td colspan="4" style="padding:4px 6px;text-align:center;color:#737373;">No component BOM lines</td></tr>`
        : comps
            .map(
              (cb) => `<tr>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;font-weight:600;">${escapeHtml(cb.component_name || cb.name || cb.comp_sku || 'Component')}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;">${escapeHtml(cb.metal || '—')}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;font-family:monospace;">${Math.round(Number(cb.qty ?? cb.pcs ?? 1) * mult)}</td>
                <td style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;font-family:monospace;">${(Number(cb.weight_g ?? cb.weight ?? cb.wt_gms ?? 0) * mult).toFixed(3)}g</td>
              </tr>`
            )
            .join('');
    return `${labelHtml}<table style="width:100%;border-collapse:collapse;font-size:${Math.max(8, fontSizePx - 1)}px;margin-top:2px;">
      <thead>
        <tr style="background:#f5f5f5;">
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Component / Mould</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:left;">Metal</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;">Qty</th>
          <th style="padding:3px 5px;border:1px solid #d4d4d4;text-align:right;">Weight (g)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
  }

  // Scalar placeholder interpolation
  let rendered = tpl;
  if (scalarMap) {
    for (const [token, val] of Object.entries(scalarMap)) {
      rendered = rendered.split(token).join(String(val ?? ''));
    }
  }
  const weightLine = job ? `${Number(job.gross_wt || 0).toFixed(3)}g` : '{{gross_wt}}';
  const netLine = job ? `${Number(job.net_wt || 0).toFixed(3)}g` : '{{net_wt}}';
  rendered = rendered.split('{{gross_wt}}').join(weightLine).split('{{net_wt}}').join(netLine);

  const valStyle = `font-weight:${cell?.bold ? '700' : '400'};text-align:${cell?.align || 'left'};word-break:break-word;`;
  return `${labelHtml}<div style="${valStyle}">${escapeHtml(rendered || (job ? '—' : ''))}</div>`;
}

export function renderSingleJobCardSheetHtml({
  template,
  job = null,
  shop = {},
  canRevealClientNames = false,
  isLastPage = true,
}) {
  const layout = normalizeJobCardLayout(template?.layout_json, template?.page_size);
  const borderCss = layout.showGridBorders ? '1px solid #404040' : '1px solid transparent';
  const scalarMap = buildJobCardScalarMap({ job, shop, canRevealClientNames });
  const colgroupHtml = layout.colWidths.map((w) => `<col style="width:${w}%;" />`).join('');

  const rowsHtml = layout.rows
    .filter((r) => r.enabled !== false)
    .map((r) => {
      const activeCells = (r.cells || []).filter((c) => c.enabled !== false);
      if (activeCells.length === 0) return '';
      let usedCols = 0;
      const cellsHtml = activeCells
        .map((cell, idx) => {
          const remaining = Math.max(1, layout.columns - usedCols);
          const span = idx === activeCells.length - 1
            ? Math.min(remaining, Math.max(cell.colSpan || 1, 1))
            : Math.min(remaining, Math.max(1, cell.colSpan || 1));
          usedCols += span;
          const innerHtml = renderJobCardCellHtml({
            cell,
            job,
            shop,
            canRevealClientNames,
            scalarMap,
            fontSizePx: layout.fontSizePx,
          });
          return `<td colspan="${span}" style="border:${borderCss};padding:${layout.cellPaddingPx}px;background:${escapeHtml(cell.bg || '#ffffff')};vertical-align:top;text-align:${cell.align || 'left'};font-size:${layout.fontSizePx}px;">${innerHtml}</td>`;
        })
        .join('');
      const padCols = Math.max(0, layout.columns - usedCols);
      const padHtml = padCols > 0 ? `<td colspan="${padCols}" style="border:${borderCss};padding:${layout.cellPaddingPx}px;"></td>` : '';
      return `<tr>${cellsHtml}${padHtml}</tr>`;
    })
    .filter(Boolean)
    .join('');

  const titleLine = layout.customTitle
    ? `<div style="text-align:center;font-size:${layout.fontSizePx + 2}px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:6px;border-bottom:2px solid #171717;padding-bottom:4px;">${escapeHtml(layout.customTitle)}</div>`
    : '';
  const footerLine = layout.footerNote
    ? `<div style="margin-top:6px;font-size:${Math.max(8, layout.fontSizePx - 2)}px;color:#525252;display:flex;justify-content:space-between;"><span>${escapeHtml(layout.footerNote)}</span><span>Printed ${new Date().toLocaleDateString('en-IN')}</span></div>`
    : '';

  const pageBreakStyle = isLastPage ? '' : 'page-break-after:always;break-after:page;';

  return `<div class="jc-sheet" style="${pageBreakStyle}">
    ${titleLine}
    <table style="width:100%;table-layout:fixed;border-collapse:collapse;border:${borderCss};">
      <colgroup>${colgroupHtml}</colgroup>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${footerLine}
  </div>`;
}

export function buildJobCardPrintDocumentHtml({
  template,
  jobs = [],
  shop = {},
  canRevealClientNames = false,
}) {
  const size = normalizePageSize(template?.page_size);
  const orient = normalizeOrientation(template?.orientation);
  const layout = normalizeJobCardLayout(template?.layout_json, size);
  const dims = getPaperDimensionsMm(size, orient, layout);

  const pageCss =
    size === 'Thermal/Sticker'
      ? `@page { size: ${dims.widthMm}mm ${dims.heightMm}mm; margin: 3mm; }`
      : `@page { size: ${size} ${orient.toLowerCase()}; margin: 10mm; }`;

  const targetJobs = Array.isArray(jobs) && jobs.length > 0 ? jobs : [null];
  const bodySheets = targetJobs
    .map((job, idx) =>
      renderSingleJobCardSheetHtml({
        template,
        job,
        shop,
        canRevealClientNames,
        isLastPage: idx === targetJobs.length - 1,
      })
    )
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(template?.name || 'Job Card')}</title>
  <style>
    ${pageCss}
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #171717;
      margin: 0;
      padding: 0;
      background: #fff;
    }
    .jc-sheet {
      width: 100%;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  ${bodySheets}
</body>
</html>`;
}
