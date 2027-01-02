import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  IndianRupee,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
  User,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import {
  REQUIREMENT_STATUS_LABELS,
  REQUIREMENT_STATUS_STYLES,
  RESPONSE_STATUS_LABELS,
  RESPONSE_STATUS_STYLES,
  VENDOR_STATUS_LABELS,
  VENDOR_STATUS_STYLES,
  formatShortDate,
  getSpecChips,
} from './vendorConstants.js';
import {
  clearVendorSession,
  fetchVendorDashboard,
  getSavedVendorProfile,
  getVendorToken,
  respondToVendorRequirement,
  saveVendorSession,
  updateVendorOrderStatus,
} from './vendorApi.js';

export const VendorDashboardPage = () => {
  const navigate = useNavigate();
  const [vendor, setVendor] = useState(() => getSavedVendorProfile());
  const [approvals, setApprovals] = useState([]);
  const [openRequirements, setOpenRequirements] = useState([]);
  const [myResponses, setMyResponses] = useState([]);
  const [activeTab, setActiveTab] = useState('open'); // 'open' | 'responses'
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);

  // Inline Accept / Respond drawer state per requirement ID
  const [respondingReqId, setRespondingReqId] = useState(null);
  const [responseForm, setResponseForm] = useState({
    availability_note: '',
    estimated_price: '',
    expected_delivery_date: '',
  });

  // Remarks per response ID for status updates
  const [remarksByResponse, setRemarksByResponse] = useState({});

  const showToast = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadDashboard = useCallback(async () => {
    if (!getVendorToken()) {
      navigate('/vendor/login', { replace: true });
      return;
    }
    setLoading(true);
    try {
      const res = await fetchVendorDashboard();
      if (res.success) {
        setVendor(res.vendor);
        setApprovals(res.company_approvals || []);
        setOpenRequirements(res.open_requirements || []);
        setMyResponses(res.my_responses || []);
        saveVendorSession(null, res.vendor);
      }
    } catch (err) {
      if (err.status === 401) {
        clearVendorSession();
        navigate('/vendor/login', { replace: true });
        return;
      }
      showToast(err.message || 'Unable to load vendor dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    document.title = 'Vendor Dashboard — NRXTOO';
    loadDashboard();
  }, [loadDashboard]);

  const handleLogout = () => {
    clearVendorSession();
    navigate('/vendor/login', { replace: true });
  };

  const openRespondForm = (reqItem) => {
    setRespondingReqId(reqItem.id);
    setResponseForm({
      availability_note: '',
      estimated_price: '',
      expected_delivery_date: reqItem.required_by_date
        ? String(reqItem.required_by_date).slice(0, 10)
        : '',
    });
  };

  const handleRespondSubmit = async (e, reqId) => {
    e.preventDefault();
    if (!responseForm.availability_note.trim()) {
      showToast('Please enter an availability note.', 'error');
      return;
    }
    setBusyId(reqId);
    try {
      const res = await respondToVendorRequirement(reqId, {
        availability_note: responseForm.availability_note.trim(),
        estimated_price: responseForm.estimated_price.trim(),
        expected_delivery_date: responseForm.expected_delivery_date || null,
      });
      if (res.success) {
        showToast('Response submitted and moved to My Responses / Orders.');
        setRespondingReqId(null);
        await loadDashboard();
        setActiveTab('responses');
      }
    } catch (err) {
      showToast(err.message || 'Could not submit response.', 'error');
      await loadDashboard();
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateOrderStatus = async (responseId, nextStatus) => {
    setBusyId(responseId);
    try {
      const vendor_remarks = remarksByResponse[responseId] || '';
      const res = await updateVendorOrderStatus(responseId, {
        status: nextStatus,
        vendor_remarks,
      });
      if (res.success) {
        showToast(
          nextStatus === 'DISPATCHED'
            ? 'Order marked as Dispatched.'
            : 'Order marked as Fulfilled.'
        );
        await loadDashboard();
      }
    } catch (err) {
      showToast(err.message || 'Failed to update status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const effectiveStatus = vendor?.effective_status || vendor?.status || 'PENDING';
  const vendorCategories = Array.isArray(vendor?.categories) ? vendor.categories : [];

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200 px-4 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-neutral-900 text-white flex items-center justify-center flex-shrink-0">
            <Store className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-neutral-900 font-serif truncate">
              {vendor?.business_name || 'Material Vendor'}
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-neutral-500 truncate">
              {vendor?.contact_person && (
                <span className="inline-flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {vendor.contact_person}
                </span>
              )}
              {vendor?.city && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {vendor.city}
                  </span>
                </>
              )}
              {vendor?.gst_number && (
                <>
                  <span className="hidden sm:inline">•</span>
                  <span className="hidden sm:inline font-mono">GST: {vendor.gst_number}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              VENDOR_STATUS_STYLES[effectiveStatus] || VENDOR_STATUS_STYLES.PENDING
            }`}
          >
            {VENDOR_STATUS_LABELS[effectiveStatus] || 'Pending Approval'}
          </span>

          <button
            type="button"
            onClick={loadDashboard}
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh requirements"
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
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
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
                Your supplier profile is waiting for approval from a company admin inside nrxtoo ERP. Once approved, material requirements matching your categories will appear here automatically.
              </p>
            </div>
          </div>
        )}

        {effectiveStatus === 'BLOCKED' && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-700 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rose-900">Account Restricted</p>
              <p className="text-xs text-rose-800/90">
                Your vendor account is currently blocked by company administration. Please contact the sourcing team for assistance.
              </p>
            </div>
          </div>
        )}

        {/* Supplied Categories & Approved Companies Strip */}
        <section className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
              Your Supplied Categories
            </span>
            <div className="flex flex-wrap gap-1.5">
              {vendorCategories.map((cat) => (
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
            onClick={() => setActiveTab('open')}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-2 ${
              activeTab === 'open'
                ? 'bg-amber-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            <span>Open Requirements</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'open' ? 'bg-black/20 text-white' : 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {openRequirements.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('responses')}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-2 ${
              activeTab === 'responses'
                ? 'bg-amber-700 text-white'
                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            <span>My Responses / Orders</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === 'responses' ? 'bg-black/20 text-white' : 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {myResponses.length}
            </span>
          </button>
        </div>

        {/* Tab Content */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 flex flex-col items-center justify-center gap-2">
            <div className="w-7 h-7 border-2 border-amber-700 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-neutral-500">Loading material requirements...</p>
          </div>
        ) : activeTab === 'open' ? (
          openRequirements.length === 0 ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
              <Package className="w-8 h-8 text-neutral-300 mx-auto" />
              <p className="text-sm font-medium text-neutral-800">No Open Requirements Right Now</p>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Open requirements matching your categories ({vendorCategories.join(', ')}) from approved companies will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {openRequirements.map((reqItem) => {
                const imgSrc = reqItem.reference_image_url
                  ? resolveMediaUrl(reqItem.reference_image_url)
                  : '';
                const specChips = getSpecChips(reqItem.specifications);
                const isResponding = respondingReqId === reqItem.id;
                const isBusy = busyId === reqItem.id;

                return (
                  <div
                    key={reqItem.id}
                    className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-mono font-semibold text-neutral-500">
                              {reqItem.req_code}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                              {reqItem.category}
                            </span>
                            {reqItem.visibility === 'SPECIFIC_VENDOR' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                                Shared with You
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-neutral-900">
                            {reqItem.title}
                          </h3>
                          <p className="text-[11px] text-neutral-500">
                            Company:{' '}
                            <span className="font-medium text-neutral-700">
                              {reqItem.company_name}
                            </span>
                          </p>
                        </div>

                        {imgSrc && (
                          <a
                            href={imgSrc}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 group relative"
                            title="View reference image"
                          >
                            <img
                              src={imgSrc}
                              alt={reqItem.reference_image_name || reqItem.title}
                              className="w-14 h-14 rounded-xl object-cover border border-neutral-200"
                            />
                          </a>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-neutral-50 border border-neutral-100 text-xs">
                        <div>
                          <span className="text-[10px] text-neutral-400 uppercase block">
                            Required Qty / Wt
                          </span>
                          <span className="font-medium text-neutral-900">
                            {reqItem.required_quantity}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-neutral-400 uppercase block">
                            Required By
                          </span>
                          <span className="font-medium text-neutral-900 inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-neutral-400" />
                            {formatShortDate(reqItem.required_by_date)}
                          </span>
                        </div>
                      </div>

                      {specChips.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {specChips.map((chip) => (
                            <span
                              key={chip.label}
                              className="px-2 py-0.5 rounded-lg bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-700"
                            >
                              <span className="text-neutral-400">{chip.label}: </span>
                              <span className="font-medium">{chip.value}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      {reqItem.specifications?.notes && (
                        <p className="text-xs text-neutral-600 leading-relaxed whitespace-pre-line">
                          {reqItem.specifications.notes}
                        </p>
                      )}
                    </div>

                    {isResponding ? (
                      <form
                        onSubmit={(e) => handleRespondSubmit(e, reqItem.id)}
                        className="pt-3 border-t border-neutral-100 space-y-3"
                      >
                        <div>
                          <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                            Availability Note *
                          </label>
                          <textarea
                            rows={2}
                            required
                            value={responseForm.availability_note}
                            onChange={(e) =>
                              setResponseForm((p) => ({ ...p, availability_note: e.target.value }))
                            }
                            placeholder="e.g. Ready stock available in calibrated parcel, GIA/IGI certified"
                            className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                              Estimated Price / Rate
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                value={responseForm.estimated_price}
                                onChange={(e) =>
                                  setResponseForm((p) => ({
                                    ...p,
                                    estimated_price: e.target.value,
                                  }))
                                }
                                placeholder="e.g. 42500 / ct"
                                className="w-full pl-8 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                              />
                              <IndianRupee className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                              Expected Delivery Date
                            </label>
                            <input
                              type="date"
                              value={responseForm.expected_delivery_date}
                              onChange={(e) =>
                                setResponseForm((p) => ({
                                  ...p,
                                  expected_delivery_date: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setRespondingReqId(null)}
                            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Submitting...' : 'Confirm & Accept'}</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
                        {imgSrc ? (
                          <a
                            href={imgSrc}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-medium text-neutral-600 hover:text-amber-700 inline-flex items-center gap-1"
                          >
                            <span>Reference Image</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          onClick={() => openRespondForm(reqItem)}
                          className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Accept / Respond</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : myResponses.length === 0 ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
            <FileText className="w-8 h-8 text-neutral-300 mx-auto" />
            <p className="text-sm font-medium text-neutral-800">No Responses or Orders Yet</p>
            <p className="text-xs text-neutral-500">
              Accept an open requirement to submit your availability, rate, and track delivery status.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {myResponses.map((resp) => {
              const imgSrc = resp.reference_image_url
                ? resolveMediaUrl(resp.reference_image_url)
                : '';
              const specChips = getSpecChips(resp.specifications);
              const isBusy = busyId === resp.id;
              const isClosedByAdmin = resp.requirement_status === 'CLOSED';

              return (
                <div
                  key={resp.id}
                  className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono font-semibold text-neutral-500">
                          {resp.req_code}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                          {resp.category}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            RESPONSE_STATUS_STYLES[resp.status] || RESPONSE_STATUS_STYLES.ACCEPTED
                          }`}
                        >
                          Order: {RESPONSE_STATUS_LABELS[resp.status] || resp.status}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            REQUIREMENT_STATUS_STYLES[resp.requirement_status] ||
                            REQUIREMENT_STATUS_STYLES.QUOTE_ACCEPTED
                          }`}
                        >
                          Req: {REQUIREMENT_STATUS_LABELS[resp.requirement_status] || resp.requirement_status}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-neutral-900">{resp.title}</h3>
                      <p className="text-[11px] text-neutral-500">
                        Company:{' '}
                        <span className="font-medium text-neutral-700">{resp.company_name}</span>
                        {' • '}Qty / Wt:{' '}
                        <span className="font-medium text-neutral-700">{resp.required_quantity}</span>
                        {' • '}Required By:{' '}
                        <span className="font-medium text-neutral-700">
                          {formatShortDate(resp.required_by_date)}
                        </span>
                      </p>
                    </div>

                    {imgSrc && (
                      <a
                        href={imgSrc}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-700 self-start"
                      >
                        <span>Reference Image</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {specChips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {specChips.map((chip) => (
                        <span
                          key={chip.label}
                          className="px-2 py-0.5 rounded-lg bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-700"
                        >
                          <span className="text-neutral-400">{chip.label}: </span>
                          <span className="font-medium">{chip.value}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Submitted Quote Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-neutral-50 border border-neutral-100 text-xs">
                    <div>
                      <span className="text-[10px] text-neutral-400 uppercase block">
                        Your Availability Note
                      </span>
                      <span className="font-medium text-neutral-800">{resp.availability_note}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 uppercase block">
                        Estimated Price / Rate
                      </span>
                      <span className="font-medium text-neutral-900">
                        {resp.estimated_price_text ||
                          (resp.estimated_price != null ? `₹${resp.estimated_price}` : '—')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 uppercase block">
                        Expected Delivery
                      </span>
                      <span className="font-medium text-neutral-900">
                        {formatShortDate(resp.expected_delivery_date)}
                      </span>
                    </div>
                  </div>

                  {/* Status Progression Controls */}
                  {!isClosedByAdmin && resp.status !== 'FULFILLED' && (
                    <div className="pt-3 border-t border-neutral-100 space-y-3">
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                          Dispatch / Delivery Remarks (optional)
                        </label>
                        <input
                          type="text"
                          value={remarksByResponse[resp.id] ?? ''}
                          onChange={(e) =>
                            setRemarksByResponse((prev) => ({
                              ...prev,
                              [resp.id]: e.target.value,
                            }))
                          }
                          placeholder="e.g. Dispatched via Angadia / Courier #4412, invoice enclosed"
                          className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {resp.status === 'ACCEPTED' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateOrderStatus(resp.id, 'DISPATCHED')}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Updating...' : 'Mark Dispatched'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateOrderStatus(resp.id, 'FULFILLED')}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Updating...' : 'Mark Fulfilled'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {resp.status === 'FULFILLED' && (
                    <div className="pt-3 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Fulfilled on {formatShortDate(resp.fulfilled_at)}
                      </span>
                      {resp.vendor_remarks && (
                        <span className="text-neutral-600">
                          Remarks:{' '}
                          <span className="font-medium text-neutral-800">{resp.vendor_remarks}</span>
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
