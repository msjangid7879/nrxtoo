import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import {
  checkTabPermission,
  checkModuleAnyRead,
  checkClientNameReveal,
  checkMasterPermission,
  checkAnyMasterPermission,
  checkTabPrintPermission,
  checkReportPermission,
  checkVoucherPermission,
  checkDepartmentPermission,
  checkExportPermission,
  checkLocationScope,
  getEffectiveSecurityControls,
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
 * Module-scoped helper returning bound checkers for all tabs, prints, reports, vouchers,
 * departments, masters & operational security controls.
 */
export const useModulePermissions = (moduleKey) => {
  const { user, role } = useAuth();

  return useMemo(() => {
    const isAdmin = role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN';
    const securityControls = getEffectiveSecurityControls(user);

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

    const canPrint = (tabKey) => {
      if (!user) return false;
      if (isAdmin) return true;
      return checkTabPrintPermission({ user, moduleKey, tabKey });
    };

    const canReport = (reportKey, action = 'read') => {
      if (!user) return false;
      if (isAdmin) return true;
      return checkReportPermission({ user, reportKey, action });
    };

    const canExport = (reportKey = null) => {
      if (!user) return false;
      if (isAdmin) return true;
      return checkExportPermission({ user, reportKey });
    };

    const canVoucher = (voucherKey, action = 'read') => {
      if (!user) return false;
      if (isAdmin) return true;
      return checkVoucherPermission({ user, voucherKey, action });
    };

    const canDepartment = (deptKey, action = 'read') => {
      if (!user) return false;
      if (isAdmin) return true;
      return checkDepartmentPermission({ user, deptKey, action });
    };

    const canLocation = (locationCode) => {
      if (!user) return false;
      if (isAdmin) return true;
      return checkLocationScope({ user, location: locationCode });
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
      canPrint,
      canReport,
      canExport,
      canVoucher,
      canDepartment,
      canLocation,
      canModuleRead,
      canRevealClientNames,
      canMaster,
      canAnyMaster,
      securityControls,
      hideCosting: Boolean(!isAdmin && securityControls.hide_costing),
      hideValuation: Boolean(!isAdmin && securityControls.hide_valuation),
      allowDataExport: Boolean(isAdmin || securityControls.allow_data_export),
      allowEditDays: securityControls.allow_edit_days,
      assignedLocations: securityControls.assigned_locations,
      department: securityControls.department,
      userGroup: securityControls.user_group,
    };
  }, [user, role, moduleKey]);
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
