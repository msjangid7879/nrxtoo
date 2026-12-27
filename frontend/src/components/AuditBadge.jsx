import React from 'react';
import { Clock, Edit3, UserCheck } from 'lucide-react';
import {
  AUDIT_CSV_HEADERS,
  formatAuditSummaryText,
  formatAuditTimestamp,
  getAuditCsvValues,
  normalizeAuditRecord,
} from '../utils/auditFormatters.js';

export {
  AUDIT_CSV_HEADERS,
  formatAuditSummaryText,
  formatAuditTimestamp,
  getAuditCsvValues,
  normalizeAuditRecord,
};

/**
 * Reusable AuditBadge / AuditMeta component.
 * Variants:
 * - "table": compact 2-line cell for data tables
 * - "inline": slim 1-row pill strip for headers/bars
 * - "footer" | "detail": full card/footer strip for edit modals, drawers, and approval/costing footers
 */
export const AuditBadge = ({
  record,
  variant = 'footer',
  className = '',
  showModifiedAlways = true,
}) => {
  const a = normalizeAuditRecord(record);
  const cDate = formatAuditTimestamp(a.createdAt);
  const uDate = formatAuditTimestamp(a.updatedAt);

  if (variant === 'table') {
    const tooltip = formatAuditSummaryText(record);
    return (
      <div className={`text-[11px] leading-tight text-slate-600 ${className}`} title={tooltip}>
        <div className="flex items-center gap-1 font-medium text-slate-700 truncate max-w-[175px]">
          <UserCheck className="w-3 h-3 text-slate-400 shrink-0" />
          <span className="truncate">{a.createdByName || '—'}</span>
        </div>
        <div className="text-[10px] text-slate-400 truncate max-w-[175px]">
          {a.wasModified
            ? `Mod: ${a.updatedByName || '—'} • ${uDate}`
            : a.createdAt
            ? cDate
            : 'Mod: —'}
        </div>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 ${className}`}
      >
        <span className="inline-flex items-center gap-1">
          <UserCheck className="w-3.5 h-3.5 text-slate-400" />
          Created by <strong className="font-semibold text-slate-700">{a.createdByName || '—'}</strong>
          <span>• {cDate}</span>
        </span>
        {(a.wasModified || showModifiedAlways) && (
          <span className="inline-flex items-center gap-1">
            <Edit3 className="w-3.5 h-3.5 text-amber-500" />
            Last modified by{' '}
            <strong className="font-semibold text-slate-700">{a.updatedByName || '—'}</strong>
            <span>• {uDate}</span>
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2 ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>
          Created by <strong className="font-semibold text-slate-800">{a.createdByName || '—'}</strong>
        </span>
        <span className="text-slate-400">• {cDate}</span>
      </div>
      {(a.wasModified || showModifiedAlways) && (
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            Last modified by{' '}
            <strong className="font-semibold text-slate-800">{a.updatedByName || '—'}</strong>
          </span>
          <span className="text-slate-400">• {uDate}</span>
        </div>
      )}
    </div>
  );
};

export const AuditMeta = AuditBadge;
export default AuditBadge;
