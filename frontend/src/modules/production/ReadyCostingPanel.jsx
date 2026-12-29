import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  ListFilter,
  Lock,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { uploadShopFiles } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import {
  buildPostedJobIndex,
  computeReadyCostingTotals,
  computeVoucherTotals,
  extractJobCostingLineDefaults,
  isJobEligibleForCosting,
  isJobPipelineCompleted,
  normalizeCostingJobNo,
} from '../../utils/costingCalculations.js';
import { printCostingTag, printCostingVoucher } from '../../utils/printDocument.js';
import { PendingJobsPickerModal } from './PendingJobsPickerModal.jsx';
import { CostingBottomWorkspace } from './CostingBottomWorkspace.jsx';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';
import { formatDateIso, getStageDueStatus } from '../../utils/productionScheduleUtils.js';

const CURRENCY_OPTIONS = ['INR', 'USD', 'AED', 'EUR', 'GBP'];

const normalizeLoadedRow = (raw = {}) => {
  const ld = raw.labour_details && typeof raw.labour_details === 'object' ? raw.labour_details : {};
  let labourLines = Array.isArray(raw.labour_lines) && raw.labour_lines.length > 0
    ? raw.labour_lines
    : Array.isArray(ld.labour_lines) && ld.labour_lines.length > 0
    ? ld.labour_lines
    : [];

  if (labourLines.length === 0 && Number(ld.rate || 0) > 0) {
    const rt = String(ld.rate_type || 'PER_GRAM').toUpperCase();
    const basis =
      rt === 'PER_PC' ? 'Pcs' : rt === 'FIXED' ? 'Fixed' : rt === 'PERCENT_METAL' ? 'Per' : 'MWt';
    labourLines = [{ labour_type: 'LABOUR', rate: Number(ld.rate), basis, amount: 0 }];
  }

  const manualStone = Boolean(raw.stone_wt_manual ?? ld.stone_wt_manual);
  const stoneBom = Array.isArray(raw.stone_bom) ? raw.stone_bom : [];
  return {
    ...raw,
    job_no: normalizeCostingJobNo(raw.job_no),
    order_no: raw.order_no || '',
    category_item: raw.category_item || 'Jewellery',
    collection: raw.collection || '',
    purity: raw.purity || '22K (916)',
    fine_pct: raw.fine_pct ?? 91.6,
    loss_pct: raw.loss_pct ?? 0,
    color: raw.color || 'Yellow',
    size: raw.size || '',
    vault_location: raw.vault_location || 'MAIN_VAULT',
    pcs: Math.max(1, Number(raw.pcs || 1)),
    gross_wt: raw.gross_wt ?? '',
    net_wt: Number(raw.gross_wt || 0) > 0 ? '' : (raw.net_wt ?? ''),
    stone_wt: manualStone || stoneBom.length === 0 ? (raw.stone_wt ?? '') : '',
    stone_wt_manual: manualStone,
    prod_loss_wt: raw.prod_loss_wt ?? 0,
    ghat_wt: Number(raw.ghat_wt || 0) > 0 ? raw.ghat_wt : '',
    metal_rate: raw.metal_rate ?? 0,
    metal_crate: raw.metal_crate ?? raw.metal_rate ?? 0,
    selling_price: raw.selling_price ?? '',
    stone_bom: stoneBom,
    component_bom: Array.isArray(raw.component_bom) ? raw.component_bom : [],
    labour_lines: labourLines,
    sku_images: Array.isArray(raw.sku_images) ? raw.sku_images : [],
    target_ready_date: formatDateIso(raw.target_ready_date) || null,
  };
};

const buildEmptyVoucher = ({ nextVrNo = '1', associateName = '', shopCurrency = 'INR' } = {}) => ({
  id: null,
  is_voucher: true,
  vr_no: String(nextVrNo || '1'),
  vr_date: new Date().toISOString().slice(0, 10),
  supplier_name: '',
  ref_no: '',
  vnd_ref_no: '',
  currency: shopCurrency || 'INR',
  exchange_rate: '1.000000',
  associate_name: associateName || '',
  remarks: '',
  attachments: [],
  tag_template: 'Tag-1',
  status: 'DRAFT',
  inventory_posted: false,
  rows: [],
});

