import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  BookUser,
  ArrowUpDown,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import {
  MASTER_TYPES_REGISTRY,
  MODULE_PERMISSIONS_REGISTRY,
  checkMasterPermission,
  checkTabPermission,
} from '../config/modulePermissionsConfig.js';
import { apiRequest } from '../services/api.js';
import { invalidateMastersCache } from '../utils/mastersClient.js';
import { AuditBadge } from './AuditBadge.jsx';

export const MastersManagerPanel = ({ fixedModuleKey = null, compact = false }) => {
  const { user } = useAuth();

  const availableModules = useMemo(() => {
    const keys = fixedModuleKey ? [fixedModuleKey] : Object.keys(MASTER_TYPES_REGISTRY);
    return keys
      .map((mk) => {
        const modMeta = MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === mk);
        const readableTypes = (MASTER_TYPES_REGISTRY[mk] || []).filter((mt) =>
          checkMasterPermission({ user, moduleKey: mk, masterType: mt.key, action: 'master_read' })
        );
        return {
          key: mk,
          label: modMeta?.label || mk.toUpperCase(),
          types: readableTypes,
        };
      })
      .filter((m) => m.types.length > 0);
  }, [fixedModuleKey, user]);

  const [selectedModule, setSelectedModule] = useState(() => availableModules[0]?.key || 'inventory');
  const [selectedType, setSelectedType] = useState(() => availableModules[0]?.types[0]?.key || '');

  useEffect(() => {
    if (!availableModules.some((m) => m.key === selectedModule)) {
      const firstMod = availableModules[0];
      if (firstMod) {
        setSelectedModule(firstMod.key);
        setSelectedType(firstMod.types[0]?.key || '');
      }
    }
  }, [availableModules, selectedModule]);

  const currentModuleObj = availableModules.find((m) => m.key === selectedModule) || availableModules[0];
  useEffect(() => {
    if (currentModuleObj && !currentModuleObj.types.some((t) => t.key === selectedType)) {
      setSelectedType(currentModuleObj.types[0]?.key || '');
    }
  }, [currentModuleObj, selectedType]);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(true);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editCode, setEditCode] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [conflictArchiveRow, setConflictArchiveRow] = useState(null);

  const canCreate = checkMasterPermission({
    user,
    moduleKey: selectedModule,
    masterType: selectedType,
    action: 'master_create',
  });
  const canUpdate = checkMasterPermission({
    user,
    moduleKey: selectedModule,
    masterType: selectedType,
    action: 'master_update',
  });
  const canDelete = checkMasterPermission({
    user,
    moduleKey: selectedModule,
    masterType: selectedType,
    action: 'master_delete',
  });
  const canOpenAccountMaster = checkTabPermission({
    user,
    moduleKey: 'admin',
    tabKey: 'accounts',
    action: 'read',
  });
  const canOpenDataMigration = checkTabPermission({
    user,
    moduleKey: 'admin',
    tabKey: 'data-migration',
    action: 'read',
  });

  const notify = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadRows = async () => {
    if (!selectedModule || !selectedType) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setConflictArchiveRow(null);
    try {
      const res = await apiRequest(
        `/masters?module_key=${encodeURIComponent(selectedModule)}&master_type=${encodeURIComponent(
          selectedType
        )}&include_inactive=${includeArchived ? 'true' : 'false'}&with_usage=true`
      );
      if (res?.success) {
        setRows(res.masters || []);
      }
    } catch (err) {
      notify(err.message || 'Failed to load masters.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRows();
  }, [selectedModule, selectedType, includeArchived]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows || []).filter((r) => {
      if (!q) return true;
      return (
        String(r.label || '').toLowerCase().includes(q) ||
        String(r.code || '').toLowerCase().includes(q)
      );
    });
  }, [rows, search]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    setCreating(true);
    try {
      const res = await apiRequest('/masters', {
        method: 'POST',
        body: JSON.stringify({
          module_key: selectedModule,
          master_type: selectedType,
          code: newCode.trim() || newLabel.trim(),
          label: newLabel.trim(),
        }),
      });
      if (res?.success) {
        setNewCode('');
        setNewLabel('');
        invalidateMastersCache();
        notify(`Added '${res.master.label}'.`);
        await loadRows();
      }
    } catch (err) {
      notify(err.message || 'Failed to create master.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (row) => {
    if (!editLabel.trim()) return;
    try {
      const res = await apiRequest(`/masters/${row.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          code: editCode.trim() || row.code,
          label: editLabel.trim(),
        }),
      });
      if (res?.success) {
        setEditingId(null);
        invalidateMastersCache();
        notify('Master updated.');
        await loadRows();
      }
    } catch (err) {
      notify(err.message || 'Failed to update master.', 'error');
    }
  };

  const handleToggleArchive = async (row) => {
    try {
      const nextActive = !row.is_active;
      await apiRequest(`/masters/${row.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: nextActive }),
      });
      setConflictArchiveRow(null);
      invalidateMastersCache();
      notify(nextActive ? `Restored '${row.label}'.` : `Archived '${row.label}'.`);
      await loadRows();
    } catch (err) {
      notify(err.message || 'Failed to update status.', 'error');
    }
  };

  const handleDelete = async (row) => {
    setConflictArchiveRow(null);
    try {
      await apiRequest(`/masters/${row.id}`, { method: 'DELETE' });
      invalidateMastersCache();
      notify(`Deleted '${row.label}'.`);
      await loadRows();
    } catch (err) {
      const msg = err.message || 'Failed to delete master.';
      if (msg.toLowerCase().includes('in use') || msg.toLowerCase().includes('referenced by')) {
        setConflictArchiveRow(row);
      }
      notify(msg, 'error');
    }
  };

  const handleMove = async (index, delta) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= filteredRows.length || search.trim()) return;
    const reordered = [...filteredRows];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setRows(reordered);
    try {
      await apiRequest('/masters/reorder', {
        method: 'PUT',
        body: JSON.stringify({
          module_key: selectedModule,
          master_type: selectedType,
          ordered_ids: reordered.map((r) => r.id),
        }),
      });
      invalidateMastersCache();
    } catch (err) {
      notify(err.message || 'Failed to save order.', 'error');
      await loadRows();
    }
  };

  const handleRestoreDefaults = async () => {
    try {
      const res = await apiRequest('/masters/restore-defaults', {
        method: 'POST',
        body: JSON.stringify({ module_key: selectedModule }),
      });
      invalidateMastersCache();
      notify(res.message || 'Defaults restored.');
      await loadRows();
    } catch (err) {
      notify(err.message || 'Failed to restore defaults.', 'error');
    }
  };

  if (availableModules.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-neutral-200 p-8 text-center text-xs text-neutral-500">
        No readable master registries assigned to your role.
      </div>
    );
  }

  const activeTypeDef = currentModuleObj?.types.find((t) => t.key === selectedType);

  return (
    <div className={compact ? 'space-y-4' : 'bg-white rounded-2xl border border-neutral-200 p-5 space-y-5'}>
      {/* Module Selector (Admin Panel shows all 9 modules) */}
      {!fixedModuleKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100">
          <div className="flex flex-wrap gap-1.5">
            {availableModules.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedModule(m.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                  selectedModule === m.key
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {canOpenAccountMaster && (
              <Link
                to="/admin?tab=accounts"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-900"
              >
                <BookUser className="w-3.5 h-3.5" />
                <span>Account Master</span>
              </Link>
            )}
            {canOpenDataMigration && (
              <Link
                to="/admin?tab=data-migration"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-800"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Data Import &amp; Export</span>
              </Link>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Module Defaults</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Master Type Tabs */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {(currentModuleObj?.types || []).map((mt) => (
            <button
              key={mt.key}
              type="button"
              onClick={() => setSelectedType(mt.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                selectedType === mt.key
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100'
              }`}
            >
              {mt.label}
            </button>
          ))}
        </div>
        {activeTypeDef?.description && (
          <p className="text-[11px] text-neutral-500">{activeTypeDef.description}</p>
        )}
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'error' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <span>{feedback.text}</span>
          </span>
          {conflictArchiveRow && canUpdate && conflictArchiveRow.is_active && (
            <button
              type="button"
              onClick={() => handleToggleArchive(conflictArchiveRow)}
              className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
            >
              Archive Instead
            </button>
          )}
        </div>
      )}

      {/* Search + Inline Add Master Form */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${activeTypeDef?.label || 'masters'}...`}
            className="w-full pl-8 pr-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
          />
        </div>

        <div className="flex items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 text-neutral-600 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="accent-amber-700"
            />
            <span>Show Archived</span>
          </label>
          <button
            type="button"
            onClick={loadRows}
            className="p-2 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh masters"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {canCreate && (
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-neutral-50 border border-neutral-200 rounded-xl p-3 text-xs">
          <div className="sm:col-span-5">
            <input
              type="text"
              required
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={`New ${activeTypeDef?.label || 'Master'} Label *`}
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-4">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Normalized Code (optional)"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-lg font-mono"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={creating}
              className="w-full h-full py-2 px-3 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creating ? 'Adding...' : 'Add Master'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Masters Table */}
      <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                {canUpdate && <th className="py-2.5 px-3 w-16">Order</th>}
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Label</th>
                <th className="py-2.5 px-3 text-center">Usage</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Audit</th>
                {(canUpdate || canDelete) && <th className="py-2.5 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-neutral-400">
                    Loading masters...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-neutral-400">
                    No record
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const isEditing = editingId === row.id;
                  const usage = Number(row.usage_count || 0);
                  return (
                    <tr key={row.id} className={!row.is_active ? 'bg-neutral-50/70 opacity-75' : 'hover:bg-neutral-50/60'}>
                      {canUpdate && (
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0 || Boolean(search.trim())}
                              onClick={() => handleMove(idx, -1)}
                              className="p-1 text-neutral-400 hover:text-neutral-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === filteredRows.length - 1 || Boolean(search.trim())}
                              onClick={() => handleMove(idx, 1)}
                              className="p-1 text-neutral-400 hover:text-neutral-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      )}
                      <td className="py-2.5 px-4 font-mono font-semibold text-neutral-800">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            className="w-full px-2 py-1 border border-neutral-300 rounded font-mono"
                          />
                        ) : (
                          row.code
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-neutral-900 font-medium">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            className="w-full px-2 py-1 border border-neutral-300 rounded"
                          />
                        ) : (
                          row.label
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          title={
                            usage > 0
                              ? `In use by: ${row.usage_summary || `${usage} record(s)`}. Archive / mark Inactive instead.`
                              : 'Not referenced — safe to delete'
                          }
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-mono ${
                            usage > 0
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-neutral-100 text-neutral-500'
                          }`}
                        >
                          {usage}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            row.is_active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                          }`}
                        >
                          {row.is_active ? 'Active' : 'Archived'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <AuditBadge variant="table" record={row} />
                      </td>
                      {(canUpdate || canDelete) && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(row)}
                                className="inline-flex items-center gap-1 px-2 py-1 bg-amber-700 text-white rounded-lg cursor-pointer"
                              >
                                <Check className="w-3 h-3" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2 py-1 text-neutral-500 hover:bg-neutral-100 rounded-lg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              {canUpdate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(row.id);
                                    setEditCode(row.code);
                                    setEditLabel(row.label);
                                  }}
                                  className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg cursor-pointer"
                                  title="Edit Master"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canUpdate && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleArchive(row)}
                                  className="px-2 py-1 text-[11px] font-medium border border-neutral-200 rounded-lg hover:bg-neutral-100 text-neutral-700 inline-flex items-center gap-1 cursor-pointer"
                                  title={row.is_active ? 'Archive Master' : 'Restore Master'}
                                >
                                  <Archive className="w-3 h-3" />
                                  <span>{row.is_active ? 'Archive' : 'Restore'}</span>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={usage > 0}
                                  onClick={() => handleDelete(row)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                  title={
                                    usage > 0
                                      ? `Cannot delete '${row.label}': in use by ${row.usage_summary || `${usage} record(s)`}. Archive / mark Inactive instead.`
                                      : 'Delete Master'
                                  }
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
