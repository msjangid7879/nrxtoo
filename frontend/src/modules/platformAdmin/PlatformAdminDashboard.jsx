import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Shield,
  Building2,
  Plus,
  RefreshCw,
  LogOut,
  ExternalLink,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../services/api.js';
import { ALL_MODULE_DEFS, renderModuleIcon } from '../../components/AppLauncherModal.jsx';
import { ShopValidityUsageStrip, SuperAdminBillingDrawer } from '../../components/SuperAdminBillingDrawer.jsx';
import { SuperAdminStoragePanel } from '../../components/SuperAdminStoragePanel.jsx';

export const PlatformAdminDashboard = () => {
  const { platformUser, platformLogout } = useAuth();
  const navigate = useNavigate();
  const [credModalOpen, setCredModalOpen] = useState(false);
  const [credForm, setCredForm] = useState({ user_id: platformUser?.user_id || 'admin', new_password: '' });
  const [credMsg, setCredMsg] = useState('');
  const [credSaving, setCredSaving] = useState(false);
  const [adminTab, setAdminTab] = useState('shops'); // 'shops' | 'tickets' | 'pricing' | 'storage'
  const [helpTickets, setHelpTickets] = useState([]);
  const [ticketReplies, setTicketReplies] = useState({});
  const [ticketStatuses, setTicketStatuses] = useState({});
  const [modulePricing, setModulePricing] = useState([]);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingMsg, setPricingMsg] = useState('');

  useEffect(() => {
    apiRequest('/platform-admin/help-tickets', {}, true)
      .then((res) => {
        if (res.success && Array.isArray(res.tickets)) {
          setHelpTickets(res.tickets);
        }
      })
      .catch(() => {});

    apiRequest('/module-pricing')
      .then((res) => {
        if (res.success && Array.isArray(res.pricing)) {
          setModulePricing(res.pricing);
        }
      })
      .catch(() => {});
  }, []);

  const handleSavePricing = async () => {
    setPricingSaving(true);
    setPricingMsg('');
    try {
      const res = await apiRequest('/platform-admin/module-pricing', {
        method: 'PUT',
        body: JSON.stringify({ items: modulePricing }),
      }, true);
      if (res.success) {
        setModulePricing(res.pricing || modulePricing);
        setPricingMsg('Module pricing saved.');
      }
    } catch {
      setPricingMsg('Failed to save pricing.');
    } finally {
      setPricingSaving(false);
    }
  };

  const handleSaveTicketAdmin = async (id, currentStatus, currentReply) => {
    try {
      const res = await apiRequest(`/platform-admin/help-tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: ticketStatuses[id] ?? currentStatus,
          admin_reply: ticketReplies[id] ?? currentReply ?? '',
        }),
      }, true);
      if (res.success) {
        setHelpTickets((prev) =>
          prev.map((t) => (t.id === id ? { ...t, status: res.ticket.status, admin_reply: res.ticket.admin_reply } : t))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleUpdateCredentials = async (e) => {
    e.preventDefault();
    setCredSaving(true);
    setCredMsg('');
    try {
      const res = await apiRequest('/platform-admin/credentials', {
        method: 'PUT',
        body: JSON.stringify(credForm),
      }, true);
      if (res.success) {
        setCredMsg('Credentials updated successfully.');
        setCredForm((p) => ({ ...p, new_password: '' }));
      }
    } catch (err) {
      setCredMsg(err.message || 'Failed to update credentials.');
    } finally {
      setCredSaving(false);
    }
  };

  const [shops, setShops] = useState([]);
  const [drawerShop, setDrawerShop] = useState(null);
  const [drawerMode, setDrawerMode] = useState('trial');
  const [stats, setStats] = useState({
    total_shops: 0,
    total_users: 0,
    total_items: 0,
    total_inventory_value: 0,
  });
  const [loading, setLoading] = useState(true);
  const [isCreateShopModalOpen, setIsCreateShopModalOpen] = useState(false);

  const [newShopData, setNewShopData] = useState({
    name: '',
    slug: '',
    tagline: '',
    phone: '',
    email: '',
    admin_name: '',
    admin_user_id: '',
    admin_password: '',
  });

  const [actionMsg, setActionMsg] = useState(null);

  const fetchPlatformData = async () => {
    setLoading(true);
    try {
      const [shopsRes, statsRes] = await Promise.all([
        apiRequest('/platform-admin/shops', {}, true),
        apiRequest('/platform-admin/stats', {}, true),
      ]);
      if (shopsRes.success) setShops(shopsRes.shops || []);
      if (statsRes.success) setStats(statsRes.stats);
    } catch (err) {
      console.error('Failed to load platform data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlatformData();
  }, []);

  const handleToggleModule = async (shopId, moduleKey, currentStatus) => {
    try {
      await apiRequest(
        `/platform-admin/shops/${shopId}/modules/toggle`,
        {
          method: 'POST',
          body: JSON.stringify({
            module_key: moduleKey,
            is_enabled: !currentStatus,
          }),
        },
        true
      );

      setActionMsg(`Updated module visibility for ${shopId}.`);
      fetchPlatformData();
      setTimeout(() => setActionMsg(null), 3000);
    } catch (err) {
      alert(err.message || 'Failed to toggle module.');
    }
  };

  const handleCreateShop = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/platform-admin/shops',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newShopData.name,
            slug: newShopData.slug.toLowerCase().trim(),
            tagline: newShopData.tagline,
            phone: newShopData.phone,
            email: newShopData.email,
            initial_admin: newShopData.admin_user_id
              ? {
                  full_name: newShopData.admin_name,
                  user_id: newShopData.admin_user_id,
                  password: newShopData.admin_password || 'Admin123!',
                }
              : undefined,
          }),
        },
        true
      );

      setIsCreateShopModalOpen(false);
      setNewShopData({
        name: '',
        slug: '',
        tagline: '',
        phone: '',
        email: '',
        admin_name: '',
        admin_user_id: '',
        admin_password: '',
      });
      fetchPlatformData();
    } catch (err) {
      alert(err.message || 'Failed to create shop.');
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
      <header className="sticky top-0 z-40 bg-white border-b border-neutral-200 px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-neutral-900 text-white flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-neutral-900">
              Showroom Network Administration
            </h1>
            <p className="text-[11px] text-neutral-500">
              Global boutique registration & service activation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <span className="text-xs font-medium text-neutral-900 block">
              {platformUser?.full_name || 'Super Admin'}
            </span>
            <span className="text-[11px] text-neutral-500 font-mono block">
              {platformUser?.user_id}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setCredMsg('');
              setCredModalOpen(true);
            }}
            className="text-xs text-neutral-700 hover:text-neutral-900 bg-white border border-neutral-200 hover:bg-neutral-50 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            Update Credentials
          </button>

          <Link
            to="/launcher"
            className="text-xs text-neutral-700 hover:text-neutral-900 bg-white border border-neutral-200 hover:bg-neutral-50 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <span>Shop Launcher</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>

          <button
            onClick={() => {
              navigate('/', { replace: true });
              platformLogout();
            }}
            className="p-2 rounded-lg text-neutral-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
          <button
            type="button"
            onClick={() => setAdminTab('shops')}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              adminTab === 'shops' ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            Client Shops
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('tickets')}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              adminTab === 'tickets' ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            Help Tickets ({helpTickets.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('pricing')}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              adminTab === 'pricing' ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            Module Pricing
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('storage')}
            className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              adminTab === 'storage' ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            Storage &amp; GCS
          </button>
        </div>

        {adminTab === 'storage' && <SuperAdminStoragePanel mode="platform-admin" />}

        {adminTab === 'pricing' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Module-Wise Pricing (INR)</h2>
                <p className="text-xs text-neutral-500">Configure monthly &amp; yearly pricing and default inclusion per module.</p>
              </div>
              <div className="flex items-center gap-3">
                {pricingMsg && <span className="text-xs font-medium text-amber-800">{pricingMsg}</span>}
                <button
                  type="button"
                  onClick={handleSavePricing}
                  disabled={pricingSaving}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {pricingSaving ? 'Saving...' : 'Save All Pricing'}
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                    <th className="py-3 px-5">Module</th>
                    <th className="py-3 px-4">Monthly (₹)</th>
                    <th className="py-3 px-4">Yearly (₹)</th>
                    <th className="py-3 px-5 text-right">Included by Default</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {modulePricing.map((mod, idx) => (
                    <tr key={mod.module_key}>
                      <td className="py-3 px-5">
                        <div className="font-semibold text-neutral-900">{mod.module_name}</div>
                        <div className="text-[11px] text-neutral-400 font-mono">{mod.module_key}</div>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min="0"
                          value={mod.monthly_price ?? 0}
                          onChange={(e) => {
                            const val = e.target.value;
                            setModulePricing((prev) => prev.map((m, i) => (i === idx ? { ...m, monthly_price: val } : m)));
                          }}
                          className="w-28 px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min="0"
                          value={mod.yearly_price ?? 0}
                          onChange={(e) => {
                            const val = e.target.value;
                            setModulePricing((prev) => prev.map((m, i) => (i === idx ? { ...m, yearly_price: val } : m)));
                          }}
                          className="w-28 px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
                        />
                      </td>
                      <td className="py-3 px-5 text-right">
                        <input
                          type="checkbox"
                          checked={Boolean(mod.is_included_default)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setModulePricing((prev) => prev.map((m, i) => (i === idx ? { ...m, is_included_default: checked } : m)));
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {adminTab === 'tickets' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900">User Help Tickets &amp; Custom Requests</h2>
              <span className="text-xs text-neutral-500">{helpTickets.length} total</span>
            </div>
            {helpTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">No help tickets submitted yet.</div>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs">
                {helpTickets.map((t) => (
                  <div key={t.id} className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-neutral-900">{t.subject}</span>
                        <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          {t.category}
                        </span>
                        <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-neutral-100 text-neutral-700">
                          {t.priority}
                        </span>
                      </div>
                      <span className="text-[11px] text-neutral-400">
                        {t.shop_name || t.shop_id || 'Shop'} • {t.submitted_by_name} ({t.submitted_by_role}) • {new Date(t.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-neutral-700">{t.description}</p>
                    {t.page_url && (
                      <p className="text-[11px] text-neutral-400 font-mono">
                        Page: {t.page_url} {t.module_name ? `• Module: ${t.module_name}` : ''}
                      </p>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <select
                        value={ticketStatuses[t.id] ?? t.status}
                        onChange={(e) => setTicketStatuses((p) => ({ ...p, [t.id]: e.target.value }))}
                        className="px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                      >
                        <option>Open</option>
                        <option>In Progress</option>
                        <option>Resolved</option>
                        <option>Closed</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Write admin reply..."
                        value={ticketReplies[t.id] ?? t.admin_reply ?? ''}
                        onChange={(e) => setTicketReplies((p) => ({ ...p, [t.id]: e.target.value }))}
                        className="flex-1 px-3 py-1.5 border border-neutral-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveTicketAdmin(t.id, t.status, t.admin_reply)}
                        className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white font-medium rounded-lg cursor-pointer"
                      >
                        Save Reply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {adminTab === 'shops' && (
        <>
        {actionMsg && (
          <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium">
            {actionMsg}
          </div>
        )}

        {/* Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white border border-neutral-200 rounded-2xl p-4">
            <span className="text-[11px] font-medium text-neutral-500 block">Registered Boutiques</span>
            <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.total_shops}</span>
          </div>
          <div className="bg-white border border-neutral-200 rounded-2xl p-4">
            <span className="text-[11px] font-medium text-neutral-500 block">Staff Accounts</span>
            <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.total_users}</span>
          </div>
          <div className="bg-white border border-neutral-200 rounded-2xl p-4">
            <span className="text-[11px] font-medium text-neutral-500 block">Total Vault Items</span>
            <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.total_items}</span>
          </div>
          <div className="bg-white border border-neutral-200 rounded-2xl p-4">
            <span className="text-[11px] font-medium text-neutral-500 block">Combined Valuation</span>
            <span className="text-xl font-semibold text-neutral-900 font-mono mt-1 block">
              ₹{(stats.total_inventory_value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
          </div>
        </div>

        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div>
            <h2 className="text-lg font-semibold text-neutral-900">
              Boutique Showrooms & Module Visibility
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Enable or disable modules per boutique workspace.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchPlatformData}
              className="p-2 bg-white hover:bg-neutral-50 text-neutral-600 rounded-xl border border-neutral-200 transition-colors cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              onClick={() => setIsCreateShopModalOpen(true)}
              className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Boutique</span>
            </button>
          </div>
        </div>

        {/* Shops List */}
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center text-xs text-neutral-400">
              Loading boutiques...
            </div>
          ) : (
            shops.map((shop) => {
              const modulesMap = {};
              if (Array.isArray(shop.modules)) {
                shop.modules.forEach((m) => {
                  modulesMap[m.module_key] = m.is_enabled;
                });
              }

              const pricingByKey = {};
              modulePricing.forEach((p) => {
                pricingByKey[p.module_key] = p;
              });
              const activeKeys = Object.keys(modulesMap).filter((k) => modulesMap[k]);
              const monthlyTotal = activeKeys.reduce((sum, k) => sum + Number(pricingByKey[k]?.monthly_price || 0), 0);
              const yearlyTotal = activeKeys.reduce((sum, k) => sum + Number(pricingByKey[k]?.yearly_price || 0), 0);

              return (
                <div
                  key={shop.id}
                  className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
                    <div className="flex items-center gap-4">
                      {shop.logo_url ? (
                        <img
                          src={shop.logo_url}
                          alt={shop.name}
                          className="w-12 h-12 rounded-xl object-cover border border-neutral-200 flex-shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center flex-shrink-0">
                          <Building2 className="w-5 h-5" />
                        </div>
                      )}

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-semibold text-neutral-900">{shop.name}</h3>
                          <span className="text-[11px] font-mono text-neutral-500">
                            ({shop.slug})
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          Staff: {shop.created_users ?? shop.user_count ?? 0} / {shop.allowed_user_limit || 1} • Items: {shop.item_count || 0} • GSTIN: {shop.gstin || 'N/A'}
                        </p>
                        <p className="text-xs text-amber-800 font-medium mt-1">
                          {activeKeys.length} Active Modules • ₹{monthlyTotal.toLocaleString()}/mo (₹{yearlyTotal.toLocaleString()}/yr)
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-medium text-emerald-700">
                      {shop.is_active ? 'Active' : 'Suspended'}
                    </span>
                  </div>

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

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {ALL_MODULE_DEFS.map((mod) => {
                      const enabled = !!modulesMap[mod.key];
                      return (
                        <div
                          key={mod.key}
                          className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/50 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-white border border-neutral-200 text-neutral-700 flex items-center justify-center flex-shrink-0">
                              {renderModuleIcon(mod.key, 'w-4 h-4')}
                            </div>
                            <span className="text-xs font-medium text-neutral-900 truncate">
                              {mod.title}
                            </span>
                          </div>

                          <button
                            onClick={() => handleToggleModule(shop.id, mod.key, enabled)}
                            className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer flex-shrink-0 ${
                              enabled
                                ? 'bg-amber-700 text-white border-amber-700 hover:bg-amber-800'
                                : 'bg-white text-neutral-500 border-neutral-200 hover:text-neutral-900'
                            }`}
                          >
                            {enabled ? 'Enabled' : 'Hidden'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
        </>
        )}
      </main>

      <SuperAdminBillingDrawer
        shop={drawerShop}
        initialMode={drawerMode}
        usePlatformToken={true}
        onClose={() => setDrawerShop(null)}
        onShopUpdated={(updatedShop) => {
          setDrawerShop(updatedShop);
          setShops((prev) => prev.map((s) => (s.id === updatedShop.id ? { ...s, ...updatedShop } : s)));
        }}
      />

      {/* Register Boutique Modal */}
      {isCreateShopModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Register New Boutique</h3>
              <button
                onClick={() => setIsCreateShopModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateShop} className="pt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Shop Name *</label>
                  <input
                    type="text"
                    required
                    value={newShopData.name}
                    onChange={(e) => setNewShopData({ ...newShopData, name: e.target.value })}
                    placeholder="e.g. Emerald Dynasty"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Boutique Code *</label>
                  <input
                    type="text"
                    required
                    value={newShopData.slug}
                    onChange={(e) => setNewShopData({ ...newShopData, slug: e.target.value })}
                    placeholder="e.g. emerald-dynasty"
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Tagline</label>
                <input
                  type="text"
                  value={newShopData.tagline}
                  onChange={(e) => setNewShopData({ ...newShopData, tagline: e.target.value })}
                  placeholder="Fine Emeralds & Heritage Jewellery"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 space-y-3">
                <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider block">
                  Initial Shop Admin
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Admin Full Name"
                    value={newShopData.admin_name}
                    onChange={(e) => setNewShopData({ ...newShopData, admin_name: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                  <input
                    type="text"
                    placeholder="User ID (e.g. emerald_admin)"
                    value={newShopData.admin_user_id}
                    onChange={(e) => setNewShopData({ ...newShopData, admin_user_id: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-lg font-mono focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-neutral-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateShopModalOpen(false)}
                  className="px-4 py-2 font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer"
                >
                  Create Boutique
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {credModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">Update Admin Credentials</h3>
              <button
                type="button"
                onClick={() => setCredModalOpen(false)}
                className="text-xs text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                Close
              </button>
            </div>
            {credMsg && (
              <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {credMsg}
              </div>
            )}
            <form onSubmit={handleUpdateCredentials} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">New User ID *</label>
                <input
                  type="text"
                  required
                  value={credForm.user_id}
                  onChange={(e) => setCredForm((p) => ({ ...p, user_id: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">New Password *</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={credForm.new_password}
                  onChange={(e) => setCredForm((p) => ({ ...p, new_password: e.target.value }))}
                  placeholder="Minimum 4 characters"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
              </div>
              <button
                type="submit"
                disabled={credSaving}
                className="w-full py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50"
              >
                {credSaving ? 'Saving...' : 'Save Credentials'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
