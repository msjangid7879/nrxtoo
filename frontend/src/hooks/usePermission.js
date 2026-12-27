import { useAuth } from '../context/AuthContext.jsx';
import {
  checkTabPermission,
  checkModuleAnyRead,
  checkClientNameReveal,
  checkMasterPermission,
  checkAnyMasterPermission,
} from '../config/modulePermissionsConfig.js';

/**
 * Check whether the authenticated user has `action` ('read' | 'create' | 'update' | 'delete')
 * permission for a specific module + tab.
 */
export const usePermission = (moduleKey, tabKey, action = 'read') => {
  const { user, role } = useAuth();
  if (!user) return false;
  if (role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN') return true;
  if (!tabKey) return checkModuleAnyRead({ user, moduleKey });
  return checkTabPermission({ user, moduleKey, tabKey, action });
};

/**
 * Module-scoped helper returning bound checkers for all tabs & special flags in a module.
 */
export const useModulePermissions = (moduleKey) => {
  const { user, role } = useAuth();
  const isAdmin = role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN';

  const canTab = (tabKey, action = 'read') => {
    if (!user) return false;
    if (isAdmin) return true;
    return checkTabPermission({ user, moduleKey, tabKey, action });
  };

  const canAnyTab = (tabKeys = [], action = 'read') => {
    if (!user) return false;
    if (isAdmin) return true;
    return tabKeys.some((tk) => checkTabPermission({ user, moduleKey, tabKey: tk, action }));
  };

  const canModuleRead = () => {
    if (!user) return false;
    if (isAdmin) return true;
    return checkModuleAnyRead({ user, moduleKey });
  };

  const canRevealClientNames = Boolean(user && checkClientNameReveal({ user }));

  const canMaster = (masterType, action = 'master_read', overrideModuleKey = null) => {
    if (!user) return false;
    if (isAdmin) return true;
    const mk = overrideModuleKey || moduleKey;
    return checkMasterPermission({ user, moduleKey: mk, masterType, action });
  };

  const canAnyMaster = (action = 'master_read', overrideModuleKey = null) => {
    if (!user) return false;
    if (isAdmin) return true;
    const mk = overrideModuleKey || moduleKey;
    return checkAnyMasterPermission({ user, moduleKey: mk, action });
  };

  return {
    isAdmin,
    canTab,
    canAnyTab,
    canModuleRead,
    canRevealClientNames,
    canMaster,
    canAnyMaster,
  };
};

export const useMasterPermission = (moduleKey, masterType, action = 'master_read') => {
  const { user, role } = useAuth();
  if (!user) return false;
  if (role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN') return true;
  if (!masterType) return checkAnyMasterPermission({ user, moduleKey, action });
  return checkMasterPermission({ user, moduleKey, masterType, action });
};

export const useRevealClientNames = () => {
  const { user } = useAuth();
  return Boolean(user && checkClientNameReveal({ user }));
};
