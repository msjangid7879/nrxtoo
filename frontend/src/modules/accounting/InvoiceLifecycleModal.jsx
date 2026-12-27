import React, { useState, useEffect } from 'react';
import { X, Printer, Edit3, RotateCcw, Trash2, Check, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { printAccountingVoucher, printDocument } from '../../utils/printDocument.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const InvoiceLifecycleModal = ({ isOpen, onClose, invoice, activeShop, onUpdated }) => {
  const { canTab } = useModulePermissions('accounting');
  const canUpdateVoucher = canTab('vouchers', 'update');
  const canDeleteVoucher = canTab('vouchers', 'delete');
  const [mode, setMode] = useState('view'); // 'view' | 'edit' | 'return'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Edit state (for first/selected line)
  const [editParty, setEditParty] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editMode, setEditMode] = useState('CASH');
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editLineId, setEditLineId] = useState('');

  // Return state
  const [returnLineId, setReturnLineId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState('');

  useEffect(() => {
    if (isOpen && invoice) {
      setMode('view');
      setError('');
      const firstLine = invoice.lines?.[0];
      setEditParty(invoice.party || '');
      setEditPhone(invoice.phone || '');
      setEditMode(invoice.mode || 'CASH');
      setEditLineId(firstLine?.id || '');
      setEditQty(firstLine ? String(firstLine.quantity) : '1');
      setEditPrice(firstLine ? String(firstLine.unit_price) : '0');
      setReturnLineId(firstLine?.id || '');
      setReturnQty('1');
      setReturnReason('');
    }
  }, [isOpen, invoice]);

  if (!isOpen || !invoice) return null;

  const currency = activeShop?.currency_symbol || '₹';
  const isSale = invoice.source_table === 'stock_transactions' && invoice.transaction_type === 'SALE';

  const handlePrint = () => {
    printAccountingVoucher({
      shop: activeShop || {},
      voucher: invoice,
      currency,
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await apiRequest(`/transactions/sale/${editLineId}`, {
        method: 'PUT',
        body: JSON.stringify({
          quantity: parseFloat(editQty),
          unit_price: parseFloat(editPrice),
          party_name: editParty,
          party_contact: editPhone,
          payment_method: editMode,
        }),
      });
      if (onUpdated) onUpdated();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update sale.');
    } finally {
      setLoading(false);
    }
  };

  const handleProcessReturn = async (e, printCreditNote = false) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await apiRequest(`/transactions/sale/${returnLineId}/return`, {
        method: 'POST',
        body: JSON.stringify({
          return_quantity: parseFloat(returnQty),
          reason: returnReason,
        }),
      });
      if (printCreditNote) {
        const line = invoice.lines.find((l) => l.id === returnLineId);
        const retAmt = (parseFloat(returnQty) || 0) * Number(line?.unit_price || 0);
        printDocument({
          shop: activeShop || {},
          docType: 'CREDIT NOTE / RETURN',
          title: `Credit Note ${invoice.ref}`,
          docNumber: `CR-${invoice.ref}`,
          date: new Date().toLocaleDateString(),
          party: { name: invoice.party, phone: invoice.phone },
          columns: [
            { key: 'name', label: 'Returned Item' },
            { key: 'qty', label: 'Returned Qty', align: 'right' },
            { key: 'rate', label: 'Rate', align: 'right' },
            { key: 'amount', label: 'Credit Amount', align: 'right' },
          ],
          rows: [
            {
              name: line?.item_name || 'Item',
              qty: returnQty,
              rate: `${currency}${Number(line?.unit_price || 0).toLocaleString()}`,
              amount: `${currency}${retAmt.toLocaleString()}`,
            },
          ],
          summary: [{ label: 'Total Credit', value: `${currency}${retAmt.toLocaleString()}`, bold: true }],
          footerNote: returnReason ? `Return Reason: ${returnReason}` : 'Goods returned and stock restored.',
        });
      }
      if (onUpdated) onUpdated();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to process return.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete ${invoice.ref} and restore all sold stock back to inventory?`)) return;
    setLoading(true);
    setError('');
    try {
      for (const l of invoice.lines || []) {
        await apiRequest(`/transactions/sale/${l.id}`, { method: 'DELETE' });
      }
      if (onUpdated) onUpdated();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to delete sale.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              {invoice.type_label || invoice.type} • <span className="font-mono">{invoice.ref}</span>
              {invoice.is_zero_draft && (
                <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                  Unvalued / Draft (₹0)
                </span>
              )}
            </h2>
            <p className="text-[11px] text-neutral-500">
              {invoice.created_at ? new Date(invoice.created_at).toLocaleString() : ''} • {invoice.party} ({invoice.mode})
            </p>
            <AuditBadge variant="inline" record={invoice} className="mt-1" />
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'view' && (
            <>
              <div className="border border-neutral-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                      <th className="py-2.5 px-4">Item</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(invoice.lines || []).map((l) => (
                      <tr key={l.id}>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-neutral-900">{l.item_name || l.item_id}</div>
                          {l.sku && <div className="text-[10px] text-neutral-400 font-mono">{l.sku}</div>}
                          {Number(l.returned_quantity || 0) > 0 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 text-[10px] bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              Returned: {l.returned_quantity}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">{l.quantity}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{currency}{Number(l.unit_price || 0).toLocaleString()}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-medium">{currency}{Number(l.total_amount || 0).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-1">
                <div className="flex justify-between text-neutral-600">
                  <span>Taxable Subtotal</span>
                  <span>{currency}{Number(invoice.subtotal || 0).toLocaleString()}</span>
                </div>
                {Number(invoice.gst_amount || 0) > 0 && invoice.supply_type === 'INTER' ? (
                  <div className="flex justify-between text-neutral-600">
                    <span>IGST ({invoice.gst_percent}%)</span>
                    <span>{currency}{Number(invoice.igst_amount || invoice.gst_amount).toLocaleString()}</span>
                  </div>
                ) : Number(invoice.gst_amount || 0) > 0 ? (
                  <>
                    <div className="flex justify-between text-neutral-600">
                      <span>CGST ({(Number(invoice.gst_percent || 0) / 2).toFixed(2)}%)</span>
                      <span>{currency}{Number(invoice.cgst_amount || invoice.gst_amount / 2).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-neutral-600">
                      <span>SGST ({(Number(invoice.gst_percent || 0) / 2).toFixed(2)}%)</span>
                      <span>{currency}{Number(invoice.sgst_amount || invoice.gst_amount / 2).toLocaleString()}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between text-sm font-semibold text-neutral-900 pt-1 border-t border-neutral-200">
                  <span>Grand Total</span>
                  <span>{currency}{Number(invoice.total || 0).toLocaleString()}</span>
                </div>
                {(Number(invoice.paid_amount || 0) > 0 || Number(invoice.balance_due || 0) > 0) && (
                  <div className="flex justify-between text-[11px] text-neutral-500 pt-1">
                    <span>Settled: {currency}{Number(invoice.paid_amount || 0).toLocaleString()}</span>
                    <span className={Number(invoice.balance_due || 0) > 0 ? 'font-semibold text-amber-700' : 'text-emerald-700'}>
                      Balance Due: {currency}{Number(invoice.balance_due || 0).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            </>
          )}

          {mode === 'edit' && (
            <form id="edit-sale-form" onSubmit={handleSaveEdit} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Line Item</label>
                <select
                  value={editLineId}
                  onChange={(e) => {
                    const l = invoice.lines.find((x) => x.id === e.target.value);
                    setEditLineId(e.target.value);
                    if (l) {
                      setEditQty(String(l.quantity));
                      setEditPrice(String(l.unit_price));
                    }
                  }}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  {(invoice.lines || []).map((l) => (
                    <option key={l.id} value={l.id}>{l.item_name || l.item_id}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Quantity</label>
                  <input type="number" min="1" required value={editQty} onChange={(e) => setEditQty(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Unit Price</label>
                  <input type="number" min="0" required value={editPrice} onChange={(e) => setEditPrice(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Party Name</label>
                  <input type="text" value={editParty} onChange={(e) => setEditParty(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone</label>
                  <input type="text" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
              </div>
            </form>
          )}

          {mode === 'return' && (
            <form id="return-sale-form" onSubmit={(e) => handleProcessReturn(e, false)} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Item to Return</label>
                <select
                  value={returnLineId}
                  onChange={(e) => setReturnLineId(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  {(invoice.lines || []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.item_name || l.item_id} (Sold: {l.quantity}, Returned: {l.returned_quantity || 0})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Return Quantity</label>
                <input type="number" min="1" required value={returnQty} onChange={(e) => setReturnQty(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Return Reason (Optional)</label>
                <input type="text" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="e.g. Size exchange" className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
            </form>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2">
          {mode === 'view' ? (
            <>
              <div className="flex items-center gap-2">
                {isSale && (
                  <>
                    {canUpdateVoucher && (
                      <button type="button" onClick={() => setMode('edit')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 cursor-pointer">
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                    {canUpdateVoucher && (
                      <button type="button" onClick={() => setMode('return')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 cursor-pointer">
                        <RotateCcw className="w-3.5 h-3.5" /> Return
                      </button>
                    )}
                    {canDeleteVoucher && (
                      <button type="button" onClick={handleDelete} disabled={loading} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </>
                )}
              </div>
              <button type="button" onClick={handlePrint} className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer">
                <Printer className="w-3.5 h-3.5" /> Print Invoice
              </button>
            </>
          ) : mode === 'edit' ? (
            <>
              <button type="button" onClick={() => setMode('view')} className="px-3 py-1.5 text-xs text-neutral-600 cursor-pointer">Back</button>
              <button type="submit" form="edit-sale-form" disabled={loading} className="inline-flex items-center gap-1 px-4 py-2 bg-amber-700 text-white text-xs font-medium rounded-xl cursor-pointer">
                <Check className="w-3.5 h-3.5" /> {loading ? 'Saving...' : 'Save Changes'}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setMode('view')} className="px-3 py-1.5 text-xs text-neutral-600 cursor-pointer">Back</button>
              <div className="flex items-center gap-2">
                <button type="submit" form="return-sale-form" disabled={loading} className="px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-xl cursor-pointer">
                  Confirm Return
                </button>
                <button type="button" onClick={(e) => handleProcessReturn(e, true)} disabled={loading} className="inline-flex items-center gap-1 px-4 py-2 bg-amber-700 text-white text-xs font-medium rounded-xl cursor-pointer">
                  <Printer className="w-3.5 h-3.5" /> Return &amp; Print Credit Note
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
