import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, Check, Printer, RotateCcw, X } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { printAccountingVoucher } from '../../utils/printDocument.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const ApprovalActionModal = ({
  isOpen,
  onClose,
  onSuccess,
  memo,
  actionType = 'convert-sale', // 'convert-sale' | 'return'
  canRevealClientNames = false,
}) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';

  const [lineDrafts, setLineDrafts] = useState([]);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [gstPercent, setGstPercent] = useState('3');
  const [supplyType, setSupplyType] = useState('INTRA');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [settlementMode, setSettlementMode] = useState('FULL');
  const [paidNow, setPaidNow] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen || !memo) return;
    setErrorMsg('');
    setInvoiceNo(`INV-${Date.now().toString().slice(-6)}`);
    setGstPercent('3');
    setSupplyType('INTRA');
    setPaymentMethod('CASH');
    setSettlementMode('FULL');
    setPaidNow('');
    setNotes('');
    setLineDrafts(
      (memo.items || [])
        .filter((it) => Number(it.pending_qty || 0) > 0)
        .map((it) => ({
          memo_line_id: it.id,
          sku: it.sku,
          item_name: it.item_name,
          category: it.category,
          pending_qty: Number(it.pending_qty || 0),
          selected: true,
          qty: String(it.pending_qty || 0),
          unit_price: String(it.unit_price || 0),
          hsn_code: it.specs_json?.hsn_code || '7113',
        }))
    );
  }, [isOpen, memo, actionType]);

  if (!isOpen || !memo) return null;

  const isConvertSale = actionType === 'convert-sale';
  const selectedRows = lineDrafts.filter((l) => l.selected && (parseFloat(l.qty) || 0) > 0);
  const subtotal = selectedRows.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0), 0);
  const gstRate = parseFloat(gstPercent) || 0;
  const gstAmount = (subtotal * gstRate) / 100;
  const grandTotal = subtotal + gstAmount;

  const handleSubmit = async (shouldPrint = false) => {
    setErrorMsg('');
    if (selectedRows.length === 0) {
      setErrorMsg('Select at least one open line item with positive quantity.');
      return;
    }
    for (const r of selectedRows) {
      const q = parseFloat(r.qty) || 0;
      if (q <= 0 || q > r.pending_qty + 0.0001) {
        setErrorMsg(`Invalid quantity for ${r.item_name}: max pending is ${r.pending_qty}.`);
        return;
      }
    }

    setLoading(true);
    try {
      const idempotencyKey = `${actionType}-${memo.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (isConvertSale) {
        const resolvedPaid =
          settlementMode === 'FULL'
            ? grandTotal
            : settlementMode === 'UNPAID'
            ? 0
            : Math.max(0, Math.min(grandTotal, parseFloat(paidNow) || 0));

        const res = await apiRequest(`/inventory/approvals/${memo.id}/convert-sale`, {
          method: 'POST',
          body: JSON.stringify({
            lines: selectedRows.map((r) => ({
              memo_line_id: r.memo_line_id,
              qty: parseFloat(r.qty),
              unit_price: parseFloat(r.unit_price || 0),
            })),
            invoice_no: invoiceNo,
            gst_percent: gstRate,
            supply_type: supplyType,
            payment_method: settlementMode === 'UNPAID' ? 'CREDIT' : paymentMethod,
            paid_amount: resolvedPaid,
            notes,
            idempotency_key: idempotencyKey,
          }),
        });

        if (shouldPrint) {
          const cgst = supplyType === 'INTRA' ? gstAmount / 2 : 0;
          const sgst = supplyType === 'INTRA' ? gstAmount / 2 : 0;
          const igst = supplyType === 'INTER' ? gstAmount : 0;
          printAccountingVoucher({
            shop: activeShop || {},
            currency,
            voucher: {
              ref: res.invoice_no || invoiceNo,
              voucher_kind: 'SALE_INVOICE',
              type_label: 'Sale Invoice (From Approval)',
              party: canRevealClientNames ? memo.party_name : memo.client_code || memo.party_name,
              client_code: memo.client_code || '',
              phone: canRevealClientNames ? memo.party_contact : '',
              party_gstin: memo.party_gstin || '',
              mode: settlementMode === 'UNPAID' ? 'CREDIT' : paymentMethod,
              payment_status:
                grandTotal <= 0
                  ? 'UNVALUED_DRAFT'
                  : resolvedPaid >= grandTotal - 0.01
                  ? 'PAID'
                  : resolvedPaid > 0
                  ? 'PARTIAL'
                  : 'UNPAID',
              supply_type: supplyType,
              gst_percent: gstRate,
              subtotal,
              gst_amount: gstAmount,
              cgst_amount: cgst,
              sgst_amount: sgst,
              igst_amount: igst,
              total: grandTotal,
              paid_amount: resolvedPaid,
              balance_due: Math.max(0, grandTotal - resolvedPaid),
              created_at: new Date().toISOString(),
              lines: selectedRows.map((r) => ({
                item_name: r.item_name,
                sku: r.sku,
                hsn_code: r.hsn_code,
                quantity: parseFloat(r.qty),
                unit_price: parseFloat(r.unit_price),
                taxable_amount: (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0),
              })),
              notes: notes || `Converted from ${memo.memo_no}`,
            },
          });
        }
      } else {
        await apiRequest(`/inventory/approvals/${memo.id}/return`, {
          method: 'POST',
          body: JSON.stringify({
            lines: selectedRows.map((r) => ({
              memo_line_id: r.memo_line_id,
              qty: parseFloat(r.qty),
            })),
            notes,
            idempotency_key: idempotencyKey,
          }),
        });
      }

      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Operation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${isConvertSale ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
              {isConvertSale ? <ArrowUpRight className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                {isConvertSale ? `Convert ${memo.memo_no} to Sale Invoice` : `Return Approval Items (${memo.memo_no})`}
              </h2>
              <p className="text-[11px] text-neutral-500">
                {isConvertSale
                  ? 'Select full or partial items to finalize a Tax Invoice & Accounting entry.'
                  : memo.direction === 'OUTWARD'
                  ? 'Restore selected returned items back into sellable vault stock.'
                  : 'Close unmatched supplier approval items cleanly without creating a Purchase bill.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="border border-neutral-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                  <th className="py-2.5 px-3 w-8">Sel</th>
                  <th className="py-2.5 px-3">Item / SKU</th>
                  <th className="py-2.5 px-3 text-right">Open Bal</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  {isConvertSale && <th className="py-2.5 px-3 text-right">Rate ({currency})</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {lineDrafts.map((row, idx) => (
                  <tr key={row.memo_line_id} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          setLineDrafts((prev) => prev.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r)))
                        }
                        className="accent-amber-700 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-neutral-900">{row.item_name}</div>
                      <div className="text-[10px] font-mono text-neutral-400">{row.sku || row.category}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-neutral-700">{row.pending_qty}</td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        min="0"
                        max={row.pending_qty}
                        step="0.001"
                        disabled={!row.selected}
                        value={row.qty}
                        onChange={(e) =>
                          setLineDrafts((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))
                        }
                        className="w-20 px-2 py-1 border border-neutral-200 rounded-lg text-right font-mono disabled:opacity-40"
                      />
                    </td>
                    {isConvertSale && (
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={!row.selected}
                          value={row.unit_price}
                          onChange={(e) =>
                            setLineDrafts((prev) => prev.map((r, i) => (i === idx ? { ...r, unit_price: e.target.value } : r)))
                          }
                          className="w-28 px-2 py-1 border border-neutral-200 rounded-lg text-right font-mono disabled:opacity-40"
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isConvertSale && (
            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Invoice No</label>
                  <input
                    type="text"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">GST %</label>
                  <select value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg">
                    <option value="3">3% (Jewellery)</option>
                    <option value="1.5">1.5% (Diamonds)</option>
                    <option value="0.25">0.25% (Stones)</option>
                    <option value="0">0% (Exempt)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Supply Split</label>
                  <select value={supplyType} onChange={(e) => setSupplyType(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg">
                    <option value="INTRA">CGST + SGST</option>
                    <option value="INTER">IGST</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Settlement</label>
                  <select value={settlementMode} onChange={(e) => setSettlementMode(e.target.value)} className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg">
                    <option value="FULL">Paid</option>
                    <option value="PARTIAL">Partial</option>
                    <option value="UNPAID">Credit / Unpaid</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Payment Mode</label>
                  <MasterSelect
                    moduleKey="accounting"
                    masterType="payment_mode"
                    value={paymentMethod}
                    onChange={(v) => setPaymentMethod(v)}
                  />
                </div>
                {settlementMode === 'PARTIAL' && (
                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Paid Amount ({currency})</label>
                    <input
                      type="number"
                      min="0"
                      max={grandTotal}
                      step="0.01"
                      value={paidNow}
                      onChange={(e) => setPaidNow(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-neutral-200 flex items-center justify-between font-semibold text-neutral-900">
                <span>Invoice Total (incl. {gstRate}% GST):</span>
                <span className="font-mono text-sm">
                  {currency}{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          )}

          <div>
            <label className="block font-medium text-neutral-700 mb-1">Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isConvertSale ? 'Billing notes...' : 'Return condition / shade mismatch notes...'}
              className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
            />
          </div>

          <AuditBadge variant="footer" record={memo} />
        </div>

        <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium text-neutral-700 cursor-pointer">
            Cancel
          </button>
          {isConvertSale && (
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSubmit(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Convert &amp; Print Invoice</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => handleSubmit(false)}
            className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              isConvertSale ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {loading ? 'Processing...' : isConvertSale ? 'Convert to Sale Invoice' : 'Confirm Approval Return'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
