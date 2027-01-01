import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileCode2,
  FileImage,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  SkipForward,
  Upload,
  XCircle,
} from 'lucide-react';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest, getAuthToken } from '../../services/api.js';
import {
  NPD_CAD_FLOW_MODES,
  NPD_MEDIA_KINDS,
  NPD_SOURCE_TYPES,
  getNpdFieldPolicy,
  hasExplicitNpdCostingRbac,
} from '../../utils/npdFieldPolicy.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const MEDIA_KIND_LABELS = {
  REFERENCE: { label: 'Reference Images', desc: 'Moodboards, sketches & client inspiration' },
  COREL_SOURCE: { label: 'Corel / 2D Source', desc: 'Vector drawings (.cdr, .ai, .pdf, .svg)' },
  CAD_3D: { label: 'CAD 3D Models', desc: '3D geometry files (.3dm, .stl, .step, .obj)' },
  RENDER: { label: 'Photoreal Renders', desc: '3D turntable & stone-set renders' },
};

const STATUS_BADGE = {
  DRAFT: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  PENDING_DESIGN: 'bg-amber-50 text-amber-800 border-amber-200',
  CHANGES_REQUESTED: 'bg-orange-50 text-orange-800 border-orange-200',
  DESIGN_APPROVED: 'bg-sky-50 text-sky-800 border-sky-200',
  PENDING_STONE: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  CAD_IN_PROGRESS: 'bg-purple-50 text-purple-800 border-purple-200',
  PENDING_CAD: 'bg-teal-50 text-teal-800 border-teal-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-800 border-rose-200',
};

