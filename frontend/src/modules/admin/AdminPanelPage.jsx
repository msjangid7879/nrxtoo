import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  Users,
  ToggleLeft,
  ToggleRight,
  Building2,
  X,
  CreditCard,
  KeyRound,
  CheckCircle2,
  Clock,
  HardDrive,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { MastersManagerPanel } from '../../components/MastersManagerPanel.jsx';
import { AccountMasterPanel } from './AccountMasterPanel.jsx';
import { DataMigrationCenter } from './DataMigrationCenter.jsx';
import { UserMasterPermissionsPanel } from './UserMasterPermissionsPanel.jsx';
import { NpdApprovalMatrixPanel } from './NpdApprovalMatrixPanel.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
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

export const AdminPanelPage = () => {
  const { user, activeShop, refreshUserProfile } = useAuth();
  const { canTab } = useModulePermissions('admin');
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('users');

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (
      urlTab &&
      ['users', 'permissions', 'masters', 'accounts', 'data-migration', 'npd_approval_matrix', 'modules'].includes(urlTab)
    ) {
      setActiveTab(urlTab);
    }
  }, [searchParams]);

  const [usersCount, setUsersCount] = useState(0);
  const [shopModules, setShopModules] = useState([]);
  const [modulePricing, setModulePricing] = useState([]);
  const [feedback, setFeedback] = useState(null);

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
    try {
      const [usersRes, shopRes] = await Promise.all([
        canTab('users', 'read') || canTab('permissions', 'read')
          ? apiRequest('/users').catch(() => ({ success: false }))
          : Promise.resolve({ success: false }),
        apiRequest('/shops/current').catch(() => ({ success: false })),
      ]);

      if (usersRes?.success) {
        setUsersCount((usersRes.users || []).length);
      }

      if (shopRes?.success) {
        setShopModules(shopRes.modules || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load admin settings', 'error');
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
            Manage staff accounts, roles, granular permissions, Account Master, Masters Registry, and module visibility.
          </p>

          <div className="flex items-center gap-2 ml-auto">
            {canTab('modules', 'update') && (
              <button
                onClick={() => setIsProfileModalOpen(true)}
                className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-neutral-500" />
                <span>Shop Settings</span>
              </button>
            )}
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

        {/* Tabs 1 & 2 Unified: User Master & Granular Permission Matrix */}
        {(activeTab === 'users' || activeTab === 'permissions') && (
          <UserMasterPermissionsPanel
            initialView={activeTab === 'permissions' ? 'permissions' : 'users'}
            shopModules={shopModules}
            onFeedback={showFeedback}
          />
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

        {/* Tab 2.6: Master Account Manager (admin?tab=accounts) */}
        {activeTab === 'accounts' && <AccountMasterPanel />}

        {/* Tab 2.7: Data Import & Export Center (admin?tab=data-migration) */}
        {activeTab === 'data-migration' && <DataMigrationCenter onFeedback={showFeedback} />}

        {/* Tab 2.8: NPD Approval Matrix RBAC Settings (admin?tab=npd_approval_matrix) */}
        {activeTab === 'npd_approval_matrix' && <NpdApprovalMatrixPanel onFeedback={showFeedback} />}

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
                        {usage.created_users ?? usersCount} / {usage.allowed_user_limit ?? activeUserTier.maxUsers} users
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

      {isProfileModalOpen && (
        <ShopProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}
    </ModuleShell>
  );
};
