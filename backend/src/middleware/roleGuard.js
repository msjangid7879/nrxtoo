import {
  checkTabPermission,
  checkModuleAnyRead,
  checkMasterPermission,
  checkAnyMasterPermission,
  checkReportPermission,
  checkExportPermission,
  checkImportPermission,
  checkVoucherPermission,
  checkDepartmentPermission,
  checkLocationScope,
  checkBackdateEditWindow,
  getEffectiveSecurityControls,
} from '../config/modulePermissionsConfig.js';

export const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
    }

    // Admin & Platform Super Admin retain full hierarchy rights (prevents owner lockout)
    if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Role '${req.user.role}' lacks permission for this action. Required: [${allowedRoles.join(', ')}]`,
      });
    }

    next();
  };
};

export const requirePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
    }

    if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') {
      return next();
    }

    if (!req.user.permissions || !req.user.permissions.includes(permission)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Lacks required permission '${permission}'`,
      });
    }

    next();
  };
};

/**
 * Enforces granular per-module, per-tab CRUD permission (`read` | `create` | `update` | `delete`).
 * Supports static tab key string, '__ANY_READ__', or async resolver(req) => tabKey.
 */
export const requireTabPermission = (moduleKey, tabOrResolver = '__ANY_READ__', action = 'read') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }

      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') {
        return next();
      }

      if (tabOrResolver === '__ANY_READ__' && action === 'read') {
        if (checkModuleAnyRead({ user: req.user, moduleKey })) {
          return next();
        }
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_TAB_PERMISSION',
          module: moduleKey,
          action: 'read',
          message: `Forbidden: No read access to module '${moduleKey}'.`,
        });
      }

      const resolvedTab =
        typeof tabOrResolver === 'function' ? await tabOrResolver(req) : tabOrResolver;

      if (!resolvedTab) {
        if (action === 'read' && checkModuleAnyRead({ user: req.user, moduleKey })) {
          return next();
        }
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_TAB_PERMISSION',
          module: moduleKey,
          action,
          message: `Forbidden: Lacks '${action}' permission in '${moduleKey}'.`,
        });
      }

      if (checkTabPermission({ user: req.user, moduleKey, tabKey: resolvedTab, action })) {
        return next();
      }

      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_TAB_PERMISSION',
        module: moduleKey,
        tab: resolvedTab,
        action,
        message: `Forbidden: Missing '${action}' permission for ${moduleKey} → ${resolvedTab}.`,
      });
    } catch (err) {
      next(err);
    }
  };
};

/**
 * Succeeds if the user satisfies at least one of the specified { moduleKey, tabKey, action } checks.
 */
export const requireAnyTabPermission = (checks = []) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') {
        return next();
      }

      for (const chk of checks) {
        if (chk.tabKey === '__ANY_READ__' && (chk.action || 'read') === 'read') {
          if (checkModuleAnyRead({ user: req.user, moduleKey: chk.moduleKey })) return next();
        } else {
          const resolvedTab =
            typeof chk.tabKey === 'function' ? await chk.tabKey(req) : chk.tabKey;
          if (
            resolvedTab &&
            checkTabPermission({
              user: req.user,
              moduleKey: chk.moduleKey,
              tabKey: resolvedTab,
              action: chk.action || 'read',
            })
          ) {
            return next();
          }
        }
      }

      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_TAB_PERMISSION',
        message: 'Forbidden: Missing required module tab permission.',
      });
    } catch (err) {
      next(err);
    }
  };
};

/**
 * Enforces explicit per-module / per-type Master RBAC ('master_read' | 'master_create' | 'master_update' | 'master_delete').
 */
