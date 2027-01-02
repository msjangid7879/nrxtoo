import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Menu, X, ChevronLeft, ChevronRight, Lock, Layers } from 'lucide-react';
import { TopNavBar } from './TopNavBar.jsx';
import { renderModuleIcon } from './AppLauncherModal.jsx';
import { ErpThemeScope } from './ErpThemeScope.jsx';
import { mergeShopTheme } from '../config/themeConfig.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  MODULE_NAME_TO_KEY,
  checkAnyMasterPermission,
  checkTabPermission,
  getModuleMasterTypes,
} from '../config/modulePermissionsConfig.js';
import { ModuleMastersDrawer } from './ModuleMastersDrawer.jsx';

export const ModuleShell = ({
  moduleName,
  moduleKey = null,
  navItems = [],
  activeTab,
  onTabChange,
  onOpenShopProfile,
  children,
}) => {
  const { user, activeShop } = useAuth();
  const erpTheme = mergeShopTheme(activeShop?.theme_config);
  const isDarkSidebar = erpTheme.sidebar_style === 'dark';
  const resolvedModuleKey = moduleKey || MODULE_NAME_TO_KEY[moduleName] || null;

  const visibleNavItems = useMemo(() => {
    if (!resolvedModuleKey || !user) return navItems;
    return navItems.filter((item) =>
      checkTabPermission({
        user,
        moduleKey: resolvedModuleKey,
        tabKey: item.id,
        action: 'read',
      })
    );
  }, [navItems, resolvedModuleKey, user]);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mastersDrawerOpen, setMastersDrawerOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const hydratedRef = useRef(false);
  const pendingUrlTabRef = useRef(null);

  const canOpenModuleMasters = Boolean(
    resolvedModuleKey &&
      resolvedModuleKey !== 'admin' &&
      user &&
      getModuleMasterTypes(resolvedModuleKey).length > 0 &&
      checkAnyMasterPermission({ user, moduleKey: resolvedModuleKey, action: 'master_read' })
  );

  useEffect(() => {
    if (!resolvedModuleKey || !user || !onTabChange || visibleNavItems.length === 0) return;
    if (activeTab && !visibleNavItems.some((item) => item.id === activeTab)) {
      pendingUrlTabRef.current = null;
      onTabChange(visibleNavItems[0].id);
    }
  }, [resolvedModuleKey, user, activeTab, visibleNavItems, onTabChange]);

  const urlTabParam = searchParams.get('tab');

  useEffect(() => {
    if (hydratedRef.current || !visibleNavItems.length || !onTabChange) return;
    hydratedRef.current = true;
    if (urlTabParam && urlTabParam !== activeTab && visibleNavItems.some((item) => item.id === urlTabParam)) {
      pendingUrlTabRef.current = urlTabParam;
      onTabChange(urlTabParam);
    }
  }, [visibleNavItems, activeTab, onTabChange, urlTabParam]);

  useEffect(() => {
    if (!hydratedRef.current || !activeTab) return;
    if (pendingUrlTabRef.current) {
      if (activeTab === pendingUrlTabRef.current) {
        pendingUrlTabRef.current = null;
      }
      return;
    }
    if (urlTabParam !== activeTab && visibleNavItems.some((item) => item.id === activeTab)) {
      const next = new URLSearchParams(searchParams);
      next.set('tab', activeTab);
      setSearchParams(next, { replace: true });
    }
  }, [activeTab, visibleNavItems, urlTabParam, setSearchParams]);

  const handleTabSelect = (tabId) => {
    pendingUrlTabRef.current = null;
    if (onTabChange) onTabChange(tabId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const hasZeroReadableTabs = Boolean(resolvedModuleKey && user && navItems.length > 0 && visibleNavItems.length === 0);

  return (
    <ErpThemeScope className="min-h-screen bg-neutral-50 flex flex-col" style={{ '--header-h': '64px' }}>
      <TopNavBar currentModuleName={moduleName} onOpenShopProfile={onOpenShopProfile} />

      <div className="flex-1 flex relative items-start">
        {/* Mobile Sidebar Toggle */}
        {visibleNavItems.length > 0 && (
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden fixed bottom-4 left-4 z-40 p-3 rounded-full bg-amber-700 text-white shadow-lg cursor-pointer"
            aria-label="Open module menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Mobile Drawer Overlay */}
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex bg-black/40">
            <aside
              style={isDarkSidebar ? { backgroundColor: erpTheme.secondary_color } : undefined}
              className={`w-64 h-full border-r flex flex-col ${
                isDarkSidebar ? 'border-white/10 text-neutral-100' : 'bg-white border-neutral-200'
              }`}
            >
              <div className={`px-4 py-3.5 border-b flex items-center justify-between ${isDarkSidebar ? 'border-white/10' : 'border-neutral-100'}`}>
                <span className={`inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${isDarkSidebar ? 'text-neutral-300' : 'text-neutral-500'}`}>
                  {resolvedModuleKey && renderModuleIcon(resolvedModuleKey, 'w-3.5 h-3.5')}
                  <span>{moduleName}</span>
                </span>
                <button type="button" onClick={() => setMobileOpen(false)} className={`p-1 cursor-pointer ${isDarkSidebar ? 'text-neutral-300 hover:text-white' : 'text-neutral-400'}`}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        handleTabSelect(item.id);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                        isActive
                          ? 'bg-amber-700 text-white'
                          : isDarkSidebar
                          ? 'text-neutral-200 hover:bg-white/10 hover:text-white'
                          : 'text-neutral-700 hover:bg-neutral-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {Icon && <Icon className="w-4 h-4" />}
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          isActive
                            ? 'bg-black/20 text-white'
                            : isDarkSidebar
                            ? 'bg-white/15 text-neutral-100'
                            : 'bg-neutral-100 text-neutral-600'
                        }`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
                {canOpenModuleMasters && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      setMastersDrawerOpen(true);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium mt-2 border-t pt-3 cursor-pointer ${
                      isDarkSidebar
                        ? 'border-white/10 text-amber-300 hover:bg-white/10'
                        : 'border-neutral-100 text-amber-800 hover:bg-amber-50'
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                    <span>Masters</span>
                  </button>
                )}
              </nav>
            </aside>
            <div className="flex-1" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        {/* Desktop Collapsible Sidebar */}
        <aside
          style={isDarkSidebar ? { backgroundColor: erpTheme.secondary_color } : undefined}
          className={`hidden lg:flex flex-col border-r transition-all duration-200 shrink-0 sticky top-[var(--header-h,72px)] h-[calc(100vh-var(--header-h,72px))] overflow-y-auto ${
            isDarkSidebar ? 'border-white/10 text-neutral-100' : 'bg-white border-neutral-200'
          } ${collapsed ? 'w-16' : 'w-60'}`}
        >
          <div className={`px-3 py-3 border-b flex items-center justify-between ${isDarkSidebar ? 'border-white/10' : 'border-neutral-100'}`}>
            {!collapsed && (
              <span className={`inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider px-1 truncate ${isDarkSidebar ? 'text-neutral-300' : 'text-neutral-400'}`}>
                {resolvedModuleKey && renderModuleIcon(resolvedModuleKey, 'w-3.5 h-3.5 shrink-0')}
                <span className="truncate">{moduleName}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className={`p-1.5 rounded-lg cursor-pointer ml-auto ${
                isDarkSidebar ? 'text-neutral-300 hover:text-white hover:bg-white/10' : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100'
              }`}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 p-2.5 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => handleTabSelect(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-amber-700 text-white'
                      : isDarkSidebar
                      ? 'text-neutral-200 hover:bg-white/10 hover:text-white'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {Icon && <Icon className="w-4 h-4 flex-shrink-0" />}
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge !== undefined && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full flex-shrink-0 ${
                      isActive
                        ? 'bg-black/20 text-white'
                        : isDarkSidebar
                        ? 'bg-white/15 text-neutral-100'
                        : 'bg-neutral-100 text-neutral-600'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          {canOpenModuleMasters && (
            <div className={`p-2.5 border-t ${isDarkSidebar ? 'border-white/10' : 'border-neutral-100'}`}>
              <button
                type="button"
                title={collapsed ? 'Module Masters' : undefined}
                onClick={() => setMastersDrawerOpen(true)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  isDarkSidebar
                    ? 'text-amber-300 hover:bg-white/10'
                    : 'bg-amber-50/70 text-amber-900 border border-amber-200/70 hover:bg-amber-100'
                }`}
              >
                <Layers className="w-4 h-4 flex-shrink-0" />
                {!collapsed && <span className="truncate">Module Masters</span>}
              </button>
            </div>
          )}
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0">
          {hasZeroReadableTabs ? (
            <div className="max-w-md mx-auto my-16 bg-white rounded-2xl border border-neutral-200 p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold text-neutral-900">Access Restricted</h2>
              <p className="text-xs text-neutral-500">
                You do not currently have Read permission for any tab inside {moduleName}. Ask your shop administrator to grant tab access.
              </p>
              <Link
                to="/dashboard"
                className="inline-block px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium"
              >
                Return to Master Dashboard
              </Link>
            </div>
          ) : (
            children
          )}
        </div>
      </div>

      <ModuleMastersDrawer
        isOpen={mastersDrawerOpen}
        onClose={() => setMastersDrawerOpen(false)}
        moduleKey={resolvedModuleKey}
        moduleName={moduleName}
      />
    </ErpThemeScope>
  );
};
