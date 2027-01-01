import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderTree,
  GitBranch,
  History,
  KeyRound,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import {
  DEPARTMENT_PERMISSIONS_REGISTRY,
  MASTER_TYPES_REGISTRY,
  MODULE_PERMISSIONS_REGISTRY,
  REPORT_PERMISSIONS_REGISTRY,
  USER_GROUP_PRESETS,
  USER_MASTER_MODULE_TREE,
  VOUCHER_PERMISSIONS_REGISTRY,
  applyDepartmentFlagWithCoupling,
  applyMasterFlagWithCoupling,
  applyReportFlagWithCoupling,
  applyTabFlagWithCoupling,
  applyTabPrintFlagWithCoupling,
  applyVoucherFlagWithCoupling,
  buildEmptyMatrix,
  buildFullAccessMatrix,
  buildNamedPresetMatrix,
  buildRolePresetMatrix,
  clearModuleMastersAccess,
  deriveLegacyPermissionsFromMatrix,
  getModuleMasterTypes,
  normalizeMatrixWithRegistry,
  setModuleMastersFullAccess,
  setModuleMastersReadAll,
  toggleModuleSpecialFlag,
} from '../../config/modulePermissionsConfig.js';
import { apiRequest } from '../../services/api.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

const SECURITY_DEFAULTS = {
  user_group: '',
  department: '',
  assigned_locations: [],
  allow_edit_days: '',
  allow_data_export: true,
  allow_data_import: false,
  hide_costing: false,
  hide_valuation: false,
  reveal_real_client_name: false,
};

const ACTION_BADGE_CLS = {
  USER_CREATED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PERMISSIONS_UPDATED: 'bg-amber-50 text-amber-900 border-amber-200',
  PASSWORD_RESET: 'bg-sky-50 text-sky-800 border-sky-200',
  USER_STATUS_CHANGED: 'bg-purple-50 text-purple-800 border-purple-200',
  ROLE_TEMPLATE_SAVED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  USER_DELETED: 'bg-rose-50 text-rose-800 border-rose-200',
  USER_UPDATED: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};

const extractUserSecurityForm = (u) => {
  if (!u) return { ...SECURITY_DEFAULTS };
  const matrix = u.tab_permissions || {};
  const sec = matrix._security || {};
  const locs = Array.isArray(u.assigned_locations)
    ? u.assigned_locations
    : Array.isArray(sec.assigned_locations)
      ? sec.assigned_locations
      : [];
  const rawEdit =
    u.allow_edit_days !== undefined && u.allow_edit_days !== null
      ? u.allow_edit_days
      : sec.allow_edit_days ?? '';
  return {
    user_group: u.user_group || sec.user_group || '',
    department: u.department || sec.department || '',
    assigned_locations: locs.map((v) => String(v || '').toUpperCase().trim()).filter(Boolean),
    allow_edit_days: rawEdit === null || rawEdit === undefined ? '' : String(rawEdit),
    allow_data_export:
      u.allow_data_export !== undefined && u.allow_data_export !== null
        ? Boolean(u.allow_data_export)
        : sec.allow_data_export !== undefined
          ? Boolean(sec.allow_data_export)
          : true,
    allow_data_import:
      u.allow_data_import !== undefined && u.allow_data_import !== null
        ? Boolean(u.allow_data_import)
        : Boolean(sec.allow_data_import),
    hide_costing:
      u.hide_costing !== undefined && u.hide_costing !== null
        ? Boolean(u.hide_costing)
        : Boolean(sec.hide_costing),
    hide_valuation:
      u.hide_valuation !== undefined && u.hide_valuation !== null
        ? Boolean(u.hide_valuation)
        : Boolean(sec.hide_valuation),
    reveal_real_client_name: Boolean(matrix?.clients?.flags?.reveal_real_client_name),
  };
};

const countGrantedInTreeNode = (node, matrix) => {
  if (!node || !matrix) return { granted: 0, total: 0 };
  if (node.isReportsNode) {
    const rMap = matrix._reports || {};
    const granted = REPORT_PERMISSIONS_REGISTRY.filter((r) => rMap[r.key]?.read).length;
    return { granted, total: REPORT_PERMISSIONS_REGISTRY.length };
  }
  const tabs = node.tabs || [];
  const granted = tabs.filter((t) => matrix[t.moduleKey]?.tabs?.[t.tabKey]?.read).length;
  return { granted, total: tabs.length };
};

