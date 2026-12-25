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
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import {
  ALL_BUNDLE_DISCOUNT_PCT,
  DEFAULT_STORAGE_TIERS,
  DEFAULT_USER_TIERS,
  FREE_TRIAL_DAYS,
  calculatePricingBreakdown,
  getTrialDaysRemaining,
} from '../../config/pricingConfig.js';
import { apiRequest } from '../../services/api.js';
import { ShopProfileModal } from '../inventory/ShopProfileModal.jsx';

const PERMISSION_GROUPS = [
  {
    group: 'Shop & Inventory',
    items: [
      { key: 'inventory:view', label: 'View Inventory Vault' },
      { key: 'inventory:create', label: 'Add New Items' },
      { key: 'inventory:edit', label: 'Edit Item Details' },
      { key: 'inventory:delete', label: 'Delete Items' },
      { key: 'inventory:purchase', label: 'Record Purchases' },
      { key: 'inventory:sale', label: 'Record Counter Sales' },
    ],
  },
  {
    group: 'Admin & Store Settings',
    items: [
      { key: 'admin:manage', label: 'Access Admin Panel' },
      { key: 'shop:manage', label: 'Edit Shop Branding & Modules' },
    ],
  },
  {
    group: 'HR Management',
    items: [
      { key: 'hr:view', label: 'View HR Attendance & Leave' },
      { key: 'hr:manage', label: 'Approve Leaves & Gatepasses' },
      { key: 'hr:salary', label: 'View & Manage Staff Salaries' },
    ],
  },
  {
    group: 'Clients, Billing, E-Commerce & Flow Chart (FMS)',
    items: [
      { key: 'clients:view', label: 'View VIP Clients & Catalogues' },
      { key: 'clients:manage', label: 'Create Private Catalogue Links' },
      { key: 'accounting:view', label: 'Access Accounting & Billing' },
      { key: 'ecommerce:view', label: 'Manage Online Storefront' },
      { key: 'fms:view', label: 'View & Run Process Flows (FMS)' },
      { key: 'fms:manage', label: 'Build & Edit Custom Flows (FMS)' },
    ],
  },
];

const ROLE_PRESETS = {
  ADMIN: [
    'inventory:view', 'inventory:create', 'inventory:edit', 'inventory:delete',
    'inventory:purchase', 'inventory:sale', 'shop:manage', 'admin:manage',
    'hr:view', 'hr:manage', 'hr:salary', 'clients:view', 'clients:manage',
    'accounting:view', 'ecommerce:view', 'fms:view', 'fms:manage',
  ],
  SENIOR_HR: ['inventory:view', 'hr:view', 'hr:manage', 'hr:salary', 'clients:view', 'fms:view', 'fms:manage'],
  JUNIOR_HR: ['inventory:view', 'hr:view', 'clients:view', 'fms:view'],
  STAFF: ['inventory:view', 'inventory:sale', 'clients:view', 'fms:view'],
};