export const requireMasterPermission = (moduleOrResolver, masterTypeOrResolver, action = 'master_read') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') {
        return next();
      }

      const moduleKey =
        typeof moduleOrResolver === 'function' ? await moduleOrResolver(req) : moduleOrResolver;
      const masterType =
        typeof masterTypeOrResolver === 'function'
          ? await masterTypeOrResolver(req)
          : masterTypeOrResolver;

      if (!moduleKey) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_MASTER_PERMISSION',
          message: 'Forbidden: Missing master module context.',
        });
      }

      const allowed = masterType
        ? checkMasterPermission({ user: req.user, moduleKey, masterType, action })
        : checkAnyMasterPermission({ user: req.user, moduleKey, action });

      if (!allowed) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_MASTER_PERMISSION',
          module: moduleKey,
          master_type: masterType || '*',
          action,
          message: `Forbidden: Missing '${action}' permission for ${moduleKey}${masterType ? ` → ${masterType}` : ''} masters.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireReportPermission = (reportOrResolver, action = 'read') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') return next();
      const reportKey =
        typeof reportOrResolver === 'function' ? await reportOrResolver(req) : reportOrResolver;
      if (!checkReportPermission({ user: req.user, reportKey, action })) {
        return res.status(403).json({
          success: false,
          code: action === 'export' ? 'FORBIDDEN_EXPORT_PERMISSION' : 'FORBIDDEN_REPORT_PERMISSION',
          report: reportKey,
          action,
          message: `Forbidden: Missing '${action}' permission for report '${reportKey}'.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireExportPermission = (reportOrResolver = null) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') return next();
      const reportKey =
        typeof reportOrResolver === 'function' ? await reportOrResolver(req) : reportOrResolver;
      if (!checkExportPermission({ user: req.user, reportKey })) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_EXPORT_PERMISSION',
          report: reportKey,
          message: 'Forbidden: Data export is disabled or report export permission is missing for your account.',
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireImportPermission = () => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') return next();
      if (!checkImportPermission({ user: req.user })) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_IMPORT_PERMISSION',
          message: 'Forbidden: Data import is disabled or Data Import & Export create permission is missing.',
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireVoucherPermission = (voucherOrResolver, action = 'read') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') return next();
      const voucherKey =
        typeof voucherOrResolver === 'function' ? await voucherOrResolver(req) : voucherOrResolver;
      if (!checkVoucherPermission({ user: req.user, voucherKey, action })) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_VOUCHER_PERMISSION',
          voucher: voucherKey,
          action,
          message: `Forbidden: Missing '${action}' voucher permission for '${voucherKey}'.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireDepartmentPermission = (deptOrResolver, action = 'read') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      if (req.user.role === 'ADMIN' || req.user.role === 'PLATFORM_SUPER_ADMIN') return next();
      const deptKey =
        typeof deptOrResolver === 'function' ? await deptOrResolver(req) : deptOrResolver;
      if (deptKey && !checkDepartmentPermission({ user: req.user, deptKey, action })) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_DEPARTMENT_PERMISSION',
          department: deptKey,
          action,
          message: `Forbidden: Missing '${action}' permission for department '${deptKey}'.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireNotHiddenCosting = () => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
    }
    const controls = getEffectiveSecurityControls(req.user);
    if (controls.hide_costing) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_COSTING_HIDDEN',
        message: 'Forbidden: Costing access is restricted for your user account.',
      });
    }
    next();
  };
};

export const requireLocationAccess = (locationOrResolver) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: User not authenticated' });
      }
      const loc =
        typeof locationOrResolver === 'function' ? await locationOrResolver(req) : locationOrResolver;
      if (loc && !checkLocationScope({ user: req.user, location: loc })) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_LOCATION_SCOPE',
          location: loc,
          message: `Forbidden: Your account does not have access to vault/location '${loc}'.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const enforceBackdateWindow = (user, recordDate, res) => {
  const chk = checkBackdateEditWindow({ user, recordDate });
  if (!chk.allowed) {
    res.status(403).json({
      success: false,
      code: 'FORBIDDEN_EDIT_WINDOW',
      allow_edit_days: chk.allow_edit_days,
      age_days: chk.age_days,
      message: chk.reason,
    });
    return false;
  }
  return true;
};
