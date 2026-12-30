import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ZoomIn,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import { printDocument } from '../../utils/printDocument.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';
import {
  applyPndWipBaseFilters,
  buildProcessFilterPills,
  computePndWipTotals,
  extractSkuImageList,
  filterPndWipRegisterRows,
  getRegisterRowHighlight,
} from '../../utils/productionJobStatusUtils.js';

const REGISTER_PRESETS = [
  { key: 'WIP', label: 'WIP (Active)' },
  { key: 'PENDING', label: 'Pending Stages' },
  { key: 'OVERDUE', label: 'Overdue P-Date' },
  { key: 'HOLD', label: 'On Hold' },
  { key: 'REPAIR', label: 'Repair' },
  { key: 'ISSUE', label: 'Issued' },
  { key: 'RETURN', label: 'Returned' },
  { key: 'QC', label: 'QC' },
  { key: 'COSTING', label: 'Costing' },
  { key: 'ALL', label: 'All Rows' },
];

export const PndWipRegisterPanel = ({
  registerRows = [],
  boms = [],
  processes = [],
  activeShop = null,
  canShowNames = false,
  canExport = true,
  canPrint = false,
  onOpenJobStatus,
  onRefresh,
}) => {
  const [preset, setPreset] = useState('WIP');
  const [processCode, setProcessCode] = useState('ALL');
  const [orderNo, setOrderNo] = useState('');
  const [sku, setSku] = useState('');
  const [client, setClient] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const [showImageStrip, setShowImageStrip] = useState(true);
  const [selectedRowId, setSelectedRowId] = useState(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [zoomImage, setZoomImage] = useState(null);

  const baseFilters = useMemo(
    () => ({
      preset,
      orderNo,
      sku,
      client,
      dateFrom,
      dateTo,
      search,
      canShowNames,
    }),
    [preset, orderNo, sku, client, dateFrom, dateTo, search, canShowNames]
  );

  const baseFilteredRows = useMemo(
    () => applyPndWipBaseFilters(registerRows, baseFilters),
    [registerRows, baseFilters]
  );

  const processPills = useMemo(
    () => buildProcessFilterPills(baseFilteredRows, processes),
    [baseFilteredRows, processes]
  );

  const filteredRows = useMemo(
    () => filterPndWipRegisterRows(registerRows, { ...baseFilters, processCode }),
    [registerRows, baseFilters, processCode]
  );

  const totals = useMemo(() => computePndWipTotals(filteredRows), [filteredRows]);

  useEffect(() => {
    if (filteredRows.length === 0) {
      setSelectedRowId(null);
      return;
    }
    const stillVisible = filteredRows.some((r) => r.row_id === selectedRowId);
    if (!stillVisible) {
      setSelectedRowId(filteredRows[0].row_id);
      setActivePhotoIdx(0);
    }
  }, [filteredRows, selectedRowId]);

  const selectedRow = useMemo(
    () => filteredRows.find((r) => r.row_id === selectedRowId) || filteredRows[0] || null,
    [filteredRows, selectedRowId]
  );

  const selectedImages = useMemo(
    () => (selectedRow ? extractSkuImageList(selectedRow, boms) : []),
    [selectedRow, boms]
  );

  const activePhoto = selectedImages[activePhotoIdx] || selectedImages[0] || null;

  const handleSelectRow = (row) => {
    if (!row) return;
    setSelectedRowId(row.row_id);
    setActivePhotoIdx(0);
  };

  const handleNavigateJobStatus = (row) => {
    if (!row) return;
    handleSelectRow(row);
    onOpenJobStatus?.(row);
  };

  const handleResetFilters = () => {
    setPreset('WIP');
    setProcessCode('ALL');
    setOrderNo('');
    setSku('');
    setClient('');
    setDateFrom('');
    setDateTo('');
    setSearch('');
  };

  const handleExportCsv = () => {
    const csvRows = [
      [
        'Job No',
        'Highlight',
        'Repair Cycle',
        'Order No',
        'Ord Date',
        'Due Date',
        'Target Ready',
        'Client',
        'SKU',
        'Item Name',
        'Metal',
        'Process',
        'Stage Status',
        'P-Date',
        'Due Status',
        'Worker',
        'Pcs',
        'Gross Wt (g)',
        'Net Wt (g)',
        'Metal Wt (g)',
        'Iss Gross (g)',
        'Ret Gross (g)',
        'Scrap (g)',
        'Dust (g)',
        'Loss (g)',
        'Loss %',
        'Costing Status',
        ...AUDIT_CSV_HEADERS,
      ],
      ...filteredRows.map((r) => {
        const hl = getRegisterRowHighlight(r);
        return [
          formatJobNo(r.job_no),
          hl.badgeLabel,
          r.repair_flag ? `Repair #${r.repair_cycle || 1}` : 'No',
          r.order_no || '',
          r.ord_date || '',
          r.del_date || '',
          r.target_ready_date || '',
          canShowNames && r.client_name ? r.client_name : r.client_code || 'Stock',
          r.sku || '',
          r.item_name || '',
          r.metal || '',
          r.process_code || '',
          r.stage_status || '',
          r.p_date || '',
          r.due_label || '',
          r.worker_name || '',
          Number(r.job_pcs || 1),
          Number(r.job_gross_wt || 0).toFixed(3),
          Number(r.job_net_wt || 0).toFixed(3),
          Number(r.metal_wt || 0).toFixed(3),
          Number(r.iss_gross_wt || 0).toFixed(3),
          Number(r.ret_gross_wt || 0).toFixed(3),
          Number(r.scrap_wt || 0).toFixed(3),
          Number(r.dust_wt || 0).toFixed(3),
          Number(r.loss_wt || 0).toFixed(3),
          `${Number(r.loss_pct || 0).toFixed(2)}%`,
          r.costing_status || 'PENDING',
          ...getAuditCsvValues(r),
        ];
      }),
    ];

    const csv = csvRows
      .map((line) => line.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pnd-wip-register-${preset.toLowerCase()}-${processCode.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handlePrintRegister = () => {
    if (!canPrint) return;
    printDocument({
      shop: activeShop || {},
      docType: 'PND / WIP REGISTER',
      title: `PND WIP Register (${preset} • ${processCode})`,
      docNumber: `${preset}-${processCode}`,
      date: new Date().toLocaleDateString('en-IN'),
      metaLines: [
        { label: 'Process Filter', value: processCode },
        { label: 'Preset', value: preset },
        { label: 'Distinct Jobs / Rows', value: `${totals.distinctJobs} jobs / ${totals.rowCount} rows` },
        ...(orderNo ? [{ label: 'Order Filter', value: orderNo }] : []),
        ...(sku ? [{ label: 'SKU Filter', value: sku }] : []),
      ],
      columns: [
        { key: 'job_no', label: 'Job #' },
        { key: 'sku', label: 'SKU' },
        { key: 'order_no', label: 'Order #' },
        { key: 'client', label: 'Client' },
        { key: 'process', label: 'Process' },
        { key: 'p_date', label: 'P-Date / Ready' },
        { key: 'worker', label: 'Worker' },
        { key: 'pcs', label: 'Pcs', align: 'right' },
        { key: 'gross_wt', label: 'Gross (g)', align: 'right' },
        { key: 'net_wt', label: 'Net (g)', align: 'right' },
        { key: 'metal_wt', label: 'Metal (g)', align: 'right' },
        { key: 'status', label: 'Flag' },
      ],
      rows: filteredRows.map((r) => ({
        job_no: formatJobNo(r.job_no),
        sku: r.sku || '—',
        order_no: r.order_no || '—',
        client: canShowNames && r.client_name ? r.client_name : r.client_code || 'Stock',
        process: `${r.process_code} (${r.stage_status})`,
        p_date: `${r.p_date || '—'} / ${r.target_ready_date || '—'}`,
        worker: r.worker_name || '—',
        pcs: String(r.job_pcs || 1),
        gross_wt: Number(r.job_gross_wt || 0).toFixed(3),
        net_wt: Number(r.job_net_wt || 0).toFixed(3),
        metal_wt: Number(r.metal_wt || 0).toFixed(3),
        status: getRegisterRowHighlight(r).badgeLabel,
      })),
      summary: [
        { label: 'Distinct Jobs / Rows', value: `${totals.distinctJobs} / ${totals.rowCount}` },
        { label: 'Total Pcs', value: String(totals.pcs) },
        { label: 'Total Gross Wt', value: `${totals.grossWt.toFixed(3)} g` },
        { label: 'Total Net Wt', value: `${totals.netWt.toFixed(3)} g` },
        { label: 'Total Metal Wt', value: `${totals.metalWt.toFixed(3)} g`, bold: true },
      ],
    });
  };

  return (
    <div className="space-y-3">
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              PND / WIP Register &amp; Stage Ledger
            </h2>
            <p className="text-[11px] text-neutral-500">
              Click a row to preview SKU photos. Double-click or click <strong className="text-neutral-700">Open Job Status</strong> to view the full execution matrix in Job Status.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImageStrip((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer ${
                showImageStrip
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {showImageStrip ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{showImageStrip ? 'Hide Photo Strip' : 'Show Image'}</span>
            </button>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            )}
            {canPrint && (
              <button
                type="button"
                onClick={handlePrintRegister}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            )}
            {canExport && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Status Presets Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {REGISTER_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPreset(p.key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                preset === p.key
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Clickable Process Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-neutral-100">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mr-1">
            Process:
          </span>
          {processPills.map((pill) => {
            const active = processCode === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setProcessCode(pill.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-700 text-white border-amber-700 shadow-xs'
                    : pill.count > 0
                    ? 'bg-amber-50/60 text-amber-900 border-amber-200 hover:bg-amber-100'
                    : 'bg-white text-neutral-400 border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    active ? 'bg-amber-900/40 text-white' : 'bg-white/90 text-neutral-700 border border-neutral-200/70'
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Cross-Filtering Inputs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-neutral-100 text-xs">
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Order No</label>
            <input
              type="text"
              placeholder="e.g. ORD-101"
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">SKU / Design</label>
            <input
              type="text"
              placeholder="e.g. BGP-1120"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">
              {canShowNames ? 'Client Name / Code' : 'Client Code'}
            </label>
            <input
              type="text"
              placeholder={canShowNames ? 'CL-1001 or name' : 'CL-1001'}
              value={client}
              onChange={(e) => setClient(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Search All</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Job #, worker..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50 text-[11px]"
              />
            </div>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          </div>
        </div>

        {/* Highlight Legend + Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
          <div className="flex flex-wrap items-center gap-3 text-neutral-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-200 border border-rose-400" />
              Overdue ({totals.overdueCount})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-amber-400" />
              Hold ({totals.holdCount})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-200 border border-violet-400" />
              Repair ({totals.repairCount})
            </span>
          </div>
          <div className="font-mono text-neutral-600">
            Showing <strong>{totals.distinctJobs}</strong> jobs / <strong>{totals.rowCount}</strong> rows
          </div>
        </div>

        {/* Compact Independently Scrollable Table + Narrow Collapsible Side Photo Strip */}
        <div className="flex flex-col xl:flex-row items-stretch gap-3 min-w-0">
          <div className="flex-1 min-w-0 border border-neutral-200 rounded-xl overflow-hidden bg-white">
            <div className="overflow-x-auto max-h-[64vh]">
              <table className="w-full text-left text-[11px] border-collapse whitespace-nowrap">
                <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200">
                  <tr className="text-[10px] uppercase tracking-wider text-neutral-500">
                    <th className="py-2 px-2.5">Job #</th>
                    <th className="py-2 px-2.5">Status</th>
                    <th className="py-2 px-2.5">SKU / Design</th>
                    <th className="py-2 px-2.5">Order #</th>
                    <th className="py-2 px-2.5">{canShowNames ? 'Client' : 'Client Code'}</th>
                    <th className="py-2 px-2.5">Process</th>
                    <th className="py-2 px-2.5">P-Date</th>
                    <th className="py-2 px-2.5">Target Ready</th>
                    <th className="py-2 px-2.5">Worker</th>
                    <th className="py-2 px-2.5 text-right">Pcs</th>
                    <th className="py-2 px-2.5 text-right">Gross Wt</th>
                    <th className="py-2 px-2.5 text-right">Net Wt</th>
                    <th className="py-2 px-2.5 text-right">Metal Wt</th>
                    <th className="py-2 px-2.5 text-right">Iss / Ret / Loss</th>
                    <th className="py-2 px-2.5">Audit</th>
                    <th className="py-2 px-2.5 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="py-12 text-center text-neutral-400">
                        No data
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((r) => {
                      const hl = getRegisterRowHighlight(r);
                      const imgCount = extractSkuImageList(r, boms).length;
                      const isSelected = selectedRow?.row_id === r.row_id;
                      return (
                        <tr
                          key={r.row_id}
                          onClick={() => handleSelectRow(r)}
                          onDoubleClick={() => handleNavigateJobStatus(r)}
                          className={`cursor-pointer transition-colors ${hl.rowClass} ${
                            isSelected ? 'ring-1 ring-inset ring-amber-500' : ''
                          }`}
                          title="Click to preview image • Double-click or click Open to view Job Status"
                        >
                          <td className="py-1.5 px-2.5 font-mono font-semibold text-neutral-900">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleNavigateJobStatus(r);
                              }}
                              className="text-amber-800 hover:text-amber-950 hover:underline cursor-pointer"
                            >
                              {formatJobNo(r.job_no)}
                            </button>
                            {r.repair_flag && (
                              <span className="ml-1 px-1 py-0.2 rounded bg-violet-100 text-violet-900 border border-violet-300 text-[9px] font-semibold">
                                R#{Math.max(1, Number(r.repair_cycle || 1))}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5">
                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${hl.badgeClass}`}>
                              {hl.badgeLabel}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 leading-tight">
                            <div className="flex items-center gap-1">
                              <span className="font-mono font-semibold text-neutral-900">{r.sku || '—'}</span>
                              {imgCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 px-1 rounded bg-neutral-100 text-neutral-600 border border-neutral-200 text-[9px] font-mono">
                                  <ImageIcon className="w-2.5 h-2.5" />
                                  {imgCount}
                                </span>
                              )}
                            </div>
                            {r.item_name && (
                              <div className="text-[10px] text-neutral-500 truncate max-w-[135px]">
                                {r.item_name}
                              </div>
                            )}
                          </td>
                          <td
                            className="py-1.5 px-2.5 font-mono text-neutral-800"
                            title={r.ord_date ? `Ord ${r.ord_date}${r.del_date ? ` • Due ${r.del_date}` : ''}` : ''}
                          >
                            {r.order_no || '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-neutral-700">
                            {canShowNames && r.client_name ? r.client_name : r.client_code || 'Stock'}
                          </td>
                          <td className="py-1.5 px-2.5">
                            <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-900 font-mono text-[10px] font-semibold">
                              {r.process_code}
                            </span>
                            <span className="ml-1 text-[10px] text-neutral-500">{r.stage_status}</span>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono">
                            <span className={r.is_overdue ? 'text-rose-700 font-semibold' : r.is_due_today ? 'text-amber-800 font-semibold' : 'text-neutral-700'}>
                              {r.p_date || '—'}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-neutral-700">
                            {r.target_ready_date || '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-neutral-700 max-w-[110px] truncate">
                            {r.worker_name || '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono">{Number(r.job_pcs || 1)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono">{Number(r.job_gross_wt || 0).toFixed(3)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono">{Number(r.job_net_wt || 0).toFixed(3)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-neutral-900">
                            {Number(r.metal_wt || 0).toFixed(3)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono text-[10px]">
                            <span>{Number(r.iss_gross_wt || 0).toFixed(2)}</span>
                            <span className="text-neutral-400">/</span>
                            <span>{Number(r.ret_gross_wt || 0).toFixed(2)}</span>
                            <span className="text-neutral-400">/</span>
                            <span className={Number(r.loss_wt || 0) > 0 ? 'text-rose-700 font-semibold' : ''}>
                              {Number(r.loss_wt || 0).toFixed(2)}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5" onClick={(e) => e.stopPropagation()}>
                            <AuditBadge variant="compact" record={r} />
                          </td>
                          <td className="py-1.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleNavigateJobStatus(r)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-semibold cursor-pointer"
                              title="Open in Job Status"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Status
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredRows.length > 0 && (
                  <tfoot className="sticky bottom-0 z-10 bg-neutral-100 border-t-2 border-neutral-300 font-mono text-[11px] font-semibold text-neutral-900">
                    <tr>
                      <td colSpan={9} className="py-2 px-2.5 font-sans">
                        Totals ({totals.distinctJobs} Jobs • {totals.rowCount} Stage Rows)
                      </td>
                      <td className="py-2 px-2.5 text-right">{totals.pcs}</td>
                      <td className="py-2 px-2.5 text-right">{totals.grossWt.toFixed(3)}</td>
                      <td className="py-2 px-2.5 text-right">{totals.netWt.toFixed(3)}</td>
                      <td className="py-2 px-2.5 text-right text-amber-900">{totals.metalWt.toFixed(3)}</td>
                      <td className="py-2 px-2.5 text-right text-[10px]">
                        {totals.issGrossWt.toFixed(2)}/{totals.retGrossWt.toFixed(2)}/{totals.lossWt.toFixed(2)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Narrow Collapsible Side Photo Strip */}
          {showImageStrip && (
            <div className="xl:w-[248px] shrink-0 border border-neutral-200 rounded-xl bg-neutral-50/70 p-3 flex flex-col justify-between gap-2.5">
              {selectedRow ? (
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-neutral-200">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                        Side Photo Strip
                      </div>
                      <div className="font-mono text-xs font-bold text-neutral-900 mt-0.5 truncate">
                        {formatJobNo(selectedRow.job_no)} • {selectedRow.sku || '—'}
                      </div>
                      <div className="text-[11px] text-neutral-600 truncate">
                        {selectedRow.item_name || '—'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowImageStrip(false)}
                      className="p-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-500 cursor-pointer shrink-0"
                      title="Collapse Side Photo Strip"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {activePhoto ? (
                    <div className="space-y-2">
                      <div
                        className="relative aspect-square w-full rounded-xl border border-neutral-200 bg-white overflow-hidden cursor-pointer"
                        onClick={() => setZoomImage(resolveMediaUrl(activePhoto.rawUrl))}
                      >
                        <img
                          src={resolveMediaUrl(activePhoto.rawUrl)}
                          alt={activePhoto.label}
                          className="w-full h-full object-contain"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-mono inline-flex items-center gap-1">
                          <ZoomIn className="w-2.5 h-2.5" />
                          {activePhoto.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {selectedImages.map((img, i) => (
                          <button
                            key={img.rawUrl}
                            type="button"
                            onClick={() => setActivePhotoIdx(i)}
                            className={`rounded-lg border overflow-hidden bg-white text-center cursor-pointer transition-all ${
                              i === activePhotoIdx
                                ? 'border-amber-600 ring-2 ring-amber-500/30'
                                : 'border-neutral-200 hover:border-neutral-400'
                            }`}
                          >
                            <img
                              src={resolveMediaUrl(img.rawUrl)}
                              alt={img.label}
                              className="w-full h-11 object-cover"
                            />
                            <div className="py-0.5 px-1 text-[9px] font-mono text-neutral-700 truncate bg-neutral-50 border-t border-neutral-100">
                              {img.label}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="py-10 px-3 rounded-xl border border-dashed border-neutral-200 bg-white text-center text-neutral-400 text-[11px] space-y-1">
                      <ImageIcon className="w-5 h-5 mx-auto text-neutral-300" />
                      <p>No linked SKU images</p>
                    </div>
                  )}

                  <div className="pt-2 border-t border-neutral-200 text-[10px] space-y-1 text-neutral-600">
                    <div className="flex justify-between gap-2">
                      <span>Process:</span>
                      <strong className="font-mono text-neutral-900">{selectedRow.process_code} ({selectedRow.stage_status})</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>P-Date / Ready:</span>
                      <strong className="font-mono text-neutral-900">{selectedRow.p_date || '—'} / {selectedRow.target_ready_date || '—'}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Order / Metal:</span>
                      <strong className="font-mono text-neutral-900">{selectedRow.order_no || '—'} • {selectedRow.metal || '—'}</strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNavigateJobStatus(selectedRow)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Job Status</span>
                  </button>
                </div>
              ) : (
                <div className="py-12 text-center text-neutral-400 text-xs">
                  No data
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Side Photo Zoom Modal */}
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
            alt="Zoomed SKU Photo"
            className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain bg-white"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
