import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  GitBranch,
  Layers,
  Package,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { formatJobNo } from '../../utils/jobNumber.js';

const STAGE_BADGE_MAP = {
  PENDING_ACCEPT: 'bg-amber-50 text-amber-800 border-amber-200',
  ACCEPTED_WIP: 'bg-sky-50 text-sky-800 border-sky-200',
  ASSIGNED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  APPROVAL_PENDING: 'bg-purple-50 text-purple-800 border-purple-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const fmtDate = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const WorkshopHandshakePanel = ({
  canCreate = false,
  canUpdate = false,
  showClientNames = false,
  refreshTrigger = 0,
  onWorkshopChanged,
  onOpenCostingDesk,
}) => {
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [search, setSearch] = useState('');
  const [queueFilter, setQueueFilter] = useState('ALL'); // 'ALL' | 'PENDING_ACCEPT' | 'HOD_WIP' | 'APPROVAL_PENDING' | 'COSTING_PENDING'

  const [bootstrap, setBootstrap] = useState({
    processes: [],
    workers: [],
    sku_boms: [],
    openable_orders: [],
    job_cards: [],
    pending_accept_cards: [],
    active_wip_cards: [],
    approval_pending_cards: [],
    costing_pending_cards: [],
    completed_cards: [],
    stats: {
      pending_accept_count: 0,
      active_wip_count: 0,
      approval_pending_count: 0,
      costing_pending_count: 0,
      completed_count: 0,
    },
  });

  // Modals
  const [openOrdersModal, setOpenOrdersModal] = useState(false);
  const [createModal, setCreateModal] = useState(false);
  const [assignModal, setAssignModal] = useState(null); // { jobCard, stage }
  const [completeModal, setCompleteModal] = useState(null); // { jobCard, stage }
  const [approvalModal, setApprovalModal] = useState(null); // { jobCard, stage }

  const [workerPick, setWorkerPick] = useState('');
  const [completeForm, setCompleteForm] = useState({ gross_wt: '', net_wt: '', labour_rate: '', notes: '' });
  const [approvalNotes, setApprovalNotes] = useState('');
  const [createForm, setCreateForm] = useState({
    sku_id: '',
    sku: '',
    qty_pcs: '1',
    gross_wt: '',
    net_wt: '',
    purity_touch: '22K (916)',
    due_date: '',
    remarks: '',
    process_ids: [],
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
      notify(err.message || 'Failed to load Workshop Handshake queue.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap, refreshTrigger]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = bootstrap.job_cards || [];
    if (queueFilter === 'PENDING_ACCEPT') list = bootstrap.pending_accept_cards || [];
    else if (queueFilter === 'HOD_WIP') list = bootstrap.active_wip_cards || [];
    else if (queueFilter === 'APPROVAL_PENDING') list = bootstrap.approval_pending_cards || [];
    else if (queueFilter === 'COSTING_PENDING') list = bootstrap.costing_pending_cards || [];

    if (!q) return list;
    return list.filter((j) =>
      `${j.job_no || ''} ${j.sku || ''} ${j.item_name || ''} ${j.order_no || ''} ${j.npd_request_code || ''} ${j.current_stage?.process_code || ''} ${j.current_stage?.assigned_worker_name || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [bootstrap, queueFilter, search]);

  const handleOpenOrder = async (orderId) => {
    if (!orderId) return;
    setBusyId(orderId);
    try {
      const res = await apiRequest(`/production/workshop/orders/${orderId}/open`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res?.success) {
        notify(res.message || 'Order opened into Workshop Stage 1 (Pending Accept).');
        setOpenOrdersModal(false);
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to open order to workshop.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateJobCard = async (e) => {
    e.preventDefault();
    if (!createForm.sku_id && !createForm.sku.trim()) {
      notify('Select an SKU BOM before creating a Job Card.', 'error');
      return;
    }
    setBusyId('CREATE_JC');
    try {
      const res = await apiRequest('/production/workshop/job-cards', {
        method: 'POST',
        body: JSON.stringify({
          sku_id: createForm.sku_id || null,
          sku: createForm.sku.trim(),
          qty_pcs: Number(createForm.qty_pcs || 1),
          gross_wt: createForm.gross_wt !== '' ? Number(createForm.gross_wt) : undefined,
          net_wt: createForm.net_wt !== '' ? Number(createForm.net_wt) : undefined,
          purity_touch: createForm.purity_touch,
          due_date: createForm.due_date || null,
          remarks: createForm.remarks,
          process_ids: createForm.process_ids,
        }),
      });
      if (res?.success) {
        notify(res.message || 'Workshop Job Card created cleanly.');
        setCreateModal(false);
        setCreateForm({
          sku_id: '',
          sku: '',
          qty_pcs: '1',
          gross_wt: '',
          net_wt: '',
          purity_touch: '22K (916)',
          due_date: '',
          remarks: '',
          process_ids: [],
        });
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to create Job Card.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptStage = async (stageId) => {
    setBusyId(stageId);
    try {
      const res = await apiRequest(`/production/workshop/stages/${stageId}/accept`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res?.success) {
        notify(res.message || 'Stage accepted into HOD WIP.');
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to accept stage.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignWorker = async (e) => {
    e.preventDefault();
    if (!assignModal?.stage?.id || !workerPick) return;
    setBusyId(assignModal.stage.id);
    try {
      const res = await apiRequest(`/production/workshop/stages/${assignModal.stage.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ worker_id: workerPick }),
      });
      if (res?.success) {
        notify(res.message || 'Worker assigned.');
        setAssignModal(null);
        setWorkerPick('');
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to assign worker.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteStage = async (e) => {
    e.preventDefault();
    if (!completeModal?.stage?.id) return;
    setBusyId(completeModal.stage.id);
    try {
      const res = await apiRequest(`/production/workshop/stages/${completeModal.stage.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          gross_wt: completeForm.gross_wt !== '' ? Number(completeForm.gross_wt) : null,
          net_wt: completeForm.net_wt !== '' ? Number(completeForm.net_wt) : null,
          labour_rate: completeForm.labour_rate !== '' ? Number(completeForm.labour_rate) : null,
          notes: completeForm.notes,
        }),
      });
      if (res?.success) {
        notify(res.message || 'Stage completed.');
        setCompleteModal(null);
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to complete stage.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprovalDecision = async (decision) => {
    if (!approvalModal?.stage?.id) return;
    setBusyId(approvalModal.stage.id);
    try {
      const res = await apiRequest(`/production/workshop/stages/${approvalModal.stage.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: approvalNotes }),
      });
      if (res?.success) {
        notify(res.message || `Stage ${decision.toLowerCase()}.`);
        setApprovalModal(null);
        setApprovalNotes('');
        await loadBootstrap();
        onWorkshopChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to process approval.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const stats = bootstrap.stats || {};

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-amber-700" />
            <span>Workshop Control — Stage Handshake & HOD WIP Queue</span>
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Stage 1 starts as <span className="font-mono font-semibold text-amber-800">PENDING_ACCEPT</span> (not counted in HOD WIP until accepted). Completion respects Process Approval gates before Costing.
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
            <>
              <button
                type="button"
                onClick={() => setOpenOrdersModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Open Order → Workshop ({(bootstrap.openable_orders || []).length})
              </button>
              <button
                type="button"
                onClick={() => setCreateModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Job Card
              </button>
            </>
          )}
        </div>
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            key: 'PENDING_ACCEPT',
            label: 'Pending Accept (Outside WIP)',
            count: stats.pending_accept_count || 0,
            hint: 'Awaiting HOD handshake',
            tone: 'border-amber-200 bg-amber-50/70 text-amber-900',
          },
          {
            key: 'HOD_WIP',
            label: 'Active HOD WIP',
            count: stats.active_wip_count || 0,
            hint: 'Accepted & assigned stages',
            tone: 'border-sky-200 bg-sky-50/70 text-sky-900',
          },
          {
            key: 'APPROVAL_PENDING',
            label: 'Stage Approval Gate',
            count: stats.approval_pending_count || 0,
            hint: 'Waiting HOD/QC sign-off',
            tone: 'border-purple-200 bg-purple-50/70 text-purple-900',
          },
          {
            key: 'COSTING_PENDING',
            label: 'Costing Pending',
            count: stats.costing_pending_count || 0,
            hint: 'All stages done',
            tone: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
          },
          {
            key: 'ALL',
            label: 'All Workshop Cards',
            count: (bootstrap.job_cards || []).length,
            hint: `${stats.completed_count || 0} completed`,
            tone: 'border-neutral-200 bg-white text-neutral-900',
          },
        ].map((kpi) => (
          <button
            key={kpi.key}
            type="button"
            onClick={() => setQueueFilter(kpi.key)}
            className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${kpi.tone} ${
              queueFilter === kpi.key ? 'ring-2 ring-amber-600/40 shadow-sm' : 'hover:shadow-sm'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{kpi.label}</div>
            <div className="text-2xl font-bold font-mono mt-1">{kpi.count}</div>
            <div className="text-[10px] opacity-75 mt-0.5">{kpi.hint}</div>
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex flex-wrap gap-1 bg-neutral-100 p-1 rounded-xl">
          {[
            { id: 'ALL', label: 'All Queues' },
            { id: 'PENDING_ACCEPT', label: `Pending Accept (${stats.pending_accept_count || 0})` },
            { id: 'HOD_WIP', label: `Active HOD WIP (${stats.active_wip_count || 0})` },
            { id: 'APPROVAL_PENDING', label: `Approvals (${stats.approval_pending_count || 0})` },
            { id: 'COSTING_PENDING', label: `Costing Ready (${stats.costing_pending_count || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setQueueFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                queueFilter === tab.id ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[230px]">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search job #, SKU, NPD REQ, worker..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 focus:bg-white text-xs outline-none"
          />
        </div>
      </div>

      {/* Job Cards Table / Queue */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        {loading && filteredCards.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">Loading Workshop queue...</div>
        ) : filteredCards.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Layers className="w-8 h-8 text-neutral-300 mx-auto" />
            <div className="text-xs font-medium text-neutral-600">No Job Cards in this Workshop queue yet.</div>
            {canCreate && (
              <p className="text-[11px] text-neutral-400">
                Use <b>Open Order → Workshop</b> or <b>New Job Card</b> to push a job into Stage 1 (Pending Accept).
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {filteredCards.map((jc) => {
              const cur = jc.current_stage;
              const imgUrl = Array.isArray(jc.sku_images) && jc.sku_images[0] ? resolveMediaUrl(jc.sku_images[0]) : '';
              return (
                <div key={jc.id} className="p-4 hover:bg-neutral-50/70 transition space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={jc.sku}
                          className="w-12 h-12 rounded-xl object-cover border border-neutral-200 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400 shrink-0">
                          <Package className="w-5 h-5" />
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-sm text-neutral-900">
                            {formatJobNo(jc.job_no || jc.job_card_no)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200">
                            {jc.sku}
                          </span>
                          {jc.npd_request_code && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-purple-50 text-purple-800 border border-purple-200">
                              <GitBranch className="w-3 h-3" /> {jc.npd_request_code}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              jc.status === 'PENDING_ACCEPT'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : jc.status === 'COSTING_PENDING'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : jc.status === 'STAGE_APPROVAL_PENDING'
                                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                                    : jc.status === 'COMPLETED'
                                      ? 'bg-neutral-900 text-white border-neutral-900'
                                      : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}
                          >
                            {jc.status}
                          </span>
                          {!jc.is_hod_wip && jc.status === 'PENDING_ACCEPT' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-100 text-neutral-600 border border-neutral-200">
                              Not counted in HOD WIP
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-neutral-700 font-medium">
                          {jc.item_name || jc.sku}
                          {jc.order_no ? <span className="text-neutral-400"> • Order #{jc.order_no}</span> : null}
                          <span className="text-neutral-400">
                            {' '}
                            • {showClientNames ? jc.client_name : jc.client_code || 'Stock'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 font-mono">
                          <span>Qty: {jc.qty_pcs || 1} pcs</span>
                          <span>Gross: {Number(jc.gross_wt || 0).toFixed(3)}g</span>
                          <span>Net: {Number(jc.net_wt || 0).toFixed(3)}g</span>
                          <span>Purity: {jc.purity_touch || '22K'}</span>
                          {jc.due_date && <span>Due: {fmtDate(jc.due_date)}</span>}
                        </div>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {cur && cur.status === 'PENDING_ACCEPT' && canUpdate && (
                        <button
                          type="button"
                          disabled={busyId === cur.id}
                          onClick={() => handleAcceptStage(cur.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {busyId === cur.id ? 'Accepting...' : `Accept Stage (${cur.process_code})`}
                        </button>
                      )}

                      {cur && ['ACCEPTED_WIP', 'ASSIGNED'].includes(cur.status) && canUpdate && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setWorkerPick(cur.assigned_worker_id || bootstrap.workers?.[0]?.id || '');
                              setAssignModal({ jobCard: jc, stage: cur });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-medium cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            {cur.assigned_worker_name ? `Reassign (${cur.assigned_worker_name})` : 'Assign Worker'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCompleteForm({
                                gross_wt: jc.gross_wt ?? '',
                                net_wt: jc.net_wt ?? '',
                                labour_rate: cur.labour_rate ?? '',
                                notes: '',
                              });
                              setCompleteModal({ jobCard: jc, stage: cur });
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Worker Return / Complete
                          </button>
                        </>
                      )}

                      {cur && cur.status === 'APPROVAL_PENDING' && canUpdate && (
                        <button
                          type="button"
                          onClick={() => {
                            setApprovalNotes('');
                            setApprovalModal({ jobCard: jc, stage: cur });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-semibold cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Review & Approve ({cur.process_code})
                        </button>
                      )}

                      {jc.status === 'COSTING_PENDING' && (
                        <button
                          type="button"
                          onClick={() => onOpenCostingDesk?.(jc.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                        >
                          <ArrowRight className="w-3.5 h-3.5" /> Open in Costing Desk
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Stage Sequence Progress Stepper */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(jc.stages || []).map((st, idx) => {
                      const isCur = cur && st.id === cur.id;
                      const badgeCls = STAGE_BADGE_MAP[st.status] || 'bg-neutral-50 text-neutral-600 border-neutral-200';
                      return (
                        <React.Fragment key={st.id}>
                          <div
                            className={`px-2.5 py-1 rounded-lg border text-[10px] flex items-center gap-1.5 ${badgeCls} ${
                              isCur ? 'ring-2 ring-amber-500/40 font-semibold' : ''
                            }`}
                          >
                            <span className="font-mono font-bold">
                              {st.seq_order}.{st.process_code}
                            </span>
                            <span className="opacity-80">{st.status.replace('_', ' ')}</span>
                            {st.assigned_worker_name && (
                              <span className="text-[9px] bg-white/70 px-1 rounded">{st.assigned_worker_name}</span>
                            )}
                            {st.allow_metal_issue && <span title="Metal & Component Issue Allowed">•M</span>}
                            {st.allow_stone_issue && <span title="Stone / Diamond Issue Allowed">•S</span>}
                            {st.approval_required && <ShieldCheck className="w-3 h-3 text-purple-700" title="Approval Required" />}
                          </div>
                          {idx < (jc.stages || []).length - 1 && (
                            <ArrowRight className="w-3 h-3 text-neutral-300 shrink-0" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Open Order -> Workshop Modal */}
      {openOrdersModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Open Order → Workshop Stage 1</h3>
                <p className="text-[11px] text-neutral-500">
                  Creates Job Cards with ordered stages. Stage 1 starts as PENDING_ACCEPT (not in HOD WIP until accepted).
                </p>
              </div>
              <button type="button" onClick={() => setOpenOrdersModal(false)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {(bootstrap.openable_orders || []).length === 0 ? (
              <div className="py-8 text-center text-neutral-500">No pending production orders left to open.</div>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                {(bootstrap.openable_orders || []).map((ord) => (
                  <div key={ord.id} className="p-3 flex items-center justify-between gap-3 hover:bg-neutral-50">
                    <div>
                      <div className="font-semibold text-neutral-900">
                        Order #{ord.order_no} •{' '}
                        <span className="font-normal text-neutral-600">
                          {showClientNames ? ord.client_name : ord.client_code || 'Stock'}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {ord.items?.map((it) => `${it.sku} (${Math.max(0, Number(it.pcs || 1) - Number(it.assigned_pcs || 0))} pcs pending)`).join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => handleOpenOrder(ord.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45 shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {busyId === ord.id ? 'Opening...' : 'Open to Stage 1'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Job Card Modal */}
      {createModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateJobCard} className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">Create Workshop Job Card</h3>
              <button type="button" onClick={() => setCreateModal(false)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Select SKU BOM *</label>
                <select
                  required
                  value={createForm.sku_id}
                  onChange={(e) => {
                    const bom = (bootstrap.sku_boms || []).find((b) => b.id === e.target.value);
                    setCreateForm((p) => ({
                      ...p,
                      sku_id: e.target.value,
                      sku: bom?.sku || '',
                      gross_wt: bom?.gross_wt ?? '',
                      net_wt: bom?.net_wt ?? '',
                      purity_touch: bom?.fineness || '22K (916)',
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="">Choose active SKU BOM...</option>
                  {(bootstrap.sku_boms || []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.sku} — {b.item_name} ({b.fineness || '22K'}){b.npd_request_id ? ' [NPD Linked]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Qty Pcs *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={createForm.qty_pcs}
                  onChange={(e) => setCreateForm((p) => ({ ...p, qty_pcs: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Purity</label>
                <input
                  type="text"
                  value={createForm.purity_touch}
                  onChange={(e) => setCreateForm((p) => ({ ...p, purity_touch: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Est. Gross Wt (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={createForm.gross_wt}
                  onChange={(e) => setCreateForm((p) => ({ ...p, gross_wt: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Est. Net Metal Wt (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={createForm.net_wt}
                  onChange={(e) => setCreateForm((p) => ({ ...p, net_wt: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Due Date</label>
                <input
                  type="date"
                  value={createForm.due_date}
                  onChange={(e) => setCreateForm((p) => ({ ...p, due_date: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Stage Routing (leave empty to use SKU/default sequence)
                </label>
                <div className="flex flex-wrap gap-1.5 p-2 border border-neutral-200 rounded-lg bg-neutral-50 max-h-28 overflow-y-auto">
                  {(bootstrap.processes || []).map((p) => {
                    const checked = createForm.process_ids.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setCreateForm((prev) => ({
                            ...prev,
                            process_ids: checked
                              ? prev.process_ids.filter((id) => id !== p.id)
                              : [...prev.process_ids, p.id],
                          }))
                        }
                        className={`px-2 py-1 rounded-md text-[11px] font-mono border cursor-pointer ${
                          checked
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white text-neutral-700 border-neutral-200'
                        }`}
                      >
                        {p.code}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateModal(false)} className="px-3.5 py-2 rounded-xl border border-neutral-200 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'CREATE_JC'}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45"
              >
                {busyId === 'CREATE_JC' ? 'Creating...' : 'Create Job Card (Pending Accept)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Worker Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleAssignWorker} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">
                Assign Worker — {formatJobNo(assignModal.jobCard.job_no)} ({assignModal.stage.process_code})
              </h3>
              <button type="button" onClick={() => setAssignModal(null)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Worker / Karigar / Staff *</label>
              <select
                required
                value={workerPick}
                onChange={(e) => setWorkerPick(e.target.value)}
                className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
              >
                <option value="">Select worker...</option>
                {(bootstrap.workers || []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignModal(null)} className="px-3.5 py-2 rounded-xl border border-neutral-200 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === assignModal.stage.id}
                className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-semibold cursor-pointer"
              >
                {busyId === assignModal.stage.id ? 'Assigning...' : 'Assign Worker'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Complete Stage / Worker Return Modal */}
      {completeModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCompleteStage} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">
                Complete Stage — {formatJobNo(completeModal.jobCard.job_no)} ({completeModal.stage.process_code})
              </h3>
              <button type="button" onClick={() => setCompleteModal(null)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-700 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {completeModal.stage.approval_required
                  ? 'This stage has Approval Required checked — completing will move it to APPROVAL_PENDING before next stage.'
                  : 'Completing will immediately advance to the next stage (or COSTING_PENDING if final).'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Return Gross Wt (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={completeForm.gross_wt}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, gross_wt: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Return Net Metal Wt (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={completeForm.net_wt}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, net_wt: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Stage Labour Rate ({completeModal.stage.labour_mode || 'PER_PIECE'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={completeForm.labour_rate}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, labour_rate: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Notes</label>
                <input
                  type="text"
                  value={completeForm.notes}
                  onChange={(e) => setCompleteForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCompleteModal(null)} className="px-3.5 py-2 rounded-xl border border-neutral-200 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === completeModal.stage.id}
                className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-semibold cursor-pointer"
              >
                {busyId === completeModal.stage.id ? 'Completing...' : 'Confirm Return & Complete'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stage Approval Gate Modal */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-purple-700" />
                Stage Approval — {formatJobNo(approvalModal.jobCard.job_no)} ({approvalModal.stage.process_code})
              </h3>
              <button type="button" onClick={() => setApprovalModal(null)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">QC / Approval Remarks</label>
              <textarea
                rows="3"
                placeholder="Inspect weight, setting, finish or specify rework..."
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === approvalModal.stage.id}
                onClick={() => handleApprovalDecision('REJECTED')}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-semibold cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" /> Reject (Back to WIP)
              </button>
              <button
                type="button"
                disabled={busyId === approvalModal.stage.id}
                onClick={() => handleApprovalDecision('APPROVED')}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Approve & Advance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
