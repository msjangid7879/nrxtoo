export const OUTSOURCE_CATEGORIES = [
  'Casting',
  'Filing',
  'Setting',
  'Polishing',
  'Meenakari',
  'Engraving',
  'Others',
];

export const PARTNER_TYPES = ['INDIVIDUAL', 'COMPANY'];

export const PARTNER_APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'BLOCKED'];

export const JOB_VISIBILITIES = ['OPEN_TO_ALL', 'SPECIFIC_PARTNER'];

export const JOB_STATUSES = ['OPEN', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

export const normalizeCategory = (raw) => {
  const val = String(raw || '').trim();
  if (!val) return '';
  const match = OUTSOURCE_CATEGORIES.find((c) => c.toLowerCase() === val.toLowerCase());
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

  // Normalize phone/mobile by stripping spaces, dashes, parentheses, leading +
  const digitsOnly = trimmed.replace(/[\s\-()+]/g, '');
  if (/^\d{7,15}$/.test(digitsOnly)) {
    return { identifier: digitsOnly, isEmail: false, mobile: digitsOnly, email: null };
  }

  return { identifier: trimmed.toLowerCase(), isEmail: false, mobile: trimmed, email: null };
};
