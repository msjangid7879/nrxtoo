import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, Search, ShieldAlert, X } from 'lucide-react';
import { useModulePermissions } from '../hooks/usePermission.js';
import { getModuleMasterTypes } from '../config/modulePermissionsConfig.js';
import { apiRequest } from '../services/api.js';
import {
  MASTERS_UPDATED_EVENT,
  fetchAllShopMasters,
  invalidateMastersCache,
} from '../utils/mastersClient.js';
import {
  COMPONENT_RATE_IN_OPTIONS,
  formatMasterPermissionDenied,
  LABOUR_BASIS_OPTIONS,
} from '../utils/skuBomUtils.js';

export const MASTER_PERMISSION_DENIED_EVENT = 'nrxtoo:master-permission-denied';

const buildQuickMetaDefaults = (masterType) => {
  if (masterType === 'stone_master') {
    return {
      stone_type: 'Diamond',
      shape: 'Round Brilliant',
      color: 'G',
      quality: 'VVS1',
      wt_per_pcs: '',
      setting_rate: '',
    };
  }
  if (masterType === 'component_master') {
    return {
      metal: 'Gold',
      purity: '18K (750)',
      weight: '',
      rate_in: 'WEIGHT_G',
      rate: '',
    };
  }
  if (masterType === 'die_mould') {
    return {
      metal: 'Gold',
      wax_wt: '',
      pcs: '1',
      notes: '',
    };
  }
  if (masterType === 'labour_type') {
    return {
      basis: 'FIXED',
      default_rate: '',
    };
  }
  if (masterType === 'process_code') {
    return {
      allowed_loss_pct: '1.0',
      default_labour_rate: '0',
      requires_qc: false,
    };
  }
  return {};
};

/**
 * Searchable Master-backed combobox enforcing normalized codes/labels,
 * RBAC-checked `Insert` key / `+` Quick-Create modal, and Permission Denied alerts.
 */
