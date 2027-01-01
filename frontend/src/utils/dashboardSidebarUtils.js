import { ALL_MODULE_DEFS } from '../config/modulesCatalogConfig.js';
import { MODULE_NAV_CONFIG, getInventoryNavItems } from '../config/moduleNavConfig.js';
import { checkModuleAnyRead, checkTabPermission } from '../config/modulePermissionsConfig.js';
import { hasProductionModuleAccess } from './moduleAccess.js';

export const HOVER_CLOSE_DELAY_MS = 150;

const MODULE_SHORT_TITLES = {
  dashboard: 'Dashboard',
  inventory: 'Shop & Inventory',
  production: 'Production',
  clients: 'Clients & Portal',
  accounting: 'Accounting & Billing',
  ecommerce: 'Online Store',
  hr: 'HR Management',
  fms: 'Flow Chart (FMS)',
  family: 'Family',
  chats: 'Chats',
  files: 'Files & Media',
  admin: 'Admin Panel',
};

const toTabQueryParam = (moduleKey, tabId) => {
  if (moduleKey === 'production' && tabId === 'job_status') return 'status';
  return tabId;
};

export const buildDashboardSidebarItems = ({
  user,
  activeShop,
  enabledModules = [],
  hasRole,
  hasPermission,
  pinnedShortcuts = [],
} = {}) => {
  if (!user) return [];
  const enabledSet = new Set(Array.isArray(enabledModules) ? enabledModules : []);
  const canShowProd = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });
  const invTypes = Array.isArray(activeShop?.inventory_types_config)
    ? activeShop.inventory_types_config.filter((t) => t && t.is_enabled !== false)
    : [
        { key: 'jewellery', label: 'Jewellery', is_enabled: true },
        { key: 'stones', label: 'Stones', is_enabled: true },
      ];

  const hasGranularMatrix = Boolean(
    user?.tab_permissions &&
      typeof user.tab_permissions === 'object' &&
      Object.keys(user.tab_permissions).some((k) => !k.startsWith('_'))
  );
  const isAdminUser =
    user?.role === 'ADMIN' || user?.role === 'PLATFORM_SUPER_ADMIN';

  const result = [
    {
      key: 'dashboard',
      title: 'Dashboard',
      shortTitle: 'Dashboard',
      description: 'Master overview, live metrics & quick shortcuts',
      path: '/dashboard',
      subTabs: [
        { id: 'overview', label: 'Master Dashboard', path: '/dashboard' },
        { id: 'launcher', label: 'All Apps / Launcher', path: '/launcher' },
        ...(Array.isArray(pinnedShortcuts)
          ? pinnedShortcuts.slice(0, 6).map((sc) => ({
              id: `pin:${sc.id}`,
              label: sc.label,
              path: sc.path,
              moduleLabel: sc.moduleLabel,
            }))
          : []),
      ],
    },
  ];

  for (const mod of ALL_MODULE_DEFS) {
    if (!enabledSet.has(mod.key)) continue;
    if (mod.key === 'production' && !canShowProd) continue;

    if (!isAdminUser && hasGranularMatrix) {
      if (!checkModuleAnyRead({ user, moduleKey: mod.key })) continue;
    } else if (mod.allowedRoles) {
      const roleOk = typeof hasRole === 'function' ? hasRole(mod.allowedRoles) : mod.allowedRoles.includes(user.role);
      const permOk = mod.requiredPermission
        ? typeof hasPermission === 'function'
          ? hasPermission(mod.requiredPermission)
          : Array.isArray(user.permissions) && user.permissions.includes(mod.requiredPermission)
        : false;
      if (!roleOk && !permOk) continue;
    }

    const rawNavTabs =
      mod.key === 'inventory'
        ? getInventoryNavItems({
            enabledTypes: invTypes,
            items: [],
            hasProductionAccess: canShowProd,
          })
        : MODULE_NAV_CONFIG[mod.key] || [];

    const visibleSubTabs = rawNavTabs
      .filter((t) =>
        isAdminUser ||
        checkTabPermission({
          user,
          moduleKey: mod.key,
          tabKey: t.id,
          action: 'read',
        })
      )
      .map((t) => ({
        id: t.id,
        label: t.label,
        path:
          mod.key === 'production' && t.id === 'npd'
            ? '/manufacturing/npd'
            : `${mod.path}?tab=${encodeURIComponent(toTabQueryParam(mod.key, t.id))}`,
      }));

    if (rawNavTabs.length > 0 && visibleSubTabs.length === 0) {
      continue;
    }

    result.push({
      key: mod.key,
      title: mod.title,
      shortTitle: MODULE_SHORT_TITLES[mod.key] || mod.title,
      description: mod.description,
      path: mod.path,
      subTabs: visibleSubTabs,
    });
  }

  return result;
};
