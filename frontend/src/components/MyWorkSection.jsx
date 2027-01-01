import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRightLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  History,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ApprovalGateCard } from './ApprovalGateCard.jsx';
import { WORKSPACE_ALERTS_REFRESH_EVENT } from './NotificationBellMenu.jsx';
import { uploadTaskProofFiles } from '../utils/filesService.js';
import { resolveMediaUrl } from '../utils/imageUrl.js';

const PRIORITY_BADGE = {
  URGENT: 'bg-rose-50 text-rose-700 border-rose-200',
  HIGH: 'bg-amber-50 text-amber-800 border-amber-200',
  NORMAL: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  LOW: 'bg-slate-50 text-slate-600 border-slate-200',
};

const STATUS_BADGE = {
  PENDING_ACCEPTANCE: {
    label: 'Pending Acceptance',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ACCEPTED: {
    label: 'In Progress',
    cls: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  DONE: {
    label: 'Done',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

const SOURCE_BADGE = {
  SYSTEM: { label: 'System Assigned', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  DELEGATED: { label: 'Delegated', cls: 'bg-amber-50/70 text-amber-800 border-amber-200' },
  SELF: { label: 'Personal To-Do', cls: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
};

const formatDateTime = (raw) => {
  if (!raw) return '';
  try {
    return new Date(raw).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(raw);
  }
};

const formatDateOnly = (raw) => {
  if (!raw) return '';
  try {
    return String(raw).slice(0, 10);
  } catch {
    return '';
  }
};

const isTaskOverdue = (task) => {
  if (!task?.due_date || task.status === 'DONE') return false;
  const today = new Date().toISOString().slice(0, 10);
  return String(task.due_date).slice(0, 10) < today;
};

export const MyWorkSection = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('TODO'); // 'TODO' | 'DELEGATION' | 'APPROVALS'
  const [statusFilter, setStatusFilter] = useState('OPEN'); // 'OPEN' | 'PENDING_ACCEPTANCE' | 'ACCEPTED' | 'DONE' | 'ALL'
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    my_todos: [],
    my_delegations: [],
    approvals: [],
    team_users: [],
    summary: {
      pending_acceptance_count: 0,
      accepted_todo_count: 0,
      done_todo_count: 0,
      open_delegation_count: 0,
      done_delegation_count: 0,
      pending_approvals_count: 0,
    },
  });

  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busyTaskId, setBusyTaskId] = useState('');
  const [expandedAuditIds, setExpandedAuditIds] = useState({});

  // Side quick-add Custom My To-Do / Delegate form
  const [showMobileAdd, setShowMobileAdd] = useState(false);
  const [formMode, setFormMode] = useState('TODO'); // 'TODO' | 'DELEGATE'
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPriority, setFormPriority] = useState('NORMAL');
  const [formDueDate, setFormDueDate] = useState('');
  const [formAssigneeId, setFormAssigneeId] = useState('');
  const [isMultiUser, setIsMultiUser] = useState(false);
  const [multiDropdownOpen, setMultiDropdownOpen] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState([]);
  const [requiresPhoto, setRequiresPhoto] = useState(false);
  const [submittingForm, setSubmittingForm] = useState(false);

  // Modals: Mark Done (Remarks + Picture Proof) & Transfer
  const [completeModalTask, setCompleteModalTask] = useState(null);
  const [completeRemarks, setCompleteRemarks] = useState('');
  const [completeError, setCompleteError] = useState('');
  const [completing, setCompleting] = useState(false);

  const [transferModalTask, setTransferModalTask] = useState(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferRemarks, setTransferRemarks] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferring, setTransferring] = useState(false);

  const currentUserId = String(user?.id || user?.userId || '').trim();
  const isAdmin = String(user?.role || '').trim().toUpperCase() === 'ADMIN';

  const notify = useCallback((type, text) => {
    setFeedback({ type, text });
    if (text) {
      setTimeout(() => {
        setFeedback((prev) => (prev.text === text ? { type: '', text: '' } : prev));
      }, 4000);
    }
  }, []);

  const loadMyWork = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/dashboard/my-work');
      if (res?.success) {
        setData({
          my_todos: Array.isArray(res.my_todos) ? res.my_todos : [],
          my_delegations: Array.isArray(res.my_delegations) ? res.my_delegations : [],
          approvals: Array.isArray(res.approvals) ? res.approvals : [],
          team_users: Array.isArray(res.team_users) ? res.team_users : [],
          summary: res.summary || {},
        });
      }
    } catch (err) {
      notify('error', err.message || 'Failed to load My Work');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadMyWork(false);
  }, [loadMyWork]);

  useEffect(() => {
    const onRefresh = () => loadMyWork(true);
    window.addEventListener(WORKSPACE_ALERTS_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(WORKSPACE_ALERTS_REFRESH_EVENT, onRefresh);
  }, [loadMyWork]);

  // Keep side quick-add mode aligned when switching between My To-Do and My Delegation
  const handleSelectTab = (tabKey) => {
    setActiveTab(tabKey);
    if (tabKey === 'TODO') setFormMode('TODO');
    if (tabKey === 'DELEGATION') setFormMode('DELEGATE');
  };

  const filteredTeamUsers = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return (data.team_users || []).filter((u) => {
      if (!q) return true;
      return (
        String(u.full_name || '').toLowerCase().includes(q) ||
        String(u.department || '').toLowerCase().includes(q) ||
        String(u.role || '').toLowerCase().includes(q)
      );
    });
  }, [data.team_users, teamSearch]);

  const toggleMultiUserAssignee = (uid) => {
    setSelectedAssigneeIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      notify('error', 'Please enter a task title.');
      return;
    }
    if (isMultiUser && selectedAssigneeIds.length === 0) {
      notify('error', 'Select at least one user in the Multi-User list.');
      return;
    }
    if (!isMultiUser && formMode === 'DELEGATE' && !formAssigneeId) {
      notify('error', 'Select a teammate to delegate this task to.');
      return;
    }

    setSubmittingForm(true);
    try {
      const payload = {
        title: formTitle.trim(),
        description: formDesc.trim(),
        priority: formPriority,
        due_date: formDueDate || null,
        mode: isMultiUser ? 'DELEGATE' : formMode,
        is_multi_user: isMultiUser,
        assignee_id: !isMultiUser && formMode === 'DELEGATE' ? formAssigneeId : '',
        assignee_ids: isMultiUser ? selectedAssigneeIds : [],
        requires_photo: requiresPhoto,
      };
      const res = await apiRequest('/dashboard/my-work', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        notify('success', res.message || 'Task added cleanly.');
        setFormTitle('');
        setFormDesc('');
        setFormPriority('NORMAL');
        setFormDueDate('');
        setFormAssigneeId('');
        setSelectedAssigneeIds([]);
        setIsMultiUser(false);
        setMultiDropdownOpen(false);
        setRequiresPhoto(false);
        setShowMobileAdd(false);
        await loadMyWork(true);
      }
    } catch (err) {
      notify('error', err.message || 'Could not create task.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleAcceptTask = async (taskId) => {
    setBusyTaskId(taskId);
    try {
      const res = await apiRequest(`/dashboard/my-work/${taskId}/accept`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res?.success) {
        notify('success', 'Task accepted and moved to In Progress.');
        await loadMyWork(true);
      }
    } catch (err) {
      notify('error', err.message || 'Failed to accept task.');
    } finally {
      setBusyTaskId('');
    }
  };

  const handleUploadProofFiles = async (task, fileList) => {
    if (!task || !fileList || fileList.length === 0) return;
    setBusyTaskId(task.id);
    setCompleteError('');
    try {
      const up = await uploadTaskProofFiles({
        files: fileList,
        entityRef: `task-${task.id.slice(0, 18)}`,
      });
      const uploaded = Array.isArray(up?.files) && up.files.length > 0 ? up.files : up?.file ? [up.file] : [];
      if (uploaded.length === 0) {
        throw new Error('Upload returned no saved image.');
      }
      const imagesPayload = uploaded.map((f) => ({
        id: f.id,
        url: f.public_url,
        file_name: f.original_name,
      }));
      const attachRes = await apiRequest(`/dashboard/my-work/${task.id}/proof`, {
        method: 'POST',
        body: JSON.stringify({ images: imagesPayload }),
      });
      if (attachRes?.success) {
        notify('success', `Uploaded ${imagesPayload.length} proof photo(s).`);
        if (completeModalTask && completeModalTask.id === task.id && attachRes.task) {
          setCompleteModalTask(attachRes.task);
        }
        await loadMyWork(true);
      }
    } catch (err) {
      const msg = err.message || 'Failed to upload proof photo.';
      notify('error', msg);
      setCompleteError(msg);
    } finally {
      setBusyTaskId('');
    }
  };

  const openCompleteModal = (task) => {
    setCompleteModalTask(task);
    setCompleteRemarks('');
    setCompleteError('');
  };

  const handleConfirmComplete = async (e) => {
    e.preventDefault();
    if (!completeModalTask) return;
    if (!completeRemarks.trim()) {
      setCompleteError('Completion remarks are mandatory before marking Done.');
      return;
    }
    const existingImgs = Array.isArray(completeModalTask.proof_images)
      ? completeModalTask.proof_images
      : [];
    if (completeModalTask.requires_photo && existingImgs.length === 0) {
      setCompleteError('Picture Required: upload at least one proof photo before marking Done.');
      return;
    }

    setCompleting(true);
    setCompleteError('');
    try {
      const res = await apiRequest(`/dashboard/my-work/${completeModalTask.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ remarks: completeRemarks.trim() }),
      });
      if (res?.success) {
        notify('success', 'Task marked Done with remarks & audit log.');
        setCompleteModalTask(null);
        await loadMyWork(true);
      }
    } catch (err) {
      setCompleteError(err.message || 'Failed to complete task.');
    } finally {
      setCompleting(false);
    }
  };

  const openTransferModal = (task) => {
    setTransferModalTask(task);
    setTransferTargetId('');
    setTransferRemarks('');
    setTransferError('');
  };

  const handleConfirmTransfer = async (e) => {
    e.preventDefault();
    if (!transferModalTask) return;
    if (!transferTargetId) {
      setTransferError('Select a teammate to transfer this task to.');
      return;
    }
    setTransferring(true);
    setTransferError('');
    try {
      const res = await apiRequest(`/dashboard/my-work/${transferModalTask.id}/transfer`, {
        method: 'POST',
        body: JSON.stringify({
          target_assignee_id: transferTargetId,
          remarks: transferRemarks.trim(),
        }),
      });
      if (res?.success) {
        notify('success', res.message || 'Task transferred cleanly.');
        setTransferModalTask(null);
        await loadMyWork(true);
      }
    } catch (err) {
      setTransferError(err.message || 'Failed to transfer task.');
    } finally {
      setTransferring(false);
    }
  };

  const handleDecideApproval = async (gateId, decision, remarks) => {
    try {
      const res = await apiRequest(`/fms/approvals/${gateId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks }),
      });
      if (res?.success) {
        notify('success', `Approval gate marked ${decision}.`);
        window.dispatchEvent(new CustomEvent(WORKSPACE_ALERTS_REFRESH_EVENT));
        await loadMyWork(true);
      }
    } catch (err) {
      notify('error', err.message || 'Failed to process approval.');
    }
  };

  const toggleAudit = (taskId) => {
    setExpandedAuditIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const visibleTasks = useMemo(() => {
    const base = activeTab === 'DELEGATION' ? data.my_delegations : data.my_todos;
    const q = searchQuery.trim().toLowerCase();
    return (base || []).filter((t) => {
      if (statusFilter === 'OPEN' && t.status === 'DONE') return false;
      if (
        ['PENDING_ACCEPTANCE', 'ACCEPTED', 'DONE'].includes(statusFilter) &&
        t.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.description || '').toLowerCase().includes(q) ||
        String(t.assigned_to_name || '').toLowerCase().includes(q) ||
        String(t.assigned_by_name || '').toLowerCase().includes(q)
      );
    });
  }, [activeTab, data.my_delegations, data.my_todos, statusFilter, searchQuery]);

  const todoOpenBadge =
    Number(data.summary?.pending_acceptance_count || 0) +
    Number(data.summary?.accepted_todo_count || 0);
  const delegationOpenBadge = Number(data.summary?.open_delegation_count || 0);
  const approvalsBadge = Number(data.summary?.pending_approvals_count || 0);

  const renderTaskCard = (task) => {
    const statusMeta = STATUS_BADGE[task.status] || STATUS_BADGE.PENDING_ACCEPTANCE;
    const sourceMeta = SOURCE_BADGE[task.task_source] || SOURCE_BADGE.SELF;
    const priorityCls = PRIORITY_BADGE[task.priority] || PRIORITY_BADGE.NORMAL;
    const isAssignee = currentUserId && String(task.assigned_to_id) === currentUserId;
    const isDelegator = currentUserId && String(task.assigned_by_id) === currentUserId;
    const canTransfer = task.status !== 'DONE' && (isAdmin || isAssignee || isDelegator);
    const canUploadPhoto = task.status !== 'DONE' && (isAdmin || isAssignee || isDelegator);
    const proofImgs = Array.isArray(task.proof_images) ? task.proof_images : [];
    const logs = Array.isArray(task.audit_logs) ? task.audit_logs : [];
    const auditOpen = Boolean(expandedAuditIds[task.id]);
    const overdue = isTaskOverdue(task);
    const isBusy = busyTaskId === task.id;

    return (
      <div
        key={task.id}
        className={`rounded-xl border bg-white p-3.5 transition-colors space-y-2.5 ${
          task.status === 'PENDING_ACCEPTANCE'
            ? 'border-amber-300/90'
            : task.status === 'DONE'
            ? 'border-neutral-200 bg-neutral-50/40'
            : 'border-neutral-200'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className={`px-2 py-0.5 rounded-full border font-semibold ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>
              <span className={`px-2 py-0.5 rounded-full border font-medium ${sourceMeta.cls}`}>
                {sourceMeta.label}
              </span>
              <span className={`px-2 py-0.5 rounded-full border font-medium ${priorityCls}`}>
                {task.priority || 'NORMAL'}
              </span>
              {task.is_multi_user && (
                <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-medium inline-flex items-center gap-1">
                  <Users className="w-2.5 h-2.5" />
                  <span>Multi-User</span>
                </span>
              )}
              {task.requires_photo && (
                <span
                  className={`px-2 py-0.5 rounded-full border font-medium inline-flex items-center gap-1 ${
                    proofImgs.length > 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <Camera className="w-2.5 h-2.5" />
                  <span>
                    {proofImgs.length > 0 ? `Photo Proof (${proofImgs.length})` : 'Picture Required'}
                  </span>
                </span>
              )}
              {task.due_date && (
                <span
                  className={`px-2 py-0.5 rounded-full border font-medium inline-flex items-center gap-1 ${
                    overdue
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  }`}
                >
                  <Calendar className="w-2.5 h-2.5" />
                  <span>
                    {overdue ? 'Overdue: ' : 'Due: '}
                    {formatDateOnly(task.due_date)}
                  </span>
                </span>
              )}
            </div>

            <h4
              className={`text-sm font-semibold leading-snug ${
                task.status === 'DONE' ? 'text-neutral-500 line-through' : 'text-neutral-900'
              }`}
            >
              {task.title}
            </h4>
            {task.description && (
              <p className="text-xs text-neutral-500 leading-relaxed">{task.description}</p>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 pt-0.5">
              <span>
                By: <strong className="text-neutral-700">{task.assigned_by_name || 'System'}</strong>
              </span>
              <span>
                Assignee: <strong className="text-neutral-800">{task.assigned_to_name}</strong>
              </span>
              {task.status === 'DONE' && task.completed_at && (
                <span className="text-emerald-700">
                  Done {formatDateTime(task.completed_at)}
                </span>
              )}
            </div>

            {task.status === 'DONE' && task.completion_remarks && (
              <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80 text-[11px] text-emerald-900">
                <span className="font-semibold">Completion Remarks:</span> {task.completion_remarks}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {task.deep_link && (
              <button
                type="button"
                onClick={() => navigate(task.deep_link)}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3 text-amber-700" />
              </button>
            )}

            {task.status === 'PENDING_ACCEPTANCE' && isAssignee && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleAcceptTask(task.id)}
                className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isBusy ? 'Saving...' : 'Accept'}</span>
              </button>
            )}

            {task.status === 'ACCEPTED' && isAssignee && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => openCompleteModal(task)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Mark as Done</span>
              </button>
            )}

            {task.status === 'PENDING_ACCEPTANCE' && isAssignee && (
              <span
                title="Accept the incoming task first before marking Done"
                className="px-2.5 py-1.5 rounded-lg border border-dashed border-neutral-200 bg-neutral-50 text-[10px] font-medium text-neutral-400"
              >
                Accept to Complete
              </span>
            )}

            {canTransfer && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => openTransferModal(task)}
                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowRightLeft className="w-3 h-3 text-neutral-500" />
                <span>Transfer</span>
              </button>
            )}
          </div>
        </div>

        {/* Proof Images Strip + Uploader */}
        {(proofImgs.length > 0 || canUploadPhoto) && (
          <div className="pt-2 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {proofImgs.map((img, i) => (
                <a
                  key={img.id || `${img.url}-${i}`}
                  href={resolveMediaUrl(img.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="group relative w-11 h-11 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100 block"
                  title={img.file_name || 'Proof image'}
                >
                  <img
                    src={resolveMediaUrl(img.url)}
                    alt={img.file_name || 'Proof'}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                </a>
              ))}
              {proofImgs.length === 0 && (
                <span className="text-[11px] text-neutral-400 inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>
                    {task.requires_photo
                      ? 'Picture proof required before completion'
                      : 'No proof images attached'}
                  </span>
                </span>
              )}
            </div>

            {canUploadPhoto && (
              <label className="px-2.5 py-1 rounded-lg border border-neutral-200 hover:border-amber-600/50 bg-neutral-50 hover:bg-amber-50/40 text-[11px] font-medium text-neutral-700 inline-flex items-center gap-1 cursor-pointer">
                <Upload className="w-3 h-3 text-amber-700" />
                <span>{isBusy ? 'Uploading...' : 'Upload Photo Proof'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isBusy}
                  onChange={(e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) handleUploadProofFiles(task, files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            )}
          </div>
        )}

        {/* Audit Trail Toggle */}
        <div className="pt-1 flex items-center justify-between text-[11px]">
          <button
            type="button"
            onClick={() => toggleAudit(task.id)}
            className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-800 font-medium cursor-pointer"
          >
            <History className="w-3 h-3 text-amber-700" />
            <span>
              Audit Trail ({logs.length}) {auditOpen ? '▴' : '▾'}
            </span>
          </button>
          <span className="text-[10px] text-neutral-400 font-mono">
            Created {formatDateTime(task.created_at)}
          </span>
        </div>

        {auditOpen && (
          <div className="rounded-lg border border-neutral-200 bg-neutral-50/80 p-2.5 space-y-2">
            {logs.length === 0 ? (
              <p className="text-[11px] text-neutral-400">No audit entries recorded yet.</p>
            ) : (
              logs.map((log) => {
                const refs = Array.isArray(log.attachment_refs) ? log.attachment_refs : [];
                return (
                  <div
                    key={log.id}
                    className="text-[11px] border-l-2 border-amber-500/70 pl-2.5 py-0.5 space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-neutral-800">
                        {log.action}
                        {log.from_status || log.to_status
                          ? ` (${log.from_status || 'NEW'} → ${log.to_status || '-'})`
                          : ''}
                      </span>
                      <span className="text-[10px] text-neutral-400">
                        {log.actor_name} • {formatDateTime(log.created_at)}
                      </span>
                    </div>
                    {log.remarks && <p className="text-neutral-600">{log.remarks}</p>}
                    {refs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {refs.map((r, ri) => (
                          <a
                            key={`${log.id}-${ri}`}
                            href={resolveMediaUrl(r.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-neutral-200 text-[10px] text-amber-800 hover:underline"
                          >
                            <ImageIcon className="w-2.5 h-2.5" />
                            <span>{r.file_name || `Photo ${ri + 1}`}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
      {/* Top Bar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/60">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-neutral-900">My Work</h2>
            <p className="text-[11px] text-neutral-500">
              Tasks, team delegations, and confirmation approvals for your account
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-neutral-100 p-1 border border-neutral-200">
            <button
              type="button"
              onClick={() => handleSelectTab('TODO')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'TODO'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <span>My To-Do</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-800 font-bold">
                {todoOpenBadge}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('DELEGATION')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'DELEGATION'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <span>My Delegation</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-neutral-200 text-neutral-800 font-bold">
                {delegationOpenBadge}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('APPROVALS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'APPROVALS'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <span>Approvals</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  approvalsBadge > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-neutral-200 text-neutral-700'
                }`}
              >
                {approvalsBadge}
              </span>
            </button>
          </div>

          {activeTab !== 'APPROVALS' && (
            <button
              type="button"
              onClick={() => setShowMobileAdd((v) => !v)}
              className="lg:hidden px-3 py-1.5 rounded-xl bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom My To-Do</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => loadMyWork(false)}
            disabled={loading}
            title="Refresh My Work"
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback.text && (
        <div
          className={`mx-4 sm:mx-5 mt-3 px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback({ type: '', text: '' })}
            className="p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="p-4 sm:p-5">
        {activeTab === 'APPROVALS' ? (
          <div className="space-y-3">
            {loading ? (
              <div className="py-10 text-center text-xs text-neutral-400">
                Loading pending approvals...
              </div>
            ) : (data.approvals || []).length === 0 ? (
              <div className="py-10 text-center border border-dashed border-neutral-200 rounded-xl space-y-1.5">
                <ShieldAlert className="w-6 h-6 text-neutral-300 mx-auto" />
                <p className="text-xs font-medium text-neutral-600">No record</p>
                <p className="text-[11px] text-neutral-400">
                  No pending FMS confirmation or approval requests assigned to your role.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.approvals.map((gate) => (
                  <ApprovalGateCard
                    key={gate.id}
                    gate={gate}
                    onDecide={handleDecideApproval}
                    onOpenLink={(link) => navigate(link)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Task Queue */}
            <div className="lg:col-span-8 space-y-3 min-w-0">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { key: 'OPEN', label: 'Open' },
                    { key: 'PENDING_ACCEPTANCE', label: 'Pending Accept' },
                    { key: 'ACCEPTED', label: 'Accepted' },
                    { key: 'DONE', label: 'Done' },
                    { key: 'ALL', label: 'All' },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setStatusFilter(f.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                        statusFilter === f.key
                          ? 'bg-neutral-900 text-white border-neutral-900'
                          : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by title or person..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-neutral-200 text-xs focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              {loading ? (
                <div className="py-10 text-center text-xs text-neutral-400">
                  Loading {activeTab === 'DELEGATION' ? 'delegated tasks' : 'your tasks'}...
                </div>
              ) : visibleTasks.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-neutral-200 rounded-xl space-y-1">
                  <Clock className="w-6 h-6 text-neutral-300 mx-auto" />
                  <p className="text-xs font-medium text-neutral-600">No record</p>
                  <p className="text-[11px] text-neutral-400">
                    {activeTab === 'DELEGATION'
                      ? 'Tasks you delegate to teammates appear here with live status & transfer.'
                      : 'Create a Custom My To-Do or await teammate/system assignments.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[470px] overflow-y-auto pr-1">
                  {visibleTasks.map(renderTaskCard)}
                </div>
              )}
            </div>

            {/* Right Side Panel: Custom My To-Do & Delegation Form */}
            <aside
              className={`lg:col-span-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3 ${
                showMobileAdd ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-neutral-900 uppercase tracking-wider">
                  {formMode === 'DELEGATE' || isMultiUser ? 'Delegate / Assign Task' : 'Custom My To-Do'}
                </h3>
                <div className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setFormMode('TODO');
                      setIsMultiUser(false);
                    }}
                    className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                      formMode === 'TODO' && !isMultiUser
                        ? 'bg-amber-700 text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    My To-Do
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormMode('DELEGATE')}
                    className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                      formMode === 'DELEGATE' || isMultiUser
                        ? 'bg-amber-700 text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    Delegate
                  </button>
                </div>
              </div>

              <form onSubmit={handleCreateTask} className="space-y-2.5">
                <div>
                  <label className="text-[11px] font-medium text-neutral-700 block mb-1">
                    Task Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Inspect 18K setting QC or confirm CAD file"
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-neutral-700 block mb-1">
                      Priority
                    </label>
                    <select
                      value={formPriority}
                      onChange={(e) => setFormPriority(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700"
                    >
                      <option value="LOW">Low</option>
                      <option value="NORMAL">Normal</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-neutral-700 block mb-1">
                      Due Date
                    </label>
                    <input
                      type="date"
                      value={formDueDate}
                      onChange={(e) => setFormDueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700"
                    />
                  </div>
                </div>

                {/* Checkboxes Row: Multi-User & Picture Required */}
                <div className="flex flex-wrap items-center gap-4 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMultiUser}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsMultiUser(checked);
                        if (checked) {
                          setFormMode('DELEGATE');
                          setMultiDropdownOpen(true);
                        }
                      }}
                      className="rounded border-neutral-300 text-amber-700 focus:ring-amber-600"
                    />
                    <Users className="w-3.5 h-3.5 text-amber-700" />
                    <span>Multi-User</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresPhoto}
                      onChange={(e) => setRequiresPhoto(e.target.checked)}
                      className="rounded border-neutral-300 text-amber-700 focus:ring-amber-600"
                    />
                    <Camera className="w-3.5 h-3.5 text-amber-700" />
                    <span>Picture Required</span>
                  </label>
                </div>

                {/* Single Teammate Picker (Delegate mode, single user) */}
                {formMode === 'DELEGATE' && !isMultiUser && (
                  <div>
                    <label className="text-[11px] font-medium text-neutral-700 block mb-1">
                      Assign Teammate *
                    </label>
                    <select
                      required
                      value={formAssigneeId}
                      onChange={(e) => setFormAssigneeId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700"
                    >
                      <option value="">Select user...</option>
                      {(data.team_users || []).map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name} {u.department ? `(${u.department})` : `(${u.role})`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Multi-User Multi-Select Dropdown */}
                {isMultiUser && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setMultiDropdownOpen((o) => !o)}
                      className="w-full px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-left text-xs font-medium text-neutral-800 flex items-center justify-between cursor-pointer"
                    >
                      <span>
                        {selectedAssigneeIds.length > 0
                          ? `${selectedAssigneeIds.length} teammate(s) selected`
                          : 'Select multiple teammates...'}
                      </span>
                      <span className="text-[10px] text-amber-700">
                        {multiDropdownOpen ? 'Hide' : 'Pick'}
                      </span>
                    </button>

                    {multiDropdownOpen && (
                      <div className="rounded-lg border border-neutral-200 bg-white p-2 space-y-1.5">
                        <input
                          type="text"
                          value={teamSearch}
                          onChange={(e) => setTeamSearch(e.target.value)}
                          placeholder="Search teammates..."
                          className="w-full px-2.5 py-1 rounded border border-neutral-200 text-[11px] focus:outline-none focus:border-amber-700"
                        />
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {filteredTeamUsers.length === 0 ? (
                            <p className="text-[11px] text-neutral-400 px-1 py-1">No teammates found</p>
                          ) : (
                            filteredTeamUsers.map((u) => {
                              const checked = selectedAssigneeIds.includes(u.id);
                              return (
                                <label
                                  key={u.id}
                                  className={`flex items-center justify-between px-2 py-1 rounded text-[11px] cursor-pointer ${
                                    checked ? 'bg-amber-50 text-amber-900 font-medium' : 'hover:bg-neutral-50'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleMultiUserAssignee(u.id)}
                                      className="rounded border-neutral-300 text-amber-700"
                                    />
                                    <span className="truncate">{u.full_name}</span>
                                  </span>
                                  <span className="text-[10px] text-neutral-400 shrink-0 ml-1">
                                    {u.department || u.role}
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-medium text-neutral-700 block mb-1">
                    Notes / Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    placeholder="Optional details or reference numbers..."
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700 resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingForm}
                  className="w-full py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submittingForm
                      ? 'Saving...'
                      : isMultiUser
                      ? `Assign to ${selectedAssigneeIds.length || 0} Users`
                      : formMode === 'DELEGATE'
                      ? 'Delegate Task'
                      : 'Add Custom My To-Do'}
                  </span>
                </button>
              </form>
            </aside>
          </div>
        )}
      </div>

      {/* Complete Task Modal (Mandatory Remarks + Picture Proof Check) */}
      {completeModalTask && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">Complete Task</h3>
                <p className="text-[11px] text-neutral-500 truncate max-w-[300px]">
                  {completeModalTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompleteModalTask(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmComplete} className="p-5 space-y-4">
              {completeError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {completeError}
                </div>
              )}

              {completeModalTask.requires_photo && (
                <div
                  className={`p-3 rounded-xl border space-y-2 ${
                    (completeModalTask.proof_images || []).length > 0
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-amber-50/80 border-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-800 inline-flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-amber-700" />
                      <span>
                        {(completeModalTask.proof_images || []).length > 0
                          ? `${completeModalTask.proof_images.length} Proof Photo(s) Attached`
                          : 'Picture Proof Required'}
                      </span>
                    </span>
                    <label className="px-2.5 py-1 rounded-lg bg-white border border-neutral-200 hover:border-amber-600 text-[11px] font-semibold text-neutral-700 cursor-pointer inline-flex items-center gap-1">
                      <Upload className="w-3 h-3 text-amber-700" />
                      <span>
                        {busyTaskId === completeModalTask.id ? 'Uploading...' : 'Upload Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={busyTaskId === completeModalTask.id}
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            handleUploadProofFiles(completeModalTask, e.target.files);
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {(completeModalTask.proof_images || []).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {completeModalTask.proof_images.map((img, idx) => (
                        <img
                          key={img.id || idx}
                          src={resolveMediaUrl(img.url)}
                          alt={img.file_name || 'Proof'}
                          className="w-12 h-12 rounded-lg object-cover border border-neutral-200 bg-white"
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-neutral-800 block mb-1">
                  Completion Remarks *
                </label>
                <textarea
                  rows={3}
                  required
                  value={completeRemarks}
                  onChange={(e) => setCompleteRemarks(e.target.value)}
                  placeholder="Enter exact work outcome, QC note, or handover remarks..."
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCompleteModalTask(null)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 text-xs font-medium text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    completing ||
                    !completeRemarks.trim() ||
                    (completeModalTask.requires_photo &&
                      (completeModalTask.proof_images || []).length === 0)
                  }
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{completing ? 'Completing...' : 'Confirm Mark as Done'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Task Modal */}
      {transferModalTask && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">Transfer Task</h3>
                <p className="text-[11px] text-neutral-500 truncate max-w-[300px]">
                  {transferModalTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferModalTask(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmTransfer} className="p-5 space-y-4">
              {transferError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {transferError}
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-neutral-800 block mb-1">
                  Transfer To Teammate *
                </label>
                <select
                  required
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white focus:outline-none focus:border-amber-700"
                >
                  <option value="">Select active shop user...</option>
                  {(data.team_users || [])
                    .filter((u) => String(u.id) !== String(transferModalTask.assigned_to_id))
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} {u.department ? `(${u.department})` : `(${u.role})`}
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Transferred tasks reset to Pending Acceptance for the new teammate.
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-neutral-800 block mb-1">
                  Transfer Note (Optional)
                </label>
                <input
                  type="text"
                  value={transferRemarks}
                  onChange={(e) => setTransferRemarks(e.target.value)}
                  placeholder="Reason for reassignment..."
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferModalTask(null)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 text-xs font-medium text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferring || !transferTargetId}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>{transferring ? 'Transferring...' : 'Transfer Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
