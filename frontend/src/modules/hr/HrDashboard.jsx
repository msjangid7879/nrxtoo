import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  Calendar,
  Check,
  Clock,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export class HrErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3 max-w-lg mx-auto my-8">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-neutral-900">HR View Interrupted</h3>
          <p className="text-xs text-neutral-500">
            {this.state.error?.message || 'An unexpected rendering issue occurred.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
            >
              Retry HR Dashboard
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const FILTER_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'leave', label: 'Leaves' },
  { id: 'gatepass', label: 'Gate Passes' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'payroll', label: 'Payroll' },
];

const MiniDonutChart = ({ title, totalLabel, segments, emptyText = 'No record' }) => {
  const safeSegments = (segments || []).filter((s) => Number(s.value || 0) > 0);
  const total = safeSegments.reduce((sum, s) => sum + Number(s.value || 0), 0);
  const radius = 26;
  const circumference = 2 * Math.PI * radius;

  if (total === 0) {
    return (
      <div className="bg-neutral-50/70 border border-neutral-100 rounded-xl p-3 flex flex-col justify-between">
        <p className="text-[11px] font-semibold text-neutral-700">{title}</p>
        <div className="py-5 text-center text-xs text-neutral-400">{emptyText}</div>
      </div>
    );
  }

  let cumulativeOffset = 0;
  return (
    <div className="bg-neutral-50/70 border border-neutral-100 rounded-xl p-3 flex flex-col justify-between gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-neutral-700">{title}</p>
        <span className="text-[10px] font-mono text-neutral-500">{total} {totalLabel}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative w-16 h-16 shrink-0">
          <svg viewBox="0 0 68 68" className="w-16 h-16 -rotate-90">
            <circle cx="34" cy="34" r={radius} fill="none" stroke="#e5e5e5" strokeWidth="8" />
            {safeSegments.map((seg) => {
              const fraction = Number(seg.value) / total;
              const strokeLen = fraction * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += strokeLen;
              return (
                <circle
                  key={seg.label}
                  cx="34"
                  cy="34"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="8"
                  strokeDasharray={`${strokeLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-xs font-bold text-neutral-900">{total}</span>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-1 text-[11px]">
          {(segments || []).map((seg) => (
            <div key={seg.label} className="flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-neutral-600 truncate">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                <span className="truncate">{seg.label}</span>
              </span>
              <span className="font-mono font-semibold text-neutral-800">{Number(seg.value || 0)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const HrDashboard = ({
  currency = '₹',
  onOpenTab,
  onOverviewSynced = null,
}) => {
  const { isAdmin: isPermAdmin, canTab } = useModulePermissions('hr');

  const canReadAttendance = isPermAdmin || canTab('attendance', 'read');
  const canUpdateAttendance = isPermAdmin || canTab('attendance', 'update');
  const canReadLeave = isPermAdmin || canTab('leave', 'read');
  const canApproveLeave = isPermAdmin || canTab('leave', 'update');
  const canReadGatepass = isPermAdmin || canTab('gatepass', 'read');
  const canApproveGatepass = isPermAdmin || canTab('gatepass', 'update');
  const canReadSalary = isPermAdmin || canTab('salary', 'read');
  const canUpdateSalary = isPermAdmin || canTab('salary', 'update');
  const canReadDirectory = isPermAdmin || canTab('directory', 'read');

  const todayStr = new Date().toISOString().slice(0, 10);
  const currentMonthStr = todayStr.slice(0, 7);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dailyRows, setDailyRows] = useState([]);
  const [shiftConfig, setShiftConfig] = useState({ shift_start: '10:00', shift_end: '20:00', grace_minutes: 15 });
  const [leaves, setLeaves] = useState([]);
  const [gatepasses, setGatepasses] = useState([]);
  const [payrollRows, setPayrollRows] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const [search, setSearch] = useState('');
  const [filterChip, setFilterChip] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [hrRemark, setHrRemark] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState('');

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const promises = [];

      if (canReadAttendance) {
        promises.push(
          apiRequest(`/shops/current/hr-daily-attendance?date=${encodeURIComponent(todayStr)}`)
            .then((res) => {
              if (res.success) {
                setDailyRows(res.rows || []);
                if (res.shift_config) setShiftConfig(res.shift_config);
              }
            })
            .catch(() => setDailyRows([]))
        );
      }

      if (canReadLeave || canReadGatepass) {
        promises.push(
          apiRequest('/shops/current/family-hr-overview')
            .then((res) => {
              if (res.success) {
                setLeaves(res.leaves || []);
                setGatepasses(res.gatepasses || []);
                if (onOverviewSynced) onOverviewSynced(res);
              }
            })
            .catch(() => {
              setLeaves([]);
              setGatepasses([]);
            })
        );
      }

      if (canReadSalary) {
        promises.push(
          apiRequest(`/shops/current/hr-payroll?period=${encodeURIComponent(currentMonthStr)}`)
            .then((res) => {
              if (res.success) setPayrollRows(res.payroll || []);
            })
            .catch(() => setPayrollRows([]))
        );
      }

      if (canReadAttendance || canReadSalary || canReadDirectory) {
        promises.push(
          apiRequest(
            `/shops/current/hr-analytics?period=${encodeURIComponent(currentMonthStr)}&date=${encodeURIComponent(todayStr)}`
          )
            .then((res) => {
              if (res.success) setAnalytics(res.analytics || null);
            })
            .catch(() => setAnalytics(null))
        );
      }

      await Promise.all(promises);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAll(false);
  }, [canReadAttendance, canReadLeave, canReadGatepass, canReadSalary, canReadDirectory]);

  // Top Strip KPIs (calculated strictly from live shop records)
  const kpis = useMemo(() => {
    const presentToday = dailyRows.filter((r) => r.status === 'Present').length;
    const lateOrMissing = dailyRows.filter(
      (r) => r.late_minutes > 0 || !r.is_marked || r.status === 'Absent'
    ).length;
    const pendingLeaves = leaves.filter((l) => l.status === 'Pending').length;
    const draftPayrollRows = payrollRows.filter((p) => (p.status || 'draft') === 'draft');
    const draftPayrollTotal = draftPayrollRows.reduce((s, r) => s + Number(r.net_payable || 0), 0);

    return {
      presentToday,
      lateOrMissing,
      pendingLeaves,
      draftPayrollCount: draftPayrollRows.length,
      draftPayrollTotal,
    };
  }, [dailyRows, leaves, payrollRows]);

  // Unified Chats-Style Queue Threads
  const allThreads = useMemo(() => {
    const threads = [];

    if (canReadLeave) {
      leaves.forEach((lv) => {
        const isPending = lv.status === 'Pending';
        threads.push({
          id: `leave-${lv.id}`,
          kind: 'leave',
          priority: isPending ? 1 : 4,
          title: lv.full_name || 'Employee',
          subtitle: `${lv.leave_type} • ${new Date(lv.from_date).toLocaleDateString('en-IN')} – ${new Date(lv.to_date).toLocaleDateString('en-IN')}`,
          badge: lv.status,
          badgeTone: isPending ? 'amber' : lv.status === 'Approved' ? 'emerald' : 'rose',
          meta: lv.mobile_number || '',
          timestamp: lv.created_at ? new Date(lv.created_at).getTime() : 0,
          raw: lv,
        });
      });
    }

    if (canReadGatepass) {
      gatepasses.forEach((gp) => {
        const isPending = gp.status === 'Pending';
        threads.push({
          id: `gatepass-${gp.id}`,
          kind: 'gatepass',
          priority: isPending ? 1 : 4,
          title: gp.full_name || 'Employee',
          subtitle: `Gate Pass: ${gp.purpose} (${gp.out_time} → ${gp.expected_return_time})`,
          badge: gp.status,
          badgeTone: isPending ? 'amber' : gp.status === 'Approved' ? 'emerald' : 'rose',
          meta: gp.mobile_number || '',
          timestamp: gp.created_at ? new Date(gp.created_at).getTime() : 0,
          raw: gp,
        });
      });
    }

    if (canReadAttendance) {
      dailyRows.forEach((att) => {
        const isLateOrUnmarked = att.late_minutes > 0 || !att.is_marked || att.status === 'Absent';
        const statusLabel = !att.is_marked
          ? 'Unmarked'
          : att.late_minutes > 0
          ? `Late +${att.late_minutes}m`
          : att.status;
        threads.push({
          id: `att-${att.staff_key}`,
          kind: 'attendance',
          priority: isLateOrUnmarked ? 2 : 5,
          title: att.full_name,
          subtitle: `Today (${todayStr}) • ${att.check_in_time || '--:--'} to ${att.check_out_time || '--:--'}${att.overtime_hours > 0 ? ` • +${att.overtime_hours}h OT` : ''}`,
          badge: statusLabel,
          badgeTone: !att.is_marked || att.status === 'Absent'
            ? 'rose'
            : att.late_minutes > 0 || att.status === 'Half-Day'
            ? 'amber'
            : 'emerald',
          meta: att.mobile_number || att.designation || '',
          timestamp: 0,
          raw: att,
        });
      });
    }

    if (canReadSalary) {
      payrollRows.forEach((pay) => {
        const st = String(pay.status || 'draft').toLowerCase();
        threads.push({
          id: `pay-${pay.employee_key}`,
          kind: 'payroll',
          priority: st === 'draft' ? 3 : 6,
          title: pay.employee_name,
          subtitle: `${pay.period} Payroll • Paid ${pay.paid_days || 0}/${pay.basis_days || 30}d • Net ${currency}${Number(pay.net_payable || 0).toLocaleString('en-IN')}`,
          badge: st.toUpperCase(),
          badgeTone: st === 'paid' ? 'emerald' : st === 'approved' ? 'blue' : 'amber',
          meta: pay.designation || '',
          timestamp: 0,
          raw: pay,
        });
      });
    }

    return threads.sort((a, b) => a.priority - b.priority || b.timestamp - a.timestamp);
  }, [canReadLeave, canReadGatepass, canReadAttendance, canReadSalary, leaves, gatepasses, dailyRows, payrollRows, todayStr, currency]);

  const visibleFilterChips = useMemo(() => {
    return FILTER_CHIPS.filter((c) => {
      if (c.id === 'all') return true;
      if (c.id === 'leave') return canReadLeave;
      if (c.id === 'gatepass') return canReadGatepass;
      if (c.id === 'attendance') return canReadAttendance;
      if (c.id === 'payroll') return canReadSalary;
      return false;
    });
  }, [canReadLeave, canReadGatepass, canReadAttendance, canReadSalary]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allThreads.filter((t) => {
      if (filterChip !== 'all' && t.kind !== filterChip) return false;
      if (q) {
        return (
          t.title.toLowerCase().includes(q) ||
          t.subtitle.toLowerCase().includes(q) ||
          String(t.meta || '').toLowerCase().includes(q) ||
          String(t.badge || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allThreads, filterChip, search]);

  const selectedThread = useMemo(() => {
    if (!filteredThreads.length) return null;
    return filteredThreads.find((t) => t.id === selectedId) || filteredThreads[0];
  }, [filteredThreads, selectedId]);

  useEffect(() => {
    setHrRemark('');
  }, [selectedThread?.id]);

  // Inline Actions
  const handleLeaveDecision = async (lvId, nextStatus) => {
    setActionBusy(true);
    setActionMsg('');
    try {
      const res = await apiRequest(`/shops/current/family-leaves/${lvId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus, hr_remarks: hrRemark }),
      });
      if (res.success) {
        setActionMsg(`Leave ${nextStatus.toLowerCase()}.`);
        await loadAll(true);
      }
    } catch (err) {
      setActionMsg(err.message || 'Failed to update leave.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleGatepassDecision = async (gpId, nextStatus) => {
    setActionBusy(true);
    setActionMsg('');
    try {
      const res = await apiRequest(`/shops/current/family-gatepasses/${gpId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus, hr_remarks: hrRemark }),
      });
      if (res.success) {
        setActionMsg(`Gate pass ${nextStatus.toLowerCase()}.`);
        await loadAll(true);
      }
    } catch (err) {
      setActionMsg(err.message || 'Failed to update gate pass.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkPresent = async (attRow) => {
    setActionBusy(true);
    setActionMsg('');
    try {
      const res = await apiRequest('/shops/current/hr-daily-attendance', {
        method: 'PUT',
        body: JSON.stringify({
          staff_key: attRow.staff_key,
          att_date: todayStr,
          check_in_time: attRow.check_in_time || shiftConfig.shift_start || '10:00',
          check_out_time: attRow.check_out_time || shiftConfig.shift_end || '20:00',
          status: 'Present',
          remarks: 'Marked Present from HR Dashboard',
        }),
      });
      if (res.success) {
        setActionMsg(`${attRow.full_name} marked Present.`);
        await loadAll(true);
      }
    } catch (err) {
      setActionMsg(err.message || 'Failed to mark present.');
    } finally {
      setActionBusy(false);
    }
  };

  const handlePayrollTransition = async (payRow, nextStatus) => {
    setActionBusy(true);
    setActionMsg('');
    try {
      const res = await apiRequest(`/shops/current/hr-payroll/${payRow.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.success) {
        setActionMsg(`Payroll for ${payRow.employee_name} marked ${nextStatus}.`);
        await loadAll(true);
      }
    } catch (err) {
      setActionMsg(err.message || 'Failed to update payroll status.');
    } finally {
      setActionBusy(false);
    }
  };

  const badgeToneClass = (tone) => {
    if (tone === 'emerald') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (tone === 'rose') return 'bg-rose-50 text-rose-700 border-rose-200';
    if (tone === 'blue') return 'bg-blue-50 text-blue-700 border-blue-200';
    return 'bg-amber-50 text-amber-800 border-amber-200';
  };

  return (
    <div className="space-y-4">
      {/* Top Compact Strip: 4 KPI Pills + Quick Links */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1">
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 block">
              Present Today
            </span>
            <span className="text-lg font-bold font-mono text-emerald-950">
              {canReadAttendance ? kpis.presentToday : '—'}
            </span>
          </div>

          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50/60 border border-rose-200/80">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-800 block">
              Late / Missing
            </span>
            <span className="text-lg font-bold font-mono text-rose-950">
              {canReadAttendance ? kpis.lateOrMissing : '—'}
            </span>
          </div>

          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 block">
              Pending Leaves
            </span>
            <span className="text-lg font-bold font-mono text-amber-950">
              {canReadLeave ? kpis.pendingLeaves : '—'}
            </span>
          </div>

          <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/60 border border-blue-200/80">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-800 block">
              Payroll Draft ({currentMonthStr})
            </span>
            <span className="text-lg font-bold font-mono text-blue-950">
              {canReadSalary ? `${kpis.draftPayrollCount} (${currency}${kpis.draftPayrollTotal.toLocaleString('en-IN')})` : '—'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {canReadAttendance && (
            <>
              <button
                type="button"
                onClick={() => onOpenTab('attendance', 'daily')}
                className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                Attendance
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('attendance', 'register')}
                className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                Monthly Muster Roll
              </button>
            </>
          )}
          {canReadSalary && (
            <button
              type="button"
              onClick={() => onOpenTab('salary')}
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
            >
              Payroll Summary
            </button>
          )}
          {canReadDirectory && (
            <button
              type="button"
              onClick={() => onOpenTab('directory')}
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
            >
              Staff Directory
            </button>
          )}
          <button
            type="button"
            onClick={() => loadAll(true)}
            title="Refresh HR queues"
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-500 hover:text-neutral-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Executive HR Analytics Strip (Business-Safe Metrics Only, Shop-Scoped) */}
      {(canReadAttendance || canReadSalary || canReadDirectory) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* 1. Department Headcount & CTC Bar */}
          <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-100">
              <div>
                <h3 className="text-xs font-semibold text-neutral-900">Department Headcount &amp; CTC</h3>
                <p className="text-[11px] text-neutral-400">Active showroom staff &amp; monthly CTC per team</p>
              </div>
              {canReadDirectory && (
                <button
                  type="button"
                  onClick={() => onOpenTab('directory')}
                  className="text-[11px] font-medium text-amber-700 hover:text-amber-800 inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Directory</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>

            {loading && !analytics ? (
              <div className="py-8 text-center text-xs text-neutral-400">Loading department metrics...</div>
            ) : !analytics?.department_breakdown || analytics.department_breakdown.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-400">No record</div>
            ) : (
              <div className="pt-3 space-y-2.5">
                {(() => {
                  const rows = analytics.department_breakdown;
                  const maxHeadcount = Math.max(...rows.map((r) => Number(r.headcount || 0)), 1);
                  const maxCtc = Math.max(...rows.map((r) => Number(r.monthly_ctc || 0)), 1);
                  return rows.map((dept) => {
                    const barPct =
                      canReadSalary && Number(dept.monthly_ctc || 0) > 0
                        ? Math.round((Number(dept.monthly_ctc) / maxCtc) * 100)
                        : Math.round((Number(dept.headcount || 0) / maxHeadcount) * 100);
                    return (
                      <div key={dept.department} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium text-neutral-800 truncate">{dept.department}</span>
                            <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px] font-mono">
                              {dept.headcount} staff
                            </span>
                          </div>
                          {canReadSalary ? (
                            <div className="text-right text-[11px] font-mono text-neutral-700 shrink-0">
                              <span className="font-semibold text-neutral-900">
                                {currency}{Number(dept.monthly_ctc || 0).toLocaleString('en-IN')}
                              </span>
                              <span className="text-neutral-400">
                                {' '}· avg {currency}{Number(dept.avg_salary || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-neutral-400 shrink-0">Salary restricted</span>
                          )}
                        </div>
                        <div className="h-1.5 w-full bg-neutral-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-700 rounded-full transition-all"
                            style={{ width: `${Math.max(barPct, dept.headcount > 0 ? 6 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>

          {/* 2. Attendance & Workforce Mix */}
          <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
            <div className="pb-2.5 border-b border-neutral-100">
              <h3 className="text-xs font-semibold text-neutral-900">Attendance &amp; Workforce Mix</h3>
              <p className="text-[11px] text-neutral-400">Today&apos;s attendance &amp; active roster health</p>
            </div>
            <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
              {canReadAttendance ? (
                <MiniDonutChart
                  title="Attendance Today"
                  totalLabel="staff"
                  segments={[
                    { label: 'Present', value: analytics?.attendance_mix?.present || 0, color: '#059669' },
                    { label: 'Late', value: analytics?.attendance_mix?.late || 0, color: '#d97706' },
                    { label: 'Leave', value: analytics?.attendance_mix?.leave || 0, color: '#2563eb' },
                    { label: 'Absent', value: analytics?.attendance_mix?.absent || 0, color: '#e11d48' },
                  ]}
                />
              ) : (
                <div className="bg-neutral-50/70 border border-neutral-100 rounded-xl p-3 flex items-center justify-center text-xs text-neutral-400">
                  Attendance restricted
                </div>
              )}

              <MiniDonutChart
                title="Workforce Status"
                totalLabel="total"
                segments={[
                  { label: 'Active', value: analytics?.workforce_mix?.active || 0, color: '#0d9488' },
                  { label: 'Left / Inactive', value: analytics?.workforce_mix?.inactive || 0, color: '#737373' },
                ]}
              />
            </div>
          </div>

          {/* 3. Payroll Readiness Card */}
          <div className="lg:col-span-3 bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-100">
              <div>
                <h3 className="text-xs font-semibold text-neutral-900">Payroll Readiness</h3>
                <p className="text-[11px] text-neutral-400">{currentMonthStr} cycle</p>
              </div>
              {canReadSalary && (
                <button
                  type="button"
                  onClick={() => onOpenTab('salary')}
                  className="text-[11px] font-medium text-amber-700 hover:text-amber-800 inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Payroll</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>

            {!canReadSalary ? (
              <div className="py-8 text-center text-xs text-neutral-400">Salary summary restricted</div>
            ) : loading && !analytics ? (
              <div className="py-8 text-center text-xs text-neutral-400">Loading payroll readiness...</div>
            ) : !analytics?.payroll_readiness || analytics.payroll_readiness.roster_count === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-400">No record</div>
            ) : (
              (() => {
                const pr = analytics.payroll_readiness;
                const totalPf = Number(pr.total_pf_employee || 0) + Number(pr.total_pf_employer || 0);
                const totalEsi = Number(pr.total_esi_employee || 0) + Number(pr.total_esi_employer || 0);
                return (
                  <div className="pt-3 space-y-2.5 text-xs">
                    <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-2.5">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-amber-800">Total Monthly CTC</p>
                      <p className="text-lg font-bold font-mono text-neutral-900 mt-0.5">
                        {currency}{Number(pr.total_monthly_ctc || 0).toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        Salary setup: {pr.configured_structures_count}/{pr.roster_count} staff
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <div className="bg-neutral-50 rounded-lg p-2">
                        <span className="text-neutral-400 block text-[10px]">PF Total</span>
                        <span className="font-mono font-semibold text-neutral-800">
                          {currency}{totalPf.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="bg-neutral-50 rounded-lg p-2">
                        <span className="text-neutral-400 block text-[10px]">ESI Total</span>
                        <span className="font-mono font-semibold text-neutral-800">
                          {currency}{totalEsi.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="bg-neutral-50 rounded-lg p-2">
                        <span className="text-neutral-400 block text-[10px]">PT</span>
                        <span className="font-mono font-semibold text-neutral-800">
                          {currency}{Number(pr.total_pt || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1 text-[10px] font-medium pt-0.5">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Draft: {pr.draft_count}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        Approved: {pr.approved_count}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Paid: {pr.paid_count}
                      </span>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Chats-Style Split-Pane Queue + Detail Action Console */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* Left Queue Pane */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-neutral-200 flex flex-col">
          <div className="p-3.5 border-b border-neutral-100 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search requests, staff, payroll..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
              />
            </div>

            <div className="flex flex-wrap gap-1 text-[11px]">
              {visibleFilterChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterChip(chip.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    filterChip === chip.id
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'text-neutral-500 hover:bg-neutral-50'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 max-h-[520px]">
            {loading ? (
              <div className="p-8 text-center text-xs text-neutral-400">Loading HR queue...</div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-10 text-center text-xs text-neutral-400">No record</div>
            ) : (
              filteredThreads.map((t) => {
                const isSelected = selectedThread?.id === t.id;
                const Icon =
                  t.kind === 'leave'
                    ? Calendar
                    : t.kind === 'gatepass'
                    ? BadgeCheck
                    : t.kind === 'payroll'
                    ? Wallet
                    : UserCheck;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(t.id);
                      setActionMsg('');
                    }}
                    className={`w-full p-3.5 text-left hover:bg-neutral-50 transition-colors cursor-pointer ${
                      isSelected ? 'bg-amber-50/50' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-neutral-900 truncate flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" />
                        <span className="truncate">{t.title}</span>
                      </span>
                      <span className={`px-2 py-0.5 text-[10px] font-medium rounded-full border flex-shrink-0 ${badgeToneClass(t.badgeTone)}`}>
                        {t.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-600 truncate mt-1">{t.subtitle}</p>
                    {t.meta && (
                      <p className="text-[10px] text-neutral-400 font-mono truncate mt-0.5">{t.meta}</p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail & Action Pane */}
        <div className="lg:col-span-8 flex flex-col">
          {!selectedThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-xs text-neutral-400 space-y-2">
              <Users className="w-8 h-8 text-neutral-300" />
              <div className="font-medium text-neutral-600">No record</div>
              <p className="max-w-xs text-[11px] text-neutral-400">
                Select an attendance item, leave request, gate pass, or payroll record from the left queue to review or act.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between p-5 sm:p-6 space-y-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-semibold text-neutral-900">{selectedThread.title}</h2>
                      <span className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${badgeToneClass(selectedThread.badgeTone)}`}>
                        {selectedThread.badge}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {selectedThread.kind.toUpperCase()} • {selectedThread.meta || 'Shop Roster'}
                    </p>
                    <AuditBadge variant="inline" record={selectedThread.raw} className="mt-1" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (selectedThread.kind === 'leave') onOpenTab('leave');
                      else if (selectedThread.kind === 'gatepass') onOpenTab('gatepass');
                      else if (selectedThread.kind === 'payroll') onOpenTab('salary');
                      else onOpenTab('attendance', 'daily');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Open Full Tab</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {actionMsg && (
                  <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between">
                    <span>{actionMsg}</span>
                    <button type="button" onClick={() => setActionMsg('')} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                  </div>
                )}

                {/* Detail Card Body by Thread Kind */}
                {selectedThread.kind === 'leave' && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Leave Type &amp; Dates</span>
                        <div className="font-semibold text-neutral-900 mt-1">{selectedThread.raw.leave_type}</div>
                        <div className="text-neutral-600 mt-0.5">
                          {new Date(selectedThread.raw.from_date).toLocaleDateString('en-IN')} &rarr; {new Date(selectedThread.raw.to_date).toLocaleDateString('en-IN')}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Employee Contact</span>
                        <div className="font-mono font-semibold text-neutral-900 mt-1">{selectedThread.raw.mobile_number || '—'}</div>
                        <div className="text-neutral-500 mt-0.5">{selectedThread.raw.designation || 'Staff'}</div>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                      <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Reason</span>
                      <p className="text-neutral-700 mt-1">{selectedThread.raw.reason || 'No reason provided.'}</p>
                      {selectedThread.raw.hr_remarks && (
                        <p className="text-amber-800 mt-2 text-[11px]">HR Note: {selectedThread.raw.hr_remarks}</p>
                      )}
                    </div>
                    {selectedThread.raw.status === 'Pending' && canApproveLeave && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <input
                          type="text"
                          value={hrRemark}
                          onChange={(e) => setHrRemark(e.target.value)}
                          placeholder="Optional HR approval/rejection remark..."
                          className="flex-1 min-w-[200px] px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                        />
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleLeaveDecision(selectedThread.raw.id, 'Approved')}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleLeaveDecision(selectedThread.raw.id, 'Rejected')}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selectedThread.kind === 'gatepass' && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Purpose</span>
                        <div className="font-semibold text-neutral-900 mt-1">{selectedThread.raw.purpose}</div>
                        <div className="text-neutral-600 mt-0.5 font-mono">
                          Out: {selectedThread.raw.out_time} &rarr; Return: {selectedThread.raw.expected_return_time}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Employee Contact</span>
                        <div className="font-mono font-semibold text-neutral-900 mt-1">{selectedThread.raw.mobile_number || '—'}</div>
                        <div className="text-neutral-500 mt-0.5">{selectedThread.raw.designation || 'Staff'}</div>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                      <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Notes / Reason</span>
                      <p className="text-neutral-700 mt-1">{selectedThread.raw.reason || 'No notes provided.'}</p>
                    </div>
                    {selectedThread.raw.status === 'Pending' && canApproveGatepass && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <input
                          type="text"
                          value={hrRemark}
                          onChange={(e) => setHrRemark(e.target.value)}
                          placeholder="Optional HR note..."
                          className="flex-1 min-w-[200px] px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                        />
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleGatepassDecision(selectedThread.raw.id, 'Approved')}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleGatepassDecision(selectedThread.raw.id, 'Rejected')}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selectedThread.kind === 'attendance' && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Shift Timing</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          {selectedThread.raw.shift?.shift_start || shiftConfig.shift_start}–{selectedThread.raw.shift?.shift_end || shiftConfig.shift_end}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Punch In / Out</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          {selectedThread.raw.check_in_time || '--:--'} / {selectedThread.raw.check_out_time || '--:--'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Late / Early Exit</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          +{selectedThread.raw.late_minutes || 0}m / -{selectedThread.raw.early_exit_minutes || 0}m
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Work / OT Hrs</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          {Number(selectedThread.raw.working_hours || 0).toFixed(1)}h / +{Number(selectedThread.raw.overtime_hours || 0).toFixed(1)}h
                        </span>
                      </div>
                    </div>

                    {canUpdateAttendance && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleMarkPresent(selectedThread.raw)}
                          className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark Present</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenTab('attendance', 'register')}
                          className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                        >
                          View in Muster Roll
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selectedThread.kind === 'payroll' && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Paid / LOP Days</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          {selectedThread.raw.paid_days}/{selectedThread.raw.basis_days} (LOP {selectedThread.raw.lop_days}d)
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">Earned Gross + OT</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          {currency}{(Number(selectedThread.raw.earned_gross || 0) + Number(selectedThread.raw.overtime_pay || 0)).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                        <span className="text-[10px] uppercase text-neutral-400 font-semibold block">PF / ESI / PT</span>
                        <span className="font-mono font-semibold text-neutral-900 mt-1 block">
                          {currency}{selectedThread.raw.pf_employee || 0} / {currency}{selectedThread.raw.esi_employee || 0} / {currency}{selectedThread.raw.professional_tax || 0}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                        <span className="text-[10px] uppercase text-amber-800 font-semibold block">Net Payable</span>
                        <span className="font-mono font-bold text-amber-950 mt-1 block">
                          {currency}{Number(selectedThread.raw.net_payable || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    {canUpdateSalary && selectedThread.raw.id && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {selectedThread.raw.status === 'draft' && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handlePayrollTransition(selectedThread.raw, 'approved')}
                            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve Payroll
                          </button>
                        )}
                        {selectedThread.raw.status === 'approved' && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handlePayrollTransition(selectedThread.raw, 'paid')}
                            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" /> Mark Paid
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-neutral-100 flex items-center justify-between text-[11px] text-neutral-400">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Live shop-scoped HR activity queue
                </span>
                <span>Strict tenant &amp; RBAC enforced</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
