import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  Eye,
  Filter,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import {
  buildJobDateTrendSeries,
  computePmsAggregates,
  filterPmsJobs,
} from '../../utils/pmsDashboardUtils.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';

const INITIAL_FILTERS = {
  job_no: 'ALL',
  client: 'ALL',
  item: 'ALL',
  design: 'ALL',
  mfg_status: 'ALL',
  stone_req: 'ALL',
  required_action: 'ALL',
  repeat_repair: 'ALL',
  priority: 'ALL',
  pending_stone: 'ALL',
  stage: 'ALL',
  purity: 'ALL',
  hold_reason: 'ALL',
  hold_days_op: '>',
  hold_days_val: '',
  pending_stone_op: '>',
  pending_stone_val: '',
  stone_details_q: '',
  remarks_q: '',
  search_q: '',
  quick_kpi: '',
};

const PmsDonutCard = ({
  title,
  segments = [],
  activeLabel = 'ALL',
  onSelectLabel,
  emptyText = 'No data',
}) => {
  const total = segments.reduce((sum, s) => sum + Number(s.count || 0), 0);
  const radius = 34;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-xs font-semibold text-neutral-900">{title}</h3>
        {activeLabel !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectLabel?.('ALL')}
            className="text-[10px] font-medium text-amber-700 hover:underline cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
      {total === 0 ? (
        <div className="py-10 text-center text-xs text-neutral-400">{emptyText}</div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="relative w-24 h-24 shrink-0">
            <svg viewBox="0 0 90 90" className="w-24 h-24 -rotate-90">
              <circle cx="45" cy="45" r={radius} fill="none" stroke="#f5f5f4" strokeWidth="14" />
              {segments.map((seg) => {
                const frac = seg.count / total;
                const len = frac * circ;
                const dashOff = -offset;
                offset += len;
                const isSelected = activeLabel === seg.label;
                return (
                  <circle
                    key={seg.label}
                    cx="45"
                    cy="45"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isSelected ? '16' : '14'}
                    strokeDasharray={`${len} ${circ}`}
                    strokeDashoffset={dashOff}
                    className="cursor-pointer transition-opacity hover:opacity-85"
                    onClick={() => onSelectLabel?.(activeLabel === seg.label ? 'ALL' : seg.label)}
                  >
                    <title>{`${seg.label}: ${seg.count} (${seg.pct}%)`}</title>
                  </circle>
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-sm font-bold font-mono text-neutral-900">{total}</span>
              <span className="text-[9px] text-neutral-400 uppercase">Jobs</span>
            </div>
          </div>

          <div className="flex-1 min-w-0 max-h-28 overflow-y-auto space-y-1 pr-1 text-[11px]">
            {segments.slice(0, 12).map((seg) => {
              const active = activeLabel === seg.label;
              return (
                <button
                  key={seg.label}
                  type="button"
                  onClick={() => onSelectLabel?.(active ? 'ALL' : seg.label)}
                  className={`w-full flex items-center justify-between gap-1.5 px-1.5 py-0.5 rounded text-left cursor-pointer transition-colors ${
                    active ? 'bg-amber-50 text-amber-900 font-semibold' : 'hover:bg-neutral-50 text-neutral-700'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate">{seg.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-neutral-500 shrink-0">
                    {seg.pct}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const TREND_GRANULARITY_OPTIONS = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];

const DateTrendCard = ({
  title,
  series = [],
  granularity = 'month',
  onGranularityChange,
  strokeColor = '#0284c7',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const safe = Array.isArray(series) ? series.slice(-12) : [];
  const maxVal = Math.max(1, ...safe.map((s) => Number(s.job_count || 0)));
  const width = 460;
  const height = 140;
  const padX = 34;
  const padTop = 22;
  const padBottom = 26;
  const usableW = width - padX * 2;
  const usableH = height - padTop - padBottom;

  const points = safe.map((pt, idx) => {
    const x = safe.length <= 1 ? width / 2 : padX + (idx / (safe.length - 1)) * usableW;
    const y = padTop + usableH - (Number(pt.job_count || 0) / maxVal) * usableH;
    return { ...pt, x, y, idx };
  });

  const polylinePts = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPts =
    points.length > 0
      ? `${points[0].x},${padTop + usableH} ${polylinePts} ${points[points.length - 1].x},${padTop + usableH}`
      : '';

  // Avoid X-axis overlap when more than 7 wide week labels ("Wk of DD MMM") appear together
  const shouldShowXLabel = (idx) => {
    if (granularity !== 'week' || safe.length <= 7) return true;
    const step = Math.ceil(safe.length / 6);
    if (idx === safe.length - 1) return true;
    if (safe.length - 1 - idx < Math.max(1, step - 1)) return false;
    return idx % step === 0;
  };

  const activeHover =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < points.length ? points[hoveredIdx] : null;

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="text-xs font-semibold text-neutral-900 truncate">{title}</h3>
        <div
          role="group"
          aria-label={`${title} granularity`}
          className="inline-flex items-center rounded-lg bg-neutral-100 p-0.5 border border-neutral-200 shrink-0"
        >
          {TREND_GRANULARITY_OPTIONS.map((opt) => {
            const active = granularity === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setHoveredIdx(null);
                  onGranularityChange?.(opt.key);
                }}
                className={`px-2 py-0.5 text-[10px] rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-neutral-900 font-semibold shadow-sm'
                    : 'text-neutral-500 hover:text-neutral-800 font-medium'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      {safe.length === 0 ? (
        <div className="py-10 text-center text-xs text-neutral-400">No data</div>
      ) : (
        <div className="relative" onMouseLeave={() => setHoveredIdx(null)}>
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
            {[0, 0.5, 1].map((t) => {
              const y = padTop + usableH - t * usableH;
              return (
                <line
                  key={t}
                  x1={padX}
                  y1={y}
                  x2={width - padX}
                  y2={y}
                  stroke="#f5f5f4"
                  strokeWidth="1"
                />
              );
            })}
            {points.length > 1 && (
              <polygon points={areaPts} fill={strokeColor} fillOpacity="0.1" />
            )}
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePts}
              />
            )}
            {points.map((pt) => {
              const isHovered = hoveredIdx === pt.idx;
              const tooltipText = `${pt.label}: ${pt.job_count} ${pt.job_count === 1 ? 'job' : 'jobs'}`;
              return (
                <g
                  key={pt.bucketKey || pt.month || pt.label}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(pt.idx)}
                >
                  <title>{tooltipText}</title>
                  <circle cx={pt.x} cy={pt.y} r="11" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? '4.5' : '3.5'}
                    fill={strokeColor}
                    stroke="#fff"
                    strokeWidth="1.5"
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 7}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="600"
                    fill={strokeColor}
                  >
                    {pt.job_count}
                  </text>
                  {shouldShowXLabel(pt.idx) && (
                    <text
                      x={pt.x}
                      y={height - 6}
                      textAnchor="middle"
                      fontSize="8.5"
                      fill="#737373"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {activeHover && (
            <div
              className="pointer-events-none absolute z-10 px-2 py-1 rounded-md bg-neutral-900 text-white text-[10px] font-medium whitespace-nowrap shadow-md"
              style={{
                left: `${(activeHover.x / width) * 100}%`,
                top:
                  activeHover.y < 55
                    ? `${((activeHover.y + 12) / height) * 100}%`
                    : `${Math.max(0, ((activeHover.y - 38) / height) * 100)}%`,
                transform:
                  activeHover.x < 95
                    ? 'translateX(-15%)'
                    : activeHover.x > width - 95
                      ? 'translateX(-85%)'
                      : 'translateX(-50%)',
              }}
            >
              <span>{activeHover.label}</span>
              <span className="mx-1 text-neutral-400">•</span>
              <span className="font-mono font-semibold">
                {activeHover.job_count} {activeHover.job_count === 1 ? 'job' : 'jobs'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ProductionDashboardPanel = ({
  canCreateOrder = false,
  canCreateJob = false,
  canCostingRead = false,
  refreshTrigger = 0,
  onNavigateTab,
  onJumpToJob,
}) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [imageLensActive, setImageLensActive] = useState(false);
  const [lensJob, setLensJob] = useState(null);
  const [hoveredLensJob, setHoveredLensJob] = useState(null);
  const [orderTrendGranularity, setOrderTrendGranularity] = useState('month');
  const [issueTrendGranularity, setIssueTrendGranularity] = useState('month');

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/production/dashboard-analytics');
      if (res?.success) {
        setData(res);
      }
    } catch (err) {
      setError(err.message || 'Failed to load Production Dashboard analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [refreshTrigger]);

  const rawJobs = data?.jobs || [];
  const configuredProcesses = data?.processes || [];

  const filterOptions = useMemo(() => {
    const uniq = (arr) => Array.from(new Set(arr.filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b)));
    return {
      jobs: uniq(rawJobs.map((j) => j.job_no)).sort((a, b) => Number(a) - Number(b)),
      clients: uniq(rawJobs.map((j) => j.client_display)),
      items: uniq(rawJobs.map((j) => j.item_category)),
      designs: uniq(rawJobs.map((j) => j.design_no || j.sku)),
      actions: uniq(rawJobs.map((j) => j.required_action)),
    };
  }, [rawJobs]);

  const filteredJobs = useMemo(() => filterPmsJobs(rawJobs, filters), [rawJobs, filters]);
  const agg = useMemo(
    () => computePmsAggregates(filteredJobs, configuredProcesses, rawJobs),
    [filteredJobs, configuredProcesses, rawJobs]
  );
  const orderTrendSeries = useMemo(
    () => buildJobDateTrendSeries(filteredJobs, (j) => j.order_date || j.created_at, orderTrendGranularity),
    [filteredJobs, orderTrendGranularity]
  );
  const issueTrendSeries = useMemo(
    () => buildJobDateTrendSeries(filteredJobs, (j) => j.prod_date || j.created_at, issueTrendGranularity),
    [filteredJobs, issueTrendGranularity]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    for (const [k, v] of Object.entries(filters)) {
      if (k === 'hold_days_op' || k === 'pending_stone_op') continue;
      if (v && v !== 'ALL') count += 1;
    }
    return count;
  }, [filters]);

  const resetAllFilters = () => setFilters(INITIAL_FILTERS);

  const toggleQuickKpi = (key) => {
    setFilters((prev) => ({
      ...prev,
      quick_kpi: prev.quick_kpi === key ? '' : key,
    }));
  };

  const exportDashboardCsv = () => {
    const headers = [
      'Job No',
      'SKU',
      'Design No',
      'Item',
      'Process',
      'Pcs',
      'Gross Wt',
      'Stage Days',
      'Order Days',
      'Target Ready',
      'P-Date',
      'Order Date',
      'Metal',
      'Purity',
      'Total Mt Wt',
      'Pending St Issue',
      'Pending St Setting',
      'Req Stone',
      'Client',
      'Stone Details',
      'Status / Action',
      'Metal Req',
      'Metal WIP',
      'Metal Loss',
      'Remarks',
      ...AUDIT_CSV_HEADERS,
    ];
    const rows = filteredJobs.map((j) => [
      formatJobNo(j.job_no),
      j.sku || '',
      j.design_no || '',
      `"${String(j.item_category || '').replace(/"/g, '""')}"`,
      j.current_process || '',
      j.job_pcs,
      j.gross_wt,
      j.days_on_stage,
      j.order_days,
      j.target_ready_date || '',
      j.p_date || '',
      j.order_date || '',
      j.metal || '',
      j.purity_label || '',
      j.metal_required_wt,
      j.stone_pending_issue_pcs,
      j.stone_pending_setting_pcs,
      j.stone_required_pcs,
      `"${String(j.client_display || 'Stock').replace(/"/g, '""')}"`,
      `"${String(j.stone_details_text || '').replace(/"/g, '""')}"`,
      `"${j.mfg_status} / ${j.required_action}"`,
      j.metal_required_wt,
      j.metal_wip_wt,
      j.metal_loss_wt,
      `"${String(j.remarks || j.active_stage_remark || '').replace(/"/g, '""')}"`,
      ...getAuditCsvValues(j).map((v) => `"${String(v).replace(/"/g, '""')}"`),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `production-pms-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const k = agg.kpis;
  const stagePipeline = agg.stage_pipeline || [];
  const maxStageJobs = Math.max(1, ...stagePipeline.map((s) => s.job_count));
  const maxStagePcs = Math.max(1, ...stagePipeline.map((s) => s.pcs_count));
  const maxTopClientJobs = Math.max(1, ...(agg.top_clients || []).map((c) => c.job_count));
  const maxHoldCount = Math.max(1, ...(agg.hold_reasons || []).map((h) => h.count));

  return (
    <div className="space-y-4">
      {/* Top PMS Header + Text/Numeric Search Strip */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 nrx-text-primary" />
              <span>Production Management System (PMS) Analytics</span>
            </h2>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Snapshot:{' '}
              <span className="font-mono text-neutral-700">
                {data?.generated_at ? new Date(data.generated_at).toLocaleString() : '—'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {canCreateOrder && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('orders')}
                className="px-3 py-1.5 nrx-btn-primary rounded-xl font-medium cursor-pointer"
              >
                + New Order
              </button>
            )}
            {canCreateJob && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('jobs')}
                className="px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-50 rounded-xl font-medium cursor-pointer"
              >
                Job Definition
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab?.('floor')}
              className="px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-50 rounded-xl font-medium cursor-pointer"
            >
              Jewellery Production
            </button>
            {canCostingRead && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('costing')}
                className="px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-50 rounded-xl font-medium cursor-pointer"
              >
                Ready Costing
              </button>
            )}
            <button
              type="button"
              onClick={loadAnalytics}
              disabled={loading}
              className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer"
              title="Refresh PMS Analytics"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {error}
          </div>
        )}

        {/* Section 1A: Search & Numeric Comparator Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-neutral-100 text-xs">
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-2.5 py-1.5">
            <label className="block text-[10px] font-semibold text-neutral-500 uppercase">Stone Details (Contains)</label>
            <input
              type="text"
              value={filters.stone_details_q}
              onChange={(e) => setFilters((p) => ({ ...p, stone_details_q: e.target.value }))}
              placeholder="e.g. Diamond, Emerald, 0.80mm..."
              className="w-full bg-transparent text-xs text-neutral-900 focus:outline-none mt-0.5"
            />
          </div>
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-2.5 py-1.5">
            <label className="block text-[10px] font-semibold text-neutral-500 uppercase">Remarks (Contains)</label>
            <input
              type="text"
              value={filters.remarks_q}
              onChange={(e) => setFilters((p) => ({ ...p, remarks_q: e.target.value }))}
              placeholder="e.g. Lock, CAD, Priority..."
              className="w-full bg-transparent text-xs text-neutral-900 focus:outline-none mt-0.5"
            />
          </div>
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-2.5 py-1.5">
            <label className="block text-[10px] font-semibold text-neutral-500 uppercase">Hold Days</label>
            <div className="flex items-center gap-1.5 mt-0.5">
              <select
                value={filters.hold_days_op}
                onChange={(e) => setFilters((p) => ({ ...p, hold_days_op: e.target.value }))}
                className="bg-white border border-neutral-200 rounded px-1 py-0.5 text-[11px] font-mono"
              >
                <option value=">">&gt;</option>
                <option value=">=">&gt;=</option>
                <option value="<">&lt;</option>
                <option value="=">=</option>
              </select>
              <input
                type="number"
                min="0"
                value={filters.hold_days_val}
                onChange={(e) => setFilters((p) => ({ ...p, hold_days_val: e.target.value }))}
                placeholder="Enter days..."
                className="w-full bg-transparent text-xs font-mono text-neutral-900 focus:outline-none"
              />
            </div>
          </div>
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-2.5 py-1.5">
            <label className="block text-[10px] font-semibold text-neutral-500 uppercase">Pending Stone Issue (Pcs)</label>
            <div className="flex items-center gap-1.5 mt-0.5">
              <select
                value={filters.pending_stone_op}
                onChange={(e) => setFilters((p) => ({ ...p, pending_stone_op: e.target.value }))}
                className="bg-white border border-neutral-200 rounded px-1 py-0.5 text-[11px] font-mono"
              >
                <option value=">">&gt;</option>
                <option value=">=">&gt;=</option>
                <option value="<">&lt;</option>
                <option value="=">=</option>
              </select>
              <input
                type="number"
                min="0"
                value={filters.pending_stone_val}
                onChange={(e) => setFilters((p) => ({ ...p, pending_stone_val: e.target.value }))}
                placeholder="Enter pcs..."
                className="w-full bg-transparent text-xs font-mono text-neutral-900 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 1B: Interactive Filter Bar + Reset + Image Lens */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
          <select
            value={filters.job_no}
            onChange={(e) => setFilters((p) => ({ ...p, job_no: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Job No (All)</option>
            {filterOptions.jobs.map((jn) => (
              <option key={jn} value={jn}>{formatJobNo(jn)}</option>
            ))}
          </select>

          <select
            value={filters.client}
            onChange={(e) => setFilters((p) => ({ ...p, client: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Client (All)</option>
            {filterOptions.clients.map((cl) => (
              <option key={cl} value={cl}>{cl}</option>
            ))}
          </select>

          <select
            value={filters.item}
            onChange={(e) => setFilters((p) => ({ ...p, item: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Item Category (All)</option>
            {filterOptions.items.map((it) => (
              <option key={it} value={it}>{it}</option>
            ))}
          </select>

          <select
            value={filters.design}
            onChange={(e) => setFilters((p) => ({ ...p, design: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Design / SKU (All)</option>
            {filterOptions.designs.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            value={filters.mfg_status}
            onChange={(e) => setFilters((p) => ({ ...p, mfg_status: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">MFG Status (All)</option>
            <option value="WORKING">Working</option>
            <option value="HOLD">Hold Job</option>
            <option value="COMPLETED">Completed</option>
            <option value="COSTED">Costed</option>
          </select>

          <select
            value={filters.stone_req}
            onChange={(e) => setFilters((p) => ({ ...p, stone_req: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Stone Requirement</option>
            <option value="Pending Issue">Pending Issue</option>
            <option value="Pending Setting">Pending Setting</option>
            <option value="Issued Complete">Issued Complete</option>
            <option value="Stone Not Required">Stone Not Required</option>
          </select>

          <select
            value={filters.required_action}
            onChange={(e) => setFilters((p) => ({ ...p, required_action: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Required Action (All)</option>
            {filterOptions.actions.map((act) => (
              <option key={act} value={act}>{act}</option>
            ))}
          </select>

          <select
            value={filters.repeat_repair}
            onChange={(e) => setFilters((p) => ({ ...p, repeat_repair: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Fresh / Repair (All)</option>
            <option value="Fresh">Fresh Production</option>
            <option value="Repair">Repeat / Repair</option>
          </select>

          <select
            value={filters.priority}
            onChange={(e) => setFilters((p) => ({ ...p, priority: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Priority / Due (All)</option>
            <option value="Overdue">Overdue P-Date</option>
            <option value="Due Today">Due Today</option>
            <option value="Normal">On Track</option>
          </select>

          <select
            value={filters.pending_stone}
            onChange={(e) => setFilters((p) => ({ ...p, pending_stone: e.target.value }))}
            className="px-2.5 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50 text-xs font-medium"
          >
            <option value="ALL">Pending Stone (All)</option>
            <option value="Pending">Stone Issue Pending</option>
            <option value="Setting Pending">Setting Pending</option>
            <option value="Zero Pending">Zero Pending</option>
          </select>

          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => setImageLensActive((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer transition-colors ${
              imageLensActive
                ? 'nrx-btn-primary border-transparent'
                : 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900'
            }`}
            title="Hover or click thumbnails in the WIP table to inspect enlarged Job & Stone specs"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>Image Lens {imageLensActive ? 'ON' : ''}</span>
          </button>
        </div>
      </div>

      {/* Section 2A: Clickable KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={resetAllFilters}
          className="text-left bg-white border border-neutral-200 hover:border-amber-400 rounded-2xl p-3 cursor-pointer transition-all"
        >
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Job No</span>
          <div className="text-xl font-bold font-mono text-neutral-900 mt-0.5">{k.job_count}</div>
        </button>

        <div className="bg-white border border-neutral-200 rounded-2xl p-3">
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Pcs</span>
          <div className="text-xl font-bold font-mono text-neutral-900 mt-0.5">{k.total_pcs.toLocaleString('en-IN')}</div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-3">
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Design</span>
          <div className="text-xl font-bold font-mono text-neutral-900 mt-0.5">{k.design_count}</div>
        </div>

        <button
          type="button"
          onClick={() => toggleQuickKpi('WORKING')}
          className={`text-left bg-white border rounded-2xl p-3 cursor-pointer transition-all ${
            filters.quick_kpi === 'WORKING' ? 'border-emerald-600 ring-2 ring-emerald-200' : 'border-neutral-200 hover:border-emerald-400'
          }`}
        >
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Working</span>
          <div className="text-xl font-bold font-mono text-emerald-700 mt-0.5">{k.working_count}</div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuickKpi('HOLD')}
          className={`text-left bg-white border rounded-2xl p-3 cursor-pointer transition-all ${
            filters.quick_kpi === 'HOLD'
              ? 'border-rose-600 ring-2 ring-rose-200'
              : k.hold_count > 0
              ? 'border-rose-300 bg-rose-50/40'
              : 'border-neutral-200'
          }`}
        >
          <span className="text-[10px] font-semibold uppercase text-rose-700 block">Hold Job</span>
          <div className="text-xl font-bold font-mono text-rose-700 mt-0.5">{k.hold_count}</div>
        </button>

        <div className="bg-white border border-neutral-200 rounded-2xl p-3">
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Total Metal Wt</span>
          <div className="text-xl font-bold font-mono text-sky-700 mt-0.5">{k.total_metal_wt.toLocaleString('en-IN')}g</div>
        </div>

        <button
          type="button"
          onClick={() => toggleQuickKpi('FILLING_METAL')}
          className={`text-left bg-white border rounded-2xl p-3 cursor-pointer transition-all ${
            filters.quick_kpi === 'FILLING_METAL' ? 'border-sky-600 ring-2 ring-sky-200' : 'border-neutral-200 hover:border-sky-400'
          }`}
        >
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Filling Metal</span>
          <div className="text-xl font-bold font-mono text-sky-700 mt-0.5">{k.filling_metal_wt.toLocaleString('en-IN')}g</div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuickKpi('PENDING_SETTING')}
          className={`text-left bg-white border rounded-2xl p-3 cursor-pointer transition-all ${
            filters.quick_kpi === 'PENDING_SETTING' ? 'border-amber-700 ring-2 ring-amber-200' : 'border-neutral-200 hover:border-amber-400'
          }`}
        >
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Pending Stone Setting</span>
          <div className="text-xl font-bold font-mono text-amber-800 mt-0.5">{k.pending_stone_setting_pcs.toLocaleString('en-IN')}</div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuickKpi('PENDING_ISSUE')}
          className={`text-left bg-white border rounded-2xl p-3 cursor-pointer transition-all ${
            filters.quick_kpi === 'PENDING_ISSUE' ? 'border-rose-600 ring-2 ring-rose-200' : 'border-neutral-200 hover:border-rose-400'
          }`}
        >
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Pending Stone Issue</span>
          <div className="text-xl font-bold font-mono text-rose-700 mt-0.5">{k.pending_stone_issue_pcs.toLocaleString('en-IN')}</div>
        </button>

        <button
          type="button"
          onClick={() => toggleQuickKpi('REQUIRED_STONE')}
          className={`text-left bg-white border rounded-2xl p-3 cursor-pointer transition-all ${
            filters.quick_kpi === 'REQUIRED_STONE' ? 'border-amber-700 ring-2 ring-amber-200' : 'border-neutral-200 hover:border-amber-400'
          }`}
        >
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">Required Stone (Pcs)</span>
          <div className="text-xl font-bold font-mono text-neutral-900 mt-0.5">{k.required_stone_pcs.toLocaleString('en-IN')}</div>
        </button>

        {/* P/Day Production Progress Card */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-neutral-500">
            <span>P/Day Production</span>
            <span className="font-mono text-emerald-700">{k.daily_production.pct}%</span>
          </div>
          <div className="flex items-baseline justify-between mt-0.5">
            <span className="text-lg font-bold font-mono text-emerald-700">{k.daily_production.today_wt}g</span>
            <span className="text-[10px] font-mono text-neutral-400">Avg: {k.daily_production.avg_daily_wt}g</span>
          </div>
          <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden mt-1.5">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all"
              style={{ width: `${Math.min(100, Math.max(0, k.daily_production.pct))}%` }}
            />
          </div>
        </div>

        {/* P/D Stone Setting Card */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-3 flex flex-col justify-between">
          <span className="text-[10px] font-semibold uppercase text-neutral-500 block">P/D Stone Setting</span>
          <div className="text-lg font-bold font-mono text-neutral-900 mt-0.5">{k.daily_setting.today_pcs} pcs</div>
          <span className="text-[10px] text-neutral-400">
            {k.daily_setting.pending_pcs} pcs queued
          </span>
        </div>
      </div>

      {/* Section 2B: Stage Pipeline Combo Chart (Bars = Job No, Line = Pcs) */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-xs font-semibold text-neutral-900">
              Stage-Wise Pipeline (PCS vs JOB NO)
            </h3>
            <p className="text-[11px] text-neutral-500">
              Click any process stage column to filter the dashboard &amp; live WIP grid below.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-neutral-700 font-medium">
              <span className="w-3 h-2.5 rounded-sm bg-amber-600 inline-block" /> JOB NO
            </span>
            <span className="inline-flex items-center gap-1.5 text-neutral-700 font-medium">
              <span className="w-3 h-0.5 bg-sky-600 inline-block" /> PCS
            </span>
            {filters.stage !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, stage: 'ALL' }))}
                className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold cursor-pointer"
              >
                Stage: {filters.stage} ×
              </button>
            )}
          </div>
        </div>

        {stagePipeline.length === 0 ? (
          <div className="py-10 text-center text-xs text-neutral-400">No data</div>
        ) : (
          <div className="overflow-x-auto pb-1">
            {(() => {
              const colW = 74;
              const chartW = Math.max(680, stagePipeline.length * colW);
              const svgH = 190;
              const padTop = 26;
              const padBottom = 42;
              const plotH = svgH - padTop - padBottom;
              const maxCombo = Math.max(maxStageJobs, maxStagePcs, 1);

              const pcsPoints = stagePipeline.map((s, idx) => {
                const cx = idx * colW + colW / 2;
                const cy = padTop + plotH - (s.pcs_count / maxCombo) * plotH;
                return { cx, cy, s };
              });
              const poly = pcsPoints.map((p) => `${p.cx},${p.cy}`).join(' ');

              return (
                <svg
                  viewBox={`0 0 ${chartW} ${svgH}`}
                  className="w-full min-w-[680px] h-48 select-none"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = padTop + plotH - t * plotH;
                    return (
                      <line
                        key={t}
                        x1="0"
                        y1={y}
                        x2={chartW}
                        y2={y}
                        stroke="#f5f5f4"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {pcsPoints.map(({ cx, s }) => {
                    const barH = Math.max(s.job_count > 0 ? 4 : 0, (s.job_count / maxCombo) * plotH);
                    const barY = padTop + plotH - barH;
                    const barW = 28;
                    const active = filters.stage === s.code;
                    return (
                      <g
                        key={s.code}
                        onClick={() =>
                          setFilters((p) => ({
                            ...p,
                            stage: p.stage === s.code ? 'ALL' : s.code,
                          }))
                        }
                        className="cursor-pointer group"
                      >
                        <rect
                          x={cx - colW / 2 + 4}
                          y={4}
                          width={colW - 8}
                          height={svgH - 8}
                          rx="8"
                          fill={active ? 'rgba(180, 83, 9, 0.08)' : 'transparent'}
                        />
                        <rect
                          x={cx - barW / 2}
                          y={barY}
                          width={barW}
                          height={barH}
                          rx="4"
                          fill={active ? '#92400e' : '#d97706'}
                          className="transition-opacity group-hover:opacity-85"
                        >
                          <title>{`${s.name} (${s.code}) — Jobs: ${s.job_count}, Pcs: ${s.pcs_count}, Wt: ${s.wip_wt}g`}</title>
                        </rect>
                        {s.job_count > 0 && (
                          <text
                            x={cx}
                            y={Math.max(12, barY - 4)}
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="700"
                            fill="#9a3412"
                          >
                            {s.job_count}
                          </text>
                        )}
                        <text
                          x={cx}
                          y={svgH - 22}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight={active ? '700' : '600'}
                          fill={active ? '#92400e' : '#0369a1'}
                        >
                          {s.code.slice(0, 10)}
                        </text>
                        <text
                          x={cx}
                          y={svgH - 9}
                          textAnchor="middle"
                          fontSize="8"
                          fill="#737373"
                        >
                          {s.pcs_count}p
                        </text>
                      </g>
                    );
                  })}

                  {pcsPoints.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      points={poly}
                      className="pointer-events-none"
                    />
                  )}
                  {pcsPoints.map(({ cx, cy, s }) => (
                    <circle
                      key={`dot-${s.code}`}
                      cx={cx}
                      cy={cy}
                      r="3"
                      fill="#0284c7"
                      stroke="#fff"
                      strokeWidth="1.2"
                      className="pointer-events-none"
                    />
                  ))}
                </svg>
              );
            })()}
          </div>
        )}
      </div>

      {/* Section 3A: Row 1 Charts (Top Clients, Order Trend, Category Donut, Purity Donut) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Top Clients */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold text-neutral-900">Top Clients by Job Card</h3>
            {filters.client !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, client: 'ALL' }))}
                className="text-[10px] font-medium text-amber-700 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {(agg.top_clients || []).length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-400">No data</div>
          ) : (
            <div className="flex items-end gap-1.5 h-36 pt-5 overflow-x-auto">
              {agg.top_clients.map((c) => {
                const hPct = Math.max(8, Math.round((c.job_count / maxTopClientJobs) * 100));
                const active = filters.client === c.client;
                return (
                  <button
                    key={c.client}
                    type="button"
                    onClick={() =>
                      setFilters((p) => ({
                        ...p,
                        client: p.client === c.client ? 'ALL' : c.client,
                      }))
                    }
                    className="flex-1 min-w-[26px] h-full flex flex-col items-center justify-end group cursor-pointer"
                    title={`${c.client}: ${c.job_count} job(s), ${c.pcs_count} pcs`}
                  >
                    <span className="text-[9px] font-mono font-bold text-neutral-700 mb-0.5">
                      {c.job_count}
                    </span>
                    <div
                      className={`w-full rounded-t transition-colors ${
                        active ? 'bg-amber-800' : 'bg-amber-500 group-hover:bg-amber-600'
                      }`}
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="text-[8px] font-mono text-neutral-500 truncate max-w-[38px] mt-1">
                      {c.client}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Job Trend by Order Date */}
        <DateTrendCard
          title="Job Count by Order Date"
          series={orderTrendSeries}
          granularity={orderTrendGranularity}
          onGranularityChange={setOrderTrendGranularity}
          strokeColor="#0284c7"
        />

        {/* Category Donut */}
        <PmsDonutCard
          title="Item Category Mix"
          segments={agg.category_breakdown}
          activeLabel={filters.item}
          onSelectLabel={(val) => setFilters((p) => ({ ...p, item: val }))}
        />

        {/* Purity Donut */}
        <PmsDonutCard
          title="Metal &amp; Purity Mix"
          segments={agg.purity_breakdown}
          activeLabel={filters.purity}
          onSelectLabel={(val) => setFilters((p) => ({ ...p, purity: val }))}
        />
      </div>

      {/* Section 3B: Row 2 (Metal Details Table, Hold Reasons Horizontal Bars, Monthly Issue Trend) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Metal Details Table (Requirement vs WIP by Purity) */}
        <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-neutral-100 flex items-center justify-between">
            <h3 className="text-xs font-bold text-amber-800 uppercase tracking-wide">Metal Details</h3>
            {filters.purity !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, purity: 'ALL' }))}
                className="text-[10px] font-medium text-amber-700 hover:underline cursor-pointer"
              >
                Clear ({filters.purity})
              </button>
            )}
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-600">
                  <th className="py-2 px-4">Metal / Purity</th>
                  <th className="py-2 px-3 text-right">Requirement (g)</th>
                  <th className="py-2 px-4 text-right">WIP (g)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(agg.metal_details || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-neutral-400">No data</td>
                  </tr>
                ) : (
                  agg.metal_details.map((row) => {
                    const active = filters.purity === row.purity;
                    return (
                      <tr
                        key={row.purity}
                        onClick={() =>
                          setFilters((p) => ({
                            ...p,
                            purity: p.purity === row.purity ? 'ALL' : row.purity,
                          }))
                        }
                        className={`cursor-pointer ${
                          active ? 'bg-amber-50 font-semibold' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <td className="py-2 px-4 font-medium text-neutral-900">{row.purity}</td>
                        <td className="py-2 px-3 text-right font-mono text-neutral-800">
                          {Number(row.requirement_wt || 0).toLocaleString('en-IN', { minimumFractionDigits: 3 })}
                        </td>
                        <td className="py-2 px-4 text-right font-mono text-sky-800">
                          {Number(row.wip_wt || 0).toLocaleString('en-IN', { minimumFractionDigits: 3 })}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {(agg.metal_details || []).length > 0 && (
                <tfoot>
                  <tr className="bg-amber-50/70 border-t border-amber-200 font-bold text-amber-900 font-mono">
                    <td className="py-2 px-4 font-sans">Total</td>
                    <td className="py-2 px-3 text-right">
                      {Number(agg.metal_totals?.requirement_wt || 0).toLocaleString('en-IN', { minimumFractionDigits: 3 })}
                    </td>
                    <td className="py-2 px-4 text-right">
                      {Number(agg.metal_totals?.wip_wt || 0).toLocaleString('en-IN', { minimumFractionDigits: 3 })}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Hold Reason Horizontal Bars */}
        <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold text-neutral-900">Job Card Hold by Metal &amp; Stone</h3>
            {filters.hold_reason !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, hold_reason: 'ALL' }))}
                className="text-[10px] font-medium text-amber-700 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {(agg.hold_reasons || []).length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-400">No data</div>
          ) : (
            <div className="space-y-2.5 my-auto">
              {agg.hold_reasons.map((hr) => {
                const wPct = Math.max(10, Math.round((hr.count / maxHoldCount) * 100));
                const active = filters.hold_reason === hr.reason;
                return (
                  <button
                    key={hr.reason}
                    type="button"
                    onClick={() =>
                      setFilters((p) => ({
                        ...p,
                        hold_reason: p.hold_reason === hr.reason ? 'ALL' : hr.reason,
                      }))
                    }
                    className={`w-full text-left cursor-pointer group ${active ? 'opacity-100' : 'opacity-95 hover:opacity-100'}`}
                  >
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className={active ? 'font-semibold text-amber-900' : 'text-neutral-700'}>
                        {hr.reason}
                      </span>
                      <span className="font-mono font-semibold text-neutral-900">{hr.count}</span>
                    </div>
                    <div className="w-full h-3.5 bg-neutral-100 rounded-md overflow-hidden">
                      <div
                        className={`h-full rounded-md transition-all ${
                          active ? 'bg-amber-700' : 'bg-sky-600 group-hover:bg-sky-700'
                        }`}
                        style={{ width: `${wPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Issue Date Trend */}
        <div className="lg:col-span-4">
          <DateTrendCard
            title="Job Count by Production / Issue Date"
            series={issueTrendSeries}
            granularity={issueTrendGranularity}
            onGranularityChange={setIssueTrendGranularity}
            strokeColor="#059669"
          />
        </div>
      </div>

      {/* Section 3C: Live WIP Job Grid */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-neutral-900">
              Live WIP Job Grid ({filteredJobs.length} of {rawJobs.length})
            </h3>
            {k.overdue_count > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-semibold">
                <AlertTriangle className="w-3 h-3" /> {k.overdue_count} Overdue
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filters.search_q}
                onChange={(e) => setFilters((p) => ({ ...p, search_q: e.target.value }))}
                placeholder="Search job, SKU, client, stage..."
                className="pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-xl bg-neutral-50"
              />
            </div>
            <button
              type="button"
              onClick={exportDashboardCsv}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-600">
              <tr>
                <th className="py-2.5 px-3">Image</th>
                <th className="py-2.5 px-3">Job No</th>
                <th className="py-2.5 px-3">SKU / Design</th>
                <th className="py-2.5 px-3">Item</th>
                <th className="py-2.5 px-3">Process</th>
                <th className="py-2.5 px-3 text-right">Pcs</th>
                <th className="py-2.5 px-3 text-right">Gross Wt</th>
                <th className="py-2.5 px-3 text-right">Days</th>
                <th className="py-2.5 px-3 text-right">Order Days</th>
                <th className="py-2.5 px-3">Target Ready / P-Date</th>
                <th className="py-2.5 px-3">Order Date</th>
                <th className="py-2.5 px-3">Metal</th>
                <th className="py-2.5 px-3 text-right">Tot M.Wt</th>
                <th className="py-2.5 px-3 text-right">Pnd St Issue</th>
                <th className="py-2.5 px-3 text-right">Req Stone</th>
                <th className="py-2.5 px-3">Client</th>
                <th className="py-2.5 px-3">Stone Details</th>
                <th className="py-2.5 px-3">Availability / Status</th>
                <th className="py-2.5 px-3 text-right">Metal Req.</th>
                <th className="py-2.5 px-3">Prod. Remarks</th>
                <th className="py-2.5 px-3 text-right">Metal Loss</th>
                <th className="py-2.5 px-3">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={22} className="py-12 text-center text-neutral-400">
                    No record
                  </td>
                </tr>
              ) : (
                filteredJobs.map((j) => (
                  <tr
                    key={j.id}
                    className={`transition-colors ${
                      j.is_overdue ? 'bg-rose-50/45 hover:bg-rose-50/75' : 'hover:bg-neutral-50/80'
                    }`}
                  >
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => setLensJob(j)}
                        onMouseEnter={() => imageLensActive && setHoveredLensJob(j)}
                        onMouseLeave={() => imageLensActive && setHoveredLensJob(null)}
                        className="w-10 h-10 rounded-lg border border-neutral-200 bg-white overflow-hidden flex items-center justify-center cursor-pointer hover:border-amber-600 relative group"
                        title="Open Image Lens Preview"
                      >
                        {j.image_url ? (
                          <img
                            src={resolveMediaUrl(j.image_url)}
                            alt={j.sku || 'SKU'}
                            className="w-full h-full object-contain p-0.5"
                          />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-neutral-300" />
                        )}
                      </button>
                    </td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onJumpToJob?.(j, 'floor')}
                        className="font-mono font-semibold text-amber-800 hover:underline cursor-pointer"
                        title="Open in Jewellery Production"
                      >
                        {formatJobNo(j.job_no)}
                      </button>
                      {j.is_repair_job && (
                        <span className="ml-1 px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9px] font-semibold">
                          R{j.repair_cycle || 1}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono font-medium text-neutral-900">
                      <div>{j.sku}</div>
                      {j.design_no && j.design_no !== j.sku && (
                        <div className="text-[10px] text-neutral-400">{j.design_no}</div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-neutral-700">{j.item_category}</td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onJumpToJob?.(j, 'job_status')}
                        className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-mono text-[10px] font-semibold hover:bg-sky-100 cursor-pointer"
                        title="View Job Status Matrix"
                      >
                        {j.current_process}
                      </button>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{j.job_pcs}</td>
                    <td className="py-2 px-3 text-right font-mono">{Number(j.gross_wt || 0).toFixed(2)}g</td>
                    <td className="py-2 px-3 text-right font-mono text-neutral-600">{j.days_on_stage}</td>
                    <td className="py-2 px-3 text-right font-mono text-neutral-600">{j.order_days}</td>
                    <td className="py-2 px-3 font-mono">
                      {j.target_ready_date || j.p_date ? (
                        <div className="space-y-0.5">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              j.is_overdue
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : j.is_due_today
                                  ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {j.target_ready_date || j.p_date}
                            {j.is_overdue ? ' OVERDUE' : ''}
                          </span>
                          {j.p_date && j.target_ready_date && j.p_date !== j.target_ready_date && (
                            <div className="text-[9px] text-neutral-500">Stage P: {j.p_date}</div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-neutral-600">{j.order_date || '—'}</td>
                    <td className="py-2 px-3">
                      <span className="font-medium text-neutral-800">{j.purity_label}</span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{Number(j.metal_required_wt || 0).toFixed(2)}g</td>
                    <td className="py-2 px-3 text-right font-mono text-rose-700 font-semibold">
                      {j.stone_pending_issue_pcs}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{j.stone_required_pcs || '—'}</td>
                    <td className="py-2 px-3 font-mono text-neutral-800">{j.client_display}</td>
                    <td className="py-2 px-3 max-w-[260px] whitespace-normal text-[10px] text-neutral-600">
                      {j.stone_details_text || '—'}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          j.mfg_status === 'HOLD'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : j.mfg_status === 'COSTED' || j.mfg_status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                        }`}
                      >
                        {j.mfg_status} • {j.required_action}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{Number(j.metal_required_wt || 0).toFixed(2)}g</td>
                    <td className="py-2 px-3 max-w-[200px] truncate text-neutral-600" title={j.remarks || j.active_stage_remark}>
                      {j.remarks || j.active_stage_remark || '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-amber-800">
                      {Number(j.metal_loss_wt || 0) > 0 ? `${Number(j.metal_loss_wt).toFixed(3)}g` : '—'}
                    </td>
                    <td className="py-2 px-3">
                      <AuditBadge variant="table" record={j} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Image Lens Hover Tooltip when Image Lens mode is ON */}
      {imageLensActive && hoveredLensJob && (
        <div className="fixed bottom-5 right-5 z-40 w-72 bg-white border border-amber-300 rounded-2xl shadow-2xl p-3 pointer-events-none space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-900">
            <span className="font-mono text-amber-800">#{formatJobNo(hoveredLensJob.job_no)} • {hoveredLensJob.sku}</span>
            <span className="text-[10px] text-neutral-500">{hoveredLensJob.current_process}</span>
          </div>
          <div className="h-44 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center justify-center overflow-hidden">
            {hoveredLensJob.image_url ? (
              <img
                src={resolveMediaUrl(hoveredLensJob.image_url)}
                alt={hoveredLensJob.sku}
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <span className="text-xs text-neutral-400">No Image Uploaded</span>
            )}
          </div>
          <div className="text-[10px] text-neutral-600 space-y-0.5">
            <div>Client: <strong>{hoveredLensJob.client_display}</strong> • {hoveredLensJob.purity_label}</div>
            <div>Target Ready: <strong>{hoveredLensJob.target_ready_date || '—'}</strong> • Wt: {hoveredLensJob.gross_wt}g</div>
          </div>
        </div>
      )}

      {/* Modal Image Lens Preview */}
      {lensJob && (
        <div className="fixed inset-0 z-50 bg-neutral-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                  <ZoomIn className="w-4 h-4 text-amber-700" />
                  <span>Image Lens — Job #{formatJobNo(lensJob.job_no)} ({lensJob.sku})</span>
                </h3>
                <p className="text-[11px] text-neutral-500">
                  {lensJob.item_category} • {lensJob.purity_label} • Client: {lensJob.client_display}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLensJob(null)}
                className="p-1.5 rounded-lg border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 items-start text-xs">
              <div className="h-64 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center justify-center overflow-hidden">
                {lensJob.image_url ? (
                  <img
                    src={resolveMediaUrl(lensJob.image_url)}
                    alt={lensJob.sku}
                    className="w-full h-full object-contain p-2"
                  />
                ) : (
                  <div className="text-center text-neutral-400 space-y-1">
                    <ImageIcon className="w-8 h-8 mx-auto text-neutral-300" />
                    <span className="block">No uploaded Snap/SKU image</span>
                  </div>
                )}
              </div>
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-100">
                    <span className="text-[10px] text-neutral-400 block">Current Stage</span>
                    <strong className="font-mono text-sky-900">{lensJob.current_process}</strong>
                  </div>
                  <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-100">
                    <span className="text-[10px] text-neutral-400 block">Target Ready / P-Date</span>
                    <strong className={lensJob.is_overdue ? 'text-rose-700 font-mono' : 'text-neutral-900 font-mono'}>
                      {lensJob.target_ready_date || lensJob.p_date || '—'}
                    </strong>
                  </div>
                  <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-100">
                    <span className="text-[10px] text-neutral-400 block">Pcs / Gross Wt</span>
                    <strong className="font-mono">{lensJob.job_pcs} pcs • {lensJob.gross_wt}g</strong>
                  </div>
                  <div className="p-2 rounded-xl bg-neutral-50 border border-neutral-100">
                    <span className="text-[10px] text-neutral-400 block">Pending Stone Issue</span>
                    <strong className="font-mono text-rose-700">{lensJob.stone_pending_issue_pcs} pcs</strong>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-100">
                  <span className="text-[10px] text-neutral-400 block mb-0.5">Stone Details</span>
                  <p className="text-[11px] text-neutral-700 whitespace-normal">
                    {lensJob.stone_details_text || 'No stone lines recorded.'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-100">
                  <span className="text-[10px] text-neutral-400 block mb-0.5">Remarks &amp; Action</span>
                  <p className="text-[11px] text-neutral-700">
                    {lensJob.remarks || lensJob.active_stage_remark || lensJob.required_action}
                  </p>
                </div>
                <AuditBadge variant="footer" record={lensJob} />
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const target = lensJob;
                      setLensJob(null);
                      onJumpToJob?.(target, 'floor');
                    }}
                    className="flex-1 py-2 nrx-btn-primary rounded-xl font-medium cursor-pointer"
                  >
                    Open Jewellery Production
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = lensJob;
                      setLensJob(null);
                      onJumpToJob?.(target, 'job_status');
                    }}
                    className="flex-1 py-2 border border-neutral-200 bg-white hover:bg-neutral-50 rounded-xl font-medium cursor-pointer"
                  >
                    View Job Status
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
