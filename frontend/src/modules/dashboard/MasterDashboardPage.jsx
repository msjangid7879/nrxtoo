import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePermission } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { DashboardModuleSidebar } from '../../components/DashboardModuleSidebar.jsx';
import { MyWorkSection } from '../../components/MyWorkSection.jsx';
import { ErpThemeScope } from '../../components/ErpThemeScope.jsx';
import { ShopProfileModal } from '../inventory/ShopProfileModal.jsx';
import {
  buildAllowedShortcuts,
  getDefaultPinnedIds,
} from '../../config/dashboardShortcutsConfig.js';
import { hasProductionModuleAccess } from '../../utils/moduleAccess.js';

const PinnedShortcutTile = ({
  shortcut,
  isCustomizing,
  index,
  total,
  onMove,
  onUnpin,
  onOpen,
}) => {
  const canRead = usePermission(shortcut.moduleKey, shortcut.tabKey, 'read');
  if (!canRead) return null;

  const Icon = shortcut.icon;

  return (
    <div
      className={`group relative bg-white rounded-2xl border p-4 transition-all flex flex-col justify-between ${
        isCustomizing
          ? 'border-amber-300 shadow-xs'
          : 'border-neutral-200 hover:border-amber-700/50 cursor-pointer'
      }`}
      onClick={!isCustomizing ? () => onOpen(shortcut.path) : undefined}
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center flex-shrink-0 group-hover:bg-amber-700 group-hover:text-white transition-colors">
            {Icon && <Icon className="w-5 h-5" />}
          </div>

          {isCustomizing ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={index === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(index, -1);
                }}
                title="Move earlier"
                className="p-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 disabled:opacity-35 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={index >= total - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(index, 1);
                }}
                title="Move later"
                className="p-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 disabled:opacity-35 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnpin(shortcut.id);
                }}
                title="Unpin from Dashboard"
                className="p-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
              >
                <PinOff className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-500 truncate max-w-[120px]">
              {shortcut.moduleLabel}
            </span>
          )}
        </div>

        <h3 className="text-sm font-semibold text-neutral-900 group-hover:text-amber-700 transition-colors">
          {shortcut.label}
        </h3>
        <p className="text-xs text-neutral-500 mt-1 line-clamp-2 leading-relaxed">
          {shortcut.description}
        </p>
      </div>

      {!isCustomizing && (
        <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-xs font-medium text-neutral-600 group-hover:text-amber-700">
          <span>Open</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </div>
      )}
    </div>
  );
};

