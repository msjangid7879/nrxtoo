import React, { useEffect, useMemo, useState } from 'react';
import { X, Check, RotateCcw, AlertCircle, Printer, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { printAccountingVoucher } from '../../utils/printDocument.js';

const toDateInput = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

export const SaleActionModal = ({
  isOpen,
  mode = 'edit',
  txn = null,
  onClose,
  onSuccess,
}) => {
  const { activeShop } = useAuth();
  const { canRevealClientNames, canPrint } = useModulePermissions('inventory');
  const currency = activeShop?.currency_symbol || '₹';

  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [gstPercent, setGstPercent] = useState('3');
  const [supplyType, setSupplyType] = useState('INTRA');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paidAmount, setPaidAmount] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [transactionDate, setTransactionDate] = useState('');
  const [notes, setNotes] = useState('');

  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState('');
  const [returnResult, setReturnResult] = useState(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const soldQty = Number(txn?.quantity || 0);
  const alreadyReturned = Number(txn?.returned_quantity || 0);
  const maxReturnable = Math.max(0, Math.round((soldQty - alreadyReturned + Number.EPSILON) * 1000) / 1000);
  const isMaskedClient = Boolean(txn?.client_id) && !canRevealClientNames;

  useEffect(() => {
    if (!isOpen || !txn) return;
    setErrorMsg('');
    setReturnResult(null);
    setQuantity(String(txn.quantity ?? 1));
    setUnitPrice(String(txn.unit_price ?? 0));
    setGstPercent(String(txn.gst_percent ?? 0));
    setSupplyType(String(txn.supply_type || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA');
    setPaymentMethod(txn.payment_method || 'CASH');
    setPaidAmount(txn.paid_amount !== null && txn.paid_amount !== undefined ? String(txn.paid_amount) : '');
    setPartyGstin(txn.party_gstin || '');
    setPartyName(txn.party_name || '');
    setPartyContact(txn.party_contact || '');
    setTransactionDate(toDateInput(txn.transaction_date || txn.created_at));
    setNotes(txn.notes || '');

    const rem = Math.max(0, Math.round((Number(txn.quantity || 0) - Number(txn.returned_quantity || 0) + Number.EPSILON) * 1000) / 1000);
    setReturnQty(rem > 0 ? String(Math.min(1, rem)) : '0');
    setReturnReason('');
  }, [isOpen, txn, mode]);

  const editPreview = useMemo(() => {
    const q = parseFloat(quantity) || 0;
    const p = parseFloat(unitPrice) || 0;
    const g = parseFloat(gstPercent) || 0;
    const sub = q * p;
    const gstAmt = (sub * g) / 100;
    return {
      subtotal: sub,
      gstAmt,
      total: sub + gstAmt,
      gstRate: g,
    };
  }, [quantity, unitPrice, gstPercent]);

  const returnPreview = useMemo(() => {
    const rq = parseFloat(returnQty) || 0;
    const p = Number(txn?.unit_price || 0);
    const g = Number(txn?.gst_percent || 0);
    const sub = rq * p;
    const gstAmt = (sub * g) / 100;
    return {
      subtotal: sub,
      gstAmt,
      total: sub + gstAmt,
      gstRate: g,
    };
  }, [returnQty, txn]);

  if (!isOpen || !txn) return null;

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const numQty = parseFloat(quantity);
    const numPrice = parseFloat(unitPrice);
    if (Number.isNaN(numQty) || numQty <= 0) {
      setErrorMsg('Quantity must be greater than 0.');
      return;
    }
    if (numQty < alreadyReturned) {
      setErrorMsg(`Quantity (${numQty}) cannot be less than already returned quantity (${alreadyReturned}).`);
      return;
    }
    if (Number.isNaN(numPrice) || numPrice < 0) {
      setErrorMsg('Unit price cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        quantity: numQty,
        unit_price: numPrice,
        gst_percent: parseFloat(gstPercent) || 0,
        supply_type: supplyType,
        payment_method: paymentMethod,
        party_gstin: partyGstin.trim(),
        paid_amount: paidAmount === '' ? null : Math.max(0, Number(paidAmount)),
        notes,
        transaction_date: transactionDate || undefined,
      };
      if (!isMaskedClient) {
        payload.party_name = partyName;
        payload.party_contact = partyContact;
      }
      const res = await apiRequest(`/transactions/sale/${encodeURIComponent(txn.id)}`, {
        method: 'PUT',
        body: payload,
      });
      if (res.success) {
        onSuccess?.(res);
        onClose();
      } else {
        setErrorMsg(res.message || 'Failed to update sale invoice.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update sale invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleProcessReturn = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const rq = parseFloat(returnQty);
    if (Number.isNaN(rq) || rq <= 0 || rq > maxReturnable) {
      setErrorMsg(`Return quantity must be greater than 0 and at most ${maxReturnable}.`);
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest(`/transactions/sale/${encodeURIComponent(txn.id)}/return`, {
        method: 'POST',
        body: {
          return_quantity: rq,
          reason: returnReason.trim(),
        },
      });
      if (res.success) {
        setReturnResult(res);
        onSuccess?.(res);
      } else {
        setErrorMsg(res.message || 'Failed to record sale return.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to record sale return.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintReturnVoucher = () => {
    const note = returnResult?.return_voucher;
    if (!note) return;
    const rate = Number(note.gst_percent || 0);
    const sub = Number(note.taxable_amount || 0);
    const tot = Number(note.total_amount || 0);
    const gstAmt = Math.max(0, tot - sub);
    const isInter = String(note.supply_type || 'INTRA').toUpperCase() === 'INTER';
    printAccountingVoucher({
      shop: activeShop || {},
      currency,
      includeAudit: true,
      voucher: {
        ref: note.note_no,
        voucher_kind: 'CREDIT_NOTE',
        type_label: 'Sale Return Credit Note',
        created_at: note.issue_date || note.created_at,
        party: note.party_name || txn.party_name || 'Walk-in Customer',
        client_code: note.client_code || txn.client_code || '',
        phone: note.party_contact || '',
        party_gstin: note.party_gstin || '',
        mode: `Return Ref: ${note.linked_voucher_ref || txn.invoice_no || txn.id}`,
        payment_status: note.status || 'ISSUED',
        gst_percent: rate,
        supply_type: note.supply_type || 'INTRA',
        subtotal: sub,
        gst_amount: gstAmt,
        cgst_amount: isInter ? 0 : gstAmt / 2,
        sgst_amount: isInter ? 0 : gstAmt / 2,
        igst_amount: isInter ? gstAmt : 0,
        total: tot,
        paid_amount: tot,
        balance_due: 0,
        notes: note.reason || '',
        created_by_name: note.created_by_name,
        created_at_audit: note.created_at,
        lines: [
          {
            item_name: `${txn.item_name || 'Item'} (Sale Return)`,
            hsn_code: note.hsn_code || txn.hsn_code || '7113',
            quantity: returnQty,
            unit_price: txn.unit_price || 0,
            taxable_amount: sub,
          },
        ],
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              {mode === 'return' ? 'Process Sale Return' : 'Edit / Update Sale Invoice'}
            </h2>
            <p className="text-xs text-neutral-500 font-mono mt-0.5">
              {txn.invoice_no || txn.id} • {txn.item_name} {txn.item_sku ? `(${txn.item_sku})` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'edit' ? (
          <form onSubmit={handleSaveEdit} className="p-6 space-y-4 text-xs">
            <AuditBadge variant="detail" record={txn} />

            {alreadyReturned > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                Note: <strong>{alreadyReturned}</strong> unit(s) already returned on this invoice. Updated quantity must be at least {alreadyReturned}.
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Quantity *</label>
                <input
                  type="number"
                  step="any"
                  min={Math.max(0.01, alreadyReturned)}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Unit Rate ({currency}) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">GST %</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max="100"
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Payment Mode</label>
                <MasterSelect
                  moduleKey="accounting"
                  masterType="payment_mode"
                  value={paymentMethod}
                  onChange={(val) => setPaymentMethod(val)}
                  placeholder="Payment mode..."
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Tax Supply Split</label>
                <select
                  value={supplyType}
                  onChange={(e) => setSupplyType(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="INTRA">Intra-State (CGST+SGST)</option>
                  <option value="INTER">Inter-State (IGST)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Sale Date</label>
                <input
                  type="date"
                  value={transactionDate}
                  onChange={(e) => setTransactionDate(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Paid Amount ({currency})</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  placeholder="Leave blank for mode default"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Party GSTIN (Optional)</label>
                <input
                  type="text"
                  value={partyGstin}
                  onChange={(e) => setPartyGstin(e.target.value.toUpperCase())}
                  placeholder="15-char GSTIN"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono uppercase"
                />
              </div>
            </div>

            {!isMaskedClient ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={partyContact}
                    onChange={(e) => setPartyContact(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-600">
                Protected client profile (<span className="font-mono font-semibold">{txn.client_code || txn.party_name}</span>) — personal identity masked for your role.
              </div>
            )}

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Update invoice notes..."
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 space-y-1">
              <div className="flex justify-between text-neutral-600">
                <span>Taxable Amount</span>
                <span className="font-mono">{currency}{editPreview.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>GST ({editPreview.gstRate}%)</span>
                <span className="font-mono">{currency}{editPreview.gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between font-semibold text-neutral-900 pt-1 border-t border-neutral-200">
                <span>Updated Total</span>
                <span className="font-mono">{currency}{editPreview.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'Updating...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        ) : returnResult ? (
          <div className="p-6 space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Sale Return Processed &amp; Stock Restored</span>
              </div>
              <p>
                Linked Return Voucher:{' '}
                <strong className="font-mono">{returnResult.return_voucher?.note_no || 'Recorded'}</strong>
              </p>
              <p className="text-emerald-800">
                Credit Value: <strong className="font-mono">{currency}{Number(returnResult.return_voucher?.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </p>
            </div>

            <div className="flex justify-end gap-2">
              {canPrint('SALES') && returnResult.return_voucher && (
                <button
                  type="button"
                  onClick={handlePrintReturnVoucher}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Return Voucher</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleProcessReturn} className="p-6 space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2.5 bg-neutral-50 border border-neutral-200 rounded-xl p-3.5">
              <div>
                <span className="text-[11px] text-neutral-500 block">Sold Qty</span>
                <span className="font-mono font-semibold text-neutral-900">{soldQty}</span>
              </div>
              <div>
                <span className="text-[11px] text-neutral-500 block">Already Returned</span>
                <span className="font-mono font-semibold text-amber-800">{alreadyReturned}</span>
              </div>
              <div>
                <span className="text-[11px] text-neutral-500 block">Returnable Balance</span>
                <span className="font-mono font-semibold text-emerald-700">{maxReturnable}</span>
              </div>
            </div>

            {maxReturnable <= 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                All sold units on this invoice have already been returned.
              </div>
            ) : (
              <>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Return Quantity (Max {maxReturnable}) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.001"
                    max={maxReturnable}
                    required
                    value={returnQty}
                    onChange={(e) => setReturnQty(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Return Reason / Remarks</label>
                  <textarea
                    rows={2}
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder="e.g., Size exchange, customer return, shade mismatch..."
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                </div>
                <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 space-y-1">
                  <div className="flex justify-between text-neutral-600">
                    <span>Taxable Return Value</span>
                    <span className="font-mono">{currency}{returnPreview.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>GST Reversal ({returnPreview.gstRate}%)</span>
                    <span className="font-mono">{currency}{returnPreview.gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-neutral-900 pt-1 border-t border-neutral-200">
                    <span>Linked Return Voucher Value (SR)</span>
                    <span className="font-mono">{currency}{returnPreview.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                Cancel
              </button>
              {maxReturnable > 0 && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{saving ? 'Processing...' : 'Confirm Sale Return'}</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
