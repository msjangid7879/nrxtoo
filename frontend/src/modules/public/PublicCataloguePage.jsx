import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Facebook,
  Gem,
  Globe,
  Instagram,
  Layers,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  X,
  Youtube,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { launchRazorpayCheckout } from '../../utils/razorpayCheckout.js';
import {
  buildCatalogueCartEntry,
  buildCatalogueDirectOrderPayload,
  buildCatalogueQuotePayload,
  canOrderCatalogueItem,
  getCatalogueModeBadgeLabel,
} from '../../utils/catalogueStorefrontHelpers.js';

const API_BASE = (import.meta.env?.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

export const PublicCataloguePage = () => {
  const { token, slug: urlSlug } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [accessForbidden, setAccessForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shop, setShop] = useState(null);
  const [catalogue, setCatalogue] = useState(null);

  // Storefront search & filtering
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [metalFilter, setMetalFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('featured');

  // Product lightbox zoom state
  const [selectedItem, setSelectedItem] = useState(null);
  const [activeViewIdx, setActiveViewIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Client Portal auth + queued action resume state
  const [customer, setCustomer] = useState(null);
  const [customerToken, setCustomerToken] = useState('');
  const [cart, setCart] = useState([]);
  const [customerInquiries, setCustomerInquiries] = useState([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({
    full_name: '',
    identifier: '',
    email: '',
    phone: '',
    password: '',
  });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [queuedNote, setQueuedNote] = useState('');

  // Drawer / Quote modal / checkout feedback
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [actionBanner, setActionBanner] = useState(null);

  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteItem, setQuoteItem] = useState(null);
  const [quoteMessage, setQuoteMessage] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);

  const activeSlug = shop?.slug || urlSlug || '';

  const showActionBanner = (title, description = '', linkPath = '', linkLabel = '') => {
    setActionBanner({ title, description, linkPath, linkLabel });
  };

  const fetchSharedCatalogue = async (authTokOverride = '', slugOverride = urlSlug, allowSilentRetry = true) => {
    setLoading(true);
    setExpired(false);
    setRequiresAuth(false);
    setAccessForbidden(false);
    setErrorMsg('');

    const cleanSlug = slugOverride || '';
    const storedTok = authTokOverride || (cleanSlug ? localStorage.getItem(`sf_token_${cleanSlug}`) || '' : '');
    const headers = {};
    if (storedTok) {
      headers.Authorization = `Bearer ${storedTok}`;
    }

    const qs = cleanSlug ? `?slug=${encodeURIComponent(cleanSlug)}` : '';
    const endpoint = `${API_BASE}/catalogues/shared/${encodeURIComponent(token || '')}${qs}`;

    try {
      const res = await fetch(endpoint, { headers });
      const data = await res.json().catch(() => ({}));
      if (data.shop) setShop(data.shop);

      if (res.status === 410 || data.expired) {
        setExpired(true);
        setCatalogue(null);
        setErrorMsg(data.message || 'This catalogue link has expired');
        return;
      }

      if (res.status === 401 || data.requires_auth) {
        const resolvedSlug = data.shop?.slug || cleanSlug;
        if (allowSilentRetry && resolvedSlug) {
          const existingSaved = localStorage.getItem(`sf_token_${resolvedSlug}`) || '';
          if (existingSaved && existingSaved !== storedTok) {
            return await fetchSharedCatalogue(existingSaved, resolvedSlug, false);
          }
        }
        if (resolvedSlug && storedTok) {
          localStorage.removeItem(`sf_token_${resolvedSlug}`);
          setCustomerToken('');
          setCustomer(null);
        }
        setRequiresAuth(true);
        setCatalogue(null);
        setPendingAction({ type: 'UNLOCK_PRIVATE_CATALOGUE' });
        setAuthModalOpen(true);
        setErrorMsg(data.message || 'Please sign in with your Client Portal account to view this private catalogue.');
        return;
      }

      if (res.status === 403 || data.forbidden) {
        setAccessForbidden(true);
        setCatalogue(null);
        setErrorMsg(data.message || 'Access denied. This private catalogue is assigned to another client account.');
        return;
      }

      if (res.status >= 500) {
        setErrorMsg(data.message || 'Database error loading shared catalogue. Please try again.');
        return;
      }

      if (res.status === 404 || !res.ok || !data.success) {
        setErrorMsg(data.message || 'Catalogue link not found.');
        return;
      }

      setShop(data.shop || {});
      setCatalogue(data.catalogue || { items: [] });
    } catch {
      setErrorMsg('Unable to load shared catalogue right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSharedCatalogue('', urlSlug, true);
  }, [token, urlSlug]);

  // Hydrate authenticated Client Portal session once tenant shop slug is resolved
  const loadCustomerSession = async (slugToUse, tok) => {
    if (!slugToUse || !tok) return;
    try {
      const r = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slugToUse)}/customers/me`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.success && data.customer) {
        setCustomer(data.customer);
        setCustomerToken(tok);
        setCart(Array.isArray(data.cart) ? data.cart : []);
        setCustomerInquiries(Array.isArray(data.inquiries) ? data.inquiries : []);
      } else {
        localStorage.removeItem(`sf_token_${slugToUse}`);
        setCustomerToken('');
        setCustomer(null);
      }
    } catch {
      // ignore offline blip
    }
  };

  useEffect(() => {
    if (!activeSlug) return;
    const savedToken = localStorage.getItem(`sf_token_${activeSlug}`) || '';
    if (savedToken) {
      setCustomerToken(savedToken);
      loadCustomerSession(activeSlug, savedToken);
    }
  }, [activeSlug]);

  const rawItems = useMemo(
    () => (Array.isArray(catalogue?.items) ? catalogue.items : []),
    [catalogue]
  );

  const filterOptions = useMemo(() => {
    const categories = new Set();
    const metals = new Set();
    rawItems.forEach((it) => {
      if (it.category) categories.add(it.category);
      if (it.metal) metals.add(it.metal);
    });
    return {
      categories: Array.from(categories),
      metals: Array.from(metals),
    };
  }, [rawItems]);

  const visibilityMode = String(catalogue?.visibility_mode || 'FULL').toUpperCase();
  const showSpecs = visibilityMode !== 'IMAGES_ONLY';
  const showPricing = visibilityMode === 'FULL';

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rawItems.filter((it) => {
      if (categoryFilter !== 'ALL' && (it.category || 'Jewellery') !== categoryFilter) return false;
      if (metalFilter !== 'ALL' && (it.metal || '') !== metalFilter) return false;
      if (!q) return true;
      return `${it.sku || ''} ${it.item_name || ''} ${it.design_no || ''} ${it.collection || ''} ${it.metal || ''} ${it.fineness || ''}`
        .toLowerCase()
        .includes(q);
    });
    if (showPricing && sortBy === 'price_asc') {
      return [...list].sort((a, b) => Number(a.selling_price || 0) - Number(b.selling_price || 0));
    }
    if (showPricing && sortBy === 'price_desc') {
      return [...list].sort((a, b) => Number(b.selling_price || 0) - Number(a.selling_price || 0));
    }
    return list;
  }, [rawItems, search, categoryFilter, metalFilter, sortBy, showPricing]);

  // Execute authenticated cart/order/inquiry actions
  const executeAddToBag = async (item, tok = customerToken) => {
    if (!activeSlug || !tok || !item) return;
    setBusyAction(`bag-${item.id}`);
    try {
      const entry = buildCatalogueCartEntry(item, catalogue, 1);
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/cart`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify({
          mode: 'merge',
          catalogue_id: catalogue?.id || null,
          source_catalogue_token: catalogue?.token || token || null,
          items: [entry],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to add piece to bag.');
      }
      setCart(Array.isArray(data.cart) ? data.cart : []);
      setSelectedItem(null);
      setCartDrawerOpen(true);
      showActionBanner(
        `Added ${item.item_name || item.sku} to your bag`,
        `Attributed to Private Selection "${catalogue?.title}".`,
        `/shop/${activeSlug}/account?tab=cart`,
        'Open Client Bag'
      );
    } catch (err) {
      showActionBanner('Bag update could not be completed', err.message || 'Please try again.');
    } finally {
      setBusyAction('');
    }
  };

  const executeOrderNow = async (item, notes = '', tok = customerToken) => {
    if (!activeSlug || !tok || !item) return;
    setBusyAction(`ord-${item.id}`);
    try {
      const payload = buildCatalogueDirectOrderPayload({
        item,
        catalogue,
        notes,
        quantity: 1,
      });
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to submit order request.');
      }
      setSelectedItem(null);
      await loadCustomerSession(activeSlug, tok);
      showActionBanner(
        `Order #ORD-${data.order?.id || ''} Confirmed`,
        `Your order for ${item.item_name || item.sku} (${item.sku}) has been synced with the boutique.`,
        `/shop/${activeSlug}/account?tab=orders`,
        'View Order & History'
      );
    } catch (err) {
      showActionBanner('Order could not be placed', err.message || 'Please try again.');
    } finally {
      setBusyAction('');
    }
  };

  const executeSubmitQuote = async (item, customMsg = '', tok = customerToken, custObj = customer) => {
    if (!activeSlug || !item) return;
    setSubmittingQuote(true);
    try {
      const payload = buildCatalogueQuotePayload({
        item,
        catalogue,
        customer: custObj,
        message: customMsg,
      });
      const headers = { 'Content-Type': 'application/json' };
      if (tok) headers.Authorization = `Bearer ${tok}`;

      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/inquiries`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Unable to submit quote inquiry.');
      }
      setQuoteModalOpen(false);
      setQuoteItem(null);
      setQuoteMessage('');
      setSelectedItem(null);
      if (tok) await loadCustomerSession(activeSlug, tok);
      showActionBanner(
        `Quote / Inquiry #${data.inquiry?.id || ''} Sent`,
        `Concierge inquiry for ${item.item_name || item.sku} has been linked to "${catalogue?.title}".`,
        `/shop/${activeSlug}/account?tab=custom_designs`,
        'Track Inquiry'
      );
    } catch (err) {
      showActionBanner('Quote inquiry failed', err.message || 'Please try again.');
    } finally {
      setSubmittingQuote(false);
    }
  };

  // Entry-point handlers that require Client Portal authentication before executing
  const handleAddToBag = (item, e = null) => {
    if (e) e.stopPropagation();
    if (!customer || !customerToken) {
      setPendingAction({ type: 'ADD_TO_BAG', item });
      setQueuedNote('');
      setAuthError('');
      setAuthModalOpen(true);
      return;
    }
    executeAddToBag(item, customerToken);
  };

  const handleOrderNow = (item, e = null) => {
    if (e) e.stopPropagation();
    if (!customer || !customerToken) {
      setPendingAction({ type: 'ORDER_NOW', item });
      setQueuedNote('');
      setAuthError('');
      setAuthModalOpen(true);
      return;
    }
    executeOrderNow(item, '', customerToken);
  };

  const handleRequestQuote = (item, e = null) => {
    if (e) e.stopPropagation();
    if (!customer || !customerToken) {
      setPendingAction({ type: 'REQUEST_QUOTE', item });
      setQueuedNote('');
      setAuthError('');
      setAuthModalOpen(true);
      return;
    }
    setQuoteItem(item);
    setQuoteMessage(
      `Requesting quote & customization details for ${item.item_name || item.sku} (${item.sku}).`
    );
    setQuoteModalOpen(true);
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    if (!activeSlug) return;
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
              identifier: authForm.identifier || authForm.email,
              email: authForm.identifier || authForm.email,
              password: authForm.password,
            };

      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.token) {
        throw new Error(data.message || 'Sign in failed');
      }

      localStorage.setItem(`sf_token_${activeSlug}`, data.token);
      setCustomerToken(data.token);
      setCustomer(data.customer);
      setCart(Array.isArray(data.cart) ? data.cart : []);
      setAuthModalOpen(false);

      const queued = pendingAction;
      const noteText = queuedNote;
      setPendingAction(null);
      setQueuedNote('');
      setAuthForm({ full_name: '', identifier: '', email: '', phone: '', password: '' });

      if (queued?.type === 'UNLOCK_PRIVATE_CATALOGUE' || requiresAuth || !catalogue) {
        await fetchSharedCatalogue(data.token, activeSlug, false);
        await loadCustomerSession(activeSlug, data.token);
      } else if (queued?.type === 'ADD_TO_BAG' && queued.item) {
        await executeAddToBag(queued.item, data.token);
      } else if (queued?.type === 'ORDER_NOW' && queued.item) {
        await executeOrderNow(queued.item, noteText, data.token);
      } else if (queued?.type === 'REQUEST_QUOTE' && queued.item) {
        await executeSubmitQuote(queued.item, noteText, data.token, data.customer);
      } else {
        await loadCustomerSession(activeSlug, data.token);
      }
    } catch (err) {
      setAuthError(err.message || 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    if (activeSlug) localStorage.removeItem(`sf_token_${activeSlug}`);
    setCustomerToken('');
    setCustomer(null);
    setCart([]);
    setCustomerInquiries([]);
  };

  // Cart drawer controls synced with backend
  const syncDrawerCart = async (nextCart) => {
    setCart(nextCart);
    if (!customerToken || !activeSlug) return;
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/cart`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({
          mode: 'replace',
          items: nextCart.map((c) => ({
            item_id: c.item_id,
            sku_bom_id: c.sku_bom_id || null,
            sku: c.sku || '',
            quantity: c.quantity,
            selected_variant: c.selected_variant || '',
            catalogue_id: c.catalogue_id || catalogue?.id || null,
            source_catalogue_token: c.source_catalogue_token || catalogue?.token || null,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success && Array.isArray(data.cart)) {
        setCart(data.cart);
      }
    } catch {
      // ignore
    }
  };

  const updateDrawerCartQty = (itemId, delta) => {
    const next = cart
      .map((c) => (String(c.item_id) === String(itemId) ? { ...c, quantity: Number(c.quantity || 1) + delta } : c))
      .filter((c) => c.quantity > 0);
    syncDrawerCart(next);
  };

  const removeDrawerCartItem = (itemId) => {
    const next = cart.filter((c) => String(c.item_id) !== String(itemId));
    syncDrawerCart(next);
  };

  const handleBagCheckout = async () => {
    if (!customerToken || !activeSlug || cart.length === 0) return;
    setBusyAction('bag-checkout');
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({
          notes: checkoutNotes,
          catalogue_id: catalogue?.id || null,
          source_catalogue_token: catalogue?.token || token || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Checkout failed.');
      }
      setCheckoutNotes('');
      setCart([]);
      setCartDrawerOpen(false);
      await loadCustomerSession(activeSlug, customerToken);
      showActionBanner(
        `Order #ORD-${data.order?.id || ''} Submitted`,
        'Your bag order has been logged for confirmation.',
        `/shop/${activeSlug}/account?tab=orders`,
        'View Order in Account'
      );
    } catch (err) {
      showActionBanner('Checkout error', err.message || 'Unable to place order.');
    } finally {
      setBusyAction('');
    }
  };

  const handleBagRazorpayCheckout = async () => {
    if (!customerToken || !activeSlug || cart.length === 0) return;
    setBusyAction('bag-razorpay');
    try {
      const orderRes = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/create-razorpay-order`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${customerToken}`,
          },
          body: JSON.stringify({
            notes: checkoutNotes,
            catalogue_id: catalogue?.id || null,
            source_catalogue_token: catalogue?.token || token || null,
          }),
        }
      );
      const orderData = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok || !orderData.success) {
        throw new Error(orderData.message || 'Unable to initiate Razorpay payment');
      }

      const rzpResponse = await launchRazorpayCheckout({
        keyId: orderData.key_id,
        orderId: orderData.razorpay_order_id,
        amountPaise: orderData.amount_paise,
        currency: orderData.currency || 'INR',
        name: shop?.name || 'Boutique Checkout',
        description: `${catalogue?.title || 'Private Selection'} (${cart.length} item${cart.length > 1 ? 's' : ''})`,
        prefill: orderData.customer || {
          name: customer?.full_name || '',
          email: customer?.email || '',
          contact: customer?.phone || '',
        },
        notes: { shop_slug: activeSlug, source_catalogue_token: catalogue?.token || '' },
      });

      const verifyRes = await fetch(
        `${API_BASE}/public/shop/${encodeURIComponent(activeSlug)}/customers/verify-razorpay-payment`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${customerToken}`,
          },
          body: JSON.stringify({ ...rzpResponse, notes: checkoutNotes }),
        }
      );
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.message || 'Payment verification failed');
      }
      setCheckoutNotes('');
      setCart([]);
      setCartDrawerOpen(false);
      await loadCustomerSession(activeSlug, customerToken);
      showActionBanner(
        `Payment Verified! Order #ORD-${verifyData.order?.id || ''}`,
        verifyData.invoice_no ? `Invoice ${verifyData.invoice_no} generated.` : 'Confirmed and recorded.',
        `/shop/${activeSlug}/account?tab=orders`,
        'View Invoice & Order'
      );
    } catch (err) {
      if (err?.message !== 'Payment cancelled by user.') {
        showActionBanner('Online payment failed', err.message || 'Please try again.');
      }
    } finally {
      setBusyAction('');
    }
  };

  const backToShopPath = activeSlug ? `/shop/${activeSlug}` : '/';
  const currency = shop?.currency_symbol || '₹';
  const totalCartCount = cart.reduce((s, c) => s + Number(c.quantity || 1), 0);
  const bagSubtotal = cart.reduce((s, c) => s + Number(c.selling_price || 0) * Number(c.quantity || 1), 0);
  const repliedCount = customerInquiries.filter((inq) => inq.status === 'REPLIED' || inq.owner_reply).length;

  const sc = shop?.storefront_config || {};
  const socialLinks = sc.social_links || {};
  const socialEntries = [
    { key: 'instagram', label: 'Instagram', icon: Instagram, href: socialLinks.instagram },
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      icon: MessageCircle,
      href: socialLinks.whatsapp
        ? socialLinks.whatsapp.startsWith('http')
          ? socialLinks.whatsapp
          : `https://wa.me/${socialLinks.whatsapp.replace(/[^0-9]/g, '')}`
        : '',
    },
    { key: 'facebook', label: 'Facebook', icon: Facebook, href: socialLinks.facebook },
    { key: 'youtube', label: 'YouTube', icon: Youtube, href: socialLinks.youtube },
    { key: 'pinterest', label: 'Pinterest', icon: Share2, href: socialLinks.pinterest },
    { key: 'website', label: 'Website', icon: Globe, href: socialLinks.website },
  ].filter((s) => Boolean(s.href && String(s.href).trim()));

  const renderAuthModal = () =>
    authModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
        <div className="bg-white border border-neutral-200 rounded-2xl max-w-sm w-full overflow-hidden shadow-2xl">
          <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-neutral-900">
              {authMode === 'login' ? 'Client Portal Sign In' : 'Create Client Account'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setAuthModalOpen(false);
                setPendingAction(null);
              }}
              className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="p-5 space-y-3 text-xs">
            {(pendingAction?.item || pendingAction?.type === 'UNLOCK_PRIVATE_CATALOGUE') && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                <div className="font-semibold">
                  {pendingAction.type === 'UNLOCK_PRIVATE_CATALOGUE' && 'Private Client Catalogue — Sign In Required'}
                  {pendingAction.type === 'ADD_TO_BAG' && `Sign in to add ${pendingAction.item.sku} to your Bag`}
                  {pendingAction.type === 'ORDER_NOW' && `Sign in to place your Order for ${pendingAction.item.sku}`}
                  {pendingAction.type === 'REQUEST_QUOTE' && `Sign in to send Quote Inquiry for ${pendingAction.item.sku}`}
                </div>
                <p className="text-[11px] text-amber-800/80">
                  {pendingAction.type === 'UNLOCK_PRIVATE_CATALOGUE'
                    ? 'Sign in with the Client Portal credentials assigned to this private catalogue to unlock viewing.'
                    : 'Your selected action will complete automatically right after sign-in.'}
                </p>
              </div>
            )}

            {authError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                {authError}
              </div>
            )}

            {authMode === 'register' && (
              <>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={authForm.full_name}
                    onChange={(e) => setAuthForm((p) => ({ ...p, full_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone / WhatsApp</label>
                  <input
                    type="text"
                    value={authForm.phone}
                    onChange={(e) => setAuthForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                {authMode === 'login' ? 'User ID or Email *' : 'Email *'}
              </label>
              <input
                type={authMode === 'login' ? 'text' : 'email'}
                required
                value={authMode === 'login' ? authForm.identifier : authForm.email}
                onChange={(e) =>
                  setAuthForm((p) =>
                    authMode === 'login'
                      ? { ...p, identifier: e.target.value }
                      : { ...p, email: e.target.value }
                  )
                }
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Password *</label>
              <input
                type="password"
                required
                value={authForm.password}
                onChange={(e) => setAuthForm((p) => ({ ...p, password: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
              />
            </div>

            {(pendingAction?.type === 'ORDER_NOW' || pendingAction?.type === 'REQUEST_QUOTE') && (
              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  {pendingAction.type === 'ORDER_NOW'
                    ? 'Optional Sizing / Delivery Note'
                    : 'Optional Quote / Customisation Note'}
                </label>
                <textarea
                  rows={2}
                  value={queuedNote}
                  onChange={(e) => setQueuedNote(e.target.value)}
                  placeholder="Ring size, target weight, or timeline..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {authLoading
                ? 'Signing in...'
                : pendingAction
                ? `${authMode === 'login' ? 'Sign In' : 'Create Account'} & Continue`
                : authMode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'login' ? 'register' : 'login');
                  setAuthError('');
                }}
                className="text-amber-700 hover:underline cursor-pointer"
              >
                {authMode === 'login' ? 'New here? Create a Client account' : 'Already have an account? Sign in'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2 text-xs text-neutral-500">
          <div className="w-8 h-8 rounded-full border-2 border-amber-700 border-t-transparent animate-spin mx-auto" />
          <p>Loading private catalogue...</p>
        </div>
      </div>
    );
  }

  if (requiresAuth) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col">
        <header className="bg-white border-b border-neutral-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <Link to={backToShopPath} className="flex items-center gap-3 min-w-0">
              {shop?.logo_url ? (
                <img src={resolveMediaUrl(shop.logo_url)} alt={shop.name} className="w-9 h-9 rounded-lg object-contain border border-neutral-200 p-0.5" />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center font-semibold text-sm">
                  {shop?.name?.charAt(0)?.toUpperCase() || 'B'}
                </div>
              )}
              <span className="text-base font-semibold text-neutral-900 truncate">{shop?.name || 'Boutique'}</span>
            </Link>
            <Link to={backToShopPath} className="text-xs font-medium text-amber-700 hover:underline inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Shop
            </Link>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-neutral-200 p-8 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200 text-purple-800 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-neutral-900">Private Client Catalogue</h1>
            <p className="text-xs text-neutral-500 leading-relaxed">
              {errorMsg || 'This private curated selection requires signing in with the assigned Client Portal account.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingAction({ type: 'UNLOCK_PRIVATE_CATALOGUE' });
                  setAuthError('');
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                <span>Client Portal Login</span>
              </button>
              <Link
                to={backToShopPath}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-50 text-xs font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{activeSlug ? `Back to ${shop?.name || 'Shop'}` : 'Back to Home'}</span>
              </Link>
            </div>
          </div>
        </div>
        {renderAuthModal()}
      </div>
    );
  }

  if (accessForbidden) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col">
        <header className="bg-white border-b border-neutral-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <Link to={backToShopPath} className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center font-semibold text-sm">
                {shop?.name?.charAt(0)?.toUpperCase() || 'B'}
              </div>
              <span className="text-base font-semibold text-neutral-900 truncate">{shop?.name || 'Boutique'}</span>
            </Link>
            <Link to={backToShopPath} className="text-xs font-medium text-amber-700 hover:underline inline-flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Shop
            </Link>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-neutral-900">Access Restricted (403 Forbidden)</h1>
            <p className="text-xs text-neutral-600 leading-relaxed">
              {errorMsg || 'This private catalogue is assigned to a different Client Portal account.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  handleLogout();
                  setPendingAction({ type: 'UNLOCK_PRIVATE_CATALOGUE' });
                  setAuthError('');
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                <span>Switch Client Account</span>
              </button>
              <Link
                to={backToShopPath}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-50 text-xs font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{activeSlug ? `Back to ${shop?.name || 'Shop'}` : 'Back to Home'}</span>
              </Link>
            </div>
          </div>
        </div>
        {renderAuthModal()}
      </div>
    );
  }

  if (expired || errorMsg || !catalogue) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-neutral-200 p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
            {expired ? <Clock className="w-6 h-6" /> : <Gem className="w-6 h-6" />}
          </div>
          <h1 className="text-lg font-semibold text-neutral-900">
            {expired ? 'Catalogue Expired' : 'Catalogue Unavailable'}
          </h1>
          <p className="text-xs text-neutral-500 leading-relaxed">
            {expired
              ? errorMsg || 'This catalogue link has expired. Please request a fresh link or explore the boutique storefront.'
              : errorMsg || 'This catalogue link could not be found.'}
          </p>
          <div className="pt-2">
            <Link
              to={backToShopPath}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{activeSlug ? `Back to ${shop?.name || 'Shop'}` : 'Back to Home'}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      {/* Online Shop Storefront Header Shell */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand Mark */}
          <div className="flex items-center gap-3 min-w-0">
            <Link to={backToShopPath} className="flex items-center gap-3 min-w-0 text-left">
              {shop?.logo_url ? (
                <img
                  src={resolveMediaUrl(shop.logo_url)}
                  alt={shop.name}
                  className="w-9 h-9 rounded-lg object-contain bg-white border border-neutral-200 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center font-semibold text-sm shrink-0">
                  {shop?.name?.charAt(0)?.toUpperCase() || 'B'}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-base font-semibold tracking-tight text-neutral-900 leading-tight truncate">
                  {shop?.name}
                </h1>
                {shop?.tagline && (
                  <p className="text-[11px] text-neutral-500 leading-tight hidden sm:block truncate">
                    {shop.tagline}
                  </p>
                )}
              </div>
            </Link>

            <Link
              to={backToShopPath}
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-[11px] font-medium text-neutral-700 shrink-0"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Storefront</span>
            </Link>
          </div>

          {/* Storefront Search + Client Portal Login + Bag Counter */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative hidden sm:block">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, design, metal..."
                className="pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg w-44 md:w-56 focus:outline-none focus:border-amber-700"
              />
            </div>

            {showPricing && (
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort products"
                className="hidden md:block px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-700 cursor-pointer"
              >
                <option value="featured">Sort: Curated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            )}

            {customer ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate(`/shop/${activeSlug}/account`)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-800 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-amber-700" />
                  <span className="hidden sm:inline">My Account ({customer.full_name?.split(' ')[0]})</span>
                  <span className="sm:hidden">Account</span>
                  {repliedCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-600 text-white rounded-full leading-none">
                      {repliedCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-500 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPendingAction(null);
                  setAuthError('');
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                <span>Client Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label="Open Bag"
              className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bag</span>
              {totalCartCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-700 text-white rounded-full leading-none">
                  {totalCartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Private Selection Expiry & Filter Strip */}
      <section className="bg-amber-50/75 border-b border-amber-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-amber-300 text-amber-900 font-semibold text-[11px]">
              <Lock className="w-3 h-3 text-amber-700" />
              <span>Private Selection • Valid until {new Date(catalogue.expires_at).toLocaleString('en-IN')}</span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/80 border border-amber-200 text-neutral-700 text-[11px] font-medium">
              {getCatalogueModeBadgeLabel(visibilityMode)}
            </span>
          </div>

          <div className="flex sm:hidden w-full">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, design, metal..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-amber-200 rounded-lg focus:outline-none focus:border-amber-700"
              />
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Feedback Banner after Queued / Direct Checkout or Quote */}
        {actionBanner && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{actionBanner.title}</div>
                {actionBanner.description && <div className="text-emerald-800/80 mt-0.5">{actionBanner.description}</div>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {actionBanner.linkPath && (
                <Link
                  to={actionBanner.linkPath}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-[11px]"
                >
                  {actionBanner.linkLabel || 'Open Account'}
                </Link>
              )}
              <button
                type="button"
                onClick={() => setActionBanner(null)}
                className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Title & Curated Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-amber-700 font-semibold">
              {shop?.name} • Curated Catalogue
            </p>
            <h2 className="text-2xl font-serif font-semibold text-neutral-900 mt-0.5">{catalogue.title}</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Showing {items.length} of {rawItems.length} curated piece(s)
            </p>
          </div>

          {(filterOptions.categories.length > 1 || (showSpecs && filterOptions.metals.length > 1)) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {filterOptions.categories.length > 1 && (
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white text-neutral-700"
                >
                  <option value="ALL">All Categories</option>
                  {filterOptions.categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
              {showSpecs && filterOptions.metals.length > 1 && (
                <select
                  value={metalFilter}
                  onChange={(e) => setMetalFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white text-neutral-700"
                >
                  <option value="ALL">All Metals</option>
                  {filterOptions.metals.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Catalogue Grid */}
        {items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
            No record — no designs match your current search or filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {items.map((item) => {
              const imgs = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
              const firstImg = imgs[0] || '';
              const allowOrderActions = canOrderCatalogueItem(visibilityMode, item);

              return (
                <div
                  key={item.id || item.sku}
                  onClick={() => {
                    setSelectedItem(item);
                    setActiveViewIdx(0);
                    setZoom(1);
                  }}
                  className="bg-white rounded-2xl border border-neutral-200 overflow-hidden hover:shadow-md hover:border-amber-300 transition-all cursor-pointer flex flex-col"
                >
                  <div className="relative h-56 w-full bg-white p-4 border-b border-neutral-100 flex items-center justify-center">
                    {firstImg ? (
                      <img
                        src={resolveMediaUrl(firstImg)}
                        alt={item.item_name || item.sku}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Layers className="w-8 h-8 text-neutral-300" />
                    )}
                    <span
                      className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        item.in_stock
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {item.in_stock ? 'Ready in Vault' : 'Made to Order'}
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-amber-800">
                        <span>{item.sku}</span>
                        {item.design_no && <span className="text-neutral-400">{item.design_no}</span>}
                      </div>
                      <h3 className="text-sm font-semibold text-neutral-900 mt-1 line-clamp-2">
                        {item.item_name || item.sku}
                      </h3>
                      {showSpecs && (
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          {[item.metal, item.fineness, item.category].filter(Boolean).join(' • ')}
                        </p>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-neutral-100 space-y-2.5">
                      {showSpecs && (
                        <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                          <span>
                            Gr {Number(item.gross_wt || 0).toFixed(2)}g
                            {Number(item.net_wt || 0) > 0 ? ` • Net ${Number(item.net_wt).toFixed(2)}g` : ''}
                          </span>
                          {Number(item.total_stone_pcs || 0) > 0 && (
                            <span className="text-amber-800">
                              {item.total_stone_pcs} st / {(Number(item.total_diamond_ct || 0) + Number(item.total_gemstone_ct || 0)).toFixed(2)}ct
                            </span>
                          )}
                        </div>
                      )}

                      {showPricing && (
                        <div className="text-right text-sm font-semibold font-mono text-neutral-900">
                          {Number(item.selling_price || 0) > 0
                            ? `${currency}${Number(item.selling_price).toLocaleString('en-IN')}`
                            : 'Quote on Request'}
                        </div>
                      )}

                      {/* Login-Aware Commerce / Quote Actions */}
                      {allowOrderActions ? (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyAction === `bag-${item.id}`}
                            onClick={(e) => handleAddToBag(item, e)}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-900 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                          >
                            <ShoppingBag className="w-3 h-3 text-amber-700" />
                            <span>{busyAction === `bag-${item.id}` ? 'Adding...' : 'Add to Bag'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction === `ord-${item.id}`}
                            onClick={(e) => handleOrderNow(item, e)}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <PackageCheck className="w-3 h-3" />
                            <span>{busyAction === `ord-${item.id}` ? 'Ordering...' : 'Order Now'}</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => handleRequestQuote(item, e)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                          <span>Request Quote / Inquiry</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Tenant Storefront Footer */}
      {sc.show_footer !== false && (
        <footer className="bg-white border-t border-neutral-200 mt-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row md:items-center justify-between gap-5 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-neutral-900">{shop?.name}</span>
                <span className="text-neutral-300">•</span>
                <Link to={backToShopPath} className="text-amber-700 hover:underline font-medium">
                  Visit Full Storefront
                </Link>
              </div>
              {sc.footer_about && <p className="text-neutral-500 max-w-xl">{sc.footer_about}</p>}
              <div className="flex flex-wrap items-center gap-4 text-neutral-500 pt-1">
                {shop?.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {shop.phone}
                  </span>
                )}
                {shop?.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {shop.address}
                  </span>
                )}
              </div>
            </div>

            {socialEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {socialEntries.map(({ key, label, icon: Icon, href }) => (
                  <a
                    key={key}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-lg hover:border-amber-700 hover:text-amber-700"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-neutral-100 bg-neutral-50/50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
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
          </div>
        </footer>
      )}

      {sc.show_footer === false && (
        <div className="border-t border-neutral-200 bg-white mt-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
            <span>Powered by NRXTOO</span>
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
        </div>
      )}

      {/* Zoomable Lightbox Modal */}
      {selectedItem && (() => {
        const modalCanOrder = canOrderCatalogueItem(visibilityMode, selectedItem);
        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl border border-neutral-200 max-w-3xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
              <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
                <div>
                  <span className="text-xs font-mono font-semibold text-amber-800">{selectedItem.sku}</span>
                  <h3 className="text-base font-semibold text-neutral-900">{selectedItem.item_name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1.5 rounded-full text-neutral-400 hover:text-neutral-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className={`p-6 overflow-y-auto grid grid-cols-1 ${showSpecs || showPricing ? 'md:grid-cols-2' : ''} gap-6 items-start`}>
                <div className="space-y-3">
                  <div className="relative h-80 w-full bg-white border border-neutral-200 rounded-2xl p-6 overflow-hidden flex items-center justify-center">
                    {Array.isArray(selectedItem.images) && selectedItem.images[activeViewIdx] ? (
                      <img
                        src={resolveMediaUrl(selectedItem.images[activeViewIdx])}
                        alt={selectedItem.item_name}
                        style={{ transform: `scale(${zoom})` }}
                        className="w-full h-full object-contain transition-transform duration-200"
                      />
                    ) : (
                      <Layers className="w-12 h-12 text-neutral-300" />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                        className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer"
                        title="Zoom Out"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom(1)}
                        className="px-2 py-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-mono cursor-pointer inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> {zoom}x
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                        className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer"
                        title="Zoom In"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {Array.isArray(selectedItem.images) && selectedItem.images.length > 1 && (
                      <div className="flex gap-1.5">
                        {selectedItem.images.map((src, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setActiveViewIdx(idx);
                              setZoom(1);
                            }}
                            className={`w-10 h-10 rounded-lg border p-1 bg-white cursor-pointer ${
                              activeViewIdx === idx ? 'border-amber-700' : 'border-neutral-200'
                            }`}
                          >
                            <img src={resolveMediaUrl(src)} alt={`View ${idx + 1}`} className="w-full h-full object-contain" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {!showSpecs && !showPricing && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={(e) => handleRequestQuote(selectedItem, e)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                        <span>Request Quote / Inquiry</span>
                      </button>
                    </div>
                  )}
                </div>

                {(showSpecs || showPricing) && (
                  <div className="space-y-4 text-xs">
                    {showSpecs && (
                      <>
                        <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-neutral-50 border border-neutral-200">
                          <div>
                            <span className="text-[10px] text-neutral-400 block">Metal</span>
                            <span className="font-semibold text-neutral-900">{selectedItem.metal || '—'}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block">Purity</span>
                            <span className="font-semibold text-neutral-900">{selectedItem.fineness || '—'}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block">Gross Wt</span>
                            <span className="font-mono font-semibold text-neutral-900">{Number(selectedItem.gross_wt || 0).toFixed(3)} g</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block">Net Wt</span>
                            <span className="font-mono font-semibold text-neutral-900">{Number(selectedItem.net_wt || 0).toFixed(3)} g</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block">Color / Size</span>
                            <span className="text-neutral-800">{[selectedItem.color, selectedItem.size].filter(Boolean).join(' • ') || '—'}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block">Availability</span>
                            <span className="font-semibold text-emerald-700">{selectedItem.in_stock ? 'Ready in Vault' : 'Made to Order'}</span>
                          </div>
                        </div>

                        {Array.isArray(selectedItem.stone_details) && selectedItem.stone_details.length > 0 && (
                          <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-700">
                              <span>Stone / Diamond Details</span>
                              <span className="font-mono text-amber-800">
                                {selectedItem.total_stone_pcs || 0} pcs •{' '}
                                {selectedItem.total_diamond_ct > 0 ? `Dia ${Number(selectedItem.total_diamond_ct).toFixed(2)}ct ` : ''}
                                {selectedItem.total_gemstone_ct > 0 ? `Gem ${Number(selectedItem.total_gemstone_ct).toFixed(2)}ct` : ''}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {selectedItem.stone_details.map((st, idx) => (
                                <div key={idx} className="flex items-center justify-between text-[11px] text-neutral-600 border-t border-neutral-200/60 pt-1">
                                  <span>
                                    {st.stone_type}
                                    {st.shape ? ` • ${st.shape}` : ''}
                                    {st.quality ? ` (${st.quality})` : ''}
                                    {st.color ? ` ${st.color}` : ''}
                                  </span>
                                  <span className="font-mono text-neutral-900">
                                    {st.pcs} pcs • {Number(st.total_ct || 0).toFixed(3)} ct
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {showPricing && (
                      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                        <span className="font-semibold text-amber-900">Retail Price</span>
                        <span className="font-mono text-lg font-bold text-amber-900">
                          {Number(selectedItem.selling_price || 0) > 0
                            ? `${currency}${Number(selectedItem.selling_price).toLocaleString('en-IN')}`
                            : 'Quote on Request'}
                        </span>
                      </div>
                    )}

                    <div className="pt-2">
                      {modalCanOrder ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={busyAction === `bag-${selectedItem.id}`}
                            onClick={(e) => handleAddToBag(selectedItem, e)}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-900 font-medium cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 text-amber-700" />
                            <span>{busyAction === `bag-${selectedItem.id}` ? 'Adding...' : 'Add to Bag'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction === `ord-${selectedItem.id}`}
                            onClick={(e) => handleOrderNow(selectedItem, e)}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>{busyAction === `ord-${selectedItem.id}` ? 'Placing...' : 'Order Now'}</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => handleRequestQuote(selectedItem, e)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                          <span>Request Quote / Inquiry</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Client Portal Login / Registration Modal */}
      {renderAuthModal()}

      {/* Authenticated Quote / Inquiry Modal */}
      {quoteModalOpen && quoteItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Request Quote / Inquiry</h3>
                <p className="text-[11px] font-mono text-amber-800">{quoteItem.sku} • {quoteItem.item_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeSubmitQuote(quoteItem, quoteMessage, customerToken, customer);
              }}
              className="p-5 space-y-3 text-xs"
            >
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center gap-3">
                {Array.isArray(quoteItem.images) && quoteItem.images[0] ? (
                  <img
                    src={resolveMediaUrl(quoteItem.images[0])}
                    alt={quoteItem.item_name}
                    className="w-12 h-12 rounded-lg object-contain bg-white border border-neutral-200 p-0.5 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-white border border-neutral-200 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5 text-amber-700" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-neutral-900 truncate">{quoteItem.item_name}</div>
                  <div className="text-[11px] text-neutral-500">From Private Selection: {catalogue.title}</div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Quote Details / Customisation Request *</label>
                <textarea
                  rows={3}
                  required
                  value={quoteMessage}
                  onChange={(e) => setQuoteMessage(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQuoteModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingQuote}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submittingQuote ? 'Submitting...' : 'Send Quote / Inquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Storefront Shopping Bag Drawer */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="bg-white w-full max-w-sm h-full flex flex-col border-l border-neutral-200">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">Your Bag ({totalCartCount})</h3>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {!customer ? (
                <div className="text-center py-10 space-y-3 text-xs text-neutral-500">
                  <p>Sign in with your Client Portal credentials to manage your bag and checkout.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setCartDrawerOpen(false);
                      setAuthModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-700 text-white font-medium cursor-pointer"
                  >
                    Client Sign In
                  </button>
                </div>
              ) : cart.length === 0 ? (
                <div className="text-center py-12 text-xs text-neutral-500">Your bag is empty.</div>
              ) : (
                cart.map((c) => (
                  <div key={`${c.item_id}-${c.selected_variant || ''}`} className="flex items-center gap-3 border border-neutral-200 rounded-xl p-3">
                    {c.image_url ? (
                      <img src={resolveMediaUrl(c.image_url)} alt={c.name} className="w-12 h-12 rounded-lg object-contain bg-white border border-neutral-100 shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-400 shrink-0">
                        <Gem className="w-5 h-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-neutral-900 truncate">{c.name}</p>
                      <p className="text-[11px] font-mono text-neutral-500">
                        {Number(c.selling_price || 0) > 0
                          ? `${currency}${Number(c.selling_price).toLocaleString('en-IN')}`
                          : 'Quote on Request'}
                      </p>
                      {(c.catalogue_title || c.source_catalogue_token) && (
                        <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-800 text-[10px]">
                          {c.catalogue_title || c.source_catalogue_token}
                        </span>
                      )}
                      <div className="flex items-center gap-2 mt-1.5">
                        <button
                          type="button"
                          onClick={() => updateDrawerCartQty(c.item_id, -1)}
                          className="p-1 rounded border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-medium">{c.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateDrawerCartQty(c.item_id, 1)}
                          className="p-1 rounded border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeDrawerCartItem(c.item_id)}
                      className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {customer && cart.length > 0 && (
              <div className="p-5 border-t border-neutral-200 space-y-3 bg-neutral-50 text-xs">
                <div className="flex items-center justify-between text-sm font-semibold text-neutral-900">
                  <span>Subtotal</span>
                  <span className="font-mono">{currency}{bagSubtotal.toLocaleString('en-IN')}</span>
                </div>
                <textarea
                  rows={2}
                  value={checkoutNotes}
                  onChange={(e) => setCheckoutNotes(e.target.value)}
                  placeholder="Sizing / hallmarking / delivery notes..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                />
                {shop?.online_payment_enabled && bagSubtotal >= 1 && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={handleBagRazorpayCheckout}
                    className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-semibold rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>{busyAction === 'bag-razorpay' ? 'Processing...' : 'Pay Online via Razorpay'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={handleBagCheckout}
                  className={`w-full py-2.5 font-semibold rounded-xl cursor-pointer disabled:opacity-50 ${
                    shop?.online_payment_enabled && bagSubtotal >= 1
                      ? 'border border-amber-700 text-amber-800 bg-amber-50 hover:bg-amber-100'
                      : 'bg-neutral-900 hover:bg-neutral-800 text-white'
                  }`}
                >
                  {busyAction === 'bag-checkout' ? 'Submitting...' : 'Place Order Request'}
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/shop/${activeSlug}/account?tab=cart`)}
                  className="w-full py-2 text-center text-amber-800 hover:underline font-medium cursor-pointer"
                >
                  Manage Bag in Client Account
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
