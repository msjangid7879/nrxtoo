import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Phone,
  Lock,
  Clock,
  Calendar,
  LogOut,
  CheckCircle2,
  Building2,
  User,
  FileText,
  MessageSquare,
  Send,
  Plus,
} from 'lucide-react';
import { MasterSelect } from '../../components/MasterSelect.jsx';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const FamilyPortalPage = () => {
  const navigate = useNavigate();
  const [token, setToken] = useState(() => localStorage.getItem('family_token') || '');
  const [employee, setEmployee] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [gatepasses, setGatepasses] = useState([]);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('family_token')));

  // Login form
  const [mobileNumber, setMobileNumber] = useState('');
  const [pin, setPin] = useState('');
  const [shopChoices, setShopChoices] = useState([]);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // Active tab
  const [activeTab, setActiveTab] = useState('attendance');
  const [toast, setToast] = useState('');

  // Leave form
  const [leaveForm, setLeaveForm] = useState({
    leave_type: 'Casual Leave',
    from_date: '',
    to_date: '',
    reason: '',
  });

  // Gatepass form
  const [gatepassForm, setGatepassForm] = useState({
    purpose: 'Parcel / Dispatch',
    out_time: '',
    expected_return_time: '',
    reason: '',
  });
  const [familyMasters, setFamilyMasters] = useState([]);

  // My Chats state
  const [chatRooms, setChatRooms] = useState([]);
  const [chatPerms, setChatPerms] = useState({});
  const [chatStaff, setChatStaff] = useState([]);
  const [selectedChatRoom, setSelectedChatRoom] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [newDmStaffId, setNewDmStaffId] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const fetchDashboard = async (tok = token) => {
    if (!tok) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/family/me`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        localStorage.removeItem('family_token');
        setToken('');
        setEmployee(null);
      } else {
        setEmployee(data.employee);
        setAttendance(data.attendance || []);
        setLeaves(data.leaves || []);
        setGatepasses(data.gatepasses || []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const fetchChats = async (tok = token) => {
    if (!tok) return;
    try {
      const res = await fetch(`${API_BASE}/family/chats/overview`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const data = await res.json();
      if (data.success) {
        setChatRooms(data.rooms || []);
        setChatPerms(data.permissions || {});
        setChatStaff(data.directory?.staff || []);
        if (!selectedChatRoom && data.rooms?.length > 0) {
          setSelectedChatRoom(data.rooms[0]);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (token) {
      fetchDashboard(token);
      fetchChats(token);
      fetch(`${API_BASE}/family/masters`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.success && Array.isArray(data.masters)) setFamilyMasters(data.masters);
        })
        .catch(() => {});
    }
  }, [token]);

  useEffect(() => {
    if (!token || !selectedChatRoom) return;
    fetch(`${API_BASE}/family/chats/rooms/${selectedChatRoom.id}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setChatMessages(data.messages || []);
      })
      .catch(() => {});
  }, [token, selectedChatRoom?.id]);

  const handleSendFamilyChat = async (e) => {
    e.preventDefault();
    if (!selectedChatRoom || !chatInput.trim()) return;
    const res = await fetch(`${API_BASE}/family/chats/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ room_id: selectedChatRoom.id, body: chatInput }),
    });
    const data = await res.json();
    if (data.success) {
      setChatMessages((prev) => [...prev, data.message]);
      setChatInput('');
      fetchChats();
    } else {
      showToast(data.message || 'Could not send message.');
    }
  };

  const handleStartFamilyDm = async (e) => {
    e.preventDefault();
    if (!newDmStaffId) return;
    const st = chatStaff.find((s) => String(s.id) === String(newDmStaffId));
    if (!st) return;
    const res = await fetch(`${API_BASE}/family/chats/rooms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        room_type: 'direct',
        participants: [
          {
            participant_type: 'staff',
            participant_id: String(st.id),
            display_name: st.full_name,
            role_label: st.role,
          },
        ],
      }),
    });
    const data = await res.json();
    if (data.success) {
      setChatRooms((prev) => [data.room, ...prev]);
      setSelectedChatRoom(data.room);
      setNewDmStaffId('');
    } else {
      showToast(data.message || 'Cannot start chat.');
    }
  };

  const handleLogin = async (e, selectedShopId = null) => {
    if (e) e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    try {
      const res = await fetch(`${API_BASE}/family/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile_number: mobileNumber,
          pin,
          shop_id: selectedShopId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setLoginError(data.message || 'Invalid credentials.');
        return;
      }
      if (data.requires_shop_selection) {
        setShopChoices(data.shops || []);
        return;
      }
      localStorage.setItem('family_token', data.token);
      setToken(data.token);
      setEmployee(data.employee);
      setShopChoices([]);
    } catch {
      setLoginError('Unable to sign in. Please try again.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('family_token');
    setToken('');
    setEmployee(null);
    setAttendance([]);
    setLeaves([]);
    setGatepasses([]);
    navigate('/', { replace: true });
  };

  const handleCheckIn = async () => {
    const res = await fetch(`${API_BASE}/family/attendance/check-in`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (data.success) {
      showToast('Checked in for today.');
      fetchDashboard();
    }
  };

  const handleCheckOut = async () => {
    const res = await fetch(`${API_BASE}/family/attendance/check-out`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (data.success) {
      showToast('Checked out for today.');
      fetchDashboard();
    } else {
      showToast(data.message || 'Could not check out.');
    }
  };

  const handleLeaveSubmit = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/family/leaves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(leaveForm),
    });
    const data = await res.json();
    if (data.success) {
      setLeaveForm({ leave_type: 'Casual Leave', from_date: '', to_date: '', reason: '' });
      showToast('Leave request submitted.');
      fetchDashboard();
    }
  };

  const handleGatepassSubmit = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/family/gatepasses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(gatepassForm),
    });
    const data = await res.json();
    if (data.success) {
      setGatepassForm({ purpose: 'Parcel / Dispatch', out_time: '', expected_return_time: '', reason: '' });
      showToast('Gatepass request submitted.');
      fetchDashboard();
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center text-xs text-neutral-500">
        Loading Family Portal...
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="bg-white border border-neutral-200 rounded-2xl max-w-sm w-full p-6 space-y-5">
          <div className="text-center space-y-1">
            <div className="w-10 h-10 rounded-xl bg-amber-700 text-white flex items-center justify-center mx-auto font-semibold text-sm">
              F
            </div>
            <h1 className="text-lg font-semibold text-neutral-900">Family Portal</h1>
            <p className="text-xs text-neutral-500">Employee Self-Service • Attendance, Leaves &amp; Gatepasses</p>
          </div>

          {loginError && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {loginError}
            </div>
          )}

          {shopChoices.length > 0 ? (
            <div className="space-y-3">
              <p className="text-xs font-medium text-neutral-700">Select your shop to continue:</p>
              <div className="space-y-2">
                {shopChoices.map((s) => (
                  <button
                    key={s.shop_id}
                    type="button"
                    onClick={() => handleLogin(null, s.shop_id)}
                    className="w-full p-3 text-left border border-neutral-200 rounded-xl hover:border-amber-700 hover:bg-amber-50/40 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-neutral-900 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-amber-700" />
                      {s.shop_name}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">{s.designation}</div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShopChoices([])}
                className="w-full text-xs text-neutral-500 hover:underline cursor-pointer"
              >
                Back to login
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => handleLogin(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Mobile Number *</label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 9876543210"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Password / PIN *</label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    placeholder="Enter PIN or password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-50"
              >
                {loginLoading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayAtt = attendance.find((a) => String(a.att_date).slice(0, 10) === todayStr);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center font-semibold text-sm">
              F
            </div>
            <div>
              <h1 className="text-sm font-semibold text-neutral-900">{employee.shop_name}</h1>
              <p className="text-[11px] text-neutral-500">Family • Employee Self-Service</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-50 border border-neutral-200 text-xs">
              <User className="w-3.5 h-3.5 text-amber-700" />
              <span className="font-medium text-neutral-900">{employee.full_name}</span>
              <span className="text-neutral-400">•</span>
              <span className="text-neutral-500">{employee.designation}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {toast && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {toast}
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
          {[
            { id: 'attendance', label: 'My Attendance', icon: Clock },
            { id: 'leaves', label: 'My Leaves', icon: Calendar },
            { id: 'gatepasses', label: 'My Gatepasses', icon: FileText },
            { id: 'chats', label: 'My Chats', icon: MessageSquare },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                activeTab === id
                  ? 'bg-amber-700 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab 1: My Attendance */}
        {activeTab === 'attendance' && (
          <div className="space-y-6">
            <div className="bg-white border border-neutral-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Today&apos;s Attendance</h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {todayAtt?.check_in
                    ? `Checked in at ${new Date(todayAtt.check_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${
                        todayAtt.check_out
                          ? ` • Checked out at ${new Date(todayAtt.check_out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : ''
                      }`
                    : 'You have not checked in yet today.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCheckIn}
                  disabled={Boolean(todayAtt?.check_in)}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-40"
                >
                  Check In
                </button>
                <button
                  type="button"
                  onClick={handleCheckOut}
                  disabled={!todayAtt?.check_in || Boolean(todayAtt?.check_out)}
                  className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-40"
                >
                  Check Out
                </button>
              </div>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">
                Attendance Log (Last 30 Days)
              </div>
              {attendance.length === 0 ? (
                <div className="p-6 text-center text-xs text-neutral-500">No attendance records yet.</div>
              ) : (
                <div className="divide-y divide-neutral-100 text-xs">
                  {attendance.map((att) => (
                    <div key={att.id} className="px-5 py-3 flex items-center justify-between">
                      <span className="font-medium text-neutral-900">
                        {new Date(att.att_date).toLocaleDateString()}
                      </span>
                      <div className="flex items-center gap-4 text-neutral-600">
                        <span>In: {att.check_in ? new Date(att.check_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                        <span>Out: {att.check_out ? new Date(att.check_out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                        <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {att.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: My Leaves */}
        {activeTab === 'leaves' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleLeaveSubmit} className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-5 space-y-3.5 h-fit">
              <h2 className="text-sm font-semibold text-neutral-900">Apply for Leave</h2>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Leave Type</label>
                <MasterSelect
                  moduleKey="hr"
                  masterType="leave_type"
                  forceReadOnly
                  itemsOverride={familyMasters.filter((m) => m.master_type === 'leave_type')}
                  value={leaveForm.leave_type}
                  onChange={(val) => setLeaveForm((p) => ({ ...p, leave_type: val }))}
                  placeholder="Select leave type..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">From Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.from_date}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, from_date: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">To Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.to_date}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, to_date: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Reason</label>
                <textarea
                  rows={3}
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Optional reason..."
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Submit Leave Request
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">
                My Leave Requests
              </div>
              {leaves.length === 0 ? (
                <div className="p-6 text-center text-xs text-neutral-500">No leave requests submitted yet.</div>
              ) : (
                <div className="divide-y divide-neutral-100 text-xs">
                  {leaves.map((lv) => (
                    <div key={lv.id} className="p-4 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-neutral-900">{lv.leave_type}</span>
                        <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-neutral-100 text-neutral-700">
                          {lv.status}
                        </span>
                      </div>
                      <p className="text-neutral-500">
                        {new Date(lv.from_date).toLocaleDateString()} &rarr; {new Date(lv.to_date).toLocaleDateString()}
                      </p>
                      {lv.reason && <p className="text-neutral-600">{lv.reason}</p>}
                      {lv.hr_remarks && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1 rounded">
                          HR: {lv.hr_remarks}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: My Gatepasses */}
        {activeTab === 'gatepasses' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleGatepassSubmit} className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-5 space-y-3.5 h-fit">
              <h2 className="text-sm font-semibold text-neutral-900">Request Gatepass</h2>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Purpose</label>
                <MasterSelect
                  moduleKey="family"
                  masterType="gatepass_purpose"
                  forceReadOnly
                  itemsOverride={familyMasters.filter((m) => m.master_type === 'gatepass_purpose')}
                  value={gatepassForm.purpose}
                  onChange={(val) => setGatepassForm((p) => ({ ...p, purpose: val }))}
                  placeholder="Select purpose..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Out Time *</label>
                  <input
                    type="time"
                    required
                    value={gatepassForm.out_time}
                    onChange={(e) => setGatepassForm((p) => ({ ...p, out_time: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Expected Return *</label>
                  <input
                    type="time"
                    required
                    value={gatepassForm.expected_return_time}
                    onChange={(e) => setGatepassForm((p) => ({ ...p, expected_return_time: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Reason / Details</label>
                <textarea
                  rows={3}
                  value={gatepassForm.reason}
                  onChange={(e) => setGatepassForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Optional details..."
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Submit Gatepass
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-neutral-100 text-xs font-semibold text-neutral-900">
                My Gatepasses
              </div>
              {gatepasses.length === 0 ? (
                <div className="p-6 text-center text-xs text-neutral-500">No gatepasses requested yet.</div>
              ) : (
                <div className="divide-y divide-neutral-100 text-xs">
                  {gatepasses.map((gp) => (
                    <div key={gp.id} className="p-4 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-neutral-900">{gp.purpose}</span>
                        <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-neutral-100 text-neutral-700">
                          {gp.status}
                        </span>
                      </div>
                      <p className="text-neutral-500">
                        Out: {gp.out_time} &rarr; Return: {gp.expected_return_time}
                      </p>
                      {gp.reason && <p className="text-neutral-600">{gp.reason}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        {/* Tab 4: My Chats */}
        {activeTab === 'chats' && (
          <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[460px]">
            <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-neutral-200 flex flex-col">
              <form onSubmit={handleStartFamilyDm} className="p-3 border-b border-neutral-100 flex gap-1.5">
                <select
                  value={newDmStaffId}
                  onChange={(e) => setNewDmStaffId(e.target.value)}
                  className="flex-1 px-2 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="">Message HR / Manager / Staff...</option>
                  {chatStaff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} ({st.role})
                    </option>
                  ))}
                </select>
                <button type="submit" className="p-1.5 bg-amber-700 text-white rounded-lg cursor-pointer" title="Start Chat">
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
              {!chatPerms.allow_employee_to_client_dm && (
                <div className="px-3 py-1.5 bg-neutral-50 border-b border-neutral-100 text-[10px] text-neutral-500">
                  Policy: Direct Employee-to-Client DMs are restricted.
                </div>
              )}
              <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
                {chatRooms.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-400">No chats yet.</div>
                ) : (
                  chatRooms.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedChatRoom(r)}
                      className={`w-full p-3 text-left text-xs hover:bg-neutral-50 cursor-pointer ${
                        selectedChatRoom?.id === r.id ? 'bg-amber-50/50 font-semibold' : ''
                      }`}
                    >
                      <div className="text-neutral-900 truncate">{r.name}</div>
                      <div className="text-[11px] text-neutral-400 truncate">{r.last_message || 'No messages'}</div>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="md:col-span-8 flex flex-col">
              {!selectedChatRoom ? (
                <div className="flex-1 flex items-center justify-center text-xs text-neutral-400 p-6">
                  Select a conversation or start a new chat.
                </div>
              ) : (
                <>
                  <div className="px-4 py-3 border-b border-neutral-100 text-xs font-semibold text-neutral-900">
                    {selectedChatRoom.name}
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-2.5 max-h-[340px] bg-neutral-50/40">
                    {chatMessages.map((m) => (
                      <div key={m.id} className="bg-white border border-neutral-200 rounded-xl p-2.5 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-neutral-400 mb-0.5">
                          <span className="font-semibold text-neutral-700">{m.sender_name} ({m.sender_role})</span>
                          <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="text-neutral-800">{m.body}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendFamilyChat} className="p-3 border-t border-neutral-200 flex gap-2">
                    <input
                      type="text"
                      placeholder="Write a message..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs border border-neutral-200 rounded-xl"
                    />
                    <button type="submit" className="px-4 py-2 bg-amber-700 text-white text-xs font-medium rounded-xl inline-flex items-center gap-1 cursor-pointer">
                      <Send className="w-3.5 h-3.5" /> Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
