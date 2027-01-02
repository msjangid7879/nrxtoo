import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, clearApiGetCache, getAuthToken, getPlatformToken } from '../services/api.js';
import {
  checkTabPermission,
  checkClientNameReveal,
} from '../config/modulePermissionsConfig.js';

const AuthContext = createContext(undefined);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('nrxtoo_user');
    return saved ? JSON.parse(saved) : null;
  });

  const [activeShop, setActiveShop] = useState(() => {
    const saved = localStorage.getItem('nrxtoo_shop');
    return saved ? JSON.parse(saved) : null;
  });

  const [role, setRole] = useState(() => {
    return localStorage.getItem('nrxtoo_role') || null;
  });

  const [enabledModules, setEnabledModules] = useState(() => {
    const saved = localStorage.getItem('nrxtoo_modules');
    return saved ? JSON.parse(saved) : ['inventory'];
  });

  const [token, setToken] = useState(() => {
    return localStorage.getItem('nrxtoo_token') || null;
  });

  const [platformUser, setPlatformUser] = useState(() => {
    const saved = localStorage.getItem('nrxtoo_platform_user');
    return saved ? JSON.parse(saved) : null;
  });

  const [platformToken, setPlatformToken] = useState(() => {
    return localStorage.getItem('nrxtoo_platform_token') || null;
  });

  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(() => {
    clearApiGetCache();
    setToken(null);
    setUser(null);
    setActiveShop(null);
    setRole(null);
    setEnabledModules([]);

    localStorage.removeItem('nrxtoo_token');
    localStorage.removeItem('nrxtoo_user');
    localStorage.removeItem('nrxtoo_shop');
    localStorage.removeItem('nrxtoo_role');
    localStorage.removeItem('nrxtoo_modules');
  }, []);

  const platformLogout = useCallback(() => {
    clearApiGetCache();
    setPlatformToken(null);
    setPlatformUser(null);
    localStorage.removeItem('nrxtoo_platform_token');
    localStorage.removeItem('nrxtoo_platform_user');
  }, []);

  // Validate session on mount (apiRequest deduplicates /auth/me across React StrictMode double-mounts)
  useEffect(() => {
    let cancelled = false;
    const bootstrapTimeout = setTimeout(() => {
      if (!cancelled) {
        console.warn('Auth bootstrap timed out; releasing loading guard.');
        setIsLoading(false);
      }
    }, 12000);

    const verifyAuth = async () => {
      try {
        const initToken = getAuthToken();
        const initPlatformToken = getPlatformToken();

        if (initToken) {
          try {
            const res = await apiRequest('/auth/me');
            if (!cancelled && res.success) {
              setUser(res.user);
              setActiveShop(res.active_shop);
              setRole(res.role);
              setEnabledModules(res.enabled_modules || ['inventory']);
              localStorage.setItem('nrxtoo_user', JSON.stringify(res.user));
              localStorage.setItem('nrxtoo_shop', JSON.stringify(res.active_shop));
              localStorage.setItem('nrxtoo_role', res.role);
              localStorage.setItem('nrxtoo_modules', JSON.stringify(res.enabled_modules));
            }
          } catch (err) {
            console.warn('Session verification failed, logging out:', err);
            if (!cancelled) logout();
          }
        }

        if (initPlatformToken) {
          try {
            const pRes = await apiRequest('/platform-admin/me', {}, true);
            if (!cancelled && pRes.success) {
              setPlatformUser(pRes.platform_user);
              localStorage.setItem('nrxtoo_platform_user', JSON.stringify(pRes.platform_user));
            }
          } catch {
            if (!cancelled) platformLogout();
          }
        }
      } finally {
        clearTimeout(bootstrapTimeout);
        if (!cancelled) setIsLoading(false);
      }
    };

    verifyAuth();
    return () => {
      cancelled = true;
      clearTimeout(bootstrapTimeout);
    };
  }, [logout, platformLogout]);

  /**
   * Login using unique User ID + Password for everyone
   */
  const login = useCallback(async (user_id, password) => {
    clearApiGetCache();
    setIsLoading(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ user_id, password }),
      });

      if (res.success && res.token) {
        setToken(res.token);
        setUser(res.user);
        setActiveShop(res.active_shop);
        setRole(res.role);
        setEnabledModules(res.enabled_modules || ['inventory']);

        localStorage.setItem('nrxtoo_token', res.token);
        localStorage.setItem('nrxtoo_user', JSON.stringify(res.user));
        localStorage.setItem('nrxtoo_shop', JSON.stringify(res.active_shop));
        localStorage.setItem('nrxtoo_role', res.role);
        localStorage.setItem('nrxtoo_modules', JSON.stringify(res.enabled_modules));
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Signup Flow (Only Shop Owner / Admin)
   */
  const signup = useCallback(async (signupData) => {
    clearApiGetCache();
    setIsLoading(true);
    try {
      const res = await apiRequest('/auth/signup', {
        method: 'POST',
        body: JSON.stringify(signupData),
      });

      if (res.success && res.token) {
        setToken(res.token);
        setUser(res.user);
        setActiveShop(res.active_shop);
        setRole(res.role);
        setEnabledModules(res.enabled_modules || ['inventory', 'hr', 'accounting', 'ecommerce']);

        localStorage.setItem('nrxtoo_token', res.token);
        localStorage.setItem('nrxtoo_user', JSON.stringify(res.user));
        localStorage.setItem('nrxtoo_shop', JSON.stringify(res.active_shop));
        localStorage.setItem('nrxtoo_role', res.role);
        localStorage.setItem('nrxtoo_modules', JSON.stringify(res.enabled_modules));
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const platformLogin = useCallback(async (user_id, password) => {
    clearApiGetCache();
    setIsLoading(true);
    try {
      const res = await apiRequest('/platform-admin/login', {
        method: 'POST',
        body: JSON.stringify({ user_id, password }),
      });

      if (res.success && res.token) {
        setPlatformToken(res.token);
        setPlatformUser(res.platform_user);
        localStorage.setItem('nrxtoo_platform_token', res.token);
        localStorage.setItem('nrxtoo_platform_user', JSON.stringify(res.platform_user));
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshUserProfile = useCallback(async () => {
    try {
      const res = await apiRequest('/auth/me', { skipCache: true });
      if (res.success) {
        setUser(res.user);
        setActiveShop(res.active_shop);
        setRole(res.role);
        setEnabledModules(res.enabled_modules || ['inventory']);
        localStorage.setItem('nrxtoo_user', JSON.stringify(res.user));
        localStorage.setItem('nrxtoo_shop', JSON.stringify(res.active_shop));
        localStorage.setItem('nrxtoo_role', res.role);
        localStorage.setItem('nrxtoo_modules', JSON.stringify(res.enabled_modules));
      }
    } catch (err) {
      console.error('Failed to refresh user profile:', err);
    }
  }, []);

  const updateActiveShop = useCallback((shop) => {
    clearApiGetCache();
    setActiveShop(shop);
    localStorage.setItem('nrxtoo_shop', JSON.stringify(shop));
  }, []);

  const hasRole = useCallback((allowedRoles) => {
    if (!role) return false;
    if (role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN') return true;
    return allowedRoles.includes(role);
  }, [role]);

  const hasPermission = useCallback((permission) => {
    if (!user) return false;
    if (role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN') return true;
    return user.permissions?.includes(permission) || false;
  }, [user, role]);

  const isModuleEnabled = useCallback((key) => {
    return enabledModules.includes(key);
  }, [enabledModules]);

  const canTabPermission = useCallback((moduleKey, tabKey, action = 'read') => {
    return checkTabPermission({ user, moduleKey, tabKey, action });
  }, [user]);

  const canRevealClientNames = useCallback(() => {
    return checkClientNameReveal({ user });
  }, [user]);

  const contextValue = useMemo(
    () => ({
      user,
      activeShop,
      role,
      enabledModules,
      token,
      isLoading,
      platformUser,
      platformToken,
      login,
      signup,
      logout,
      platformLogin,
      platformLogout,
      refreshUserProfile,
      updateActiveShop,
      hasRole,
      hasPermission,
      isModuleEnabled,
      canTabPermission,
      canRevealClientNames,
    }),
    [
      user,
      activeShop,
      role,
      enabledModules,
      token,
      isLoading,
      platformUser,
      platformToken,
      login,
      signup,
      logout,
      platformLogin,
      platformLogout,
      refreshUserProfile,
      updateActiveShop,
      hasRole,
      hasPermission,
      isModuleEnabled,
      canTabPermission,
      canRevealClientNames,
    ]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
