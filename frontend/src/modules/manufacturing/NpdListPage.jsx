import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileImage,
  Filter,
  GitBranch,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../services/api.js';
import {
  NPD_CAD_FLOW_MODES,
  NPD_SOURCE_TYPES,
  getNpdFieldPolicy,
  hasExplicitNpdCostingRbac,
  normalizeNpdRole,
} from '../../utils/npdFieldPolicy.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';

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

const ROLE_SCOPE_SUMMARY = {
  ADMIN: 'Admin Access: Full NPD creation, configurable matrix, media & overrides.',
  DESIGNER: 'Designer Scope: Request creation, Reference/Corel uploads & status tracking.',
  MERCHANDISING: 'Merchandising Scope: Request creation, Reference uploads & status tracking.',
  CAD_DESIGNER: 'CAD Dept Scope: CAD 3D / Render uploads & CAD submission.',
  STONE_DEPT: 'Stone Dept Scope: Stone-First verification gate & stone notes.',
  PRODUCTION_MANAGER: 'Production Manager Scope: Assigned CAD stage review & feasibility notes.',
  APPROVER: 'Approver Scope: Assigned stage review & feasibility notes.',
  VIEWER: 'Read-Only Status View.',
};

export const NpdListPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [bootstrap, setBootstrap] = useState({ skus: [], orders: [], rules: [] });
  const [effectiveRole, setEffectiveRole] = useState(() => normalizeNpdRole(user));
  const [feedback, setFeedback] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [flowFilter, setFlowFilter] = useState('ALL');
  const [assignedToMeOnly, setAssignedToMeOnly] = useState(false);

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    source_type: 'IN_HOUSE',
    cad_flow_mode: 'CAD_FIRST',
    linked_sku_id: '',
    linked_order_id: '',
    client_code: '',
    category: 'Jewellery',
    metal_type: 'Gold',
    purity: '22K (916)',
    priority: 'NORMAL',
    target_due_date: '',
    design_notes: '',
    raw_cost_estimate: '',
    target_margin_pct: '',
    submit_for_review: false,
  });

  const canViewCosting = hasExplicitNpdCostingRbac(user);
  const basePolicy = useMemo(
    () =>
      getNpdFieldPolicy(user, 'DESIGN', 'DRAFT', {
        canViewCosting,
        canEditCosting:
          canViewCosting &&
          (user?.role === 'ADMIN' ||
            Boolean(
              user?.tab_permissions?.production?.tabs?.costing?.update ||
                user?.tab_permissions?.production?.tabs?.costing?.create
            )),
      }),
    [user, canViewCosting]
  );

  const showToast = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (sourceFilter !== 'ALL') qs.set('source_type', sourceFilter);
      if (flowFilter !== 'ALL') qs.set('cad_flow_mode', flowFilter);
      if (search.trim()) qs.set('search', search.trim());
      if (assignedToMeOnly) qs.set('assigned_to_me', 'true');

      const [reqRes, bootRes] = await Promise.all([
        apiRequest(`/manufacturing/npd/requests${qs.toString() ? `?${qs.toString()}` : ''}`),
        apiRequest('/manufacturing/npd/bootstrap').catch(() => null),
      ]);

      if (reqRes?.success) {
        setRequests(reqRes.requests || []);
        if (reqRes.effective_npd_role) setEffectiveRole(reqRes.effective_npd_role);
      }
      if (bootRes?.success) {
        setBootstrap({
          skus: bootRes.skus || [],
          orders: bootRes.orders || [],
          rules: bootRes.rules || [],
        });
      }
    } catch (err) {
      showToast(err.message || 'Failed to load NPD requests', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, sourceFilter, flowFilter, assignedToMeOnly]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter((r) =>
      [r.request_code, r.title, r.client_code, r.linked_sku_code, r.linked_order_no]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [requests, search]);

  const kpis = useMemo(() => {
    const total = requests.length;
    const pendingDesign = requests.filter((r) => r.status === 'PENDING_DESIGN').length;
    const stoneOrCadWip = requests.filter((r) =>
      ['PENDING_STONE', 'CAD_IN_PROGRESS', 'DESIGN_APPROVED', 'CHANGES_REQUESTED'].includes(r.status)
    ).length;
    const pendingCad = requests.filter((r) => r.status === 'PENDING_CAD').length;
    const approved = requests.filter((r) => r.status === 'APPROVED').length;
    return { total, pendingDesign, stoneOrCadWip, pendingCad, approved };
  }, [requests]);

  const handleCreateSubmit = async (submitNow = false) => {
    setCreateError('');
    if (!form.title.trim()) {
      setCreateError('Request title is required.');
      return;
    }
    setCreating(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        source_type: form.source_type,
        cad_flow_mode: form.cad_flow_mode,
        linked_sku_id: form.linked_sku_id || null,
        linked_order_id: form.linked_order_id || null,
        client_code: form.source_type === 'CLIENT' ? form.client_code.trim() : '',
        category: form.category.trim() || 'Jewellery',
        metal_type: form.metal_type.trim(),
        purity: form.purity.trim(),
        priority: form.priority,
        target_due_date: form.target_due_date || null,
        design_notes: form.design_notes.trim(),
        submit_for_review: Boolean(submitNow),
      };

      if (basePolicy.actions.canEditRawCosting) {
        if (form.raw_cost_estimate !== '') payload.raw_cost_estimate = Number(form.raw_cost_estimate);
        if (form.target_margin_pct !== '') payload.target_margin_pct = Number(form.target_margin_pct);
      }

      const res = await apiRequest('/manufacturing/npd/requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.success && res.request) {
        setCreateOpen(false);
        setForm({
          title: '',
          description: '',
          source_type: 'IN_HOUSE',
          cad_flow_mode: 'CAD_FIRST',
          linked_sku_id: '',
          linked_order_id: '',
          client_code: '',
          category: 'Jewellery',
          metal_type: 'Gold',
          purity: '22K (916)',
          priority: 'NORMAL',
          target_due_date: '',
          design_notes: '',
          raw_cost_estimate: '',
          target_margin_pct: '',
          submit_for_review: false,
        });
        showToast(res.message || 'NPD request created.');
        navigate(`/manufacturing/npd/${res.request.id}`);
      }
    } catch (err) {
      setCreateError(err.message || 'Failed to create NPD request.');
    } finally {
      setCreating(false);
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
        {/* Header & Department Scope Banner */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-neutral-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-700" />
                <span>Manufacturing &amp; NPD Workspace</span>
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                Dept Role: {effectiveRole}
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              {ROLE_SCOPE_SUMMARY[effectiveRole] || ROLE_SCOPE_SUMMARY.VIEWER}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user?.role === 'ADMIN' && (
              <Link
                to="/admin?tab=npd_approval_matrix"
                className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5 text-amber-700" />
                <span>Approval Matrix Settings</span>
              </Link>
            )}

            {basePolicy.actions.canCreateRequest && (
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setCreateOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New NPD Request</span>
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Total Requests', val: kpis.total, cls: 'text-neutral-900' },
            { label: 'Pending Design Review', val: kpis.pendingDesign, cls: 'text-amber-700' },
            { label: 'Stone / CAD WIP', val: kpis.stoneOrCadWip, cls: 'text-purple-700' },
            { label: 'Pending CAD Approval', val: kpis.pendingCad, cls: 'text-teal-700' },
            { label: 'Approved NPD', val: kpis.approved, cls: 'text-emerald-700' },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-2xl border border-neutral-200 p-4">
              <div className="text-[11px] font-medium text-neutral-500">{k.label}</div>
              <div className={`text-2xl font-semibold font-mono mt-1 ${k.cls}`}>{k.val}</div>
            </div>
          ))}
        </div>

        {/* Filters & Table */}
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search REQ-001, title, client code..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs focus:outline-none focus:border-amber-700"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="PENDING_DESIGN">Pending Design</option>
                <option value="CHANGES_REQUESTED">Changes Requested</option>
                <option value="PENDING_STONE">Pending Stone</option>
                <option value="CAD_IN_PROGRESS">CAD In Progress</option>
                <option value="PENDING_CAD">Pending CAD Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
              >
                <option value="ALL">All Sources</option>
                <option value="CLIENT">CLIENT</option>
                <option value="IN_HOUSE">IN_HOUSE</option>
              </select>

              <select
                value={flowFilter}
                onChange={(e) => setFlowFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
              >
                <option value="ALL">All CAD Flows</option>
                <option value="CAD_FIRST">CAD_FIRST</option>
                <option value="STONE_FIRST">STONE_FIRST</option>
              </select>

              <button
                type="button"
                onClick={() => setAssignedToMeOnly((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  assignedToMeOnly
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>My Pending Reviews</span>
              </button>
            </div>

            <button
              type="button"
              onClick={loadData}
              className="p-2 rounded-xl border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">NPD Request</th>
                  <th className="py-3 px-4">Source / Flow</th>
                  <th className="py-3 px-4">Linked SKU / Order</th>
                  <th className="py-3 px-4">Stage &amp; Status</th>
                  <th className="py-3 px-4 text-center">Media</th>
                  <th className="py-3 px-4 text-right">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-neutral-400">
                      Loading NPD requests...
                    </td>
                  </tr>
                ) : filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-neutral-400">
                      No NPD requests found.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((reqItem) => {
                    const stCls =
                      STATUS_BADGE[reqItem.status] || 'bg-neutral-100 text-neutral-700 border-neutral-200';
                    return (
                      <tr
                        key={reqItem.id}
                        onClick={() => navigate(`/manufacturing/npd/${reqItem.id}`)}
                        className="hover:bg-amber-50/40 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-amber-800 whitespace-nowrap">
                          {reqItem.request_code}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            {reqItem.latest_render_url ? (
                              <img
                                src={resolveMediaUrl(reqItem.latest_render_url)}
                                alt={reqItem.request_code}
                                className="w-9 h-9 rounded-lg object-cover border border-neutral-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400 shrink-0">
                                <FileImage className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-neutral-900 truncate max-w-[260px]">
                                {reqItem.title}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {[reqItem.category, reqItem.metal_type, reqItem.purity]
                                  .filter(Boolean)
                                  .join(' • ') || 'Jewellery NPD'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                reqItem.source_type === 'CLIENT'
                                  ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                  : 'bg-neutral-100 text-neutral-700 border border-neutral-200'
                              }`}
                            >
                              {reqItem.source_type === 'CLIENT' ? 'Client Portal' : reqItem.source_type}
                              {reqItem.source_type === 'CLIENT' && reqItem.client_code
                                ? ` • ${reqItem.client_code}`
                                : ''}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 font-mono text-[10px]">
                              {reqItem.cad_flow_mode}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-neutral-600">
                          {reqItem.linked_sku_code ? (
                            <div className="font-mono text-neutral-800">SKU: {reqItem.linked_sku_code}</div>
                          ) : null}
                          {reqItem.linked_order_no ? (
                            <div className="font-mono text-neutral-600">ORD: {reqItem.linked_order_no}</div>
                          ) : null}
                          {!reqItem.linked_sku_code && !reqItem.linked_order_no && (
                            <span className="text-neutral-400">New Concept</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${stCls}`}>
                              {reqItem.status}
                            </span>
                            <span className="text-[10px] font-mono text-neutral-500">
                              {reqItem.current_stage}
                              {reqItem.current_step_order ? ` #${reqItem.current_step_order}` : ''}
                            </span>
                          </div>
                          {reqItem.current_step_name && (
                            <div className="text-[11px] text-neutral-500 mt-0.5 truncate max-w-[200px]">
                              {reqItem.current_step_name}
                              {reqItem.is_assigned_to_me && (
                                <span className="ml-1.5 text-amber-700 font-semibold">• Action Due</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-neutral-700">
                          {reqItem.media_count || 0}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link
                            to={`/manufacturing/npd/${reqItem.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-amber-700 hover:text-white hover:border-amber-700 text-neutral-700 text-[11px] font-medium transition-colors"
                          >
                            <span>Open</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Create NPD Request Modal (Only mounted if Designer / Merchandising / Admin) */}
      {createOpen && basePolicy.actions.canCreateRequest && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Create New NPD Request</h3>
                <p className="text-[11px] text-neutral-500">
                  Auto-generates sequential tenant code (e.g. REQ-001) upon creation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-neutral-700 mb-1">Request Title *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Emerald Polki Bridal Choker Set"
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Source Type</label>
                  <select
                    value={form.source_type}
                    onChange={(e) => setForm((p) => ({ ...p, source_type: e.target.value }))}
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
                    value={form.cad_flow_mode}
                    onChange={(e) => setForm((p) => ({ ...p, cad_flow_mode: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                  >
                    {NPD_CAD_FLOW_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m === 'STONE_FIRST'
                          ? 'STONE_FIRST (Stone check before CAD)'
                          : 'CAD_FIRST (CAD modeling immediately after Design)'}
                      </option>
                    ))}
                  </select>
                </div>

                {form.source_type === 'CLIENT' && (
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Client Code</label>
                    <input
                      type="text"
                      value={form.client_code}
                      onChange={(e) => setForm((p) => ({ ...p, client_code: e.target.value }))}
                      placeholder="e.g. CL-1001"
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Linked SKU (Optional)</label>
                  <select
                    value={form.linked_sku_id}
                    onChange={(e) => setForm((p) => ({ ...p, linked_sku_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                  >
                    <option value="">None (New Design)</option>
                    {bootstrap.skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.sku} — {s.item_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Linked Order (Optional)</label>
                  <select
                    value={form.linked_order_id}
                    onChange={(e) => setForm((p) => ({ ...p, linked_order_id: e.target.value }))}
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
                  <label className="block font-medium text-neutral-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Metal</label>
                    <input
                      type="text"
                      value={form.metal_type}
                      onChange={(e) => setForm((p) => ({ ...p, metal_type: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Purity</label>
                    <input
                      type="text"
                      value={form.purity}
                      onChange={(e) => setForm((p) => ({ ...p, purity: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Priority</label>
                    <select
                      value={form.priority}
                      onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                    >
                      <option value="NORMAL">Normal</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Target Due Date</label>
                    <input
                      type="date"
                      value={form.target_due_date}
                      onChange={(e) => setForm((p) => ({ ...p, target_due_date: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-neutral-700 mb-1">Design Brief / Description</label>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Outline dimensions, aesthetic references, stone setting requirements..."
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                  />
                </div>

                {basePolicy.visible.rawCosting && basePolicy.editable.rawCosting && (
                  <>
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">
                        Raw Cost Estimate (RBAC Permitted)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={form.raw_cost_estimate}
                        onChange={(e) => setForm((p) => ({ ...p, raw_cost_estimate: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">
                        Target Margin % (RBAC Permitted)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={form.target_margin_pct}
                        onChange={(e) => setForm((p) => ({ ...p, target_margin_pct: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 font-mono"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-100 flex flex-wrap justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl border border-neutral-200 bg-white text-neutral-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={() => handleCreateSubmit(false)}
                className="px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer disabled:opacity-50"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={() => handleCreateSubmit(true)}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create & Submit for Design Review'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
