import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { mergeShopTheme } from '../config/themeConfig.js';
import { renderModuleIcon } from './AppLauncherModal.jsx';
import {
  HOVER_CLOSE_DELAY_MS,
  buildDashboardSidebarItems,
} from '../utils/dashboardSidebarUtils.js';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'nrx_dash_sidebar_collapsed';

const renderNavModuleIcon = (key, className = 'w-4 h-4') => {
  if (key === 'dashboard') {
    return <LayoutDashboard className={className} />;
  }
  return renderModuleIcon(key, className);
};

export const DashboardModuleSidebar = ({
  pinnedShortcuts = [],
}) => {
  const { user, activeShop, enabledModules, hasRole, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const erpTheme = mergeShopTheme(activeShop?.theme_config);
  const isDarkSidebar = erpTheme.sidebar_style === 'dark';

  const modules = useMemo(
    () =>
      buildDashboardSidebarItems({
        user,
        activeShop,
        enabledModules,
        hasRole,
        hasPermission,
        pinnedShortcuts,
      }),
    [user, activeShop, enabledModules, hasRole, hasPermission, pinnedShortcuts]
  );

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expandedMobileKey, setExpandedMobileKey] = useState('dashboard');

  // Desktop hover flyout state
  const [flyout, setFlyout] = useState(null); // { key, top, left }
  const closeTimerRef = useRef(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleCloseFlyout = () => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setFlyout(null);
    }, HOVER_CLOSE_DELAY_MS);
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        clearCloseTimer();
        setFlyout(null);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleTriggerEnter = (mod, el) => {
    clearCloseTimer();
    if (!el || !mod) return;
    const rect = el.getBoundingClientRect();
    const headerFloor = 72;
    const estItemHeight = 34;
    const estHeader = 64;
    const maxListH = 380;
    const estHeight = Math.min(maxListH + estHeader, estHeader + Math.max(1, mod.subTabs.length) * estItemHeight);
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const clampedTop = Math.max(headerFloor, Math.min(rect.top, viewportH - estHeight - 12));

    setFlyout({
      key: mod.key,
      top: clampedTop,
      left: rect.right,
    });
  };

  const activeFlyoutModule = useMemo(
    () => (flyout ? modules.find((m) => m.key === flyout.key) || null : null),
    [flyout, modules]
  );

  const handleNavigate = (targetPath) => {
    clearCloseTimer();
    setFlyout(null);
    setMobileOpen(false);
    navigate(targetPath);
  };

  return (
    <>
      {/* Mobile Floating Drawer Trigger */}
      {modules.length > 0 && (
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="lg:hidden fixed bottom-4 left-4 z-40 p-3 rounded-full bg-amber-700 text-white shadow-lg cursor-pointer"
          aria-label="Open modules navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
      )}

      {/* Mobile Drawer Overlay (Tap Accordion Sub-Tabs) */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex bg-black/40">
          <aside
            style={isDarkSidebar ? { backgroundColor: erpTheme.secondary_color } : undefined}
            className={`w-72 max-w-[85vw] h-full border-r flex flex-col ${
              isDarkSidebar ? 'border-white/10 text-neutral-100' : 'bg-white border-neutral-200'
            }`}
          >
            <div
              className={`px-4 py-3.5 border-b flex items-center justify-between ${
                isDarkSidebar ? 'border-white/10' : 'border-neutral-100'
              }`}
            >
              <span
                className={`inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${
                  isDarkSidebar ? 'text-neutral-300' : 'text-neutral-500'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Modules</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className={`p-1 cursor-pointer ${isDarkSidebar ? 'text-neutral-300 hover:text-white' : 'text-neutral-400'}`}
                aria-label="Close modules menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
              {modules.map((mod) => {
                const isActive =
                  mod.key === 'dashboard'
                    ? location.pathname === '/dashboard'
                    : location.pathname.startsWith(mod.path);
                const isExpanded = expandedMobileKey === mod.key;
                return (
                  <div key={mod.key} className="space-y-0.5">
                    <div
                      className={`flex items-center rounded-xl transition-colors ${
                        isActive
                          ? 'bg-amber-700 text-white'
                          : isDarkSidebar
                          ? 'text-neutral-200 hover:bg-white/10 hover:text-white'
                          : 'text-neutral-700 hover:bg-neutral-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNavigate(mod.path)}
                        className="flex-1 flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left min-w-0 cursor-pointer"
                      >
                        {renderNavModuleIcon(mod.key, 'w-4 h-4 shrink-0')}
                        <span className="truncate">{mod.shortTitle}</span>
                      </button>
                      {mod.subTabs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedMobileKey(isExpanded ? null : mod.key)}
                          className="p-2 opacity-80 hover:opacity-100 cursor-pointer shrink-0"
                          aria-label={`Toggle ${mod.shortTitle} sub-menus`}
                        >
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {isExpanded && mod.subTabs.length > 0 && (
                      <div
                        className={`ml-5 pl-2.5 border-l space-y-0.5 py-1 ${
                          isDarkSidebar ? 'border-white/15' : 'border-neutral-200'
                        }`}
                      >
                        {mod.subTabs.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => handleNavigate(sub.path)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-medium truncate cursor-pointer ${
                              isDarkSidebar
                                ? 'text-neutral-300 hover:text-white hover:bg-white/10'
                                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
                            }`}
                          >
                            {sub.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </aside>
          <div className="flex-1" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Desktop Collapsible Module Navigation Sidebar */}
      <aside
        style={isDarkSidebar ? { backgroundColor: erpTheme.secondary_color } : undefined}
        className={`hidden lg:flex flex-col border-r transition-all duration-200 shrink-0 sticky top-[var(--header-h,64px)] h-[calc(100vh-var(--header-h,64px))] overflow-y-auto ${
          isDarkSidebar ? 'border-white/10 text-neutral-100' : 'bg-white border-neutral-200'
        } ${collapsed ? 'w-16' : 'w-60'}`}
        aria-label="Workspace modules"
      >
        <div
          className={`px-3 py-3 border-b flex items-center justify-between ${
            isDarkSidebar ? 'border-white/10' : 'border-neutral-100'
          }`}
        >
          {!collapsed && (
            <span
              className={`inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider px-1 truncate ${
                isDarkSidebar ? 'text-neutral-300' : 'text-neutral-400'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Modules</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`p-1.5 rounded-lg cursor-pointer ml-auto ${
              isDarkSidebar
                ? 'text-neutral-300 hover:text-white hover:bg-white/10'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100'
            }`}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-2 space-y-1">
          {modules.map((mod) => {
            const isActive =
              mod.key === 'dashboard'
                ? location.pathname === '/dashboard'
                : location.pathname.startsWith(mod.path);
            const isHovered = flyout?.key === mod.key;
            return (
              <button
                key={mod.key}
                type="button"
                title={collapsed ? mod.title : undefined}
                onMouseEnter={(e) => handleTriggerEnter(mod, e.currentTarget)}
                onMouseLeave={scheduleCloseFlyout}
                onFocus={(e) => handleTriggerEnter(mod, e.currentTarget)}
                onClick={() => handleNavigate(mod.path)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-amber-700 text-white'
                    : isHovered
                    ? isDarkSidebar
                      ? 'bg-white/15 text-white'
                      : 'bg-amber-50 text-amber-900'
                    : isDarkSidebar
                    ? 'text-neutral-200 hover:bg-white/10 hover:text-white'
                    : 'text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {renderNavModuleIcon(mod.key, 'w-4 h-4 flex-shrink-0')}
                  {!collapsed && <span className="truncate">{mod.shortTitle}</span>}
                </span>
                {!collapsed && mod.subTabs.length > 0 && (
                  <ChevronRight
                    className={`w-3.5 h-3.5 flex-shrink-0 opacity-60 ${
                      isActive ? 'text-white' : ''
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div
          className={`p-2.5 border-t ${
            isDarkSidebar ? 'border-white/10' : 'border-neutral-100'
          }`}
        >
          <button
            type="button"
            title={collapsed ? 'All Apps / Launcher' : undefined}
            onClick={() => handleNavigate('/launcher')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
              isDarkSidebar
                ? 'text-amber-300 hover:bg-white/10'
                : 'bg-neutral-50 text-neutral-700 hover:bg-amber-50 hover:text-amber-900 border border-neutral-200/70'
            }`}
          >
            <LayoutGrid className="w-4 h-4 flex-shrink-0" />
            {!collapsed && <span className="truncate">All Apps</span>}
          </button>
        </div>
      </aside>

      {/* Hover Sub-Menu Flyout (Fixed + Seamless Hover Bridge + 150ms Grace Delay) */}
      {activeFlyoutModule && flyout && (
        <div
          role="menu"
          aria-label={`${activeFlyoutModule.title} sub-menus`}
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleCloseFlyout}
          style={{
            top: `${flyout.top}px`,
            left: `${flyout.left + 6}px`,
          }}
          className="fixed z-50 w-64 bg-white rounded-2xl border border-neutral-200 shadow-xl py-2 text-xs"
        >
          {/* Invisible seamless hover bridge across the 6px+ edge gap */}
          <div
            aria-hidden="true"
            className="absolute -left-3 top-0 bottom-0 w-4 bg-transparent"
          />

          <button
            type="button"
            onClick={() => handleNavigate(activeFlyoutModule.path)}
            className="w-full text-left px-3.5 py-2 border-b border-neutral-100 hover:bg-amber-50/70 flex items-center justify-between gap-2 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="font-semibold text-neutral-900 flex items-center gap-1.5 truncate">
                {renderNavModuleIcon(activeFlyoutModule.key, 'w-3.5 h-3.5 text-amber-700 shrink-0')}
                <span className="truncate">{activeFlyoutModule.title}</span>
              </div>
              <div className="text-[10px] text-neutral-500 truncate mt-0.5">
                {activeFlyoutModule.description}
              </div>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          </button>

          {activeFlyoutModule.subTabs.length > 0 && (
            <div className="max-h-[340px] overflow-y-auto p-1.5 space-y-0.5">
              {activeFlyoutModule.subTabs.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavigate(sub.path)}
                  className="w-full text-left px-2.5 py-1.5 rounded-xl text-neutral-700 hover:bg-amber-50 hover:text-amber-900 font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="truncate">{sub.label}</span>
                  {sub.moduleLabel && (
                    <span className="text-[9px] text-neutral-400 truncate max-w-[85px]">
                      {sub.moduleLabel}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};
