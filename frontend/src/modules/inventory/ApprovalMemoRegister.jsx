import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, Plus, Printer, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { getApprovalStatusMeta } from '../../utils/approvalMemoUtils.js';
import { printApprovalMemo } from '../../utils/printDocument.js';
import { ApprovalActionModal } from './ApprovalActionModal.jsx';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';

export const ApprovalMemoRegister = ({
  directionFilter = 'ALL', // 'OUTWARD' | 'INWARD' | 'ALL'
  categoryFilter = 'ALL', // 'Stones' | 'Jewellery' | 'ALL'
  canCreateOutward = false,
  canCreateInward = false,
  canConvertSale = false,
  canConvertPurchase = false,
  canReturn = false,
  canRevealClientNames = false,
  onOpenNewMemo,
  onOpenShowApproval,
  onRefreshParent,
  refreshKey = 0,
}) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';

  const [memos, setMemos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dirState, setDirState] = useState(directionFilter);
  const [search, setSearch] = useState('');
  const [actionModal, setActionModal] = useState({ open: false, memo: null, actionType: 'convert-sale' });

  const effectiveDirection = directionFilter === 'ALL' ? dirState : directionFilter;

  const loadMemos = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveDirection !== 'ALL') qs.set('direction', effectiveDirection);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest(`/inventory/approvals?${qs.toString()}`);
      if (res.success) setMemos(res.memos || []);
    } catch {
      setMemos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMemos();
  }, [effectiveDirection, statusFilter, categoryFilter, refreshKey]);

  const handleQuickConvertPurchase = async (memo) => {
    const pendingLines = (memo.items || []).filter((it) => Number(it.pending_qty || 0) > 0);
    if (pendingLines.length === 0) return;
    if (!window.confirm(`Convert all pending items in ${memo.memo_no} to a Purchase Bill?`)) return;
    try {
      await apiRequest(`/inventory/approvals/${memo.id}/convert-purchase`, {
        method: 'POST',
        body: JSON.stringify({
          lines: pendingLines.map((it) => ({
            memo_line_id: it.id,
            qty: Number(it.pending_qty),
            unit_price: Number(it.unit_price || 0),
          })),
          idempotency_key: `quick-pur-${memo.id}-${Date.now()}`,
        }),
      });
      await loadMemos();
      onRefreshParent?.();
    } catch (err) {
      alert(err.message || 'Failed to convert approval to purchase.');
    }
  };

  const exportCsv = () => {
    const headers = ['Memo No', 'Date', 'Direction', 'Party', 'Status', 'Total Qty', 'Pending Qty', 'Total Value', 'Linked Voucher', ...AUDIT_CSV_HEADERS];
    const rows = memos.map((m) => [
      m.memo_no,
      m.memo_date ? new Date(m.memo_date).toLocaleDateString('en-IN') : '',
      m.direction,
      m.party_name || m.client_code || '',
      getApprovalStatusMeta(m.status).label,
      m.total_qty,
      m.pending_qty,
      m.total_value,
      m.converted_ref || '',
      ...getAuditCsvValues(m),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `approval-memos-${effectiveDirection.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl p-4 border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') loadMemos();
              }}
              placeholder="Search memo #, client/vendor, SKU..."
              className="w-full pl-9 pr-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs"
            />
          </div>

          {directionFilter === 'ALL' && (
            <select
              value={dirState}
              onChange={(e) => setDirState(e.target.value)}
              className="px-3 py-1.5 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-700"
            >
              <option value="ALL">All Directions</option>
              <option value="OUTWARD">Outward (To Client)</option>
              <option value="INWARD">Inward (From Vendor)</option>
            </select>
          )}

          <div className="flex flex-wrap gap-1">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'PENDING_APPROVAL', label: 'Pending' },
              { id: 'PARTIAL', label: 'Partial' },
              { id: 'CONVERTED', label: 'Converted' },
              { id: 'RETURNED', label: 'Returned' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border ${
                  statusFilter === pill.id
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadMemos}
            className="p-2 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          {onOpenShowApproval && (
            <button
              type="button"
              onClick={onOpenShowApproval}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
            >
              <span>Show Approval</span>
            </button>
          )}
          {canCreateOutward && onOpenNewMemo && (
            <button
              type="button"
              onClick={() => onOpenNewMemo('OUTWARD')}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Approval Out / Memo</span>
            </button>
          )}
          {canCreateInward && onOpenNewMemo && (
            <button
              type="button"
              onClick={() => onOpenNewMemo('INWARD')}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium cursor-pointer"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Approval In / Memo-In</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-neutral-400">Loading approval memos...</div>
        ) : memos.length === 0 ? (
          <div className="p-12 text-center text-xs text-neutral-400">No record</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Memo # / Date</th>
                  <th className="py-3 px-4">Direction &amp; Party</th>
                  <th className="py-3 px-4">Items / Lots</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Open / Total Qty</th>
                  <th className="py-3 px-4 text-right">Value</th>
                  <th className="py-3 px-4">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {memos.map((m) => {
                  const meta = getApprovalStatusMeta(m.status);
                  const isOutward = m.direction === 'OUTWARD';
                  const hasPending = Number(m.pending_qty || 0) > 0;
                  return (
                    <tr key={m.id} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-mono font-semibold text-neutral-900">{m.memo_no}</div>
                        <div className="text-[11px] text-neutral-400 mt-0.5">
                          {m.memo_date ? new Date(m.memo_date).toLocaleDateString('en-IN') : '—'}
                        </div>
                        {m.converted_ref && (
                          <div className="text-[10px] font-mono text-emerald-700 mt-0.5">Ref: {m.converted_ref}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border mb-1 ${
                            isOutward ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {isOutward ? 'OUTWARD' : 'INWARD'}
                        </span>
                        <div className="font-medium text-neutral-900">{m.party_name || m.client_code || '—'}</div>
                        {m.client_code && isOutward && (
                          <div className="text-[10px] font-mono text-neutral-500">{m.client_code}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top space-y-1">
                        {(m.items || []).map((it) => {
                          const itMeta = getApprovalStatusMeta(it.status);
                          return (
                            <div key={it.id} className="flex items-center gap-1.5 flex-wrap text-[11px]">
                              <span className="font-medium text-neutral-800">{it.item_name}</span>
                              {it.sku && <span className="font-mono text-neutral-400">({it.sku})</span>}
                              <span className={`px-1.5 py-0 rounded text-[9px] font-semibold border ${itMeta.pillClass}`}>
                                {it.pending_qty > 0 ? `${it.pending_qty}/${it.qty}` : itMeta.label}
                              </span>
                            </div>
                          );
                        })}
                      </td>
                      <td className="py-3 px-4 align-top space-y-1">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.pillClass}`}>
                          {meta.label}
                        </span>
                        {m.client_action_status === 'RETURN_REQUESTED' && (
                          <div
                            title={m.client_action_notes || 'Client requested return via Client Portal'}
                            className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold w-fit"
                          >
                            Client Return Requested
                          </div>
                        )}
                        {m.client_action_status === 'APPROVED_TO_ORDER' && (
                          <div className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold w-fit">
                            Client Approved Order
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono">
                        <span className="font-semibold text-neutral-900">{m.pending_qty}</span>
                        <span className="text-neutral-400"> / {m.total_qty}</span>
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono font-semibold text-neutral-900">
                        {currency}{Number(m.total_value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <AuditBadge variant="table" record={m} />
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {hasPending && isOutward && canConvertSale && (
                            <button
                              type="button"
                              onClick={() => setActionModal({ open: true, memo: m, actionType: 'convert-sale' })}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium cursor-pointer"
                            >
                              Convert to Sale
                            </button>
                          )}
                          {hasPending && !isOutward && canConvertPurchase && (
                            <button
                              type="button"
                              onClick={() => handleQuickConvertPurchase(m)}
                              className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
                            >
                              Convert to Purchase
                            </button>
                          )}
                          {hasPending && canReturn && (
                            <button
                              type="button"
                              onClick={() => setActionModal({ open: true, memo: m, actionType: 'return' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{isOutward ? 'Return' : 'Return on Approval'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              printApprovalMemo({
                                shop: activeShop || {},
                                memo: m,
                                items: m.items || [],
                                canRevealClientNames,
                                currencySymbol: currency,
                              })
                            }
                            className="p-1.5 rounded-lg text-neutral-500 hover:text-amber-800 hover:bg-amber-50 cursor-pointer"
                            title="Print Approval Memo"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ApprovalActionModal
        isOpen={actionModal.open}
        onClose={() => setActionModal({ open: false, memo: null, actionType: 'convert-sale' })}
        memo={actionModal.memo}
        actionType={actionModal.actionType}
        canRevealClientNames={canRevealClientNames}
        onSuccess={() => {
          loadMemos();
          onRefreshParent?.();
        }}
      />
    </div>
  );
};
