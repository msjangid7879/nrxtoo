import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  RefreshCw,
  Settings,
  Printer,
  Download,
  ExternalLink,
  Gem,
  AlertTriangle,
  Search,
  ZoomIn,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useRevealClientNames } from '../../hooks/usePermission.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { printDocument } from '../../utils/printDocument.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import { deriveTargetReadyDate, formatDateIso, getStageDueStatus, resolveStageDueDate } from '../../utils/productionScheduleUtils.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';
import {
  buildStoneComponentBreakdown,
  extractSkuImageList,
} from '../../utils/productionJobStatusUtils.js';

const MATRIX_COL_WIDTHS = [
  '52px',  // P.SNo
  '66px',  // JobNo
  '88px',  // Process
  '96px',  // P-Date (Due)
  '110px', // Worker
  '80px',  // Iss Date
  '62px',  // Iss Time
  '46px',  // Iss Pcs
  '76px',  // Iss Gross Wt
  '72px',  // Iss Net Wt
  '72px',  // Iss Stone Ct
  '80px',  // Ret Date
  '46px',  // Ret Pcs
  '76px',  // Ret Gross Wt
  '64px',  // Scrap
  '64px',  // Dust
  '68px',  // Loss Wt
  '62px',  // Loss %
  '62px',  // Allow %
  '58px',  // Rate
  '84px',  // Labour
];

const MATRIX_MIN_WIDTH = `${MATRIX_COL_WIDTHS.reduce((sum, w) => sum + parseInt(w, 10), 0)}px`;

