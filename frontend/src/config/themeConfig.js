export const DEFAULT_SHOP_THEME = {
  primary_color: '#b45309',
  secondary_color: '#171717',
  font_family: 'Plus Jakarta Sans',
  border_radius: 'rounded',
  sidebar_style: 'light',
};

export const THEME_PRESETS = [
  {
    id: 'amber_gold',
    label: 'Amber Gold',
    primary_color: '#b45309',
    secondary_color: '#171717',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    primary_color: '#047857',
    secondary_color: '#064e3b',
  },
  {
    id: 'royal_navy',
    label: 'Royal Navy',
    primary_color: '#1d4ed8',
    secondary_color: '#0f172a',
  },
  {
    id: 'burgundy',
    label: 'Burgundy',
    primary_color: '#9f1239',
    secondary_color: '#4c0519',
  },
  {
    id: 'charcoal',
    label: 'Charcoal',
    primary_color: '#334155',
    secondary_color: '#0f172a',
  },
];

export const THEME_FONT_OPTIONS = [
  {
    value: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans (Default)',
    css: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  {
    value: 'Inter',
    label: 'Inter',
    css: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  {
    value: 'Poppins',
    label: 'Poppins',
    css: "'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  {
    value: 'DM Sans',
    label: 'DM Sans',
    css: "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  {
    value: 'Playfair Display',
    label: 'Playfair Display (Editorial)',
    css: "'Playfair Display', Georgia, serif",
  },
];

export const THEME_RADIUS_OPTIONS = [
  { value: 'compact', label: 'Compact', card: '0.5rem', btn: '0.375rem' },
  { value: 'rounded', label: 'Rounded', card: '1rem', btn: '0.75rem' },
  { value: 'soft', label: 'Soft', card: '1.5rem', btn: '1.125rem' },
];

export const THEME_SIDEBAR_OPTIONS = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const normalizeHex = (raw, fallback) => {
  const s = String(raw || '').trim();
  if (HEX_RE.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fallback;
};

const hexToRgb = (hex) => {
  const clean = normalizeHex(hex, '#b45309').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
};

const darkenHex = (hex, factor = 0.84) => {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r * factor)}${toHex(g * factor)}${toHex(b * factor)}`;
};

const getContrastColor = (hex) => {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.68 ? '#111827' : '#ffffff';
};

export const mergeShopTheme = (raw) => {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  return {
    primary_color: normalizeHex(cfg.primary_color, DEFAULT_SHOP_THEME.primary_color),
    secondary_color: normalizeHex(cfg.secondary_color, DEFAULT_SHOP_THEME.secondary_color),
    font_family: THEME_FONT_OPTIONS.some((f) => f.value === cfg.font_family)
      ? cfg.font_family
      : DEFAULT_SHOP_THEME.font_family,
    border_radius: THEME_RADIUS_OPTIONS.some((r) => r.value === cfg.border_radius)
      ? cfg.border_radius
      : DEFAULT_SHOP_THEME.border_radius,
    sidebar_style: THEME_SIDEBAR_OPTIONS.some((s) => s.value === cfg.sidebar_style)
      ? cfg.sidebar_style
      : DEFAULT_SHOP_THEME.sidebar_style,
  };
};

export const buildErpThemeVars = (rawTheme) => {
  const theme = mergeShopTheme(rawTheme);
  const { r, g, b } = hexToRgb(theme.primary_color);
  const secRgb = hexToRgb(theme.secondary_color);
  const fontObj =
    THEME_FONT_OPTIONS.find((f) => f.value === theme.font_family) || THEME_FONT_OPTIONS[0];
  const radiusObj =
    THEME_RADIUS_OPTIONS.find((rad) => rad.value === theme.border_radius) || THEME_RADIUS_OPTIONS[1];

  return {
    theme,
    cssVars: {
      '--nrx-primary': theme.primary_color,
      '--nrx-primary-hover': darkenHex(theme.primary_color, 0.84),
      '--nrx-primary-contrast': getContrastColor(theme.primary_color),
      '--nrx-primary-soft': `rgba(${r}, ${g}, ${b}, 0.10)`,
      '--nrx-primary-border': `rgba(${r}, ${g}, ${b}, 0.30)`,
      '--nrx-secondary': theme.secondary_color,
      '--nrx-secondary-contrast': getContrastColor(theme.secondary_color),
      '--nrx-secondary-soft': `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0.08)`,
      '--nrx-font': fontObj.css,
      '--nrx-radius-card': radiusObj.card,
      '--nrx-radius-btn': radiusObj.btn,
    },
  };
};
