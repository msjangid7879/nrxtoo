import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  Check,
  ArrowRight,
  Download,
  Lock,
  Layers,
  ClipboardList,
  Settings,
  Play,
  X,
  LayoutDashboard,
} from 'lucide-react';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../services/api.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import { hasProductionModuleAccess } from '../../utils/moduleAccess.js';

const WIP_STAGES = [
  'CAD/WAX',
  'CASTING',
  'FILING',
  'SETTING',
  'POLISHING',
  'QC',
  'HALLMARKING',
];
import { JobCardPanel } from '../fms/JobCardPanel.jsx';
import { JobStatusPanel } from './JobStatusPanel.jsx';

export const ProductionModulePage = () => {
  const { user, activeShop, enabledModules, hasPermission } = useAuth();
  const canAccessProduction = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'floor' | 'job_status' | 'registers' | 'jobs' | 'orders' | 'bom' | 'processes'
  const [processes, setProcesses] = useState([]);
  const [boms, setBoms] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderItems, setOrderItems] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [wipRoutes, setWipRoutes] = useState([]);
  const [lossRefineryBatches, setLossRefineryBatches] = useState([]);
  const [wipForm, setWipForm] = useState({
    stage_code: 'CAD/WAX',
    karigar_name: '',
    department: 'Workshop',
    issued_wt: '',
    returned_wt: '',
    pending_pcs: '1',
    status: 'IN_PROGRESS',
    notes: '',
  });
  const [refineryForm, setRefineryForm] = useState({
    batch_type: 'LOSS_ENTRY',
    karigar_name: '',
    melting_loss_wt: '',
    ghat_wastage_wt: '',
    breakage_wt: '',
    scrap_sent_wt: '',
    tested_touch_pct: '99.5',
    recovered_fine_wt: '',
    target_bucket: 'Metals & Components',
    inventory_item_id: '',
    notes: '',
  });
  const [refineryMsg, setRefineryMsg] = useState('');
  const [inventoryItems, setInventoryItems] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const [search, setSearch] = useState('');
  const [isBomFilePickerOpen, setIsBomFilePickerOpen] = useState(false);
  const [registerRows, setRegisterRows] = useState([]);
  const [registerPreset, setRegisterPreset] = useState('ALL');
  const [registerSearch, setRegisterSearch] = useState('');
  const [activeProcessCode, setActiveProcessCode] = useState(null);

  // Process Form
  const [procForm, setProcForm] = useState({
    code: '',
    name: '',
    sequence_order: 1,
    allowed_loss_pct: 1.0,
    requires_qc: false,
    default_labour_rate: 0,
  });

  // SKU BOM Form
  const emptyBomForm = {
    sku: '',
    item_name: '',
    design_no: '',
    collection: '',
    category: '',
    metal: 'Gold',
    fineness: '22K (916)',
    color: 'Yellow',
    size: '',
    gross_wt: '',
    net_wt: '',
    comp_wt: '',
    fine_wt: '',
    wastage_pct: '',
    labour_rate: '',
    metal_rate_per_g: '',
    default_process_ids: [],
    stone_bom: [],
    component_bom: [],
    images: [],
  };
  const [bomForm, setBomForm] = useState(emptyBomForm);
  const [manualWtOverride, setManualWtOverride] = useState(false);

  const parsePurityPct = (fineness) => {
    const s = String(fineness || '').toUpperCase();
    if (s.includes('999') || s.includes('24K')) return 0.999;
    if (s.includes('916') || s.includes('22K')) return 0.916;
    if (s.includes('750') || s.includes('18K')) return 0.75;
    if (s.includes('585') || s.includes('14K')) return 0.585;
    if (s.includes('925')) return 0.925;
    const m = s.match(/(\d+(?:\.\d+)?)\s*%/);
    if (m) return Number(m[1]) / 100;
    return 0.916;
  };

  useEffect(() => {
    if (manualWtOverride) return;
    const stoneCt = (bomForm.stone_bom || []).reduce((s, st) => s + Number(st.total_ct || 0), 0);
    const stoneWtG = stoneCt * 0.2;
    const compWtG = (bomForm.component_bom || []).reduce((s, cp) => s + Number(cp.weight || 0), 0);
    const netWtG = Number(bomForm.net_wt || 0);
    const grossWtG = Number((netWtG + compWtG + stoneWtG).toFixed(3));
    const fineWtG = Number((netWtG * parsePurityPct(bomForm.fineness)).toFixed(3));
    setBomForm((prev) => {
      if (
        Number(prev.comp_wt || 0) === Number(compWtG.toFixed(3)) &&
        Number(prev.gross_wt || 0) === grossWtG &&
        Number(prev.fine_wt || 0) === fineWtG
      ) {
        return prev;
      }
      return {
        ...prev,
        comp_wt: compWtG > 0 ? String(Number(compWtG.toFixed(3))) : prev.comp_wt,
        gross_wt: grossWtG > 0 ? String(grossWtG) : prev.gross_wt,
        fine_wt: fineWtG > 0 ? String(fineWtG) : prev.fine_wt,
      };
    });
  }, [bomForm.net_wt, bomForm.fineness, bomForm.stone_bom, bomForm.component_bom, manualWtOverride]);

  // Order Form
  const [ordForm, setOrdForm] = useState({
    order_type: 'Client Order',
    client_name: '',
    ref_no: '',
    del_date: '',
    remarks: '',
    sku: '',
    item_name: '',
    metal: 'Gold',
    fineness: '22K (916)',
    color: 'Yellow',
    size: '',
    gross_wt: '',
    net_wt: '',
    pcs: '1',
  });

  // Job Assignment Modal
  const [assignItem, setAssignItem] = useState(null);
  const [jobForm, setJobForm] = useState({
    job_no: '',
    is_repair: false,
    job_pcs: '1',
    jlot_no: '',
    prod_date: new Date().toISOString().slice(0, 10),
    del_date: '',
    remarks: '',
    process_sequence: [],
  });

  const loadAll = () => {
    apiRequest('/production/overview')
      .then((res) => {
        if (res.success) {
          setProcesses(res.processes || []);
          setBoms(res.boms || []);
          setOrders(res.orders || []);
          setOrderItems(res.order_items || []);
          setJobs(res.jobs || []);
          setWipRoutes(res.wip_routes || []);
          setLossRefineryBatches(res.loss_refinery || []);
          if (!selectedJob && res.jobs?.length > 0) {
            setSelectedJob(res.jobs[0]);
          }
        }
      })
      .catch(() => {});

    apiRequest('/inventory')
      .then((res) => {
        if (res.success) setInventoryItems(res.items || []);
      })
      .catch(() => {});

    apiRequest('/production/register')
      .then((res) => {
        if (res.success) setRegisterRows(res.rows || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (canAccessProduction) {
      loadAll();
    }
  }, [canAccessProduction]);

  const pendingOrderItems = useMemo(
    () => orderItems.filter((oi) => Number(oi.pcs || 1) > Number(oi.assigned_pcs || 0)),
    [orderItems]
  );

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (j) =>
        (j.job_no || '').toLowerCase().includes(q) ||
        (j.order_no || '').toLowerCase().includes(q) ||
        (j.client_name || '').toLowerCase().includes(q) ||
        (j.sku || '').toLowerCase().includes(q)
    );
  }, [jobs, search]);

  if (!canAccessProduction) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col">
        <TopNavBar currentModuleName="Production" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-neutral-200 rounded-2xl p-8 max-w-md text-center space-y-3">
            <Lock className="w-8 h-8 text-neutral-400 mx-auto" />
            <h2 className="text-sm font-semibold text-neutral-900">Production Module Disabled</h2>
            <p className="text-xs text-neutral-500">
              Enable <strong>Production</strong> in Module Visibility and <strong>Manufacturing Job Cards (FMS)</strong> in Shop Profile to access /production.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveProcess = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/production/processes', {
      method: 'POST',
      body: JSON.stringify(procForm),
    });
    if (res.success) {
      setProcForm({ code: '', name: '', sequence_order: processes.length + 1, allowed_loss_pct: 1.0, requires_qc: false, default_labour_rate: 0 });
      loadAll();
    }
  };

  const computeBomCostSnapshot = (form) => {
    const metal_cost = Math.round(Number(form.net_wt || 0) * Number(form.metal_rate_per_g || 0));
    const stone_cost = Math.round(
      (form.stone_bom || []).reduce((s, st) => s + Number(st.total_ct || 0) * Number(st.setting_rate || 0), 0)
    );
    const component_cost = Math.round(
      (form.component_bom || []).reduce((s, cp) => s + Number(cp.qty || 0) * Number(cp.rate || 0), 0)
    );
    const labour_cost = Math.round(Number(form.labour_rate || 0));
    return {
      metal_cost,
      stone_cost,
      component_cost,
      labour_cost,
      total_cost: metal_cost + stone_cost + component_cost + labour_cost,
      updated_at: new Date().toISOString(),
    };
  };

  const handleSaveBom = async (e) => {
    e.preventDefault();
    const cost_breakdown_snapshot = computeBomCostSnapshot(bomForm);
    const res = await apiRequest('/production/boms', {
      method: 'POST',
      body: JSON.stringify({
        ...bomForm,
        cost_breakdown_snapshot,
      }),
    });
    if (res.success) {
      setBomForm(emptyBomForm);
      loadAll();
    }
  };

  const handleSkuSelectForOrder = (skuVal) => {
    const bom = boms.find((b) => b.sku === skuVal);
    const inv = inventoryItems.find((i) => i.sku === skuVal);
    setOrdForm((p) => ({
      ...p,
      sku: skuVal,
      item_name: bom?.item_name || inv?.name || p.item_name,
      metal: bom?.metal || inv?.metal_type || p.metal,
      fineness: bom?.fineness || inv?.purity || p.fineness,
      color: bom?.color || p.color,
      size: bom?.size || p.size,
      gross_wt: bom?.gross_wt || inv?.gross_weight || p.gross_wt,
      net_wt: bom?.net_wt || inv?.net_weight || p.net_wt,
    }));
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/production/orders', {
      method: 'POST',
      body: JSON.stringify({
        order_type: ordForm.order_type,
        client_name: ordForm.client_name,
        ref_no: ordForm.ref_no,
        del_date: ordForm.del_date || null,
        remarks: ordForm.remarks,
        items: [
          {
            sku: ordForm.sku,
            item_name: ordForm.item_name,
            metal: ordForm.metal,
            fineness: ordForm.fineness,
            color: ordForm.color,
            size: ordForm.size,
            gross_wt: Number(ordForm.gross_wt || 0),
            net_wt: Number(ordForm.net_wt || 0),
            pcs: Number(ordForm.pcs || 1),
            order_remarks: ordForm.remarks,
          },
        ],
      }),
    });
    if (res.success) {
      setOrdForm({ order_type: 'Client Order', client_name: '', ref_no: '', del_date: '', remarks: '', sku: '', item_name: '', metal: 'Gold', fineness: '22K (916)', color: 'Yellow', size: '', gross_wt: '', net_wt: '', pcs: '1' });
      loadAll();
      setActiveTab('jobs');
    }
  };

  const openAssignModal = (oi) => {
    setAssignItem(oi);
    setJobForm({
      job_no: `JOB-${Date.now().toString().slice(-5)}`,
      is_repair: false,
      job_pcs: String(Math.max(1, Number(oi.pcs || 1) - Number(oi.assigned_pcs || 0))),
      jlot_no: '',
      prod_date: new Date().toISOString().slice(0, 10),
      del_date: '',
      remarks: oi.order_remarks || '',
      process_sequence: processes.filter((p) => p.is_active).slice(0, 5).map((p) => p.code),
    });
  };

  const handleAssignJob = async (e) => {
    e.preventDefault();
    if (!assignItem) return;
    const res = await apiRequest('/production/jobs', {
      method: 'POST',
      body: JSON.stringify({
        order_item_id: assignItem.id,
        ...jobForm,
      }),
    });
    if (res.success) {
      setAssignItem(null);
      setSelectedJob(res.job);
      loadAll();
      setActiveTab('floor');
    }
  };

  const handleAdvanceJob = async (jobId) => {
    const res = await apiRequest(`/production/jobs/${jobId}/advance`, { method: 'POST' });
    if (res.success) {
      setSelectedJob(res.job);
      loadAll();
    }
  };

  const exportJobsCsv = () => {
    const headers = ['Date', 'Job No', 'Repair', 'Process', 'Prod Date', 'Ord Date', 'Order No', 'Client', 'Ref No', 'SKU', 'Item', 'Metal', 'Color', 'Size', 'Ord Pcs', 'Job Pcs', 'Gross Wt', 'Net Wt', 'Del Date', 'JLot No', 'Remarks'];
    const rows = filteredJobs.map((j) => [
      new Date(j.created_at).toLocaleDateString(),
      j.job_no,
      j.is_repair ? 'Yes' : 'No',
      `"${(j.process_sequence || []).join(' -> ')}"`,
      j.prod_date ? String(j.prod_date).slice(0, 10) : '',
      j.order_date ? String(j.order_date).slice(0, 10) : '',
      j.order_no || '',
      `"${j.client_name || ''}"`,
      j.ref_no || '',
      j.sku || '',
      `"${j.item_name || ''}"`,
      j.metal || '',
      j.color || '',
      j.size || '',
      j.ord_pcs,
      j.job_pcs,
      j.gross_wt,
      j.net_wt,
      j.del_date ? String(j.del_date).slice(0, 10) : '',
      j.jlot_no || '',
      `"${j.remarks || ''}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-definition-register.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const productionNavItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'floor', label: 'Floor Execution', icon: Play, badge: jobs.length },
    { id: 'job_status', label: 'Job Status', icon: Layers },
    { id: 'registers', label: 'Registers', icon: ClipboardList, badge: registerRows.length },
    { id: 'jobs', label: 'Job Definition', icon: ClipboardList, badge: pendingOrderItems.length },
    { id: 'orders', label: 'Orders', icon: Plus, badge: orders.length },
    { id: 'bom', label: 'SKU BOM', icon: Layers, badge: boms.length },
    { id: 'processes', label: 'Process Master', icon: Settings, badge: processes.length },
  ];

  return (
    <ModuleShell
      moduleName="Production"
      navItems={productionNavItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* TAB 0: PRODUCTION DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <span className="text-[11px] font-medium text-neutral-500 block">Active Job Cards</span>
                <div className="text-2xl font-semibold text-neutral-900 mt-1">{jobs.length}</div>
              </div>
              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <span className="text-[11px] font-medium text-neutral-500 block">Pending Order Items</span>
                <div className="text-2xl font-semibold text-amber-700 mt-1">{pendingOrderItems.length}</div>
              </div>
              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <span className="text-[11px] font-medium text-neutral-500 block">Production Orders</span>
                <div className="text-2xl font-semibold text-neutral-900 mt-1">{orders.length}</div>
              </div>
              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <span className="text-[11px] font-medium text-neutral-500 block">Saved SKU BOMs</span>
                <div className="text-2xl font-semibold text-neutral-900 mt-1">{boms.length}</div>
              </div>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Quick Actions</h2>
                <p className="text-xs text-neutral-500">Jump directly to creating orders, assigning jobs, or tracking floor execution.</p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button type="button" onClick={() => setActiveTab('orders')} className="px-3.5 py-2 bg-amber-700 text-white rounded-xl font-medium cursor-pointer">+ New Order</button>
                <button type="button" onClick={() => setActiveTab('jobs')} className="px-3.5 py-2 bg-white border border-neutral-200 rounded-xl font-medium cursor-pointer">Assign Job Card</button>
                <button type="button" onClick={() => setActiveTab('floor')} className="px-3.5 py-2 bg-white border border-neutral-200 rounded-xl font-medium cursor-pointer">Floor Execution</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: FLOOR EXECUTION */}
        {activeTab === 'floor' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-4 space-y-2 h-fit">
              <h2 className="text-xs font-semibold uppercase text-neutral-500 px-1">Active Job Cards</h2>
              {jobs.length === 0 ? (
                <p className="text-xs text-neutral-400 py-6 text-center">No jobs assigned yet. Create an Order and assign a Job.</p>
              ) : (
                jobs.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setSelectedJob(j)}
                    className={`w-full text-left p-3 rounded-xl border text-xs cursor-pointer ${
                      selectedJob?.id === j.id ? 'border-amber-700 bg-amber-50/40' : 'border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold text-neutral-900">
                      <span className="font-mono">{j.job_no}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">{j.status}</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {j.sku} • {j.client_name || 'Stock'} • {j.job_pcs} pcs
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-8 space-y-4">
              {selectedJob ? (
                <>
                  <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-900">
                          {selectedJob.job_no} • {selectedJob.item_name || selectedJob.sku}
                        </h3>
                        <p className="text-xs text-neutral-500">
                          Order: {selectedJob.order_no} • Client: {selectedJob.client_name || 'Stock'} • {selectedJob.metal} ({selectedJob.color})
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('job_status')}
                          className="px-3 py-2 bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-800 text-xs font-medium rounded-xl cursor-pointer"
                        >
                          View Job Status
                        </button>
                        {selectedJob.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceJob(selectedJob.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer"
                          >
                            <span>Advance Stage</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(selectedJob.process_sequence || []).map((code, idx) => {
                        const isCur = idx === selectedJob.current_process_idx && selectedJob.status !== 'COMPLETED';
                        const isDone = idx < selectedJob.current_process_idx || selectedJob.status === 'COMPLETED';
                        return (
                          <button
                            key={`${code}-${idx}`}
                            type="button"
                            onClick={() => setActiveProcessCode(code)}
                            title="Open Process Console"
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium border cursor-pointer ${
                              isCur
                                ? 'bg-amber-700 text-white border-amber-700'
                                : isDone
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-neutral-50 text-neutral-500 border-neutral-200 hover:border-amber-700/50'
                            }`}
                          >
                            {code}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <JobCardPanel
                    runId={selectedJob.id}
                    currentStageName={(selectedJob.process_sequence || [])[selectedJob.current_process_idx] || 'Stage'}
                    stages={selectedJob.process_sequence || []}
                  />

                  {/* WIP Stage & Karigar Routing */}
                  <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-900">
                          WIP Stage &amp; Karigar Routing ({selectedJob.job_no})
                        </h3>
                        <p className="text-xs text-neutral-500">
                          Route job across CAD/WAX → CASTING → FILING → SETTING → POLISHING → QC → HALLMARKING
                        </p>
                      </div>
                      {selectedJob.current_karigar && (
                        <span className="text-[11px] px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                          Active Karigar: {selectedJob.current_karigar}
                        </span>
                      )}
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await apiRequest(`/production/jobs/${selectedJob.id}/wip-route`, {
                          method: 'POST',
                          body: JSON.stringify(wipForm),
                        });
                        if (res.success) {
                          setWipForm((p) => ({ ...p, issued_wt: '', returned_wt: '', notes: '' }));
                          loadAll();
                        }
                      }}
                      className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs"
                    >
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">WIP Stage *</label>
                        <select value={wipForm.stage_code} onChange={(e) => setWipForm((p) => ({ ...p, stage_code: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50">
                          {WIP_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Karigar / Artisan *</label>
                        <input required placeholder="e.g. Ramesh Karigar" value={wipForm.karigar_name} onChange={(e) => setWipForm((p) => ({ ...p, karigar_name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Department</label>
                        <input placeholder="e.g. Setting Bench" value={wipForm.department} onChange={(e) => setWipForm((p) => ({ ...p, department: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Stage Status</label>
                        <select value={wipForm.status} onChange={(e) => setWipForm((p) => ({ ...p, status: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50">
                          <option value="IN_PROGRESS">IN_PROGRESS</option>
                          <option value="COMPLETED">COMPLETED</option>
                          <option value="QC_HOLD">QC_HOLD</option>
                        </select>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-medium text-neutral-600">Issued Wt (g)</label>
                          <ScaleReadButton currentValue={wipForm.issued_wt} onWeight={(w) => setWipForm((p) => ({ ...p, issued_wt: w }))} />
                        </div>
                        <input type="number" step="0.001" value={wipForm.issued_wt} onChange={(e) => setWipForm((p) => ({ ...p, issued_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-medium text-neutral-600">Returned Wt (g)</label>
                          <ScaleReadButton currentValue={wipForm.returned_wt} onWeight={(w) => setWipForm((p) => ({ ...p, returned_wt: w }))} />
                        </div>
                        <input type="number" step="0.001" value={wipForm.returned_wt} onChange={(e) => setWipForm((p) => ({ ...p, returned_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Pending Pcs</label>
                        <input type="number" step="1" value={wipForm.pending_pcs} onChange={(e) => setWipForm((p) => ({ ...p, pending_pcs: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                      </div>
                      <div className="flex items-end">
                        <button type="submit" className="w-full py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer">
                          Route WIP Stage
                        </button>
                      </div>
                    </form>

                    {wipRoutes.filter((r) => r.job_id === selectedJob.id).length > 0 && (
                      <div className="overflow-x-auto pt-2 border-t border-neutral-100">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                              <th className="py-2 px-3">Stage</th>
                              <th className="py-2 px-3">Karigar / Dept</th>
                              <th className="py-2 px-3 text-right">Iss / Ret / Pending Wt</th>
                              <th className="py-2 px-3">Started</th>
                              <th className="py-2 px-3">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {wipRoutes
                              .filter((r) => r.job_id === selectedJob.id)
                              .map((r) => (
                                <tr key={r.id}>
                                  <td className="py-2 px-3 font-mono font-semibold text-amber-800">{r.stage_code}</td>
                                  <td className="py-2 px-3">{r.karigar_name} {r.department ? `(${r.department})` : ''}</td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {Number(r.issued_wt).toFixed(2)}g / {Number(r.returned_wt).toFixed(2)}g / <strong>{Number(r.pending_wt).toFixed(2)}g</strong>
                                  </td>
                                  <td className="py-2 px-3 text-neutral-500">{r.started_at ? new Date(r.started_at).toLocaleString('en-IN') : '—'}</td>
                                  <td className="py-2 px-3">
                                    <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-[10px] font-semibold">{r.status}</span>
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Metal Loss, Touch & Refinery Recovery */}
                  <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-900">
                          Metal Loss, Touch &amp; Refinery Recovery
                        </h3>
                        <p className="text-xs text-neutral-500">
                          Record melting loss, karigar ghat/breakage, or post fine gold recovery atomically back into Inventory.
                        </p>
                      </div>
                      {refineryMsg && <span className="text-xs text-emerald-700 font-medium">{refineryMsg}</span>}
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setRefineryMsg('');
                        const res = await apiRequest('/production/loss-refinery', {
                          method: 'POST',
                          body: JSON.stringify({
                            job_id: selectedJob.id,
                            job_no: selectedJob.job_no,
                            ...refineryForm,
                          }),
                        });
                        if (res.success) {
                          setRefineryMsg(
                            res.inventory_sync
                              ? `Saved batch ${res.batch?.batch_no} & posted ${res.inventory_sync.added_wt || res.inventory_sync.new_stock}g to ${res.inventory_sync.bucket}.`
                              : `Recorded loss batch ${res.batch?.batch_no}.`
                          );
                          setRefineryForm((p) => ({ ...p, melting_loss_wt: '', ghat_wastage_wt: '', breakage_wt: '', scrap_sent_wt: '', recovered_fine_wt: '', notes: '' }));
                          loadAll();
                        }
                      }}
                      className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs"
                    >
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Entry Type</label>
                        <select value={refineryForm.batch_type} onChange={(e) => setRefineryForm((p) => ({ ...p, batch_type: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50">
                          <option value="LOSS_ENTRY">Melting / Ghat / Breakage Loss</option>
                          <option value="FINE_GOLD_RECOVERY">FINE_GOLD_RECOVERY (Refinery)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Karigar</label>
                        <input placeholder="Karigar name" value={refineryForm.karigar_name} onChange={(e) => setRefineryForm((p) => ({ ...p, karigar_name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50" />
                      </div>
                      {refineryForm.batch_type === 'LOSS_ENTRY' ? (
                        <>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Melting Loss (g)</label>
                            <input type="number" step="0.001" value={refineryForm.melting_loss_wt} onChange={(e) => setRefineryForm((p) => ({ ...p, melting_loss_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Ghat / Wastage (g)</label>
                            <input type="number" step="0.001" value={refineryForm.ghat_wastage_wt} onChange={(e) => setRefineryForm((p) => ({ ...p, ghat_wastage_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Breakage Wt (g)</label>
                            <input type="number" step="0.001" value={refineryForm.breakage_wt} onChange={(e) => setRefineryForm((p) => ({ ...p, breakage_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Scrap Sent (g)</label>
                            <input type="number" step="0.001" value={refineryForm.scrap_sent_wt} onChange={(e) => setRefineryForm((p) => ({ ...p, scrap_sent_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Tested Touch %</label>
                            <input type="number" step="0.01" value={refineryForm.tested_touch_pct} onChange={(e) => setRefineryForm((p) => ({ ...p, tested_touch_pct: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Recovered Fine Wt (g)</label>
                            <input type="number" step="0.001" placeholder="Auto from scrap × touch" value={refineryForm.recovered_fine_wt} onChange={(e) => setRefineryForm((p) => ({ ...p, recovered_fine_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Post Into Inventory Bucket</label>
                            <select value={refineryForm.target_bucket} onChange={(e) => setRefineryForm((p) => ({ ...p, target_bucket: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50">
                              <option value="Metals & Components">Metals &amp; Components</option>
                              <option value="OLD_GOLD">OLD_GOLD Exchange Bucket</option>
                            </select>
                          </div>
                          {refineryForm.target_bucket === 'Metals & Components' && (
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Credit Existing Metal Item (or leave auto-create)</label>
                              <select value={refineryForm.inventory_item_id} onChange={(e) => setRefineryForm((p) => ({ ...p, inventory_item_id: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50">
                                <option value="">Auto-create new Refinery Fine Gold lot</option>
                                {inventoryItems
                                  .filter((it) => it.category === 'Metals & Components')
                                  .map((it) => (
                                    <option key={it.id} value={it.id}>{it.name} ({it.sku}) — Stock: {it.current_stock}</option>
                                  ))}
                              </select>
                            </div>
                          )}
                        </>
                      )}
                      <div className="flex items-end">
                        <button type="submit" className="w-full py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer">
                          {refineryForm.batch_type === 'FINE_GOLD_RECOVERY' ? 'Post Recovery to Inventory' : 'Record Loss'}
                        </button>
                      </div>
                    </form>

                    {lossRefineryBatches.length > 0 && (
                      <div className="overflow-x-auto pt-2 border-t border-neutral-100">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                              <th className="py-2 px-3">Batch</th>
                              <th className="py-2 px-3">Type</th>
                              <th className="py-2 px-3">Job / Karigar</th>
                              <th className="py-2 px-3 text-right">Loss / Ghat</th>
                              <th className="py-2 px-3 text-right">Touch / Recovered Fine</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {lossRefineryBatches.slice(0, 8).map((b) => (
                              <tr key={b.id}>
                                <td className="py-2 px-3 font-mono font-semibold text-neutral-900">{b.batch_no}</td>
                                <td className="py-2 px-3 text-[11px]">{b.batch_type}</td>
                                <td className="py-2 px-3">{b.job_no || '—'} • {b.karigar_name || '—'}</td>
                                <td className="py-2 px-3 text-right font-mono">
                                  {Number(b.melting_loss_wt || 0).toFixed(3)}g / {Number(b.ghat_wastage_wt || 0).toFixed(3)}g
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-amber-800">
                                  {b.batch_type === 'FINE_GOLD_RECOVERY'
                                    ? `${b.tested_touch_pct}% → ${Number(b.recovered_fine_wt || 0).toFixed(3)}g`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center text-xs text-neutral-400">
                  Select a Job Card to view floor execution.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1B: DEDICATED JOB STATUS TAB */}
        {activeTab === 'job_status' && (
          selectedJob ? (
            <JobStatusPanel
              jobs={jobs}
              selectedJob={selectedJob}
              onSelectJob={setSelectedJob}
              boms={boms}
              processes={processes}
              onRefresh={loadAll}
              onJumpToProcessDef={() => setActiveTab('processes')}
            />
          ) : (
            <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center text-xs text-neutral-400">
              No job cards available. Assign a job card from Job Definition first.
            </div>
          )
        )}

        {/* TAB 1C: PRODUCTION REGISTERS */}
        {activeTab === 'registers' && (() => {
          const filteredReg = registerRows.filter((r) => {
            if (registerPreset === 'WIP' && r.stage_status !== 'WIP') return false;
            if (registerPreset === 'PENDING' && r.stage_status !== 'PENDING') return false;
            if (registerPreset === 'ISSUE' && r.issue_voucher === '—') return false;
            if (registerPreset === 'RETURN' && r.return_voucher === '—') return false;
            if (registerPreset === 'QC' && r.qc_status === 'PENDING') return false;
            if (registerSearch.trim()) {
              const q = registerSearch.toLowerCase();
              const hit =
                (r.job_no || '').toLowerCase().includes(q) ||
                (r.sku || '').toLowerCase().includes(q) ||
                (r.client_name || '').toLowerCase().includes(q) ||
                (r.process_code || '').toLowerCase().includes(q) ||
                (r.worker_name || '').toLowerCase().includes(q);
              if (!hit) return false;
            }
            return true;
          });

          const exportRegCsv = () => {
            const headers = ['Job No', 'Order No', 'Client', 'SKU', 'Process', 'Status', 'Worker', 'Issue Voucher', 'Return Voucher', 'Iss Wt', 'Ret Wt', 'Scrap', 'Dust', 'Loss Wt', 'Loss %', 'QC'];
            const csv = [
              headers.join(','),
              ...filteredReg.map((r) => [
                r.job_no, r.order_no, `"${r.client_name}"`, r.sku, r.process_code, r.stage_status,
                `"${r.worker_name}"`, r.issue_voucher, r.return_voucher, r.iss_gross_wt, r.ret_gross_wt,
                r.scrap_wt, r.dust_wt, r.loss_wt, r.loss_pct, r.qc_status,
              ].join(',')),
            ].join('\n');
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `production-register-${registerPreset.toLowerCase()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          };

          return (
            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    { id: 'ALL', label: 'All Rows' },
                    { id: 'WIP', label: 'WIP Register' },
                    { id: 'PENDING', label: 'Pending Register' },
                    { id: 'ISSUE', label: 'Issue Register' },
                    { id: 'RETURN', label: 'Return / Performance' },
                    { id: 'QC', label: 'QC Confirmation' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setRegisterPreset(p.id)}
                      className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                        registerPreset === p.id ? 'bg-amber-700 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Filter job, SKU, client, process..."
                    value={registerSearch}
                    onChange={(e) => setRegisterSearch(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-neutral-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={exportRegCsv}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                  <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Job No</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">Client</th>
                      <th className="py-2.5 px-3">Process</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Worker</th>
                      <th className="py-2.5 px-3">Issue Vch</th>
                      <th className="py-2.5 px-3">Return Vch</th>
                      <th className="py-2.5 px-3 text-right">Iss Wt</th>
                      <th className="py-2.5 px-3 text-right">Ret Wt</th>
                      <th className="py-2.5 px-3 text-right">Loss Wt</th>
                      <th className="py-2.5 px-3 text-right">Loss %</th>
                      <th className="py-2.5 px-3">QC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredReg.length === 0 ? (
                      <tr><td colSpan={13} className="py-10 text-center text-neutral-400">No register rows match this filter.</td></tr>
                    ) : (
                      filteredReg.map((r) => (
                        <tr key={r.row_id} className="hover:bg-neutral-50/70">
                          <td className="py-2 px-3 font-mono font-semibold text-amber-800">{r.job_no}</td>
                          <td className="py-2 px-3 font-mono">{r.sku}</td>
                          <td className="py-2 px-3">{r.client_name}</td>
                          <td className="py-2 px-3 font-mono font-semibold">{r.process_code}</td>
                          <td className="py-2 px-3">{r.stage_status}</td>
                          <td className="py-2 px-3">{r.worker_name}</td>
                          <td className="py-2 px-3 font-mono">{r.issue_voucher}</td>
                          <td className="py-2 px-3 font-mono">{r.return_voucher}</td>
                          <td className="py-2 px-3 text-right font-mono">{r.iss_gross_wt}g</td>
                          <td className="py-2 px-3 text-right font-mono">{r.ret_gross_wt}g</td>
                          <td className="py-2 px-3 text-right font-mono">{r.loss_wt}g</td>
                          <td className="py-2 px-3 text-right font-mono">{r.loss_pct}%</td>
                          <td className="py-2 px-3">{r.qc_status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB 2: JOB DEFINITION & REGISTER */}
        {activeTab === 'jobs' && (
          <div className="space-y-6">
            {pendingOrderItems.length > 0 && (
              <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">
                  Pending Orders Ready for Job Assignment ({pendingOrderItems.length})
                </div>
                <div className="divide-y divide-neutral-100 text-xs">
                  {pendingOrderItems.map((oi) => (
                    <div key={oi.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono font-semibold text-neutral-900">{oi.sku}</span>
                        <span className="ml-2 text-neutral-700">{oi.item_name}</span>
                        <span className="ml-2 text-neutral-400">
                          • {oi.metal} {oi.fineness} • Pending: {Number(oi.pcs) - Number(oi.assigned_pcs || 0)} pcs
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openAssignModal(oi)}
                        className="px-3 py-1.5 bg-amber-700 text-white rounded-lg font-medium cursor-pointer"
                      >
                        Assign Job Card
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-neutral-900">Job Definition Register</h2>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search job, order, SKU..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={exportJobsCsv}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 font-semibold text-neutral-500 uppercase">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Job No</th>
                      <th className="py-2.5 px-3">Repair</th>
                      <th className="py-2.5 px-3">Process</th>
                      <th className="py-2.5 px-3">Order No</th>
                      <th className="py-2.5 px-3">Client</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">Item</th>
                      <th className="py-2.5 px-3">Metal</th>
                      <th className="py-2.5 px-3 text-right">Ord Pcs</th>
                      <th className="py-2.5 px-3 text-right">Job Pcs</th>
                      <th className="py-2.5 px-3 text-right">Gross Wt</th>
                      <th className="py-2.5 px-3 text-right">Net Wt</th>
                      <th className="py-2.5 px-3">JLot No</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredJobs.map((j) => (
                      <tr key={j.id} className="hover:bg-neutral-50/70">
                        <td className="py-2.5 px-3">{new Date(j.created_at).toLocaleDateString()}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-amber-800">{j.job_no}</td>
                        <td className="py-2.5 px-3">{j.is_repair ? 'Yes' : 'No'}</td>
                        <td className="py-2.5 px-3 font-mono">{(j.process_sequence || []).join(' → ')}</td>
                        <td className="py-2.5 px-3 font-mono">{j.order_no}</td>
                        <td className="py-2.5 px-3">{j.client_name || 'Stock'}</td>
                        <td className="py-2.5 px-3 font-mono">{j.sku}</td>
                        <td className="py-2.5 px-3">{j.item_name}</td>
                        <td className="py-2.5 px-3">{j.metal}</td>
                        <td className="py-2.5 px-3 text-right">{j.ord_pcs}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{j.job_pcs}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{j.gross_wt}g</td>
                        <td className="py-2.5 px-3 text-right font-mono">{j.net_wt}g</td>
                        <td className="py-2.5 px-3 font-mono">{j.jlot_no || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === 'orders' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleCreateOrder} className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-5 space-y-3 text-xs h-fit">
              <h2 className="text-sm font-semibold text-neutral-900">Create Production Order</h2>
              <select
                value={ordForm.sku}
                onChange={(e) => handleSkuSelectForOrder(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white"
              >
                <option value="">Pick SKU to auto-fill specs...</option>
                {boms.map((b) => (
                  <option key={b.id} value={b.sku}>{b.sku} — {b.item_name}</option>
                ))}
                {inventoryItems.map((it) => (
                  <option key={it.id} value={it.sku}>{it.sku} — {it.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2.5">
                <input type="text" required placeholder="SKU *" value={ordForm.sku} onChange={(e) => setOrdForm((p) => ({ ...p, sku: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                <input type="text" required placeholder="Item Name *" value={ordForm.item_name} onChange={(e) => setOrdForm((p) => ({ ...p, item_name: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <select value={ordForm.order_type} onChange={(e) => setOrdForm((p) => ({ ...p, order_type: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                  <option>Client Order</option>
                  <option>Stock</option>
                  <option>Repair</option>
                </select>
                <input type="text" placeholder="Client Name" value={ordForm.client_name} onChange={(e) => setOrdForm((p) => ({ ...p, client_name: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <input type="number" min="1" required placeholder="Qty / Pcs *" value={ordForm.pcs} onChange={(e) => setOrdForm((p) => ({ ...p, pcs: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <input type="date" value={ordForm.del_date} onChange={(e) => setOrdForm((p) => ({ ...p, del_date: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <textarea rows={2} placeholder="Client remarks..." value={ordForm.remarks} onChange={(e) => setOrdForm((p) => ({ ...p, remarks: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              <button type="submit" className="w-full py-2.5 bg-amber-700 text-white font-medium rounded-xl cursor-pointer">
                Save Production Order
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">Production Orders</div>
              <div className="divide-y divide-neutral-100 text-xs">
                {orders.map((o) => (
                  <div key={o.id} className="p-4 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold text-neutral-900">{o.order_no}</span>
                      <span className="ml-2 text-neutral-600">{o.client_name || 'Stock'}</span>
                      <span className="ml-2 text-[11px] text-amber-800">{o.order_type}</span>
                    </div>
                    <span className="text-[11px] text-neutral-400">{new Date(o.created_at).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: SKU BOM */}
        {activeTab === 'bom' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveBom} className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-neutral-900">SKU Master BOM</h2>
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualWtOverride}
                      onChange={(e) => setManualWtOverride(e.target.checked)}
                    />
                    <span>Manual Weight Override</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setManualWtOverride(false);
                      setBomForm(emptyBomForm);
                    }}
                    className="text-xs text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    Clear Form
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">SKU *</label>
                  <input type="text" required placeholder="e.g. BGP-1120" value={bomForm.sku} onChange={(e) => setBomForm((p) => ({ ...p, sku: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Item Name *</label>
                  <input type="text" required placeholder="e.g. Solitaire Pendant" value={bomForm.item_name} onChange={(e) => setBomForm((p) => ({ ...p, item_name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Design No</label>
                  <input type="text" placeholder="e.g. D-402" value={bomForm.design_no} onChange={(e) => setBomForm((p) => ({ ...p, design_no: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Item Type / Category</label>
                  <input type="text" placeholder="e.g. Ring, Pendant" value={bomForm.category} onChange={(e) => setBomForm((p) => ({ ...p, category: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal</label>
                  <input type="text" placeholder="e.g. Gold" value={bomForm.metal} onChange={(e) => setBomForm((p) => ({ ...p, metal: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Purity / Touch</label>
                  <input type="text" placeholder="e.g. 22K (916)" value={bomForm.fineness} onChange={(e) => setBomForm((p) => ({ ...p, fineness: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Color</label>
                  <input type="text" placeholder="e.g. Yellow" value={bomForm.color} onChange={(e) => setBomForm((p) => ({ ...p, color: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Size</label>
                  <input type="text" placeholder="e.g. 16" value={bomForm.size} onChange={(e) => setBomForm((p) => ({ ...p, size: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-medium text-neutral-600">Net Wt (g)</label>
                    <ScaleReadButton currentValue={bomForm.net_wt} onWeight={(w) => setBomForm((p) => ({ ...p, net_wt: w }))} />
                  </div>
                  <input type="number" step="0.001" placeholder="0.000" value={bomForm.net_wt} onChange={(e) => setBomForm((p) => ({ ...p, net_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Comp Wt (g)</label>
                  <input type="number" step="0.001" placeholder="0.000" value={bomForm.comp_wt} onChange={(e) => setBomForm((p) => ({ ...p, comp_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-medium text-neutral-600">Gross Wt (g)</label>
                    <ScaleReadButton currentValue={bomForm.gross_wt} onWeight={(w) => setBomForm((p) => ({ ...p, gross_wt: w }))} />
                  </div>
                  <input type="number" step="0.001" placeholder="0.000" value={bomForm.gross_wt} onChange={(e) => setBomForm((p) => ({ ...p, gross_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Fine Wt (g)</label>
                  <input type="number" step="0.001" placeholder="0.000" value={bomForm.fine_wt} onChange={(e) => setBomForm((p) => ({ ...p, fine_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Wastage %</label>
                  <input type="number" step="0.1" placeholder="0.0" value={bomForm.wastage_pct} onChange={(e) => setBomForm((p) => ({ ...p, wastage_pct: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Labour Rate</label>
                  <input type="number" placeholder="0" value={bomForm.labour_rate} onChange={(e) => setBomForm((p) => ({ ...p, labour_rate: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal Rate / g</label>
                  <input type="number" placeholder="e.g. 7200" value={bomForm.metal_rate_per_g} onChange={(e) => setBomForm((p) => ({ ...p, metal_rate_per_g: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                </div>
              </div>

              {(() => {
                const snap = computeBomCostSnapshot(bomForm);
                return (
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-[11px]">
                    <span className="font-semibold text-amber-900">BOM Costing Breakdown (Syncs Read-Only to Inventory SKU):</span>
                    <div className="flex flex-wrap items-center gap-4 font-mono text-neutral-800">
                      <span>Metal: ₹{snap.metal_cost.toLocaleString()}</span>
                      <span>Stones: ₹{snap.stone_cost.toLocaleString()}</span>
                      <span>Comp: ₹{snap.component_cost.toLocaleString()}</span>
                      <span>Labour: ₹{snap.labour_cost.toLocaleString()}</span>
                      <span className="font-semibold text-amber-900">Total: ₹{snap.total_cost.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })()}

              {/* SKU Images Upload */}
              <div className="space-y-2 pt-2 border-t border-neutral-100">
                <label className="block font-semibold text-neutral-800">SKU Images</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length === 0) return;
                      try {
                        const res = await uploadShopFiles({
                          files,
                          module: 'skus',
                          entityRef: bomForm.sku || 'sku-bom',
                        });
                        const urls = (res.files || []).map((f) => f.public_url).filter(Boolean);
                        if (urls.length > 0) {
                          setBomForm((p) => ({
                            ...p,
                            images: [...(p.images || []), ...urls],
                          }));
                        }
                      } catch (err) {
                        alert(err.message || 'Failed to upload SKU images.');
                      } finally {
                        e.target.value = '';
                      }
                    }}
                    className="text-[11px] text-neutral-500 file:mr-2 file:py-1 file:px-3 file:rounded-lg file:border file:border-neutral-200 file:bg-neutral-50 file:text-neutral-700 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setIsBomFilePickerOpen(true)}
                    className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 cursor-pointer"
                  >
                    Pick from Files
                  </button>
                </div>
                {(bomForm.images || []).length > 0 && (
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {(bomForm.images || []).map((imgSrc, idx) => (
                      <div key={idx} className="relative border border-neutral-200 rounded-xl p-1 bg-neutral-50">
                        <img src={imgSrc} alt={`SKU ${idx + 1}`} className="w-16 h-16 object-contain rounded-lg" />
                        <div className="flex items-center justify-between gap-1 mt-1 text-[10px]">
                          {idx === 0 ? (
                            <span className="text-amber-700 font-semibold">Primary</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setBomForm((p) => {
                                  const arr = [...(p.images || [])];
                                  const [picked] = arr.splice(idx, 1);
                                  return { ...p, images: [picked, ...arr] };
                                })
                              }
                              className="text-neutral-600 hover:underline cursor-pointer"
                            >
                              Set Primary
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setBomForm((p) => ({
                                ...p,
                                images: (p.images || []).filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Default Process Sequence */}
              <div>
                <label className="block font-medium text-neutral-700 mb-1.5">Default Process Sequence</label>
                <div className="flex flex-wrap gap-1.5">
                  {processes.map((pr) => {
                    const active = (bomForm.default_process_ids || []).includes(pr.code);
                    return (
                      <button
                        key={pr.code}
                        type="button"
                        onClick={() =>
                          setBomForm((p) => ({
                            ...p,
                            default_process_ids: active
                              ? (p.default_process_ids || []).filter((c) => c !== pr.code)
                              : [...(p.default_process_ids || []), pr.code],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg font-mono border cursor-pointer ${
                          active ? 'bg-amber-700 text-white border-amber-700' : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                        }`}
                      >
                        {pr.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stone BOM Lines */}
              <div className="space-y-2 pt-2 border-t border-neutral-100">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-800">Stone BOM Lines</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBomForm((p) => ({
                        ...p,
                        stone_bom: [
                          ...(p.stone_bom || []),
                          { stone_sku: '', shape: '', quality: '', color: '', size: '', pcs: 1, wt_per_pcs: 0, total_ct: 0, setting_type: '', setting_rate: 0 },
                        ],
                      }))
                    }
                    className="px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 rounded-lg font-medium cursor-pointer"
                  >
                    + Add Stone Row
                  </button>
                </div>
                {(bomForm.stone_bom || []).map((st, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 bg-neutral-50 p-2.5 rounded-xl border border-neutral-200">
                    <input type="text" placeholder="Stone SKU/Name" value={st.stone_sku} onChange={(e) => setBomForm((p) => ({ ...p, stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, stone_sku: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="text" placeholder="Shape" value={st.shape} onChange={(e) => setBomForm((p) => ({ ...p, stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, shape: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="number" placeholder="Pcs" value={st.pcs} onChange={(e) => {
                      const pcs = Number(e.target.value || 0);
                      setBomForm((p) => ({ ...p, stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, pcs, total_ct: Number((pcs * Number(x.wt_per_pcs || 0)).toFixed(3)) } : x)) }));
                    }} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="number" step="0.001" placeholder="Wt/Pcs (ct)" value={st.wt_per_pcs} onChange={(e) => {
                      const w = Number(e.target.value || 0);
                      setBomForm((p) => ({ ...p, stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, wt_per_pcs: w, total_ct: Number((Number(x.pcs || 0) * w).toFixed(3)) } : x)) }));
                    }} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="text" readOnly value={`Total: ${st.total_ct} ct`} className="px-2 py-1 bg-neutral-100 border border-neutral-200 rounded font-mono" />
                    <button type="button" onClick={() => setBomForm((p) => ({ ...p, stone_bom: p.stone_bom.filter((_, i) => i !== idx) }))} className="text-red-600 hover:underline text-left cursor-pointer">Remove</button>
                  </div>
                ))}
              </div>

              {/* Component BOM Lines */}
              <div className="space-y-2 pt-2 border-t border-neutral-100">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-800">Component BOM Lines</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBomForm((p) => ({
                        ...p,
                        component_bom: [
                          ...(p.component_bom || []),
                          { component_name: '', metal: 'Gold', purity: '22K', pcs: 1, weight: 0, loss_pct: 0, rate: 0 },
                        ],
                      }))
                    }
                    className="px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 rounded-lg font-medium cursor-pointer"
                  >
                    + Add Component Row
                  </button>
                </div>
                {(bomForm.component_bom || []).map((cp, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 bg-neutral-50 p-2.5 rounded-xl border border-neutral-200">
                    <input type="text" placeholder="Component Name" value={cp.component_name} onChange={(e) => setBomForm((p) => ({ ...p, component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, component_name: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="text" placeholder="Metal" value={cp.metal} onChange={(e) => setBomForm((p) => ({ ...p, component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, metal: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="number" placeholder="Pcs" value={cp.pcs} onChange={(e) => setBomForm((p) => ({ ...p, component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, pcs: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="number" step="0.001" placeholder="Weight (g)" value={cp.weight} onChange={(e) => setBomForm((p) => ({ ...p, component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, weight: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <input type="number" placeholder="Rate" value={cp.rate} onChange={(e) => setBomForm((p) => ({ ...p, component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, rate: e.target.value } : x)) }))} className="px-2 py-1 bg-white border border-neutral-200 rounded" />
                    <button type="button" onClick={() => setBomForm((p) => ({ ...p, component_bom: p.component_bom.filter((_, i) => i !== idx) }))} className="text-red-600 hover:underline text-left cursor-pointer">Remove</button>
                  </div>
                ))}
              </div>

              <button type="submit" className="px-6 py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                Save SKU BOM
              </button>
            </form>

            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">Saved SKU BOMs ({boms.length})</div>
              <div className="divide-y divide-neutral-100 text-xs">
                {boms.map((b) => (
                  <div key={b.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-neutral-900">{b.sku}</span>
                      <span className="ml-2 text-neutral-700">{b.item_name}</span>
                      <span className="ml-2 text-[11px] text-neutral-400">
                        • {(b.stone_bom || []).length} Stones • {(b.component_bom || []).length} Components
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-neutral-500 font-mono">{b.metal} {b.fineness} • {b.gross_wt}g / {b.net_wt}g</span>
                      <button
                        type="button"
                        onClick={() => setBomForm({ ...emptyBomForm, ...b })}
                        className="px-2.5 py-1 border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PROCESS MASTER */}
        {activeTab === 'processes' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleSaveProcess} className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-5 space-y-3 text-xs h-fit">
              <h2 className="text-sm font-semibold text-neutral-900">Add / Update Process</h2>
              <input type="text" required placeholder="Code (e.g. CAD, ST, QC) *" value={procForm.code} onChange={(e) => setProcForm((p) => ({ ...p, code: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono uppercase" />
              <input type="text" required placeholder="Process Name *" value={procForm.name} onChange={(e) => setProcForm((p) => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Order" value={procForm.sequence_order} onChange={(e) => setProcForm((p) => ({ ...p, sequence_order: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <input type="number" step="0.1" placeholder="Allowed Loss %" value={procForm.allowed_loss_pct} onChange={(e) => setProcForm((p) => ({ ...p, allowed_loss_pct: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <label className="inline-flex items-center gap-2 text-neutral-700 cursor-pointer">
                <input type="checkbox" checked={procForm.requires_qc} onChange={(e) => setProcForm((p) => ({ ...p, requires_qc: e.target.checked }))} />
                Requires QC Approval
              </label>
              <button type="submit" className="w-full py-2.5 bg-amber-700 text-white font-medium rounded-xl cursor-pointer">Save Process</button>
            </form>
            <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">Process Master</div>
              <div className="divide-y divide-neutral-100 text-xs">
                {processes.map((p) => (
                  <div key={p.id} className="px-5 py-3 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold text-amber-800">{p.code}</span>
                      <span className="ml-2 font-medium text-neutral-900">{p.name}</span>
                    </div>
                    <span className="text-neutral-500">
                      Loss: {p.allowed_loss_pct}% {p.requires_qc ? '• QC Gate' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Process Console Modal */}
      {activeProcessCode && selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h3 className="text-sm font-semibold text-neutral-900">
                Process Console: <span className="font-mono text-amber-800">{activeProcessCode}</span> ({selectedJob.job_no})
              </h3>
              <button type="button" onClick={() => setActiveProcessCode(null)} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2.5">
              <Link
                to={`/inventory?jobCard=${encodeURIComponent(selectedJob.job_no)}&process=${encodeURIComponent(activeProcessCode)}`}
                className="block w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl text-center"
              >
                Issue Material from Inventory ({activeProcessCode})
              </Link>
              <button
                type="button"
                onClick={() => {
                  setActiveProcessCode(null);
                  setActiveTab('job_status');
                }}
                className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white font-medium rounded-xl cursor-pointer"
              >
                View Return / Performance &amp; QC in Job Status
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Job Modal */}
      {assignItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h3 className="text-sm font-semibold">Assign Job Card ({assignItem.sku})</h3>
              <button type="button" onClick={() => setAssignItem(null)} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAssignJob} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <input type="text" required placeholder="Job No *" value={jobForm.job_no} onChange={(e) => setJobForm((p) => ({ ...p, job_no: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                <input type="number" min="1" required placeholder="Job Pcs *" value={jobForm.job_pcs} onChange={(e) => setJobForm((p) => ({ ...p, job_pcs: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <input type="text" placeholder="JLot No" value={jobForm.jlot_no} onChange={(e) => setJobForm((p) => ({ ...p, jlot_no: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-neutral-200 rounded-lg cursor-pointer">
                  <input type="checkbox" checked={jobForm.is_repair} onChange={(e) => setJobForm((p) => ({ ...p, is_repair: e.target.checked }))} />
                  <span>Repair Job</span>
                </label>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1.5">Select Process Sequence</label>
                <div className="flex flex-wrap gap-1.5">
                  {processes.map((pr) => {
                    const active = jobForm.process_sequence.includes(pr.code);
                    return (
                      <button
                        key={pr.code}
                        type="button"
                        onClick={() =>
                          setJobForm((p) => ({
                            ...p,
                            process_sequence: active
                              ? p.process_sequence.filter((c) => c !== pr.code)
                              : [...p.process_sequence, pr.code],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg font-mono border cursor-pointer ${
                          active ? 'bg-amber-700 text-white border-amber-700' : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                        }`}
                      >
                        {pr.code}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="submit" className="w-full py-2.5 bg-amber-700 text-white font-medium rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Create Job Card
              </button>
            </form>
          </div>
        </div>
      )}
      <FilePickerModal
        isOpen={isBomFilePickerOpen}
        onClose={() => setIsBomFilePickerOpen(false)}
        module="skus"
        entityRef={bomForm.sku || 'sku-bom'}
        title="Select or Upload SKU Image"
        onSelect={(url) => {
          setBomForm((p) => ({
            ...p,
            images: [...(p.images || []), url],
          }));
        }}
      />
    </ModuleShell>
  );
};
