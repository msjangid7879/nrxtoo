import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  Store,
  Upload,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { uploadShopFile } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import {
  REQUIREMENT_STATUS_LABELS,
  REQUIREMENT_STATUS_OPTIONS,
  REQUIREMENT_STATUS_STYLES,
  VENDOR_CATEGORIES,
  VENDOR_STATUS_LABELS,
  VENDOR_STATUS_STYLES,
  VISIBILITY_LABELS,
  formatShortDate,
  getSpecChips,
} from './vendorConstants.js';
import {
  createCompanyVendorRequirement,
  fetchCompanyVendorRequirements,
  fetchCompanyVendors,
  updateCompanyVendorRequirementStatus,
  updateCompanyVendorStatus,
} from './vendorApi.js';

const EMPTY_FORM = {
  title: '',
  category: VENDOR_CATEGORIES[0],
  size: '',
  shape: '',
  quality: '',
  color: '',
  notes: '',
  required_quantity: '',
  required_by_date: '',
  visibility: 'OPEN_TO_ALL',
  target_vendor_id: '',
  reference_image_url: '',
  reference_image_name: '',
  reference_image_file_id: '',
};

export const VendorModulePage = () => {
  const { canTab } = useModulePermissions('vendor');
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    return t && ['post_requirement', 'requirements', 'vendors'].includes(t)
      ? t
      : 'post_requirement';
  });

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['post_requirement', 'requirements', 'vendors'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const [vendors, setVendors] = useState([]);
  const [requirements, setRequirements] = useState([]);
  const [loadingVendors, setLoadingVendors] = useState(false);
  const [loadingReqs, setLoadingReqs] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);

  // Post Requirement Form
  const [reqForm, setReqForm] = useState(EMPTY_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submittingReq, setSubmittingReq] = useState(false);

  // Requirements Filters
  const [reqFilters, setReqFilters] = useState({
    status: 'ALL',
    visibility: 'ALL',
    category: 'ALL',
    search: '',
  });

  // Vendor Directory Filters
  const [vendorFilters, setVendorFilters] = useState({
    status: 'ALL',
    category: 'ALL',
    search: '',
  });
  const [updatingVendorId, setUpdatingVendorId] = useState(null);
  const [updatingReqId, setUpdatingReqId] = useState(null);

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadVendors = useCallback(async () => {
    setLoadingVendors(true);
    try {
      const res = await fetchCompanyVendors();
      if (res.success) {
        setVendors(res.vendors || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load vendors.', 'error');
    } finally {
      setLoadingVendors(false);
    }
  }, []);

  const loadRequirements = useCallback(async () => {
    setLoadingReqs(true);
    try {
      const res = await fetchCompanyVendorRequirements(reqFilters);
      if (res.success) {
        setRequirements(res.requirements || []);
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to load requirements.', 'error');
    } finally {
      setLoadingReqs(false);
    }
  }, [reqFilters]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  useEffect(() => {
    loadRequirements();
  }, [loadRequirements]);

  const approvedVendors = useMemo(
    () => vendors.filter((v) => v.status === 'APPROVED'),
    [vendors]
  );

  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (vendorFilters.status !== 'ALL' && v.status !== vendorFilters.status) return false;
      if (
        vendorFilters.category !== 'ALL' &&
        !(v.categories || []).some(
          (c) => c.toLowerCase() === vendorFilters.category.toLowerCase()
        )
      ) {
        return false;
      }
      if (vendorFilters.search.trim()) {
        const q = vendorFilters.search.trim().toLowerCase();
        const hay = `${v.business_name} ${v.contact_person} ${v.city} ${v.gst_number || ''} ${v.contact_identifier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vendors, vendorFilters]);

  const reqStats = useMemo(() => {
    return {
      open: requirements.filter((r) => r.status === 'OPEN').length,
      quoted: requirements.filter((r) => r.status === 'QUOTE_ACCEPTED').length,
      fulfilled: requirements.filter((r) => r.status === 'FULFILLED').length,
      closed: requirements.filter((r) => r.status === 'CLOSED').length,
    };
  }, [requirements]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadShopFile({
        file,
        module: 'vendor',
        entityRef: 'requirements',
      });
      setReqForm((p) => ({
        ...p,
        reference_image_url: uploaded?.public_url || '',
        reference_image_name: uploaded?.original_name || file.name,
        reference_image_file_id: uploaded?.id || '',
      }));
      showFeedback('Reference image uploaded to cloud storage.');
    } catch (err) {
      showFeedback(err.message || 'Image upload failed.', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleCreateRequirement = async (e) => {
    e.preventDefault();
    if (!reqForm.title.trim() || !reqForm.required_quantity.trim()) {
      showFeedback('Please enter Requirement Title and Required Quantity / Carats / Weight.', 'error');
      return;
    }
    if (reqForm.visibility === 'SPECIFIC_VENDOR' && !reqForm.target_vendor_id) {
      showFeedback('Please select a specific approved vendor.', 'error');
      return;
    }

    setSubmittingReq(true);
    try {
      const res = await createCompanyVendorRequirement({
        title: reqForm.title.trim(),
        category: reqForm.category,
        specifications: {
          size: reqForm.size.trim(),
          shape: reqForm.shape.trim(),
          quality: reqForm.quality.trim(),
          color: reqForm.color.trim(),
          notes: reqForm.notes.trim(),
        },
        required_quantity: reqForm.required_quantity.trim(),
        required_by_date: reqForm.required_by_date || null,
        visibility: reqForm.visibility,
        target_vendor_id:
          reqForm.visibility === 'SPECIFIC_VENDOR' ? reqForm.target_vendor_id : null,
        reference_image_url: reqForm.reference_image_url || null,
        reference_image_name: reqForm.reference_image_name || null,
        reference_image_file_id: reqForm.reference_image_file_id || null,
      });

      if (res.success) {
        showFeedback(`Posted requirement ${res.requirement?.req_code || ''}.`);
        setReqForm(EMPTY_FORM);
        await loadRequirements();
        setActiveTab('requirements');
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to post requirement.', 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleVendorToggle = async (vendorId, nextStatus) => {
    setUpdatingVendorId(vendorId);
    try {
      const res = await updateCompanyVendorStatus(vendorId, nextStatus);
      if (res.success) {
        showFeedback(
          nextStatus === 'APPROVED'
            ? 'Vendor approved for your company.'
            : 'Vendor blocked for your company.'
        );
        await loadVendors();
      }
    } catch (err) {
      showFeedback(err.message || 'Failed to update vendor status.', 'error');
    } finally {
      setUpdatingVendorId(null);
    }
  };

  const handleRequirementStatusChange = async (reqId, nextStatus) => {
    setUpdatingReqId(reqId);
    try {
      const res = await updateCompanyVendorRequirementStatus(reqId, nextStatus);
      if (res.success) {
        showFeedback(
          `Requirement marked as ${REQUIREMENT_STATUS_LABELS[nextStatus] || nextStatus}.`
        );
        await loadRequirements();
      }
    } catch (err) {
      showFeedback(err.message || 'Could not update requirement status.', 'error');
    } finally {
      setUpdatingReqId(null);
    }
  };

  const handleCopyPortalLink = () => {
    const portalUrl = `${window.location.origin}/vendor/login`;
    navigator.clipboard?.writeText(portalUrl).catch(() => {});
    setCopiedPortalUrl(true);
    setTimeout(() => setCopiedPortalUrl(false), 2000);
  };

  return (
    <ModuleShell
      moduleName="Vendor"
      moduleKey="vendor"
      navItems={MODULE_NAV_CONFIG.vendor}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-neutral-900 font-serif">
              Vendor &amp; Material Sourcing
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Post stone, diamond, and component requirements, track vendor quotes, and manage approved suppliers.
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
                  <span>Copy Vendor Portal Link</span>
                </>
              )}
            </button>
            <a
              href="/vendor/login"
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

        {/* TAB 1: POST REQUIREMENT */}
        {activeTab === 'post_requirement' && (
          <section className="bg-white rounded-2xl border border-neutral-200 p-6 max-w-3xl space-y-5">
            <div className="border-b border-neutral-100 pb-4">
              <h2 className="text-base font-semibold text-neutral-900">Post Material Requirement</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Share sourcing requirements with all approved vendors in a category or a specific supplier.
              </p>
            </div>

            <form onSubmit={handleCreateRequirement} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Requirement Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={reqForm.title}
                    onChange={(e) => setReqForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Round Brilliant Melee Diamonds"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Category *
                  </label>
                  <select
                    value={reqForm.category}
                    onChange={(e) => setReqForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  >
                    {VENDOR_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Specifications */}
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3">
                <span className="block text-xs font-medium text-neutral-700">
                  Specifications
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-neutral-500 mb-1">Size</label>
                    <input
                      type="text"
                      value={reqForm.size}
                      onChange={(e) => setReqForm((p) => ({ ...p, size: e.target.value }))}
                      placeholder="e.g. 1.5mm - 2.0mm / 6x4 mm"
                      className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-500 mb-1">Shape</label>
                    <input
                      type="text"
                      value={reqForm.shape}
                      onChange={(e) => setReqForm((p) => ({ ...p, shape: e.target.value }))}
                      placeholder="e.g. Round / Oval / Pear / Emerald"
                      className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-500 mb-1">
                      Quality / Purity / Grade
                    </label>
                    <input
                      type="text"
                      value={reqForm.quality}
                      onChange={(e) => setReqForm((p) => ({ ...p, quality: e.target.value }))}
                      placeholder="e.g. VVS1-EF / AAA / 18K"
                      className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-500 mb-1">Color</label>
                    <input
                      type="text"
                      value={reqForm.color}
                      onChange={(e) => setReqForm((p) => ({ ...p, color: e.target.value }))}
                      placeholder="e.g. D-E / Pigeon Blood / Rose Gold"
                      className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-neutral-500 mb-1">
                    Additional Notes
                  </label>
                  <textarea
                    rows={2}
                    value={reqForm.notes}
                    onChange={(e) => setReqForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Certification preference, calibration tolerance, or packaging notes..."
                    className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Required Quantity / Carats / Weight *
                  </label>
                  <input
                    type="text"
                    required
                    value={reqForm.required_quantity}
                    onChange={(e) =>
                      setReqForm((p) => ({ ...p, required_quantity: e.target.value }))
                    }
                    placeholder="e.g. 50.00 cts / 200 pcs / 120 g"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Required By Date
                  </label>
                  <input
                    type="date"
                    value={reqForm.required_by_date}
                    onChange={(e) =>
                      setReqForm((p) => ({ ...p, required_by_date: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              {/* Visibility Toggle */}
              <div className="space-y-3 p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                <label className="block text-xs font-medium text-neutral-700">
                  Requirement Visibility
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setReqForm((p) => ({
                        ...p,
                        visibility: 'OPEN_TO_ALL',
                        target_vendor_id: '',
                      }))
                    }
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      reqForm.visibility === 'OPEN_TO_ALL'
                        ? 'bg-white border-amber-700 ring-1 ring-amber-700/20'
                        : 'bg-white/60 border-neutral-200 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-neutral-900">Open to All</div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      Visible to all approved vendors supplying {reqForm.category}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setReqForm((p) => ({ ...p, visibility: 'SPECIFIC_VENDOR' }))
                    }
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      reqForm.visibility === 'SPECIFIC_VENDOR'
                        ? 'bg-white border-amber-700 ring-1 ring-amber-700/20'
                        : 'bg-white/60 border-neutral-200 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-neutral-900">
                      Fixed / Specific Vendor
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      Share privately with one selected approved vendor
                    </div>
                  </button>
                </div>

                {reqForm.visibility === 'SPECIFIC_VENDOR' && (
                  <div className="pt-1">
                    <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                      Select Approved Vendor *
                    </label>
                    {approvedVendors.length === 0 ? (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                        <span>No approved vendors yet. Approve a vendor first.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('vendors')}
                          className="font-semibold underline cursor-pointer shrink-0"
                        >
                          Go to Directory
                        </button>
                      </div>
                    ) : (
                      <select
                        required
                        value={reqForm.target_vendor_id}
                        onChange={(e) =>
                          setReqForm((p) => ({ ...p, target_vendor_id: e.target.value }))
                        }
                        className="w-full px-3.5 py-2.5 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                      >
                        <option value="">-- Choose an approved vendor --</option>
                        {approvedVendors.map((v) => {
                          const matchesCat = (v.categories || []).some(
                            (c) => c.toLowerCase() === reqForm.category.toLowerCase()
                          );
                          return (
                            <option key={v.id} value={v.id}>
                              {v.business_name} ({v.contact_person}) — {v.city}
                              {matchesCat
                                ? ` ✓ ${reqForm.category}`
                                : ` [${(v.categories || []).join(', ')}]`}
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {/* Reference Image Upload (Existing Cloud Storage Setup) */}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Reference Image
                </label>
                {reqForm.reference_image_url ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-neutral-200 bg-neutral-50">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={resolveMediaUrl(reqForm.reference_image_url)}
                        alt={reqForm.reference_image_name || 'Reference'}
                        className="w-12 h-12 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-neutral-800 truncate">
                          {reqForm.reference_image_name || 'Uploaded Reference Image'}
                        </p>
                        <a
                          href={resolveMediaUrl(reqForm.reference_image_url)}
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
                        setReqForm((p) => ({
                          ...p,
                          reference_image_url: '',
                          reference_image_name: '',
                          reference_image_file_id: '',
                        }))
                      }
                      className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 hover:bg-neutral-100/70 text-xs text-neutral-600 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-amber-700" />
                    <span>
                      {uploadingImage
                        ? 'Uploading to cloud storage...'
                        : 'Click to upload reference image (stones, findings, packaging)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImage}
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {canTab('post_requirement', 'create') && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingReq || uploadingImage}
                    className="px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{submittingReq ? 'Posting Requirement...' : 'Post Requirement'}</span>
                  </button>
                </div>
              )}
            </form>
          </section>
        )}

        {/* TAB 2: REQUIREMENTS LIST */}
        {activeTab === 'requirements' && (
          <section className="space-y-4">
            {/* Compact KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Open', value: reqStats.open, tone: 'text-sky-700' },
                { label: 'Quote / Accepted', value: reqStats.quoted, tone: 'text-amber-800' },
                { label: 'Fulfilled', value: reqStats.fulfilled, tone: 'text-emerald-700' },
                { label: 'Closed', value: reqStats.closed, tone: 'text-neutral-600' },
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

            {/* Quick Filters */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[180px]">
                <input
                  type="text"
                  value={reqFilters.search}
                  onChange={(e) => setReqFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search code, title, specs..."
                  className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                />
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
              </div>

              <select
                value={reqFilters.status}
                onChange={(e) => setReqFilters((p) => ({ ...p, status: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Statuses</option>
                {REQUIREMENT_STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={reqFilters.visibility}
                onChange={(e) => setReqFilters((p) => ({ ...p, visibility: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Visibility</option>
                <option value="OPEN_TO_ALL">Open to All</option>
                <option value="SPECIFIC_VENDOR">Fixed Vendor</option>
              </select>

              <select
                value={reqFilters.category}
                onChange={(e) => setReqFilters((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Categories</option>
                {VENDOR_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadRequirements}
                className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
                title="Refresh requirements"
              >
                <RefreshCw className={`w-4 h-4 ${loadingReqs ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Requirements Table */}
            {loadingReqs ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center text-xs text-neutral-500">
                Loading requirements...
              </div>
            ) : requirements.length === 0 ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
                <ClipboardList className="w-8 h-8 text-neutral-300 mx-auto" />
                <p className="text-sm font-medium text-neutral-800">No Requirements Found</p>
                <p className="text-xs text-neutral-500">
                  Post a new material requirement or adjust your filters.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-100 bg-neutral-50/80 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Requirement</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Qty / Wt</th>
                        <th className="py-3 px-4">Visibility</th>
                        <th className="py-3 px-4">Vendor / Quote</th>
                        <th className="py-3 px-4">Required By</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs">
                      {requirements.map((item) => {
                        const specChips = getSpecChips(item.specifications);
                        const imgSrc = item.reference_image_url
                          ? resolveMediaUrl(item.reference_image_url)
                          : '';
                        const vendorName =
                          item.accepted_vendor_name || item.target_vendor_name || '—';
                        const vendorCity =
                          item.accepted_vendor_city || item.target_vendor_city || '';
                        const isBusy = updatingReqId === item.id;

                        return (
                          <tr key={item.id} className="hover:bg-neutral-50/60 align-top">
                            <td className="py-3.5 px-4">
                              <div className="font-mono text-[11px] text-neutral-400">
                                {item.req_code}
                              </div>
                              <div className="font-semibold text-neutral-900">{item.title}</div>
                              {specChips.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {specChips.map((c) => (
                                    <span
                                      key={c.label}
                                      className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px]"
                                    >
                                      {c.label}: {c.value}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {item.specifications?.notes && (
                                <div className="text-[11px] text-neutral-500 mt-1 line-clamp-2 max-w-xs">
                                  {item.specifications.notes}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-lg bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                                {item.category}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-neutral-800 font-medium whitespace-nowrap">
                              {item.required_quantity}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                                  item.visibility === 'SPECIFIC_VENDOR'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                                }`}
                              >
                                {VISIBILITY_LABELS[item.visibility] || item.visibility}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 max-w-xs">
                              <div className="font-medium text-neutral-800">{vendorName}</div>
                              {vendorCity && (
                                <div className="text-[11px] text-neutral-400">{vendorCity}</div>
                              )}
                              {item.response_id && (
                                <div className="mt-1.5 p-2 rounded-lg bg-amber-50/70 border border-amber-200/70 text-[11px] space-y-0.5">
                                  {(item.response_estimated_price_text ||
                                    item.response_estimated_price != null) && (
                                    <div className="font-semibold text-amber-900">
                                      Rate:{' '}
                                      {item.response_estimated_price_text ||
                                        `₹${item.response_estimated_price}`}
                                    </div>
                                  )}
                                  {item.response_availability_note && (
                                    <div className="text-neutral-700">
                                      {item.response_availability_note}
                                    </div>
                                  )}
                                  {item.response_expected_delivery_date && (
                                    <div className="text-neutral-500">
                                      ETA: {formatShortDate(item.response_expected_delivery_date)}
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-neutral-600 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-neutral-400" />
                                {formatShortDate(item.required_by_date)}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                                  REQUIREMENT_STATUS_STYLES[item.status] ||
                                  REQUIREMENT_STATUS_STYLES.OPEN
                                }`}
                              >
                                {REQUIREMENT_STATUS_LABELS[item.status] || item.status}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {imgSrc && (
                                  <a
                                    href={imgSrc}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100"
                                    title="View reference image"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                {canTab('requirements', 'update') && (
                                  <>
                                    {item.status === 'QUOTE_ACCEPTED' && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleRequirementStatusChange(item.id, 'FULFILLED')
                                        }
                                        className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        <span>Fulfilled</span>
                                      </button>
                                    )}
                                    {item.status !== 'CLOSED' && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          handleRequirementStatusChange(item.id, 'CLOSED')
                                        }
                                        className="px-2.5 py-1 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      >
                                        <XCircle className="w-3 h-3" />
                                        <span>Close</span>
                                      </button>
                                    )}
                                  </>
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

        {/* TAB 3: VENDOR DIRECTORY */}
        {activeTab === 'vendors' && (
          <section className="space-y-4">
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[180px]">
                <input
                  type="text"
                  value={vendorFilters.search}
                  onChange={(e) => setVendorFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search business name, contact person, city, GST..."
                  className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                />
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
              </div>

              <select
                value={vendorFilters.status}
                onChange={(e) => setVendorFilters((p) => ({ ...p, status: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="BLOCKED">Blocked</option>
              </select>

              <select
                value={vendorFilters.category}
                onChange={(e) => setVendorFilters((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
              >
                <option value="ALL">All Categories</option>
                {VENDOR_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadVendors}
                className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
                title="Refresh vendors"
              >
                <RefreshCw className={`w-4 h-4 ${loadingVendors ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {loadingVendors ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center text-xs text-neutral-500">
                Loading vendor directory...
              </div>
            ) : filteredVendors.length === 0 ? (
              <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
                <Store className="w-8 h-8 text-neutral-300 mx-auto" />
                <p className="text-sm font-medium text-neutral-800">No Vendors Found</p>
                <p className="text-xs text-neutral-500">
                  Share the Vendor Portal registration link with your diamond, stone, and component suppliers.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredVendors.map((v) => {
                  const isBusy = updatingVendorId === v.id;
                  const canManage = canTab('vendors', 'update');
                  return (
                    <div
                      key={v.id}
                      className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-neutral-900 truncate">
                              {v.business_name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-neutral-500">
                              <span className="inline-flex items-center gap-1 text-neutral-700 font-medium">
                                <User className="w-3 h-3 text-neutral-400" />
                                {v.contact_person}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-neutral-400" />
                                {v.city}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-neutral-500">
                              <span>{v.mobile || v.email || v.contact_identifier}</span>
                              {v.gst_number && (
                                <span className="font-mono text-neutral-600">
                                  GST: {v.gst_number}
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${
                              VENDOR_STATUS_STYLES[v.status] || VENDOR_STATUS_STYLES.PENDING
                            }`}
                          >
                            {VENDOR_STATUS_LABELS[v.status] || v.status}
                          </span>
                        </div>

                        {/* Supplied Categories */}
                        <div className="flex flex-wrap gap-1.5">
                          {(v.categories || []).map((cat) => (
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
                          Orders: {v.fulfilled_orders_count || 0} fulfilled / {v.total_responses_count || 0} quotes
                        </span>

                        {canManage && (
                          <div className="flex items-center gap-2">
                            {v.status !== 'APPROVED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleVendorToggle(v.id, 'APPROVED')}
                                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            )}
                            {v.status !== 'BLOCKED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleVendorToggle(v.id, 'BLOCKED')}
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
