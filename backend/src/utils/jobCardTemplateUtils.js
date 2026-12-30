/**
 * Pure utilities & schema normalization for customizable Job Card Print Formats
 * (max 5 templates per shop, Excel-style grid layout_json).
 */

export const MAX_JOB_CARD_TEMPLATES_PER_SHOP = 5;

export const JOB_CARD_PAGE_SIZES = ['A4', 'A5', 'Thermal/Sticker'];
export const JOB_CARD_ORIENTATIONS = ['PORTRAIT', 'LANDSCAPE'];

export const JOB_CARD_PLACEHOLDER_GROUPS = [
  {
    group: 'Job / Order',
    items: [
      { token: '{{job_no}}', label: 'Job No', defaultHeader: 'Job No' },
      { token: '{{order_no}}', label: 'Order No', defaultHeader: 'Order No' },
      { token: '{{order_ref_no}}', label: 'Ord Ref No', defaultHeader: 'Ord Ref No' },
      { token: '{{ord_date}}', label: 'Ord Date', defaultHeader: 'Ord Date' },
      { token: '{{due_date}}', label: 'Due Date', defaultHeader: 'Due Date' },
      { token: '{{prod_date}}', label: 'Prod Date', defaultHeader: 'Prod Date' },
      { token: '{{client_code}}', label: 'Client Code', defaultHeader: 'Client' },
      { token: '{{pcs}}', label: 'Job Pcs', defaultHeader: 'Job Pcs' },
      { token: '{{order_qty}}', label: 'Order Qty', defaultHeader: 'Ord Qty' },
    ],
  },
  {
    group: 'Item / SKU',
    items: [
      { token: '{{sku}}', label: 'SKU', defaultHeader: 'SKU' },
      { token: '{{item}}', label: 'Item Name', defaultHeader: 'Item' },
      { token: '{{metal}}', label: 'Metal', defaultHeader: 'Metal' },
      { token: '{{color}}', label: 'Color', defaultHeader: 'Color' },
      { token: '{{size}}', label: 'Size', defaultHeader: 'Size' },
      { token: '{{plating}}', label: 'Plating', defaultHeader: 'Plating' },
      { token: '{{remarks}}', label: 'Remarks', defaultHeader: 'Remarks' },
      { token: '{{udf1}}', label: 'UDF 1', defaultHeader: 'UDF 1' },
      { token: '{{udf2}}', label: 'UDF 2', defaultHeader: 'UDF 2' },
      { token: '{{sku_image}}', label: 'SKU Image', defaultHeader: 'Design Photo', kind: 'MEDIA' },
      { token: '{{barcode_qr}}', label: 'Barcode / QR', defaultHeader: 'Barcode', kind: 'BARCODE' },
    ],
  },
  {
    group: 'Tables / Blocks',
    items: [
      { token: '{{process_schedule_table}}', label: 'Process Schedule Table', defaultHeader: 'Process Schedule', kind: 'BLOCK' },
      { token: '{{stone_bom_table}}', label: 'Stone BOM Table', defaultHeader: 'Stone Requirement', kind: 'BLOCK' },
      { token: '{{component_bom_table}}', label: 'Component BOM Table', defaultHeader: 'Components / Mould', kind: 'BLOCK' },
      { token: '{{weight_box}}', label: 'Weight Box', defaultHeader: 'Weights Summary', kind: 'BLOCK' },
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
          title: 'Weights & Barcode',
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

export function validateJobCardTemplatePayload(payload = {}) {
  const name = String(payload?.name || '').trim();
  if (!name) {
    return { valid: false, message: 'Format name is required.' };
  }
  if (name.length > 120) {
    return { valid: false, message: 'Format name must be 120 characters or fewer.' };
  }
  const pageSize = normalizePageSize(payload?.page_size);
  const orientation = normalizeOrientation(payload?.orientation);
  const layout = normalizeJobCardLayout(payload?.layout_json, pageSize);
  const hasEnabledRow = layout.rows.some((r) => r.enabled !== false && r.cells.some((c) => c.enabled !== false));
  if (!hasEnabledRow) {
    return { valid: false, message: 'Enable at least one row and field cell in the Job Card format.' };
  }
  return {
    valid: true,
    data: {
      name,
      page_size: pageSize,
      orientation,
      is_default: Boolean(payload?.is_default),
      layout_json: layout,
    },
  };
}
