import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, FileCheck2, Plus, Printer, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { printApprovalMemo } from '../../utils/printDocument.js';

export const ApprovalMemoModal = ({
  isOpen,
  onClose,
  onSuccess,
  direction = 'OUTWARD',
  items = [],
  preselectedItem = null,
  canRevealClientNames = false,
}) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';
  const isOutward = direction === 'OUTWARD';

  const eligibleOutItems = items.filter(
    (it) =>
      Number(it.current_stock || 0) > 0 &&
      ['Jewellery', 'Stones', 'Metals & Components'].includes(it.category)
  );
  const allOutItems = eligibleOutItems.length > 0 ? eligibleOutItems : items.filter((it) => Number(it.current_stock || 0) > 0);
  const supplierCatalogItems = items.filter((it) => ['Jewellery', 'Stones', 'Metals & Components'].includes(it.category));

  const buildOutRow = (item) => ({
    inventory_item_id: item?.id || (allOutItems[0]?.id || ''),
    item_name: item?.name || allOutItems[0]?.name || '',
    sku: item?.sku || allOutItems[0]?.sku || '',
    category: item?.category || allOutItems[0]?.category || 'Jewellery',
    qty: '1',
    gross_wt: item ? String(item.gross_weight || item.carat_weight || '') : String(allOutItems[0]?.gross_weight || allOutItems[0]?.carat_weight || ''),
    carat_wt: item ? String(item.carat_weight || '') : String(allOutItems[0]?.carat_weight || ''),
    unit_price: item ? String(item.selling_price || 0) : String(allOutItems[0]?.selling_price || 0),
  });

  const buildInRow = (item) => ({
    inventory_item_id: item?.id || '',
    category: item?.category || (preselectedItem?.category || 'Stones'),
    sku: item?.sku || '',
    lot_code: item?.lot_code || '',
    item_name: item?.name || '',
    stone_type: item?.stone_type || '',
    shape_cut: item?.shape_cut || '',
    color: item?.color || '',
    clarity: item?.clarity || '',
    metal_type: item?.metal_type || '',
    purity: item?.purity || '',
    qty: '1',
    carat_wt: item?.carat_weight ? String(item.carat_weight) : '',
    gross_wt: item?.gross_weight ? String(item.gross_weight) : '',
    net_wt: item?.net_weight ? String(item.net_weight) : '',
    unit_price: item ? String(item.cost_price || item.selling_price || 0) : '',
    selling_price: item ? String(item.selling_price || 0) : '',
    unit: item?.unit || 'pcs',
  });

  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [clientCode, setClientCode] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setClientId('');
    setAccountId('');
    setClientCode('');
    setPartyName('');
    setPartyContact('');
    setPartyGstin('');
    setDueDate('');
    setNotes('');
    setRows([isOutward ? buildOutRow(preselectedItem) : buildInRow(preselectedItem)]);

    if (isOutward) {
      apiRequest('/shops/current/storefront-customers')
        .then((res) => {
          if (res.success && Array.isArray(res.customers)) setClients(res.customers);
        })
        .catch(() => {});
    }
  }, [isOpen, direction, preselectedItem]);

  if (!isOpen) return null;

  const updateRow = (idx, patch) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (patch.inventory_item_id !== undefined) {
          const found = items.find((x) => x.id === patch.inventory_item_id);
          if (found) {
            next.sku = found.sku || '';
            next.item_name = found.name || '';
            next.category = found.category || next.category;
            next.carat_wt = String(found.carat_weight || '');
            next.gross_wt = String(found.gross_weight || found.carat_weight || '');
            next.net_wt = String(found.net_weight || '');
            next.unit_price = String(isOutward ? found.selling_price || 0 : found.cost_price || found.selling_price || 0);
            next.selling_price = String(found.selling_price || 0);
            next.stone_type = found.stone_type || '';
            next.shape_cut = found.shape_cut || '';
            next.color = found.color || '';
            next.clarity = found.clarity || '';
            next.metal_type = found.metal_type || '';
            next.purity = found.purity || '';
            next.lot_code = found.lot_code || '';
            next.unit = found.unit || 'pcs';
          }
        }
        return next;
      })
    );
  };

  const totalMemoValue = rows.reduce(
    (sum, r) => sum + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0),
    0
  );

  const handleSubmit = async (shouldPrint = false) => {
    setErrorMsg('');
    if (!partyName.trim() && !clientCode.trim()) {
      setErrorMsg(isOutward ? 'Please select or enter a Client / Buyer.' : 'Please enter Supplier / Stone Vendor name.');
      return;
    }
    for (const r of rows) {
      const q = parseFloat(r.qty) || 0;
      if (q <= 0) {
        setErrorMsg('Every line item requires a quantity greater than zero.');
        return;
      }
      if (isOutward) {
        if (!r.inventory_item_id) {
          setErrorMsg('Select a Jewellery, Stone, or Metal inventory item for every outward row.');
          return;
        }
        const inv = items.find((x) => x.id === r.inventory_item_id);
        if (inv && q > Number(inv.current_stock || 0)) {
          setErrorMsg(`Insufficient unreserved stock for ${inv.name} (${inv.sku}). Available: ${inv.current_stock}.`);
          return;
        }
      } else if (!String(r.item_name || '').trim()) {
        setErrorMsg('Enter an Item / Lot description for every inward approval row.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/inventory/approvals', {
        method: 'POST',
        body: JSON.stringify({
          direction,
          due_date: dueDate || null,
          client_id: isOutward && clientId ? Number(clientId) : null,
          account_id: isOutward && accountId ? accountId : null,
          client_code: isOutward ? clientCode : '',
          party_name: partyName.trim() || clientCode.trim(),
          party_contact: partyContact.trim(),
          party_gstin: partyGstin.trim(),
          notes: notes.trim(),
          idempotency_key: `memo-${direction}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          items: rows.map((r) => ({
            ...r,
            qty: parseFloat(r.qty) || 0,
            unit_price: parseFloat(r.unit_price) || 0,
            selling_price: parseFloat(r.selling_price) || 0,
            gross_wt: parseFloat(r.gross_wt) || 0,
            net_wt: parseFloat(r.net_wt) || 0,
            carat_wt: parseFloat(r.carat_wt) || 0,
          })),
        }),
      });

      if (shouldPrint && res.memo) {
        printApprovalMemo({
          shop: activeShop || {},
          memo: res.memo,
          items: res.memo.items || [],
          canRevealClientNames,
          currencySymbol: currency,
        });
      }

      onSuccess?.(res.memo);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save approval memo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${isOutward ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'}`}>
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                {isOutward ? 'New Outward Approval Memo (Jangad Out)' : 'New Inward Approval Memo (Vendor Shade / Lot Matching)'}
              </h2>
              <p className="text-[11px] text-neutral-500">
                {isOutward
                  ? 'Reserves stock as ON_APPROVAL so items cannot be sold to another buyer until returned or billed.'
                  : 'Log supplier stones or jewellery received for shade, color & quality matching before billing.'}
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

          {/* Party Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-neutral-50 border border-neutral-200 rounded-xl p-4">
            {isOutward ? (
              <div className="sm:col-span-2">
                <label className="block font-medium text-neutral-700 mb-1">Client / Buyer (Masked via Client Code) *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={clientId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setClientId(cid);
                      const c = clients.find((x) => String(x.id) === cid);
                      if (c) {
                        setAccountId(c.account_id || '');
                        setClientCode(c.client_code || `CL-${1000 + Number(c.id)}`);
                        setPartyName(c.full_name || c.client_code || '');
                        setPartyContact(c.phone || '');
                      }
                    }}
                    className="px-3 py-2 bg-white border border-neutral-200 rounded-xl"
                  >
                    <option value="">-- Select Registered Client --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.client_code || `CL-${1000 + Number(c.id)}`}
                        {canRevealClientNames && c.full_name ? ` — ${c.full_name}` : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={canRevealClientNames ? partyName : clientCode || partyName}
                    onChange={(e) => {
                      setClientId('');
                      setAccountId('');
                      setPartyName(e.target.value);
                    }}
                    placeholder="Or enter Client Ref / Code"
                    className="px-3 py-2 bg-white border border-neutral-200 rounded-xl"
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Supplier / Stone Vendor *</label>
                  <input
                    type="text"
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="e.g. Jaipur Emerald House"
                    className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Vendor Phone / Contact</label>
                  <input
                    type="text"
                    value={partyContact}
                    onChange={(e) => setPartyContact(e.target.value)}
                    placeholder="+91..."
                    className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Return Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl"
              />
            </div>

            {!isOutward && (
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Vendor GSTIN (Optional)</label>
                <input
                  type="text"
                  value={partyGstin}
                  onChange={(e) => setPartyGstin(e.target.value)}
                  placeholder="08AABCS..."
                  className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono uppercase"
                />
              </div>
            )}

            <div className={isOutward ? 'sm:col-span-3' : 'sm:col-span-2'}>
              <label className="block font-medium text-neutral-700 mb-1">Memo Purpose / Matching Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isOutward ? 'e.g. Bridal selection sent on 48h approval' : 'e.g. Emerald shade matching lot for Job #1004'}
                className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-neutral-800">
                {isOutward ? 'Select Stock Items to Reserve ON APPROVAL' : 'Approval In Lots / Items'}
              </h3>
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, isOutward ? buildOutRow(null) : buildInRow(null)])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Row</span>
              </button>
            </div>

            {isOutward && allOutItems.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-neutral-200 text-neutral-400">
                No unreserved Jewellery or Stone items currently available in stock.
              </div>
            ) : (
              <div className="space-y-2.5">
                {rows.map((row, idx) => (
                  <div key={idx} className="p-3 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2">
                    {isOutward ? (
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-12 sm:col-span-5">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Jewellery / Stone Item</label>
                          <select
                            value={row.inventory_item_id}
                            onChange={(e) => updateRow(idx, { inventory_item_id: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                          >
                            {allOutItems.map((it) => (
                              <option key={it.id} value={it.id}>
                                [{it.sku}] {it.name} ({it.category}) — Avail: {it.current_stock}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Qty *</label>
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={row.qty}
                            onChange={(e) => updateRow(idx, { qty: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Wt (g/ct)</label>
                          <input
                            type="number"
                            step="0.001"
                            value={row.gross_wt}
                            onChange={(e) => updateRow(idx, { gross_wt: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Memo Rate ({currency})</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.unit_price}
                            onChange={(e) => updateRow(idx, { unit_price: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end pt-4">
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}
                            className="p-1 text-neutral-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-6 sm:col-span-3">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Link Existing SKU (Opt.)</label>
                          <select
                            value={row.inventory_item_id}
                            onChange={(e) => updateRow(idx, { inventory_item_id: e.target.value })}
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg"
                          >
                            <option value="">+ New Vendor Lot / Piece</option>
                            {supplierCatalogItems.map((it) => (
                              <option key={it.id} value={it.id}>
                                [{it.sku}] {it.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-6 sm:col-span-2">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Category *</label>
                          <select
                            value={row.category}
                            onChange={(e) => updateRow(idx, { category: e.target.value })}
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg"
                          >
                            <option value="Stones">Stones</option>
                            <option value="Jewellery">Jewellery</option>
                          </select>
                        </div>
                        <div className="col-span-12 sm:col-span-3">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Item / Shade Lot Name *</label>
                          <input
                            type="text"
                            value={row.item_name}
                            onChange={(e) => updateRow(idx, { item_name: e.target.value })}
                            placeholder="e.g. Emerald Cushion Lot #12"
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg"
                          />
                        </div>
                        <div className="col-span-6 sm:col-span-2">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">SKU / Lot Code</label>
                          <input
                            type="text"
                            value={row.lot_code || row.sku}
                            onChange={(e) => updateRow(idx, { sku: e.target.value, lot_code: e.target.value })}
                            placeholder="LOT-01"
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono uppercase"
                          />
                        </div>
                        <div className="col-span-5 sm:col-span-1">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Qty *</label>
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={row.qty}
                            onChange={(e) => updateRow(idx, { qty: e.target.value })}
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}
                            className="p-1.5 text-neutral-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">
                            {row.category === 'Stones' ? 'Shade / Color' : 'Metal / Purity'}
                          </label>
                          <input
                            type="text"
                            value={row.category === 'Stones' ? row.color : `${row.metal_type} ${row.purity}`.trim()}
                            onChange={(e) =>
                              row.category === 'Stones'
                                ? updateRow(idx, { color: e.target.value })
                                : updateRow(idx, { metal_type: e.target.value })
                            }
                            placeholder={row.category === 'Stones' ? 'Vivid Green / F-G' : '22K Gold'}
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">
                            {row.category === 'Stones' ? 'Clarity / Shape' : 'Gross Wt (g)'}
                          </label>
                          <input
                            type="text"
                            value={row.category === 'Stones' ? row.clarity : row.gross_wt}
                            onChange={(e) =>
                              row.category === 'Stones'
                                ? updateRow(idx, { clarity: e.target.value })
                                : updateRow(idx, { gross_wt: e.target.value })
                            }
                            placeholder={row.category === 'Stones' ? 'VVS1 / Cushion' : '0.000'}
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">
                            {row.category === 'Stones' ? 'Carat Wt (ct)' : 'Net Wt (g)'}
                          </label>
                          <input
                            type="number"
                            step="0.001"
                            value={row.category === 'Stones' ? row.carat_wt : row.net_wt}
                            onChange={(e) =>
                              row.category === 'Stones'
                                ? updateRow(idx, { carat_wt: e.target.value })
                                : updateRow(idx, { net_wt: e.target.value })
                            }
                            placeholder="0.000"
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-3">
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Quoted Cost Rate ({currency}) *</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={row.unit_price}
                            onChange={(e) => updateRow(idx, { unit_price: e.target.value })}
                            placeholder="0.00"
                            className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between">
            <span className="font-medium text-amber-900">Estimated Memo Total Value:</span>
            <span className="text-sm font-bold font-mono text-amber-900">
              {currency}{totalMemoValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || (isOutward && allOutItems.length === 0)}
            onClick={() => handleSubmit(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Save &amp; Print Memo</span>
          </button>
          <button
            type="button"
            disabled={submitting || (isOutward && allOutItems.length === 0)}
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{submitting ? 'Saving...' : isOutward ? 'Issue Approval Out' : 'Receive Approval In'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
