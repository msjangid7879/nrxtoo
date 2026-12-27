import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogOut,
  ChevronDown,
  Building2,
  Store,
  Shield,
  LayoutGrid,
  LayoutDashboard,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { AppLauncherModal } from './AppLauncherModal.jsx';
import { HelpTicketModal } from './HelpTicketModal.jsx';
import { NotificationBellMenu } from './NotificationBellMenu.jsx';
import { LifeBuoy } from 'lucide-react';
import { resolveMediaUrl } from '../utils/imageUrl.js';

export const TopNavBar = ({ currentModuleName, onOpenShopProfile }) => {
  const { user, activeShop, role, logout } = useAuth();
  const [isLauncherOpen, setIsLauncherOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const navigate = useNavigate();
  const userMenuRef = useRef(null);

  useEffect(() => {
    setLogoError(false);
  }, [activeShop?.logo_url]);

  useEffect(() => {
    if (activeShop?.name) {
      document.title = currentModuleName
        ? `${currentModuleName} — ${activeShop.name}`
        : activeShop.name;
    } else {
      document.title = currentModuleName || 'Boutique Showroom';
    }
  }, [activeShop?.name, currentModuleName]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setIsUserMenuOpen(false);
      }
    };
    if (isUserMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isUserMenuOpen]);

  const formatRoleLabel = (r) => {
    switch (r) {
      case 'ADMIN':
        return 'Admin';
      case 'SENIOR_HR':
        return 'Senior HR';
      case 'JUNIOR_HR':
        return 'Junior HR';
      case 'STAFF':
        return 'Staff';
      default:
        return r || 'User';
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-neutral-200 px-4 lg:px-8 h-16 flex items-center justify-between">
      {/* Left: Shop Logo, Shop Name, and Current Module */}
      <div className="flex items-center gap-4 min-w-0">
        <button
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-3 text-left focus:outline-none cursor-pointer group min-w-0"
          title="Return to Master Dashboard"
        >
          {activeShop?.logo_url && !logoError ? (
            <img
              src={resolveMediaUrl(activeShop.logo_url)}
              alt={activeShop.name}
              onError={() => setLogoError(true)}
              className="w-9 h-9 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-neutral-900 text-white flex items-center justify-center font-serif text-sm font-semibold flex-shrink-0">
              {activeShop?.name ? activeShop.name.charAt(0).toUpperCase() : <Store className="w-4 h-4" />}
            </div>
          )}

          <div className="truncate">
            <h1 className="text-sm font-semibold text-neutral-900 font-serif truncate group-hover:text-amber-700 transition-colors">
              {activeShop?.name || 'My Jewellery Boutique'}
            </h1>
            {activeShop?.tagline && (
              <p className="text-[11px] text-neutral-500 truncate hidden sm:block">
                {activeShop.tagline}
              </p>
            )}
          </div>
        </button>

        {currentModuleName && (
          <div className="hidden md:flex items-center gap-3 pl-3 border-l border-neutral-200">
            <span className="text-xs font-medium text-neutral-600">
              {currentModuleName}
            </span>
          </div>
        )}
      </div>

      {/* Right: Alerts Bell, 9-Dots App Switcher & Minimal User Menu */}
      <div className="flex items-center gap-2 sm:gap-3">
        <NotificationBellMenu />

        <div className="relative">
          <button
            onClick={() => setIsLauncherOpen(!isLauncherOpen)}
            className={`p-2 rounded-lg transition-colors flex items-center justify-center focus:outline-none cursor-pointer ${
              isLauncherOpen
                ? 'bg-amber-50 text-amber-700'
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
            }`}
            title="Switch Module"
            aria-label="App Switcher"
          >
            <div className="grid grid-cols-3 gap-[3px] w-4 h-4">
              {[...Array(9)].map((_, i) => (
                <span
                  key={i}
                  className={`w-1 h-1 rounded-[1px] ${
                    isLauncherOpen ? 'bg-amber-700' : 'bg-neutral-600'
                  }`}
                />
              ))}
            </div>
          </button>

          <AppLauncherModal isOpen={isLauncherOpen} onClose={() => setIsLauncherOpen(false)} />
        </div>

        <div className="relative" ref={userMenuRef}>
          <button
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center gap-2 py-1 px-2 rounded-lg hover:bg-neutral-100 border border-transparent hover:border-neutral-200 transition-colors focus:outline-none cursor-pointer"
          >
            <div className="w-7 h-7 rounded-full bg-amber-700 text-white flex items-center justify-center font-semibold text-xs">
              {user?.full_name ? user.full_name[0].toUpperCase() : 'U'}
            </div>

            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-medium text-neutral-900 leading-tight">
                {user?.full_name || 'User'}
              </span>
              <span className="text-[11px] text-neutral-500 leading-tight">
                {formatRoleLabel(role)}
              </span>
            </div>

            <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 top-11 w-60 bg-white rounded-xl shadow-lg border border-neutral-200 p-2 z-50">
              <div className="px-2.5 py-2 border-b border-neutral-100">
                <p className="text-xs font-semibold text-neutral-900">{user?.full_name}</p>
                <p className="text-[11px] text-neutral-500 font-mono mt-0.5">{user?.user_id}</p>
                <p className="text-[11px] text-amber-700 font-medium mt-1">
                  {formatRoleLabel(role)}
                </p>
              </div>

              <div className="py-1.5 space-y-0.5">
                <button
                  onClick={() => {
                    navigate('/dashboard');
                    setIsUserMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 rounded-lg flex items-center gap-2 cursor-pointer"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-amber-700" />
                  <span>Master Dashboard</span>
                </button>

                <button
                  onClick={() => {
                    navigate('/launcher');
                    setIsUserMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 rounded-lg flex items-center gap-2 cursor-pointer"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-neutral-400" />
                  <span>App Launcher</span>
                </button>

                {onOpenShopProfile && (
                  <button
                    onClick={() => {
                      onOpenShopProfile();
                      setIsUserMenuOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 rounded-lg flex items-center gap-2 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5 text-neutral-400" />
                    <span>Shop Profile</span>
                  </button>
                )}

                <button
                  onClick={() => {
                    setIsHelpOpen(true);
                    setIsUserMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 rounded-lg flex items-center gap-2 cursor-pointer"
                >
                  <LifeBuoy className="w-3.5 h-3.5 text-amber-700" />
                  <span>Help Ticket</span>
                </button>

                <button
                  onClick={() => {
                    navigate('/platform-admin/login');
                    setIsUserMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-neutral-600 hover:bg-neutral-50 rounded-lg flex items-center gap-2 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Network Portal</span>
                </button>
              </div>

              <div className="pt-1.5 border-t border-neutral-100">
                <button
                  onClick={() => {
                    navigate('/', { replace: true });
                    logout();
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-600" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <HelpTicketModal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        currentModuleName={currentModuleName}
      />
    </header>
  );
};
