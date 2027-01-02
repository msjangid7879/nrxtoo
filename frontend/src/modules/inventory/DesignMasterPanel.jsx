import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  BookOpen,
  Share2,
  Search,
  RefreshCw,
  Plus,
  Copy,
  Check,
  X,
  ImageOff,
  ExternalLink,
  Trash2,
  Clock,
  Eye,
  Filter,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Hammer,
  Sparkles,
  Boxes,
  Star,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { SkuBomModal } from '../../components/SkuBomModal.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { DesignPipelinePanel } from './DesignPipelinePanel.jsx';
import { SHARE_VISIBILITY_MODES } from '../../utils/designPipelineHelpers.js';
import {
  buildApprovedDesignIndex,
  formatWeight,
  getDesignCatalogueCounts,
  getDesignMetalPurityLabel,
  isDesignApproved,
  isWeightVerified,
  parseFiniteNumber,
} from '../../utils/designMasterHelpers.js';

export { formatWeight };

const DURATION_PRESETS = [
  { id: '24', label: '24 Hours' },
  { id: '168', label: '7 Days' },
  { id: '720', label: '30 Days' },
  { id: 'custom', label: 'Custom Date & Time' },
];

const DesignMediaFallback = ({ design, compact = false }) => {
  const skuLabel = String(design?.sku || '').trim() || '—';
  const metalPurityLabel = getDesignMetalPurityLabel(design);
  return (
    <div
      className={`w-full h-full rounded-xl border border-dashed border-neutral-200 bg-gradient-to-b from-neutral-50 to-neutral-100/70 flex flex-col items-center justify-center text-center px-3 ${
        compact ? 'py-3 gap-1.5' : 'pt-7 pb-3 gap-1.5'
      }`}
      data-testid="design-media-fallback"
    >
      <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-neutral-200 text-neutral-400 text-[10px] font-medium">
        <ImageOff className="w-3 h-3 shrink-0" />
        <span>No photo</span>
      </div>
      <span className="font-mono text-xs font-semibold text-neutral-800 tracking-tight truncate max-w-full">
        {skuLabel}
      </span>
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium truncate max-w-full">
        {metalPurityLabel}
      </span>
    </div>
  );
};

