import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ExternalLink,
  Globe,
  Gem,
  Truck,
  Copy,
  Check,
  Edit3,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { apiRequest } from '../../services/api.js';
import StorefrontCustomizeModal from './StorefrontCustomizeModal.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';

const toUrlSlug = (val) =>
  String(val || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const EcommerceModulePage = () => {
  const { activeShop, updateActiveShop } = useAuth();
  const { canTab } = useModulePermissions('ecommerce');
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [copied, setCopied] = useState(false);
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);

  // 1-Click Shop Name & Slug Editor
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editSlug, setEditSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState(null);

  useEffect(() => {
    apiRequest('/shops/current/ecommerce-overview')
      .then((res) => {
        if (res.success) setData(res);
      })
      .catch(() => {});
  }, []);

  const currentSlug = activeShop?.slug || 'royal-jewellers';
  const storefrontPath = `/shop/${currentSlug}`;
  const storefrontUrl = `${window.location.origin}${storefrontPath}`;
  const canEditShop = canTab('catalog', 'update') || canTab('dashboard', 'update');

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(storefrontUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openEditModal = () => {
    setEditName(activeShop?.name || '');
    setEditSlug(activeShop?.slug || '');
    setSlugTouched(false);
    setEditError(null);
    setIsEditOpen(true);
  };

  const handleSaveShopUrl = async (e) => {
    e.preventDefault();
    setEditError(null);
    setSaving(true);
    try {
      const res = await apiRequest('/shops/current', {
        method: 'PUT',
        body: JSON.stringify({
          name: editName.trim(),
          slug: toUrlSlug(editSlug),
        }),
      });
      if (res.success && res.shop) {
        updateActiveShop(res.shop);
        setIsEditOpen(false);
      }
    } catch (err) {
      setEditError(err.message || 'Failed to update shop name and URL.');
    } finally {
      setSaving(false);
    }
  };

  const orders = [
    { id: 'ORD-8821', customer: 'Priya Nair', type: 'Storefront Order', stage: 'Dispatched (Sequel Secure #SQ90218)', eta: '2 days' },
    { id: 'CUS-4019', customer: 'Rohan Malhotra', type: 'Custom Design Request', stage: 'In Karigar Setting • BIS Hallmarking Next', eta: '5 days' },
    { id: 'ORD-8814', customer: 'Nandini Kulkarni', type: 'Storefront Order', stage: 'Delivered • Insured OTP Verified', eta: 'Completed' },
  ];

  const [ecomTab, setEcomTab] = useState('dashboard');

  return (
    <ModuleShell
      moduleName="Online Shop & E-Commerce"
      navItems={MODULE_NAV_CONFIG.ecommerce}
      activeTab={ecomTab}
      onTabChange={setEcomTab}
    >

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Public boutique URL, custom design requests, manufacturing stages, and parcel tracking.
          </p>

          <button
            onClick={() => navigate('/inventory')}
            className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 ml-auto cursor-pointer"
          >
            <Gem className="w-3.5 h-3.5 text-neutral-500" />
            <span>Open Inventory</span>
          </button>
        </div>

        {/* Storefront URL Strip */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-700 flex items-center justify-center flex-shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-emerald-700 block">
                Live Storefront • SSL Secured
              </span>
              <p className="text-sm font-semibold text-neutral-900 mt-0.5 truncate font-mono">
                {storefrontUrl}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5 text-neutral-500" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>

            {canEditShop && (
              <>
                <button
                  type="button"
                  onClick={openEditModal}
                  className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Edit Name &amp; URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomizeModal(true)}
                  className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Customize Storefront</span>
                </button>
              </>
            )}

            <a
              href={storefrontPath}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <span>Preview Storefront</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Published Items
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">
              {data?.metrics?.published_items ?? 0}
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">
              {data?.metrics ? `${data.metrics.jewellery_count} Jewellery • ${data.metrics.stones_count} Stones` : 'Synced with vault inventory'}
            </span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Active Online &amp; Custom Orders
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">
              {data?.metrics?.active_orders_and_inquiries ?? 0}
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">Storefront orders &amp; custom requests</span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Registered Storefront Customers
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">
              {data?.metrics?.total_customers ?? 0}
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">
              Active cart value: {activeShop?.currency_symbol || '₹'}{Number(data?.metrics?.active_cart_value || 0).toLocaleString()}
            </span>
          </div>
        </div>

        {/* Orders & Custom Requests */}
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Recent Orders &amp; Custom Requests
              </h2>
              <p className="text-xs text-neutral-500">
                Live storefront orders, product inquiries, and custom design requests
              </p>
            </div>
            <Truck className="w-4 h-4 text-neutral-400" />
          </div>

          {(!data?.recent_requests || data.recent_requests.length === 0) ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No storefront orders or custom requests yet.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 text-xs">
              {data.recent_requests.map((req) => (
                <div key={req.uid} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {req.reference_image && (
                      <img
                        src={resolveImageUrl(req.reference_image)}
                        alt="Reference"
                        className="w-10 h-10 rounded-lg object-contain border border-neutral-200 bg-neutral-50 p-0.5 flex-shrink-0"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-neutral-900">{req.uid}</span>
                        <span className="text-neutral-400">•</span>
                        <span className="font-medium text-neutral-800">{req.customer_name}</span>
                        <span className="text-neutral-400">•</span>
                        <span className="text-amber-800 font-medium">{req.type}</span>
                        {(req.catalogue_title || req.source_catalogue_token) && (
                          <span className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 text-[10px] font-medium">
                            Cat: {req.catalogue_title || req.source_catalogue_token}
                          </span>
                        )}
                      </div>
                      <p className="text-neutral-600 mt-1 line-clamp-1">{req.summary}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-start sm:self-center">
                    {req.amount != null && (
                      <span className="font-semibold text-neutral-900">
                        {activeShop?.currency_symbol || '₹'}{Number(req.amount).toLocaleString()}
                      </span>
                    )}
                    <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-neutral-100 text-neutral-700">
                      {req.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* 1-Click Shop Name & URL Slug Modal */}
      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Edit Shop Name & Storefront URL</h3>
              <button
                onClick={() => setIsEditOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveShopUrl} className="pt-4 space-y-4 text-xs">
              {editError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl">
                  {editError}
                </div>
              )}

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Shop Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditName(val);
                    if (!slugTouched) {
                      setEditSlug(toUrlSlug(val));
                    }
                  }}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Storefront URL Slug *</label>
                <input
                  type="text"
                  required
                  value={editSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setEditSlug(toUrlSlug(e.target.value));
                  }}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                />
                <p className="text-[11px] text-neutral-500 mt-1.5 font-mono truncate">
                  {window.location.origin}/shop/{toUrlSlug(editSlug) || 'your-shop'}
                </p>
              </div>

              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 text-neutral-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <StorefrontCustomizeModal
        isOpen={showCustomizeModal}
        onClose={() => setShowCustomizeModal(false)}
        initialConfig={activeShop?.storefront_config}
        onSaved={(updatedShop) => {
          if (updatedShop) updateActiveShop(updatedShop);
        }}
      />
    </ModuleShell>
  );
};
