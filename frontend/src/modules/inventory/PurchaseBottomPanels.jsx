import React, { useMemo, useState } from 'react';
import { Check, ClipboardCheck, FileText, Plus, Search, Trash2, X } from 'lucide-react';
import { round2 } from '../../utils/purchaseCalculations.js';

const addDaysToDateStr = (baseDateStr, days) => {
  const base = baseDateStr ? new Date(baseDateStr) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  const d = new Date(base.getTime() + (Number(days || 0) * 86400000));
  return d.toISOString().slice(0, 10);
};

export const PurchaseAccountsPanel = ({
  accountsDetails = [],
  onChangeAccounts,
  accountsMaster = [],
  mastersMap = {},
  subtotal = 0,
  supplyType = 'INTRA',
  defaultGstPct = 3,
  currency = '₹',
  canEdit = true,
}) => {
  const metalOptions = mastersMap['inventory::metal_type'] || [];

  const updateRow = (idx, patch) => {
    onChangeAccounts(
      accountsDetails.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.pct !== undefined) {
          const pct = Number(patch.pct || 0);
          next.auto_from_pct = true;
          next.amount = pct > 0 ? round2((subtotal * pct) / 100) : 0;
        } else if (patch.amount !== undefined) {
          next.auto_from_pct = false;
        }
        return next;
      })
    );
  };

  const applyGstSplit = () => {
    const rate = Number(defaultGstPct || 3);
    const cleaned = accountsDetails.filter((a) => !/cgst|sgst|igst/i.test(String(a.ledger_name || '')));
    if (String(supplyType).toUpperCase() === 'INTER') {
      onChangeAccounts([
        ...cleaned,
        {
          dr_cr: 'Dr',
          account_id: '',
          ledger_name: `Input IGST ${rate}%`,
          pct: rate,
          amount: round2((subtotal * rate) / 100),
          metal: '',
          dr_cr_wt: 0,
          auto_from_pct: true,
        },
      ]);
    } else {
      const half = round2(rate / 2);
      const halfAmt = round2((subtotal * half) / 100);
      onChangeAccounts([
        ...cleaned,
        {
          dr_cr: 'Dr',
          account_id: '',
          ledger_name: `Input CGST ${half}%`,
          pct: half,
          amount: halfAmt,
          metal: '',
          dr_cr_wt: 0,
          auto_from_pct: true,
        },
        {
          dr_cr: 'Dr',
          account_id: '',
          ledger_name: `Input SGST ${half}%`,
          pct: half,
          amount: halfAmt,
          metal: '',
          dr_cr_wt: 0,
          auto_from_pct: true,
        },
      ]);
    }
  };

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-neutral-100 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-neutral-900">Accounts Details (Tax, Charges &amp; Deductions)</h4>
          <p className="text-[11px] text-neutral-500">Dr adds to supplier bill total; Cr deducts (discount / TDS).</p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={applyGstSplit}
              className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium cursor-pointer"
            >
              + Apply {defaultGstPct}% GST Split
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeAccounts([
                  ...accountsDetails,
                  {
                    dr_cr: 'Dr',
                    account_id: '',
                    ledger_name: '',
                    pct: 0,
                    amount: 0,
                    metal: '',
                    dr_cr_wt: 0,
                    auto_from_pct: false,
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Row</span>
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500 whitespace-nowrap">
              <th className="py-2 px-2">Dr/Cr</th>
              <th className="py-2 px-2">Ledger</th>
              <th className="py-2 px-2 text-right">%</th>
              <th className="py-2 px-2 text-right">Amount ({currency})</th>
              <th className="py-2 px-2">Metal</th>
              <th className="py-2 px-2 text-right">Dr/Cr Wt (g)</th>
              <th className="py-2 px-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {accountsDetails.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-neutral-400">
                  No extra ledger charges/taxes added. Click &ldquo;Apply GST Split&rdquo; or &ldquo;Add Row&rdquo;.
                </td>
              </tr>
            ) : (
              accountsDetails.map((row, idx) => (
                <tr key={idx} className="hover:bg-neutral-50/70">
                  <td className="py-1.5 px-2">
                    <select
                      value={row.dr_cr || 'Dr'}
                      onChange={(e) => updateRow(idx, { dr_cr: e.target.value })}
                      className="px-2 py-1 border border-neutral-200 rounded-lg bg-white font-semibold"
                    >
                      <option value="Dr">Dr (+)</option>
                      <option value="Cr">Cr (-)</option>
                    </select>
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      list="purchase-ledger-options"
                      value={row.ledger_name || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = accountsMaster.find(
                          (a) => String(a.account_name || '').toLowerCase() === val.toLowerCase()
                        );
                        updateRow(idx, { ledger_name: val, account_id: found?.id || '' });
                      }}
                      placeholder="GST / Freight / Expense / Round Off"
                      className="w-44 px-2 py-1 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.pct ?? 0}
                      onChange={(e) => updateRow(idx, { pct: e.target.value })}
                      className="w-16 px-2 py-1 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.amount ?? 0}
                      onChange={(e) => updateRow(idx, { amount: e.target.value, pct: 0 })}
                      className="w-24 px-2 py-1 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <select
                      value={row.metal || ''}
                      onChange={(e) => updateRow(idx, { metal: e.target.value })}
                      className="w-24 px-1.5 py-1 border border-neutral-200 rounded-lg bg-white"
                    >
                      <option value="">None</option>
                      {metalOptions.map((m) => (
                        <option key={m.id || m.code} value={m.code}>
                          {m.code}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={row.dr_cr_wt ?? 0}
                      onChange={(e) => updateRow(idx, { dr_cr_wt: e.target.value })}
                      className="w-20 px-2 py-1 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onChangeAccounts(accountsDetails.filter((_, i) => i !== idx))}
                        className="p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <datalist id="purchase-ledger-options">
          <option value="Input CGST 1.5%" />
          <option value="Input SGST 1.5%" />
          <option value="Input IGST 3%" />
          <option value="Input CGST 0.75%" />
          <option value="Input SGST 0.75%" />
          <option value="Input CGST 9%" />
          <option value="Input SGST 9%" />
          <option value="Freight & Courier Charges" />
          <option value="Certification / Hallmarking Charges" />
          <option value="Trade Discount Received" />
          <option value="Round Off" />
          {accountsMaster.map((a) => (
            <option key={a.id} value={a.account_name}>
              [{a.account_code}] {a.account_group}
            </option>
          ))}
        </datalist>
      </div>
    </div>
  );
};

export const PurchaseBillWisePanel = ({
  billWiseDetails = [],
  onChangeBills,
  vrNo = '',
  vrDate = '',
  netTotal = 0,
  currency = 'INR',
  defaultCreditDays = 0,
  canEdit = true,
}) => {
  const updateBill = (idx, patch) => {
    onChangeBills(
      billWiseDetails.map((b, i) => {
        if (i !== idx) return b;
        const next = { ...b, ...patch };
        if (patch.due_days !== undefined) {
          next.due_date = addDaysToDateStr(vrDate, patch.due_days);
        }
        return next;
      })
    );
  };

  const billTotal = round2(billWiseDetails.reduce((s, b) => s + Number(b.amount || 0), 0));

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-neutral-100 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-neutral-900">Bill-wise Details (Payable Schedule)</h4>
          <p className="text-[11px] text-neutral-500">
            Allocated: <strong className="font-mono text-neutral-900">{billTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> / Net Bill:{' '}
            <strong className="font-mono text-neutral-900">{Number(netTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChangeBills([
                  {
                    ref_type: 'New Ref',
                    ref_no: vrNo || 'PUR-1',
                    due_days: defaultCreditDays || 0,
                    due_date: addDaysToDateStr(vrDate, defaultCreditDays || 0),
                    amount: round2(netTotal),
                    currency: currency || 'INR',
                  },
                ])
              }
              className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium cursor-pointer"
            >
              Auto-Match Total
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeBills([
                  ...billWiseDetails,
                  {
                    ref_type: 'New Ref',
                    ref_no: vrNo || '',
                    due_days: defaultCreditDays || 0,
                    due_date: addDaysToDateStr(vrDate, defaultCreditDays || 0),
                    amount: Math.max(0, round2(netTotal - billTotal)),
                    currency: currency || 'INR',
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Ref</span>
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500 whitespace-nowrap">
              <th className="py-2 px-2">Type</th>
              <th className="py-2 px-2">Ref No</th>
              <th className="py-2 px-2 text-right">Due Days</th>
              <th className="py-2 px-2">Due Date</th>
              <th className="py-2 px-2 text-right">Amount</th>
              <th className="py-2 px-2">Currency</th>
              <th className="py-2 px-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {billWiseDetails.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-neutral-400">
                  Defaults to New Ref ({vrNo}) on save, or click &ldquo;Auto-Match Total&rdquo;.
                </td>
              </tr>
            ) : (
              billWiseDetails.map((row, idx) => (
                <tr key={idx} className="hover:bg-neutral-50/70">
                  <td className="py-1.5 px-2">
                    <select
                      value={row.ref_type || 'New Ref'}
                      onChange={(e) => updateBill(idx, { ref_type: e.target.value })}
                      className="px-2 py-1 border border-neutral-200 rounded-lg bg-white"
                    >
                      <option value="New Ref">New Ref</option>
                      <option value="Agst Ref">Agst Ref</option>
                      <option value="Advance">Advance</option>
                      <option value="On Account">On Account</option>
                    </select>
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      value={row.ref_no || ''}
                      onChange={(e) => updateBill(idx, { ref_no: e.target.value })}
                      placeholder={vrNo}
                      className="w-28 px-2 py-1 border border-neutral-200 rounded-lg font-mono"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      min="0"
                      value={row.due_days ?? 0}
                      onChange={(e) => updateBill(idx, { due_days: e.target.value })}
                      className="w-16 px-2 py-1 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="date"
                      value={row.due_date ? String(row.due_date).slice(0, 10) : ''}
                      onChange={(e) => updateBill(idx, { due_date: e.target.value })}
                      className="px-2 py-1 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.amount ?? 0}
                      onChange={(e) => updateBill(idx, { amount: e.target.value })}
                      className="w-24 px-2 py-1 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      value={row.currency || currency || 'INR'}
                      onChange={(e) => updateBill(idx, { currency: e.target.value.toUpperCase() })}
                      className="w-16 px-2 py-1 border border-neutral-200 rounded-lg font-mono uppercase"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onChangeBills(billWiseDetails.filter((_, i) => i !== idx))}
                        className="p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const PurchasePoPickerModal = ({ isOpen, onClose, pos = [], onSelectPo }) => {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pos;
    return pos.filter((o) =>
      `${o.order_no || ''} ${o.po_no || ''} ${o.client_code || ''} ${o.order_type || ''} ${o.remarks || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [pos, search]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Show PO / Active Orders</h3>
              <p className="text-[11px] text-neutral-500">Link an order/PO and pull its material specs into this purchase voucher</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-neutral-100">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Order #, PO #, Client Code, Type..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-neutral-400">No open PO / orders available for this shop.</div>
          ) : (
            filtered.map((ord) => (
              <div key={ord.id} className="p-3.5 rounded-xl border border-neutral-200 hover:border-amber-300 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-neutral-900">#{ord.order_no}</span>
                    {ord.po_no && <span className="px-1.5 py-0.5 rounded bg-neutral-100 font-mono text-[10px]">PO: {ord.po_no}</span>}
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-medium">{ord.order_type}</span>
                    {ord.client_code && <span className="font-mono text-neutral-600">{ord.client_code}</span>}
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    {(ord.items || []).length} line(s) • Delivery: {ord.del_date ? String(ord.del_date).slice(0, 10) : '—'} • Status: {ord.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectPo(ord);
                    onClose();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer"
                >
                  Link &amp; Pull Lines
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const PurchaseApprovalPickerModal = ({
  isOpen,
  onClose,
  pendingApprovals = [],
  onImportLines,
  onOpenLegacyConverter,
}) => {
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (pendingApprovals || []).filter((r) => {
      if (Number(r.pending_qty || 0) <= 0) return false;
      if (!q) return true;
      return `${r.memo_no || ''} ${r.memo_party_name || ''} ${r.sku || ''} ${r.item_name || ''} ${r.category || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [pendingApprovals, search]);

  if (!isOpen) return null;

  const toggle = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Show Approval (Inward Memos Ready for Purchase)</h3>
              <p className="text-[11px] text-neutral-500">Pull checked lots into this Purchase Voucher OR launch standalone converter</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenLegacyConverter && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLegacyConverter();
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
              >
                Open Quick Converter Modal
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 border-b border-neutral-100">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pending Approval In memos by Memo #, Supplier, SKU, Item..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-neutral-400">No pending inward approval items available.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                  <th className="py-2 px-3">Pick</th>
                  <th className="py-2 px-3">Memo #</th>
                  <th className="py-2 px-3">Vendor</th>
                  <th className="py-2 px-3">Category / Item</th>
                  <th className="py-2 px-3">SKU</th>
                  <th className="py-2 px-3 text-right">Pending Qty</th>
                  <th className="py-2 px-3 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filtered.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => toggle(row.id)}
                    className={`cursor-pointer ${selectedIds.has(row.id) ? 'bg-amber-50/50' : 'hover:bg-neutral-50'}`}
                  >
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(row.id)}
                        onChange={() => {}}
                        className="rounded border-neutral-300 text-amber-700"
                      />
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-neutral-900">{row.memo_no}</td>
                    <td className="py-2 px-3 text-neutral-700">{row.memo_party_name}</td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-neutral-900">{row.item_name}</div>
                      <div className="text-[10px] text-neutral-500">{row.category}</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-neutral-600">{row.sku || '—'}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-amber-800">
                      {row.pending_qty} {row.unit || ''}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{Number(row.unit_price || 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs rounded-xl border border-neutral-200 bg-white cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={() => {
              const picked = filtered.filter((r) => selectedIds.has(r.id));
              onImportLines(picked);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-xl bg-amber-700 hover:bg-amber-800 text-white cursor-pointer disabled:opacity-45"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Pull Selected ({selectedIds.size}) into Voucher</span>
          </button>
        </div>
      </div>
    </div>
  );
};
