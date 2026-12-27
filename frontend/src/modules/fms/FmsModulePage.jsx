import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  GitBranch,
  Plus,
  Play,
  ArrowUp,
  ArrowDown,
  Trash2,
  Check,
  X,
  ArrowRight,
  CornerDownRight,
  Clock,
  CheckCircle2,
  RotateCcw,
  PauseCircle,
  ShieldAlert,
} from 'lucide-react';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { JobCardPanel } from './JobCardPanel.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { FmsTriggersPanel } from './FmsTriggersPanel.jsx';
import { FmsApprovalsPanel } from './FmsApprovalsPanel.jsx';
import { WORKSPACE_ALERTS_REFRESH_EVENT } from '../../components/NotificationBellMenu.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

const STEP_TYPES = [
  { value: 'INTAKE', label: 'Intake / Import' },
  { value: 'ASSIGNMENT', label: 'Job / Assignment' },
  { value: 'CHECKPOINT', label: 'Checkpoints / Tests / Defects' },
  { value: 'APPROVAL', label: 'Review / Approval' },
  { value: 'DISPATCH', label: 'Report / Dispatch' },
  { value: 'STANDARD', label: 'Custom Step' },
];

const OUTCOME_TYPES = [
  { value: 'PROCEED', label: 'Proceed' },
  { value: 'REWORK', label: 'Rework / Return' },
  { value: 'HOLD', label: 'Hold / Escalate' },
  { value: 'COMPLETE', label: 'Complete Flow' },
];