export const MasterSelect = ({
  moduleKey,
  masterType,
  masterLabel = '',
  value = '',
  onChange,
  placeholder = 'Select...',
  className = '',
  disabled = false,
  required = false,
  allowEmpty = false,
  emptyLabel = 'None / Auto',
  itemsOverride = null,
  extraItems = null,
  forceReadOnly = false,
  displayCodeWithLabel = false,
  showQuickCreateButton = false,
  compact = false,
  clearAfterSelect = false,
  onPermissionDenied = null,
  onCreated = null,
}) => {
  const { canMaster } = useModulePermissions(moduleKey);
  const canRead = forceReadOnly ? true : canMaster(masterType, 'master_read', moduleKey);
  const canCreate = !forceReadOnly && !itemsOverride && canMaster(masterType, 'master_create', moduleKey);

  const typeDef = useMemo(
    () => getModuleMasterTypes(moduleKey).find((m) => m.key === masterType) || null,
    [moduleKey, masterType]
  );
  const resolvedMasterName =
    masterLabel ||
    typeDef?.label ||
    String(masterType || 'Master Record')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const [masters, setMasters] = useState([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newCode, setNewCode] = useState('');
  const [metaDraft, setMetaDraft] = useState(() => buildQuickMetaDefaults(masterType));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deniedToast, setDeniedToast] = useState('');
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0, width: 220, openUpward: false });
  const wrapRef = useRef(null);
  const menuPortalRef = useRef(null);
  const deniedTimerRef = useRef(null);

  const fallbackDefaults = useMemo(() => {
    const defs = typeDef?.defaults || [];
    return defs.map((d, idx) => ({
      id: `def-${moduleKey}-${masterType}-${idx}`,
      code: d.code,
      label: d.label,
      meta: d.meta || {},
      is_active: true,
      sort_order: d.sort_order || idx + 1,
    }));
  }, [typeDef, moduleKey, masterType]);

  const loadList = async (force = false) => {
    if (Array.isArray(itemsOverride)) {
      setMasters(itemsOverride);
      return;
    }
    if (!canRead) return;
    const all = await fetchAllShopMasters({ force });
    const scoped = all.filter((m) => m.module_key === moduleKey && m.master_type === masterType);
    setMasters(scoped.length > 0 ? scoped : fallbackDefaults);
  };

  useEffect(() => {
    loadList(false);
  }, [moduleKey, masterType, canRead, itemsOverride]);

  useEffect(() => {
    if (Array.isArray(itemsOverride)) {
      setMasters(itemsOverride);
    }
  }, [itemsOverride]);

  useEffect(() => {
    const onUpdated = () => loadList(true);
    window.addEventListener(MASTERS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(MASTERS_UPDATED_EVENT, onUpdated);
  }, [moduleKey, masterType, canRead]);

  useEffect(() => {
    const onDocClick = (e) => {
      const inWrap = wrapRef.current && wrapRef.current.contains(e.target);
      const inMenu = menuPortalRef.current && menuPortalRef.current.contains(e.target);
      if (!inWrap && !inMenu) {
        setOpen(false);
        setError('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const syncPosition = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const menuWidth = Math.max(220, rect.width);
      const left = Math.max(8, Math.min(rect.left, vw - menuWidth - 8));
      const spaceBelow = vh - rect.bottom;
      const openUpward = spaceBelow < 250 && rect.top > spaceBelow;
      setMenuPos({
        top: openUpward ? Math.max(8, rect.top - 4) : Math.min(vh - 40, rect.bottom + 4),
        left,
        width: menuWidth,
        openUpward,
      });
    };
    syncPosition();
    window.addEventListener('resize', syncPosition);
    window.addEventListener('scroll', syncPosition, true);
    return () => {
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
    };
  }, [open]);

  useEffect(() => () => {
    if (deniedTimerRef.current) clearTimeout(deniedTimerRef.current);
  }, []);

  const mergedItems = useMemo(() => {
    const base = Array.isArray(masters) ? masters : [];
    const extras = Array.isArray(extraItems) ? extraItems : [];
    if (extras.length === 0) return base;
    const seenCodes = new Set(base.map((m) => String(m.code || '').toUpperCase().trim()));
    const merged = [...base];
    for (const ex of extras) {
      const codeUp = String(ex?.code || '').toUpperCase().trim();
      if (codeUp && !seenCodes.has(codeUp)) {
        seenCodes.add(codeUp);
        merged.push({
          id: ex.id || `extra-${codeUp}`,
          code: ex.code,
          label: ex.label || ex.code,
          meta: ex.meta || {},
          is_active: ex.is_active !== false,
          sort_order: Number(ex.sort_order ?? 999),
        });
      }
    }
    return merged;
  }, [masters, extraItems]);

  const activeItems = useMemo(
    () =>
      mergedItems
        .filter((m) => m.is_active !== false)
        .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)),
    [mergedItems]
  );

  const selectedMaster = useMemo(() => {
    const valStr = String(value ?? '').trim();
    if (!valStr) return null;
    return (
      mergedItems.find(
        (m) =>
          String(m.code || '').toLowerCase() === valStr.toLowerCase() ||
          String(m.label || '').toLowerCase() === valStr.toLowerCase()
      ) || null
    );
  }, [mergedItems, value]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeItems;
    return activeItems.filter(
      (m) =>
        String(m.label || '').toLowerCase().includes(q) ||
        String(m.code || '').toLowerCase().includes(q)
    );
  }, [activeItems, search]);

  const handleSelect = (item) => {
    setOpen(false);
    setSearch('');
    if (onChange) {
      onChange(item ? item.code : '', item || null);
    }
  };

  const raisePermissionDenied = () => {
    const msg = formatMasterPermissionDenied(resolvedMasterName);
    setOpen(false);
    if (deniedTimerRef.current) clearTimeout(deniedTimerRef.current);
    setDeniedToast(msg);
    deniedTimerRef.current = setTimeout(() => setDeniedToast(''), 4200);
    if (onPermissionDenied) onPermissionDenied(msg);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(MASTER_PERMISSION_DENIED_EVENT, {
          detail: { message: msg, moduleKey, masterType, masterName: resolvedMasterName },
        })
      );
    }
  };

  const triggerQuickCreate = () => {
    if (disabled || forceReadOnly || itemsOverride) return;
    if (!canCreate) {
      raisePermissionDenied();
      return;
    }
    setOpen(false);
    setError('');
    setNewLabel(search.trim());
    setNewCode('');
    setMetaDraft(buildQuickMetaDefaults(masterType));
    setQuickModalOpen(true);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Insert' || e.code === 'Insert') {
      e.preventDefault();
      e.stopPropagation();
      triggerQuickCreate();
    } else if (e.key === 'Escape' && open) {
      setOpen(false);
    }
  };

  const sanitizeMetaForSubmit = () => {
    if (masterType === 'stone_master') {
      return {
        stone_type: String(metaDraft.stone_type || 'Diamond').trim(),
        shape: String(metaDraft.shape || 'Round Brilliant').trim(),
        color: String(metaDraft.color || 'G').trim(),
        quality: String(metaDraft.quality || 'VVS1').trim(),
        wt_per_pcs: Number(metaDraft.wt_per_pcs || 0) || 0,
        setting_rate: Number(metaDraft.setting_rate || 0) || 0,
      };
    }
    if (masterType === 'component_master') {
      return {
        metal: String(metaDraft.metal || 'Gold').trim(),
        purity: String(metaDraft.purity || '18K (750)').trim(),
        weight: Number(metaDraft.weight || 0) || 0,
        rate: Number(metaDraft.rate || 0) || 0,
      };
    }
    if (masterType === 'die_mould') {
      return {
        metal: String(metaDraft.metal || 'Gold').trim(),
        wax_wt: Number(metaDraft.wax_wt || 0) || 0,
        pcs: Math.max(1, Number(metaDraft.pcs || 1) || 1),
        notes: String(metaDraft.notes || '').trim(),
      };
    }
    if (masterType === 'labour_type') {
      return {
        basis: String(metaDraft.basis || 'FIXED').toUpperCase(),
        default_rate: Number(metaDraft.default_rate || 0) || 0,
      };
    }
    if (masterType === 'process_code') {
      return {
        allowed_loss_pct: Number(metaDraft.allowed_loss_pct || 0) || 0,
        default_labour_rate: Number(metaDraft.default_labour_rate || 0) || 0,
        requires_qc: Boolean(metaDraft.requires_qc),
      };
    }
    return {};
  };

  const handleQuickCreateSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canCreate) {
      setQuickModalOpen(false);
      raisePermissionDenied();
      return;
    }
    const cleanLabel = newLabel.trim();
    if (!cleanLabel) {
      setError('Display Name / Label is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payloadCode = newCode.trim() || cleanLabel;
      const res = await apiRequest('/masters', {
        method: 'POST',
        body: JSON.stringify({
          module_key: moduleKey,
          master_type: masterType,
          code: payloadCode,
          label: cleanLabel,
          meta: sanitizeMetaForSubmit(),
        }),
      });
      if (res?.success && res.master) {
        invalidateMastersCache();
        setMasters((prev) => [...prev, res.master]);
        setNewLabel('');
        setNewCode('');
        setSearch('');
        setQuickModalOpen(false);
        if (onCreated) onCreated(res.master);
        if (!clearAfterSelect && onChange) {
          onChange(res.master.code, res.master);
        } else if (clearAfterSelect && onChange) {
          onChange(res.master.code, res.master);
        }
      }
    } catch (err) {
      if (err?.status === 403 || String(err?.message || '').toLowerCase().includes('forbidden')) {
        setQuickModalOpen(false);
        raisePermissionDenied();
      } else {
        setError(err.message || `Failed to create ${resolvedMasterName}.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const displayText = selectedMaster
    ? displayCodeWithLabel && selectedMaster.code !== selectedMaster.label
      ? `${selectedMaster.code} — ${selectedMaster.label}`
      : selectedMaster.label
    : String(value || '').trim() || placeholder;

  const isLegacyArchived = Boolean(selectedMaster && selectedMaster.is_active === false);

  return (
    <div
      ref={wrapRef}
      onKeyDown={handleKeyDown}
      data-master-select={`${moduleKey}:${masterType}`}
      className={`relative ${className}`}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setOpen((o) => !o)}
          onKeyDown={handleKeyDown}
          title={
            !disabled && !forceReadOnly && !itemsOverride
              ? `Focus & press Insert key to Quick-Create ${resolvedMasterName}`
              : undefined
          }
          className={`flex-1 min-w-0 bg-white border border-neutral-200 text-left flex items-center justify-between gap-1.5 focus:outline-none focus:border-amber-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
            compact
              ? 'h-[30px] px-2 py-1 rounded-lg text-[11px]'
              : 'px-3 py-2 rounded-xl text-xs'
          } ${!value ? 'text-neutral-400' : 'text-neutral-800'}`}
        >
          <span className="truncate">
            {displayText}
            {isLegacyArchived ? ' (Archived)' : ''}
          </span>
          <ChevronDown className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-neutral-400 shrink-0`} />
        </button>

        {showQuickCreateButton && !forceReadOnly && !itemsOverride && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerQuickCreate();
            }}
            data-quick-create-btn={`${moduleKey}:${masterType}`}
            title={`Quick-Create ${resolvedMasterName} (Shortcut: Insert)`}
            className="shrink-0 w-8 h-[34px] rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-amber-50 hover:border-amber-300 text-neutral-600 hover:text-amber-800 flex items-center justify-center cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Hidden input to participate cleanly in HTML required form validation if needed */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value || ''}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuPortalRef}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              transform: menuPos.openUpward ? 'translateY(-100%)' : 'none',
            }}
            className="bg-white border border-neutral-200 rounded-xl shadow-2xl z-[85] min-w-[220px] max-w-[340px] overflow-hidden"
          >
            <div className="p-2 border-b border-neutral-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Search (press Insert to create)..."
                  className="w-full pl-7 pr-6 py-1.5 bg-neutral-50 border border-neutral-200 rounded-lg text-xs focus:outline-none focus:border-amber-700"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-neutral-50 text-xs">
              {allowEmpty && (
                <button
                  type="button"
                  onClick={() => handleSelect(null)}
                  className="w-full px-3 py-2 text-left text-neutral-500 hover:bg-neutral-50 flex items-center justify-between cursor-pointer"
                >
                  <span>{emptyLabel}</span>
                  {!value && <Check className="w-3.5 h-3.5 text-amber-700" />}
                </button>
              )}

              {filteredItems.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-neutral-400">No record</div>
              ) : (
                filteredItems.map((m) => {
                  const isSelected =
                    String(m.code || '').toLowerCase() === String(value || '').toLowerCase() ||
                    String(m.label || '').toLowerCase() === String(value || '').toLowerCase();
                  return (
                    <button
                      key={m.id || m.code}
                      type="button"
                      onClick={() => handleSelect(m)}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-amber-50/70 cursor-pointer ${
                        isSelected ? 'bg-amber-50 font-medium text-amber-900' : 'text-neutral-800'
                      }`}
                    >
                      <div className="min-w-0 truncate">
                        <span>{m.label}</span>
                        {m.code !== m.label && (
                          <span className="ml-1.5 text-[10px] font-mono text-neutral-400">({m.code})</span>
                        )}
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            {!forceReadOnly && !itemsOverride && (
              <div className="border-t border-neutral-200 bg-neutral-50/90 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] text-neutral-500">
                <span className="truncate">Quick-create {resolvedMasterName}</span>
                <kbd className="px-1.5 py-0.5 font-mono rounded bg-white border border-neutral-200 text-neutral-700 shrink-0">
                  Insert
                </kbd>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Standalone Permission Denied Toast Portal */}
      {deniedToast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="alert"
            className="fixed top-5 right-5 z-[110] max-w-md bg-rose-700 text-white px-4 py-3 rounded-xl shadow-2xl border border-rose-500 flex items-start gap-2.5 text-xs"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium leading-snug">{deniedToast}</div>
            <button
              type="button"
              onClick={() => setDeniedToast('')}
              className="text-rose-200 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>,
          document.body
        )}

      {/* Quick-Create Master Modal Overlay (Portal keeps parent SKU form state intact & avoids nested <form>) */}
      {quickModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-md w-full overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
                <div>
                  <h4 className="text-sm font-semibold text-neutral-900">
                    Quick-Create {resolvedMasterName}
                  </h4>
                  <p className="text-[11px] text-neutral-500">
                    Adds directly to Master Registry &amp; auto-selects without clearing your SKU form
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickModalOpen(false)}
                  className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleQuickCreateSubmit} className="p-5 space-y-3 text-xs">
                {error && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                    Display Name / Label *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder={`Enter ${resolvedMasterName} name`}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                    Master Code (optional — auto-normalized from label if empty)
                  </label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="e.g. MLD-NEW-108 or leave blank"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                  />
                </div>

                {masterType === 'stone_master' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-neutral-100">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Stone Type</label>
                      <input
                        type="text"
                        value={metaDraft.stone_type || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, stone_type: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Shape</label>
                      <input
                        type="text"
                        value={metaDraft.shape || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, shape: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Color</label>
                      <input
                        type="text"
                        value={metaDraft.color || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, color: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Clarity / Quality</label>
                      <input
                        type="text"
                        value={metaDraft.quality || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, quality: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Wt / Pc (ct)</label>
                      <input
                        type="number"
                        step="0.001"
                        value={metaDraft.wt_per_pcs || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, wt_per_pcs: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Rate / ct</label>
                      <input
                        type="number"
                        value={metaDraft.setting_rate || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, setting_rate: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                )}

                {masterType === 'component_master' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-neutral-100">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Metal</label>
                      <input
                        type="text"
                        value={metaDraft.metal || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, metal: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Purity</label>
                      <input
                        type="text"
                        value={metaDraft.purity || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, purity: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Wt (g)</label>
                      <input
                        type="number"
                        step="0.001"
                        value={metaDraft.weight || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, weight: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Rate In</label>
                      <select
                        value={metaDraft.rate_in || 'WEIGHT_G'}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, rate_in: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                      >
                        {COMPONENT_RATE_IN_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Rate</label>
                      <input
                        type="number"
                        value={metaDraft.rate || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, rate: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                )}

                {masterType === 'die_mould' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-neutral-100">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Metal / Alloy</label>
                      <input
                        type="text"
                        value={metaDraft.metal || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, metal: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Wax Wt (g)</label>
                      <input
                        type="number"
                        step="0.001"
                        value={metaDraft.wax_wt || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, wax_wt: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Cavity Pcs</label>
                      <input
                        type="number"
                        min="1"
                        value={metaDraft.pcs || '1'}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, pcs: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Cavity Notes</label>
                      <input
                        type="text"
                        value={metaDraft.notes || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, notes: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                {masterType === 'labour_type' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-neutral-100">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Charge Basis</label>
                      <select
                        value={metaDraft.basis || 'FIXED'}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, basis: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                      >
                        {LABOUR_BASIS_OPTIONS.map((b) => (
                          <option key={b.value} value={b.value}>{b.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Rate</label>
                      <input
                        type="number"
                        value={metaDraft.default_rate || ''}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, default_rate: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                )}

                {masterType === 'process_code' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-neutral-100 items-center">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Allowed Loss %</label>
                      <input
                        type="number"
                        step="0.1"
                        value={metaDraft.allowed_loss_pct ?? '1.0'}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, allowed_loss_pct: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-1">Default Labour Rate</label>
                      <input
                        type="number"
                        value={metaDraft.default_labour_rate ?? '0'}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, default_labour_rate: e.target.value }))}
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                      />
                    </div>
                    <label className="col-span-2 inline-flex items-center gap-2 text-neutral-700 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(metaDraft.requires_qc)}
                        onChange={(e) => setMetaDraft((p) => ({ ...p, requires_qc: e.target.checked }))}
                        className="accent-amber-700"
                      />
                      <span>Requires QC Inspection Gate</span>
                    </label>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() => setQuickModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Create & Select'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
