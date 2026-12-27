import { query } from '../database/db.js';

export const DEFAULT_SHOP_THEME = {
  primary_color: '#b45309',
  secondary_color: '#171717',
  font_family: 'Plus Jakarta Sans',
  border_radius: 'rounded',
  sidebar_style: 'light',
};

export const ALLOWED_THEME_FONTS = [
  'Plus Jakarta Sans',
  'Inter',
  'Poppins',
  'DM Sans',
  'Playfair Display',
];

export const ALLOWED_BORDER_RADII = ['compact', 'rounded', 'soft'];
export const ALLOWED_SIDEBAR_STYLES = ['light', 'dark'];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const normalizeHex = (val, fallback) => {
  const s = String(val || '').trim();
  if (HEX_COLOR_RE.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fallback;
};

export const sanitizeThemeConfig = (raw) => {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  return {
    primary_color: normalizeHex(cfg.primary_color, DEFAULT_SHOP_THEME.primary_color),
    secondary_color: normalizeHex(cfg.secondary_color, DEFAULT_SHOP_THEME.secondary_color),
    font_family: ALLOWED_THEME_FONTS.includes(cfg.font_family)
      ? cfg.font_family
      : DEFAULT_SHOP_THEME.font_family,
    border_radius: ALLOWED_BORDER_RADII.includes(cfg.border_radius)
      ? cfg.border_radius
      : DEFAULT_SHOP_THEME.border_radius,
    sidebar_style: ALLOWED_SIDEBAR_STYLES.includes(cfg.sidebar_style)
      ? cfg.sidebar_style
      : DEFAULT_SHOP_THEME.sidebar_style,
  };
};

let themeColEnsured = false;

export const ensureShopThemeColumn = async (queryFn = query) => {
  if (themeColEnsured) return;
  await queryFn(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS theme_config JSONB DEFAULT '{}'::jsonb`);
  themeColEnsured = true;
};
