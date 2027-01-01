import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderOpen,
  Grid,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import {
  deriveTargetReadyDate,
  formatDateIso,
  getStageDueStatus,
  getTodayLocalIso,
  normalizeStageSchedule,
} from '../../utils/productionScheduleUtils.js';
import { printCustomJobCard, printDocument } from '../../utils/printDocument.js';
import { JobCardFormatDesignerModal } from './JobCardFormatDesignerModal.jsx';
import { MAX_JOB_CARD_TEMPLATES_PER_SHOP } from '../../utils/jobCardTemplateUtils.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';

const PLATING_OPTIONS = ['', 'None', 'Rhodium / White', 'Yellow', 'Rose', 'Two-Tone', 'Black Rhodium'];

const buildEmptyVoucher = ({ nextVrNo = '1', cntPerson = '' } = {}) => ({
  id: null,
  vr_no: String(nextVrNo || '1'),
  vr_date: getTodayLocalIso(),
  cnt_person: cntPerson,
  location_vault: 'MAIN_VAULT',
  show_mould_parts: false,
  fill_tentative_pdate: false,
  tentative_pdate: getTodayLocalIso(),
  remarks: '',
  rows: [],
});

export const JobDefinitionPanel = ({
  activeShop,
  currentUser,
  canRevealNames = false,
  canCreate = false,
  canUpdate = false,
  canDelete = false,
  canPrint = false,
  canCreateBom = false,
  refreshTrigger = 0,
  focusJob = null,
  onOpenSkuBomModal,
  onJobChanged,
  onJumpToJob,
}) => {
  const defaultCntPerson = currentUser?.full_name || currentUser?.user_id || '';
  const currency = activeShop?.currency_symbol || '₹';

  const [bootstrap, setBootstrap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('ADD'); // 'ADD' | 'EDIT'
  const [viewScope, setViewScope] = useState('VOUCHER'); // 'VOUCHER' | 'ALL_JOBS'

  const [voucher, setVoucher] = useState(() =>
    buildEmptyVoucher({ nextVrNo: '1', cntPerson: defaultCntPerson })
  );
  const [selectedRowIdx, setSelectedRowIdx] = useState(0);
  const [selectedStageIdx, setSelectedStageIdx] = useState(0);

  // Filters & sequence controls
  const [orderSearch, setOrderSearch] = useState('');
  const [skuSearch, setSkuSearch] = useState('');
  const [startJobFromInput, setStartJobFromInput] = useState('1');
  const [savingSeq, setSavingSeq] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Modals: Pending Ord Picker, Repair from Stock Picker, Snap Picker
  const [pendingOrdOpen, setPendingOrdOpen] = useState(false);
  const [pendingSearch, setPendingSearch] = useState('');
  const [selectedPendingIds, setSelectedPendingIds] = useState([]);

  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [repairSearch, setRepairSearch] = useState('');
  const [selectedRepairInvId, setSelectedRepairInvId] = useState('');
  const [repairQtyInput, setRepairQtyInput] = useState('1');
  const [repairReasonInput, setRepairReasonInput] = useState('');

  const [snapRowIdx, setSnapRowIdx] = useState(null);
  const [addStageCode, setAddStageCode] = useState('');
  const [formatDesignerOpen, setFormatDesignerOpen] = useState(false);
  const [printPicker, setPrintPicker] = useState({
    open: false,
    variant: 'JOB_CARD',
    jobs: [],
    selectedTemplateId: '',
    scope: 'SELECTED',
  });

  const notify = (text, type = 'success') => {
    setFeedback({ text, type });
    if (type !== 'error') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const getClientDisplay = (row) => {
    if (!row) return 'Stock';
    if (canRevealNames && row.client_name) {
      return row.client_code && row.client_code !== row.client_name
        ? `${row.client_code} (${row.client_name})`
        : row.client_name;
    }
    return row.client_code || (row.order_type === 'Stock' ? 'Stock' : row.client_name || 'Stock');
  };

  const loadBootstrap = async (opts = false) => {
    const normalized =
      typeof opts === 'boolean' ? { keepActive: opts } : opts || {};
    const {
      keepActive = false,
      openVoucherId = null,
      resetToDraft = false,
    } = normalized;

    setLoading(true);
    try {
      const res = await apiRequest('/production/job-definition/bootstrap');
      if (res?.success) {
        setBootstrap(res);
        setStartJobFromInput(String(res.job_sequence?.job_number_start || 1));

        if (resetToDraft) {
          setMode('ADD');
          setViewScope('VOUCHER');
          setVoucher(
            buildEmptyVoucher({
              nextVrNo: res.next_vr_no || '1',
              cntPerson: defaultCntPerson,
            })
          );
          setSelectedRowIdx(0);
          setSelectedStageIdx(0);
        } else {
          const targetId = openVoucherId || (keepActive ? voucher.id : null);
          const matchedVoucher = targetId
            ? (res.vouchers || []).find((v) => v.id === targetId)
            : null;
          if (matchedVoucher) {
            handleOpenVoucher(matchedVoucher);
          } else if (!keepActive) {
            setVoucher((prev) =>
              prev.id
                ? prev
                : {
                    ...buildEmptyVoucher({
                      nextVrNo: res.next_vr_no || '1',
                      cntPerson: defaultCntPerson,
                    }),
                    rows: prev.rows,
                  }
            );
          }
        }
      }
      return res;
    } catch (err) {
      notify(err.message || 'Failed to load Job Definition workspace.', 'error');
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (refreshTrigger > 0) {
      loadBootstrap({ keepActive: Boolean(voucher.id), openVoucherId: voucher.id || null });
    }
  }, [refreshTrigger]);

  useEffect(() => {
    if (!focusJob || !bootstrap) return;
    const targetJobNo = String(focusJob.job_no || '').trim();
    const targetId = focusJob.id || focusJob.job_id || null;
    const vouchersList = bootstrap.vouchers || [];
    const matchedVoucher = vouchersList.find(
      (v) =>
        (focusJob.job_definition_voucher_id && v.id === focusJob.job_definition_voucher_id) ||
        (Array.isArray(v.rows) &&
          v.rows.some(
            (r) =>
              (targetId && (r.job_id === targetId || r.id === targetId)) ||
              (targetJobNo && String(r.job_no || '').trim() === targetJobNo)
          ))
    );
    if (matchedVoucher && typeof handleOpenVoucher === 'function') {
      handleOpenVoucher(matchedVoucher);
      setViewScope('VOUCHER');
      const idx = (matchedVoucher.rows || []).findIndex(
        (r) =>
          (targetId && (r.job_id === targetId || r.id === targetId)) ||
          (targetJobNo && String(r.job_no || '').trim() === targetJobNo)
      );
      if (idx >= 0) setSelectedRowIdx(idx);
    } else {
      setViewScope('ALL_JOBS');
      if (focusJob.sku) setSkuSearch(focusJob.sku);
      if (focusJob.order_no) setOrderSearch(focusJob.order_no);
    }
  }, [focusJob, bootstrap]);

  const processes = bootstrap?.processes || [];
  const allShopJobs = bootstrap?.jobs || [];
  const pendingOrderItems = bootstrap?.pending_order_items || [];
  const repairableStockItems = bootstrap?.repairable_stock_items || [];
  const savedVouchers = bootstrap?.vouchers || [];
  const staffList = bootstrap?.staff_list || [];
  const jobSeq = bootstrap?.job_sequence || { job_number_start: 1, last_job_number: 0, next_job_number: 1 };
  const jobCardTemplates = bootstrap?.job_card_templates || [];
  const templateLimit = Number(bootstrap?.job_card_template_limit || MAX_JOB_CARD_TEMPLATES_PER_SHOP);
  const defaultJobCardTemplate = useMemo(
    () => jobCardTemplates.find((t) => t.is_default) || jobCardTemplates[0] || null,
    [jobCardTemplates]
  );

  const refreshJobCardTemplates = async () => {
    try {
      const res = await apiRequest('/production/job-card-templates');
      if (res?.success) {
        setBootstrap((prev) =>
          prev
            ? {
                ...prev,
                job_card_templates: res.templates || [],
                job_card_template_limit: res.limit || MAX_JOB_CARD_TEMPLATES_PER_SHOP,
              }
            : prev
        );
        return res.templates || [];
      }
    } catch {
      // ignore transient refresh failure
    }
    return jobCardTemplates;
  };

  const defaultProcSequence = useMemo(() => {
    const active = processes.filter((p) => p.is_active !== false).map((p) => p.code);
    return active.slice(0, Math.min(7, active.length));
  }, [processes]);

  const computeNextFreeJobNo = (extraRows = voucher.rows) => {
    const used = new Set(
      allShopJobs.map((j) => Number(formatJobNo(j.job_no))).filter((n) => Number.isInteger(n) && n > 0)
    );
    for (const r of extraRows || []) {
      const n = Number(formatJobNo(r.job_no));
      if (Number.isInteger(n) && n > 0) used.add(n);
    }
    let cand = Math.max(1, Number(jobSeq.next_job_number || 1));
    while (used.has(cand)) cand += 1;
    return String(cand);
  };

  const makeStageRowsFromCodes = (codes = [], tentativeDate = null, prevDueMap = {}, prevRemMap = {}) =>
    codes.map((code, idx) => {
      const d = prevDueMap[code] || tentativeDate || null;
      return {
        stage_order: idx + 1,
        process_code: code,
        p_date: d,
        stage_due_date: d,
        process_remark: prevRemMap[code] || '',
        stage_status: 'PENDING',
      };
    });

  // Filtered view rows (supports Order No# and SKU# filters non-destructively)
  const visibleRows = useMemo(() => {
    const list = voucher.rows || [];
    const oq = orderSearch.trim().toLowerCase();
    const sq = skuSearch.trim().toLowerCase();
    return list
      .map((r, originalIdx) => ({ ...r, _origIdx: originalIdx }))
      .filter((r) => {
        if (oq && !String(r.order_no || '').toLowerCase().includes(oq) && !String(r.ref_no || '').toLowerCase().includes(oq)) {
          return false;
        }
        if (sq && !String(r.sku || '').toLowerCase().includes(sq) && !String(r.item_name || '').toLowerCase().includes(sq)) {
          return false;
        }
        return true;
      });
  }, [voucher.rows, orderSearch, skuSearch]);

  const filteredAllJobs = useMemo(() => {
    const oq = orderSearch.trim().toLowerCase();
    const sq = skuSearch.trim().toLowerCase();
    return allShopJobs.filter((j) => {
      if (oq && !String(j.order_no || '').toLowerCase().includes(oq) && !String(j.ref_no || '').toLowerCase().includes(oq)) {
        return false;
      }
      if (sq && !String(j.sku || '').toLowerCase().includes(sq) && !String(j.item_name || '').toLowerCase().includes(sq)) {
        return false;
      }
      return true;
    });
  }, [allShopJobs, orderSearch, skuSearch]);

  const selectedRow = voucher.rows[selectedRowIdx] || null;

  const selectedStages = useMemo(() => {
    if (!selectedRow) return [];
    const norm = normalizeStageSchedule({
      process_sequence: selectedRow.process_sequence || [],
      process_due_dates: selectedRow.process_due_dates || {},
      stage_schedule: selectedRow.stage_schedule || [],
    });
    return norm.stageSchedule;
  }, [selectedRow]);

  const gridTotals = useMemo(() => {
    return (visibleRows || []).reduce(
      (acc, r) => {
        const ordQty = Number(r.ord_pcs || 0);
        const pcs = Number(r.job_pcs || 0);
        const pnd = Math.max(0, ordQty - pcs);
        return {
          ordQty: acc.ordQty + ordQty,
          pcs: acc.pcs + pcs,
          pndPcs: acc.pndPcs + pnd,
          grossWt: acc.grossWt + Number(r.gross_wt || 0),
          netWt: acc.netWt + Number(r.net_wt || 0),
        };
      },
      { ordQty: 0, pcs: 0, pndPcs: 0, grossWt: 0, netWt: 0 }
    );
  }, [visibleRows]);

  const handleOpenVoucher = (v) => {
    if (!v) return;
    setMode('EDIT');
    setViewScope('VOUCHER');
    setVoucher({
      id: v.id,
      vr_no: String(v.vr_no || ''),
      vr_date: formatDateIso(v.vr_date) || getTodayLocalIso(),
      cnt_person: v.cnt_person || defaultCntPerson,
      location_vault: v.location_vault || 'MAIN_VAULT',
      show_mould_parts: Boolean(v.show_mould_parts),
      fill_tentative_pdate: Boolean(v.fill_tentative_pdate),
      tentative_pdate: formatDateIso(v.tentative_pdate) || getTodayLocalIso(),
      remarks: v.remarks || '',
      created_by_name: v.created_by_name,
      created_at: v.created_at,
      updated_by_name: v.updated_by_name,
      updated_at: v.updated_at,
      rows: (v.rows || []).map((j) => {
        const norm = normalizeStageSchedule({
          process_sequence: j.process_sequence || [],
          process_due_dates: j.process_due_dates || {},
          stage_schedule: j.stage_schedule || [],
        });
        return {
          ...j,
          job_no: formatJobNo(j.job_no),
          ord_pcs: Number(j.ord_pcs || 1),
          job_pcs: Number(j.job_pcs || 1),
          prod_date: formatDateIso(j.prod_date) || getTodayLocalIso(),
          del_date: formatDateIso(j.del_date) || '',
          order_date: formatDateIso(j.order_date) || '',
          process_sequence: norm.processSequence,
          process_due_dates: norm.processDueDates,
          stage_schedule: norm.stageSchedule,
          _repair_committed: Boolean(j.repair_flag || j.repair_source_inventory_id),
        };
      }),
    });
    setSelectedRowIdx(0);
    setSelectedStageIdx(0);
  };

  const handleResetAddMode = () => {
    setMode('ADD');
    setViewScope('VOUCHER');
    setSelectedPendingIds([]);
    setPendingSearch('');
    setRepairSearch('');
    setOrderSearch('');
    setSkuSearch('');
    setVoucher(
      buildEmptyVoucher({
        nextVrNo: bootstrap?.next_vr_no || '1',
        cntPerson: defaultCntPerson,
      })
    );
    setSelectedRowIdx(0);
    setSelectedStageIdx(0);
    loadBootstrap({ resetToDraft: true });
  };

  const updateRowAt = (idx, updater) => {
    setVoucher((prev) => ({
      ...prev,
      rows: prev.rows.map((r, i) => (i === idx ? (typeof updater === 'function' ? updater(r) : { ...r, ...updater }) : r)),
    }));
  };

  const applyTentativePDate = ({ allRows = false } = {}) => {
    const targetDate = formatDateIso(voucher.tentative_pdate) || formatDateIso(voucher.vr_date) || getTodayLocalIso();
    setVoucher((prev) => ({
      ...prev,
      fill_tentative_pdate: true,
      tentative_pdate: targetDate,
      rows: prev.rows.map((r, idx) => {
        if (!allRows && idx !== selectedRowIdx) return r;
        const nextDate = formatDateIso(r.prod_date) || targetDate;
        const curNorm = normalizeStageSchedule({
          process_sequence: r.process_sequence || [],
          process_due_dates: r.process_due_dates || {},
          stage_schedule: r.stage_schedule || [],
        });
        const nextSched = curNorm.stageSchedule.map((st) => ({
          ...st,
          stage_due_date: st.stage_due_date || nextDate,
        }));
        const nextNorm = normalizeStageSchedule({ stage_schedule: nextSched });
        return {
          ...r,
          process_sequence: nextNorm.processSequence,
          process_due_dates: nextNorm.processDueDates,
          stage_schedule: nextNorm.stageSchedule,
        };
      }),
    }));
    notify(`Applied tentative P-Date (${targetDate}) to ${allRows ? 'all jobs' : 'selected job'}.`);
  };

  // Show Pending Ord picker confirm -> pulls order items into voucher.rows cleanly
  const handlePullPendingOrders = () => {
    const picked = pendingOrderItems.filter((oi) => selectedPendingIds.includes(oi.order_item_id));
    if (picked.length === 0) return;

    const existingOrderItemIds = new Set(
      (voucher.rows || []).filter((r) => !r.id && r.order_item_id).map((r) => r.order_item_id)
    );
    const added = [];
    const curRows = [...(voucher.rows || [])];
    const defaultDate = getTodayLocalIso();
    const tentDate = voucher.fill_tentative_pdate ? (formatDateIso(voucher.tentative_pdate) || defaultDate) : null;

    for (const oi of picked) {
      if (existingOrderItemIds.has(oi.order_item_id)) continue;
      if (!oi.has_bom) {
        notify(`SKU '${oi.sku}' requires an active SKU & BOM before Job assignment.`, 'error');
        continue;
      }
      const nextNum = computeNextFreeJobNo([...curRows, ...added]);
      const seqCodes =
        Array.isArray(oi.default_process_ids) && oi.default_process_ids.length > 0
          ? oi.default_process_ids
          : defaultProcSequence;
      const stageRows = makeStageRowsFromCodes(seqCodes, tentDate || oi.del_date || defaultDate);
      const norm = normalizeStageSchedule({ stage_schedule: stageRows });
      const newRow = {
        _localKey: `new-${oi.order_item_id}-${Date.now()}-${added.length}`,
        order_item_id: oi.order_item_id,
        order_id: oi.order_id,
        order_no: oi.order_no,
        ref_no: oi.ref_no || '',
        order_date: oi.order_date || defaultDate,
        client_id: oi.client_id || null,
        client_code: oi.client_code || null,
        client_name: oi.client_name || 'Stock',
        order_type: oi.order_type || 'Client Order',
        del_date: oi.del_date || tentDate || defaultDate,
        prod_date: defaultDate,
        sku: oi.sku,
        item_name: oi.item_name,
        metal: oi.metal,
        color: oi.color,
        size: oi.size,
        ord_pcs: Number(oi.ord_pcs || 1),
        job_no: nextNum,
        job_pcs: Number(oi.pending_pcs || oi.ord_pcs || 1),
        jlot_no: '',
        snap_url: oi.snap_url || '',
        remarks: oi.remarks || '',
        plating: oi.plating || '',
        udf1: '',
        udf2: '',
        repair_flag: false,
        repair_cycle: 0,
        barcode_value: '',
        gross_wt: Number(oi.gross_wt || 0),
        net_wt: Number(oi.net_wt || 0),
        metal_rate: Number(oi.metal_rate || 0),
        component_bom: oi.component_bom || [],
        stone_bom: oi.stone_bom || [],
        mould_details: oi.mould_details || {},
        process_sequence: norm.processSequence,
        process_due_dates: norm.processDueDates,
        stage_schedule: norm.stageSchedule,
      };
      added.push(newRow);
    }

    if (added.length > 0) {
      setVoucher((prev) => ({
        ...prev,
        rows: [...prev.rows, ...added],
      }));
      setSelectedRowIdx(curRows.length);
      setPendingOrdOpen(false);
      setSelectedPendingIds([]);
      setViewScope('VOUCHER');
    }
  };

  // Repair from Stock -> reuses original Job No., locks Job No., sets repair_flag & increments repair_cycle
  const handlePullRepairFromStock = () => {
    const it = repairableStockItems.find((s) => s.inventory_item_id === selectedRepairInvId);
    if (!it) return;
    const reqQty = Number(repairQtyInput || 1);
    if (!Number.isFinite(reqQty) || reqQty <= 0 || reqQty > Number(it.available_stock || 0)) {
      notify(`Repair Qty must be between 1 and ${it.available_stock}.`, 'error');
      return;
    }

    if (voucher.rows.some((r) => r.original_job_id === it.original_job_id || (r.repair_source_inventory_id === it.inventory_item_id && r.repair_from_stock))) {
      notify(`Job #${it.original_job_no} (${it.sku}) is already staged in this sheet.`, 'error');
      return;
    }

    const nextCycle = Number(it.repair_cycle || 0) + 1;
    const seqCodes =
      Array.isArray(it.process_sequence) && it.process_sequence.length > 0
        ? it.process_sequence
        : defaultProcSequence;
    const tentDate = voucher.fill_tentative_pdate
      ? formatDateIso(voucher.tentative_pdate) || getTodayLocalIso()
      : getTodayLocalIso();
    const stageRows = makeStageRowsFromCodes(seqCodes, tentDate);
    const norm = normalizeStageSchedule({ stage_schedule: stageRows });

    const stagedRepairRow = {
      _localKey: `rep-${it.inventory_item_id}-${Date.now()}`,
      _repair_committed: false,
      repair_from_stock: true,
      repair_source_inventory_id: it.inventory_item_id,
      costing_id: it.costing_id || null,
      costing_voucher_id: it.costing_voucher_id || null,
      original_job_id: it.original_job_id,
      original_job_no: it.original_job_no,
      id: it.original_job_id,
      order_id: it.order_id || null,
      order_item_id: it.order_item_id || null,
      order_no: it.order_no || '',
      ref_no: it.ref_no || it.origin_ref || '',
      order_date: it.order_date || '',
      del_date: it.del_date || '',
      prod_date: getTodayLocalIso(),
      client_id: it.client_id || null,
      client_code: it.client_code || null,
      client_name: it.client_name || 'Stock',
      sku: it.sku,
      item_name: it.name,
      metal: it.metal,
      color: it.color,
      size: it.size,
      ord_pcs: Number(it.ord_pcs || reqQty),
      job_no: it.original_job_no, // MUST reuse exact original job number!
      job_pcs: reqQty,
      jlot_no: '',
      snap_url: it.snap_url || '',
      remarks: repairReasonInput ? `Repair C${nextCycle}: ${repairReasonInput}` : `Repair C${nextCycle} from Stock (${it.origin_ref || it.sku})`,
      repair_reason: repairReasonInput || '',
      plating: '',
      udf1: '',
      udf2: '',
      is_repair: true,
      repair_flag: true,
      repair_cycle: nextCycle,
      barcode_value: '',
      gross_wt: Number(it.gross_wt || 0),
      net_wt: Number(it.net_wt || 0),
      metal_rate: Number(it.metal_rate || 0),
      component_bom: it.component_bom || [],
      stone_bom: it.stone_bom || [],
      process_sequence: norm.processSequence,
      process_due_dates: norm.processDueDates,
      stage_schedule: norm.stageSchedule,
    };

    setVoucher((prev) => ({
      ...prev,
      rows: [...prev.rows, stagedRepairRow],
    }));
    setSelectedRowIdx(voucher.rows.length);
    setRepairModalOpen(false);
    setRepairReasonInput('');
    setRepairQtyInput('1');
    setViewScope('VOUCHER');
    notify(`Staged Repair from Stock reusing original Job #${it.original_job_no} (Cycle ${nextCycle}). Click Save to commit.`);
  };

  // Repeat Process -> copies selected row's stage sequence & due dates to all other rows in voucher
  const handleRepeatProcess = () => {
    if (!selectedRow || selectedStages.length === 0) {
      notify('Select a job line with defined stages first.', 'error');
      return;
    }
    if (voucher.rows.length <= 1) {
      notify('Add multiple job lines to repeat this process route across them.', 'error');
      return;
    }
    const templateNorm = normalizeStageSchedule({ stage_schedule: selectedStages });
    setVoucher((prev) => ({
      ...prev,
      rows: prev.rows.map((r, idx) =>
        idx === selectedRowIdx
          ? r
          : {
              ...r,
              process_sequence: [...templateNorm.processSequence],
              process_due_dates: { ...templateNorm.processDueDates },
              stage_schedule: templateNorm.stageSchedule.map((s) => ({ ...s })),
            }
      ),
    }));
    notify(`Applied Job #${selectedRow.job_no} process route (${templateNorm.processSequence.join(' → ')}) to all ${voucher.rows.length} lines.`);
  };

  // Sub-grid stage mutations (P-Date, ProcessRemark, ↑/↓ Move, + Add, Remove)
  const commitStageListToSelectedRow = (nextList) => {
    if (!selectedRow) return;
    const norm = normalizeStageSchedule({ stage_schedule: nextList });
    updateRowAt(selectedRowIdx, {
      process_sequence: norm.processSequence,
      process_due_dates: norm.processDueDates,
      stage_schedule: norm.stageSchedule,
    });
  };

  const handleStageFieldChange = (sIdx, field, val) => {
    const next = selectedStages.map((s, i) => (i === sIdx ? { ...s, [field]: val } : s));
    commitStageListToSelectedRow(next);
  };

  const handleMoveStage = (sIdx, delta) => {
    const target = sIdx + delta;
    if (target < 0 || target >= selectedStages.length) return;
    const copy = [...selectedStages];
    const [moved] = copy.splice(sIdx, 1);
    copy.splice(target, 0, moved);
    setSelectedStageIdx(target);
    commitStageListToSelectedRow(copy);
  };

  const handleAddStageToSelected = () => {
    if (!selectedRow || !addStageCode) return;
    if (selectedStages.some((s) => String(s.process_code).toUpperCase() === String(addStageCode).toUpperCase())) {
      notify(`Stage '${addStageCode}' is already in Job #${selectedRow.job_no}.`, 'error');
      return;
    }
    const next = [
      ...selectedStages,
      {
        stage_order: selectedStages.length + 1,
        process_code: addStageCode,
        stage_due_date: formatDateIso(selectedRow.prod_date) || getTodayLocalIso(),
        process_remark: '',
        stage_status: 'PENDING',
      },
    ];
    commitStageListToSelectedRow(next);
    setAddStageCode('');
  };

  const handleRemoveStageAt = (sIdx) => {
    if (selectedStages.length <= 1) {
      notify('A job card must retain at least 1 process stage.', 'error');
      return;
    }
    const next = selectedStages.filter((_, i) => i !== sIdx);
    setSelectedStageIdx(Math.max(0, sIdx - 1));
    commitStageListToSelectedRow(next);
  };

  // Snap File Upload (no external URL input)
  const handleSnapFileUpload = async (rowIdx, file) => {
    if (!file) return;
    try {
      const targetRow = voucher.rows[rowIdx];
      const res = await uploadShopFiles({
        files: [file],
        module: 'production',
        entityRef: `job-${targetRow?.job_no || voucher.vr_no || 'snap'}`,
      });
      const uploaded = res?.file || res?.files?.[0];
      const url = uploaded?.file_url || uploaded?.storage_key || '';
      if (url) {
        updateRowAt(rowIdx, { snap_url: url });
        notify('Uploaded Snap image.');
      }
    } catch (err) {
      notify(err.message || 'Failed to upload Snap image.', 'error');
    }
  };

  // Start Job From sequence save
  const handleSaveJobSequence = async (e) => {
    e.preventDefault();
    const num = parseInt(startJobFromInput, 10);
    if (!num || num < 1) {
      notify('Start Job From must be a positive integer.', 'error');
      return;
    }
    setSavingSeq(true);
    try {
      const res = await apiRequest('/production/job-sequence', {
        method: 'PUT',
        body: JSON.stringify({ job_number_start: num }),
      });
      if (res.success) {
        await loadBootstrap(true);
        onJobChanged?.();
        notify(`Saved Start Job From: ${num}. Next Job #: ${res.job_sequence?.next_job_number}.`);
      }
    } catch (err) {
      notify(err.message || 'Failed to update job number sequence.', 'error');
    } finally {
      setSavingSeq(false);
    }
  };

  // Atomic Save Voucher (Header + Job Lines + Stage Schedules + Repair-from-Stock deduction)
  const handleSaveVoucher = async () => {
    if (voucher.rows.length === 0) {
      notify('Click Show Pending Ord or Repair from Stock to add at least one job line first.', 'error');
      return;
    }
    setSaving(true);
    try {
      const endpoint = voucher.id
        ? `/production/job-definition/vouchers/${voucher.id}`
        : '/production/job-definition/vouchers';
      const method = voucher.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify(voucher),
      });
      if (res.success && res.voucher) {
        setSelectedPendingIds([]);
        setPendingSearch('');
        setRepairSearch('');
        setOrderSearch('');
        setSkuSearch('');
        await Promise.all([
          loadBootstrap({ openVoucherId: res.voucher.id }),
          onJobChanged?.(),
        ]);
        notify(res.message || 'Job Definition Voucher saved atomically.');
      }
    } catch (err) {
      notify(err.message || 'Failed to save Job Definition Voucher.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVoucher = async () => {
    if (!voucher.id || !canDelete) return;
    if (!window.confirm(`Delete Job Definition Vr #${voucher.vr_no}?`)) return;
    setDeleting(true);
    try {
      const res = await apiRequest(`/production/job-definition/vouchers/${voucher.id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setSelectedPendingIds([]);
        setPendingSearch('');
        setRepairSearch('');
        await Promise.all([
          loadBootstrap({ resetToDraft: true }),
          onJobChanged?.(),
        ]);
        notify(res.message || 'Deleted Job Definition Voucher.');
      }
    } catch (err) {
      notify(err.message || 'Failed to delete voucher.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Print & Export helpers
  const openPrintPickerForJobs = (targetJobs = null, variant = 'JOB_CARD') => {
    if (!canPrint) return;
    const fallbackRows = viewScope === 'ALL_JOBS' ? filteredAllJobs : visibleRows;
    const candidateList = Array.isArray(targetJobs) && targetJobs.length > 0 ? targetJobs : fallbackRows;
    if (candidateList.length === 0) {
      notify('No job lines to print.', 'error');
      return;
    }
    const defaultId = defaultJobCardTemplate?.id || 'BUILTIN';
    setPrintPicker({
      open: true,
      variant,
      jobs: candidateList,
      selectedTemplateId: defaultId,
      scope: candidateList.length === 1 ? 'ALL' : selectedRow ? 'SELECTED' : 'ALL',
    });
  };

  const executeSelectedPrint = () => {
    const pickedId = printPicker.selectedTemplateId;
    const targetJobs =
      printPicker.scope === 'SELECTED' && selectedRow && printPicker.jobs.length > 1
        ? [selectedRow]
        : printPicker.jobs;

    if (pickedId && pickedId !== 'BUILTIN') {
      const tpl = jobCardTemplates.find((t) => t.id === pickedId) || defaultJobCardTemplate;
      if (tpl) {
        printCustomJobCard({
          template: tpl,
          jobs: targetJobs,
          shop: activeShop || {},
          canRevealClientNames: canRevealNames,
        });
        setPrintPicker((p) => ({ ...p, open: false }));
        return;
      }
    }

    setPrintPicker((p) => ({ ...p, open: false }));
    runJobPrint(printPicker.variant || 'JOB_CARD', targetJobs);
  };

  const runJobPrint = (docVariant = 'JOB_CARD', overrideRows = null) => {
    if (!canPrint) return;
    const rows = Array.isArray(overrideRows) && overrideRows.length > 0
      ? overrideRows
      : visibleRows.length > 0
      ? visibleRows
      : filteredAllJobs;
    if (rows.length === 0) {
      notify('No job lines to print.', 'error');
      return;
    }

    if (docVariant === 'STONE_REQ') {
      const stoneRows = [];
      for (const r of rows) {
        const pcsMult = Math.max(1, Number(r.job_pcs || 1));
        for (const sb of r.stone_bom || []) {
          stoneRows.push({
            job_no: formatJobNo(r.job_no),
            sku: r.sku,
            stone: sb.stone_sku || sb.stone_name || sb.stone_type || 'Stone',
            shape: sb.shape || '—',
            pcs: Number(sb.pcs || 0) * pcsMult,
            carat: (Number(sb.total_ct || 0) * pcsMult).toFixed(3),
            setting: sb.setting_type || '—',
          });
        }
      }
      printDocument({
        shop: activeShop || {},
        docType: 'STONE REQUIREMENT SHEET',
        title: `Stone Req Sheet Vr #${voucher.vr_no}`,
        docNumber: `JDV-${voucher.vr_no}`,
        date: voucher.vr_date || getTodayLocalIso(),
        party: { name: `Location: ${voucher.location_vault || 'MAIN_VAULT'}`, phone: `Planner: ${voucher.cnt_person || '—'}` },
        columns: [
          { key: 'job_no', label: 'Job No' },
          { key: 'sku', label: 'SKU' },
          { key: 'stone', label: 'Stone / SKU' },
          { key: 'shape', label: 'Shape' },
          { key: 'pcs', label: 'Req Pcs', align: 'right' },
          { key: 'carat', label: 'Req Carat', align: 'right' },
          { key: 'setting', label: 'Setting' },
        ],
        rows: stoneRows.length > 0 ? stoneRows : [{ job_no: '—', sku: '—', stone: 'No Stone BOM lines linked', shape: '—', pcs: 0, carat: '0.000', setting: '—' }],
        audit: voucher.id ? voucher : rows[0],
      });
      return;
    }

    const titleMap = {
      JOB_SHEET: 'JOB DEFINITION SHEET',
      JOB_TRAY: 'JOB TRAY SUMMARY',
      JOB_CARD: 'PRODUCTION JOB CARD',
      JOB_CARD1: 'JOB CARD FORMAT 1 (COMPACT)',
      JOB_CARD2: 'JOB CARD FORMAT 2 (PROCESS SCHEDULE)',
      JOB_CATALOG: 'JOB CATALOGUE SHEET',
      STICKER_8X3: 'JOB STICKER (8x3)',
      STICKER_8X2: 'JOB STICKER (8x2)',
      TAG_PRINT: 'JOB BARCODE TAGS',
      TAG_RFID: 'JOB RFID TAGS',
      PRINT: 'JOB DEFINITION REGISTER',
    };

    const printTargetRows =
      docVariant === 'JOB_CARD2' && selectedRow
        ? (selectedStages || []).map((st) => ({
            job_no: formatJobNo(selectedRow.job_no),
            sku: selectedRow.sku,
            client: getClientDisplay(selectedRow),
            process: st.process_code,
            p_date: st.stage_due_date || '—',
            remark: st.process_remark || '—',
            repair: selectedRow.repair_flag ? `C${selectedRow.repair_cycle || 1}` : '0',
            status: st.stage_status || 'PENDING',
          }))
        : rows.map((r) => ({
            job_no: formatJobNo(r.job_no),
            order_no: r.order_no || '—',
            client: getClientDisplay(r),
            sku: r.sku,
            metal: `${r.metal || ''} (${r.color || ''})`,
            pcs: r.job_pcs || 1,
            gross: `${Number(r.gross_wt || 0).toFixed(3)}g`,
            net: `${Number(r.net_wt || 0).toFixed(3)}g`,
            barcode: r.barcode_value || formatJobNo(r.job_no),
            repair: r.repair_flag ? `C${r.repair_cycle || 1}` : '0',
            process: (r.process_sequence || []).join(' | '),
          }));

    const cols =
      docVariant === 'JOB_CARD2'
        ? [
            { key: 'job_no', label: 'Job No' },
            { key: 'sku', label: 'SKU' },
            { key: 'process', label: 'Process' },
            { key: 'p_date', label: 'P-Date (Due)' },
            { key: 'remark', label: 'Process Remark' },
            { key: 'repair', label: 'Repair' },
            { key: 'status', label: 'Status' },
          ]
        : [
            { key: 'job_no', label: 'Job No' },
            { key: 'order_no', label: 'Order #' },
            { key: 'client', label: 'Client' },
            { key: 'sku', label: 'SKU' },
            { key: 'metal', label: 'Metal / Color' },
            { key: 'pcs', label: 'Pcs', align: 'right' },
            { key: 'gross', label: 'Gross Wt', align: 'right' },
            { key: 'net', label: 'Net Wt', align: 'right' },
            { key: 'repair', label: 'Repair' },
            ...(docVariant.includes('TAG') || docVariant.includes('STICKER')
              ? [{ key: 'barcode', label: 'Barcode / Tag' }]
              : [{ key: 'process', label: 'Process' }]),
          ];

    printDocument({
      shop: activeShop || {},
      docType: titleMap[docVariant] || 'JOB DEFINITION',
      title: `${titleMap[docVariant] || 'Job Definition'} Vr #${voucher.vr_no}`,
      docNumber: `JDV-${voucher.vr_no}`,
      date: voucher.vr_date || getTodayLocalIso(),
      party: {
        name: `Cnt Person: ${voucher.cnt_person || '—'} • Location: ${voucher.location_vault || 'MAIN_VAULT'}`,
        phone: voucher.remarks || '',
      },
      columns: cols,
      rows: printTargetRows,
      summary: [
        { label: 'Total Lines', value: String(rows.length) },
        { label: 'Total Pcs', value: String(gridTotals.pcs) },
        { label: 'Total Gross Wt', value: `${gridTotals.grossWt.toFixed(3)} g`, bold: true },
      ],
      audit: voucher.id ? voucher : rows[0],
    });
  };

  const exportCsv = () => {
    const rows = viewScope === 'ALL_JOBS' ? filteredAllJobs : visibleRows;
    const headers = [
      'Order No', 'Ord Ref No', 'Ord Date', 'Client Code', 'Due Date', 'SKU', 'Item',
      'Metal', 'Color', 'Size', 'Order Qty', 'Prod Date', 'Job No', 'Pcs', 'JLotNo',
      'Remarks', 'Process', 'Plating', 'UDF1', 'UDF2', 'PndPcs', 'Repair', 'Barcode',
      'Gross Wt', 'Net Wt', 'Mt Rate', ...AUDIT_CSV_HEADERS,
    ];
    const lines = rows.map((r) => [
      r.order_no || '',
      `"${r.ref_no || ''}"`,
      formatDateIso(r.order_date),
      `"${getClientDisplay(r)}"`,
      formatDateIso(r.del_date),
      r.sku || '',
      `"${r.item_name || ''}"`,
      r.metal || '',
      r.color || '',
      r.size || '',
      r.ord_pcs || 0,
      formatDateIso(r.prod_date),
      formatJobNo(r.job_no),
      r.job_pcs || 0,
      r.jlot_no || '',
      `"${r.remarks || ''}"`,
      `"${(r.process_sequence || []).join(' | ')}"`,
      r.plating || '',
      r.udf1 || '',
      r.udf2 || '',
      Math.max(0, Number(r.ord_pcs || 0) - Number(r.job_pcs || 0)),
      r.repair_flag || Number(r.repair_cycle || 0) > 0 ? `C${r.repair_cycle || 1}` : '0',
      r.barcode_value || '',
      Number(r.gross_wt || 0).toFixed(3),
      Number(r.net_wt || 0).toFixed(3),
      Number(r.metal_rate || 0).toFixed(2),
      ...getAuditCsvValues(r).map((v) => `"${String(v).replace(/"/g, '""')}"`),
    ]);
    const csv = [headers.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-definition-vr-${voucher.vr_no || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canSaveNow = (voucher.id ? canUpdate : canCreate) && voucher.rows.length > 0 && !saving;

  return (
    <div className="space-y-4">
      {/* Top Bar: Mode + Start Job From + Saved Vouchers + Refresh */}
      <div className="bg-white border border-neutral-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-0.5">
            <button
              type="button"
              onClick={() => {
                setViewScope('VOUCHER');
                loadBootstrap({ keepActive: Boolean(voucher.id), openVoucherId: voucher.id || null });
              }}
              className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                viewScope === 'VOUCHER' ? 'bg-amber-700 text-white' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Job Definition Voucher
            </button>
            <button
              type="button"
              onClick={() => {
                setViewScope('ALL_JOBS');
                loadBootstrap({ keepActive: Boolean(voucher.id), openVoucherId: voucher.id || null });
              }}
              className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                viewScope === 'ALL_JOBS' ? 'bg-amber-700 text-white' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              All Job Cards ({allShopJobs.length})
            </button>
          </div>

          <select
            value={voucher.id || ''}
            onChange={(e) => {
              const id = e.target.value;
              if (!id) {
                handleResetAddMode();
              } else {
                const match = savedVouchers.find((v) => v.id === id);
                if (match) handleOpenVoucher(match);
              }
            }}
            className="px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
          >
            <option value="">+ New Job Def Voucher (Vr #{bootstrap?.next_vr_no || '1'})</option>
            {savedVouchers.map((v) => (
              <option key={v.id} value={v.id}>
                Vr #{v.vr_no} — {v.vr_date} ({(v.rows || []).length} job(s))
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUpdate && (
            <form
              onSubmit={handleSaveJobSequence}
              className="inline-flex items-center gap-1.5 bg-neutral-50 border border-neutral-200 rounded-xl px-2.5 py-1"
            >
              <label className="text-[11px] font-medium text-neutral-600 whitespace-nowrap">Start Job From:</label>
              <input
                type="number"
                min="1"
                step="1"
                value={startJobFromInput}
                onChange={(e) => setStartJobFromInput(e.target.value)}
                className="w-20 px-2 py-1 text-xs font-mono bg-white border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
              />
              <button
                type="submit"
                disabled={savingSeq}
                className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
              >
                {savingSeq ? '...' : 'Save'}
              </button>
              <span className="text-[10px] font-mono text-amber-900 pl-1">
                Next Job #: <strong>{jobSeq.next_job_number}</strong>
              </span>
            </form>
          )}
          <button
            type="button"
            onClick={() => loadBootstrap(true)}
            disabled={loading}
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh Job Definition Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-current opacity-60 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {viewScope === 'ALL_JOBS' ? (
        <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">All Shop Job Cards</h2>
              <p className="text-[11px] text-neutral-500">Strict tenant-scoped view across all created jobs.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Order No#..."
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs w-32"
              />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="SKU#..."
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs w-32"
              />
              {(canCreate || canUpdate || canPrint) && (
                <button
                  type="button"
                  onClick={() => setFormatDesignerOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>Job Card Formats ({jobCardTemplates.length}/{templateLimit})</span>
                </button>
              )}
              {canPrint && (
                <button
                  type="button"
                  onClick={() => openPrintPickerForJobs(filteredAllJobs, 'JOB_CARD')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-800" />
                  <span>Print</span>
                </button>
              )}
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-900 text-white rounded-lg font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Job No</th>
                  <th className="py-2.5 px-3">Target Ready</th>
                  <th className="py-2.5 px-3">Repair</th>
                  <th className="py-2.5 px-3">Costing</th>
                  <th className="py-2.5 px-3">Process</th>
                  <th className="py-2.5 px-3">Order No</th>
                  <th className="py-2.5 px-3">Client Code</th>
                  <th className="py-2.5 px-3">SKU</th>
                  <th className="py-2.5 px-3 text-right">Pcs</th>
                  <th className="py-2.5 px-3 text-right">Gross Wt</th>
                  <th className="py-2.5 px-3 text-right">Net Wt</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Audit</th>
                  <th className="py-2.5 px-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredAllJobs.length === 0 ? (
                  <tr><td colSpan={15} className="py-10 text-center text-neutral-400">No record</td></tr>
                ) : (
                  filteredAllJobs.map((j) => {
                    const jobTargetIso = deriveTargetReadyDate(j);
                    const jobDueState = getStageDueStatus(
                      jobTargetIso,
                      String(j.status || '').toUpperCase() === 'COMPLETED'
                    );
                    return (
                    <tr key={j.id} className="hover:bg-neutral-50/70">
                      <td className="py-2.5 px-3">{formatDateIso(j.created_at) || '—'}</td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-amber-800">{formatJobNo(j.job_no)}</td>
                      <td className="py-2.5 px-3 font-mono">
                        {jobDueState.dueDate ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              jobDueState.isOverdue
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : jobDueState.isDueToday
                                  ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                  : 'bg-neutral-100 text-neutral-700'
                            }`}
                          >
                            {jobDueState.dueDate}{jobDueState.isOverdue ? ' OVERDUE' : ''}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {j.repair_flag || j.is_repair ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                            C{j.repair_cycle || 1}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            String(j.costing_status || '').toUpperCase() === 'POSTED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                          }`}
                        >
                          {String(j.costing_status || 'PENDING').toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono">{(j.process_sequence || []).join(' | ')}</td>
                      <td className="py-2.5 px-3 font-mono">{j.order_no || '—'}</td>
                      <td className="py-2.5 px-3 font-mono">{getClientDisplay(j)}</td>
                      <td className="py-2.5 px-3 font-mono">{j.sku}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{j.job_pcs}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{Number(j.gross_wt || 0).toFixed(3)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{Number(j.net_wt || 0).toFixed(3)}</td>
                      <td className="py-2.5 px-3">{j.status}</td>
                      <td className="py-2.5 px-3"><AuditBadge variant="table" record={j} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1">
                        {canPrint && (
                          <button
                            type="button"
                            onClick={() => openPrintPickerForJobs([j], 'JOB_CARD')}
                            className="px-2 py-1 rounded border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-[10px] font-medium cursor-pointer"
                            title="Print Job Card"
                          >
                            Print
                          </button>
                        )}
                        {j.voucher_id && (
                          <button
                            type="button"
                            onClick={() => {
                              const found = savedVouchers.find((v) => v.id === j.voucher_id);
                              if (found) handleOpenVoucher(found);
                            }}
                            className="px-2 py-1 rounded border border-amber-200 bg-amber-50 text-amber-900 text-[10px] font-medium cursor-pointer"
                          >
                            Open Vr
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onJumpToJob?.(j, 'floor')}
                          className="px-2 py-1 rounded border border-neutral-200 bg-white text-neutral-700 text-[10px] font-medium cursor-pointer"
                        >
                          Floor
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* ZONE 1: Reference Header, Filters, Quick Action Buttons & Snap Preview */}
          <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex flex-col xl:flex-row gap-4 justify-between">
              <div className="flex-1 space-y-2.5">
                {/* Header Row 1 */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 items-end">
                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-500 uppercase mb-1">Vr. No.</label>
                    <input
                      type="text"
                      value={voucher.vr_no}
                      disabled={Boolean(voucher.id)}
                      onChange={(e) => setVoucher((p) => ({ ...p, vr_no: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50 disabled:text-neutral-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-500 uppercase mb-1">Date</label>
                    <input
                      type="date"
                      value={voucher.vr_date}
                      onChange={(e) => setVoucher((p) => ({ ...p, vr_date: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-500 uppercase mb-1">Cnt Person</label>
                    <input
                      type="text"
                      list="jobdef-cnt-person-list"
                      value={voucher.cnt_person}
                      onChange={(e) => setVoucher((p) => ({ ...p, cnt_person: e.target.value }))}
                      placeholder="Planner / Cnt Person"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                    />
                    <datalist id="jobdef-cnt-person-list">
                      {staffList.map((u) => (
                        <option key={u.id} value={u.full_name || u.user_id} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-neutral-500 uppercase mb-1">Location</label>
                    <MasterSelect
                      moduleKey="inventory"
                      masterType="vault_location"
                      value={voucher.location_vault}
                      onChange={(val) => setVoucher((p) => ({ ...p, location_vault: val || 'MAIN_VAULT' }))}
                      className="w-full"
                    />
                  </div>
                  <div className="flex items-center pb-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-800 font-medium">
                      <input
                        type="checkbox"
                        checked={voucher.show_mould_parts}
                        onChange={(e) => setVoucher((p) => ({ ...p, show_mould_parts: e.target.checked }))}
                        className="accent-amber-700"
                      />
                      <span>Show Mould Parts</span>
                    </label>
                  </div>
                </div>

                {/* Header Row 2: Fill Tentative PDate + Sheet Buttons + Order/SKU Filter + Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-50 border border-neutral-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={voucher.fill_tentative_pdate}
                        onChange={(e) => setVoucher((p) => ({ ...p, fill_tentative_pdate: e.target.checked }))}
                        className="accent-amber-700"
                      />
                      <span className="font-medium text-neutral-700">Fill Tentative PDate</span>
                    </label>
                    <input
                      type="date"
                      value={voucher.tentative_pdate}
                      onChange={(e) => setVoucher((p) => ({ ...p, tentative_pdate: e.target.value }))}
                      className="px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => applyTentativePDate({ allRows: true })}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                    >
                      Apply PDate
                    </button>

                    {canPrint && (
                      <>
                        <button
                          type="button"
                          onClick={() => runJobPrint('JOB_SHEET')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-neutral-500" />
                          <span>Job Sheet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => runJobPrint('JOB_TRAY')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5 text-neutral-500" />
                          <span>Job Tray</span>
                        </button>
                      </>
                    )}
                    {(canCreate || canUpdate || canPrint) && (
                      <button
                        type="button"
                        onClick={() => setFormatDesignerOpen(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                      >
                        <Grid className="w-3.5 h-3.5 text-amber-700" />
                        <span>Job Card Formats ({jobCardTemplates.length}/{templateLimit})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-neutral-500 font-medium">Order No#</span>
                      <input
                        type="text"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Filter..."
                        className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg bg-amber-50/40 font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-neutral-500 font-medium">SKU#</span>
                      <input
                        type="text"
                        value={skuSearch}
                        onChange={(e) => setSkuSearch(e.target.value)}
                        placeholder="Filter..."
                        className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg bg-amber-50/40 font-mono"
                      />
                    </div>
                    {(canCreate || canUpdate) && (
                      <>
                        <button
                          type="button"
                          onClick={() => setPendingOrdOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Show Pending Ord ({pendingOrderItems.length})</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRepeatProcess}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                          title="Copy selected row's Process sequence & P-Dates to all rows in sheet"
                        >
                          <Repeat className="w-3.5 h-3.5 text-amber-700" />
                          <span>Repeat Proces</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRepairInvId(repairableStockItems[0]?.inventory_item_id || '');
                            setRepairQtyInput('1');
                            setRepairReasonInput('');
                            setRepairModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-medium cursor-pointer"
                          title="Pull costed stock jewellery into production retaining original Job No."
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Repair from Stock</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Header Snap Box */}
              <div className="w-24 h-24 rounded-xl border border-neutral-200 bg-neutral-50 flex flex-col items-center justify-center overflow-hidden shrink-0 self-center xl:self-start">
                {selectedRow?.snap_url ? (
                  <img
                    src={resolveMediaUrl(selectedRow.snap_url)}
                    alt={selectedRow.sku || 'Snap'}
                    className="w-full h-full object-contain p-1 bg-white"
                  />
                ) : (
                  <div className="text-center text-[10px] text-neutral-400 px-1">
                    <ImageIcon className="w-5 h-5 mx-auto mb-0.5 text-neutral-300" />
                    <span>Snap Preview</span>
                  </div>
                )}
              </div>
            </div>

            {voucher.show_mould_parts && selectedRow && (
              <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-semibold text-amber-900">
                  Mould &amp; Components ({selectedRow.sku}):
                </span>
                {(Array.isArray(selectedRow.mould_details) ? selectedRow.mould_details : []).map((m, mIdx) => (
                  <span key={`m-${mIdx}`} className="px-2 py-0.5 rounded bg-amber-100/80 border border-amber-300 text-amber-950 font-mono">
                    Die: {m.mould_no} • {m.pcs || 1} pcs • Wax {m.wax_wt || 0}g • {m.metal || '—'}
                  </span>
                ))}
                {(selectedRow.component_bom || []).length === 0 &&
                !(Array.isArray(selectedRow.mould_details) && selectedRow.mould_details.length > 0) ? (
                  <span className="text-neutral-500">No component/mould rows defined on SKU BOM.</span>
                ) : (
                  (selectedRow.component_bom || []).map((c, cIdx) => (
                    <span key={cIdx} className="px-2 py-0.5 rounded bg-white border border-amber-200 text-neutral-800 font-mono">
                      {c.component_name || c.name || c.comp_sku} • {c.metal} • Qty:{c.qty ?? c.pcs ?? 1} • {c.weight_g || c.weight || c.wt || 0}g
                    </span>
                  ))
                )}
              </div>
            )}
          </div>

          {/* ZONE 2: Main Job Definition Grid */}
          <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto min-h-[220px]">
              <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold text-neutral-600 uppercase">
                    <th className="py-2 px-2.5">SNo</th>
                    <th className="py-2 px-2.5">Order No</th>
                    <th className="py-2 px-2.5">Ord. Ref No.</th>
                    <th className="py-2 px-2.5">Ord. Date</th>
                    <th className="py-2 px-2.5">Client Code</th>
                    <th className="py-2 px-2.5">Due Date</th>
                    <th className="py-2 px-2.5">Sku</th>
                    <th className="py-2 px-2.5">Item</th>
                    <th className="py-2 px-2.5">Metal</th>
                    <th className="py-2 px-2.5">Color</th>
                    <th className="py-2 px-2.5">Size</th>
                    <th className="py-2 px-2.5 text-right">Order Qty</th>
                    <th className="py-2 px-2.5">Prod. Date</th>
                    <th className="py-2 px-2.5">Job No</th>
                    <th className="py-2 px-2.5 text-right">Pcs</th>
                    <th className="py-2 px-2.5">J.LotNo</th>
                    <th className="py-2 px-2.5">Snap</th>
                    <th className="py-2 px-2.5">Remarks</th>
                    <th className="py-2 px-2.5">Process</th>
                    <th className="py-2 px-2.5">Plating</th>
                    <th className="py-2 px-2.5">UDF1</th>
                    <th className="py-2 px-2.5">UDF2</th>
                    <th className="py-2 px-2.5 text-right">PndPcs</th>
                    <th className="py-2 px-2.5 text-center">Repair</th>
                    <th className="py-2 px-2.5">Barcode</th>
                    <th className="py-2 px-2.5 text-right">Gross Wt</th>
                    <th className="py-2 px-2.5 text-right">Net Wt</th>
                    <th className="py-2 px-2.5 text-right">Mt.Rate</th>
                    <th className="py-2 px-2.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={29} className="py-12 text-center text-neutral-400">
                        No job lines staged. Click <strong>Show Pending Ord</strong> or <strong>Repair from Stock</strong> to add jobs.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((r, visIdx) => {
                      const origIdx = r._origIdx;
                      const active = origIdx === selectedRowIdx;
                      const ordQty = Number(r.ord_pcs || 0);
                      const pcs = Number(r.job_pcs || 0);
                      const pndPcs = Math.max(0, ordQty - pcs);
                      const isLockedRepairNo = Boolean(r.repair_from_stock || r.repair_flag || r.id);
                      return (
                        <tr
                          key={r.id || r._localKey || origIdx}
                          onClick={() => {
                            setSelectedRowIdx(origIdx);
                            setSelectedStageIdx(0);
                          }}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-amber-50/80' : 'hover:bg-neutral-50/80'
                          }`}
                        >
                          <td className="py-2 px-2.5 font-mono text-neutral-500">{visIdx + 1}</td>
                          <td className="py-2 px-2.5 font-mono font-medium text-sky-800">{r.order_no || '—'}</td>
                          <td className="py-2 px-2.5 text-neutral-700">{r.ref_no || '—'}</td>
                          <td className="py-2 px-2.5 font-mono text-neutral-500">{formatDateIso(r.order_date) || '—'}</td>
                          <td className="py-2 px-2.5 font-mono">{getClientDisplay(r)}</td>
                          <td className="py-2 px-2.5">
                            <input
                              type="date"
                              value={formatDateIso(r.del_date)}
                              onChange={(e) => updateRowAt(origIdx, { del_date: e.target.value })}
                              className="px-1.5 py-0.5 border border-neutral-200 rounded bg-white font-mono text-[10px]"
                            />
                          </td>
                          <td className="py-2 px-2.5 font-mono font-semibold text-neutral-900">{r.sku}</td>
                          <td className="py-2 px-2.5 text-neutral-700">{r.item_name}</td>
                          <td className="py-2 px-2.5">{r.metal}</td>
                          <td className="py-2 px-2.5">{r.color}</td>
                          <td className="py-2 px-2.5">{r.size || '—'}</td>
                          <td className="py-2 px-2.5 text-right font-mono">{ordQty}</td>
                          <td className="py-2 px-2.5">
                            <input
                              type="date"
                              value={formatDateIso(r.prod_date)}
                              onChange={(e) => updateRowAt(origIdx, { prod_date: e.target.value })}
                              className="px-1.5 py-0.5 border border-neutral-200 rounded bg-white font-mono text-[10px]"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            {isLockedRepairNo ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-semibold"
                                title={r.repair_flag ? 'Original Job # Reused (Locked)' : 'Assigned Job #'}
                              >
                                {formatJobNo(r.job_no)}
                                {r.repair_flag && <Lock className="w-2.5 h-2.5" />}
                              </span>
                            ) : (
                              <input
                                type="text"
                                inputMode="numeric"
                                value={r.job_no}
                                onChange={(e) =>
                                  updateRowAt(origIdx, { job_no: e.target.value.replace(/[^0-9]/g, '') })
                                }
                                className="w-16 px-1.5 py-0.5 border border-neutral-300 rounded font-mono font-semibold text-amber-900 bg-white"
                              />
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <input
                              type="number"
                              min="1"
                              value={r.job_pcs}
                              onChange={(e) => updateRowAt(origIdx, { job_pcs: Number(e.target.value || 1) })}
                              className="w-12 px-1.5 py-0.5 border border-neutral-200 rounded font-mono text-right bg-white"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              value={r.jlot_no || ''}
                              onChange={(e) => updateRowAt(origIdx, { jlot_no: e.target.value })}
                              placeholder="—"
                              className="w-16 px-1.5 py-0.5 border border-neutral-200 rounded font-mono bg-white"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="flex items-center gap-1">
                              {r.snap_url && (
                                <img
                                  src={resolveMediaUrl(r.snap_url)}
                                  alt=""
                                  className="w-6 h-6 rounded border border-neutral-200 object-cover bg-white"
                                />
                              )}
                              <label
                                onClick={(e) => e.stopPropagation()}
                                className="px-1.5 py-0.5 rounded border border-neutral-200 bg-white hover:bg-neutral-50 text-[10px] cursor-pointer inline-flex items-center gap-0.5"
                                title="Upload Snap image"
                              >
                                <Upload className="w-2.5 h-2.5" />
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleSnapFileUpload(origIdx, e.target.files?.[0])}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSnapRowIdx(origIdx);
                                }}
                                className="px-1.5 py-0.5 rounded border border-neutral-200 bg-white hover:bg-neutral-50 text-[10px] cursor-pointer"
                                title="Pick from Files Vault"
                              >
                                <FolderOpen className="w-2.5 h-2.5 text-amber-700" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              value={r.remarks || ''}
                              onChange={(e) => updateRowAt(origIdx, { remarks: e.target.value })}
                              placeholder="Job remark..."
                              className="w-32 px-1.5 py-0.5 border border-neutral-200 rounded bg-white"
                            />
                          </td>
                          <td className="py-2 px-2.5 font-mono text-sky-900">
                            {(r.process_sequence || []).join(' | ')}
                          </td>
                          <td className="py-2 px-2.5">
                            <select
                              value={r.plating || ''}
                              onChange={(e) => updateRowAt(origIdx, { plating: e.target.value })}
                              className="px-1.5 py-0.5 border border-neutral-200 rounded bg-white text-[10px]"
                            >
                              {PLATING_OPTIONS.map((opt) => (
                                <option key={opt || 'blank'} value={opt}>
                                  {opt || '—'}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              value={r.udf1 || ''}
                              onChange={(e) => updateRowAt(origIdx, { udf1: e.target.value })}
                              className="w-16 px-1.5 py-0.5 border border-neutral-200 rounded bg-white"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              value={r.udf2 || ''}
                              onChange={(e) => updateRowAt(origIdx, { udf2: e.target.value })}
                              className="w-16 px-1.5 py-0.5 border border-neutral-200 rounded bg-white"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-neutral-600">{pndPcs}</td>
                          <td className="py-2 px-2.5 text-center font-mono">
                            {r.repair_flag || Number(r.repair_cycle || 0) > 0 ? (
                              <span className="px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                C{r.repair_cycle || 1}
                              </span>
                            ) : (
                              '0'
                            )}
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              value={r.barcode_value || ''}
                              onChange={(e) => updateRowAt(origIdx, { barcode_value: e.target.value })}
                              placeholder="0"
                              className="w-20 px-1.5 py-0.5 border border-neutral-200 rounded font-mono bg-white"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono">{Number(r.gross_wt || 0).toFixed(3)}</td>
                          <td className="py-2 px-2.5 text-right font-mono">{Number(r.net_wt || 0).toFixed(3)}</td>
                          <td className="py-2 px-2.5 text-right font-mono">
                            {currency}{Number(r.metal_rate || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            {(() => {
                              const rowRemoveLocked =
                                Boolean(r.repair_flag) ||
                                String(r.costing_status || '').toUpperCase() === 'POSTED' ||
                                Boolean(r.costing_voucher_id);
                              if (rowRemoveLocked) {
                                return (
                                  <span
                                    className="p-1 text-neutral-300 inline-block"
                                    title="Locked (Repair or Costing linked)"
                                  >
                                    <Lock className="w-3 h-3" />
                                  </span>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setVoucher((prev) => ({
                                      ...prev,
                                      rows: prev.rows.filter((_, jIdx) => jIdx !== origIdx),
                                    }));
                                    setSelectedRowIdx((prevIdx) => Math.max(0, prevIdx > 0 ? prevIdx - 1 : 0));
                                  }}
                                  className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                                  title={r.id ? 'Unassign / remove job line (click Save to persist)' : 'Remove staged line'}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              );
                            })()}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {visibleRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-neutral-100 border-t border-neutral-200 font-semibold text-neutral-900 font-mono">
                      <td colSpan={11} className="py-2 px-2.5 text-right font-sans">Totals:</td>
                      <td className="py-2 px-2.5 text-right">{gridTotals.ordQty}</td>
                      <td colSpan={2}></td>
                      <td className="py-2 px-2.5 text-right">{gridTotals.pcs}</td>
                      <td colSpan={7}></td>
                      <td className="py-2 px-2.5 text-right">{gridTotals.pndPcs}</td>
                      <td colSpan={2}></td>
                      <td className="py-2 px-2.5 text-right">{gridTotals.grossWt.toFixed(3)}</td>
                      <td className="py-2 px-2.5 text-right">{gridTotals.netWt.toFixed(3)}</td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* ZONE 3: Bottom Process Due-Date Sub-Grid (Per Selected Job) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-amber-700" />
                  <span className="font-semibold text-neutral-900">
                    Process Schedule &amp; Due Dates {selectedRow ? `— Job #${formatJobNo(selectedRow.job_no)} (${selectedRow.sku})` : ''}
                  </span>
                  {selectedRow && (() => {
                    const rowTarget = deriveTargetReadyDate(selectedRow);
                    if (!rowTarget) return null;
                    const tState = getStageDueStatus(
                      rowTarget,
                      String(selectedRow.status || '').toUpperCase() === 'COMPLETED'
                    );
                    return (
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border ${
                          tState.isOverdue
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : tState.isDueToday
                              ? 'bg-amber-100 text-amber-900 border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        Target Ready: {tState.dueDate}{tState.isOverdue ? ' (OVERDUE)' : ''}
                      </span>
                    );
                  })()}
                </div>
                {selectedRow && (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={addStageCode}
                      onChange={(e) => setAddStageCode(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-neutral-200 bg-white text-[11px]"
                    >
                      <option value="">+ Add Process Stage...</option>
                      {processes
                        .filter((p) => !selectedStages.some((s) => s.process_code === p.code))
                        .map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.code} — {p.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addStageCode}
                      onClick={handleAddStageToSelected}
                      className="px-2.5 py-1 rounded-lg bg-amber-700 text-white text-[11px] font-medium cursor-pointer disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>

              <div className="flex">
                <div className="flex-1 overflow-x-auto max-h-64">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold">
                      <tr>
                        <th className="py-2 px-3 w-10">SNo</th>
                        <th className="py-2 px-3">Process Name</th>
                        <th className="py-2 px-3 w-40">P-Date (Due Date)</th>
                        <th className="py-2 px-3">ProcessRemark</th>
                        <th className="py-2 px-3 text-center w-16">Repair</th>
                        <th className="py-2 px-3 w-24">Status</th>
                        <th className="py-2 px-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {!selectedRow || selectedStages.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-neutral-400">
                            Select a job line above to view and schedule its process stages.
                          </td>
                        </tr>
                      ) : (
                        selectedStages.map((st, sIdx) => {
                          const pInfo = processes.find((p) => p.code === st.process_code);
                          const isCompleted =
                            String(selectedRow.status || '').toUpperCase() === 'COMPLETED' ||
                            sIdx < Number(selectedRow.current_process_idx || 0);
                          const dueStatus = getStageDueStatus(st.stage_due_date, isCompleted);
                          const activeStageRow = sIdx === selectedStageIdx;
                          return (
                            <tr
                              key={`${st.process_code}-${sIdx}`}
                              onClick={() => setSelectedStageIdx(sIdx)}
                              className={`cursor-pointer ${
                                activeStageRow
                                  ? 'bg-sky-50/70'
                                  : dueStatus.isOverdue
                                    ? 'bg-rose-50/40'
                                    : 'hover:bg-neutral-50'
                              }`}
                            >
                              <td className="py-1.5 px-3 font-mono text-neutral-500">{sIdx + 1}</td>
                              <td className="py-1.5 px-3 font-medium text-neutral-900">
                                <span className="font-mono font-semibold text-amber-800">{st.process_code}</span>
                                {pInfo?.name ? <span className="text-neutral-500 ml-1.5">{pInfo.name}</span> : null}
                              </td>
                              <td className="py-1.5 px-3">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="date"
                                    value={st.stage_due_date || ''}
                                    onChange={(e) => handleStageFieldChange(sIdx, 'stage_due_date', e.target.value)}
                                    className={`px-2 py-1 border rounded-lg font-mono text-[11px] bg-white ${
                                      dueStatus.isOverdue ? 'border-rose-400 text-rose-800' : 'border-neutral-200'
                                    }`}
                                  />
                                  {dueStatus.isOverdue && (
                                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" title="Overdue stage" />
                                  )}
                                </div>
                              </td>
                              <td className="py-1.5 px-3">
                                <input
                                  type="text"
                                  value={st.process_remark || ''}
                                  onChange={(e) => handleStageFieldChange(sIdx, 'process_remark', e.target.value)}
                                  placeholder="Stage instruction..."
                                  className="w-full px-2 py-1 border border-neutral-200 rounded-lg bg-white"
                                />
                              </td>
                              <td className="py-1.5 px-3 text-center font-mono">
                                {selectedRow.repair_flag ? selectedRow.repair_cycle || 1 : 0}
                              </td>
                              <td className="py-1.5 px-3">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    isCompleted
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : sIdx === Number(selectedRow.current_process_idx || 0)
                                        ? 'bg-amber-50 text-amber-800'
                                        : 'bg-neutral-100 text-neutral-600'
                                  }`}
                                >
                                  {isCompleted ? 'DONE' : st.stage_status || 'PENDING'}
                                </span>
                              </td>
                              <td className="py-1.5 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveStageAt(sIdx);
                                  }}
                                  className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                                  title="Remove stage"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Vertical Up / Down Reorder Buttons matching screenshot */}
                <div className="w-10 border-l border-neutral-200 bg-neutral-50 flex flex-col items-center justify-center gap-2 py-2">
                  <button
                    type="button"
                    disabled={!selectedRow || selectedStageIdx <= 0}
                    onClick={() => handleMoveStage(selectedStageIdx, -1)}
                    className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 cursor-pointer disabled:opacity-40"
                    title="Move stage up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!selectedRow || selectedStageIdx >= selectedStages.length - 1}
                    onClick={() => handleMoveStage(selectedStageIdx, 1)}
                    className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 cursor-pointer disabled:opacity-40"
                    title="Move stage down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right Note / Voucher Audit Summary Box */}
            <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-4 space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Voucher Notes / Remarks</label>
                <textarea
                  rows={3}
                  value={voucher.remarks}
                  onChange={(e) => setVoucher((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Floor supervisor notes, priority instructions..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 text-xs"
                />
              </div>
              {voucher.id && (
                <div className="pt-2 border-t border-neutral-100">
                  <AuditBadge variant="footer" record={voucher} />
                </div>
              )}
            </div>
          </div>

          {/* ZONE 4: Bottom Action Bar (Add / Edit / Save / Cancel / Delete + Job Cards / Catalog / Stickers / Stone Req Sheet / Print) */}
          <div className="bg-white border border-neutral-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-3 pr-2 border-r border-neutral-200">
                <label className="inline-flex items-center gap-1 cursor-pointer font-medium">
                  <input
                    type="radio"
                    name="jd-mode"
                    checked={mode === 'ADD'}
                    onChange={handleResetAddMode}
                    className="accent-amber-700"
                  />
                  <span>Add</span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer font-medium">
                  <input
                    type="radio"
                    name="jd-mode"
                    checked={mode === 'EDIT'}
                    onChange={() => {
                      if (savedVouchers[0]) handleOpenVoucher(savedVouchers[0]);
                      else setMode('EDIT');
                    }}
                    className="accent-amber-700"
                  />
                  <span>Edit</span>
                </label>
              </div>

              {(canCreate || canUpdate) && (
                <button
                  type="button"
                  disabled={!canSaveNow}
                  onClick={handleSaveVoucher}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetAddMode}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>

              {canDelete && voucher.id && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteVoucher}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-medium cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deleting ? 'Deleting...' : 'Delete'}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canPrint && (
                <>
                  {[
                    { key: 'JOB_CARD', label: 'Job Card', icon: Printer },
                    { key: 'JOB_CARD1', label: 'Job Card1', icon: FileSpreadsheet },
                    { key: 'JOB_CARD2', label: 'Job Card2', icon: FileSpreadsheet },
                    { key: 'JOB_CATALOG', label: 'Job Catalog', icon: BookOpen },
                    { key: 'STICKER_8X3', label: 'Job Sticker 8x3', icon: Tag },
                    { key: 'STICKER_8X2', label: 'Job Sticker 8x2', icon: Tag },
                    { key: 'STONE_REQ', label: 'Stone Req. Sheet', icon: FileSpreadsheet },
                    { key: 'PRINT', label: 'Print', icon: Printer },
                    { key: 'TAG_PRINT', label: 'Tag Print', icon: Tag },
                    { key: 'TAG_RFID', label: 'Tag RFID', icon: Tag },
                  ].map((btn) => {
                    const Icon = btn.icon;
                    const useFormatPicker = btn.key === 'JOB_CARD' || btn.key === 'PRINT';
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() =>
                          useFormatPicker
                            ? openPrintPickerForJobs(visibleRows, btn.key)
                            : runJobPrint(btn.key)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-800 text-[11px] font-medium cursor-pointer"
                      >
                        <Icon className="w-3 h-3 text-amber-800" />
                        <span>{btn.label}</span>
                      </button>
                    );
                  })}
                </>
              )}
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-900 text-white text-[11px] font-medium cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* MODAL 1: Show Pending Ord Picker */}
      {pendingOrdOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Pending Order Items Ready for Job Definition</h3>
                <p className="text-[11px] text-neutral-500">
                  Select one or more pending order rows to pull into the Job Definition grid (active SKU &amp; BOM required).
                </p>
              </div>
              <button type="button" onClick={() => setPendingOrdOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-900 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-2.5 border-b border-neutral-100 flex items-center justify-between gap-2">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pendingSearch}
                  onChange={(e) => setPendingSearch(e.target.value)}
                  placeholder="Search Order #, SKU, Client Code..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-neutral-200 text-xs"
                />
              </div>
              <span className="text-[11px] text-neutral-500">{selectedPendingIds.length} selected</span>
            </div>
            <div className="flex-1 overflow-auto p-3">
              {pendingOrderItems.length === 0 ? (
                <div className="py-10 text-center text-neutral-400">No pending order items awaiting Job Cards.</div>
              ) : (
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold">
                      <th className="py-2 px-2.5 w-8"></th>
                      <th className="py-2 px-2.5">Order No</th>
                      <th className="py-2 px-2.5">Client</th>
                      <th className="py-2 px-2.5">SKU</th>
                      <th className="py-2 px-2.5">Metal</th>
                      <th className="py-2 px-2.5 text-right">Pending Pcs</th>
                      <th className="py-2 px-2.5">Due Date</th>
                      <th className="py-2 px-2.5">BOM Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {pendingOrderItems
                      .filter((oi) => {
                        const q = pendingSearch.trim().toLowerCase();
                        if (!q) return true;
                        return [oi.order_no, oi.sku, oi.item_name, oi.client_code, canRevealNames ? oi.client_name : '']
                          .filter(Boolean)
                          .join(' ')
                          .toLowerCase()
                          .includes(q);
                      })
                      .map((oi) => {
                        const checked = selectedPendingIds.includes(oi.order_item_id);
                        return (
                          <tr key={oi.order_item_id} className={checked ? 'bg-amber-50/70' : 'hover:bg-neutral-50'}>
                            <td className="py-2 px-2.5">
                              <input
                                type="checkbox"
                                disabled={!oi.has_bom}
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedPendingIds((prev) =>
                                    e.target.checked
                                      ? [...prev, oi.order_item_id]
                                      : prev.filter((id) => id !== oi.order_item_id)
                                  )
                                }
                                className="accent-amber-700"
                              />
                            </td>
                            <td className="py-2 px-2.5 font-mono font-semibold">{oi.order_no}</td>
                            <td className="py-2 px-2.5 font-mono">{getClientDisplay(oi)}</td>
                            <td className="py-2 px-2.5 font-mono">{oi.sku}</td>
                            <td className="py-2 px-2.5">{oi.metal} {oi.color}</td>
                            <td className="py-2 px-2.5 text-right font-mono font-semibold">{oi.pending_pcs}</td>
                            <td className="py-2 px-2.5 font-mono">{oi.del_date || '—'}</td>
                            <td className="py-2 px-2.5">
                              {oi.has_bom ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                                  BOM Ready
                                </span>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px]">
                                    Missing
                                  </span>
                                  {canCreateBom && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenSkuBomModal?.(oi)}
                                      className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 text-[10px] font-medium cursor-pointer"
                                    >
                                      + Create BOM
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex justify-end gap-2">
              <button type="button" onClick={() => setPendingOrdOpen(false)} className="px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedPendingIds.length === 0}
                onClick={handlePullPendingOrders}
                className="px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Check className="w-3.5 h-3.5" /> Pull Selected ({selectedPendingIds.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Repair from Stock Picker (Reuses Original Job #) */}
      {repairModalOpen && (() => {
        const selectedStock = repairableStockItems.find((s) => s.inventory_item_id === selectedRepairInvId) || null;
        return (
          <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden text-xs">
              <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4 text-rose-700" />
                    <span>Repair from Stock (Retain Original Job No.)</span>
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Pulls inventory jewellery posted via Costing back into this Job Definition sheet retaining its original Job #.
                  </p>
                </div>
                <button type="button" onClick={() => setRepairModalOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-900 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                {repairableStockItems.length === 0 ? (
                  <div className="py-8 text-center text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
                    No costed Jewellery stock items available for repair in your vault scope.
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">Filter Stock Items</label>
                      <input
                        type="text"
                        value={repairSearch}
                        onChange={(e) => setRepairSearch(e.target.value)}
                        placeholder="Search SKU, Orig Job #, Ref..."
                        className="w-full px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 mb-2"
                      />
                      <select
                        value={selectedRepairInvId}
                        onChange={(e) => setSelectedRepairInvId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white"
                      >
                        {repairableStockItems
                          .filter((it) => {
                            const q = repairSearch.trim().toLowerCase();
                            if (!q) return true;
                            return [it.sku, it.name, it.original_job_no, it.origin_ref].filter(Boolean).join(' ').toLowerCase().includes(q);
                          })
                          .map((it) => (
                            <option key={it.inventory_item_id} value={it.inventory_item_id}>
                              {it.sku} — {it.name} ({it.vault_location} • Avail: {it.available_stock} • Orig Job #{it.original_job_no})
                            </option>
                          ))}
                      </select>
                    </div>

                    {selectedStock && (
                      <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-amber-900">
                            Original Job No. Reused: <span className="font-mono text-sm">#{selectedStock.original_job_no}</span>
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Cycle C{(selectedStock.repair_cycle || 0) + 1} • Source: {selectedStock.origin_ref || 'COSTING'} • Available: {selectedStock.available_stock}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                          Retains Original Job #
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">Repair Qty *</label>
                        <input
                          type="number"
                          min="1"
                          max={selectedStock ? selectedStock.available_stock : undefined}
                          value={repairQtyInput}
                          onChange={(e) => setRepairQtyInput(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-neutral-200 font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-medium text-neutral-700 mb-1">Repair Instructions</label>
                        <input
                          type="text"
                          value={repairReasonInput}
                          onChange={(e) => setRepairReasonInput(e.target.value)}
                          placeholder="e.g. Lock repair / re-rhodium..."
                          className="w-full px-3 py-1.5 rounded-xl border border-neutral-200"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
              <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex justify-end gap-2">
                <button type="button" onClick={() => setRepairModalOpen(false)} className="px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedStock || repairableStockItems.length === 0}
                  onClick={handlePullRepairFromStock}
                  className="px-4 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium cursor-pointer disabled:opacity-45"
                >
                  Pull Repair Line into Sheet
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL 3: Snap File Picker (Upload/Vault Only, No URL Input) */}
      <FilePickerModal
        isOpen={snapRowIdx !== null}
        onClose={() => setSnapRowIdx(null)}
        module="production"
        entityRef={`job-${voucher.rows[snapRowIdx]?.job_no || voucher.vr_no || 'snap'}`}
        title="Pick Snap Image from Files Vault"
        onSelect={(url) => {
          if (snapRowIdx !== null && url) {
            updateRowAt(snapRowIdx, { snap_url: url });
          }
          setSnapRowIdx(null);
        }}
      />

      {/* MODAL 4: Print Job Card Format Picker */}
      {printPicker.open && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl w-full max-w-md overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Print Job Card</h3>
                <p className="text-[11px] text-neutral-500">
                  Choose a saved shop Job Card format or the built-in standard sheet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrintPicker((p) => ({ ...p, open: false }))}
                className="p-1 text-neutral-400 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1.5">
                  Select Format ({jobCardTemplates.length}/{templateLimit} saved)
                </label>
                <div className="space-y-1.5">
                  {jobCardTemplates.map((tpl) => {
                    const checked = printPicker.selectedTemplateId === tpl.id;
                    return (
                      <label
                        key={tpl.id}
                        className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${
                          checked ? 'bg-amber-50 border-amber-400' : 'bg-white border-neutral-200 hover:bg-neutral-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="jc-print-format"
                            checked={checked}
                            onChange={() => setPrintPicker((p) => ({ ...p, selectedTemplateId: tpl.id }))}
                            className="accent-amber-700"
                          />
                          <div>
                            <div className="font-semibold text-neutral-900">{tpl.name}</div>
                            <div className="text-[10px] font-mono text-neutral-500">
                              {tpl.page_size} • {tpl.orientation}
                            </div>
                          </div>
                        </div>
                        {tpl.is_default && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-bold">
                            DEFAULT
                          </span>
                        )}
                      </label>
                    );
                  })}
                  <label
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${
                      printPicker.selectedTemplateId === 'BUILTIN'
                        ? 'bg-amber-50 border-amber-400'
                        : 'bg-white border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="jc-print-format"
                        checked={printPicker.selectedTemplateId === 'BUILTIN'}
                        onChange={() => setPrintPicker((p) => ({ ...p, selectedTemplateId: 'BUILTIN' }))}
                        className="accent-amber-700"
                      />
                      <div>
                        <div className="font-semibold text-neutral-900">Built-in Standard Job Card</div>
                        <div className="text-[10px] font-mono text-neutral-500">A4 • Tabular Summary</div>
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {printPicker.jobs.length > 1 && selectedRow && viewScope === 'VOUCHER' && (
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Jobs to Print</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintPicker((p) => ({ ...p, scope: 'SELECTED' }))}
                      className={`px-3 py-2 rounded-xl border text-left cursor-pointer ${
                        printPicker.scope === 'SELECTED'
                          ? 'bg-amber-50 border-amber-400 text-amber-900 font-semibold'
                          : 'bg-white border-neutral-200 text-neutral-700'
                      }`}
                    >
                      Selected Job (#{formatJobNo(selectedRow.job_no)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintPicker((p) => ({ ...p, scope: 'ALL' }))}
                      className={`px-3 py-2 rounded-xl border text-left cursor-pointer ${
                        printPicker.scope === 'ALL'
                          ? 'bg-amber-50 border-amber-400 text-amber-900 font-semibold'
                          : 'bg-white border-neutral-200 text-neutral-700'
                      }`}
                    >
                      All Visible ({printPicker.jobs.length} jobs)
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2">
              {(canCreate || canUpdate) ? (
                <button
                  type="button"
                  onClick={() => {
                    setPrintPicker((p) => ({ ...p, open: false }));
                    setFormatDesignerOpen(true);
                  }}
                  className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                >
                  Manage Formats ({jobCardTemplates.length}/{templateLimit})
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintPicker((p) => ({ ...p, open: false }))}
                  className="px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeSelectedPrint}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Now</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Job Card Format Manager & Excel-Style Visual Designer */}
      <JobCardFormatDesignerModal
        isOpen={formatDesignerOpen}
        onClose={() => setFormatDesignerOpen(false)}
        templates={jobCardTemplates}
        limit={templateLimit}
        activeShop={activeShop}
        previewJob={selectedRow || allShopJobs[0] || null}
        canRevealNames={canRevealNames}
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
        canPrint={canPrint}
        onTemplatesChanged={refreshJobCardTemplates}
      />
    </div>
  );
};
