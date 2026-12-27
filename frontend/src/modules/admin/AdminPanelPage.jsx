import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Users,
  Sliders,
  ToggleLeft,
  ToggleRight,
  Edit3,
  Trash2,
  Check,
  Building2,
  X,
  ChevronDown,
  ChevronRight,
  Lock,
  ShieldAlert,
  CreditCard,
  KeyRound,
  CheckCircle2,
  Clock,
  HardDrive,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import {
  MODULE_PERMISSIONS_REGISTRY,
  applyMasterFlagWithCoupling,
  applyTabFlagWithCoupling,
  buildRolePresetMatrix,
  clearModuleAccess,
  clearModuleMastersAccess,
  deriveLegacyPermissionsFromMatrix,
  getModuleMasterTypes,
  normalizeMatrixWithRegistry,
  setModuleFullAccess,
  setModuleMastersFullAccess,
  setModuleMastersReadAll,
  setModuleReadAll,
  toggleModuleSpecialFlag,
} from '../../config/modulePermissionsConfig.js';
import { MastersManagerPanel } from '../../components/MastersManagerPanel.jsx';
import {
  ALL_BUNDLE_DISCOUNT_PCT,
  DEFAULT_STORAGE_TIERS,
  DEFAULT_USER_TIERS,
  FREE_TRIAL_DAYS,
  calculatePricingBreakdown,
  getTrialDaysRemaining,
} from '../../config/pricingConfig.js';
import { apiRequest } from '../../services/api.js';
import { launchRazorpayCheckout } from '../../utils/razorpayCheckout.js';
import { ShopProfileModal } from '../inventory/ShopProfileModal.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const AdminPanelPage = () => {
  const { user, activeShop, refreshUserProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('users');

  const [users, setUsers] = useState([]);
  const [roleTemplates, setRoleTemplates] = useState({});
  const [shopModules, setShopModules] = useState([]);
  const [modulePricing, setModulePricing] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Selected user for Permissions Matrix tab
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [editingMatrix, setEditingMatrix] = useState(() => buildRolePresetMatrix('STAFF', []));
  const [expandedModules, setExpandedModules] = useState({ inventory: true, clients: true });
  const [savingPerms, setSavingPerms] = useState(false);
  const [savingRoleTpl, setSavingRoleTpl] = useState(false);

  // Add / Edit User Modal
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({
    full_name: '',
    user_id: '',
    email: '',
    password: '',
    role: 'STAFF',
    hr_level: 'NONE',
    designation: '',
    phone: '',
    is_active: true,
  });

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  // Platform Subscription & Storefront Razorpay State
  const [billingStatus, setBillingStatus] = useState(null);
  const [billingCycleSel, setBillingCycleSel] = useState('monthly');
  const [userTierSel, setUserTierSel] = useState('1_user');
  const [storageTierSel, setStorageTierSel] = useState('storage_free');
  const [upgradingPlan, setUpgradingPlan] = useState(false);

  const [sfPayForm, setSfPayForm] = useState({
    key_id: '',
    key_secret: '',
    has_key_secret: false,
    is_enabled: false,
    updated_at: null,
  });
  const [savingSfPay, setSavingSfPay] = useState(false);

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadPaymentAndBillingData = async () => {
    try {
      const [bilRes, sfRes] = await Promise.all([
        apiRequest('/payments/platform/status').catch(() => null),
        apiRequest('/payments/storefront/settings').catch(() => null),
      ]);
      if (bilRes?.success) {
        setBillingStatus(bilRes);
        if (bilRes.shop?.billing_cycle) setBillingCycleSel(bilRes.shop.billing_cycle);
        if (bilRes.shop?.selected_user_tier) setUserTierSel(bilRes.shop.selected_user_tier);
        if (bilRes.shop?.selected_storage_tier) setStorageTierSel(bilRes.shop.selected_storage_tier);
      }
      if (sfRes?.success && sfRes.settings) {
        setSfPayForm({
          key_id: sfRes.settings.key_id || '',
          key_secret: '',
          has_key_secret: Boolean(sfRes.settings.has_key_secret),
          is_enabled: Boolean(sfRes.settings.is_enabled),
          updated_at: sfRes.settings.updated_at || null,
        });
      }
    } catch {
      // ignore if user lacks modules tab read right
    }
  };

  const handlePlatformUpgradeCheckout = async (enabledKeys) => {
    setUpgradingPlan(true);
    try {
      const orderRes = await apiRequest('/payments/platform/create-order', {
        method: 'POST',
        body: JSON.stringify({
          billing_cycle: billingCycleSel,
          selected_module_keys: enabledKeys,
          selected_user_tier: userTierSel,
          selected_storage_tier: storageTierSel,
        }),
      });
      if (!orderRes.success) {
        throw new Error(orderRes.message || 'Unable to start Razorpay checkout');
      }

      const rzpResponse = await launchRazorpayCheckout({
        keyId: orderRes.key_id,
        orderId: orderRes.razorpay_order_id || orderRes.order_id,
        amountPaise: orderRes.amount_paise,
        currency: orderRes.currency || 'INR',
        name: 'NRXTOO Jewellery & Stones Suite',
        description: `${activeShop?.name || 'Boutique'} Subscription (${billingCycleSel === 'yearly' ? 'Yearly' : 'Monthly'})`,
        prefill: {
          name: user?.full_name || activeShop?.name || '',
          email: user?.email || activeShop?.email || '',
          contact: user?.phone || activeShop?.phone || '',
        },
        notes: {
          shop_id: activeShop?.id || '',
          billing_cycle: billingCycleSel,
        },
      });

      const verifyRes = await apiRequest('/payments/platform/verify', {
        method: 'POST',
        body: JSON.stringify(rzpResponse),
      });
      if (!verifyRes.success) {
        throw new Error(verifyRes.message || 'Payment verification failed');
      }
      showFeedback('Subscription payment captured and plan activated!');
      await Promise.all([loadAdminData(), loadPaymentAndBillingData(), refreshUserProfile()]);
    } catch (err) {
      if (err?.message !== 'Payment cancelled by user.') {
        showFeedback(err.message || 'Failed to complete subscription payment', 'error');
      }
    } finally {
      setUpgradingPlan(false);
    }
  };

  const handleSaveStorefrontRazorpay = async (e) => {
    e.preventDefault();
    setSavingSfPay(true);
    try {
      const res = await apiRequest('/payments/storefront/settings', {
        method: 'PUT',
        body: JSON.stringify({
          key_id: sfPayForm.key_id,
          key_secret: sfPayForm.key_secret,
          is_enabled: sfPayForm.is_enabled,
        }),
      });
      if (res.success && res.settings) {
        setSfPayForm({
          key_id: res.settings.key_id || '',
          key_secret: '',
          has_key_secret: Boolean(res.settings.has_key_secret),
          is_enabled: Boolean(res.settings.is_enabled),
          updated_at: res.settings.updated_at || null,
        });
        showFeedback('Storefront Razorpay gateway settings updated.');
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to save storefront Razorpay settings', 'error');
    } finally {
      setSavingSfPay(false);
    }
  };

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const [usersRes, shopRes] = await Promise.all([
        apiRequest('/users'),
        apiRequest('/shops/current'),
      ]);

      if (usersRes.success) {
        const fetchedUsers = usersRes.users || [];
        setUsers(fetchedUsers);
        setRoleTemplates(usersRes.role_templates || {});
        if (fetchedUsers.length > 0 && !selectedUserId) {
          const first = fetchedUsers[0];
          setSelectedUserId(first.id);
          setEditingMatrix(normalizeMatrixWithRegistry(first.tab_permissions, first.role, first.permissions || []));
        } else if (selectedUserId) {
          const current = fetchedUsers.find((u) => u.id === selectedUserId);
          if (current) {
            setEditingMatrix(normalizeMatrixWithRegistry(current.tab_permissions, current.role, current.permissions || []));
          }
        }
      }

      if (shopRes.success) {
        setShopModules(shopRes.modules || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load admin settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
    loadPaymentAndBillingData();
    apiRequest('/module-pricing')
      .then((res) => {
        if (res.success && Array.isArray(res.pricing)) setModulePricing(res.pricing);
      })
      .catch(() => {});
  }, []);

  const handleSelectUserForPerms = (u) => {
    setSelectedUserId(u.id);
    setEditingMatrix(normalizeMatrixWithRegistry(u.tab_permissions, u.role, u.permissions || []));
  };

  const handleApplyRolePreset = (roleName) => {
    const savedTpl = roleTemplates[roleName];
    if (savedTpl) {
      setEditingMatrix(normalizeMatrixWithRegistry(savedTpl, roleName, []));
    } else {
      setEditingMatrix(buildRolePresetMatrix(roleName, []));
    }
  };

  const handleSavePermissions = async () => {
    if (!selectedUserId) return;
    setSavingPerms(true);
    try {
      const legacyPerms = deriveLegacyPermissionsFromMatrix(editingMatrix);
      await apiRequest(`/users/${selectedUserId}`, {
        method: 'PUT',
        body: JSON.stringify({
          tab_permissions: editingMatrix,
          permissions: legacyPerms,
        }),
      });
      if (selectedUserId === user?.id) {
        await refreshUserProfile();
      }
      showFeedback('Granular tab permissions updated and enforced.');
      await loadAdminData();
    } catch (err) {
      showFeedback(err.message || 'Failed to save permissions', 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleSaveRoleTemplate = async (applyToAllRoleUsers = false) => {
    if (!selectedPermUser) return;
    setSavingRoleTpl(true);
    try {
      const res = await apiRequest('/users/role-templates', {
        method: 'PUT',
        body: JSON.stringify({
          role: selectedPermUser.role,
          tab_permissions: editingMatrix,
          apply_to_users: applyToAllRoleUsers,
        }),
      });
      showFeedback(res.message || `Saved ${selectedPermUser.role} template.`);
      await loadAdminData();
    } catch (err) {
      showFeedback(err.message || 'Failed to save role template', 'error');
    } finally {
      setSavingRoleTpl(false);
    }
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setUserForm({
      full_name: '',
      user_id: '',
      email: '',
      password: '',
      role: 'STAFF',
      hr_level: 'NONE',
      designation: '',
      phone: '',
      is_active: true,
    });
    setIsUserModalOpen(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setUserForm({
      full_name: u.full_name || '',
      user_id: u.user_id || '',
      email: u.email || '',
      password: '',
      role: u.role || 'STAFF',
      hr_level: u.hr_level || 'NONE',
      designation: u.designation || '',
      phone: u.phone || '',
      is_active: u.is_active !== false,
    });
    setIsUserModalOpen(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    try {
      if (editingUser) {
        const payload = {
          full_name: userForm.full_name,
          email: userForm.email,
          role: userForm.role,
          hr_level: userForm.hr_level,
          designation: userForm.designation,
          phone: userForm.phone,
          is_active: userForm.is_active,
        };
        if (userForm.password.trim()) {
          payload.password = userForm.password;
        }
        await apiRequest(`/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showFeedback(`Updated ${userForm.full_name}.`);
      } else {
        await apiRequest('/users', {
          method: 'POST',
          body: JSON.stringify(userForm),
        });
        showFeedback(`Created user '${userForm.user_id}'.`);
      }
      setIsUserModalOpen(false);
      await loadAdminData();
    } catch (err) {
      showFeedback(err.message || 'Failed to save user', 'error');
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (!window.confirm(`Remove user '${targetUser.full_name}' (${targetUser.user_id})?`)) {
      return;
    }
    try {
      await apiRequest(`/users/${targetUser.id}`, { method: 'DELETE' });
      showFeedback(`Removed user '${targetUser.user_id}'.`);
      if (selectedUserId === targetUser.id) {
        setSelectedUserId(null);
      }
      await loadAdminData();
    } catch (err) {
      showFeedback(err.message || 'Failed to remove user', 'error');
    }
  };

  const handleToggleModule = async (mod) => {
    try {
      const res = await apiRequest('/shops/current/modules/toggle', {
        method: 'POST',
        body: JSON.stringify({
          module_key: mod.module_key,
          is_enabled: !mod.is_enabled,
        }),
      });
      if (res.success) {
        setShopModules(res.modules || []);
        await refreshUserProfile();
        showFeedback(res.message);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to update module visibility', 'error');
    }
  };

  const selectedPermUser = users.find((u) => u.id === selectedUserId);

  return (
    <ModuleShell
      moduleName="Admin Panel"
      navItems={MODULE_NAV_CONFIG.admin}
      activeTab={activeTab}
      onTabChange={(t) => setActiveTab(t === 'dashboard' ? 'users' : t)}
      onOpenShopProfile={() => setIsProfileModalOpen(true)}
    >

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Manage staff accounts, roles, permissions, and module visibility.
          </p>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => setIsProfileModalOpen(true)}
              className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5 text-neutral-500" />
              <span>Shop Settings</span>
            </button>

            <button
              onClick={openCreateModal}
              className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add User</span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button onClick={() => setFeedback(null)} className="text-current opacity-60 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Tab 1: Users & Roles */}
        {activeTab === 'users' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3.5 px-5">User</th>
                    <th className="py-3.5 px-4">User ID</th>
                    <th className="py-3.5 px-4">Role</th>
                    <th className="py-3.5 px-4">HR Level</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Audit</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-neutral-400">
                        Loading staff accounts...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-neutral-400">
                        No users found.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="hover:bg-neutral-50/70 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-neutral-900">{u.full_name}</div>
                          <div className="text-[11px] text-neutral-500">{u.designation || 'Showroom Staff'}</div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-neutral-700">
                          {u.user_id}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-neutral-800">
                          {u.role}
                        </td>
                        <td className="py-3.5 px-4 text-neutral-600">
                          {u.hr_level || 'NONE'}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`text-[11px] font-medium ${
                              u.is_active !== false ? 'text-emerald-700' : 'text-neutral-400'
                            }`}
                          >
                            {u.is_active !== false ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <AuditBadge variant="table" record={u} />
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => openEditModal(u)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                              title="Edit user"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {u.id !== user?.id && (
                              <button
                                onClick={() => handleDeleteUser(u)}
                                className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                title="Remove user"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Granular Permissions (Access Panel Matrix) */}
        {activeTab === 'permissions' && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
            {/* User Selector List */}
            <div className="lg:col-span-1 bg-white rounded-2xl border border-neutral-200 p-4 space-y-2 h-fit">
              <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider px-2 pb-2 border-b border-neutral-100">
                Select Staff Account
              </h3>
              {users.map((u) => {
                const effMatrix = normalizeMatrixWithRegistry(u.tab_permissions, u.role, u.permissions || []);
                const readableCount = MODULE_PERMISSIONS_REGISTRY.reduce(
                  (sum, m) =>
                    sum + m.tabs.filter((t) => effMatrix[m.key]?.tabs?.[t.key]?.read).length,
                  0
                );
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleSelectUserForPerms(u)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer flex items-center justify-between ${
                      selectedUserId === u.id
                        ? 'border-amber-700/40 bg-amber-50/60 text-neutral-900'
                        : 'border-transparent hover:bg-neutral-50 text-neutral-700'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-medium truncate">{u.full_name}</div>
                      <div className="text-[11px] text-neutral-500 font-mono truncate">
                        {u.user_id} • {u.role}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 shrink-0">
                      {u.role === 'ADMIN' ? 'ALL' : `${readableCount} tabs`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Per-Module, Per-Tab CRUD Accordion Matrix */}
            <div className="lg:col-span-3 bg-white rounded-2xl border border-neutral-200 p-5 sm:p-6 space-y-5">
              {selectedPermUser ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-semibold text-neutral-900">
                          {selectedPermUser.full_name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-700">
                          {selectedPermUser.role}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Configure per-module, per-tab Read, Create, Edit / Update, and Delete access.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          const allOpen = MODULE_PERMISSIONS_REGISTRY.every((m) => expandedModules[m.key]);
                          const next = {};
                          MODULE_PERMISSIONS_REGISTRY.forEach((m) => {
                            next[m.key] = !allOpen;
                          });
                          setExpandedModules(next);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                      >
                        {MODULE_PERMISSIONS_REGISTRY.every((m) => expandedModules[m.key]) ? 'Collapse All' : 'Expand All'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyRolePreset(selectedPermUser.role)}
                        className="px-3 py-1.5 rounded-lg border border-neutral-200 text-xs text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 cursor-pointer"
                      >
                        Reset to Role Default
                      </button>

                      {selectedPermUser.role !== 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => handleSaveRoleTemplate(false)}
                          disabled={savingRoleTpl}
                          className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer disabled:opacity-50"
                          title="Save this matrix as default template for this Role"
                        >
                          {savingRoleTpl ? 'Saving...' : `Save ${selectedPermUser.role} Preset`}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleSavePermissions}
                        disabled={savingPerms}
                        className="px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{savingPerms ? 'Saving...' : 'Save Permissions'}</span>
                      </button>
                    </div>
                  </div>

                  {selectedPermUser.role === 'ADMIN' && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        <strong>Owner / Admin Safety Guard:</strong> Accounts with role <code className="font-mono">ADMIN</code> automatically retain full bypass access to prevent accidental tenant lockout. Select a non-admin role account (<code className="font-mono">STAFF</code>, <code className="font-mono">JUNIOR_HR</code>, <code className="font-mono">SENIOR_HR</code>) to enforce restricted CRUD matrices.
                      </span>
                    </div>
                  )}

                  <div className="space-y-3">
                    {MODULE_PERMISSIONS_REGISTRY.map((mod) => {
                      const isExpanded = Boolean(expandedModules[mod.key]);
                      const shopModRow = shopModules.find((sm) => sm.module_key === mod.key);
                      const isShopEnabled = shopModRow ? shopModRow.is_enabled !== false : true;
                      const modState = editingMatrix[mod.key] || { flags: {}, tabs: {} };
                      const readCount = mod.tabs.filter((t) => modState.tabs?.[t.key]?.read).length;

                      return (
                        <div key={mod.key} className="border border-neutral-200 rounded-2xl overflow-hidden bg-white">
                          {/* Accordion Header */}
                          <div className="px-4 py-3 bg-neutral-50/80 flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedModules((prev) => ({ ...prev, [mod.key]: !prev[mod.key] }))
                              }
                              className="flex items-center gap-2.5 text-left cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-neutral-500" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-neutral-500" />
                              )}
                              <span className="text-xs font-semibold text-neutral-900">{mod.label}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white border border-neutral-200 text-neutral-600">
                                {readCount}/{mod.tabs.length} Read
                              </span>
                              {!isShopEnabled && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-neutral-200 text-neutral-600">
                                  Shop Module Off
                                </span>
                              )}
                            </button>

                            <div className="flex items-center gap-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMatrix((prev) => setModuleReadAll(prev, mod.key));
                                  setExpandedModules((prev) => ({ ...prev, [mod.key]: true }));
                                }}
                                className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 font-medium cursor-pointer"
                              >
                                Read All
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMatrix((prev) => setModuleFullAccess(prev, mod.key));
                                  setExpandedModules((prev) => ({ ...prev, [mod.key]: true }));
                                }}
                                className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                              >
                                Full Access
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingMatrix((prev) => clearModuleAccess(prev, mod.key))}
                                className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-rose-50 text-neutral-500 hover:text-rose-700 cursor-pointer"
                              >
                                Clear All
                              </button>
                            </div>
                          </div>

                          {/* Accordion Body */}
                          {isExpanded && (
                            <div className="border-t border-neutral-200">
                              {Array.isArray(mod.specialFlags) && mod.specialFlags.length > 0 && (
                                <div className="px-4 py-3 bg-amber-50/50 border-b border-neutral-200 space-y-2">
                                  {mod.specialFlags.map((flag) => {
                                    const flagVal = Boolean(modState.flags?.[flag.key]);
                                    return (
                                      <label
                                        key={flag.key}
                                        className="flex flex-wrap items-center justify-between gap-3 text-xs cursor-pointer"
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
                                          checked={flagVal}
                                          onChange={(e) =>
                                            setEditingMatrix((prev) =>
                                              toggleModuleSpecialFlag(prev, mod.key, flag.key, e.target.checked)
                                            )
                                          }
                                          className="accent-amber-700 w-4 h-4 rounded"
                                        />
                                      </label>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-neutral-50/60 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                                      <th className="py-2.5 px-4">Tab / View</th>
                                      <th className="py-2.5 px-3 text-center w-24">Read</th>
                                      <th className="py-2.5 px-3 text-center w-24">Create</th>
                                      <th className="py-2.5 px-3 text-center w-28">Edit / Update</th>
                                      <th className="py-2.5 px-3 text-center w-24">Delete</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-neutral-100">
                                    {mod.tabs.map((tab) => {
                                      const flags = modState.tabs?.[tab.key] || {
                                        read: false,
                                        create: false,
                                        update: false,
                                        delete: false,
                                      };
                                      return (
                                        <tr key={tab.key} className="hover:bg-neutral-50/70">
                                          <td className="py-2.5 px-4 font-medium text-neutral-800">
                                            {tab.label}
                                          </td>
                                          {['read', 'create', 'update', 'delete'].map((act) => (
                                            <td key={act} className="py-2.5 px-3 text-center">
                                              <input
                                                type="checkbox"
                                                aria-label={`${mod.label} ${tab.label} ${act}`}
                                                checked={Boolean(flags[act])}
                                                onChange={(e) =>
                                                  setEditingMatrix((prev) =>
                                                    applyTabFlagWithCoupling(
                                                      prev,
                                                      mod.key,
                                                      tab.key,
                                                      act,
                                                      e.target.checked
                                                    )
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

                              {/* Masters RBAC Section per Module */}
                              {getModuleMasterTypes(mod.key).length > 0 && (
                                <div className="border-t border-neutral-200 bg-neutral-50/40">
                                  <div className="px-4 py-2.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-700">
                                      Masters RBAC ({mod.label})
                                    </span>
                                    <div className="flex items-center gap-1.5 text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() => setEditingMatrix((prev) => setModuleMastersReadAll(prev, mod.key))}
                                        className="px-2 py-0.5 rounded border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                                      >
                                        Masters Read All
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingMatrix((prev) => setModuleMastersFullAccess(prev, mod.key))}
                                        className="px-2 py-0.5 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 cursor-pointer"
                                      >
                                        Masters Full
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingMatrix((prev) => clearModuleMastersAccess(prev, mod.key))}
                                        className="px-2 py-0.5 rounded border border-neutral-200 bg-white hover:bg-rose-50 text-neutral-500 hover:text-rose-700 cursor-pointer"
                                      >
                                        Clear Masters
                                      </button>
                                    </div>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold text-neutral-500 uppercase">
                                          <th className="py-2 px-4">Master Type</th>
                                          <th className="py-2 px-3 text-center w-24">master_read</th>
                                          <th className="py-2 px-3 text-center w-24">master_create</th>
                                          <th className="py-2 px-3 text-center w-28">master_update</th>
                                          <th className="py-2 px-3 text-center w-24">master_delete</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-neutral-100 bg-white">
                                        {getModuleMasterTypes(mod.key).map((mt) => {
                                          const mFlags = modState.masters?.[mt.key] || {
                                            master_read: true,
                                            master_create: false,
                                            master_update: false,
                                            master_delete: false,
                                          };
                                          return (
                                            <tr key={mt.key} className="hover:bg-neutral-50/70">
                                              <td className="py-2 px-4 font-medium text-neutral-800">
                                                <div>{mt.label}</div>
                                              </td>
                                              {['master_read', 'master_create', 'master_update', 'master_delete'].map((mAct) => (
                                                <td key={mAct} className="py-2 px-3 text-center">
                                                  <input
                                                    type="checkbox"
                                                    aria-label={`${mod.label} ${mt.label} ${mAct}`}
                                                    checked={Boolean(mFlags[mAct])}
                                                    onChange={(e) =>
                                                      setEditingMatrix((prev) =>
                                                        applyMasterFlagWithCoupling(
                                                          prev,
                                                          mod.key,
                                                          mt.key,
                                                          mAct,
                                                          e.target.checked
                                                        )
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
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-xs text-neutral-400">
                  Select a staff account to manage permissions.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2.5: Centralized Masters Registry (admin?tab=masters) */}
        {activeTab === 'masters' && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-neutral-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-neutral-900">Centralized Masters Registry</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Configure standardized dropdown masters across all modules scoped to {activeShop?.name}. Masters in active use are protected from hard deletion (use Archive instead).
              </p>
            </div>
            <MastersManagerPanel fixedModuleKey={null} compact={false} />
          </div>
        )}

        {/* Tab 3: Module Visibility & Settings */}
        {activeTab === 'modules' && (
          <div className="bg-white rounded-2xl border border-neutral-200 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
              <div>
                <h3 className="text-base font-semibold text-neutral-900">
                  Module Visibility & Workspace Settings
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Show or hide modules in the App Launcher and navigation bar for {activeShop?.name}.
                </p>
                {modulePricing.length > 0 && (() => {
                  const enabledKeys = shopModules.filter((m) => m.is_enabled).map((m) => m.module_key);
                  const activeUserTier =
                    DEFAULT_USER_TIERS.find((u) => u.id === activeShop?.selected_user_tier) || DEFAULT_USER_TIERS[0];
                  const activeStorageTier =
                    DEFAULT_STORAGE_TIERS.find((s) => s.id === activeShop?.selected_storage_tier) ||
                    DEFAULT_STORAGE_TIERS[0];
                  const breakdown = calculatePricingBreakdown({
                    modules: modulePricing,
                    selectedKeys: enabledKeys,
                    billingCycle: activeShop?.billing_cycle || 'monthly',
                    userTier: activeUserTier,
                    storageTier: activeStorageTier,
                  });
                  const trialDaysLeft = getTrialDaysRemaining(activeShop?.trial_ends_at);
                  const bundleLabel =
                    activeShop?.selected_bundle === 'starter'
                      ? 'Starter Stack'
                      : breakdown.isAllBundle
                      ? 'All Modules Bundle'
                      : 'Custom Stack';

                  return (
                    <div className="mt-3 p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                      {trialDaysLeft !== null && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-700 text-white text-[11px] font-semibold">
                          {trialDaysLeft > 0
                            ? `${trialDaysLeft} of ${FREE_TRIAL_DAYS} trial days left`
                            : 'Trial ended'}
                        </span>
                      )}
                      <span className="text-neutral-700">
                        Active Bundle: <strong className="font-semibold text-neutral-900">{bundleLabel}</strong> ({enabledKeys.length}/{shopModules.length} enabled)
                      </span>
                      <span className="text-neutral-700 font-mono">
                        Subtotal: ₹{breakdown.afterDiscount.toLocaleString()}
                        {breakdown.bundleDiscount > 0 ? ` (-${ALL_BUNDLE_DISCOUNT_PCT}% bundle)` : ''}
                        {' '}+ 18% GST (₹{breakdown.gstAmount.toLocaleString()}) ={' '}
                        <strong className="text-amber-900">
                          ₹{breakdown.grandTotal.toLocaleString()}/{activeShop?.billing_cycle === 'yearly' ? 'yr' : 'mo'}
                        </strong>
                      </span>
                    </div>
                  );
                })()}
              </div>

              <button
                onClick={() => setIsProfileModalOpen(true)}
                className="px-4 py-2 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer self-start"
              >
                Edit Shop Branding & GST Settings
              </button>
            </div>

            <div className="divide-y divide-neutral-100">
              {shopModules.map((mod) => {
                const isLockedCore = mod.module_key === 'inventory' || mod.module_key === 'admin';
                return (
                  <div
                    key={mod.module_key}
                    className="py-4 flex items-center justify-between gap-4"
                  >
                    <div>
                      <h4 className="text-sm font-medium text-neutral-900 flex items-center gap-2">
                        <span>{mod.module_name}</span>
                        {(() => {
                          const p = modulePricing.find((x) => x.module_key === mod.module_key);
                          if (!p) return null;
                          return (
                            <span className="text-[11px] font-mono font-normal text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md">
                              {Number(p.monthly_price) === 0 ? 'Included' : `₹${Number(p.monthly_price).toLocaleString()}/mo`}
                            </span>
                          );
                        })()}
                      </h4>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        {mod.description}
                      </p>
                    </div>

                    {isLockedCore ? (
                      <span className="text-xs text-neutral-400 font-medium px-3 py-1 bg-neutral-100 rounded-lg">
                        Always Active
                      </span>
                    ) : (
                      <button
                        onClick={() => handleToggleModule(mod)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          mod.is_enabled
                            ? 'bg-amber-700 text-white border-amber-700 hover:bg-amber-800'
                            : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                        }`}
                      >
                        {mod.is_enabled ? (
                          <>
                            <ToggleRight className="w-4 h-4" />
                            <span>Visible</span>
                          </>
                        ) : (
                          <>
                            <ToggleLeft className="w-4 h-4" />
                            <span>Hidden</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Platform Subscription & Razorpay Billing (Shop Owner -> NRXTOO) */}
            {(() => {
              const enabledKeys = shopModules.filter((m) => m.is_enabled).map((m) => m.module_key);
              const activeUserTier = DEFAULT_USER_TIERS.find((u) => u.id === userTierSel) || DEFAULT_USER_TIERS[0];
              const activeStorageTier =
                DEFAULT_STORAGE_TIERS.find((s) => s.id === storageTierSel) || DEFAULT_STORAGE_TIERS[0];
              const breakdown =
                modulePricing.length > 0
                  ? calculatePricingBreakdown({
                      modules: modulePricing,
                      selectedKeys: enabledKeys,
                      billingCycle: billingCycleSel,
                      userTier: activeUserTier,
                      storageTier: activeStorageTier,
                    })
                  : null;
              const validity = billingStatus?.validity || activeShop?.validity || {};
              const planStatus = validity.plan_status || activeShop?.plan_status || 'TRIAL';
              const daysLeft = validity.days_remaining ?? getTrialDaysRemaining(activeShop?.trial_ends_at) ?? 0;
              const usage = billingStatus?.usage || {};
              const ledgerRows = billingStatus?.ledger || billingStatus?.payments || [];
              const trialRows = billingStatus?.trial_logs || [];
              const usedMb = Number((Number(usage.storage_used_bytes || 0) / (1024 * 1024)).toFixed(2));
              const quotaGb = Number(usage.storage_quota_gb || activeStorageTier.gb || 5);

              return (
                <div className="pt-6 border-t border-neutral-200 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-amber-700" />
                        <span>NRXTOO Subscription Plan &amp; Billing (Razorpay)</span>
                      </h4>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Manage your boutique’s active plan validity, user seats, cloud media quota, and GST receipts.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          planStatus === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : planStatus === 'EXPIRED'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {planStatus}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-700 text-[11px] font-medium flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{daysLeft > 0 ? `${daysLeft} days left` : 'Expired'}</span>
                      </span>
                    </div>
                  </div>

                  {/* Live Usage & Validity Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50">
                      <span className="text-[11px] text-neutral-500">Validity Window</span>
                      <div className="font-semibold text-neutral-900 mt-1">
                        {validity.current_period_start
                          ? new Date(validity.current_period_start).toLocaleDateString('en-IN')
                          : '—'}{' '}
                        →{' '}
                        {validity.effective_end_at
                          ? new Date(validity.effective_end_at).toLocaleDateString('en-IN')
                          : '—'}
                      </div>
                      <span className="text-[11px] text-neutral-500 block mt-0.5">
                        Plan: {validity.subscription_plan || 'free_trial'} ({validity.billing_cycle || 'monthly'})
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50">
                      <span className="text-[11px] text-neutral-500 flex items-center gap-1">
                        <Users className="w-3 h-3 text-amber-700" />
                        Staff Accounts Usage
                      </span>
                      <div className="font-semibold text-neutral-900 mt-1 font-mono">
                        {usage.created_users ?? users.length} / {usage.allowed_user_limit ?? activeUserTier.maxUsers} users
                      </div>
                      <span className="text-[11px] text-neutral-500 block mt-0.5">Active staff logins</span>
                    </div>
                    <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50">
                      <span className="text-[11px] text-neutral-500 flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-amber-700" />
                        Media Storage Usage
                      </span>
                      <div className="font-semibold text-neutral-900 mt-1 font-mono">
                        {usedMb >= 1024 ? `${(usedMb / 1024).toFixed(2)} GB` : `${usedMb} MB`} / {quotaGb} GB
                      </div>
                      <div className="w-full h-1.5 bg-neutral-200 rounded-full overflow-hidden mt-1.5">
                        <div
                          className="h-full bg-amber-700 rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(2, Number(usage.storage_percent_used || 0)))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Plan Upgrade Checkout Controls */}
                  {user?.role === 'ADMIN' && (
                    <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/70 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Billing Cycle</label>
                          <div className="grid grid-cols-2 gap-1 bg-white p-1 rounded-lg border border-neutral-200">
                            {['monthly', 'yearly'].map((cyc) => (
                              <button
                                key={cyc}
                                type="button"
                                onClick={() => setBillingCycleSel(cyc)}
                                className={`py-1.5 rounded-md font-medium capitalize cursor-pointer ${
                                  billingCycleSel === cy
                                    ? 'bg-amber-700 text-white'
                                    : 'text-neutral-600 hover:text-neutral-900'
                                }`}
                              >
                                {cyc}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Team Size Tier</label>
                          <select
                            value={userTierSel}
                            onChange={(e) => setUserTierSel(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-lg text-xs"
                          >
                            {DEFAULT_USER_TIERS.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label} ({t.monthlyPrice === 0 ? 'Included' : `₹${t.monthlyPrice}/mo`})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">Cloud Storage Quota</label>
                          <select
                            value={storageTierSel}
                            onChange={(e) => setStorageTierSel(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-lg text-xs"
                          >
                            {DEFAULT_STORAGE_TIERS.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label} ({s.monthlyPrice === 0 ? 'Free' : `₹${s.monthlyPrice}/mo`})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {breakdown && (
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-200 text-xs">
                          <div className="space-y-0.5 text-neutral-600">
                            <div>
                              Subtotal: <span className="font-mono text-neutral-900">₹{breakdown.afterDiscount.toLocaleString('en-IN')}</span>
                              {' '}• GST (18%): <span className="font-mono text-neutral-900">₹{breakdown.gstAmount.toLocaleString('en-IN')}</span>
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              Covers {enabledKeys.length} active modules, {activeUserTier.label}, and {activeStorageTier.label}.
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={upgradingPlan}
                            onClick={() => handlePlatformUpgradeCheckout(enabledKeys)}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>
                              {upgradingPlan
                                ? 'Opening Razorpay...'
                                : `Pay ₹${breakdown.grandTotal.toLocaleString('en-IN')} via Razorpay`}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Platform Payment & Trial History Table */}
                  <div className="space-y-2">
                    <h5 className="text-xs font-semibold text-neutral-800">Platform Payment &amp; Trial History</h5>
                    {ledgerRows.length === 0 && trialRows.length === 0 ? (
                      <div className="p-4 rounded-xl border border-neutral-200 text-center text-xs text-neutral-400">
                        No record
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {ledgerRows.length > 0 && (
                          <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-500">
                                  <th className="py-2.5 px-3">Date</th>
                                  <th className="py-2.5 px-3">Plan / Cycle</th>
                                  <th className="py-2.5 px-3">Razorpay Order / Payment ID</th>
                                  <th className="py-2.5 px-3 text-right">Amount</th>
                                  <th className="py-2.5 px-3 text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-neutral-100">
                                {ledgerRows.map((row) => (
                                  <tr key={row.id}>
                                    <td className="py-2.5 px-3 text-neutral-600">
                                      {new Date(row.paid_at || row.created_at).toLocaleDateString('en-IN')}
                                    </td>
                                    <td className="py-2.5 px-3 font-medium text-neutral-900">
                                      {row.plan_code || 'custom'} ({row.billing_cycle})
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-600">
                                      {row.razorpay_payment_id || row.razorpay_order_id || '—'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-neutral-900">
                                      ₹{Number(row.amount_inr || 0).toLocaleString('en-IN')}
                                    </td>
                                    <td className="py-2.5 px-3 text-right">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                          row.status === 'CAPTURED'
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : 'bg-neutral-100 text-neutral-600'
                                        }`}
                                      >
                                        {row.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {trialRows.length > 0 && (
                          <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-100 text-xs">
                            {trialRows.map((tr) => (
                              <div key={tr.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-medium text-neutral-900">
                                    Trial Adjustment: {tr.extended_days >= 0 ? `+${tr.extended_days}` : tr.extended_days} days
                                  </span>
                                  {tr.reason && <span className="text-neutral-500"> — {tr.reason}</span>}
                                </div>
                                <span className="text-[11px] text-neutral-500 font-mono">
                                  New End: {tr.new_trial_ends_at ? new Date(tr.new_trial_ends_at).toLocaleDateString('en-IN') : '—'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Storefront Checkout Razorpay Settings (Customer -> Shop Owner) */}
            <form
              onSubmit={handleSaveStorefrontRazorpay}
              className="pt-6 border-t border-neutral-200 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-700" />
                    <span>Online Storefront Checkout Gateway (Customer → Your Shop)</span>
                  </h4>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Connect your own Razorpay account so customers on /shop/{activeShop?.slug} can pay online directly. Key Secret is AES-256-GCM encrypted at rest and never exposed publicly.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sfPayForm.is_enabled}
                    onChange={(e) => setSfPayForm((p) => ({ ...p, is_enabled: e.target.checked }))}
                    className="rounded border-neutral-300 text-amber-700"
                  />
                  <span>Enable Online Checkout (Razorpay)</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Your Razorpay Key ID
                  </label>
                  <input
                    type="text"
                    value={sfPayForm.key_id}
                    onChange={(e) => setSfPayForm((p) => ({ ...p, key_id: e.target.value }))}
                    placeholder="rzp_live_... or rzp_test_..."
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Your Razorpay Key Secret {sfPayForm.has_key_secret && <span className="text-emerald-700 font-normal">(Saved)</span>}
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={sfPayForm.key_secret}
                    onChange={(e) => setSfPayForm((p) => ({ ...p, key_secret: e.target.value }))}
                    placeholder={
                      sfPayForm.has_key_secret
                        ? '•••••••••••••••• (leave blank to keep existing)'
                        : 'Enter Razorpay Key Secret'
                    }
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[11px] text-neutral-500">
                  {sfPayForm.is_enabled
                    ? 'Storefront bag will display Pay Now via Razorpay and automatically post paid orders to Accounting & Inventory.'
                    : 'Currently in Inquiry / Offline Order Request mode until enabled.'}
                </span>
                <button
                  type="submit"
                  disabled={savingSfPay}
                  className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {savingSfPay ? 'Saving Gateway...' : 'Save Storefront Razorpay'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* Add / Edit User Modal */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">
                {editingUser ? `Edit ${editingUser.full_name}` : 'Create Staff Account'}
              </h3>
              <button
                onClick={() => setIsUserModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="pt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={userForm.full_name}
                  onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              {!editingUser && (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Unique User ID *</label>
                  <input
                    type="text"
                    required
                    value={userForm.user_id}
                    onChange={(e) => setUserForm({ ...userForm, user_id: e.target.value })}
                    placeholder="e.g. rahul_sales"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                  />
                </div>
              )}

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  {editingUser ? 'New Password (leave blank to keep current)' : 'Password *'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Role *</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => {
                      const nextRole = e.target.value;
                      const autoHr =
                        nextRole === 'ADMIN'
                          ? 'DIRECTOR'
                          : nextRole === 'SENIOR_HR'
                          ? 'SENIOR'
                          : nextRole === 'JUNIOR_HR'
                          ? 'JUNIOR'
                          : 'NONE';
                      setUserForm({ ...userForm, role: nextRole, hr_level: autoHr });
                    }}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="SENIOR_HR">Senior HR</option>
                    <option value="JUNIOR_HR">Junior HR</option>
                    <option value="STAFF">Staff</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">HR Level</label>
                  <select
                    value={userForm.hr_level}
                    onChange={(e) => setUserForm({ ...userForm, hr_level: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    <option value="NONE">None</option>
                    <option value="JUNIOR">Junior</option>
                    <option value="SENIOR">Senior</option>
                    <option value="DIRECTOR">Director</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Designation</label>
                  <input
                    type="text"
                    value={userForm.designation}
                    onChange={(e) => setUserForm({ ...userForm, designation: e.target.value })}
                    placeholder="e.g. Store Cashier"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={userForm.phone}
                    onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              {editingUser && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.is_active}
                    onChange={(e) => setUserForm({ ...userForm, is_active: e.target.checked })}
                    className="accent-amber-700 w-4 h-4 rounded"
                  />
                  <span className="text-neutral-700 font-medium">Account Active</span>
                </label>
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
                  className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer"
                >
                  {editingUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isProfileModalOpen && (
        <ShopProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}
    </ModuleShell>
  );
};
