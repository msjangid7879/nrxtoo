import React, { useMemo } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { buildErpThemeVars } from '../config/themeConfig.js';

/**
 * Applies the active shop's internal ERP theme variables strictly inside this wrapper.
 * Public storefront (/shop/*), customer account, and marketing routes remain untouched.
 */
export const ErpThemeScope = ({ className = '', style = {}, themeOverride = null, children }) => {
  const { activeShop } = useAuth();
  const { theme, cssVars } = useMemo(
    () => buildErpThemeVars(themeOverride || activeShop?.theme_config),
    [themeOverride, activeShop?.theme_config]
  );

  return (
    <div
      className={`nrx-erp-scope ${className}`.trim()}
      data-sidebar-style={theme.sidebar_style}
      data-radius={theme.border_radius}
      style={{ ...cssVars, ...style }}
    >
      {children}
    </div>
  );
};