export const UserMasterPermissionsPanel = ({
  initialView = 'users', // 'users' | 'matrix'
  shopModules = [],
  onFeedback,
}) => {
  const { user, refreshUserProfile } = useAuth();
  const { canTab } = useModulePermissions('admin');
  const navigate = useNavigate();

  const canReadUsers = canTab('users', 'read') || canTab('permissions', 'read');
  const canCreateUser = canTab('users', 'create');
  const canUpdateUser = canTab('users', 'update');
  const canDeleteUser = canTab('users', 'delete');
  const canUpdatePerms = canTab('permissions', 'update') || canUpdateUser;

  const [subView, setSubView] = useState(initialView === 'permissions' ? 'matrix' : 'users');
  useEffect(() => {
    setSubView(initialView === 'permissions' ? 'matrix' : 'users');
  }, [initialView]);

  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [roleTemplates, setRoleTemplates] = useState({});
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Masters options for Departments & Vaults
  const [departmentOptions, setDepartmentOptions] = useState(() =>
    DEPARTMENT_PERMISSIONS_REGISTRY.map((d) => ({ code: d.key, label: d.label }))
  );
  const [vaultOptions, setVaultOptions] = useState(() =>
    (MASTER_TYPES_REGISTRY.inventory.find((m) => m.key === 'vault_location')?.defaults || []).map((v) => ({
      code: v.code,
      label: v.label,
    }))
  );

  // Filters on User Master list
  const [userSearch, setUserSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Selected user & permission matrix editor state
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [editingMatrix, setEditingMatrix] = useState(() => buildRolePresetMatrix('STAFF', []));
  const [securityForm, setSecurityForm] = useState({ ...SECURITY_DEFAULTS });
  const [matrixTab, setMatrixTab] = useState('modules'); // 'modules' | 'reports' | 'vouchers' | 'departments' | 'masters' | 'audit'
  const [selectedTreeKey, setSelectedTreeKey] = useState('inventory');
  const [treeSearch, setTreeSearch] = useState('');
  const [savingPerms, setSavingPerms] = useState(false);
  const [savingRoleTpl, setSavingRoleTpl] = useState(false);
  const [syncGroupUsers, setSyncGroupUsers] = useState(false);
  const [expandedMasterMod, setExpandedMasterMod] = useState('inventory');

  // User Modal (Create / Edit / Reset Password)
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [savingUser, setSavingUser] = useState(false);
  const [userForm, setUserForm] = useState({
    full_name: '',
    user_id: '',
    email: '',
    password: '',
    role: 'STAFF',
    user_group: 'Store Staff',
    hr_level: 'NONE',
    designation: '',
    phone: '',
    is_active: true,
    department: '',
    assigned_locations: [],
    allow_edit_days: '1',
    allow_data_export: false,
    allow_data_import: false,
    hide_costing: true,
    hide_valuation: true,
    reveal_real_client_name: false,
  });

  const emitToast = (msg, type = 'success') => {
    if (typeof onFeedback === 'function') onFeedback(msg, type);
  };

  const syncSelectedUserState = (u) => {
    if (!u) return;
    const norm = normalizeMatrixWithRegistry(u.tab_permissions, u.role, u.permissions || []);
    setEditingMatrix(norm);
    setSecurityForm(extractUserSecurityForm({ ...u, tab_permissions: norm }));
  };

  const loadData = async () => {
    if (!canReadUsers) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [usersRes, deptRes, vaultRes] = await Promise.all([
        apiRequest('/users'),
        apiRequest('/masters?module=hr&master_type=department').catch(() => null),
        apiRequest('/masters?module=inventory&master_type=vault_location').catch(() => null),
      ]);

      if (deptRes?.success && Array.isArray(deptRes.items) && deptRes.items.length > 0) {
        const merged = new Map(DEPARTMENT_PERMISSIONS_REGISTRY.map((d) => [d.key.toLowerCase(), { code: d.key, label: d.label }]));
        for (const it of deptRes.items) {
          const code = String(it.code || it.label || '').trim();
          if (code && !merged.has(code.toLowerCase())) {
            merged.set(code.toLowerCase(), { code, label: it.label || code });
          }
        }
        setDepartmentOptions(Array.from(merged.values()));
      }

      if (vaultRes?.success && Array.isArray(vaultRes.items) && vaultRes.items.length > 0) {
        setVaultOptions(
          vaultRes.items.map((v) => ({
            code: String(v.code || '').toUpperCase().trim(),
            label: v.label || v.code,
          }))
        );
      }

      if (usersRes?.success) {
        const fetched = usersRes.users || [];
        setUsers(fetched);
        setRoleTemplates(usersRes.role_templates || {});
        if (fetched.length > 0) {
          const chosen = (selectedUserId && fetched.find((u) => u.id === selectedUserId)) || fetched[0];
          setSelectedUserId(chosen.id);
          syncSelectedUserState(chosen);
        }
      }
    } catch (err) {
      emitToast(err.message || 'Failed to load User Master', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadAuditLogs = async (filterUserId = '') => {
    setLoadingAudit(true);
    try {
      const qs = filterUserId ? `?target_user_id=${encodeURIComponent(filterUserId)}&limit=100` : '?limit=100';
      const res = await apiRequest(`/users/audit-logs${qs}`);
      if (res?.success) {
        setAuditLogs(res.logs || []);
      }
    } catch {
      setAuditLogs([]);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (matrixTab === 'audit') {
      loadAuditLogs(selectedUserId || '');
    }
  }, [matrixTab, selectedUserId]);

  const selectedPermUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) || null,
    [users, selectedUserId]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return (users || []).filter((u) => {
      if (statusFilter === 'ACTIVE' && u.is_active === false) return false;
      if (statusFilter === 'INACTIVE' && u.is_active !== false) return false;
      if (!q) return true;
      return [u.full_name, u.user_id, u.role, u.user_group, u.department, u.designation, u.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [users, userSearch, statusFilter]);

  const filteredTree = useMemo(() => {
    const q = treeSearch.trim().toLowerCase();
    if (!q) return USER_MASTER_MODULE_TREE;
    return USER_MASTER_MODULE_TREE.filter(
      (node) =>
        node.label.toLowerCase().includes(q) ||
        (node.tabs || []).some((t) => t.label.toLowerCase().includes(q))
    );
  }, [treeSearch]);

  const selectedTreeNode =
    USER_MASTER_MODULE_TREE.find((n) => n.key === selectedTreeKey) || USER_MASTER_MODULE_TREE[0];

  const handleSelectUser = (u, switchToMatrix = false) => {
    setSelectedUserId(u.id);
    syncSelectedUserState(u);
    if (switchToMatrix) setSubView('matrix');
  };

  const handleApplyPreset = (presetKey) => {
    const savedTpl = roleTemplates[presetKey] || roleTemplates[String(presetKey).toUpperCase()];
    let nextMatrix;
    if (savedTpl) {
      nextMatrix = normalizeMatrixWithRegistry(savedTpl, presetKey === 'ADMIN' ? 'ADMIN' : 'STAFF', []);
    } else {
      nextMatrix = buildNamedPresetMatrix(presetKey);
    }
    const presetMeta = USER_GROUP_PRESETS.find((p) => p.key === presetKey);
    setEditingMatrix(nextMatrix);
    setSecurityForm((prev) => ({
      ...extractUserSecurityForm({ tab_permissions: nextMatrix }),
      user_group: presetMeta?.label || prev.user_group,
    }));
  };

  const handleMatrixSelectAll = () => {
    if (matrixTab === 'reports') {
      const nextReports = {};
      REPORT_PERMISSIONS_REGISTRY.forEach((r) => {
        nextReports[r.key] = { read: true, print: true, export: true };
      });
      setEditingMatrix((prev) => ({ ...prev, _reports: nextReports }));
      return;
    }
    if (matrixTab === 'vouchers') {
      const nextVouchers = {};
      VOUCHER_PERMISSIONS_REGISTRY.forEach((v) => {
        nextVouchers[v.key] = {
          read: true,
          create: true,
          update: true,
          delete: true,
          print: true,
          approve: true,
        };
      });
      setEditingMatrix((prev) => ({ ...prev, _vouchers: nextVouchers }));
      return;
    }
    if (matrixTab === 'departments') {
      const nextDepts = {};
      departmentOptions.forEach((d) => {
        nextDepts[d.code] = { read: true, create: true, update: true, approve: true };
      });
      setEditingMatrix((prev) => ({ ...prev, _departments: nextDepts }));
      return;
    }
    const full = buildFullAccessMatrix({ revealClientNames: securityForm.reveal_real_client_name });
    for (const mod of MODULE_PERMISSIONS_REGISTRY) {
      full[mod.key].prints = Object.fromEntries(mod.tabs.map((t) => [t.key, true]));
    }
    full._reports = Object.fromEntries(
      REPORT_PERMISSIONS_REGISTRY.map((r) => [r.key, { read: true, print: true, export: true }])
    );
    full._vouchers = Object.fromEntries(
      VOUCHER_PERMISSIONS_REGISTRY.map((v) => [
        v.key,
        { read: true, create: true, update: true, delete: true, print: true, approve: true },
      ])
    );
    full._departments = Object.fromEntries(
      departmentOptions.map((d) => [d.code, { read: true, create: true, update: true, approve: true }])
    );
    setEditingMatrix(full);
  };

  const handleMatrixClearAll = () => {
    if (matrixTab === 'reports') {
      setEditingMatrix((prev) => ({ ...prev, _reports: {} }));
      return;
    }
    if (matrixTab === 'vouchers') {
      const cleared = {};
      VOUCHER_PERMISSIONS_REGISTRY.forEach((v) => {
        cleared[v.key] = { read: false, create: false, update: false, delete: false, print: false, approve: false };
      });
      setEditingMatrix((prev) => ({ ...prev, _vouchers: cleared }));
      return;
    }
    if (matrixTab === 'departments') {
      const cleared = {};
      departmentOptions.forEach((d) => {
        cleared[d.code] = { read: false, create: false, update: false, approve: false };
      });
      setEditingMatrix((prev) => ({ ...prev, _departments: cleared }));
      return;
    }
    const empty = buildEmptyMatrix();
    empty._reports = {};
    empty._vouchers = {};
    empty._departments = {};
    setEditingMatrix(empty);
    setSecurityForm((p) => ({ ...p, reveal_real_client_name: false }));
  };

  const handleSavePermissions = async () => {
    if (!selectedUserId) return;
    setSavingPerms(true);
    try {
      let matrixToSave = toggleModuleSpecialFlag(
        editingMatrix,
        'clients',
        'reveal_real_client_name',
        Boolean(securityForm.reveal_real_client_name)
      );
      matrixToSave = {
        ...matrixToSave,
        _security: {
          user_group: securityForm.user_group,
          department: securityForm.department,
          assigned_locations: securityForm.assigned_locations,
          allow_edit_days:
            securityForm.allow_edit_days === '' ? null : Math.max(0, Number(securityForm.allow_edit_days)),
          allow_data_export: Boolean(securityForm.allow_data_export),
          allow_data_import: Boolean(securityForm.allow_data_import),
          hide_costing: Boolean(securityForm.hide_costing),
          hide_valuation: Boolean(securityForm.hide_valuation),
        },
      };
      const legacyPerms = deriveLegacyPermissionsFromMatrix(matrixToSave);

      await apiRequest(`/users/${selectedUserId}`, {
        method: 'PUT',
        body: JSON.stringify({
          tab_permissions: matrixToSave,
          permissions: legacyPerms,
          user_group: securityForm.user_group,
          department: securityForm.department,
          assigned_locations: securityForm.assigned_locations,
          allow_edit_days:
            securityForm.allow_edit_days === '' ? null : Math.max(0, Number(securityForm.allow_edit_days)),
          allow_data_export: Boolean(securityForm.allow_data_export),
          allow_data_import: Boolean(securityForm.allow_data_import),
          hide_costing: Boolean(securityForm.hide_costing),
          hide_valuation: Boolean(securityForm.hide_valuation),
        }),
      });
      if (selectedUserId === user?.id) {
        await refreshUserProfile();
      }
      emitToast(`Saved permissions & security policies for ${selectedPermUser?.full_name || 'user'}.`);
      await loadData();
      if (matrixTab === 'audit') loadAuditLogs(selectedUserId);
    } catch (err) {
      emitToast(err.message || 'Failed to save permissions', 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleSaveGroupTemplate = async () => {
    if (!selectedPermUser) return;
    const tplKey =
      (securityForm.user_group && securityForm.user_group.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')) ||
      selectedPermUser.role;
    setSavingRoleTpl(true);
    try {
      const payloadMatrix = {
        ...editingMatrix,
        _security: {
          user_group: securityForm.user_group,
          department: securityForm.department,
          assigned_locations: securityForm.assigned_locations,
          allow_edit_days:
            securityForm.allow_edit_days === '' ? null : Math.max(0, Number(securityForm.allow_edit_days)),
          allow_data_export: Boolean(securityForm.allow_data_export),
          allow_data_import: Boolean(securityForm.allow_data_import),
          hide_costing: Boolean(securityForm.hide_costing),
          hide_valuation: Boolean(securityForm.hide_valuation),
        },
      };
      const res = await apiRequest('/users/role-templates', {
        method: 'PUT',
        body: JSON.stringify({
          role: tplKey,
          tab_permissions: payloadMatrix,
          apply_to_users: Boolean(syncGroupUsers),
        }),
      });
      emitToast(res.message || `Saved template '${tplKey}'.`);
      await loadData();
    } catch (err) {
      emitToast(err.message || 'Failed to save group template', 'error');
    } finally {
      setSavingRoleTpl(false);
    }
  };

  // User Modal helpers
  const openCreateModal = () => {
    const defMatrix = buildNamedPresetMatrix('STORE_STAFF');
    const sec = defMatrix._security || {};
    setEditingUser(null);
    setUserForm({
      full_name: '',
      user_id: '',
      email: '',
      password: '',
      role: 'STAFF',
      user_group: 'Store Staff',
      hr_level: 'NONE',
      designation: '',
      phone: '',
      is_active: true,
      department: sec.department || '',
      assigned_locations: [],
      allow_edit_days: sec.allow_edit_days !== null && sec.allow_edit_days !== undefined ? String(sec.allow_edit_days) : '',
      allow_data_export: Boolean(sec.allow_data_export),
      allow_data_import: Boolean(sec.allow_data_import),
      hide_costing: Boolean(sec.hide_costing),
      hide_valuation: Boolean(sec.hide_valuation),
      reveal_real_client_name: false,
    });
    setIsUserModalOpen(true);
  };

  const openEditModal = (u) => {
    const sec = extractUserSecurityForm(u);
    setEditingUser(u);
    setUserForm({
      full_name: u.full_name || '',
      user_id: u.user_id || '',
      email: u.email || '',
      password: '',
      role: u.role || 'STAFF',
      user_group: sec.user_group || u.role || 'STAFF',
      hr_level: u.hr_level || 'NONE',
      designation: u.designation || '',
      phone: u.phone || '',
      is_active: u.is_active !== false,
      department: sec.department,
      assigned_locations: sec.assigned_locations,
      allow_edit_days: sec.allow_edit_days,
      allow_data_export: sec.allow_data_export,
      allow_data_import: sec.allow_data_import,
      hide_costing: sec.hide_costing,
      hide_valuation: sec.hide_valuation,
      reveal_real_client_name: sec.reveal_real_client_name,
    });
    setIsUserModalOpen(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      const cleanEditDays = userForm.allow_edit_days === '' ? null : Math.max(0, Number(userForm.allow_edit_days));
      if (editingUser) {
        let updatedMatrix = normalizeMatrixWithRegistry(
          editingUser.tab_permissions,
          userForm.role,
          editingUser.permissions || []
        );
        updatedMatrix = toggleModuleSpecialFlag(
          updatedMatrix,
          'clients',
          'reveal_real_client_name',
          Boolean(userForm.reveal_real_client_name)
        );
        const payload = {
          full_name: userForm.full_name,
          email: userForm.email,
          role: userForm.role,
          user_group: userForm.user_group,
          hr_level: userForm.hr_level,
          designation: userForm.designation,
          phone: userForm.phone,
          is_active: userForm.is_active,
          department: userForm.department,
          assigned_locations: userForm.assigned_locations,
          allow_edit_days: cleanEditDays,
          allow_data_export: Boolean(userForm.allow_data_export),
          allow_data_import: Boolean(userForm.allow_data_import),
          hide_costing: Boolean(userForm.hide_costing),
          hide_valuation: Boolean(userForm.hide_valuation),
          tab_permissions: updatedMatrix,
        };
        if (userForm.password.trim()) {
          payload.password = userForm.password.trim();
        }
        await apiRequest(`/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        emitToast(`Updated user '${userForm.full_name}'.`);
      } else {
        const presetCode = String(userForm.user_group || userForm.role).toUpperCase().replace(/[^A-Z0-9]+/g, '_');
        let initialMatrix = buildNamedPresetMatrix(presetCode);
        initialMatrix = toggleModuleSpecialFlag(
          initialMatrix,
          'clients',
          'reveal_real_client_name',
          Boolean(userForm.reveal_real_client_name)
        );
        const res = await apiRequest('/users', {
          method: 'POST',
          body: JSON.stringify({
            ...userForm,
            allow_edit_days: cleanEditDays,
            tab_permissions: initialMatrix,
            permissions: deriveLegacyPermissionsFromMatrix(initialMatrix),
          }),
        });
        if (res?.user?.id) {
          setSelectedUserId(res.user.id);
        }
        emitToast(`Created staff account '${userForm.user_id}'.`);
      }
      setIsUserModalOpen(false);
      await loadData();
    } catch (err) {
      emitToast(err.message || 'Failed to save user', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (targetUser) => {
    try {
      await apiRequest(`/users/${targetUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !(targetUser.is_active !== false) }),
      });
      emitToast(`${targetUser.full_name} ${targetUser.is_active !== false ? 'deactivated' : 'activated'}.`);
      await loadData();
    } catch (err) {
      emitToast(err.message || 'Failed to update status', 'error');
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (!window.confirm(`Remove user '${targetUser.full_name}' (${targetUser.user_id})?`)) return;
    try {
      await apiRequest(`/users/${targetUser.id}`, { method: 'DELETE' });
      emitToast(`Removed user '${targetUser.user_id}'.`);
      await loadData();
    } catch (err) {
      emitToast(err.message || 'Failed to remove user', 'error');
    }
  };

  const toggleVaultSelection = (list, setList, code) => {
    const clean = String(code || '').toUpperCase().trim();
    if (!clean) return;
    if (list.includes(clean)) setList(list.filter((x) => x !== clean));
    else setList([...list, clean]);
  };

  const isSelectedAdmin = selectedPermUser?.role === 'ADMIN';

  return (
    <div className="space-y-4">
      {/* Unified Header & View Switcher */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">User Master &amp; Granular Permission Matrix</h2>
            <p className="text-[11px] text-neutral-500">
              Manage staff logins, roles/groups, vault &amp; backdate scopes, module/report/voucher/department CRUD, and audit history.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setSubView('users')}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                subView === 'users' ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>User Directory ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('matrix')}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                subView === 'matrix' ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Permission Matrix</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/admin?tab=npd_approval_matrix')}
            className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>NPD Approval Matrix</span>
          </button>

          {canCreateUser && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>New Staff User</span>
            </button>
          )}
        </div>
      </div>

      {/* VIEW A: USER DIRECTORY */}
      {subView === 'users' && (
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user ID, name, role, dept..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-0.5 text-[11px]">
                {[
                  { key: 'ALL', label: 'All' },
                  { key: 'ACTIVE', label: 'Active' },
                  { key: 'INACTIVE', label: 'Inactive' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                      statusFilter === f.key ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={loadData}
              className="p-1.5 rounded-xl border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              title="Refresh Users"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">User ID</th>
                  <th className="py-3 px-4">Role / Group &amp; Dept</th>
                  <th className="py-3 px-4">Vault Scope &amp; Controls</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-neutral-400">
                      Loading staff accounts...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-neutral-400">
                      No record
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const sec = extractUserSecurityForm(u);
                    const isSelf = u.id === user?.id;
                    return (
                      <tr key={u.id} className="hover:bg-neutral-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-neutral-900">{u.full_name}</div>
                          <div className="text-[11px] text-neutral-500">
                            {u.designation || 'Showroom Staff'}
                            {u.phone ? ` • ${u.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-neutral-800 whitespace-nowrap">
                          {u.user_id}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-800">
                              {u.role}
                            </span>
                            {sec.user_group && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 border border-amber-200 text-amber-900">
                                {sec.user_group}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-0.5">
                            {sec.department || 'All Departments'} • HR: {u.hr_level || 'NONE'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10px]">
                              {sec.assigned_locations.length > 0
                                ? `Vaults: ${sec.assigned_locations.join(', ')}`
                                : 'All Vaults'}
                            </span>
                            {u.role !== 'ADMIN' && sec.allow_edit_days !== '' && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 text-[10px]">
                                Edit: {sec.allow_edit_days}d
                              </span>
                            )}
                            {u.role !== 'ADMIN' && !sec.allow_data_export && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px]">
                                Export Off
                              </span>
                            )}
                            {u.role !== 'ADMIN' && sec.allow_data_import && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px]">
                                Import On
                              </span>
                            )}
                            {u.role !== 'ADMIN' && sec.hide_costing && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px]">
                                Hide Cost
                              </span>
                            )}
                            {u.role !== 'ADMIN' && sec.hide_valuation && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 text-[10px]">
                                Hide Val
                              </span>
                            )}
                            {u.role !== 'ADMIN' && sec.reveal_real_client_name && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px]">
                                Client Names On
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canUpdateUser || isSelf}
                            onClick={() => handleToggleUserActive(u)}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                              u.is_active !== false
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                            }`}
                            title={isSelf ? 'Cannot deactivate own account' : 'Click to toggle Active/Inactive'}
                          >
                            {u.is_active !== false ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <AuditBadge variant="table" record={u} />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => handleSelectUser(u, true)}
                            className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            title="Configure Granular Matrix & Policies"
                          >
                            <Sliders className="w-3 h-3" />
                            <span>Matrix</span>
                          </button>
                          {canUpdateUser && (
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                              title="Edit User & Reset Password"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteUser && !isSelf && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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

      {/* VIEW B: PERMISSION MATRIX WORKBENCH */}
      {subView === 'matrix' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Column 1: Staff Selector */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-neutral-200 p-3.5 space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100 px-1">
              <h3 className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                Staff Accounts ({users.length})
              </h3>
            </div>
            <div className="space-y-1.5 max-h-[65vh] overflow-y-auto pr-0.5">
              {users.length === 0 ? (
                <p className="text-xs text-neutral-400 py-6 text-center">No record</p>
              ) : (
                users.map((u) => {
                  const eff = normalizeMatrixWithRegistry(u.tab_permissions, u.role, u.permissions || []);
                  const readCount = MODULE_PERMISSIONS_REGISTRY.reduce(
                    (s, m) => s + m.tabs.filter((t) => eff[m.key]?.tabs?.[t.key]?.read).length,
                    0
                  );
                  const isSel = selectedUserId === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleSelectUser(u, false)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer flex items-center justify-between ${
                        isSel
                          ? 'border-amber-700/40 bg-amber-50/70 text-neutral-900'
                          : 'border-transparent hover:bg-neutral-50 text-neutral-700'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium truncate flex items-center gap-1.5">
                          <span>{u.full_name}</span>
                          {u.is_active === false && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-200 text-neutral-600">
                              Inactive
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 font-mono truncate">
                          {u.user_id} • {u.user_group || u.role}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 shrink-0">
                        {u.role === 'ADMIN' ? 'ALL' : `${readCount}`}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 2: Selected User Presets, Policies & Permission Matrix */}
          <div className="lg:col-span-9 space-y-4">
            {!selectedPermUser ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-400">
                Select a staff account to manage User Master &amp; permissions.
              </div>
            ) : (
              <>
                {/* Top Action & Presets Card */}
                <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-neutral-900">{selectedPermUser.full_name}</h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-800">
                          {selectedPermUser.role}
                        </span>
                        {securityForm.user_group && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 border border-amber-200 text-amber-900">
                            Group: {securityForm.user_group}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        Configure module CRUD, Print, Reports, Vouchers, Department access, Vaults, and Costing/Valuation visibility.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={handleMatrixSelectAll}
                        className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={handleMatrixClearAll}
                        className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-rose-50 text-neutral-600 hover:text-rose-700 cursor-pointer"
                      >
                        Clear All
                      </button>
                      {canUpdatePerms && (
                        <button
                          type="button"
                          onClick={handleSavePermissions}
                          disabled={savingPerms}
                          className="px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{savingPerms ? 'Saving...' : 'Save Permissions'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Named Quick Presets Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-neutral-500 mr-1">Quick Presets:</span>
                      {USER_GROUP_PRESETS.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => handleApplyPreset(preset.key)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border border-neutral-200 hover:opacity-90 ${preset.badgeCls}`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {selectedPermUser.role !== 'ADMIN' && canUpdatePerms && (
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={syncGroupUsers}
                            onChange={(e) => setSyncGroupUsers(e.target.checked)}
                            className="accent-amber-700"
                          />
                          <span>Apply to group</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleSaveGroupTemplate}
                          disabled={savingRoleTpl}
                          className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          {savingRoleTpl ? 'Saving...' : 'Save Group Template'}
                        </button>
                      </div>
                    )}
                  </div>

                  {isSelectedAdmin && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        <strong>Owner / Admin Safety Guard:</strong> Accounts with role <code className="font-mono">ADMIN</code> retain full backend bypass access so tenant owners can never lock themselves out.
                      </span>
                    </div>
                  )}

                  {/* Operational Security Controls & Scope Strip */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-neutral-100 text-xs">
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">User Group</label>
                      <input
                        type="text"
                        value={securityForm.user_group}
                        onChange={(e) => setSecurityForm((p) => ({ ...p, user_group: e.target.value }))}
                        placeholder="e.g. Store Staff"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Department</label>
                      <select
                        value={securityForm.department}
                        onChange={(e) => setSecurityForm((p) => ({ ...p, department: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs"
                      >
                        <option value="">All / None</option>
                        {departmentOptions.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Allow Edit Days</label>
                      <input
                        type="number"
                        min="0"
                        value={securityForm.allow_edit_days}
                        onChange={(e) => setSecurityForm((p) => ({ ...p, allow_edit_days: e.target.value }))}
                        placeholder="Unlimited"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 font-mono text-xs"
                        title="Blank = unlimited, 0 = same day only, N = N days"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                        Assigned Vault(s) ({securityForm.assigned_locations.length === 0 ? 'All Vaults' : securityForm.assigned_locations.length})
                      </label>
                      <div className="flex flex-wrap gap-1">
                        {vaultOptions.map((v) => {
                          const active = securityForm.assigned_locations.includes(v.code);
                          return (
                            <button
                              key={v.code}
                              type="button"
                              onClick={() =>
                                toggleVaultSelection(
                                  securityForm.assigned_locations,
                                  (next) => setSecurityForm((p) => ({ ...p, assigned_locations: next })),
                                  v.code
                                )
                              }
                              className={`px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer ${
                                active
                                  ? 'bg-amber-700 text-white border-amber-700'
                                  : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                              }`}
                            >
                              {v.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="md:col-span-12 flex flex-wrap items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={securityForm.allow_data_export}
                          onChange={(e) => setSecurityForm((p) => ({ ...p, allow_data_export: e.target.checked }))}
                          className="accent-amber-700 w-3.5 h-3.5"
                        />
                        <span>Allow Data Export</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={securityForm.allow_data_import}
                          onChange={(e) => setSecurityForm((p) => ({ ...p, allow_data_import: e.target.checked }))}
                          className="accent-amber-700 w-3.5 h-3.5"
                        />
                        <span>Allow Data Import</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={securityForm.hide_costing}
                          onChange={(e) => setSecurityForm((p) => ({ ...p, hide_costing: e.target.checked }))}
                          className="accent-amber-700 w-3.5 h-3.5"
                        />
                        <span>Hide Costing</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={securityForm.hide_valuation}
                          onChange={(e) => setSecurityForm((p) => ({ ...p, hide_valuation: e.target.checked }))}
                          className="accent-amber-700 w-3.5 h-3.5"
                        />
                        <span>Hide Valuation</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-neutral-800 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={securityForm.reveal_real_client_name}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setSecurityForm((p) => ({ ...p, reveal_real_client_name: val }));
                            setEditingMatrix((prev) =>
                              toggleModuleSpecialFlag(prev, 'clients', 'reveal_real_client_name', val)
                            );
                          }}
                          className="accent-amber-700 w-3.5 h-3.5"
                        />
                        <span className="inline-flex items-center gap-1">
                          {securityForm.reveal_real_client_name ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-neutral-400" />
                          )}
                          Can View Unmasked Client Names
                        </span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Permission Sub-Panel Tabs */}
                <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center gap-1.5 text-xs">
                    {[
                      { key: 'modules', label: 'Modules & CRUD', icon: FolderTree },
                      { key: 'reports', label: `Reports (${REPORT_PERMISSIONS_REGISTRY.length})`, icon: FileSpreadsheet },
                      { key: 'vouchers', label: `Vouchers (${VOUCHER_PERMISSIONS_REGISTRY.length})`, icon: Printer },
                      { key: 'departments', label: `Departments (${departmentOptions.length})`, icon: Users },
                      { key: 'masters', label: 'Masters CRUD', icon: Lock },
                      { key: 'audit', label: 'Audit Log', icon: History },
                    ].map((tb) => {
                      const Icon = tb.icon;
                      return (
                        <button
                          key={tb.key}
                          type="button"
                          onClick={() => setMatrixTab(tb.key)}
                          className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            matrixTab === tb.key
                              ? 'bg-amber-700 text-white'
                              : 'text-neutral-700 hover:bg-neutral-200/70'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{tb.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* SUB-PANEL 1: Module Tree + CRUD/Print Table */}
                  {matrixTab === 'modules' && (
                    <div className="grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
                      {/* Left Module Tree */}
                      <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-neutral-200 bg-neutral-50/40 p-3 space-y-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={treeSearch}
                            onChange={(e) => setTreeSearch(e.target.value)}
                            placeholder="Filter module tree..."
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700"
                          />
                        </div>
                        <div className="space-y-1 max-h-[460px] overflow-y-auto pr-0.5">
                          {filteredTree.map((node) => {
                            const { granted, total } = countGrantedInTreeNode(node, editingMatrix);
                            const active = selectedTreeKey === node.key;
                            const modState = node.moduleKey
                              ? shopModules.find((sm) => sm.module_key === node.moduleKey)
                              : null;
                            const isShopOff = modState && modState.is_enabled === false;
                            return (
                              <button
                                key={node.key}
                                type="button"
                                onClick={() => {
                                  if (node.isReportsNode) {
                                    setMatrixTab('reports');
                                  } else {
                                    setSelectedTreeKey(node.key);
                                  }
                                }}
                                className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-amber-700 text-white font-medium'
                                    : 'text-neutral-700 hover:bg-neutral-100'
                                }`}
                              >
                                <span className="truncate flex items-center gap-1.5">
                                  <span>{node.label}</span>
                                  {isShopOff && (
                                    <span
                                      className={`text-[9px] px-1.5 rounded ${
                                        active ? 'bg-white/20 text-white' : 'bg-neutral-200 text-neutral-600'
                                      }`}
                                    >
                                      Off
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 ${
                                    active ? 'bg-white/20 text-white' : 'bg-neutral-200/80 text-neutral-700'
                                  }`}
                                >
                                  {granted}/{total}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Right Sub-Module Matrix Table (View | Add | Edit | Delete | Print) */}
                      <div className="md:col-span-8 p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-100">
                          <div>
                            <h4 className="text-sm font-semibold text-neutral-900">
                              {selectedTreeNode?.label} Permissions
                            </h4>
                            <p className="text-[11px] text-neutral-500">
                              Enabling Add, Edit, Delete, or Print automatically enables View; unchecking View clears sub-rights.
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                let next = editingMatrix;
                                (selectedTreeNode?.tabs || []).forEach((t) => {
                                  ['read', 'create', 'update', 'delete'].forEach((act) => {
                                    next = applyTabFlagWithCoupling(next, t.moduleKey, t.tabKey, act, true);
                                  });
                                  next = applyTabPrintFlagWithCoupling(next, t.moduleKey, t.tabKey, true);
                                });
                                setEditingMatrix(next);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                            >
                              Branch Full
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                let next = editingMatrix;
                                (selectedTreeNode?.tabs || []).forEach((t) => {
                                  next = applyTabFlagWithCoupling(next, t.moduleKey, t.tabKey, 'read', false);
                                });
                                setEditingMatrix(next);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-rose-50 text-neutral-600 hover:text-rose-700 cursor-pointer"
                            >
                              Branch Clear
                            </button>
                          </div>
                        </div>

                        {/* Special Flags for modules inside selected tree node */}
                        {(() => {
                          const uniqueModuleKeys = Array.from(
                            new Set((selectedTreeNode?.tabs || []).map((t) => t.moduleKey))
                          );
                          const flags = uniqueModuleKeys.flatMap((mk) => {
                            const modDef = MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === mk);
                            return (modDef?.specialFlags || []).map((f) => ({ ...f, moduleKey: mk }));
                          });
                          if (flags.length === 0) return null;
                          return (
                            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2">
                              {flags.map((flag) => {
                                const val = Boolean(editingMatrix[flag.moduleKey]?.flags?.[flag.key]);
                                return (
                                  <label
                                    key={`${flag.moduleKey}-${flag.key}`}
                                    className="flex items-center justify-between gap-3 text-xs cursor-pointer"
                                  >
                                    <div className="flex items-start gap-2">
                                      <Lock className="w-3.5 h-3.5 text-amber-700 mt-0.5 shrink-0" />
                                      <div>
                                        <div className="font-semibold text-neutral-900">{flag.label}</div>
                                        <div className="text-[11px] text-neutral-500">{flag.description}</div>
                                      </div>
                                    </div>
                                    <input
                                      type="checkbox"
                                      checked={val}
                                      onChange={(e) => {
                                        const chk = e.target.checked;
                                        setEditingMatrix((prev) =>
                                          toggleModuleSpecialFlag(prev, flag.moduleKey, flag.key, chk)
                                        );
                                        if (flag.key === 'reveal_real_client_name') {
                                          setSecurityForm((p) => ({ ...p, reveal_real_client_name: chk }));
                                        }
                                      }}
                                      className="accent-amber-700 w-4 h-4 cursor-pointer"
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          );
                        })()}

                        <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                                <th className="py-2.5 px-3.5">Sub-Module / Feature</th>
                                <th className="py-2.5 px-2.5 text-center w-16">View</th>
                                <th className="py-2.5 px-2.5 text-center w-16">Add</th>
                                <th className="py-2.5 px-2.5 text-center w-16">Edit</th>
                                <th className="py-2.5 px-2.5 text-center w-16">Delete</th>
                                <th className="py-2.5 px-2.5 text-center w-16">Print</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100">
                              {(selectedTreeNode?.tabs || []).map((t) => {
                                const modObj = editingMatrix[t.moduleKey] || {};
                                const flags = modObj.tabs?.[t.tabKey] || {
                                  read: false,
                                  create: false,
                                  update: false,
                                  delete: false,
                                };
                                const printOn =
                                  modObj.prints && t.tabKey in modObj.prints
                                    ? Boolean(modObj.prints[t.tabKey])
                                    : Boolean(flags.read);
                                return (
                                  <tr key={`${t.moduleKey}:${t.tabKey}`} className="hover:bg-neutral-50/70">
                                    <td className="py-2.5 px-3.5 font-medium text-neutral-800">{t.label}</td>
                                    {['read', 'create', 'update', 'delete'].map((act) => (
                                      <td key={act} className="py-2.5 px-2.5 text-center">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(flags[act])}
                                          onChange={(e) =>
                                            setEditingMatrix((prev) =>
                                              applyTabFlagWithCoupling(
                                                prev,
                                                t.moduleKey,
                                                t.tabKey,
                                                act,
                                                e.target.checked
                                              )
                                            )
                                          }
                                          className="accent-amber-700 w-4 h-4 rounded cursor-pointer"
                                        />
                                      </td>
                                    ))}
                                    <td className="py-2.5 px-2.5 text-center">
                                      <input
                                        type="checkbox"
                                        checked={printOn}
                                        onChange={(e) =>
                                          setEditingMatrix((prev) =>
                                            applyTabPrintFlagWithCoupling(
                                              prev,
                                              t.moduleKey,
                                              t.tabKey,
                                              e.target.checked
                                            )
                                          )
                                        }
                                        className="accent-amber-700 w-4 h-4 rounded cursor-pointer"
                                      />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL 2: Dedicated REPORTS Permissions */}
                  {matrixTab === 'reports' && (
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <p className="text-neutral-600">
                          Control per-report View, Print, and CSV/Excel Export access. Export also requires global{' '}
                          <strong>Allow Data Export</strong> to be enabled.
                        </p>
                      </div>
                      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                              <th className="py-2.5 px-4">Report Name</th>
                              <th className="py-2.5 px-4">Module</th>
                              <th className="py-2.5 px-3 text-center w-24">View</th>
                              <th className="py-2.5 px-3 text-center w-24">Print</th>
                              <th className="py-2.5 px-3 text-center w-24">Export</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {REPORT_PERMISSIONS_REGISTRY.map((rpt) => {
                              const rState = editingMatrix._reports?.[rpt.key] || {
                                read: false,
                                print: false,
                                export: false,
                              };
                              return (
                                <tr key={rpt.key} className="hover:bg-neutral-50/70">
                                  <td className="py-2.5 px-4 font-medium text-neutral-900">{rpt.label}</td>
                                  <td className="py-2.5 px-4 text-neutral-500 uppercase text-[11px]">
                                    {rpt.moduleKey}
                                  </td>
                                  {['read', 'print', 'export'].map((act) => (
                                    <td key={act} className="py-2.5 px-3 text-center">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(rState[act])}
                                        onChange={(e) =>
                                          setEditingMatrix((prev) =>
                                            applyReportFlagWithCoupling(prev, rpt.key, act, e.target.checked)
                                          )
                                        }
                                        className="accent-amber-700 w-4 h-4 rounded cursor-pointer"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL 3: Dedicated VOUCHER Permissions */}
                  {matrixTab === 'vouchers' && (
                    <div className="p-4 space-y-3">
                      <p className="text-xs text-neutral-600">
                        Granular voucher-level View, Add, Edit, Delete, Print, and Approve controls enforced on voucher endpoints.
                      </p>
                      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                              <th className="py-2.5 px-4">Voucher Type</th>
                              <th className="py-2.5 px-3 text-center w-20">View</th>
                              <th className="py-2.5 px-3 text-center w-20">Add</th>
                              <th className="py-2.5 px-3 text-center w-20">Edit</th>
                              <th className="py-2.5 px-3 text-center w-20">Delete</th>
                              <th className="py-2.5 px-3 text-center w-20">Print</th>
                              <th className="py-2.5 px-3 text-center w-24">Approve</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {VOUCHER_PERMISSIONS_REGISTRY.map((v) => {
                              const vState = editingMatrix._vouchers?.[v.key] || {
                                read: false,
                                create: false,
                                update: false,
                                delete: false,
                                print: false,
                                approve: false,
                              };
                              return (
                                <tr key={v.key} className="hover:bg-neutral-50/70">
                                  <td className="py-2.5 px-4">
                                    <div className="font-medium text-neutral-900">{v.label}</div>
                                    <div className="text-[10px] font-mono text-neutral-400">{v.key}</div>
                                  </td>
                                  {['read', 'create', 'update', 'delete', 'print', 'approve'].map((act) => (
                                    <td key={act} className="py-2.5 px-3 text-center">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(vState[act])}
                                        onChange={(e) =>
                                          setEditingMatrix((prev) =>
                                            applyVoucherFlagWithCoupling(prev, v.key, act, e.target.checked)
                                          )
                                        }
                                        className="accent-amber-700 w-4 h-4 rounded cursor-pointer"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL 4: Dedicated DEPARTMENT Permissions */}
                  {matrixTab === 'departments' && (
                    <div className="p-4 space-y-3">
                      <p className="text-xs text-neutral-600">
                        Restrict staff operations per workshop/showroom department (linked to HR &amp; Production department masters).
                      </p>
                      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                              <th className="py-2.5 px-4">Department</th>
                              <th className="py-2.5 px-3 text-center w-24">View</th>
                              <th className="py-2.5 px-3 text-center w-28">Issue / Add</th>
                              <th className="py-2.5 px-3 text-center w-28">Update / Rcv</th>
                              <th className="py-2.5 px-3 text-center w-28">Approve / QC</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {departmentOptions.map((dept) => {
                              const dState = editingMatrix._departments?.[dept.code] || {
                                read: false,
                                create: false,
                                update: false,
                                approve: false,
                              };
                              return (
                                <tr key={dept.code} className="hover:bg-neutral-50/70">
                                  <td className="py-2.5 px-4 font-medium text-neutral-900">{dept.label}</td>
                                  {['read', 'create', 'update', 'approve'].map((act) => (
                                    <td key={act} className="py-2.5 px-3 text-center">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(dState[act])}
                                        onChange={(e) =>
                                          setEditingMatrix((prev) =>
                                            applyDepartmentFlagWithCoupling(prev, dept.code, act, e.target.checked)
                                          )
                                        }
                                        className="accent-amber-700 w-4 h-4 rounded cursor-pointer"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL 5: Masters RBAC */}
                  {matrixTab === 'masters' && (
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap gap-1.5 pb-2 border-b border-neutral-100">
                        {Object.keys(MASTER_TYPES_REGISTRY).map((mk) => (
                          <button
                            key={mk}
                            type="button"
                            onClick={() => setExpandedMasterMod(mk)}
                            className={`px-3 py-1 rounded-lg text-xs font-medium uppercase cursor-pointer ${
                              expandedMasterMod === mk
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                            }`}
                          >
                            {mk}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-neutral-800 uppercase">
                          {expandedMasterMod} Dropdown Masters
                        </span>
                        <div className="flex gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setEditingMatrix((p) => setModuleMastersReadAll(p, expandedMasterMod))}
                            className="px-2.5 py-1 rounded border border-neutral-200 bg-white cursor-pointer"
                          >
                            Read All
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMatrix((p) => setModuleMastersFullAccess(p, expandedMasterMod))}
                            className="px-2.5 py-1 rounded border border-amber-200 bg-amber-50 text-amber-900 cursor-pointer"
                          >
                            Full Masters
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMatrix((p) => clearModuleMastersAccess(p, expandedMasterMod))}
                            className="px-2.5 py-1 rounded border border-neutral-200 bg-white text-neutral-500 cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                              <th className="py-2 px-4">Master Type</th>
                              <th className="py-2 px-3 text-center">Read</th>
                              <th className="py-2 px-3 text-center">Create</th>
                              <th className="py-2 px-3 text-center">Update</th>
                              <th className="py-2 px-3 text-center">Delete</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {getModuleMasterTypes(expandedMasterMod).map((mt) => {
                              const mf = editingMatrix[expandedMasterMod]?.masters?.[mt.key] || {
                                master_read: false,
                                master_create: false,
                                master_update: false,
                                master_delete: false,
                              };
                              return (
                                <tr key={mt.key} className="hover:bg-neutral-50/70">
                                  <td className="py-2 px-4 font-medium text-neutral-800">{mt.label}</td>
                                  {['master_read', 'master_create', 'master_update', 'master_delete'].map((act) => (
                                    <td key={act} className="py-2 px-3 text-center">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(mf[act])}
                                        onChange={(e) =>
                                          setEditingMatrix((p) =>
                                            applyMasterFlagWithCoupling(p, expandedMasterMod, mt.key, act, e.target.checked)
                                          )
                                        }
                                        className="accent-amber-700 w-4 h-4 cursor-pointer"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL 6: Permission & User Audit Trail */}
                  {matrixTab === 'audit' && (
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-neutral-800">
                          Admin User &amp; Permission Change Log ({selectedPermUser.full_name})
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => loadAuditLogs('')}
                            className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer"
                          >
                            All Shop Users
                          </button>
                          <button
                            type="button"
                            onClick={() => loadAuditLogs(selectedUserId)}
                            className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 cursor-pointer"
                          >
                            Refresh User Log
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                              <th className="py-2.5 px-3.5">Date / Time</th>
                              <th className="py-2.5 px-3.5">Action</th>
                              <th className="py-2.5 px-3.5">Target User</th>
                              <th className="py-2.5 px-3.5">Summary of Changes</th>
                              <th className="py-2.5 px-3.5">Modified By</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {loadingAudit ? (
                              <tr>
                                <td colSpan={5} className="py-8 text-center text-neutral-400">
                                  Loading audit trail...
                                </td>
                              </tr>
                            ) : auditLogs.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="py-8 text-center text-neutral-400">
                                  No record
                                </td>
                              </tr>
                            ) : (
                              auditLogs.map((log) => (
                                <tr key={log.id} className="hover:bg-neutral-50/70">
                                  <td className="py-2.5 px-3.5 whitespace-nowrap font-mono text-[11px] text-neutral-600">
                                    {log.created_at ? new Date(log.created_at).toLocaleString('en-IN') : '—'}
                                  </td>
                                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                        ACTION_BADGE_CLS[log.action_type] || ACTION_BADGE_CLS.USER_UPDATED
                                      }`}
                                    >
                                      {log.action_type}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                                    <div className="font-medium text-neutral-900">{log.target_user_name || '—'}</div>
                                    <div className="text-[10px] font-mono text-neutral-400">{log.target_user_login}</div>
                                  </td>
                                  <td className="py-2.5 px-3.5 text-neutral-700">{log.changes_summary || '—'}</td>
                                  <td className="py-2.5 px-3.5 whitespace-nowrap text-neutral-600">
                                    {log.created_by_name || 'Admin'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Staff User Modal */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-900/45 backdrop-blur-xs p-4 flex items-start justify-center">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 border border-neutral-200 shadow-2xl my-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <div>
                <h3 className="text-base font-semibold text-neutral-900">
                  {editingUser ? `Edit Staff User: ${editingUser.full_name}` : 'Create Staff Account (User Master)'}
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Assign credentials, group preset, department, vaults, and operational security policies.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUserModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="pt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={userForm.full_name}
                    onChange={(e) => setUserForm((p) => ({ ...p, full_name: e.target.value }))}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Unique User ID {editingUser ? '(Locked)' : '*'}
                  </label>
                  <input
                    type="text"
                    required={!editingUser}
                    disabled={Boolean(editingUser)}
                    value={userForm.user_id}
                    onChange={(e) => setUserForm((p) => ({ ...p, user_id: e.target.value }))}
                    placeholder="e.g. rahul_sales"
                    className={`w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono ${
                      editingUser ? 'bg-neutral-100 text-neutral-500' : 'bg-neutral-50'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    {editingUser ? 'Reset Password (optional, min 6 chars)' : 'Password *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    minLength={userForm.password ? 6 : undefined}
                    value={userForm.password}
                    onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder={editingUser ? 'Leave blank to keep existing' : 'Min 6 characters'}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Role Preset / User Group *</label>
                  <select
                    value={userForm.user_group}
                    onChange={(e) => {
                      const label = e.target.value;
                      const preset = USER_GROUP_PRESETS.find((p) => p.label === label);
                      const nextRole = preset?.baseRole || userForm.role;
                      const presetMatrix = preset ? buildNamedPresetMatrix(preset.key) : null;
                      const sec = presetMatrix?._security || {};
                      setUserForm((p) => ({
                        ...p,
                        user_group: label,
                        role: nextRole,
                        hr_level:
                          nextRole === 'ADMIN'
                            ? 'DIRECTOR'
                            : nextRole === 'SENIOR_HR'
                              ? 'SENIOR'
                              : nextRole === 'JUNIOR_HR'
                                ? 'JUNIOR'
                                : 'NONE',
                        ...(preset && !editingUser
                          ? {
                              department: sec.department || p.department,
                              allow_edit_days:
                                sec.allow_edit_days !== null && sec.allow_edit_days !== undefined
                                  ? String(sec.allow_edit_days)
                                  : '',
                              allow_data_export: Boolean(sec.allow_data_export),
                              allow_data_import: Boolean(sec.allow_data_import),
                              hide_costing: Boolean(sec.hide_costing),
                              hide_valuation: Boolean(sec.hide_valuation),
                            }
                          : {}),
                      }));
                    }}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  >
                    {USER_GROUP_PRESETS.map((p) => (
                      <option key={p.key} value={p.label}>
                        {p.label} ({p.baseRole})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">System Role</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm((p) => ({ ...p, role: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="SENIOR_HR">SENIOR_HR</option>
                    <option value="JUNIOR_HR">JUNIOR_HR</option>
                    <option value="STAFF">STAFF</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">HR Level</label>
                  <select
                    value={userForm.hr_level}
                    onChange={(e) => setUserForm((p) => ({ ...p, hr_level: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  >
                    <option value="NONE">None</option>
                    <option value="JUNIOR">Junior</option>
                    <option value="SENIOR">Senior</option>
                    <option value="DIRECTOR">Director</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Department</label>
                  <select
                    value={userForm.department}
                    onChange={(e) => setUserForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  >
                    <option value="">All / Unassigned</option>
                    {departmentOptions.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Designation</label>
                  <input
                    type="text"
                    value={userForm.designation}
                    onChange={(e) => setUserForm((p) => ({ ...p, designation: e.target.value }))}
                    placeholder="e.g. Store Cashier"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={userForm.phone}
                    onChange={(e) => setUserForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Allow Edit Days</label>
                  <input
                    type="number"
                    min="0"
                    value={userForm.allow_edit_days}
                    onChange={(e) => setUserForm((p) => ({ ...p, allow_edit_days: e.target.value }))}
                    placeholder="Blank = Unlimited"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1.5">
                  Assigned Location / Vault(s) (leave empty for All Vaults)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {vaultOptions.map((v) => {
                    const active = userForm.assigned_locations.includes(v.code);
                    return (
                      <button
                        key={v.code}
                        type="button"
                        onClick={() =>
                          toggleVaultSelection(
                            userForm.assigned_locations,
                            (next) => setUserForm((p) => ({ ...p, assigned_locations: next })),
                            v.code
                          )
                        }
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer ${
                          active
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                        }`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.allow_data_export}
                    onChange={(e) => setUserForm((p) => ({ ...p, allow_data_export: e.target.checked }))}
                    className="accent-amber-700 w-4 h-4"
                  />
                  <span>Allow Data Export (CSV / Excel)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.allow_data_import}
                    onChange={(e) => setUserForm((p) => ({ ...p, allow_data_import: e.target.checked }))}
                    className="accent-amber-700 w-4 h-4"
                  />
                  <span>Allow Data Import (Templates &amp; Upload)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.hide_costing}
                    onChange={(e) => setUserForm((p) => ({ ...p, hide_costing: e.target.checked }))}
                    className="accent-amber-700 w-4 h-4"
                  />
                  <span>Hide Costing &amp; BOM Rates</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.hide_valuation}
                    onChange={(e) => setUserForm((p) => ({ ...p, hide_valuation: e.target.checked }))}
                    className="accent-amber-700 w-4 h-4"
                  />
                  <span>Hide Valuation &amp; Revenue Totals</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.reveal_real_client_name}
                    onChange={(e) => setUserForm((p) => ({ ...p, reveal_real_client_name: e.target.checked }))}
                    className="accent-amber-700 w-4 h-4"
                  />
                  <span>Can View Unmasked Client Names</span>
                </label>
              </div>

              {editingUser && (
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={userForm.is_active}
                      onChange={(e) => setUserForm((p) => ({ ...p, is_active: e.target.checked }))}
                      className="accent-amber-700 w-4 h-4 rounded"
                    />
                    <span className="font-medium text-neutral-800">Account Active</span>
                  </label>
                  <AuditBadge variant="footer" record={editingUser} />
                </div>
              )}

              <div className="pt-4 border-t border-neutral-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingUser ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
