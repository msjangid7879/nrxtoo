import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AuditBadge } from './AuditBadge.jsx';

export const ApprovalGateCard = ({
  gate,
  onDecide,
  onOpenLink,
  compact = false,
}) => {
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!gate) return null;

  const isPending = gate.status === 'PENDING';
  const isApproval = gate.gate_type === 'APPROVAL';

  const statusBadge =
    gate.status === 'APPROVED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : gate.status === 'REJECTED'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';

  const handleDecision = async (decision) => {
    if (!onDecide || submitting) return;
    setSubmitting(true);
    try {
      await onDecide(gate.id, decision, remarks);
      setRemarks('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`border rounded-xl bg-white ${
        isPending ? 'border-amber-300/80' : 'border-neutral-200'
      } ${compact ? 'p-3 space-y-2' : 'p-4 space-y-3'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className={`px-2 py-0.5 rounded-full border font-semibold ${statusBadge}`}>
              {gate.status}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 font-medium inline-flex items-center gap-1">
              {isApproval ? (
                <ShieldAlert className="w-2.5 h-2.5 text-amber-700" />
              ) : (
                <UserCheck className="w-2.5 h-2.5 text-neutral-600" />
              )}
              <span>{isApproval ? 'Confirmation Gate' : 'SLA Assignment'}</span>
            </span>
            {gate.entity_ref && (
              <span className="font-mono font-semibold text-neutral-700">{gate.entity_ref}</span>
            )}
          </div>
          <h4 className="text-xs font-semibold text-neutral-900 mt-1">{gate.title}</h4>
          {gate.summary && (
            <p className="text-[11px] text-neutral-500 mt-0.5 leading-snug">{gate.summary}</p>
          )}
        </div>

        {gate.deep_link && onOpenLink && (
          <button
            type="button"
            onClick={() => onOpenLink(gate.deep_link)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 shrink-0 cursor-pointer"
          >
            <span>Open</span>
            <ExternalLink className="w-3 h-3 text-amber-700" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[10px] text-neutral-500">
        {gate.sla_due_at && (
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>SLA Due: {new Date(gate.sla_due_at).toLocaleString()}</span>
          </span>
        )}
        {gate.assigned_to_name && (
          <span>
            Owner: <strong className="text-neutral-700">{gate.assigned_to_name}</strong>
          </span>
        )}
        {!isPending && gate.decided_by_name && (
          <span>
            By <strong className="text-neutral-700">{gate.decided_by_name}</strong>
            {gate.decision_remarks ? ` — "${gate.decision_remarks}"` : ''}
          </span>
        )}
      </div>

      <AuditBadge variant="inline" record={gate} />

      {isPending && isApproval && gate.can_decide && (
        <div className="pt-2 border-t border-neutral-100 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Approval / rejection remarks..."
            className="flex-1 px-2.5 py-1.5 border border-neutral-200 rounded-lg text-[11px] focus:outline-none focus:border-amber-700"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDecision('APPROVED')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Approve</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDecision('REJECTED')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
            >
              <XCircle className="w-3 h-3" />
              <span>Reject</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
