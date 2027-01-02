import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  LogOut,
  MapPin,
  Paperclip,
  Play,
  RefreshCw,
  ShieldAlert,
  User,
} from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import {
  JOB_STATUS_LABELS,
  JOB_STATUS_STYLES,
  PARTNER_STATUS_LABELS,
  PARTNER_STATUS_STYLES,
  formatShortDate,
} from './outsourceConstants.js';
import {
  acceptOutsourceJobAsPartner,
  clearOutsourceSession,
  fetchOutsourcePartnerDashboard,
  getOutsourceToken,
  getSavedOutsourcePartner,
  saveOutsourceSession,
  updateOutsourceJobStatusAsPartner,
} from './outsourceApi.js';

export const OutsourcePartnerDashboardPage = () => {
  const navigate = useNavigate();
  const [partner, setPartner] = useState(() => getSavedOutsourcePartner());
  const [approvals, setApprovals] = useState([]);
  const [availableJobs, setAvailableJobs] = useState([]);
  const [acceptedJobs, setAcceptedJobs] = useState([]);
  const [activeTab, setActiveTab] = useState('available'); // 'available' | 'accepted'
  const [loading, setLoading] = useState(true);
  const [busyJobId, setBusyJobId] = useState(null);
  const [remarksByJob, setRemarksByJob] = useState({});
  const [toast, setToast] = useState(null);

  const showToast = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadDashboard = useCallback(async () => {
    if (!getOutsourceToken()) {
      navigate('/outsource/login', { replace: true });
      return;
    }
    setLoading(true);
    try {
      const res = await fetchOutsourcePartnerDashboard();
      if (res.success) {
        setPartner(res.partner);
        setApprovals(res.company_approvals || []);
        setAvailableJobs(res.available_jobs || []);
        setAcceptedJobs(res.accepted_jobs || []);
        saveOutsourceSession(null, res.partner);
      }
    } catch (err) {
      if (err.status === 401) {
        clearOutsourceSession();
        navigate('/outsource/login', { replace: true });
        return;
      }
      showToast(err.message || 'Unable to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    document.title = 'Outsource Partner Dashboard — NRXTOO';
    loadDashboard();
  }, [loadDashboard]);

  const handleLogout = () => {
    clearOutsourceSession();
    navigate('/outsource/login', { replace: true });
  };

  const handleAcceptJob = async (jobId) => {
    setBusyJobId(jobId);
    try {
      const res = await acceptOutsourceJobAsPartner(jobId);
      if (res.success) {
        showToast('Job accepted and moved to My Accepted Jobs.');
        await loadDashboard();
        setActiveTab('accepted');
      }
    } catch (err) {
      showToast(err.message || 'Could not accept job.', 'error');
      await loadDashboard();
    } finally {
      setBusyJobId(null);
    }
  };

  const handleUpdateStatus = async (jobId, nextStatus) => {
    setBusyJobId(jobId);
    try {
      const remarks = remarksByJob[jobId] || '';
      const res = await updateOutsourceJobStatusAsPartner(jobId, {
        status: nextStatus,
        completion_remarks: remarks,
      });
      if (res.success) {
        showToast(
          nextStatus === 'IN_PROGRESS'
            ? 'Job marked as In Progress.'
            : 'Job marked as Completed.'
        );
        await loadDashboard();
      }
    } catch (err) {
      showToast(err.message || 'Failed to update job status.', 'error');
    } finally {
      setBusyJobId(null);
    }
  };

  const effectiveStatus = partner?.effective_status || partner?.status || 'PENDING';
  const partnerCategories = Array.isArray(partner?.categories) ? partner.categories : [];

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200 px-4 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-neutral-900 text-white flex items-center justify-center flex-shrink-0">
            <Briefcase className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-neutral-900 font-serif truncate">
              {partner?.company_name || partner?.full_name || 'Outsource Partner'}
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-neutral-500 truncate">
              <span className="inline-flex items-center gap-1">
                {partner?.partner_type === 'COMPANY' ? (
                  <Building2 className="w-3 h-3" />
                ) : (
                  <User className="w-3 h-3" />
                )}
                {partner?.partner_type === 'COMPANY' ? 'Company' : 'Individual'}
              </span>
              {partner?.city && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {partner.city}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              PARTNER_STATUS_STYLES[effectiveStatus] || PARTNER_STATUS_STYLES.PENDING
            }`}
          >
            {PARTNER_STATUS_LABELS[effectiveStatus] || 'Pending Approval'}
          </span>

          <button
            type="button"
            onClick={loadDashboard}
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh jobs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {toast && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              toast.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
          >
            <span>{toast.text}</span>
          </div>
        )}

        {/* Approval Notice */}
        {effectiveStatus === 'PENDING' && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-amber-900">
                Account Status: Pending Approval
              </p>
              <p className="text-xs text-amber-800/90 leading-relaxed">
                Your profile is registered and waiting for approval from a company admin inside nrxtoo ERP. Once approved, open jobs matching your categories will appear here automatically.
              </p>
            </div>
          </div>
        )}

        {effectiveStatus === 'BLOCKED' && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-700 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rose-900">
                Account Restricted
              </p>
              <p className="text-xs text-rose-800/90">
                Your partner account is currently blocked by company administration. Please contact the company coordinator for details.
              </p>
            </div>
          </div>
        )}

        {/* Registered Categories & Approved Companies Bar */}
        <section className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
              Your Registered Categories
            </span>
            <div className="flex flex-wrap gap-1.5">
              {partnerCategories.map((cat) => (
                <span
                  key={cat}
                  className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-900 text-[11px] font-medium"
                >
                  {cat}
                </span>
              ))}
            </div>
          </div>

          {approvals.filter((a) => a.status === 'APPROVED').length > 0 && (
            <div className="text-left sm:text-right">
              <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider block">
                Approved By
              </span>
              <span className="text-xs font-medium text-neutral-800">
                {approvals
                  .filter((a) => a.status === 'APPROVED')
                  .map((a) => a.company_name)
                  .join(', ')}
              </span>
            </div>
          )}
        </section>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('available')}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-2 ${
              activeTab === 'available'
                ? 'bg-amber-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            <span>Available Jobs</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'available' ? 'bg-black/20 text-white' : 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {availableJobs.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('accepted')}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-2 ${
              activeTab === 'accepted'
                ? 'bg-amber-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            <span>My Accepted Jobs</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'accepted' ? 'bg-black/20 text-white' : 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {acceptedJobs.length}
            </span>
          </button>
        </div>

        {/* Tab Content */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 flex flex-col items-center justify-center gap-2">
            <div className="w-7 h-7 border-2 border-amber-700 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-neutral-500">Loading outsource jobs...</p>
          </div>
        ) : activeTab === 'available' ? (
          availableJobs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
              <Briefcase className="w-8 h-8 text-neutral-300 mx-auto" />
              <p className="text-sm font-medium text-neutral-800">No Available Jobs Right Now</p>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Open jobs matching your categories ({partnerCategories.join(', ')}) from approved companies will show up here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {availableJobs.map((job) => {
                const attachmentSrc = job.attachment_url ? resolveMediaUrl(job.attachment_url) : '';
                const isImage = /\.(jpg|jpeg|png|webp|gif)$/i.test(job.attachment_name || job.attachment_url || '');
                return (
                  <div
                    key={job.id}
                    className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-mono font-semibold text-neutral-500">
                              {job.job_code}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                              {job.category}
                            </span>
                            {job.visibility === 'SPECIFIC_PARTNER' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                                Assigned to You
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-neutral-900">
                            {job.title}
                          </h3>
                          <p className="text-[11px] text-neutral-500">
                            Company: <span className="font-medium text-neutral-700">{job.company_name}</span>
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-neutral-50 border border-neutral-100 text-xs">
                        <div>
                          <span className="text-[10px] text-neutral-400 uppercase block">Qty / Weight</span>
                          <span className="font-medium text-neutral-900">{job.quantity_weight}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-neutral-400 uppercase block">Expected Delivery</span>
                          <span className="font-medium text-neutral-900 inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-neutral-400" />
                            {formatShortDate(job.expected_delivery_date)}
                          </span>
                        </div>
                      </div>

                      {job.notes && (
                        <p className="text-xs text-neutral-600 leading-relaxed whitespace-pre-line">
                          {job.notes}
                        </p>
                      )}

                      {attachmentSrc && (
                        <div className="pt-1">
                          {isImage ? (
                            <a
                              href={attachmentSrc}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2.5 p-2 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 transition-colors"
                            >
                              <img
                                src={attachmentSrc}
                                alt={job.attachment_name || 'Attachment'}
                                className="w-10 h-10 rounded-lg object-cover border border-neutral-200"
                              />
                              <span className="text-xs text-neutral-700 font-medium inline-flex items-center gap-1">
                                View Reference Photo <ExternalLink className="w-3 h-3" />
                              </span>
                            </a>
                          ) : (
                            <a
                              href={attachmentSrc}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-800"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              <span>{job.attachment_name || 'Download Attachment'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-neutral-100 flex items-center justify-end">
                      <button
                        type="button"
                        disabled={busyJobId === job.id}
                        onClick={() => handleAcceptJob(job.id)}
                        className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{busyJobId === job.id ? 'Accepting...' : 'Accept Job'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : acceptedJobs.length === 0 ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
            <FileText className="w-8 h-8 text-neutral-300 mx-auto" />
            <p className="text-sm font-medium text-neutral-800">No Accepted Jobs Yet</p>
            <p className="text-xs text-neutral-500">
              Accept an available job to start tracking progress and submitting completion remarks.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {acceptedJobs.map((job) => {
              const attachmentSrc = job.attachment_url ? resolveMediaUrl(job.attachment_url) : '';
              const isBusy = busyJobId === job.id;
              return (
                <div
                  key={job.id}
                  className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono font-semibold text-neutral-500">
                          {job.job_code}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                          {job.category}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            JOB_STATUS_STYLES[job.status] || JOB_STATUS_STYLES.ACCEPTED
                          }`}
                        >
                          {JOB_STATUS_LABELS[job.status] || job.status}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-neutral-900">{job.title}</h3>
                      <p className="text-[11px] text-neutral-500">
                        Company: <span className="font-medium text-neutral-700">{job.company_name}</span>
                        {' • '}Qty / Weight: <span className="font-medium text-neutral-700">{job.quantity_weight}</span>
                        {' • '}Due: <span className="font-medium text-neutral-700">{formatShortDate(job.expected_delivery_date)}</span>
                      </p>
                    </div>

                    {attachmentSrc && (
                      <a
                        href={attachmentSrc}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-700 self-start"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Attachment</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {job.notes && (
                    <p className="text-xs text-neutral-600 bg-neutral-50 border border-neutral-100 rounded-xl p-3">
                      {job.notes}
                    </p>
                  )}

                  {/* Status Controls */}
                  {job.status === 'ACCEPTED' && (
                    <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-neutral-500">
                        Ready to begin? Mark this job as In Progress.
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdateStatus(job.id, 'IN_PROGRESS')}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Updating...' : 'Start Work (In Progress)'}</span>
                      </button>
                    </div>
                  )}

                  {job.status === 'IN_PROGRESS' && (
                    <div className="pt-3 border-t border-neutral-100 space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                          Completion Remarks (optional weight/piece notes, quality summary)
                        </label>
                        <textarea
                          rows={2}
                          value={remarksByJob[job.id] ?? ''}
                          onChange={(e) =>
                            setRemarksByJob((prev) => ({ ...prev, [job.id]: e.target.value }))
                          }
                          placeholder="e.g. All 12 pcs finished, ready for QC pickup"
                          className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(job.id, 'COMPLETED')}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Completing...' : 'Mark Completed'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {job.status === 'COMPLETED' && (
                    <div className="pt-3 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Completed on {formatShortDate(job.completed_at)}
                      </span>
                      {job.completion_remarks && (
                        <span className="text-neutral-600">
                          Remarks: <span className="font-medium text-neutral-800">{job.completion_remarks}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
