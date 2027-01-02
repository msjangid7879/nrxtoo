export const VENDOR_CATEGORIES = [
  'Loose Diamonds',
  'Color Stones',
  'Findings/Components',
  'Findings/Locks',
  'Packaging',
  'Tools/Consumables',
  'Others',
];

export const REQUIREMENT_STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'QUOTE_ACCEPTED', label: 'Quote / Accepted' },
  { value: 'FULFILLED', label: 'Fulfilled' },
  { value: 'CLOSED', label: 'Closed' },
];

export const REQUIREMENT_STATUS_LABELS = {
  OPEN: 'Open',
  QUOTE_ACCEPTED: 'Quote / Accepted',
  FULFILLED: 'Fulfilled',
  CLOSED: 'Closed',
};

export const REQUIREMENT_STATUS_STYLES = {
  OPEN: 'bg-sky-50 text-sky-700 border-sky-200',
  QUOTE_ACCEPTED: 'bg-amber-50 text-amber-800 border-amber-200',
  FULFILLED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-neutral-100 text-neutral-500 border-neutral-200',
};

export const RESPONSE_STATUS_LABELS = {
  ACCEPTED: 'Accepted',
  DISPATCHED: 'Dispatched',
  FULFILLED: 'Fulfilled',
};

export const RESPONSE_STATUS_STYLES = {
  ACCEPTED: 'bg-amber-50 text-amber-800 border-amber-200',
  DISPATCHED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  FULFILLED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const VENDOR_STATUS_LABELS = {
  PENDING: 'Pending Approval',
  APPROVED: 'Approved',
  BLOCKED: 'Blocked',
};

export const VENDOR_STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  BLOCKED: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const VISIBILITY_LABELS = {
  OPEN_TO_ALL: 'Open to All',
  SPECIFIC_VENDOR: 'Fixed Vendor',
};

export const formatShortDate = (dateVal) => {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const getSpecChips = (specifications = {}) => {
  if (!specifications || typeof specifications !== 'object') return [];
  const chips = [];
  if (specifications.size) chips.push({ label: 'Size', value: specifications.size });
  if (specifications.shape) chips.push({ label: 'Shape', value: specifications.shape });
  if (specifications.quality) chips.push({ label: 'Quality', value: specifications.quality });
  if (specifications.color) chips.push({ label: 'Color', value: specifications.color });
  return chips;
};
