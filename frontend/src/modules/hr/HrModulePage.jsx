import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Clock,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { apiRequest } from '../../services/api.js';
import { HrDashboard, HrErrorBoundary } from './HrDashboard.jsx';
import { HrAttendanceSection } from './HrAttendanceSection.jsx';
import { HrBiometricSection } from './HrBiometricSection.jsx';
import { HrPayrollSection } from './HrPayrollSection.jsx';
import { StaffSalaryModal } from './StaffSalaryModal.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const HrModulePage = () => {
  const { user, activeShop, role, hasPermission } = useAuth();
  const { isAdmin: isPermAdmin, canTab } = useModulePermissions('hr');
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    if (t === 'payroll') return 'salary';
    if (t && ['dashboard', 'attendance', 'biometric', 'leave', 'gatepass', 'salary', 'directory'].includes(t)) return t;
    return 'dashboard';
  });

  // Sync URL ?tab=payroll cleanly -> 'salary'
  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab === 'payroll') {
      setActiveTab('salary');
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'salary');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [attInitialViewMode, setAttInitialViewMode] = useState('daily');
  const [payrollInitialPeriod, setPayrollInitialPeriod] = useState(null);
  const [familyEmployees, setFamilyEmployees] = useState([]);
  const [inactiveEmployees, setInactiveEmployees] = useState([]);
  const [familyLeaves, setFamilyLeaves] = useState([]);
  const [familyGatepasses, setFamilyGatepasses] = useState([]);
  const [hrRemarks, setHrRemarks] = useState({});
  const [empForm, setEmpForm] = useState({ full_name: '', mobile_number: '', designation: 'Staff', department: '', pin: '' });
  const [empSaving, setEmpSaving] = useState(false);
  const [empMsg, setEmpMsg] = useState('');
  const [salaryModalEmp, setSalaryModalEmp] = useState(null);

  const isSeniorOrAdmin =
    isPermAdmin ||
    role === 'ADMIN' ||
    role === 'SENIOR_HR' ||
    hasPermission('hr:manage') ||
    canTab('leave', 'update') ||
    canTab('gatepass', 'update');
  const canViewSalary =
    isPermAdmin || role === 'ADMIN' || role === 'SENIOR_HR' || hasPermission('hr:salary') || canTab('salary', 'read');
  const canUpdateAttendance = canTab('attendance', 'update');
  const canManageBiometric =
    isPermAdmin || isSeniorOrAdmin || canTab('biometric', 'create') || canTab('biometric', 'update');
  const canUpdateSalary = canTab('salary', 'update');
  const canApproveLeave = canTab('leave', 'update');
  const canApproveGatepass = canTab('gatepass', 'update');
  const canSaveDirectory = canTab('directory', 'create') || canTab('directory', 'update');
  const canEditStaffSalary = canTab('directory', 'update') || canTab('salary', 'update');
  const currency = activeShop?.currency_symbol || '₹';

  const loadDirectory = () => {
    apiRequest('/shops/current/family-employees')
      .then((res) => {
        if (res.success) {
          setFamilyEmployees(res.employees || []);
          setInactiveEmployees(res.inactive_employees || []);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadDirectory();
    apiRequest('/shops/current/family-hr-overview')
      .then((res) => {
        if (res.success) {
          setFamilyLeaves(res.leaves || []);
          setFamilyGatepasses(res.gatepasses || []);
        }
      })
      .catch(() => {});
  }, []);

  const handleFamilyLeaveAction = async (id, status) => {
    const res = await apiRequest(`/shops/current/family-leaves/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status, hr_remarks: hrRemarks[`lv-${id}`] || '' }),
    });
    if (res.success) {
      setFamilyLeaves((prev) =>
        prev.map((l) => (l.id === id ? { ...l, status: res.leave.status, hr_remarks: res.leave.hr_remarks } : l))
      );
    }
  };

  const handleFamilyGatepassAction = async (id, status) => {
    const res = await apiRequest(`/shops/current/family-gatepasses/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status, hr_remarks: hrRemarks[`gp-${id}`] || '' }),
    });
    if (res.success) {
      setFamilyGatepasses((prev) =>
        prev.map((g) => (g.id === id ? { ...g, status: res.gatepass.status, hr_remarks: res.gatepass.hr_remarks } : g))
      );
    }
  };

  const handleSaveFamilyEmployee = async (e) => {
    e.preventDefault();
    setEmpSaving(true);
    setEmpMsg('');
    try {
      const res = await apiRequest('/shops/current/family-employees', {
        method: 'POST',
        body: JSON.stringify(empForm),
      });
      if (res.success) {
        loadDirectory();
        setEmpForm({ full_name: '', mobile_number: '', designation: 'Staff', department: '', pin: '' });
        setEmpMsg('Employee Family credentials saved.');
      }
    } catch (err) {
      setEmpMsg(err.message || 'Failed to save.');
    } finally {
      setEmpSaving(false);
    }
  };

  const handleToggleEmployeeActive = async (emp, nextActive) => {
    if (!emp?.family_employee_id) return;
    setEmpMsg('');
    try {
      const res = await apiRequest(`/shops/current/family-employees/${emp.family_employee_id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (res.success) {
        setEmpMsg(nextActive ? `${emp.full_name} re-activated.` : `${emp.full_name} marked as Left / Inactive.`);
        loadDirectory();
      }
    } catch (err) {
      setEmpMsg(err.message || 'Failed to update employee status.');
    }
  };

  return (
    <ModuleShell
      moduleName="HR Management"
      navItems={MODULE_NAV_CONFIG.hr}
      activeTab={activeTab}
      onTabChange={(t) => {
        if (t === 'attendance') setAttInitialViewMode('daily');
        setActiveTab(t === 'payroll' ? 'salary' : t);
      }}
    >
      <HrErrorBoundary>
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Access & Shift Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            {isSeniorOrAdmin
              ? 'HR & Statutory Payroll — Shift tracking, Monthly Muster Roll, EPF/ESI/PT & Payslips.'
              : 'HR Attendance & Approvals — Daily attendance, leave requests & gatepasses.'}
          </p>
          <div className="flex items-center gap-2 ml-auto text-xs text-neutral-600 bg-white border border-neutral-200 px-3 py-1.5 rounded-xl">
            <Clock className="w-3.5 h-3.5 text-neutral-400" />
            <span>{new Date().toLocaleDateString('en-IN')}</span>
            <span className="text-neutral-300">•</span>
            <span>Level: <strong className="text-neutral-900">{user?.hr_level || role}</strong></span>
          </div>
        </div>

        {/* TAB 0: CHATS-STYLE SPLIT-PANE HR DASHBOARD */}
        {activeTab === 'dashboard' && (
          <HrDashboard
            currency={currency}
            onOverviewSynced={(ov) => {
              if (Array.isArray(ov.leaves)) setFamilyLeaves(ov.leaves);
              if (Array.isArray(ov.gatepasses)) setFamilyGatepasses(ov.gatepasses);
            }}
            onOpenTab={(nextTab, attMode = 'daily') => {
              if (nextTab === 'attendance') setAttInitialViewMode(attMode);
              setActiveTab(nextTab === 'payroll' ? 'salary' : nextTab);
            }}
          />
        )}

        {/* TAB 1: ATTENDANCE & MONTHLY MUSTER ROLL */}
        {activeTab === 'attendance' && (
          <HrAttendanceSection
            canUpdate={canUpdateAttendance}
            canViewSalary={canViewSalary}
            initialViewMode={attInitialViewMode}
            onJumpToPayroll={(monthStr) => {
              setPayrollInitialPeriod(monthStr);
              setActiveTab('salary');
            }}
          />
        )}

        {/* TAB 1B: BIOMETRIC DEVICES & SYNC HUB */}
        {activeTab === 'biometric' && (
          <HrBiometricSection
            canManage={canManageBiometric}
            onOpenDirectory={() => setActiveTab('directory')}
          />
        )}

        {/* TAB 2: INDIAN STATUTORY PAYROLL */}
        {activeTab === 'salary' && (
          <HrPayrollSection
            activeShop={activeShop}
            currency={currency}
            canViewSalary={canViewSalary}
            canUpdateSalary={canUpdateSalary}
            initialPeriod={payrollInitialPeriod}
            onJumpToDirectory={() => setActiveTab('directory')}
          />
        )}

        {/* TAB 3: LEAVE REQUESTS (LIVE ONLY, ZERO DUMMY DATA) */}
        {activeTab === 'leave' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Employee Leave Requests</h2>
                <p className="text-xs text-neutral-500">Submitted via Family Employee Portal (synced with Attendance &amp; LOP)</p>
              </div>
              <span className="text-xs text-neutral-500">{familyLeaves.length} request(s)</span>
            </div>

            {familyLeaves.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-400">No record</div>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs">
                {familyLeaves.map((lv) => (
                  <div key={lv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-neutral-900">{lv.full_name}</span>
                        <span className="font-mono text-neutral-500">{lv.mobile_number}</span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-medium rounded-full ${
                            lv.status === 'Approved'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : lv.status === 'Rejected'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-neutral-100 text-neutral-700'
                          }`}
                        >
                          {lv.status}
                        </span>
                      </div>
                      <p className="text-neutral-600">
                        {lv.leave_type} • {new Date(lv.from_date).toLocaleDateString('en-IN')} &rarr; {new Date(lv.to_date).toLocaleDateString('en-IN')}
                      </p>
                      {lv.reason && <p className="text-neutral-500">{lv.reason}</p>}
                      {lv.hr_remarks && <p className="text-[11px] text-amber-800">HR Note: {lv.hr_remarks}</p>}
                      <AuditBadge variant="inline" record={lv} />
                    </div>
                    {lv.status === 'Pending' && canApproveLeave && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="HR remark..."
                          value={hrRemarks[`lv-${lv.id}`] || ''}
                          onChange={(e) => setHrRemarks((p) => ({ ...p, [`lv-${lv.id}`]: e.target.value }))}
                          className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg w-36"
                        />
                        <button
                          type="button"
                          onClick={() => handleFamilyLeaveAction(lv.id, 'Approved')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFamilyLeaveAction(lv.id, 'Rejected')}
                          className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: GATEPASSES (LIVE ONLY, ZERO DUMMY DATA) */}
        {activeTab === 'gatepass' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Employee Gatepass Register</h2>
                <p className="text-xs text-neutral-500">Live gatepass requests submitted from Family Employee Portal</p>
              </div>
              <span className="text-xs text-neutral-500">{familyGatepasses.length} request(s)</span>
            </div>

            {familyGatepasses.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-400">No record</div>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs">
                {familyGatepasses.map((gp) => (
                  <div key={gp.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-neutral-900">{gp.full_name}</span>
                        <span className="font-mono text-neutral-500">{gp.mobile_number}</span>
                        <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          {gp.purpose}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-medium rounded-full ${
                            gp.status === 'Approved'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : gp.status === 'Rejected'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-neutral-100 text-neutral-700'
                          }`}
                        >
                          {gp.status}
                        </span>
                      </div>
                      <p className="text-neutral-600">
                        Out: {gp.out_time} &rarr; Return: {gp.expected_return_time}
                      </p>
                      {gp.reason && <p className="text-neutral-500">{gp.reason}</p>}
                      <AuditBadge variant="inline" record={gp} />
                    </div>
                    {gp.status === 'Pending' && canApproveGatepass && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="HR remark..."
                          value={hrRemarks[`gp-${gp.id}`] || ''}
                          onChange={(e) => setHrRemarks((p) => ({ ...p, [`gp-${gp.id}`]: e.target.value }))}
                          className="px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg w-36"
                        />
                        <button
                          type="button"
                          onClick={() => handleFamilyGatepassAction(gp.id, 'Approved')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFamilyGatepassAction(gp.id, 'Rejected')}
                          className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: UNIFIED STAFF DIRECTORY + SALARY STRUCTURE */}
        {activeTab === 'directory' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="p-5 border-b border-neutral-100 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Staff Directory, Family PIN &amp; Salary Structure</h2>
                <p className="text-xs text-neutral-500">
                  Deduplicated showroom roster. Configure Mobile PIN for /family login and Indian Salary Structure (Basic, HRA, Special Allowance, PF, ESI, PT, OT).
                </p>
              </div>
              {empMsg && <p className="text-xs font-medium text-amber-800">{empMsg}</p>}
              {canSaveDirectory && (
                <form onSubmit={handleSaveFamilyEmployee} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
                  <input
                    type="text"
                    required
                    placeholder="Full Name *"
                    value={empForm.full_name}
                    onChange={(e) => setEmpForm((p) => ({ ...p, full_name: e.target.value }))}
                    className="px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="Mobile Number *"
                    value={empForm.mobile_number}
                    onChange={(e) => setEmpForm((p) => ({ ...p, mobile_number: e.target.value }))}
                    className="px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                  <MasterSelect
                    moduleKey="hr"
                    masterType="designation"
                    value={empForm.designation}
                    onChange={(val) => setEmpForm((p) => ({ ...p, designation: val }))}
                    placeholder="Designation"
                  />
                  <MasterSelect
                    moduleKey="hr"
                    masterType="department"
                    allowEmpty
                    emptyLabel="Dept (Auto)"
                    value={empForm.department}
                    onChange={(val) => setEmpForm((p) => ({ ...p, department: val }))}
                    placeholder="Dept (Auto)"
                  />
                  <input
                    type="password"
                    required
                    placeholder="PIN / Password *"
                    value={empForm.pin}
                    onChange={(e) => setEmpForm((p) => ({ ...p, pin: e.target.value }))}
                    className="px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={empSaving}
                    className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {empSaving ? 'Saving...' : 'Save Employee'}
                  </button>
                </form>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Name</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Designation / Level</th>
                    <th className="py-3 px-4">Salary Structure</th>
                    <th className="py-3 px-4">Web Login</th>
                    <th className="py-3 px-4">Audit</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {familyEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-neutral-400">
                        No record
                      </td>
                    </tr>
                  ) : (
                    familyEmployees.map((emp) => {
                      const s = emp.salary_structure;
                      const fixedGross = s ? Number(s.basic_pay || 0) + Number(s.hra || 0) + Number(s.special_allowance || 0) : 0;
                      return (
                        <tr key={emp.staff_key || emp.id} className="hover:bg-neutral-50/70">
                          <td className="py-3.5 px-5 font-medium text-neutral-900">{emp.full_name}</td>
                          <td className="py-3.5 px-4 font-mono text-neutral-600">{emp.mobile_number || '—'}</td>
                          <td className="py-3.5 px-4">
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-100 text-neutral-700 border border-neutral-200">
                              {emp.department || 'Back Office'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-neutral-600">
                            {emp.designation || 'Staff'} <span className="text-[10px] text-neutral-400">({emp.hr_level || 'NONE'})</span>
                          </td>
                          <td className="py-3.5 px-4">
                            {s && fixedGross > 0 ? (
                              <div>
                                <span className="font-mono font-semibold text-neutral-900">
                                  {currency}{fixedGross.toLocaleString('en-IN')}/mo
                                </span>
                                <span className="block text-[10px] text-neutral-500">
                                  {s.pf_enabled ? 'PF ' : ''}
                                  {s.esi_enabled ? 'ESI ' : ''}
                                  {s.pt_enabled ? 'PT' : ''}
                                </span>
                              </div>
                            ) : (
                              <span className="text-neutral-400">Not configured</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-neutral-500">{emp.web_user_id || '—'}</td>
                          <td className="py-3.5 px-4">
                            <AuditBadge variant="table" record={emp} />
                          </td>
                          <td className="py-3.5 px-5 text-right space-x-1.5 whitespace-nowrap">
                            {canEditStaffSalary && (
                              <button
                                type="button"
                                onClick={() => setSalaryModalEmp(emp)}
                                className="px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Wallet className="w-3 h-3 text-amber-700" />
                                <span>{s ? 'Edit Salary' : 'Set Salary'}</span>
                              </button>
                            )}
                            {canSaveDirectory && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEmpForm({
                                    full_name: emp.full_name,
                                    mobile_number: emp.mobile_number || '',
                                    designation: emp.designation || 'Staff',
                                    department: emp.department || '',
                                    pin: '',
                                  })
                                }
                                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border cursor-pointer ${
                                  emp.has_family_pin
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                }`}
                              >
                                {emp.has_family_pin ? 'PIN Active' : 'Set PIN'}
                              </button>
                            )}
                            {canSaveDirectory && emp.family_employee_id && (
                              <button
                                type="button"
                                onClick={() => handleToggleEmployeeActive(emp, false)}
                                className="px-2 py-1 text-[11px] font-medium rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                Mark Left
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {inactiveEmployees.length > 0 && (
              <div className="border-t border-neutral-200 bg-neutral-50/60 p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-neutral-700">
                    Left / Inactive Staff ({inactiveEmployees.length})
                  </h3>
                  <span className="text-[11px] text-neutral-400">
                    Included in Executive Workforce Mix; excluded from active attendance sheets
                  </span>
                </div>
                <div className="divide-y divide-neutral-200 bg-white border border-neutral-200 rounded-xl">
                  {inactiveEmployees.map((emp) => (
                    <div
                      key={emp.family_employee_id || emp.staff_key}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-neutral-800">{emp.full_name}</span>
                        <span className="mx-2 text-neutral-300">•</span>
                        <span className="font-mono text-neutral-500">{emp.mobile_number || '—'}</span>
                        <span className="mx-2 text-neutral-300">•</span>
                        <span className="text-neutral-500">
                          {emp.department || 'Back Office'} ({emp.designation || 'Staff'})
                        </span>
                      </div>
                      {canSaveDirectory && emp.family_employee_id && (
                        <button
                          type="button"
                          onClick={() => handleToggleEmployeeActive(emp, true)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
                        >
                          Re-activate
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
      </HrErrorBoundary>

      <StaffSalaryModal
        isOpen={Boolean(salaryModalEmp)}
        onClose={() => setSalaryModalEmp(null)}
        employee={salaryModalEmp}
        currency={currency}
        onSaved={() => loadDirectory()}
      />
    </ModuleShell>
  );
};
