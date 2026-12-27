import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Plus,
  Search,
  Send,
  Users,
  Shield,
  Flag,
  X,
  Tag,
  Lock,
  Bell,
  CheckCheck,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Zap,
  ExternalLink,
} from 'lucide-react';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { ApprovalGateCard } from '../../components/ApprovalGateCard.jsx';
import { WORKSPACE_ALERTS_REFRESH_EVENT } from '../../components/NotificationBellMenu.jsx';

export const ChatsModulePage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isAdmin: isPermAdmin, canTab, canAnyTab } = useModulePermissions('chats');
  const isAdmin = isPermAdmin || canTab('channels', 'update');
  const canCreateRoom = canAnyTab(['threads', 'channels'], 'create');

  const [rooms, setRooms] = useState([]);
  const [permissions, setPermissions] = useState({});
  const [directory, setDirectory] = useState({ staff: [], clients: [] });
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'group' | 'direct' | 'flagged'
  const [search, setSearch] = useState('');

  // Composer
  const [msgBody, setMsgBody] = useState('');
  const [refTag, setRefTag] = useState('');
  const [sending, setSending] = useState(false);

  // Modals
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatType, setNewChatType] = useState('direct');
  const [groupName, setGroupName] = useState('');
  const [announcementOnly, setAnnouncementOnly] = useState(false);
  const [selectedParticipants, setSelectedParticipants] = useState([]);
  const [createError, setCreateError] = useState('');

  const [permModalOpen, setPermModalOpen] = useState(false);
  const [workspaceAlerts, setWorkspaceAlerts] = useState({
    notifications: [],
    approvals: [],
    unread_count: 0,
    pending_approvals_count: 0,
  });
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [alertsTab, setAlertsTab] = useState('approvals'); // 'approvals' | 'alerts'

  const loadWorkspaceAlerts = () => {
    apiRequest('/fms/workspace-alerts')
      .then((res) => {
        if (res.success) {
          setWorkspaceAlerts({
            notifications: res.notifications || [],
            approvals: res.approvals || [],
            unread_count: res.unread_count || 0,
            pending_approvals_count: res.pending_approvals_count || 0,
          });
          if ((res.pending_approvals_count || 0) > 0) {
            setAlertsExpanded(true);
          }
        }
      })
      .catch(() => {});
  };

  const loadOverview = () => {
    loadWorkspaceAlerts();
    apiRequest('/chats/overview')
      .then((res) => {
        if (res.success) {
          setRooms(res.rooms || []);
          setPermissions(res.permissions || {});
          setDirectory(res.directory || { staff: [], clients: [] });
          if (!selectedRoom && res.rooms?.length > 0) {
            setSelectedRoom(res.rooms[0]);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadOverview();
    const onAlertsRefresh = () => loadWorkspaceAlerts();
    window.addEventListener(WORKSPACE_ALERTS_REFRESH_EVENT, onAlertsRefresh);
    return () => window.removeEventListener(WORKSPACE_ALERTS_REFRESH_EVENT, onAlertsRefresh);
  }, []);

  useEffect(() => {
    if (!selectedRoom) return;
    apiRequest(`/chats/rooms/${selectedRoom.id}/messages`)
      .then((res) => {
        if (res.success) setMessages(res.messages || []);
      })
      .catch(() => {});
  }, [selectedRoom?.id]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (filter === 'group' && r.room_type !== 'group') return false;
      if (filter === 'direct' && r.room_type !== 'direct') return false;
      if (filter === 'flagged' && !(r.flagged_count > 0)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!(r.name || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [rooms, filter, search]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!selectedRoom || !msgBody.trim()) return;
    setSending(true);
    try {
      const res = await apiRequest('/chats/messages', {
        method: 'POST',
        body: JSON.stringify({
          room_id: selectedRoom.id,
          body: msgBody,
          ref_tag: refTag,
        }),
      });
      if (res.success) {
        setMessages((prev) => [...prev, res.message]);
        setMsgBody('');
        setRefTag('');
        loadOverview();
      }
    } catch (err) {
      alert(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleFlagMessage = async (msgId) => {
    try {
      const res = await apiRequest(`/chats/messages/${msgId}/flag`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Escalated for Admin review' }),
      });
      if (res.success) {
        setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
        loadOverview();
      }
    } catch {
      // ignore
    }
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    setCreateError('');
    try {
      const res = await apiRequest('/chats/rooms', {
        method: 'POST',
        body: JSON.stringify({
          room_type: newChatType,
          name: groupName,
          announcement_only: announcementOnly,
          participants: selectedParticipants,
        }),
      });
      if (res.success) {
        setNewChatOpen(false);
        setSelectedParticipants([]);
        setGroupName('');
        setRooms((prev) => [res.room, ...prev]);
        setSelectedRoom(res.room);
      }
    } catch (err) {
      setCreateError(err.message || 'Unable to start chat.');
    }
  };

  const handleTogglePermission = async (key) => {
    try {
      const res = await apiRequest('/chats/permissions', {
        method: 'PUT',
        body: JSON.stringify({ [key]: !permissions[key] }),
      });
      if (res.success) setPermissions(res.permissions);
    } catch {
      // ignore
    }
  };

  const toggleParticipant = (pObj) => {
    if (newChatType === 'direct') {
      setSelectedParticipants([pObj]);
      return;
    }
    const exists = selectedParticipants.some(
      (x) => x.participant_id === pObj.participant_id && x.participant_type === pObj.participant_type
    );
    setSelectedParticipants((prev) =>
      exists
        ? prev.filter((x) => !(x.participant_id === pObj.participant_id && x.participant_type === pObj.participant_type))
        : [...prev, pObj]
    );
  };

  const [chatTab, setChatTab] = useState('threads');

  const pendingApprovals = useMemo(
    () => (workspaceAlerts.approvals || []).filter((g) => g.status === 'PENDING'),
    [workspaceAlerts.approvals]
  );

  const handleDecideGate = async (gateId, decision, remarks) => {
    const res = await apiRequest(`/fms/approvals/${gateId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, remarks }),
    });
    if (res.success) {
      loadOverview();
      window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
    }
  };

  const handleMarkAllAlertsRead = async () => {
    await apiRequest('/fms/notifications/read-all', { method: 'POST' }).catch(() => {});
    loadWorkspaceAlerts();
    window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
  };

  const handleOpenAlert = async (notif) => {
    if (!notif.is_read) {
      await apiRequest(`/fms/notifications/${notif.id}/read`, { method: 'POST' }).catch(() => {});
      loadWorkspaceAlerts();
      window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
    }
    if (notif.deep_link) {
      navigate(notif.deep_link);
    }
  };

  return (
    <ModuleShell
      moduleName="Chats"
      navItems={MODULE_NAV_CONFIG.chats}
      activeTab={chatTab}
      onTabChange={(t) => {
        setChatTab(t);
        if (t === 'channels') setFilter('group');
        else if (t === 'threads') setFilter('all');
      }}
    >

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-4">
        {/* Workflow Alerts & Pending Approvals Drawer Strip */}
        <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setAlertsExpanded((v) => !v)}
            className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-neutral-50/70 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-neutral-900 flex items-center gap-2">
                  <span>Workflow Alerts &amp; Pending Approvals</span>
                  {pendingApprovals.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                      {pendingApprovals.length} Pending Approval
                    </span>
                  )}
                  {workspaceAlerts.unread_count > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                      {workspaceAlerts.unread_count} Unread
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-neutral-500">
                  Review FMS confirmation gates and automation alerts directly inside Chats.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <span>{alertsExpanded ? 'Hide' : 'Open'}</span>
              {alertsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </button>

          {alertsExpanded && (
            <div className="border-t border-neutral-100 px-4 py-3.5 bg-neutral-50/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAlertsTab('approvals')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-medium cursor-pointer border ${
                      alertsTab === 'approvals'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    Pending Approvals ({pendingApprovals.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlertsTab('alerts')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-medium cursor-pointer border ${
                      alertsTab === 'alerts'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    Alerts ({(workspaceAlerts.notifications || []).length})
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {workspaceAlerts.unread_count > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllAlertsRead}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Mark All Read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/fms?tab=approvals')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Open Full Queue</span>
                  </button>
                </div>
              </div>

              {alertsTab === 'approvals' ? (
                pendingApprovals.length === 0 ? (
                  <div className="text-center py-4 text-xs text-neutral-400">No record</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-0.5">
                    {pendingApprovals.map((gate) => (
                      <ApprovalGateCard
                        key={gate.id}
                        gate={gate}
                        compact
                        onDecide={handleDecideGate}
                        onOpenLink={(link) => navigate(link)}
                      />
                    ))}
                  </div>
                )
              ) : (workspaceAlerts.notifications || []).length === 0 ? (
                <div className="text-center py-4 text-xs text-neutral-400">No record</div>
              ) : (
                <div className="divide-y divide-neutral-200/70 bg-white border border-neutral-200 rounded-xl max-h-64 overflow-y-auto">
                  {(workspaceAlerts.notifications || []).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleOpenAlert(n)}
                      className={`w-full px-3.5 py-2.5 text-left hover:bg-neutral-50 flex items-start justify-between gap-2 cursor-pointer ${
                        !n.is_read ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 flex items-center gap-1.5">
                          {!n.is_read && <span className="w-1.5 h-1.5 rounded-full bg-amber-700 flex-shrink-0" />}
                          <span className="truncate">{n.title}</span>
                        </div>
                        {n.message && <p className="text-[11px] text-neutral-600 line-clamp-1 mt-0.5">{n.message}</p>}
                        {n.ref_tag && <span className="inline-block text-[10px] font-mono text-neutral-400 mt-0.5">{n.ref_tag}</span>}
                      </div>
                      {n.deep_link && <ExternalLink className="w-3.5 h-3.5 text-amber-700 flex-shrink-0 mt-0.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Internal team channels, direct messages, and policy-controlled client escalations.
          </p>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setPermModalOpen(true)}
                className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-amber-700" />
                <span>Chat Permissions</span>
              </button>
            )}
            {canCreateRoom && (
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setSelectedParticipants([]);
                  setNewChatOpen(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Chat / Group</span>
              </button>
            )}
          </div>
        </div>

        {/* Split-View Messenger */}
        <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
          {/* Left Sidebar */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-neutral-200 flex flex-col">
            <div className="p-3.5 border-b border-neutral-100 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search chats..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="flex gap-1 text-[11px]">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'group', label: 'Groups' },
                  { id: 'direct', label: 'Direct' },
                  { id: 'flagged', label: 'Flagged' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                      filter === f.id ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'text-neutral-500 hover:bg-neutral-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
              {filteredRooms.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-400">No conversations found.</div>
              ) : (
                filteredRooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRoom(r)}
                    className={`w-full p-3.5 text-left hover:bg-neutral-50 transition-colors cursor-pointer ${
                      selectedRoom?.id === r.id ? 'bg-amber-50/50' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-neutral-900 truncate flex items-center gap-1.5">
                        {r.room_type === 'group' ? <Users className="w-3.5 h-3.5 text-amber-700" /> : <MessageSquare className="w-3.5 h-3.5 text-neutral-400" />}
                        {r.name}
                      </span>
                      {r.flagged_count > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] bg-red-50 text-red-700 border border-red-200 rounded-full">
                          {r.flagged_count} Flagged
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 truncate mt-1">
                      {r.last_message || 'No messages yet'}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Main Chat Pane */}
          <div className="lg:col-span-8 flex flex-col">
            {!selectedRoom ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-neutral-400">
                <MessageSquare className="w-8 h-8 text-neutral-300 mb-2" />
                Select a conversation or start a new chat.
              </div>
            ) : (
              <>
                <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                      {selectedRoom.name}
                      {selectedRoom.announcement_only && (
                        <span className="px-2 py-0.5 text-[10px] bg-neutral-100 text-neutral-600 rounded-full inline-flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Announcement
                        </span>
                      )}
                    </h2>
                    <p className="text-[11px] text-neutral-500">
                      {(selectedRoom.participants || []).map((p) => p.display_name).join(', ')}
                    </p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-neutral-50/40 max-h-[380px]">
                  {messages.map((m) => {
                    const isMe = String(m.sender_id) === String(user?.userId || user?.id);
                    const isAutomation = m.sender_type === 'system' || m.sender_id === 'fms-automation' || m.sender_role === 'SYSTEM';
                    return (
                      <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs border ${
                            m.is_flagged
                              ? 'bg-red-50 border-red-200 text-neutral-900'
                              : isAutomation
                                ? 'bg-amber-50/70 border-amber-200 text-neutral-900'
                                : isMe
                                  ? 'bg-amber-700 text-white border-amber-700'
                                  : 'bg-white border-neutral-200 text-neutral-900'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1">
                            <span className={`text-[10px] font-semibold inline-flex items-center gap-1 ${isMe && !m.is_flagged ? 'text-amber-100' : isAutomation ? 'text-amber-800' : 'text-neutral-500'}`}>
                              {isAutomation && <Zap className="w-3 h-3 text-amber-700" />}
                              <span>{m.sender_name} ({m.sender_role})</span>
                            </span>
                            {!m.is_flagged && (
                              <button
                                type="button"
                                onClick={() => handleFlagMessage(m.id)}
                                title="Flag to Admin"
                                className={`opacity-60 hover:opacity-100 cursor-pointer ${isMe ? 'text-white' : 'text-neutral-400 hover:text-red-600'}`}
                              >
                                <Flag className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {m.ref_tag && (
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono mb-1 ${isMe && !m.is_flagged ? 'bg-amber-800 text-amber-100' : 'bg-neutral-100 text-neutral-700'}`}>
                              <Tag className="w-2.5 h-2.5" /> {m.ref_tag}
                            </span>
                          )}
                          <p className="whitespace-pre-wrap">{m.body}</p>
                          {m.is_flagged && (
                            <p className="text-[10px] text-red-700 font-medium mt-1">
                              Flagged: {m.flagged_reason}
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] text-neutral-400 mt-0.5 px-1">
                          {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={handleSendMessage} className="p-3.5 border-t border-neutral-200 bg-white space-y-2">
                  <div className="flex flex-wrap gap-2 items-center">
                    <div className="w-44">
                      <MasterSelect
                        moduleKey="chats"
                        masterType="chat_ref_tag"
                        allowEmpty
                        emptyLabel="No Tag"
                        value={refTag}
                        onChange={(val) => setRefTag(val)}
                        placeholder="Quick Ref Tag..."
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Or custom ref (SKU, INV-...)"
                      value={refTag}
                      onChange={(e) => setRefTag(e.target.value)}
                      className="w-48 px-2.5 py-1.5 text-[11px] border border-neutral-200 rounded-lg font-mono focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Write a message..."
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                    />
                    <button
                      type="submit"
                      disabled={
                        sending ||
                        !(selectedRoom?.room_type === 'group' ? canTab('channels', 'create') : canTab('threads', 'create'))
                      }
                      className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      </main>

      {/* New Chat / Group Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">Start New Chat or Group</h3>
              <button type="button" onClick={() => setNewChatOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRoom} className="p-5 space-y-4 text-xs">
              {createError && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700">
                  {createError}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNewChatType('direct');
                    setSelectedParticipants([]);
                  }}
                  className={`flex-1 py-2 rounded-lg font-medium border cursor-pointer ${
                    newChatType === 'direct' ? 'bg-amber-50 border-amber-700 text-amber-800' : 'border-neutral-200 text-neutral-600'
                  }`}
                >
                  Direct Message
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewChatType('group');
                    setSelectedParticipants([]);
                  }}
                  className={`flex-1 py-2 rounded-lg font-medium border cursor-pointer ${
                    newChatType === 'group' ? 'bg-amber-50 border-amber-700 text-amber-800' : 'border-neutral-200 text-neutral-600'
                  }`}
                >
                  Group Chat
                </button>
              </div>

              {newChatType === 'group' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    required
                    placeholder="Group Name (e.g. Bridal QC Team)"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
                  />
                  <label className="inline-flex items-center gap-2 text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={announcementOnly}
                      onChange={(e) => setAnnouncementOnly(e.target.checked)}
                    />
                    Announcement-only (Admins &amp; Managers only)
                  </label>
                </div>
              )}

              <div className="max-h-52 overflow-y-auto border border-neutral-200 rounded-xl divide-y divide-neutral-100">
                <div className="px-3 py-1.5 bg-neutral-50 text-[10px] font-semibold uppercase text-neutral-500">Staff</div>
                {(directory.staff || []).map((st) => {
                  const pObj = {
                    participant_type: 'staff',
                    participant_id: String(st.id),
                    display_name: st.full_name,
                    role_label: st.role,
                  };
                  const checked = selectedParticipants.some((x) => x.participant_id === pObj.participant_id && x.participant_type === 'staff');
                  return (
                    <label key={st.id} className="flex items-center justify-between px-3 py-2 hover:bg-neutral-50 cursor-pointer">
                      <span>{st.full_name} <span className="text-neutral-400">({st.role})</span></span>
                      <input type="checkbox" checked={checked} onChange={() => toggleParticipant(pObj)} />
                    </label>
                  );
                })}
                {(directory.clients || []).length > 0 && (
                  <>
                    <div className="px-3 py-1.5 bg-neutral-50 text-[10px] font-semibold uppercase text-neutral-500">Online Clients</div>
                    {(directory.clients || []).map((cl) => {
                      const pObj = {
                        participant_type: 'client',
                        participant_id: String(cl.id),
                        display_name: cl.full_name,
                        role_label: 'CLIENT',
                      };
                      const checked = selectedParticipants.some((x) => x.participant_id === pObj.participant_id && x.participant_type === 'client');
                      return (
                        <label key={cl.id} className="flex items-center justify-between px-3 py-2 hover:bg-neutral-50 cursor-pointer">
                          <span>{cl.full_name} <span className="text-neutral-400">(Client)</span></span>
                          <input type="checkbox" checked={checked} onChange={() => toggleParticipant(pObj)} />
                        </label>
                      );
                    })}
                  </>
                )}
              </div>

              <button type="submit" className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                Create Chat
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Admin Chat Permissions Modal */}
      {permModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <h3 className="text-sm font-semibold text-neutral-900">Chat Permission Rules</h3>
              <button type="button" onClick={() => setPermModalOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              {[
                { key: 'allow_employee_to_client_dm', label: 'Allow Employee-to-Client Direct Messages' },
                { key: 'allow_employee_to_employee_dm', label: 'Allow Employee-to-Employee Direct Messages' },
                { key: 'allow_client_to_manager', label: 'Allow Client Messages to Managers' },
                { key: 'allow_client_to_admin', label: 'Allow Client Escalation to Admin' },
              ].map((rule) => (
                <label key={rule.key} className="flex items-center justify-between p-2.5 border border-neutral-200 rounded-xl cursor-pointer">
                  <span className="font-medium text-neutral-800">{rule.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[rule.key])}
                    onChange={() => handleTogglePermission(rule.key)}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
