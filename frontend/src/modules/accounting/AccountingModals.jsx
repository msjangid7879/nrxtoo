import React, { useEffect, useState } from 'react';
import { X, AlertCircle, Check, Plus, Trash2, Printer, ArrowRightLeft } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { printAccountingVoucher } from '../../utils/printDocument.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const RecordPaymentModal = ({ isOpen, onClose, target, currency = '₹', onSaved }) => {
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && target) {
      const bal = Number(target.balance_due ?? target.balance ?? 0);
      setAmount(bal > 0 ? String(bal) : '');
      setPaymentMethod('UPI');
      setReferenceNo('');
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setNotes('');
      setError('');
    }
  }, [isOpen, target]);

  if (!isOpen || !target) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      setError('Enter a positive payment amount.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest('/accounting/payments', {
        method: 'POST',
        body: JSON.stringify({
          voucher_ref: target.ref || `LEDGER-${Date.now().toString().slice(-5)}`,
          voucher_kind: target.voucher_kind || 'SALE_INVOICE',
          party_type: target.party_type || 'CLIENT',
          party_key: target.party_key || '',
          party_name: target.party || target.party_name || 'Party',
          client_id: target.client_id || null,
          amount: amt,
          payment_method: paymentMethod,
          reference_no: referenceNo,
          payment_date: paymentDate,
          notes,
        }),
      });
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">Record Payment / Settlement</h3>
            <p className="text-[11px] text-neutral-500">
              {target.ref} • {target.party || target.party_name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Amount ({currency}) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Date</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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
              <label className="block font-medium text-neutral-700 mb-1">UTR / Reference No.</label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="TXN / Cheque Ref"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-neutral-700 mb-1">Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Part settlement / receipt remark"
              className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
            />
          </div>

          {target && <AuditBadge variant="footer" record={target} />}

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 hover:bg-neutral-100 rounded-xl cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Payment'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const CreditDebitNoteModal = ({ isOpen, onClose, clients = [], currency = '₹', onSaved }) => {
  const [noteType, setNoteType] = useState('CREDIT_NOTE');
  const [partyType, setPartyType] = useState('CLIENT');
  const [clientId, setClientId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [linkedRef, setLinkedRef] = useState('');
  const [hsnCode, setHsnCode] = useState('7113');
  const [taxableAmount, setTaxableAmount] = useState('');
  const [gstPercent, setGstPercent] = useState('3');
  const [supplyType, setSupplyType] = useState('INTRA');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setNoteType('CREDIT_NOTE');
      setPartyType('CLIENT');
      setClientId('');
      setPartyName('');
      setPartyGstin('');
      setLinkedRef('');
      setHsnCode('7113');
      setTaxableAmount('');
      setGstPercent('3');
      setSupplyType('INTRA');
      setReason('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const taxable = parseFloat(taxableAmount) || 0;
  const gstAmt = (taxable * (parseFloat(gstPercent) || 0)) / 100;
  const total = taxable + gstAmt;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!partyName && !clientId) {
      setError('Party name or Client selection is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest('/accounting/notes', {
        method: 'POST',
        body: JSON.stringify({
          note_type: noteType,
          party_type: partyType,
          client_id: clientId ? Number(clientId) : null,
          party_name: partyName,
          party_gstin: partyGstin,
          linked_voucher_ref: linkedRef,
          hsn_code: hsnCode,
          taxable_amount: taxable,
          gst_percent: parseFloat(gstPercent) || 0,
          supply_type: supplyType,
          reason,
        }),
      });
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create Credit/Debit Note.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">Create Credit / Debit Note</h3>
            <p className="text-[11px] text-neutral-500">GST-compliant rate difference, return, or weight adjustment</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Note Type</label>
              <select
                value={noteType}
                onChange={(e) => {
                  const v = e.target.value;
                  setNoteType(v);
                  setPartyType(v === 'CREDIT_NOTE' ? 'CLIENT' : 'VENDOR');
                }}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white"
              >
                <option value="CREDIT_NOTE">Credit Note (CN)</option>
                <option value="DEBIT_NOTE">Debit Note (DN)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Party Ledger Type</label>
              <select
                value={partyType}
                onChange={(e) => setPartyType(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white"
              >
                <option value="CLIENT">Client</option>
                <option value="VENDOR">Vendor</option>
                <option value="KARIGAR">Karigar</option>
              </select>
            </div>
          </div>

          {partyType === 'CLIENT' && clients.length > 0 && (
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Select Client (Optional)</label>
              <select
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  const found = clients.find((c) => String(c.id) === e.target.value);
                  if (found) setPartyName(found.full_name || found.client_code || '');
                }}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50"
              >
                <option value="">Manual entry below...</option>
                {clients.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.client_code ? `[${c.client_code}] ` : ''}{c.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Party Name *</label>
              <input
                type="text"
                required={!clientId}
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Customer / Vendor / Karigar"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Original Invoice / Bill Ref</label>
              <input
                type="text"
                value={linkedRef}
                onChange={(e) => setLinkedRef(e.target.value)}
                placeholder="e.g. INV-151725"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Taxable ({currency}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={taxableAmount}
                onChange={(e) => setTaxableAmount(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">GST %</label>
              <select value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="3">3%</option>
                <option value="1.5">1.5%</option>
                <option value="0.25">0.25%</option>
                <option value="5">5%</option>
                <option value="18">18%</option>
                <option value="0">0%</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">HSN / SAC</label>
              <MasterSelect
                moduleKey="accounting"
                masterType="hsn_code"
                value={hsnCode}
                onChange={(val, item) => {
                  setHsnCode(val);
                  if (item?.meta?.gst_rate !== undefined) {
                    setGstPercent(String(item.meta.gst_rate));
                  }
                }}
                placeholder="HSN / SAC..."
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Supply Split</label>
              <select value={supplyType} onChange={(e) => setSupplyType(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="INTRA">Intra-State (CGST + SGST)</option>
                <option value="INTER">Inter-State (IGST)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Party GSTIN</label>
              <input
                type="text"
                value={partyGstin}
                onChange={(e) => setPartyGstin(e.target.value)}
                placeholder="Optional GSTIN"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-neutral-700 mb-1">Reason / Particulars</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Gold weight variance credit / making rate discount"
              className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
            />
          </div>

          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 flex items-center justify-between font-semibold">
            <span>Note Value (incl. GST {currency}{gstAmt.toLocaleString('en-IN')})</span>
            <span className="font-mono text-neutral-900">{currency}{total.toLocaleString('en-IN')}</span>
          </div>

          <div className="pt-1 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 hover:bg-neutral-100 rounded-xl cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Issue Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const AddExpenseModal = ({ isOpen, onClose, currency = '₹', onSaved }) => {
  const [category, setCategory] = useState('Operational');
  const [title, setTitle] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [status, setStatus] = useState('paid');
  const [approvalStatus, setApprovalStatus] = useState('APPROVED');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setCategory('Operational');
      setTitle('');
      setVendorName('');
      setAmount('');
      setPeriod(new Date().toISOString().slice(0, 7));
      setExpenseDate(new Date().toISOString().slice(0, 10));
      setPaymentMethod('BANK_TRANSFER');
      setStatus('paid');
      setApprovalStatus('APPROVED');
      setNotes('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numAmt = parseFloat(amount);
    if (!title.trim() || isNaN(numAmt) || numAmt < 0) {
      setError('Enter a valid expense title and amount.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest('/accounting/expenses', {
        method: 'POST',
        body: JSON.stringify({
          expense_type: category,
          category,
          title: title.trim(),
          vendor_name: vendorName,
          amount: numAmt,
          period,
          expense_date: expenseDate,
          payment_method: paymentMethod,
          status,
          approval_status: approvalStatus,
          notes,
        }),
      });
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to add expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">Add Expense / Statutory Voucher</h3>
            <p className="text-[11px] text-neutral-500">Operational bills, showroom rent, hallmarking fees, or EPF/ESI/PT challans</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Expense Category</label>
              <MasterSelect
                moduleKey="accounting"
                masterType="expense_category"
                value={category}
                onChange={(val) => setCategory(val)}
                placeholder="Category..."
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Amount ({currency}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Voucher Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Monthly EPF Challan / Showroom Rent"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Payee / Vendor</label>
              <input
                type="text"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. EPFO / IGI Lab"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Period</label>
              <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Date</label>
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Mode</label>
              <MasterSelect
                moduleKey="accounting"
                masterType="payment_mode"
                value={paymentMethod}
                onChange={(val) => setPaymentMethod(val)}
                placeholder="Mode..."
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Paid Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-2 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="paid">Paid</option>
                <option value="pending">Pending / Due</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Approval Status</label>
              <select value={approvalStatus} onChange={(e) => setApprovalStatus(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="APPROVED">Approved</option>
                <option value="PENDING">Pending Approval</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Notes</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional ref" className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 hover:bg-neutral-100 rounded-xl cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const DeliveryChallanModal = ({ isOpen, onClose, items = [], clients = [], currency = '₹', onSaved }) => {
  const makeRow = () => ({
    item_id: items[0]?.id || '',
    quantity: '1',
    unit_price: items[0] ? String(items[0].selling_price || 0) : '0',
    gross_wt: items[0] ? String(items[0].gross_weight || '') : '',
    net_wt: items[0] ? String(items[0].net_weight || '') : '',
  });

  const [challanType, setChallanType] = useState('APPROVAL');
  const [partyType, setPartyType] = useState('CLIENT');
  const [clientId, setClientId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [ewayBillNo, setEwayBillNo] = useState('');
  const [ewayStatus, setEwayStatus] = useState('NOT_REQUIRED');
  const [vehicleRef, setVehicleRef] = useState('');
  const [rows, setRows] = useState(() => [makeRow()]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setChallanType('APPROVAL');
      setPartyType('CLIENT');
      setClientId('');
      setPartyName('');
      setPartyContact('');
      setPartyGstin('');
      setEwayBillNo('');
      setEwayStatus('NOT_REQUIRED');
      setVehicleRef('');
      setRows([makeRow()]);
      setNotes('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const updateRow = (idx, patch) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (patch.item_id) {
          const found = items.find((x) => x.id === patch.item_id);
          if (found) {
            next.unit_price = String(found.selling_price || 0);
            next.gross_wt = String(found.gross_weight || '');
            next.net_wt = String(found.net_weight || '');
          }
        }
        return next;
      })
    );
  };

  const declaredTotal = rows.reduce((s, r) => s + (parseFloat(r.quantity) || 0) * (parseFloat(r.unit_price) || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!partyName && !clientId) {
      setError('Party / Consignee name is required.');
      return;
    }
    if (rows.some((r) => !r.item_id)) {
      setError('Select an inventory item for each challan row.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest('/accounting/challans', {
        method: 'POST',
        body: JSON.stringify({
          challan_type: challanType,
          party_type: partyType,
          client_id: clientId ? Number(clientId) : null,
          party_name: partyName,
          party_contact: partyContact,
          party_gstin: partyGstin,
          eway_bill_no: ewayBillNo,
          eway_status: ewayBillNo && ewayStatus === 'NOT_REQUIRED' ? 'GENERATED' : ewayStatus,
          vehicle_dispatch_ref: vehicleRef,
          items: rows.map((r) => ({
            item_id: r.item_id,
            quantity: parseFloat(r.quantity) || 1,
            unit_price: parseFloat(r.unit_price) || 0,
            gross_wt: parseFloat(r.gross_wt) || 0,
            net_wt: parseFloat(r.net_wt) || 0,
          })),
          notes,
        }),
      });
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create delivery challan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">New Delivery Challan &amp; E-Way Dispatch</h3>
            <p className="text-[11px] text-neutral-500">Approval memo (Jangad), job-work dispatch, or exhibition transit — convertible to Tax Invoice later</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Challan Type</label>
              <MasterSelect
                moduleKey="accounting"
                masterType="challan_type"
                value={challanType}
                onChange={(val) => setChallanType(val)}
                placeholder="Challan type..."
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Consignee Category</label>
              <select value={partyType} onChange={(e) => setPartyType(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="CLIENT">Client</option>
                <option value="KARIGAR">Karigar</option>
                <option value="VENDOR">Vendor / Partner</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Vehicle / Dispatch Ref</label>
              <input
                type="text"
                value={vehicleRef}
                onChange={(e) => setVehicleRef(e.target.value)}
                placeholder="e.g. RJ14-XX-1234 / Hand Carry"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
          </div>

          {partyType === 'CLIENT' && clients.length > 0 && (
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Select Client (Optional)</label>
              <select
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  const found = clients.find((c) => String(c.id) === e.target.value);
                  if (found) {
                    setPartyName(found.full_name || found.client_code || '');
                    setPartyContact(found.phone || '');
                  }
                }}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50"
              >
                <option value="">Manual entry below...</option>
                {clients.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.client_code ? `[${c.client_code}] ` : ''}{c.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Party / Consignee Name *</label>
              <input type="text" required={!clientId} value={partyName} onChange={(e) => setPartyName(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">E-Way Bill No.</label>
              <input type="text" value={ewayBillNo} onChange={(e) => setEwayBillNo(e.target.value)} placeholder="12-digit E-Way No" className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">E-Way Status</label>
              <select value={ewayStatus} onChange={(e) => setEwayStatus(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="NOT_REQUIRED">Not Required</option>
                <option value="PENDING">Pending Generation</option>
                <option value="GENERATED">Generated / Active</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-700">Challan Items</span>
              <button
                type="button"
                onClick={() => setRows((p) => [...p, makeRow()])}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 rounded-lg font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>
            {rows.map((r, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-neutral-50 border border-neutral-200 rounded-xl p-2">
                <div className="col-span-12 sm:col-span-6">
                  <select value={r.item_id} onChange={(e) => updateRow(idx, { item_id: e.target.value })} className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg">
                    <option value="">Select item...</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.sku}) — Stock: {it.current_stock}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <input type="number" min="0.01" step="0.01" value={r.quantity} onChange={(e) => updateRow(idx, { quantity: e.target.value })} placeholder="Qty" className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg" />
                </div>
                <div className="col-span-6 sm:col-span-3">
                  <input type="number" min="0" value={r.unit_price} onChange={(e) => updateRow(idx, { unit_price: e.target.value })} placeholder="Declared Rate" className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div className="col-span-2 sm:col-span-1 flex justify-end">
                  <button type="button" onClick={() => rows.length > 1 && setRows((p) => p.filter((_, i) => i !== idx))} disabled={rows.length <= 1} className="p-1 text-neutral-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Party GSTIN (Optional)</label>
              <input type="text" value={partyGstin} onChange={(e) => setPartyGstin(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono uppercase" />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Dispatch Notes</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Return expected in 3 days" className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
            </div>
          </div>

          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 flex items-center justify-between font-semibold">
            <span>Declared Transit Value (Pre-Tax)</span>
            <span className="font-mono">{currency}{declaredTotal.toLocaleString('en-IN')}</span>
          </div>

          <div className="pt-1 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 hover:bg-neutral-100 rounded-xl cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50">
              {saving ? 'Issuing...' : 'Issue Challan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ConvertChallanModal = ({ isOpen, onClose, challan, activeShop, currency = '₹', onConverted }) => {
  const [invoiceNo, setInvoiceNo] = useState('');
  const [gstPercent, setGstPercent] = useState('3');
  const [supplyType, setSupplyType] = useState('INTRA');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [settlement, setSettlement] = useState('UNPAID');
  const [paidNow, setPaidNow] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && challan) {
      setInvoiceNo(`INV-${Date.now().toString().slice(-6)}`);
      setGstPercent(String(challan.gst_percent ?? 3));
      setSupplyType(challan.supply_type || 'INTRA');
      setPaymentMode('UPI');
      setSettlement('UNPAID');
      setPaidNow('0');
      setError('');
    }
  }, [isOpen, challan]);

  if (!isOpen || !challan) return null;

  const sub = Number(challan.subtotal || 0);
  const gst = (sub * (parseFloat(gstPercent) || 0)) / 100;
  const grandTotal = sub + gst;

  const handleConvert = async (shouldPrint = false) => {
    const resolvedPaid =
      settlement === 'FULL'
        ? grandTotal
        : settlement === 'UNPAID'
        ? 0
        : Math.max(0, Math.min(grandTotal, parseFloat(paidNow) || 0));

    setSaving(true);
    setError('');
    try {
      const res = await apiRequest(`/accounting/challans/${challan.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          invoice_no: invoiceNo,
          gst_percent: parseFloat(gstPercent) || 0,
          supply_type: supplyType,
          payment_method: settlement === 'UNPAID' ? 'CREDIT' : paymentMode,
          paid_amount: resolvedPaid,
        }),
      });
      if (shouldPrint && res.success) {
        const items = Array.isArray(challan.items_json) ? challan.items_json : [];
        printAccountingVoucher({
          shop: activeShop || {},
          currency,
          voucher: {
            ref: res.invoice_no || invoiceNo,
            voucher_kind: 'SALE_INVOICE',
            type_label: 'Sale Invoice',
            party: challan.party_name,
            client_code: challan.client_code || '',
            phone: challan.party_contact || '',
            party_gstin: challan.party_gstin || '',
            mode: settlement === 'UNPAID' ? 'CREDIT' : paymentMode,
            payment_status: resolvedPaid >= grandTotal - 0.01 ? 'PAID' : resolvedPaid > 0 ? 'PARTIAL' : 'UNPAID',
            supply_type: supplyType,
            gst_percent: parseFloat(gstPercent) || 0,
            subtotal: sub,
            gst_amount: gst,
            cgst_amount: supplyType === 'INTRA' ? gst / 2 : 0,
            sgst_amount: supplyType === 'INTRA' ? gst / 2 : 0,
            igst_amount: supplyType === 'INTER' ? gst : 0,
            total: grandTotal,
            paid_amount: resolvedPaid,
            balance_due: Math.max(0, grandTotal - resolvedPaid),
            created_at: new Date().toISOString(),
            lines: items.map((it) => ({
              item_name: it.item_name,
              sku: it.sku,
              hsn_code: it.hsn_code || '7113',
              quantity: it.qty,
              unit_price: it.unit_price,
              taxable_amount: it.amount,
            })),
            notes: `Converted from Delivery Challan ${challan.challan_no}`,
          },
        });
      }
      if (onConverted) onConverted();
      onClose();
    } catch (err) {
      setError(err.message || 'Conversion failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Convert Challan to Tax Invoice</h3>
              <p className="text-[11px] text-neutral-500">
                {challan.challan_no} • {challan.party_name} (Deducts inventory atomically)
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Tax Invoice No.</label>
              <input type="text" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">GST %</label>
              <select value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="3">3% (Jewellery)</option>
                <option value="1.5">1.5% (Diamonds)</option>
                <option value="0.25">0.25%</option>
                <option value="0">0%</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Supply Type</label>
              <select value={supplyType} onChange={(e) => setSupplyType(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="INTRA">CGST + SGST (Intra)</option>
                <option value="INTER">IGST (Inter)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Settlement</label>
              <select value={settlement} onChange={(e) => setSettlement(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="UNPAID">Credit / Unpaid</option>
                <option value="PARTIAL">Partial Payment</option>
                <option value="FULL">Paid in Full</option>
              </select>
            </div>
          </div>

          {settlement !== 'UNPAID' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Payment Mode</label>
                <MasterSelect
                  moduleKey="accounting"
                  masterType="payment_mode"
                  value={paymentMode}
                  onChange={(val) => setPaymentMode(val)}
                  placeholder="Mode..."
                />
              </div>
              {settlement === 'PARTIAL' && (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Paid Now ({currency})</label>
                  <input type="number" step="0.01" min="0" value={paidNow} onChange={(e) => setPaidNow(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
              )}
            </div>
          )}

          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 space-y-1">
            <div className="flex justify-between text-neutral-600">
              <span>Taxable Subtotal</span>
              <span className="font-mono">{currency}{sub.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>GST ({gstPercent}%)</span>
              <span className="font-mono">{currency}{gst.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between font-semibold text-neutral-900 pt-1 border-t border-neutral-200">
              <span>Invoice Total</span>
              <span className="font-mono">{currency}{grandTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          {challan && <AuditBadge variant="footer" record={challan} />}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-3.5 py-2 text-neutral-600 hover:bg-neutral-100 rounded-xl cursor-pointer">
              Cancel
            </button>
            <button type="button" disabled={saving} onClick={() => handleConvert(false)} className="px-3.5 py-2 bg-neutral-900 text-white rounded-xl font-medium cursor-pointer disabled:opacity-50">
              Convert
            </button>
            <button type="button" disabled={saving} onClick={() => handleConvert(true)} className="inline-flex items-center gap-1 px-4 py-2 bg-amber-700 text-white rounded-xl font-medium cursor-pointer disabled:opacity-50">
              <Printer className="w-3.5 h-3.5" /> Convert &amp; Print
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
