import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Check,
  Download,
  ExternalLink,
  Gem,
  Image as ImageIcon,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import { printDocument } from '../../utils/printDocument.js';
import {
  deriveTargetReadyDate,
  getStageDueStatus,
  getTodayLocalIso,
} from '../../utils/productionScheduleUtils.js';
import { extractSkuImageList } from '../../utils/productionJobStatusUtils.js';
import {
  computeStageVoucherTotals,
  filterPendingJobsForProcess,
  normalizeStageVoucherRow,
} from '../../utils/productionStageVoucherUtils.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';

const buildEmptyVoucher = ({
  voucherType = 'ISSUE',
  nextVrNo = '1',
  processCode = '',
  workerName = '',
  workerAccountId = '',
  locationVault = 'MAIN_VAULT',
} = {}) => ({
  id: null,
  vr_no: String(nextVrNo || '1'),
  voucher_type: voucherType,
  vr_date: getTodayLocalIso(),
  process_code: processCode,
  worker_account_id: workerAccountId,
  worker_name: workerName,
  location_vault: locationVault,
  remarks: '',
  rows: [],
});

export const JewelleryProductionPanel = ({
  activeShop = null,
  boms = [],
  fallbackProcesses = [],
  fallbackWorkers = [],
  initialSelectedJob = null,
  canRevealNames = false,
  canCreate = false,
  canUpdate = false,
  canUpdateJob = false,
  canDelete = false,
  canPrint = false,
  refreshTrigger = 0,
  onVoucherChanged,
  onOpenJobStatus,
  onEditDueDates,
}) => {
  const currency = activeShop?.currency_symbol || '₹';

  const [bootstrap, setBootstrap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [voucher, setVoucher] = useState(() => buildEmptyVoucher());
  const [selectedRowIdx, setSelectedRowIdx] = useState(0);
  const [subTab, setSubTab] = useState('METAL'); // 'METAL' | 'STONE' | 'COMPONENT'

  // Pending Job Picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMatchMode, setPickerMatchMode] = useState('DEFINED_STAGE');
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedPickerIds, setSelectedPickerIds] = useState([]);

  // History filter & SKU image preview lightbox
  const [historySearch, setHistorySearch] = useState('');
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [zoomImage, setZoomImage] = useState(null);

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
    return row.client_code || 'Stock';
  };

  const loadBootstrap = async ({ openVoucherId = null, resetToDraft = false, voucherTypeOverride = null } = {}) => {
    setLoading(true);
    try {
      const res = await apiRequest('/production/stage-vouchers/bootstrap');
      if (res?.success) {
        setBootstrap(res);
        const firstProc = (res.processes || []).find((p) => p.is_active !== false)?.code || res.processes?.[0]?.code || '';
        const firstLoc = res.locations?.[0]?.code || 'MAIN_VAULT';
        const nextType = voucherTypeOverride || voucher.voucher_type || 'ISSUE';
        const nextNo = res.next_vr_numbers?.[nextType]?.vr_no || '1';

        if (openVoucherId) {
          const matchedV = (res.vouchers || []).find((v) => v.id === openVoucherId);
          if (matchedV) {
            setVoucher({
              ...matchedV,
              rows: Array.isArray(matchedV.rows) ? matchedV.rows : [],
            });
            setSelectedRowIdx(0);
            setActivePhotoIdx(0);
            return res;
          }
        }

        if (resetToDraft || !voucher.id) {
          setVoucher((prev) => {
            const availLocs = res.locations || [];
            const matchedLoc = availLocs.find(
              (l) =>
                l.code === prev.location_vault ||
                l.id === prev.location_vault ||
                String(l.label || '').toLowerCase() === String(prev.location_vault || '').toLowerCase()
            );
            const canonicalLoc = matchedLoc?.code || firstLoc;
            return {
              ...buildEmptyVoucher({
                voucherType: nextType,
                nextVrNo: nextNo,
                processCode: prev.process_code || firstProc,
                workerName: prev.worker_name || '',
                workerAccountId: prev.worker_account_id || '',
                locationVault: canonicalLoc,
              }),
              rows: resetToDraft ? [] : prev.rows,
            };
          });
          if (resetToDraft) {
            setSelectedRowIdx(0);
            setActivePhotoIdx(0);
          }
        }
      }
      return res;
    } catch (err) {
      notify(err.message || 'Failed to load Jewellery Production workspace.', 'error');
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
      loadBootstrap({ openVoucherId: voucher.id || null });
    }
  }, [refreshTrigger]);

  // Pre-fill process from initialSelectedJob when jumping from PMS Dashboard / Orders
  useEffect(() => {
    if (!initialSelectedJob || !bootstrap || voucher.id || voucher.rows.length > 0) return;
    const job = (bootstrap.jobs || []).find(
      (j) =>
        j.id === initialSelectedJob.id ||
        (initialSelectedJob.job_no && String(j.job_no) === String(initialSelectedJob.job_no))
    );
    if (!job) return;
    const curProc = job.current_process_code || job.process_sequence?.[0] || voucher.process_code;
    setVoucher((prev) => ({
      ...prev,
      process_code: curProc || prev.process_code,
    }));
  }, [initialSelectedJob?.id, bootstrap]);

  const processes = useMemo(() => {
    const list = (bootstrap?.processes?.length ? bootstrap.processes : fallbackProcesses) || [];
    return list.filter((p) => p.is_active !== false);
  }, [bootstrap?.processes, fallbackProcesses]);

  const workers = useMemo(() => {
    const base = (bootstrap?.workers?.length ? bootstrap.workers : fallbackWorkers) || [];
    const pCode = String(voucher.process_code || '').trim().toUpperCase();
    return [...base]
      .map((w) => {
        const matchedCard = Array.isArray(w.rate_cards)
          ? w.rate_cards.find((rc) => String(rc.process_code || '').toUpperCase() === pCode)
          : null;
        return { ...w, matchedCard };
      })
      .sort((a, b) => {
        const am = a.matchedCard ? 1 : 0;
        const bm = b.matchedCard ? 1 : 0;
        if (am !== bm) return bm - am;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  }, [bootstrap?.workers, fallbackWorkers, voucher.process_code]);

  const locations = bootstrap?.locations || [{ code: 'MAIN_VAULT', label: 'Main Vault' }];
  const inventoryMaterials = bootstrap?.inventory_materials || [];
  const allJobs = bootstrap?.jobs || [];
  const savedVouchers = bootstrap?.vouchers || [];
  const nextVrNumbers = bootstrap?.next_vr_numbers || { ISSUE: { vr_no: '1' }, RETURN: { vr_no: '1' } };

  const activeProcessMeta = useMemo(
    () => processes.find((p) => String(p.code).toUpperCase() === String(voucher.process_code).toUpperCase()) || null,
    [processes, voucher.process_code]
  );
  const defaultAllowLossPct = Number(activeProcessMeta?.allowed_loss_pct ?? activeProcessMeta?.default_loss_pct ?? 0);

  const normalizedRows = useMemo(
    () =>
      (voucher.rows || []).map((r) =>
        normalizeStageVoucherRow(r, voucher.voucher_type, defaultAllowLossPct)
      ),
    [voucher.rows, voucher.voucher_type, defaultAllowLossPct]
  );

  const totals = useMemo(
    () => computeStageVoucherTotals(normalizedRows, voucher.voucher_type, defaultAllowLossPct),
    [normalizedRows, voucher.voucher_type, defaultAllowLossPct]
  );

  const selectedRow = normalizedRows[selectedRowIdx] || normalizedRows[0] || null;
  const selectedJobRecord = useMemo(
    () => allJobs.find((j) => selectedRow && j.id === selectedRow.job_id) || null,
    [allJobs, selectedRow]
  );

  const selectedRowImages = useMemo(
    () => (selectedJobRecord || selectedRow ? extractSkuImageList(selectedJobRecord || selectedRow, boms) : []),
    [selectedJobRecord, selectedRow, boms]
  );
  const activePhoto = selectedRowImages[activePhotoIdx] || selectedRowImages[0] || null;

  const metalItems = useMemo(
    () => inventoryMaterials.filter((i) => i.category === 'Metals & Components'),
    [inventoryMaterials]
  );
  const stoneItems = useMemo(
    () => inventoryMaterials.filter((i) => i.category === 'Stones'),
    [inventoryMaterials]
  );

  const pendingPickerJobs = useMemo(
    () =>
      filterPendingJobsForProcess(allJobs, {
        processCode: voucher.process_code,
        voucherType: voucher.voucher_type,
        matchMode: pickerMatchMode,
        search: pickerSearch,
        canShowNames: canRevealNames,
        alreadyAddedJobIds: (voucher.rows || []).map((r) => r.job_id),
      }),
    [allJobs, voucher.process_code, voucher.voucher_type, voucher.rows, pickerMatchMode, pickerSearch, canRevealNames]
  );

  const handleSwitchVoucherType = (nextType) => {
    const clean = nextType === 'RETURN' ? 'RETURN' : 'ISSUE';
    const nextNo = nextVrNumbers?.[clean]?.vr_no || '1';
    setVoucher((prev) => ({
      ...buildEmptyVoucher({
        voucherType: clean,
        nextVrNo: nextNo,
        processCode: prev.process_code || processes[0]?.code || '',
        workerAccountId: prev.worker_account_id || '',
        workerName: prev.worker_name || '',
        locationVault: prev.location_vault || locations[0]?.code || 'MAIN_VAULT',
      }),
    }));
    setSelectedRowIdx(0);
    setActivePhotoIdx(0);
    setFeedback(null);
  };

  const handleOpenSavedVoucher = (v) => {
    if (!v) return;
    setVoucher({
      ...v,
      rows: Array.isArray(v.rows) ? v.rows : [],
    });
    setSelectedRowIdx(0);
    setActivePhotoIdx(0);
    setFeedback(null);
  };

  const handleNewDraft = () => {
    const nextNo = nextVrNumbers?.[voucher.voucher_type]?.vr_no || '1';
    setVoucher((prev) =>
      buildEmptyVoucher({
        voucherType: prev.voucher_type,
        nextVrNo: nextNo,
        processCode: prev.process_code || processes[0]?.code || '',
        workerAccountId: prev.worker_account_id || '',
        workerName: prev.worker_name || '',
        locationVault: prev.location_vault || locations[0]?.code || 'MAIN_VAULT',
      })
    );
    setSelectedRowIdx(0);
    setActivePhotoIdx(0);
    setFeedback(null);
  };

  const handleAddJobsFromPicker = () => {
    const chosen = allJobs.filter((j) => selectedPickerIds.includes(j.id));
    if (chosen.length === 0) {
      setPickerOpen(false);
      return;
    }
    const pCode = String(voucher.process_code || '').toUpperCase();
    const isReturn = voucher.voucher_type === 'RETURN';

    const newRows = chosen.map((j) => {
      const stageBal = j.stage_balances?.[pCode] || {};
      const stageSched = Array.isArray(j.stage_schedule)
        ? j.stage_schedule.find((s) => String(s.process_code).toUpperCase() === pCode)
        : null;
      const pDate = stageSched?.p_date || j.process_due_dates?.[pCode] || j.target_ready_date || '';
      const pcs = Math.max(1, Number(j.job_pcs || j.ord_pcs || 1));
      const bomGross = Number(j.bom_gross_wt || j.gross_wt || 0) * pcs;
      const bomNet = Number(j.bom_net_wt || j.net_wt || 0) * pcs;
      const openIssued = Number(stageBal.open_wt || stageBal.issued_wt || 0);

      return {
        job_id: j.id,
        job_no: String(j.job_no),
        order_no: j.order_no || '',
        sku: j.sku || '',
        item_name: j.item_name || '',
        client_code: j.client_code || null,
        client_name: j.client_name || null,
        pcs,
        issued_base_wt: isReturn ? openIssued : 0,
        gross_wt: isReturn ? openIssued || bomGross : bomGross,
        net_wt: isReturn ? openIssued || bomNet : bomNet,
        scrap_wt: 0,
        dust_wt: 0,
        allow_loss_pct: Number(defaultAllowLossPct || j.default_wastage_pct || 0),
        labour_rate: Number(activeProcessMeta?.default_labour_rate || 0),
        labour_amt: isReturn ? Number(activeProcessMeta?.default_labour_rate || 0) * pcs : 0,
        p_date: pDate ? String(pDate).slice(0, 10) : '',
        mark_stage_completed: false,
        remarks: stageSched?.process_remark || j.remarks || '',
        metals: [],
        stones: [],
        components: [],
      };
    });

    setVoucher((prev) => ({
      ...prev,
      rows: [...prev.rows, ...newRows],
    }));
    setSelectedRowIdx(voucher.rows.length);
    setActivePhotoIdx(0);
    setSelectedPickerIds([]);
    setPickerSearch('');
    setPickerOpen(false);
  };

  const updateJobRowAt = (idx, patch) => {
    setVoucher((prev) => ({
      ...prev,
      rows: prev.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    }));
  };

  const removeJobRowAt = (idx) => {
    setVoucher((prev) => {
      const nextRows = prev.rows.filter((_, i) => i !== idx);
      return { ...prev, rows: nextRows };
    });
    setSelectedRowIdx((cur) => Math.max(0, Math.min(cur, voucher.rows.length - 2)));
  };

  // Sub-grid material helpers for the currently selected job row
  const getSubArrayKey = () =>
    subTab === 'STONE' ? 'stones' : subTab === 'COMPONENT' ? 'components' : 'metals';

  const handleAddSubMaterialRow = () => {
    if (!selectedRow) return;
    const key = getSubArrayKey();
    const list = Array.isArray(voucher.rows[selectedRowIdx]?.[key]) ? voucher.rows[selectedRowIdx][key] : [];
    const defaultItem =
      subTab === 'STONE' ? stoneItems[0] || null : metalItems[0] || null;

    const newLine =
      subTab === 'STONE'
        ? {
            inventory_item_id: defaultItem?.id || '',
            item_name: defaultItem?.name || 'Stone Lot',
            pcs: 1,
            stone_wt_ct: 0,
            gross_wt: 0,
            return_to_inventory: false,
          }
        : {
            inventory_item_id: defaultItem?.id || '',
            item_name: defaultItem?.name || (subTab === 'COMPONENT' ? 'Component' : 'Gold Alloy'),
            pcs: subTab === 'COMPONENT' ? 1 : 0,
            gross_wt: 0,
            net_wt: 0,
            scrap_wt: 0,
            dust_wt: 0,
            return_to_inventory: false,
          };

    updateJobRowAt(selectedRowIdx, { [key]: [...list, newLine] });
  };

  const handleUpdateSubMaterialRow = (matIdx, patch) => {
    if (!selectedRow) return;
    const key = getSubArrayKey();
    const list = Array.isArray(voucher.rows[selectedRowIdx]?.[key]) ? voucher.rows[selectedRowIdx][key] : [];
    const updatedList = list.map((m, idx) => (idx === matIdx ? { ...m, ...patch } : m));
    updateJobRowAt(selectedRowIdx, { [key]: updatedList });
  };

  const handleRemoveSubMaterialRow = (matIdx) => {
    if (!selectedRow) return;
    const key = getSubArrayKey();
    const list = Array.isArray(voucher.rows[selectedRowIdx]?.[key]) ? voucher.rows[selectedRowIdx][key] : [];
    updateJobRowAt(selectedRowIdx, { [key]: list.filter((_, idx) => idx !== matIdx) });
  };

  const handlePullBomIntoRow = () => {
    if (!selectedJobRecord) return;
    const mult = Math.max(1, Number(selectedRow?.pcs || selectedJobRecord.job_pcs || 1));

    const stoneLines = (selectedJobRecord.stone_bom || []).map((sb) => {
      const matchedInv = stoneItems.find(
        (i) => i.sku && sb.stone_sku && String(i.sku).toLowerCase() === String(sb.stone_sku).toLowerCase()
      );
      const cts = Number((Number(sb.wt_cts ?? sb.carat_wt ?? 0) * mult).toFixed(3));
      return {
        inventory_item_id: matchedInv?.id || '',
        item_name: matchedInv?.name || sb.stone_name || sb.type || 'BOM Stone',
        pcs: Math.max(1, Math.round(Number(sb.pcs || 1) * mult)),
        stone_wt_ct: cts,
        gross_wt: Number((cts * 0.2).toFixed(3)),
        return_to_inventory: false,
      };
    });

    const compLines = (selectedJobRecord.component_bom || []).map((cb) => {
      const matchedInv = metalItems.find(
        (i) => i.sku && cb.comp_sku && String(i.sku).toLowerCase() === String(cb.comp_sku).toLowerCase()
      );
      const wt = Number((Number(cb.wt_gms ?? cb.weight_g ?? 0) * mult).toFixed(3));
      return {
        inventory_item_id: matchedInv?.id || '',
        item_name: matchedInv?.name || cb.component_name || cb.item_name || 'BOM Component',
        pcs: Math.max(1, Math.round(Number(cb.pcs || 1) * mult)),
        gross_wt: wt,
        net_wt: wt,
        return_to_inventory: false,
      };
    });

    updateJobRowAt(selectedRowIdx, {
      stones: stoneLines,
      components: compLines,
    });
    notify(`Pulled ${stoneLines.length} stone(s) & ${compLines.length} component(s) from SKU BOM.`);
  };

  const handleSaveVoucher = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const endpoint = voucher.id
        ? `/production/stage-vouchers/${voucher.id}`
        : '/production/stage-vouchers';
      const method = voucher.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({
          ...voucher,
          rows: normalizedRows,
        }),
      });
      if (res?.success) {
        notify(res.message || 'Stage voucher saved atomically.');
        await Promise.all([
          loadBootstrap({ resetToDraft: true, voucherTypeOverride: voucher.voucher_type }),
          onVoucherChanged?.(),
        ]);
      } else {
        notify(res?.message || 'Failed to save stage voucher.', 'error');
      }
    } catch (err) {
      notify(err.message || 'Failed to save stage voucher.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVoucher = async () => {
    if (!voucher.id || !canDelete) return;
    if (!window.confirm(`Delete ${voucher.voucher_type} Voucher #${voucher.vr_no} and reverse ledger entries?`)) {
      return;
    }
    setDeleting(true);
    try {
      const res = await apiRequest(`/production/stage-vouchers/${voucher.id}`, {
        method: 'DELETE',
      });
      if (res?.success) {
        notify(res.message || 'Stage voucher deleted.');
        await Promise.all([
          loadBootstrap({ resetToDraft: true, voucherTypeOverride: voucher.voucher_type }),
          onVoucherChanged?.(),
        ]);
      }
    } catch (err) {
      notify(err.message || 'Failed to delete stage voucher.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handlePrintVoucher = () => {
    if (!canPrint || normalizedRows.length === 0) return;
    const isReturn = voucher.voucher_type === 'RETURN';
    printDocument({
      shop: activeShop || {},
      docType: isReturn ? 'STAGE RETURN VOUCHER' : 'STAGE ISSUE VOUCHER',
      title: `${isReturn ? 'Stage Return' : 'Stage Issue'} #${voucher.vr_no}`,
      docNumber: `#${voucher.vr_no}`,
      date: voucher.vr_date || new Date().toLocaleDateString('en-IN'),
      party: { name: voucher.worker_name || 'Workshop Karigar' },
      metaLines: [
        { label: 'Process', value: `${voucher.process_code}${activeProcessMeta?.name ? ` — ${activeProcessMeta.name}` : ''}` },
        { label: 'Location', value: voucher.location_vault || 'MAIN_VAULT' },
        { label: 'Allow Loss %', value: `${defaultAllowLossPct}%` },
        ...(voucher.remarks ? [{ label: 'Remarks', value: voucher.remarks }] : []),
      ],
      columns: [
        { key: 'sno', label: '#' },
        { key: 'job_no', label: 'Job #' },
        { key: 'order_no', label: 'Order #' },
        { key: 'sku', label: 'SKU' },
        { key: 'client', label: 'Client' },
        { key: 'pcs', label: 'Pcs', align: 'right' },
        { key: 'gross_wt', label: 'Gross (g)', align: 'right' },
        { key: 'net_wt', label: 'Net (g)', align: 'right' },
        ...(isReturn
          ? [
              { key: 'loss_wt', label: 'Loss (g)', align: 'right' },
              { key: 'labour_amt', label: 'Labour', align: 'right' },
            ]
          : []),
        { key: 'p_date', label: 'P-Date' },
      ],
      rows: normalizedRows.map((r, i) => ({
        sno: String(i + 1),
        job_no: formatJobNo(r.job_no),
        order_no: r.order_no || '—',
        sku: r.sku || '—',
        client: getClientDisplay(r),
        pcs: String(r.pcs),
        gross_wt: Number(r.gross_wt || 0).toFixed(3),
        net_wt: Number(r.net_wt || 0).toFixed(3),
        ...(isReturn
          ? {
              loss_wt: `${Number(r.loss_wt || 0).toFixed(3)} (${r.loss_pct}%)`,
              labour_amt: `${currency}${Number(r.labour_amt || 0).toFixed(2)}`,
            }
          : {}),
        p_date: r.p_date || '—',
      })),
      summary: [
        { label: 'Total Jobs / Pcs', value: `${totals.totalJobs} / ${totals.totalPcs}` },
        { label: 'Total Gross / Net Wt', value: `${totals.totalGrossWt.toFixed(3)}g / ${totals.totalNetWt.toFixed(3)}g` },
        ...(isReturn
          ? [
              { label: 'Total Loss Wt', value: `${totals.totalLossWt.toFixed(3)} g` },
              { label: 'Total Labour', value: `${currency}${totals.totalLabourAmt.toFixed(2)}`, bold: true },
            ]
          : []),
      ],
      audit: voucher.id ? voucher : null,
    });
  };

  const handleExportCsv = () => {
    const csvRows = [
      [
        'Voucher Type',
        'Vr No',
        'Vr Date',
        'Process',
        'Worker / Karigar',
        'Location',
        'Job No',
        'Order No',
        'SKU',
        'Client',
        'Pcs',
        'Gross Wt',
        'Net Wt',
        'Scrap Wt',
        'Dust Wt',
        'Loss Wt',
        'Loss %',
        'Allow %',
        'Labour Amt',
        'P-Date',
        'Remarks',
        ...AUDIT_CSV_HEADERS,
      ],
      ...normalizedRows.map((r) => [
        voucher.voucher_type,
        voucher.vr_no,
        voucher.vr_date,
        voucher.process_code,
        voucher.worker_name,
        voucher.location_vault,
        formatJobNo(r.job_no),
        r.order_no || '',
        r.sku || '',
        getClientDisplay(r),
        r.pcs,
        Number(r.gross_wt || 0).toFixed(3),
        Number(r.net_wt || 0).toFixed(3),
        Number(r.scrap_wt || 0).toFixed(3),
        Number(r.dust_wt || 0).toFixed(3),
        Number(r.loss_wt || 0).toFixed(3),
        `${Number(r.loss_pct || 0).toFixed(2)}%`,
        `${Number(r.allow_loss_pct || 0).toFixed(2)}%`,
        Number(r.labour_amt || 0).toFixed(2),
        r.p_date || '',
        r.remarks || '',
        ...getAuditCsvValues(voucher.id ? voucher : r),
      ]),
    ];
    const csv = csvRows
      .map((line) => line.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jewellery-production-${voucher.voucher_type.toLowerCase()}-vr${voucher.vr_no}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const filteredHistoryVouchers = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return savedVouchers;
    return savedVouchers.filter((v) => {
      const hay = `${v.vr_no} ${v.voucher_type} ${v.process_code} ${v.worker_name} ${v.location_vault} ${(v.rows || []).map((r) => `${r.job_no} ${r.sku}`).join(' ')}`
        .toLowerCase();
      return hay.includes(q);
    });
  }, [savedVouchers, historySearch]);

  const canSaveActive = voucher.id ? canUpdate : canCreate;
  const activeSubLines = selectedRow
    ? Array.isArray(voucher.rows[selectedRowIdx]?.[getSubArrayKey()])
      ? voucher.rows[selectedRowIdx][getSubArrayKey()]
      : []
    : [];

  return (
    <div className="space-y-4">
      {/* Main Multi-Job Stage Voucher Console */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-4">
        {/* Top Mode & Voucher Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Jewellery Production — Stage Voucher Console
              </h2>
              <p className="text-[11px] text-neutral-500">
                Batch multiple Job Cards under one Process &amp; Karigar for atomic stage issue or return.
              </p>
            </div>
            <div className="inline-flex bg-neutral-100 border border-neutral-200 rounded-xl p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => handleSwitchVoucherType('ISSUE')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  voucher.voucher_type === 'ISSUE'
                    ? 'bg-amber-700 text-white shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Issue Voucher
              </button>
              <button
                type="button"
                onClick={() => handleSwitchVoucherType('RETURN')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  voucher.voucher_type === 'RETURN'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Return Voucher
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={voucher.id || ''}
              onChange={(e) => {
                const vId = e.target.value;
                if (!vId) handleNewDraft();
                else handleOpenSavedVoucher(savedVouchers.find((v) => v.id === vId));
              }}
              className="px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs max-w-[260px]"
            >
              <option value="">+ New {voucher.voucher_type === 'RETURN' ? 'Return' : 'Issue'} Voucher (Draft)</option>
              {savedVouchers.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.voucher_type} #{v.vr_no} • {v.process_code} • {v.worker_name} ({v.vr_date})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setPickerOpen(true);
                setSelectedPickerIds([]);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Show Pending Jobs
            </button>

            <button
              type="button"
              onClick={() => loadBootstrap({ openVoucherId: voucher.id || null })}
              disabled={loading}
              className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer"
              title="Refresh Bootstrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {canPrint && normalizedRows.length > 0 && (
              <button
                type="button"
                onClick={handlePrintVoucher}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            )}

            {normalizedRows.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}

            {voucher.id && canDelete && (
              <button
                type="button"
                onClick={handleDeleteVoucher}
                disabled={deleting}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            )}

            {canSaveActive && (
              <button
                type="button"
                onClick={handleSaveVoucher}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : voucher.id ? 'Update Voucher' : 'Save Voucher'}
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs border flex items-center justify-between ${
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

        {/* Header Fields + Right SKU Thumbnail Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 text-xs">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Vr No *</label>
              <input
                type="text"
                value={voucher.vr_no}
                onChange={(e) => setVoucher((p) => ({ ...p, vr_no: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono font-semibold text-neutral-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Vr Date *</label>
              <input
                type="date"
                value={voucher.vr_date}
                onChange={(e) => setVoucher((p) => ({ ...p, vr_date: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Process *</label>
              <select
                value={voucher.process_code}
                onChange={(e) => setVoucher((p) => ({ ...p, process_code: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono font-medium"
              >
                {processes.length === 0 ? (
                  <option value="">No processes defined</option>
                ) : (
                  processes.map((pr) => (
                    <option key={pr.code} value={pr.code}>
                      {pr.code} — {pr.name} (Allow {pr.allowed_loss_pct ?? pr.default_loss_pct ?? 0}%)
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Worker / Karigar *</label>
              <select
                value={voucher.worker_name}
                onChange={(e) => {
                  const wName = e.target.value;
                  const match = workers.find((w) => w.name === wName);
                  const cardRate = match?.matchedCard ? Number(match.matchedCard.rate || 0) : null;
                  setVoucher((p) => ({
                    ...p,
                    worker_name: wName,
                    worker_account_id: match?.id || '',
                    rows:
                      cardRate && cardRate > 0 && p.voucher_type === 'RETURN'
                        ? p.rows.map((r) => ({
                            ...r,
                            labour_rate: cardRate,
                            labour_amt: Number((cardRate * Math.max(1, Number(r.pcs || 1))).toFixed(2)),
                          }))
                        : p.rows,
                  }));
                }}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-medium"
              >
                <option value="">Select Karigar / Worker...</option>
                {workers.length === 0 ? (
                  <option value="" disabled>No Karigar/Worker found — add in Account Master</option>
                ) : (
                  workers.map((w) => (
                    <option key={`${w.source}-${w.id}`} value={w.name}>
                      {w.name} ({w.role}){w.matchedCard ? ` ★ Rate: ${currency}${w.matchedCard.rate}/${w.matchedCard.rate_per}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Location *</label>
              <select
                value={voucher.location_vault}
                onChange={(e) => setVoucher((p) => ({ ...p, location_vault: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-medium"
              >
                {locations.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.label || loc.code}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Remarks</label>
              <input
                type="text"
                placeholder="Batch notes..."
                value={voucher.remarks}
                onChange={(e) => setVoucher((p) => ({ ...p, remarks: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
              />
            </div>

            {voucher.id && (
              <div className="col-span-2 sm:col-span-3 lg:col-span-6 pt-1 border-t border-neutral-200">
                <AuditBadge variant="inline" record={voucher} />
              </div>
            )}
          </div>

          {/* Right Selected Job Thumbnail Preview */}
          <div className="lg:col-span-3 bg-neutral-50 border border-neutral-200 rounded-xl p-3 flex items-center gap-3">
            {selectedRow ? (
              <>
                {activePhoto ? (
                  <button
                    type="button"
                    onClick={() => setZoomImage(resolveMediaUrl(activePhoto.rawUrl))}
                    className="relative w-16 h-16 rounded-xl border border-neutral-200 bg-white overflow-hidden shrink-0 cursor-pointer group"
                    title="Click to zoom SKU photo"
                  >
                    <img
                      src={resolveMediaUrl(activePhoto.rawUrl)}
                      alt={activePhoto.label}
                      className="w-full h-full object-contain p-0.5"
                    />
                    <span className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
                      <ZoomIn className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-xl border border-dashed border-neutral-200 bg-white flex items-center justify-center text-neutral-300 shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-bold text-neutral-900">
                      #{formatJobNo(selectedRow.job_no)}
                    </span>
                    {onOpenJobStatus && (
                      <button
                        type="button"
                        onClick={() => onOpenJobStatus(selectedJobRecord || selectedRow)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[10px] font-semibold cursor-pointer"
                      >
                        <Activity className="w-3 h-3" />
                        Job Status
                      </button>
                    )}
                  </div>
                  <div className="font-mono text-[11px] font-medium text-neutral-800 truncate">
                    {selectedRow.sku || '—'} • {selectedRow.order_no || 'Stock'}
                  </div>
                  {(() => {
                    const jobRef = selectedJobRecord || selectedRow;
                    const schedList = Array.isArray(jobRef?.stage_schedule) ? jobRef.stage_schedule : [];
                    const activeStageObj = schedList.find(
                      (s) => String(s.process_code).toUpperCase() === String(voucher.process_code || '').toUpperCase()
                    );
                    const targetReady = deriveTargetReadyDate({
                      ...jobRef,
                      del_date: jobRef?.del_date || selectedRow?.p_date,
                    });
                    const targetState = getStageDueStatus(targetReady, String(jobRef?.status || '').toUpperCase() === 'COMPLETED');
                    return (
                      <div className="space-y-0.5 text-[10px]">
                        <div className="text-neutral-500 truncate">
                          P-Date: <strong className="font-mono">{selectedRow.p_date || '—'}</strong>
                          {targetState.dueDate && (
                            <span className={`ml-1.5 font-mono ${targetState.isOverdue ? 'text-rose-700 font-semibold' : 'text-emerald-700'}`}>
                              • Target Ready: {targetState.dueDate}
                            </span>
                          )}
                        </div>
                        {activeStageObj?.process_remark && (
                          <div className="text-amber-800 truncate" title={activeStageObj.process_remark}>
                            Note: {activeStageObj.process_remark}
                          </div>
                        )}
                        {canUpdateJob && selectedJobRecord && onEditDueDates && (
                          <button
                            type="button"
                            onClick={() => onEditDueDates(selectedJobRecord)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800 hover:underline cursor-pointer"
                          >
                            <Calendar className="w-2.5 h-2.5" />
                            <span>Edit Due Dates</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  {selectedRowImages.length > 1 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {selectedRowImages.map((img, i) => (
                        <button
                          key={img.rawUrl}
                          type="button"
                          onClick={() => setActivePhotoIdx(i)}
                          className={`px-1.5 py-0.2 rounded text-[9px] font-mono border cursor-pointer ${
                            i === activePhotoIdx
                              ? 'bg-amber-700 text-white border-amber-700'
                              : 'bg-white text-neutral-600 border-neutral-200'
                          }`}
                        >
                          {i === 0 ? 'SKU' : `_${i}`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="w-full py-2 text-center text-[11px] text-neutral-400">
                Select or add a Job Card to preview SKU image &amp; sub-grids.
              </div>
            )}
          </div>
        </div>

        {/* Main Multi-Job Grid */}
        <div className="border border-neutral-200 rounded-xl overflow-hidden bg-white">
          <div className="overflow-x-auto max-h-[38vh]">
            <table className="w-full text-left text-[11px] border-collapse whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200">
                <tr className="text-[10px] uppercase tracking-wider text-neutral-500">
                  <th className="py-2 px-2.5">#</th>
                  <th className="py-2 px-2.5">Job No</th>
                  <th className="py-2 px-2.5">Order No</th>
                  <th className="py-2 px-2.5">SKU / Design</th>
                  <th className="py-2 px-2.5">{canRevealNames ? 'Client' : 'Client Code'}</th>
                  <th className="py-2 px-2.5 text-right">Pcs</th>
                  {voucher.voucher_type === 'RETURN' && (
                    <th className="py-2 px-2.5 text-right">Prev Iss (g)</th>
                  )}
                  <th className="py-2 px-2.5 text-right">Gross Wt (g)</th>
                  <th className="py-2 px-2.5 text-right">Net Wt (g)</th>
                  {voucher.voucher_type === 'RETURN' && (
                    <>
                      <th className="py-2 px-2.5 text-right">Scrap (g)</th>
                      <th className="py-2 px-2.5 text-right">Dust (g)</th>
                      <th className="py-2 px-2.5 text-right">Loss (g / %)</th>
                      <th className="py-2 px-2.5 text-right">Labour ({currency})</th>
                      <th className="py-2 px-2.5 text-center">Done?</th>
                    </>
                  )}
                  <th className="py-2 px-2.5">P-Date</th>
                  <th className="py-2 px-2.5">Remarks</th>
                  <th className="py-2 px-2.5 text-center">Sub-Lines</th>
                  <th className="py-2 px-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {normalizedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={voucher.voucher_type === 'RETURN' ? 17 : 12}
                      className="py-10 text-center text-neutral-400 text-xs"
                    >
                      No jobs added yet — click <strong className="text-amber-800">Show Pending Jobs</strong> to add Job Cards under this Process &amp; Worker.
                    </td>
                  </tr>
                ) : (
                  normalizedRows.map((r, idx) => {
                    const isActive = idx === selectedRowIdx;
                    const subCount =
                      (r.metals?.length || 0) + (r.stones?.length || 0) + (r.components?.length || 0);
                    return (
                      <tr
                        key={`${r.job_id}-${idx}`}
                        onClick={() => {
                          setSelectedRowIdx(idx);
                          setActivePhotoIdx(0);
                        }}
                        className={`cursor-pointer ${
                          r.over_loss
                            ? 'bg-rose-50/75'
                            : isActive
                            ? 'bg-amber-50/60 ring-1 ring-inset ring-amber-400'
                            : 'hover:bg-neutral-50'
                        }`}
                      >
                        <td className="py-1.5 px-2.5 font-mono text-neutral-500">{idx + 1}</td>
                        <td className="py-1.5 px-2.5 font-mono font-semibold text-neutral-900">
                          <div className="inline-flex items-center gap-1.5">
                            <span>#{formatJobNo(r.job_no)}</span>
                            {onOpenJobStatus && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenJobStatus(allJobs.find((j) => j.id === r.job_id) || r);
                                }}
                                className="text-amber-800 hover:text-amber-950 cursor-pointer"
                                title="View Job Status"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5 font-mono text-neutral-700">{r.order_no || '—'}</td>
                        <td className="py-1.5 px-2.5">
                          <div className="font-mono font-semibold text-neutral-900">{r.sku || '—'}</div>
                          {r.item_name && (
                            <div className="text-[10px] text-neutral-500 truncate max-w-[130px]">{r.item_name}</div>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 text-neutral-700">{getClientDisplay(r)}</td>
                        <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="number"
                            min="1"
                            value={r.pcs}
                            onChange={(e) => updateJobRowAt(idx, { pcs: e.target.value })}
                            className="w-14 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                          />
                        </td>
                        {voucher.voucher_type === 'RETURN' && (
                          <td className="py-1.5 px-2.5 text-right font-mono text-neutral-600">
                            {Number(r.issued_base_wt || 0).toFixed(3)}
                          </td>
                        )}
                        <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={voucher.rows[idx]?.gross_wt ?? r.gross_wt}
                              onChange={(e) => updateJobRowAt(idx, { gross_wt: e.target.value })}
                              className="w-20 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                            />
                            {isActive && (
                              <ScaleReadButton
                                currentValue={r.gross_wt}
                                onWeight={(w) => updateJobRowAt(idx, { gross_wt: w })}
                              />
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={voucher.rows[idx]?.net_wt ?? r.net_wt}
                              onChange={(e) => updateJobRowAt(idx, { net_wt: e.target.value })}
                              className="w-20 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                            />
                            {isActive && (
                              <ScaleReadButton
                                currentValue={r.net_wt}
                                onWeight={(w) => updateJobRowAt(idx, { net_wt: w })}
                              />
                            )}
                          </div>
                        </td>
                        {voucher.voucher_type === 'RETURN' && (
                          <>
                            <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={voucher.rows[idx]?.scrap_wt ?? r.scrap_wt}
                                onChange={(e) => updateJobRowAt(idx, { scrap_wt: e.target.value })}
                                className="w-16 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={voucher.rows[idx]?.dust_wt ?? r.dust_wt}
                                onChange={(e) => updateJobRowAt(idx, { dust_wt: e.target.value })}
                                className="w-16 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono">
                              {r.issued_base_wt > 0 ? (
                                <span className={r.over_loss ? 'text-rose-700 font-bold' : 'text-neutral-800'}>
                                  {r.loss_wt.toFixed(3)} ({r.loss_pct}%)
                                  {r.over_loss && <AlertTriangle className="w-3 h-3 inline ml-0.5 text-rose-600" />}
                                </span>
                              ) : (
                                <input
                                  type="number"
                                  step="0.001"
                                  min="0"
                                  value={voucher.rows[idx]?.loss_wt ?? r.loss_wt}
                                  onChange={(e) => updateJobRowAt(idx, { loss_wt: e.target.value })}
                                  className="w-16 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                                  onClick={(e) => e.stopPropagation()}
                                />
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                step="1"
                                min="0"
                                value={voucher.rows[idx]?.labour_amt ?? r.labour_amt}
                                onChange={(e) => updateJobRowAt(idx, { labour_amt: e.target.value })}
                                className="w-20 px-1.5 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={Boolean(r.mark_stage_completed)}
                                onChange={(e) => updateJobRowAt(idx, { mark_stage_completed: e.target.checked })}
                                title="Mark this stage completed and advance job card"
                                className="accent-emerald-700 cursor-pointer"
                              />
                            </td>
                          </>
                        )}
                        <td className="py-1.5 px-2.5 font-mono text-neutral-700">
                          {r.p_date || '—'}
                        </td>
                        <td className="py-1.5 px-2.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            placeholder="Stage note..."
                            value={r.remarks || ''}
                            onChange={(e) => updateJobRowAt(idx, { remarks: e.target.value })}
                            className="w-32 px-1.5 py-1 border border-neutral-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-mono">
                          <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10px]">
                            {subCount}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => removeJobRowAt(idx)}
                            className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                            title="Remove Job Row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {normalizedRows.length > 0 && (
                <tfoot className="sticky bottom-0 z-10 bg-neutral-100 border-t-2 border-neutral-300 font-mono text-[11px] font-semibold text-neutral-900">
                  <tr>
                    <td colSpan={5} className="py-2 px-2.5 font-sans">
                      Totals ({totals.totalJobs} Job{totals.totalJobs === 1 ? '' : 's'})
                      {totals.overLossCount > 0 && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px]">
                          {totals.overLossCount} Over-Loss Alert(s)
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2.5 text-right">{totals.totalPcs}</td>
                    {voucher.voucher_type === 'RETURN' && <td className="py-2 px-2.5" />}
                    <td className="py-2 px-2.5 text-right">{totals.totalGrossWt.toFixed(3)}</td>
                    <td className="py-2 px-2.5 text-right">{totals.totalNetWt.toFixed(3)}</td>
                    {voucher.voucher_type === 'RETURN' && (
                      <>
                        <td className="py-2 px-2.5 text-right">{totals.totalScrapWt.toFixed(3)}</td>
                        <td className="py-2 px-2.5 text-right">{totals.totalDustWt.toFixed(3)}</td>
                        <td className="py-2 px-2.5 text-right text-rose-800">{totals.totalLossWt.toFixed(3)}</td>
                        <td className="py-2 px-2.5 text-right">{currency}{totals.totalLabourAmt.toFixed(2)}</td>
                        <td className="py-2 px-2.5" />
                      </>
                    )}
                    <td colSpan={4} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Bottom Sub-Grids: Metals | Stones | Components for Active Job Row */}
        {selectedRow && (
          <div className="border border-neutral-200 rounded-xl overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-neutral-900">
                  Sub-Grid Materials — Job #{formatJobNo(selectedRow.job_no)} ({selectedRow.sku || '—'})
                </span>
                <div className="inline-flex bg-white border border-neutral-200 rounded-lg p-0.5 text-[11px] font-medium">
                  {[
                    { id: 'METAL', label: 'Metals', icon: Layers, count: selectedRow.metals?.length || 0 },
                    { id: 'STONE', label: 'Stones', icon: Sparkles, count: selectedRow.stones?.length || 0 },
                    { id: 'COMPONENT', label: 'Components', icon: Wrench, count: selectedRow.components?.length || 0 },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSubTab(t.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                        subTab === t.id ? 'bg-amber-700 text-white' : 'text-neutral-600 hover:bg-neutral-50'
                      }`}
                    >
                      <t.icon className="w-3 h-3" />
                      <span>{t.label}</span>
                      <span className={`px-1 rounded text-[10px] font-mono ${subTab === t.id ? 'bg-amber-900/40 text-white' : 'bg-neutral-100 text-neutral-700'}`}>
                        {t.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-mono text-neutral-500">
                  Voucher Sub-Totals: Metals {totals.totalMetalWt.toFixed(3)}g • Stones {totals.totalStonePcs}pcs/{totals.totalStoneCts.toFixed(3)}ct • Comp {totals.totalCompWt.toFixed(3)}g
                </span>
                {selectedJobRecord && (selectedJobRecord.stone_bom?.length > 0 || selectedJobRecord.component_bom?.length > 0) && (
                  <button
                    type="button"
                    onClick={handlePullBomIntoRow}
                    className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                  >
                    Pull from SKU BOM
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddSubMaterialRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 text-white font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add {subTab === 'STONE' ? 'Stone' : subTab === 'COMPONENT' ? 'Component' : 'Metal'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse whitespace-nowrap">
                <thead>
                  <tr className="bg-neutral-50/70 border-b border-neutral-200 text-[10px] uppercase text-neutral-500">
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Inventory Lot / Material</th>
                    <th className="py-2 px-3">Label</th>
                    <th className="py-2 px-3 text-right">Pcs</th>
                    {subTab === 'STONE' && <th className="py-2 px-3 text-right">Carat Wt (ct)</th>}
                    <th className="py-2 px-3 text-right">Gross Wt (g)</th>
                    {subTab !== 'STONE' && <th className="py-2 px-3 text-right">Net Wt (g)</th>}
                    {voucher.voucher_type === 'RETURN' && (
                      <th className="py-2 px-3 text-center">Return to Stock?</th>
                    )}
                    <th className="py-2 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {activeSubLines.length === 0 ? (
                    <tr>
                      <td
                        colSpan={voucher.voucher_type === 'RETURN' ? 8 : 7}
                        className="py-6 text-center text-neutral-400"
                      >
                        No {subTab.toLowerCase()} lines on this job row yet (optional — summary weights on job row still post to stage ledger).
                      </td>
                    </tr>
                  ) : (
                    activeSubLines.map((line, mIdx) => {
                      const options = subTab === 'STONE' ? stoneItems : metalItems;
                      return (
                        <tr key={mIdx}>
                          <td className="py-1.5 px-3 font-mono text-neutral-400">{mIdx + 1}</td>
                          <td className="py-1.5 px-3">
                            <select
                              value={line.inventory_item_id || ''}
                              onChange={(e) => {
                                const inv = options.find((o) => o.id === e.target.value);
                                handleUpdateSubMaterialRow(mIdx, {
                                  inventory_item_id: e.target.value,
                                  item_name: inv?.name || line.item_name,
                                });
                              }}
                              className="px-2 py-1 border border-neutral-200 rounded bg-neutral-50 max-w-[240px]"
                            >
                              <option value="">-- Free / Workshop Lot --</option>
                              {options.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.sku || opt.name} — {opt.name} (Avail: {Number(opt.current_stock || 0).toFixed(2)})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              value={line.item_name || ''}
                              onChange={(e) => handleUpdateSubMaterialRow(mIdx, { item_name: e.target.value })}
                              className="w-40 px-2 py-1 border border-neutral-200 rounded bg-white"
                            />
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              min="0"
                              value={line.pcs ?? 0}
                              onChange={(e) => handleUpdateSubMaterialRow(mIdx, { pcs: e.target.value })}
                              className="w-16 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                            />
                          </td>
                          {subTab === 'STONE' && (
                            <td className="py-1.5 px-3 text-right">
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={line.stone_wt_ct ?? 0}
                                onChange={(e) =>
                                  handleUpdateSubMaterialRow(mIdx, {
                                    stone_wt_ct: e.target.value,
                                    gross_wt: Number((Number(e.target.value || 0) * 0.2).toFixed(3)),
                                  })
                                }
                                className="w-20 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                              />
                            </td>
                          )}
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={line.gross_wt ?? 0}
                              onChange={(e) => handleUpdateSubMaterialRow(mIdx, { gross_wt: e.target.value })}
                              className="w-20 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                            />
                          </td>
                          {subTab !== 'STONE' && (
                            <td className="py-1.5 px-3 text-right">
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={line.net_wt ?? line.gross_wt ?? 0}
                                onChange={(e) => handleUpdateSubMaterialRow(mIdx, { net_wt: e.target.value })}
                                className="w-20 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono"
                              />
                            </td>
                          )}
                          {voucher.voucher_type === 'RETURN' && (
                            <td className="py-1.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={Boolean(line.return_to_inventory)}
                                onChange={(e) => handleUpdateSubMaterialRow(mIdx, { return_to_inventory: e.target.checked })}
                                title="Credit unused material back into Inventory stock"
                                className="accent-emerald-700 cursor-pointer"
                              />
                            </td>
                          )}
                          <td className="py-1.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveSubMaterialRow(mIdx)}
                              className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        )}
      </div>

      {/* Saved Stage Vouchers Register Strip */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-neutral-900">
              Saved Jewellery Production Stage Vouchers ({filteredHistoryVouchers.length})
            </h3>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search Vr #, Process, Karigar, Job #..."
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white"
            />
          </div>
        </div>
        <div className="overflow-x-auto max-h-[300px]">
          <table className="w-full text-left text-[11px] border-collapse whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase text-neutral-500">
              <tr>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Vr #</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Process</th>
                <th className="py-2 px-3">Worker / Karigar</th>
                <th className="py-2 px-3">Location</th>
                <th className="py-2 px-3">Jobs Included</th>
                <th className="py-2 px-3 text-right">Pcs</th>
                <th className="py-2 px-3 text-right">Gross Wt</th>
                <th className="py-2 px-3 text-right">Loss Wt</th>
                <th className="py-2 px-3">Audit</th>
                <th className="py-2 px-3 text-right">Load</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredHistoryVouchers.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-neutral-400">
                    No data
                  </td>
                </tr>
              ) : (
                filteredHistoryVouchers.map((v) => (
                  <tr
                    key={v.id}
                    className={voucher.id === v.id ? 'bg-amber-50/70' : 'hover:bg-neutral-50'}
                  >
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          v.voucher_type === 'RETURN'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-900 border-amber-200'
                        }`}
                      >
                        {v.voucher_type}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-neutral-900">#{v.vr_no}</td>
                    <td className="py-2 px-3 font-mono text-neutral-600">{v.vr_date}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-amber-800">{v.process_code}</td>
                    <td className="py-2 px-3 font-medium text-neutral-800">{v.worker_name}</td>
                    <td className="py-2 px-3 text-neutral-600">{v.location_vault}</td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-1 max-w-[260px]">
                        {(v.rows || []).map((jr) => (
                          <button
                            key={jr.id || jr.job_no}
                            type="button"
                            onClick={() => onOpenJobStatus?.(allJobs.find((j) => j.id === jr.job_id) || jr)}
                            className="px-1.5 py-0.5 rounded bg-neutral-100 hover:bg-amber-100 text-neutral-800 font-mono text-[10px] cursor-pointer"
                            title="Open in Job Status"
                          >
                            #{formatJobNo(jr.job_no)}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{v.total_pcs}</td>
                    <td className="py-2 px-3 text-right font-mono">{Number(v.total_gross_wt || 0).toFixed(3)}g</td>
                    <td className="py-2 px-3 text-right font-mono">{Number(v.total_loss_wt || 0).toFixed(3)}g</td>
                    <td className="py-2 px-3"><AuditBadge variant="compact" record={v} /></td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenSavedVoucher(v)}
                        className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-800 text-[10px] font-semibold cursor-pointer"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Select Pending Jobs Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-neutral-200">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  Show Pending Jobs — Process: <span className="font-mono text-amber-800">{voucher.process_code || 'Any'}</span> ({voucher.voucher_type})
                </h3>
                <p className="text-[11px] text-neutral-500">
                  Select one or more Job Cards to batch under this Stage Voucher.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex bg-neutral-100 border border-neutral-200 rounded-xl p-0.5 text-[11px]">
                {[
                  { id: 'DEFINED_STAGE', label: `Defined Process (${voucher.process_code || 'All'})` },
                  { id: 'CURRENT_STAGE', label: `Active Stage Only` },
                  { id: 'ALL', label: 'All Open Jobs' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPickerMatchMode(m.id)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      pickerMatchMode === m.id ? 'bg-amber-700 text-white font-semibold' : 'text-neutral-600'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter Job #, Order #, SKU, Client..."
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase text-neutral-500">
                  <tr>
                    <th className="py-2 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={pendingPickerJobs.length > 0 && pendingPickerJobs.every((j) => selectedPickerIds.includes(j.id))}
                        onChange={(e) =>
                          setSelectedPickerIds(e.target.checked ? pendingPickerJobs.map((j) => j.id) : [])
                        }
                        className="accent-amber-700 cursor-pointer"
                      />
                    </th>
                    <th className="py-2 px-3">Photo</th>
                    <th className="py-2 px-3">Job #</th>
                    <th className="py-2 px-3">Order #</th>
                    <th className="py-2 px-3">SKU / Design</th>
                    <th className="py-2 px-3">Client</th>
                    <th className="py-2 px-3">Active Process</th>
                    <th className="py-2 px-3">P-Date</th>
                    <th className="py-2 px-3 text-right">Pcs</th>
                    <th className="py-2 px-3 text-right">Open / BOM Wt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {pendingPickerJobs.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-neutral-400">
                        No pending jobs match the selected process filter.
                      </td>
                    </tr>
                  ) : (
                    pendingPickerJobs.map((j) => {
                      const imgs = extractSkuImageList(j, boms);
                      const checked = selectedPickerIds.includes(j.id);
                      const pCode = String(voucher.process_code || '').toUpperCase();
                      const stageBal = j.stage_balances?.[pCode] || {};
                      const openWt = Number(stageBal.open_wt || stageBal.issued_wt || 0);
                      const stageSched = Array.isArray(j.stage_schedule)
                        ? j.stage_schedule.find((s) => String(s.process_code).toUpperCase() === pCode)
                        : null;
                      const pDate = stageSched?.p_date || j.target_ready_date || '';
                      return (
                        <tr
                          key={j.id}
                          onClick={() =>
                            setSelectedPickerIds((prev) =>
                              checked ? prev.filter((x) => x !== j.id) : [...prev, j.id]
                            )
                          }
                          className={`cursor-pointer ${checked ? 'bg-amber-50/70' : 'hover:bg-neutral-50'}`}
                        >
                          <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedPickerIds((prev) =>
                                  e.target.checked ? [...prev, j.id] : prev.filter((x) => x !== j.id)
                                )
                              }
                              className="accent-amber-700 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3">
                            {imgs[0] ? (
                              <img
                                src={resolveMediaUrl(imgs[0].rawUrl)}
                                alt={j.sku || ''}
                                className="w-8 h-8 rounded object-cover border border-neutral-200"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-300">
                                <Gem className="w-3.5 h-3.5" />
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-neutral-900">#{formatJobNo(j.job_no)}</td>
                          <td className="py-2 px-3 font-mono text-neutral-600">{j.order_no || '—'}</td>
                          <td className="py-2 px-3">
                            <div className="font-mono font-medium">{j.sku || '—'}</div>
                            <div className="text-[10px] text-neutral-500 truncate max-w-[140px]">{j.item_name || ''}</div>
                          </td>
                          <td className="py-2 px-3">{getClientDisplay(j)}</td>
                          <td className="py-2 px-3 font-mono text-[11px]">
                            <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-800">
                              {j.current_process_code || '—'}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono text-neutral-700">{pDate ? String(pDate).slice(0, 10) : '—'}</td>
                          <td className="py-2 px-3 text-right font-mono">{j.job_pcs || 1}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">
                            {openWt > 0 ? `${openWt.toFixed(3)}g iss` : `${Number(j.bom_gross_wt || 0).toFixed(3)}g bom`}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex items-center justify-between text-xs">
              <span className="text-neutral-500">
                Selected: <strong className="text-neutral-900">{selectedPickerIds.length}</strong> job card(s)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white text-neutral-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddJobsFromPicker}
                  disabled={selectedPickerIds.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45"
                >
                  <Check className="w-3.5 h-3.5" />
                  Add {selectedPickerIds.length} Job(s)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SKU Image Zoom Modal */}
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
