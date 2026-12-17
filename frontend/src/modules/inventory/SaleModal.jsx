import React, { useState, useEffect } from 'react';
import { X, ArrowUpRight, AlertCircle, Check, Plus, Trash2, Printer } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { printDocument } from '../../utils/printDocument.js';

export const SaleModal = ({
  isOpen,
  onClose,
  onSuccess,
  items = [],
  preselectedItem,
}) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';

  const makeDefaultRow = (item) => ({
    item_id: item?.id || (items[0]?.id || ''),
    quantity: '1',
    unit_price: item ? String(item.selling_price || 0) : String(items[0]?.selling_price || 0),
  });

  const [rows, setRows] = useState(() => [makeDefaultRow(preselectedItem)]);
  const [partyName, setPartyName] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [invoiceNo, setInvoiceNo] = useState(`INV-${Date.now().toString().slice(-6)}`);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [gstPercent, setGstPercent] = useState('3');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setRows([makeDefaultRow(preselectedItem)]);
      setInvoiceNo(`INV-${Date.now().toString().slice(-6)}`);
      setErrorMsg(null);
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
          invoice_no: invoiceNo,
          payment_method: paymentMethod,
          gst_percent: gstRate,
          notes,
        }),
      });

      if (shouldPrint) {
        printDocument({
          shop: activeShop || {},
          docType: gstRate > 0 ? 'TAX INVOICE' : 'SALE INVOICE',
          title: `Invoice ${invoiceNo}`,
          docNumber: res.invoice_no || invoiceNo,
          date: new Date().toLocaleDateString(),
          party: {
            name: partyName || 'Walk-in Customer',
            phone: partyContact,
            paymentMode: paymentMethod,
          },
          columns: [
            { key: 'name', label: 'Item / Description' },
            { key: 'sku', label: 'SKU' },
            { key: 'qty', label: 'Qty', align: 'right' },
            { key: 'rate', label: 'Rate', align: 'right' },
            { key: 'amount', label: 'Amount', align: 'right' },
          ],
          rows: rows.map((r) => {
            const it = items.find((x) => x.id === r.item_id);
            const q = parseFloat(r.quantity) || 0;
            const p = parseFloat(r.unit_price) || 0;
            return {
              name: it?.name || 'Item',
              sku: it?.sku || '',
              qty: q,
              rate: `${currency}${p.toLocaleString()}`,
              amount: `${currency}${(q * p).toLocaleString()}`,
            };
          }),
          summary: [
            { label: 'Subtotal', value: `${currency}${subtotal.toLocaleString()}` },
            ...(gstRate > 0
              ? [{ label: `GST (${gstRate}%)`, value: `${currency}${gstAmount.toLocaleString()}` }]
              : []),
            { label: 'Grand Total', value: `${currency}${grandTotal.toLocaleString()}`, bold: true },
          ],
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
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.sku}) — Stock: {item.current_stock}
                          </option>
                        ))}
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
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">GST %</label>
                <select
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="3">3% (Jewellery)</option>
                  <option value="1.5">1.5% (Gems)</option>
                  <option value="0">0% (No GST)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Summary */}
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-1.5">
            <div className="flex justify-between text-neutral-600">
              <span>Subtotal</span>
              <span>{currency}{subtotal.toLocaleString()}</span>
            </div>
            {gstRate > 0 && (
              <div className="flex justify-between text-neutral-600">
                <span>GST ({gstRate}%)</span>
                <span>{currency}{gstAmount.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-neutral-900 pt-1.5 border-t border-neutral-200">
              <span>Grand Total</span>
              <span>{currency}{grandTotal.toLocaleString()}</span>
            </div>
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
