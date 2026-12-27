import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Search,
  Building2,
  Package,
  Users,
  CheckCircle2,
  Ban,
  RotateCcw,
  ArrowLeft,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ShopValidityUsageStrip, SuperAdminBillingDrawer } from '../../components/SuperAdminBillingDrawer.jsx';
import { SuperAdminStoragePanel } from '../../components/SuperAdminStoragePanel.jsx';

export const SuperAdminPage = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [kpis, setKpis] = useState({
    total_shops: 0,
    active_shops: 0,
    total_inventory_items: 0,
    total_storefront_customers: 0,
  });
  const [shops, setShops] = useState([]);
  const [search, setSearch] = useState('');
  const [drawerShop, setDrawerShop] = useState(null);
  const [drawerMode, setDrawerMode] = useState('trial');
  const [activeTab, setActiveTab] = useState('shops');

  useEffect(() => {
    apiRequest('/super-admin/overview')
      .then((res) => {
        if (res.success) {
          setKpis(res.kpis || {});
          setShops(res.shops || []);
        }
      })
      .catch(() => {
        setForbidden(true);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return shops;
    return shops.filter(
      (s) =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.slug || '').toLowerCase().includes(q) ||
        (s.owner_name || '').toLowerCase().includes(q) ||
        (s.owner_email || '').toLowerCase().includes(q)
    );
  }, [shops, search]);

  const handleToggleShopStatus = async (shopId, currentActive) => {
    try {
      const res = await apiRequest(`/super-admin/shops/${shopId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !currentActive }),
      });
      if (res.success) {
        setShops((prev) =>
          prev.map((s) => (s.id === shopId ? { ...s, is_active: res.shop.is_active } : s))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleToggleModule = async (shopId, moduleKey, currentEnabled) => {
    try {
      const res = await apiRequest(`/super-admin/shops/${shopId}/modules`, {
        method: 'PUT',
        body: JSON.stringify({ module_key: moduleKey, is_enabled: !currentEnabled }),
      });
      if (res.success) {
        setShops((prev) =>
          prev.map((s) => (s.id === shopId ? { ...s, modules: res.modules } : s))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleEnableAllModules = async (shopId) => {
    try {
      const res = await apiRequest(`/super-admin/shops/${shopId}/modules`, {
        method: 'PUT',
        body: JSON.stringify({ enable_all: true }),
      });
      if (res.success) {
        setShops((prev) =>
          prev.map((s) => (s.id === shopId ? { ...s, modules: res.modules } : s))
        );
      }
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center text-xs text-neutral-500">
        Loading Super Admin Console...
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 max-w-md w-full text-center space-y-3">
          <ShieldCheck className="w-9 h-9 text-red-500 mx-auto" />
          <h1 className="text-base font-semibold text-neutral-900">Access Denied (403)</h1>
          <p className="text-xs text-neutral-500">
            This area is restricted to platform Super Admins.
          </p>
          <button
            type="button"
            onClick={() => navigate('/launcher')}
            className="px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg cursor-pointer"
          >
            Back to Workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <TopNavBar moduleName="Super Admin" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-700" />
            <div>
              <h1 className="text-base font-semibold text-neutral-900">Platform Super Admin</h1>
              <p className="text-xs text-neutral-500">Manage all registered client shops and module access.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/launcher')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-neutral-200 rounded-xl hover:bg-neutral-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Launcher
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-neutral-200 rounded-2xl p-5">
            <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-amber-700" />
              Total Registered Shops
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">{kpis.total_shops}</div>
          </div>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5">
            <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Active Shops
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">{kpis.active_shops}</div>
          </div>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5">
            <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-amber-700" />
              Total Inventory Items
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">{kpis.total_inventory_items}</div>
          </div>
          <div className="bg-white border border-neutral-200 rounded-2xl p-5">
            <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-700" />
              Storefront Customers
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">{kpis.total_storefront_customers}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('shops')}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              activeTab === 'shops' ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            Client Shops ({shops.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('storage')}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              activeTab === 'storage' ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            Storage &amp; GCS
          </button>
        </div>

        {activeTab === 'storage' && <SuperAdminStoragePanel mode="super-admin" />}

        {activeTab === 'shops' && (
        <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-neutral-900">All Client Shops ({filteredShops.length})</h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search shop, slug, or owner..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg w-64 focus:outline-none focus:border-amber-700"
              />
            </div>
          </div>

          <div className="divide-y divide-neutral-100">
            {filteredShops.map((shop) => (
              <div key={shop.id} className="p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-sm font-semibold text-neutral-900">{shop.name}</h3>
                      <span className="text-xs font-mono text-neutral-500">/shop/{shop.slug}</span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                          shop.is_active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {shop.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500">
                      Owner: <span className="text-neutral-800 font-medium">{shop.owner_name || '—'}</span>
                      {shop.owner_email && ` • ${shop.owner_email}`}
                      {shop.phone && ` • ${shop.phone}`}
                      {' • '}Created {new Date(shop.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEnableAllModules(shop.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-neutral-50 border border-neutral-200 rounded-lg hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Enable All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleShopStatus(shop.id, shop.is_active)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        shop.is_active
                          ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      <Ban className="w-3 h-3" />
                      {shop.is_active ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                </div>

                {/* Subscription Validity, Users & Storage Strip */}
                <ShopValidityUsageStrip
                  shop={shop}
                  onOpenTrial={(target) => {
                    setDrawerMode('trial');
                    setDrawerShop(target);
                  }}
                  onOpenHistory={(target) => {
                    setDrawerMode('history');
                    setDrawerShop(target);
                  }}
                />

                {/* Module Access Toggles */}
                <div className="flex flex-wrap gap-2">
                  {(shop.modules || []).map((mod) => (
                    <button
                      key={mod.module_key}
                      type="button"
                      onClick={() => handleToggleModule(shop.id, mod.module_key, mod.is_enabled)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        mod.is_enabled
                          ? 'bg-amber-50 text-amber-900 border-amber-300'
                          : 'bg-neutral-50 text-neutral-400 border-neutral-200 line-through'
                      }`}
                    >
                      {mod.module_name || mod.module_key}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        )}
      </main>

      <SuperAdminBillingDrawer
        shop={drawerShop}
        initialMode={drawerMode}
        usePlatformToken={false}
        onClose={() => setDrawerShop(null)}
        onShopUpdated={(updatedShop) => {
          setDrawerShop(updatedShop);
          setShops((prev) => prev.map((s) => (s.id === updatedShop.id ? { ...s, ...updatedShop } : s)));
        }}
      />
    </div>
  );
};
