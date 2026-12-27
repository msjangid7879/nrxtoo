import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, ClipboardCheck, Plus, RotateCcw, Search, X } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { getApprovalStatusMeta } from '../../utils/approvalMemoUtils.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';

export const ShowApprovalModal = ({
  isOpen,
  onClose,
  onSuccess,
  onOpenNewInwardMemo,
  canCreatePurchase = true,
}) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';

  const [memos, setMemos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [search, setSearch] = useState('');
  const [selectedLines, setSelectedLines] = useState({});

  // Purchase conversion fields
  const [invoiceNo, setInvoiceNo] = useState(`PUR-${Date.now().toString().slice(-6)}`);
  const [gstPercent, setGstPercent] = useState('3');
  const [supplyType, setSupplyType] = useState('INTRA');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [settlementMode, setSettlementMode] = useState('FULL');
  const [paidNow, setPaidNow] = useState('');
  const [notes, setNotes] = useState('');

  const loadPendingIn = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiRequest('/inventory/approvals/pending-in');
      if (res.success) {
        const list = res.memos || [];
        setMemos(list);
        const init = {};
        for (const m of list) {
          for (const it of m.items || []) {
            if (Number(it.pending_qty || 0) > 0) {
              init[it.id] = {
                selected: false,
                qty: String(it.pending_qty || 0),
                unit_price: String(it.unit_price || 0),
                selling_price: String(it.selling_price || 0),
              };
            }
          }
        }
        setSelectedLines(init);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load pending Approval In memos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setInvoiceNo(`PUR-${Date.now().toString().slice(-6)}`);
    loadPendingIn();
  }, [isOpen]);

  const flatRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = [];
    for (const m of memos) {
      for (const it of m.items || []) {
        if (Number(it.pending_qty || 0) <= 0) continue;
        if (q) {
          const blob = `${m.memo_no} ${m.party_name} ${it.sku || ''} ${it.item_name || ''} ${it.category || ''}`.toLowerCase();
          if (!blob.includes(q)) continue;
        }
        out.push({ memo: m, item: it });
      }
    }
    return out;
  }, [memos, search]);

  if (!isOpen) return null;

  const picked = flatRows.filter(({ item }) => selectedLines[item.id]?.selected);
  const subtotal = picked.reduce((s, { item }) => {
    const st = selectedLines[item.id] || {};
    return s + (parseFloat(st.qty) || 0) * (parseFloat(st.unit_price) || 0);
  }, 0);
  const gstRate = parseFloat(gstPercent) || 0;
  const grandTotal = subtotal + (subtotal * gstRate) / 100;

  const handleToggleAll = (checked) => {
    setSelectedLines((prev) => {
      const next = { ...prev };
      for (const { item } of flatRows) {
        if (next[item.id]) next[item.id] = { ...next[item.id], selected: checked };
      }
      return next;
    });
  };

  const handleConvertPurchase = async () => {
    setErrorMsg('');
    if (picked.length === 0) {
      setErrorMsg('Select one or more pending Approval In lots/items to convert to Purchase.');
      return;
    }
    for (const { item } of picked) {
      const st = selectedLines[item.id];
      const q = parseFloat(st?.qty) || 0;
      if (q <= 0 || q > Number(item.pending_qty || 0) + 0.0001) {
        setErrorMsg(`Invalid purchase qty for ${item.item_name}; max pending is ${item.pending_qty}.`);
        return;
      }
    }

    const resolvedPaid =
      settlementMode === 'FULL'
        ? grandTotal
        : settlementMode === 'UNPAID'
        ? 0
        : Math.max(0, Math.min(grandTotal, parseFloat(paidNow) || 0));

    setSubmitting(true);
    try {
      await apiRequest('/inventory/approvals/convert-purchase', {
        method: 'POST',
        body: JSON.stringify({
          lines: picked.map(({ item }) => ({
            memo_line_id: item.id,
            qty: parseFloat(selectedLines[item.id].qty),
            unit_price: parseFloat(selectedLines[item.id].unit_price || 0),
            selling_price: parseFloat(selectedLines[item.id].selling_price || 0),
          })),
          invoice_no: invoiceNo,
          gst_percent: gstRate,
          supply_type: supplyType,
          payment_method: settlementMode === 'UNPAID' ? 'CREDIT' : paymentMethod,
          paid_amount: resolvedPaid,
          notes,
          idempotency_key: `show-app-pur-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        }),
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to convert selected items to Purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnApproval = async () => {
    setErrorMsg('');
    if (picked.length === 0) {
      setErrorMsg('Select one or more pending Approval In lots/items to return without billing.');
      return;
    }
    for (const { item } of picked) {
      const st = selectedLines[item.id];
      const q = parseFloat(st?.qty) || 0;
      if (q <= 0 || q > Number(item.pending_qty || 0) + 0.0001) {
        setErrorMsg(`Invalid return qty for ${item.item_name}; max pending is ${item.pending_qty}.`);
        return;
      }
    }
    setSubmitting(true);
    try {
      await apiRequest('/inventory/approvals/return', {
        method: 'POST',
        body: JSON.stringify({
          lines: picked.map(({ item }) => ({
            memo_line_id: item.id,
            qty: parseFloat(selectedLines[item.id].qty),
          })),
          notes: notes || 'Returned unmatched approval items to supplier',
          idempotency_key: `show-app-ret-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        }),
      });
      onSuccess?.();
      await loadPendingIn();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to return selected approval items.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">Show Approval — Pending Inward Memos (`APPROVAL_IN`)</h2>
              <p className="text-[11px] text-neutral-500">
                Select matched stones or jewellery lots to convert into a Purchase voucher (`origin_type = PURCHASE`) or return unmatched lots.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenNewInwardMemo && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewInwardMemo();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-amber-700" />
                <span>New Approval In</span>
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search memo #, vendor, SKU, stone/item..."
                className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
              />
            </div>
            <div className="flex items-center gap-2 text-[11px] text-neutral-500">
              <span>{picked.length} item(s) selected</span>
              <button type="button" onClick={() => handleToggleAll(true)} className="text-amber-700 font-medium hover:underline cursor-pointer">
                Select All
              </button>
              <button type="button" onClick={() => handleToggleAll(false)} className="text-neutral-600 hover:underline cursor-pointer">
                Clear
              </button>
            </div>
          </div>

          <div className="border border-neutral-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                  <th className="py-2.5 px-3 w-8">Pick</th>
                  <th className="py-2.5 px-3">Memo # / Vendor</th>
                  <th className="py-2.5 px-3">Item / Shade Specs</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Pending Qty</th>
                  <th className="py-2.5 px-3 text-right">Action Qty</th>
                  <th className="py-2.5 px-3 text-right">Cost Rate ({currency})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-neutral-400">Loading pending Approval In memos...</td>
                  </tr>
                ) : flatRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-neutral-400">No record</td>
                  </tr>
                ) : (
                  flatRows.map(({ memo, item }) => {
                    const st = selectedLines[item.id] || {};
                    const meta = getApprovalStatusMeta(item.status || memo.status);
                    const specs = [
                      item.category,
                      item.carat_wt > 0 ? `${item.carat_wt}ct` : '',
                      item.gross_wt > 0 ? `${item.gross_wt}g` : '',
                      item.specs_json?.color,
                      item.specs_json?.clarity,
                      item.specs_json?.purity,
                    ].filter(Boolean).join(' • ');

                    return (
                      <tr key={item.id} className={st.selected ? 'bg-amber-50/40' : 'hover:bg-neutral-50/70'}>
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            checked={Boolean(st.selected)}
                            onChange={(e) =>
                              setSelectedLines((prev) => ({
                                ...prev,
                                [item.id]: { ...prev[item.id], selected: e.target.checked },
                              }))
                            }
                            className="accent-amber-700 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold text-neutral-900">{memo.memo_no}</div>
                          <div className="text-[11px] text-neutral-500">{memo.party_name}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-neutral-900">{item.item_name}</div>
                          <div className="text-[10px] text-neutral-500 font-mono">
                            {item.sku || 'New SKU'}{specs ? ` • ${specs}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.pillClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-neutral-800">{item.pending_qty}</td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            max={item.pending_qty}
                            step="0.001"
                            disabled={!st.selected}
                            value={st.qty || ''}
                            onChange={(e) =>
                              setSelectedLines((prev) => ({
                                ...prev,
                                [item.id]: { ...prev[item.id], qty: e.target.value },
                              }))
                            }
                            className="w-20 px-2 py-1 border border-neutral-200 rounded-lg text-right font-mono disabled:opacity-40"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={!st.selected}
                            value={st.unit_price || ''}
                            onChange={(e) =>
                              setSelectedLines((prev) => ({
                                ...prev,
                                [item.id]: { ...prev[item.id], unit_price: e.target.value },
                              }))
                            }
                            className="w-24 px-2 py-1 border border-neutral-200 rounded-lg text-right font-mono disabled:opacity-40"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {picked.length > 0 && (
            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Purchase Bill No</label>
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
                    <option value="3">3% (Bullion/Jewel)</option>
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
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
                    <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Paid Now ({currency})</label>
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
                <div className={settlementMode === 'PARTIAL' ? '' : 'sm:col-span-2'}>
                  <label className="block text-[10px] font-semibold text-neutral-600 mb-1">Purchase / Return Notes</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Lot verification / rejection remarks..."
                    className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-neutral-200 flex items-center justify-between font-semibold text-neutral-900">
                <span>Selected Purchase Total (incl. {gstRate}% GST):</span>
                <span className="font-mono text-sm">
                  {currency}{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium text-neutral-700 cursor-pointer">
            Close
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting || picked.length === 0}
              onClick={handleReturnApproval}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
              <span>Return on Approval</span>
            </button>
            {canCreatePurchase && (
              <button
                type="button"
                disabled={submitting || picked.length === 0}
                onClick={handleConvertPurchase}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{submitting ? 'Converting...' : 'Convert to Purchase'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
