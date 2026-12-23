import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Menu, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { TopNavBar } from './TopNavBar.jsx';

export const ModuleShell = ({
  moduleName,
  navItems = [],
  activeTab,
  onTabChange,
  onOpenShopProfile,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const hydratedRef = useRef(false);
  const pendingUrlTabRef = useRef(null);

  useEffect(() => {
    if (hydratedRef.current || !navItems.length || !onTabChange) return;
    const urlTab = searchParams.get('tab');
    hydratedRef.current = true;
    if (urlTab && urlTab !== activeTab && navItems.some((item) => item.id === urlTab)) {
      pendingUrlTabRef.current = urlTab;
      onTabChange(urlTab);
    }
  }, [navItems, activeTab, onTabChange, searchParams]);

  useEffect(() => {
    if (!hydratedRef.current || !activeTab) return;
    if (pendingUrlTabRef.current) {
      if (activeTab === pendingUrlTabRef.current) {
        pendingUrlTabRef.current = null;
      }
      return;
    }
    if (searchParams.get('tab') !== activeTab && navItems.some((item) => item.id === activeTab)) {
      const next = new URLSearchParams(searchParams);
      next.set('tab', activeTab);
      setSearchParams(next, { replace: true });
    }
  }, [activeTab, navItems, searchParams, setSearchParams]);

  const handleTabSelect = (tabId) => {
    pendingUrlTabRef.current = null;
    if (onTabChange) onTabChange(tabId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col" style={{ '--header-h': '64px' }}>
      <TopNavBar currentModuleName={moduleName} onOpenShopProfile={onOpenShopProfile} />

      <div className="flex-1 flex relative items-start">
        {/* Mobile Sidebar Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="lg:hidden fixed bottom-4 left-4 z-40 p-3 rounded-full bg-amber-700 text-white shadow-lg cursor-pointer"
          aria-label="Open module menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile Drawer Overlay */}
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex bg-black/40">
            <aside className="w-64 bg-white h-full border-r border-neutral-200 flex flex-col">
              <div className="px-4 py-3.5 border-b border-neutral-100 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{moduleName}</span>
                <button type="button" onClick={() => setMobileOpen(false)} className="p-1 text-neutral-400 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                {navItems.map((item) => {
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
                        isActive ? 'bg-amber-700 text-white' : 'text-neutral-700 hover:bg-neutral-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {Icon && <Icon className="w-4 h-4" />}
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${isActive ? 'bg-amber-800 text-white' : 'bg-neutral-100 text-neutral-600'}`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </aside>
            <div className="flex-1" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden lg:flex flex-col bg-white border-r border-neutral-200 transition-all duration-200 shrink-0 sticky top-[var(--header-h,72px)] h-[calc(100vh-var(--header-h,72px))] overflow-y-auto ${
            collapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="px-3 py-3 border-b border-neutral-100 flex items-center justify-between">
            {!collapsed && (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-1 truncate">
                {moduleName}
              </span>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer ml-auto"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 p-2.5 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => handleTabSelect(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    isActive ? 'bg-amber-700 text-white' : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {Icon && <Icon className="w-4 h-4 flex-shrink-0" />}
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge !== undefined && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full flex-shrink-0 ${isActive ? 'bg-amber-800 text-white' : 'bg-neutral-100 text-neutral-600'}`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </div>
  );
};
