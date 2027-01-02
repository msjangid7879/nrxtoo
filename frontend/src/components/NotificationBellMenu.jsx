import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { ApprovalGateCard } from './ApprovalGateCard.jsx';

export const WORKSPACE_ALERTS_REFRESH_EVENT = 'nrxtoo:alerts-refresh';

export const NotificationBellMenu = () => {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('approvals'); // 'approvals' | 'alerts'
  const [data, setData] = useState({
    notifications: [],
    approvals: [],
    unread_count: 0,
    pending_approvals_count: 0,
  });
  const [loading, setLoading] = useState(false);

  const loadAlerts = async (silent = true, { force = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest(
        '/fms/workspace-alerts',
        force ? { skipCache: true } : { ttlMs: 15000 }
      );
      if (res.success) {
        setData({
          notifications: res.notifications || [],
          approvals: res.approvals || [],
          unread_count: res.unread_count || 0,
          pending_approvals_count: res.pending_approvals_count || 0,
        });
      }
    } catch {
      // ignore if endpoint unavailable for non-shop routes
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    loadAlerts(true);
    const interval = setInterval(() => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      loadAlerts(true, { force: true });
    }, 60000);
    const onRefresh = () => {
      if (active) loadAlerts(true, { force: true });
    };
    window.addEventListener(WORKSPACE_ALERTS_REFRESH_EVENT, onRefresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener(WORKSPACE_ALERTS_REFRESH_EVENT, onRefresh);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    loadAlerts(true);
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const pendingApprovals = (data.approvals || []).filter((g) => g.status === 'PENDING');
  const totalBadge = Number(data.unread_count || 0) + Number(data.pending_approvals_count || 0);

  const handleMarkRead = async (notif) => {
    if (!notif.is_read) {
      await apiRequest(`/fms/notifications/${notif.id}/read`, { method: 'POST' }).catch(() => {});
      await loadAlerts(true);
    }
    if (notif.deep_link) {
      setOpen(false);
      navigate(notif.deep_link);
    }
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/fms/notifications/read-all', { method: 'POST' }).catch(() => {});
    await loadAlerts(true);
  };

  const handleDecide = async (gateId, decision, remarks) => {
    const res = await apiRequest(`/fms/approvals/${gateId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, remarks }),
    });
    if (res.success) {
      await loadAlerts(true);
      window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
    }
  };

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
          open ? 'bg-amber-50 text-amber-700' : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
        }`}
        title="Notifications & Pending Approvals"
        aria-label="Workspace Notifications"
      >
        <Bell className="w-4 h-4" />
        {totalBadge > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {totalBadge > 99 ? '99+' : totalBadge}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 w-96 max-w-[calc(100vw-2rem)] bg-white border border-neutral-200 rounded-2xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/70">
            <div>
              <h3 className="text-xs font-semibold text-neutral-900">Workspace Notification Center</h3>
              <p className="text-[10px] text-neutral-500">
                {pendingApprovals.length} pending approval(s) • {data.unread_count} unread alert(s)
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => loadAlerts(false)}
                className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:text-neutral-900 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/fms?tab=approvals');
                }}
                className="text-[11px] font-medium text-amber-700 hover:underline cursor-pointer"
              >
                Open FMS
              </button>
            </div>
          </div>

          <div className="px-4 pt-2 border-b border-neutral-100 flex items-center justify-between gap-2 text-xs">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTab('approvals')}
                className={`pb-2 px-1 font-medium border-b-2 cursor-pointer flex items-center gap-1 ${
                  tab === 'approvals' ? 'border-amber-700 text-amber-800' : 'border-transparent text-neutral-500'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Approvals ({pendingApprovals.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('alerts')}
                className={`pb-2 px-1 font-medium border-b-2 cursor-pointer flex items-center gap-1 ${
                  tab === 'alerts' ? 'border-amber-700 text-amber-800' : 'border-transparent text-neutral-500'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Alerts ({data.unread_count})</span>
              </button>
            </div>
            {tab === 'alerts' && data.unread_count > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="pb-2 text-[10px] font-medium text-amber-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto p-3 space-y-2.5 bg-neutral-50/40">
            {tab === 'approvals' ? (
              pendingApprovals.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-400">
                  No pending approvals or assignments
                </div>
              ) : (
                pendingApprovals.map((gate) => (
                  <ApprovalGateCard
                    key={gate.id}
                    gate={gate}
                    compact
                    onDecide={handleDecide}
                    onOpenLink={(link) => {
                      setOpen(false);
                      navigate(link);
                    }}
                  />
                ))
              )
            ) : (data.notifications || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-neutral-400">No notifications yet</div>
            ) : (
              data.notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleMarkRead(n)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    n.is_read ? 'bg-white border-neutral-200 opacity-80' : 'bg-amber-50/50 border-amber-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-900">{n.title}</span>
                    <ExternalLink className="w-3 h-3 text-neutral-400 shrink-0 mt-0.5" />
                  </div>
                  <p className="text-[11px] text-neutral-600 mt-0.5">{n.message}</p>
                  <div className="flex items-center justify-between text-[10px] text-neutral-400 mt-1.5">
                    <span>{n.ref_tag || n.event_type}</span>
                    <span>{new Date(n.created_at).toLocaleString()}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
