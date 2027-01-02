import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Coins,
  Gem,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { formatJobNo } from '../../utils/jobNumber.js';

const TRANSFER_ACTIONS = [
  {
    type: 'DIRECT_TO_JOB',
    label: 'Direct to Job',
    hint: 'MAIN_INV → JOB_CARD (Accept posts double entry)',
    tone: 'bg-neutral-900 hover:bg-neutral-800 text-white',
  },
  {
    type: 'ISSUE_TO_LOCATION',
    label: 'Bulk Issue to Location',
    hint: 'MAIN_INV → PROCESS_LOC (HOD Pool)',
    tone: 'bg-amber-700 hover:bg-amber-800 text-white',
  },
  {
    type: 'SUB_ISSUE_TO_WORKER',
    label: 'Sub-Issue to Worker',
    hint: 'PROCESS_LOC → WORKER_WIP',
    tone: 'border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900',
  },
  {
    type: 'WORKER_RETURN',
    label: 'Worker Return',
    hint: 'WORKER_WIP → PROCESS_LOC',
    tone: 'border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900',
  },
  {
    type: 'LOCATION_TO_JOB',
    label: 'Location → Job',
    hint: 'PROCESS_LOC → JOB_CARD (Atomic Purity Deduction)',
    tone: 'bg-sky-700 hover:bg-sky-800 text-white',
  },
  {
    type: 'LOCATION_RETURN_MAIN',
    label: 'Return to Main',
    hint: 'PROCESS_LOC → MAIN_INV',
    tone: 'border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800',
  },
];

