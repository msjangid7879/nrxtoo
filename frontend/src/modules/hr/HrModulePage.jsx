import React, { useState, useEffect } from 'react';
import {
  Users,
  Lock,
  Plus,
  Check,
  X,
  Calendar,
  BadgeCheck,
  Wallet,
  Clock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { apiRequest } from '../../services/api.js';

export const HrModulePage = () => {
  const { user, activeShop, role, hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState('attendance');
  const [staffList, setStaffList] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(true);

  const isSeniorOrAdmin = role === 'ADMIN' || role === 'SENIOR_HR' || hasPermission('hr:manage');
  const canViewSalary = role === 'ADMIN' || role === 'SENIOR_HR' || hasPermission('hr:salary');
  const currency = activeShop?.currency_symbol || '₹';

  // Attendance state
  const [attendanceRecords, setAttendanceRecords] = useState([
    { id: 'att-1', name: 'Rajesh Verma', user_id: 'admin_royal', role: 'ADMIN', checkIn: '09:45 AM', checkOut: '07:30 PM', status: 'Present' },
    { id: 'att-2', name: 'Sunita Mehra', user_id: 'senior_hr', role: 'SENIOR_HR', checkIn: '09:50 AM', checkOut: '06:45 PM', status: 'Present' },
    { id: 'att-3', name: 'Amitabh Saxena', user_id: 'junior_hr', role: 'JUNIOR_HR', checkIn: '10:15 AM', checkOut: '—', status: 'Late' },
    { id: 'att-4', name: 'Kavita Singhania', user_id: 'staff_kavita', role: 'STAFF', checkIn: '09:55 AM', checkOut: '—', status: 'Present' },
  ]);

  // Salary & Payroll state (Senior HR / Admin only)
  const [salaryRecords, setSalaryRecords] = useState([
    { id: 'sal-1', name: 'Sunita Mehra', designation: 'Head of People & HR', base: 65000, incentive: 4500, deductions: 2500, status: 'Paid' },
    { id: 'sal-2', name: 'Amitabh Saxena', designation: 'HR Assistant', base: 34000, incentive: 1500, deductions: 1200, status: 'Pending' },
    { id: 'sal-3', name: 'Kavita Singhania', designation: 'Senior Jewellery Consultant', base: 42000, incentive: 8200, deductions: 1800, status: 'Pending' },
  ]);

  // Leave Management state
  const [leaveRequests, setLeaveRequests] = useState([
    { id: 'lv-1', employee: 'Kavita Singhania', type: 'Casual Leave', dates: '14 Dec – 15 Dec', days: 2, reason: 'Family wedding in Udaipur', status: 'Pending' },
    { id: 'lv-2', employee: 'Amitabh Saxena', type: 'Sick Leave', dates: '03 Dec – 03 Dec', days: 1, reason: 'Medical checkup', status: 'Approved' },
  ]);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ employee: '', type: 'Casual Leave', dates: '', days: 1, reason: '' });

  // Digital Gatepass state
  const [gatepasses, setGatepasses] = useState([
    { id: 'GP-1042', carrier: 'Kavita Singhania', itemRef: '22K Kundan Choker (JWL-GLD-001)', purpose: 'BIS Hallmarking Verification', outTime: '11:30 AM', status: 'Approved' },
    { id: 'GP-1043', carrier: 'Amitabh Saxena', itemRef: 'Ceylon Blue Sapphire (STN-SAP-001)', purpose: 'VIP Home Trial — Civil Lines', outTime: '02:15 PM', status: 'Pending Approval' },
  ]);
  const [isGatepassModalOpen, setIsGatepassModalOpen] = useState(false);
  const [gatepassForm, setGatepassForm] = useState({ carrier: '', itemRef: '', purpose: '', outTime: '' });

  useEffect(() => {
    setLoadingStaff(true);
    apiRequest('/users')
      .then((res) => {
        if (res.success) {
          setStaffList(res.users || []);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingStaff(false));
  }, []);

  const handleAttendanceChange = (id, nextStatus) => {
    setAttendanceRecords((prev) =>
      prev.map((row) => (row.id === id ? { ...row, status: nextStatus } : row))
    );
  };

  const handleMarkSalaryPaid = (id) => {
    if (!canViewSalary) return;
    setSalaryRecords((prev) =>
      prev.map((row) => (row.id === id ? { ...row, status: 'Paid' } : row))
    );
  };

  const handleCreateLeave = (e) => {
    e.preventDefault();
    setLeaveRequests((prev) => [
      {
        id: `lv-${Date.now()}`,
        employee: leaveForm.employee || user?.full_name || 'Staff Member',
        type: leaveForm.type,
        dates: leaveForm.dates,
        days: Number(leaveForm.days) || 1,
        reason: leaveForm.reason,
        status: 'Pending',
      },
      ...prev,
    ]);
    setLeaveForm({ employee: '', type: 'Casual Leave', dates: '', days: 1, reason: '' });
    setIsLeaveModalOpen(false);
  };

  const handleLeaveDecision = (id, decision) => {
    if (!isSeniorOrAdmin) return;
    setLeaveRequests((prev) =>
      prev.map((lv) => (lv.id === id ? { ...lv, status: decision } : lv))
    );
  };

  const handleCreateGatepass = (e) => {
    e.preventDefault();
    setGatepasses((prev) => [
      {
        id: `GP-${Math.floor(1050 + Math.random() * 900)}`,
        carrier: gatepassForm.carrier || user?.full_name,
        itemRef: gatepassForm.itemRef,
        purpose: gatepassForm.purpose,
        outTime: gatepassForm.outTime || 'Now',
        status: isSeniorOrAdmin ? 'Approved' : 'Pending Approval',
      },
      ...prev,
    ]);
    setGatepassForm({ carrier: '', itemRef: '', purpose: '', outTime: '' });
    setIsGatepassModalOpen(false);
  };

  const handleGatepassStatus = (id, status) => {
    if (!isSeniorOrAdmin) return;
    setGatepasses((prev) =>
      prev.map((gp) => (gp.id === id ? { ...gp, status } : gp))
    );
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans">
      <TopNavBar currentModuleName="HR Management" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Access & Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            {isSeniorOrAdmin
              ? 'Senior HR Access — Full attendance, payroll, leave approvals & gatepasses.'
              : 'Junior HR Access — Daily attendance, leave requests & gatepass logging.'}
          </p>
          <span className="text-xs text-neutral-600 bg-white border border-neutral-200 px-3 py-1.5 rounded-xl ml-auto">
            Level: <span className="font-semibold text-neutral-900">{user?.hr_level || role}</span>
          </span>
        </div>

        {/* Clean Tabs */}
        <div className="flex items-center gap-1 border-b border-neutral-200 overflow-x-auto">
          {[
            { key: 'attendance', label: 'Attendance' },
            { key: 'salary', label: 'Salary & Payroll' },
            { key: 'leave', label: 'Leave Requests' },
            { key: 'gatepass', label: 'Gatepasses' },
            { key: 'directory', label: 'Staff Directory' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.key
                  ? 'border-amber-700 text-amber-800'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Attendance */}
        {activeTab === 'attendance' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Daily Showroom Attendance</h2>
                <p className="text-xs text-neutral-500">Mark or review today's staff check-ins</p>
              </div>
              <span className="text-xs text-neutral-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{new Date().toLocaleDateString()}</span>
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Staff Member</th>
                    <th className="py-3 px-4">Check-In</th>
                    <th className="py-3 px-4">Check-Out</th>
                    <th className="py-3 px-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {attendanceRecords.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50/70">
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-neutral-900">{row.name}</div>
                        <div className="text-[11px] text-neutral-500 font-mono">{row.user_id}</div>
                      </td>
                      <td className="py-3.5 px-4 text-neutral-700 font-mono">{row.checkIn}</td>
                      <td className="py-3.5 px-4 text-neutral-500 font-mono">{row.checkOut}</td>
                      <td className="py-3.5 px-5 text-right">
                        <select
                          value={row.status}
                          onChange={(e) => handleAttendanceChange(row.id, e.target.value)}
                          className="px-2.5 py-1 bg-white border border-neutral-200 rounded-lg text-xs font-medium text-neutral-800 focus:outline-none focus:border-amber-700 cursor-pointer"
                        >
                          <option value="Present">Present</option>
                          <option value="Late">Late</option>
                          <option value="Half-Day">Half-Day</option>
                          <option value="On Leave">On Leave</option>
                          <option value="Absent">Absent</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Salary & Payroll (Senior HR / Admin Only) */}
        {activeTab === 'salary' && (
          !canViewSalary ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-neutral-900">
                Salary & Payroll Restricted
              </h3>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Payroll disbursements and salary structures are accessible only to Senior HR and Store Admin accounts.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">Monthly Salary & Commission</h2>
                  <p className="text-xs text-neutral-500">Base pay, sales commissions, and payout status</p>
                </div>
                <Wallet className="w-4 h-4 text-neutral-400" />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                      <th className="py-3 px-5">Employee</th>
                      <th className="py-3 px-4">Base Pay</th>
                      <th className="py-3 px-4">Commission</th>
                      <th className="py-3 px-4">Deductions</th>
                      <th className="py-3 px-4">Net Payable</th>
                      <th className="py-3 px-5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-xs">
                    {salaryRecords.map((sal) => {
                      const net = sal.base + sal.incentive - sal.deductions;
                      return (
                        <tr key={sal.id} className="hover:bg-neutral-50/70">
                          <td className="py-3.5 px-5">
                            <div className="font-medium text-neutral-900">{sal.name}</div>
                            <div className="text-[11px] text-neutral-500">{sal.designation}</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-neutral-700">
                            {currency}{sal.base.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-emerald-700">
                            +{currency}{sal.incentive.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-neutral-500">
                            -{currency}{sal.deductions.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-semibold text-neutral-900">
                            {currency}{net.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            {sal.status === 'Paid' ? (
                              <span className="text-emerald-700 font-medium">Paid</span>
                            ) : (
                              <button
                                onClick={() => handleMarkSalaryPaid(sal.id)}
                                className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
                              >
                                Mark Paid
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {/* Tab 3: Leave Management */}
        {activeTab === 'leave' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Leave Applications</h2>
                <p className="text-xs text-neutral-500">
                  {isSeniorOrAdmin
                    ? 'Review, approve, or decline staff leave requests'
                    : 'Submit leave requests and track approval status'}
                </p>
              </div>
              <button
                onClick={() => setIsLeaveModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Request Leave</span>
              </button>
            </div>

            <div className="divide-y divide-neutral-100">
              {leaveRequests.map((lv) => (
                <div
                  key={lv.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-neutral-900">{lv.employee}</span>
                      <span className="text-neutral-400">•</span>
                      <span className="text-neutral-600">{lv.type}</span>
                      <span className="text-neutral-400">•</span>
                      <span className="text-neutral-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> {lv.dates} ({lv.days}d)
                      </span>
                    </div>
                    <p className="text-neutral-500 mt-1">{lv.reason}</p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-center">
                    {lv.status === 'Pending' && isSeniorOrAdmin ? (
                      <>
                        <button
                          onClick={() => handleLeaveDecision(lv.id, 'Approved')}
                          className="px-3 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" /> Approve
                        </button>
                        <button
                          onClick={() => handleLeaveDecision(lv.id, 'Rejected')}
                          className="px-3 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium cursor-pointer"
                        >
                          Decline
                        </button>
                      </>
                    ) : (
                      <span
                        className={`text-xs font-medium ${
                          lv.status === 'Approved'
                            ? 'text-emerald-700'
                            : lv.status === 'Rejected'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {lv.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Digital Gatepasses */}
        {activeTab === 'gatepass' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Showroom Gatepass Register</h2>
                <p className="text-xs text-neutral-500">
                  Track staff & vault items taken outside for hallmarking, home trials, or workshops
                </p>
              </div>
              <button
                onClick={() => setIsGatepassModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>Log Gatepass</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Pass ID</th>
                    <th className="py-3 px-4">Carrier</th>
                    <th className="py-3 px-4">Item / Parcel</th>
                    <th className="py-3 px-4">Purpose & Time</th>
                    <th className="py-3 px-5 text-right">Status / Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {gatepasses.map((gp) => (
                    <tr key={gp.id} className="hover:bg-neutral-50/70">
                      <td className="py-3.5 px-5 font-mono font-medium text-neutral-900">{gp.id}</td>
                      <td className="py-3.5 px-4 text-neutral-800">{gp.carrier}</td>
                      <td className="py-3.5 px-4 text-neutral-700">{gp.itemRef}</td>
                      <td className="py-3.5 px-4">
                        <div className="text-neutral-700">{gp.purpose}</div>
                        <div className="text-[11px] text-neutral-400">Out: {gp.outTime}</div>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {gp.status === 'Pending Approval' && isSeniorOrAdmin ? (
                          <button
                            onClick={() => handleGatepassStatus(gp.id, 'Approved')}
                            className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer"
                          >
                            Approve Pass
                          </button>
                        ) : gp.status === 'Approved' && isSeniorOrAdmin ? (
                          <button
                            onClick={() => handleGatepassStatus(gp.id, 'Returned')}
                            className="px-3 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium cursor-pointer"
                          >
                            Mark Returned
                          </button>
                        ) : (
                          <span
                            className={`text-xs font-medium ${
                              gp.status === 'Returned'
                                ? 'text-neutral-500'
                                : gp.status === 'Approved'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {gp.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 5: Staff Directory (View-Only Roster) */}
        {activeTab === 'directory' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100">
              <h2 className="text-sm font-semibold text-neutral-900">Showroom Staff Directory</h2>
              <p className="text-xs text-neutral-500">
                To change roles or permissions, use the Admin Panel.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Name</th>
                    <th className="py-3 px-4">User ID</th>
                    <th className="py-3 px-4">Designation</th>
                    <th className="py-3 px-4">HR Level</th>
                    <th className="py-3 px-5 text-right">Contact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {loadingStaff ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-neutral-400">
                        Loading directory...
                      </td>
                    </tr>
                  ) : (
                    staffList.map((st) => (
                      <tr key={st.id} className="hover:bg-neutral-50/70">
                        <td className="py-3.5 px-5 font-medium text-neutral-900">{st.full_name}</td>
                        <td className="py-3.5 px-4 font-mono text-neutral-600">{st.user_id}</td>
                        <td className="py-3.5 px-4 text-neutral-600">{st.designation || 'Showroom Staff'}</td>
                        <td className="py-3.5 px-4 text-neutral-700">{st.hr_level || 'NONE'}</td>
                        <td className="py-3.5 px-5 text-right text-neutral-500">{st.phone || st.email || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Request Leave Modal */}
      {isLeaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Submit Leave Request</h3>
              <button onClick={() => setIsLeaveModalOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateLeave} className="pt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Employee Name</label>
                <input
                  type="text"
                  value={leaveForm.employee}
                  onChange={(e) => setLeaveForm({ ...leaveForm, employee: e.target.value })}
                  placeholder={user?.full_name || 'Employee Name'}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Leave Type</label>
                  <select
                    value={leaveForm.type}
                    onChange={(e) => setLeaveForm({ ...leaveForm, type: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    <option value="Casual Leave">Casual Leave</option>
                    <option value="Sick Leave">Sick Leave</option>
                    <option value="Earned Leave">Earned Leave</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Days</label>
                  <input
                    type="number"
                    min="1"
                    value={leaveForm.days}
                    onChange={(e) => setLeaveForm({ ...leaveForm, days: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Dates *</label>
                <input
                  type="text"
                  required
                  value={leaveForm.dates}
                  onChange={(e) => setLeaveForm({ ...leaveForm, dates: e.target.value })}
                  placeholder="e.g. 20 Dec – 22 Dec"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setIsLeaveModalOpen(false)} className="px-4 py-2 text-neutral-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Gatepass Modal */}
      {isGatepassModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Log Showroom Gatepass</h3>
              <button onClick={() => setIsGatepassModalOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateGatepass} className="pt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Carrier / Staff Name</label>
                <input
                  type="text"
                  value={gatepassForm.carrier}
                  onChange={(e) => setGatepassForm({ ...gatepassForm, carrier: e.target.value })}
                  placeholder={user?.full_name || 'Staff Member'}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Item / Vault Reference *</label>
                <input
                  type="text"
                  required
                  value={gatepassForm.itemRef}
                  onChange={(e) => setGatepassForm({ ...gatepassForm, itemRef: e.target.value })}
                  placeholder="e.g. 18K Solitaire Ring (JWL-DIA-002)"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Purpose *</label>
                <input
                  type="text"
                  required
                  value={gatepassForm.purpose}
                  onChange={(e) => setGatepassForm({ ...gatepassForm, purpose: e.target.value })}
                  placeholder="e.g. Hallmarking center or VIP trial"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Departure Time</label>
                <input
                  type="text"
                  value={gatepassForm.outTime}
                  onChange={(e) => setGatepassForm({ ...gatepassForm, outTime: e.target.value })}
                  placeholder="e.g. 04:00 PM"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setIsGatepassModalOpen(false)} className="px-4 py-2 text-neutral-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                  {isSeniorOrAdmin ? 'Issue Approved Gatepass' : 'Submit for Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
