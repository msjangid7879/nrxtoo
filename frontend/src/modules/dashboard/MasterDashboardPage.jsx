import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  Check,
  LayoutGrid,
  Pin,
  PinOff,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePermission } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ErpThemeScope } from '../../components/ErpThemeScope.jsx';
import { ShopProfileModal } from '../inventory/ShopProfileModal.jsx';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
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
  const { user, activeShop, enabledModules, hasRole } = useAuth();
  const navigate = useNavigate();

  const [savedLayout, setSavedLayout] = useState({ pinned_shortcuts: [], is_customized: false });
  const [loadingLayout, setLoadingLayout] = useState(true);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draftPinnedIds, setDraftPinnedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const currency = activeShop?.currency_symbol || '₹';
  const canProduce = hasProductionModuleAccess(user, activeShop, enabledModules);

  useEffect(() => {
    setLogoError(false);
  }, [activeShop?.logo_url]);

  const allowedShortcuts = useMemo(
    () => buildAllowedShortcuts({ user, activeShop, enabledModules }),
    [user, activeShop, enabledModules]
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
        }),
      });
      if (res.success && res.layout) {
        setSavedLayout(res.layout);
      }
      setIsCustomizing(false);
      setFeedback('Dashboard shortcuts saved for your account.');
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
        }),
      });
      if (res.success && res.layout) {
        setSavedLayout(res.layout);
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
    <ErpThemeScope className="min-h-screen bg-neutral-50 flex flex-col">
      <TopNavBar
        currentModuleName="Master Dashboard"
        onOpenShopProfile={hasRole(['ADMIN']) ? () => setIsProfileModalOpen(true) : undefined}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-7">
        {/* Welcome / Shop Strip */}
        <section className="bg-white rounded-2xl border border-neutral-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {activeShop?.logo_url && !logoError ? (
              <img
                src={resolveMediaUrl(activeShop.logo_url)}
                alt={activeShop?.name || 'Boutique'}
                onError={() => setLogoError(true)}
                className="w-14 h-14 rounded-xl object-cover border border-neutral-200 flex-shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-neutral-900 text-white flex items-center justify-center flex-shrink-0 font-serif text-lg font-semibold">
                {activeShop?.name ? activeShop.name.charAt(0).toUpperCase() : <Store className="w-6 h-6" />}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-neutral-900 truncate">
                  {activeShop?.name || 'Jewellery Workspace'}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                  Master Dashboard
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-0.5 truncate">
                Welcome back, <span className="font-medium text-neutral-800">{user?.full_name || user?.user_id}</span>
                {activeShop?.tagline ? ` • ${activeShop.tagline}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCustomizing ? (
              <>
                <button
                  type="button"
                  onClick={startCustomize}
                  className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Customize Dashboard</span>
                </button>
                {hasRole(['ADMIN']) && (
                  <button
                    type="button"
                    onClick={() => setIsProfileModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Edit Shop Profile</span>
                  </button>
                )}
                <Link
                  to="/launcher"
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-neutral-500" />
                  <span>All Apps</span>
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveLayout}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Layout'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleResetDefault}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomizing(false)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </>
            )}
          </div>
        </section>

        {feedback && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{feedback}</span>
          </div>
        )}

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
                  ? 'Reorder or unpin tiles below, or pin more authorized tabs from the catalog.'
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
                  : 'No shortcuts pinned yet. Click Customize Dashboard to pin your favorite tabs.'}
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

        {/* Customize Mode: Pin / Unpin Allowed Tabs Catalog */}
        {isCustomizing && (
          <section className="bg-white rounded-2xl border border-amber-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  Pin Tabs to Your Dashboard
                </h3>
                <p className="text-xs text-neutral-500">
                  Only tabs where your account holds Read access are listed here.
                </p>
              </div>
              <span className="text-xs font-medium text-amber-700">
                {draftPinnedIds.length} selected
              </span>
            </div>

            {groupedCatalog.length === 0 ? (
              <p className="text-xs text-neutral-400">No selectable tabs available.</p>
            ) : (
              <div className="space-y-5">
                {groupedCatalog.map(([modLabel, items]) => (
                  <div key={modLabel} className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      {modLabel}
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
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
          </section>
        )}
      </main>

      <ShopProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </ErpThemeScope>
  );
};
