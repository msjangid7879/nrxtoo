import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  RotateCcw,
  Edit3,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { OrdersWorkspacePanel } from '../../components/OrdersWorkspacePanel.jsx';
import { ReadyCostingPanel } from './ReadyCostingPanel.jsx';
import { JobDefinitionPanel } from './JobDefinitionPanel.jsx';
import { ProductionDashboardPanel } from './ProductionDashboardPanel.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { SkuBomModal } from '../../components/SkuBomModal.jsx';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import { hasProductionModuleAccess } from '../../utils/moduleAccess.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import {
  deriveTargetReadyDate,
  getStageDueStatus,
  normalizeStageSchedule,
  resolveStageDueDate,
} from '../../utils/productionScheduleUtils.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';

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
  const { isAdmin: isPermAdmin, canTab, canPrint, canRevealClientNames } = useModulePermissions('production');
  const isAdmin =
    isPermAdmin ||
    user?.role === 'ADMIN' ||
    user?.role === 'PLATFORM_SUPER_ADMIN' ||
    user?.hr_level === 'DIRECTOR';
  const canShowNames = Boolean(canRevealClientNames);
  const canCreateOrder = canTab('orders', 'create');
  const canCreateJob = canTab('jobs', 'create');
  const canUpdateJob = canTab('jobs', 'update');
  const canDeleteJob = canTab('jobs', 'delete');
  const canPrintJobs = canPrint('jobs');
  const canUpdateFloor = canTab('floor', 'update');
  const canCreateBom = canTab('bom', 'create');
  const canUpdateBom = canTab('bom', 'update');
  const canManageProcesses = canTab('processes', 'create') || canTab('processes', 'update');
  const [clientCodes, setClientCodes] = useState([]);
  const getClientDisplay = (row) => {
    if (!row) return 'Stock';
    if (canShowNames && row.client_name) {
      return row.client_code && row.client_code !== row.client_name
        ? `${row.client_code} (${row.client_name})`
        : row.client_name;
    }
    return row.client_code || (row.order_type === 'Stock' ? 'Stock' : row.client_name || 'Stock');
  };
  const canAccessProduction = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    if (t && ['dashboard', 'floor', 'job_status', 'costing', 'registers', 'jobs', 'orders', 'bom', 'processes'].includes(t)) {
      return t;
    }
    return 'dashboard';
  });
  const newOrderSkuParam = searchParams.get('newOrderSku') || '';
  const clientCodeParam = searchParams.get('clientCode') || '';

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['dashboard', 'floor', 'job_status', 'costing', 'registers', 'jobs', 'orders', 'bom', 'processes'].includes(t)) {
      setActiveTab(t);
    }
    const skuQ = searchParams.get('sku');
    if (skuQ) {
      setSearch(skuQ);
    }
  }, [searchParams]);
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
  const [skuBomModal, setSkuBomModal] = useState({ open: false, initialBom: null });
  const [bomRefreshTick, setBomRefreshTick] = useState(0);
  const [tabSyncTick, setTabSyncTick] = useState(0);
  const [eligibleCostingCount, setEligibleCostingCount] = useState(0);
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
    client_id: '',
    client_code: '',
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

  // Job Assignment Modal & Numeric Sequence State
  const [assignItem, setAssignItem] = useState(null);
  const [assignError, setAssignError] = useState('');
  const [jobSeqConfig, setJobSeqConfig] = useState({
    job_number_start: 1,
    last_job_number: 0,
    next_job_number: 1,
  });
  const [startJobFromInput, setStartJobFromInput] = useState('1');
  const [seqFeedback, setSeqFeedback] = useState(null);
  const [savingSeq, setSavingSeq] = useState(false);
  const [repairableStockItems, setRepairableStockItems] = useState([]);
  const [jobForm, setJobForm] = useState({
    job_no: '',
    is_repair: false,
    job_pcs: '1',
    jlot_no: '',
    prod_date: new Date().toISOString().slice(0, 10),
    del_date: '',
    remarks: '',
    process_sequence: [],
    process_due_dates: {},
  });

  // Job Process Definition (with Stage Due Dates) modal state
  const [processDefJob, setProcessDefJob] = useState(null);
  const [processDefSequence, setProcessDefSequence] = useState([]);
  const [processDefDueDates, setProcessDefDueDates] = useState({});
  const [processDefError, setProcessDefError] = useState('');
  const [processDefSaving, setProcessDefSaving] = useState(false);

  // Repair from Stock modal state (reuses original Job #)
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [repairForm, setRepairForm] = useState({
    inventory_item_id: '',
    qty: '1',
    reason: '',
    process_sequence: [],
    process_due_dates: {},
  });
  const [repairError, setRepairError] = useState('');
  const [repairSaving, setRepairSaving] = useState(false);

  const loadAll = async () => {
    const canCostingRead = canTab('costing', 'read');
    return Promise.all([
      apiRequest('/production/overview')
        .then((res) => {
          if (res.success) {
            setProcesses(res.processes || []);
            setBoms(res.boms || []);
            setOrders(res.orders || []);
            setOrderItems(res.order_items || []);
            setJobs(res.jobs || []);
            setRepairableStockItems(res.repairable_stock_items || []);
            setWipRoutes(res.wip_routes || []);
            setLossRefineryBatches(res.loss_refinery || []);
            if (res.job_sequence) {
              setJobSeqConfig(res.job_sequence);
              setStartJobFromInput(String(res.job_sequence.job_number_start || 1));
            }
            if (res.jobs?.length > 0) {
              setSelectedJob((prev) => (prev ? res.jobs.find((j) => j.id === prev.id) || res.jobs[0] : res.jobs[0]));
            } else {
              setSelectedJob(null);
            }
          }
        })
        .catch(() => {}),

      apiRequest('/inventory')
        .then((res) => {
          if (res.success) setInventoryItems(res.items || []);
        })
        .catch(() => {}),

      apiRequest('/production/register')
        .then((res) => {
          if (res.success) setRegisterRows(res.rows || []);
        })
        .catch(() => {}),

      apiRequest('/inventory/client-codes')
        .then((res) => {
          if (res.success && Array.isArray(res.clients)) setClientCodes(res.clients);
        })
        .catch(() => {}),

      canCostingRead
        ? apiRequest('/production/costings/bootstrap')
            .then((res) => {
              if (res.success) {
                const list = res.eligible_jobs || res.jobs || [];
                setEligibleCostingCount(list.length);
              }
            })
            .catch(() => {})
        : Promise.resolve(),
    ]);
  };

  const didMountTabRef = useRef(false);

  useEffect(() => {
    if (!canAccessProduction) return;
    if (!didMountTabRef.current) {
      didMountTabRef.current = true;
      loadAll();
      return;
    }
    loadAll();
    setTabSyncTick((n) => n + 1);
  }, [canAccessProduction, activeTab]);

  useEffect(() => {
    if (!selectedJob) return;
    const seq = Array.isArray(selectedJob.process_sequence) ? selectedJob.process_sequence : [];
    const curIdx = Math.min(Math.max(0, Number(selectedJob.current_process_idx || 0)), Math.max(0, seq.length - 1));
    if (seq[curIdx]) {
      setWipForm((p) => ({ ...p, stage_code: seq[curIdx] }));
    }
  }, [selectedJob?.id, selectedJob?.current_process_idx]);

  const pendingOrderItems = useMemo(() => {
    const activeOrderIds = new Set(
      (orders || [])
        .filter((o) => String(o.status || '').toUpperCase() !== 'CANCELLED')
        .map((o) => o.id)
    );
    return orderItems.filter(
      (oi) =>
        activeOrderIds.has(oi.order_id) &&
        Number(oi.pcs || 1) > Number(oi.assigned_pcs || 0)
    );
  }, [orderItems, orders]);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (j) =>
        formatJobNo(j.job_no).toLowerCase().includes(q) ||
        (j.job_no || '').toLowerCase().includes(q) ||
        (j.order_no || '').toLowerCase().includes(q) ||
        (j.client_code || '').toLowerCase().includes(q) ||
        (canShowNames && (j.client_name || '').toLowerCase().includes(q)) ||
        (j.sku || '').toLowerCase().includes(q)
    );
  }, [jobs, search, canShowNames]);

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
        client_id: ordForm.client_id ? Number(ordForm.client_id) : null,
        client_code: ordForm.client_code || '',
        client_name: ordForm.order_type === 'Stock' ? 'Stock' : ordForm.client_name || '',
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
      setOrdForm({ order_type: 'Client Order', client_id: '', client_code: '', client_name: '', ref_no: '', del_date: '', remarks: '', sku: '', item_name: '', metal: 'Gold', fineness: '22K (916)', color: 'Yellow', size: '', gross_wt: '', net_wt: '', pcs: '1' });
      loadAll();
      setActiveTab('jobs');
    }
  };

  const findActiveBomForSku = (skuVal) => {
    const target = String(skuVal || '').trim().toUpperCase();
    if (!target) return null;
    return boms.find((b) => String(b.sku || '').trim().toUpperCase() === target && b.is_active !== false) || null;
  };

  const openAssignModal = (oi) => {
    setAssignItem(oi);
    setAssignError('');
    setJobForm({
      job_no: String(jobSeqConfig.next_job_number || 1),
      is_repair: false,
      job_pcs: String(Math.max(1, Number(oi.pcs || 1) - Number(oi.assigned_pcs || 0))),
      jlot_no: '',
      prod_date: new Date().toISOString().slice(0, 10),
      del_date: '',
      remarks: oi.order_remarks || '',
      process_sequence: processes.filter((p) => p.is_active).slice(0, 5).map((p) => p.code),
      process_due_dates: {},
    });
  };

  const handleAssignJob = async (e) => {
    e.preventDefault();
    if (!assignItem) return;
    setAssignError('');
    try {
      const stage_schedule = (jobForm.process_sequence || []).map((code, idx) => ({
        stage_order: idx + 1,
        process_code: code,
        stage_due_date: jobForm.process_due_dates?.[code] || null,
      }));
      const res = await apiRequest('/production/jobs', {
        method: 'POST',
        body: JSON.stringify({
          order_item_id: assignItem.id,
          ...jobForm,
          stage_schedule,
        }),
      });
      if (res.success) {
        setAssignItem(null);
        setSelectedJob(res.job);
        loadAll();
        setActiveTab('floor');
      }
    } catch (err) {
      setAssignError(err.message || 'Failed to assign job card.');
    }
  };

  const openProcessDefModal = (job) => {
    if (!job) return;
    const norm = normalizeStageSchedule({
      process_sequence: job.process_sequence || [],
      process_due_dates: job.process_due_dates || {},
      stage_schedule: job.stage_schedule || [],
    });
    setProcessDefJob(job);
    setProcessDefSequence(norm.processSequence);
    setProcessDefDueDates(norm.processDueDates);
    setProcessDefError('');
  };

  const handleSaveProcessDef = async (e) => {
    e.preventDefault();
    if (!processDefJob) return;
    if (processDefSequence.length === 0) {
      setProcessDefError('Select at least one stage for this Job Card.');
      return;
    }
    setProcessDefSaving(true);
    setProcessDefError('');
    try {
      const stage_schedule = processDefSequence.map((code, idx) => ({
        stage_order: idx + 1,
        process_code: code,
        stage_due_date: processDefDueDates?.[code] || null,
      }));
      const res = await apiRequest(`/production/jobs/${processDefJob.id}/process-definition`, {
        method: 'PUT',
        body: JSON.stringify({
          process_sequence: processDefSequence,
          process_due_dates: processDefDueDates,
          stage_schedule,
        }),
      });
      if (res.success) {
        setProcessDefJob(null);
        loadAll();
        setSeqFeedback({
          type: 'success',
          text: `Updated Process Definition & stage due dates for Job ${formatJobNo(processDefJob.job_no)}.`,
        });
      }
    } catch (err) {
      setProcessDefError(err.message || 'Failed to save process definition.');
    } finally {
      setProcessDefSaving(false);
    }
  };

  const openRepairModal = () => {
    const firstItem = repairableStockItems[0] || null;
    const initSeq =
      firstItem && Array.isArray(firstItem.process_sequence) && firstItem.process_sequence.length > 0
        ? firstItem.process_sequence
        : processes.filter((p) => p.is_active).slice(0, 5).map((p) => p.code);
    setRepairForm({
      inventory_item_id: firstItem?.inventory_item_id || '',
      qty: '1',
      reason: '',
      process_sequence: initSeq,
      process_due_dates: {},
    });
    setRepairError('');
    setRepairModalOpen(true);
  };

  const handleCreateRepairFromStock = async (e) => {
    e.preventDefault();
    if (!repairForm.inventory_item_id) {
      setRepairError('Select a posted Jewellery stock item first.');
      return;
    }
    if ((repairForm.process_sequence || []).length === 0) {
      setRepairError('Select at least one repair process stage.');
      return;
    }
    setRepairSaving(true);
    setRepairError('');
    try {
      const stage_schedule = (repairForm.process_sequence || []).map((code, idx) => ({
        stage_order: idx + 1,
        process_code: code,
        stage_due_date: repairForm.process_due_dates?.[code] || null,
      }));
      const res = await apiRequest('/production/jobs/repair-from-stock', {
        method: 'POST',
        body: JSON.stringify({
          inventory_item_id: repairForm.inventory_item_id,
          qty: Number(repairForm.qty || 1),
          reason: repairForm.reason,
          process_sequence: repairForm.process_sequence,
          process_due_dates: repairForm.process_due_dates,
          stage_schedule,
        }),
      });
      if (res.success) {
        setRepairModalOpen(false);
        setSelectedJob(res.job);
        loadAll();
        setSeqFeedback({
          type: 'success',
          text: res.message || `Repair initiated on existing Job #${res.reused_job_no}.`,
        });
      }
    } catch (err) {
      setRepairError(err.message || 'Failed to initiate repair from stock.');
    } finally {
      setRepairSaving(false);
    }
  };

  const handleSaveJobSequence = async (e) => {
    e.preventDefault();
    setSavingSeq(true);
    setSeqFeedback(null);
    try {
      const res = await apiRequest('/production/job-sequence', {
        method: 'PUT',
        body: JSON.stringify({ job_number_start: startJobFromInput }),
      });
      if (res.success && res.job_sequence) {
        setJobSeqConfig(res.job_sequence);
        setStartJobFromInput(String(res.job_sequence.job_number_start));
        setSeqFeedback({
          type: 'success',
          text: `Saved. Next job number will start from ${res.job_sequence.next_job_number}.`,
        });
      }
    } catch (err) {
      setSeqFeedback({ type: 'error', text: err.message || 'Could not update start number.' });
    } finally {
      setSavingSeq(false);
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
    const headers = ['Date', 'Job No', 'Repair', 'Process', 'Prod Date', 'Ord Date', 'Order No', 'Client', 'Ref No', 'SKU', 'Item', 'Metal', 'Color', 'Size', 'Ord Pcs', 'Job Pcs', 'Gross Wt', 'Net Wt', 'Del Date', 'JLot No', 'Remarks', ...AUDIT_CSV_HEADERS];
    const rows = filteredJobs.map((j) => [
      new Date(j.created_at).toLocaleDateString(),
      formatJobNo(j.job_no),
      j.is_repair ? 'Yes' : 'No',
      `"${(j.process_sequence || []).join(' -> ')}"`,
      j.prod_date ? String(j.prod_date).slice(0, 10) : '',
      j.order_date ? String(j.order_date).slice(0, 10) : '',
      j.order_no || '',
      `"${getClientDisplay(j)}"`,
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
      ...getAuditCsvValues(j).map((v) => `"${String(v).replace(/"/g, '""')}"`),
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

  const productionNavItems = MODULE_NAV_CONFIG.production.map((item) => {
    const badges = {
      floor: jobs.length,
      job_status: jobs.length,
      costing: eligibleCostingCount,
      registers: registerRows.length,
      jobs: pendingOrderItems.length,
      orders: orders.length,
      bom: boms.length,
      processes: processes.length,
    };
    return badges[item.id] !== undefined ? { ...item, badge: badges[item.id] } : item;
  });

  return (
    <ModuleShell
      moduleName="Production"
      navItems={productionNavItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <main className="max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-3 sm:py-4 space-y-4">
        {/* TAB 0: PRODUCTION DASHBOARD */}
        {activeTab === 'dashboard' && (
          <ProductionDashboardPanel
            canCreateOrder={canCreateOrder}
            canCreateJob={canCreateJob}
            canCostingRead={canTab('costing', 'read')}
            refreshTrigger={bomRefreshTick + tabSyncTick}
            onNavigateTab={setActiveTab}
            onJumpToJob={(jobOrRow, targetTab = 'floor') => {
              const matched = jobs.find(
                (j) =>
                  j.id === jobOrRow?.id ||
                  (jobOrRow?.job_no && String(j.job_no) === String(jobOrRow.job_no))
              );
              if (matched) setSelectedJob(matched);
              else if (jobOrRow?.id) setSelectedJob(jobOrRow);
              setActiveTab(targetTab);
            }}
          />
        )}

        {/* TAB 1: FLOOR EXECUTION */}
        {activeTab === 'floor' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-4 space-y-2 h-fit">
              <h2 className="text-xs font-semibold uppercase text-neutral-500 px-1">Active Job Cards</h2>
              {jobs.length === 0 ? (
                <p className="text-xs text-neutral-400 py-6 text-center">No data</p>
              ) : (
                jobs.map((j) => {
                  const jTarget = deriveTargetReadyDate(j);
                  const jDue = getStageDueStatus(jTarget, j.status === 'COMPLETED');
                  return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setSelectedJob(j)}
                    className={`w-full text-left p-3 rounded-xl border text-xs cursor-pointer ${
                      selectedJob?.id === j.id ? 'border-amber-700 bg-amber-50/40' : 'border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold text-neutral-900">
                      <span className="font-mono">#{formatJobNo(j.job_no)}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">{j.status}</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5 flex flex-wrap items-center justify-between gap-1">
                      <span>{j.sku} • {getClientDisplay(j)} • {j.job_pcs} pcs</span>
                      {jDue.dueDate && (
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                            jDue.isOverdue
                              ? 'bg-rose-100 text-rose-800 font-semibold'
                              : jDue.isDueToday
                                ? 'bg-amber-100 text-amber-900 font-semibold'
                                : 'bg-neutral-100 text-neutral-600'
                          }`}
                        >
                          Ready: {jDue.dueDate}
                        </span>
                      )}
                    </div>
                  </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-8 space-y-4">
              {selectedJob ? (
                <>
                  <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {(() => {
                        const inheritedImg =
                          (Array.isArray(selectedJob.sku_images) && selectedJob.sku_images[0]) ||
                          findActiveBomForSku(selectedJob.sku)?.images?.[0] ||
                          '';
                        return (
                          <div className="flex items-center gap-3">
                            {inheritedImg ? (
                              <img
                                src={resolveMediaUrl(inheritedImg)}
                                alt={selectedJob.sku || 'SKU'}
                                className="w-12 h-12 rounded-xl object-contain bg-white border border-neutral-200 p-1 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center text-[10px] font-mono text-neutral-500 shrink-0">
                                {selectedJob.sku || 'SKU'}
                              </div>
                            )}
                            <div>
                              <h3 className="text-sm font-semibold text-neutral-900 flex flex-wrap items-center gap-2">
                                <span>{formatJobNo(selectedJob.job_no)} • {selectedJob.item_name || selectedJob.sku}</span>
                                {(selectedJob.repair_flag || selectedJob.is_repair) && (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                    Repair{Number(selectedJob.repair_cycle || 0) > 0 ? ` C${selectedJob.repair_cycle}` : ''}
                                  </span>
                                )}
                              </h3>
                              <p className="text-xs text-neutral-500">
                                Order: {selectedJob.order_no} • Client: {getClientDisplay(selectedJob)} • {selectedJob.metal} ({selectedJob.color})
                              </p>
                              {(() => {
                                const targetReady = deriveTargetReadyDate(selectedJob);
                                const targetState = getStageDueStatus(targetReady, selectedJob.status === 'COMPLETED');
                                if (!targetState.dueDate) return null;
                                return (
                                  <span
                                    className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                                      targetState.isOverdue
                                        ? 'bg-rose-50 text-rose-800 border-rose-300 font-semibold'
                                        : targetState.isDueToday
                                          ? 'bg-amber-50 text-amber-900 border-amber-300 font-semibold'
                                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    }`}
                                  >
                                    <Calendar className="w-3 h-3" />
                                    <span>
                                      Target Ready: {targetState.dueDate}
                                      {targetState.isOverdue ? ' (OVERDUE)' : ''}
                                    </span>
                                  </span>
                                );
                              })()}
                              <AuditBadge variant="inline" record={selectedJob} className="mt-1" />
                            </div>
                          </div>
                        );
                      })()}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('job_status')}
                          className="px-3 py-2 bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-800 text-xs font-medium rounded-xl cursor-pointer"
                        >
                          View Job Status
                        </button>
                        {canUpdateFloor && selectedJob.status !== 'COMPLETED' && (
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

                    {(() => {
                      const seq = Array.isArray(selectedJob.process_sequence) ? selectedJob.process_sequence : [];
                      const curIdx = Math.min(
                        Math.max(0, Number(selectedJob.current_process_idx || 0)),
                        Math.max(0, seq.length - 1)
                      );
                      const currentDefinedProcess = seq[curIdx] || null;
                      const jobStageList =
                        Array.isArray(selectedJob.stage_schedule) && selectedJob.stage_schedule.length > 0
                          ? selectedJob.stage_schedule
                          : Array.isArray(selectedJob.stages)
                          ? selectedJob.stages
                          : [];
                      const activeStageObj = jobStageList.find(
                        (s) => String(s.process_code) === String(currentDefinedProcess)
                      );
                      const currentDueIso = currentDefinedProcess
                        ? resolveStageDueDate(selectedJob, currentDefinedProcess)
                        : '';
                      const currentDueState = getStageDueStatus(
                        currentDueIso,
                        selectedJob.status === 'COMPLETED'
                      );

                      return (
                        <div className="space-y-2 pt-2 border-t border-neutral-100">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="text-neutral-500">Current Defined Process:</span>
                              {currentDefinedProcess ? (
                                <span className="px-3 py-1 rounded-lg bg-amber-700 text-white font-mono text-xs font-semibold">
                                  {currentDefinedProcess}
                                </span>
                              ) : (
                                <span className="text-neutral-400">No process defined</span>
                              )}
                              {currentDueState.dueDate && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                                    currentDueState.isOverdue
                                      ? 'bg-rose-50 text-rose-800 border-rose-300 font-semibold'
                                      : currentDueState.isDueToday
                                        ? 'bg-amber-50 text-amber-900 border-amber-300 font-semibold'
                                        : 'bg-neutral-50 text-neutral-700 border-neutral-200'
                                  }`}
                                >
                                  {currentDueState.isOverdue ? (
                                    <AlertTriangle className="w-3 h-3 text-rose-700" />
                                  ) : (
                                    <Calendar className="w-3 h-3 text-neutral-500" />
                                  )}
                                  <span>{currentDueState.label}</span>
                                </span>
                              )}
                              {activeStageObj?.process_remark && (
                                <span className="px-2 py-0.5 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-700 text-[11px]">
                                  Note: {activeStageObj.process_remark}
                                </span>
                              )}
                              {seq.length > 0 && (
                                <span className="text-[11px] text-neutral-400">
                                  (Stage {curIdx + 1} of {seq.length})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {canUpdateJob && (
                                <button
                                  type="button"
                                  onClick={() => openProcessDefModal(selectedJob)}
                                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit Due Dates
                                </button>
                              )}
                              {currentDefinedProcess && (
                                <button
                                  type="button"
                                  onClick={() => setActiveProcessCode(currentDefinedProcess)}
                                  className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                                >
                                  Open {currentDefinedProcess} Console
                                </button>
                              )}
                            </div>
                          </div>

                          {seq.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {seq.map((code, sIdx) => {
                                const isDone = selectedJob.status === 'COMPLETED' || sIdx < curIdx;
                                const isCurrent = selectedJob.status !== 'COMPLETED' && sIdx === curIdx;
                                const stageObj = jobStageList.find(
                                  (s) => String(s.process_code) === String(code)
                                );
                                const dueIso = resolveStageDueDate(selectedJob, code);
                                const dState = getStageDueStatus(dueIso, isDone);
                                return (
                                  <div
                                    key={`${code}-${sIdx}`}
                                    title={stageObj?.process_remark ? `${code}: ${stageObj.process_remark}` : code}
                                    className={`px-2 py-1 rounded-lg border text-[10px] font-mono inline-flex items-center gap-1.5 ${
                                      dState.isOverdue
                                        ? 'bg-rose-50 border-rose-300 text-rose-800'
                                        : isCurrent
                                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                                          : isDone
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                            : 'bg-neutral-50 border-neutral-200 text-neutral-600'
                                    }`}
                                  >
                                    <span className="font-semibold">{code}</span>
                                    {dState.dueDate && (
                                      <span className={dState.isOverdue ? 'font-bold underline' : 'opacity-80'}>
                                        P:{dState.dueDate}{dState.isOverdue ? '!' : ''}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <JobCardPanel
                    runId={selectedJob.id}
                    currentStageName={
                      (Array.isArray(selectedJob.process_sequence) &&
                        selectedJob.process_sequence[
                          Math.min(
                            Math.max(0, Number(selectedJob.current_process_idx || 0)),
                            Math.max(0, selectedJob.process_sequence.length - 1)
                          )
                        ]) ||
                      ''
                    }
                    stages={selectedJob.process_sequence || []}
                    onVoucherRecorded={loadAll}
                  />

                  {/* WIP Stage & Karigar Routing */}
                  <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-900">
                          WIP Stage &amp; Karigar Routing ({formatJobNo(selectedJob.job_no)})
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
                        <MasterSelect
                          moduleKey="production"
                          masterType="wip_stage"
                          value={wipForm.stage_code}
                          onChange={(val) => setWipForm((p) => ({ ...p, stage_code: val }))}
                          placeholder="Select WIP stage..."
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Karigar / Artisan *</label>
                        <input required placeholder="e.g. Ramesh Karigar" value={wipForm.karigar_name} onChange={(e) => setWipForm((p) => ({ ...p, karigar_name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-neutral-50" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">Department</label>
                        <MasterSelect
                          moduleKey="hr"
                          masterType="department"
                          allowEmpty
                          value={wipForm.department}
                          onChange={(val) => setWipForm((p) => ({ ...p, department: val }))}
                          placeholder="Select department..."
                        />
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
                      {canUpdateFloor && (
                        <div className="flex items-end">
                          <button type="submit" className="w-full py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer">
                            Route WIP Stage
                          </button>
                        </div>
                      )}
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
                      {canUpdateFloor && (
                        <div className="flex items-end">
                          <button type="submit" className="w-full py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer">
                            {refineryForm.batch_type === 'FINE_GOLD_RECOVERY' ? 'Post Recovery to Inventory' : 'Record Loss'}
                          </button>
                        </div>
                      )}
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
                                <td className="py-2 px-3">{b.job_no ? formatJobNo(b.job_no) : '—'} • {b.karigar_name || '—'}</td>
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
                  No data
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1B: DEDICATED JOB STATUS TAB */}
        {activeTab === 'job_status' && (
          <JobStatusPanel
            jobs={jobs}
            selectedJob={selectedJob}
            onSelectJob={setSelectedJob}
            boms={boms}
            processes={processes}
            onRefresh={loadAll}
            onJumpToProcessDef={() => setActiveTab('processes')}
            showClientNames={canShowNames}
          />
        )}

        {/* TAB 1B-2: READY JEWELLERY COSTING (+ AUTO INVENTORY IN) */}
        {activeTab === 'costing' && (
          <ReadyCostingPanel
            activeShop={activeShop}
            canRevealNames={canShowNames}
            canCreate={canTab('costing', 'create')}
            canUpdate={canTab('costing', 'update')}
            canDelete={canTab('costing', 'delete')}
            refreshTrigger={bomRefreshTick + tabSyncTick}
            onInventoryPosted={loadAll}
          />
        )}

        {/* TAB 1C: PRODUCTION REGISTERS */}
        {activeTab === 'registers' && (() => {
          const filteredReg = registerRows.filter((r) => {
            if (registerPreset === 'WIP' && r.stage_status !== 'WIP') return false;
            if (registerPreset === 'PENDING' && r.stage_status !== 'PENDING') return false;
            if (registerPreset === 'OVERDUE' && !(r.is_overdue && r.stage_status !== 'COMPLETED')) return false;
            if (registerPreset === 'ISSUE' && r.issue_voucher === '—') return false;
            if (registerPreset === 'RETURN' && r.return_voucher === '—') return false;
            if (registerPreset === 'QC' && r.qc_status === 'PENDING') return false;
            if (registerSearch.trim()) {
              const q = registerSearch.toLowerCase();
              const hit =
                formatJobNo(r.job_no).toLowerCase().includes(q) ||
                (r.job_no || '').toLowerCase().includes(q) ||
                (r.sku || '').toLowerCase().includes(q) ||
                (r.client_code || '').toLowerCase().includes(q) ||
                (canShowNames && (r.client_name || '').toLowerCase().includes(q)) ||
                (r.process_code || '').toLowerCase().includes(q) ||
                (r.p_date || r.stage_due_date || '').toLowerCase().includes(q) ||
                (r.target_ready_date || '').toLowerCase().includes(q) ||
                (r.worker_name || '').toLowerCase().includes(q);
              if (!hit) return false;
            }
            return true;
          });

          const exportRegCsv = () => {
            const headers = ['Job No', 'Order No', 'Client', 'SKU', 'Process', 'P-Date', 'Target Ready', 'Overdue', 'Stage Remark', 'Status', 'Worker', 'Issue Voucher', 'Return Voucher', 'Iss Wt', 'Ret Wt', 'Scrap', 'Dust', 'Loss Wt', 'Loss %', 'QC', ...AUDIT_CSV_HEADERS];
            const csv = [
              headers.join(','),
              ...filteredReg.map((r) => [
                formatJobNo(r.job_no), r.order_no, `"${getClientDisplay(r)}"`, r.sku, r.process_code,
                r.p_date || r.stage_due_date || '', r.target_ready_date || '', r.is_overdue ? 'YES' : 'NO',
                `"${String(r.process_remark || '').replace(/"/g, '""')}"`, r.stage_status,
                `"${r.worker_name}"`, r.issue_voucher, r.return_voucher, r.iss_gross_wt, r.ret_gross_wt,
                r.scrap_wt, r.dust_wt, r.loss_wt, r.loss_pct, r.qc_status,
                ...getAuditCsvValues(r).map((v) => `"${String(v).replace(/"/g, '""')}"`),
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
                    { id: 'OVERDUE', label: 'Overdue P-Date' },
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
                      <th className="py-2.5 px-3">P-Date</th>
                      <th className="py-2.5 px-3">Target Ready</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Worker</th>
                      <th className="py-2.5 px-3">Issue Vch</th>
                      <th className="py-2.5 px-3">Return Vch</th>
                      <th className="py-2.5 px-3 text-right">Iss Wt</th>
                      <th className="py-2.5 px-3 text-right">Ret Wt</th>
                      <th className="py-2.5 px-3 text-right">Loss Wt</th>
                      <th className="py-2.5 px-3 text-right">Loss %</th>
                      <th className="py-2.5 px-3">QC</th>
                      <th className="py-2.5 px-3">Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredReg.length === 0 ? (
                      <tr><td colSpan={16} className="py-10 text-center text-neutral-400">No record</td></tr>
                    ) : (
                      filteredReg.map((r) => {
                        const pDateVal = r.p_date || r.stage_due_date || null;
                        const pState = getStageDueStatus(pDateVal, r.stage_status === 'COMPLETED');
                        return (
                        <tr key={r.row_id} className={pState.isOverdue ? 'bg-rose-50/45 hover:bg-rose-50/70' : 'hover:bg-neutral-50/70'}>
                          <td className="py-2 px-3 font-mono font-semibold text-amber-800">{formatJobNo(r.job_no)}</td>
                          <td className="py-2 px-3 font-mono">{r.sku}</td>
                          <td className="py-2 px-3 font-mono">{getClientDisplay(r)}</td>
                          <td className="py-2 px-3">
                            <div className="font-mono font-semibold">{r.process_code}</div>
                            {r.process_remark && (
                              <div className="text-[10px] text-neutral-500 max-w-[140px] truncate" title={r.process_remark}>
                                {r.process_remark}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono">
                            {pState.dueDate ? (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  pState.isOverdue
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : pState.isDueToday
                                      ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                      : 'bg-neutral-100 text-neutral-700'
                                }`}
                              >
                                {pState.dueDate}{pState.isOverdue ? ' OVERDUE' : ''}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono text-neutral-700">{r.target_ready_date || '—'}</td>
                          <td className="py-2 px-3">{r.stage_status}</td>
                          <td className="py-2 px-3">{r.worker_name}</td>
                          <td className="py-2 px-3 font-mono">{r.issue_voucher}</td>
                          <td className="py-2 px-3 font-mono">{r.return_voucher}</td>
                          <td className="py-2 px-3 text-right font-mono">{r.iss_gross_wt}g</td>
                          <td className="py-2 px-3 text-right font-mono">{r.ret_gross_wt}g</td>
                          <td className="py-2 px-3 text-right font-mono">{r.loss_wt}g</td>
                          <td className="py-2 px-3 text-right font-mono">{r.loss_pct}%</td>
                          <td className="py-2 px-3">{r.qc_status}</td>
                          <td className="py-2 px-3"><AuditBadge variant="table" record={r} /></td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB 2: JOB DEFINITION & REGISTER */}
        {activeTab === 'jobs' && (
          <JobDefinitionPanel
            activeShop={activeShop}
            currentUser={user}
            canRevealNames={canShowNames}
            canCreate={canCreateJob}
            canUpdate={canUpdateJob}
            canDelete={canDeleteJob}
            canPrint={canPrintJobs}
            canCreateBom={canCreateBom}
            refreshTrigger={bomRefreshTick + tabSyncTick}
            onOpenSkuBomModal={(oi) =>
              setSkuBomModal({
                open: true,
                initialBom: {
                  sku: oi.sku || '',
                  item_name: oi.item_name || '',
                  metal: oi.metal || 'Gold',
                  fineness: oi.fineness || '22K (916)',
                  color: oi.color || 'Yellow',
                  size: oi.size || '',
                  gross_wt: oi.gross_wt ?? '',
                  net_wt: oi.net_wt ?? '',
                },
              })
            }
            onJobChanged={loadAll}
            onJumpToJob={(jobOrRow, targetTab = 'floor') => {
              const matched = jobs.find(
                (j) =>
                  j.id === jobOrRow?.id ||
                  (jobOrRow?.job_no && String(j.job_no) === String(jobOrRow.job_no))
              );
              if (matched) setSelectedJob(matched);
              else if (jobOrRow?.id) setSelectedJob(jobOrRow);
              setActiveTab(targetTab);
            }}
          />
        )}

        {/* TAB 3: ORDERS */}
        {activeTab === 'orders' && (
          <OrdersWorkspacePanel
            sourceModule="production"
            activeShop={activeShop}
            currentUser={user}
            canRevealNames={canShowNames}
            canCreate={canCreateOrder}
            canUpdate={canTab('orders', 'update')}
            canDelete={canTab('orders', 'delete')}
            initialOrderSku={newOrderSkuParam}
            initialClientCode={clientCodeParam}
            onOrderChanged={loadAll}
          />
        )}

        {/* TAB 4: SKU BOM */}
        {activeTab === 'bom' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveBom} className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-neutral-900">SKU Master BOM</h2>
                <div className="flex items-center gap-4">
                  {canCreateBom && (
                    <button
                      type="button"
                      onClick={() => setSkuBomModal({ open: true, initialBom: null })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Create SKU &amp; BOM
                    </button>
                  )}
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
                          module: 'sku',
                          entityRef: bomForm.sku || 'unassigned',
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
                {boms.length === 0 ? (
                  <div className="py-10 text-center text-neutral-400">No data</div>
                ) : (
                  boms.map((b) => (
                  <div key={b.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-neutral-900">{b.sku}</span>
                      <span className="ml-2 text-neutral-700">{b.item_name}</span>
                      {b.assigned_client_code && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-mono text-[10px] font-semibold">
                          Client: {b.assigned_client_code}
                          {canShowNames && b.assigned_client_name ? ` (${b.assigned_client_name})` : ''}
                        </span>
                      )}
                      <span className="ml-2 text-[11px] text-neutral-400">
                        • {(b.stone_bom || []).length} Stones • {(b.component_bom || []).length} Components
                      </span>
                      <AuditBadge variant="inline" record={b} className="mt-1" />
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
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PROCESS MASTER */}
        {activeTab === 'processes' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {canManageProcesses && (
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
            )}
            <div className={`${canManageProcesses ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-neutral-200 rounded-2xl overflow-hidden`}>
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">Process Master</div>
              <div className="divide-y divide-neutral-100 text-xs">
                {processes.map((p) => (
                  <div key={p.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-amber-800">{p.code}</span>
                      <span className="ml-2 font-medium text-neutral-900">{p.name}</span>
                      <AuditBadge variant="inline" record={p} className="mt-0.5" />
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
      {assignItem && (() => {
        const assignBom = findActiveBomForSku(assignItem.sku);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
                <h3 className="text-sm font-semibold">Assign Job Card ({assignItem.sku})</h3>
                <button type="button" onClick={() => setAssignItem(null)} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              {!assignBom && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">Active SKU &amp; BOM Required</p>
                    <p className="text-[11px] text-rose-700 mt-0.5">
                      Create an active SKU &amp; BOM for <span className="font-mono font-semibold">{assignItem.sku}</span> before generating a Job Card.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSkuBomModal({
                        open: true,
                        initialBom: {
                          sku: assignItem.sku || '',
                          item_name: assignItem.item_name || '',
                          metal: assignItem.metal || 'Gold',
                          fineness: assignItem.fineness || '22K (916)',
                          color: assignItem.color || 'Yellow',
                          size: assignItem.size || '',
                          gross_wt: assignItem.gross_wt ?? '',
                          net_wt: assignItem.net_wt ?? '',
                        },
                      })
                    }
                    className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-medium cursor-pointer shrink-0"
                  >
                    + Create SKU &amp; BOM
                  </button>
                </div>
              )}
              <form onSubmit={handleAssignJob} className="space-y-3">
              {assignError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {assignError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  placeholder="Job No (numeric) *"
                  value={jobForm.job_no}
                  onChange={(e) => setJobForm((p) => ({ ...p, job_no: e.target.value.replace(/[^0-9]/g, '') }))}
                  className="px-3 py-2 border border-neutral-200 rounded-lg font-mono"
                />
                <input type="number" min="1" required placeholder="Job Pcs *" value={jobForm.job_pcs} onChange={(e) => setJobForm((p) => ({ ...p, job_pcs: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <input type="text" placeholder="JLot No" value={jobForm.jlot_no} onChange={(e) => setJobForm((p) => ({ ...p, jlot_no: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-neutral-200 rounded-lg cursor-pointer">
                  <input type="checkbox" checked={jobForm.is_repair} onChange={(e) => setJobForm((p) => ({ ...p, is_repair: e.target.checked }))} />
                  <span>Repair Job</span>
                </label>
              </div>
              <div className="space-y-2">
                <label className="block font-medium text-neutral-700">Job Process Definition (Select Stages &amp; Set Due Dates)</label>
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
                {jobForm.process_sequence.length > 0 && (
                  <div className="border border-neutral-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                    <table className="w-full text-left text-[11px] border-collapse">
                      <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase">
                        <tr>
                          <th className="py-1.5 px-2.5 w-8">#</th>
                          <th className="py-1.5 px-2.5">Stage</th>
                          <th className="py-1.5 px-2.5">Stage Due Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {jobForm.process_sequence.map((code, sIdx) => {
                          const pInfo = processes.find((p) => p.code === code);
                          return (
                            <tr key={code}>
                              <td className="py-1.5 px-2.5 font-mono text-neutral-400">{sIdx + 1}</td>
                              <td className="py-1.5 px-2.5 font-medium text-neutral-800">
                                <span className="font-mono text-amber-800">{code}</span>
                                {pInfo?.name ? <span className="text-neutral-500 ml-1.5">— {pInfo.name}</span> : null}
                              </td>
                              <td className="py-1.5 px-2.5">
                                <input
                                  type="date"
                                  value={jobForm.process_due_dates?.[code] || ''}
                                  onChange={(e) =>
                                    setJobForm((prev) => ({
                                      ...prev,
                                      process_due_dates: {
                                        ...(prev.process_due_dates || {}),
                                        [code]: e.target.value,
                                      },
                                    }))
                                  }
                                  className="px-2 py-1 border border-neutral-200 rounded-lg text-[11px] bg-white font-mono"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={!assignBom}
                className="w-full py-2.5 bg-amber-700 text-white font-medium rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5" /> Create Job Card
              </button>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Job Process Definition (Stage Sequence + Due Dates) Modal */}
      {processDefJob && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4 text-xs shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  Job Process Definition — {formatJobNo(processDefJob.job_no)} ({processDefJob.sku})
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Configure workshop stages and target Due Date per stage row.
                </p>
              </div>
              <button type="button" onClick={() => setProcessDefJob(null)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {processDefError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {processDefError}
              </div>
            )}

            <form onSubmit={handleSaveProcessDef} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1.5">Toggle Stages</label>
                <div className="flex flex-wrap gap-1.5">
                  {processes.map((pr) => {
                    const active = processDefSequence.includes(pr.code);
                    return (
                      <button
                        key={pr.code}
                        type="button"
                        onClick={() =>
                          setProcessDefSequence((prev) =>
                            active ? prev.filter((c) => c !== pr.code) : [...prev, pr.code]
                          )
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

              <div className="border border-neutral-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase">
                    <tr>
                      <th className="py-2 px-3 w-8">#</th>
                      <th className="py-2 px-3">Process Stage</th>
                      <th className="py-2 px-3">Due Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {processDefSequence.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-5 text-center text-neutral-400">Select at least one process stage above.</td>
                      </tr>
                    ) : (
                      processDefSequence.map((code, sIdx) => {
                        const pInfo = processes.find((p) => p.code === code);
                        return (
                          <tr key={code}>
                            <td className="py-2 px-3 font-mono text-neutral-400">{sIdx + 1}</td>
                            <td className="py-2 px-3 font-medium text-neutral-800">
                              <span className="font-mono text-amber-800">{code}</span>
                              {pInfo?.name ? <span className="text-neutral-500 ml-1.5">— {pInfo.name}</span> : null}
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="date"
                                value={processDefDueDates?.[code] || ''}
                                onChange={(e) =>
                                  setProcessDefDueDates((prev) => ({ ...prev, [code]: e.target.value }))
                                }
                                className="px-2 py-1 border border-neutral-200 rounded-lg bg-white font-mono text-[11px]"
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProcessDefJob(null)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processDefSaving || processDefSequence.length === 0}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {processDefSaving ? 'Saving...' : 'Save Process Definition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Repair From Stock Modal (Reuses Existing Original Job #) */}
      {repairModalOpen && (() => {
        const selectedRepItem =
          repairableStockItems.find((s) => s.inventory_item_id === repairForm.inventory_item_id) || null;
        return (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4 text-xs shadow-xl">
              <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-rose-700" />
                    <span>Repair from Stock (Reuse Original Job #)</span>
                  </h3>
                  <p className="text-[11px] text-neutral-500 mt-0.5">
                    Moves finished jewellery posted via Costing back into production while preserving its original Job #.
                  </p>
                </div>
                <button type="button" onClick={() => setRepairModalOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {repairError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {repairError}
                </div>
              )}

              {repairableStockItems.length === 0 ? (
                <div className="py-8 text-center text-neutral-500 space-y-1 border border-dashed border-neutral-200 rounded-xl">
                  <p className="font-medium text-neutral-700">No costed Jewellery inventory items available for repair.</p>
                  <p className="text-[11px] text-neutral-400">
                    Post a Ready Jewellery Costing voucher to Inventory first before initiating Repair from Stock.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleCreateRepairFromStock} className="space-y-3">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Select Costed Inventory Item *</label>
                    <select
                      value={repairForm.inventory_item_id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const match = repairableStockItems.find((s) => s.inventory_item_id === nextId);
                        const initSeq =
                          match && Array.isArray(match.process_sequence) && match.process_sequence.length > 0
                            ? match.process_sequence
                            : processes.filter((p) => p.is_active).slice(0, 5).map((p) => p.code);
                        setRepairForm({
                          inventory_item_id: nextId,
                          qty: '1',
                          reason: '',
                          process_sequence: initSeq,
                          process_due_dates: {},
                        });
                        setRepairError('');
                      }}
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    >
                      {repairableStockItems.map((it) => (
                        <option key={it.inventory_item_id} value={it.inventory_item_id}>
                          {it.sku} — {it.name} ({it.vault_location} • Avail: {it.available_stock} • Orig Job {formatJobNo(it.original_job_no)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedRepItem && (
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-amber-900 font-semibold">
                          Reused Original Job #: <span className="font-mono text-sm">{formatJobNo(selectedRepItem.original_job_no)}</span>
                        </div>
                        <div className="text-[10px] text-amber-800">
                          Source: {selectedRepItem.origin_ref || 'COSTING'} • Next Cycle: C{(selectedRepItem.repair_cycle || 0) + 1} • Available Stock: {selectedRepItem.available_stock}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                        No New Job # Created
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">
                        Repair Qty {selectedRepItem ? `(Max ${selectedRepItem.available_stock})` : ''} *
                      </label>
                      <input
                        type="number"
                        min="1"
                        max={selectedRepItem ? selectedRepItem.available_stock : undefined}
                        step="1"
                        required
                        value={repairForm.qty}
                        onChange={(e) => setRepairForm((p) => ({ ...p, qty: e.target.value }))}
                        className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-neutral-700 mb-1">Repair Instructions / Reason</label>
                      <input
                        type="text"
                        placeholder="e.g. Prong tightening, rhodium re-polish..."
                        value={repairForm.reason}
                        onChange={(e) => setRepairForm((p) => ({ ...p, reason: e.target.value }))}
                        className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block font-medium text-neutral-700">Repair Stages &amp; Due Dates</label>
                    <div className="flex flex-wrap gap-1.5">
                      {processes.map((pr) => {
                        const active = (repairForm.process_sequence || []).includes(pr.code);
                        return (
                          <button
                            key={pr.code}
                            type="button"
                            onClick={() =>
                              setRepairForm((p) => ({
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

                    {(repairForm.process_sequence || []).length > 0 && (
                      <div className="border border-neutral-200 rounded-xl overflow-hidden max-h-40 overflow-y-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase">
                            <tr>
                              <th className="py-1.5 px-2.5 w-8">#</th>
                              <th className="py-1.5 px-2.5">Stage</th>
                              <th className="py-1.5 px-2.5">Due Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {repairForm.process_sequence.map((code, sIdx) => (
                              <tr key={code}>
                                <td className="py-1.5 px-2.5 font-mono text-neutral-400">{sIdx + 1}</td>
                                <td className="py-1.5 px-2.5 font-mono font-semibold text-amber-800">{code}</td>
                                <td className="py-1.5 px-2.5">
                                  <input
                                    type="date"
                                    value={repairForm.process_due_dates?.[code] || ''}
                                    onChange={(e) =>
                                      setRepairForm((p) => ({
                                        ...p,
                                        process_due_dates: {
                                          ...(p.process_due_dates || {}),
                                          [code]: e.target.value,
                                        },
                                      }))
                                    }
                                    className="px-2 py-1 border border-neutral-200 rounded-lg bg-white font-mono text-[11px]"
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setRepairModalOpen(false)}
                      className="px-3.5 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={repairSaving || !selectedRepItem || (selectedRepItem.available_stock || 0) <= 0}
                      className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium cursor-pointer disabled:opacity-50"
                    >
                      {repairSaving ? 'Initiating Repair...' : 'Initiate Repair & Deduct Stock'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        );
      })()}
      <FilePickerModal
        isOpen={isBomFilePickerOpen}
        onClose={() => setIsBomFilePickerOpen(false)}
        module="sku"
        entityRef={bomForm.sku || 'unassigned'}
        title="Select or Upload SKU Image"
        onSelect={(url) => {
          setBomForm((p) => ({
            ...p,
            images: [...(p.images || []), url],
          }));
        }}
      />
      <SkuBomModal
        isOpen={skuBomModal.open}
        initialBom={skuBomModal.initialBom}
        onClose={() => setSkuBomModal({ open: false, initialBom: null })}
        onSaved={() => {
          loadAll();
          setBomRefreshTick((n) => n + 1);
        }}
      />
    </ModuleShell>
  );
};
