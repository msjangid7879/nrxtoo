import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Edit3,
  MessageSquare,
  Plus,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import {
  FMS_ACTION_TYPES,
  FMS_ORIGIN_FILTERS,
  FMS_ROLE_OPTIONS,
  FMS_TRIGGER_EVENTS,
} from '../../utils/fmsAutomationRules.js';

const EMPTY_RULE = {
  id: null,
  name: '',
  event_type: 'INVENTORY_STOCK_IN',
  is_active: true,
  category_filter: 'ALL',
  origin_filter: 'ALL',
  min_value: '',
  min_weight: '',
  actions: ['NOTIFY'],
  notify_roles: ['ADMIN'],
  notify_user_ids: [],
  chat_room_id: '',
  approver_roles: ['ADMIN'],
  approver_user_ids: [],
  assign_owner_id: '',
  assign_owner_name: '',
  assign_role: 'STAFF',
  sla_hours: 24,
  flow_id: '',
};

const CATEGORY_OPTIONS = [
  'ALL',
  'Jewellery',
  'Stones',
  'Metals & Components',
  'Tools & Equipment',
  'Client Order',
  'Stock',
  'CAD',
  'Casting',
  'Filing',
  'Setting',
  'Polishing',
  'QC',
  'HALLMARKING',
];

