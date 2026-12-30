import { resolveImageUrl } from './imageUrl.js';
import { buildJobCardPrintDocumentHtml } from './jobCardTemplateUtils.js';

const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatPrintAuditTimestamp = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const renderPrintAuditHtml = (audit) => {
  if (!audit || typeof audit !== 'object') return '';
  const createdBy = audit.created_by_name ? String(audit.created_by_name).trim() : '—';
  const createdAt = formatPrintAuditTimestamp(audit.created_at);
  const updatedBy = audit.updated_by_name ? String(audit.updated_by_name).trim() : '—';
  const updatedAt = formatPrintAuditTimestamp(audit.updated_at);
  return `<div style="margin-top:8px;padding-top:6px;border-top:1px dashed #e5e5e5;font-size:10px;color:#737373;display:flex;flex-wrap:wrap;gap:12px;">
    <span>Created by: <strong style="color:#404040;">${escapeHtml(createdBy)}</strong> • ${escapeHtml(createdAt)}</span>
    <span>Last modified by: <strong style="color:#404040;">${escapeHtml(updatedBy)}</strong> • ${escapeHtml(updatedAt)}</span>
  </div>`;
};

export const printDocument = ({
  shop = {},
  docType = 'TAX INVOICE',
  title = 'Invoice',
  docNumber = '',
  date = new Date().toLocaleDateString(),
  party = {},
  metaLines = [],
  columns = [],
  rows = [],
  summary = [],
  footerNote = '',
  audit = null,
}) => {
  const logoSrc = resolveImageUrl(shop.logo_url || '');
  const resolvedFooter = footerNote || shop.invoice_terms || 'Thank you for your business.';
  const hasBank = Boolean(shop.bank_name || shop.bank_account_no || shop.bank_ifsc || shop.bank_branch);
  const auditHtml = renderPrintAuditHtml(audit);

  const headerCells = columns
    .map(
      (col) =>
        `<th style="text-align:${col.align || 'left'};padding:8px 10px;border-bottom:1.5px solid #222;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(col.label)}</th>`
    )
    .join('');

  const bodyRows = rows
    .map((row) => {
      const cells = columns
        .map(
          (col) =>
            `<td style="text-align:${col.align || 'left'};padding:8px 10px;border-bottom:1px solid #e5e5e5;font-size:12px;">${escapeHtml(row[col.key] ?? '')}</td>`
        )
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const summaryRows = summary
    .map(
      (s) => `
      <div style="display:flex;justify-content:space-between;padding:4px 0;font-size:${s.bold ? '14px' : '12px'};font-weight:${s.bold ? '700' : '400'};border-top:${s.bold ? '1.5px solid #222' : 'none'};margin-top:${s.bold ? '6px' : '0'};padding-top:${s.bold ? '8px' : '4px'};">
        <span>${escapeHtml(s.label)}</span>
        <span>${escapeHtml(s.value)}</span>
      </div>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} ${escapeHtml(docNumber)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #171717; margin: 0; padding: 0; }
    .container { max-width: 780px; margin: 0 auto; }
  </style>
</head>
<body>
  <div class="container">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #171717;padding-bottom:16px;margin-bottom:18px;">
      <div style="display:flex;gap:12px;align-items:center;">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" style="width:48px;height:48px;object-fit:contain;border-radius:6px;border:1px solid #e5e5e5;" />` : ''}
        <div>
          <div style="font-size:18px;font-weight:700;">${escapeHtml(shop.name || 'Jewellery Boutique')}</div>
          ${shop.address ? `<div style="font-size:11px;color:#525252;margin-top:2px;">${escapeHtml(shop.address)}</div>` : ''}
          <div style="font-size:11px;color:#525252;margin-top:2px;">
            ${shop.phone ? `Ph: ${escapeHtml(shop.phone)}` : ''}
            ${shop.gstin ? ` • GSTIN: ${escapeHtml(shop.gstin)}` : ''}
            ${shop.state_code ? ` (State: ${escapeHtml(shop.state_code)})` : ''}
          </div>
          ${
            shop.hallmark_license_no
              ? `<div style="font-size:11px;color:#78350f;margin-top:2px;font-weight:600;">BIS Hallmark Lic: ${escapeHtml(shop.hallmark_license_no)}</div>`
              : ''
          }
        </div>
      </div>
      <div style="text-align:right;">
        <div style="display:inline-block;padding:4px 10px;background:#171717;color:#fff;font-size:10px;font-weight:700;letter-spacing:0.08em;border-radius:4px;">${escapeHtml(docType)}</div>
        ${docNumber ? `<div style="font-size:13px;font-weight:600;margin-top:6px;font-family:monospace;">${escapeHtml(docNumber)}</div>` : ''}
        <div style="font-size:11px;color:#525252;margin-top:2px;">Date: ${escapeHtml(date)}</div>
      </div>
    </div>

    ${
      party && (party.name || party.phone || party.address || party.gstin || metaLines.length > 0)
        ? `<div style="background:#fafafa;border:1px solid #e5e5e5;border-radius:6px;padding:10px 14px;margin-bottom:18px;font-size:12px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <div>
              <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.05em;color:#737373;margin-bottom:4px;">Billed To / Party</div>
              ${party.name ? `<div style="font-weight:600;">${escapeHtml(party.name)}${party.clientCode && party.clientCode !== party.name ? ` (${escapeHtml(party.clientCode)})` : ''}</div>` : ''}
              ${party.phone ? `<div style="color:#525252;">Phone: ${escapeHtml(party.phone)}</div>` : ''}
              ${party.gstin ? `<div style="color:#525252;">Party GSTIN: ${escapeHtml(party.gstin)}</div>` : ''}
              ${party.paymentMode ? `<div style="color:#525252;">Payment: ${escapeHtml(party.paymentMode)}</div>` : ''}
            </div>
            ${
              metaLines.length > 0
                ? `<div style="text-align:right;font-size:11px;color:#404040;">
                    ${metaLines
                      .map(
                        (m) =>
                          `<div><span style="color:#737373;">${escapeHtml(m.label)}:</span> <strong>${escapeHtml(m.value)}</strong></div>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>`
        : ''
    }

    <table style="width:100%;border-collapse:collapse;margin-bottom:18px;">
      <thead><tr>${headerCells}</tr></thead>
      <tbody>${bodyRows}</tbody>
    </table>

    <div style="display:flex;justify-content:flex-end;">
      <div style="width:260px;">${summaryRows}</div>
    </div>

    <div style="margin-top:32px;padding-top:14px;border-top:1px solid #e5e5e5;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;font-size:11px;color:#525252;">
      <div>
        ${
          hasBank
            ? `<div style="background:#f9fafb;border:1px solid #e5e5e5;border-radius:6px;padding:8px 12px;margin-bottom:8px;font-size:11px;color:#262626;">
                <div style="font-size:10px;text-transform:uppercase;font-weight:700;color:#737373;margin-bottom:2px;">Bank Remittance Details</div>
                ${shop.bank_name ? `<div>Bank: <strong>${escapeHtml(shop.bank_name)}</strong>${shop.bank_branch ? ` (${escapeHtml(shop.bank_branch)})` : ''}</div>` : ''}
                ${shop.bank_account_no ? `<div>A/C No: <span style="font-family:monospace;font-weight:600;">${escapeHtml(shop.bank_account_no)}</span>${shop.bank_ifsc ? ` • IFSC: <span style="font-family:monospace;">${escapeHtml(shop.bank_ifsc)}</span>` : ''}</div>` : ''}
              </div>`
            : ''
        }
        <div>${escapeHtml(resolvedFooter)}</div>
        ${auditHtml}
      </div>
      <div style="text-align:right;flex-shrink:0;">
        <div style="height:28px;"></div>
        <div style="border-top:1px solid #737373;padding-top:4px;min-width:140px;">Authorised Signatory</div>
      </div>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 250);
};

export const printJewelleryOrder = ({
  shop = {},
  order = {},
  items = [],
  canRevealClientNames = false,
  currencySymbol = '₹',
}) => {
  const sym = currencySymbol || order.currency || shop.currency_symbol || '₹';
  const fmtMoney = (n) =>
    `${sym}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const clientLabel =
    order.order_type === 'Stock'
      ? 'Stock Order'
      : canRevealClientNames && order.client_name
      ? `${order.client_code || ''}${order.client_code && order.client_name ? ' • ' : ''}${order.client_name}`
      : order.client_code || '—';

  const rows = (items || []).map((it, idx) => ({
    sno: idx + 1,
    sku: `${it.sku || ''}${it.design_no ? ` (${it.design_no})` : ''}`,
    item: `${it.item_name || ''}${it.size ? ` • Sz ${it.size}` : ''}`,
    metal: `${it.metal || ''} ${it.fineness || ''} ${it.color || ''}`.trim(),
    pcs: Number(it.pcs || 1),
    gross_wt: `${Number(it.gross_wt || 0).toFixed(3)} g`,
    net_wt: `${Number(it.net_wt || 0).toFixed(3)} g`,
    fine_wt: `${Number(it.fine_wt || 0).toFixed(3)} g`,
    net_amt: fmtMoney(it.net_amt || 0),
  }));

  const totals = (items || []).reduce(
    (acc, it) => ({
      pcs: acc.pcs + Number(it.pcs || 1),
      gross: acc.gross + Number(it.gross_wt || 0),
      net: acc.net + Number(it.net_wt || 0),
      metalAmt: acc.metalAmt + Number(it.metal_amt || 0),
      compAmt: acc.compAmt + Number(it.comp_amt || 0),
      stoneAmt: acc.stoneAmt + Number(it.stone_amt || 0) + Number(it.setting_amt || 0),
      labourAmt: acc.labourAmt + Number(it.labour_amt || 0),
      netAmt: acc.netAmt + Number(it.net_amt || 0),
    }),
    { pcs: 0, gross: 0, net: 0, metalAmt: 0, compAmt: 0, stoneAmt: 0, labourAmt: 0, netAmt: 0 }
  );

  printDocument({
    shop,
    docType: 'JEWELLERY MANUFACTURING ORDER',
    title: `Order #${order.order_no || ''}`,
    docNumber: `ORD-${order.order_no || ''}`,
    date: order.order_date ? String(order.order_date).slice(0, 10) : new Date().toLocaleDateString('en-IN'),
    party: {
      name: clientLabel,
      clientCode: order.client_code || '',
      address: order.ship_to || '',
    },
    metaLines: [
      { label: 'Order Type', value: order.order_type || 'Client Order' },
      { label: 'Vault / Loc', value: order.location_vault || 'MAIN_VAULT' },
      { label: 'Delivery Date', value: order.approx_delivery_date || order.del_date ? String(order.approx_delivery_date || order.del_date).slice(0, 10) : '—' },
      { label: 'Ref / PO No', value: order.po_no || order.ref_no || '—' },
      { label: 'Associate', value: order.associate_name || '—' },
      { label: 'Price Type', value: order.price_type || 'Retail' },
    ],
    columns: [
      { key: 'sno', label: '#', align: 'center' },
      { key: 'sku', label: 'SKU / Design' },
      { key: 'item', label: 'Item Description' },
      { key: 'metal', label: 'Metal / Purity' },
      { key: 'pcs', label: 'Pcs', align: 'right' },
      { key: 'gross_wt', label: 'Gross Wt', align: 'right' },
      { key: 'net_wt', label: 'Net Wt', align: 'right' },
      { key: 'fine_wt', label: 'Fine Wt', align: 'right' },
      { key: 'net_amt', label: 'Amount', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Total Pieces / Gross / Net', value: `${totals.pcs} pcs • ${totals.gross.toFixed(3)}g / ${totals.net.toFixed(3)}g` },
      { label: 'Metal Value', value: fmtMoney(totals.metalAmt) },
      { label: 'Components Value', value: fmtMoney(totals.compAmt) },
      { label: 'Stones & Setting', value: fmtMoney(totals.stoneAmt) },
      { label: 'Labour / Making', value: fmtMoney(totals.labourAmt) },
      { label: 'Order Net Total', value: fmtMoney(order.total_amount || totals.netAmt), bold: true },
    ],
    footerNote: [order.remarks, order.terms].filter(Boolean).join(' • ') || undefined,
    audit: order,
  });
};

export const printOrderTagList = ({
  shop = {},
  order = {},
  items = [],
  canRevealClientNames = false,
}) => {
  const clientCodeDisplay =
    order.order_type === 'Stock'
      ? 'STOCK'
      : canRevealClientNames && order.client_name
      ? `${order.client_code || ''} ${order.client_name}`.trim()
      : order.client_code || 'CLIENT';

  const tags = [];
  for (const it of items || []) {
    const qty = Math.max(1, parseInt(it.pcs || 1, 10) || 1);
    const plating = it.plating_size_details?.plating || '';
    const sizeText = it.size || it.plating_size_details?.ring_size || '';
    tags.push({
      orderNo: order.order_no || '',
      sku: it.sku || '',
      designNo: it.design_no || '',
      name: it.item_name || '',
      metal: `${it.metal || ''} ${it.fineness || ''} ${it.color || ''}`.trim(),
      grossWt: Number(it.gross_wt || 0).toFixed(3),
      netWt: Number(it.net_wt || 0).toFixed(3),
      stoneWt: Number(it.stone_wt || 0).toFixed(3),
      pcs: qty,
      size: sizeText,
      plating,
      delDate: (it.del_date || order.del_date || '').slice(0, 10),
    });
  }

  const tagCards = tags
    .map(
      (t, i) => `
      <div class="tag-card">
        <div class="tag-head">
          <span class="ord">ORD #${escapeHtml(t.orderNo)}</span>
          <span class="client">${escapeHtml(clientCodeDisplay)}</span>
        </div>
        <div class="sku">${escapeHtml(t.sku)}${t.designNo ? ` • ${escapeHtml(t.designNo)}` : ''}</div>
        <div class="name">${escapeHtml(t.name)}</div>
        <div class="meta">${escapeHtml(t.metal)}</div>
        <div class="wts">
          <span>Gr: <strong>${t.grossWt}g</strong></span>
          <span>Net: <strong>${t.netWt}g</strong></span>
          <span>Pcs: <strong>${t.pcs}</strong></span>
        </div>
        <div class="foot">
          <span>#${i + 1}${t.size ? ` • Sz: ${escapeHtml(t.size)}` : ''}${t.plating ? ` • ${escapeHtml(t.plating)}` : ''}</span>
          <span>${t.delDate ? `Del: ${escapeHtml(t.delDate)}` : ''}</span>
        </div>
      </div>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Order #${escapeHtml(order.order_no || '')} Tag List</title>
  <style>
    @page { size: A4; margin: 10mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #171717; margin: 0; padding: 0; }
    .hdr { display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px solid #171717; padding-bottom:8px; margin-bottom:12px; font-size:12px; }
    .grid { display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; }
    .tag-card { border:1px dashed #404040; border-radius:6px; padding:8px; font-size:10px; page-break-inside:avoid; }
    .tag-head { display:flex; justify-content:space-between; font-weight:700; border-bottom:1px solid #e5e5e5; padding-bottom:4px; margin-bottom:4px; }
    .ord { font-family:monospace; font-size:11px; }
    .client { font-family:monospace; color:#92400e; }
    .sku { font-family:monospace; font-weight:700; font-size:11px; }
    .name { color:#262626; font-weight:600; margin:2px 0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .meta { color:#525252; margin-bottom:4px; }
    .wts { display:flex; justify-content:space-between; background:#f5f5f5; padding:3px 5px; border-radius:4px; margin-bottom:4px; }
    .foot { display:flex; justify-content:space-between; color:#525252; font-size:9px; }
  </style>
</head>
<body>
  <div class="hdr">
    <strong>${escapeHtml(shop.name || 'Boutique')} — Order Tag List</strong>
    <span>Order #${escapeHtml(order.order_no || '')} • ${escapeHtml(clientCodeDisplay)} • ${tags.length} lines</span>
  </div>
  <div class="grid">${tagCards}</div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 250);
};

export const printAccountingVoucher = ({ shop = {}, voucher = {}, currency = '₹', includeAudit = true }) => {
  const fmt = (n) => `${currency}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const kind = String(voucher.voucher_kind || voucher.transaction_type || 'SALE_INVOICE').toUpperCase();
  const docTypeMap = {
    SALE_INVOICE: Number(voucher.gst_percent || 0) > 0 ? 'TAX INVOICE' : 'SALE INVOICE',
    SALE: Number(voucher.gst_percent || 0) > 0 ? 'TAX INVOICE' : 'SALE INVOICE',
    PURCHASE_BILL: 'PURCHASE BILL',
    PURCHASE: 'PURCHASE BILL',
    CREDIT_NOTE: 'CREDIT NOTE',
    DEBIT_NOTE: 'DEBIT NOTE',
    OLD_GOLD_VOUCHER: 'OLD GOLD EXCHANGE VOUCHER',
  };
  const docLabel = `${docTypeMap[kind] || voucher.type_label || 'VOUCHER'}${voucher.is_zero_draft ? ' (UNVALUED DRAFT)' : ''}`;
  const cgst = Number(voucher.cgst_amount || 0);
  const sgst = Number(voucher.sgst_amount || 0);
  const igst = Number(voucher.igst_amount || 0);
  const gstAmt = Number(voucher.gst_amount || cgst + sgst + igst);
  const rate = Number(voucher.gst_percent || 0);

  const taxSummary =
    gstAmt > 0
      ? voucher.supply_type === 'INTER' || igst > 0
        ? [{ label: `IGST (${rate}%)`, value: fmt(igst || gstAmt) }]
        : [
            { label: `CGST (${(rate / 2).toFixed(2)}%)`, value: fmt(cgst || gstAmt / 2) },
            { label: `SGST (${(rate / 2).toFixed(2)}%)`, value: fmt(sgst || gstAmt / 2) },
          ]
      : [];

  printDocument({
    shop,
    docType: docLabel,
    title: `${voucher.type_label || 'Voucher'} ${voucher.ref}`,
    docNumber: voucher.ref,
    date: voucher.created_at ? new Date(voucher.created_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
    party: {
      name: voucher.party || 'Walk-in Customer',
      clientCode: voucher.client_code || '',
      phone: voucher.phone || '',
      gstin: voucher.party_gstin || '',
      paymentMode: `${voucher.mode || 'CASH'}${voucher.payment_status ? ` • ${String(voucher.payment_status).replace(/_/g, ' ')}` : ''}`,
    },
    metaLines: [
      { label: 'Supply', value: voucher.supply_type === 'INTER' ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)' },
    ],
    columns: [
      { key: 'name', label: 'Item / Particulars' },
      { key: 'hsn', label: 'HSN/SAC' },
      { key: 'qty', label: 'Qty/Wt', align: 'right' },
      { key: 'rate', label: 'Rate', align: 'right' },
      { key: 'amount', label: 'Taxable', align: 'right' },
    ],
    rows: (voucher.lines || []).map((l) => ({
      name: l.item_name || l.item_id || 'Particulars',
      hsn: l.hsn_code || '7113',
      qty: Number(l.returned_quantity || 0) > 0 ? `${l.quantity} (Ret: ${l.returned_quantity})` : l.quantity,
      rate: fmt(l.unit_price || 0),
      amount: fmt(l.taxable_amount ?? l.total_amount ?? 0),
    })),
    summary: [
      { label: 'Taxable Subtotal', value: fmt(voucher.subtotal || 0) },
      ...taxSummary,
      { label: 'Grand Total', value: fmt(voucher.total || 0), bold: true },
      ...(Number(voucher.paid_amount || 0) > 0 ? [{ label: 'Settled / Paid', value: fmt(voucher.paid_amount) }] : []),
      ...(Number(voucher.balance_due || 0) > 0 ? [{ label: 'Balance Due', value: fmt(voucher.balance_due) }] : []),
    ],
    footerNote: voucher.notes || shop.invoice_terms || 'Certified Jewellery & Gemstones • Subject to shop jurisdiction.',
    audit: includeAudit ? voucher : null,
  });
};

export const printDeliveryChallan = ({ shop = {}, challan = {}, currency = '₹' }) => {
  const fmt = (n) => `${currency}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const items = Array.isArray(challan.items_json) ? challan.items_json : [];
  printDocument({
    shop,
    docType: `DELIVERY CHALLAN • ${String(challan.challan_type || 'APPROVAL').replace(/_/g, ' ')}`,
    title: `Challan ${challan.challan_no}`,
    docNumber: challan.challan_no,
    date: challan.challan_date
      ? new Date(challan.challan_date).toLocaleDateString('en-IN')
      : new Date().toLocaleDateString('en-IN'),
    party: {
      name: challan.party_name || 'Party',
      clientCode: challan.client_code || '',
      phone: challan.party_contact || '',
      gstin: challan.party_gstin || '',
    },
    metaLines: [
      { label: 'Status', value: challan.status || 'OPEN' },
      { label: 'E-Way Bill', value: challan.eway_bill_no ? `${challan.eway_bill_no} (${challan.eway_status})` : challan.eway_status || 'NOT_REQUIRED' },
      ...(challan.vehicle_dispatch_ref ? [{ label: 'Dispatch / Vehicle', value: challan.vehicle_dispatch_ref }] : []),
    ],
    columns: [
      { key: 'name', label: 'Item / Description' },
      { key: 'hsn', label: 'HSN' },
      { key: 'wt', label: 'Gross / Net Wt', align: 'right' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'amount', label: 'Declared Value', align: 'right' },
    ],
    rows: items.map((it) => ({
      name: `${it.item_name || 'Item'}${it.sku ? ` (${it.sku})` : ''}`,
      hsn: it.hsn_code || '7113',
      wt: it.gross_wt || it.net_wt ? `${it.gross_wt || 0}g / ${it.net_wt || 0}g` : '—',
      qty: it.qty,
      amount: fmt(it.amount || 0),
    })),
    summary: [
      { label: 'Declared Total (Not a Tax Invoice)', value: fmt(challan.subtotal || 0), bold: true },
    ],
    footerNote: challan.notes || 'Goods sent on Delivery Challan / Approval / Job Work — Not for Sale unless converted to Tax Invoice.',
    audit: challan,
  });
};

export const printPayslip = ({ shop = {}, payslip = {}, currency = '₹' }) => {
  const logoSrc = resolveImageUrl(shop.logo_url || '');
  const fmt = (n) => `${currency}${Number(n || 0).toLocaleString('en-IN')}`;
  const periodLabel = payslip.period || new Date().toISOString().slice(0, 7);

  const earnedBasic = Number(payslip.earned_basic || payslip.base_pay || 0);
  const earnedHra = Number(payslip.earned_hra || 0);
  const earnedSpecial = Number(payslip.earned_special_allowance || 0);
  const otPay = Number(payslip.overtime_pay || 0);
  const commPay = Number(payslip.commission || 0);
  const grossEarned = Number(payslip.earned_gross || earnedBasic + earnedHra + earnedSpecial) + otPay + commPay;

  const pfEmp = Number(payslip.pf_employee || 0);
  const esiEmp = Number(payslip.esi_employee || 0);
  const pt = Number(payslip.professional_tax || 0);
  const tds = Number(payslip.tds || 0);
  const adv = Number(payslip.advance_emi || 0);
  const lateDed = Number(payslip.late_deduction || 0);
  const totalDed = Number(payslip.total_deductions || pfEmp + esiEmp + pt + tds + adv + lateDed);
  const netPay = Number(payslip.net_payable || Math.max(0, grossEarned - totalDed));

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Payslip - ${escapeHtml(payslip.employee_name)} (${escapeHtml(periodLabel)})</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #171717; margin: 0; font-size: 12px; }
    .box { max-width: 780px; margin: 0 auto; border: 1.5px solid #262626; padding: 20px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 7px 10px; border: 1px solid #d4d4d4; font-size: 12px; }
    th { background: #f5f5f5; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    .num { text-align: right; font-family: monospace; }
  </style>
</head>
<body>
  <div class="box">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #171717;padding-bottom:14px;margin-bottom:14px;">
      <div style="display:flex;gap:12px;align-items:center;">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" style="width:46px;height:46px;object-fit:contain;border-radius:6px;border:1px solid #e5e5e5;" />` : ''}
        <div>
          <div style="font-size:17px;font-weight:700;">${escapeHtml(shop.name || 'Jewellery Establishment')}</div>
          ${shop.address ? `<div style="font-size:11px;color:#525252;margin-top:2px;">${escapeHtml(shop.address)}</div>` : ''}
          <div style="font-size:11px;color:#525252;margin-top:2px;">
            ${shop.phone ? `Ph: ${escapeHtml(shop.phone)}` : ''}
            ${shop.gstin ? ` • GSTIN: ${escapeHtml(shop.gstin)}` : ''}
            ${shop.state_code ? ` (State: ${escapeHtml(shop.state_code)})` : ''}
          </div>
          ${
            shop.hallmark_license_no
              ? `<div style="font-size:11px;color:#78350f;margin-top:2px;font-weight:600;">BIS Hallmark Lic: ${escapeHtml(shop.hallmark_license_no)}</div>`
              : ''
          }
        </div>
      </div>
      <div style="text-align:right;">
        <div style="display:inline-block;padding:4px 10px;background:#171717;color:#fff;font-size:10px;font-weight:700;letter-spacing:0.08em;border-radius:4px;">SALARY SLIP</div>
        <div style="font-size:13px;font-weight:700;margin-top:6px;">Pay Period: ${escapeHtml(periodLabel)}</div>
        <div style="font-size:11px;color:#525252;margin-top:2px;">Status: ${escapeHtml(String(payslip.status || 'draft').toUpperCase())}</div>
      </div>
    </div>

    <table style="margin-bottom:14px;">
      <tbody>
        <tr>
          <td style="width:25%;background:#fafafa;font-weight:600;">Employee Name</td>
          <td style="width:25%;">${escapeHtml(payslip.employee_name)}</td>
          <td style="width:25%;background:#fafafa;font-weight:600;">Designation</td>
          <td style="width:25%;">${escapeHtml(payslip.designation || 'Staff')}</td>
        </tr>
        <tr>
          <td style="background:#fafafa;font-weight:600;">Paid Days / LOP</td>
          <td>${escapeHtml(payslip.paid_days ?? 0)} / ${escapeHtml(payslip.basis_days ?? 30)} (LOP: ${escapeHtml(payslip.lop_days ?? 0)}d)</td>
          <td style="background:#fafafa;font-weight:600;">Payment Mode</td>
          <td>${escapeHtml(payslip.payment_method || 'BANK_TRANSFER')}</td>
        </tr>
        <tr>
          <td style="background:#fafafa;font-weight:600;">UAN (PF)</td>
          <td>${escapeHtml(payslip.uan_number || '—')}</td>
          <td style="background:#fafafa;font-weight:600;">ESIC No / PAN</td>
          <td>${escapeHtml(payslip.esi_number || '—')} / ${escapeHtml(payslip.pan_number || '—')}</td>
        </tr>
      </tbody>
    </table>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px;">
      <table>
        <thead>
          <tr><th>Earnings</th><th class="num">Amount</th></tr>
        </thead>
        <tbody>
          <tr><td>Earned Basic</td><td class="num">${escapeHtml(fmt(earnedBasic))}</td></tr>
          <tr><td>Earned HRA</td><td class="num">${escapeHtml(fmt(earnedHra))}</td></tr>
          <tr><td>Conveyance / Special Allow.</td><td class="num">${escapeHtml(fmt(earnedSpecial))}</td></tr>
          <tr><td>Overtime (${escapeHtml(payslip.overtime_hours ?? 0)} hrs)</td><td class="num">${escapeHtml(fmt(otPay))}</td></tr>
          <tr><td>Commission / Incentive</td><td class="num">${escapeHtml(fmt(commPay))}</td></tr>
          <tr style="background:#fafafa;font-weight:700;"><td>Total Gross Earnings</td><td class="num">${escapeHtml(fmt(grossEarned))}</td></tr>
        </tbody>
      </table>

      <table>
        <thead>
          <tr><th>Deductions</th><th class="num">Amount</th></tr>
        </thead>
        <tbody>
          <tr><td>EPF (Employee Share)</td><td class="num">${escapeHtml(fmt(pfEmp))}</td></tr>
          <tr><td>ESI (Employee Share)</td><td class="num">${escapeHtml(fmt(esiEmp))}</td></tr>
          <tr><td>Professional Tax (PT)</td><td class="num">${escapeHtml(fmt(pt))}</td></tr>
          <tr><td>Income Tax (TDS)</td><td class="num">${escapeHtml(fmt(tds))}</td></tr>
          <tr><td>Advance / EMI / Late Ded.</td><td class="num">${escapeHtml(fmt(adv + lateDed))}</td></tr>
          <tr style="background:#fafafa;font-weight:700;"><td>Total Deductions</td><td class="num">${escapeHtml(fmt(totalDed))}</td></tr>
        </tbody>
      </table>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;background:#fffbeb;border:1.5px solid #b45309;padding:12px 16px;border-radius:6px;margin-bottom:14px;">
      <div>
        <div style="font-size:11px;color:#78350f;text-transform:uppercase;font-weight:700;">Net Salary Payable</div>
        <div style="font-size:11px;color:#525252;margin-top:2px;">Fixed Gross Master: ${escapeHtml(fmt(payslip.fixed_gross || 0))} • LOP Adjustment: ${escapeHtml(fmt(payslip.lop_deduction_info || 0))}</div>
      </div>
      <div style="font-size:20px;font-weight:800;font-family:monospace;color:#171717;">${escapeHtml(fmt(netPay))}</div>
    </div>

    <div style="font-size:11px;color:#525252;border-top:1px dashed #d4d4d4;padding-top:10px;display:flex;justify-content:space-between;">
      <span>Employer Statutory Contributions — EPF: ${escapeHtml(fmt(payslip.pf_employer || 0))} • ESI: ${escapeHtml(fmt(payslip.esi_employer || 0))}</span>
      <span>Computer generated payslip</span>
    </div>
    ${renderPrintAuditHtml(payslip)}
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 250);
};

export const printCostingVoucher = ({
  shop = {},
  costing = {},
  voucher = null,
  canRevealClientNames = false,
  currencySymbol = '₹',
}) => {
  const sym = currencySymbol || shop.currency_symbol || '₹';
  const fmtMoney = (n) =>
    `${sym}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const docObj = voucher || costing || {};
  const multiRows = Array.isArray(docObj.rows) && docObj.rows.length > 0 ? docObj.rows : null;

  if (multiRows) {
    const totals = docObj.totals || multiRows.reduce(
      (acc, r) => ({
        pcs: acc.pcs + Number(r.pcs || 1),
        gross_wt: acc.gross_wt + Number(r.gross_wt || 0),
        net_wt: acc.net_wt + Number(r.net_wt || 0),
        fine_wt: acc.fine_wt + Number(r.fine_wt || 0),
        stone_wt: acc.stone_wt + Number(r.stone_wt || 0),
        metal_amt: acc.metal_amt + Number(r.metal_amt || 0),
        stone_amt: acc.stone_amt + Number(r.stone_amt || 0) + Number(r.setting_amt || 0),
        comp_amt: acc.comp_amt + Number(r.comp_amt || 0),
        total_labour_cost: acc.total_labour_cost + Number(r.total_labour_cost || r.labour_amt || 0),
        total_cost: acc.total_cost + Number(r.total_cost || 0),
        selling_price: acc.selling_price + Number(r.selling_price || 0) * Number(r.pcs || 1),
      }),
      {
        pcs: 0, gross_wt: 0, net_wt: 0, fine_wt: 0, stone_wt: 0,
        metal_amt: 0, stone_amt: 0, comp_amt: 0, total_labour_cost: 0, total_cost: 0, selling_price: 0,
      }
    );

    printDocument({
      shop,
      docType: 'READY JEWELLERY COSTING',
      title: `Costing Vr #${docObj.vr_no || ''}`,
      docNumber: `COSTING-${docObj.vr_no || ''}`,
      date: docObj.vr_date ? String(docObj.vr_date).slice(0, 10) : new Date().toLocaleDateString('en-IN'),
      party: {
        name: docObj.supplier_name || 'In-House Production',
        clientCode: `${multiRows.length} Job(s) • ${docObj.associate_name || 'Production'}`,
      },
      metaLines: [
        { label: 'Ref / Vnd Ref', value: `${docObj.ref_no || '—'} / ${docObj.vnd_ref_no || '—'}` },
        { label: 'Currency / Exch', value: `${docObj.currency || 'INR'} @ ${Number(docObj.exchange_rate || 1).toFixed(4)}` },
        { label: 'Status', value: docObj.inventory_posted ? 'POSTED' : docObj.status || 'DRAFT' },
        { label: 'Total Pcs', value: `${totals.pcs}` },
        { label: 'Total Gross / Net', value: `${Number(totals.gross_wt || 0).toFixed(3)}g / ${Number(totals.net_wt || 0).toFixed(3)}g` },
      ],
      columns: [
        { key: 'job', label: 'Job / SKU' },
        { key: 'specs', label: 'Metal & Purity' },
        { key: 'weights', label: 'Gr / Net / St / Fine' },
        { key: 'breakup', label: 'Metal / Stone / Lab', align: 'right' },
        { key: 'total', label: 'Total Cost', align: 'right' },
      ],
      rows: multiRows.map((r) => ({
        job: `${r.job_no ? `#${r.job_no} • ` : ''}${r.sku || ''} (${r.item_name || ''})`,
        specs: `${r.metal || ''} ${r.purity || ''} • ${r.color || ''} ${r.size || ''}`.trim(),
        weights: `${Number(r.gross_wt || 0).toFixed(3)} / ${Number(r.net_wt || 0).toFixed(3)} / ${Number(r.stone_wt || 0).toFixed(3)} / ${Number(r.fine_wt || 0).toFixed(3)}g (${r.pcs || 1} pc)`,
        breakup: `${fmtMoney(r.metal_amt || 0)} / ${fmtMoney(Number(r.stone_amt || 0) + Number(r.setting_amt || 0))} / ${fmtMoney(r.total_labour_cost ?? r.labour_amt ?? 0)}`,
        total: fmtMoney(r.total_cost || 0),
      })),
      summary: [
        { label: 'Total Metal Value', value: fmtMoney(totals.metal_amt || 0) },
        { label: 'Total Stones + Setting', value: fmtMoney(totals.stone_amt || 0) },
        { label: 'Total Labour & Comp', value: fmtMoney(Number(totals.total_labour_cost || 0) + Number(totals.comp_amt || 0)) },
        { label: 'Grand Landed Cost', value: fmtMoney(totals.total_cost || 0), bold: true },
        { label: 'Total Selling Value', value: fmtMoney(totals.selling_price || 0) },
      ],
      footerNote: docObj.remarks || `Origin: PRODUCTION • COSTING-${docObj.vr_no || ''}`,
      audit: docObj,
    });
    return;
  }

  const clientLabel =
    canRevealClientNames && costing.client_name
      ? `${costing.client_code || ''}${costing.client_code && costing.client_name ? ' • ' : ''}${costing.client_name}`
      : costing.client_code || 'Stock / Vault';

  const rows = [
    {
      section: 'Metal & Alloy',
      detail: `${costing.metal || 'Gold'} ${costing.purity || ''} • ${costing.color || ''} • Fine ${Number(costing.fine_pct || 0).toFixed(2)}% (Loss ${Number(costing.loss_pct || 0).toFixed(2)}%)`,
      wt: `Net: ${Number(costing.net_wt || 0).toFixed(3)}g | Ghat: ${Number(costing.ghat_wt || 0).toFixed(3)}g | Fine: ${Number(costing.fine_wt || 0).toFixed(3)}g`,
      rate: fmtMoney(costing.metal_rate || 0),
      amount: fmtMoney(costing.metal_amt || 0),
    },
    ...(Array.isArray(costing.stone_bom) ? costing.stone_bom : []).map((st, idx) => ({
      section: `Stone #${idx + 1}`,
      detail: `${st.stone_type || st.stone_sku || 'Stone'} ${st.shape || ''} ${st.quality || ''}`.trim(),
      wt: `${Number(st.pcs || 0)} pcs • ${Number(st.total_ct || 0).toFixed(3)} ct`,
      rate: `${fmtMoney(st.cost_rate ?? st.rate_per_ct ?? 0)}/${st.rate_in || 'ct'}`,
      amount: fmtMoney((Number(st.total_ct || 0) * Number(st.cost_rate ?? st.rate_per_ct ?? 0)) + (Number(st.pcs || 0) * Number(st.setting_rate || 0))),
    })),
    ...(Array.isArray(costing.component_bom) ? costing.component_bom : []).map((cp, idx) => ({
      section: `Component #${idx + 1}`,
      detail: `${cp.name || cp.comp_sku || 'Component'} (${cp.metal || ''})`,
      wt: `${Number(cp.qty || 0)} qty • ${Number(cp.wt || 0).toFixed(3)} g`,
      rate: fmtMoney(cp.rate || 0),
      amount: fmtMoney(Number(cp.qty || 0) * Number(cp.rate || 0)),
    })),
    {
      section: 'Labour & Finishing',
      detail: `Making / Hallmarking / Plating / Setting`,
      wt: `${Number(costing.pcs || 1)} pc(s)`,
      rate: '—',
      amount: fmtMoney(Number(costing.total_labour_cost ?? costing.labour_amt ?? 0)),
    },
  ];

  printDocument({
    shop,
    docType: 'READY JEWELLERY COSTING',
    title: `Costing Vr #${costing.vr_no || ''}`,
    docNumber: `COSTING-${costing.vr_no || ''}`,
    date: costing.vr_date ? String(costing.vr_date).slice(0, 10) : new Date().toLocaleDateString('en-IN'),
    party: {
      name: `${costing.sku || ''} — ${costing.item_name || ''}`,
      clientCode: clientLabel,
    },
    metaLines: [
      { label: 'Job No', value: costing.job_no ? `#${costing.job_no}` : '—' },
      { label: 'Vault', value: costing.vault_location || 'MAIN_VAULT' },
      { label: 'Status', value: costing.status || 'DRAFT' },
      { label: 'Gross / Net Wt', value: `${Number(costing.gross_wt || 0).toFixed(3)}g / ${Number(costing.net_wt || 0).toFixed(3)}g` },
      { label: 'Size / Color', value: `${costing.size || '—'} / ${costing.color || '—'}` },
    ],
    columns: [
      { key: 'section', label: 'Cost Head' },
      { key: 'detail', label: 'Specification' },
      { key: 'wt', label: 'Qty / Weight' },
      { key: 'rate', label: 'Rate', align: 'right' },
      { key: 'amount', label: 'Amount', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Total Landed Cost', value: fmtMoney(costing.total_cost || 0), bold: true },
      { label: `Unit Cost (${Number(costing.pcs || 1)} pcs)`, value: fmtMoney(costing.unit_cost || 0) },
      { label: 'Target Selling Price / Pc', value: fmtMoney(costing.selling_price || 0) },
    ],
    footerNote: costing.notes || `Origin: PRODUCTION • COSTING-${costing.vr_no || ''}`,
    audit: costing,
  });
};

