import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  FileCheck2,
  Gem,
  Layers,
  Printer,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { printApprovalMemo } from '../../utils/printDocument.js';
import { DESIGN_STAGE_META } from '../../utils/designPipelineHelpers.js';

const MEMO_STATUS_STYLES = {
  PENDING_APPROVAL: { label: 'Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  PARTIAL: { label: 'Partial', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  CONVERTED: { label: 'Converted', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  RETURNED: { label: 'Returned', cls: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
};

const ASSET_GROUP_LABELS = {
  JEWELLERY: { label: 'Jewellery', cls: 'bg-amber-50 text-amber-900 border-amber-200', icon: Gem },
  STONE: { label: 'Stones', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200', icon: Sparkles },
  METAL: { label: 'Metals', cls: 'bg-yellow-50 text-yellow-900 border-yellow-300', icon: Coins },
};

export const ApprovalsMemosTab = ({
  approvals = [],
  shop = {},
  customer = {},
  currency = '₹',
  onMoveToBag,
  onApproveToOrder,
  onRequestReturn,
}) => {
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedLinesByMemo, setSelectedLinesByMemo] = useState({});
  const [returnDrawerMemoId, setReturnDrawerMemoId] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [busyKey, setBusyKey] = useState('');

  const filteredMemos = useMemo(() => {
    return (approvals || []).filter((m) => {
      const s = String(m.status || 'PENDING_APPROVAL').toUpperCase();
      if (statusFilter !== 'ALL' && s !== statusFilter) return false;
      if (catFilter !== 'ALL') {
        const groups = Array.isArray(m.category_groups) ? m.category_groups : [];
        if (!groups.includes(catFilter)) return false;
      }
      return true;
    });
  }, [approvals, catFilter, statusFilter]);

  const toggleLine = (memoId, lineId) => {
    setSelectedLinesByMemo((prev) => {
      const cur = new Set(prev[memoId] || []);
      if (cur.has(lineId)) cur.delete(lineId);
      else cur.add(lineId);
      return { ...prev, [memoId]: Array.from(cur) };
    });
  };

  const selectAllOpenLines = (memo) => {
    const openIds = (memo.items || []).filter((it) => Number(it.pending_qty || 0) > 0).map((it) => it.id);
    setSelectedLinesByMemo((prev) => ({ ...prev, [memo.id]: openIds }));
  };

  const runAction = async (key, fn) => {
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-amber-700" />
            <span>Approvals / Memos (Jewellery, Stones &amp; Metals)</span>
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Inspect outward pieces sent on approval, print your challan, move pieces to bag, confirm to order, or request return.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-xl">
            {[
              { id: 'ALL', label: 'All Assets' },
              { id: 'JEWELLERY', label: 'Jewellery' },
              { id: 'STONE', label: 'Stones' },
              { id: 'METAL', label: 'Metals' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setCatFilter(pill.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                  catFilter === pill.id ? 'bg-amber-700 text-white' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white text-xs text-neutral-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_APPROVAL">Pending</option>
            <option value="PARTIAL">Partial</option>
            <option value="CONVERTED">Converted</option>
            <option value="RETURNED">Returned</option>
          </select>
        </div>
      </div>

      {filteredMemos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
          No record — no outward approval memos found for the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredMemos.map((memo) => {
            const stMeta = MEMO_STATUS_STYLES[String(memo.status || 'PENDING_APPROVAL').toUpperCase()] || MEMO_STATUS_STYLES.PENDING_APPROVAL;
            const pickedIds = selectedLinesByMemo[memo.id] || [];
            const openLines = (memo.items || []).filter((it) => Number(it.pending_qty || 0) > 0);
            const hasPending = openLines.length > 0;
            const isReturnOpen = returnDrawerMemoId === memo.id;

            return (
              <div key={memo.id} className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-neutral-100 flex flex-wrap items-start justify-between gap-3 bg-neutral-50/60">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-sm text-neutral-900">{memo.memo_no}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${stMeta.cls}`}>
                        {stMeta.label}
                      </span>
                      {(memo.category_groups || []).map((grp) => {
                        const gMeta = ASSET_GROUP_LABELS[grp] || ASSET_GROUP_LABELS.JEWELLERY;
                        return (
                          <span key={grp} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${gMeta.cls}`}>
                            {gMeta.label}
                          </span>
                        );
                      })}
                      {memo.client_action_status === 'RETURN_REQUESTED' && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                          Return Requested
                        </span>
                      )}
                      {memo.client_action_status === 'APPROVED_TO_ORDER' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                          Approved to Order
                        </span>
                      )}
                      {memo.converted_ref && (
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 border border-neutral-200 text-neutral-700 font-mono text-[10px]">
                          Ref: {memo.converted_ref}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-500 flex flex-wrap items-center gap-3">
                      <span>Issued: {memo.memo_date ? new Date(memo.memo_date).toLocaleDateString('en-IN') : '—'}</span>
                      {memo.due_date && (
                        <span className="text-amber-800 font-medium">
                          Return Due: {new Date(memo.due_date).toLocaleDateString('en-IN')}
                        </span>
                      )}
                      {memo.notes && <span className="text-neutral-600">{memo.notes}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="text-right mr-2">
                      <span className="font-mono font-semibold text-neutral-900 block">
                        {currency}{Number(memo.pending_qty > 0 ? memo.pending_value : memo.total_value || 0).toLocaleString('en-IN')}
                      </span>
                      <span className="text-[11px] text-neutral-500 font-mono">
                        Open {memo.pending_qty} / {memo.total_qty}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        printApprovalMemo({
                          shop: shop || {},
                          memo: {
                            ...memo,
                            party_name: customer?.full_name || customer?.client_code || 'Client',
                            client_code: customer?.client_code || '',
                            party_contact: customer?.phone || '',
                          },
                          items: (memo.items || []).map((it) => ({
                            ...it,
                            unit_price: it.quoted_price,
                            specs_json: it.specs || {},
                          })),
                          canRevealClientNames: true,
                          currencySymbol: currency,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-700" />
                      <span>Print Challan</span>
                    </button>
                  </div>
                </div>

                {/* Items List */}
                <div className="divide-y divide-neutral-100">
                  {(memo.items || []).map((it) => {
                    const isPending = Number(it.pending_qty || 0) > 0;
                    const checked = pickedIds.includes(it.id);
                    const gMeta = ASSET_GROUP_LABELS[it.category_group] || ASSET_GROUP_LABELS.JEWELLERY;
                    const itemSt = MEMO_STATUS_STYLES[String(it.status || 'PENDING_APPROVAL').toUpperCase()] || MEMO_STATUS_STYLES.PENDING_APPROVAL;
                    const specTokens = [
                      it.specs?.metal_type,
                      it.specs?.purity,
                      it.specs?.metal_color,
                      it.specs?.stone_type,
                      it.specs?.shape_cut,
                      it.specs?.color,
                      it.specs?.clarity,
                      it.specs?.lot_code ? `Lot ${it.specs.lot_code}` : '',
                      it.specs?.lab_certificate_no ? `Cert ${it.specs.lab_certificate_no}` : '',
                    ].filter(Boolean);

                    return (
                      <div key={it.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {isPending && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLine(memo.id, it.id)}
                              className="rounded border-neutral-300 text-amber-700 shrink-0 cursor-pointer"
                            />
                          )}
                          {it.image_url ? (
                            <img
                              src={resolveMediaUrl(it.image_url)}
                              alt={it.item_name}
                              className="w-12 h-12 rounded-xl object-contain bg-white border border-neutral-200 p-1 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-center shrink-0">
                              <gMeta.icon className="w-5 h-5 text-neutral-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-neutral-900">{it.item_name}</span>
                              {it.sku && <span className="font-mono text-[11px] text-neutral-500">{it.sku}</span>}
                              <span className={`px-1.5 py-0 rounded border text-[10px] font-medium ${itemSt.cls}`}>
                                {itemSt.label}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                              {specTokens.length > 0 && <span>{specTokens.join(' • ')}</span>}
                              {Number(it.gross_wt || 0) > 0 && <span className="font-mono">Gross: {it.gross_wt}g</span>}
                              {Number(it.net_wt || 0) > 0 && <span className="font-mono">Net: {it.net_wt}g</span>}
                              {Number(it.carat_wt || 0) > 0 && <span className="font-mono">Carat: {it.carat_wt}ct</span>}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono">
                          <div className="font-semibold text-neutral-900">
                            {currency}{Number(it.quoted_price || 0).toLocaleString('en-IN')} / {it.unit || 'pcs'}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            Pending: <strong>{it.pending_qty}</strong> of {it.qty} {it.unit || 'pcs'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {hasPending && (
                  <div className="px-4 sm:px-5 py-3 bg-neutral-50 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                      <button
                        type="button"
                        onClick={() => selectAllOpenLines(memo)}
                        className="text-amber-700 hover:underline font-medium cursor-pointer"
                      >
                        Select all pending ({openLines.length})
                      </button>
                      {pickedIds.length > 0 && <span>• {pickedIds.length} selected</span>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          runAction(`bag-${memo.id}`, () =>
                            onMoveToBag(memo.id, pickedIds.length > 0 ? pickedIds : openLines.map((l) => l.id))
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-800 font-medium cursor-pointer disabled:opacity-50"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 text-amber-700" />
                        <span>{busyKey === `bag-${memo.id}` ? 'Adding...' : 'Move Selected to Bag'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          runAction(`ord-${memo.id}`, () =>
                            onApproveToOrder(memo.id, pickedIds.length > 0 ? pickedIds : openLines.map((l) => l.id))
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>{busyKey === `ord-${memo.id}` ? 'Confirming...' : 'Approve / Convert to Order'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => {
                          setReturnDrawerMemoId(isReturnOpen ? null : memo.id);
                          setReturnReason('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Request Return</span>
                      </button>
                    </div>
                  </div>
                )}

                {isReturnOpen && (
                  <div className="px-4 sm:px-5 py-3 bg-rose-50/60 border-t border-rose-100 flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="text"
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      placeholder="Optional note: preferred pickup window or items being returned..."
                      className="flex-1 min-w-[220px] px-3 py-1.5 border border-rose-200 rounded-xl bg-white"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        runAction(`rtn-${memo.id}`, async () => {
                          await onRequestReturn(memo.id, returnReason);
                          setReturnDrawerMemoId(null);
                        })
                      }
                      className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium cursor-pointer"
                    >
                      {busyKey === `rtn-${memo.id}` ? 'Sending...' : 'Confirm Return Request'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnDrawerMemoId(null)}
                      className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white text-neutral-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AccountStatementCard = ({ statement = null, currency = '₹' }) => {
  if (!statement) return null;
  const entries = Array.isArray(statement.entries) ? statement.entries : [];

  return (
    <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-amber-700" />
            <span>Account Statement &amp; Credit Summary (Read-Only)</span>
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Live billing, credit notes, receipts &amp; outstanding balance synced from the boutique ledger
          </p>
        </div>
        {statement.credit_days > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
            Approved Terms: {statement.credit_days} Days
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 sm:p-5 border-b border-neutral-100 bg-neutral-50/60 text-xs">
        <div className="p-3 rounded-xl bg-white border border-neutral-200">
          <span className="text-[11px] text-neutral-500 block">Opening Balance</span>
          <span className="font-mono font-semibold text-sm text-neutral-900">
            {currency}{Number(statement.opening_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-white border border-neutral-200">
          <span className="text-[11px] text-neutral-500 block">Total Billed</span>
          <span className="font-mono font-semibold text-sm text-neutral-900">
            {currency}{Number(statement.total_billed || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-white border border-neutral-200">
          <span className="text-[11px] text-neutral-500 block">Paid / Credited</span>
          <span className="font-mono font-semibold text-sm text-emerald-700">
            {currency}{Number(statement.total_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-white border border-amber-200">
          <span className="text-[11px] text-amber-800 font-medium block">Net Due Balance</span>
          <span className="font-mono font-bold text-base text-amber-900">
            {currency}{Number(statement.net_due || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
          {Number(statement.credit_limit || 0) > 0 && (
            <span className="text-[10px] text-neutral-500 block mt-0.5">
              Credit Limit: {currency}{Number(statement.credit_limit).toLocaleString('en-IN')}
            </span>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="p-8 text-center text-xs text-neutral-400">No financial ledger entries recorded yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Ref #</th>
                <th className="py-2.5 px-4">Particulars</th>
                <th className="py-2.5 px-4 text-right">Billed (Dr)</th>
                <th className="py-2.5 px-4 text-right">Paid / Cr</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {entries.map((row) => (
                <tr key={row.id} className="hover:bg-neutral-50/70">
                  <td className="py-2.5 px-4 text-neutral-500 whitespace-nowrap">
                    {row.date ? new Date(row.date).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-neutral-800">{row.ref}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-neutral-900">{row.kind}</div>
                    {row.notes && <div className="text-[10px] text-neutral-500 truncate max-w-xs">{row.notes}</div>}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-neutral-900">
                    {Number(row.debit || 0) > 0 ? `${currency}${Number(row.debit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                    {Number(row.credit || 0) > 0 ? `${currency}${Number(row.credit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-semibold">
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const LiveDesignPipelineCard = ({ designRequest, onInspectImage, onRequestVariation }) => {
  if (!designRequest) return null;
  const stages = Array.isArray(designRequest.workflow_stages) ? designRequest.workflow_stages : ['CAD_DEPT', 'APPROVAL'];
  const current = String(designRequest.current_stage || stages[0]).toUpperCase();
  const isApproved = String(designRequest.status || '').toUpperCase() === 'APPROVED' || current === 'APPROVED';
  const currentIdx = isApproved ? stages.length : stages.indexOf(current);
  const renders = Array.isArray(designRequest.render_images) ? designRequest.render_images.filter(Boolean) : [];
  const refs = Array.isArray(designRequest.reference_images) ? designRequest.reference_images.filter(Boolean) : [];

  return (
    <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono font-semibold text-amber-800">{designRequest.request_no}</span>
          <span className="font-semibold text-neutral-900">{designRequest.title}</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 ${
              isApproved
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {isApproved ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
            <span>{isApproved ? 'Approved' : `In ${DESIGN_STAGE_META[current]?.label || current}`}</span>
          </span>
          {designRequest.resulting_sku && (
            <span className="px-2 py-0.5 rounded-full bg-neutral-100 font-mono text-[10px] text-neutral-700">
              SKU: {designRequest.resulting_sku}
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono text-neutral-500">{designRequest.progress_pct}% Complete</span>
      </div>

      {/* Stage Stepper */}
      <div className="flex flex-wrap items-center gap-1.5">
        {stages.map((st, idx) => {
          const done = isApproved || (currentIdx > idx);
          const active = !isApproved && currentIdx === idx;
          return (
            <div
              key={st}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 ${
                done
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : active
                  ? 'bg-amber-700 border-amber-700 text-white'
                  : 'bg-neutral-50 border-neutral-200 text-neutral-400'
              }`}
            >
              <span>{DESIGN_STAGE_META[st]?.short || st}</span>
            </div>
          );
        })}
        <div
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
            isApproved
              ? 'bg-emerald-700 border-emerald-700 text-white'
              : 'bg-neutral-50 border-neutral-200 text-neutral-400'
          }`}
        >
          Approved
        </div>
      </div>

      {designRequest.design_brief && <p className="text-neutral-600">{designRequest.design_brief}</p>}

      {/* Zoomable Renders & Reference Images */}
      {(renders.length > 0 || refs.length > 0) && (
        <div className="space-y-2 pt-1">
          {renders.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 block mb-1.5">
                3D CAD Renders (Click to Zoom)
              </span>
              <div className="flex flex-wrap gap-2">
                {renders.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onInspectImage(renders, i, `${designRequest.request_no} CAD Render ${i + 1}`)}
                    className="group relative w-20 h-20 rounded-xl border border-amber-200 bg-amber-50/30 p-1 overflow-hidden cursor-pointer"
                  >
                    <img src={resolveMediaUrl(src)} alt={`Render ${i + 1}`} className="w-full h-full object-contain" />
                    <span className="absolute bottom-1 right-1 p-1 rounded-md bg-white/90 text-amber-800 shadow-2xs opacity-90 group-hover:opacity-100">
                      <ZoomIn className="w-3 h-3" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {refs.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 block mb-1">
                Submitted Reference Views
              </span>
              <div className="flex flex-wrap gap-2">
                {refs.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onInspectImage(refs, i, `${designRequest.request_no} Reference ${i + 1}`)}
                    className="w-14 h-14 rounded-lg border border-neutral-200 bg-white p-0.5 overflow-hidden cursor-pointer"
                  >
                    <img src={resolveMediaUrl(src)} alt={`Ref ${i + 1}`} className="w-full h-full object-contain" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {(designRequest.resulting_sku || designRequest.base_sku) && onRequestVariation && (
        <div className="pt-2 border-t border-neutral-100 flex justify-end">
          <button
            type="button"
            onClick={() =>
              onRequestVariation({
                base_sku: designRequest.resulting_sku || designRequest.base_sku,
                title: `Variation on ${designRequest.resulting_sku || designRequest.base_sku}`,
                metal: designRequest.metal,
                fineness: designRequest.fineness,
                color: designRequest.color,
                size: designRequest.size,
                is_stone_based: designRequest.is_stone_based,
                reference_images: renders.length > 0 ? renders : refs,
              })
            }
            className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
          >
            Request Variation
          </button>
        </div>
      )}
    </div>
  );
};

export const RenderZoomModal = ({ state, onClose }) => {
  const [zoom, setZoom] = useState(1);
  if (!state?.open || !state.images?.length) return null;
  const curSrc = state.images[state.index] || state.images[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-3xl overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-neutral-900 truncate">{state.title || 'Design Preview'}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] w-12 text-center">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="h-[65vh] bg-neutral-100 overflow-auto flex items-center justify-center p-6">
          <img
            src={resolveMediaUrl(curSrc)}
            alt={state.title || 'Zoom Preview'}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className="max-h-full max-w-full object-contain transition-transform duration-150"
          />
        </div>
      </div>
    </div>
  );
};

export const RequestVariationModal = ({ isOpen, initialDraft = null, onClose, onSubmit }) => {
  const [title, setTitle] = useState(initialDraft?.title || '');
  const [metal, setMetal] = useState(initialDraft?.metal || 'Gold');
  const [fineness, setFineness] = useState(initialDraft?.fineness || '22K (916)');
  const [color, setColor] = useState(initialDraft?.color || 'Yellow');
  const [size, setSize] = useState(initialDraft?.size || '');
  const [isStoneBased, setIsStoneBased] = useState(Boolean(initialDraft?.is_stone_based));
  const [brief, setBrief] = useState(initialDraft?.design_brief || '');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!isOpen) return;
    setTitle(initialDraft?.title || (initialDraft?.base_sku ? `Variation on ${initialDraft.base_sku}` : 'Custom Variation'));
    setMetal(initialDraft?.metal || 'Gold');
    setFineness(initialDraft?.fineness || '22K (916)');
    setColor(initialDraft?.color || 'Yellow');
    setSize(initialDraft?.size || '');
    setIsStoneBased(Boolean(initialDraft?.is_stone_based));
    setBrief(initialDraft?.design_brief || '');
  }, [isOpen, initialDraft]);

  if (!isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit({
        base_sku_id: initialDraft?.base_sku_id || null,
        base_sku: initialDraft?.base_sku || '',
        title,
        metal,
        fineness,
        color,
        size,
        is_stone_based: isStoneBased,
        design_brief: brief,
        reference_images: initialDraft?.reference_images || [],
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">Request Design Variation</h3>
            {initialDraft?.base_sku && (
              <p className="text-[11px] font-mono text-amber-800 mt-0.5">Linked Base SKU: {initialDraft.base_sku}</p>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-medium text-neutral-700 mb-1">Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Metal</label>
              <select value={metal} onChange={(e) => setMetal(e.target.value)} className="w-full px-2 py-2 border border-neutral-200 rounded-xl bg-white">
                <option value="Gold">Gold</option>
                <option value="Rose Gold">Rose Gold</option>
                <option value="White Gold">White Gold</option>
                <option value="Platinum">Platinum</option>
                <option value="Silver">Silver</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Purity</label>
              <select value={fineness} onChange={(e) => setFineness(e.target.value)} className="w-full px-2 py-2 border border-neutral-200 rounded-xl bg-white">
                <option value="22K (916)">22K (916)</option>
                <option value="18K (750)">18K (750)</option>
                <option value="14K (585)">14K (585)</option>
                <option value="24K (999)">24K (999)</option>
                <option value="950 Platinum">950 Platinum</option>
                <option value="925 Sterling">925 Sterling</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Color</label>
              <select value={color} onChange={(e) => setColor(e.target.value)} className="w-full px-2 py-2 border border-neutral-200 rounded-xl bg-white">
                <option value="Yellow">Yellow</option>
                <option value="Rose">Rose</option>
                <option value="White">White</option>
                <option value="Two-Tone">Two-Tone</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Size / Length</label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="e.g. 14 / 18in"
                className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isStoneBased}
              onChange={(e) => setIsStoneBased(e.target.checked)}
              className="rounded border-neutral-300 text-amber-700"
            />
            <span>Include gemstone / diamond changes (routes through Stone Dept)</span>
          </label>
          <div>
            <label className="block font-medium text-neutral-700 mb-1">Modification / Variation Notes *</label>
            <textarea
              rows={3}
              required
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Specify metal tone, stone color/carat adjustment, target weight, or ring sizing..."
              className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-neutral-200 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Submitting...' : 'Send to Design Master'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
