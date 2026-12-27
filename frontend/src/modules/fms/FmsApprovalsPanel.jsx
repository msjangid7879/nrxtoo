import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { ApprovalGateCard } from '../../components/ApprovalGateCard.jsx';
import { WORKSPACE_ALERTS_REFRESH_EVENT } from '../../components/NotificationBellMenu.jsx';

export const FmsApprovalsPanel = ({ onNotify, onDecisionApplied }) => {
  const navigate = useNavigate();
  const [data, setData] = useState({ notifications: [], approvals: [], unread_count: 0, pending_approvals_count: 0 });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending'); // 'pending' | 'all' | 'alerts'

  const loadAlerts = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/fms/workspace-alerts');
      if (res.success) {
        setData({
          notifications: res.notifications || [],
          approvals: res.approvals || [],
          unread_count: res.unread_count || 0,
          pending_approvals_count: res.pending_approvals_count || 0,
        });
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to load approvals & alerts.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleDecide = async (gateId, decision, remarks) => {
    try {
      const res = await apiRequest(`/fms/approvals/${gateId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks }),
      });
      if (res.success) {
        onNotify?.(res.message || `Decision recorded (${decision}).`);
        await loadAlerts();
        window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
        onDecisionApplied?.();
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to record approval decision.', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/fms/notifications/read-all', { method: 'POST' }).catch(() => {});
    await loadAlerts();
    window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
  };

  const pendingGates = (data.approvals || []).filter((g) => g.status === 'PENDING');
  const shownGates = filter === 'pending' ? pendingGates : data.approvals || [];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter('pending')}
            className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer flex items-center gap-1.5 ${
              filter === 'pending' ? 'bg-amber-700 text-white border-amber-700' : 'bg-white border-neutral-200 text-neutral-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Pending Gates &amp; Tasks ({pendingGates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer ${
              filter === 'all' ? 'bg-amber-700 text-white border-amber-700' : 'bg-white border-neutral-200 text-neutral-700'
            }`}
          >
            All Approvals History ({(data.approvals || []).length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('alerts')}
            className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer flex items-center gap-1.5 ${
              filter === 'alerts' ? 'bg-amber-700 text-white border-amber-700' : 'bg-white border-neutral-200 text-neutral-700'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Alerts Feed ({(data.notifications || []).length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {filter === 'alerts' && data.unread_count > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 font-medium text-neutral-700 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-amber-700" />
              <span>Mark All Read</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadAlerts}
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {filter === 'alerts' ? (
        (data.notifications || []).length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-2xl py-12 text-center text-xs text-neutral-400">
            No record
          </div>
        ) : (
          <div className="space-y-2.5">
            {data.notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border flex items-start justify-between gap-3 ${
                  n.is_read ? 'bg-white border-neutral-200' : 'bg-amber-50/60 border-amber-200'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-neutral-900">{n.title}</span>
                    <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 text-[10px] font-mono">
                      {n.ref_tag || n.event_type}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">{n.message}</p>
                  <p className="text-[10px] text-neutral-400">{new Date(n.created_at).toLocaleString()}</p>
                </div>
                {n.deep_link && (
                  <button
                    type="button"
                    onClick={() => navigate(n.deep_link)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 shrink-0 cursor-pointer"
                  >
                    <span>Open Record</span>
                    <ExternalLink className="w-3.5 h-3.5 text-amber-700" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : shownGates.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl py-12 text-center text-xs text-neutral-400">
          No record
        </div>
      ) : (
        <div className="space-y-3">
          {shownGates.map((gate) => (
            <ApprovalGateCard
              key={gate.id}
              gate={gate}
              onDecide={handleDecide}
              onOpenLink={(link) => navigate(link)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