export const printCostingTag = ({
  shop = {},
  costing = {},
  rows = null,
  tagTemplate = 'Tag-1',
  currencySymbol = '₹',
}) => {
  const sym = currencySymbol || shop.currency_symbol || '₹';
  const tagList = Array.isArray(rows) && rows.length > 0 ? rows : [costing];
  const tpl = String(tagTemplate || 'Tag-1');
  const tagsHtml = tagList
    .map(
      (c) => `
    <div class="tag">
      <div class="row">
        <strong>${escapeHtml(shop.name || 'Boutique')}</strong>
        <span>COSTING-${escapeHtml(c.vr_no || costing.vr_no || '')}</span>
      </div>
      <div class="row">
        <span class="sku">${escapeHtml(c.sku || '')}</span>
        <span class="price">${escapeHtml(sym)}${Number(c.selling_price || c.unit_cost || 0).toLocaleString('en-IN')}</span>
      </div>
      <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(c.item_name || '')}</div>
      <div class="row">
        <span>${escapeHtml(c.metal || '')} ${escapeHtml(c.purity || '')}${tpl === 'Tag-3' && c.fine_wt ? ` • Fine ${Number(c.fine_wt || 0).toFixed(3)}g` : ''}</span>
        <span>${c.job_no ? `Job #${escapeHtml(c.job_no)}` : ''}</span>
      </div>
      <div class="row" style="background:#f5f5f5;padding:3px 5px;border-radius:4px;">
        <span>Gr: <strong>${Number(c.gross_wt || 0).toFixed(3)}g</strong></span>
        <span>Net: <strong>${Number(c.net_wt || 0).toFixed(3)}g</strong></span>
        <span>${tpl === 'Tag-2' ? `Ct: <strong>${Number((c.dia_wt_ct || 0) + (c.cs_wt_ct || 0) || c.stone_ct || 0).toFixed(2)}ct</strong>` : `St: <strong>${Number(c.stone_wt || 0).toFixed(3)}g</strong>`}</span>
      </div>
    </div>`
    )
    .join('\n');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Tags</title>
  <style>
    @page { size: A4; margin: 12mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #171717; margin: 0; display:flex; flex-wrap:wrap; gap:8px; }
    .tag { width: 72mm; border: 1.5px dashed #262626; border-radius: 6px; padding: 8px 10px; font-size: 10px; page-break-inside: avoid; }
    .row { display:flex; justify-content:space-between; gap:6px; margin-bottom:3px; }
    .sku { font-family:monospace; font-weight:700; font-size:12px; }
    .price { font-family:monospace; font-weight:700; font-size:12px; color:#92400e; }
  </style>
</head>
<body>
  ${tagsHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  }, 250);
};

export const printInventoryItemDetails = ({
  shop = {},
  item = {},
  canRevealClientNames = false,
  currencySymbol = '₹',
}) => {
  const sym = currencySymbol || shop.currency_symbol || '₹';
  const fmtMoney = (n) =>
    `${sym}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const originType = String(item.origin_type || 'OPENING').toUpperCase();
  const clientTag =
    item.is_public === false || item.assigned_client_code
      ? canRevealClientNames && item.assigned_client_name
        ? `${item.assigned_client_code || ''} (${item.assigned_client_name})`
        : item.assigned_client_code || 'Private Allocation'
      : 'Public / General Stock';

  const rows = [
    { field: 'SKU / Barcode', val: `${item.sku || ''}${item.barcode_value ? ` • Barcode: ${item.barcode_value}` : ''}` },
    { field: 'Category & Vault', val: `${item.category || ''} • Vault: ${item.vault_location || 'MAIN_VAULT'}` },
    { field: 'Origin Source', val: `${originType}${item.origin_ref ? ` • Ref: ${item.origin_ref}` : ''}${item.origin_job_no ? ` • Job #${item.origin_job_no}` : ''}` },
    { field: 'Client Visibility', val: clientTag },
    { field: 'Metal / Purity / Hallmark', val: `${item.metal_type || '—'} • ${item.purity || '—'}${item.huid_hallmark ? ` • HUID: ${item.huid_hallmark}` : ''}` },
    { field: 'Weights (Gross / Net / Stone)', val: `${item.gross_weight || 0}g / ${item.net_weight || 0}g / ${item.stone_weight || 0}g` },
    { field: 'Stock Balance', val: `${item.current_stock ?? 0} ${item.unit || 'pcs'} (${item.status || 'IN_STOCK'})` },
  ];

  printDocument({
    shop,
    docType: 'INVENTORY ITEM SHEET',
    title: `${item.sku || ''} — ${item.name || ''}`,
    docNumber: item.sku || '',
    date: item.updated_at ? new Date(item.updated_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
    party: {
      name: item.name || item.sku || '',
      clientCode: item.origin_ref || originType,
    },
    metaLines: [
      { label: 'Origin Type', value: originType },
      { label: 'Origin Ref', value: item.origin_ref || '—' },
      { label: 'Job No', value: item.origin_job_no ? `#${item.origin_job_no}` : '—' },
    ],
    columns: [
      { key: 'field', label: 'Attribute' },
      { key: 'val', label: 'Value / Provenance' },
    ],
    rows,
    summary: [
      { label: 'Cost Price', value: fmtMoney(item.cost_price || 0) },
      { label: 'Selling Price', value: fmtMoney(item.selling_price || 0), bold: true },
    ],
    footerNote: item.description || undefined,
    audit: item,
  });
};

export const printApprovalMemo = ({
  shop = {},
  memo = {},
  items = [],
  canRevealClientNames = false,
  currencySymbol = '₹',
}) => {
  const sym = currencySymbol || shop.currency_symbol || '₹';
  const fmtMoney = (n) =>
    `${sym}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const isOutward = String(memo.direction || 'OUTWARD').toUpperCase() === 'OUTWARD';
  const partyLabel = isOutward
    ? canRevealClientNames && memo.party_name
      ? `${memo.client_code ? `${memo.client_code} • ` : ''}${memo.party_name}`
      : memo.client_code || memo.party_name || 'Protected Client'
    : memo.party_name || 'Supplier / Stone Vendor';

  const statusLabels = {
    PENDING_APPROVAL: 'Pending Approval',
    PARTIAL: 'Partial Settled',
    CONVERTED: isOutward ? 'Converted to Sale' : 'Converted to Purchase',
    RETURNED: 'Returned',
  };
  const statusText = statusLabels[String(memo.status || 'PENDING_APPROVAL').toUpperCase()] || memo.status || 'Pending';

  const list = Array.isArray(items) && items.length > 0 ? items : Array.isArray(memo.items) ? memo.items : [];
  let totalQty = 0;
  let totalPending = 0;
  let totalWt = 0;
  let totalValue = 0;

  const rows = list.map((it, idx) => {
    const qty = Number(it.qty ?? it.quantity ?? 0);
    const converted = Number(it.converted_qty || 0);
    const returned = Number(it.returned_qty || 0);
    const pending = Math.max(0, Math.round((qty - converted - returned + Number.EPSILON) * 1000) / 1000);
    const wt = Number(it.gross_wt || it.carat_wt || 0);
    const rate = Number(it.unit_price || 0);
    const lineVal = Math.round((qty * rate + Number.EPSILON) * 100) / 100;

    totalQty += qty;
    totalPending += pending;
    totalWt += wt;
    totalValue += lineVal;

    const specs = [
      it.category,
      it.specs_json?.metal_type,
      it.specs_json?.purity,
      it.specs_json?.stone_type,
      it.specs_json?.shape_cut,
      it.specs_json?.color,
      it.specs_json?.clarity,
      it.specs_json?.lot_code ? `Lot: ${it.specs_json.lot_code}` : '',
    ]
      .filter(Boolean)
      .join(' • ');

    return {
      sno: idx + 1,
      sku: it.sku || '—',
      item: `${it.item_name || 'Item'}${specs ? ` (${specs})` : ''}`,
      qty: `${qty}`,
      wt: wt > 0 ? `${wt.toFixed(3)}` : '—',
      pending: `${pending} (${converted} conv / ${returned} rtn)`,
      rate: fmtMoney(rate),
      amount: fmtMoney(lineVal),
    };
  });

  printDocument({
    shop,
    docType: isOutward ? 'APPROVAL MEMO OUT (JANGAD)' : 'APPROVAL MEMO IN (SHADE/LOT MATCHING)',
    title: `${isOutward ? 'Approval Memo Out' : 'Approval Memo In'} ${memo.memo_no || ''}`,
    docNumber: memo.memo_no || '',
    date: memo.memo_date ? new Date(memo.memo_date).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
    party: {
      name: partyLabel,
      clientCode: isOutward ? memo.client_code || '' : '',
      phone: isOutward && !canRevealClientNames ? '' : memo.party_contact || '',
      gstin: memo.party_gstin || '',
      paymentMode: statusText,
    },
    metaLines: [
      { label: 'Direction', value: isOutward ? 'Outward (Shop -> Client)' : 'Inward (Vendor -> Shop)' },
      { label: 'Memo Status', value: statusText },
      ...(memo.due_date ? [{ label: 'Return Due Date', value: new Date(memo.due_date).toLocaleDateString('en-IN') }] : []),
      ...(memo.converted_ref ? [{ label: 'Linked Voucher', value: memo.converted_ref }] : []),
    ],
    columns: [
      { key: 'sno', label: '#', align: 'center' },
      { key: 'sku', label: 'SKU / Lot' },
      { key: 'item', label: 'Description & Specs' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'wt', label: 'Wt (g/ct)', align: 'right' },
      { key: 'pending', label: 'Balance / Status', align: 'right' },
      { key: 'rate', label: 'Unit Value', align: 'right' },
      { key: 'amount', label: 'Memo Value', align: 'right' },
    ],
    rows,
    summary: [
      { label: 'Total Issued Qty', value: `${totalQty}` },
      { label: 'Open Pending Qty', value: `${totalPending}` },
      { label: 'Total Weight (g/ct)', value: `${totalWt.toFixed(3)}` },
      { label: 'Estimated Memo Value', value: fmtMoney(totalValue), bold: true },
    ],
    footerNote:
      memo.notes ||
      (isOutward
        ? 'Goods delivered strictly on Approval / Jangad basis. Ownership remains with supplier until Tax Invoice is raised.'
        : 'Goods received on Approval for quality / shade / color matching prior to final Purchase Bill.'),
    audit: memo,
  });
};

export const printPurchaseVoucher = ({
  shop = {},
  voucher = {},
  currencySymbol = '₹',
}) => {
  const sym = voucher.currency && voucher.currency !== 'INR' ? `${voucher.currency} ` : currencySymbol || shop.currency_symbol || '₹';
  const fmt = (n) => `${sym}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const mode = String(voucher.purchase_mode || 'STONE').toUpperCase();
  const modeTitle =
    mode === 'METAL'
      ? 'METAL PURCHASE VOUCHER'
      : mode === 'TOOLS'
      ? 'TOOLS & EQUIPMENT PURCHASE VOUCHER'
      : 'DIAMOND / STONE PURCHASE VOUCHER';

  const items = Array.isArray(voucher.items || voucher.rows) ? voucher.items || voucher.rows : [];
  const columns =
    mode === 'METAL'
      ? [
          { key: 'sno', label: '#', align: 'center' },
          { key: 'code', label: 'Code / Lot' },
          { key: 'desc', label: 'Metal & Title' },
          { key: 'pcs', label: 'Pcs', align: 'right' },
          { key: 'wt', label: 'Wt (g)', align: 'right' },
          { key: 'fine', label: 'Fine Wt (g)', align: 'right' },
          { key: 'rate', label: 'Final Rate', align: 'right' },
          { key: 'amt', label: 'Final Amt', align: 'right' },
        ]
      : mode === 'TOOLS'
      ? [
          { key: 'sno', label: '#', align: 'center' },
          { key: 'code', label: 'Lot / Group' },
          { key: 'desc', label: 'Tool / Equipment' },
          { key: 'pcs', label: 'Pcs / Qty', align: 'right' },
          { key: 'wt', label: 'Wt / Unit', align: 'right' },
          { key: 'loc', label: 'Location' },
          { key: 'rate', label: 'Final Rate', align: 'right' },
          { key: 'amt', label: 'Final Amt', align: 'right' },
        ]
      : [
          { key: 'sno', label: '#', align: 'center' },
          { key: 'code', label: 'Lot / SKU' },
          { key: 'desc', label: 'Stone / Shape / Color / Quality' },
          { key: 'pcs', label: 'Pcs', align: 'right' },
          { key: 'wt', label: 'Wt (Ct / g)', align: 'right' },
          { key: 'rate', label: 'Cost Rate', align: 'right' },
          { key: 'disc', label: 'Disc', align: 'right' },
          { key: 'amt', label: 'Cost Amt', align: 'right' },
        ];

  const rows = items.map((it, idx) => {
    if (mode === 'METAL') {
      return {
        sno: idx + 1,
        code: [it.metal_code || it.sku, it.lot_no].filter(Boolean).join(' / ') || '—',
        desc: `${it.mt_type || ''} • ${it.metal || ''} ${it.title || it.title_purity || ''} (${it.metal_color || ''}) ${it.size_len ? `• ${it.size_len}` : ''}`,
        pcs: Number(it.pcs || 0),
        wt: Number(it.weight || 0).toFixed(3),
        fine: `${Number(it.fine_wt || 0).toFixed(3)} (${Number(it.final_fine_pct || 100).toFixed(1)}%)`,
        rate: `${fmt(it.final_rate || it.cost_rate || 0)}/${it.rate_in || 'Gms'}`,
        amt: fmt(it.final_amt ?? it.cost_amt ?? 0),
      };
    }
    if (mode === 'TOOLS') {
      return {
        sno: idx + 1,
        code: [it.lot_no || it.sku, it.tools_group || it.item_group].filter(Boolean).join(' • ') || '—',
        desc: `${it.tools_name || it.item_name || ''}${it.remark ? ` (${it.remark})` : ''}`,
        pcs: `${Number(it.pcs || 0)}`,
        wt: `${Number(it.weight || 0).toFixed(2)} ${it.unit || 'pcs'}`,
        loc: it.location || it.location_vault || 'MAIN_VAULT',
        rate: fmt(it.final_rate || it.cost_rate || 0),
        amt: fmt(it.final_amt ?? it.cost_amt ?? 0),
      };
    }
    return {
      sno: idx + 1,
      code: `${it.line_type || 'Actual'} • ${[it.lot_no, it.stone_sku || it.sku].filter(Boolean).join('/') || '—'}`,
      desc: [it.stone || it.metal_or_stone, it.stone_group || it.item_group, it.shape, it.color, it.quality, it.origin, it.treatment, it.size]
        .filter(Boolean)
        .join(' • '),
      pcs: Number(it.pcs || 0),
      wt: `${Number(it.weight_cts ?? it.weight ?? 0).toFixed(3)}ct / ${Number(it.weight_gms || 0).toFixed(3)}g`,
      rate: `${fmt(it.cost_rate || 0)}/${it.rate_in || 'Cts'}`,
      disc: Number(it.discount_amt || 0) > 0 ? fmt(it.discount_amt) : '—',
      amt: fmt(it.cost_amt ?? it.final_amt ?? 0),
    };
  });

  const accRows = Array.isArray(voucher.accounts_details) ? voucher.accounts_details : [];
  const billRows = Array.isArray(voucher.bill_wise_details) ? voucher.bill_wise_details : [];

  printDocument({
    shop,
    docType: modeTitle,
    title: `${modeTitle} ${voucher.vr_no || ''}`,
    docNumber: voucher.vr_no || '',
    date: voucher.vr_date ? new Date(voucher.vr_date).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
    party: {
      name: voucher.supplier_name || 'Supplier / Vendor',
      phone: voucher.party_contact || '',
      gstin: voucher.party_gstin || '',
      paymentMode: `${voucher.pay_mode || 'CREDIT'}${voucher.settlement_mode ? ` • ${voucher.settlement_mode}` : ''}`,
    },
    metaLines: [
      ...(voucher.vendor_name ? [{ label: 'Sub-Vendor', value: voucher.vendor_name }] : []),
      ...(voucher.ref_no ? [{ label: 'Ref No', value: `${voucher.ref_no}${voucher.ref_date ? ` (${String(voucher.ref_date).slice(0, 10)})` : ''}` }] : []),
      ...(voucher.po_no ? [{ label: 'Linked PO', value: voucher.po_no }] : []),
      ...(voucher.approval_memo_no ? [{ label: 'Linked Approval', value: voucher.approval_memo_no }] : []),
      ...(voucher.salesman_name ? [{ label: 'Salesman', value: voucher.salesman_name }] : []),
      ...(voucher.associate_name ? [{ label: 'Associate', value: voucher.associate_name }] : []),
      { label: 'Currency / Exch', value: `${voucher.currency || 'INR'} @ ${Number(voucher.exchange_rate || 1).toFixed(4)}` },
    ],
    columns,
    rows,
    summary: [
      { label: 'Items Taxable Subtotal', value: fmt(voucher.subtotal || 0) },
      ...accRows.map((a) => ({
        label: `${a.dr_cr} • ${a.ledger_name}${Number(a.pct || 0) > 0 ? ` (${a.pct}%)` : ''}${Number(a.dr_cr_wt || 0) > 0 ? ` [${a.dr_cr_wt}g]` : ''}`,
        value: `${a.dr_cr === 'Cr' ? '-' : '+'}${fmt(a.amount || 0)}`,
      })),
      { label: 'Net Purchase Bill Total', value: fmt(voucher.total_amount || 0), bold: true },
      ...(billRows.length > 0
        ? [
            {
              label: 'Bill-Wise Refs',
              value: billRows.map((b) => `${b.ref_type}:${b.ref_no} (${fmt(b.amount)})`).join(' | '),
            },
          ]
        : []),
    ],
    footerNote: voucher.remarks || shop.invoice_terms || 'Inward procurement posted atomically to Inventory & Accounting.',
    audit: voucher,
  });
};

export const printPurchaseTags = ({
  shop = {},
  voucher = {},
  currencySymbol = '₹',
}) => {
  const sym = voucher.currency && voucher.currency !== 'INR' ? `${voucher.currency} ` : currencySymbol || shop.currency_symbol || '₹';
  const mode = String(voucher.purchase_mode || 'STONE').toUpperCase();
  const items = Array.isArray(voucher.items || voucher.rows) ? voucher.items || voucher.rows : [];
  const tagsHtml = items
    .map((it, idx) => {
      const code = it.lot_no || it.stone_sku || it.metal_code || it.sku || `LOT-${idx + 1}`;
      const title =
        mode === 'METAL'
          ? `${it.metal || ''} ${it.title || it.title_purity || ''}`
          : mode === 'TOOLS'
          ? `${it.tools_name || it.item_name || ''}`
          : `${it.stone || it.metal_or_stone || ''} ${it.shape || ''}`;
      const specLine =
        mode === 'METAL'
          ? `Wt: ${Number(it.weight || 0).toFixed(3)}g | Fine: ${Number(it.fine_wt || 0).toFixed(3)}g (${Number(it.final_fine_pct || 100).toFixed(1)}%)`
          : mode === 'TOOLS'
          ? `Qty: ${Number(it.pcs || 0)} ${it.unit || 'pcs'} | Loc: ${it.location || it.location_vault || 'MAIN_VAULT'}`
          : `Pcs: ${Number(it.pcs || 0)} | Ct: ${Number(it.weight_cts ?? it.weight ?? 0).toFixed(3)} | ${it.color || '-'} ${it.quality || '-'}`;
      const val = Number(it.cost_amt ?? it.final_amt ?? 0);
      return `
      <div class="tag">
        <div class="row">
          <strong>${escapeHtml(shop.name || 'NRXTOO')}</strong>
          <span>VR-${escapeHtml(voucher.vr_no || '')}</span>
        </div>
        <div class="row">
          <span class="sku">${escapeHtml(code)}</span>
          <span class="price">${escapeHtml(sym)}${val.toLocaleString('en-IN')}</span>
        </div>
        <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(title)}</div>
        <div class="row" style="background:#f5f5f5;padding:3px 5px;border-radius:4px;">
          <span>${escapeHtml(specLine)}</span>
        </div>
      </div>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Purchase Lot Tags — ${escapeHtml(voucher.vr_no || '')}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #171717; margin: 0; display:flex; flex-wrap:wrap; gap:8px; }
    .tag { width: 72mm; border: 1.5px dashed #262626; border-radius: 6px; padding: 8px 10px; font-size: 10px; page-break-inside: avoid; }
    .row { display:flex; justify-content:space-between; gap:6px; margin-bottom:3px; }
    .sku { font-family:monospace; font-weight:700; font-size:12px; }
    .price { font-family:monospace; font-weight:700; font-size:12px; color:#92400e; }
  </style>
</head>
<body>
  ${tagsHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  }, 250);
};

export const printCustomJobCard = ({
  template,
  jobs = [],
  shop = {},
  canRevealClientNames = false,
}) => {
  if (!template) return;
  const html = buildJobCardPrintDocumentHtml({
    template,
    jobs,
    shop,
    canRevealClientNames,
  });

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 1000);
  }, 250);
};
