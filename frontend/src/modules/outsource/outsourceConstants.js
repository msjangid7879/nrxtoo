export const OUTSOURCE_CATEGORIES = [
  'Casting',
  'Filing',
  'Setting',
  'Polishing',
  'Meenakari',
  'Engraving',
  'Others',
];

export const JOB_STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const JOB_STATUS_STYLES = {
  OPEN: 'bg-sky-50 text-sky-700 border-sky-200',
  ACCEPTED: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-neutral-100 text-neutral-500 border-neutral-200',
};

export const JOB_STATUS_LABELS = {
  OPEN: 'Open',
  ACCEPTED: 'Accepted',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const PARTNER_STATUS_LABELS = {
  PENDING: 'Pending Approval',
  APPROVED: 'Approved',
  BLOCKED: 'Blocked',
};

export const PARTNER_STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  BLOCKED: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const VISIBILITY_LABELS = {
  OPEN_TO_ALL: 'Open to All',
  SPECIFIC_PARTNER: 'Assigned',
};

export const formatShortDate = (dateVal) => {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
