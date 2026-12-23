export const hasProductionModuleAccess = ({
  enabledModules = [],
  activeShop,
  user,
  hasPermission,
}) => {
  const moduleEnabled = Array.isArray(enabledModules) && enabledModules.includes('production');
  if (!moduleEnabled || !activeShop?.is_manufacturing_enabled) {
    return false;
  }

  if (user?.role === 'ADMIN' || user?.hr_level === 'DIRECTOR') {
    return true;
  }

  const perms = Array.isArray(user?.permissions) ? user.permissions : [];
  if (perms.some((p) => String(p).startsWith('production:'))) {
    return hasPermission ? hasPermission('production:view') : perms.includes('production:view');
  }

  return true;
};
