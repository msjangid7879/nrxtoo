import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Columns,
  Eye,
  Grid,
  Plus,
  Printer,
  Save,
  SlidersHorizontal,
  Split,
  Star,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { formatJobNo } from '../../utils/jobNumber.js';
import { printCustomJobCard } from '../../utils/printDocument.js';
import {
  AuditBadge,
  formatAuditSummaryText,
  formatAuditTimestamp,
  normalizeAuditRecord,
} from '../../components/AuditBadge.jsx';
import {
  createStarterJobCardLayout,
  getPaperDimensionsMm,
  isPlaceholderPresent,
  JOB_CARD_ORIENTATIONS,
  JOB_CARD_PAGE_SIZES,
  JOB_CARD_PLACEHOLDER_GROUPS,
  MAX_JOB_CARD_TEMPLATES_PER_SHOP,
  normalizeColWidths,
  normalizeJobCardLayout,
  renderSingleJobCardSheetHtml,
  togglePlaceholderInLayout,
} from '../../utils/jobCardTemplateUtils.js';

const CELL_SHADES = [
  { hex: '#ffffff', label: 'White' },
  { hex: '#fafafa', label: 'Light Gray' },
  { hex: '#fef3c7', label: 'Amber' },
  { hex: '#fffbeb', label: 'Soft Cream' },
  { hex: '#f0f9ff', label: 'Sky' },
  { hex: '#fff1f2', label: 'Rose' },
];

const buildDraftTemplate = ({ pageSize = 'A4', isFirst = false, existingCount = 0 } = {}) => ({
  id: null,
  name: `Job Card Format ${existingCount + 1}`,
  page_size: pageSize,
  orientation: 'PORTRAIT',
  is_default: isFirst,
  layout_json: createStarterJobCardLayout(pageSize),
});

