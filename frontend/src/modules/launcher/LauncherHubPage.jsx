import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Store,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ErpThemeScope } from '../../components/ErpThemeScope.jsx';
import { ALL_MODULE_DEFS, renderModuleIcon } from '../../components/AppLauncherModal.jsx';
import { ShopProfileModal } from '../inventory/ShopProfileModal.jsx';
import { resolveMediaUrl } from '../../utils/imageUrl.js';

export const LauncherHubPage = () => {
  const { user, activeShop, role, enabledModules, hasRole, hasPermission } = useAuth();
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    setLogoError(false);
  }, [activeShop?.logo_url]);

  const canAccessModule = (mod) => {
    if (!enabledModules.includes(mod.key)) return false;
    if (mod.allowedRoles) {
      const roleOk = hasRole(mod.allowedRoles);
      const permOk = mod.requiredPermission ? hasPermission(mod.requiredPermission) : false;
      return roleOk || permOk;
    }
    return true;
  };

  const accessibleModules = ALL_MODULE_DEFS.filter(canAccessModule);
  const disabledShopModules = ALL_MODULE_DEFS.filter((m) => !enabledModules.includes(m.key));

  return (
    <ErpThemeScope className="min-h-screen bg-neutral-50 flex flex-col">
      <TopNavBar
        currentModuleName="App Launcher"
        onOpenShopProfile={hasRole(['ADMIN']) ? () => setIsProfileModalOpen(true) : undefined}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Flat Minimalist Shop Header */}
        <section className="bg-white rounded-2xl border border-neutral-200 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            {activeShop?.logo_url && !logoError ? (
              <img
                src={resolveMediaUrl(activeShop.logo_url)}
                alt={activeShop.name}
                onError={() => setLogoError(true)}
                className="w-16 h-16 rounded-xl object-cover border border-neutral-200 flex-shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-neutral-900 text-white flex items-center justify-center flex-shrink-0 font-serif text-xl font-semibold">
                {activeShop?.name ? activeShop.name.charAt(0).toUpperCase() : <Store className="w-7 h-7" />}
              </div>
            )}

            <div>
              <h1 className="text-2xl font-bold text-neutral-900 font-serif tracking-tight">
                {activeShop?.name || 'My Jewellery Boutique'}
              </h1>
              <p className="text-sm text-neutral-500 mt-1">
                {activeShop?.tagline || 'Showroom Operations & Inventory Management'}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-neutral-400">
                {activeShop?.gstin && <span>GSTIN: {activeShop.gstin}</span>}
                <span>Currency: {activeShop?.currency_symbol || '₹'} ({activeShop?.currency || 'INR'})</span>
                <span>Signed in as: {user?.full_name} ({user?.user_id})</span>
              </div>
            </div>
          </div>

          {hasRole(['ADMIN']) && (
            <button
              onClick={() => setIsProfileModalOpen(true)}
              className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors flex items-center gap-2 self-start md:self-center cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-neutral-500" />
              <span>Edit Shop Profile</span>
            </button>
          )}
        </section>

        {/* Modules Grid */}
        <section>
          <div className="flex items-baseline justify-between mb-5">
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">Workspace Modules</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Select an area below or switch anytime from the top bar.
              </p>
            </div>
            <span className="text-xs text-neutral-400">
              {accessibleModules.length} available
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {accessibleModules.map((mod) => (
              <button
                key={mod.key}
                onClick={() => navigate(mod.path)}
                className="group bg-white rounded-2xl p-6 border border-neutral-200 hover:border-amber-700/50 transition-colors text-left flex flex-col justify-between cursor-pointer"
              >
                <div>
                  <div className="w-11 h-11 rounded-xl bg-neutral-100 text-neutral-800 group-hover:bg-amber-700 group-hover:text-white transition-colors flex items-center justify-center mb-5">
                    {renderModuleIcon(mod.key, 'w-5 h-5')}
                  </div>

                  <h3 className="text-base font-semibold text-neutral-900 group-hover:text-amber-700 transition-colors">
                    {mod.title}
                  </h3>
                  <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                    {mod.description}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center justify-between text-xs font-medium text-neutral-700 group-hover:text-amber-700">
                  <span>Open</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Inactive Shop Modules (only if toggled off in settings) */}
        {disabledShopModules.length > 0 && (
          <section className="pt-2">
            <h3 className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3">
              Turned Off for This Shop
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {disabledShopModules.map((dMod) => (
                <div
                  key={dMod.key}
                  className="bg-white/60 rounded-xl p-4 border border-neutral-200/80 flex items-center justify-between text-neutral-400"
                >
                  <div className="flex items-center gap-3">
                    <Lock className="w-4 h-4 flex-shrink-0" />
                    <div>
                      <p className="text-xs font-medium text-neutral-600">{dMod.title}</p>
                      <p className="text-[11px] text-neutral-400">Hidden in module settings</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {isProfileModalOpen && (
        <ShopProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}
    </ErpThemeScope>
  );
};