export const DesignMasterPanel = ({
  currency = '₹',
  canCreate = false,
  stoneItems = [],
  onRefreshInventory = null,
}) => {
  const { user } = useAuth();
  const { isAdmin: isPermAdmin, canTab, canRevealClientNames } = useModulePermissions('inventory');
  const isAdmin =
    isPermAdmin ||
    user?.role === 'ADMIN' ||
    user?.role === 'PLATFORM_SUPER_ADMIN' ||
    user?.hr_level === 'DIRECTOR';
  const canShowNames = Boolean(canRevealClientNames);
  const canCreateBom = Boolean(canTab('DESIGN_MASTER', 'create') || canCreate);
  const canEditBom = canTab('DESIGN_MASTER', 'update');
  const canStoneIssue = Boolean(canEditBom || canTab('Stones', 'update') || canTab('STONE_REG', 'create'));
  const canStoneReturn = Boolean(canEditBom || canTab('Stones', 'update') || canTab('STONE_REG', 'update'));
  const canShareCatalogue = canTab('DESIGN_MASTER', 'create');
  const canRevokeShare = canTab('DESIGN_MASTER', 'delete');
  const [searchParams, setSearchParams] = useSearchParams();
  const [subTab, setSubTab] = useState(() =>
    String(searchParams.get('subtab') || '').toUpperCase() === 'PIPELINE' ? 'PIPELINE' : 'CATALOGUE'
  );
  const [pipelineRefreshKey, setPipelineRefreshKey] = useState(0);
  const [designs, setDesigns] = useState([]);
  const [designRequests, setDesignRequests] = useState([]);
  const [shares, setShares] = useState([]);
  const [failedImgUrls, setFailedImgUrls] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState('');
  const dataInFlightRef = useRef(false);
  const cooldownUntilRef = useRef(0);

  useEffect(() => {
    const sub = String(searchParams.get('subtab') || '').toUpperCase();
    if (sub === 'PIPELINE' || searchParams.get('req') || searchParams.get('requestType')) {
      setSubTab('PIPELINE');
    } else if (sub === 'CATALOGUE') {
      setSubTab('CATALOGUE');
    }
  }, [searchParams]);

  const switchSubTab = (next) => {
    setSubTab(next);
    const params = new URLSearchParams(searchParams);
    params.set('subtab', next);
    setSearchParams(params, { replace: true });
  };

  // Catalogue Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [metalFilter, setMetalFilter] = useState('ALL');
  const [purityFilter, setPurityFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState('ALL');
  const [minWeight, setMinWeight] = useState('');
  const [maxWeight, setMaxWeight] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Optional per-card manual selection within filtered set
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals
  const [skuModal, setSkuModal] = useState({ open: false, initialBom: null });
  const [previewDesign, setPreviewDesign] = useState(null);
  const [previewImgIdx, setPreviewImgIdx] = useState(0);
  const [cardImgIdxMap, setCardImgIdxMap] = useState({});

  // Share Modal state
  const [clientCodes, setClientCodes] = useState([]);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareForm, setShareForm] = useState({
    title: 'Curated Jewellery Catalogue',
    visibilityScope: 'PUBLIC',
    visibilityMode: 'FULL',
    preset: '168',
    customExpiresAt: '',
    clientAccountId: '',
    clientId: '',
    clientCode: '',
  });
  const [creatingShare, setCreatingShare] = useState(false);
  const [shareError, setShareError] = useState('');
  const [latestShare, setLatestShare] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  const markImageFailed = useCallback((url) => {
    if (!url) return;
    setFailedImgUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const showToastMsg = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const sharesLoadedRef = useRef(false);
  const clientsLoadedRef = useRef(false);
  const requestsLoadedRef = useRef(false);

  const loadData = useCallback(async ({ manual = false } = {}) => {
    if (dataInFlightRef.current) return;
    if (!manual && Date.now() < cooldownUntilRef.current) {
      setLoading(false);
      return;
    }
    if (manual) cooldownUntilRef.current = 0;

    dataInFlightRef.current = true;
    setLoading(true);
    try {
      const bomsRes = await apiRequest('/inventory/sku-boms');
      if (bomsRes.success) {
        setDesigns(bomsRes.boms || []);
        setFailedImgUrls(new Set());
      }
      setLoadError('');
      cooldownUntilRef.current = 0;
    } catch (err) {
      if (!err?.status || err.status >= 500) {
        cooldownUntilRef.current = Date.now() + 30000;
      }
      setLoadError(err.message || 'Failed to load Design Master.');
    } finally {
      dataInFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData({ manual: false });
  }, [loadData]);

  // Lazy-load design-requests only when PIPELINE subtab is active
  useEffect(() => {
    if (subTab !== 'PIPELINE' || requestsLoadedRef.current) return;
    requestsLoadedRef.current = true;
    apiRequest('/inventory/design-requests')
      .then((res) => {
        if (res?.success) setDesignRequests(res.requests || []);
      })
      .catch(() => {
        requestsLoadedRef.current = false;
      });
  }, [subTab]);

  // Lazy-load catalogue-shares & cached client-codes only when Share modal opens
  useEffect(() => {
    if (!shareModalOpen) return;
    if (!sharesLoadedRef.current) {
      sharesLoadedRef.current = true;
      apiRequest('/inventory/catalogue-shares')
        .then((res) => {
          if (res?.success) setShares(res.shares || []);
        })
        .catch(() => {
          sharesLoadedRef.current = false;
        });
    }
    if (!clientsLoadedRef.current) {
      clientsLoadedRef.current = true;
      apiRequest('/inventory/client-codes', { ttlMs: 60000 })
        .then((res) => {
          if (res?.success) setClientCodes(res.clients || []);
        })
        .catch(() => {
          clientsLoadedRef.current = false;
        });
    }
  }, [shareModalOpen]);

  const handleBackfillSync = async () => {
    setSyncing(true);
    try {
      const res = await apiRequest('/inventory/sku-boms/backfill', { method: 'POST' });
      if (res.success) {
        if (Array.isArray(res.boms)) {
          setDesigns(res.boms);
          setFailedImgUrls(new Set());
        }
        showToastMsg(res.message || 'Jewellery SKUs synced into Design Master.');
        if (onRefreshInventory) onRefreshInventory();
      }
    } catch (err) {
      showToastMsg(err.message || 'Failed to sync existing jewellery.');
    } finally {
      setSyncing(false);
    }
  };

  const categoryOptions = useMemo(
    () =>
      Array.from(
        new Set(designs.map((d) => String(d.category || 'Jewellery').trim()).filter(Boolean))
      ).sort(),
    [designs]
  );

  const metalOptions = useMemo(
    () =>
      Array.from(
        new Set(designs.map((d) => String(d.metal || '').trim()).filter(Boolean))
      ).sort(),
    [designs]
  );

  const purityOptions = useMemo(
    () =>
      Array.from(
        new Set(designs.map((d) => String(d.fineness || '').trim()).filter(Boolean))
      ).sort(),
    [designs]
  );

  const filteredDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minW = parseFiniteNumber(minWeight);
    const maxW = parseFiniteNumber(maxWeight);
    const minP = parseFiniteNumber(minPrice);
    const maxP = parseFiniteNumber(maxPrice);

    return designs.filter((b) => {
      if (!b || b.is_active === false) return false;
      if (q) {
        const hay = `${b.sku || ''} ${b.item_name || ''} ${b.design_no || ''} ${b.collection || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (categoryFilter !== 'ALL') {
        if (String(b.category || 'Jewellery').toLowerCase() !== categoryFilter.toLowerCase()) return false;
      }
      if (metalFilter !== 'ALL') {
        if (String(b.metal || '').toLowerCase() !== metalFilter.toLowerCase()) return false;
      }
      if (purityFilter !== 'ALL') {
        if (String(b.fineness || '').toLowerCase() !== purityFilter.toLowerCase()) return false;
      }
      if (stockFilter !== 'ALL') {
        const stockNum = parseFiniteNumber(b.current_stock) ?? 0;
        if (stockFilter === 'IN_STOCK' && stockNum <= 0) return false;
        if (stockFilter === 'LOW_STOCK' && b.stock_status !== 'LOW_STOCK') return false;
        if (stockFilter === 'MADE_TO_ORDER' && stockNum > 0) return false;
      }
      const gw = parseFiniteNumber(b.gross_wt);
      const nw = parseFiniteNumber(b.net_wt);
      const wt = gw !== null && gw > 0 ? gw : nw ?? 0;
      if (minW !== null && wt < minW) return false;
      if (maxW !== null && wt > maxW) return false;
      const price = parseFiniteNumber(b.catalogue_price ?? b.cataloguePrice ?? b.selling_price) ?? 0;
      if (minP !== null && price < minP) return false;
      if (maxP !== null && price > maxP) return false;
      return true;
    });
  }, [designs, search, categoryFilter, metalFilter, purityFilter, stockFilter, minWeight, maxWeight, minPrice, maxPrice]);

  const toggleSelected = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setMetalFilter('ALL');
    setPurityFilter('ALL');
    setStockFilter('ALL');
    setMinWeight('');
    setMaxWeight('');
    setMinPrice('');
    setMaxPrice('');
    setSelectedIds([]);
  };

  const filteredSelectedIds = selectedIds.filter((id) => filteredDesigns.some((d) => d.id === id));
  const rawShareSelection =
    filteredSelectedIds.length > 0
      ? filteredDesigns.filter((d) => filteredSelectedIds.includes(d.id))
      : filteredDesigns;
  const shareTargetDesigns = rawShareSelection.filter((d) => {
    if (d.is_public !== false) return true;
    if (shareForm.visibilityScope === 'PRIVATE_CLIENT' && (shareForm.clientId || shareForm.clientCode)) {
      const idMatch = shareForm.clientId && Number(d.assigned_client_id) === Number(shareForm.clientId);
      const codeMatch =
        shareForm.clientCode &&
        String(d.assigned_client_code || '').toUpperCase() === String(shareForm.clientCode).toUpperCase();
      return Boolean(idMatch || codeMatch);
    }
    return false;
  });
  const excludedPrivateCount = rawShareSelection.length - shareTargetDesigns.length;

  const approvedDesignIndex = useMemo(
    () => buildApprovedDesignIndex(designRequests),
    [designRequests]
  );

  const catalogueCounts = useMemo(
    () =>
      getDesignCatalogueCounts({
        designs,
        filteredDesigns,
        shareTargetDesigns,
        selectedIds: filteredSelectedIds,
        designRequests,
      }),
    [designs, filteredDesigns, shareTargetDesigns, filteredSelectedIds, designRequests]
  );

  const copyShareUrl = (token, key = token) => {
    const fullUrl = `${window.location.origin}/catalogue/${token}`;
    navigator.clipboard?.writeText(fullUrl).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2200);
  };

  const handleGenerateShare = async (e) => {
    e.preventDefault();
    setShareError('');
    if (
      shareForm.visibilityScope === 'PRIVATE_CLIENT' &&
      !shareForm.clientAccountId &&
      !shareForm.clientId &&
      !shareForm.clientCode
    ) {
      setShareError('Select a specific client from Account Master / Client Code for a Private Client link.');
      return;
    }
    if (shareTargetDesigns.length === 0) {
      setShareError('Select or filter at least 1 design to share.');
      return;
    }
    if (shareForm.preset === 'custom' && !shareForm.customExpiresAt) {
      setShareError('Please pick a custom expiry date & time.');
      return;
    }

    setCreatingShare(true);
    try {
      const isPrivateScope = shareForm.visibilityScope === 'PRIVATE_CLIENT';
      const payload = {
        title: shareForm.title || 'Curated Jewellery Catalogue',
        visibility_mode: shareForm.visibilityMode || 'FULL',
        visibility_scope: shareForm.visibilityScope || 'PUBLIC',
        filters: {
          search,
          category: categoryFilter,
          metal: metalFilter,
          purity: purityFilter,
          stockStatus: stockFilter,
          minWeight,
          maxWeight,
          minPrice,
          maxPrice,
        },
        sku_ids: shareTargetDesigns.map((d) => d.id),
        client_account_id: isPrivateScope ? shareForm.clientAccountId || null : null,
        account_id: isPrivateScope ? shareForm.clientAccountId || null : null,
        client_id: isPrivateScope && shareForm.clientId ? Number(shareForm.clientId) : null,
        client_code: isPrivateScope ? shareForm.clientCode || '' : '',
      };
      if (shareForm.preset === 'custom') {
        payload.expires_at = new Date(shareForm.customExpiresAt).toISOString();
      } else {
        payload.duration_hours = Number(shareForm.preset || 168);
      }

      const res = await apiRequest('/inventory/catalogue-shares', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.success && res.share) {
        setLatestShare(res.share);
        setShares((prev) => [res.share, ...prev]);
        copyShareUrl(res.share.token, 'latest');
      }
    } catch (err) {
      setShareError(err.message || 'Failed to generate share link.');
    } finally {
      setCreatingShare(false);
    }
  };

  const handleRevokeShare = async (id) => {
    try {
      await apiRequest(`/inventory/catalogue-shares/${id}`, { method: 'DELETE' });
      setShares((prev) =>
        prev.map((s) => (s.id === id ? { ...s, is_active: false, is_expired: true } : s))
      );
      showToastMsg('Share link revoked.');
    } catch (err) {
      showToastMsg(err.message || 'Failed to revoke link.');
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-700" />
              <span>Design Master</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Showing {catalogueCounts.showingCount} of {catalogueCounts.totalCount} shop design(s) • Inherited SKU images &amp; retail specs
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-neutral-100 border border-neutral-200 text-xs">
            <button
              type="button"
              onClick={() => switchSubTab('CATALOGUE')}
              className={`px-3.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'CATALOGUE' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-700" />
              <span>SKU Catalogue</span>
            </button>
            <button
              type="button"
              onClick={() => switchSubTab('PIPELINE')}
              className={`px-3.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                subTab === 'PIPELINE' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 text-amber-700" />
              <span>Design Pipeline / Requests</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {toast && (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
              {toast}
            </span>
          )}
          {(canCreateBom || canEditBom) && (
            <button
              type="button"
              onClick={handleBackfillSync}
              disabled={syncing}
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Existing Jewellery'}</span>
            </button>
          )}

          {canCreateBom && (
            <button
              type="button"
              onClick={() => setSkuModal({ open: true, initialBom: null })}
              className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create SKU &amp; BOM</span>
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-neutral-50 border border-neutral-200 text-[11px] tabular-nums"
              data-testid="catalogue-counters"
            >
              <span className="inline-flex items-center gap-1 text-neutral-700 font-medium">
                <span className="text-neutral-400">Showing</span>
                <strong className="font-semibold text-neutral-900">{catalogueCounts.showingCount}</strong>
                <span className="text-neutral-400">/ {catalogueCounts.totalCount}</span>
              </span>
              <span className="text-neutral-300" aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1 text-sky-800 font-medium">
                <span className="text-sky-600">Filtered</span>
                <strong className="font-semibold text-sky-950">{catalogueCounts.filteredCount}</strong>
              </span>
              <span className="text-neutral-300" aria-hidden="true">•</span>
              <span
                className="inline-flex items-center gap-1 text-emerald-800 font-medium"
                title={`${catalogueCounts.approvedCount} approved in view (${catalogueCounts.totalApprovedCount} approved total)`}
              >
                <span className="text-emerald-600">Approved</span>
                <strong className="font-semibold text-emerald-950">{catalogueCounts.approvedCount}</strong>
              </span>
              {catalogueCounts.selectedCount > 0 && (
                <>
                  <span className="text-neutral-300" aria-hidden="true">•</span>
                  <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                    <span className="text-amber-600">Selected</span>
                    <strong className="font-semibold text-amber-950">{catalogueCounts.selectedCount}</strong>
                  </span>
                </>
              )}
            </div>

            {canShareCatalogue && (
              <button
                type="button"
                onClick={() => {
                  setShareError('');
                  setLatestShare(null);
                  setShareForm({
                    title: 'Curated Jewellery Catalogue',
                    visibilityScope: 'PUBLIC',
                    visibilityMode: 'FULL',
                    preset: '168',
                    customExpiresAt: '',
                    clientAccountId: '',
                    clientId: '',
                    clientCode: '',
                  });
                  setShareModalOpen(true);
                }}
                disabled={rawShareSelection.length === 0}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>
                  Share Filtered Catalogue ({shareTargetDesigns.length})
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Actionable error bar on Catalogue load failure */}
      {subTab === 'CATALOGUE' && loadError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => loadData({ manual: true })}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {subTab === 'PIPELINE' ? (
        <DesignPipelinePanel
          designs={designs}
          stoneItems={stoneItems}
          isAdmin={isAdmin}
          canCreate={canCreateBom}
          canEdit={canEditBom}
          canStoneIssue={canStoneIssue}
          canStoneReturn={canStoneReturn}
          canShowNames={canShowNames}
          refreshKey={pipelineRefreshKey}
          onOpenCreateSkuBom={(bomDraft) => setSkuModal({ open: true, initialBom: bomDraft })}
          onRefreshParent={() => {
            loadData();
            if (onRefreshInventory) onRefreshInventory();
          }}
        />
      ) : (
        <>
      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-amber-700" /> Filter Designs
          </span>
          <div className="flex items-center gap-3 text-xs">
            {filteredSelectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-amber-700 hover:underline cursor-pointer"
              >
                Clear Selection ({filteredSelectedIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="text-neutral-500 hover:text-neutral-800 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU code, design no, or title..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs focus:outline-none focus:border-amber-700"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
          >
            <option value="ALL">All Item Types</option>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={metalFilter}
            onChange={(e) => setMetalFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
          >
            <option value="ALL">All Metals</option>
            {metalOptions.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            value={purityFilter}
            onChange={(e) => setPurityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
          >
            <option value="ALL">All Purities</option>
            {purityOptions.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
          >
            <option value="ALL">All Stock Statuses</option>
            <option value="IN_STOCK">In Stock Only</option>
            <option value="LOW_STOCK">Low Stock</option>
            <option value="MADE_TO_ORDER">Made to Order / 0 Stock</option>
          </select>
          <input
            type="number"
            step="0.01"
            value={minWeight}
            onChange={(e) => setMinWeight(e.target.value)}
            placeholder="Min Wt (g)"
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono"
          />
          <input
            type="number"
            step="0.01"
            value={maxWeight}
            onChange={(e) => setMaxWeight(e.target.value)}
            placeholder="Max Wt (g)"
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono"
          />
          <input
            type="number"
            step="1"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder={`Min Price (${currency})`}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono"
          />
          <input
            type="number"
            step="1"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder={`Max Price (${currency})`}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono"
          />
        </div>
      </div>

      {/* Catalogue Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-400">
          Loading Design Master catalogue...
        </div>
      ) : filteredDesigns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center space-y-2">
          <p className="text-sm font-medium text-neutral-700">No designs match the current filters</p>
          <p className="text-xs text-neutral-400">
            Click &ldquo;Sync Existing Jewellery&rdquo; to backfill existing items or create a new SKU &amp; BOM.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredDesigns.map((d) => {
            const resolvedImgs = Array.from(
              new Set(
                (Array.isArray(d.images) ? d.images : [])
                  .map((src) => resolveMediaUrl(src))
                  .filter(Boolean)
              )
            );
            const validImgs = resolvedImgs.filter((url) => !failedImgUrls.has(url)).slice(0, 5);
            const primaryImg = validImgs[0] || '';
            const cardActiveIdx = Math.min(cardImgIdxMap[d.id] || 0, Math.max(0, validImgs.length - 1));
            const activeCardImg = validImgs[cardActiveIdx] || primaryImg;
            const isSelected = filteredSelectedIds.includes(d.id);
            const stockCount = parseFiniteNumber(d.current_stock) ?? 0;
            const inStock = stockCount > 0;
            const sellingPrice = parseFiniteNumber(d.catalogue_price ?? d.cataloguePrice ?? d.selling_price);
            const isApproved = isDesignApproved(
              d,
              approvedDesignIndex.approvedRequestIds,
              approvedDesignIndex.approvedSkus
            );
            const grossDisplay = formatWeight(d.gross_wt, {
              verified: isWeightVerified(d, 'gross_wt'),
            });
            const netDisplay = formatWeight(d.net_wt, {
              verified: isWeightVerified(d, 'net_wt'),
            });
            const metalPurityParts = [d.metal, d.fineness]
              .map((v) => String(v || '').trim())
              .filter(Boolean);
            const categoryLabel = String(d.category || '').trim();
            const specLine =
              [...metalPurityParts, categoryLabel].filter(Boolean).join(' • ') || 'Jewellery';
            const cardTitle = String(d.item_name || '').trim() || d.sku || 'Untitled Design';

            return (
              <div
                key={d.id}
                onClick={() => {
                  setPreviewDesign(d);
                  setPreviewImgIdx(0);
                }}
                className={`group bg-white rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col h-full ${
                  isSelected
                    ? 'border-amber-600 ring-2 ring-amber-200'
                    : 'border-neutral-200 hover:border-amber-300 hover:shadow-md'
                }`}
              >
                <div className="relative h-52 w-full shrink-0 bg-white p-3.5 border-b border-neutral-100 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelected(d.id);
                    }}
                    title="Include in specific selection"
                    className={`absolute top-2.5 left-2.5 z-10 w-6 h-6 rounded-lg border flex items-center justify-center text-[11px] cursor-pointer ${
                      isSelected
                        ? 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-white/90 border-neutral-200 text-transparent hover:border-amber-400'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  <span
                    className={`absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      inStock
                        ? d.stock_status === 'LOW_STOCK'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                    }`}
                  >
                    {inStock ? `In Stock (${stockCount})` : 'Made to Order'}
                  </span>

                  {activeCardImg ? (
                    <img
                      src={activeCardImg}
                      alt={cardTitle}
                      onError={() => markImageFailed(activeCardImg)}
                      className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <DesignMediaFallback design={d} />
                  )}

                  {validImgs.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCardImgIdxMap((prev) => ({
                            ...prev,
                            [d.id]: (cardActiveIdx - 1 + validImgs.length) % validImgs.length,
                          }));
                        }}
                        aria-label="Previous design photo"
                        className="opacity-0 group-hover:opacity-100 absolute left-2 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white/90 border border-neutral-200 text-neutral-700 hover:bg-white shadow-xs flex items-center justify-center cursor-pointer transition-opacity"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCardImgIdxMap((prev) => ({
                            ...prev,
                            [d.id]: (cardActiveIdx + 1) % validImgs.length,
                          }));
                        }}
                        aria-label="Next design photo"
                        className="opacity-0 group-hover:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white/90 border border-neutral-200 text-neutral-700 hover:bg-white shadow-xs flex items-center justify-center cursor-pointer transition-opacity"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <span className="absolute bottom-2 left-2.5 z-10 px-1.5 py-0.5 rounded-full bg-white/90 border border-neutral-200 text-neutral-700 text-[9px] font-medium">
                        {cardActiveIdx === 0 ? 'Primary' : `View ${cardActiveIdx + 1}`}
                      </span>
                      <span className="absolute bottom-2 right-2.5 z-10 px-2 py-0.5 rounded-full bg-neutral-900/70 text-white text-[10px]">
                        {cardActiveIdx + 1} / {validImgs.length}
                      </span>
                    </>
                  )}
                </div>

                {validImgs.length > 1 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="px-3 py-1.5 bg-neutral-50/70 border-b border-neutral-100 flex items-center gap-1.5 overflow-x-auto"
                    data-testid="design-card-gallery-strip"
                  >
                    {validImgs.map((thumbUrl, tIdx) => (
                      <button
                        key={tIdx}
                        type="button"
                        onClick={() =>
                          setCardImgIdxMap((prev) => ({ ...prev, [d.id]: tIdx }))
                        }
                        title={tIdx === 0 ? 'Primary Image' : `Additional Image ${tIdx}`}
                        className={`relative w-8 h-8 rounded-lg border bg-white p-0.5 shrink-0 cursor-pointer overflow-hidden ${
                          cardActiveIdx === tIdx
                            ? 'border-amber-700 ring-1 ring-amber-400'
                            : 'border-neutral-200 hover:border-amber-300'
                        }`}
                      >
                        <img
                          src={thumbUrl}
                          alt={`${cardTitle} view ${tIdx + 1}`}
                          onError={() => markImageFailed(thumbUrl)}
                          className="w-full h-full object-contain"
                        />
                        {tIdx === 0 && (
                          <span className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-amber-600" />
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <div className="p-4 flex-1 flex flex-col text-xs">
                  <div className="flex-1 flex flex-col">
                    {(d.is_public === false || isApproved) && (
                      <div className="flex flex-wrap items-center gap-1.5 mb-2">
                        {d.is_public === false && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold font-mono max-w-full truncate">
                            Private
                            {d.assigned_client_code
                              ? ` • ${d.assigned_client_code}${canShowNames && d.assigned_client_name ? ` (${d.assigned_client_name})` : ''}`
                              : ''}
                          </span>
                        )}
                        {isApproved && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                            Approved
                          </span>
                        )}
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-amber-800 text-[11px] truncate">
                          {d.sku}
                        </span>
                        {d.design_no && (
                          <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                            {d.design_no}
                          </span>
                        )}
                      </div>
                      <h3 className="font-semibold text-neutral-900 line-clamp-2 leading-snug">
                        {cardTitle}
                      </h3>
                      <p className="text-[11px] text-neutral-500 truncate">
                        {specLine}
                      </p>
                    </div>
                  </div>

                  <div className="mt-auto pt-3 space-y-2.5">
                    <div className="pt-2 border-t border-neutral-100 flex items-baseline justify-between gap-2">
                      <span className="text-[10px] text-neutral-400 font-mono truncate">
                        Gr {grossDisplay} / Net {netDisplay}
                      </span>
                      <span className="font-mono font-semibold text-neutral-900 text-sm shrink-0">
                        {d.valuation_hidden
                          ? 'Restricted'
                          : sellingPrice !== null && sellingPrice > 0
                          ? `${currency}${sellingPrice.toLocaleString('en-IN')}`
                          : 'On Request'}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <AuditBadge variant="table" record={d} />
                      </div>
                      {canEditBom && (
                        <div className="flex items-center gap-1 shrink-0">
                          <Link
                            to={`/inventory/sku/${encodeURIComponent(d.id)}/edit`}
                            state={{ returnTo: '/inventory?tab=DESIGN_MASTER' }}
                            onClick={(e) => e.stopPropagation()}
                            title="Open in Full-Page Editor"
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-amber-50 hover:border-amber-300 text-neutral-600 hover:text-amber-800"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSkuModal({ open: true, initialBom: d });
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 cursor-pointer whitespace-nowrap"
                          >
                            Edit BOM
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active & Expired Shareable Links */}
      {shares.length > 0 && (
        <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Generated Shared Catalogue Links ({shares.length})
          </h3>
          <div className="divide-y divide-neutral-100 text-xs">
            {shares.map((s) => (
              <div
                key={s.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-neutral-900">{s.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        s.is_expired
                          ? 'bg-neutral-100 text-neutral-500'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {s.is_expired ? 'Expired / Revoked' : 'Active'}
                    </span>
                    <span className="text-[11px] text-neutral-400">
                      {s.item_count} design(s) • {s.view_count || 0} view(s) • {s.conversion_order_count || 0} order(s) • {s.conversion_inquiry_count || 0} quote(s)
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-medium">
                      {SHARE_VISIBILITY_MODES.find((m) => m.key === s.visibility_mode)?.label || 'Images + Weights + Pricing'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${
                        s.visibility_scope === 'PRIVATE_CLIENT' || s.client_code
                          ? 'bg-purple-50 border-purple-200 text-purple-800'
                          : 'bg-sky-50 border-sky-200 text-sky-800'
                      }`}
                    >
                      {s.visibility_scope === 'PRIVATE_CLIENT' || s.client_code
                        ? `Private • ${s.client_code || 'Assigned Client'}`
                        : 'Public Link'}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5 flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-neutral-400" />
                    <span>
                      Expires: {s.expires_at ? new Date(s.expires_at).toLocaleString('en-IN') : '—'}
                    </span>
                  </div>
                  <AuditBadge variant="inline" record={s} className="mt-1" />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyShareUrl(s.token)}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === s.token ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === s.token ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <a
                    href={`/catalogue/${s.token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </a>
                  {!s.is_expired && canRevokeShare && (
                    <button
                      type="button"
                      onClick={() => handleRevokeShare(s.id)}
                      className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Revoke link immediately"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
        </>
      )}

      {/* Design Detail Drawer (with 5-slot Gallery Carousel, Specs, BOM & Moulds) */}
      {previewDesign && (() => {
        const previewResolvedImgs = Array.from(
          new Set(
            (Array.isArray(previewDesign.images) ? previewDesign.images : [])
              .map((src) => resolveMediaUrl(src))
              .filter(Boolean)
          )
        ).slice(0, 5);
        const safeIdx = Math.min(previewImgIdx, Math.max(0, previewResolvedImgs.length - 1));
        const currentPreviewUrl = previewResolvedImgs[safeIdx] || '';
        const activePreviewImg =
          currentPreviewUrl && !failedImgUrls.has(currentPreviewUrl) ? currentPreviewUrl : '';
        const previewPrice = parseFiniteNumber(previewDesign.catalogue_price ?? previewDesign.cataloguePrice ?? previewDesign.selling_price);
        const previewStock = parseFiniteNumber(previewDesign.current_stock) ?? 0;
        const previewMoulds = Array.isArray(previewDesign.mould_details) ? previewDesign.mould_details : [];
        const previewStones = Array.isArray(previewDesign.stone_bom) ? previewDesign.stone_bom : [];
        const previewComponents = Array.isArray(previewDesign.component_bom) ? previewDesign.component_bom : [];

        return (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
          onClick={() => setPreviewDesign(null)}
          data-testid="design-detail-drawer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl border-l border-neutral-200 flex flex-col"
          >
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between sticky top-0 bg-white z-20">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-amber-800">{previewDesign.sku}</span>
                  {previewDesign.design_no && (
                    <span className="font-mono text-[11px] text-neutral-400">({previewDesign.design_no})</span>
                  )}
                </div>
                <h3 className="text-sm font-semibold text-neutral-900 truncate">{previewDesign.item_name}</h3>
              </div>
              <div className="flex items-center gap-2">
                {canEditBom && (
                  <Link
                    to={`/inventory/sku/${encodeURIComponent(previewDesign.id)}/edit`}
                    state={{ returnTo: '/inventory?tab=DESIGN_MASTER' }}
                    className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Maximize2 className="w-3.5 h-3.5" /> Full Page
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewDesign(null)}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5 text-xs flex-1">
              {/* Carousel Gallery Preview */}
              <div className="space-y-2.5">
                <div className="relative h-72 bg-white border border-neutral-200 rounded-2xl p-4 flex items-center justify-center">
                  {activePreviewImg ? (
                    <img
                      src={activePreviewImg}
                      alt={previewDesign.item_name || previewDesign.sku}
                      onError={() => markImageFailed(activePreviewImg)}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <DesignMediaFallback design={previewDesign} compact />
                  )}

                  {previewResolvedImgs.length > 0 && (
                    <span
                      className={`absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                        safeIdx === 0
                          ? 'bg-amber-700 text-white'
                          : 'bg-neutral-100 text-neutral-700 border border-neutral-200'
                      }`}
                    >
                      {safeIdx === 0 && <Star className="w-2.5 h-2.5" />}
                      {safeIdx === 0 ? 'Primary Image (Main)' : `Additional Image #${safeIdx}`}
                    </span>
                  )}

                  {previewResolvedImgs.length > 1 && (
                    <>
                      <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-neutral-900/75 text-white text-[10px] font-mono">
                        {safeIdx + 1} / {previewResolvedImgs.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImgIdx(
                            (safeIdx - 1 + previewResolvedImgs.length) % previewResolvedImgs.length
                          )
                        }
                        aria-label="Previous image"
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 border border-neutral-200 shadow flex items-center justify-center text-neutral-700 hover:bg-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImgIdx((safeIdx + 1) % previewResolvedImgs.length)
                        }
                        aria-label="Next image"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 border border-neutral-200 shadow flex items-center justify-center text-neutral-700 hover:bg-white cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>

                {previewResolvedImgs.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {previewResolvedImgs.map((resolvedSrc, idx) => {
                      const thumbFailed = failedImgUrls.has(resolvedSrc);
                      return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPreviewImgIdx(idx)}
                        className={`relative w-16 h-16 rounded-xl border p-1 bg-white cursor-pointer flex items-center justify-center ${
                          safeIdx === idx ? 'border-amber-700 ring-2 ring-amber-300' : 'border-neutral-200 hover:border-amber-300'
                        }`}
                      >
                        {idx === 0 && (
                          <span className="absolute -top-1.5 -right-1.5 px-1 py-0.2 rounded bg-amber-700 text-white text-[8px] font-bold">
                            MAIN
                          </span>
                        )}
                        {thumbFailed ? (
                          <ImageOff className="w-4 h-4 text-neutral-300" />
                        ) : (
                          <img
                            src={resolvedSrc}
                            alt={`View ${idx + 1}`}
                            onError={() => markImageFailed(resolvedSrc)}
                            className="w-full h-full object-contain"
                          />
                        )}
                      </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Core Specs & Price */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
                <div>
                  <span className="text-neutral-400 block text-[10px]">Item Type</span>
                  <span className="font-semibold text-neutral-900">{previewDesign.category || '—'}</span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px]">Metal / Purity</span>
                  <span className="font-semibold text-neutral-900">
                    {[previewDesign.metal, previewDesign.fineness].filter(Boolean).join(' • ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px]">Gross Weight</span>
                  <span className="font-mono font-semibold text-neutral-900">
                    {formatWeight(previewDesign.gross_wt, {
                      verified: isWeightVerified(previewDesign, 'gross_wt'),
                      decimals: 3,
                      spaceBeforeUnit: true,
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px]">Net Weight</span>
                  <span className="font-mono font-semibold text-neutral-900">
                    {formatWeight(previewDesign.net_wt, {
                      verified: isWeightVerified(previewDesign, 'net_wt'),
                      decimals: 3,
                      spaceBeforeUnit: true,
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px]">Metal Color / Size</span>
                  <span className="text-neutral-800">
                    {[previewDesign.color, previewDesign.size].filter(Boolean).join(' / ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 block text-[10px]">Stock</span>
                  <span className="font-semibold text-neutral-900">
                    {previewStock > 0 ? `${previewStock} in vault` : 'Made to Order'}
                  </span>
                </div>
                <div className="col-span-2 flex items-center justify-between bg-amber-50/80 border border-amber-200 rounded-lg px-3 py-1.5">
                  <span className="font-medium text-amber-900">Catalogue Price</span>
                  <span className="font-mono text-sm font-bold text-amber-900">
                    {previewDesign.valuation_hidden
                      ? 'Restricted'
                      : previewPrice !== null && previewPrice > 0
                      ? `${currency}${previewPrice.toLocaleString('en-IN')}`
                      : 'On Request'}
                  </span>
                </div>
              </div>

              {/* BOM Breakdown Summaries */}
              {Array.isArray(previewDesign.default_process_ids) && previewDesign.default_process_ids.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-neutral-600 uppercase tracking-wider">Process Sequence</span>
                  <div className="flex flex-wrap gap-1.5">
                    {previewDesign.default_process_ids.map((code, i) => (
                      <span key={`${code}-${i}`} className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 font-mono text-[11px] text-amber-900">
                        {i + 1}. {code}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {previewStones.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-neutral-600 uppercase tracking-wider inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-700" /> Stone BOM ({previewStones.length})
                  </span>
                  <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl bg-neutral-50/60">
                    {previewStones.map((s, idx) => (
                      <div key={idx} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-medium text-neutral-800">{s.stone_sku || 'Stone'}</span>
                        <span className="text-neutral-500">
                          {[s.shape, s.color, s.quality, s.setting_type].filter(Boolean).join(' • ')}
                        </span>
                        <span className="font-mono text-neutral-700">{s.pcs || 0} pcs • {s.total_ct || 0} ct</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {previewComponents.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-neutral-600 uppercase tracking-wider inline-flex items-center gap-1">
                    <Boxes className="w-3 h-3 text-amber-700" /> Component BOM ({previewComponents.length})
                  </span>
                  <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl bg-neutral-50/60">
                    {previewComponents.map((c, idx) => (
                      <div key={idx} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-neutral-800">{c.name || c.comp_sku}</span>
                        <span className="text-neutral-500">{[c.metal, c.purity].filter(Boolean).join(' • ')}</span>
                        <span className="font-mono text-neutral-700">{c.pcs ?? c.qty ?? 1} pcs • {c.weight ?? c.wt ?? 0}g</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {previewMoulds.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-neutral-600 uppercase tracking-wider inline-flex items-center gap-1">
                    <Hammer className="w-3 h-3 text-amber-700" /> Die / Mould Details ({previewMoulds.length})
                  </span>
                  <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl bg-neutral-50/60">
                    {previewMoulds.map((m, idx) => (
                      <div key={idx} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-neutral-900">{m.mould_no}</span>
                        <span className="text-neutral-600">
                          {m.pcs || 1} pcs • Wax {m.wax_wt || 0}g • {m.metal || '—'}
                          {m.notes ? ` • ${m.notes}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewDesign;
                    setPreviewDesign(null);
                    setSkuModal({ open: true, initialBom: target });
                  }}
                  className="py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer"
                >
                  Open in SKU &amp; BOM Modal
                </button>
                <Link
                  to={`/inventory/sku/${encodeURIComponent(previewDesign.id)}/edit`}
                  state={{ returnTo: '/inventory?tab=DESIGN_MASTER' }}
                  className="py-2.5 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium text-center inline-flex items-center justify-center gap-1.5"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Open Full Page Workspace</span>
                </Link>
              </div>
              <AuditBadge variant="detail" record={previewDesign} />
            </div>
          </div>
        </div>
        );
      })()}

      {/* Share Filtered Catalogue Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-4xl w-[92vw] max-h-[85vh] overflow-y-auto p-5 space-y-3.5 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-neutral-900">Share Filtered Catalogue</h3>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {shareError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {shareError}
              </div>
            )}

            {latestShare ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <p className="font-semibold text-emerald-900">Shareable Catalogue Link Ready</p>
                  <p className="text-[11px] text-emerald-800">
                    Includes {latestShare.item_count} design(s) • Expires{' '}
                    {new Date(latestShare.expires_at).toLocaleString('en-IN')}
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={`${window.location.origin}/catalogue/${latestShare.token}`}
                      className="flex-1 px-2.5 py-2 bg-white border border-emerald-200 rounded-lg font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => copyShareUrl(latestShare.token, 'latest')}
                      className="px-3 py-2 rounded-lg bg-emerald-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'latest' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'latest' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <a
                    href={`/catalogue/${latestShare.token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-700 font-medium inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview Public Page
                  </a>
                  <button
                    type="button"
                    onClick={() => setShareModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-neutral-900 text-white font-medium cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleGenerateShare} className="space-y-3.5">
                {/* Top Full-Width Compact Summary Strip */}
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    Sharing <strong>{shareTargetDesigns.length}</strong>{' '}
                    {filteredSelectedIds.length > 0 ? 'selected' : 'filtered'} public design(s). Private costs and margins are automatically excluded.
                  </div>
                  {excludedPrivateCount > 0 && (
                    <div className="text-[11px] font-medium text-amber-800">
                      {excludedPrivateCount} private/client-exclusive SKU(s) omitted from public sharing.
                    </div>
                  )}
                </div>

                {/* Compact 2-Column Body */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {/* Left Column: Catalogue Title + Access Control + Link Expiry */}
                  <div className="space-y-3">
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">Catalogue Title</label>
                      <input
                        type="text"
                        required
                        value={shareForm.title}
                        onChange={(e) => setShareForm((p) => ({ ...p, title: e.target.value }))}
                        className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                      />
                    </div>

                    <div>
                      <label className="block font-medium text-neutral-700 mb-1.5">Access Control</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setShareForm((p) => ({
                              ...p,
                              visibilityScope: 'PUBLIC',
                              clientAccountId: '',
                              clientId: '',
                              clientCode: '',
                            }))
                          }
                          className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                            shareForm.visibilityScope === 'PUBLIC'
                              ? 'bg-amber-50 border-amber-600 text-amber-950'
                              : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                          }`}
                        >
                          <div className="font-semibold text-xs">Public Link</div>
                          <div className="text-[10px] opacity-80 mt-0.5 leading-snug">
                            Open viewing; login required for Bag, Order or Quote.
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setShareForm((p) => ({
                              ...p,
                              visibilityScope: 'PRIVATE_CLIENT',
                            }))
                          }
                          className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                            shareForm.visibilityScope === 'PRIVATE_CLIENT'
                              ? 'bg-purple-50 border-purple-600 text-purple-950'
                              : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                          }`}
                        >
                          <div className="font-semibold text-xs">Specific Client (Private)</div>
                          <div className="text-[10px] opacity-80 mt-0.5 leading-snug">
                            Requires matching Client Portal sign-in (401/403 enforced).
                          </div>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-neutral-700 mb-1.5">Link Expiry</label>
                      <div className="grid grid-cols-2 gap-2">
                        {DURATION_PRESETS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setShareForm((p) => ({ ...p, preset: opt.id }))}
                            className={`py-1.5 px-3 rounded-xl border text-left font-medium cursor-pointer ${
                              shareForm.preset === opt.id
                                ? 'bg-amber-50 border-amber-600 text-amber-900'
                                : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {shareForm.preset === 'custom' && (
                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">Custom Expiry Date &amp; Time *</label>
                        <input
                          type="datetime-local"
                          required
                          value={shareForm.customExpiresAt}
                          onChange={(e) => setShareForm((p) => ({ ...p, customExpiresAt: e.target.value }))}
                          className="w-full px-3 py-1.5 border border-neutral-200 rounded-xl bg-neutral-50"
                        />
                      </div>
                    )}
                  </div>

                  {/* Right Column: Content Visibility + Client Selector + Footer Buttons */}
                  <div className="space-y-3">
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1.5">Shared Catalogue Content Visibility</label>
                      <div className="space-y-1.5">
                        {SHARE_VISIBILITY_MODES.map((mode) => (
                          <button
                            key={mode.key}
                            type="button"
                            onClick={() => setShareForm((p) => ({ ...p, visibilityMode: mode.key }))}
                            className={`w-full px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                              shareForm.visibilityMode === mode.key
                                ? 'bg-amber-50 border-amber-600 text-amber-950'
                                : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                            }`}
                          >
                            <div className="font-semibold text-xs">{mode.label}</div>
                            <div className="text-[11px] opacity-80 mt-0.5 leading-snug">{mode.description}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {shareForm.visibilityScope === 'PRIVATE_CLIENT' && (
                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">
                          Select Client (Account Master / Client Code) *
                        </label>
                        <select
                          required
                          value={shareForm.clientAccountId || shareForm.clientId || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            const match = clientCodes.find(
                              (c) => String(c.account_id || '') === val || String(c.id || c.client_id || '') === val
                            );
                            setShareForm((p) => ({
                              ...p,
                              clientAccountId: match?.account_id || '',
                              clientId: match?.id ? String(match.id) : '',
                              clientCode: match?.client_code || '',
                            }));
                          }}
                          className="w-full px-3 py-2 border border-purple-200 rounded-xl bg-purple-50/40"
                        >
                          <option value="">-- Choose Client Account --</option>
                          {clientCodes.map((c) => {
                            const valKey = c.account_id || String(c.id || c.client_id);
                            return (
                              <option key={valKey} value={valKey}>
                                {c.client_code} {c.full_name || (c.label && c.label !== c.client_code) ? `— ${c.full_name || c.label}` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
                      <button
                        type="button"
                        onClick={() => setShareModalOpen(false)}
                        className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={creatingShare}
                        className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
                      >
                        {creatingShare ? 'Generating...' : 'Generate Expiring URL'}
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <SkuBomModal
        isOpen={skuModal.open}
        initialBom={skuModal.initialBom}
        showCreateInventoryOption={false}
        onClose={() => setSkuModal({ open: false, initialBom: null })}
        onSaved={() => {
          setFailedImgUrls(new Set());
          loadData({ manual: true });
          setPipelineRefreshKey((k) => k + 1);
          if (onRefreshInventory) onRefreshInventory();
        }}
      />
    </div>
  );
};
