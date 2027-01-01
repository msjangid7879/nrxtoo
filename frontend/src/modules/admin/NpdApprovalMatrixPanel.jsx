import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { NPD_APPROVER_ROLE_OPTIONS } from '../../utils/npdFieldPolicy.js';

const buildBlankRule = (stage, stepOrder, overrides = {}) => ({
  id: `tmp-${stage}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  stage,
  step_order: stepOrder,
  step_name:
    overrides.step_name ||
    (stage === 'DESIGN' ? `Design Review Step ${stepOrder}` : `CAD Approval Step ${stepOrder}`),
  step_type: overrides.step_type || 'APPROVAL',
  approver_role_or_user: overrides.approver_role_or_user || (stage === 'DESIGN' ? 'DESIGNER' : 'ADMIN'),
  required: overrides.required !== undefined ? Boolean(overrides.required) : true,
  is_active: overrides.is_active !== undefined ? Boolean(overrides.is_active) : true,
});

const reindexSteps = (list) =>
  list.map((item, idx) => ({
    ...item,
    step_order: idx + 1,
  }));

export const NpdApprovalMatrixPanel = ({ onFeedback }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [designRules, setDesignRules] = useState([]);
  const [cadRules, setCadRules] = useState([]);
  const [users, setUsers] = useState([]);
  const [roleOptions, setRoleOptions] = useState(NPD_APPROVER_ROLE_OPTIONS);

  const emitToast = (msg, type = 'success') => {
    if (typeof onFeedback === 'function') onFeedback(msg, type);
  };

  const loadMatrix = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/manufacturing/npd/approval-matrix');
      if (res?.success) {
        setDesignRules(reindexSteps(res.design_rules || []));
        setCadRules(reindexSteps(res.cad_rules || []));
        setUsers(res.users || []);
        if (Array.isArray(res.approver_role_options) && res.approver_role_options.length > 0) {
          setRoleOptions(res.approver_role_options);
        }
      }
    } catch (err) {
      emitToast(err.message || 'Failed to load NPD Approval Matrix', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatrix();
  }, []);

  const pmFeasibilityRule = useMemo(
    () =>
      cadRules.find(
        (r) =>
          String(r.step_type || '').toUpperCase() === 'FEASIBILITY_CHECK' ||
          String(r.step_name || '').toLowerCase().includes('feasibility')
      ) || null,
    [cadRules]
  );

  const handleTogglePmFeasibility = (enabled) => {
    if (enabled) {
      if (pmFeasibilityRule) {
        setCadRules((prev) =>
          prev.map((r) => (r.id === pmFeasibilityRule.id ? { ...r, is_active: true } : r))
        );
      } else {
        setCadRules((prev) =>
          reindexSteps([
            ...prev,
            buildBlankRule('CAD', prev.length + 1, {
              step_name: 'Production Manager Feasibility Check',
              step_type: 'FEASIBILITY_CHECK',
              approver_role_or_user: 'PRODUCTION_MANAGER',
              required: true,
              is_active: true,
            }),
          ])
        );
      }
    } else if (pmFeasibilityRule) {
      setCadRules((prev) =>
        prev.map((r) => (r.id === pmFeasibilityRule.id ? { ...r, is_active: false } : r))
      );
    }
  };

  const handleAddStep = (stage) => {
    if (stage === 'DESIGN') {
      setDesignRules((prev) => reindexSteps([...prev, buildBlankRule('DESIGN', prev.length + 1)]));
    } else {
      setCadRules((prev) => reindexSteps([...prev, buildBlankRule('CAD', prev.length + 1)]));
    }
  };

  const handleUpdateStep = (stage, idx, patch) => {
    const setter = stage === 'DESIGN' ? setDesignRules : setCadRules;
    setter((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleMoveStep = (stage, idx, dir) => {
    const setter = stage === 'DESIGN' ? setDesignRules : setCadRules;
    setter((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return reindexSteps(copy);
    });
  };

  const handleRemoveStep = (stage, idx) => {
    const setter = stage === 'DESIGN' ? setDesignRules : setCadRules;
    setter((prev) => reindexSteps(prev.filter((_, i) => i !== idx)));
  };

  const handleSaveMatrix = async () => {
    setSaving(true);
    try {
      const res = await apiRequest('/manufacturing/npd/approval-matrix', {
        method: 'PUT',
        body: JSON.stringify({
          design_rules: reindexSteps(designRules),
          cad_rules: reindexSteps(cadRules),
        }),
      });
      if (res?.success) {
        setDesignRules(reindexSteps(res.design_rules || []));
        setCadRules(reindexSteps(res.cad_rules || []));
        emitToast(res.message || 'NPD approval chains saved.');
      }
    } catch (err) {
      emitToast(err.message || 'Failed to save NPD approval matrix', 'error');
    } finally {
      setSaving(false);
    }
  };

  const formatApproverDisplay = (val) => {
    if (!val) return 'Unassigned';
    if (String(val).startsWith('USER:')) {
      const uid = val.slice(5);
      const u = users.find((x) => x.id === uid || x.user_id === uid);
      return u ? `${u.full_name} (${u.user_id})` : val;
    }
    const opt = roleOptions.find((o) => o.value === val);
    return opt ? opt.label : val;
  };

  const renderStageTable = (stage, title, subtitle, list) => (
    <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-amber-700" />
            <span>{title}</span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600">
              {list.filter((r) => r.is_active !== false).length} active
            </span>
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => handleAddStep(stage)}
          className="px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add {stage === 'DESIGN' ? 'Design' : 'CAD'} Step</span>
        </button>
      </div>

      {list.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-neutral-500 space-y-1">
          <p className="font-medium text-neutral-700">No custom rules configured for {stage} stage.</p>
          <p className="text-[11px] text-neutral-400">
            There is no hardcoded chain. Requests will auto-advance past {stage} unless you add one or more approval steps above.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-neutral-100">
          {list.map((rule, idx) => {
            const isSpecificUser = String(rule.approver_role_or_user || '').startsWith('USER:');
            const isFeasibility =
              String(rule.step_type || '').toUpperCase() === 'FEASIBILITY_CHECK' ||
              String(rule.step_name || '').toLowerCase().includes('feasibility');

            return (
              <div
                key={rule.id || `${stage}-${idx}`}
                className={`px-5 py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs ${
                  rule.is_active === false ? 'bg-neutral-50/70 opacity-65' : ''
                }`}
              >
                {/* Step Order & Reorder */}
                <div className="lg:col-span-2 flex items-center gap-1.5">
                  <span className="w-7 h-7 rounded-lg bg-neutral-900 text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveStep(stage, idx, -1)}
                      className="p-1 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-600 disabled:opacity-35 cursor-pointer"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= list.length - 1}
                      onClick={() => handleMoveStep(stage, idx, 1)}
                      className="p-1 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-600 disabled:opacity-35 cursor-pointer"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Step Name & Type Badge */}
                <div className="lg:col-span-4 space-y-1">
                  <input
                    type="text"
                    value={rule.step_name || ''}
                    onChange={(e) => handleUpdateStep(stage, idx, { step_name: e.target.value })}
                    placeholder="Step Name"
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-medium focus:outline-none focus:border-amber-700"
                  />
                  {isFeasibility && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-medium">
                      <Wrench className="w-2.5 h-2.5" />
                      Feasibility Check Step
                    </span>
                  )}
                </div>

                {/* Approver Role or Specific User */}
                <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={isSpecificUser ? 'SPECIFIC_USER' : 'ROLE'}
                    onChange={(e) => {
                      if (e.target.value === 'SPECIFIC_USER') {
                        const firstUser = users[0];
                        handleUpdateStep(stage, idx, {
                          approver_role_or_user: firstUser ? `USER:${firstUser.id}` : 'ADMIN',
                        });
                      } else {
                        handleUpdateStep(stage, idx, {
                          approver_role_or_user: stage === 'CAD' ? 'PRODUCTION_MANAGER' : 'DESIGNER',
                        });
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                  >
                    <option value="ROLE">Department / Role</option>
                    <option value="SPECIFIC_USER">Specific Staff User</option>
                  </select>

                  {isSpecificUser ? (
                    <select
                      value={rule.approver_role_or_user || ''}
                      onChange={(e) =>
                        handleUpdateStep(stage, idx, { approver_role_or_user: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                    >
                      {users.length === 0 ? (
                        <option value="">No users found</option>
                      ) : (
                        users.map((u) => (
                          <option key={u.id} value={`USER:${u.id}`}>
                            {u.full_name} ({u.user_id})
                          </option>
                        ))
                      )}
                    </select>
                  ) : (
                    <select
                      value={rule.approver_role_or_user || ''}
                      onChange={(e) =>
                        handleUpdateStep(stage, idx, { approver_role_or_user: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                    >
                      {roleOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Required / Active / Delete */}
                <div className="lg:col-span-2 flex items-center justify-end gap-3">
                  <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-neutral-700">
                    <input
                      type="checkbox"
                      checked={rule.required !== false}
                      onChange={(e) => handleUpdateStep(stage, idx, { required: e.target.checked })}
                      className="accent-amber-700"
                    />
                    <span>Req</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-neutral-700">
                    <input
                      type="checkbox"
                      checked={rule.is_active !== false}
                      onChange={(e) => handleUpdateStep(stage, idx, { is_active: e.target.checked })}
                      className="accent-amber-700"
                    />
                    <span>Active</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRemoveStep(stage, idx)}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                    title="Remove Step"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const activeDesignPreview = designRules.filter((r) => r.is_active !== false);
  const activeCadPreview = cadRules.filter((r) => r.is_active !== false);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700" />
            <span>NPD Configurable Approval Matrix (RBAC)</span>
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Define tenant-specific approval chains for <strong>DESIGN</strong> and <strong>CAD</strong> stages. No hardcoded chain is enforced.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadMatrix}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleSaveMatrix}
            disabled={saving || loading}
            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving Matrix...' : 'Save Approval Matrix'}</span>
          </button>
        </div>
      </div>

      {/* Live Chain Preview */}
      <div className="bg-white rounded-2xl border border-neutral-200 px-5 py-4 space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
          Active Tenant Approval Chain Preview
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 font-medium">
            Draft Intake
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
          {activeDesignPreview.length === 0 ? (
            <span className="px-2.5 py-1 rounded-lg border border-dashed border-neutral-300 text-neutral-500">
              DESIGN: Auto-pass (0 rules)
            </span>
          ) : (
            activeDesignPreview.map((r, i) => (
              <React.Fragment key={`dp-${i}`}>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                  DESIGN #{i + 1}: {formatApproverDisplay(r.approver_role_or_user)}
                  {r.required === false ? ' (Opt)' : ''}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
              </React.Fragment>
            ))
          )}
          <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 font-medium">
            Stone / CAD Flow (STONE_FIRST or CAD_FIRST)
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
          {activeCadPreview.length === 0 ? (
            <span className="px-2.5 py-1 rounded-lg border border-dashed border-neutral-300 text-neutral-500">
              CAD: Auto-pass (0 rules)
            </span>
          ) : (
            activeCadPreview.map((r, i) => (
              <React.Fragment key={`cp-${i}`}>
                <span
                  className={`px-2.5 py-1 rounded-lg border font-medium ${
                    r.step_type === 'FEASIBILITY_CHECK'
                      ? 'bg-teal-50 border-teal-200 text-teal-900'
                      : 'bg-purple-50 border-purple-200 text-purple-900'
                  }`}
                >
                  CAD #{i + 1}: {r.step_type === 'FEASIBILITY_CHECK' ? 'PM Feasibility — ' : ''}
                  {formatApproverDisplay(r.approver_role_or_user)}
                  {r.required === false ? ' (Opt)' : ''}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
              </React.Fragment>
            ))
          )}
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Approved</span>
          </span>
        </div>
      </div>

      {/* DESIGN Stage Rules */}
      {renderStageTable(
        'DESIGN',
        'DESIGN Stage Approval Chain',
        'Evaluated when Designer or Merchandising submits a new NPD request or design revision.',
        designRules
      )}

      {/* Optional Production Manager Feasibility Check Toggle Card */}
      <div className="bg-teal-50/60 border border-teal-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-neutral-900 flex items-center gap-2">
              <span>Optional: Production Manager Feasibility Check (CAD Approval Stage)</span>
              {pmFeasibilityRule && pmFeasibilityRule.is_active !== false && (
                <span className="px-2 py-0.5 rounded-full bg-teal-700 text-white text-[10px]">
                  Enabled on CAD Step #{pmFeasibilityRule.step_order}
                </span>
              )}
            </h4>
            <p className="text-[11px] text-neutral-600 mt-0.5">
              When enabled, adds a dedicated feasibility check step on the CAD approval chain where the Production Manager records manufacturing feasibility notes before final sign-off.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-teal-200 text-xs font-medium text-neutral-800 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(pmFeasibilityRule && pmFeasibilityRule.is_active !== false)}
            onChange={(e) => handleTogglePmFeasibility(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
          <span>Include Production Manager Feasibility Check</span>
        </label>
      </div>

      {/* CAD Stage Rules */}
      {renderStageTable(
        'CAD',
        'CAD Stage Approval Chain',
        'Evaluated when CAD 3D & Render files are submitted for approval (supports Production Manager Feasibility Check).',
        cadRules
      )}
    </div>
  );
};
