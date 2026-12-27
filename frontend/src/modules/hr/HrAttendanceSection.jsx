import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';

export const ATTENDANCE_STATUSES = [
  'Present',
  'Absent',
  'Half-Day',
  'Paid Leave',
  'Unpaid Leave (LOP)',
  'Weekly Off',
  'Holiday',
];

export const STATUS_PILL_STYLES = {
  Present: { code: 'P', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  Absent: { code: 'A', bg: 'bg-rose-50 text-rose-700 border-rose-200' },
  'Half-Day': { code: 'H', bg: 'bg-amber-50 text-amber-800 border-amber-200' },
  'Paid Leave': { code: 'L', bg: 'bg-blue-50 text-blue-700 border-blue-200' },
  'Unpaid Leave (LOP)': { code: 'LOP', bg: 'bg-red-100 text-red-800 border-red-300' },
  'Weekly Off': { code: 'WO', bg: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
  Holiday: { code: 'HD', bg: 'bg-violet-50 text-violet-700 border-violet-200' },
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const HrAttendanceSection = ({
  canUpdate = false,
  canViewSalary = false,
  initialViewMode = 'daily',
  onJumpToPayroll = null,
}) => {
  const [viewMode, setViewMode] = useState(initialViewMode || 'daily'); // 'daily' | 'register'

  useEffect(() => {
    if (initialViewMode === 'daily' || initialViewMode === 'register') {
      setViewMode(initialViewMode);
    }
  }, [initialViewMode]);
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dailyRows, setDailyRows] = useState([]);
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Shift & Grace modal
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftConfig, setShiftConfig] = useState({
    shift_start: '10:00',
    shift_end: '20:00',
    grace_minutes: 15,
    half_day_hours: 4.5,
    weekly_off_day: 0,
  });
  const [savingShift, setSavingShift] = useState(false);

  // Monthly Muster Roll state
  const [musterMonth, setMusterMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [musterSearch, setMusterSearch] = useState('');
  const [musterStatus, setMusterStatus] = useState('ALL');
  const [musterSummary, setMusterSummary] = useState([]);
  const [loadingMuster, setLoadingMuster] = useState(false);

  const loadDaily = async (targetDate = attDate) => {
    setLoadingDaily(true);
    try {
      const qs = new URLSearchParams({ date: targetDate });
      const res = await apiRequest(`/shops/current/hr-daily-attendance?${qs.toString()}`);
      if (res.success) {
        setDailyRows(res.rows || []);
        if (res.shift_config) setShiftConfig(res.shift_config);
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to load daily attendance.');
    } finally {
      setLoadingDaily(false);
    }
  };

  const loadMusterRoll = async (month = musterMonth, status = musterStatus) => {
    setLoadingMuster(true);
    try {
      const qs = new URLSearchParams({ month });
      if (status && status !== 'ALL') qs.set('status', status);
      const res = await apiRequest(`/shops/current/family-attendance-register?${qs.toString()}`);
      if (res.success) {
        setMusterSummary(res.summary || []);
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to load monthly muster roll.');
    } finally {
      setLoadingMuster(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'daily') loadDaily(attDate);
  }, [viewMode, attDate]);

  useEffect(() => {
    if (viewMode === 'register') loadMusterRoll(musterMonth, musterStatus);
  }, [viewMode, musterMonth, musterStatus]);

  const filteredDailyRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dailyRows.filter((r) => {
      if (statusFilter === 'UNMARKED' && r.is_marked) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'UNMARKED' && r.status !== statusFilter) return false;
      if (q) {
        return (
          r.full_name.toLowerCase().includes(q) ||
          String(r.mobile_number || '').toLowerCase().includes(q) ||
          String(r.designation || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [dailyRows, search, statusFilter]);

  const filteredMuster = useMemo(() => {
    const q = musterSearch.trim().toLowerCase();
    if (!q) return musterSummary;
    return musterSummary.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        String(s.mobile_number || '').toLowerCase().includes(q)
    );
  }, [musterSummary, musterSearch]);

  const daysList = useMemo(() => {
    const match = String(musterMonth || '').match(/^(\d{4})-(\d{2})$/);
    const year = match ? Number(match[1]) : new Date().getFullYear();
    const month = match ? Number(match[2]) : new Date().getMonth() + 1;
    const totalDays = new Date(year, month, 0).getDate();
    return Array.from({ length: totalDays }, (_, i) => {
      const dayNum = i + 1;
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      return { dayNum, iso };
    });
  }, [musterMonth]);

  const saveDailyRow = async (row, patch = {}) => {
    if (!canUpdate) return;
    const payload = {
      staff_key: row.staff_key,
      att_date: attDate,
      check_in_time: patch.check_in_time !== undefined ? patch.check_in_time : row.check_in_time,
      check_out_time: patch.check_out_time !== undefined ? patch.check_out_time : row.check_out_time,
      status: patch.status !== undefined ? patch.status : row.status || 'Present',
      remarks: patch.remarks !== undefined ? patch.remarks : row.remarks || '',
    };
    setSavingKey(row.staff_key);
    try {
      const res = await apiRequest('/shops/current/hr-daily-attendance', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res.success && res.entry) {
        setDailyRows((prev) =>
          prev.map((r) =>
            r.staff_key === row.staff_key
              ? {
                  ...r,
                  check_in_time: res.entry.check_in_time || '',
                  check_out_time: res.entry.check_out_time || '',
                  status: res.entry.status,
                  late_minutes: Number(res.entry.late_minutes || 0),
                  early_exit_minutes: Number(res.entry.early_exit_minutes || 0),
                  working_hours: Number(res.entry.working_hours || 0),
                  overtime_hours: Number(res.entry.overtime_hours || 0),
                  is_marked: true,
                }
              : r
          )
        );
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to save attendance.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleMarkAllPresent = async () => {
    if (!canUpdate) return;
    setBulkBusy(true);
    setFeedback('');
    try {
      const res = await apiRequest('/shops/current/hr-attendance/mark-all-present', {
        method: 'POST',
        body: JSON.stringify({ date: attDate }),
      });
      if (res.success) {
        setFeedback(`Marked ${res.count} employee(s) Present on ${attDate}.`);
        await loadDaily(attDate);
      }
    } catch (err) {
      setFeedback(err.message || 'Bulk mark failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCopyPrevDay = async () => {
    if (!canUpdate) return;
    setBulkBusy(true);
    setFeedback('');
    try {
      const res = await apiRequest('/shops/current/hr-attendance/copy-previous-day', {
        method: 'POST',
        body: JSON.stringify({ date: attDate }),
      });
      if (res.success) {
        setFeedback(
          res.copied > 0
            ? `Copied ${res.copied} record(s) from ${res.prev_date} into ${attDate}.`
            : res.message || `No records on ${res.prev_date}.`
        );
        await loadDaily(attDate);
      }
    } catch (err) {
      setFeedback(err.message || 'Copy previous day failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveShiftConfig = async (e) => {
    e.preventDefault();
    setSavingShift(true);
    try {
      const res = await apiRequest('/shops/current/hr-shift-config', {
        method: 'PUT',
        body: JSON.stringify(shiftConfig),
      });
      if (res.success) {
        setShiftModalOpen(false);
        setFeedback('Shift & Grace rules updated.');
        loadDaily(attDate);
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to save shift settings.');
    } finally {
      setSavingShift(false);
    }
  };

  const handleExportCsv = () => {
    if (viewMode === 'daily') {
      const headers = ['Staff Name', 'Mobile', 'Designation', 'Date', 'Status', 'Check In', 'Check Out', 'Late Mins', 'Early Exit Mins', 'Work Hrs', 'OT Hrs', ...AUDIT_CSV_HEADERS];
      const rows = filteredDailyRows.map((r) => [
        `"${r.full_name}"`,
        `"${r.mobile_number}"`,
        `"${r.designation || ''}"`,
        attDate,
        `"${r.status || 'Unmarked'}"`,
        r.check_in_time || '',
        r.check_out_time || '',
        r.late_minutes || 0,
        r.early_exit_minutes || 0,
        r.working_hours || 0,
        r.overtime_hours || 0,
        ...getAuditCsvValues(r).map((v) => `"${String(v).replace(/"/g, '""')}"`),
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daily-attendance-${attDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const dayHeaders = daysList.map((d) => d.dayNum);
    const headers = ['Staff Name', 'Mobile', 'Designation', ...dayHeaders, 'Present', 'Absent', 'Half-Day', 'Leave', 'LOP', 'Weekly Off', 'Holiday', 'Paid Days', 'OT Hrs'];
    const rows = filteredMuster.map((s) => [
      `"${s.full_name}"`,
      `"${s.mobile_number}"`,
      `"${s.designation || ''}"`,
      ...daysList.map((d) => s.byDate?.[d.iso]?.code || '-'),
      s.present,
      s.absent,
      s.halfDay,
      s.leave,
      s.lop,
      s.weeklyOff,
      s.holiday,
      s.paidDays,
      s.overtimeHours,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `muster-roll-${musterMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
      {/* Header & Mode Switch */}
      <div className="px-6 py-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Showroom Attendance &amp; Muster Roll</h2>
          <p className="text-xs text-neutral-500">
            Shift {shiftConfig.shift_start}–{shiftConfig.shift_end} • Grace {shiftConfig.grace_minutes}m • Half-Day &lt; {shiftConfig.half_day_hours}h
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShiftModalOpen(true)}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-neutral-500" />
            <span>Shift &amp; Grace Rules</span>
          </button>

          <div className="inline-flex bg-neutral-100 p-1 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                viewMode === 'daily' ? 'bg-white text-neutral-900 shadow-2xs' : 'text-neutral-600'
              }`}
            >
              Daily Log
            </button>
            <button
              type="button"
              onClick={() => setViewMode('register')}
              className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                viewMode === 'register' ? 'bg-white text-neutral-900 shadow-2xs' : 'text-neutral-600'
              }`}
            >
              Monthly Muster Roll
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="mx-6 mt-4 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-amber-700 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {viewMode === 'daily' ? (
        <div className="p-5 space-y-4">
          {/* Quick Daily Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-neutral-50 border border-neutral-200 rounded-xl p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="text-xs font-mono focus:outline-none"
                />
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search staff or mobile..."
                  className="pl-8 pr-3 py-1.5 bg-white border border-neutral-200 rounded-lg w-48 focus:outline-none focus:border-amber-700"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="ALL">All Statuses</option>
                <option value="UNMARKED">Unmarked Only</option>
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canUpdate && (
                <>
                  <button
                    type="button"
                    disabled={bulkBusy || dailyRows.length === 0}
                    onClick={handleMarkAllPresent}
                    className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark All Present</span>
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy || dailyRows.length === 0}
                    onClick={handleCopyPrevDay}
                    className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Previous Day</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredDailyRows.length === 0}
                className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Daily Deduplicated Table */}
          {loadingDaily ? (
            <div className="py-10 text-center text-xs text-neutral-400">Loading daily attendance...</div>
          ) : filteredDailyRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-400">
              No record — Add active staff members in Staff Directory first.
            </div>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                    <th className="py-3 px-4">Staff Member (Deduplicated)</th>
                    <th className="py-3 px-3">Check-In</th>
                    <th className="py-3 px-3">Check-Out</th>
                    <th className="py-3 px-3">Late / Early</th>
                    <th className="py-3 px-3">Work / OT</th>
                    <th className="py-3 px-3">Audit</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredDailyRows.map((row) => (
                    <tr key={row.staff_key} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-neutral-900 flex items-center gap-1.5">
                          <span>{row.full_name}</span>
                          {row.has_family_pin && (
                            <span className="px-1.5 py-0.5 text-[10px] bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              Family
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 font-mono">
                          {row.mobile_number} • {row.designation || 'Staff'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <input
                          type="time"
                          disabled={!canUpdate || savingKey === row.staff_key}
                          value={row.check_in_time || ''}
                          onChange={(e) => saveDailyRow(row, { check_in_time: e.target.value, status: row.status || 'Present' })}
                          className="px-2 py-1 border border-neutral-200 rounded-lg font-mono bg-white disabled:bg-neutral-50"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <input
                          type="time"
                          disabled={!canUpdate || savingKey === row.staff_key}
                          value={row.check_out_time || ''}
                          onChange={(e) => saveDailyRow(row, { check_out_time: e.target.value, status: row.status || 'Present' })}
                          className="px-2 py-1 border border-neutral-200 rounded-lg font-mono bg-white disabled:bg-neutral-50"
                        />
                      </td>
                      <td className="py-3 px-3 text-[11px]">
                        {row.late_minutes > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-mono">
                            +{row.late_minutes}m late
                          </span>
                        ) : (
                          <span className="text-neutral-400">On time</span>
                        )}
                        {row.early_exit_minutes > 0 && (
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono">
                            -{row.early_exit_minutes}m early
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">
                        <span className="text-neutral-800">{Number(row.working_hours || 0).toFixed(1)}h</span>
                        {row.overtime_hours > 0 && (
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            +{Number(row.overtime_hours).toFixed(1)}h OT
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <AuditBadge variant="table" record={row} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <select
                          disabled={!canUpdate || savingKey === row.staff_key}
                          value={row.status || ''}
                          onChange={(e) => saveDailyRow(row, { status: e.target.value })}
                          className="px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          {!row.status && <option value="">— Mark Status —</option>}
                          {ATTENDANCE_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {/* Monthly Muster Roll Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-neutral-50 border border-neutral-200 rounded-xl p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5">
                <Clock className="w-3.5 h-3.5 text-neutral-400" />
                <input
                  type="month"
                  value={musterMonth}
                  onChange={(e) => setMusterMonth(e.target.value)}
                  className="text-xs font-mono focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={musterSearch}
                onChange={(e) => setMusterSearch(e.target.value)}
                placeholder="Filter staff..."
                className="px-3 py-1.5 bg-white border border-neutral-200 rounded-lg w-44"
              />
              <select
                value={musterStatus}
                onChange={(e) => setMusterStatus(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="ALL">All Statuses</option>
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredMuster.length === 0}
                className="px-3 py-1.5 bg-neutral-900 text-white rounded-lg font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Muster CSV</span>
              </button>
              {canViewSalary && onJumpToPayroll && (
                <button
                  type="button"
                  onClick={() => onJumpToPayroll(musterMonth)}
                  className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-medium cursor-pointer"
                >
                  Use in Payroll ({musterMonth})
                </button>
              )}
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-neutral-500 font-medium">Legend:</span>
            {Object.entries(STATUS_PILL_STYLES).map(([label, meta]) => (
              <span key={label} className={`px-2 py-0.5 rounded border font-medium ${meta.bg}`}>
                <strong>{meta.code}</strong> = {label}
              </span>
            ))}
          </div>

          {/* 1..31 Monthly Muster Roll Grid */}
          {loadingMuster ? (
            <div className="py-10 text-center text-xs text-neutral-400">Loading monthly muster roll...</div>
          ) : filteredMuster.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-400">No record</div>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold">
                    <th className="py-2.5 px-3 sticky left-0 bg-neutral-50 z-10 border-r border-neutral-200 min-w-[160px]">Employee</th>
                    {daysList.map((d) => (
                      <th key={d.iso} className="py-2 px-1 text-center min-w-[28px] border-r border-neutral-100 font-mono">
                        {d.dayNum}
                      </th>
                    ))}
                    <th className="py-2 px-2 text-center bg-emerald-50/50 text-emerald-800">P</th>
                    <th className="py-2 px-2 text-center bg-rose-50/50 text-rose-800">A</th>
                    <th className="py-2 px-2 text-center bg-amber-50/50 text-amber-800">H</th>
                    <th className="py-2 px-2 text-center bg-blue-50/50 text-blue-800">L</th>
                    <th className="py-2 px-2 text-center bg-red-50/50 text-red-800">LOP</th>
                    <th className="py-2 px-2 text-center">Paid</th>
                    <th className="py-2 px-2 text-right">OT Hrs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredMuster.map((emp) => (
                    <tr key={emp.staff_key} className="hover:bg-neutral-50/60">
                      <td className="py-2 px-3 sticky left-0 bg-white z-10 border-r border-neutral-200">
                        <div className="font-medium text-neutral-900 truncate max-w-[155px]">{emp.full_name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{emp.mobile_number}</div>
                      </td>
                      {daysList.map((d) => {
                        const cell = emp.byDate?.[d.iso];
                        const style = cell ? STATUS_PILL_STYLES[cell.status] : null;
                        const tip = cell
                          ? `${d.iso}: ${cell.status}${cell.check_in_time ? ` | In ${cell.check_in_time}` : ''}${cell.check_out_time ? ` - Out ${cell.check_out_time}` : ''}${cell.late_minutes > 0 ? ` (+${cell.late_minutes}m late)` : ''}${cell.overtime_hours > 0 ? ` (+${cell.overtime_hours}h OT)` : ''}`
                          : `${d.iso}: Unmarked`;
                        return (
                          <td
                            key={d.iso}
                            title={tip}
                            onClick={() => {
                              setAttDate(d.iso);
                              setViewMode('daily');
                            }}
                            className="p-0.5 text-center border-r border-neutral-100 cursor-pointer hover:bg-neutral-100"
                          >
                            {style ? (
                              <span className={`inline-block min-w-[22px] px-1 py-0.5 rounded border font-mono text-[10px] font-semibold ${style.bg}`}>
                                {style.code}
                              </span>
                            ) : (
                              <span className="text-neutral-300">·</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2 px-2 text-center font-semibold text-emerald-700">{emp.present}</td>
                      <td className="py-2 px-2 text-center font-semibold text-rose-700">{emp.absent}</td>
                      <td className="py-2 px-2 text-center font-semibold text-amber-700">{emp.halfDay}</td>
                      <td className="py-2 px-2 text-center font-semibold text-blue-700">{emp.leave}</td>
                      <td className="py-2 px-2 text-center font-semibold text-red-700">{emp.lop}</td>
                      <td className="py-2 px-2 text-center font-bold text-neutral-900">{emp.paidDays}</td>
                      <td className="py-2 px-2 text-right font-mono text-neutral-700">{Number(emp.overtimeHours || 0).toFixed(1)}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Shift & Grace Configuration Modal */}
      {shiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">Showroom Shift &amp; Grace Rules</h3>
              <button type="button" onClick={() => setShiftModalOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveShiftConfig} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Apply Saved Shift Template (Optional)</label>
                <MasterSelect
                  moduleKey="hr"
                  masterType="shift"
                  allowEmpty
                  emptyLabel="Select saved shift template..."
                  value=""
                  onChange={(_val, item) => {
                    if (item?.meta) {
                      setShiftConfig((p) => ({
                        ...p,
                        shift_start: item.meta.shift_start || p.shift_start,
                        shift_end: item.meta.shift_end || p.shift_end,
                        grace_minutes: item.meta.grace_minutes ?? p.grace_minutes,
                        half_day_hours: item.meta.half_day_hours ?? p.half_day_hours,
                      }));
                    }
                  }}
                  placeholder="Apply saved shift template..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Shift Start *</label>
                  <input
                    type="time"
                    required
                    disabled={!canUpdate}
                    value={shiftConfig.shift_start}
                    onChange={(e) => setShiftConfig((p) => ({ ...p, shift_start: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Shift End *</label>
                  <input
                    type="time"
                    required
                    disabled={!canUpdate}
                    value={shiftConfig.shift_end}
                    onChange={(e) => setShiftConfig((p) => ({ ...p, shift_end: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Grace Period (mins)</label>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    disabled={!canUpdate}
                    value={shiftConfig.grace_minutes}
                    onChange={(e) => setShiftConfig((p) => ({ ...p, grace_minutes: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Half-Day Threshold (hrs)</label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    max="12"
                    disabled={!canUpdate}
                    value={shiftConfig.half_day_hours}
                    onChange={(e) => setShiftConfig((p) => ({ ...p, half_day_hours: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Default Weekly Off Day</label>
                <select
                  disabled={!canUpdate}
                  value={shiftConfig.weekly_off_day}
                  onChange={(e) => setShiftConfig((p) => ({ ...p, weekly_off_day: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                >
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setShiftModalOpen(false)} className="px-4 py-2 text-neutral-600 cursor-pointer">Close</button>
                {canUpdate && (
                  <button type="submit" disabled={savingShift} className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50">
                    {savingShift ? 'Saving...' : 'Save Shift Rules'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
