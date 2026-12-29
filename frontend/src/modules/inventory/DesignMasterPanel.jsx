import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Share2,
  Search,
  RefreshCw,
  Plus,
  Copy,
  Check,
  X,
  Layers,
  ExternalLink,
  Trash2,
  Clock,
  Eye,
  Filter,
  GitBranch,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { SkuBomModal } from '../../components/SkuBomModal.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { DesignPipelinePanel } from './DesignPipelinePanel.jsx';
import { SHARE_VISIBILITY_MODES } from '../../utils/designPipelineHelpers.js';

const DURATION_PRESETS = [
  { id: '24', label: '24 Hours' },
  { id: '168', label: '7 Days' },
  { id: '720', label: '30 Days' },
  { id: 'custom', label: 'Custom Date & Time' },
];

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
  const [shares, setShares] = useState([]);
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

  const showToastMsg = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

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
      const [bomsRes, sharesRes, clientsRes] = await Promise.all([
        apiRequest('/inventory/sku-boms'),
        apiRequest('/inventory/catalogue-shares'),
        apiRequest('/inventory/client-codes').catch(() => ({ success: false, clients: [] })),
      ]);
      if (bomsRes.success) setDesigns(bomsRes.boms || []);
      if (sharesRes.success) setShares(sharesRes.shares || []);
      if (clientsRes.success) setClientCodes(clientsRes.clients || []);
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

  const handleBackfillSync = async () => {
    setSyncing(true);
    try {
      const res = await apiRequest('/inventory/sku-boms/backfill', { method: 'POST' });
      if (res.success) {
        if (Array.isArray(res.boms)) setDesigns(res.boms);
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
    const minW = minWeight !== '' ? Number(minWeight) : null;
    const maxW = maxWeight !== '' ? Number(maxWeight) : null;
    const minP = minPrice !== '' ? Number(minPrice) : null;
    const maxP = maxPrice !== '' ? Number(maxPrice) : null;

    return designs.filter((b) => {
      if (b.is_active === false) return false;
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
        const stockNum = Number(b.current_stock || 0);
        if (stockFilter === 'IN_STOCK' && stockNum <= 0) return false;
        if (stockFilter === 'LOW_STOCK' && b.stock_status !== 'LOW_STOCK') return false;
        if (stockFilter === 'MADE_TO_ORDER' && stockNum > 0) return false;
      }
      const wt = Number(b.gross_wt || b.net_wt || 0);
      if (minW !== null && !Number.isNaN(minW) && wt < minW) return false;
      if (maxW !== null && !Number.isNaN(maxW) && wt > maxW) return false;
      const price = Number(b.selling_price || 0);
      if (minP !== null && !Number.isNaN(minP) && price < minP) return false;
      if (maxP !== null && !Number.isNaN(maxP) && price > maxP) return false;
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
              Showing {filteredDesigns.length} of {designs.length} shop design(s) • Inherited SKU images &amp; retail specs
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
            const imgs = Array.isArray(d.images) ? d.images.filter(Boolean) : [];
            const primaryImg = imgs[0] || '';
            const isSelected = filteredSelectedIds.includes(d.id);
            const inStock = Number(d.current_stock || 0) > 0;
            return (
              <div
                key={d.id}
                onClick={() => {
                  setPreviewDesign(d);
                  setPreviewImgIdx(0);
                }}
                className={`group bg-white rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col ${
                  isSelected
                    ? 'border-amber-600 ring-2 ring-amber-200'
                    : 'border-neutral-200 hover:border-amber-300 hover:shadow-md'
                }`}
              >
                <div className="relative h-52 w-full bg-white p-4 border-b border-neutral-100 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelected(d.id);
                    }}
                    title="Include in specific selection"
                    className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-lg border flex items-center justify-center text-[11px] cursor-pointer ${
                      isSelected
                        ? 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-white/90 border-neutral-200 text-transparent hover:border-amber-400'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  <span
                    className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      inStock
                        ? d.stock_status === 'LOW_STOCK'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                    }`}
                  >
                    {inStock ? `In Stock (${d.current_stock})` : 'Made to Order'}
                  </span>

                  {primaryImg ? (
                    <img
                      src={resolveMediaUrl(primaryImg)}
                      alt={d.item_name || d.sku}
                      className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-neutral-300 gap-1">
                      <Layers className="w-8 h-8" />
                      <span className="text-[10px] font-mono">{d.sku}</span>
                    </div>
                  )}

                  {imgs.length > 1 && (
                    <span className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded-full bg-neutral-900/70 text-white text-[10px]">
                      {imgs.length} views
                    </span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                  {d.is_public === false && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold font-mono">
                      Private
                      {d.assigned_client_code
                        ? ` • ${d.assigned_client_code}${canShowNames && d.assigned_client_name ? ` (${d.assigned_client_name})` : ''}`
                        : ''}
                    </span>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-amber-800 text-[11px] truncate">
                        {d.sku}
                      </span>
                      {d.design_no && (
                        <span className="font-mono text-[10px] text-neutral-400">
                          {d.design_no}
                        </span>
                      )}
                    </div>
                    <h3 className="font-semibold text-neutral-900 line-clamp-2 leading-snug">
                      {d.item_name || d.sku}
                    </h3>
                    <p className="text-[11px] text-neutral-500">
                      {d.metal || 'Gold'} • {d.fineness || '22K (916)'}
                      {d.category ? ` • ${d.category}` : ''}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">
                        Gr {Number(d.gross_wt || 0).toFixed(2)}g / Net {Number(d.net_wt || 0).toFixed(2)}g
                      </span>
                      <span className="font-mono font-semibold text-neutral-900 text-sm">
                        {Number(d.selling_price || 0) > 0
                          ? `${currency}${Number(d.selling_price).toLocaleString('en-IN')}`
                          : 'On Request'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {canEditBom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSkuModal({ open: true, initialBom: d });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 cursor-pointer"
                        >
                          Edit BOM
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-neutral-100">
                    <AuditBadge variant="table" record={d} />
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

      {/* Design Lightbox Preview Modal */}
      {previewDesign && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-semibold text-amber-800">{previewDesign.sku}</span>
                <h3 className="text-sm font-semibold text-neutral-900">{previewDesign.item_name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              <div className="space-y-2.5">
                <div className="h-64 bg-white border border-neutral-200 rounded-xl p-4 flex items-center justify-center">
                  {Array.isArray(previewDesign.images) && previewDesign.images[previewImgIdx] ? (
                    <img
                      src={resolveMediaUrl(previewDesign.images[previewImgIdx])}
                      alt={previewDesign.item_name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Layers className="w-10 h-10 text-neutral-300" />
                  )}
                </div>
                {Array.isArray(previewDesign.images) && previewDesign.images.length > 1 && (
                  <div className="flex gap-2">
                    {previewDesign.images.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPreviewImgIdx(idx)}
                        className={`w-14 h-14 rounded-lg border p-1 bg-white cursor-pointer ${
                          previewImgIdx === idx ? 'border-amber-700 ring-1 ring-amber-400' : 'border-neutral-200'
                        }`}
                      >
                        <img src={resolveMediaUrl(src)} alt={`View ${idx + 1}`} className="w-full h-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5 bg-neutral-50 p-3.5 rounded-xl border border-neutral-200">
                  <div>
                    <span className="text-neutral-400 block text-[10px]">Metal</span>
                    <span className="font-semibold text-neutral-900">{previewDesign.metal || '—'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px]">Purity</span>
                    <span className="font-semibold text-neutral-900">{previewDesign.fineness || '—'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px]">Gross Weight</span>
                    <span className="font-mono font-semibold text-neutral-900">{Number(previewDesign.gross_wt || 0).toFixed(3)} g</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px]">Net Weight</span>
                    <span className="font-mono font-semibold text-neutral-900">{Number(previewDesign.net_wt || 0).toFixed(3)} g</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px]">Design No</span>
                    <span className="font-mono text-neutral-800">{previewDesign.design_no || '—'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 block text-[10px]">Stock</span>
                    <span className="font-semibold text-neutral-900">
                      {Number(previewDesign.current_stock || 0) > 0 ? `${previewDesign.current_stock} in vault` : 'Made to Order'}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between">
                  <span className="font-medium text-amber-900">Catalogue Price</span>
                  <span className="font-mono text-base font-bold text-amber-900">
                    {Number(previewDesign.selling_price || 0) > 0
                      ? `${currency}${Number(previewDesign.selling_price).toLocaleString('en-IN')}`
                      : 'On Request'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const target = previewDesign;
                    setPreviewDesign(null);
                    setSkuModal({ open: true, initialBom: target });
                  }}
                  className="w-full py-2.5 rounded-xl bg-neutral-900 text-white font-medium cursor-pointer"
                >
                  Open in Shared SKU &amp; BOM Editor
                </button>
                <AuditBadge variant="detail" record={previewDesign} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Share Filtered Catalogue Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-md w-full p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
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
              <form onSubmit={handleGenerateShare} className="space-y-4">
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900 space-y-1">
                  <div>
                    Sharing <strong>{shareTargetDesigns.length}</strong>{' '}
                    {filteredSelectedIds.length > 0 ? 'selected' : 'filtered'} public design(s). Private costs and margins are automatically excluded.
                  </div>
                  {excludedPrivateCount > 0 && (
                    <div className="text-[11px] text-amber-800">
                      {excludedPrivateCount} private/client-exclusive SKU(s) were automatically omitted from public sharing.
                    </div>
                  )}
                </div>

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
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        shareForm.visibilityScope === 'PUBLIC'
                          ? 'bg-amber-50 border-amber-600 text-amber-950'
                          : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <div className="font-semibold text-xs">Public Link</div>
                      <div className="text-[10px] opacity-80 mt-0.5">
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
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        shareForm.visibilityScope === 'PRIVATE_CLIENT'
                          ? 'bg-purple-50 border-purple-600 text-purple-950'
                          : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <div className="font-semibold text-xs">Specific Client (Private)</div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        Requires matching Client Portal sign-in (401/403 enforced).
                      </div>
                    </button>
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

                <div>
                  <label className="block font-medium text-neutral-700 mb-1.5">Shared Catalogue Content Visibility</label>
                  <div className="space-y-2">
                    {SHARE_VISIBILITY_MODES.map((mode) => (
                      <button
                        key={mode.key}
                        type="button"
                        onClick={() => setShareForm((p) => ({ ...p, visibilityMode: mode.key }))}
                        className={`w-full p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                          shareForm.visibilityMode === mode.key
                            ? 'bg-amber-50 border-amber-600 text-amber-950'
                            : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        <div className="font-semibold text-xs">{mode.label}</div>
                        <div className="text-[11px] opacity-80 mt-0.5">{mode.description}</div>
                      </button>
                    ))}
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
                        className={`py-2 px-3 rounded-xl border text-left font-medium cursor-pointer ${
                          shareForm.preset === opt.id
                            ? 'bg-amber-50 border-amber-600 text-amber-900'
                            : 'bg-white border-neutral-200 text-neutral-700'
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
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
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
          loadData({ manual: true });
          setPipelineRefreshKey((k) => k + 1);
          if (onRefreshInventory) onRefreshInventory();
        }}
      />
    </div>
  );
};
