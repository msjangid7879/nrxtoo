import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  Upload,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { uploadShopFile } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import {
  JOB_STATUS_LABELS,
  JOB_STATUS_OPTIONS,
  JOB_STATUS_STYLES,
  OUTSOURCE_CATEGORIES,
  PARTNER_STATUS_LABELS,
  PARTNER_STATUS_STYLES,
  VISIBILITY_LABELS,
  formatShortDate,
} from './outsourceConstants.js';
import {
  cancelCompanyOutsourceJob,
  createCompanyOutsourceJob,
  fetchCompanyOutsourceJobs,
  fetchCompanyOutsourcePartners,
  updateCompanyOutsourcePartnerStatus,
} from './outsourceApi.js';

export const OutsourceModulePage = () => {
  const { canTab } = useModulePermissions('outsource');
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    return t && ['create_job', 'jobs', 'partners'].includes(t) ? t : 'create_job';
  });

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['create_job', 'jobs', 'partners'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const [partners, setPartners] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loadingPartners, setLoadingPartners] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);

  // Create Job Form
  const [jobForm, setJobForm] = useState({
    title: '',
    category: OUTSOURCE_CATEGORIES[0],
    quantity_weight: '',
    expected_delivery_date: '',
    notes: '',
    visibility: 'OPEN_TO_ALL',
    assigned_partner_id: '',
    attachment_url: '',
    attachment_name: '',
    attachment_file_id: '',
  });
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [submittingJob, setSubmittingJob] = useState(false);

  // Jobs Tracker Filters
  const [jobFilters, setJobFilters] = useState({
    status: 'ALL',
    visibility: 'ALL',
    category: 'ALL',
    search: '',
  });

  // Partner Directory Filters
  const [partnerFilters, setPartnerFilters] = useState({
    status: 'ALL',
    category: 'ALL',
    search: '',
  });
  const [updatingPartnerId, setUpdatingPartnerId] = useState(null);
  const [cancellingJobId, setCancellingJobId] = useState(null);

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadPartners = useCallback(async () => {
    setLoadingPartners(true);
    try {
      const res = await fetchCompanyOutsourcePartners();
      if (res.success) {
        setPartners(res.partners || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load partners.', 'error');
    } finally {
      setLoadingPartners(false);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const res = await fetchCompanyOutsourceJobs(jobFilters);
      if (res.success) {
        setJobs(res.jobs || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load outsource jobs.', 'error');
    } finally {
      setLoadingJobs(false);
    }
  }, [jobFilters]);

  useEffect(() => {
    loadPartners();
  }, [loadPartners]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const approvedPartners = useMemo(
    () => partners.filter((p) => p.status === 'APPROVED'),
    [partners]
  );

  const filteredPartners = useMemo(() => {
    return partners.filter((p) => {
      if (partnerFilters.status !== 'ALL' && p.status !== partnerFilters.status) return false;
      if (
        partnerFilters.category !== 'ALL' &&
        !(p.categories || []).some((c) => c.toLowerCase() === partnerFilters.category.toLowerCase())
      ) {
        return false;
      }
      if (partnerFilters.search.trim()) {
        const q = partnerFilters.search.trim().toLowerCase();
        const hay = `${p.full_name} ${p.company_name || ''} ${p.city} ${p.contact_identifier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [partners, partnerFilters]);

  const jobStats = useMemo(() => {
    return {
      open: jobs.filter((j) => j.status === 'OPEN').length,
      accepted: jobs.filter((j) => j.status === 'ACCEPTED').length,
      inProgress: jobs.filter((j) => j.status === 'IN_PROGRESS').length,
      completed: jobs.filter((j) => j.status === 'COMPLETED').length,
    };
  }, [jobs]);

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const uploaded = await uploadShopFile({
        file,
        module: 'outsource',
        entityRef: 'jobs',
      });
      setJobForm((prev) => ({
        ...prev,
        attachment_url: uploaded?.public_url || '',
        attachment_name: uploaded?.original_name || file.name,
        attachment_file_id: uploaded?.id || '',
      }));
      showFeedback('Attachment uploaded to cloud storage.');
    } catch (err) {
      showFeedback(err.message || 'File upload failed.', 'error');
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  };

  const handleCreateJob = async (e) => {
    e.preventDefault();
    if (!jobForm.title.trim() || !jobForm.quantity_weight.trim()) {
      showFeedback('Please enter Job Title and Quantity / Weight.', 'error');
      return;
    }
    if (jobForm.visibility === 'SPECIFIC_PARTNER' && !jobForm.assigned_partner_id) {
      showFeedback('Please select a specific approved partner/worker.', 'error');
      return;
    }

    setSubmittingJob(true);
    try {
      const res = await createCompanyOutsourceJob(jobForm);
      if (res.success) {
        showFeedback(`Created job ${res.job?.job_code || ''}.`);
        setJobForm({
          title: '',
          category: OUTSOURCE_CATEGORIES[0],
          quantity_weight: '',
          expected_delivery_date: '',
          notes: '',
          visibility: 'OPEN_TO_ALL',
          assigned_partner_id: '',
          attachment_url: '',
          attachment_name: '',
          attachment_file_id: '',
        });
        await loadJobs();
        setActiveTab('jobs');
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to create outsource job.', 'error');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handlePartnerToggle = async (partnerId, nextStatus) => {
    setUpdatingPartnerId(partnerId);
    try {
      const res = await updateCompanyOutsourcePartnerStatus(partnerId, nextStatus);
      if (res.success) {
        showFeedback(
          nextStatus === 'APPROVED' ? 'Partner approved for your company.' : 'Partner blocked for your company.'
        );
        await loadPartners();
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to update partner status.', 'error');
    } finally {
      setUpdatingPartnerId(null);
    }
  };

  const handleCancelJob = async (jobId) => {
    setCancellingJobId(jobId);
    try {
      const res = await cancelCompanyOutsourceJob(jobId);
      if (res.success) {
        showFeedback('Outsource job cancelled.');
        await loadJobs();
      }
    } catch (err) {
      showFeedback(err.message || 'Could not cancel job.', 'error');
    } finally {
      setCancellingJobId(null);
    }
  };

  const handleCopyPortalLink = () => {
    const portalUrl = `${window.location.origin}/outsource/login`;
    navigator.clipboard?.writeText(portalUrl).catch(() => {});
    setCopiedPortalUrl(true);
    setTimeout(() => setCopiedPortalUrl(false), 2000);
  };

  return (
    <ModuleShell
      moduleName="Outsource"
      moduleKey="outsource"
      navItems={MODULE_NAV_CONFIG.outsource}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Module Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-neutral-900 font-serif">
              Outsource Management
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Assign external karigar work, track progress, and manage approved outsource partners.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPortalLink}
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedPortalUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Portal Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Copy Partner Portal Link</span>
                </>
              )}
            </button>
            <a
              href="/outsource/login"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-amber-800 inline-flex items-center gap-1.5"
            >
              <span>Open Portal</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: CREATE OUTSOURCE JOB */}
        {activeTab === 'create_job' && (
          <section className="bg-white rounded-2xl border border-neutral-200 p-6 max-w-3xl space-y-5">
            <div className="border-b border-neutral-100 pb-4">
              <h2 className="text-base font-semibold text-neutral-900">Create Outsource Job</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Publish a job to all approved karigars in a category or assign directly to a specific partner.
              </p>
            </div>

            <form onSubmit={handleCreateJob} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Job Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={jobForm.title}
                    onChange={(e) => setJobForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. 22K Bridal Choker Setting"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Category *
                  </label>
                  <select
                    value={jobForm.category}
                    onChange={(e) => setJobForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  >
                    {OUTSOURCE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Quantity / Weight *
                  </label>
                  <input
                    type="text"
                    required
                    value={jobForm.quantity_weight}
                    onChange={(e) => setJobForm((p) => ({ ...p, quantity_weight: e.target.value }))}
                    placeholder="e.g. 12 pcs / 45.5 g"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    value={jobForm.expected_delivery_date}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, expected_delivery_date: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              {/* Visibility Toggle */}
              <div className="space-y-3 p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                <label className="block text-xs font-medium text-neutral-700">
                  Job Visibility
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setJobForm((p) => ({
                        ...p,
                        visibility: 'OPEN_TO_ALL',
                        assigned_partner_id: '',
                      }))
                    }
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      jobForm.visibility === 'OPEN_TO_ALL'
                        ? 'bg-white border-amber-700 ring-1 ring-amber-700/20'
                        : 'bg-white/60 border-neutral-200 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-neutral-900">Open to All</div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      Visible to all approved partners matching {jobForm.category}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setJobForm((p) => ({ ...p, visibility: 'SPECIFIC_PARTNER' }))}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      jobForm.visibility === 'SPECIFIC_PARTNER'
                        ? 'bg-white border-amber-700 ring-1 ring-amber-700/20'
                        : 'bg-white/60 border-neutral-200 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-neutral-900">
                      Specific Vendor / Worker
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      Assign directly to one approved registered partner
                    </div>
                  </button>
                </div>

                {jobForm.visibility === 'SPECIFIC_PARTNER' && (
                  <div className="pt-1">
                    <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                      Select Approved Partner *
                    </label>
                    {approvedPartners.length === 0 ? (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                        <span>No approved outsource partners yet. Approve a partner first.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('partners')}
                          className="font-semibold underline cursor-pointer shrink-0"
                        >
                          Go to Directory
                        </button>
                      </div>
                    ) : (
                      <select
                        required
                        value={jobForm.assigned_partner_id}
                        onChange={(e) =>
                          setJobForm((p) => ({ ...p, assigned_partner_id: e.target.value }))
                        }
                        className="w-full px-3.5 py-2.5 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                      >
                        <option value="">-- Choose an approved partner --</option>
                        {approvedPartners.map((partner) => {
                          const matchesCat = (partner.categories || []).some(
                            (c) => c.toLowerCase() === jobForm.category.toLowerCase()
                          );
                          return (
                            <option key={partner.id} value={partner.id}>
                              {partner.full_name}
                              {partner.company_name ? ` (${partner.company_name})` : ''} — {partner.city}
                              {matchesCat ? ` ✓ ${jobForm.category}` : ` [${(partner.categories || []).join(', ')}]`}
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Notes / Instructions
                </label>
                <textarea
                  rows={3}
                  value={jobForm.notes}
                  onChange={(e) => setJobForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Specify purity, finish, stone tolerances, or pickup instructions..."
                  className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                />
              </div>

              {/* Attachment / Photo Upload (Existing Cloud Storage Setup) */}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Attachment / Reference Photo
                </label>
                {jobForm.attachment_url ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-neutral-200 bg-neutral-50">
                    <div className="flex items-center gap-3 min-w-0">
                      {/\.(jpg|jpeg|png|webp|gif)$/i.test(
                        jobForm.attachment_name || jobForm.attachment_url
                      ) ? (
                        <img
                          src={resolveMediaUrl(jobForm.attachment_url)}
                          alt={jobForm.attachment_name || 'Preview'}
                          className="w-11 h-11 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-white border border-neutral-200 flex items-center justify-center flex-shrink-0">
                          <Paperclip className="w-4 h-4 text-neutral-500" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-neutral-800 truncate">
                          {jobForm.attachment_name || 'Uploaded Attachment'}
                        </p>
                        <a
                          href={resolveMediaUrl(jobForm.attachment_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-amber-700 hover:underline inline-flex items-center gap-1"
                        >
                          Preview <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setJobForm((p) => ({
                          ...p,
                          attachment_url: '',
                          attachment_name: '',
                          attachment_file_id: '',
                        }))
                      }
                      className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove attachment"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 hover:bg-neutral-100/70 text-xs text-neutral-600 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-amber-700" />
                    <span>
                      {uploadingAttachment
                        ? 'Uploading to cloud storage...'
                        : 'Click to upload reference photo or CAD/PDF attachment'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf,.3dm,.stl,.cdr,.ai,.dxf"
                      disabled={uploadingAttachment}
                      onChange={handleAttachmentUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {canTab('create_job', 'create') && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingJob || uploadingAttachment}
                    className="px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{submittingJob ? 'Publishing Job...' : 'Publish Outsource Job'}</span>
                  </button>
                </div>
              )}
            </form>
          </section>
        )}

        {/* TAB 2: JOBS LIST / TRACKER */}
        {activeTab === 'jobs' && (
          <section className="space-y-4">
            {/* Compact KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Open', value: jobStats.open, tone: 'text-sky-700' },
                { label: 'Accepted', value: jobStats.accepted, tone: 'text-amber-800' },
                { label: 'In Progress', value: jobStats.inProgress, tone: 'text-indigo-700' },
                { label: 'Completed', value: jobStats.completed, tone: 'text-emerald-700' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-white rounded-2xl border border-neutral-200 px-4 py-3"
                >
                  <div className="text-[11px] text-neutral-500">{stat.label}</div>
                  <div className={`text-xl font-bold mt-0.5 ${stat.tone}`}>{stat.value}</div>
                </div>
              ))}
            </div>

            {/* Filters */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[180px]">
                <input
                  type="text"
                  value={jobFilters.search}
                  onChange={(e) => setJobFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search job code, title, notes..."
                  className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                />
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
              </div>

              <select
                value={jobFilters.status}
                onChange={(e) => setJobFilters((p) => ({ ...p, status: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Statuses</option>
                {JOB_STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={jobFilters.visibility}
                onChange={(e) => setJobFilters((p) => ({ ...p, visibility: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Visibility</option>
                <option value="OPEN_TO_ALL">Open</option>
                <option value="SPECIFIC_PARTNER">Assigned</option>
              </select>

              <select
                value={jobFilters.category}
                onChange={(e) => setJobFilters((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Categories</option>
                {OUTSOURCE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadJobs}
                className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
                title="Refresh jobs"
              >
                <RefreshCw className={`w-4 h-4 ${loadingJobs ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Jobs List */}
            {loadingJobs ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center text-xs text-neutral-500">
                Loading jobs...
              </div>
            ) : jobs.length === 0 ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
                <Briefcase className="w-8 h-8 text-neutral-300 mx-auto" />
                <p className="text-sm font-medium text-neutral-800">No Outsource Jobs Found</p>
                <p className="text-xs text-neutral-500">
                  Create a new outsource job or adjust your filters.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-100 bg-neutral-50/80 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Job</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Qty / Wt</th>
                        <th className="py-3 px-4">Visibility</th>
                        <th className="py-3 px-4">Partner</th>
                        <th className="py-3 px-4">Delivery</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs">
                      {jobs.map((job) => {
                        const partnerName =
                          job.accepted_partner_name || job.assigned_partner_name || '—';
                        const partnerSub =
                          job.accepted_partner_city || job.assigned_partner_city || '';
                        const attachmentSrc = job.attachment_url
                          ? resolveMediaUrl(job.attachment_url)
                          : '';
                        return (
                          <tr key={job.id} className="hover:bg-neutral-50/60 align-top">
                            <td className="py-3.5 px-4">
                              <div className="font-mono text-[11px] text-neutral-400">
                                {job.job_code}
                              </div>
                              <div className="font-semibold text-neutral-900">{job.title}</div>
                              {job.notes && (
                                <div className="text-[11px] text-neutral-500 mt-0.5 line-clamp-2 max-w-xs">
                                  {job.notes}
                                </div>
                              )}
                              {job.completion_remarks && (
                                <div className="text-[11px] text-emerald-700 mt-1 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2 py-1 inline-block">
                                  Completion: {job.completion_remarks}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="px-2 py-0.5 rounded-lg bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                                {job.category}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-neutral-800 font-medium whitespace-nowrap">
                              {job.quantity_weight}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                                  job.visibility === 'SPECIFIC_PARTNER'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                                }`}
                              >
                                {VISIBILITY_LABELS[job.visibility] || job.visibility}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-neutral-800">{partnerName}</div>
                              {partnerSub && (
                                <div className="text-[11px] text-neutral-400">{partnerSub}</div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-neutral-600 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-neutral-400" />
                                {formatShortDate(job.expected_delivery_date)}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                                  JOB_STATUS_STYLES[job.status] || JOB_STATUS_STYLES.OPEN
                                }`}
                              >
                                {JOB_STATUS_LABELS[job.status] || job.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {attachmentSrc && (
                                  <a
                                    href={attachmentSrc}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100"
                                    title="View attachment"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                {['OPEN', 'ACCEPTED'].includes(job.status) &&
                                  canTab('jobs', 'update') && (
                                    <button
                                      type="button"
                                      disabled={cancellingJobId === job.id}
                                      onClick={() => handleCancelJob(job.id)}
                                      className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <XCircle className="w-3 h-3" />
                                      <span>Cancel</span>
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: PARTNER DIRECTORY */}
        {activeTab === 'partners' && (
          <section className="space-y-4">
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[180px]">
                <input
                  type="text"
                  value={partnerFilters.search}
                  onChange={(e) => setPartnerFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search partner name, city, mobile/email..."
                  className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                />
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
              </div>

              <select
                value={partnerFilters.status}
                onChange={(e) => setPartnerFilters((p) => ({ ...p, status: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="BLOCKED">Blocked</option>
              </select>

              <select
                value={partnerFilters.category}
                onChange={(e) => setPartnerFilters((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Categories</option>
                {OUTSOURCE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadPartners}
                className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
                title="Refresh partners"
              >
                <RefreshCw className={`w-4 h-4 ${loadingPartners ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {loadingPartners ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center text-xs text-neutral-500">
                Loading partner directory...
              </div>
            ) : filteredPartners.length === 0 ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
                <Users className="w-8 h-8 text-neutral-300 mx-auto" />
                <p className="text-sm font-medium text-neutral-800">No Partners Found</p>
                <p className="text-xs text-neutral-500">
                  Share the Outsource Portal registration link with your karigars and workshops.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredPartners.map((partner) => {
                  const isBusy = updatingPartnerId === partner.id;
                  const canManage = canTab('partners', 'update');
                  return (
                    <div
                      key={partner.id}
                      className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-semibold text-neutral-900 truncate">
                                {partner.full_name}
                              </h3>
                              <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-600 text-[10px] font-medium inline-flex items-center gap-1 shrink-0">
                                {partner.partner_type === 'COMPANY' ? (
                                  <Building2 className="w-3 h-3" />
                                ) : (
                                  <User className="w-3 h-3" />
                                )}
                                {partner.partner_type === 'COMPANY' ? 'Company' : 'Individual'}
                              </span>
                            </div>
                            {partner.company_name && partner.company_name !== partner.full_name && (
                              <p className="text-xs text-neutral-600 mt-0.5">
                                {partner.company_name}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-neutral-500">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-neutral-400" />
                                {partner.city}
                              </span>
                              <span>{partner.mobile || partner.email || partner.contact_identifier}</span>
                            </div>
                          </div>

                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${
                              PARTNER_STATUS_STYLES[partner.status] || PARTNER_STATUS_STYLES.PENDING
                            }`}
                          >
                            {PARTNER_STATUS_LABELS[partner.status] || partner.status}
                          </span>
                        </div>

                        {/* Category Tags */}
                        <div className="flex flex-wrap gap-1.5">
                          {(partner.categories || []).map((cat) => (
                            <span
                              key={cat}
                              className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-900 text-[11px] font-medium"
                            >
                              {cat}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-neutral-400">
                          Jobs: {partner.completed_jobs_count || 0} completed / {partner.total_jobs_count || 0} total
                        </span>

                        {canManage && (
                          <div className="flex items-center gap-2">
                            {partner.status !== 'APPROVED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePartnerToggle(partner.id, 'APPROVED')}
                                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            )}
                            {partner.status !== 'BLOCKED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePartnerToggle(partner.id, 'BLOCKED')}
                                className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <ShieldBan className="w-3.5 h-3.5" />
                                <span>Block</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </ModuleShell>
  );
};
