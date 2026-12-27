import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Plus,
  Link2,
  MessageSquare,
  Copy,
  Check,
  X,
  Send,
  Eye,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Search,
  Edit3,
  EyeOff,
  ClipboardList,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { apiRequest } from '../../services/api.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { ClientPassportPanel } from './ClientPassportPanel.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { OrdersWorkspacePanel } from '../../components/OrdersWorkspacePanel.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const ClientsModulePage = () => {
  const navigate = useNavigate();
  const { activeShop, user } = useAuth();
  const { isAdmin: isPermAdmin, canTab, canRevealClientNames } = useModulePermissions('clients');
  const isAdmin =
    isPermAdmin ||
    user?.role === 'ADMIN' ||
    user?.role === 'PLATFORM_SUPER_ADMIN' ||
    user?.hr_level === 'DIRECTOR';
  const [showClientNames, setShowClientNames] = useState(false);
  const canShowNames = Boolean(canRevealClientNames && showClientNames);
  const canCreateClient = canTab('clients', 'create');
  const canUpdateClient = canTab('clients', 'update');
  const canUpdatePassport = canTab('passport', 'update') || canUpdateClient;
  const canCreateOrder = canTab('orders', 'create') || canCreateClient;
  const canUpdateOrder = canTab('orders', 'update') || canUpdateClient;
  const canDeleteOrder = canTab('orders', 'delete');
  const canCreateCatalogue = canTab('catalogues', 'create');
  const canReplyInquiry = canTab('messages', 'update');
  const [activeTab, setActiveTab] = useState('clients');
  const [preselectedOrderClient, setPreselectedOrderClient] = useState(null);
  const currency = activeShop?.currency_symbol || '₹';

  // Unified Client directory (online + offline buyers in one entity)
  const [clientSearch, setClientSearch] = useState('');
  const [suggestedClientCode, setSuggestedClientCode] = useState('CL-1001');
  const [isAddClientOpen, setIsAddClientOpen] = useState(false);
  const [clientForm, setClientForm] = useState({
    client_code: '',
    name: '',
    phone: '',
    email: '',
    city: '',
    preference: '',
    user_id: '',
    password: '',
  });
  const [savingClient, setSavingClient] = useState(false);
  const [addClientError, setAddClientError] = useState('');
  const [editClientModal, setEditClientModal] = useState(null);
  const [editClientForm, setEditClientForm] = useState({ client_code: '', full_name: '', phone: '', email: '', city: '', preference: '' });
  const [editClientError, setEditClientError] = useState('');
  const [savingEditClient, setSavingEditClient] = useState(false);
  const [onlineCustomers, setOnlineCustomers] = useState([]);
  const [expandedCustomerId, setExpandedCustomerId] = useState(null);
  const [credModalClient, setCredModalClient] = useState(null);
  const [credForm, setCredForm] = useState({ user_id: '', password: '' });
  const [savingCreds, setSavingCreds] = useState(false);
  const [credError, setCredError] = useState('');
  const [storefrontInquiries, setStorefrontInquiries] = useState([]);
  const [inquiryReplies, setInquiryReplies] = useState({});
  const [offerDrafts, setOfferDrafts] = useState({});
  const [savingOfferId, setSavingOfferId] = useState(null);
  const [creatingOrderId, setCreatingOrderId] = useState(null);
  const [actionToast, setActionToast] = useState('');

  // Live Inventory for Private Catalogue builder
  const [vaultItems, setVaultItems] = useState([]);
  const [catFilter, setCatFilter] = useState('ALL');
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const [catalogueTitle, setCatalogueTitle] = useState('Private Bridal & Gemstone Selection');
  const [targetClientName, setTargetClientName] = useState('');
  const [expiryHours, setExpiryHours] = useState('48');
  const [generatedLink, setGeneratedLink] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Showroom client messages
  const [selectedChatClient, setSelectedChatClient] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState([]);

  const loadUnifiedClients = () => {
    apiRequest('/shops/current/storefront-customers')
      .then((res) => {
        if (res.success && Array.isArray(res.customers)) {
          setOnlineCustomers(res.customers);
          if (res.suggested_next_client_code) {
            setSuggestedClientCode(res.suggested_next_client_code);
          }
          const drafts = {};
          res.customers.forEach((c) => {
            if (c.offer_note) drafts[c.id] = c.offer_note;
          });
          setOfferDrafts(drafts);
          if (!targetClientName && res.customers[0]?.client_code) {
            setTargetClientName(res.customers[0].client_code);
          }
          if (!selectedChatClient && res.customers[0]?.full_name) {
            setSelectedChatClient(res.customers[0].full_name);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    apiRequest('/inventory')
      .then((res) => {
        if (res.success && Array.isArray(res.items)) {
          setVaultItems(res.items);
          setSelectedItemIds(res.items.slice(0, 3).map((it) => it.id));
        }
      })
      .catch(() => {});

    loadUnifiedClients();

    apiRequest('/shops/current/storefront-inquiries')
      .then((res) => {
        if (res.success && Array.isArray(res.inquiries)) {
          setStorefrontInquiries(res.inquiries);
        }
      })
      .catch(() => {});
  }, []);

  const showToast = (msg) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(''), 3000);
  };

  const handleSaveOffer = async (customerId) => {
    setSavingOfferId(customerId);
    try {
      const res = await apiRequest(`/shops/current/storefront-customers/${customerId}/offer`, {
        method: 'PUT',
        body: JSON.stringify({ offer_note: offerDrafts[customerId] || '' }),
      });
      if (res.success) {
        setOnlineCustomers((prev) =>
          prev.map((c) => (c.id === customerId ? { ...c, offer_note: res.customer.offer_note } : c))
        );
        showToast('Offer saved.');
      }
    } catch {
      showToast('Failed to save offer.');
    } finally {
      setSavingOfferId(null);
    }
  };

  const buildPitchMessage = (cust) => {
    const itemsText = (cust.cart_items || [])
      .map((it) => `• ${it.name} (Qty: ${it.quantity})`)
      .join('\n');
    const offerText = offerDrafts[cust.id] || cust.offer_note || '';
    return `Hi ${cust.full_name}, thank you for visiting ${activeShop?.name || 'our boutique'}!\n\nYour selected pieces:\n${itemsText}${
      offerText ? `\n\nSpecial Offer for you: ${offerText}` : ''
    }`;
  };

  const handleCopyPitch = (cust) => {
    navigator.clipboard.writeText(buildPitchMessage(cust));
    showToast('Pitch message copied!');
  };

  const handleCreateOrderFromCart = async (customerId) => {
    setCreatingOrderId(customerId);
    try {
      const res = await apiRequest(`/shops/current/storefront-customers/${customerId}/create-order`, {
        method: 'POST',
      });
      if (res.success) {
        setOnlineCustomers((prev) =>
          prev.map((c) =>
            c.id === customerId
              ? { ...c, cart_items: [], cart_count: 0, cart_total: 0, cart_updated_at: null }
              : c
          )
        );
        showToast(`Order #${res.order.id} created from cart!`);
      }
    } catch {
      showToast('Failed to create order from cart.');
    } finally {
      setCreatingOrderId(null);
    }
  };

  const handleReplyInquiry = async (inqId) => {
    const replyText = inquiryReplies[inqId] || '';
    try {
      const res = await apiRequest(`/shops/current/storefront-inquiries/${inqId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'REPLIED', owner_reply: replyText }),
      });
      if (res.success) {
        setStorefrontInquiries((prev) =>
          prev.map((inq) => (inq.id === inqId ? res.inquiry : inq))
        );
        showToast('Reply saved.');
      }
    } catch {
      showToast('Failed to save reply.');
    }
  };

  const openAddClientModal = () => {
    setAddClientError('');
    setClientForm({
      client_code: suggestedClientCode || 'CL-1001',
      name: '',
      phone: '',
      email: '',
      city: '',
      preference: '',
      user_id: '',
      password: '',
    });
    setIsAddClientOpen(true);
  };

  const handleAddClient = async (e) => {
    e.preventDefault();
    setSavingClient(true);
    setAddClientError('');
    try {
      const res = await apiRequest('/shops/current/clients', {
        method: 'POST',
        body: JSON.stringify({
          client_code: clientForm.client_code,
          full_name: clientForm.name,
          phone: clientForm.phone,
          email: clientForm.email,
          city: clientForm.city,
          preference: clientForm.preference,
          user_id: clientForm.user_id,
          password: clientForm.password,
          client_source: 'OFFLINE',
        }),
      });
      if (res.success) {
        setClientForm({
          client_code: suggestedClientCode || '',
          name: '',
          phone: '',
          email: '',
          city: '',
          preference: '',
          user_id: '',
          password: '',
        });
        setIsAddClientOpen(false);
        loadUnifiedClients();
        showToast('Client saved with unique Client Code.');
      }
    } catch (err) {
      setAddClientError(err.message || 'Failed to save client.');
    } finally {
      setSavingClient(false);
    }
  };

  const openEditClientModal = (cust) => {
    setEditClientModal(cust);
    setEditClientForm({
      client_code: cust.client_code || '',
      full_name: cust.full_name || '',
      phone: cust.phone || '',
      email: cust.email || '',
      city: cust.city || '',
      preference: cust.preference || '',
    });
    setEditClientError('');
  };

  const handleSaveEditClient = async (e) => {
    e.preventDefault();
    if (!editClientModal) return;
    setSavingEditClient(true);
    setEditClientError('');
    try {
      const res = await apiRequest(`/shops/current/clients/${editClientModal.id}`, {
        method: 'PUT',
        body: JSON.stringify(editClientForm),
      });
      if (res.success && res.client) {
        setEditClientModal(null);
        loadUnifiedClients();
        showToast('Client details and code updated.');
      }
    } catch (err) {
      setEditClientError(err.message || 'Failed to update client.');
    } finally {
      setSavingEditClient(false);
    }
  };

  const openCredentialsModal = (cust) => {
    setCredModalClient(cust);
    setCredForm({
      user_id: cust.user_id || cust.email || cust.phone || '',
      password: '',
    });
    setCredError('');
  };

  const handleSaveCredentials = async (e) => {
    e.preventDefault();
    if (!credModalClient) return;
    setSavingCreds(true);
    setCredError('');
    try {
      const res = await apiRequest(`/shops/current/clients/${credModalClient.id}/credentials`, {
        method: 'PUT',
        body: JSON.stringify({
          user_id: credForm.user_id,
          password: credForm.password,
        }),
      });
      if (res.success && res.client) {
        setOnlineCustomers((prev) =>
          prev.map((c) => (c.id === credModalClient.id ? { ...c, ...res.client } : c))
        );
        setCredForm({ user_id: '', password: '' });
        setCredModalClient(null);
        showToast('Client portal credentials updated.');
      }
    } catch (err) {
      setCredError(err.message || 'Failed to update credentials.');
    } finally {
      setSavingCreds(false);
    }
  };

  const toggleItemSelection = (id) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleGeneratePrivateLink = () => {
    const token = Math.random().toString(36).substring(2, 10).toUpperCase();
    const slug = activeShop?.slug || 'boutique';
    setGeneratedLink({
      url: `https://${slug}.luxuryjewellers.com/private/${token}`,
      title: catalogueTitle,
      client: targetClientName,
      expiresIn: `${expiryHours} hours`,
      items: vaultItems.filter((it) => selectedItemIds.includes(it.id)),
    });
  };

  const handleCopyLink = (url) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(url);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        client: selectedChatClient,
        sender: 'Boutique',
        text: chatInput.trim(),
        time: 'Just now',
      },
    ]);
    setChatInput('');
  };

  const filteredVault = vaultItems.filter((it) =>
    catFilter === 'ALL' ? true : it.category === catFilter
  );

  return (
    <ModuleShell
      moduleName="Client & Catalogue Portal"
      navItems={MODULE_NAV_CONFIG.clients}
      activeTab={activeTab}
      onTabChange={(t) => setActiveTab(t === 'dashboard' ? 'clients' : t)}
    >

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Unified client codes, passport history, private catalogue links, and concierge inquiries.
          </p>

          <div className="flex items-center gap-2 ml-auto">
            {canRevealClientNames && (activeTab === 'clients' || activeTab === 'passport') && (
              <button
                type="button"
                onClick={() => setShowClientNames((v) => !v)}
                className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  showClientNames
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {showClientNames ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{showClientNames ? 'Names Visible' : 'Show Names'}</span>
              </button>
            )}
            {canCreateClient && (
              <button
                onClick={openAddClientModal}
                className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Client</span>
              </button>
            )}
          </div>
        </div>

        {/* Tab 1: Unified Client Directory (Offline + Online Buyers) */}
        {activeTab === 'clients' && (() => {
          const filteredClients = onlineCustomers.filter((c) => {
            const q = clientSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              String(c.client_code || '').toLowerCase().includes(q) ||
              (canShowNames && String(c.full_name || '').toLowerCase().includes(q)) ||
              (canShowNames && String(c.phone || '').toLowerCase().includes(q)) ||
              (canShowNames && String(c.email || '').toLowerCase().includes(q)) ||
              String(c.city || '').toLowerCase().includes(q) ||
              String(c.preference || '').toLowerCase().includes(q)
            );
          });
          return (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-amber-700" />
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900">
                      Unified Clients &amp; Storefront Accounts ({filteredClients.length})
                    </h2>
                    <p className="text-[11px] text-neutral-500">
                      Single buyer directory combining showroom/offline buyers and online portal customers.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Search name, phone, User ID..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-xl bg-neutral-50 w-56 focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  {activeShop?.slug && (
                    <a
                      href={`/shop/${activeShop.slug}/account`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700"
                    >
                      Portal Sign-In Page
                    </a>
                  )}
                </div>
              </div>

              {filteredClients.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500">
                  No clients matched. Record a showroom sale or click &ldquo;Add Client&rdquo; to register a buyer.
                </div>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {filteredClients.map((cust) => {
                    const isExpanded = expandedCustomerId === cust.id;
                    return (
                      <div key={cust.id} className="text-xs">
                        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-neutral-50/70">
                          <button
                            type="button"
                            onClick={() => setExpandedCustomerId(isExpanded ? null : cust.id)}
                            className="flex flex-wrap items-center gap-2.5 text-left cursor-pointer"
                          >
                            <span className="font-mono font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md text-[11px]">
                              {cust.client_code || `CL-${1000 + Number(cust.id)}`}
                            </span>
                            {canShowNames && (
                              <span className="font-semibold text-neutral-900">{cust.full_name}</span>
                            )}
                            <span
                              className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                                cust.client_source === 'OFFLINE'
                                  ? 'bg-neutral-100 text-neutral-700 border-neutral-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {cust.client_source === 'OFFLINE' ? 'Showroom Buyer' : 'Online Client'}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                                cust.has_portal_credentials
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                              }`}
                            >
                              {cust.has_portal_credentials
                                ? canShowNames
                                  ? `Portal Login: ${cust.user_id || cust.email}`
                                  : 'Portal Login Active'
                                : 'No Portal Login'}
                            </span>
                          </button>

                          <div className="flex flex-wrap items-center gap-3 text-neutral-600">
                            {canShowNames && cust.phone && <span className="font-mono">{cust.phone}</span>}
                            {canShowNames && cust.email && <span className="text-neutral-500">{cust.email}</span>}
                            <span className="text-[11px] text-neutral-500">
                              {cust.offline_purchase_count || 0} offline • {cust.online_order_count || 0} online
                            </span>
                            <span className="font-medium text-neutral-900">
                              {cust.cart_count || 0} in cart ({currency}{Number(cust.cart_total || 0).toLocaleString()})
                            </span>
                            <AuditBadge variant="table" record={cust} />
                            {canCreateOrder && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPreselectedOrderClient(cust);
                                  setActiveTab('orders');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-neutral-800 text-[11px] font-medium cursor-pointer"
                                title="Create Jewellery Order for this Client Code"
                              >
                                <ClipboardList className="w-3 h-3 text-amber-700" />
                                <span>+ Order</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&requestType=NEW_CLIENT&clientId=${encodeURIComponent(cust.id)}${
                                    cust.client_code ? `&clientCode=${encodeURIComponent(cust.client_code)}` : ''
                                  }`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-neutral-800 text-[11px] font-medium cursor-pointer"
                              title="Send Client Design Request into Design Master Pipeline"
                            >
                              <Sparkles className="w-3 h-3 text-amber-700" />
                              <span>+ Design Req</span>
                            </button>
                            {canUpdateClient && (
                              <button
                                type="button"
                                onClick={() => openEditClientModal(cust)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[11px] font-medium cursor-pointer"
                                title="Edit Client Code / Profile"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Code</span>
                              </button>
                            )}
                            {canUpdateClient && (
                              <button
                                type="button"
                                onClick={() => openCredentialsModal(cust)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium cursor-pointer"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>{cust.has_portal_credentials ? 'Reset Login' : 'Set Portal Login'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedCustomerId(isExpanded ? null : cust.id)}
                              className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="px-5 pb-4 pt-2 bg-neutral-50/60 border-t border-neutral-100 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                              <span>
                                {cust.city ? `City: ${cust.city} • ` : ''}
                                {cust.preference ? `Preference: ${cust.preference}` : 'Active Cart & Offers'}
                              </span>
                              {cust.cart_updated_at && (
                                <span>Last cart activity: {new Date(cust.cart_updated_at).toLocaleString()}</span>
                              )}
                            </div>
                            {(!cust.cart_items || cust.cart_items.length === 0) ? (
                              <p className="text-xs text-neutral-400 py-1">Cart is currently empty.</p>
                            ) : (
                              <div className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {cust.cart_items.map((item, idx) => (
                                    <div key={idx} className="bg-white border border-neutral-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="font-medium text-neutral-900 truncate">{item.name}</p>
                                        <p className="text-[11px] text-neutral-500">
                                          SKU: {item.sku} • Qty: {item.quantity}
                                        </p>
                                      </div>
                                      <span className="font-semibold text-neutral-900 flex-shrink-0">
                                        {currency}{(Number(item.selling_price || 0) * Number(item.quantity || 1)).toLocaleString()}
                                      </span>
                                    </div>
                                  ))}
                                </div>

                                {/* Offer / Pitch & Create Order from Cart */}
                                <div className="bg-white border border-neutral-200 rounded-xl p-3 space-y-2.5">
                                  {canUpdateClient && (
                                    <div className="flex flex-col sm:flex-row gap-2">
                                      <input
                                        type="text"
                                        placeholder="Add special offer / discount note (e.g. 15% off making charges)..."
                                        value={offerDrafts[cust.id] ?? cust.offer_note ?? ''}
                                        onChange={(e) => setOfferDrafts((p) => ({ ...p, [cust.id]: e.target.value }))}
                                        className="flex-1 px-3 py-1.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleSaveOffer(cust.id)}
                                        disabled={savingOfferId === cust.id}
                                        className="px-3 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
                                      >
                                        {savingOfferId === cust.id ? 'Saving...' : 'Save Offer'}
                                      </button>
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleCopyPitch(cust)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                                      >
                                        <Copy className="w-3 h-3" />
                                        Copy Pitch
                                      </button>
                                      {cust.phone && (
                                        <a
                                          href={`https://wa.me/${cust.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(buildPitchMessage(cust))}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-lg hover:bg-emerald-100"
                                        >
                                          WhatsApp
                                        </a>
                                      )}
                                    </div>
                                    {canCreateClient && (
                                      <button
                                        type="button"
                                        onClick={() => handleCreateOrderFromCart(cust.id)}
                                        disabled={creatingOrderId === cust.id}
                                        className="px-3.5 py-1.5 text-xs font-medium bg-amber-700 hover:bg-amber-800 text-white rounded-lg cursor-pointer disabled:opacity-50"
                                      >
                                        {creatingOrderId === cust.id ? 'Creating...' : 'Create Order from Cart'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          );
        })()}

        {/* Tab 1.5: Client Passport */}
        {activeTab === 'passport' && (
          <ClientPassportPanel
            clients={onlineCustomers}
            currency={currency}
            activeShop={activeShop}
            isAdmin={canRevealClientNames}
            canManageCredentials={canUpdatePassport}
            onOpenCredentials={openCredentialsModal}
            canCreateOrder={canCreateOrder}
            onCreateOrderForClient={(clientObj) => {
              setPreselectedOrderClient(clientObj);
              setActiveTab('orders');
            }}
          />
        )}

        {/* Tab 1.8: Jewellery Orders (Shared with Production Orders) */}
        {activeTab === 'orders' && (
          <OrdersWorkspacePanel
            sourceModule="clients"
            activeShop={activeShop}
            currentUser={user}
            canRevealNames={canShowNames}
            canCreate={canCreateOrder}
            canUpdate={canUpdateOrder}
            canDelete={canDeleteOrder}
            preselectedClient={preselectedOrderClient}
            onOrderChanged={loadUnifiedClients}
          />
        )}

        {/* Tab 2: Filtered Private Catalogue Links */}
        {activeTab === 'catalogues' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Builder Settings */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-6 space-y-4 h-fit">
              <h2 className="text-sm font-semibold text-neutral-900">
                Create Private Link for Offline Client
              </h2>
              <p className="text-xs text-neutral-500">
                Select pieces from your vault to share a curated, cost-hidden link.
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Catalogue Title</label>
                  <input
                    type="text"
                    value={catalogueTitle}
                    onChange={(e) => setCatalogueTitle(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Select Client</label>
                  <select
                    value={targetClientName}
                    onChange={(e) => setTargetClientName(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    {onlineCustomers.length === 0 && <option value="">Walk-in / Private Client</option>}
                    {onlineCustomers.map((c) => (
                      <option key={c.id} value={c.full_name}>{c.full_name} {c.phone ? `(${c.phone})` : ''}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Link Expiry</label>
                  <select
                    value={expiryHours}
                    onChange={(e) => setExpiryHours(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    <option value="24">24 Hours</option>
                    <option value="48">48 Hours</option>
                    <option value="72">72 Hours</option>
                  </select>
                </div>

                {canCreateCatalogue && (
                  <button
                    type="button"
                    onClick={handleGeneratePrivateLink}
                    disabled={selectedItemIds.length === 0}
                    className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Generate Private Link ({selectedItemIds.length} items)</span>
                  </button>
                )}
              </div>

              {generatedLink && (
                <div className="pt-4 border-t border-neutral-100 space-y-2.5 text-xs">
                  <span className="text-[11px] font-medium text-emerald-700 block">
                    Ready to share with {generatedLink.client} (expires in {generatedLink.expiresIn})
                  </span>
                  <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-xl font-mono text-[11px] text-neutral-700 break-all">
                    {generatedLink.url}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyLink(generatedLink.url)}
                      className="flex-1 py-2 border border-neutral-200 rounded-lg text-neutral-700 hover:bg-neutral-50 font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {copiedId === generatedLink.url ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === generatedLink.url ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      onClick={() => setIsPreviewOpen(true)}
                      className="flex-1 py-2 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Vault Item Picker */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-neutral-900">Filter Vault Items</h3>
                <div className="flex items-center gap-1 text-xs">
                  {['ALL', 'Jewellery', 'Stones'].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCatFilter(cat)}
                      className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                        catFilter === cat
                          ? 'bg-neutral-900 text-white'
                          : 'text-neutral-600 hover:bg-neutral-100'
                      }`}
                    >
                      {cat === 'ALL' ? 'All' : cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-neutral-100">
                {filteredVault.map((item) => {
                  const checked = selectedItemIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-neutral-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItemSelection(item.id)}
                          className="accent-amber-700 w-4 h-4 rounded flex-shrink-0"
                        />
                        {item.image_url && (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-10 h-10 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                          />
                        )}
                        <div className="truncate">
                          <div className="font-medium text-neutral-900 truncate">{item.name}</div>
                          <div className="text-[11px] text-neutral-500">
                            {item.category} • {item.sku}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-medium text-neutral-900 flex-shrink-0">
                        {currency}{Number(item.selling_price).toLocaleString('en-IN')}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Client Inquiries */}
        {activeTab === 'messages' && (
          <div className="space-y-6">
            {actionToast && (
              <div className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900">
                {actionToast}
              </div>
            )}

            {/* Online Storefront Inquiries */}
            <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-neutral-900">Online Storefront Inquiries &amp; Custom Requests</h3>
                <span className="text-xs text-neutral-500">{storefrontInquiries.length} inquiries</span>
              </div>
              {storefrontInquiries.length === 0 ? (
                <div className="p-6 text-center text-xs text-neutral-500">
                  No online storefront inquiries yet.
                </div>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {storefrontInquiries.map((inq) => {
                    const isCustomDesign = !inq.subject || inq.subject.toLowerCase().includes('custom design');
                    return (
                    <div key={inq.id} className="p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-neutral-900">{inq.customer_name}</span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                              isCustomDesign
                                ? 'bg-purple-50 text-purple-800 border-purple-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {isCustomDesign ? 'Custom Design' : 'Product / Cart Inquiry'}
                          </span>
                          <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-neutral-100 text-neutral-700">
                            {inq.status || 'NEW'}
                          </span>
                          {inq.subject && !isCustomDesign && (
                            <span className="text-[11px] text-amber-800 font-medium">• {inq.subject}</span>
                          )}
                        </div>
                        <span className="text-[11px] text-neutral-400">
                          {inq.phone} {inq.email ? `• ${inq.email}` : ''} • {new Date(inq.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-neutral-700">{inq.message}</p>
                      {inq.reference_image && (
                        <div className="pt-1">
                          <a
                            href={resolveImageUrl(inq.reference_image)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block"
                          >
                            <img
                              src={resolveImageUrl(inq.reference_image)}
                              alt="Customer reference"
                              className="h-20 w-20 object-contain rounded-lg border border-neutral-200 bg-neutral-50 p-1"
                            />
                          </a>
                        </div>
                      )}
                      {inq.owner_reply && (
                        <div className="bg-amber-50/60 border border-amber-200/70 rounded-lg px-3 py-2 text-[11px] text-neutral-800">
                          <span className="font-semibold">Your Reply:</span> {inq.owner_reply}
                        </div>
                      )}
                      <AuditBadge variant="inline" record={inq} />
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&requestType=NEW_CLIENT&title=${encodeURIComponent(
                                inq.subject || `Client Custom Design (${inq.customer_name || inq.phone || ''})`
                              )}&brief=${encodeURIComponent(inq.message || '')}&inquiryId=${encodeURIComponent(inq.id || '')}${
                                inq.reference_image ? `&refImg=${encodeURIComponent(inq.reference_image)}` : ''
                              }`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Send to Design Pipeline</span>
                        </button>
                      </div>
                      {canReplyInquiry && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            placeholder="Write a reply or follow-up note..."
                            value={inquiryReplies[inq.id] ?? inq.owner_reply ?? ''}
                            onChange={(e) => setInquiryReplies((p) => ({ ...p, [inq.id]: e.target.value }))}
                            className="flex-1 px-3 py-1.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                          />
                          <button
                            type="button"
                            onClick={() => handleReplyInquiry(inq.id)}
                            className="px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
                          >
                            Save Reply
                          </button>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-1.5 h-fit">
              <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider px-2 pb-2 border-b border-neutral-100">
                Active Conversations
              </h3>
              {onlineCustomers.length === 0 ? (
                <p className="text-xs text-neutral-400 px-2 py-4">No clients yet.</p>
              ) : (
                onlineCustomers.map((cl) => (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => setSelectedChatClient(cl.full_name)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
                      selectedChatClient === cl.full_name
                        ? 'bg-amber-50/70 text-neutral-900 font-medium border border-amber-700/30'
                        : 'text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    <div>{cl.full_name}</div>
                    <div className="text-[11px] text-neutral-400">
                      {cl.preference || cl.phone || cl.client_source}
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 flex flex-col h-[420px]">
              <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">{selectedChatClient}</h3>
                  <p className="text-[11px] text-neutral-500">Boutique Concierge Thread</p>
                </div>
                <MessageSquare className="w-4 h-4 text-neutral-400" />
              </div>

              <div className="flex-1 p-6 space-y-3 overflow-y-auto text-xs">
                {messages
                  .filter((m) => m.client === selectedChatClient)
                  .map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-md p-3.5 rounded-xl ${
                        m.sender === 'Boutique'
                          ? 'ml-auto bg-neutral-900 text-white'
                          : 'bg-neutral-100 text-neutral-800'
                      }`}
                    >
                      <p>{m.text}</p>
                      <span className="text-[10px] opacity-60 block mt-1">{m.time}</span>
                    </div>
                  ))}
                {messages.filter((m) => m.client === selectedChatClient).length === 0 && (
                  <p className="text-center text-neutral-400 pt-12">
                    Start a conversation with {selectedChatClient}.
                  </p>
                )}
              </div>

              <form onSubmit={handleSendMessage} className="p-4 border-t border-neutral-100 flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write a message or paste private catalogue link..."
                  className="flex-1 px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </div>
          </div>
        )}
      </main>

      {/* Add Client Modal */}
      {isAddClientOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Add Unified Client</h3>
              <button onClick={() => setIsAddClientOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddClient} className="pt-4 space-y-3 text-xs">
              {addClientError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                  {addClientError}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-medium text-neutral-700">Unique Client Code *</label>
                  <button
                    type="button"
                    onClick={() => setClientForm((p) => ({ ...p, client_code: suggestedClientCode }))}
                    className="text-[11px] text-amber-700 hover:underline cursor-pointer"
                  >
                    Auto ({suggestedClientCode})
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={clientForm.client_code}
                  onChange={(e) =>
                    setClientForm({
                      ...clientForm,
                      client_code: e.target.value.toUpperCase().replace(/\s+/g, '-'),
                    })
                  }
                  placeholder="e.g. CL-1001"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono uppercase focus:outline-none focus:border-amber-700"
                />
                {clientForm.client_code &&
                  onlineCustomers.some(
                    (c) => String(c.client_code || '').toUpperCase() === clientForm.client_code.trim().toUpperCase()
                  ) && (
                    <p className="text-[11px] text-rose-600 mt-1">
                      Warning: Code "{clientForm.client_code}" already exists in this shop.
                    </p>
                  )}
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Client Full Name *</label>
                <input
                  type="text"
                  required
                  value={clientForm.name}
                  onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={clientForm.phone}
                    onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={clientForm.email}
                    onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">City</label>
                  <MasterSelect
                    moduleKey="clients"
                    masterType="client_city"
                    allowEmpty
                    emptyLabel="Select city..."
                    value={clientForm.city}
                    onChange={(val) => setClientForm({ ...clientForm, city: val })}
                    placeholder="Select city..."
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Preference Notes</label>
                  <MasterSelect
                    moduleKey="clients"
                    masterType="client_preference"
                    allowEmpty
                    emptyLabel="Select preference..."
                    value={clientForm.preference}
                    onChange={(val) => setClientForm({ ...clientForm, preference: val })}
                    placeholder="Select preference..."
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2">
                <p className="font-semibold text-amber-900 text-[11px]">Optional Portal Credentials</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-neutral-600 mb-1">User ID</label>
                    <input
                      type="text"
                      value={clientForm.user_id}
                      onChange={(e) => setClientForm({ ...clientForm, user_id: e.target.value })}
                      placeholder="e.g. ananya.r"
                      className="w-full px-3 py-1.5 bg-white border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-600 mb-1">Password</label>
                    <input
                      type="password"
                      value={clientForm.password}
                      onChange={(e) => setClientForm({ ...clientForm, password: e.target.value })}
                      placeholder="Min 4 chars"
                      className="w-full px-3 py-1.5 bg-white border border-neutral-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setIsAddClientOpen(false)} className="px-4 py-2 text-neutral-600">
                  Cancel
                </button>
                <button type="submit" disabled={savingClient} className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50">
                  {savingClient ? 'Saving...' : 'Save Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Client / Code Modal */}
      {editClientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h3 className="text-sm font-semibold text-neutral-900">Edit Client &amp; Unique Code</h3>
              <button type="button" onClick={() => setEditClientModal(null)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {editClientError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {editClientError}
              </div>
            )}
            <form onSubmit={handleSaveEditClient} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Unique Client Code *</label>
                <input
                  type="text"
                  required
                  value={editClientForm.client_code}
                  onChange={(e) =>
                    setEditClientForm((p) => ({
                      ...p,
                      client_code: e.target.value.toUpperCase().replace(/\s+/g, '-'),
                    }))
                  }
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono uppercase focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editClientForm.full_name}
                  onChange={(e) => setEditClientForm((p) => ({ ...p, full_name: e.target.value }))}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">City</label>
                  <input
                    type="text"
                    value={editClientForm.city}
                    onChange={(e) => setEditClientForm((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Preference / Tag</label>
                  <input
                    type="text"
                    value={editClientForm.preference}
                    onChange={(e) => setEditClientForm((p) => ({ ...p, preference: e.target.value }))}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
              <AuditBadge variant="footer" record={editClientModal} />
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setEditClientModal(null)} className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={savingEditClient} className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50">
                  {savingEditClient ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client Portal Credentials Provisioning Modal */}
      {credModalClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  {credModalClient.has_portal_credentials ? 'Reset Client Portal Login' : 'Set Client Portal Login'}
                </h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {credModalClient.full_name} {credModalClient.phone ? `• ${credModalClient.phone}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setCredModalClient(null)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {credError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
                {credError}
              </div>
            )}

            <form onSubmit={handleSaveCredentials} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Portal User ID *</label>
                <input
                  type="text"
                  required
                  value={credForm.user_id}
                  onChange={(e) => setCredForm((p) => ({ ...p, user_id: e.target.value }))}
                  placeholder="Phone, email, or custom User ID"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  {credModalClient.has_portal_credentials ? 'New Password (leave blank to keep existing)' : 'Password *'}
                </label>
                <input
                  type="password"
                  required={!credModalClient.has_portal_credentials}
                  value={credForm.password}
                  onChange={(e) => setCredForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Minimum 4 characters (stored hashed)"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <p className="text-[11px] text-neutral-500">
                Passwords are salted &amp; hashed server-side and can never be viewed in plaintext after saving. Clients sign in at <span className="font-mono">/shop/{activeShop?.slug || 'shop'}/account</span>.
              </p>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setCredModalClient(null)} className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={savingCreds} className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50">
                  {savingCreds ? 'Saving...' : 'Save Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Private Catalogue Customer Preview Modal */}
      {isPreviewOpen && generatedLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 border border-neutral-200 shadow-xl space-y-5">
            <div className="flex items-start justify-between pb-4 border-b border-neutral-100">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">
                  Private Selection for {generatedLink.client}
                </span>
                <h3 className="text-lg font-bold text-neutral-900 font-serif mt-0.5">
                  {generatedLink.title}
                </h3>
                <p className="text-xs text-neutral-500">{activeShop?.name}</p>
              </div>
              <button onClick={() => setIsPreviewOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {generatedLink.items.map((item) => (
                <div key={item.id} className="border border-neutral-200 rounded-xl overflow-hidden">
                  {item.image_url && (
                    <img src={item.image_url} alt={item.name} className="w-full h-36 object-cover" />
                  )}
                  <div className="p-3.5 text-xs space-y-1">
                    <div className="font-semibold text-neutral-900">{item.name}</div>
                    <div className="text-neutral-500">
                      {item.category === 'Jewellery'
                        ? `${item.metal_type || ''} ${item.purity || ''} • HUID ${item.huid_hallmark || 'Verified'}`
                        : `${item.stone_type || ''} • ${item.carat_weight || ''} ct • ${item.lab_certificate_no || 'Certified'}`}
                    </div>
                    <div className="pt-1 font-mono font-semibold text-neutral-900">
                      {currency}{Number(item.selling_price).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