export const WorkshopLocationLedgerPanel = ({
  canCreate = false,
  canUpdate = false,
  refreshTrigger = 0,
  onWorkshopChanged,
}) => {
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [purityFilter, setPurityFilter] = useState('ALL');
  const [bucketFilter, setBucketFilter] = useState('ALL'); // 'ALL' | 'PROCESS_LOC' | 'WORKER_WIP' | 'JOB_CARD'

  const [bootstrap, setBootstrap] = useState({
    processes: [],
    process_locations: [],
    workers: [],
    users: [],
    job_cards: [],
    transfers: [],
    main_inventory_items: [],
    purity_location_balances: [],
    recent_ledger_entries: [],
  });

  const [transferModal, setTransferModal] = useState(null); // { transfer_type, defaults }
  const [locationModal, setLocationModal] = useState(false);
  const [locForm, setLocForm] = useState({ process_id: '', name: '', code: '', hod_user_id: '' });

  const [tForm, setTForm] = useState({
    transfer_type: 'ISSUE_TO_LOCATION',
    item_type: 'METAL',
    item_id: '',
    purity: '22K',
    qty: '',
    unit: 'g',
    job_card_id: '',
    process_location_id: '',
    worker_id: '',
    notes: '',
  });

  const notify = (text, type = 'success') => {
    setFeedback({ text, type });
    if (type !== 'error') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/production/workshop/bootstrap');
      if (res?.success) {
        setBootstrap(res);
      }
    } catch (err) {
      notify(err.message || 'Failed to load Location Ledger.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap, refreshTrigger]);

  const puritiesAvailable = useMemo(() => {
    const s = new Set(['ALL']);
    (bootstrap.purity_location_balances || []).forEach((b) => {
      if (b.purity) s.add(b.purity);
    });
    (bootstrap.main_inventory_items || []).forEach((m) => {
      if (m.purity) s.add(m.purity);
    });
    return Array.from(s);
  }, [bootstrap]);

  const processLocPurityCards = useMemo(() => {
    const grouped = new Map();
    for (const b of bootstrap.purity_location_balances || []) {
      if (b.bucket_type !== 'PROCESS_LOC') continue;
      if (purityFilter !== 'ALL' && b.purity !== purityFilter) continue;
      const key = `${b.bucket_ref_id}::${b.purity}`;
      const existing = grouped.get(key) || {
        location_id: b.bucket_ref_id,
        location_name: b.bucket_label || b.bucket_ref_id,
        process_code: b.process_code || '',
        purity: b.purity || 'General',
        unit: b.unit || 'g',
        total_qty: 0,
        items: [],
      };
      existing.total_qty += Number(b.balance_qty || 0);
      existing.items.push(b);
      grouped.set(key, existing);
    }
    return Array.from(grouped.values()).filter((g) => g.total_qty > 0.0001);
  }, [bootstrap.purity_location_balances, purityFilter]);

  const filteredBalances = useMemo(() => {
    return (bootstrap.purity_location_balances || []).filter((b) => {
      if (bucketFilter !== 'ALL' && b.bucket_type !== bucketFilter) return false;
      if (purityFilter !== 'ALL' && b.purity !== purityFilter) return false;
      return true;
    });
  }, [bootstrap.purity_location_balances, bucketFilter, purityFilter]);

  const pendingTransfers = useMemo(
    () => (bootstrap.transfers || []).filter((t) => t.status === 'PENDING_ACCEPT'),
    [bootstrap.transfers]
  );

  const openTransferModal = (transferType, defaults = {}) => {
    const firstInv = (bootstrap.main_inventory_items || [])[0];
    const firstLoc = (bootstrap.process_locations || [])[0];
    const firstJc = (bootstrap.job_cards || [])[0];
    const firstWk = (bootstrap.workers || [])[0];
    const invPick = defaults.item_id
      ? (bootstrap.main_inventory_items || []).find((i) => i.id === defaults.item_id) || firstInv
      : firstInv;

    setTForm({
      transfer_type: transferType,
      item_type: defaults.item_type || invPick?.item_type || 'METAL',
      item_id: defaults.item_id || invPick?.id || '',
      purity: defaults.purity || invPick?.purity || '22K',
      qty: defaults.qty || '',
      unit: defaults.unit || invPick?.unit || 'g',
      job_card_id: defaults.job_card_id || firstJc?.id || '',
      process_location_id: defaults.process_location_id || firstLoc?.id || '',
      worker_id: defaults.worker_id || firstWk?.id || '',
      notes: '',
    });
    setTransferModal(TRANSFER_ACTIONS.find((a) => a.type === transferType) || TRANSFER_ACTIONS[0]);
  };

  const handleSubmitTransfer = async (e) => {
    e.preventDefault();
    if (!tForm.item_id || Number(tForm.qty || 0) <= 0) {
      notify('Select an item and enter quantity > 0.', 'error');
      return;
    }
    setBusyId('SUBMIT_TRANSFER');
    try {
      const res = await apiRequest('/production/workshop/transfers', {
        method: 'POST',
        body: JSON.stringify({
          transfer_type: tForm.transfer_type,
          item_type: tForm.item_type,
          item_id: tForm.item_id,
          purity: tForm.purity,
          qty: Number(tForm.qty),
          unit: tForm.unit,
          job_card_id: tForm.job_card_id || null,
          process_location_id: tForm.process_location_id || null,
          worker_id: tForm.worker_id || null,
          notes: tForm.notes,
        }),
      });
      if (res?.success) {
        notify(res.message || 'Transfer created as PENDING_ACCEPT. Accept it in the Handshake queue to post ledger.');
        setTransferModal(null);
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to create material transfer.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptTransfer = async (id) => {
    setBusyId(id);
    try {
      const res = await apiRequest(`/production/workshop/transfers/${id}/accept`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res?.success) {
        notify(res.message || 'Material transfer accepted & double-entry ledger posted.');
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to accept material transfer.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectTransfer = async (id) => {
    setBusyId(id);
    try {
      const res = await apiRequest(`/production/workshop/transfers/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Rejected at HOD desk' }),
      });
      if (res?.success) {
        notify('Transfer rejected cleanly (no ledger impact).');
        await loadBootstrap();
      }
    } catch (err) {
      notify(err.message || 'Failed to reject transfer.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveProcessLocation = async (e) => {
    e.preventDefault();
    if (!locForm.process_id || !locForm.name.trim()) return;
    setBusyId('SAVE_LOC');
    try {
      const res = await apiRequest('/production/workshop/process-locations', {
        method: 'POST',
        body: JSON.stringify(locForm),
      });
      if (res?.success) {
        notify(`Saved Process Location: ${res.location?.name}`);
        setLocForm({ process_id: '', name: '', code: '', hod_user_id: '' });
        setLocationModal(false);
        await loadBootstrap();
      }
    } catch (err) {
      notify(err.message || 'Failed to create process location.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const needsJobCard = ['DIRECT_TO_JOB', 'LOCATION_TO_JOB'].includes(tForm.transfer_type);
  const needsProcLoc = ['ISSUE_TO_LOCATION', 'SUB_ISSUE_TO_WORKER', 'WORKER_RETURN', 'LOCATION_TO_JOB', 'LOCATION_RETURN_MAIN'].includes(
    tForm.transfer_type
  );
  const needsWorker = ['SUB_ISSUE_TO_WORKER', 'WORKER_RETURN'].includes(tForm.transfer_type);

  return (
    <div className="space-y-4">
      {/* Header & Transfer Action Ribbon */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-amber-700" />
              <span>Location Ledger & Purity Stock (Double-Entry Handshake)</span>
            </h2>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Transfers stay <span className="font-mono font-semibold text-amber-800">PENDING_ACCEPT</span> until accepted by HOD, then post balanced OUT/IN rows to <span className="font-mono">stock_ledger_entries</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={loadBootstrap}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setLocForm({
                    process_id: bootstrap.processes?.[0]?.id || '',
                    name: '',
                    code: '',
                    hod_user_id: '',
                  });
                  setLocationModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-700" /> Add Process Location
              </button>
            )}
          </div>
        </div>

        {canCreate && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 text-xs">
            {TRANSFER_ACTIONS.map((act) => (
              <button
                key={act.type}
                type="button"
                title={act.hint}
                onClick={() => openTransferModal(act.type)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium cursor-pointer ${act.tone}`}
              >
                <Plus className="w-3.5 h-3.5" /> {act.label}
              </button>
            ))}
          </div>
        )}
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

      {/* Pending Material Handshake Queue */}
      {pendingTransfers.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-amber-950 uppercase tracking-wide">
              Pending Material Transfers ({pendingTransfers.length} awaiting HOD Accept)
            </h3>
            <span className="text-[11px] text-amber-800">Balances do NOT change until Accepted</span>
          </div>
          <div className="overflow-x-auto bg-white border border-amber-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-amber-50/60 text-[10px] uppercase text-amber-900 border-b border-amber-100">
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">From → To</th>
                  <th className="py-2 px-3">Item & Purity</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3">Context</th>
                  <th className="py-2 px-3 text-right">Handshake Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {pendingTransfers.map((tr) => (
                  <tr key={tr.id}>
                    <td className="py-2 px-3 font-mono font-semibold text-neutral-900">{tr.transfer_type}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-neutral-700">
                      {tr.from_bucket} <ArrowRight className="inline w-3 h-3 text-neutral-400" /> {tr.to_bucket}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-medium text-neutral-900">{tr.item_name || tr.item_id}</span>{' '}
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px]">
                        {tr.purity || '—'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-neutral-900">
                      {Number(tr.qty || 0).toFixed(3)} {tr.unit}
                    </td>
                    <td className="py-2 px-3 text-[11px] text-neutral-600">
                      {tr.job_no ? `Job ${formatJobNo(tr.job_no)} • ` : ''}
                      {tr.location_name ? `${tr.location_name} • ` : ''}
                      {tr.worker_name || tr.requested_by_name || ''}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {canUpdate && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === tr.id}
                            onClick={() => handleRejectTransfer(tr.id)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busyId === tr.id}
                            onClick={() => handleAcceptTransfer(tr.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-[11px] cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> {busyId === tr.id ? '...' : 'Accept & Post'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* HOD Live Purity-Wise Location Balances */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-800 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-700" />
              HOD Live Purity-Wise Balances (v_purity_location_balances)
            </h3>
            <p className="text-[11px] text-neutral-500">
              Live balances computed from balanced double-entry stock_ledger_entries per Location, Worker & Job Card.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select
              value={purityFilter}
              onChange={(e) => setPurityFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white text-xs"
            >
              {puritiesAvailable.map((p) => (
                <option key={p} value={p}>
                  Purity: {p}
                </option>
              ))}
            </select>
            <select
              value={bucketFilter}
              onChange={(e) => setBucketFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white text-xs"
            >
              <option value="ALL">All Buckets</option>
              <option value="PROCESS_LOC">Process Locations</option>
              <option value="WORKER_WIP">Worker WIP</option>
              <option value="JOB_CARD">Job Cards</option>
              <option value="FINISHED_FG">Finished FG</option>
            </select>
          </div>
        </div>

        {/* Purity summary cards for PROCESS_LOC */}
        {processLocPurityCards.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {processLocPurityCards.map((card) => (
              <div
                key={`${card.location_id}-${card.purity}`}
                className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-neutral-900">{card.location_name}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-700 text-white">
                    {card.purity}
                  </span>
                </div>
                <div className="text-xl font-bold font-mono text-amber-950">
                  {card.total_qty.toFixed(3)} {card.unit}
                </div>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() =>
                      openTransferModal('LOCATION_TO_JOB', {
                        process_location_id: card.location_id,
                        purity: card.purity,
                        item_id: card.items[0]?.item_id,
                        item_type: card.items[0]?.item_type,
                        unit: card.unit,
                      })
                    }
                    className="text-[11px] font-medium text-sky-700 hover:underline cursor-pointer"
                  >
                    Issue Location → Job →
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto border border-neutral-200 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                <th className="py-2 px-3">Bucket</th>
                <th className="py-2 px-3">Location / Worker / Job</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Item</th>
                <th className="py-2 px-3">Purity</th>
                <th className="py-2 px-3 text-right">Live Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredBalances.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-6 text-center text-neutral-400">
                    No active workshop balances posted in ledger yet. Issue & accept a transfer to see live purity balances.
                  </td>
                </tr>
              ) : (
                filteredBalances.map((b, idx) => (
                  <tr key={`${b.bucket_type}-${b.bucket_ref_id}-${b.item_id}-${b.purity}-${idx}`}>
                    <td className="py-2 px-3 font-mono text-[11px] text-neutral-600">{b.bucket_type}</td>
                    <td className="py-2 px-3 font-medium text-neutral-900">{b.bucket_label || b.bucket_ref_id}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{b.item_type}</td>
                    <td className="py-2 px-3">{b.item_name || b.item_sku}</td>
                    <td className="py-2 px-3">
                      <span className="px-2 py-0.5 rounded bg-neutral-100 font-mono text-[10px] font-semibold">
                        {b.purity || '—'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-neutral-900">
                      {Number(b.balance_qty || 0).toFixed(3)} {b.unit}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Main Inventory Vault & Purity Breakdown + Recent Double-Entry Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-800 flex items-center gap-1.5">
            <Gem className="w-3.5 h-3.5 text-amber-700" /> Main Inventory Location Breakdown
          </h3>
          <div className="overflow-x-auto max-h-72 border border-neutral-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                  <th className="py-2 px-3">Vault</th>
                  <th className="py-2 px-3">Item</th>
                  <th className="py-2 px-3">Purity</th>
                  <th className="py-2 px-3 text-right">Available</th>
                  <th className="py-2 px-3 text-right">Quick Issue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(bootstrap.main_inventory_items || []).length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-6 text-center text-neutral-400">
                      No metal, component, or stone stock found in scoped vaults.
                    </td>
                  </tr>
                ) : (
                  (bootstrap.main_inventory_items || []).map((it) => (
                    <tr key={it.id}>
                      <td className="py-1.5 px-3 font-mono text-[10px] text-neutral-600">{it.vault_location}</td>
                      <td className="py-1.5 px-3 font-medium text-neutral-900">
                        {it.name} <span className="text-[10px] font-mono text-neutral-400">({it.sku})</span>
                      </td>
                      <td className="py-1.5 px-3 font-mono text-[11px]">{it.purity}</td>
                      <td className="py-1.5 px-3 text-right font-mono font-semibold">
                        {Number(it.available_stock || 0).toFixed(3)} {it.unit}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {canCreate && it.available_stock > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              openTransferModal('ISSUE_TO_LOCATION', {
                                item_id: it.id,
                                item_type: it.item_type,
                                purity: it.purity,
                                unit: it.unit,
                              })
                            }
                            className="text-[11px] font-medium text-amber-800 hover:underline cursor-pointer"
                          >
                            Issue →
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

        <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-800 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-700" /> Recent Double-Entry Ledger Entries
          </h3>
          <div className="overflow-x-auto max-h-72 border border-neutral-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                  <th className="py-2 px-3">Dir</th>
                  <th className="py-2 px-3">Bucket</th>
                  <th className="py-2 px-3">Type / Purity</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(bootstrap.recent_ledger_entries || []).length === 0 ? (
                  <tr>
                    <td colSpan="4" className="py-6 text-center text-neutral-400">
                      No double-entry ledger entries posted yet.
                    </td>
                  </tr>
                ) : (
                  (bootstrap.recent_ledger_entries || []).slice(0, 40).map((e) => (
                    <tr key={e.id}>
                      <td className="py-1.5 px-3">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                            e.direction === 'IN' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                          }`}
                        >
                          {e.direction}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 font-mono text-[10px] text-neutral-700">
                        {e.bucket_type} {e.job_no ? `(${formatJobNo(e.job_no)})` : ''}
                      </td>
                      <td className="py-1.5 px-3 text-[11px]">
                        {e.item_type} • <span className="font-mono">{e.purity || '—'}</span>
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-semibold">
                        {e.direction === 'OUT' ? '-' : '+'}
                        {Number(e.qty || 0).toFixed(3)} {e.unit}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create Material Transfer Modal */}
      {transferModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitTransfer} className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">{transferModal.label}</h3>
                <p className="text-[11px] text-neutral-500">{transferModal.hint}</p>
              </div>
              <button type="button" onClick={() => setTransferModal(null)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Item Type *</label>
                <select
                  value={tForm.item_type}
                  onChange={(e) => setTForm((p) => ({ ...p, item_type: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="METAL">METAL</option>
                  <option value="COMPONENT">COMPONENT</option>
                  <option value="STONE">STONE</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Inventory Item *</label>
                <select
                  required
                  value={tForm.item_id}
                  onChange={(e) => {
                    const inv = (bootstrap.main_inventory_items || []).find((i) => i.id === e.target.value);
                    setTForm((p) => ({
                      ...p,
                      item_id: e.target.value,
                      item_type: inv?.item_type || p.item_type,
                      purity: inv?.purity || p.purity,
                      unit: inv?.unit || p.unit,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="">Choose item...</option>
                  {(bootstrap.main_inventory_items || []).map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.purity}) — {Number(it.available_stock || 0).toFixed(3)} {it.unit}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Purity *</label>
                <input
                  type="text"
                  required
                  value={tForm.purity}
                  onChange={(e) => setTForm((p) => ({ ...p, purity: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Qty ({tForm.unit}) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={tForm.qty}
                  onChange={(e) => setTForm((p) => ({ ...p, qty: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              {needsProcLoc && (
                <div className="col-span-2">
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Process Location *</label>
                  <select
                    required
                    value={tForm.process_location_id}
                    onChange={(e) => setTForm((p) => ({ ...p, process_location_id: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value="">Select location...</option>
                    {(bootstrap.process_locations || []).map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name} ({pl.process_code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {needsJobCard && (
                <div className="col-span-2">
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Target Job Card *</label>
                  <select
                    required
                    value={tForm.job_card_id}
                    onChange={(e) => setTForm((p) => ({ ...p, job_card_id: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value="">Select Job Card...</option>
                    {(bootstrap.job_cards || []).map((jc) => (
                      <option key={jc.id} value={jc.id}>
                        {formatJobNo(jc.job_no)} — {jc.sku} ({jc.current_stage?.process_code || jc.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {needsWorker && (
                <div className="col-span-2">
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Worker *</label>
                  <select
                    required
                    value={tForm.worker_id}
                    onChange={(e) => setTForm((p) => ({ ...p, worker_id: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value="">Select worker...</option>
                    {(bootstrap.workers || []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="col-span-2">
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Remarks</label>
                <input
                  type="text"
                  value={tForm.notes}
                  onChange={(e) => setTForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferModal(null)} className="px-3.5 py-2 rounded-xl border border-neutral-200 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'SUBMIT_TRANSFER'}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer"
              >
                {busyId === 'SUBMIT_TRANSFER' ? 'Submitting...' : 'Create Transfer (Pending Accept)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Process Location Modal */}
      {locationModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveProcessLocation} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">Add Process Floor Location</h3>
              <button type="button" onClick={() => setLocationModal(false)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Process *</label>
                <select
                  required
                  value={locForm.process_id}
                  onChange={(e) => setLocForm((p) => ({ ...p, process_id: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="">Select process...</option>
                  {(bootstrap.processes || []).map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.code} — {pr.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Location Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Setting Room Bench A"
                  value={locForm.name}
                  onChange={(e) => setLocForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Code</label>
                <input
                  type="text"
                  placeholder="SET-A"
                  value={locForm.code}
                  onChange={(e) => setLocForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">HOD User</label>
                <select
                  value={locForm.hod_user_id}
                  onChange={(e) => setLocForm((p) => ({ ...p, hod_user_id: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="">Optional HOD lead...</option>
                  {(bootstrap.users || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLocationModal(false)} className="px-3.5 py-2 rounded-xl border border-neutral-200 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'SAVE_LOC'}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer"
              >
                {busyId === 'SAVE_LOC' ? 'Saving...' : 'Save Location'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
