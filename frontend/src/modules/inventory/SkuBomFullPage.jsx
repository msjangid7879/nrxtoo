import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Layers, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { getInventoryNavItems } from '../../config/moduleNavConfig.js';
import { hasProductionModuleAccess } from '../../utils/moduleAccess.js';
import { getSkuPopoutDraftStorageKey } from '../../utils/skuBomUtils.js';
import { SkuBomEditorWorkspace } from '../../components/SkuBomEditorWorkspace.jsx';

export const SkuBomFullPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, activeShop, enabledModules, hasPermission } = useAuth();
  const { canTab } = useModulePermissions('inventory');
  const { canTab: canProdTab } = useModulePermissions('production');

  const isEditing = Boolean(id);
  const canSave = isEditing
    ? canTab('DESIGN_MASTER', 'update') || canProdTab('bom', 'update')
    : canTab('DESIGN_MASTER', 'create') || canTab('Jewellery', 'create') || canProdTab('bom', 'create');

  const canShowProductionControls = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });

  const enabledTypes = useMemo(() => {
    const cfg = activeShop?.inventory_types_config;
    return Array.isArray(cfg) && cfg.length > 0 && cfg.some((t) => t.is_enabled)
      ? cfg.filter((t) => t.is_enabled)
      : [
          { key: 'jewellery', label: 'Jewellery', is_enabled: true, is_online_enabled: true },
          { key: 'stones', label: 'Stones', is_enabled: true, is_online_enabled: true },
        ];
  }, [activeShop?.inventory_types_config]);

  const navItems = useMemo(
    () =>
      getInventoryNavItems({
        enabledTypes,
        items: [],
        hasProductionAccess: canShowProductionControls,
      }),
    [enabledTypes, canShowProductionControls]
  );

  const [popoutState] = useState(() => {
    if (location.state?.draftForm) {
      return { draftForm: location.state.draftForm, returnTo: location.state.returnTo || '' };
    }
    try {
      const key = getSkuPopoutDraftStorageKey(activeShop?.id);
      const raw = sessionStorage.getItem(key);
      if (raw) {
        sessionStorage.removeItem(key);
        const parsed = JSON.parse(raw);
        if (parsed?.draftForm && Date.now() - Number(parsed.ts || 0) < 300000) {
          return { draftForm: parsed.draftForm, returnTo: parsed.returnTo || '' };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { draftForm: null, returnTo: '' };
  });

  const [loadedBom, setLoadedBom] = useState(null);
  const [loading, setLoading] = useState(Boolean(id && !popoutState.draftForm));
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!id || popoutState.draftForm) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    apiRequest(`/inventory/sku-boms/${encodeURIComponent(id)}`)
      .then((res) => {
        if (res.success && res.bom) {
          setLoadedBom(res.bom);
        } else {
          setLoadError('SKU & BOM record not found.');
        }
      })
      .catch((err) => {
        setLoadError(err.message || 'Failed to load SKU & BOM.');
      })
      .finally(() => setLoading(false));
  }, [id, popoutState.draftForm]);

  const backHref = popoutState.returnTo || '/inventory?tab=DESIGN_MASTER';

  const handleSaved = () => {
    navigate(backHref);
  };

  const highlightDesignMaster =
    navItems.some((item) => item.id === 'DESIGN_MASTER') && canTab('DESIGN_MASTER', 'read');

  return (
    <ModuleShell
      moduleName="Shop & Inventory"
      moduleKey="inventory"
      navItems={navItems}
      activeTab={highlightDesignMaster ? 'DESIGN_MASTER' : null}
      onTabChange={(nextTab) => {
        if (nextTab) {
          navigate(`/inventory?tab=${encodeURIComponent(nextTab)}`);
        }
      }}
    >
      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
        {/* Top Full-Page Header */}
        <div className="bg-white rounded-2xl border border-neutral-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to={backHref}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </Link>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-700" />
              <div>
                <h1 className="text-sm sm:text-base font-semibold text-neutral-900">
                  {isEditing
                    ? `Edit SKU & BOM${loadedBom?.sku || popoutState.draftForm?.sku ? `: ${loadedBom?.sku || popoutState.draftForm?.sku}` : ''}`
                    : 'Create New SKU & BOM (Full Page Workspace)'}
                </h1>
                <p className="text-[11px] text-neutral-500">
                  Full-screen Master-driven Jewellery SKU, 5-image gallery, Stone/Component BOM, Die/Mould &amp; Labour Costing editor
                </p>
              </div>
            </div>
          </div>
        </div>

        {!canSave ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center space-y-2">
            <Lock className="w-8 h-8 text-neutral-400 mx-auto" />
            <h2 className="text-sm font-semibold text-neutral-900">Permission Denied</h2>
            <p className="text-xs text-neutral-500">
              Your role does not have permission to {isEditing ? 'edit' : 'create'} SKU &amp; BOM records.
            </p>
            <Link
              to={backHref}
              className="inline-block mt-2 px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-medium"
            >
              Return to Design Master
            </Link>
          </div>
        ) : loading ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
            Loading SKU &amp; BOM workspace...
          </div>
        ) : loadError ? (
          <div className="bg-rose-50 rounded-2xl border border-rose-200 p-6 text-center space-y-3 text-xs text-rose-800">
            <p className="font-medium">{loadError}</p>
            <Link
              to={backHref}
              className="inline-block px-4 py-2 rounded-xl bg-rose-700 text-white font-medium"
            >
              Return to Design Master
            </Link>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-neutral-200 p-5 sm:p-6">
            <SkuBomEditorWorkspace
              mode="page"
              initialBom={loadedBom}
              draftForm={popoutState.draftForm}
              showCreateInventoryOption={!isEditing}
              onSaved={handleSaved}
              onCancel={() => navigate(backHref)}
            />
          </div>
        )}
      </div>
    </ModuleShell>
  );
};
