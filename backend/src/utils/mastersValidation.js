import { MASTER_TYPES_REGISTRY } from '../config/modulePermissionsConfig.js';

export const normalizeWhitespace = (val) =>
  String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ');

export const normalizeMasterCode = (rawCode, fallbackLabel = '') => {
  const clean = normalizeWhitespace(rawCode);
  if (clean) return clean;
  return normalizeWhitespace(fallbackLabel);
};

export const normalizeMasterLabel = (rawLabel) => normalizeWhitespace(rawLabel);

export const getMasterTypeDef = (moduleKey, masterType) => {
  const list = MASTER_TYPES_REGISTRY[String(moduleKey || '').trim()] || [];
  return list.find((m) => m.key === String(masterType || '').trim()) || null;
};

export const validateMasterPayload = ({
  module_key,
  master_type,
  code,
  label,
  sort_order = 0,
  is_active = true,
  meta = {},
} = {}) => {
  const mk = String(module_key || '').trim();
  const mt = String(master_type || '').trim();
  const def = getMasterTypeDef(mk, mt);
  if (!def) {
    return {
      ok: false,
      message: `Invalid module_key '${mk}' or master_type '${mt}'.`,
    };
  }

  const cleanLabel = normalizeMasterLabel(label);
  if (!cleanLabel) {
    return { ok: false, message: 'Master label is required.' };
  }
  if (cleanLabel.length > 160) {
    return { ok: false, message: 'Master label must be 160 characters or fewer.' };
  }

  const cleanCode = normalizeMasterCode(code, cleanLabel);
  if (!cleanCode) {
    return { ok: false, message: 'Master code is required.' };
  }
  if (cleanCode.length > 80) {
    return { ok: false, message: 'Master code must be 80 characters or fewer.' };
  }

  const parsedSort = Number.isFinite(Number(sort_order)) ? Math.round(Number(sort_order)) : 0;
  const cleanMeta = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};

  return {
    ok: true,
    data: {
      module_key: mk,
      master_type: mt,
      code: cleanCode,
      label: cleanLabel,
      sort_order: parsedSort,
      is_active: Boolean(is_active),
      meta: cleanMeta,
    },
  };
};

export const findMasterConflict = ({ existingRows = [], code, label, excludeId = null }) => {
  const targetCode = normalizeWhitespace(code).toUpperCase();
  const targetLabel = normalizeWhitespace(label).toLowerCase();

  for (const row of existingRows) {
    if (excludeId && String(row.id) === String(excludeId)) continue;
    const rowCode = normalizeWhitespace(row.code).toUpperCase();
    const rowLabel = normalizeWhitespace(row.label).toLowerCase();
    if (targetCode && rowCode === targetCode) {
      return {
        conflict: true,
        field: 'code',
        message: `Master code '${code}' already exists for this master type.`,
      };
    }
    if (targetLabel && rowLabel === targetLabel) {
      return {
        conflict: true,
        field: 'label',
        message: `Master label '${label}' already exists for this master type.`,
      };
    }
  }
  return { conflict: false };
};
