import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Lock,
  Printer,
  RefreshCw,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { printPayslip } from '../../utils/printDocument.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';

const computeRowNet = (row) => {
  const gross = Number(row.earned_gross ?? row.base_pay ?? 0);
  const ot = Number(row.overtime_pay || 0);
  const comm = Number(row.commission || 0);
  const ded =
    Number(row.pf_employee || 0) +
    Number(row.esi_employee || 0) +
    Number(row.professional_tax || 0) +
    Number(row.tds || 0) +
    Number(row.advance_emi || 0) +
    Number(row.late_deduction || 0);
  return {
    total_deductions: Math.round(ded),
    net_payable: Math.max(0, Math.round(gross + ot + comm - ded)),
  };
};

export const HrPayrollSection = ({
  activeShop,
  currency = '₹',
  canViewSalary = false,
  canUpdateSalary = false,
  initialPeriod = null,
  onJumpToDirectory = null,
}) => {
  const [period, setPeriod] = useState(() => initialPeriod || new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState([]);
  const [settings, setSettings] = useState({
    pf_enabled_default: true,
    pf_employee_rate: 12,
    pf_employer_rate: 12,
    pf_cap_enabled: true,
    pf_wage_ceiling: 15000,
    esi_enabled_default: true,
    esi_employee_rate: 0.75,
    esi_employer_rate: 3.25,
    esi_wage_ceiling: 21000,
    pt_enabled_default: true,
    pt_default_amount: 200,
    working_days_basis: 'CALENDAR_DAYS',
  });
  const [meta, setMeta] = useState({ roster_count: 0, configured_structures_count: 0 });
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingKey, setSavingKey] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (initialPeriod && /^\d{4}-\d{2}$/.test(initialPeriod)) {
      setPeriod(initialPeriod);
    }
  }, [initialPeriod]);

  const loadPayroll = async (targetPeriod = period) => {
    if (!canViewSalary) return;
    setLoading(true);
    try {
      const res = await apiRequest(`/shops/current/hr-payroll?period=${encodeURIComponent(targetPeriod)}`);
      if (res.success) {
        setRows(res.payroll || []);
        if (res.settings) setSettings(res.settings);
        setMeta({
          roster_count: Number(res.roster_count || 0),
          configured_structures_count: Number(res.configured_structures_count || 0),
        });
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to load payroll.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayroll(period);
  }, [period, canViewSalary]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        const calc = computeRowNet(r);
        acc.earnedGross += Number(r.earned_gross ?? r.base_pay ?? 0) + Number(r.overtime_pay || 0) + Number(r.commission || 0);
        acc.statutory += Number(r.pf_employee || 0) + Number(r.esi_employee || 0) + Number(r.professional_tax || 0);
        acc.deductions += calc.total_deductions;
        acc.net += calc.net_payable;
        if (r.status === 'approved') acc.approved += 1;
        if (r.status === 'paid') acc.paid += 1;
        return acc;
      },
      { earnedGross: 0, statutory: 0, deductions: 0, net: 0, approved: 0, paid: 0 }
    );
  }, [rows]);

  const handleGenerate = async () => {
    if (!canUpdateSalary) return;
    setGenerating(true);
    setFeedback('');
    try {
      const res = await apiRequest('/shops/current/hr-payroll/generate', {
        method: 'POST',
        body: JSON.stringify({ period }),
      });
      if (res.success) {
        setFeedback(
          res.generated_count > 0
            ? `Generated ${res.generated_count} Draft payslip(s) from Attendance (${res.skipped_finalized} already finalized).`
            : 'No Draft rows generated — configure Salary Structure in Staff Directory first.'
        );
        await loadPayroll(period);
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to generate payroll.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveRow = async (row, nextStatus = row.status) => {
    if (!canUpdateSalary) return;
    if (nextStatus === 'draft' && (row.status === 'approved' || row.status === 'paid')) {
      if (!window.confirm(`Reopen ${row.employee_name}'s payroll to Draft and remove the booked Accounting entry?`)) {
        return;
      }
    }
    setSavingKey(row.employee_key);
    setFeedback('');
    try {
      const calc = computeRowNet(row);
      const res = await apiRequest('/shops/current/hr-payroll', {
        method: 'PUT',
        body: JSON.stringify({
          ...row,
          period,
          total_deductions: calc.total_deductions,
          net_payable: calc.net_payable,
          status: nextStatus,
        }),
      });
      if (res.success) {
        await loadPayroll(period);
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to update payroll row.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiRequest('/shops/current/hr-payroll-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      if (res.success) {
        setSettingsModalOpen(false);
        setFeedback('Shop statutory rules updated.');
        loadPayroll(period);
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to update statutory rules.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Employee',
      'Designation',
      'Period',
      'Paid Days',
      'LOP Days',
      'OT Hrs',
      'Fixed Gross',
      'Earned Basic',
      'Earned HRA',
      'Earned Special',
      'Earned Gross',
      'Overtime Pay',
      'Commission',
      'PF Emp',
      'PF Er',
      'ESI Emp',
      'ESI Er',
      'PT',
      'TDS',
      'Advance EMI',
      'Late Deduction',
      'Total Deductions',
      'Net Payable',
      'Method',
      'Status',
      ...AUDIT_CSV_HEADERS,
    ];
    const csvRows = rows.map((r) => {
      const calc = computeRowNet(r);
      return [
        `"${r.employee_name}"`,
        `"${r.designation || ''}"`,
        r.period,
        r.paid_days,
        r.lop_days,
        r.overtime_hours,
        r.fixed_gross,
        r.earned_basic,
        r.earned_hra,
        r.earned_special_allowance,
        r.earned_gross,
        r.overtime_pay,
        r.commission,
        r.pf_employee,
        r.pf_employer,
        r.esi_employee,
        r.esi_employer,
        r.professional_tax,
        r.tds,
        r.advance_emi,
        r.late_deduction,
        calc.total_deductions,
        calc.net_payable,
        r.payment_method,
        r.status,
        ...getAuditCsvValues(r).map((v) => `"${String(v).replace(/"/g, '""')}"`),
      ];
    });
    const csv = [headers.join(','), ...csvRows.map((line) => line.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!canViewSalary) {
    return (
      <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-3">
        <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-semibold text-neutral-900">Salary &amp; Payroll Restricted</h3>
        <p className="text-xs text-neutral-500 max-w-md mx-auto">
          Indian statutory payroll disbursements and salary structures are accessible only to Senior HR and authorized Payroll accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Earned Gross + OT</span>
          <div className="text-xl font-bold font-mono text-neutral-900 mt-1">
            {currency}{totals.earnedGross.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Statutory (PF + ESI + PT)</span>
          <div className="text-xl font-bold font-mono text-neutral-900 mt-1">
            {currency}{totals.statutory.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Total Net Payable</span>
          <div className="text-xl font-bold font-mono text-amber-800 mt-1">
            {currency}{totals.net.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Approved / Paid</span>
          <div className="text-xl font-bold font-mono text-emerald-700 mt-1">
            {totals.approved} Appr • {totals.paid} Paid
          </div>
        </div>
      </div>

      {/* Main Payroll Sheet */}
      <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-amber-700" />
              <span>Indian Statutory Monthly Payroll</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {meta.configured_structures_count} of {meta.roster_count} active employee(s) configured with Salary Structure • Approved / Paid entries sync to Accounting
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="px-2.5 py-1.5 border border-neutral-200 rounded-xl font-mono bg-white"
            />
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Statutory Rules</span>
            </button>
            {canUpdateSalary && (
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>{generating ? 'Generating...' : 'Generate from Attendance'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div className="mx-6 mt-4 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-xs text-neutral-400">Loading payroll sheet...</div>
        ) : rows.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-xs font-medium text-neutral-600">
              No record — No payroll sheet generated for {period} yet.
            </p>
            <p className="text-[11px] text-neutral-400 max-w-md mx-auto">
              Step 1: Set each staff member&apos;s Basic, HRA, Special Allowance &amp; PF/ESI/PT rules in Staff Directory. Step 2: Click &ldquo;Generate from Attendance&rdquo;.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {onJumpToDirectory && (
                <button
                  type="button"
                  onClick={onJumpToDirectory}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                >
                  Open Staff Directory
                </button>
              )}
              {canUpdateSalary && meta.configured_structures_count > 0 && (
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                >
                  Generate from Attendance
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                  <th className="py-3 px-4">Employee / Days</th>
                  <th className="py-3 px-3">Earned Gross</th>
                  <th className="py-3 px-3">OT + Bonus</th>
                  <th className="py-3 px-3">PF &amp; ESI (Emp)</th>
                  <th className="py-3 px-3">PT / TDS / Adv / Late</th>
                  <th className="py-3 px-3">Net Payable</th>
                  <th className="py-3 px-3">Status &amp; Method</th>
                  <th className="py-3 px-3">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {rows.map((sal, idx) => {
                  const calc = computeRowNet(sal);
                  const isLocked = sal.status === 'approved' || sal.status === 'paid';
                  const updateField = (field, val) => {
                    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
                  };
                  return (
                    <tr key={sal.employee_key} className="hover:bg-neutral-50/70 align-top">
                      <td className="py-3 px-4">
                        <div className="font-medium text-neutral-900">{sal.employee_name}</div>
                        <div className="text-[11px] text-neutral-500">{sal.designation}</div>
                        <div className="flex flex-wrap gap-1 mt-1 text-[10px] font-mono">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Paid {sal.paid_days}/{sal.basis_days}d
                          </span>
                          {Number(sal.lop_days || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                              LOP {sal.lop_days}d
                            </span>
                          )}
                          {Number(sal.overtime_hours || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              OT {sal.overtime_hours}h
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono">
                        <div className="font-semibold text-neutral-900">
                          {currency}{Number(sal.earned_gross || 0).toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-neutral-500 mt-0.5">
                          B:{sal.earned_basic} H:{sal.earned_hra} S:{sal.earned_special_allowance}
                        </div>
                        {Number(sal.lop_deduction_info || 0) > 0 && (
                          <div className="text-[10px] text-rose-600">
                            (LOP -{currency}{Number(sal.lop_deduction_info).toLocaleString('en-IN')})
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 space-y-1">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-neutral-400 w-7">OT</span>
                          <input
                            type="number"
                            min="0"
                            disabled={isLocked || !canUpdateSalary}
                            value={sal.overtime_pay}
                            onChange={(e) => updateField('overtime_pay', e.target.value)}
                            className="w-20 px-2 py-0.5 border border-neutral-200 rounded font-mono disabled:bg-neutral-50"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-neutral-400 w-7">Bon</span>
                          <input
                            type="number"
                            min="0"
                            disabled={isLocked || !canUpdateSalary}
                            value={sal.commission}
                            onChange={(e) => updateField('commission', e.target.value)}
                            className="w-20 px-2 py-0.5 border border-neutral-200 rounded font-mono disabled:bg-neutral-50"
                          />
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono text-[11px]">
                        <div>PF: {currency}{Number(sal.pf_employee || 0).toLocaleString('en-IN')}</div>
                        <div>ESI: {currency}{Number(sal.esi_employee || 0).toLocaleString('en-IN')}</div>
                        <div className="text-[10px] text-neutral-400">
                          Er: {currency}{(Number(sal.pf_employer || 0) + Number(sal.esi_employer || 0)).toLocaleString('en-IN')}
                        </div>
                      </td>

                      <td className="py-3 px-3 space-y-1">
                        <div className="text-[11px] font-mono text-neutral-700">PT: {currency}{sal.professional_tax || 0}</div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-neutral-400 w-7">TDS</span>
                          <input
                            type="number"
                            min="0"
                            disabled={isLocked || !canUpdateSalary}
                            value={sal.tds}
                            onChange={(e) => updateField('tds', e.target.value)}
                            className="w-16 px-1.5 py-0.5 border border-neutral-200 rounded font-mono disabled:bg-neutral-50"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-neutral-400 w-7">Adv</span>
                          <input
                            type="number"
                            min="0"
                            disabled={isLocked || !canUpdateSalary}
                            value={sal.advance_emi}
                            onChange={(e) => updateField('advance_emi', e.target.value)}
                            className="w-16 px-1.5 py-0.5 border border-neutral-200 rounded font-mono disabled:bg-neutral-50"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-neutral-400 w-7">Late</span>
                          <input
                            type="number"
                            min="0"
                            disabled={isLocked || !canUpdateSalary}
                            value={sal.late_deduction}
                            onChange={(e) => updateField('late_deduction', e.target.value)}
                            className="w-16 px-1.5 py-0.5 border border-neutral-200 rounded font-mono disabled:bg-neutral-50"
                          />
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono">
                        <div className="text-sm font-bold text-neutral-900">
                          {currency}{calc.net_payable.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-neutral-400">
                          Ded: -{currency}{calc.total_deductions.toLocaleString('en-IN')}
                        </div>
                      </td>

                      <td className="py-3 px-3 space-y-1.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                            sal.status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : sal.status === 'approved'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {sal.status}
                        </span>
                        <select
                          disabled={sal.status === 'paid' || !canUpdateSalary}
                          value={sal.payment_method || 'BANK_TRANSFER'}
                          onChange={(e) => updateField('payment_method', e.target.value)}
                          className="block w-full px-2 py-1 border border-neutral-200 rounded-lg bg-white text-[11px] disabled:bg-neutral-50"
                        >
                          <option value="BANK_TRANSFER">Bank / NEFT</option>
                          <option value="UPI">UPI</option>
                          <option value="CASH">Cash</option>
                        </select>
                      </td>

                      <td className="py-3 px-3">
                        <AuditBadge variant="table" record={sal} />
                      </td>

                      <td className="py-3 px-4 text-right space-y-1.5">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {canUpdateSalary && sal.status === 'draft' && (
                            <>
                              <button
                                type="button"
                                disabled={savingKey === sal.employee_key}
                                onClick={() => handleSaveRow(sal, 'draft')}
                                className="px-2 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                disabled={savingKey === sal.employee_key}
                                onClick={() => handleSaveRow(sal, 'approved')}
                                className="px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-medium cursor-pointer"
                              >
                                Approve
                              </button>
                            </>
                          )}
                          {canUpdateSalary && sal.status === 'approved' && (
                            <>
                              <button
                                type="button"
                                disabled={savingKey === sal.employee_key}
                                onClick={() => handleSaveRow(sal, 'paid')}
                                className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
                              >
                                Mark Paid
                              </button>
                              <button
                                type="button"
                                disabled={savingKey === sal.employee_key}
                                onClick={() => handleSaveRow(sal, 'draft')}
                                className="px-2 py-1 rounded-lg border border-neutral-200 text-neutral-600 hover:text-rose-700 text-[11px] cursor-pointer"
                              >
                                Reopen
                              </button>
                            </>
                          )}
                          {canUpdateSalary && sal.status === 'paid' && (
                            <button
                              type="button"
                              disabled={savingKey === sal.employee_key}
                              onClick={() => handleSaveRow(sal, 'draft')}
                              className="px-2 py-1 rounded-lg border border-neutral-200 text-neutral-600 hover:text-rose-700 text-[11px] cursor-pointer"
                            >
                              Undo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              printPayslip({
                                shop: activeShop || {},
                                payslip: { ...sal, ...calc },
                                currency,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            title="Print / Save Payslip PDF"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Payslip</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Shop Statutory Rules Modal */}
      {settingsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-neutral-200 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">Indian Statutory Payroll Rules ({activeShop?.name || 'Shop'})</h3>
              <button type="button" onClick={() => setSettingsModalOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between font-semibold text-neutral-800">
                  <span>EPF / Provident Fund Defaults</span>
                  <input
                    type="checkbox"
                    disabled={!canUpdateSalary}
                    checked={Boolean(settings.pf_enabled_default)}
                    onChange={(e) => setSettings((p) => ({ ...p, pf_enabled_default: e.target.checked }))}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-neutral-500">Emp %</label>
                    <input type="number" step="0.01" value={settings.pf_employee_rate} onChange={(e) => setSettings((p) => ({ ...p, pf_employee_rate: e.target.value }))} className="w-full px-2 py-1 border border-neutral-200 rounded bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500">Employer %</label>
                    <input type="number" step="0.01" value={settings.pf_employer_rate} onChange={(e) => setSettings((p) => ({ ...p, pf_employer_rate: e.target.value }))} className="w-full px-2 py-1 border border-neutral-200 rounded bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500">Wage Ceiling ({currency})</label>
                    <input type="number" value={settings.pf_wage_ceiling} onChange={(e) => setSettings((p) => ({ ...p, pf_wage_ceiling: e.target.value }))} className="w-full px-2 py-1 border border-neutral-200 rounded bg-white font-mono" />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-[11px] text-neutral-600 cursor-pointer">
                  <input type="checkbox" checked={Boolean(settings.pf_cap_enabled)} onChange={(e) => setSettings((p) => ({ ...p, pf_cap_enabled: e.target.checked }))} />
                  <span>Apply PF wage ceiling cap by default</span>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between font-semibold text-neutral-800">
                  <span>ESI Defaults</span>
                  <input
                    type="checkbox"
                    disabled={!canUpdateSalary}
                    checked={Boolean(settings.esi_enabled_default)}
                    onChange={(e) => setSettings((p) => ({ ...p, esi_enabled_default: e.target.checked }))}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-neutral-500">Emp %</label>
                    <input type="number" step="0.01" value={settings.esi_employee_rate} onChange={(e) => setSettings((p) => ({ ...p, esi_employee_rate: e.target.value }))} className="w-full px-2 py-1 border border-neutral-200 rounded bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500">Employer %</label>
                    <input type="number" step="0.01" value={settings.esi_employer_rate} onChange={(e) => setSettings((p) => ({ ...p, esi_employer_rate: e.target.value }))} className="w-full px-2 py-1 border border-neutral-200 rounded bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-neutral-500">Gross Limit ({currency})</label>
                    <input type="number" value={settings.esi_wage_ceiling} onChange={(e) => setSettings((p) => ({ ...p, esi_wage_ceiling: e.target.value }))} className="w-full px-2 py-1 border border-neutral-200 rounded bg-white font-mono" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1.5">
                  <label className="flex items-center justify-between font-semibold text-neutral-800">
                    <span>PT Default ({currency})</span>
                    <input type="checkbox" checked={Boolean(settings.pt_enabled_default)} onChange={(e) => setSettings((p) => ({ ...p, pt_enabled_default: e.target.checked }))} />
                  </label>
                  <input type="number" value={settings.pt_default_amount} onChange={(e) => setSettings((p) => ({ ...p, pt_default_amount: e.target.value }))} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded bg-white font-mono" />
                </div>

                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1.5">
                  <label className="block font-semibold text-neutral-800">Pay Pro-Rata Basis</label>
                  <select
                    value={settings.working_days_basis}
                    onChange={(e) => setSettings((p) => ({ ...p, working_days_basis: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded bg-white"
                  >
                    <option value="CALENDAR_DAYS">Calendar Days (28–31)</option>
                    <option value="FIXED_30">Fixed 30 Days</option>
                    <option value="FIXED_26">Fixed 26 Working Days</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setSettingsModalOpen(false)} className="px-4 py-2 text-neutral-600 cursor-pointer">Close</button>
                {canUpdateSalary && (
                  <button type="submit" disabled={savingSettings} className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingSettings ? 'Saving...' : 'Save Statutory Rules'}</span>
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
