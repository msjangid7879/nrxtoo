import { resolveImageUrl } from './imageUrl.js';

const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const printDocument = ({
  shop = {},
  docType = 'TAX INVOICE',
  title = 'Invoice',
  docNumber = '',
  date = new Date().toLocaleDateString(),
  party = {},
  columns = [],
  rows = [],
  summary = [],
  footerNote = 'Thank you for your business.',
}) => {
  const logoSrc = resolveImageUrl(shop.logo_url || '');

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
          </div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="display:inline-block;padding:4px 10px;background:#171717;color:#fff;font-size:10px;font-weight:700;letter-spacing:0.08em;border-radius:4px;">${escapeHtml(docType)}</div>
        ${docNumber ? `<div style="font-size:13px;font-weight:600;margin-top:6px;font-family:monospace;">${escapeHtml(docNumber)}</div>` : ''}
        <div style="font-size:11px;color:#525252;margin-top:2px;">Date: ${escapeHtml(date)}</div>
      </div>
    </div>

    ${
      party && (party.name || party.phone || party.address)
        ? `<div style="background:#fafafa;border:1px solid #e5e5e5;border-radius:6px;padding:10px 14px;margin-bottom:18px;font-size:12px;">
            <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.05em;color:#737373;margin-bottom:4px;">Billed To / Party</div>
            ${party.name ? `<div style="font-weight:600;">${escapeHtml(party.name)}</div>` : ''}
            ${party.phone ? `<div style="color:#525252;">Phone: ${escapeHtml(party.phone)}</div>` : ''}
            ${party.paymentMode ? `<div style="color:#525252;">Payment: ${escapeHtml(party.paymentMode)}</div>` : ''}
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

    <div style="margin-top:40px;padding-top:14px;border-top:1px solid #e5e5e5;display:flex;justify-content:space-between;align-items:flex-end;font-size:11px;color:#525252;">
      <div>${escapeHtml(footerNote)}</div>
      <div style="text-align:right;">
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