export const FmsModulePage = () => {
  const { activeShop } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canTab } = useModulePermissions('fms');
  const canCreateRun = canTab('runs', 'create');
  const canUpdateRun = canTab('runs', 'update');
  const canCreateBuilder = canTab('builder', 'create');
  const canUpdateBuilder = canTab('builder', 'update');
  const canDeleteBuilder = canTab('builder', 'delete');
  const canCreateTriggers = canTab('triggers', 'create');
  const canUpdateTriggers = canTab('triggers', 'update');
  const canDeleteTriggers = canTab('triggers', 'delete');
  const urlTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    ['runs', 'builder', 'triggers', 'approvals'].includes(urlTabParam) ? urlTabParam : 'runs'
  );
  const [flows, setFlows] = useState([]);
  const [runs, setRuns] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Builder state
  const [selectedFlowId, setSelectedFlowId] = useState(null);
  const [builderForm, setBuilderForm] = useState(null);
  const [savingFlow, setSavingFlow] = useState(false);

  // New Flow Modal
  const [isNewFlowModalOpen, setIsNewFlowModalOpen] = useState(false);
  const [newFlowForm, setNewFlowForm] = useState({
    name: '',
    category: 'QC Inspection',
    description: '',
    template: 'qc_inspection',
  });

  // Start Run Modal
  const [isStartRunModalOpen, setIsStartRunModalOpen] = useState(false);
  const [runForm, setRunForm] = useState({
    flow_id: '',
    record_ref: '',
    record_title: '',
    client_or_party: '',
    initial_notes: '',
  });

  // Selected Run Detail
  const [activeRunDetail, setActiveRunDetail] = useState(null);
  const [advanceNotes, setAdvanceNotes] = useState('');
  const [advanceDefects, setAdvanceDefects] = useState(0);
  const [advancing, setAdvancing] = useState(false);

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadAll = async (preserveFlowId = selectedFlowId, preserveRunId = activeRunDetail?.run?.id) => {
    setLoading(true);
    try {
      const [flowsRes, runsRes, invRes] = await Promise.all([
        apiRequest('/fms/flows'),
        apiRequest('/fms/runs'),
        apiRequest('/inventory').catch(() => ({ success: false, items: [] })),
      ]);

      if (flowsRes.success) {
        const loadedFlows = flowsRes.flows || [];
        setFlows(loadedFlows);
        const targetFlow =
          loadedFlows.find((f) => f.id === preserveFlowId) || loadedFlows[0] || null;
        if (targetFlow) {
          setSelectedFlowId(targetFlow.id);
          setBuilderForm(JSON.parse(JSON.stringify(targetFlow)));
        }
        if (loadedFlows.length > 0 && !runForm.flow_id) {
          setRunForm((prev) => ({ ...prev, flow_id: loadedFlows[0].id }));
        }
      }

      if (runsRes.success) {
        const loadedRuns = runsRes.runs || [];
        setRuns(loadedRuns);
        const targetRunId = preserveRunId || searchParams.get('run') || loadedRuns[0]?.id;
        if (targetRunId) {
          await loadRunDetail(targetRunId);
        } else {
          setActiveRunDetail(null);
        }
      }

      if (invRes.success) {
        setInventoryItems(invRes.items || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load flow management data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadRunDetail = async (runId) => {
    try {
      const res = await apiRequest(`/fms/runs/${runId}`);
      if (res.success) {
        setActiveRunDetail({
          run: res.run,
          steps: res.steps || [],
          logs: res.logs || [],
        });
      }
    } catch (err) {
      console.error('Failed to load run detail:', err);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const nextTab = searchParams.get('tab');
    if (nextTab === 'dashboard') {
      setActiveTab('runs');
    } else if (nextTab && ['runs', 'builder', 'triggers', 'approvals'].includes(nextTab)) {
      setActiveTab(nextTab);
    }
    const nextRunId = searchParams.get('run');
    if (nextRunId && String(nextRunId) !== String(activeRunDetail?.run?.id || '')) {
      loadRunDetail(nextRunId);
    }
  }, [searchParams]);

  // Select flow in Builder
  const handleSelectFlow = (flow) => {
    setSelectedFlowId(flow.id);
    setBuilderForm(JSON.parse(JSON.stringify(flow)));
  };

  // Create Flow
  const handleCreateFlow = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/fms/flows', {
        method: 'POST',
        body: JSON.stringify(newFlowForm),
      });
      if (res.success) {
        setIsNewFlowModalOpen(false);
        setNewFlowForm({
          name: '',
          category: 'QC Inspection',
          description: '',
          template: 'qc_inspection',
        });
        showFeedback(res.message || 'Flow created.');
        setActiveTab('builder');
        await loadAll(res.flow.id, activeRunDetail?.run?.id);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to create flow', 'error');
    }
  };

  const handleDeleteFlow = async (flow) => {
    if (!window.confirm(`Delete flow "${flow.name}" and its run history?`)) return;
    try {
      await apiRequest(`/fms/flows/${flow.id}`, { method: 'DELETE' });
      showFeedback(`Deleted "${flow.name}".`);
      await loadAll(null, null);
    } catch (err) {
      showFeedback(err.message || 'Failed to delete flow', 'error');
    }
  };

  // Builder Step Manipulation
  const handleAddStep = () => {
    if (!builderForm) return;
    const tempId = `temp-step-${Date.now()}`;
    const newStep = {
      id: tempId,
      step_order: builderForm.steps.length + 1,
      title: `Stage ${builderForm.steps.length + 1}`,
      description: '',
      owner_name: '',
      owner_role: 'STAFF',
      sla_hours: 12,
      step_type: 'STANDARD',
      branches: [
        {
          id: `${tempId}-b1`,
          label: 'Proceed',
          condition: '',
          target_step_id: '__COMPLETE__',
          outcome_type: 'COMPLETE',
        },
      ],
    };
    setBuilderForm({
      ...builderForm,
      steps: [...builderForm.steps, newStep],
    });
  };

  const handleMoveStep = (index, direction) => {
    const nextSteps = [...builderForm.steps];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= nextSteps.length) return;
    const [moved] = nextSteps.splice(index, 1);
    nextSteps.splice(targetIdx, 0, moved);
    setBuilderForm({
      ...builderForm,
      steps: nextSteps.map((s, idx) => ({ ...s, step_order: idx + 1 })),
    });
  };

  const handleRemoveStep = (stepId) => {
    const filtered = builderForm.steps.filter((s) => s.id !== stepId);
    const cleaned = filtered.map((s, idx) => ({
      ...s,
      step_order: idx + 1,
      branches: (s.branches || []).map((b) =>
        b.target_step_id === stepId ? { ...b, target_step_id: '__COMPLETE__' } : b
      ),
    }));
    setBuilderForm({ ...builderForm, steps: cleaned });
  };

  const handleStepFieldChange = (stepId, field, value) => {
    setBuilderForm({
      ...builderForm,
      steps: builderForm.steps.map((s) => (s.id === stepId ? { ...s, [field]: value } : s)),
    });
  };

  const handleAddBranch = (stepId) => {
    setBuilderForm({
      ...builderForm,
      steps: builderForm.steps.map((s, idx) => {
        if (s.id !== stepId) return s;
        const nextStep = builderForm.steps[idx + 1];
        const newBr = {
          id: `br-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: 'New Branch',
          condition: '',
          target_step_id: nextStep ? nextStep.id : '__COMPLETE__',
          outcome_type: nextStep ? 'PROCEED' : 'COMPLETE',
        };
        return { ...s, branches: [...(s.branches || []), newBr] };
      }),
    });
  };

  const handleBranchChange = (stepId, branchId, field, value) => {
    setBuilderForm({
      ...builderForm,
      steps: builderForm.steps.map((s) => {
        if (s.id !== stepId) return s;
        return {
          ...s,
          branches: (s.branches || []).map((b) =>
            b.id === branchId ? { ...b, [field]: value } : b
          ),
        };
      }),
    });
  };

  const handleRemoveBranch = (stepId, branchId) => {
    setBuilderForm({
      ...builderForm,
      steps: builderForm.steps.map((s) =>
        s.id === stepId
          ? { ...s, branches: (s.branches || []).filter((b) => b.id !== branchId) }
          : s
      ),
    });
  };

  const handleSaveBuilder = async () => {
    if (!builderForm) return;
    setSavingFlow(true);
    try {
      const res = await apiRequest(`/fms/flows/${builderForm.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: builderForm.name,
          category: builderForm.category,
          description: builderForm.description,
          is_active: builderForm.is_active,
          steps: builderForm.steps,
        }),
      });
      if (res.success) {
        showFeedback('Flow and branching rules saved.');
        await loadAll(res.flow.id, activeRunDetail?.run?.id);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to save flow', 'error');
    } finally {
      setSavingFlow(false);
    }
  };

  // Start Run
  const handleStartRun = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/fms/runs', {
        method: 'POST',
        body: JSON.stringify(runForm),
      });
      if (res.success) {
        setIsStartRunModalOpen(false);
        setRunForm({
          flow_id: flows[0]?.id || '',
          record_ref: '',
          record_title: '',
          client_or_party: '',
          initial_notes: '',
        });
        setActiveTab('runs');
        showFeedback(res.message);
        await loadAll(selectedFlowId, res.run_id);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to start flow run', 'error');
    }
  };

  // Execute branch transition on Run
  const handleAdvanceRun = async (branchId) => {
    if (!activeRunDetail?.run) return;
    setAdvancing(true);
    try {
      const res = await apiRequest(`/fms/runs/${activeRunDetail.run.id}/advance`, {
        method: 'POST',
        body: JSON.stringify({
          branch_id: branchId,
          notes: advanceNotes,
          defects_count: advanceDefects,
        }),
      });
      if (res.success) {
        setAdvanceNotes('');
        setAdvanceDefects(0);
        if (res.approval_required) {
          showFeedback(res.message || 'Stage advance paused pending confirmation gate.', 'warning');
        } else {
          showFeedback(res.message);
        }
        window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
        await loadAll(selectedFlowId, activeRunDetail.run.id);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to advance run', 'error');
    } finally {
      setAdvancing(false);
    }
  };

  const getStatusStyle = (status) => {
    switch (status) {
      case 'COMPLETED':
        return 'text-emerald-700';
      case 'PENDING_APPROVAL':
        return 'text-amber-800';
      case 'REWORK':
        return 'text-amber-700';
      case 'ON_HOLD':
        return 'text-rose-700';
      default:
        return 'text-neutral-700';
    }
  };

  const currentRun = activeRunDetail?.run;
  const runSteps = activeRunDetail?.steps || [];
  const runLogs = activeRunDetail?.logs || [];
  const currentRunStep = runSteps.find((s) => s.id === currentRun?.current_step_id);

  return (
    <ModuleShell
      moduleName="Flow Chart Management"
      navItems={MODULE_NAV_CONFIG.fms}
      activeTab={activeTab}
      onTabChange={(t) => {
        const normalized = t === 'dashboard' ? 'runs' : t;
        setActiveTab(normalized);
        setSearchParams({ tab: normalized });
      }}
    >

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Build custom process flows with branching outcomes and execute tracked runs.
          </p>
          {activeShop?.is_manufacturing_enabled && (
            <Link
              to="/production"
              className="px-3.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-xs font-medium hover:bg-amber-100"
            >
              Open in Production &rarr;
            </Link>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {canCreateBuilder && (
              <button
                onClick={() => setIsNewFlowModalOpen(true)}
                className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-neutral-500" />
                <span>New Flow</span>
              </button>
            )}

            {canCreateRun && (
              <button
                onClick={() => {
                  if (flows.length > 0 && !runForm.flow_id) {
                    setRunForm((prev) => ({ ...prev, flow_id: flows[0].id }));
                  }
                  setIsStartRunModalOpen(true);
                }}
                className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Flow Run</span>
              </button>
            )}
          </div>
        </div>

        {/* Feedback */}
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: FLOW EXECUTION & RUN VIEW */}
        {activeTab === 'runs' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Runs List */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-neutral-200 overflow-hidden h-fit">
              <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  Tracked Runs
                </h2>
                {canCreateRun && (
                  <button
                    onClick={() => setIsStartRunModalOpen(true)}
                    className="text-xs font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    + New Run
                  </button>
                )}
              </div>

              {loading ? (
                <div className="p-8 text-center text-xs text-neutral-400">Loading runs...</div>
              ) : runs.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-xs text-neutral-500">No flow runs started yet.</p>
                  {canCreateRun && (
                    <button
                      onClick={() => setIsStartRunModalOpen(true)}
                      className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer"
                    >
                      Start First QC / Flow Run
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {runs.map((r) => {
                    const isSelected = currentRun?.id === r.id;
                    return (
                      <button
                        key={r.id}
                        onClick={() => loadRunDetail(r.id)}
                        className={`w-full text-left p-4 transition-colors cursor-pointer block ${
                          isSelected ? 'bg-amber-50/50' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-medium text-neutral-700">{r.record_ref}</span>
                          <span className={`font-medium ${getStatusStyle(r.status)}`}>
                            {r.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-neutral-900 mt-1 truncate">
                          {r.record_title}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-1 truncate">
                          {r.flow_name} • {r.status === 'COMPLETED' ? 'Completed' : `Stage: ${r.current_step_title || '—'}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Run Execution Panel */}
            <div className="lg:col-span-8 space-y-6">
              {!currentRun ? (
                <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-3">
                  <GitBranch className="w-8 h-8 text-neutral-300 mx-auto" />
                  <h3 className="text-sm font-semibold text-neutral-900">Select or Start a Flow Run</h3>
                  <p className="text-xs text-neutral-500 max-w-md mx-auto">
                    Start a run on any inventory SKU, QC inspection batch, or custom client job to move across steps and follow branching rules.
                  </p>
                </div>
              ) : (
                <>
                  {/* Run Header & Visual Stage Path */}
                  <div className="bg-white rounded-2xl border border-neutral-200 p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-neutral-500">
                          <span className="font-mono font-medium text-neutral-800">{currentRun.record_ref}</span>
                          <span>•</span>
                          <span>{currentRun.flow_name}</span>
                          {currentRun.client_or_party && (
                            <>
                              <span>•</span>
                              <span>{currentRun.client_or_party}</span>
                            </>
                          )}
                        </div>
                        <h2 className="text-lg font-bold text-neutral-900 font-serif mt-1">
                          {currentRun.record_title}
                        </h2>
                        <AuditBadge variant="inline" record={currentRun} className="mt-1" />
                      </div>

                      <span
                        className={`text-xs font-semibold px-3 py-1 rounded-lg border border-neutral-200 bg-neutral-50 self-start sm:self-center ${getStatusStyle(
                          currentRun.status
                        )}`}
                      >
                        {currentRun.status.replace('_', ' ')}
                      </span>
                    </div>

                    {/* Visual Flow Stepper */}
                    <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                      {runSteps.map((st, idx) => {
                        const isCurrent = currentRun.current_step_id === st.id;
                        const wasVisited = runLogs.some((l) => l.to_step_id === st.id || l.from_step_id === st.id);
                        return (
                          <React.Fragment key={st.id}>
                            <div
                              className={`min-w-[140px] flex-1 p-3 rounded-xl border text-xs transition-colors ${
                                isCurrent
                                  ? 'border-amber-700 bg-amber-50/50 text-neutral-900'
                                  : wasVisited || currentRun.status === 'COMPLETED'
                                  ? 'border-neutral-200 bg-neutral-50 text-neutral-700'
                                  : 'border-neutral-200/70 bg-white text-neutral-400'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                                <span>Step {st.step_order}</span>
                                {isCurrent && <span className="text-amber-700 font-semibold">Current</span>}
                              </div>
                              <div className="font-semibold truncate" title={st.title}>
                                {st.title}
                              </div>
                              <div className="text-[10px] opacity-75 mt-0.5 truncate">
                                {st.owner_role} • {st.sla_hours}h SLA
                              </div>
                            </div>
                            {idx < runSteps.length - 1 && (
                              <div className="flex items-center text-neutral-300 flex-shrink-0">
                                <ArrowRight className="w-3.5 h-3.5" />
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>

                  {/* Current Step Execution & Branch Decision Card */}
                  {currentRun.status === 'COMPLETED' ? (
                    <div className="bg-white rounded-2xl border border-neutral-200 p-6 flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-900">Flow Run Completed</h3>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          Completed {currentRun.completed_at ? new Date(currentRun.completed_at).toLocaleString() : ''}. Review full step history below.
                        </p>
                      </div>
                    </div>
                  ) : currentRunStep ? (
                    <div className="bg-white rounded-2xl border border-neutral-200 p-6 space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-4 border-b border-neutral-100">
                        <div>
                          <span className="text-[11px] font-medium text-amber-700 uppercase tracking-wider">
                            Active Stage • Step {currentRunStep.step_order}
                          </span>
                          <h3 className="text-base font-semibold text-neutral-900 mt-0.5">
                            {currentRunStep.title}
                          </h3>
                          {currentRunStep.description && (
                            <p className="text-xs text-neutral-500 mt-1">
                              {currentRunStep.description}
                            </p>
                          )}
                        </div>
                        <div className="text-xs text-neutral-500 flex items-center gap-3 flex-shrink-0">
                          <span>Owner: {currentRunStep.owner_name || currentRunStep.owner_role}</span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {currentRunStep.sla_hours}h SLA
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                        {currentRun.status === 'PENDING_APPROVAL' && (
                          <div className="sm:col-span-4 px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              <ShieldAlert className="w-4 h-4 text-amber-700" />
                              This run is awaiting confirmation gate approval before moving forward.
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('approvals');
                                setSearchParams({ tab: 'approvals' });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
                            >
                              Open Approvals &amp; Alerts
                            </button>
                          </div>
                        )}
                        <div className="sm:col-span-3">
                          <label className="block font-medium text-neutral-700 mb-1">
                            Inspection / Stage Notes
                          </label>
                          <textarea
                            rows={2}
                            value={advanceNotes}
                            onChange={(e) => setAdvanceNotes(e.target.value)}
                            placeholder="Record test readings, observations, defect details, or approval remarks..."
                            className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">
                            Defects Found
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={advanceDefects}
                            onChange={(e) => setAdvanceDefects(e.target.value)}
                            className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                          />
                        </div>
                      </div>

                      {/* Branch Action Buttons */}
                      <div className="space-y-2.5 pt-2">
                        <span className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider block">
                          Choose Outcome & Next Branch Path
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {(Array.isArray(currentRunStep.branches) && currentRunStep.branches.length > 0
                            ? currentRunStep.branches
                            : [{ id: 'default-next', label: 'Complete Step & Continue', condition: 'Move to next sequential step', target_step_id: runSteps[runSteps.findIndex((s) => s.id === currentRunStep.id) + 1]?.id || '__COMPLETE__', outcome_type: 'PROCEED' }]
                          ).map((br) => {
                            const targetStep = runSteps.find((s) => s.id === br.target_step_id);
                            const targetLabel =
                              br.target_step_id === '__COMPLETE__' || br.outcome_type === 'COMPLETE'
                                ? 'Complete Flow'
                                : targetStep
                                ? `Step ${targetStep.step_order}: ${targetStep.title}`
                                : 'Next Step';

                            const isRework = br.outcome_type === 'REWORK';
                            const isHold = br.outcome_type === 'HOLD';

                            return (
                              <button
                                key={br.id}
                                type="button"
                                disabled={advancing || !canUpdateRun}
                                onClick={() => handleAdvanceRun(br.id)}
                                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 flex items-start justify-between gap-3 ${
                                  isRework
                                    ? 'border-amber-300 bg-amber-50/40 hover:bg-amber-50 text-neutral-900'
                                    : isHold
                                    ? 'border-rose-200 bg-rose-50/40 hover:bg-rose-50 text-neutral-900'
                                    : 'border-neutral-200 bg-white hover:border-amber-700 hover:bg-neutral-50 text-neutral-900'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold flex items-center gap-1.5">
                                    {isRework ? (
                                      <RotateCcw className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" />
                                    ) : isHold ? (
                                      <PauseCircle className="w-3.5 h-3.5 text-rose-700 flex-shrink-0" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" />
                                    )}
                                    <span>{br.label}</span>
                                  </div>
                                  {br.condition && (
                                    <p className="text-[11px] text-neutral-500 mt-1">{br.condition}</p>
                                  )}
                                  <div className="text-[11px] text-amber-800 font-medium mt-1.5 flex items-center gap-1">
                                    <CornerDownRight className="w-3 h-3" />
                                    <span>{targetLabel}</span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Run History / Audit Log */}
                  <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                    <div className="px-6 py-4 border-b border-neutral-100">
                      <h3 className="text-sm font-semibold text-neutral-900">Step History & Branch Log</h3>
                    </div>

                    <div className="divide-y divide-neutral-100 text-xs">
                      {runLogs.map((log) => (
                        <div key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-neutral-900">{log.outcome_label}</span>
                              <span className="text-neutral-400">•</span>
                              <span className="text-neutral-600">
                                {log.from_step_title} &rarr; {log.to_step_title}
                              </span>
                              {log.defects_count > 0 && (
                                <span className="text-rose-700 font-medium">
                                  ({log.defects_count} defect{log.defects_count > 1 ? 's' : ''})
                                </span>
                              )}
                            </div>
                            {log.notes && (
                              <p className="text-neutral-500 mt-1">{log.notes}</p>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-400 text-left sm:text-right flex-shrink-0">
                            <div>{log.performed_by_name}</div>
                            <div>{new Date(log.created_at).toLocaleString()}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  {activeShop?.is_manufacturing_enabled && currentRun && (
                    <JobCardPanel
                      runId={currentRun.id}
                      currentStageName={currentRunStep?.step_name || 'Stage'}
                      stages={runSteps}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: FLOW BUILDER & STEP CONFIGURATION */}
        {activeTab === 'builder' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Flow Selector */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-neutral-200 p-4 space-y-2 h-fit">
              <div className="flex items-center justify-between px-2 pb-2 border-b border-neutral-100">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  Saved Flows
                </h2>
                {canCreateBuilder && (
                  <button
                    onClick={() => setIsNewFlowModalOpen(true)}
                    className="text-xs font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    + Create
                  </button>
                )}
              </div>

              {flows.map((f) => (
                <div
                  key={f.id}
                  onClick={() => handleSelectFlow(f)}
                  className={`p-3 rounded-xl border text-xs cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                    selectedFlowId === f.id
                      ? 'border-amber-700/50 bg-amber-50/50 text-neutral-900'
                      : 'border-transparent hover:bg-neutral-50 text-neutral-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{f.name}</div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {f.category} • {(f.steps || []).length} steps
                    </div>
                    <AuditBadge variant="table" record={f} className="mt-1" />
                  </div>

                  {flows.length > 1 && canDeleteBuilder && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFlow(f);
                      }}
                      className="p-1 text-neutral-400 hover:text-rose-700 rounded cursor-pointer"
                      title="Delete flow"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Flow Editor */}
            <div className="lg:col-span-8 space-y-6">
              {builderForm && (
                <>
                  {/* Flow Metadata */}
                  <div className="bg-white rounded-2xl border border-neutral-200 p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100">
                      <div>
                        <h2 className="text-base font-semibold text-neutral-900">
                          Configure Flow & Branching
                        </h2>
                        <AuditBadge variant="inline" record={builderForm} className="mt-1" />
                      </div>
                      {canUpdateBuilder && (
                        <button
                          type="button"
                          onClick={handleSaveBuilder}
                          disabled={savingFlow}
                          className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50 self-start"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{savingFlow ? 'Saving...' : 'Save Flow'}</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">Flow Name *</label>
                        <input
                          type="text"
                          value={builderForm.name}
                          onChange={(e) => setBuilderForm({ ...builderForm, name: e.target.value })}
                          className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">Category</label>
                        <MasterSelect
                          moduleKey="fms"
                          masterType="fms_category"
                          value={builderForm.category || ''}
                          onChange={(val) => setBuilderForm({ ...builderForm, category: val })}
                          placeholder="Select workflow category..."
                        />
                      </div>
                    </div>

                    <div className="text-xs">
                      <label className="block font-medium text-neutral-700 mb-1">Description</label>
                      <input
                        type="text"
                        value={builderForm.description || ''}
                        onChange={(e) => setBuilderForm({ ...builderForm, description: e.target.value })}
                        className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                      />
                    </div>

                    {/* Visual Flow Chart Overview */}
                    <div className="pt-3 border-t border-neutral-100">
                      <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider block mb-3">
                        Flow Chart Map
                      </span>
                      <div className="flex items-stretch gap-2 overflow-x-auto pb-2">
                        {builderForm.steps.map((st, idx) => (
                          <React.Fragment key={st.id}>
                            <div className="min-w-[165px] p-3 rounded-xl border border-neutral-200 bg-neutral-50 text-xs space-y-1.5 flex-shrink-0">
                              <div className="text-[10px] font-mono text-neutral-500">
                                Step {idx + 1} • {st.owner_role}
                              </div>
                              <div className="font-semibold text-neutral-900 truncate">{st.title}</div>
                              <div className="space-y-1 pt-1 border-t border-neutral-200/70">
                                {(st.branches || []).map((b) => {
                                  const targetIdx = builderForm.steps.findIndex((x) => x.id === b.target_step_id);
                                  const destText =
                                    b.target_step_id === '__COMPLETE__'
                                      ? 'Complete'
                                      : targetIdx >= 0
                                      ? `Step ${targetIdx + 1}`
                                      : 'Next';
                                  return (
                                    <div key={b.id} className="text-[10px] text-neutral-600 flex items-center justify-between gap-1">
                                      <span className="truncate">{b.label}</span>
                                      <span className="font-mono text-amber-800 flex-shrink-0">&rarr; {destText}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                            {idx < builderForm.steps.length - 1 && (
                              <div className="flex items-center text-neutral-300 flex-shrink-0">
                                <ArrowRight className="w-3.5 h-3.5" />
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Step Editors */}
                  <div className="space-y-4">
                    {builderForm.steps.map((step, idx) => (
                      <div
                        key={step.id}
                        className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4 text-xs"
                      >
                        <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-lg bg-neutral-900 text-white font-mono text-[11px] flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <span className="font-semibold text-neutral-900 text-sm">{step.title}</span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveStep(idx, -1)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === builderForm.steps.length - 1}
                              onClick={() => handleMoveStep(idx, 1)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            {builderForm.steps.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveStep(step.id)}
                                className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                title="Remove Step"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block font-medium text-neutral-700 mb-1">Step Title *</label>
                            <input
                              type="text"
                              value={step.title}
                              onChange={(e) => handleStepFieldChange(step.id, 'title', e.target.value)}
                              className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                            />
                          </div>

                          <div>
                            <label className="block font-medium text-neutral-700 mb-1">Stage Type</label>
                            <select
                              value={step.step_type || 'STANDARD'}
                              onChange={(e) => handleStepFieldChange(step.id, 'step_type', e.target.value)}
                              className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                            >
                              {STEP_TYPES.map((t) => (
                                <option key={t.value} value={t.value}>{t.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block font-medium text-neutral-700 mb-1">Owner Name</label>
                            <input
                              type="text"
                              value={step.owner_name || ''}
                              onChange={(e) => handleStepFieldChange(step.id, 'owner_name', e.target.value)}
                              placeholder="e.g. QC Inspector"
                              className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                            />
                          </div>

                          <div>
                            <label className="block font-medium text-neutral-700 mb-1">Assigned Role</label>
                            <select
                              value={step.owner_role || 'STAFF'}
                              onChange={(e) => handleStepFieldChange(step.id, 'owner_role', e.target.value)}
                              className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                            >
                              <option value="ADMIN">Admin</option>
                              <option value="SENIOR_HR">Senior HR</option>
                              <option value="JUNIOR_HR">Junior HR</option>
                              <option value="STAFF">Staff</option>
                            </select>
                          </div>

                          <div>
                            <label className="block font-medium text-neutral-700 mb-1">SLA (Hours)</label>
                            <input
                              type="number"
                              min="1"
                              value={step.sla_hours || 24}
                              onChange={(e) => handleStepFieldChange(step.id, 'sla_hours', e.target.value)}
                              className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">Step Description / Checklist</label>
                          <input
                            type="text"
                            value={step.description || ''}
                            onChange={(e) => handleStepFieldChange(step.id, 'description', e.target.value)}
                            placeholder="Instructions or checkpoint criteria..."
                            className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                          />
                        </div>

                        {/* Branching Rules */}
                        <div className="pt-3 border-t border-neutral-100 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                              Branching Paths & Outcomes
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddBranch(step.id)}
                              className="text-xs font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                            >
                              + Add Branch
                            </button>
                          </div>

                          {(step.branches || []).map((br) => (
                            <div
                              key={br.id}
                              className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                            >
                              <div className="sm:col-span-3">
                                <input
                                  type="text"
                                  value={br.label}
                                  onChange={(e) => handleBranchChange(step.id, br.id, 'label', e.target.value)}
                                  placeholder="Outcome Label"
                                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs"
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <input
                                  type="text"
                                  value={br.condition || ''}
                                  onChange={(e) => handleBranchChange(step.id, br.id, 'condition', e.target.value)}
                                  placeholder="Condition (optional)"
                                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs"
                                />
                              </div>

                              <div className="sm:col-span-2">
                                <select
                                  value={br.outcome_type || 'PROCEED'}
                                  onChange={(e) => handleBranchChange(step.id, br.id, 'outcome_type', e.target.value)}
                                  className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs"
                                >
                                  {OUTCOME_TYPES.map((ot) => (
                                    <option key={ot.value} value={ot.value}>{ot.label}</option>
                                  ))}
                                </select>
                              </div>

                              <div className="sm:col-span-3">
                                <select
                                  value={br.target_step_id}
                                  onChange={(e) => handleBranchChange(step.id, br.id, 'target_step_id', e.target.value)}
                                  className="w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs"
                                >
                                  {builderForm.steps.map((targetSt, tIdx) => (
                                    <option key={targetSt.id} value={targetSt.id}>
                                      &rarr; Step {tIdx + 1}: {targetSt.title}
                                    </option>
                                  ))}
                                  <option value="__COMPLETE__">&rarr; Complete Flow</option>
                                </select>
                              </div>

                              <div className="sm:col-span-1 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveBranch(step.id, br.id)}
                                  className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                                  title="Remove branch"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={handleAddStep}
                      className="w-full py-3 rounded-2xl border border-dashed border-neutral-300 hover:border-amber-700 text-xs font-medium text-neutral-600 hover:text-amber-800 bg-white transition-colors cursor-pointer"
                    >
                      + Add Custom Step
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: TRIGGERS & ACTIONS BUILDER */}
        {activeTab === 'triggers' && (
          <FmsTriggersPanel
            canCreate={canCreateTriggers}
            canUpdate={canUpdateTriggers}
            canDelete={canDeleteTriggers}
            onNotify={showFeedback}
          />
        )}

        {/* TAB 4: APPROVALS & ALERTS */}
        {activeTab === 'approvals' && (
          <FmsApprovalsPanel
            onNotify={showFeedback}
            onDecisionApplied={async () => {
              await loadAll(selectedFlowId, activeRunDetail?.run?.id);
            }}
          />
        )}
      </main>

      {/* New Flow Modal */}
      {isNewFlowModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Create New Flow</h3>
              <button onClick={() => setIsNewFlowModalOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateFlow} className="pt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Flow Name *</label>
                <input
                  type="text"
                  required
                  value={newFlowForm.name}
                  onChange={(e) => setNewFlowForm({ ...newFlowForm, name: e.target.value })}
                  placeholder="e.g. Custom Bridal Commission Flow"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Starter Template</label>
                <select
                  value={newFlowForm.template}
                  onChange={(e) => setNewFlowForm({ ...newFlowForm, template: e.target.value })}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                >
                  <option value="qc_inspection">QC Inspection Stages (5 Steps + Pass/Rework/Hold Branches)</option>
                  <option value="blank">Custom Blank Flow (2 Starter Steps)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Category</label>
                <MasterSelect
                  moduleKey="fms"
                  masterType="fms_category"
                  value={newFlowForm.category}
                  onChange={(val) => setNewFlowForm({ ...newFlowForm, category: val })}
                  placeholder="Select workflow category..."
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Description</label>
                <input
                  type="text"
                  value={newFlowForm.description}
                  onChange={(e) => setNewFlowForm({ ...newFlowForm, description: e.target.value })}
                  placeholder="Brief summary of this workflow"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setIsNewFlowModalOpen(false)} className="px-4 py-2 text-neutral-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                  Create Flow
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Start Run Modal */}
      {isStartRunModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Start Flow Run</h3>
              <button onClick={() => setIsStartRunModalOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleStartRun} className="pt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Select Workflow *</label>
                <select
                  required
                  value={runForm.flow_id}
                  onChange={(e) => setRunForm({ ...runForm, flow_id: e.target.value })}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                >
                  {flows.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({(f.steps || []).length} steps)
                    </option>
                  ))}
                </select>
              </div>

              {inventoryItems.length > 0 && (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Quick-Fill from Inventory (Optional)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const picked = inventoryItems.find((it) => it.id === e.target.value);
                      if (picked) {
                        setRunForm((prev) => ({
                          ...prev,
                          record_ref: picked.sku,
                          record_title: picked.name,
                        }));
                      }
                    }}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    <option value="">-- Choose an inventory SKU or enter manually --</option>
                    {inventoryItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.sku} — {it.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Record / Job Ref *</label>
                  <input
                    type="text"
                    required
                    value={runForm.record_ref}
                    onChange={(e) => setRunForm({ ...runForm, record_ref: e.target.value })}
                    placeholder="e.g. QC-2026-01 or SKU"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Client / Vendor</label>
                  <input
                    type="text"
                    value={runForm.client_or_party}
                    onChange={(e) => setRunForm({ ...runForm, client_or_party: e.target.value })}
                    placeholder="e.g. Jaipur Bullion"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Item / Job Title *</label>
                <input
                  type="text"
                  required
                  value={runForm.record_title}
                  onChange={(e) => setRunForm({ ...runForm, record_title: e.target.value })}
                  placeholder="e.g. 22K Bridal Choker Batch QC"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Initial Notes</label>
                <input
                  type="text"
                  value={runForm.initial_notes}
                  onChange={(e) => setRunForm({ ...runForm, initial_notes: e.target.value })}
                  placeholder="Optional intake remarks..."
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setIsStartRunModalOpen(false)} className="px-4 py-2 text-neutral-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                  Start Run
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