export const ReadyCostingPanel = ({
  activeShop = null,
  canRevealNames = false,
  canCreate = true,
  canUpdate = true,
  canDelete = false,
  refreshTrigger = 0,
  onInventoryPosted,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const currencySym = activeShop?.currency_symbol || '₹';
  const defaultAssociate = user?.full_name || user?.user_id || '';

  const [bootstrap, setBootstrap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [voucher, setVoucher] = useState(() =>
    buildEmptyVoucher({ nextVrNo: '1', associateName: defaultAssociate, shopCurrency: activeShop?.currency || 'INR' })
  );
  const [selectedRowIdx, setSelectedRowIdx] = useState(0);
  const [jobQuickInput, setJobQuickInput] = useState('');
  const [bottomTab, setBottomTab] = useState('stone');
  const [saving, setSaving] = useState(false);
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);

  const loadBootstrap = async (keepCurrent = false) => {
    setLoading(true);
    try {
      const res = await apiRequest('/production/costings/bootstrap');
      if (res.success) {
        setBootstrap(res);
        if (!keepCurrent && !voucher.id && voucher.rows.length === 0) {
          setVoucher((prev) => ({
            ...buildEmptyVoucher({
              nextVrNo: res.next_vr_no || '1',
              associateName: prev.associate_name || defaultAssociate,
              shopCurrency: activeShop?.currency || 'INR',
            }),
          }));
        }
      }
    } catch {
      // ignore if user lacks permission
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (refreshTrigger > 0) {
      loadBootstrap(true);
    }
  }, [refreshTrigger]);

  const notify = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4500);
  };

  const eligibleJobs = useMemo(() => {
    const rawList = bootstrap?.eligible_jobs || bootstrap?.jobs || [];
    const cycleMap = new Map(rawList.map((j) => [String(j.id), Number(j.repair_cycle || 0)]));
    const { postedJobIds, postedJobNos } = buildPostedJobIndex(bootstrap?.costings || [], null, {
      includeDrafts: true,
      jobRepairCycleMap: cycleMap,
    });
    return rawList.filter((j) => isJobEligibleForCosting({ job: j, postedJobIds, postedJobNos }));
  }, [bootstrap]);
  const boms = bootstrap?.boms || [];
  const suppliers = bootstrap?.suppliers || [];
  const savedVouchers = bootstrap?.vouchers || [];

  const activeRow = voucher.rows[selectedRowIdx] || null;
  const voucherTotals = useMemo(() => computeVoucherTotals(voucher.rows), [voucher.rows]);
  const isPosted = Boolean(voucher.inventory_posted);
  const hasIncompleteJobBlock = voucher.rows.some((r) => Boolean(r.job_id) && r.linked_job_completed === false);
  const canEditForm = (voucher.id ? canUpdate : canCreate) && !isPosted;
  const isJobLocked = Boolean(activeRow?.job_id);

  const appendJobsToVoucher = (jobList = []) => {
    if (!canEditForm) return;
    const existingIds = new Set(voucher.rows.map((r) => r.job_id).filter(Boolean));
    const existingNos = new Set(
      voucher.rows.map((r) => normalizeCostingJobNo(r.job_no).toUpperCase()).filter(Boolean)
    );

    const added = [];
    for (const job of jobList) {
      if (!isJobPipelineCompleted(job)) continue;
      const cleanNo = normalizeCostingJobNo(job.job_no).toUpperCase();
      if (existingIds.has(job.id) || (cleanNo && existingNos.has(cleanNo))) continue;
      const matchedBom = boms.find((b) => String(b.sku || '').toUpperCase() === String(job.sku || '').toUpperCase());
      const lineDefaults = extractJobCostingLineDefaults({ job, bom: matchedBom, prodLossWt: job.prod_loss_wt || 0 });
      const normalized = normalizeLoadedRow({
        ...job,
        ...lineDefaults,
        id: null,
        linked_job_status: job.status,
        linked_job_completed: true,
      });
      existingIds.add(job.id);
      if (cleanNo) existingNos.add(cleanNo);
      added.push(normalized);
    }

    if (added.length === 0) {
      notify('Selected job(s) are already present or not completed.', 'error');
      return;
    }

    const nextIdx = voucher.rows.length;
    setVoucher((prev) => ({ ...prev, rows: [...prev.rows, ...added] }));
    setSelectedRowIdx(nextIdx);
    notify(`Added ${added.length} completed job card(s) to Costing Vr #${voucher.vr_no}.`);
  };

  const handleQuickJobLoad = () => {
    const clean = normalizeCostingJobNo(jobQuickInput).toUpperCase();
    if (!clean) {
      setPickerOpen(true);
      return;
    }
    const found = eligibleJobs.find((j) => normalizeCostingJobNo(j.job_no).toUpperCase() === clean);
    if (!found) {
      notify(
        `Job #${clean} is not eligible for costing (must exist in this shop with a completed process pipeline and not already posted).`,
        'error'
      );
      return;
    }
    appendJobsToVoucher([found]);
    setJobQuickInput('');
  };

  const updateRowAt = (idx, updater) => {
    setVoucher((prev) => ({
      ...prev,
      rows: prev.rows.map((r, i) => (i === idx ? (typeof updater === 'function' ? updater(r) : { ...r, ...updater }) : r)),
    }));
  };

  const removeRowAt = (idx) => {
    if (!canEditForm) return;
    setVoucher((prev) => {
      const nextRows = prev.rows.filter((_, i) => i !== idx);
      return { ...prev, rows: nextRows };
    });
    setSelectedRowIdx((prevIdx) => Math.max(0, prevIdx >= idx && prevIdx > 0 ? prevIdx - 1 : prevIdx));
  };

  const handleOpenVoucher = (v) => {
    const rows = Array.isArray(v.rows) && v.rows.length > 0 ? v.rows.map(normalizeLoadedRow) : [];
    setVoucher({
      id: v.id,
      is_voucher: true,
      vr_no: String(v.vr_no || ''),
      vr_date: v.vr_date ? String(v.vr_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
      supplier_name: v.supplier_name || '',
      ref_no: v.ref_no || '',
      vnd_ref_no: v.vnd_ref_no || '',
      currency: v.currency || activeShop?.currency || 'INR',
      exchange_rate: String(v.exchange_rate ?? '1.000000'),
      associate_name: v.associate_name || defaultAssociate,
      remarks: v.remarks || '',
      attachments: Array.isArray(v.attachments) ? v.attachments : [],
      tag_template: v.tag_template || 'Tag-1',
      status: v.status || (v.inventory_posted ? 'POSTED' : 'DRAFT'),
      inventory_posted: Boolean(v.inventory_posted),
      rows,
    });
    setSelectedRowIdx(0);
  };

  const handleResetNew = () => {
    setVoucher(
      buildEmptyVoucher({
        nextVrNo: bootstrap?.next_vr_no || '1',
        associateName: defaultAssociate,
        shopCurrency: activeShop?.currency || 'INR',
      })
    );
    setSelectedRowIdx(0);
    setJobQuickInput('');
  };

  const submitVoucher = async (action = 'DRAFT') => {
    if (voucher.rows.length === 0) {
      notify('Click Show Detail and select at least one completed job card before saving.', 'error');
      return;
    }
    if (hasIncompleteJobBlock) {
      notify('One or more job rows do not have a completed process pipeline.', 'error');
      return;
    }
    if (action === 'POST') setPosting(true);
    else setSaving(true);

    try {
      const endpoint = voucher.id ? `/production/costings/${voucher.id}` : '/production/costings';
      const method = voucher.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({
          ...voucher,
          action,
        }),
      });
      if (res.success && res.voucher) {
        const processedJobIds = new Set(
          (res.voucher.rows || []).map((r) => String(r.job_id || '')).filter(Boolean)
        );
        const processedJobNos = new Set(
          (res.voucher.rows || []).map((r) => normalizeCostingJobNo(r.job_no).toUpperCase()).filter(Boolean)
        );
        if (processedJobIds.size > 0 || processedJobNos.size > 0) {
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  eligible_jobs: (prev.eligible_jobs || []).filter(
                    (j) =>
                      !processedJobIds.has(String(j.id || '')) &&
                      !processedJobNos.has(normalizeCostingJobNo(j.job_no).toUpperCase())
                  ),
                }
              : prev
          );
        }
        handleOpenVoucher(res.voucher);
        await loadBootstrap(true);
        if (action === 'POST' && !res.already_posted) {
          onInventoryPosted?.(res.voucher);
        }
        notify(res.message || 'Costing voucher saved.');
      }
    } catch (err) {
      notify(err.message || 'Failed to save costing voucher.', 'error');
    } finally {
      setSaving(false);
      setPosting(false);
    }
  };

  const handleDeleteVoucher = async (targetVoucher = voucher) => {
    if (!canDelete || !targetVoucher?.id || targetVoucher.inventory_posted) return;
    if (!window.confirm(`Delete Draft Costing Vr #${targetVoucher.vr_no}?`)) return;
    try {
      const res = await apiRequest(`/production/costings/${targetVoucher.id}`, { method: 'DELETE' });
      if (res.success) {
        if (voucher.id === targetVoucher.id) {
          handleResetNew();
        }
        await loadBootstrap(true);
        notify(res.message || 'Draft costing voucher deleted.');
      }
    } catch (err) {
      notify(err.message || 'Failed to delete costing voucher.', 'error');
    }
  };

  const handleAttachmentUpload = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingAttach(true);
    try {
      const res = await uploadShopFiles({
        files: fileList,
        module: 'production',
        entityRef: `costing-${voucher.vr_no || 'draft'}`,
      });
      const uploadedUrls = (res.files || (res.file ? [res.file] : []))
        .map((f) => f.file_url || f.storage_key)
        .filter(Boolean);
      if (uploadedUrls.length > 0) {
        setVoucher((prev) => ({ ...prev, attachments: [...prev.attachments, ...uploadedUrls] }));
      }
    } catch (err) {
      notify(err.message || 'Failed to upload attachment.', 'error');
    } finally {
      setUploadingAttach(false);
    }
  };

  const exportCsv = () => {
    const rowsToExport =
      voucher.rows.length > 0
        ? voucher.rows.map((r, i) => ({ ...r, ...computeReadyCostingTotals(r), _sno: i + 1, vr_no: voucher.vr_no, vr_date: voucher.vr_date }))
        : (bootstrap?.costings || []).map((c, i) => ({ ...c, _sno: i + 1 }));

    const headers = [
      'SNo', 'Vr No', 'Vr Date', 'Job No', 'SKU', 'Item', 'Collection', 'Metal', 'Title', 'Loss%', 'Fine%',
      'Color', 'Size', 'Pcs', 'Gross Wt', 'Net Wt', 'Prod Loss Wt', 'Prod Loss%', 'Fine Wt', 'Comp Wt',
      'Tot Net Wt', 'Dia Wt', 'CS Wt', 'Stone Wt', 'Ghat Wt', 'Metal CRate', 'Metal CAmt', 'Metal Rate',
      'Metal Amt', 'Comp Labour Cost Amt', 'Total Cost', 'Selling Price',
      ...AUDIT_CSV_HEADERS,
    ];
    const lines = rowsToExport.map((r) => [
      r._sno,
      `COSTING-${r.vr_no || voucher.vr_no}`,
      r.vr_date ? String(r.vr_date).slice(0, 10) : '',
      r.job_no || '',
      r.sku || '',
      `"${r.category_item || r.item_name || ''}"`,
      `"${r.collection || ''}"`,
      r.metal || '',
      `"${r.purity || ''}"`,
      Number(r.loss_pct || 0).toFixed(3),
      Number(r.fine_pct || 0).toFixed(3),
      r.color || '',
      r.size || '',
      r.pcs || 1,
      Number(r.gross_wt || 0).toFixed(3),
      Number(r.net_wt || 0).toFixed(3),
      Number(r.prod_loss_wt || 0).toFixed(3),
      Number(r.prod_loss_pct || 0).toFixed(3),
      Number(r.fine_wt || 0).toFixed(3),
      Number(r.comp_wt || 0).toFixed(3),
      Number(r.tot_net_wt || r.net_wt || 0).toFixed(3),
      Number(r.dia_wt_ct || 0).toFixed(2),
      Number(r.cs_wt_ct || 0).toFixed(2),
      Number(r.stone_wt || 0).toFixed(3),
      Number(r.ghat_wt || 0).toFixed(3),
      Number(r.metal_crate || r.metal_rate || 0).toFixed(3),
      Number(r.metal_camt || r.metal_amt || 0).toFixed(2),
      Number(r.metal_rate || 0).toFixed(3),
      Number(r.metal_amt || 0).toFixed(2),
      Number(r.total_labour_cost ?? r.labour_amt ?? 0).toFixed(2),
      Number(r.total_cost || 0).toFixed(2),
      Number(r.selling_price || 0).toFixed(2),
      ...getAuditCsvValues(r.created_by_name || r.updated_by_name ? r : voucher).map((v) => `"${String(v).replace(/"/g, '""')}"`),
    ]);
    const csv = [headers.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ready-jewellery-costing-vr-${voucher.vr_no || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeThumb = activeRow?.sku_images?.[0] ? resolveMediaUrl(activeRow.sku_images[0]) : '';

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {hasIncompleteJobBlock && (
        <div className="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            This draft contains an incomplete job card. Complete its defined process pipeline before saving or posting Costing.
          </span>
        </div>
      )}

      {/* 1. REFERENCE-STYLE HEADER ZONE */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-neutral-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Calculator className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-neutral-900">Ready Jewellery Costing</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    isPosted
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {isPosted ? `POSTED • COSTING-${voucher.vr_no}` : `DRAFT • ${voucher.rows.length} Job(s)`}
                </span>
                {isJobLocked && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-100 text-neutral-700 border border-neutral-200">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Identity Locked (Job #{activeRow.job_no})</span>
                  </span>
                )}
              </div>
              {!loading && eligibleJobs.length === 0 && (
                <p className="text-[11px] font-medium text-amber-700 mt-0.5">
                  No completed jobs eligible for costing
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleResetNew}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Voucher</span>
            </button>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>Show Detail ({eligibleJobs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAttachmentsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5 text-neutral-600" />
              <span>Attachments ({voucher.attachments.length})</span>
            </button>
          </div>
        </div>

        {/* Header Fields Grid + Right Thumbnail Box */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 text-xs items-start">
          <div className="xl:col-span-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Vr No *</label>
              <input
                type="text"
                disabled={!canEditForm}
                value={voucher.vr_no}
                onChange={(e) => setVoucher((p) => ({ ...p, vr_no: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl font-mono font-semibold bg-neutral-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Vr Date *</label>
              <input
                type="date"
                disabled={!canEditForm}
                value={voucher.vr_date}
                onChange={(e) => setVoucher((p) => ({ ...p, vr_date: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Supplier / Karigar</label>
              <input
                type="text"
                list="costing-suppliers-list"
                disabled={!canEditForm}
                value={voucher.supplier_name}
                onChange={(e) => setVoucher((p) => ({ ...p, supplier_name: e.target.value }))}
                placeholder="Select or type karigar / vendor..."
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              />
              <datalist id="costing-suppliers-list">
                {suppliers.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Job No# (Quick Add)</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  disabled={!canEditForm}
                  value={jobQuickInput}
                  onChange={(e) => setJobQuickInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickJobLoad();
                    }
                  }}
                  placeholder="Enter completed Job #"
                  className="flex-1 min-w-0 px-2.5 py-1.5 border border-neutral-200 rounded-xl font-mono bg-white"
                />
                <button
                  type="button"
                  disabled={!canEditForm}
                  onClick={handleQuickJobLoad}
                  className="px-2.5 py-1.5 rounded-xl bg-neutral-900 text-white font-medium cursor-pointer disabled:opacity-45 shrink-0"
                >
                  Add
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Ref. No</label>
              <input
                type="text"
                disabled={!canEditForm}
                value={voucher.ref_no}
                onChange={(e) => setVoucher((p) => ({ ...p, ref_no: e.target.value }))}
                placeholder="Ref #"
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Currency</label>
              <select
                disabled={!canEditForm}
                value={voucher.currency}
                onChange={(e) => setVoucher((p) => ({ ...p, currency: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Exchange @</label>
              <input
                type="number"
                step="0.000001"
                min="0"
                disabled={!canEditForm}
                value={voucher.exchange_rate}
                onChange={(e) => setVoucher((p) => ({ ...p, exchange_rate: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl font-mono text-right bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                Active SKU {isJobLocked && <Lock className="w-2.5 h-2.5 inline text-neutral-400" />}
              </label>
              <input
                type="text"
                readOnly
                disabled
                value={activeRow?.sku || '—'}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-100 font-mono text-neutral-600 cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Vnd Ref No</label>
              <input
                type="text"
                disabled={!canEditForm}
                value={voucher.vnd_ref_no}
                onChange={(e) => setVoucher((p) => ({ ...p, vnd_ref_no: e.target.value }))}
                placeholder="Vendor Ref"
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Associate</label>
              <input
                type="text"
                disabled={!canEditForm}
                value={voucher.associate_name}
                onChange={(e) => setVoucher((p) => ({ ...p, associate_name: e.target.value }))}
                placeholder="Associate Name"
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              />
            </div>

            <div className="col-span-2 sm:col-span-3 lg:col-span-6">
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Remarks</label>
              <input
                type="text"
                disabled={!canEditForm}
                value={voucher.remarks}
                onChange={(e) => setVoucher((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Voucher notes / batch remarks..."
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-white"
              />
            </div>
          </div>

          {/* Right Top Image Box */}
          <div className="xl:col-span-2 flex xl:justify-end">
            <div className="w-28 h-28 rounded-2xl border border-neutral-200 bg-neutral-50 flex flex-col items-center justify-center overflow-hidden p-1.5 text-center shrink-0">
              {activeThumb ? (
                <img
                  src={activeThumb}
                  alt={activeRow?.sku || 'SKU Preview'}
                  className="w-full h-full object-contain rounded-xl"
                />
              ) : (
                <>
                  <ImageIcon className="w-6 h-6 text-neutral-300 mb-1" />
                  <span className="text-[10px] text-neutral-400 leading-tight">
                    {activeRow ? activeRow.sku : 'SKU Preview'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MULTI-ROW JOB COSTING GRID */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        {voucher.rows.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <p className="text-xs font-semibold text-neutral-700">
              {eligibleJobs.length === 0
                ? 'No completed jobs eligible for costing'
                : 'No job cards added to this Costing Voucher yet'}
            </p>
            <p className="text-[11px] text-neutral-500">
              Click <strong>Show Detail</strong> to pick one or more completed job cards (or enter a Job No# above).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[340px]">
            <table className="w-full text-left border-collapse text-[11px] min-w-[2350px]">
              <thead className="sticky top-0 z-10 bg-neutral-100 border-b border-neutral-200 text-neutral-700 font-semibold">
                <tr>
                  <th className="py-2 px-2 w-8 text-center"></th>
                  <th className="py-2 px-2 w-10">SNo</th>
                  <th className="py-2 px-2">Job No</th>
                  <th className="py-2 px-2">Target Ready</th>
                  <th className="py-2 px-2">SKU</th>
                  <th className="py-2 px-2">Item</th>
                  <th className="py-2 px-2">Collection</th>
                  <th className="py-2 px-2">Metal</th>
                  <th className="py-2 px-2">Title</th>
                  <th className="py-2 px-2 text-right">Loss %</th>
                  <th className="py-2 px-2 text-right">Fine %</th>
                  <th className="py-2 px-2">Metal Color</th>
                  <th className="py-2 px-2">Item Size</th>
                  <th className="py-2 px-2">Client Code</th>
                  <th className="py-2 px-2">Target Vault</th>
                  <th className="py-2 px-2 text-right">Pcs</th>
                  <th className="py-2 px-2 text-right">Gross Wt</th>
                  <th className="py-2 px-2 text-right">Net Wt</th>
                  <th className="py-2 px-2 text-right">Prod. Loss Wt</th>
                  <th className="py-2 px-2 text-right">Prod. Loss%</th>
                  <th className="py-2 px-2 text-right">Fine Wt</th>
                  <th className="py-2 px-2 text-right">Comp Wt</th>
                  <th className="py-2 px-2 text-right">Tot Net Wt</th>
                  <th className="py-2 px-2 text-right">Dia Wt</th>
                  <th className="py-2 px-2 text-right">CS Wt</th>
                  <th className="py-2 px-2 text-right">Stone Wt</th>
                  <th className="py-2 px-2 text-right">Ghat Wt</th>
                  <th className="py-2 px-2 text-right">Metal CRate</th>
                  <th className="py-2 px-2 text-right">Metal CAmt</th>
                  <th className="py-2 px-2 text-right">Metal Rate</th>
                  <th className="py-2 px-2 text-right">Metal Amt</th>
                  <th className="py-2 px-2 text-right">Comp Labour Cost Amt</th>
                  <th className="py-2 px-2 text-right">Total Cost</th>
                  <th className="py-2 px-2 text-right">Sell Price</th>
                  <th className="py-2 px-2 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {voucher.rows.map((row, idx) => {
                  const calc = computeReadyCostingTotals(row);
                  const isActive = idx === selectedRowIdx;
                  const rowClientDisplay =
                    canRevealNames && row.client_name
                      ? `${row.client_code || ''} ${row.client_name}`.trim()
                      : row.client_code || 'Stock';

                  return (
                    <tr
                      key={`${row.job_id || 'row'}-${idx}`}
                      onClick={() => setSelectedRowIdx(idx)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-amber-50/80' : 'hover:bg-neutral-50/80'
                      }`}
                    >
                      <td className="py-1.5 px-2 text-center font-mono text-amber-700 font-bold">
                        {isActive ? '▶' : ''}
                      </td>
                      <td className="py-1.5 px-2 font-mono text-neutral-500">{idx + 1}</td>
                      <td className="py-1.5 px-2 font-mono font-semibold text-amber-900 bg-neutral-50/60">
                        {row.job_no || '—'}
                      </td>
                      <td className="py-1.5 px-2 font-mono bg-neutral-50/60">
                        {row.target_ready_date ? (() => {
                          const ds = getStageDueStatus(row.target_ready_date, Boolean(voucher.inventory_posted));
                          return (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                ds.isOverdue
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-neutral-100 text-neutral-700'
                              }`}
                            >
                              {ds.dueDate}
                            </span>
                          );
                        })() : '—'}
                      </td>
                      <td className="py-1.5 px-2 font-mono font-semibold text-neutral-900 bg-neutral-50/60">
                        <span className="inline-flex items-center gap-1">
                          <span>{row.sku}</span>
                          <Lock className="w-2.5 h-2.5 text-neutral-400" />
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-neutral-700 bg-neutral-50/60" title={row.item_name}>
                        {row.category_item || row.item_name || 'Jewellery'}
                      </td>
                      <td className="py-1.5 px-2 text-neutral-600 bg-neutral-50/60">{row.collection || '—'}</td>
                      <td className="py-1.5 px-2 text-neutral-700 bg-neutral-50/60">{row.metal}</td>
                      <td className="py-1.5 px-2 font-mono text-neutral-700 bg-neutral-50/60">{row.purity}</td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          step="0.01"
                          disabled={!canEditForm}
                          value={row.loss_pct}
                          onChange={(e) => updateRowAt(idx, { loss_pct: e.target.value, ghat_wt: '' })}
                          className="w-16 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-600 bg-neutral-50/60">
                        {calc.fine_pct.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2 text-neutral-600 bg-neutral-50/60">{row.color}</td>
                      <td className="py-1.5 px-2 text-neutral-600 bg-neutral-50/60">{row.size || '—'}</td>
                      <td className="py-1.5 px-2 font-mono text-neutral-600 bg-neutral-50/60">{rowClientDisplay}</td>
                      <td className="py-1.5 px-1.5" onClick={(e) => e.stopPropagation()}>
                        <MasterSelect
                          moduleKey="inventory"
                          masterType="vault_location"
                          disabled={!canEditForm}
                          value={row.vault_location || 'MAIN_VAULT'}
                          onChange={(val) => updateRowAt(idx, { vault_location: val })}
                          className="w-32"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          min="1"
                          disabled={!canEditForm}
                          value={row.pcs}
                          onChange={(e) => updateRowAt(idx, { pcs: e.target.value })}
                          className="w-12 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right font-semibold bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.001"
                            disabled={!canEditForm}
                            value={row.gross_wt}
                            onChange={(e) => updateRowAt(idx, { gross_wt: e.target.value, net_wt: '' })}
                            className="w-20 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                          />
                          {canEditForm && isActive && (
                            <ScaleReadButton
                              currentValue={row.gross_wt}
                              onWeight={(w) => updateRowAt(idx, { gross_wt: w, net_wt: '' })}
                            />
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-neutral-900 bg-neutral-50">
                        {calc.net_wt.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          step="0.001"
                          disabled={!canEditForm}
                          value={row.prod_loss_wt ?? 0}
                          onChange={(e) => updateRowAt(idx, { prod_loss_wt: e.target.value })}
                          className="w-20 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-600 bg-neutral-50">
                        {calc.prod_loss_pct.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-amber-900 bg-neutral-50">
                        {calc.fine_wt.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-600 bg-neutral-50">
                        {calc.comp_wt.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-800 bg-neutral-50">
                        {calc.tot_net_wt.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-600 bg-neutral-50">
                        {calc.dia_wt_ct.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-600 bg-neutral-50">
                        {calc.cs_wt_ct.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            disabled={!canEditForm}
                            value={
                              row.stone_wt_manual || (row.stone_bom || []).length === 0
                                ? row.stone_wt
                                : calc.stone_wt
                            }
                            onChange={(e) =>
                              updateRowAt(idx, {
                                stone_wt: e.target.value,
                                stone_wt_manual: true,
                                net_wt: '',
                              })
                            }
                            className="w-20 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                          />
                          {canEditForm && (row.stone_bom || []).length > 0 && row.stone_wt_manual && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateRowAt(idx, { stone_wt: '', stone_wt_manual: false, net_wt: '' });
                              }}
                              className="text-[9px] text-amber-800 hover:underline font-medium"
                              title="Reset to Stone table sum"
                            >
                              Auto
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          step="0.001"
                          disabled={!canEditForm}
                          value={row.ghat_wt === '' ? calc.ghat_wt : row.ghat_wt}
                          onChange={(e) => updateRowAt(idx, { ghat_wt: e.target.value })}
                          className="w-20 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          step="0.01"
                          disabled={!canEditForm}
                          value={row.metal_crate ?? calc.metal_crate}
                          onChange={(e) => updateRowAt(idx, { metal_crate: e.target.value })}
                          className="w-24 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-800 bg-neutral-50">
                        {calc.metal_camt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          step="0.01"
                          disabled={!canEditForm}
                          value={row.metal_rate}
                          onChange={(e) => updateRowAt(idx, { metal_rate: e.target.value })}
                          className="w-24 px-1.5 py-1 border border-neutral-200 rounded-md font-mono text-right bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-neutral-900 bg-amber-50/40">
                        {calc.metal_amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-800 bg-neutral-50">
                        {(calc.comp_amt + calc.total_labour_cost).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-neutral-900">
                        {currencySym}{calc.total_cost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <input
                          type="number"
                          step="0.01"
                          value={row.selling_price === '' ? calc.selling_price : row.selling_price}
                          onChange={(e) => updateRowAt(idx, { selling_price: e.target.value })}
                          className="w-24 px-1.5 py-1 border border-amber-200 rounded-md font-mono text-right font-semibold bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                        {canEditForm && (
                          <button
                            type="button"
                            onClick={() => removeRowAt(idx)}
                            className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                            title="Remove Job Row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 bg-neutral-100 border-t-2 border-neutral-300 font-mono font-semibold text-[11px] text-neutral-900">
                <tr>
                  <td colSpan={15} className="py-2 px-3 text-right font-sans text-neutral-600">
                    Voucher Totals ({voucherTotals.row_count} jobs)
                  </td>
                  <td className="py-2 px-2 text-right">{voucherTotals.pcs}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.gross_wt.toFixed(3)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.net_wt.toFixed(3)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.prod_loss_wt.toFixed(3)}</td>
                  <td></td>
                  <td className="py-2 px-2 text-right text-amber-900">{voucherTotals.fine_wt.toFixed(3)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.comp_wt.toFixed(3)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.tot_net_wt.toFixed(3)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.dia_wt_ct.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.cs_wt_ct.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.stone_wt.toFixed(3)}</td>
                  <td className="py-2 px-2 text-right">{voucherTotals.ghat_wt.toFixed(3)}</td>
                  <td></td>
                  <td className="py-2 px-2 text-right">{voucherTotals.metal_camt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td></td>
                  <td className="py-2 px-2 text-right">{voucherTotals.metal_amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="py-2 px-2 text-right">{(voucherTotals.comp_amt + voucherTotals.total_labour_cost).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="py-2 px-2 text-right text-amber-900">{currencySym}{voucherTotals.total_cost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="py-2 px-2 text-right">{currencySym}{voucherTotals.selling_price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* 3. BOTTOM WORKSPACE: STONE / COMPONENT + LABOUR PER SELECTED JOB */}
      <CostingBottomWorkspace
        activeRow={activeRow}
        activeRowIdx={selectedRowIdx}
        bottomTab={bottomTab}
        setBottomTab={setBottomTab}
        canEditRow={canEditForm}
        currency={currencySym}
        onUpdateRow={(fn) => updateRowAt(selectedRowIdx, fn)}
      />

      {/* 4. REFERENCE FOOTER ACTION BAR */}
      <div className="bg-white border border-neutral-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-neutral-100 border border-neutral-200 font-semibold text-neutral-700">
            Mode: {voucher.id ? 'Edit' : 'Add'}
          </span>

          {canEditForm && (
            <button
              type="button"
              disabled={saving || posting || hasIncompleteJobBlock}
              onClick={() => submitVoucher('DRAFT')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-neutral-600" />
              <span>{saving ? 'Saving...' : 'Save Draft'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={posting || saving || isPosted || hasIncompleteJobBlock}
            onClick={() => submitVoucher('POST')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-55 ${
              isPosted ? 'bg-emerald-600 text-white' : 'bg-amber-700 hover:bg-amber-800 text-white'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isPosted ? 'Posted to Inventory' : posting ? 'Posting...' : 'Save & Post Stock'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetNew}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
            <span>Cancel</span>
          </button>

          {canDelete && (
            <button
              type="button"
              disabled={!voucher.id || isPosted}
              onClick={() => handleDeleteVoucher(voucher)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium cursor-pointer disabled:opacity-45"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}

          <button
            type="button"
            disabled={voucher.rows.length === 0}
            onClick={() =>
              printCostingVoucher({
                shop: activeShop || {},
                voucher: { ...voucher, rows: voucher.rows.map((r) => ({ ...r, ...computeReadyCostingTotals(r) })), totals: voucherTotals },
                canRevealClientNames: canRevealNames,
                currencySymbol: currencySym,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer disabled:opacity-45"
          >
            <Printer className="w-3.5 h-3.5 text-amber-700" />
            <span>Print</span>
          </button>

          <button
            type="button"
            disabled={voucher.rows.length === 0}
            onClick={() =>
              printCostingTag({
                shop: activeShop || {},
                rows: voucher.rows.map((r) => ({ ...r, ...computeReadyCostingTotals(r), vr_no: voucher.vr_no })),
                tagTemplate: voucher.tag_template,
                currencySymbol: currencySym,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer disabled:opacity-45"
          >
            <Tag className="w-3.5 h-3.5 text-amber-700" />
            <span>Print Tag</span>
          </button>
          {voucher.id && (
            <div className="w-full mt-2">
              <AuditBadge variant="footer" record={voucher} />
            </div>
          )}

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-neutral-600" />
            <span>Excel / CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setCatalogModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-700" />
            <span>Catalog</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-neutral-600">
          {['Tag-1', 'Tag-2', 'Tag-3'].map((tpl) => (
            <label key={tpl} className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="costing-tag-tpl"
                checked={voucher.tag_template === tpl}
                onChange={() => setVoucher((p) => ({ ...p, tag_template: tpl }))}
              />
              <span>{tpl}</span>
            </label>
          ))}
        </div>
      </div>

      {/* 5. SAVED COSTING VOUCHERS REGISTER */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-neutral-900">
            Saved Costing Vouchers ({savedVouchers.length})
          </h3>
          <button
            type="button"
            onClick={() => loadBootstrap(true)}
            className="p-1.5 rounded-lg border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
            title="Refresh Vouchers"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading && !bootstrap ? (
          <div className="py-10 text-center text-xs text-neutral-400">Loading costings...</div>
        ) : savedVouchers.length === 0 ? (
          <div className="py-10 text-center text-xs text-neutral-400">No record</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-500 uppercase">
                  <th className="py-3 px-4">Vr #</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Target Ready</th>
                  <th className="py-3 px-3">Job Card(s)</th>
                  <th className="py-3 px-3">SKUs</th>
                  <th className="py-3 px-3">Supplier / Associate</th>
                  <th className="py-3 px-3 text-right">Pcs</th>
                  <th className="py-3 px-3 text-right">Net / Fine Wt</th>
                  <th className="py-3 px-3 text-right">Total Cost</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {savedVouchers.map((v) => {
                  const rowList = v.rows || [];
                  const t = v.totals || computeVoucherTotals(rowList);
                  const jobBadges = rowList.map((r) => (r.job_no ? `#${normalizeCostingJobNo(r.job_no)}` : r.sku)).join(', ');
                  const skuBadges = rowList.map((r) => r.sku).filter(Boolean).join(', ');
                  return (
                    <tr key={v.id} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-neutral-900">COSTING-{v.vr_no}</td>
                      <td className="py-3 px-3 text-neutral-600">{v.vr_date ? String(v.vr_date).slice(0, 10) : '—'}</td>
                      <td className="py-3 px-3 font-mono text-neutral-700">
                        {v.target_ready_date ? (() => {
                          const ts = getStageDueStatus(v.target_ready_date, Boolean(v.inventory_posted));
                          return (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                ts.isOverdue
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-neutral-100 text-neutral-700'
                              }`}
                            >
                              {ts.dueDate}
                            </span>
                          );
                        })() : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-amber-800">{jobBadges || '—'}</td>
                      <td className="py-3 px-3 font-mono text-neutral-700">{skuBadges || '—'}</td>
                      <td className="py-3 px-3 text-neutral-600">
                        {v.supplier_name || v.associate_name || '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">{t.pcs}</td>
                      <td className="py-3 px-3 text-right font-mono">
                        {Number(t.net_wt || 0).toFixed(3)} / {Number(t.fine_wt || 0).toFixed(3)}g
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold">
                        {currencySym}{Number(t.total_cost || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            v.inventory_posted
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {v.inventory_posted ? 'POSTED' : 'DRAFT'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <AuditBadge variant="table" record={v} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenVoucher(v)}
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            title="Open Voucher"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printCostingVoucher({
                                shop: activeShop || {},
                                voucher: v,
                                canRevealClientNames: canRevealNames,
                                currencySymbol: currencySym,
                              })
                            }
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            title="Print Voucher"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printCostingTag({
                                shop: activeShop || {},
                                rows: rowList,
                                tagTemplate: v.tag_template || voucher.tag_template,
                                currencySymbol: currencySym,
                              })
                            }
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            title="Print Tags"
                          >
                            <Tag className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && !v.inventory_posted && (
                            <button
                              type="button"
                              onClick={() => handleDeleteVoucher(v)}
                              className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Delete Draft"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODALS */}
      <PendingJobsPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        eligibleJobs={eligibleJobs}
        existingRows={voucher.rows}
        canRevealNames={canRevealNames}
        currency={currencySym}
        onAddSelected={appendJobsToVoucher}
      />

      {attachmentsOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">Voucher Attachments (COSTING-{voucher.vr_no})</h3>
              <button
                type="button"
                onClick={() => setAttachmentsOpen(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {canEditForm && (
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 text-white text-xs font-medium cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAttach ? 'Uploading...' : 'Upload Image / File'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    onChange={(e) => handleAttachmentUpload(e.target.files)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setAttachPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                  <span>Pick from Files Vault</span>
                </button>
              </div>
            )}
            {voucher.attachments.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                No attachments uploaded for this voucher.
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                {voucher.attachments.map((url, idx) => (
                  <div key={idx} className="relative w-24 h-24 rounded-xl border border-neutral-200 overflow-hidden bg-neutral-50">
                    <img src={resolveMediaUrl(url)} alt={`Attachment ${idx + 1}`} className="w-full h-full object-cover" />
                    {canEditForm && (
                      <button
                        type="button"
                        onClick={() =>
                          setVoucher((prev) => ({
                            ...prev,
                            attachments: prev.attachments.filter((_, j) => j !== idx),
                          }))
                        }
                        className="absolute top-1 right-1 p-1 rounded-full bg-white text-rose-600 shadow cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <FilePickerModal
        isOpen={attachPickerOpen}
        onClose={() => setAttachPickerOpen(false)}
        module="production"
        entityRef={`costing-${voucher.vr_no || 'draft'}`}
        onSelect={(file) => {
          const url = file?.file_url || file?.storage_key;
          if (url) {
            setVoucher((prev) => ({ ...prev, attachments: [...prev.attachments, url] }));
          }
          setAttachPickerOpen(false);
        }}
      />

      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-700" />
                <span>Design &amp; SKU Catalog Preview</span>
              </h3>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {activeRow ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-4">
                  <div className="w-24 h-24 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center justify-center overflow-hidden shrink-0">
                    {activeThumb ? (
                      <img src={activeThumb} alt={activeRow.sku} className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-neutral-300" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="font-mono font-bold text-neutral-900 text-sm">{activeRow.sku}</div>
                    <div className="text-neutral-700 font-medium">{activeRow.item_name}</div>
                    <div className="text-neutral-500">
                      {activeRow.metal} {activeRow.purity} • {activeRow.color} • Size: {activeRow.size || '—'}
                    </div>
                    <div className="text-neutral-500">
                      Collection: {activeRow.collection || '—'} • Job #{activeRow.job_no || '—'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-neutral-500">Open Design Master to browse all SKU designs and photos.</p>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-neutral-200 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setCatalogModalOpen(false);
                  navigate('/inventory?tab=DESIGN_MASTER');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Design Master</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