export const AdminPanelPage = () => {
  const { user, activeShop, refreshUserProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('users');

  const [users, setUsers] = useState([]);
  const [shopModules, setShopModules] = useState([]);
  const [modulePricing, setModulePricing] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Selected user for Permissions tab
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [editingPermissions, setEditingPermissions] = useState([]);
  const [savingPerms, setSavingPerms] = useState(false);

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

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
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
        if (fetchedUsers.length > 0 && !selectedUserId) {
          setSelectedUserId(fetchedUsers[0].id);
          setEditingPermissions(fetchedUsers[0].permissions || []);
        } else if (selectedUserId) {
          const current = fetchedUsers.find((u) => u.id === selectedUserId);
          if (current) setEditingPermissions(current.permissions || []);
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
    apiRequest('/module-pricing')
      .then((res) => {
        if (res.success && Array.isArray(res.pricing)) setModulePricing(res.pricing);
      })
      .catch(() => {});
  }, []);

  const handleSelectUserForPerms = (u) => {
    setSelectedUserId(u.id);
    setEditingPermissions(u.permissions || []);
  };

  const togglePermissionFlag = (permKey) => {
    setEditingPermissions((prev) =>
      prev.includes(permKey) ? prev.filter((p) => p !== permKey) : [...prev, permKey]
    );
  };

  const handleApplyRolePreset = (roleName) => {
    setEditingPermissions([...(ROLE_PRESETS[roleName] || [])]);
  };

  const handleSavePermissions = async () => {
    if (!selectedUserId) return;
    setSavingPerms(true);
    try {
      await apiRequest(`/users/${selectedUserId}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: editingPermissions }),
      });
      showFeedback('Granular permissions updated.');
      await loadAdminData();
    } catch (err) {
      showFeedback(err.message || 'Failed to save permissions', 'error');
    } finally {
      setSavingPerms(false);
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
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-neutral-400">
                        Loading staff accounts...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-neutral-400">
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

        {/* Tab 2: Granular Permissions */}
        {activeTab === 'permissions' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* User Selector List */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-2 h-fit">
              <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider px-2 pb-2 border-b border-neutral-100">
                Select Staff Account
              </h3>
              {users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => handleSelectUserForPerms(u)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer flex items-center justify-between ${
                    selectedUserId === u.id
                      ? 'border-amber-700/40 bg-amber-50/60 text-neutral-900'
                      : 'border-transparent hover:bg-neutral-50 text-neutral-700'
                  }`}
                >
                  <div>
                    <div className="font-medium">{u.full_name}</div>
                    <div className="text-[11px] text-neutral-500 font-mono">
                      {u.user_id} • {u.role}
                    </div>
                  </div>
                  <span className="text-[11px] text-neutral-400">
                    {(u.permissions || []).length}
                  </span>
                </button>
              ))}
            </div>

            {/* Permissions Matrix */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 p-6 space-y-6">
              {selectedPermUser ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
                    <div>
                      <h3 className="text-base font-semibold text-neutral-900">
                        {selectedPermUser.full_name}
                      </h3>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Role: {selectedPermUser.role} • {editingPermissions.length} active permissions
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleApplyRolePreset(selectedPermUser.role)}
                        className="px-3 py-1.5 rounded-lg border border-neutral-200 text-xs text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 cursor-pointer"
                      >
                        Reset to Role Default
                      </button>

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

                  <div className="space-y-6">
                    {PERMISSION_GROUPS.map((grp) => (
                      <div key={grp.group}>
                        <h4 className="text-xs font-semibold text-neutral-700 mb-3">
                          {grp.group}
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {grp.items.map((item) => {
                            const checked = editingPermissions.includes(item.key);
                            return (
                              <label
                                key={item.key}
                                className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                                  checked
                                    ? 'border-amber-700/40 bg-amber-50/40 text-neutral-900'
                                    : 'border-neutral-200 hover:bg-neutral-50 text-neutral-600'
                                }`}
                              >
                                <span className="font-medium">{item.label}</span>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePermissionFlag(item.key)}
                                  className="accent-amber-700 w-4 h-4 rounded"
                                />
                              </label>
                            );
                          })}
                        </div>
                        {grp.group === 'Shop & Inventory' && (() => {
                          const enabledTypes = (
                            Array.isArray(activeShop?.inventory_types_config) && activeShop.inventory_types_config.length > 0
                              ? activeShop.inventory_types_config.filter((t) => t.is_enabled)
                              : [
                                  { key: 'jewellery', label: 'Jewellery' },
                                  { key: 'stones', label: 'Stones' },
                                ]
                          );
                          return (
                            <div className="mt-4 p-4 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-neutral-800">
                                  Category Access Matrix (Per Inventory Type)
                                </span>
                                <div className="flex items-center gap-2 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const allKeys = enabledTypes.flatMap((t) => [
                                        `inventory:type:${t.key}:view`,
                                        `inventory:type:${t.key}:write`,
                                        `inventory:type:${t.key}:stock`,
                                      ]);
                                      setEditingPermissions((prev) => Array.from(new Set([...prev, ...allKeys])));
                                    }}
                                    className="px-2.5 py-1 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                                  >
                                    Allow All Enabled
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPermissions((prev) =>
                                        prev.filter((p) => !String(p).startsWith('inventory:type:'))
                                      );
                                    }}
                                    className="px-2.5 py-1 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100 text-neutral-500 cursor-pointer"
                                  >
                                    Reset to Role Default
                                  </button>
                                </div>
                              </div>
                              <div className="divide-y divide-neutral-200 bg-white border border-neutral-200 rounded-lg text-xs">
                                {enabledTypes.map((t) => (
                                  <div key={t.key} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-medium text-neutral-900">{t.label}</span>
                                    <div className="flex items-center gap-4">
                                      {[
                                        { action: 'view', label: 'View' },
                                        { action: 'write', label: 'Create/Edit' },
                                        { action: 'stock', label: 'Stock/Delete' },
                                      ].map(({ action, label }) => {
                                        const permKey = `inventory:type:${t.key}:${action}`;
                                        const checked = editingPermissions.includes(permKey);
                                        return (
                                          <label key={permKey} className="inline-flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer">
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={() => togglePermissionFlag(permKey)}
                                              className="accent-amber-700"
                                            />
                                            <span>{label}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ))}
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