export const JobStatusPanel = ({
  jobs = [],
  selectedJob,
  onSelectJob,
  boms = [],
  processes = [],
  repairableStockItems = [],
  canOpenJobDef = false,
  canRepair = false,
  refreshTrigger = 0,
  onRefresh,
  onJumpToProcessDef,
  onBackToRegisters,
  onOpenInJobDef,
  onTriggerRepair,
  showClientNames = false,
}) => {
  const { activeShop } = useAuth();
  const canRevealNames = useRevealClientNames();
  const getClientDisplay = (j) => {
    if (!j) return 'Stock';
    if (canRevealNames && showClientNames && j.client_name) {
      return j.client_code ? `${j.client_code} (${j.client_name})` : j.client_name;
    }
    return j.client_code || (j.order_type === 'Stock' ? 'Stock' : (canRevealNames ? j.client_name : null) || 'Client');
  };
  const currency = activeShop?.currency_symbol || '₹';

  const [vouchers, setVouchers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [jobCard, setJobCard] = useState(null);
  const [ledgerTab, setLedgerTab] = useState('ALL'); // 'ALL' | 'COMPONENT' | 'METAL'
  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isNotFoundQuery, setIsNotFoundQuery] = useState(false);
  const [zoomImage, setZoomImage] = useState(null);
  const comboRef = useRef(null);

  useEffect(() => {
    setZoomImage(null);
  }, [selectedJob?.id]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (comboRef.current && !comboRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (selectedJob) {
      setSearchQuery(`${formatJobNo(selectedJob.job_no)}${selectedJob.sku ? ` — ${selectedJob.sku}` : ''}`);
      setIsNotFoundQuery(false);
    } else if (jobs.length === 0) {
      setSearchQuery('');
      setIsNotFoundQuery(true);
    }
  }, [selectedJob?.id, jobs.length]);

  const matchingJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return jobs;
    if (selectedJob && q === `${formatJobNo(selectedJob.job_no)}${selectedJob.sku ? ` — ${selectedJob.sku}` : ''}`.toLowerCase()) {
      return jobs;
    }
    return jobs.filter((j) =>
      formatJobNo(j.job_no).toLowerCase().includes(q) ||
      (j.job_no || '').toLowerCase().includes(q) ||
      (j.sku || '').toLowerCase().includes(q) ||
      (j.order_no || '').toLowerCase().includes(q) ||
      (j.client_code || '').toLowerCase().includes(q) ||
      (canRevealNames && showClientNames && (j.client_name || '').toLowerCase().includes(q)) ||
      (j.item_name || '').toLowerCase().includes(q)
    );
  }, [jobs, searchQuery, selectedJob]);

  const activeJob = isNotFoundQuery ? null : selectedJob;

  const loadJobDetails = () => {
    if (!activeJob?.id) {
      setJobCard(null);
      setVouchers([]);
      setMaterials([]);
      return;
    }
    apiRequest(`/fms/job-cards/by-run/${activeJob.id}`)
      .then((res) => {
        if (res.success) {
          setJobCard(res.job_card);
          setVouchers(res.vouchers || []);
          setMaterials(res.materials || []);
        }
      })
      .catch(() => {
        setJobCard(null);
        setVouchers([]);
        setMaterials([]);
      });
  };

  useEffect(() => {
    loadJobDetails();
  }, [activeJob?.id, refreshTrigger]);

  const matchedBom = useMemo(
    () => boms.find((b) => String(b.sku || '').trim().toLowerCase() === String(activeJob?.sku || '').trim().toLowerCase()),
    [boms, activeJob?.sku]
  );

  const skuImages = useMemo(
    () => (activeJob ? extractSkuImageList(activeJob, boms) : []),
    [activeJob, boms]
  );
  const primarySkuPhoto = skuImages[0] || null;

  // Build side-by-side process matrix rows strictly from defined processes
  const matrixRows = useMemo(() => {
    if (!activeJob) return [];
    const activeDefinedSet = new Set(
      processes.filter((p) => p.is_active !== false).map((p) => String(p.code))
    );
    const seq = (Array.isArray(activeJob.process_sequence) ? activeJob.process_sequence : []).filter((code) =>
      processes.length > 0 ? activeDefinedSet.has(String(code)) : Boolean(code)
    );
    return seq.map((code, idx) => {
      const codeUpper = String(code || '').toUpperCase();
      const procDef = processes.find((p) => String(p.code || '').toUpperCase() === codeUpper) || {};
      const allowLossPct = Number(procDef.allowed_loss_pct ?? 2.5);

      const issVs = vouchers.filter((v) => v.voucher_type === 'ISSUE' && String(v.stage_name || '').toUpperCase() === codeUpper);
      const retVs = vouchers.filter((v) => v.voucher_type === 'RETURN' && String(v.stage_name || '').toUpperCase() === codeUpper);
      const issV = issVs[0] || null;
      const retV = retVs[0] || null;
      const issVoucherIds = new Set(issVs.map((v) => v.id));
      const retVoucherIds = new Set(retVs.map((v) => v.id));

      const issMats = materials.filter((m) => m.action === 'ISSUE' && issVoucherIds.has(m.voucher_id));
      const retMats = materials.filter((m) => m.action === 'RETURN' && retVoucherIds.has(m.voucher_id));

      const issPcs = issMats.reduce((s, m) => s + Number(m.pcs || 0), 0);
      const issGross = issMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
      const issNet = issMats.reduce((s, m) => s + Number(m.net_wt || 0), 0);
      const issStone = issMats.reduce((s, m) => s + Number(m.stone_wt_ct || 0), 0);

      const retPcs = retMats.reduce((s, m) => s + Number(m.pcs || 0), 0);
      const retGross = retMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
      const retNet = retMats.reduce((s, m) => s + Number(m.net_wt || 0), 0);
      const scrap = retMats.reduce((s, m) => s + Number(m.scrap_wt || 0), 0);
      const dust = retMats.reduce((s, m) => s + Number(m.dust_wt || 0), 0);
      const rejPcs = retMats.reduce((s, m) => s + Number(m.rej_pcs || 0), 0);
      const rejWt = retMats.reduce((s, m) => s + Number(m.rej_wt || 0), 0);

      const lossWt = Math.max(0, issGross - (retGross + scrap + dust));
      const lossPct = issGross > 0 ? Number(((lossWt / issGross) * 100).toFixed(2)) : 0;
      const labourRate = Number(retV?.labour_rate || procDef.default_labour_rate || 0);
      const labourAmt = retVs.reduce((s, v) => s + Number(v.labour_amt || 0), 0);
      const stageList =
        Array.isArray(activeJob.stage_schedule) && activeJob.stage_schedule.length > 0
          ? activeJob.stage_schedule
          : Array.isArray(activeJob.stages)
          ? activeJob.stages
          : [];
      const stageObj = stageList.find(
        (s) => String(s.process_code || '').toUpperCase() === codeUpper
      );
      const isStageCompleted =
        String(activeJob.status || '').toUpperCase() === 'COMPLETED' ||
        idx < Number(activeJob.current_process_idx || 0) ||
        String(stageObj?.stage_status || '').toUpperCase() === 'COMPLETED';
      const stageRemark = stageObj?.process_remark || '';
      const stageDueIso = resolveStageDueDate(activeJob, code);
      const dueState = getStageDueStatus(stageDueIso, isStageCompleted);

      return {
        sno: idx + 1,
        code,
        stageRemark,
        stageDueDate: dueState.dueDate,
        stageDueLabel: dueState.label,
        isOverdue: dueState.isOverdue,
        isDueToday: dueState.isDueToday,
        isStageCompleted,
        worker: retV?.worker_name || issV?.worker_name || '—',
        issDate: issV ? new Date(issV.created_at).toLocaleDateString() : '—',
        issTime: issV ? new Date(issV.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—',
        issUser: issV?.created_by || '—',
        issPcs,
        issGross,
        issNet,
        issStone,
        retDate: retV ? new Date(retV.created_at).toLocaleDateString() : '—',
        retTime: retV ? new Date(retV.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—',
        retUser: retV?.created_by || '—',
        retPcs,
        retGross,
        retNet,
        rejPcs,
        rejWt,
        lossWt,
        lossPct,
        allowLossPct,
        scrap,
        dust,
        labourRate,
        labourAmt,
        lossExceeded: lossPct > allowLossPct,
      };
    });
  }, [activeJob, processes, vouchers, materials]);

  const totals = useMemo(() => {
    return matrixRows.reduce(
      (acc, r) => ({
        issGross: acc.issGross + r.issGross,
        retGross: acc.retGross + r.retGross,
        lossWt: acc.lossWt + r.lossWt,
        scrap: acc.scrap + r.scrap,
        dust: acc.dust + r.dust,
        labourAmt: acc.labourAmt + r.labourAmt,
      }),
      { issGross: 0, retGross: 0, lossWt: 0, scrap: 0, dust: 0, labourAmt: 0 }
    );
  }, [matrixRows]);

  const matchedBomForActive = useMemo(() => {
    const skuKey = String(activeJob?.sku || selectedJob?.sku || '').trim().toLowerCase();
    if (!skuKey || !Array.isArray(boms)) return null;
    return boms.find((b) => String(b?.sku || '').trim().toLowerCase() === skuKey) || null;
  }, [activeJob?.sku, selectedJob?.sku, boms]);

  const materialBreakdown = useMemo(
    () =>
      buildStoneComponentBreakdown({
        job: activeJob || selectedJob || {},
        matchedBom: matchedBomForActive,
        materials,
      }),
    [activeJob, selectedJob, matchedBomForActive, materials]
  );

  const eligibleRepairItem = useMemo(() => {
    const j = activeJob || selectedJob;
    if (!j || !Array.isArray(repairableStockItems) || repairableStockItems.length === 0) return null;
    const isEligible =
      String(j.costing_status || '').toUpperCase() === 'POSTED' ||
      String(j.status || '').toUpperCase() === 'COMPLETED';
    if (!isEligible) return null;
    return (
      repairableStockItems.find(
        (it) =>
          (j.job_no && String(it.original_job_no) === String(j.job_no)) ||
          (j.sku && String(it.sku || '').toLowerCase() === String(j.sku || '').toLowerCase())
      ) || null
    );
  }, [activeJob, selectedJob, repairableStockItems]);

  const filteredComponents = useMemo(() => {
    const rows = materialBreakdown.components.rows || [];
    if (ledgerTab === 'COMPONENT') {
      return rows.filter((c) => !String(c.code || '').toUpperCase().startsWith('MTL'));
    }
    if (ledgerTab === 'METAL') {
      return rows.filter(
        (c) =>
          String(c.code || '').toUpperCase().startsWith('MTL') ||
          String(c.source || '').toUpperCase() === 'FLOOR_ADHOC'
      );
    }
    return rows;
  }, [materialBreakdown.components.rows, ledgerTab]);

  const exportMatrixCsv = () => {
    const headers = ['P.SNo', 'JobNo', 'Process', 'Due Date', 'Worker', 'Iss Pcs', 'Iss Gross', 'Ret Pcs', 'Ret Gross', 'Scrap', 'Dust', 'Loss Wt', 'Loss %', 'Allow %', 'Labour Amt', ...AUDIT_CSV_HEADERS];
    const rows = matrixRows.map((r) => [
      r.sno,
      formatJobNo(activeJob?.job_no || selectedJob?.job_no || ''),
      r.code,
      r.stageDueDate ? `${r.stageDueDate}${r.isOverdue ? ' (OVERDUE)' : ''}` : '',
      `"${r.worker}"`,
      r.issPcs,
      r.issGross.toFixed(3),
      r.retPcs,
      r.retGross.toFixed(3),
      r.scrap.toFixed(3),
      r.dust.toFixed(3),
      r.lossWt.toFixed(3),
      r.lossPct,
      r.allowLossPct,
      r.labourAmt.toFixed(2),
      ...getAuditCsvValues(activeJob || selectedJob || {}).map((v) => `"${String(v).replace(/"/g, '""')}"`),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-status-${formatJobNo(activeJob?.job_no || selectedJob?.job_no || 'card')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    if (!activeJob) return;
    printDocument({
      shop: activeShop || {},
      docType: 'JOB STATUS & PROCESS MATRIX',
      title: `Job Status ${formatJobNo(activeJob.job_no)}`,
      docNumber: formatJobNo(activeJob.job_no),
      date: new Date().toLocaleDateString(),
      party: {
        name: `Client: ${getClientDisplay(activeJob)} • SKU: ${activeJob.sku}`,
        phone: `Metal: ${activeJob.metal} (${activeJob.color}) • Pcs: ${activeJob.job_pcs}`,
      },
      columns: [
        { key: 'sno', label: '#' },
        { key: 'code', label: 'Process' },
        { key: 'dueDate', label: 'Due Date' },
        { key: 'worker', label: 'Worker' },
        { key: 'issGross', label: 'Iss Wt', align: 'right' },
        { key: 'retGross', label: 'Ret Wt', align: 'right' },
        { key: 'loss', label: 'Loss', align: 'right' },
        { key: 'labour', label: 'Labour', align: 'right' },
      ],
      rows: matrixRows.map((r) => ({
        sno: r.sno,
        code: r.code,
        dueDate: r.stageDueDate ? `${r.stageDueDate}${r.isOverdue ? ' (OVERDUE)' : ''}` : '—',
        worker: r.worker,
        issGross: `${r.issGross.toFixed(3)}g`,
        retGross: `${r.retGross.toFixed(3)}g`,
        loss: `${r.lossWt.toFixed(3)}g (${r.lossPct}%)`,
        labour: `${currency}${r.labourAmt.toLocaleString()}`,
      })),
      summary: [
        { label: 'Total Issued Wt', value: `${totals.issGross.toFixed(3)} g` },
        { label: 'Total Returned Wt', value: `${totals.retGross.toFixed(3)} g` },
        { label: 'Total Loss Wt', value: `${totals.lossWt.toFixed(3)} g` },
        { label: 'Total Labour', value: `${currency}${totals.labourAmt.toLocaleString()}`, bold: true },
      ],
      audit: activeJob,
    });
  };

  return (
    <div className="space-y-4">
      {/* 1. Searchable Typeahead Job Selector & Header Strip */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div ref={comboRef} className="relative flex-1 min-w-[240px] max-w-md">
              <label className="block text-[10px] font-semibold uppercase text-neutral-400">
                Job Card Search (Job #, SKU, Order, Client)
              </label>
              <div className="relative mt-0.5 flex items-center">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setIsDropdownOpen(true)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    setIsDropdownOpen(true);
                    const q = val.trim().toLowerCase();
                    if (!q) {
                      setIsNotFoundQuery(jobs.length === 0);
                      return;
                    }
                    const matches = jobs.filter(
                      (j) =>
                        (j.job_no || '').toLowerCase().includes(q) ||
                        (j.sku || '').toLowerCase().includes(q) ||
                        (j.order_no || '').toLowerCase().includes(q) ||
                        (j.client_code || '').toLowerCase().includes(q) ||
                        (canRevealNames && showClientNames && (j.client_name || '').toLowerCase().includes(q)) ||
                        (j.item_name || '').toLowerCase().includes(q)
                    );
                    if (matches.length === 0) {
                      setIsNotFoundQuery(true);
                      setVouchers([]);
                      setMaterials([]);
                      setJobCard(null);
                    } else {
                      setIsNotFoundQuery(false);
                    }
                  }}
                  placeholder="Type job no, SKU, order, or client..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs font-medium text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setIsDropdownOpen(true);
                      setIsNotFoundQuery(jobs.length === 0);
                    }}
                    className="absolute right-2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {isDropdownOpen && (
                <div className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-neutral-200 rounded-xl shadow-lg z-30 divide-y divide-neutral-100">
                  {matchingJobs.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-neutral-500 text-center">
                      Job card not found
                    </div>
                  ) : (
                    matchingJobs.map((j) => (
                      <button
                        key={j.id}
                        type="button"
                        onClick={() => {
                          setIsNotFoundQuery(false);
                          setSearchQuery(`${formatJobNo(j.job_no)}${j.sku ? ` — ${j.sku}` : ''}`);
                          setIsDropdownOpen(false);
                          if (onSelectJob) onSelectJob(j);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs hover:bg-amber-50/70 flex items-center justify-between gap-2 cursor-pointer ${
                          activeJob?.id === j.id ? 'bg-amber-50/80 text-amber-900 font-semibold' : 'text-neutral-800'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono">{formatJobNo(j.job_no)}</span> • {j.sku} ({getClientDisplay(j)})
                        </span>
                        <span className="text-[10px] text-neutral-400 font-mono shrink-0">{j.order_no || 'Stock'}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

          <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
            {onBackToRegisters && (
              <button
                type="button"
                onClick={onBackToRegisters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-neutral-100 text-neutral-800 border border-neutral-200 rounded-lg hover:bg-neutral-200 font-medium cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Registers
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                loadJobDetails();
                if (onRefresh) onRefresh();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={onJumpToProcessDef}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" /> Process Def
            </button>
            {activeJob && (
              <>
                {canOpenJobDef && onOpenInJobDef && (
                  <button
                    type="button"
                    onClick={() => onOpenInJobDef(activeJob)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white text-neutral-800 border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Job Def
                  </button>
                )}
                {canRepair && eligibleRepairItem && onTriggerRepair && (
                  <button
                    type="button"
                    onClick={() => onTriggerRepair(activeJob, eligibleRepairItem)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-rose-800 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer"
                  >
                    Repair from Stock
                  </button>
                )}
                <Link
                  to={`/inventory?jobCard=${encodeURIComponent(jobCard?.job_card_no || activeJob.job_no)}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg hover:bg-amber-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Manage Stock in Inventory
                </Link>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Job Card
                </button>
                <button
                  type="button"
                  onClick={exportMatrixCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-neutral-900 text-white rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </>
            )}
            {primarySkuPhoto ? (
              <button
                type="button"
                onClick={() => setZoomImage(resolveMediaUrl(primarySkuPhoto.rawUrl))}
                className="relative w-14 h-14 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-50 shrink-0 group cursor-pointer ml-1"
                title="Click to inspect SKU image"
              >
                <img
                  src={resolveMediaUrl(primarySkuPhoto.rawUrl)}
                  alt={primarySkuPhoto.label}
                  className="w-full h-full object-contain p-0.5"
                />
                <span className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
                  <ZoomIn className="w-3.5 h-3.5" />
                </span>
              </button>
            ) : (
              <div className="w-14 h-14 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400 shrink-0 ml-1">
                <Gem className="w-5 h-5" />
              </div>
            )}
          </div>
        </div>

        {activeJob && (
          <div className="space-y-2 pt-2 border-t border-neutral-100">
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Order: <strong>{activeJob.order_no || '—'}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Ord Date: <strong className="font-mono">{formatDateIso(activeJob.ord_date) || '—'}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Due Date: <strong className="font-mono">{formatDateIso(activeJob.del_date) || '—'}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Client: <strong>{getClientDisplay(activeJob)}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Metal: <strong>{activeJob.metal || '—'}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Color: <strong>{activeJob.color || '—'}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Size: <strong>{activeJob.size || '—'}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Ord Pcs: <strong>{activeJob.ord_pcs}</strong></span>
              <span className="px-2 py-0.5 bg-neutral-100 rounded-md">Job Pcs: <strong>{activeJob.job_pcs}</strong></span>
              {Boolean(activeJob.repair_flag || activeJob.is_repair) && (
                <span className="px-2 py-0.5 rounded-md bg-violet-100 text-violet-900 border border-violet-200 font-semibold">
                  REPAIR #{Math.max(1, Number(activeJob.repair_cycle || 1))}
                </span>
              )}
              {(() => {
                const targetIso = deriveTargetReadyDate(activeJob);
                const tState = getStageDueStatus(targetIso, String(activeJob.status || '').toUpperCase() === 'COMPLETED');
                if (!tState.dueDate) return null;
                return (
                  <span
                    className={`px-2 py-0.5 rounded-md font-mono border ${
                      tState.isOverdue
                        ? 'bg-rose-50 text-rose-800 border-rose-300 font-semibold'
                        : tState.isDueToday
                          ? 'bg-amber-50 text-amber-900 border-amber-300 font-semibold'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    Target Ready: <strong>{tState.dueDate}</strong>{tState.isOverdue ? ' (OVERDUE)' : ''}
                  </span>
                );
              })()}
              {activeJob.remarks && (
                <span className="px-2 py-0.5 bg-amber-50 text-amber-800 rounded-md">Note: {activeJob.remarks}</span>
              )}
            </div>

            <AuditBadge variant="inline" record={activeJob} />
          </div>
        )}
      </div>

      {!activeJob ? (
        <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center space-y-1">
          <p className="text-sm font-medium text-neutral-800">Job card not found</p>
          <p className="text-xs text-neutral-400">
            {jobs.length === 0 ? 'No data — assign a job card from Job Definition first.' : 'Try searching by job number, SKU, order, or client name.'}
          </p>
        </div>
      ) : (
        <>

      {/* 2. Side-by-Side Process Matrix Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <div className="w-full" style={{ minWidth: MATRIX_MIN_WIDTH }}>
            <table className="w-full table-fixed text-left border-collapse text-[11px] whitespace-nowrap">
            <colgroup>
              {MATRIX_COL_WIDTHS.map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr className="bg-neutral-100 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-600">
                <th colSpan={5} className="py-1.5 px-2 border-r border-neutral-200">Stage</th>
                <th colSpan={6} className="py-1.5 px-2 border-r border-neutral-200 bg-amber-50/50 text-amber-900">Issue</th>
                <th colSpan={10} className="py-1.5 px-2 bg-emerald-50/40 text-emerald-900">Receipt / Variance</th>
              </tr>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold text-neutral-500 uppercase">
                <th className="py-1.5 px-2">P.SNo</th>
                <th className="py-1.5 px-2">JobNo</th>
                <th className="py-1.5 px-2">Process</th>
                <th className="py-1.5 px-2">P-Date (Due)</th>
                <th className="py-1.5 px-2 border-r border-neutral-200">Worker</th>
                <th className="py-1.5 px-2">Date</th>
                <th className="py-1.5 px-2">Time</th>
                <th className="py-1.5 px-2 text-right">Pcs</th>
                <th className="py-1.5 px-2 text-right">Gross Wt</th>
                <th className="py-1.5 px-2 text-right">Net Wt</th>
                <th className="py-1.5 px-2 text-right border-r border-neutral-200">Stone Ct</th>
                <th className="py-1.5 px-2">Date</th>
                <th className="py-1.5 px-2 text-right">Pcs</th>
                <th className="py-1.5 px-2 text-right">Gross Wt</th>
                <th className="py-1.5 px-2 text-right">Scrap</th>
                <th className="py-1.5 px-2 text-right">Dust</th>
                <th className="py-1.5 px-2 text-right">Loss Wt</th>
                <th className="py-1.5 px-2 text-right">Loss %</th>
                <th className="py-1.5 px-2 text-right">Allow %</th>
                <th className="py-1.5 px-2 text-right">Rate</th>
                <th className="py-1.5 px-2 text-right">Labour</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {matrixRows.length === 0 ? (
                <tr>
                  <td colSpan={21} className="py-10 text-center text-neutral-400">
                    No data
                  </td>
                </tr>
              ) : (
                matrixRows.map((r) => {
                  const hasIssued = r.issDate !== '—' || r.issPcs > 0 || r.issGross > 0 || r.issNet > 0 || r.issStone > 0;
                  const hasReceived = r.retDate !== '—' || r.retPcs > 0 || r.retGross > 0 || r.scrap > 0 || r.dust > 0 || r.labourAmt > 0;
                  const isPendingStage = !hasIssued && !hasReceived;
                  const workerDisplay = hasIssued || hasReceived ? (r.worker === '—' ? '' : r.worker) : '';
                  return (
                    <tr
                      key={r.sno}
                      className={
                        hasReceived && r.lossExceeded
                          ? 'bg-red-50/55'
                          : isPendingStage
                            ? 'hover:bg-neutral-50/60 text-neutral-600'
                            : r.isOverdue
                              ? 'bg-rose-50/30 hover:bg-rose-50/50'
                              : 'hover:bg-neutral-50/70'
                      }
                    >
                      <td className="py-1.5 px-2 font-mono text-neutral-500">{r.sno}</td>
                      <td className="py-1.5 px-2 font-mono font-medium text-neutral-800">{formatJobNo(activeJob.job_no)}</td>
                      <td className="py-1.5 px-2 truncate">
                        <div className={`font-mono font-semibold ${isPendingStage ? 'text-neutral-700' : 'text-amber-800'}`}>
                          {r.code}
                        </div>
                        {r.stageRemark && (
                          <div className="text-[10px] text-neutral-500 truncate" title={r.stageRemark}>
                            {r.stageRemark}
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 px-2 font-mono text-[10px]">
                        {r.stageDueDate ? (
                          <span
                            className={
                              r.isOverdue
                                ? isPendingStage
                                  ? 'text-rose-700 font-medium'
                                  : 'text-rose-700 font-semibold'
                                : r.isDueToday
                                  ? 'text-amber-800 font-semibold'
                                  : 'text-neutral-600'
                            }
                            title={r.stageDueLabel || r.stageDueDate}
                          >
                            {r.stageDueDate}
                          </span>
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="py-1.5 px-2 border-r border-neutral-200 truncate" title={workerDisplay}>{workerDisplay}</td>
                      <td className="py-1.5 px-2 font-mono">{hasIssued ? r.issDate : ''}</td>
                      <td className="py-1.5 px-2 font-mono">{hasIssued ? r.issTime : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasIssued ? r.issPcs : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasIssued ? r.issGross.toFixed(3) : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasIssued ? r.issNet.toFixed(3) : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono border-r border-neutral-200">{hasIssued ? r.issStone.toFixed(3) : ''}</td>
                      <td className="py-1.5 px-2 font-mono">{hasReceived ? r.retDate : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasReceived ? r.retPcs : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasReceived ? r.retGross.toFixed(3) : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasReceived ? r.scrap.toFixed(3) : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasReceived ? r.dust.toFixed(3) : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasReceived ? r.lossWt.toFixed(3) : ''}</td>
                      <td className={`py-1.5 px-2 text-right font-mono font-semibold ${hasReceived && r.lossExceeded ? 'text-red-700' : ''}`}>
                        {hasReceived ? (
                          <>
                            {r.lossExceeded && <AlertTriangle className="w-3 h-3 inline mr-0.5" />}
                            {r.lossPct}%
                          </>
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-neutral-500">{hasReceived ? `${r.allowLossPct}%` : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{hasReceived ? r.labourRate : ''}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold">{hasReceived ? `${currency}${r.labourAmt.toLocaleString()}` : ''}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Compact Bottom Summary Bar Aligned with Numeric Columns */}
          <div className="border-t-2 border-neutral-200 bg-neutral-100/90">
            <table className="w-full table-fixed text-left border-collapse text-[11px] whitespace-nowrap">
              <colgroup>
                {MATRIX_COL_WIDTHS.map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
              <tbody>
                <tr className="font-semibold text-neutral-900">
                  <td colSpan={8} className="py-1.5 px-2 text-right text-[10px] uppercase tracking-wider text-neutral-500">
                    Totals
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono">{totals.issGross.toFixed(3)}</td>
                  <td colSpan={4}></td>
                  <td className="py-1.5 px-2 text-right font-mono">{totals.retGross.toFixed(3)}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{totals.scrap.toFixed(3)}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{totals.dust.toFixed(3)}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{totals.lossWt.toFixed(3)}</td>
                  <td colSpan={3}></td>
                  <td className="py-1.5 px-2 text-right font-mono">{currency}{totals.labourAmt.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>
          </div>
        </div>
      </div>

      {/* 3. Bottom Split Ledger (Required BOM vs Issued vs Returned vs Balance) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 text-xs font-semibold text-neutral-800 flex items-center justify-between">
            <span>Stone Details (Required vs Issued vs Balance)</span>
            <span className="font-mono text-[11px] text-neutral-500">
              {materialBreakdown.stones.rows.length} lots
            </span>
          </div>
          {materialBreakdown.stones.rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-400">No record</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-[10px] font-semibold text-neutral-500 uppercase">
                    <th className="py-2 px-3">Stone</th>
                    <th className="py-2 px-3 text-right">Req Pcs / Ct</th>
                    <th className="py-2 px-3 text-right">Iss Pcs / Ct</th>
                    <th className="py-2 px-3 text-right">Rtn Pcs / Ct</th>
                    <th className="py-2 px-3 text-right">Bal Ct</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {materialBreakdown.stones.rows.map((s) => (
                    <tr key={s.key}>
                      <td className="py-2 px-3">
                        <div className="font-medium text-neutral-900">{s.name}</div>
                        <div className="font-mono text-[10px] text-neutral-400">{s.code} {s.size !== '—' ? `• ${s.size}` : ''}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{s.req_pcs} / {s.req_cts.toFixed(3)}</td>
                      <td className="py-2 px-3 text-right font-mono text-sky-800">{s.iss_pcs} / {s.iss_cts.toFixed(3)}</td>
                      <td className="py-2 px-3 text-right font-mono">{s.ret_pcs} / {s.ret_cts.toFixed(3)}</td>
                      <td className={`py-2 px-3 text-right font-mono font-semibold ${s.bal_cts > 0 ? 'text-rose-700' : s.bal_cts < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {s.bal_cts.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-neutral-100 border-t border-neutral-200 font-mono text-xs font-semibold text-neutral-900">
                    <td className="py-2 px-3 font-sans">Totals</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.stones.totals.req_pcs} / {materialBreakdown.stones.totals.req_cts.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.stones.totals.iss_pcs} / {materialBreakdown.stones.totals.iss_cts.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.stones.totals.ret_pcs} / {materialBreakdown.stones.totals.ret_cts.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.stones.totals.bal_cts.toFixed(3)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-2 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-800">Components &amp; Metal (Required vs Issued vs Balance)</span>
            <div className="inline-flex bg-white border border-neutral-200 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setLedgerTab('ALL')}
                className={`px-2 py-0.5 rounded cursor-pointer ${ledgerTab === 'ALL' ? 'bg-amber-700 text-white' : 'text-neutral-600'}`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setLedgerTab('COMPONENT')}
                className={`px-2 py-0.5 rounded cursor-pointer ${ledgerTab === 'COMPONENT' ? 'bg-amber-700 text-white' : 'text-neutral-600'}`}
              >
                Components
              </button>
              <button
                type="button"
                onClick={() => setLedgerTab('METAL')}
                className={`px-2 py-0.5 rounded cursor-pointer ${ledgerTab === 'METAL' ? 'bg-amber-700 text-white' : 'text-neutral-600'}`}
              >
                Ext. Metal
              </button>
            </div>
          </div>
          {filteredComponents.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-400">No record</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-[10px] font-semibold text-neutral-500 uppercase">
                    <th className="py-2 px-3">Item</th>
                    <th className="py-2 px-3 text-right">Req Pcs / g</th>
                    <th className="py-2 px-3 text-right">Iss Wt</th>
                    <th className="py-2 px-3 text-right">Rtn Wt</th>
                    <th className="py-2 px-3 text-right">Bal Wt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredComponents.map((c) => (
                    <tr key={c.key}>
                      <td className="py-2 px-3">
                        <div className="font-medium text-neutral-900">{c.name}</div>
                        <div className="font-mono text-[10px] text-neutral-400">{c.code}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{c.req_pcs} / {c.req_wt.toFixed(3)}g</td>
                      <td className="py-2 px-3 text-right font-mono text-sky-800">{c.iss_wt.toFixed(3)}g</td>
                      <td className="py-2 px-3 text-right font-mono">{c.ret_wt.toFixed(3)}g</td>
                      <td className={`py-2 px-3 text-right font-mono font-semibold ${c.bal_wt > 0 ? 'text-rose-700' : c.bal_wt < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {c.bal_wt.toFixed(3)}g
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-neutral-100 border-t border-neutral-200 font-mono text-xs font-semibold text-neutral-900">
                    <td className="py-2 px-3 font-sans">Totals</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.components.totals.req_pcs} / {materialBreakdown.components.totals.req_wt.toFixed(3)}g</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.components.totals.iss_wt.toFixed(3)}g</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.components.totals.ret_wt.toFixed(3)}g</td>
                    <td className="py-2 px-3 text-right">{materialBreakdown.components.totals.bal_wt.toFixed(3)}g</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
        </>
      )}
      {zoomImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomImage(null)}
        >
          <button
            type="button"
            onClick={() => setZoomImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/90 text-neutral-900 hover:bg-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomImage}
            alt="SKU Zoom Preview"
            className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain bg-white"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