export const FmsTriggersPanel = ({
  canCreate = true,
  canUpdate = true,
  canDelete = false,
  onNotify,
}) => {
  const [bootstrap, setBootstrap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_RULE);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/fms/triggers/bootstrap');
      if (res.success) setBootstrap(res);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load automation triggers.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const rules = bootstrap?.rules || [];
  const users = bootstrap?.users || [];
  const chatRooms = bootstrap?.chat_rooms || [];
  const flows = bootstrap?.flows || [];
  const eventsCatalog = bootstrap?.events_catalog || FMS_TRIGGER_EVENTS;

  const toggleArrayVal = (field, val) => {
    setForm((prev) => {
      const list = Array.isArray(prev[field]) ? prev[field] : [];
      return {
        ...prev,
        [field]: list.includes(val) ? list.filter((x) => x !== val) : [...list, val],
      };
    });
  };

  const handleOpenNew = () => {
    setForm({ ...EMPTY_RULE });
    setFormOpen(true);
  };

  const handleOpenEdit = (rule) => {
    setForm({
      ...EMPTY_RULE,
      ...rule,
      min_value: Number(rule.min_value || 0) > 0 ? String(rule.min_value) : '',
      min_weight: Number(rule.min_weight || 0) > 0 ? String(rule.min_weight) : '',
      actions: Array.isArray(rule.actions) ? rule.actions : [],
      notify_roles: Array.isArray(rule.notify_roles) ? rule.notify_roles : [],
      notify_user_ids: Array.isArray(rule.notify_user_ids) ? rule.notify_user_ids : [],
      approver_roles: Array.isArray(rule.approver_roles) ? rule.approver_roles : [],
      approver_user_ids: Array.isArray(rule.approver_user_ids) ? rule.approver_user_ids : [],
    });
    setFormOpen(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      onNotify?.('Rule name is required.', 'error');
      return;
    }
    if (!form.actions || form.actions.length === 0) {
      onNotify?.('Select at least one action (Notify, Approval Gate, or Assign Owner).', 'error');
      return;
    }
    setSaving(true);
    try {
      const endpoint = form.id ? `/fms/triggers/${form.id}` : '/fms/triggers';
      const method = form.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({
          ...form,
          min_value: Number(form.min_value || 0),
          min_weight: Number(form.min_weight || 0),
          sla_hours: Number(form.sla_hours || 24),
        }),
      });
      if (res.success) {
        onNotify?.(res.message || 'Trigger rule saved.');
        setFormOpen(false);
        await loadAll();
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to save trigger rule.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rule) => {
    if (!canUpdate) return;
    try {
      const res = await apiRequest(`/fms/triggers/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !rule.is_active }),
      });
      if (res.success) {
        await loadAll();
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to toggle rule.', 'error');
    }
  };

  const handleDeleteRule = async (rule) => {
    if (!canDelete) return;
    if (!window.confirm(`Delete FMS rule "${rule.name}"?`)) return;
    try {
      const res = await apiRequest(`/fms/triggers/${rule.id}`, { method: 'DELETE' });
      if (res.success) {
        onNotify?.('Automation rule deleted.');
        await loadAll();
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to delete rule.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Triggers &amp; Actions Builder</h2>
            <p className="text-xs text-neutral-500">
              Automate alerts, Chats messages, approval pauses, and SLA owner assignments on live shop events.
            </p>
          </div>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={handleOpenNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Trigger Rule</span>
          </button>
        )}
      </div>

      {formOpen && (
        <form
          onSubmit={handleSaveRule}
          className="bg-white border border-amber-200 rounded-2xl p-5 space-y-5 text-xs"
        >
          <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
            <h3 className="text-sm font-semibold text-neutral-900">
              {form.id ? 'Edit Automation Rule' : 'Create Trigger Rule'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1. Trigger Event & Basic Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Rule Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Confirm High-Value Custom Order"
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Domain Event *</label>
              <select
                value={form.event_type}
                onChange={(e) => setForm((p) => ({ ...p, event_type: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
              >
                {eventsCatalog.map((ev) => (
                  <option key={ev.key} value={ev.key}>
                    {ev.label} ({ev.module})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Category / Stage Filter</label>
              <select
                value={form.category_filter}
                onChange={(e) => setForm((p) => ({ ...p, category_filter: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Origin Filter</label>
              <select
                value={form.origin_filter}
                onChange={(e) => setForm((p) => ({ ...p, origin_filter: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
              >
                {FMS_ORIGIN_FILTERS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Min Value (₹ Threshold)</label>
              <input
                type="number"
                min="0"
                step="100"
                value={form.min_value}
                onChange={(e) => setForm((p) => ({ ...p, min_value: e.target.value }))}
                placeholder="0 (Any)"
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Min Weight (g Threshold)</label>
              <input
                type="number"
                min="0"
                step="0.001"
                value={form.min_weight}
                onChange={(e) => setForm((p) => ({ ...p, min_weight: e.target.value }))}
                placeholder="0 (Any)"
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
              />
            </div>
          </div>

          {/* 2. Multi-Select Actions */}
          <div className="space-y-3 pt-3 border-t border-neutral-100">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
              Actions (Multi-Select)
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {FMS_ACTION_TYPES.map((act) => {
                const checked = form.actions.includes(act.key);
                return (
                  <button
                    key={act.key}
                    type="button"
                    onClick={() => toggleArrayVal('actions', act.key)}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      checked ? 'border-amber-700 bg-amber-50/70' : 'border-neutral-200 bg-neutral-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-neutral-900">{act.label}</span>
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center ${
                          checked ? 'bg-amber-700 border-amber-700 text-white' : 'border-neutral-300 bg-white'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-1">{act.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Action Config Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {form.actions.includes('NOTIFY') && (
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3">
                <div className="flex items-center gap-1.5 font-semibold text-neutral-900">
                  <Bell className="w-3.5 h-3.5 text-amber-700" />
                  <span>Notification &amp; Chats Targets</span>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Target Roles</span>
                  <div className="flex flex-wrap gap-1.5">
                    {FMS_ROLE_OPTIONS.map((r) => (
                      <label key={r.code} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-neutral-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.notify_roles.includes(r.code)}
                          onChange={() => toggleArrayVal('notify_roles', r.code)}
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Target Specific Users</span>
                  <div className="max-h-24 overflow-y-auto bg-white border border-neutral-200 rounded-lg p-1.5 space-y-1">
                    {users.map((u) => (
                      <label key={u.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.notify_user_ids.includes(u.user_id)}
                          onChange={() => toggleArrayVal('notify_user_ids', u.user_id)}
                        />
                        <span className="truncate">{u.full_name} ({u.role})</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                    <MessageSquare className="w-3 h-3 inline mr-1 text-amber-700" />
                    Optional Chats Room
                  </label>
                  <select
                    value={form.chat_room_id}
                    onChange={(e) => setForm((p) => ({ ...p, chat_room_id: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value="">In-App Alerts Only</option>
                    {chatRooms.map((cr) => (
                      <option key={cr.id} value={cr.id}>
                        {cr.room_type === 'group' ? '[Group] ' : '[DM] '}
                        {cr.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {form.actions.includes('REQUIRE_APPROVAL') && (
              <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-3">
                <div className="flex items-center gap-1.5 font-semibold text-neutral-900">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                  <span>Confirmation Gate Approvers</span>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Authorized Roles</span>
                  <div className="flex flex-wrap gap-1.5">
                    {FMS_ROLE_OPTIONS.map((r) => (
                      <label key={r.code} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.approver_roles.includes(r.code)}
                          onChange={() => toggleArrayVal('approver_roles', r.code)}
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Specific Approvers</span>
                  <div className="max-h-24 overflow-y-auto bg-white border border-amber-200 rounded-lg p-1.5 space-y-1">
                    {users.map((u) => (
                      <label key={u.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.approver_user_ids.includes(u.user_id)}
                          onChange={() => toggleArrayVal('approver_user_ids', u.user_id)}
                        />
                        <span className="truncate">{u.full_name} ({u.role})</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {form.actions.includes('ASSIGN_OWNER') && (
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3">
                <div className="flex items-center gap-1.5 font-semibold text-neutral-900">
                  <UserCheck className="w-3.5 h-3.5 text-amber-700" />
                  <span>Next Owner &amp; SLA</span>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Assign User</label>
                  <select
                    value={form.assign_owner_id}
                    onChange={(e) => {
                      const u = users.find((x) => x.user_id === e.target.value);
                      setForm((p) => ({
                        ...p,
                        assign_owner_id: e.target.value,
                        assign_owner_name: u ? u.full_name : '',
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value="">Any Role Member</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.user_id}>
                        {u.full_name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Owner Role</label>
                    <select
                      value={form.assign_role}
                      onChange={(e) => setForm((p) => ({ ...p, assign_role: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white"
                    >
                      {FMS_ROLE_OPTIONS.map((r) => (
                        <option key={r.code} value={r.code}>{r.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">SLA (Hours)</label>
                    <input
                      type="number"
                      min="1"
                      value={form.sla_hours}
                      onChange={(e) => setForm((p) => ({ ...p, sla_hours: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono bg-white"
                    />
                  </div>
                </div>
                {flows.length > 0 && (
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Optional Linked Flow</label>
                    <select
                      value={form.flow_id}
                      onChange={(e) => setForm((p) => ({ ...p, flow_id: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                    >
                      <option value="">None</option>
                      {flows.map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 bg-white text-neutral-700 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : form.id ? 'Update Rule' : 'Save Trigger Rule'}
            </button>
          </div>
        </form>
      )}

      {/* Existing Rules List */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-neutral-400">Loading trigger rules...</div>
        ) : rules.length === 0 ? (
          <div className="py-12 text-center text-xs text-neutral-400">No record</div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {rules.map((r) => {
              const evMeta = eventsCatalog.find((e) => e.key === r.event_type);
              const acts = Array.isArray(r.actions) ? r.actions : [];
              return (
                <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50/70">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-neutral-900">{r.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                        {evMeta?.label || r.event_type}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          r.is_active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                        }`}
                      >
                        {r.is_active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                      <span>Actions: <strong className="text-neutral-800">{acts.join(', ')}</strong></span>
                      {r.category_filter && r.category_filter !== 'ALL' && <span>• Cat: {r.category_filter}</span>}
                      {r.origin_filter && r.origin_filter !== 'ALL' && <span>• Origin: {r.origin_filter}</span>}
                      {Number(r.min_value || 0) > 0 && <span>• Min ₹{Number(r.min_value).toLocaleString()}</span>}
                      {Number(r.min_weight || 0) > 0 && <span>• Min {r.min_weight}g</span>}
                    </div>
                    <AuditBadge variant="inline" record={r} />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-xs">
                    {canUpdate && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(r)}
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                        >
                          {r.is_active ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(r)}
                          className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(r)}
                        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
