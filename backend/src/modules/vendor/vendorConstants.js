export const VENDOR_CATEGORIES = [
  'Loose Diamonds',
  'Color Stones',
  'Findings/Components',
  'Findings/Locks',
  'Packaging',
  'Tools/Consumables',
  'Others',
];

export const VENDOR_APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'BLOCKED'];

export const REQUIREMENT_VISIBILITIES = ['OPEN_TO_ALL', 'SPECIFIC_VENDOR'];

export const REQUIREMENT_STATUSES = ['OPEN', 'QUOTE_ACCEPTED', 'FULFILLED', 'CLOSED'];

export const RESPONSE_STATUSES = ['ACCEPTED', 'DISPATCHED', 'FULFILLED'];

export const normalizeCategory = (raw) => {
  const val = String(raw || '').trim();
  if (!val) return '';
  const match = VENDOR_CATEGORIES.find((c) => c.toLowerCase() === val.toLowerCase());
  return match || val;
};

export const normalizeCategoriesList = (rawList) => {
  const list = Array.isArray(rawList)
    ? rawList
    : typeof rawList === 'string'
    ? rawList.split(',')
    : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = normalizeCategory(item);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  return out;
};

export const normalizeContactIdentifier = (rawInput) => {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { identifier: '', isEmail: false, mobile: null, email: null };

  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  if (looksLikeEmail) {
    const lower = trimmed.toLowerCase();
    return { identifier: lower, isEmail: true, mobile: null, email: lower };
  }

  const digitsOnly = trimmed.replace(/[\s\-()+]/g, '');
  if (/^\d{7,15}$/.test(digitsOnly)) {
    return { identifier: digitsOnly, isEmail: false, mobile: digitsOnly, email: null };
  }

  return { identifier: trimmed.toLowerCase(), isEmail: false, mobile: trimmed, email: null };
};

export const normalizeGstNumber = (rawGst) => {
  const clean = String(rawGst || '').trim().toUpperCase().replace(/\s+/g, '');
  return clean || null;
};

export const normalizeSpecifications = (rawSpecs = {}) => {
  if (!rawSpecs || typeof rawSpecs !== 'object') {
    return { size: '', shape: '', quality: '', color: '', notes: '' };
  }
  return {
    size: String(rawSpecs.size || '').trim(),
    shape: String(rawSpecs.shape || '').trim(),
    quality: String(rawSpecs.quality || '').trim(),
    color: String(rawSpecs.color || '').trim(),
    notes: String(rawSpecs.notes || '').trim(),
  };
};

export const formatSpecificationSummary = (specs = {}) => {
  const norm = normalizeSpecifications(specs);
  const parts = [];
  if (norm.size) parts.push(`Size: ${norm.size}`);
  if (norm.shape) parts.push(`Shape: ${norm.shape}`);
  if (norm.quality) parts.push(`Quality: ${norm.quality}`);
  if (norm.color) parts.push(`Color: ${norm.color}`);
  if (norm.notes) parts.push(norm.notes);
  return parts.join(' • ');
};
