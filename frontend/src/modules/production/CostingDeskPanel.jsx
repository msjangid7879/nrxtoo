import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  GitBranch,
  Lock,
  PackageCheck,
  RefreshCw,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { formatJobNo } from '../../utils/jobNumber.js';

export const CostingDeskPanel = ({
  activeShop = null,
  focusJobCardId = null,
  canUpdate = false,
  refreshTrigger = 0,
  onInventoryPosted,
}) => {
  const currency = activeShop?.currency_symbol || '₹';
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [costingQueue, setCostingQueue] = useState([]);
  const [completedCards, setCompletedCards] = useState([]);
  const [vaults, setVaults] = useState([{ id: 'MAIN_VAULT', code: 'MAIN_VAULT', label: 'Main Vault' }]);
  const [selectedId, setSelectedId] = useState(focusJobCardId || null);
  const [detail, setDetail] = useState(null);

  const [postForm, setPostForm] = useState({
    vault_location: 'MAIN_VAULT',
    selling_price: '',
    notes: '',
  });

  const notify = (text, type = 'success') => {
    setFeedback({ text, type });
    if (type !== 'error') {
      setTimeout(() => setFeedback(null), 6000);
    }
  };

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/production/workshop/bootstrap');
      if (res?.success) {
        const pending = res.costing_pending_cards || [];
        const completed = res.completed_cards || [];
        setCostingQueue(pending);
        setCompletedCards(completed);
        if (Array.isArray(res.vault_locations) && res.vault_locations.length > 0) {
          setVaults(res.vault_locations);
        }
        const preferred =
          focusJobCardId ||
          selectedId ||
          pending[0]?.id ||
          completed[0]?.id ||
          null;
        if (preferred) setSelectedId(preferred);
      }
    } catch (err) {
      notify(err.message || 'Failed to load Costing Desk.', 'error');
    } finally {
      setLoading(false);
    }
  }, [focusJobCardId, selectedId]);

  useEffect(() => {
    loadQueue();
  }, [refreshTrigger]);

  useEffect(() => {
    if (focusJobCardId) setSelectedId(focusJobCardId);
  }, [focusJobCardId]);

  const loadDetail = useCallback(async (jobCardId) => {
    if (!jobCardId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    try {
      const res = await apiRequest(`/production/workshop/costings/${jobCardId}`);
      if (res?.success) {
        setDetail(res);
        setPostForm({
          vault_location: res.costing_header?.vault_location || 'MAIN_VAULT',
          selling_price: res.costing_header?.selling_price ?? res.computed?.total_cost ?? '',
          notes: res.costing_header?.notes || '',
        });
      }
    } catch (err) {
      notify(err.message || 'Failed to compute costing breakdown.', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const allDeskCards = useMemo(() => [...costingQueue, ...completedCards], [costingQueue, completedCards]);

  const handlePostCosting = async (e) => {
    e.preventDefault();
    if (!detail?.job_card?.id) return;
    setPosting(true);
    try {
      const res = await apiRequest(`/production/workshop/costings/${detail.job_card.id}/post`, {
        method: 'POST',
        body: JSON.stringify({
          vault_location: postForm.vault_location,
          selling_price: postForm.selling_price !== '' ? Number(postForm.selling_price) : undefined,
          notes: postForm.notes,
        }),
      });
      if (res?.success) {
        notify(res.message || 'Job costing posted & finished stock added cleanly.');
        await loadQueue();
        await loadDetail(detail.job_card.id);
        onInventoryPosted?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to post job costing to Finished Inventory.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const isLocked = detail?.costing_header?.status === 'POSTED' || detail?.job_card?.status === 'COMPLETED';
  const computed = detail?.computed || detail?.costing_header || {};
  const stageRows =
    (isLocked && Array.isArray(detail?.costing_header?.stage_labour_breakdown)
      ? detail.costing_header.stage_labour_breakdown
      : computed?.stage_labour_breakdown) || [];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <Calculator className="w-4 h-4 text-amber-700" />
            <span>Workshop Costing Desk (COSTING_PENDING Queue)</span>
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Computes stage labour by <span className="font-mono">PER_PIECE</span> (qty_pcs), <span className="font-mono">GROSS_WT</span>, or <span className="font-mono">NET_WT</span> + issued metal, stone & components, locks header, and posts <span className="font-mono">FINISHED_FG IN</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={loadQueue}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-xs text-neutral-700 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Queue
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between border ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Queue */}
        <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 text-xs font-semibold text-neutral-800 flex items-center justify-between">
            <span>Pending & Posted Jobs</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-100 text-emerald-900">
              {costingQueue.length} Pending
            </span>
          </div>
          <div className="divide-y divide-neutral-100 max-h-[520px] overflow-y-auto">
            {allDeskCards.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">
                No jobs have reached COSTING_PENDING yet. Complete all stages in Handshake & WIP first.
              </div>
            ) : (
              allDeskCards.map((j) => {
                const selected = selectedId === j.id;
                const posted = j.status === 'COMPLETED';
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setSelectedId(j.id)}
                    className={`w-full text-left p-3.5 hover:bg-neutral-50 transition cursor-pointer ${
                      selected ? 'bg-amber-50/70 border-l-4 border-amber-700' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-xs text-neutral-900">
                        {formatJobNo(j.job_no || j.job_card_no)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          posted ? 'bg-neutral-900 text-white' : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {posted ? 'POSTED' : 'COSTING_PENDING'}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-neutral-800 mt-1">
                      {j.sku} • {j.item_name || j.sku}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-neutral-500 font-mono mt-1">
                      <span>{j.qty_pcs || 1} pcs</span>
                      <span>G: {Number(j.gross_wt || 0).toFixed(3)}g</span>
                      <span>N: {Number(j.net_wt || 0).toFixed(3)}g</span>
                      {j.npd_request_code && (
                        <span className="inline-flex items-center gap-0.5 text-purple-700 font-semibold">
                          <GitBranch className="w-2.5 h-2.5" /> {j.npd_request_code}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Breakdown & Post Form */}
        <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-2xl p-4 space-y-4">
          {!detail && !detailLoading ? (
            <div className="p-12 text-center text-xs text-neutral-400">
              Select a Job Card from the queue to inspect its Material & Labour breakdown.
            </div>
          ) : detailLoading ? (
            <div className="p-12 text-center text-xs text-neutral-500">Computing costing breakdown...</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold font-mono text-neutral-900">
                      {formatJobNo(detail.job_card.job_no || detail.job_card.job_card_no)}
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-neutral-100 font-mono text-[11px]">{detail.job_card.sku}</span>
                    {isLocked && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-900 text-white text-[10px] font-semibold">
                        <Lock className="w-3 h-3" /> LOCKED & POSTED
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5 font-mono">
                    Qty: {computed.qty_pcs || detail.job_card.qty_pcs} pcs • Gross: {Number(computed.gross_wt ?? detail.job_card.gross_wt ?? 0).toFixed(3)}g • Net: {Number(computed.net_wt ?? detail.job_card.net_wt ?? 0).toFixed(3)}g
                  </div>
                </div>
              </div>

              {/* Cost Summary Boxes */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                {[
                  { label: 'Metal Cost', val: computed.metal_cost },
                  { label: 'Component Cost', val: computed.component_cost },
                  { label: 'Stone Cost', val: computed.stone_cost },
                  { label: 'Labour Cost', val: computed.labour_cost },
                  { label: 'Total Job Cost', val: computed.total_cost, highlight: true },
                ].map((c) => (
                  <div
                    key={c.label}
                    className={`p-3 rounded-xl border ${
                      c.highlight ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-neutral-200 bg-neutral-50 text-neutral-900'
                    }`}
                  >
                    <div className="text-[10px] font-semibold uppercase text-neutral-500">{c.label}</div>
                    <div className="text-base font-bold font-mono mt-0.5">
                      {currency}
                      {Number(c.val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Stage-Wise Labour Mode Breakdown */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-neutral-800">Stage-by-Stage Labour Calculation</h4>
                <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                        <th className="py-2 px-3">Seq</th>
                        <th className="py-2 px-3">Process</th>
                        <th className="py-2 px-3">Labour Mode</th>
                        <th className="py-2 px-3 text-right">Basis Qty</th>
                        <th className="py-2 px-3 text-right">Rate</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {stageRows.map((st) => (
                        <tr key={st.stage_id || `${st.seq_order}-${st.process_code}`}>
                          <td className="py-1.5 px-3 font-mono">{st.seq_order}</td>
                          <td className="py-1.5 px-3 font-medium">
                            {st.process_code} — {st.process_name}
                          </td>
                          <td className="py-1.5 px-3 font-mono text-[11px]">{st.labour_mode}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{Number(st.labour_basis_qty || 0).toFixed(3)}</td>
                          <td className="py-1.5 px-3 text-right font-mono">
                            {currency}
                            {Number(st.labour_rate || 0).toFixed(2)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-semibold">
                            {currency}
                            {Number(st.labour_amount || 0).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Post Form */}
              <form onSubmit={handlePostCosting} className="pt-3 border-t border-neutral-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Finished Vault</label>
                  <select
                    disabled={isLocked}
                    value={postForm.vault_location}
                    onChange={(e) => setPostForm((p) => ({ ...p, vault_location: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white disabled:bg-neutral-100"
                  >
                    {vaults.map((v) => (
                      <option key={v.id || v.code} value={v.code}>
                        {v.label} ({v.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Selling Price ({currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isLocked}
                    value={postForm.selling_price}
                    onChange={(e) => setPostForm((p) => ({ ...p, selling_price: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg font-mono disabled:bg-neutral-100"
                  />
                </div>

                <div>
                  {isLocked ? (
                    <div className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
                      <CheckCircle2 className="w-4 h-4" /> Posted to Finished FG
                    </div>
                  ) : (
                    canUpdate && (
                      <button
                        type="submit"
                        disabled={posting}
                        className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer disabled:opacity-45"
                      >
                        <PackageCheck className="w-4 h-4" />
                        {posting ? 'Posting...' : 'Post to Finished Inventory'}
                      </button>
                    )
                  )}
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