const CatalogShortcutChip = ({ shortcut, isPinned, onToggle }) => {
  const canRead = usePermission(shortcut.moduleKey, shortcut.tabKey, 'read');
  if (!canRead) return null;

  const Icon = shortcut.icon;

  return (
    <button
      type="button"
      onClick={() => onToggle(shortcut.id)}
      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
        isPinned
          ? 'bg-amber-50 border-amber-300 text-amber-900'
          : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {Icon && <Icon className="w-4 h-4 flex-shrink-0 text-amber-700" />}
        <div className="min-w-0">
          <div className="font-medium truncate">{shortcut.label}</div>
          <div className="text-[10px] text-neutral-500 truncate">{shortcut.description}</div>
        </div>
      </div>
      <span
        className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold flex-shrink-0 inline-flex items-center gap-1 ${
          isPinned ? 'bg-amber-700 text-white' : 'bg-neutral-100 text-neutral-600'
        }`}
      >
        {isPinned ? (
          <>
            <Check className="w-3 h-3" /> Pinned
          </>
        ) : (
          <>
            <Pin className="w-3 h-3" /> Pin
          </>
        )}
      </span>
    </button>
  );
};

const InventoryWidget = ({ enabled, currency }) => {
  const canReadJewellery = usePermission('inventory', 'Jewellery', 'read');
  const canReadDashboard = usePermission('inventory', 'DASHBOARD', 'read');
  const canReadStones = usePermission('inventory', 'Stones', 'read');
  const allowed = enabled && (canReadJewellery || canReadDashboard || canReadStones);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    if (!allowed) return;
    apiRequest('/inventory/stats')
      .then((res) => {
        if (res.success && res.stats) setStats(res.stats);
      })
      .catch(() => {});
  }, [allowed]);

  if (!allowed) return null;

  return (
    <Link
      to="/inventory"
      className="bg-white rounded-2xl border border-neutral-200 hover:border-amber-700/50 p-5 transition-colors block"
    >
      <span className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider block">
        Shop &amp; Inventory
      </span>
      <div className="text-2xl font-semibold text-neutral-900 mt-1.5 font-mono">
        {stats?.total_items ?? '—'} <span className="text-xs font-sans font-normal text-neutral-500">SKUs / Lots</span>
      </div>
      <p className="text-[11px] text-neutral-500 mt-1.5">
        {stats
          ? `Value: ${currency}${Number(stats.total_valuation || 0).toLocaleString('en-IN')} • Low stock: ${stats.low_stock_count || 0}`
          : 'Vault stock, stones & daily ledger'}
      </p>
    </Link>
  );
};

const ProductionWidget = ({ enabled, currency }) => {
  const canReadFloor = usePermission('production', 'floor', 'read');
  const canReadDash = usePermission('production', 'dashboard', 'read');
  const allowed = enabled && (canReadFloor || canReadDash);
  const [overview, setOverview] = useState(null);

  useEffect(() => {
    if (!allowed) return;
    apiRequest('/production/overview')
      .then((res) => {
        if (res.success) setOverview(res);
      })
      .catch(() => {});
  }, [allowed]);

  if (!allowed) return null;

  return (
    <Link
      to="/production?tab=floor"
      className="bg-white rounded-2xl border border-neutral-200 hover:border-amber-700/50 p-5 transition-colors block"
    >
      <span className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider block">
        Production WIP
      </span>
      <div className="text-2xl font-semibold text-neutral-900 mt-1.5 font-mono">
        {overview?.jobs?.length ?? '—'} <span className="text-xs font-sans font-normal text-neutral-500">Job Cards</span>
      </div>
      <p className="text-[11px] text-neutral-500 mt-1.5">
        {overview
          ? `Orders: ${overview.orders?.length || 0} • BOMs: ${overview.boms?.length || 0} • ${currency}`
          : 'Job cards, karigar routing & QC'}
      </p>
    </Link>
  );
};

const StorefrontWidget = ({ enabled, currency }) => {
  const canReadEcom = usePermission('ecommerce', 'dashboard', 'read');
  const allowed = enabled && canReadEcom;
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!allowed) return;
    apiRequest('/shops/current/ecommerce-overview')
      .then((res) => {
        if (res.success) setData(res);
      })
      .catch(() => {});
  }, [allowed]);

  if (!allowed) return null;

  return (
    <Link
      to="/ecommerce"
      className="bg-white rounded-2xl border border-neutral-200 hover:border-amber-700/50 p-5 transition-colors block"
    >
      <span className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider block">
        Online Storefront
      </span>
      <div className="text-2xl font-semibold text-neutral-900 mt-1.5 font-mono">
        {data?.metrics?.active_orders_and_inquiries ?? '—'}{' '}
        <span className="text-xs font-sans font-normal text-neutral-500">Active Orders</span>
      </div>
      <p className="text-[11px] text-neutral-500 mt-1.5">
        {data?.metrics
          ? `Published: ${data.metrics.published_items || 0} • Carts: ${currency}${Number(data.metrics.active_cart_value || 0).toLocaleString('en-IN')}`
          : 'Boutique URL, custom orders & inquiries'}
      </p>
    </Link>
  );
};

const ClientsWidget = ({ enabled }) => {
  const canReadClients = usePermission('clients', 'clients', 'read');
  const canReadPassport = usePermission('clients', 'passport', 'read');
  const allowed = enabled && (canReadClients || canReadPassport);
  const [count, setCount] = useState(null);

  useEffect(() => {
    if (!allowed) return;
    apiRequest('/shops/current/storefront-customers')
      .then((res) => {
        if (res.success && Array.isArray(res.customers)) setCount(res.customers.length);
      })
      .catch(() => {});
  }, [allowed]);

  if (!allowed) return null;

  return (
    <Link
      to={canReadPassport ? '/clients?tab=passport' : '/clients'}
      className="bg-white rounded-2xl border border-neutral-200 hover:border-amber-700/50 p-5 transition-colors block"
    >
      <span className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider block">
        Client Directory
      </span>
      <div className="text-2xl font-semibold text-neutral-900 mt-1.5 font-mono">
        {count ?? '—'} <span className="text-xs font-sans font-normal text-neutral-500">Clients</span>
      </div>
      <p className="text-[11px] text-neutral-500 mt-1.5">
        Anonymized client codes, passports &amp; VIP catalogues
      </p>
    </Link>
  );
};

export const MasterDashboardPage = () => {
  const { user, activeShop, enabledModules, hasRole, hasPermission } = useAuth();
  const navigate = useNavigate();

  const [savedLayout, setSavedLayout] = useState({
    pinned_shortcuts: [],
    is_customized: false,
    show_sidebar: true,
  });
  const [loadingLayout, setLoadingLayout] = useState(true);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draftPinnedIds, setDraftPinnedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [savingSidebarToggle, setSavingSidebarToggle] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const currency = activeShop?.currency_symbol || '₹';
  const canProduce = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });

  const allowedShortcuts = useMemo(
    () => buildAllowedShortcuts({ user, activeShop, enabledModules, hasPermission }),
    [user, activeShop, enabledModules, hasPermission]
  );

  const allowedMap = useMemo(() => {
    const map = new Map();
    allowedShortcuts.forEach((sc) => map.set(sc.id, sc));
    return map;
  }, [allowedShortcuts]);

  const loadLayout = async () => {
    setLoadingLayout(true);
    try {
      const res = await apiRequest('/users/me/dashboard-layout');
      if (res.success && res.layout) {
        setSavedLayout({
          pinned_shortcuts: Array.isArray(res.layout.pinned_shortcuts) ? res.layout.pinned_shortcuts : [],
          is_customized: Boolean(res.layout.is_customized),
          show_sidebar: res.layout.show_sidebar !== false,
        });
      }
    } catch (_err) {
      // Fallback cleanly to default allowed set
    } finally {
      setLoadingLayout(false);
    }
  };

  useEffect(() => {
    loadLayout();
  }, [user?.id, activeShop?.id]);

  const activePinnedIds = useMemo(() => {
    if (savedLayout.is_customized) {
      return savedLayout.pinned_shortcuts.filter((id) => allowedMap.has(id));
    }
    return getDefaultPinnedIds(allowedShortcuts, 8);
  }, [savedLayout, allowedShortcuts, allowedMap]);

  const displayedIds = isCustomizing ? draftPinnedIds : activePinnedIds;
  const displayedShortcuts = useMemo(
    () => displayedIds.map((id) => allowedMap.get(id)).filter(Boolean),
    [displayedIds, allowedMap]
  );

  const groupedCatalog = useMemo(() => {
    const groups = new Map();
    allowedShortcuts.forEach((sc) => {
      if (!groups.has(sc.moduleLabel)) groups.set(sc.moduleLabel, []);
      groups.get(sc.moduleLabel).push(sc);
    });
    return Array.from(groups.entries());
  }, [allowedShortcuts]);

  const startCustomize = () => {
    setDraftPinnedIds([...activePinnedIds]);
    setIsCustomizing(true);
    setFeedback('');
  };

  const handleTogglePin = (id) => {
    if (!allowedMap.has(id)) return;
    setDraftPinnedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleMoveShortcut = (idx, delta) => {
    setDraftPinnedIds((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const showSidebar = savedLayout.show_sidebar !== false;

  const handleToggleSidebar = async () => {
    const nextShow = !showSidebar;
    setSavingSidebarToggle(true);
    setSavedLayout((prev) => ({ ...prev, show_sidebar: nextShow }));
    try {
      const res = await apiRequest('/users/me/dashboard-layout', {
        method: 'PUT',
        body: JSON.stringify({ show_sidebar: nextShow }),
      });
      if (res.success && res.layout) {
        setSavedLayout({
          pinned_shortcuts: Array.isArray(res.layout.pinned_shortcuts)
            ? res.layout.pinned_shortcuts
            : savedLayout.pinned_shortcuts,
          is_customized:
            res.layout.is_customized !== undefined
              ? Boolean(res.layout.is_customized)
              : savedLayout.is_customized,
          show_sidebar: res.layout.show_sidebar !== false,
        });
      }
    } catch (err) {
      setSavedLayout((prev) => ({ ...prev, show_sidebar: !nextShow }));
      setFeedback(err.message || 'Failed to update sidebar visibility.');
    } finally {
      setSavingSidebarToggle(false);
    }
  };

  const handleSaveLayout = async () => {
    setSaving(true);
    setFeedback('');
    try {
      const cleaned = draftPinnedIds.filter((id) => allowedMap.has(id));
      const res = await apiRequest('/users/me/dashboard-layout', {
        method: 'PUT',
        body: JSON.stringify({
          pinned_shortcuts: cleaned,
          is_customized: true,
          show_sidebar: showSidebar,
        }),
      });
      if (res.success && res.layout) {
        setSavedLayout({
          pinned_shortcuts: Array.isArray(res.layout.pinned_shortcuts) ? res.layout.pinned_shortcuts : cleaned,
          is_customized: Boolean(res.layout.is_customized),
          show_sidebar: res.layout.show_sidebar !== false,
        });
      }
      setIsCustomizing(false);
      setFeedback('Dashboard layout saved for your account.');
      setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      setFeedback(err.message || 'Failed to save dashboard layout.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    setFeedback('');
    try {
      const res = await apiRequest('/users/me/dashboard-layout', {
        method: 'PUT',
        body: JSON.stringify({
          pinned_shortcuts: [],
          is_customized: false,
          show_sidebar: true,
        }),
      });
      if (res.success && res.layout) {
        setSavedLayout({
          pinned_shortcuts: Array.isArray(res.layout.pinned_shortcuts) ? res.layout.pinned_shortcuts : [],
          is_customized: Boolean(res.layout.is_customized),
          show_sidebar: res.layout.show_sidebar !== false,
        });
      }
      setDraftPinnedIds(getDefaultPinnedIds(allowedShortcuts, 8));
      setIsCustomizing(false);
      setFeedback('Dashboard reset to default allowed shortcuts.');
      setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      setFeedback(err.message || 'Failed to reset layout.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ErpThemeScope className="min-h-screen bg-neutral-50 flex flex-col" style={{ '--header-h': '64px' }}>
      <TopNavBar
        currentModuleName="Master Dashboard"
        onOpenShopProfile={hasRole(['ADMIN']) ? () => setIsProfileModalOpen(true) : undefined}
      />

      <div className="flex-1 flex relative items-start min-w-0">
        {showSidebar && <DashboardModuleSidebar pinnedShortcuts={displayedShortcuts} />}

        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-20 space-y-6">
          {feedback && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>{feedback}</span>
            </div>
          )}

          {/* My Work Workspace Directly Below Top Header */}
          <MyWorkSection />

          {/* Permission-Gated Live Summary Widgets */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <InventoryWidget enabled={enabledModules.includes('inventory')} currency={currency} />
            <ProductionWidget enabled={canProduce} currency={currency} />
            <StorefrontWidget enabled={enabledModules.includes('ecommerce')} currency={currency} />
            <ClientsWidget enabled={enabledModules.includes('clients')} />
          </section>

          {/* Pinned Shortcuts */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-700" />
                  <span>{isCustomizing ? 'Editing Pinned Shortcuts' : 'Your Quick Shortcuts'}</span>
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {isCustomizing
                    ? 'Reorder, unpin, or customize sidebar visibility from the drawer.'
                    : 'Direct jumps to the tabs you use most, filtered by your permissions.'}
                </p>
              </div>
              <span className="text-xs text-neutral-400">
                {displayedShortcuts.length} pinned • {allowedShortcuts.length} accessible tabs
              </span>
            </div>

            {loadingLayout ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center text-xs text-neutral-400">
                Loading your dashboard layout...
              </div>
            ) : displayedShortcuts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center space-y-3">
                <p className="text-xs text-neutral-500">
                  {allowedShortcuts.length === 0
                    ? 'No module tabs are currently assigned to your role. Ask your Admin to grant tab access.'
                    : 'No shortcuts pinned yet. Use the pencil button to customize your dashboard.'}
                </p>
                {allowedShortcuts.length > 0 && !isCustomizing && (
                  <button
                    type="button"
                    onClick={startCustomize}
                    className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                  >
                    Pin Shortcuts Now
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {displayedShortcuts.map((sc, idx) => (
                  <PinnedShortcutTile
                    key={sc.id}
                    shortcut={sc}
                    index={idx}
                    total={displayedShortcuts.length}
                    isCustomizing={isCustomizing}
                    onMove={handleMoveShortcut}
                    onUnpin={handleTogglePin}
                    onOpen={(path) => navigate(path)}
                  />
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Floating Bottom-Right Pencil Customize FAB */}
      {!isCustomizing && (
        <button
          type="button"
          onClick={startCustomize}
          title="Customize Dashboard"
          aria-label="Customize Dashboard"
          className="group fixed bottom-6 right-6 z-40 h-12 rounded-full bg-amber-700 hover:bg-amber-800 text-white shadow-lg shadow-amber-900/25 px-3.5 inline-flex items-center gap-0 group-hover:gap-2 transition-all cursor-pointer"
        >
          <Pencil className="w-4 h-4 shrink-0" />
          <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover:max-w-[160px] transition-all duration-200 text-xs font-semibold">
            Customize Dashboard
          </span>
        </button>
      )}

      {/* Customize Dashboard Slide-Over Drawer */}
      {isCustomizing && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-xl h-full flex flex-col border-l border-neutral-200 shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50/70">
              <div>
                <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
                  <Pencil className="w-4 h-4 text-amber-700" />
                  <span>Customize Dashboard</span>
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Configure sidebar visibility and pin/reorder authorized tabs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomizing(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Show Dashboard Sidebar Toggle */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-4 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                    <PanelLeft className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-neutral-900">
                      Show Dashboard Sidebar
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Display the left module navigation rail with hover sub-menu flyouts on Desktop.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showSidebar}
                  disabled={savingSidebarToggle}
                  onClick={handleToggleSidebar}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                    showSidebar ? 'bg-amber-700' : 'bg-neutral-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      showSidebar ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Selected Order List */}
              {displayedShortcuts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      Pinned Order ({displayedShortcuts.length})
                    </h4>
                  </div>
                  <div className="space-y-1.5">
                    {displayedShortcuts.map((sc, idx) => (
                      <div
                        key={`ord-${sc.id}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-neutral-900 block truncate">
                            {sc.tabLabel}
                          </span>
                          <span className="text-[10px] text-neutral-500">{sc.moduleLabel}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveShortcut(idx, -1)}
                            className="p-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 disabled:opacity-35 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= displayedShortcuts.length - 1}
                            onClick={() => handleMoveShortcut(idx, 1)}
                            className="p-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 disabled:opacity-35 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePin(sc.id)}
                            className="p-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                            title="Unpin"
                          >
                            <PinOff className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Catalog Selection */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      Available Tabs Catalog
                    </h4>
                    <p className="text-[11px] text-neutral-400">
                      Filtered by your active RBAC Read permissions.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-amber-700">
                    {draftPinnedIds.length} pinned
                  </span>
                </div>

                {groupedCatalog.length === 0 ? (
                  <p className="text-xs text-neutral-400">No selectable tabs available.</p>
                ) : (
                  <div className="space-y-4">
                    {groupedCatalog.map(([modLabel, items]) => (
                      <div key={modLabel} className="space-y-2">
                        <h5 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          {modLabel}
                        </h5>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {items.map((sc) => (
                            <CatalogShortcutChip
                              key={sc.id}
                              shortcut={sc}
                              isPinned={draftPinnedIds.includes(sc.id)}
                              onToggle={handleTogglePin}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-neutral-200 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleResetDefault}
                className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Default</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCustomizing(false)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveLayout}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Layout'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ShopProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </ErpThemeScope>
  );
};
