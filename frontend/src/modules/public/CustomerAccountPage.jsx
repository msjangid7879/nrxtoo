import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ShoppingBag,
  PackageCheck,
  Sparkles,
  Lock,
  Gem,
  LogOut,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Clock,
  RefreshCw,
  Layers,
  ImagePlus,
  User,
  CreditCard,
  FileCheck2,
  ExternalLink,
  ZoomIn,
  RotateCcw,
  Wallet,
  BookOpen,
} from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { getCatalogueModeBadgeLabel } from '../../utils/catalogueStorefrontHelpers.js';
import { launchRazorpayCheckout } from '../../utils/razorpayCheckout.js';
import {
  ApprovalsMemosTab,
  AccountStatementCard,
  LiveDesignPipelineCard,
  RenderZoomModal,
  RequestVariationModal,
} from './ClientPortalSections.jsx';

const API_BASE = (import.meta.env?.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

export const CustomerAccountPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab') || 'cart';
  const [activeTab, setActiveTab] = useState(
    ['cart', 'orders', 'approvals', 'custom_designs', 'shared_catalogues', 'exclusive'].includes(initialTab)
      ? initialTab
      : 'cart'
  );

  const [shop, setShop] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(`sf_token_${slug}`) || '');
  const [loadingShop, setLoadingShop] = useState(true);
  const [loadingAccount, setLoadingAccount] = useState(Boolean(localStorage.getItem(`sf_token_${slug}`)));

  const [customer, setCustomer] = useState(null);
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [designRequests, setDesignRequests] = useState([]);
  const [exclusiveDesigns, setExclusiveDesigns] = useState([]);
  const [privateCatalogues, setPrivateCatalogues] = useState([]);
  const [accountStatement, setAccountStatement] = useState(null);
  const [activeImgByDesign, setActiveImgByDesign] = useState({});
  const [showStatement, setShowStatement] = useState(true);
  const [reorderingId, setReorderingId] = useState('');
  const [zoomState, setZoomState] = useState({ open: false, images: [], index: 0, title: '' });
  const [variationModal, setVariationModal] = useState({ open: false, draft: null });

  // Auth form when unauthenticated
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({
    full_name: '',
    identifier: '',
    email: '',
    phone: '',
    password: '',
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Actions feedback
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [payingOnline, setPayingOnline] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [actionToast, setActionToast] = useState('');

  // New custom design form
  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [customForm, setCustomForm] = useState({
    subject: 'Custom Design Request',
    phone: '',
    message: '',
    reference_image: '',
  });
  const [submittingCustom, setSubmittingCustom] = useState(false);

  const notify = (msg) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(''), 3500);
  };

  useEffect(() => {
    let active = true;
    setLoadingShop(true);
    fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.success && data.shop) {
          setShop(data.shop);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingShop(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const loadAccountData = async (tok = token) => {
    if (!tok) {
      setLoadingAccount(false);
      return;
    }
    setLoadingAccount(true);
    try {
      const r = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/me`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const data = await r.json();
      if (!r.ok || !data.success || !data.customer) {
        localStorage.removeItem(`sf_token_${slug}`);
        setToken('');
        setCustomer(null);
        return;
      }
      setCustomer(data.customer);
      setCart(data.cart || []);
      setOrders(data.orders || []);
      setApprovals(data.approvals || []);
      setInquiries(data.inquiries || []);
      setDesignRequests(data.design_requests || []);
      setExclusiveDesigns(data.exclusive_designs || []);
      setPrivateCatalogues(data.shared_catalogues || data.private_catalogues || []);
      setAccountStatement(data.account_statement || null);
      setCustomForm((p) => ({
        ...p,
        phone: p.phone || data.customer.phone || '',
      }));
    } catch {
      // ignore network blip
    } finally {
      setLoadingAccount(false);
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem(`sf_token_${slug}`) || '';
    setToken(saved);
    if (saved) {
      loadAccountData(saved);
    } else {
      setLoadingAccount(false);
    }
  }, [slug]);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const endpoint = authMode === 'register' ? 'register' : 'login';
      const bodyPayload =
        authMode === 'register'
          ? {
              full_name: authForm.full_name,
              email: authForm.email,
              phone: authForm.phone,
              password: authForm.password,
            }
          : {
              identifier: authForm.identifier,
              email: authForm.identifier,
              password: authForm.password,
            };

      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Sign in failed');
      }
      localStorage.setItem(`sf_token_${slug}`, data.token);
      setToken(data.token);
      setCustomer(data.customer);
      let nextCart = data.cart || [];
      try {
        const rawGuestCart = localStorage.getItem(`sf_cart_${slug}`);
        const guestItems = rawGuestCart ? JSON.parse(rawGuestCart) : [];
        if (Array.isArray(guestItems) && guestItems.length > 0 && nextCart.length === 0) {
          await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/cart`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.token}`,
            },
            body: JSON.stringify({
              items: guestItems.map((c) => ({
                item_id: c.item_id,
                quantity: c.quantity,
                selected_variant: c.selected_variant || '',
              })),
            }),
          });
          localStorage.removeItem(`sf_cart_${slug}`);
        }
      } catch {
        // ignore
      }
      setCart(nextCart);
      await loadAccountData(data.token);
    } catch (err) {
      setAuthError(err.message || 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(`sf_token_${slug}`);
    setToken('');
    setCustomer(null);
    setCart([]);
    setOrders([]);
    setApprovals([]);
    setInquiries([]);
    setDesignRequests([]);
    setExclusiveDesigns([]);
    setPrivateCatalogues([]);
    setAccountStatement(null);
    navigate('/', { replace: true });
  };

  const handleMoveApprovalToBag = async (memoId, lineIds) => {
    if (!token || !memoId) return;
    try {
      const res = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/approvals/${encodeURIComponent(memoId)}/move-to-bag`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ line_ids: lineIds }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Unable to move approval pieces to bag');
      await loadAccountData(token);
      notify(data.message || 'Approval pieces added to your bag.');
    } catch (err) {
      notify(err.message || 'Failed to add approval pieces to bag.');
    }
  };

  const handleApproveMemoToOrder = async (memoId, lineIds) => {
    if (!token || !memoId) return;
    try {
      const res = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/approvals/${encodeURIComponent(memoId)}/approve-order`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            line_ids: lineIds,
            idempotency_key: `client-ord-${memoId}-${Date.now()}`,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Unable to approve memo');
      await loadAccountData(token);
      switchTab('orders');
      notify(data.message || 'Approval memo confirmed to order!');
    } catch (err) {
      notify(err.message || 'Failed to confirm approval order.');
    }
  };

  const handleRequestMemoReturn = async (memoId, reason) => {
    if (!token || !memoId) return;
    try {
      const res = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/approvals/${encodeURIComponent(memoId)}/request-return`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ reason }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Unable to send return request');
      await loadAccountData(token);
      notify(data.message || 'Return request sent to the boutique.');
    } catch (err) {
      notify(err.message || 'Failed to log return request.');
    }
  };

  const handleReorderOrder = async (ord) => {
    if (!token || !ord) return;
    setReorderingId(ord.id);
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/orders/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ items: ord.items || [] }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Unable to reorder');
      await loadAccountData(token);
      if (Number(data.added_count || 0) > 0) switchTab('cart');
      notify(data.message || 'Reorder processed.');
    } catch (err) {
      notify(err.message || 'Failed to reorder items.');
    } finally {
      setReorderingId('');
    }
  };

  const handleAddExclusiveToBag = async (design) => {
    if (!token || !design?.linked_item_id) return;
    setReorderingId(`ex-${design.id}`);
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/orders/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          items: [{ item_id: design.linked_item_id, sku: design.sku, name: design.item_name, quantity: 1 }],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Unable to move item to bag');
      await loadAccountData(token);
      if (Number(data.added_count || 0) > 0) switchTab('cart');
      notify(data.message || 'Piece moved to bag.');
    } catch (err) {
      notify(err.message || 'Failed to move piece to bag.');
    } finally {
      setReorderingId('');
    }
  };

  const handleRequestVariation = async (payload) => {
    if (!token) return;
    const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/design-variations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      notify(data.message || 'Unable to submit variation request.');
      throw new Error(data.message || 'Unable to submit variation request.');
    }
    await loadAccountData(token);
    switchTab('custom_designs');
    notify(data.message || 'Variation request sent to Design Master.');
  };

  const syncCart = async (nextCart) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/cart`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: nextCart.map((c) => ({
            item_id: c.item_id,
            quantity: c.quantity,
            selected_variant: c.selected_variant || '',
          })),
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.cart)) {
        setCart(data.cart);
      }
    } catch {
      // ignore
    }
  };

  const updateQty = (itemId, delta) => {
    const next = cart
      .map((c) => (String(c.item_id) === String(itemId) ? { ...c, quantity: Number(c.quantity || 1) + delta } : c))
      .filter((c) => c.quantity > 0);
    setCart(next);
    syncCart(next);
  };

  const removeItem = (itemId) => {
    const next = cart.filter((c) => String(c.item_id) !== String(itemId));
    setCart(next);
    syncCart(next);
  };

  const handleCheckout = async () => {
    if (!token || cart.length === 0) return;
    setCheckingOut(true);
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ notes: checkoutNotes }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to place order request');
      }
      setCheckoutNotes('');
      await loadAccountData(token);
      switchTab('orders');
      notify('Order request submitted successfully!');
    } catch (err) {
      notify(err.message || 'Checkout failed.');
    } finally {
      setCheckingOut(false);
    }
  };

  const handleRazorpayCheckout = async () => {
    if (!token || cart.length === 0) return;
    setPayingOnline(true);
    try {
      const orderRes = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/create-razorpay-order`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ notes: checkoutNotes }),
        }
      );
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.success) {
        throw new Error(orderData.message || 'Failed to initiate Razorpay payment');
      }

      const rzpResponse = await launchRazorpayCheckout({
        keyId: orderData.key_id,
        orderId: orderData.razorpay_order_id,
        amountPaise: orderData.amount_paise,
        currency: orderData.currency || 'INR',
        name: shop?.name || 'Boutique Checkout',
        description: `Order payment (${cart.length} item${cart.length > 1 ? 's' : ''})`,
        prefill: orderData.customer || {
          name: customer?.full_name || '',
          email: customer?.email || '',
          contact: customer?.phone || '',
        },
        notes: { shop_slug: slug },
      });

      const verifyRes = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/verify-razorpay-payment`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ...rzpResponse, notes: checkoutNotes }),
        }
      );
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.message || 'Payment verification failed');
      }

      setCheckoutNotes('');
      await loadAccountData(token);
      switchTab('orders');
      notify(`Payment captured! Invoice ${verifyData.invoice_no || ''} generated.`);
    } catch (err) {
      if (err?.message !== 'Payment cancelled by user.') {
        notify(err.message || 'Online payment failed.');
      }
    } finally {
      setPayingOnline(false);
    }
  };

  const handleSubmitCustomDesign = async (e, overridePayload = null) => {
    if (e) e.preventDefault();
    if (!customer) return;
    const payload = overridePayload || customForm;
    if (!String(payload.message || '').trim()) return;
    setSubmittingCustom(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/inquiries`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          customer_id: customer.id,
          customer_name: customer.full_name,
          email: customer.email || '',
          phone: payload.phone || customer.phone || 'Portal Client',
          subject: payload.subject || 'Custom Design Request',
          message: payload.message,
          reference_image: payload.reference_image || '',
          is_custom_design: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to submit request.');
      }
      if (!overridePayload) {
        setCustomForm({
          subject: 'Custom Design Request',
          phone: customer.phone || '',
          message: '',
          reference_image: '',
        });
        setCustomFormOpen(false);
      }
      await loadAccountData(token);
      switchTab('custom_designs');
      notify('Design request sent to the boutique.');
    } catch (err) {
      notify(err.message || 'Failed to send request.');
    } finally {
      setSubmittingCustom(false);
    }
  };

  const currency = shop?.currency_symbol || '₹';

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      {/* Top Boutique Account Header */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={`/shop/${slug}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-800 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Shop</span>
            </Link>

            <div className="flex items-center gap-2.5 min-w-0">
              {shop?.logo_url ? (
                <img
                  src={resolveMediaUrl(shop.logo_url)}
                  alt={shop.shop_name || shop.name || 'Boutique'}
                  className="w-8 h-8 rounded-lg object-contain bg-white border border-neutral-200 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                  <Gem className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-neutral-900 truncate">
                  {shop?.shop_name || shop?.name || 'Boutique Client Account'}
                </h1>
                <p className="text-[11px] text-neutral-500 truncate">
                  {customer ? `${customer.full_name} • ${customer.user_id || customer.email || customer.phone || 'Client'}` : 'Client Portal'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actionToast && (
              <span className="hidden sm:inline-flex px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                {actionToast}
              </span>
            )}
            {customer && (
              <>
                <button
                  type="button"
                  onClick={() => loadAccountData(token)}
                  className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
                  title="Refresh account"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {(loadingShop || loadingAccount) ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
            Loading your boutique account...
          </div>
        ) : !customer ? (
          <div className="max-w-md mx-auto bg-white rounded-3xl border border-neutral-200 p-6 sm:p-8 shadow-sm space-y-5 mt-6">
            <div className="text-center space-y-1.5">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
                <User className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-semibold text-neutral-900">
                {authMode === 'login' ? 'Client Portal Sign In' : 'Create Client Account'}
              </h2>
              <p className="text-xs text-neutral-500">
                {authMode === 'login'
                  ? 'Sign in with your User ID or email to view your cart, orders, custom designs, and exclusive pieces.'
                  : 'Create an account to save your bag, track orders, and submit custom design requests.'}
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
              {authMode === 'register' ? (
                <>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={authForm.full_name}
                      onChange={(e) => setAuthForm((p) => ({ ...p, full_name: e.target.value }))}
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={authForm.email}
                      onChange={(e) => setAuthForm((p) => ({ ...p, email: e.target.value }))}
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Phone / WhatsApp</label>
                    <input
                      type="text"
                      value={authForm.phone}
                      onChange={(e) => setAuthForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">User ID or Email *</label>
                  <input
                    type="text"
                    required
                    value={authForm.identifier}
                    onChange={(e) => setAuthForm((p) => ({ ...p, identifier: e.target.value }))}
                    placeholder="Enter your assigned User ID or email"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                  />
                </div>
              )}

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Password *</label>
                <input
                  type="password"
                  required
                  value={authForm.password}
                  onChange={(e) => setAuthForm((p) => ({ ...p, password: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {authLoading ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'login' ? 'register' : 'login');
                  setAuthError('');
                }}
                className="text-amber-700 hover:underline font-medium cursor-pointer"
              >
                {authMode === 'login' ? 'New here? Create account' : 'Already have an account? Sign in'}
              </button>
              <button
                type="button"
                onClick={() => navigate(`/shop/${slug}`)}
                className="text-neutral-500 hover:text-neutral-800 cursor-pointer"
              >
                Return to Shop
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Concierge Offer Banner (if boutique saved a personalized offer) */}
            {customer.offer_note && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-amber-900">
                <div>
                  <span className="font-semibold">Concierge Special Note: </span>
                  {customer.offer_note}
                </div>
              </div>
            )}

            {/* Account Section Tabs */}
            {actionToast && (
              <div className="sm:hidden px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                {actionToast}
              </div>
            )}
            <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-neutral-200">
              {[
                { id: 'cart', label: 'Cart', count: cart.reduce((s, c) => s + Number(c.quantity || 1), 0), icon: ShoppingBag },
                { id: 'orders', label: 'Orders & Purchase History', count: orders.length, icon: PackageCheck },
                {
                  id: 'approvals',
                  label: 'Approvals / Memos',
                  count: approvals.filter((a) => Number(a.pending_qty || 0) > 0).length || approvals.length,
                  icon: FileCheck2,
                },
                {
                  id: 'custom_designs',
                  label: 'Custom Designs',
                  count: Math.max(inquiries.length, designRequests.length),
                  icon: Sparkles,
                },
                {
                  id: 'shared_catalogues',
                  label: 'Shared Catalogues',
                  count: privateCatalogues.length,
                  icon: BookOpen,
                },
                {
                  id: 'exclusive',
                  label: 'Exclusive / Assigned Designs',
                  count: exclusiveDesigns.length,
                  icon: Lock,
                },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => switchTab(t.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-neutral-900 text-white'
                        : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        active ? 'bg-white/20 text-white' : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: CART */}
            {activeTab === 'cart' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                  <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-neutral-900">Your Shopping Bag</h2>
                    <Link to={`/shop/${slug}`} className="text-xs text-amber-700 hover:underline font-medium">
                      + Continue Shopping
                    </Link>
                  </div>
                  {cart.length === 0 ? (
                    <div className="p-10 text-center space-y-3 text-xs text-neutral-500">
                      <p>Your shopping bag is currently empty.</p>
                      <Link
                        to={`/shop/${slug}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 text-white font-medium"
                      >
                        Browse Collections
                      </Link>
                    </div>
                  ) : (
                    <div className="divide-y divide-neutral-100">
                      {cart.map((c) => (
                        <div key={`${c.item_id}-${c.selected_variant || ''}`} className="p-4 flex items-center gap-4 text-xs">
                          <div className="w-16 h-16 rounded-xl border border-neutral-200 bg-white p-1.5 flex items-center justify-center shrink-0">
                            {c.image_url ? (
                              <img src={resolveMediaUrl(c.image_url)} alt={c.name} className="w-full h-full object-contain" />
                            ) : (
                              <Gem className="w-5 h-5 text-neutral-300" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-neutral-900 truncate">{c.name}</div>
                            <div className="text-[11px] text-neutral-400 font-mono">{c.sku}</div>
                            {(c.catalogue_title || c.source_catalogue_token) && (
                              <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-800 text-[10px] font-medium">
                                Catalogue: {c.catalogue_title || c.source_catalogue_token}
                              </span>
                            )}
                            <div className="text-xs font-mono font-semibold text-amber-800 mt-1">
                              {currency}{Number(c.selling_price || 0).toLocaleString('en-IN')}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateQty(c.item_id, -1)}
                              className="w-7 h-7 rounded-lg border border-neutral-200 flex items-center justify-center hover:bg-neutral-50 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-mono font-semibold">{c.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQty(c.item_id, 1)}
                              className="w-7 h-7 rounded-lg border border-neutral-200 flex items-center justify-center hover:bg-neutral-50 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(c.item_id)}
                            className="p-1.5 text-neutral-400 hover:text-rose-600 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-neutral-200 p-5 h-fit space-y-4 text-xs">
                  <h3 className="text-sm font-semibold text-neutral-900">Bag Summary &amp; Checkout</h3>
                  <div className="flex items-center justify-between py-2 border-y border-neutral-100">
                    <span className="text-neutral-500">Estimated Subtotal</span>
                    <span className="font-mono text-base font-semibold text-neutral-900">
                      {currency}
                      {cart
                        .reduce((s, c) => s + Number(c.selling_price || 0) * Number(c.quantity || 1), 0)
                        .toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                      Sizing / Engraving / Delivery Note (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={checkoutNotes}
                      onChange={(e) => setCheckoutNotes(e.target.value)}
                      placeholder="Ring size, hallmarking preference, or preferred pickup date..."
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    />
                  </div>
                  {shop?.online_payment_enabled &&
                    cart.reduce((s, c) => s + Number(c.selling_price || 0) * Number(c.quantity || 1), 0) >= 1 && (
                    <button
                      type="button"
                      disabled={cart.length === 0 || payingOnline || checkingOut}
                      onClick={handleRazorpayCheckout}
                      className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45 inline-flex items-center justify-center gap-2"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>{payingOnline ? 'Processing Payment...' : 'Pay Now via Razorpay'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={cart.length === 0 || checkingOut || payingOnline}
                    onClick={handleCheckout}
                    className={`w-full py-2.5 rounded-xl font-medium cursor-pointer disabled:opacity-45 ${
                      shop?.online_payment_enabled
                        ? 'border border-amber-700 text-amber-800 bg-amber-50 hover:bg-amber-100'
                        : 'bg-amber-700 hover:bg-amber-800 text-white'
                    }`}
                  >
                    {checkingOut ? 'Submitting...' : 'Place Order Request'}
                  </button>
                  <button
                    type="button"
                    disabled={cart.length === 0 || submittingCustom}
                    onClick={() =>
                      handleSubmitCustomDesign(null, {
                        subject: `Bag Inquiry (${cart.length} item${cart.length > 1 ? 's' : ''})`,
                        phone: customer.phone || '',
                        message: `Please confirm pricing/availability for: ${cart
                          .map((c) => `${c.name} (${c.sku}) x ${c.quantity}`)
                          .join(', ')}.${checkoutNotes ? ` Note: ${checkoutNotes}` : ''}`,
                        reference_image: '',
                      })
                    }
                    className="w-full py-2.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer disabled:opacity-45"
                  >
                    Send Concierge Inquiry for Bag
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: ORDERS & PURCHASE HISTORY */}
            {activeTab === 'orders' && (
              <div className="space-y-4">
                {accountStatement && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => setShowStatement((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5 text-amber-700" />
                        <span>{showStatement ? 'Hide Account Statement' : 'Show Account Statement & Credit Summary'}</span>
                      </button>
                    </div>
                    {showStatement && <AccountStatementCard statement={accountStatement} currency={currency} />}
                  </div>
                )}

                {orders.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
                    No storefront orders or showroom purchases recorded under your account yet.
                  </div>
                ) : (
                  orders.map((ord) => (
                    <div key={ord.id} className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono font-semibold text-neutral-900 text-sm">
                            {ord.order_number}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              ord.order_source === 'OFFLINE'
                                ? 'bg-neutral-100 text-neutral-700 border-neutral-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {ord.order_source === 'OFFLINE' ? 'Showroom Purchase' : 'Storefront Order'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                            {ord.status}
                          </span>
                          {ord.payment_status && ord.payment_status !== 'PENDING' && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                              {ord.payment_status} • {ord.payment_method || 'RAZORPAY'}
                            </span>
                          )}
                          {ord.accounting_invoice_no && (
                            <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-200 text-[10px] font-mono">
                              Inv: {ord.accounting_invoice_no}
                            </span>
                          )}
                          {(ord.catalogue_title || ord.source_catalogue_token) && (
                            <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-medium">
                              Catalogue: {ord.catalogue_title || ord.source_catalogue_token}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            disabled={reorderingId === ord.id}
                            onClick={() => handleReorderOrder(ord)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium text-[11px] cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{reorderingId === ord.id ? 'Reordering...' : '1-Click Reorder'}</span>
                          </button>
                          <div className="text-right">
                            <span className="font-mono font-semibold text-neutral-900 text-sm">
                              {currency}{Number(ord.total_amount || 0).toLocaleString('en-IN')}
                            </span>
                            <span className="block text-[11px] text-neutral-400">
                              {ord.created_at ? new Date(ord.created_at).toLocaleString('en-IN') : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {(ord.items || []).map((it, idx) => (
                          <div key={idx} className="p-2.5 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center gap-3">
                            {it.image_url ? (
                              <img
                                src={resolveMediaUrl(it.image_url)}
                                alt={it.name}
                                className="w-10 h-10 rounded-lg object-contain bg-white border border-neutral-200 p-0.5 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
                                <Gem className="w-4 h-4 text-neutral-300" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-neutral-900 truncate">{it.name}</div>
                              <div className="text-[11px] text-neutral-500 font-mono">
                                {it.sku} • Qty {it.quantity} • {currency}{Number(it.selling_price || 0).toLocaleString('en-IN')}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setVariationModal({
                                    open: true,
                                    draft: {
                                      base_sku_id: null,
                                      base_sku: it.sku || '',
                                      title: `Variation on ${it.sku || it.name}`,
                                      design_brief: `Repeat / Variation based on ${ord.order_number} (${it.name}): `,
                                      reference_images: it.image_url ? [it.image_url] : [],
                                    },
                                  })
                                }
                                className="mt-1 text-[10px] font-medium text-amber-800 hover:underline cursor-pointer"
                              >
                                Request Variation
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 2B: APPROVALS / MEMOS */}
            {activeTab === 'approvals' && (
              <ApprovalsMemosTab
                approvals={approvals}
                shop={shop}
                customer={customer}
                currency={currency}
                onMoveToBag={handleMoveApprovalToBag}
                onApproveToOrder={handleApproveMemoToOrder}
                onRequestReturn={handleRequestMemoReturn}
              />
            )}

            {/* TAB 3: CUSTOM DESIGNS & INQUIRIES */}
            {activeTab === 'custom_designs' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900">Custom Design Requests &amp; Live CAD Pipeline</h2>
                    <p className="text-xs text-neutral-500">
                      Track live Design Master stages, inspect 3D CAD renders, and request design variations.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVariationModal({ open: true, draft: null })}
                      className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>+ Request Variation</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomFormOpen((v) => !v)}
                      className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{customFormOpen ? 'Close Form' : '+ New Custom Design Request'}</span>
                    </button>
                  </div>
                </div>

                {customFormOpen && (
                  <form
                    onSubmit={(e) => handleSubmitCustomDesign(e)}
                    className="bg-white rounded-2xl border border-amber-200 p-5 space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">Request Type</label>
                        <input
                          type="text"
                          value={customForm.subject}
                          onChange={(e) => setCustomForm((p) => ({ ...p, subject: e.target.value }))}
                          className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-neutral-700 mb-1">Phone / WhatsApp *</label>
                        <input
                          type="text"
                          required
                          value={customForm.phone}
                          onChange={(e) => setCustomForm((p) => ({ ...p, phone: e.target.value }))}
                          className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">Design Specifications *</label>
                      <textarea
                        rows={3}
                        required
                        value={customForm.message}
                        onChange={(e) => setCustomForm((p) => ({ ...p, message: e.target.value }))}
                        placeholder="Describe desired metal, stone, size, weight, and budget..."
                        className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block font-medium text-neutral-700">Reference Image (optional)</label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer">
                          <ImagePlus className="w-3.5 h-3.5 text-amber-700" />
                          <span>{customForm.reference_image ? 'Change Image' : 'Upload Image'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                setCustomForm((p) => ({ ...p, reference_image: String(reader.result || '') }));
                              };
                              reader.readAsDataURL(file);
                            }}
                          />
                        </label>
                        {customForm.reference_image && (
                          <div className="inline-flex items-center gap-2">
                            <img
                              src={resolveMediaUrl(customForm.reference_image)}
                              alt="Reference preview"
                              className="h-12 w-12 rounded-lg border border-neutral-200 object-contain bg-neutral-50 p-0.5"
                            />
                            <button
                              type="button"
                              onClick={() => setCustomForm((p) => ({ ...p, reference_image: '' }))}
                              className="px-2 py-1 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px] font-medium cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setCustomFormOpen(false)} className="px-4 py-2 rounded-xl border border-neutral-200 cursor-pointer">
                        Cancel
                      </button>
                      <button type="submit" disabled={submittingCustom} className="px-5 py-2 rounded-xl bg-amber-700 text-white font-medium cursor-pointer disabled:opacity-50">
                        {submittingCustom ? 'Submitting...' : 'Submit Custom Design'}
                      </button>
                    </div>
                  </form>
                )}

                {designRequests.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 px-1">
                      Live Design Master Pipeline ({designRequests.length})
                    </h3>
                    {designRequests.map((dr) => (
                      <LiveDesignPipelineCard
                        key={dr.id}
                        designRequest={dr}
                        onInspectImage={(images, index, title) =>
                          setZoomState({ open: true, images, index, title })
                        }
                        onRequestVariation={(draft) => setVariationModal({ open: true, draft })}
                      />
                    ))}
                  </div>
                )}

                {inquiries.length === 0 && designRequests.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
                    No record — you have not submitted any custom design requests yet.
                  </div>
                ) : inquiries.length > 0 ? (
                  <div className="space-y-3">
                    {inquiries.map((inq) => {
                      const replied = inq.status === 'REPLIED' || Boolean(inq.owner_reply);
                      const linkedDr = inq.design_pipeline;
                      return (
                        <div key={inq.id} className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-neutral-900">{inq.subject || 'Custom Design Request'}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                                  replied
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {replied ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                                <span>{inq.status || (replied ? 'REPLIED' : 'NEW')}</span>
                              </span>
                              {linkedDr && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-mono text-[10px] font-semibold">
                                  {linkedDr.request_no} • {linkedDr.current_stage} ({linkedDr.progress_pct}%)
                                </span>
                              )}
                              {(inq.catalogue_title || inq.source_catalogue_token) && (
                                <span className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 text-[10px] font-medium">
                                  Catalogue: {inq.catalogue_title || inq.source_catalogue_token}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-neutral-400">
                              {new Date(inq.created_at).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <p className="text-neutral-700 leading-relaxed">{inq.message}</p>
                          {inq.reference_image && (
                            <button
                              type="button"
                              onClick={() =>
                                setZoomState({
                                  open: true,
                                  images: [inq.reference_image],
                                  index: 0,
                                  title: inq.subject || 'Submitted Reference Image',
                                })
                              }
                              className="group relative w-24 h-24 rounded-xl border border-neutral-200 bg-white p-1.5 overflow-hidden cursor-pointer block"
                            >
                              <img
                                src={resolveMediaUrl(inq.reference_image)}
                                alt="Reference design"
                                className="w-full h-full object-contain"
                              />
                              <span className="absolute bottom-1 right-1 p-1 rounded bg-white/90 text-amber-800 shadow-2xs">
                                <ZoomIn className="w-3 h-3" />
                              </span>
                            </button>
                          )}
                          {inq.owner_reply && (
                            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-neutral-800">
                              <span className="font-semibold text-amber-900">Boutique Reply: </span>
                              {inq.owner_reply}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )}

            {/* TAB 4: SHARED CATALOGUES (ACTIVE, NON-EXPIRED ONLY) */}
            {activeTab === 'shared_catalogues' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-700" />
                      <span>Shared Catalogues</span>
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Active, non-expired private catalogue selections curated exclusively for your account.
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                    {privateCatalogues.length} Active Selection(s)
                  </span>
                </div>

                {privateCatalogues.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
                    No record — no active shared catalogues are currently assigned to your account.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                    {privateCatalogues.map((cat) => (
                      <div
                        key={cat.id}
                        className="bg-white rounded-2xl border border-neutral-200 hover:border-amber-300 transition-colors p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Private Client Selection
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-medium">
                              {getCatalogueModeBadgeLabel(cat.visibility_mode)}
                            </span>
                          </div>
                          <h3 className="text-base font-semibold text-neutral-900">{cat.title}</h3>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-600">
                            <span className="font-mono font-semibold text-neutral-900">
                              {cat.item_count} design(s)
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 text-neutral-500">
                              <Clock className="w-3 h-3 text-amber-700" />
                              {cat.expires_at
                                ? `Valid until ${new Date(cat.expires_at).toLocaleString('en-IN')}`
                                : 'Active Selection'}
                            </span>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-neutral-100 flex items-center justify-end">
                          <Link
                            to={cat.public_path || `/shop/${slug}/catalogue/${cat.token}`}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                          >
                            <span>Open Catalogue</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: EXCLUSIVE / ASSIGNED DESIGNS */}
            {activeTab === 'exclusive' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5">
                  <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-700" />
                    <span>Exclusive &amp; Assigned Private Designs</span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Bespoke SKUs and private pieces mapped specifically for your account by the boutique.
                  </p>
                </div>

                {exclusiveDesigns.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
                    No private or client-assigned designs have been mapped to your account yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {exclusiveDesigns.map((d) => {
                      const imgs = Array.isArray(d.images) ? d.images.filter(Boolean) : [];
                      const imgIdx = activeImgByDesign[d.id] || 0;
                      const currentImg = imgs[imgIdx] || imgs[0] || '';
                      return (
                        <div key={d.id} className="bg-white rounded-2xl border border-neutral-200 overflow-hidden flex flex-col">
                          <div
                            onClick={() =>
                              imgs.length > 0 &&
                              setZoomState({
                                open: true,
                                images: imgs,
                                index: imgIdx,
                                title: d.item_name || d.sku,
                              })
                            }
                            className={`relative h-56 w-full bg-white p-4 border-b border-neutral-100 flex items-center justify-center ${
                              imgs.length > 0 ? 'cursor-zoom-in' : ''
                            }`}
                          >
                            <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Private Exclusive
                            </span>
                            <span
                              className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                d.in_stock ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-neutral-100 text-neutral-600'
                              }`}
                            >
                              {d.in_stock ? 'Ready in Vault' : 'Bespoke Order'}
                            </span>
                            {currentImg ? (
                              <img
                                src={resolveMediaUrl(currentImg)}
                                alt={d.item_name || d.sku}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Layers className="w-8 h-8 text-neutral-300" />
                            )}
                          </div>
                          {imgs.length > 1 && (
                            <div className="px-4 py-2 bg-neutral-50 border-b border-neutral-100 flex gap-1.5 overflow-x-auto">
                              {imgs.map((src, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => setActiveImgByDesign((p) => ({ ...p, [d.id]: i }))}
                                  className={`w-10 h-10 rounded-lg border p-0.5 bg-white shrink-0 cursor-pointer ${
                                    imgIdx === i ? 'border-amber-700' : 'border-neutral-200'
                                  }`}
                                >
                                  <img src={resolveMediaUrl(src)} alt={`View ${i + 1}`} className="w-full h-full object-contain" />
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                            <div>
                              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-amber-800">
                                <span>{d.sku}</span>
                                {d.design_no && <span className="text-neutral-400">{d.design_no}</span>}
                              </div>
                              <h3 className="text-sm font-semibold text-neutral-900 mt-1">{d.item_name || d.sku}</h3>
                              <p className="text-[11px] text-neutral-500 mt-0.5">
                                {[d.metal, d.fineness, d.category].filter(Boolean).join(' • ')}
                              </p>
                              <p className="text-[11px] text-neutral-400 font-mono mt-1">
                                Gr {Number(d.gross_wt || 0).toFixed(2)}g / Net {Number(d.net_wt || 0).toFixed(2)}g
                              </p>
                            </div>
                            <div className="pt-2.5 border-t border-neutral-100 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-sm text-neutral-900">
                                  {Number(d.selling_price || 0) > 0
                                    ? `${currency}${Number(d.selling_price).toLocaleString('en-IN')}`
                                    : 'Price on Request'}
                                </span>
                                {d.in_stock && d.linked_item_id && (
                                  <button
                                    type="button"
                                    disabled={reorderingId === `ex-${d.id}`}
                                    onClick={() => handleAddExclusiveToBag(d)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    <ShoppingBag className="w-3 h-3" />
                                    <span>{reorderingId === `ex-${d.id}` ? 'Adding...' : 'Move to Bag'}</span>
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVariationModal({
                                      open: true,
                                      draft: {
                                        base_sku_id: d.id,
                                        base_sku: d.sku,
                                        title: `Variation on ${d.sku}`,
                                        metal: d.metal || 'Gold',
                                        fineness: d.fineness || '22K (916)',
                                        color: d.color || 'Yellow',
                                        size: d.size || '',
                                        reference_images: imgs,
                                      },
                                    })
                                  }
                                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-medium cursor-pointer"
                                >
                                  Request Variation
                                </button>
                                <button
                                  type="button"
                                  disabled={submittingCustom}
                                  onClick={() =>
                                    handleSubmitCustomDesign(null, {
                                      subject: `Exclusive Design Inquiry: ${d.sku}`,
                                      phone: customer.phone || '',
                                      message: `I would like to proceed / discuss my exclusive piece ${d.item_name} (${d.sku}).`,
                                      reference_image: imgs[0] || '',
                                    })
                                  }
                                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer"
                                >
                                  Send Concierge Inquiry
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <RenderZoomModal
        state={zoomState}
        onClose={() => setZoomState({ open: false, images: [], index: 0, title: '' })}
      />
      <RequestVariationModal
        isOpen={variationModal.open}
        initialDraft={variationModal.draft}
        onClose={() => setVariationModal({ open: false, draft: null })}
        onSubmit={handleRequestVariation}
      />

      <footer className="border-t border-neutral-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
          <span>Powered by NRXTOO Suite</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy-policy" className="hover:text-amber-700 transition-colors">
              Privacy Policy
            </Link>
            <span>•</span>
            <Link to="/terms-of-service" className="hover:text-amber-700 transition-colors">
              Terms of Service
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