export const NpdWorkspacePage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [request, setRequest] = useState(null);
  const [media, setMedia] = useState([]);
  const [actions, setActions] = useState([]);
  const [approvalMatrix, setApprovalMatrix] = useState({ design_rules: [], cad_rules: [] });
  const [serverPolicy, setServerPolicy] = useState(null);
  const [bootstrap, setBootstrap] = useState({ skus: [], orders: [] });

  // Editable request form
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  // Media upload state
  const [activeMediaKind, setActiveMediaKind] = useState('REFERENCE');
  const [uploadNotes, setUploadNotes] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [externalDriveId, setExternalDriveId] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Stage transition / Review state
  const [stoneNotes, setStoneNotes] = useState('');
  const [cadNotes, setCadNotes] = useState('');
  const [feasibilityNotes, setFeasibilityNotes] = useState('');
  const [submittingStage, setSubmittingStage] = useState(false);
  const [deciding, setDeciding] = useState(false);

  const showToast = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadWorkspace = async () => {
    setLoading(true);
    setError('');
    try {
      const [detailRes, bootRes] = await Promise.all([
        apiRequest(`/manufacturing/npd/requests/${encodeURIComponent(id)}`),
        apiRequest('/manufacturing/npd/bootstrap').catch(() => null),
      ]);

      if (detailRes?.success && detailRes.request) {
        const reqRow = detailRes.request;
        setRequest(reqRow);
        setMedia(detailRes.media || []);
        setActions(detailRes.actions || []);
        setApprovalMatrix(detailRes.approval_matrix || { design_rules: [], cad_rules: [] });
        setServerPolicy(detailRes.policy || null);
        setEditForm({
          title: reqRow.title || '',
          description: reqRow.description || '',
          source_type: reqRow.source_type || 'IN_HOUSE',
          cad_flow_mode: reqRow.cad_flow_mode || 'CAD_FIRST',
          linked_sku_id: reqRow.linked_sku_id || '',
          linked_order_id: reqRow.linked_order_id || '',
          client_code: reqRow.client_code || '',
          category: reqRow.category || 'Jewellery',
          metal_type: reqRow.metal_type || '',
          purity: reqRow.purity || '',
          priority: reqRow.priority || 'NORMAL',
          target_due_date: reqRow.target_due_date ? String(reqRow.target_due_date).slice(0, 10) : '',
          design_notes: reqRow.design_notes || '',
          raw_cost_estimate:
            reqRow.raw_cost_estimate !== null && reqRow.raw_cost_estimate !== undefined
              ? String(reqRow.raw_cost_estimate)
              : '',
          target_margin_pct:
            reqRow.target_margin_pct !== null && reqRow.target_margin_pct !== undefined
              ? String(reqRow.target_margin_pct)
              : '',
        });
        setStoneNotes(reqRow.stone_notes || '');
        setCadNotes(reqRow.cad_notes || '');
        setFeasibilityNotes('');

        const firstAllowedKind = detailRes.policy?.editable?.mediaUploadKinds?.[0];
        if (firstAllowedKind) setActiveMediaKind(firstAllowedKind);
      }

      if (bootRes?.success) {
        setBootstrap({ skus: bootRes.skus || [], orders: bootRes.orders || [] });
      }
    } catch (err) {
      setError(err.message || 'Failed to load NPD workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [id]);

  // Compute policy via centralized getNpdFieldPolicy(role, stage, status), bounded by server RBAC policy
  const policy = useMemo(() => {
    if (!request) return serverPolicy;
    const canViewCosting =
      serverPolicy?.actions?.canViewRawCosting !== undefined
        ? Boolean(serverPolicy.actions.canViewRawCosting)
        : hasExplicitNpdCostingRbac(user);
    const localPolicy = getNpdFieldPolicy(user, request.current_stage, request.status, {
      isAssignedApprover: serverPolicy?.actions?.canApproveStage,
      canViewCosting,
      canEditCosting: serverPolicy?.actions?.canEditRawCosting,
      cadFlowMode: request.cad_flow_mode,
      currentStepRequired:
        request.current_rule ? request.current_rule.required !== false : true,
    });
    return localPolicy;
  }, [user, request, serverPolicy]);

  const mediaByKind = useMemo(() => {
    const map = { REFERENCE: [], COREL_SOURCE: [], CAD_3D: [], RENDER: [] };
    for (const m of media) {
      if (map[m.kind]) map[m.kind].push(m);
    }
    return map;
  }, [media]);

  const handleSaveRequestDetails = async (e) => {
    e.preventDefault();
    if (!policy?.actions?.canEditRequest) return;
    setSavingEdit(true);
    try {
      const payload = {
        title: editForm.title,
        description: editForm.description,
        source_type: editForm.source_type,
        cad_flow_mode: editForm.cad_flow_mode,
        linked_sku_id: editForm.linked_sku_id || null,
        linked_order_id: editForm.linked_order_id || null,
        client_code: editForm.client_code,
        category: editForm.category,
        metal_type: editForm.metal_type,
        purity: editForm.purity,
        priority: editForm.priority,
        target_due_date: editForm.target_due_date || null,
        design_notes: editForm.design_notes,
      };
      if (policy.editable.rawCosting) {
        payload.raw_cost_estimate = editForm.raw_cost_estimate === '' ? null : Number(editForm.raw_cost_estimate);
      }
      if (policy.editable.marginControls) {
        payload.target_margin_pct = editForm.target_margin_pct === '' ? null : Number(editForm.target_margin_pct);
      }

      const res = await apiRequest(`/manufacturing/npd/requests/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        showToast(res.message || 'Updated NPD request.');
        await loadWorkspace();
      }
    } catch (err) {
      showToast(err.message || 'Failed to update request', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveCostingOnly = async (e) => {
    e.preventDefault();
    if (!policy?.actions?.canEditRawCosting) return;
    setSavingEdit(true);
    try {
      const res = await apiRequest(`/manufacturing/npd/requests/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          raw_cost_estimate: editForm.raw_cost_estimate === '' ? null : Number(editForm.raw_cost_estimate),
          target_margin_pct: editForm.target_margin_pct === '' ? null : Number(editForm.target_margin_pct),
        }),
      });
      if (res?.success) {
        showToast('Saved costing & margin controls.');
        await loadWorkspace();
      }
    } catch (err) {
      showToast(err.message || 'Failed to save costing', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleFileUpload = async (files) => {
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append('kind', activeMediaKind);
      formData.append('notes', uploadNotes);
      Array.from(files).forEach((f) => formData.append('files', f));

      const token = getAuthToken();
      const response = await fetch(
        `${API_BASE_URL}/manufacturing/npd/requests/${encodeURIComponent(id)}/media`,
        {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data?.message || `Upload failed (${response.status})`);
      }
      setUploadNotes('');
      showToast(data.message || `Uploaded ${activeMediaKind} version.`);
      await loadWorkspace();
    } catch (err) {
      showToast(err.message || 'Failed to upload media', 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleLinkExternalMedia = async (e) => {
    e.preventDefault();
    if (!externalUrl.trim()) return;
    setUploadingMedia(true);
    try {
      const res = await apiRequest(
        `/manufacturing/npd/requests/${encodeURIComponent(id)}/media`,
        {
          method: 'POST',
          body: JSON.stringify({
            kind: activeMediaKind,
            file_url: externalUrl.trim(),
            drive_file_id: externalDriveId.trim() || null,
            storage_provider: externalDriveId.trim() ? 'GOOGLE_DRIVE' : 'EXTERNAL_URL',
            notes: uploadNotes,
          }),
        }
      );
      if (res?.success) {
        setExternalUrl('');
        setExternalDriveId('');
        setUploadNotes('');
        showToast(res.message || `Attached ${activeMediaKind} asset.`);
        await loadWorkspace();
      }
    } catch (err) {
      showToast(err.message || 'Failed to attach media link', 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSubmitStage = async () => {
    setSubmittingStage(true);
    try {
      const res = await apiRequest(
        `/manufacturing/npd/requests/${encodeURIComponent(id)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            stone_notes: stoneNotes,
            cad_notes: cadNotes,
          }),
        }
      );
      if (res?.success) {
        showToast(res.message || 'Stage transitioned.');
        await loadWorkspace();
      }
    } catch (err) {
      showToast(err.message || 'Failed to submit stage', 'error');
    } finally {
      setSubmittingStage(false);
    }
  };

  const handleApprovalDecision = async ({ decision = '', skipOptional = false } = {}) => {
    setDeciding(true);
    try {
      const res = await apiRequest(
        `/manufacturing/npd/requests/${encodeURIComponent(id)}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            feasibility_notes: feasibilityNotes,
            skip_optional: Boolean(skipOptional),
          }),
        }
      );
      if (res?.success) {
        setFeasibilityNotes('');
        showToast(res.message || 'Decision recorded.');
        await loadWorkspace();
      }
    } catch (err) {
      showToast(err.message || 'Failed to record decision', 'error');
    } finally {
      setDeciding(false);
    }
  };

  const handleModuleNavSelect = (tabId) => {
    if (tabId === 'npd') return;
    navigate(`/production?tab=${encodeURIComponent(tabId === 'job_status' ? 'status' : tabId)}`);
  };

  return (
    <ModuleShell
      moduleName="Production"
      moduleKey="production"
      navItems={MODULE_NAV_CONFIG.production}
      activeTab="npd"
      onTabChange={handleModuleNavSelect}
    >
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/manufacturing/npd"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-amber-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to NPD List</span>
          </Link>

          <button
            type="button"
            onClick={loadWorkspace}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {loading && !request ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
            Loading NPD workspace...
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-10 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
            <h2 className="text-sm font-semibold text-neutral-900">Unable to load NPD Request</h2>
            <p className="text-xs text-neutral-500">{error}</p>
          </div>
        ) : request && policy ? (
          <>
            {/* Top Summary & Policy Scope Header */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-neutral-900 text-white font-mono text-xs font-semibold">
                      {request.request_code}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        STATUS_BADGE[request.status] || 'bg-neutral-100 text-neutral-700 border-neutral-200'
                      }`}
                    >
                      {request.status}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                      Stage: {request.current_stage}
                      {request.current_step_order ? ` (Step #${request.current_step_order})` : ''}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-medium">
                      {request.source_type}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-neutral-100 font-mono text-neutral-700 text-[11px]">
                      {request.cad_flow_mode}
                    </span>
                  </div>
                  <h1 className="text-lg font-semibold text-neutral-900">{request.title}</h1>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500">
                    {request.linked_sku_code && (
                      <span>
                        Linked SKU: <strong className="font-mono text-neutral-800">{request.linked_sku_code}</strong>
                      </span>
                    )}
                    {request.linked_order_no && (
                      <span>
                        Linked Order: <strong className="font-mono text-neutral-800">#{request.linked_order_no}</strong>
                      </span>
                    )}
                    {request.client_code && (
                      <span>
                        Client Code: <strong className="font-mono text-neutral-800">{request.client_code}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] space-y-1 max-w-xs">
                  <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Department Policy: {policy.effectiveRole}</span>
                  </div>
                  <div className="text-amber-800">
                    {policy.actions.canEditRequest
                      ? 'Editable: Request brief & media upload.'
                      : policy.actions.canApproveStage
                        ? 'Editable: Assigned stage decision & feasibility notes.'
                        : policy.actions.canUploadMedia
                          ? `Editable: Upload ${policy.editable.mediaUploadKinds.join(', ')} media.`
                          : 'Read-only status view for your current department & stage.'}
                  </div>
                </div>
              </div>

              <AuditBadge variant="inline" record={request} />
            </div>

            {/* Dynamic Configurable Approval Chain Stepper */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Configurable Pipeline &amp; Approval Steps
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(approvalMatrix.design_rules || [])
                  .filter((r) => r.is_active !== false)
                  .map((r) => {
                    const isCur =
                      request.status === 'PENDING_DESIGN' &&
                      request.current_stage === 'DESIGN' &&
                      Number(request.current_step_order) === Number(r.step_order);
                    const isDone =
                      actions.some(
                        (a) =>
                          a.stage === 'DESIGN' &&
                          Number(a.step_order) === Number(r.step_order) &&
                          a.decision === 'APPROVED'
                      ) || ['STONE', 'CAD', 'COMPLETED'].includes(request.current_stage);
                    return (
                      <React.Fragment key={`ds-${r.step_order}`}>
                        <span
                          className={`px-2.5 py-1 rounded-lg border font-medium ${
                            isCur
                              ? 'bg-amber-600 text-white border-amber-600'
                              : isDone
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                          }`}
                        >
                          DESIGN #{r.step_order}: {r.step_name || r.approver_role_or_user}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                      </React.Fragment>
                    );
                  })}

                {request.cad_flow_mode === 'STONE_FIRST' && (
                  <>
                    <span
                      className={`px-2.5 py-1 rounded-lg border font-medium ${
                        request.current_stage === 'STONE'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : ['CAD', 'COMPLETED'].includes(request.current_stage)
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                      }`}
                    >
                      STONE_FIRST Check
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                  </>
                )}

                <span
                  className={`px-2.5 py-1 rounded-lg border font-medium ${
                    request.status === 'CAD_IN_PROGRESS'
                      ? 'bg-purple-600 text-white border-purple-600'
                      : request.status === 'PENDING_CAD' || request.current_stage === 'COMPLETED'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  }`}
                >
                  CAD Modeling
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />

                {(approvalMatrix.cad_rules || [])
                  .filter((r) => r.is_active !== false)
                  .map((r) => {
                    const isCur =
                      request.status === 'PENDING_CAD' &&
                      request.current_stage === 'CAD' &&
                      Number(request.current_step_order) === Number(r.step_order);
                    const isDone =
                      actions.some(
                        (a) =>
                          a.stage === 'CAD' &&
                          Number(a.step_order) === Number(r.step_order) &&
                          a.decision === 'APPROVED'
                      ) || request.status === 'APPROVED';
                    return (
                      <React.Fragment key={`cs-${r.step_order}`}>
                        <span
                          className={`px-2.5 py-1 rounded-lg border font-medium ${
                            isCur
                              ? 'bg-teal-600 text-white border-teal-600'
                              : isDone
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                          }`}
                        >
                          CAD #{r.step_order}: {r.step_name || r.approver_role_or_user}
                          {r.required === false ? ' (Opt)' : ''}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                      </React.Fragment>
                    );
                  })}

                <span
                  className={`px-2.5 py-1 rounded-lg border font-semibold ${
                    request.status === 'APPROVED'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : request.status === 'REJECTED'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-neutral-50 text-neutral-500 border-neutral-200'
                  }`}
                >
                  {request.status === 'REJECTED' ? 'Rejected' : 'Approved'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT COLUMN: Specs, Media & Dept Handoffs */}
              <div className="lg:col-span-7 space-y-5">
                {/* Request Brief & Metadata */}
                <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                    <h2 className="text-sm font-semibold text-neutral-900">
                      Request Specification &amp; Brief
                    </h2>
                    {!policy.actions.canEditRequest && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500">
                        <Lock className="w-3 h-3" />
                        Read-only
                      </span>
                    )}
                  </div>

                  {policy.actions.canEditRequest ? (
                    <form onSubmit={handleSaveRequestDetails} className="space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block font-medium text-neutral-700 mb-1">Title</label>
                          <input
                            type="text"
                            value={editForm.title}
                            onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">Source Type</label>
                          <select
                            value={editForm.source_type}
                            onChange={(e) => setEditForm((p) => ({ ...p, source_type: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          >
                            {NPD_SOURCE_TYPES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">CAD Flow Mode</label>
                          <select
                            value={editForm.cad_flow_mode}
                            onChange={(e) => setEditForm((p) => ({ ...p, cad_flow_mode: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          >
                            {NPD_CAD_FLOW_MODES.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">Linked SKU</label>
                          <select
                            value={editForm.linked_sku_id}
                            onChange={(e) => setEditForm((p) => ({ ...p, linked_sku_id: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          >
                            <option value="">None</option>
                            {bootstrap.skus.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.sku} — {s.item_name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">Linked Order</label>
                          <select
                            value={editForm.linked_order_id}
                            onChange={(e) => setEditForm((p) => ({ ...p, linked_order_id: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          >
                            <option value="">None</option>
                            {bootstrap.orders.map((o) => (
                              <option key={o.id} value={o.id}>
                                #{o.order_no} ({o.client_code || o.order_type})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">Metal</label>
                          <input
                            type="text"
                            value={editForm.metal_type}
                            onChange={(e) => setEditForm((p) => ({ ...p, metal_type: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">Purity</label>
                          <input
                            type="text"
                            value={editForm.purity}
                            onChange={(e) => setEditForm((p) => ({ ...p, purity: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-medium text-neutral-700 mb-1">Brief / Description</label>
                          <textarea
                            rows={3}
                            value={editForm.description}
                            onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-medium text-neutral-700 mb-1">Design Notes</label>
                          <textarea
                            rows={2}
                            value={editForm.design_notes}
                            onChange={(e) => setEditForm((p) => ({ ...p, design_notes: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <div className="text-[11px] text-neutral-500">Category</div>
                        <div className="font-medium text-neutral-900 mt-0.5">{request.category || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-neutral-500">Metal / Purity</div>
                        <div className="font-medium text-neutral-900 mt-0.5">
                          {[request.metal_type, request.purity].filter(Boolean).join(' • ') || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-neutral-500">Priority / Due</div>
                        <div className="font-medium text-neutral-900 mt-0.5">
                          {request.priority || 'NORMAL'}
                          {request.target_due_date
                            ? ` • ${String(request.target_due_date).slice(0, 10)}`
                            : ''}
                        </div>
                      </div>
                      <div className="col-span-2 sm:col-span-3">
                        <div className="text-[11px] text-neutral-500">Design Brief</div>
                        <div className="text-neutral-800 mt-0.5 whitespace-pre-wrap">
                          {request.description || 'No description provided.'}
                        </div>
                      </div>
                      {request.design_notes && policy.visible.designNotes && (
                        <div className="col-span-2 sm:col-span-3">
                          <div className="text-[11px] text-neutral-500">Design Notes</div>
                          <div className="text-neutral-800 mt-0.5 whitespace-pre-wrap">
                            {request.design_notes}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Department Stage Submission / Notes Actions */}
                {(policy.actions.canSubmitDesignReview ||
                  policy.actions.canCompleteStoneGate ||
                  policy.actions.canSubmitCadReview ||
                  policy.editable.stone_notes ||
                  policy.editable.cad_notes) && (
                  <div className="bg-amber-50/50 rounded-2xl border border-amber-200 p-5 space-y-3 text-xs">
                    <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                      <Send className="w-4 h-4 text-amber-700" />
                      <span>Department Stage Action</span>
                    </h3>

                    {policy.actions.canSubmitDesignReview && (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-neutral-600">
                          {request.status === 'CHANGES_REQUESTED'
                            ? 'Design revision ready? Resubmit into the configured DESIGN approval chain.'
                            : 'Ready for approval? Submit this request to the DESIGN approval chain.'}
                        </p>
                        <button
                          type="button"
                          disabled={submittingStage}
                          onClick={handleSubmitStage}
                          className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {submittingStage
                            ? 'Submitting...'
                            : request.status === 'CHANGES_REQUESTED'
                              ? 'Resubmit for Design Review'
                              : 'Submit for Design Review'}
                        </button>
                      </div>
                    )}

                    {policy.actions.canCompleteStoneGate && (
                      <div className="space-y-2.5">
                        <label className="block font-medium text-neutral-700">
                          Stone Dept Verification Notes (STONE_FIRST Gate)
                        </label>
                        <textarea
                          rows={2}
                          value={stoneNotes}
                          onChange={(e) => setStoneNotes(e.target.value)}
                          placeholder="Confirm stone parcel availability, sizes, and tolerances before CAD..."
                          className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={submittingStage}
                            onClick={handleSubmitStage}
                            className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {submittingStage ? 'Completing...' : 'Complete Stone Gate → Start CAD'}
                          </button>
                        </div>
                      </div>
                    )}

                    {policy.actions.canSubmitCadReview && (
                      <div className="space-y-2.5">
                        <label className="block font-medium text-neutral-700">CAD Modeling Notes</label>
                        <textarea
                          rows={2}
                          value={cadNotes}
                          onChange={(e) => setCadNotes(e.target.value)}
                          placeholder="Note prong specs, casting allowance, CAD file versions..."
                          className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={submittingStage}
                            onClick={handleSubmitStage}
                            className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {submittingStage ? 'Submitting...' : 'Submit CAD for Approval'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Versioned Media Workspace */}
                <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100">
                    <div>
                      <h2 className="text-sm font-semibold text-neutral-900">
                        Versioned Design &amp; CAD Media
                      </h2>
                      <p className="text-[11px] text-neutral-500">
                        Each upload automatically increments version_no per media kind.
                      </p>
                    </div>
                  </div>

                  {/* Upload Controls: Strictly rendered ONLY if policy allows at least one kind */}
                  {policy.actions.canUploadMedia && policy.editable.mediaUploadKinds.length > 0 && (
                    <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {policy.editable.mediaUploadKinds.map((kind) => (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => setActiveMediaKind(kind)}
                            className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer border ${
                              activeMediaKind === kind
                                ? 'bg-amber-700 text-white border-amber-700'
                                : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                            }`}
                          >
                            {MEDIA_KIND_LABELS[kind]?.label || kind}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-neutral-600 mb-1">
                            Version Notes (optional)
                          </label>
                          <input
                            type="text"
                            value={uploadNotes}
                            onChange={(e) => setUploadNotes(e.target.value)}
                            placeholder="e.g. Updated prong thickness v2"
                            className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white"
                          />
                        </div>
                        <div className="flex items-end">
                          <label className="w-full px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {uploadingMedia
                                ? 'Uploading...'
                                : `Upload ${activeMediaKind} File`}
                            </span>
                            <input
                              type="file"
                              className="hidden"
                              disabled={uploadingMedia}
                              onChange={(e) => handleFileUpload(e.target.files)}
                            />
                          </label>
                        </div>
                      </div>

                      <form onSubmit={handleLinkExternalMedia} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-neutral-200">
                        <input
                          type="text"
                          value={externalUrl}
                          onChange={(e) => setExternalUrl(e.target.value)}
                          placeholder="Or paste File URL / Google Drive link..."
                          className="sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white"
                        />
                        <input
                          type="text"
                          value={externalDriveId}
                          onChange={(e) => setExternalDriveId(e.target.value)}
                          placeholder="Drive File ID (optional)"
                          className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono"
                        />
                        <button
                          type="submit"
                          disabled={uploadingMedia || !externalUrl.trim()}
                          className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 font-medium cursor-pointer disabled:opacity-50"
                        >
                          Attach URL
                        </button>
                      </form>
                    </div>
                  )}

                  {/* Grouped Media Versions */}
                  <div className="space-y-4">
                    {NPD_MEDIA_KINDS.filter((k) => policy.visible.mediaKinds[k]).map((kind) => {
                      const items = mediaByKind[kind] || [];
                      return (
                        <div key={kind} className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-neutral-800">
                              {MEDIA_KIND_LABELS[kind]?.label || kind}{' '}
                              <span className="text-[11px] font-normal text-neutral-500">
                                ({items.length} version{items.length === 1 ? '' : 's'})
                              </span>
                            </span>
                            <span className="text-[10px] font-mono text-neutral-400">{kind}</span>
                          </div>
                          {items.length === 0 ? (
                            <div className="px-3 py-3 rounded-xl border border-dashed border-neutral-200 text-[11px] text-neutral-400">
                              No {kind} versions uploaded yet.
                            </div>
                          ) : (
                            <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden">
                              {items.map((m, idx) => (
                                <div
                                  key={m.id}
                                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span
                                      className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold ${
                                        idx === 0
                                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                          : 'bg-neutral-100 text-neutral-600'
                                      }`}
                                    >
                                      v{m.version_no}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-medium text-neutral-900 truncate max-w-[240px]">
                                        {m.file_name || `${kind} v${m.version_no}`}
                                      </div>
                                      <div className="text-[10px] text-neutral-500 flex flex-wrap items-center gap-2">
                                        <span>{m.storage_provider}</span>
                                        {m.drive_file_id && (
                                          <span className="font-mono text-sky-700">
                                            Drive: {m.drive_file_id}
                                          </span>
                                        )}
                                        {m.notes && <span>• {m.notes}</span>}
                                      </div>
                                    </div>
                                  </div>

                                  <a
                                    href={resolveMediaUrl(m.file_url)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 inline-flex items-center gap-1"
                                  >
                                    <span>Open</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Stage Review, Feasibility Notes, Audit & Strictly Gated Costing */}
              <div className="lg:col-span-5 space-y-5">
                {/* Assigned Stage Review & Feasibility Notes */}
                {policy.visible.stageReviewPanel && (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                      <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                        <ClipboardCheck className="w-4 h-4 text-teal-700" />
                        <span>Stage Review &amp; Feasibility Notes</span>
                      </h2>
                      {request.current_rule && (
                        <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-semibold">
                          {request.current_stage} #{request.current_step_order}
                        </span>
                      )}
                    </div>

                    {policy.actions.canApproveStage ? (
                      <div className="space-y-3 text-xs">
                        {request.current_rule && (
                          <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 text-teal-900">
                            <div className="font-semibold">
                              Active Step: {request.current_rule.step_name}
                            </div>
                            <div className="text-[11px] mt-0.5">
                              Assigned Approver: <code className="font-mono">{request.current_rule.approver_role_or_user}</code>
                              {request.current_rule.required === false ? ' (Optional step)' : ' (Required)'}
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">
                            Feasibility &amp; Review Notes
                          </label>
                          <textarea
                            rows={3}
                            value={feasibilityNotes}
                            onChange={(e) => setFeasibilityNotes(e.target.value)}
                            placeholder="Record casting feasibility, wall thickness, stone seat checks, or revision instructions..."
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 focus:outline-none focus:border-teal-700"
                          />
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={deciding}
                            onClick={() => handleApprovalDecision({ decision: 'APPROVED' })}
                            className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={deciding}
                            onClick={() => handleApprovalDecision({ decision: 'CHANGES_REQUESTED' })}
                            className="flex-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Request Changes</span>
                          </button>
                          <button
                            type="button"
                            disabled={deciding}
                            onClick={() => handleApprovalDecision({ decision: 'REJECTED' })}
                            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>

                        {policy.actions.canSkipOptionalStep && (
                          <button
                            type="button"
                            disabled={deciding}
                            onClick={() => handleApprovalDecision({ skipOptional: true })}
                            className="w-full px-3 py-1.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-700 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                            <span>Skip Optional Step</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-600 space-y-1">
                        <div className="font-medium text-neutral-800 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-neutral-500" />
                          <span>Stage Review Actions Not Active for Your Role</span>
                        </div>
                        <p className="text-[11px] text-neutral-500">
                          {request.status === 'PENDING_DESIGN' || request.status === 'PENDING_CAD'
                            ? `Currently awaiting ${request.current_rule?.approver_role_or_user || request.current_stage} on ${request.current_stage} step #${request.current_step_order}.`
                            : `Current request status is ${request.status}.`}
                        </p>
                      </div>
                    )}

                    {policy.visible.feasibilityNotes && request.feasibility_notes && (
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs">
                        <div className="text-[11px] font-semibold text-neutral-500">
                          Latest Feasibility Notes
                        </div>
                        <div className="text-neutral-800 mt-1 whitespace-pre-wrap">
                          {request.feasibility_notes}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Approval Action Audit History */}
                <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2 pb-2 border-b border-neutral-100">
                    <History className="w-4 h-4 text-amber-700" />
                    <span>Approval Audit Log ({actions.length})</span>
                  </h3>

                  {actions.length === 0 ? (
                    <p className="text-xs text-neutral-400 py-4 text-center">
                      No approval actions recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {actions.map((act) => (
                        <div
                          key={act.id}
                          className="p-3 rounded-xl border border-neutral-200 bg-neutral-50/50 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-neutral-800">
                              {act.stage} #{act.step_order}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                act.decision === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : act.decision === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {act.decision}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-600">
                            By <strong>{act.actor_name || act.actor_id}</strong>
                            {act.actor_role ? ` (${act.actor_role})` : ''}
                          </div>
                          {act.feasibility_notes && (
                            <div className="text-[11px] text-neutral-700 bg-white p-2 rounded-lg border border-neutral-200 mt-1">
                              {act.feasibility_notes}
                            </div>
                          )}
                          <div className="text-[10px] text-neutral-400">
                            {new Date(act.created_at).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Raw Costing & Margin Controls: STRICTLY HIDDEN unless explicitly permitted by tenant RBAC */}
                {(policy.visible.rawCosting || policy.visible.marginControls) && (
                  <form
                    onSubmit={handleSaveCostingOnly}
                    className="bg-white rounded-2xl border border-amber-200 p-5 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-amber-100">
                      <h3 className="text-sm font-semibold text-neutral-900">
                        Raw Costing &amp; Margin (RBAC Permitted)
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 text-[10px] font-semibold">
                        Authorized
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {policy.visible.rawCosting && (
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">
                            Raw Cost Estimate
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            disabled={!policy.editable.rawCosting}
                            value={editForm.raw_cost_estimate}
                            onChange={(e) =>
                              setEditForm((p) => ({ ...p, raw_cost_estimate: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 font-mono disabled:opacity-60"
                          />
                        </div>
                      )}
                      {policy.visible.marginControls && (
                        <div>
                          <label className="block font-medium text-neutral-700 mb-1">
                            Target Margin %
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            disabled={!policy.editable.marginControls}
                            value={editForm.target_margin_pct}
                            onChange={(e) =>
                              setEditForm((p) => ({ ...p, target_margin_pct: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 font-mono disabled:opacity-60"
                          />
                        </div>
                      )}
                    </div>

                    {policy.actions.canEditRawCosting && (
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Save Costing Controls
                        </button>
                      </div>
                    )}
                  </form>
                )}
              </div>
            </div>
          </>
        ) : null}
      </main>
    </ModuleShell>
  );
};
