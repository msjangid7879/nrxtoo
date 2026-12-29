import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserCheck,
  Search,
  ShoppingBag,
  PackageCheck,
  Clock,
  Sparkles,
  Lock,
  Layers,
  Copy,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Gem,
  X,
  RefreshCw,
  ClipboardList,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const ClientPassportPanel = ({
  clients = [],
  currency = '₹',
  activeShop = null,
  isAdmin = false,
  canManageCredentials = null,
  onOpenCredentials = null,
  canCreateOrder = false,
  onCreateOrderForClient = null,
}) => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [showNames, setShowNames] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState(clients[0]?.id || null);
  const [passportTab, setPassportTab] = useState('cart');
  const [passport, setPassport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedToken, setCopiedToken] = useState('');

  const effectiveShowNames = Boolean(isAdmin && showNames);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      const base = `${c.client_code || ''} ${c.city || ''} ${c.preference || ''} ${c.client_source || ''}`.toLowerCase();
      if (base.includes(q)) return true;
      if (isAdmin && String(c.full_name || '').toLowerCase().includes(q)) return true;
      return false;
    });
  }, [clients, search, isAdmin]);

  useEffect(() => {
    if (!selectedClientId && filteredClients[0]?.id) {
      setSelectedClientId(filteredClients[0].id);
    }
  }, [filteredClients, selectedClientId]);

  const loadPassport = async (clientId) => {
    if (!clientId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/shops/current/clients/${clientId}/passport`);
      if (res.success) {
        setPassport(res);
      }
    } catch (err) {
      setError(err.message || 'Failed to load Client Passport.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClientId) {
      loadPassport(selectedClientId);
    } else {
      setPassport(null);
    }
  }, [selectedClientId]);

  const copyCatalogueUrl = (token) => {
    const url = `${window.location.origin}/catalogue/${token}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(''), 2000);
  };

  const clientInfo = passport?.client || null;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-amber-700" />
            <span>Client Passport (360° Account View)</span>
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Search buyers by anonymized <code className="font-mono">client_code</code>, city, or preference tag.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowNames((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                showNames
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {showNames ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{showNames ? 'Client Names Visible' : 'Show Client Names'}</span>
            </button>
          )}
          {selectedClientId && (
            <button
              type="button"
              onClick={() => loadPassport(selectedClientId)}
              className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
              title="Refresh Passport"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Searchable Client Selector */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="p-3.5 border-b border-neutral-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAdmin ? 'Search code, name, city, tag...' : 'Search client_code, city, tag...'}
                className="w-full pl-8 pr-8 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs focus:outline-none focus:border-amber-700"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-neutral-100 text-xs">
            {filteredClients.length === 0 ? (
              <div className="p-8 text-center text-neutral-400">
                No clients matched your search.
              </div>
            ) : (
              filteredClients.map((c) => {
                const active = selectedClientId === c.id;
                const displayPrimary = effectiveShowNames ? c.full_name : c.client_code;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClientId(c.id)}
                    className={`w-full text-left px-4 py-3 flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                      active ? 'bg-amber-50/75 border-l-2 border-l-amber-700' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md text-[11px]">
                          {c.client_code || `CL-${1000 + Number(c.id)}`}
                        </span>
                        {effectiveShowNames && (
                          <span className="font-semibold text-neutral-900 truncate">{c.full_name}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-1 truncate">
                        {[c.city, c.preference].filter(Boolean).join(' • ') || displayPrimary}
                      </p>
                    </div>
                    <span className="text-[10px] text-neutral-400 font-mono shrink-0 mt-0.5">
                      {(c.offline_purchase_count || 0) + (c.online_order_count || 0)} ord
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Opened Client Passport Drawer/View */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedClientId ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-400">
              Select a client from the list to view their Passport.
            </div>
          ) : loading ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
              Loading Client Passport...
            </div>
          ) : error ? (
            <div className="bg-white rounded-2xl border border-rose-200 p-6 text-xs text-rose-700">
              {error}
            </div>
          ) : passport && clientInfo ? (
            <>
              {/* Passport Summary Banner */}
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-mono font-bold text-amber-900 text-xs">
                        {clientInfo.client_code}
                      </span>
                      {effectiveShowNames && (
                        <h3 className="text-base font-semibold text-neutral-900">{clientInfo.full_name}</h3>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-100 text-neutral-700">
                        {clientInfo.client_source === 'OFFLINE' ? 'Showroom Buyer' : 'Portal Client'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          clientInfo.has_portal_credentials
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-neutral-100 text-neutral-500'
                        }`}
                      >
                        {clientInfo.has_portal_credentials ? 'Portal Login Active' : 'No Portal Login'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-neutral-500 mt-2">
                      {clientInfo.city && <span>City: {clientInfo.city}</span>}
                      {clientInfo.preference && <span>Tag / Preference: {clientInfo.preference}</span>}
                      {effectiveShowNames && clientInfo.phone && <span className="font-mono">{clientInfo.phone}</span>}
                      {effectiveShowNames && clientInfo.email && <span>{clientInfo.email}</span>}
                    </div>
                    <AuditBadge variant="inline" record={clientInfo} className="mt-2" />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&requestType=NEW_CLIENT&clientId=${encodeURIComponent(clientInfo.id)}${
                            clientInfo.client_code ? `&clientCode=${encodeURIComponent(clientInfo.client_code)}` : ''
                          }`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>+ Design Request</span>
                    </button>
                    {canCreateOrder && onCreateOrderForClient && (
                      <button
                        type="button"
                        onClick={() => onCreateOrderForClient(clientInfo)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>+ Create Order</span>
                      </button>
                    )}
                    {(canManageCredentials ?? isAdmin) && onOpenCredentials && (
                      <button
                        type="button"
                        onClick={() => onOpenCredentials(clientInfo)}
                        className="px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                      >
                        {clientInfo.has_portal_credentials ? 'Reset Credentials' : 'Set Portal Login'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Passport Section Tabs */}
                <div className="flex flex-wrap gap-1.5 pt-3 border-t border-neutral-100">
                  {[
                    { id: 'cart', label: 'Cart', count: passport.cart?.length || 0, icon: ShoppingBag },
                    { id: 'orders', label: 'Orders & Purchase History', count: passport.orders?.length || 0, icon: PackageCheck },
                    { id: 'wip', label: 'Pending / WIP Orders', count: passport.wip_orders?.length || 0, icon: Clock },
                    { id: 'custom', label: 'Custom Designs', count: passport.custom_designs?.length || 0, icon: Sparkles },
                    {
                      id: 'assigned',
                      label: 'Assigned SKUs & Catalogues',
                      count: (passport.assigned_skus?.length || 0) + (passport.catalogue_shares?.length || 0),
                      icon: Lock,
                    },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = passportTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPassportTab(tab.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                          active ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tab.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                            active ? 'bg-white/20 text-white' : 'bg-white text-neutral-700'
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Passport Tab Content */}
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 text-xs">
                {passportTab === 'cart' && (
                  (passport.cart || []).length === 0 ? (
                    <div className="py-10 text-center text-neutral-400">Active cart is empty.</div>
                  ) : (
                    <div className="divide-y divide-neutral-100">
                      {passport.cart.map((c, idx) => (
                        <div key={idx} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {c.image_url ? (
                              <img src={resolveMediaUrl(c.image_url)} alt={c.name} className="w-10 h-10 rounded-lg object-contain border border-neutral-200 bg-white p-0.5 shrink-0" />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-neutral-100 flex items-center justify-center shrink-0">
                                <Gem className="w-4 h-4 text-neutral-300" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-neutral-900 truncate">{c.name}</div>
                              <div className="text-[11px] text-neutral-400 font-mono">{c.sku} • Qty {c.quantity}</div>
                            </div>
                          </div>
                          <span className="font-mono font-semibold text-neutral-900 shrink-0">
                            {currency}{(Number(c.selling_price || 0) * Number(c.quantity || 1)).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {passportTab === 'orders' && (
                  (passport.orders || []).length === 0 ? (
                    <div className="py-10 text-center text-neutral-400">No completed orders or historical purchases yet.</div>
                  ) : (
                    <div className="space-y-3">
                      {passport.orders.map((ord) => (
                        <div key={ord.id} className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-neutral-900">{ord.order_number}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white border border-neutral-200">
                                {ord.order_source === 'OFFLINE' ? 'Showroom Invoice' : 'Storefront Order'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {ord.status}
                              </span>
                              {(ord.catalogue_title || ord.source_catalogue_token) && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-50 text-purple-800 border border-purple-200">
                                  Cat: {ord.catalogue_title || ord.source_catalogue_token}
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-semibold text-neutral-900">
                              {currency}{Number(ord.total_amount || 0).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {(ord.items || []).map((i) => `${i.name} (${i.sku}) × ${i.quantity}`).join(', ')}
                          </div>
                          <div className="text-[10px] text-neutral-400">
                            {ord.created_at ? new Date(ord.created_at).toLocaleString('en-IN') : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {passportTab === 'wip' && (
                  (passport.wip_orders || []).length === 0 ? (
                    <div className="py-10 text-center text-neutral-400">No linked production jobs or WIP orders.</div>
                  ) : (
                    <div className="space-y-3">
                      {passport.wip_orders.map((w) => (
                        <div key={w.uid} className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-semibold text-amber-800">
                                {w.job_no ? `Job #${w.job_no}` : w.order_no}
                              </span>
                              <span className="font-mono text-neutral-700">{w.sku}</span>
                              <span className="font-medium text-neutral-900">{w.item_name}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold">
                                Stage: {w.current_stage}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-white border border-neutral-200 text-neutral-700 text-[10px]">
                                {w.status}
                              </span>
                            </div>
                          </div>
                          {Array.isArray(w.process_sequence) && w.process_sequence.length > 0 && (
                            <div className="text-[11px] font-mono text-neutral-500">
                              Route: {w.process_sequence.join(' → ')} {w.current_karigar ? `• Karigar: ${w.current_karigar}` : ''}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                )}

                {passportTab === 'custom' && (
                  (passport.custom_designs || []).length === 0 ? (
                    <div className="py-10 text-center text-neutral-400">No custom design requests recorded for this client.</div>
                  ) : (
                    <div className="space-y-3">
                      {passport.custom_designs.map((inq) => (
                        <div key={inq.id} className="p-3.5 rounded-xl border border-neutral-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-neutral-900">{inq.subject || 'Custom Design Request'}</span>
                              {(inq.catalogue_title || inq.source_catalogue_token) && (
                                <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-medium">
                                  Cat: {inq.catalogue_title || inq.source_catalogue_token}
                                </span>
                              )}
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-semibold">
                              {inq.status || 'NEW'}
                            </span>
                          </div>
                          <p className="text-neutral-600">{inq.message}</p>
                          {inq.reference_image && (
                            <img src={resolveMediaUrl(inq.reference_image)} alt="Ref" className="w-20 h-20 object-contain rounded-lg border border-neutral-200 bg-white p-1" />
                          )}
                          {inq.owner_reply && (
                            <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-neutral-800">
                              <span className="font-semibold text-amber-900">Boutique Reply: </span>
                              {inq.owner_reply}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                )}

                {passportTab === 'assigned' && (
                  <div className="space-y-5">
                    <div>
                      <h4 className="font-semibold text-neutral-800 mb-2.5">
                        Assigned / Exclusive SKUs ({passport.assigned_skus?.length || 0})
                      </h4>
                      {(passport.assigned_skus || []).length === 0 ? (
                        <div className="py-6 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                          No private SKUs assigned to {clientInfo.client_code} yet.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {passport.assigned_skus.map((s) => (
                            <div key={s.id} className="p-3 rounded-xl border border-neutral-200 flex items-center gap-3">
                              {s.images?.[0] ? (
                                <img src={resolveMediaUrl(s.images[0])} alt={s.sku} className="w-14 h-14 object-contain rounded-lg border border-neutral-200 bg-white p-1 shrink-0" />
                              ) : (
                                <div className="w-14 h-14 rounded-lg bg-neutral-100 flex items-center justify-center shrink-0">
                                  <Layers className="w-5 h-5 text-neutral-300" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-amber-800">{s.sku}</span>
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] text-amber-900">
                                    {s.is_public ? 'Public' : 'Private'}
                                  </span>
                                </div>
                                <div className="font-medium text-neutral-900 truncate">{s.item_name}</div>
                                <div className="text-[11px] text-neutral-500">
                                  {[s.metal, s.fineness, s.gross_wt ? `${s.gross_wt}g` : ''].filter(Boolean).join(' • ')}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <h4 className="font-semibold text-neutral-800 mb-2.5">
                        Linked Shareable Catalogues ({passport.catalogue_shares?.length || 0})
                      </h4>
                      {(passport.catalogue_shares || []).length === 0 ? (
                        <div className="py-6 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                          No expiring catalogue share links matched this client yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                          {passport.catalogue_shares.map((sh) => (
                            <div key={sh.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-neutral-900">{sh.title}</span>
                                <span className={`ml-2 px-2 py-0.5 rounded-full text-[10px] ${sh.is_expired ? 'bg-neutral-100 text-neutral-500' : 'bg-emerald-50 text-emerald-700'}`}>
                                  {sh.is_expired ? 'Expired' : 'Active'}
                                </span>
                                <div className="text-[11px] text-neutral-400">
                                  {sh.item_count} design(s) • {sh.conversion_order_count || 0} order(s) • {sh.conversion_inquiry_count || 0} quote(s) • Expires {new Date(sh.expires_at).toLocaleString('en-IN')}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => copyCatalogueUrl(sh.token)}
                                  className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedToken === sh.token ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedToken === sh.token ? 'Copied' : 'Copy'}</span>
                                </button>
                                <a
                                  href={`/catalogue/${sh.token}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 inline-flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3 h-3" /> Open
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
