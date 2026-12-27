import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { useModulePermissions } from '../hooks/usePermission.js';
import { getModuleMasterTypes } from '../config/modulePermissionsConfig.js';
import { apiRequest } from '../services/api.js';
import {
  MASTERS_UPDATED_EVENT,
  fetchAllShopMasters,
  invalidateMastersCache,
} from '../utils/mastersClient.js';

/**
 * Searchable Master-backed combobox enforcing normalized codes/labels and permission-gated inline creation.
 */
export const MasterSelect = ({
  moduleKey,
  masterType,
  value = '',
  onChange,
  placeholder = 'Select...',
  className = '',
  disabled = false,
  required = false,
  allowEmpty = false,
  emptyLabel = 'None / Auto',
  itemsOverride = null,
  forceReadOnly = false,
  displayCodeWithLabel = false,
}) => {
  const { canMaster } = useModulePermissions(moduleKey);
  const canRead = forceReadOnly ? true : canMaster(masterType, 'master_read', moduleKey);
  const canCreate = !forceReadOnly && !itemsOverride && canMaster(masterType, 'master_create', moduleKey);

  const [masters, setMasters] = useState([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newCode, setNewCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const wrapRef = useRef(null);

  const fallbackDefaults = useMemo(() => {
    const defs = getModuleMasterTypes(moduleKey).find((m) => m.key === masterType)?.defaults || [];
    return defs.map((d, idx) => ({
      id: `def-${moduleKey}-${masterType}-${idx}`,
      code: d.code,
      label: d.label,
      meta: d.meta || {},
      is_active: true,
      sort_order: d.sort_order || idx + 1,
    }));
  }, [moduleKey, masterType]);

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
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
        setCreating(false);
        setError('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const activeItems = useMemo(
    () =>
      (masters || [])
        .filter((m) => m.is_active !== false)
        .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)),
    [masters]
  );

  const selectedMaster = useMemo(() => {
    const valStr = String(value ?? '').trim();
    if (!valStr) return null;
    return (
      (masters || []).find(
        (m) =>
          String(m.code || '').toLowerCase() === valStr.toLowerCase() ||
          String(m.label || '').toLowerCase() === valStr.toLowerCase()
      ) || null
    );
  }, [masters, value]);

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
    setCreating(false);
    setSearch('');
    if (onChange) {
      onChange(item ? item.code : '', item || null);
    }
  };

  const handleInlineCreate = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const cleanLabel = newLabel.trim();
    if (!cleanLabel) {
      setError('Enter a name / label.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest('/masters', {
        method: 'POST',
        body: JSON.stringify({
          module_key: moduleKey,
          master_type: masterType,
          code: newCode.trim() || cleanLabel,
          label: cleanLabel,
        }),
      });
      if (res?.success && res.master) {
        invalidateMastersCache();
        setMasters((prev) => [...prev, res.master]);
        setNewLabel('');
        setNewCode('');
        setCreating(false);
        setOpen(false);
        if (onChange) onChange(res.master.code, res.master);
      }
    } catch (err) {
      setError(err.message || 'Could not create master.');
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
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-left flex items-center justify-between gap-2 focus:outline-none focus:border-amber-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
          !value ? 'text-neutral-400' : 'text-neutral-800'
        }`}
      >
        <span className="truncate">
          {displayText}
          {isLegacyArchived ? ' (Archived)' : ''}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
      </button>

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

      {open && (
        <div className="absolute left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-xl shadow-xl z-50 min-w-[210px] overflow-hidden">
          <div className="p-2 border-b border-neutral-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search options..."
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

          {canCreate && (
            <div className="border-t border-neutral-200 bg-neutral-50/80 p-2">
              {!creating ? (
                <button
                  type="button"
                  onClick={() => {
                    setCreating(true);
                    setNewLabel(search.trim());
                    setNewCode('');
                    setError('');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ New Master{search.trim() ? `: "${search.trim()}"` : ''}</span>
                </button>
              ) : (
                <div className="space-y-1.5 text-[11px]">
                  {error && <p className="text-rose-600 font-medium">{error}</p>}
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Display Label *"
                    className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs"
                  />
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="Code (optional — defaults to label)"
                    className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg font-mono text-xs"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCreating(false);
                        setError('');
                      }}
                      className="px-2.5 py-1 text-neutral-600 hover:bg-neutral-200 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleInlineCreate}
                      className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {saving ? 'Adding...' : 'Add Master'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
