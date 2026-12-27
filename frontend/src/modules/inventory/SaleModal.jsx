import React, { useState, useEffect } from 'react';
import { X, ArrowUpRight, AlertCircle, Check, Plus, Trash2, Printer } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { printAccountingVoucher } from '../../utils/printDocument.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';

export const SaleModal = ({
  isOpen,
  onClose,
  onSuccess,
  items = [],
  preselectedItem,
}) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';

  const sellableItems = items.filter((it) => Number(it.current_stock || 0) > 0);
  const makeDefaultRow = (item) => {
    const pick = item && Number(item.current_stock || 0) > 0 ? item : sellableItems[0] || items[0] || null;
    return {
      item_id: pick?.id || '',
      quantity: '1',
      unit_price: pick ? String(pick.selling_price || 0) : '0',
    };
  };

  const [rows, setRows] = useState(() => [makeDefaultRow(preselectedItem)]);
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [invoiceNo, setInvoiceNo] = useState(`INV-${Date.now().toString().slice(-6)}`);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [supplyType, setSupplyType] = useState('INTRA');
  const [settlementMode, setSettlementMode] = useState('FULL');
  const [paidNow, setPaidNow] = useState('');
  const [gstPercent, setGstPercent] = useState('3');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setRows([makeDefaultRow(preselectedItem)]);
      setInvoiceNo(`INV-${Date.now().toString().slice(-6)}`);
      setSelectedClientId('');
      setPartyGstin('');
      setSupplyType('INTRA');
      setSettlementMode('FULL');
      setPaidNow('');
      setErrorMsg(null);
      apiRequest('/shops/current/storefront-customers')
        .then((res) => {
          if (res.success && Array.isArray(res.customers)) setClients(res.customers);
        })
        .catch(() => {});
    }
  }, [isOpen, preselectedItem]);

  if (!isOpen) return null;

  const updateRow = (idx, patch) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (patch.item_id) {
          const found = items.find((it) => it.id === patch.item_id);
          if (found) next.unit_price = String(found.selling_price || 0);
        }
        return next;
      })
    );
  };

  const addRow = () => {
    setRows((prev) => [...prev, makeDefaultRow(null)]);
  };

  const removeRow = (idx) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const subtotal = rows.reduce(
    (sum, r) => sum + (parseFloat(r.quantity) || 0) * (parseFloat(r.unit_price) || 0),
    0
  );
  const gstRate = parseFloat(gstPercent) || 0;
  const gstAmount = (subtotal * gstRate) / 100;
  const grandTotal = subtotal + gstAmount;

  const submitSale = async (shouldPrint = false) => {
    setErrorMsg(null);
    for (const r of rows) {
      if (!r.item_id) {
        setErrorMsg('Please select an item for every row.');
        return;
      }
      const qty = parseFloat(r.quantity) || 0;
      if (qty <= 0) {
        setErrorMsg('Quantity must be greater than zero.');
        return;
      }
      const itemObj = items.find((it) => it.id === r.item_id);
      const avail = itemObj ? parseFloat(String(itemObj.current_stock)) : 0;
      if (qty > avail) {
        setErrorMsg(`Insufficient stock for ${itemObj?.name || 'item'} (Available: ${avail}).`);
        return;
      }
    }

    const resolvedPaid =
      settlementMode === 'FULL'
        ? grandTotal
        : settlementMode === 'UNPAID'
        ? 0
        : Math.max(0, Math.min(grandTotal, parseFloat(paidNow) || 0));

    setLoading(true);
    try {
      const res = await apiRequest('/transactions/sale', {
        method: 'POST',
        body: JSON.stringify({
          items: rows.map((r) => ({
            item_id: r.item_id,
            quantity: parseFloat(r.quantity),
            unit_price: parseFloat(r.unit_price),
          })),
          party_name: partyName || 'Walk-in Customer',
          party_contact: partyContact,
          party_gstin: partyGstin,
          client_id: selectedClientId ? Number(selectedClientId) : null,
          invoice_no: invoiceNo,
          payment_method: settlementMode === 'UNPAID' ? 'CREDIT' : paymentMethod,
          gst_percent: gstRate,
          supply_type: supplyType,
          paid_amount: resolvedPaid,
          notes,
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
            type_label: 'Sale Invoice',
            party: partyName || 'Walk-in Customer',
            phone: partyContact,
            party_gstin: partyGstin,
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
            is_zero_draft: grandTotal <= 0,
            created_at: new Date().toISOString(),
            lines: rows.map((r) => {
              const it = items.find((x) => x.id === r.item_id);
              const q = parseFloat(r.quantity) || 0;
              const p = parseFloat(r.unit_price) || 0;
              return {
                item_name: it?.name || 'Item',
                sku: it?.sku || '',
                hsn_code: it?.hsn_code || '7113',
                quantity: q,
                unit_price: p,
                taxable_amount: q * p,
              };
            }),
            notes,
          },
        });
      }

      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to record sale.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">Record Sale &amp; Generate Invoice</h2>
              <p className="text-[11px] text-neutral-500">Multi-item billing with automatic stock deduction</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-700">Invoice Line Items</span>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-lg font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Item
              </button>
            </div>

            <div className="space-y-2">
              {rows.map((row, idx) => {
                const it = items.find((x) => x.id === row.item_id);
                const avail = it ? parseFloat(String(it.current_stock)) : 0;
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-neutral-50 border border-neutral-200 rounded-xl p-2.5">
                    <div className="col-span-12 sm:col-span-5">
                      <select
                        value={row.item_id}
                        onChange={(e) => updateRow(idx, { item_id: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                      >
                        {items.map((item) => {
                          const availQty = Number(item.current_stock || 0);
                          const isReserved = item.status === 'ON_APPROVAL' || Number(item.approval_reserved_qty || 0) > 0;
                          return (
                            <option key={item.id} value={item.id} disabled={availQty <= 0}>
                              {item.name} ({item.sku}) — {availQty <= 0 && isReserved ? 'ON APPROVAL (Reserved)' : `Stock: ${item.current_stock}`}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="number"
                        min="1"
                        max={avail || undefined}
                        value={row.quantity}
                        onChange={(e) => updateRow(idx, { quantity: e.target.value })}
                        placeholder="Qty"
                        className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div className="col-span-6 sm:col-span-4">
                      <input
                        type="number"
                        min="0"
                        value={row.unit_price}
                        onChange={(e) => updateRow(idx, { unit_price: e.target.value })}
                        placeholder="Unit Price"
                        className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        disabled={rows.length <= 1}
                        className="p-1.5 text-neutral-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Customer & Invoice Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {clients.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block font-medium text-neutral-700 mb-1">Select Existing Client (Optional — Links Purchase to Client Portal)</label>
                <select
                  value={selectedClientId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setSelectedClientId(cid);
                    const found = clients.find((c) => String(c.id) === cid);
                    if (found) {
                      setPartyName(found.full_name || '');
                      setPartyContact(found.phone || '');
                    }
                  }}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50"
                >
                  <option value="">Walk-in / Enter Customer Details Manually Below...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.client_code ? `[${c.client_code}] ` : ''}{c.full_name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Customer / Party Name</label>
              <input
                type="text"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Walk-in Customer"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Phone / Contact</label>
              <input
                type="text"
                value={partyContact}
                onChange={(e) => setPartyContact(e.target.value)}
                placeholder="+91 ..."
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Invoice Number</label>
              <input
                type="text"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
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
                <label className="block font-medium text-neutral-700 mb-1">GST %</label>
                <select
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="3">3% (Jewellery)</option>
                  <option value="1.5">1.5% (Diamonds)</option>
                  <option value="0.25">0.25% (Rough Stones)</option>
                  <option value="18">18% (Tools/Other)</option>
                  <option value="0">0% (No GST)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Tax Supply Split</label>
              <select
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value)}
                className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
              >
                <option value="INTRA">Intra-State (CGST + SGST)</option>
                <option value="INTER">Inter-State (IGST)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Payment Status</label>
                <select
                  value={settlementMode}
                  onChange={(e) => setSettlementMode(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="FULL">Paid in Full</option>
                  <option value="PARTIAL">Partial Payment</option>
                  <option value="UNPAID">Unpaid / Credit</option>
                </select>
              </div>
              {settlementMode === 'PARTIAL' ? (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Paid Now ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    max={grandTotal}
                    value={paidNow}
                    onChange={(e) => setPaidNow(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Party GSTIN (B2B)</label>
                  <input
                    type="text"
                    value={partyGstin}
                    onChange={(e) => setPartyGstin(e.target.value)}
                    placeholder="Optional 15-char GSTIN"
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg font-mono uppercase"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Summary */}
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-1.5">
            <div className="flex justify-between text-neutral-600">
              <span>Taxable Subtotal</span>
              <span>{currency}{subtotal.toLocaleString()}</span>
            </div>
            {gstRate > 0 && supplyType === 'INTRA' && (
              <>
                <div className="flex justify-between text-neutral-600">
                  <span>CGST ({(gstRate / 2).toFixed(2)}%)</span>
                  <span>{currency}{(gstAmount / 2).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>SGST ({(gstRate / 2).toFixed(2)}%)</span>
                  <span>{currency}{(gstAmount / 2).toLocaleString()}</span>
                </div>
              </>
            )}
            {gstRate > 0 && supplyType === 'INTER' && (
              <div className="flex justify-between text-neutral-600">
                <span>IGST ({gstRate}%)</span>
                <span>{currency}{gstAmount.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-neutral-900 pt-1.5 border-t border-neutral-200">
              <span>Grand Total</span>
              <span>{currency}{grandTotal.toLocaleString()}</span>
            </div>
            {grandTotal <= 0 && (
              <p className="text-[11px] font-medium text-amber-700">
                Warning: ₹0 vouchers will be flagged as Unvalued / Draft in Accounting.
              </p>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-neutral-200 bg-neutral-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-100 rounded-xl cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => submitSale(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save Sale</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => submitSale(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Save &amp; Print Invoice</span>
          </button>
        </div>
      </div>
    </div>
  );
};
