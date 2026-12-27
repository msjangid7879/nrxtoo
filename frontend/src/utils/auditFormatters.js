export const formatAuditTimestamp = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const normalizeAuditRecord = (record = {}) => {
  const rec = record && typeof record === 'object' ? record : {};
  const createdByName = rec.created_by_name ? String(rec.created_by_name).trim() : null;
  const createdById = rec.created_by_id ? String(rec.created_by_id).trim() : null;
  const createdAt = rec.created_at || null;
  const updatedByName = rec.updated_by_name ? String(rec.updated_by_name).trim() : null;
  const updatedById = rec.updated_by_id ? String(rec.updated_by_id).trim() : null;
  const updatedAt = rec.updated_at || null;

  const createdMs = createdAt ? new Date(createdAt).getTime() : NaN;
  const updatedMs = updatedAt ? new Date(updatedAt).getTime() : NaN;
  const timeChanged =
    Number.isFinite(createdMs) && Number.isFinite(updatedMs) && updatedMs - createdMs > 1000;
  const actorChanged = Boolean(updatedByName && createdByName && updatedByName !== createdByName);
  const wasModified = Boolean(updatedByName && (actorChanged || timeChanged || !createdByName));

  return {
    createdById,
    createdByName,
    createdAt,
    updatedById,
    updatedByName,
    updatedAt,
    wasModified,
  };
};

export const AUDIT_CSV_HEADERS = [
  'Created By',
  'Created At',
  'Last Modified By',
  'Last Modified At',
];

export const getAuditCsvValues = (record = {}) => {
  const a = normalizeAuditRecord(record);
  return [
    a.createdByName || '—',
    a.createdAt ? formatAuditTimestamp(a.createdAt) : '—',
    a.updatedByName || '—',
    a.updatedAt ? formatAuditTimestamp(a.updatedAt) : '—',
  ];
};

export const formatAuditSummaryText = (record = {}) => {
  const a = normalizeAuditRecord(record);
  const cPart = `Created by ${a.createdByName || '—'} • ${formatAuditTimestamp(a.createdAt)}`;
  const uPart = `Last modified by ${a.updatedByName || '—'} • ${formatAuditTimestamp(a.updatedAt)}`;
  return `${cPart} | ${uPart}`;
};
