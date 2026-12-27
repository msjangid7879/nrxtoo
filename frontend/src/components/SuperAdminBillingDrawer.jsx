import React, { useEffect, useState } from 'react';
import {
  X,
  CalendarClock,
  CreditCard,
  Users,
  HardDrive,
  Clock,
  History,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';

export const formatBytesClean = (bytesVal) => {
  const b = Number(bytesVal || 0);
  if (b >= 1024 * 1024 * 1024) {
    return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};

export const ShopValidityUsageStrip = ({ shop, onOpenTrial, onOpenHistory }) => {
  const status = String(shop.plan_status || (shop.is_expired ? 'EXPIRED' : 'TRIAL')).toUpperCase();
  const daysRemaining = Number(shop.days_remaining ?? 0);
  const createdUsers = Number(shop.created_users ?? shop.user_count ?? 0);
  const allowedUsers = Number(shop.allowed_user_limit || 1);
  const usedBytes = Number(shop.storage_used_bytes || 0);
  const quotaGb = Number(shop.storage_quota_gb || 5);
  const pct = Math.min(100, Math.max(0, Number(shop.storage_percent_used || 0)));

  const statusTone =
    status === 'ACTIVE'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'EXPIRED' || status === 'CANCELLED'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';

  const startDateStr = shop.current_period_start
    ? new Date(shop.current_period_start).toLocaleDateString('en-IN')
    : '—';
  const endDateStr = shop.effective_end_at
    ? new Date(shop.effective_end_at).toLocaleDateString('en-IN')
    : shop.trial_ends_at
    ? new Date(shop.trial_ends_at).toLocaleDateString('en-IN')
    : '—';

  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusTone}`}>
            {status}
          </span>
          <span className="font-medium text-neutral-800">
            Plan: <span className="font-mono">{shop.subscription_plan || 'free_trial'}</span> ({shop.billing_cycle || 'monthly'})
          </span>
          <span className="text-neutral-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>
              {daysRemaining > 0 ? `${daysRemaining} days left` : 'Expired'} ({startDateStr} → {endDateStr})
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenTrial(shop)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Manage Trial</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenHistory(shop)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200 hover:bg-neutral-100 text-neutral-700 text-[11px] font-medium cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Payments &amp; Logs ({Number(shop.paid_transactions_count || 0)})</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-2.5 rounded-lg bg-white border border-neutral-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-neutral-600">
            <Users className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Users Count</span>
          </div>
          <span className="font-mono font-semibold text-neutral-900">
            {createdUsers} / {allowedUsers}
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-white border border-neutral-200/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-neutral-600">
              <HardDrive className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>Storage Usage</span>
            </span>
            <span className="font-mono font-semibold text-neutral-900">
              {formatBytesClean(usedBytes)} / {quotaGb} GB
            </span>
          </div>
          <div className="w-full h-1.5 bg-neutral-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-600' : 'bg-amber-700'}`}
              style={{ width: `${pct > 0 ? Math.max(3, pct) : 0}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const SuperAdminBillingDrawer = ({
  shop,
  initialMode = 'trial', // 'trial' | 'history'
  usePlatformToken = true,
  onClose,
  onShopUpdated,
}) => {
  const [mode, setMode] = useState(initialMode);
  const [extendDays, setExtendDays] = useState('14');
  const [exactDate, setExactDate] = useState('');
  const [useExactDate, setUseExactDate] = useState(false);
  const [userLimitOverride, setUserLimitOverride] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [loadingHistory, setLoadingHistory] = useState(false);
  const [payments, setPayments] = useState([]);
  const [trialLogs, setTrialLogs] = useState([]);

  const apiPrefix = usePlatformToken ? '/platform-admin' : '/super-admin';

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!shop) return;
    setExactDate(shop.trial_ends_at ? new Date(shop.trial_ends_at).toISOString().slice(0, 10) : '');
    setUserLimitOverride(shop.allowed_user_limit ? String(shop.allowed_user_limit) : '');
    setReason('');
    setFeedback(null);
    setUseExactDate(false);
    setExtendDays('14');
  }, [shop]);

  const loadHistory = async () => {
    if (!shop) return;
    setLoadingHistory(true);
    try {
      const res = await apiRequest(`${apiPrefix}/shops/${shop.id}/payments`, {}, usePlatformToken);
      if (res.success) {
        setPayments(res.payments || []);
        setTrialLogs(res.trial_logs || []);
      }
    } catch {
      setPayments([]);
      setTrialLogs([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (shop && mode === 'history') {
      loadHistory();
    }
  }, [shop, mode]);

  if (!shop) return null;

  const handleApplyTrial = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        reason: reason || 'Manual trial adjustment by Super Admin',
        allowed_user_limit: userLimitOverride ? Number(userLimitOverride) : null,
      };
      if (useExactDate) {
        if (!exactDate) throw new Error('Select a target trial end date.');
        payload.trial_ends_at = `${exactDate}T23:59:59.000Z`;
      } else {
        payload.extend_days = Number(extendDays || 0);
      }

      const res = await apiRequest(
        `${apiPrefix}/shops/${shop.id}/trial`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
        usePlatformToken
      );

      if (res.success && res.shop) {
        setFeedback({ type: 'success', text: 'Trial & subscription settings updated.' });
        onShopUpdated?.(res.shop);
        if (mode === 'history') await loadHistory();
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update trial.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-neutral-900/40 backdrop-blur-xs">
      <div className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl border-l border-neutral-200 flex flex-col">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">{shop.name}</h3>
            <p className="text-[11px] font-mono text-neutral-500">
              {shop.slug} • Status: {shop.plan_status || 'TRIAL'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-3 pb-2 border-b border-neutral-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('trial')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              mode === 'trial' ? 'bg-amber-700 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Manual Trial &amp; Limits</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('history')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              mode === 'history' ? 'bg-amber-700 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Payment &amp; Trial History</span>
          </button>
        </div>

        <div className="p-6 flex-1 space-y-5 text-xs">
          {feedback && (
            <div
              className={`p-3 rounded-xl border flex items-center gap-2 ${
                feedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {mode === 'trial' ? (
            <form onSubmit={handleApplyTrial} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1">
                <div className="text-[11px] text-neutral-500">Current Trial End Date</div>
                <div className="font-semibold text-neutral-900">
                  {shop.trial_ends_at ? new Date(shop.trial_ends_at).toLocaleString('en-IN') : 'Not set'}
                  {' '}• ({Number(shop.days_remaining ?? 0)} days remaining)
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUseExactDate(false)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    !useExactDate ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white border-neutral-200 text-neutral-700'
                  }`}
                >
                  Extend / Reduce by Days
                </button>
                <button
                  type="button"
                  onClick={() => setUseExactDate(true)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    useExactDate ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white border-neutral-200 text-neutral-700'
                  }`}
                >
                  Set Exact End Date
                </button>
              </div>

              {!useExactDate ? (
                <div className="space-y-2">
                  <label className="block font-medium text-neutral-700">Quick Presets &amp; Days Offset</label>
                  <div className="flex flex-wrap gap-2">
                    {[7, 15, 30, 60].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setExtendDays(String(d))}
                        className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                          Number(extendDays) === d
                            ? 'bg-amber-50 border-amber-600 text-amber-900'
                            : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        +{d} Days
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min="-365"
                    max="3650"
                    value={extendDays}
                    onChange={(e) => setExtendDays(e.target.value)}
                    placeholder="e.g. 14 or -7"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Exact Trial End Date</label>
                  <input
                    type="date"
                    value={exactDate}
                    onChange={(e) => setExactDate(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Allowed Staff Users Limit Override (optional)
                </label>
                <input
                  type="number"
                  min="1"
                  value={userLimitOverride}
                  onChange={(e) => setUserLimitOverride(e.target.value)}
                  placeholder="Leave blank to use tier default"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Audit Reason / Remarks</label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. VIP onboarding extension requested by owner"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Applying Override...' : 'Save Trial & Limit Override'}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              {loadingHistory ? (
                <div className="py-10 text-center text-neutral-400">Loading payment &amp; trial records...</div>
              ) : (
                <>
                  <div className="space-y-2">
                    <h4 className="font-semibold text-neutral-900">Razorpay Payment Ledger</h4>
                    {payments.length === 0 ? (
                      <div className="p-4 rounded-xl border border-neutral-200 text-center text-neutral-400">
                        No record
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {payments.map((p) => (
                          <div key={p.id} className="p-3 rounded-xl border border-neutral-200 bg-neutral-50 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-neutral-900">
                                ₹{Number(p.amount_inr || 0).toLocaleString('en-IN')} • {p.plan_code || 'custom'} ({p.billing_cycle})
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  p.status === 'CAPTURED'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-neutral-200 text-neutral-700'
                                }`}
                              >
                                {p.status}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-neutral-500">
                              Order: {p.razorpay_order_id || '—'} • Payment: {p.razorpay_payment_id || '—'}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {new Date(p.paid_at || p.created_at).toLocaleString('en-IN')} • Flow: {p.flow_type}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-semibold text-neutral-900">Manual Trial Extension Audit Logs</h4>
                    {trialLogs.length === 0 ? (
                      <div className="p-4 rounded-xl border border-neutral-200 text-center text-neutral-400">
                        No record
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {trialLogs.map((log) => (
                          <div key={log.id} className="p-3 rounded-xl border border-neutral-200 bg-white space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-neutral-900">
                                {log.extended_days >= 0 ? `+${log.extended_days}` : log.extended_days} days
                              </span>
                              <span className="text-[11px] text-neutral-400">
                                {new Date(log.created_at).toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-600">
                              {log.previous_trial_ends_at
                                ? new Date(log.previous_trial_ends_at).toLocaleDateString('en-IN')
                                : '—'}{' '}
                              →{' '}
                              {log.new_trial_ends_at
                                ? new Date(log.new_trial_ends_at).toLocaleDateString('en-IN')
                                : '—'}
                            </div>
                            {log.reason && <p className="text-[11px] text-neutral-500">{log.reason}</p>}
                            <p className="text-[10px] font-mono text-neutral-400">By: {log.adjusted_by || 'admin'}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