export const JobCardFormatDesignerModal = ({
  isOpen,
  onClose,
  templates = [],
  limit = MAX_JOB_CARD_TEMPLATES_PER_SHOP,
  activeShop = null,
  previewJob = null,
  canRevealNames = false,
  canCreate = false,
  canUpdate = false,
  canDelete = false,
  canPrint = false,
  onTemplatesChanged,
}) => {
  const [draft, setDraft] = useState(() =>
    buildDraftTemplate({ isFirst: templates.length === 0, existingCount: templates.length })
  );
  const [selectedCellPos, setSelectedCellPos] = useState({ rowIdx: 0, cellIdx: 0 });
  const [centerTab, setCenterTab] = useState('grid');
  const [inspectorExpanded, setInspectorExpanded] = useState(false);
  const [previewWithRealJob, setPreviewWithRealJob] = useState(Boolean(previewJob));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const atLimit = templates.length >= limit;

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    if (templates.length > 0) {
      const def = templates.find((t) => t.is_default) || templates[0];
      setDraft({
        ...def,
        layout_json: normalizeJobCardLayout(def.layout_json, def.page_size),
      });
    } else {
      setDraft(buildDraftTemplate({ isFirst: true, existingCount: 0 }));
    }
    setSelectedCellPos({ rowIdx: 0, cellIdx: 0 });
    setCenterTab('grid');
    setInspectorExpanded(false);
  }, [isOpen]);

  useEffect(() => {
    setPreviewWithRealJob(Boolean(previewJob));
  }, [previewJob?.id, previewJob?.job_no]);

  const layout = useMemo(
    () => normalizeJobCardLayout(draft.layout_json, draft.page_size),
    [draft.layout_json, draft.page_size]
  );

  const activeRow = layout.rows[selectedCellPos.rowIdx] || layout.rows[0] || null;
  const activeCell = activeRow?.cells?.[selectedCellPos.cellIdx] || activeRow?.cells?.[0] || null;

  const updateLayout = (updater) => {
    setDraft((prev) => {
      const cur = normalizeJobCardLayout(prev.layout_json, prev.page_size);
      const next = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
      return { ...prev, layout_json: normalizeJobCardLayout(next, prev.page_size) };
    });
  };

  const handleSelectTemplate = (tpl) => {
    setFeedback(null);
    setDraft({
      ...tpl,
      layout_json: normalizeJobCardLayout(tpl.layout_json, tpl.page_size),
    });
    setSelectedCellPos({ rowIdx: 0, cellIdx: 0 });
    setInspectorExpanded(false);
  };

  const handleNewTemplate = (starterSize = 'A4') => {
    if (atLimit || !canCreate) return;
    setFeedback(null);
    setDraft(
      buildDraftTemplate({
        pageSize: starterSize,
        isFirst: templates.length === 0,
        existingCount: templates.length,
      })
    );
    setSelectedCellPos({ rowIdx: 0, cellIdx: 0 });
    setInspectorExpanded(false);
  };

  const handlePageSizeChange = (nextSize) => {
    setDraft((prev) => {
      const shouldSwapStarter = !prev.id && prev.rows === undefined;
      return {
        ...prev,
        page_size: nextSize,
        layout_json: shouldSwapStarter
          ? createStarterJobCardLayout(nextSize)
          : normalizeJobCardLayout(prev.layout_json, nextSize),
      };
    });
  };

  const handleColumnCountChange = (nextCols) => {
    const count = Math.min(6, Math.max(2, parseInt(nextCols || 4, 10) || 4));
    updateLayout((cur) => ({
      ...cur,
      columns: count,
      colWidths: normalizeColWidths(count, []),
      rows: cur.rows.map((r) => {
        const clampedCells = r.cells.map((c) => ({
          ...c,
          colSpan: Math.min(count, Math.max(1, c.colSpan || 1)),
        }));
        const totalSpan = clampedCells.reduce((s, c) => s + c.colSpan, 0);
        if (totalSpan < count) {
          const pads = Array.from({ length: count - totalSpan }, (_, idx) => ({
            id: `cell-${Date.now()}-p-${idx}`,
            colSpan: 1,
            enabled: true,
            label: '',
            valueTemplate: '',
            align: 'left',
            bold: false,
            bg: '#ffffff',
            kind: 'FIELD',
          }));
          return { ...r, cells: [...clampedCells, ...pads] };
        }
        return { ...r, cells: clampedCells };
      }),
    }));
  };

  const handleColWidthChange = (colIdx, rawVal) => {
    const num = Math.max(5, Math.min(90, Number(rawVal || 10)));
    updateLayout((cur) => {
      const nextWidths = [...cur.colWidths];
      nextWidths[colIdx] = num;
      return { ...cur, colWidths: normalizeColWidths(cur.columns, nextWidths) };
    });
  };

  const handleUpdateCell = (rIdx, cIdx, patch) => {
    updateLayout((cur) => ({
      ...cur,
      rows: cur.rows.map((r, ri) =>
        ri === rIdx
          ? {
              ...r,
              cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, ...patch } : c)),
            }
          : r
      ),
    }));
  };

  const handleMergeCellRight = (rIdx, cIdx) => {
    updateLayout((cur) => {
      const row = cur.rows[rIdx];
      if (!row || cIdx >= row.cells.length - 1) return cur;
      const left = row.cells[cIdx];
      const right = row.cells[cIdx + 1];
      const mergedSpan = Math.min(cur.columns, (left.colSpan || 1) + (right.colSpan || 1));
      const mergedValue =
        left.valueTemplate && right.valueTemplate
          ? `${left.valueTemplate} ${right.valueTemplate}`.trim()
          : left.valueTemplate || right.valueTemplate;
      const mergedCell = {
        ...left,
        colSpan: mergedSpan,
        label: left.label || right.label,
        valueTemplate: mergedValue,
      };
      const nextCells = [...row.cells.slice(0, cIdx), mergedCell, ...row.cells.slice(cIdx + 2)];
      return {
        ...cur,
        rows: cur.rows.map((r, ri) => (ri === rIdx ? { ...r, cells: nextCells } : r)),
      };
    });
  };

  const handleSplitCell = (rIdx, cIdx) => {
    updateLayout((cur) => {
      const row = cur.rows[rIdx];
      const target = row?.cells?.[cIdx];
      if (!target || (target.colSpan || 1) <= 1) return cur;
      const extraCount = (target.colSpan || 1) - 1;
      const splitMain = { ...target, colSpan: 1 };
      const extras = Array.from({ length: extraCount }, (_, i) => ({
        id: `cell-${Date.now()}-sp-${i}`,
        colSpan: 1,
        enabled: true,
        label: '',
        valueTemplate: '',
        align: 'left',
        bold: false,
        bg: '#ffffff',
        kind: 'FIELD',
      }));
      const nextCells = [...row.cells.slice(0, cIdx), splitMain, ...extras, ...row.cells.slice(cIdx + 1)];
      return {
        ...cur,
        rows: cur.rows.map((r, ri) => (ri === rIdx ? { ...r, cells: nextCells } : r)),
      };
    });
  };

  const handleMoveCell = (rIdx, cIdx, delta) => {
    const targetIdx = cIdx + delta;
    const row = layout.rows[rIdx];
    if (!row || targetIdx < 0 || targetIdx >= row.cells.length) return;
    updateLayout((cur) => {
      const cells = [...cur.rows[rIdx].cells];
      const [moved] = cells.splice(cIdx, 1);
      cells.splice(targetIdx, 0, moved);
      return {
        ...cur,
        rows: cur.rows.map((r, ri) => (ri === rIdx ? { ...r, cells } : r)),
      };
    });
    setSelectedCellPos({ rowIdx: rIdx, cellIdx: targetIdx });
  };

  const handleMoveRow = (rIdx, delta) => {
    const targetIdx = rIdx + delta;
    if (targetIdx < 0 || targetIdx >= layout.rows.length) return;
    updateLayout((cur) => {
      const rows = [...cur.rows];
      const [moved] = rows.splice(rIdx, 1);
      rows.splice(targetIdx, 0, moved);
      return { ...cur, rows };
    });
    setSelectedCellPos({ rowIdx: targetIdx, cellIdx: 0 });
  };

  const handleAddRow = () => {
    updateLayout((cur) => {
      const cells = Array.from({ length: cur.columns }, (_, i) => ({
        id: `cell-${Date.now()}-${i}`,
        colSpan: 1,
        enabled: true,
        label: `FIELD ${i + 1}`,
        valueTemplate: '',
        align: 'left',
        bold: false,
        bg: '#ffffff',
        kind: 'FIELD',
      }));
      return {
        ...cur,
        rows: [
          ...cur.rows,
          {
            id: `row-${Date.now()}`,
            title: `Custom Row ${cur.rows.length + 1}`,
            enabled: true,
            cells,
          },
        ],
      };
    });
    setSelectedCellPos({ rowIdx: layout.rows.length, cellIdx: 0 });
  };

  const handleRemoveRow = (rIdx) => {
    if (layout.rows.length <= 1) return;
    updateLayout((cur) => ({
      ...cur,
      rows: cur.rows.filter((_, i) => i !== rIdx),
    }));
    setSelectedCellPos({ rowIdx: Math.max(0, rIdx - 1), cellIdx: 0 });
  };

  const handleInsertPlaceholder = (item) => {
    if (!activeCell) return;
    const curVal = String(activeCell.valueTemplate || '');
    const isBlockOrMedia = ['BLOCK', 'MEDIA', 'BARCODE'].includes(item.kind);
    const nextVal = isBlockOrMedia
      ? item.token
      : curVal
      ? `${curVal} ${item.token}`
      : item.token;
    handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
      valueTemplate: nextVal,
      label: activeCell.label || item.defaultHeader || '',
      kind: item.kind || activeCell.kind || 'FIELD',
    });
  };

  const handleSaveTemplate = async () => {
    if (!draft.id && atLimit) {
      setFeedback({ type: 'error', text: `Maximum ${limit} Job Card formats per shop reached.` });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const endpoint = draft.id
        ? `/production/job-card-templates/${draft.id}`
        : '/production/job-card-templates';
      const method = draft.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({
          name: draft.name,
          page_size: draft.page_size,
          orientation: draft.orientation,
          is_default: Boolean(draft.is_default),
          layout_json: layout,
        }),
      });
      if (res?.success && res.template) {
        setDraft({
          ...res.template,
          layout_json: normalizeJobCardLayout(res.template.layout_json, res.template.page_size),
        });
        setFeedback({ type: 'success', text: res.message || 'Job Card format saved.' });
        await onTemplatesChanged?.(res.template);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to save Job Card format.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (tplId) => {
    if (!canUpdate || !tplId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest(`/production/job-card-templates/${tplId}/default`, {
        method: 'POST',
      });
      if (res?.success && res.template) {
        if (draft.id === tplId) {
          setDraft((p) => ({ ...p, is_default: true }));
        }
        setFeedback({ type: 'success', text: res.message || 'Default format updated.' });
        await onTemplatesChanged?.(res.template);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to set default format.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async (tplId) => {
    if (!canDelete || !tplId) return;
    if (!window.confirm('Delete this Job Card print format?')) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await apiRequest(`/production/job-card-templates/${tplId}`, {
        method: 'DELETE',
      });
      if (res?.success) {
        setFeedback({ type: 'success', text: res.message || 'Format deleted.' });
        const remaining = await onTemplatesChanged?.();
        if (Array.isArray(remaining) && remaining.length > 0) {
          handleSelectTemplate(remaining[0]);
        } else {
          setDraft(buildDraftTemplate({ isFirst: true, existingCount: 0 }));
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to delete format.' });
    } finally {
      setDeleting(false);
    }
  };

  const paperDims = useMemo(
    () => getPaperDimensionsMm(draft.page_size, draft.orientation, layout),
    [draft.page_size, draft.orientation, layout]
  );

  const livePreviewHtml = useMemo(
    () =>
      renderSingleJobCardSheetHtml({
        template: { ...draft, layout_json: layout },
        job: previewWithRealJob ? previewJob : null,
        shop: activeShop || {},
        canRevealClientNames: canRevealNames,
        isLastPage: true,
      }),
    [draft, layout, previewWithRealJob, previewJob, activeShop, canRevealNames]
  );

  if (!isOpen) return null;

  const canSaveActive = draft.id ? canUpdate : canCreate && !atLimit;
  const excelColLetter = (idx) => String.fromCharCode(65 + idx);

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xl w-full max-w-[1440px] h-[92vh] flex flex-col overflow-hidden text-xs">
        {/* Top Modal Header */}
        <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <Grid className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">
                Job Card Format Designer (Excel-Style Print Layout)
              </h3>
              <p className="text-[11px] text-neutral-500">
                Design up to {limit} shop-specific printable Job Card layouts using dynamic placeholders.
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-semibold border ${
                atLimit
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {templates.length} / {limit} Formats Used
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canPrint && (
              <button
                type="button"
                onClick={() =>
                  printCustomJobCard({
                    template: { ...draft, layout_json: layout },
                    jobs: previewWithRealJob && previewJob ? [previewJob] : [],
                    shop: activeShop || {},
                    canRevealClientNames: canRevealNames,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-800 font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Test Print</span>
              </button>
            )}
            {canSaveActive && (
              <button
                type="button"
                onClick={handleSaveTemplate}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : draft.id ? 'Update Format' : 'Save Format'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl border border-neutral-200 bg-white text-neutral-500 hover:text-neutral-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-2 text-xs border-b flex items-center justify-between ${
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

        {/* Main 3-Column Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT: Saved Formats List (Max 5) */}
          <div className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-neutral-200 bg-neutral-50/70 p-3 flex flex-col gap-2 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Saved Formats ({templates.length}/{limit})
              </span>
            </div>

            {canCreate && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={atLimit}
                  onClick={() => handleNewTemplate('A4')}
                  title={atLimit ? `Maximum ${limit} formats per shop reached` : 'Create a new Job Card format'}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Format ({templates.length}/{limit})</span>
                </button>
                {atLimit && (
                  <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                    5/5 limit reached. Edit or delete a format to create another.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              {templates.length === 0 ? (
                <div className="p-3 rounded-xl border border-dashed border-neutral-200 text-center text-[11px] text-neutral-400">
                  No saved formats yet. Design and save up to {limit}.
                </div>
              ) : (
                templates.map((t) => {
                  const selected = draft.id === t.id;
                  const audit = normalizeAuditRecord(t);
                  const auditLine = audit.wasModified
                    ? `Mod ${audit.updatedByName || '—'} • ${formatAuditTimestamp(audit.updatedAt)}`
                    : `By ${audit.createdByName || '—'} • ${formatAuditTimestamp(audit.createdAt)}`;
                  return (
                    <div
                      key={t.id}
                      onClick={() => handleSelectTemplate(t)}
                      className={`p-2 rounded-xl border cursor-pointer space-y-1 transition-colors ${
                        selected
                          ? 'bg-amber-50 border-amber-400 shadow-xs'
                          : 'bg-white border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-semibold text-neutral-900 leading-tight break-words text-[11px]">
                          {t.name}
                        </span>
                        {t.is_default && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-bold shrink-0">
                            DEFAULT
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[9.5px] font-mono text-neutral-700">
                          {t.page_size} • {t.orientation}
                        </span>
                      </div>
                      <div
                        className="text-[10px] text-neutral-400 truncate"
                        title={formatAuditSummaryText(t)}
                      >
                        {auditLine}
                      </div>
                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-neutral-100">
                        {!t.is_default && canUpdate ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSetDefault(t.id);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] text-amber-800 hover:underline cursor-pointer"
                          >
                            <Star className="w-3 h-3" /> Set Default
                          </button>
                        ) : (
                          <span className="text-[10px] text-neutral-400">
                            {t.is_default ? 'Active Default' : ''}
                          </span>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTemplate(t.id);
                            }}
                            className="p-0.5 text-neutral-400 hover:text-rose-700 cursor-pointer"
                            title="Delete Format"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* CENTER: 3-Tab Workspace (Layout Grid | Fields & Blocks | Page Setup) + Contextual Cell Inspector */}
          <div className="lg:col-span-6 border-b lg:border-b-0 lg:border-r border-neutral-200 flex flex-col min-h-0 overflow-hidden">
            {/* Center Workspace Tab Bar */}
            <div className="px-3 py-2 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div
                role="tablist"
                aria-label="Designer workspace sections"
                className="inline-flex items-center rounded-xl bg-neutral-200/70 p-0.5 gap-0.5"
              >
                {[
                  { key: 'grid', label: 'Layout Grid', Icon: Grid },
                  { key: 'fields', label: 'Fields & Blocks', Icon: Tags },
                  { key: 'setup', label: 'Page Setup', Icon: SlidersHorizontal },
                ].map(({ key, label, Icon }) => {
                  const active = centerTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCenterTab(key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-neutral-900 shadow-xs'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-amber-700' : 'text-neutral-400'}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 text-[10px] text-neutral-500 min-w-0">
                <span className="truncate max-w-[160px] font-medium text-neutral-700" title={draft.name}>
                  {draft.name || 'Untitled Format'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-neutral-200 font-mono text-neutral-600 shrink-0">
                  {draft.page_size} • {layout.columns} cols
                </span>
              </div>
            </div>

            {centerTab === 'grid' && (
              <>
                {/* Column Width Header Strip */}
                <div className="px-3 py-2 bg-white border-b border-neutral-200 flex flex-wrap items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-bold uppercase text-neutral-500 mr-0.5">
                    Col Widths (%):
                  </span>
                  {layout.colWidths.map((w, cIdx) => (
                    <div
                      key={cIdx}
                      className="inline-flex items-center gap-1 bg-neutral-50 border border-neutral-200 rounded-md px-1.5 py-0.5"
                    >
                      <span className="font-mono font-bold text-[10px] text-amber-800">
                        {excelColLetter(cIdx)}
                      </span>
                      <input
                        type="number"
                        min="5"
                        max="90"
                        step="1"
                        value={Math.round(w)}
                        onChange={(e) => handleColWidthChange(cIdx, e.target.value)}
                        className="w-10 px-1 py-0.5 text-[10px] font-mono bg-white border border-neutral-200 rounded text-right"
                      />
                      <span className="text-[10px] text-neutral-400">%</span>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateLayout((cur) => ({ ...cur, colWidths: normalizeColWidths(cur.columns, []) }))
                    }
                    className="px-2 py-1 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-[10px] font-medium cursor-pointer"
                  >
                    Equalize
                  </button>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[10px] font-semibold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Row
                  </button>
                </div>

                {/* Full-Height Excel-Style Visual Grid Workspace */}
                <div className="flex-1 overflow-auto p-3 bg-neutral-100/70">
                  <div className="bg-white border border-neutral-300 rounded-xl overflow-hidden shadow-xs">
                    <table className="w-full table-fixed border-collapse">
                      <colgroup>
                        <col style={{ width: '112px' }} />
                        {layout.colWidths.map((w, i) => (
                          <col key={i} style={{ width: `${w}%` }} />
                        ))}
                      </colgroup>
                      <thead>
                        <tr className="bg-neutral-100 border-b border-neutral-300 text-[10px] font-mono text-neutral-600">
                          <th className="py-2 px-2.5 border-r border-neutral-300 text-left">Row / Order</th>
                          {layout.colWidths.map((w, i) => (
                            <th key={i} className="py-2 px-2 border-r border-neutral-200 text-center">
                              {excelColLetter(i)} ({Math.round(w)}%)
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {layout.rows.map((row, rIdx) => {
                          const rowDisabled = row.enabled === false;
                          let usedCols = 0;
                          return (
                            <tr
                              key={row.id || rIdx}
                              className={`border-b border-neutral-200 ${rowDisabled ? 'opacity-45 bg-neutral-50' : ''}`}
                            >
                              {/* Row Gutter Controls */}
                              <td className="p-2 border-r border-neutral-300 bg-neutral-50 align-top">
                                <div className="flex items-center justify-between gap-1">
                                  <label className="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={!rowDisabled}
                                      onChange={(e) =>
                                        updateLayout((cur) => ({
                                          ...cur,
                                          rows: cur.rows.map((r, ri) =>
                                            ri === rIdx ? { ...r, enabled: e.target.checked } : r
                                          ),
                                        }))
                                      }
                                      className="accent-amber-700"
                                    />
                                    <span className="font-mono text-[10px] font-bold text-neutral-700">
                                      R{rIdx + 1}
                                    </span>
                                  </label>
                                  <div className="flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      disabled={rIdx === 0}
                                      onClick={() => handleMoveRow(rIdx, -1)}
                                      className="p-0.5 rounded hover:bg-neutral-200 disabled:opacity-30 cursor-pointer"
                                      title="Move row up"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={rIdx === layout.rows.length - 1}
                                      onClick={() => handleMoveRow(rIdx, 1)}
                                      className="p-0.5 rounded hover:bg-neutral-200 disabled:opacity-30 cursor-pointer"
                                      title="Move row down"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={layout.rows.length <= 1}
                                      onClick={() => handleRemoveRow(rIdx)}
                                      className="p-0.5 rounded text-neutral-400 hover:text-rose-700 disabled:opacity-30 cursor-pointer"
                                      title="Delete row"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </td>

                              {/* Row Cells */}
                              {(row.cells || []).map((cell, cIdx) => {
                                const remaining = Math.max(1, layout.columns - usedCols);
                                const span = Math.min(remaining, Math.max(1, cell.colSpan || 1));
                                usedCols += span;
                                const isSelected =
                                  selectedCellPos.rowIdx === rIdx && selectedCellPos.cellIdx === cIdx;
                                return (
                                  <td
                                    key={cell.id || cIdx}
                                    colSpan={span}
                                    onClick={() => {
                                      setSelectedCellPos({ rowIdx: rIdx, cellIdx: cIdx });
                                      setInspectorExpanded(true);
                                    }}
                                    style={{ backgroundColor: cell.bg || '#ffffff' }}
                                    className={`p-2 border-r border-neutral-200 align-top cursor-pointer transition-all ${
                                      cell.enabled === false ? 'opacity-40' : ''
                                    } ${isSelected ? 'ring-2 ring-inset ring-amber-600' : 'hover:bg-amber-50/40'}`}
                                  >
                                    <div className="flex items-center justify-between gap-1 mb-0.5">
                                      <span className="text-[9.5px] font-bold uppercase text-neutral-500 truncate">
                                        {cell.label || '—'}
                                      </span>
                                      {span > 1 && (
                                        <span className="px-1 rounded bg-neutral-200/80 text-[8.5px] font-mono text-neutral-700 shrink-0">
                                          ×{span}
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      className={`text-[10.5px] font-mono text-neutral-800 truncate ${
                                        cell.bold ? 'font-bold' : ''
                                      }`}
                                      title={cell.valueTemplate}
                                    >
                                      {cell.valueTemplate || '(empty)'}
                                    </div>
                                  </td>
                                );
                              })}
                              {layout.columns - usedCols > 0 && (
                                <td
                                  colSpan={layout.columns - usedCols}
                                  className="p-2 bg-neutral-50/50 text-[9px] text-neutral-400"
                                >
                                  +
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Contextual Cell Inspector (Collapsed 1-line summary by default; expands on cell click) */}
                {activeCell &&
                  (!inspectorExpanded ? (
                    <div className="px-3 py-2 bg-neutral-50 border-t border-neutral-200 flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2 min-w-0 text-[11px] text-neutral-600">
                        <span className="font-semibold text-neutral-900 shrink-0">
                          Cell Inspector
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-neutral-200 text-neutral-700 shrink-0">
                          R{selectedCellPos.rowIdx + 1}:C{selectedCellPos.cellIdx + 1}
                          {(activeCell.colSpan || 1) > 1 ? ` ×${activeCell.colSpan}` : ''}
                        </span>
                        <span className="truncate text-neutral-500">
                          {activeCell.label || 'No label'} —{' '}
                          <span className="font-mono text-neutral-700">
                            {activeCell.valueTemplate || '(empty)'}
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectorExpanded(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-[10px] font-semibold text-neutral-800 shrink-0 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Edit Cell</span>
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 bg-neutral-50 border-t border-neutral-200 space-y-2 shrink-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-neutral-900">
                          Cell Inspector — Row {selectedCellPos.rowIdx + 1}, Col{' '}
                          {selectedCellPos.cellIdx + 1} (Span {activeCell.colSpan || 1})
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={!activeRow || selectedCellPos.cellIdx >= activeRow.cells.length - 1}
                            onClick={() =>
                              handleMergeCellRight(selectedCellPos.rowIdx, selectedCellPos.cellIdx)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 text-[10px] font-medium cursor-pointer disabled:opacity-40"
                            title="Merge this cell with the cell to its right"
                          >
                            <span>Merge →</span>
                          </button>
                          <button
                            type="button"
                            disabled={(activeCell.colSpan || 1) <= 1}
                            onClick={() =>
                              handleSplitCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 text-[10px] font-medium cursor-pointer disabled:opacity-40"
                            title="Split merged cell back into single columns"
                          >
                            <Split className="w-3 h-3" />
                            <span>Split</span>
                          </button>
                          <button
                            type="button"
                            disabled={selectedCellPos.cellIdx <= 0}
                            onClick={() =>
                              handleMoveCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, -1)
                            }
                            className="p-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 disabled:opacity-40 cursor-pointer"
                            title="Move cell left"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={!activeRow || selectedCellPos.cellIdx >= activeRow.cells.length - 1}
                            onClick={() =>
                              handleMoveCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, 1)
                            }
                            className="p-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 disabled:opacity-40 cursor-pointer"
                            title="Move cell right"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setInspectorExpanded(false)}
                            className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 text-[10px] font-medium text-neutral-600 cursor-pointer ml-1"
                            title="Collapse Cell Inspector"
                          >
                            <ChevronDown className="w-3 h-3" />
                            <span>Collapse</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                            Custom Header / Label
                          </label>
                          <input
                            type="text"
                            value={activeCell.label || ''}
                            onChange={(e) =>
                              handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
                                label: e.target.value,
                              })
                            }
                            placeholder="e.g. JOB CARD NO"
                            className="w-full px-2 py-1 rounded border border-neutral-200 bg-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                            Value / Placeholder Template
                          </label>
                          <input
                            type="text"
                            value={activeCell.valueTemplate || ''}
                            onChange={(e) =>
                              handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
                                valueTemplate: e.target.value,
                              })
                            }
                            placeholder="e.g. {{job_no}} or {{metal}} {{color}}"
                            className="w-full px-2 py-1 rounded border border-neutral-200 bg-white font-mono text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3 flex flex-wrap items-center gap-1.5">
                          <select
                            value={activeCell.align || 'left'}
                            onChange={(e) =>
                              handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
                                align: e.target.value,
                              })
                            }
                            className="px-1.5 py-1 rounded border border-neutral-200 bg-white text-[10px]"
                          >
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
                                bold: !activeCell.bold,
                              })
                            }
                            className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${
                              activeCell.bold
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white border-neutral-200'
                            }`}
                          >
                            B
                          </button>
                          <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={activeCell.enabled !== false}
                              onChange={(e) =>
                                handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
                                  enabled: e.target.checked,
                                })
                              }
                              className="accent-amber-700"
                            />
                            <span>Show</span>
                          </label>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="text-[10px] text-neutral-500">Shade:</span>
                        {CELL_SHADES.map((sh) => (
                          <button
                            key={sh.hex}
                            type="button"
                            onClick={() =>
                              handleUpdateCell(selectedCellPos.rowIdx, selectedCellPos.cellIdx, {
                                bg: sh.hex,
                              })
                            }
                            style={{ backgroundColor: sh.hex }}
                            title={sh.label}
                            className={`w-4 h-4 rounded border cursor-pointer ${
                              activeCell.bg === sh.hex
                                ? 'ring-2 ring-amber-700 border-amber-700'
                                : 'border-neutral-300'
                            }`}
                          />
                        ))}
                        <span className="text-[10px] text-neutral-500 ml-2">Insert Token:</span>
                        <select
                          value=""
                          onChange={(e) => {
                            const tok = e.target.value;
                            if (!tok) return;
                            for (const g of JOB_CARD_PLACEHOLDER_GROUPS) {
                              const found = g.items.find((it) => it.token === tok);
                              if (found) {
                                handleInsertPlaceholder(found);
                                break;
                              }
                            }
                          }}
                          className="px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-900 font-mono text-[10px]"
                        >
                          <option value="">+ Insert Placeholder...</option>
                          {JOB_CARD_PLACEHOLDER_GROUPS.map((g) => (
                            <optgroup key={g.group} label={g.group}>
                              {g.items.map((it) => (
                                <option key={it.token} value={it.token}>
                                  {it.token} — {it.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
              </>
            )}

            {centerTab === 'fields' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-neutral-50/50">
                <p className="text-[11px] text-neutral-500">
                  Toggle fields and report blocks on or off across the printable Job Card layout. Active tokens reflect immediately in the live preview.
                </p>
                {JOB_CARD_PLACEHOLDER_GROUPS.map((grp) => {
                  const activeCount = grp.items.filter((it) =>
                    isPlaceholderPresent(layout, it.token)
                  ).length;
                  return (
                    <div
                      key={grp.group}
                      className="bg-white border border-neutral-200 rounded-xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-neutral-100">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-800">
                          {grp.group}
                        </h4>
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-[10px] font-mono text-neutral-600">
                          {activeCount} / {grp.items.length} active
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {grp.items.map((item) => {
                          const active = isPlaceholderPresent(layout, item.token);
                          return (
                            <button
                              key={item.token}
                              type="button"
                              onClick={() =>
                                updateLayout((cur) => togglePlaceholderInLayout(cur, item))
                              }
                              title={`Toggle ${item.token}`}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-amber-50 border-amber-300 text-amber-900 font-medium shadow-sm'
                                  : 'bg-neutral-50 border-neutral-200 text-neutral-400 hover:border-neutral-300 hover:text-neutral-600'
                              }`}
                            >
                              {active && <Check className="w-3 h-3 text-amber-700 shrink-0" />}
                              <span className={!active ? 'line-through' : ''}>{item.label}</span>
                              <span className="font-mono text-[9.5px] opacity-70">{item.token}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {centerTab === 'setup' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-neutral-50/50">
                {/* Format Name & Default */}
                <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-100">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-800">
                      Format Identity &amp; Default
                    </h4>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-amber-900">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.is_default)}
                        onChange={(e) => setDraft((p) => ({ ...p, is_default: e.target.checked }))}
                        className="accent-amber-700"
                      />
                      <span>Set as Default</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className={!draft.id ? '' : 'sm:col-span-2'}>
                      <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                        Format Name *
                      </label>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                        placeholder="e.g. Standard A4 Workshop Card"
                        className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white font-medium text-xs"
                      />
                    </div>
                    {!draft.id && (
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                          Starter Preset
                        </label>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setDraft((p) => ({
                                ...p,
                                page_size: e.target.value,
                                layout_json: createStarterJobCardLayout(e.target.value),
                              }));
                            }
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium"
                        >
                          <option value="">Load Starter Preset...</option>
                          <option value="A4">Standard A4 Grid</option>
                          <option value="A5">Compact A5 Grid</option>
                          <option value="Thermal/Sticker">Thermal / Sticker Grid</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {draft.id && <AuditBadge variant="inline" record={draft} />}
                </div>

                {/* Paper Size & Orientation */}
                <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-800 pb-2 border-b border-neutral-100">
                    Paper Size &amp; Orientation
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                        Paper Size
                      </label>
                      <select
                        value={draft.page_size}
                        onChange={(e) => handlePageSizeChange(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                      >
                        {JOB_CARD_PAGE_SIZES.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                        Orientation
                      </label>
                      <select
                        value={draft.orientation}
                        onChange={(e) => setDraft((p) => ({ ...p, orientation: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                      >
                        {JOB_CARD_ORIENTATIONS.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    </div>
                    {draft.page_size === 'Thermal/Sticker' && (
                      <>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                            Sticker Width (mm)
                          </label>
                          <input
                            type="number"
                            min="30"
                            max="300"
                            value={layout.paperWidthMm || 100}
                            onChange={(e) =>
                              updateLayout({ paperWidthMm: Number(e.target.value || 100) })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                            Sticker Height (mm)
                          </label>
                          <input
                            type="number"
                            min="20"
                            max="300"
                            value={layout.paperHeightMm || 75}
                            onChange={(e) =>
                              updateLayout({ paperHeightMm: Number(e.target.value || 75) })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Sheet Typography & Grid Structure */}
                <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-800 pb-2 border-b border-neutral-100">
                    Sheet Title, Columns &amp; Styling
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                        Title
                      </label>
                      <input
                        type="text"
                        value={layout.customTitle}
                        onChange={(e) => updateLayout({ customTitle: e.target.value })}
                        placeholder="PRODUCTION JOB CARD"
                        className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                        <Columns className="w-3 h-3" />
                        <span>Cols</span>
                      </label>
                      <select
                        value={layout.columns}
                        onChange={(e) => handleColumnCountChange(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs"
                      >
                        {[2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n} Columns
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                        Font (px)
                      </label>
                      <input
                        type="number"
                        min="7"
                        max="18"
                        value={layout.fontSizePx}
                        onChange={(e) => updateLayout({ fontSizePx: Number(e.target.value || 11) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono text-xs"
                      />
                    </div>
                    <div className="pb-1.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-neutral-800">
                        <input
                          type="checkbox"
                          checked={layout.showGridBorders}
                          onChange={(e) => updateLayout({ showGridBorders: e.target.checked })}
                          className="accent-amber-700"
                        />
                        <span>Borders</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Live Paper-Scaled Print Preview Pane */}
          <div className="lg:col-span-4 bg-neutral-200/75 flex flex-col min-h-0 overflow-hidden">
            <div className="px-3 py-2 bg-white border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-amber-700" />
                <span className="text-xs font-semibold text-neutral-900">
                  Live Print Preview ({draft.page_size} • {paperDims.widthMm}×{paperDims.heightMm}mm)
                </span>
              </div>
              <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-[10px]">
                {previewJob && (
                  <button
                    type="button"
                    onClick={() => setPreviewWithRealJob(true)}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      previewWithRealJob ? 'bg-amber-700 text-white font-semibold' : 'text-neutral-600'
                    }`}
                  >
                    Job #{formatJobNo(previewJob.job_no)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewWithRealJob(false)}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    !previewWithRealJob ? 'bg-neutral-900 text-white font-semibold' : 'text-neutral-600'
                  }`}
                >
                  Tokens
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-3 flex justify-center items-start">
              <div
                style={{
                  width:
                    draft.page_size === 'Thermal/Sticker'
                      ? `${Math.min(380, Math.max(220, paperDims.widthMm * 3.2))}px`
                      : draft.page_size === 'A5'
                      ? '360px'
                      : '100%',
                  maxWidth: '520px',
                  aspectRatio: `${paperDims.widthMm} / ${paperDims.heightMm}`,
                }}
                className="bg-white border border-neutral-300 shadow-md p-3 overflow-auto"
                dangerouslySetInnerHTML={{ __html: livePreviewHtml }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
