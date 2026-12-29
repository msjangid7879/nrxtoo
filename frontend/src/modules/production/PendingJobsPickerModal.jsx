import React, { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Search, Sparkles, X } from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { normalizeCostingJobNo } from '../../utils/costingCalculations.js';
import { deriveTargetReadyDate, getStageDueStatus } from '../../utils/productionScheduleUtils.js';

/**
 * Multi-select modal for "Show Detail": lists completed, pending-costing job cards for the active shop.
 */
export const PendingJobsPickerModal = ({
  isOpen,
  onClose,
  eligibleJobs = [],
  existingRows = [],
  canRevealNames = false,
  currency = '₹',
  onAddSelected,
}) => {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    const validIds = new Set((eligibleJobs || []).map((j) => j.id));
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [eligibleJobs, isOpen]);

  const inVoucherIds = useMemo(
    () => new Set((existingRows || []).map((r) => r.job_id).filter(Boolean)),
    [existingRows]
  );
  const inVoucherNos = useMemo(
    () => new Set((existingRows || []).map((r) => normalizeCostingJobNo(r.job_no).toUpperCase()).filter(Boolean)),
    [existingRows]
  );

  const availableJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (eligibleJobs || []).filter((j) => {
      if (String(j.costing_status || '').toUpperCase() === 'POSTED' || j.costing_voucher_id) {
        return false;
      }
      const cleanNo = normalizeCostingJobNo(j.job_no);
      const alreadyInVoucher =
        inVoucherIds.has(j.id) || (cleanNo && inVoucherNos.has(cleanNo.toUpperCase()));
      if (alreadyInVoucher) return false;
      if (!q) return true;
      const haystack = [
        cleanNo,
        j.order_no,
        j.sku,
        j.item_name,
        j.collection,
        j.metal,
        j.purity,
        j.client_code,
        canRevealNames ? j.client_name : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [eligibleJobs, inVoucherIds, inVoucherNos, search, canRevealNames]);

  if (!isOpen) return null;

  const toggleJob = (jobId) => {
    setSelectedIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId]
    );
  };

  const selectAllVisible = () => {
    const visibleIds = availableJobs.map((j) => j.id);
    setSelectedIds((prev) => {
      const set = new Set(prev);
      visibleIds.forEach((id) => set.add(id));
      return Array.from(set);
    });
  };

  const handleConfirm = () => {
    const jobMap = new Map((eligibleJobs || []).map((j) => [j.id, j]));
    // Preserve click/selection order chosen by employee
    const chosen = selectedIds.map((id) => jobMap.get(id)).filter(Boolean);
    if (chosen.length === 0) return;
    onAddSelected?.(chosen);
    setSelectedIds([]);
    setSearch('');
    onClose?.();
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3 bg-neutral-50/70">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-700" />
              <span>Pending Costing Job Cards (Completed Pipeline Only)</span>
            </h3>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Select one or more completed jobs in any order to add to this Ready Jewellery Costing voucher.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Job #, Order #, SKU, Item, Collection, or Client Code..."
              className="w-full pl-9 pr-3 py-2 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={selectAllVisible}
              disabled={availableJobs.length === 0}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer disabled:opacity-45"
            >
              Select All ({availableJobs.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              disabled={selectedIds.length === 0}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer disabled:opacity-45"
            >
              Clear ({selectedIds.length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4">
          {eligibleJobs.length === 0 || availableJobs.length === 0 ? (
            <div className="py-14 text-center border border-dashed border-neutral-200 rounded-xl space-y-1">
              <p className="text-xs font-semibold text-neutral-700">No pending completed jobs available</p>
              <p className="text-[11px] text-neutral-500">
                {eligibleJobs.length === 0
                  ? 'No completed jobs eligible for costing right now.'
                  : 'All eligible completed jobs are already added or filtered out.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-600 font-semibold">
                    <th className="py-2.5 px-3 w-10">Pick</th>
                    <th className="py-2.5 px-3">Job #</th>
                    <th className="py-2.5 px-3">Order #</th>
                    <th className="py-2.5 px-3">Target Ready</th>
                    <th className="py-2.5 px-3">SKU &amp; Item</th>
                    <th className="py-2.5 px-3">Metal / Purity</th>
                    <th className="py-2.5 px-3">Client Code</th>
                    <th className="py-2.5 px-3 text-right">Pcs</th>
                    <th className="py-2.5 px-3 text-right">Gross Wt</th>
                    <th className="py-2.5 px-3 text-right">Prod. Loss</th>
                    <th className="py-2.5 px-3 text-right">Metal Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {availableJobs.map((j) => {
                    const checked = selectedIds.includes(j.id);
                    const orderIdx = selectedIds.indexOf(j.id);
                    const thumb = j.sku_images?.[0] ? resolveMediaUrl(j.sku_images[0]) : '';
                    const cleanNo = normalizeCostingJobNo(j.job_no);
                    return (
                      <tr
                        key={j.id}
                        onClick={() => toggleJob(j.id)}
                        className={`cursor-pointer transition-colors ${
                          checked ? 'bg-amber-50/80' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <span
                            className={`w-5 h-5 rounded-md border inline-flex items-center justify-center text-[10px] font-bold ${
                              checked
                                ? 'bg-amber-700 border-amber-700 text-white'
                                : 'bg-white border-neutral-300 text-transparent'
                            }`}
                          >
                            {checked ? orderIdx + 1 : <Check className="w-3 h-3" />}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-amber-800">
                          #{cleanNo}
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-sans">
                            {j.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-neutral-600">{j.order_no || '—'}</td>
                        <td className="py-2.5 px-3 font-mono">
                          {(() => {
                            const tIso = j.target_ready_date || deriveTargetReadyDate(j);
                            if (!tIso) return <span className="text-neutral-300">—</span>;
                            const dState = getStageDueStatus(tIso, String(j.status || '').toUpperCase() === 'COMPLETED');
                            return (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  dState.isOverdue
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {dState.dueDate}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            {thumb && (
                              <img
                                src={thumb}
                                alt={j.sku}
                                className="w-7 h-7 rounded-md object-cover border border-neutral-200 shrink-0"
                              />
                            )}
                            <div>
                              <div className="font-mono font-semibold text-neutral-900 flex items-center gap-1">
                                <span>{j.sku}</span>
                                <Lock className="w-2.5 h-2.5 text-neutral-400" />
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {j.item_name} {j.collection ? `• ${j.collection}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-neutral-700">
                          {j.metal} {j.purity}
                          <div className="text-[10px] text-neutral-400">
                            {j.color} {j.size ? `• ${j.size}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-neutral-600">
                          {canRevealNames && j.client_name
                            ? `${j.client_code || ''} ${j.client_name}`.trim()
                            : j.client_code || 'Stock'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold">{j.pcs}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{Number(j.gross_wt || 0).toFixed(3)}g</td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                          {Number(j.prod_loss_wt || 0).toFixed(3)}g
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {currency}{Number(j.metal_rate || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-neutral-200 bg-neutral-50/70 flex items-center justify-between text-xs">
          <span className="text-neutral-600">
            Selected: <strong className="font-mono text-neutral-900">{selectedIds.length}</strong> job card(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45"
            >
              Add Selected Jobs ({selectedIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
