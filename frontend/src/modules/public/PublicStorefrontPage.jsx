import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import {
  Search,
  Gem,
  Phone,
  MapPin,
  X,
  ChevronDown,
  SlidersHorizontal,
  Instagram,
  Facebook,
  Youtube,
  Globe,
  MessageCircle,
  Share2,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  Star,
  User,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const DEFAULT_CONFIG = {
  nav_mode: 'item_group',
  show_nav_links: true,
  show_hero: true,
  hero_headline: 'Timeless Fine Jewellery & Certified Gemstones',
  hero_subtext: 'Discover handcrafted pieces, hallmarked gold, and ethically sourced stones.',
  hero_cta_text: 'Explore Collection',
  hero_image_url: '',
  show_sidebar_filters: true,
  show_footer: true,
  footer_about: 'Crafted with precision, certified purity, and generations of trust.',
  social_links: {
    instagram: '',
    whatsapp: '',
    facebook: '',
    youtube: '',
    pinterest: '',
    website: '',
  },
};

// Infer an item group (e.g., Rings, Earrings, Necklaces, Bracelets, Stones) from item name/category
const inferItemGroup = (item) => {
  const cat = String(item.category || '').toLowerCase();
  const name = String(item.name || '').toLowerCase();
  if (cat.includes('stone') || item.stone_type) {
    return item.stone_type ? `${item.stone_type}` : 'Gemstones';
  }
  if (name.includes('ring') || name.includes('band')) return 'Rings';
  if (name.includes('earring') || name.includes('stud') || name.includes('jhumka')) return 'Earrings';
  if (name.includes('necklace') || name.includes('pendant') || name.includes('chain') || name.includes('mangalsutra')) return 'Necklaces & Pendants';
  if (name.includes('bracelet') || name.includes('bangle') || name.includes('kada')) return 'Bracelets & Bangles';
  return 'Fine Jewellery';
};

export const PublicStorefrontPage = () => {
  const { slug, itemId } = useParams();
  const navigate = useNavigate();

  const [shop, setShop] = useState(null);
  const [items, setItems] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [shopRating, setShopRating] = useState({ average: 0, count: 0 });
  const [itemRatings, setItemRatings] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [metalFilter, setMetalFilter] = useState('ALL');
  const [stoneFilter, setStoneFilter] = useState('ALL');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState('featured');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Navigation submenu state
  const [openMenu, setOpenMenu] = useState(null);
  const navRef = useRef(null);

  // Item detail & inquiry modals
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquirySubject, setInquirySubject] = useState('');
  const [inquiryForm, setInquiryForm] = useState({ name: '', phone: '', message: '', reference_image: '' });
  const [inquirySubmitted, setInquirySubmitted] = useState(false);
  const [shopReviewModalOpen, setShopReviewModalOpen] = useState(false);
  const [reviewForm, setReviewForm] = useState({ reviewer_name: '', rating: 5, comment: '' });
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');

  // Storefront Customer Account & Persistent Cart
  const [customer, setCustomer] = useState(null);
  const [customerToken, setCustomerToken] = useState(() => localStorage.getItem(`sf_token_${slug}`) || '');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ full_name: '', email: '', phone: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [cart, setCart] = useState([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [customerInquiries, setCustomerInquiries] = useState([]);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const catalogRef = useRef(null);
  const reviewsSectionRef = useRef(null);

  useEffect(() => {
    let active = true;
    const loadStorefront = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}`);
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Storefront not found');
        }
        if (!active) return;

        if (data.redirected_from && data.shop?.slug && data.shop.slug !== slug) {
          navigate(`/shop/${data.shop.slug}`, { replace: true });
        }
        setShop(data.shop);
        setItems(data.items || []);
        setReviews(data.reviews || []);
        setShopRating(data.shop_rating || { average: 0, count: 0 });
        setItemRatings(data.item_ratings || {});
      } catch (err) {
        if (active) setError(err.message || 'Unable to load storefront.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadStorefront();
    return () => {
      active = false;
    };
  }, [slug, navigate]);

  useEffect(() => {
    const token = localStorage.getItem(`sf_token_${slug}`);
    if (!token) return;
    setCustomerToken(token);
    fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.success && data.customer) {
          setCustomer(data.customer);
          setCart(data.cart || []);
          setCustomerInquiries(data.inquiries || []);
        } else {
          localStorage.removeItem(`sf_token_${slug}`);
          setCustomerToken('');
        }
      })
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    if (itemId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setActiveImageIdx(0);
      setZoomLevel(1);
      setPanOffset({ x: 0, y: 0 });
      if (customer?.full_name) {
        setReviewForm((p) => ({ ...p, reviewer_name: p.reviewer_name || customer.full_name }));
      }
    }
  }, [itemId, customer]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const config = useMemo(() => {
    const sc = shop?.storefront_config || {};
    return {
      ...DEFAULT_CONFIG,
      ...sc,
      social_links: {
        ...DEFAULT_CONFIG.social_links,
        ...(sc.social_links || {}),
      },
    };
  }, [shop]);

  // Build dynamic navigation menus based on nav_mode
  const navMenus = useMemo(() => {
    if (config.nav_mode === 'category_item') {
      const catMap = new Map();
      items.forEach((item) => {
        const cat = item.category || 'Jewellery';
        if (!catMap.has(cat)) catMap.set(cat, new Set());
        if (item.name) catMap.get(cat).add(item.name);
      });
      if (catMap.size === 0) {
        return [
          { label: 'Jewellery', type: 'category', subItems: ['Rings', 'Earrings', 'Pendants'] },
          { label: 'Stones', type: 'category', subItems: ['Gemstones'] },
        ];
      }
      return Array.from(catMap.entries()).map(([cat, names]) => ({
        label: cat,
        type: 'category',
        subItems: Array.from(names).slice(0, 8),
      }));
    }

    // Default: item_group mode
    const groupMap = new Map();
    items.forEach((item) => {
      const grp = inferItemGroup(item);
      if (!groupMap.has(grp)) groupMap.set(grp, new Set());
      if (item.name) groupMap.get(grp).add(item.name);
    });
    if (groupMap.size === 0) {
      return [
        { label: 'Rings', type: 'group', subItems: ["Men's Rings", "Women's Rings", 'Couple Bands'] },
        { label: 'Earrings', type: 'group', subItems: ['Studs', 'Drops', 'Hoops'] },
        { label: 'Necklaces & Pendants', type: 'group', subItems: ['Chains', 'Solitaire Pendants'] },
      ];
    }
    return Array.from(groupMap.entries()).slice(0, 6).map(([grp, names]) => ({
      label: grp,
      type: 'group',
      subItems: Array.from(names).slice(0, 8),
    }));
  }, [items, config.nav_mode]);

  // Extract filter options for sidebar
  const filterOptions = useMemo(() => {
    const categories = new Set();
    const groups = new Set();
    const metals = new Set();
    const stones = new Set();
    items.forEach((item) => {
      if (item.category) categories.add(item.category);
      groups.add(inferItemGroup(item));
      if (item.metal_type) metals.add(item.metal_type);
      if (item.purity) metals.add(item.purity);
      if (item.stone_type) stones.add(item.stone_type);
    });
    return {
      categories: Array.from(categories),
      groups: Array.from(groups),
      metals: Array.from(metals),
      stones: Array.from(stones),
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (groupFilter !== 'ALL' && inferItemGroup(item) !== groupFilter) return false;
      if (metalFilter !== 'ALL' && item.metal_type !== metalFilter && item.purity !== metalFilter) return false;
      if (stoneFilter !== 'ALL' && item.stone_type !== stoneFilter) return false;
      if (maxPrice && Number(item.selling_price || 0) > Number(maxPrice)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matches =
          (item.name || '').toLowerCase().includes(q) ||
          (item.sku || '').toLowerCase().includes(q) ||
          (item.metal_type || '').toLowerCase().includes(q) ||
          (item.stone_type || '').toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => Number(a.selling_price || 0) - Number(b.selling_price || 0));
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => Number(b.selling_price || 0) - Number(a.selling_price || 0));
    }
    if (sortBy === 'newest') {
      return [...list].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }
    return list;
  }, [items, categoryFilter, groupFilter, metalFilter, stoneFilter, maxPrice, search, sortBy]);

  const openInquiryModal = (subject = '') => {
    setInquirySubject(subject);
    setInquiryForm({
      name: customer?.full_name || '',
      phone: customer?.phone || '',
      message: subject ? `I would like to enquire about: ${subject}` : '',
      reference_image: '',
    });
    setInquirySubmitted(false);
    setInquiryModalOpen(true);
  };

  const refreshCustomerProfile = async (tokenOverride = customerToken) => {
    if (!tokenOverride) return;
    try {
      const r = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/me`, {
        headers: { Authorization: `Bearer ${tokenOverride}` },
      });
      const data = await r.json();
      if (data.success) {
        setCustomerInquiries(data.inquiries || []);
      }
    } catch {
      // ignore
    }
  };

  const handleInquirySubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/inquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: customer?.id || null,
          customer_name: inquiryForm.name,
          email: customer?.email || '',
          phone: inquiryForm.phone,
          subject: inquirySubject || 'Custom Design Request',
          message: inquiryForm.message,
          reference_image: resolveImageUrl(inquiryForm.reference_image),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Unable to submit request. Please try again.');
        return;
      }
      if (customerToken) {
        refreshCustomerProfile(customerToken);
      }
      setInquirySubmitted(true);
    } catch {
      alert('Network error while submitting your request. Please try again.');
    }
  };

  const syncCartToServer = async (nextCart, tokenOverride = customerToken) => {
    if (!tokenOverride) return;
    try {
      await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/cart`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenOverride}`,
        },
        body: JSON.stringify({
          items: nextCart.map((c) => ({
            item_id: c.item_id,
            quantity: c.quantity,
            selected_variant: c.selected_variant || '',
          })),
        }),
      });
    } catch {
      // silent fallback
    }
  };

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => String(c.item_id) === String(item.id));
      const next = existing
        ? prev.map((c) => (String(c.item_id) === String(item.id) ? { ...c, quantity: c.quantity + 1 } : c))
        : [
            ...prev,
            {
              item_id: item.id,
              name: item.name,
              sku: item.sku,
              selling_price: item.selling_price,
              image_url: item.image_url,
              quantity: 1,
              selected_variant: '',
            },
          ];
      syncCartToServer(next);
      return next;
    });
    setCartDrawerOpen(true);
  };

  const updateCartQty = (itemId, delta) => {
    setCart((prev) => {
      const next = prev
        .map((c) => (String(c.item_id) === String(itemId) ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0);
      syncCartToServer(next);
      return next;
    });
  };

  const removeFromCart = (itemId) => {
    setCart((prev) => {
      const next = prev.filter((c) => String(c.item_id) !== String(itemId));
      syncCartToServer(next);
      return next;
    });
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const endpoint = authMode === 'register' ? 'register' : 'login';
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/customers/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Authentication failed');
      }
      localStorage.setItem(`sf_token_${slug}`, data.token);
      setCustomerToken(data.token);
      setCustomer(data.customer);
      refreshCustomerProfile(data.token);
      if (cart.length > 0 && (!data.cart || data.cart.length === 0)) {
        syncCartToServer(cart, data.token);
      } else {
        setCart(data.cart || []);
      }
      setAuthModalOpen(false);
      setAuthForm({ full_name: '', email: '', phone: '', password: '' });
    } catch (err) {
      setAuthError(err.message || 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCustomerLogout = () => {
    localStorage.removeItem(`sf_token_${slug}`);
    setCustomerToken('');
    setCustomer(null);
    setCart([]);
    setCustomerInquiries([]);
    setAccountModalOpen(false);
  };

  const repliedCount = customerInquiries.filter((inq) => inq.status === 'REPLIED' || inq.owner_reply).length;

  const handleReviewSubmit = async (e, itemId = null) => {
    e.preventDefault();
    setReviewSubmitting(true);
    setReviewError('');
    try {
      const res = await fetch(`${API_BASE}/public/shop/${encodeURIComponent(slug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_id: itemId,
          reviewer_name: reviewForm.reviewer_name,
          rating: reviewForm.rating,
          comment: reviewForm.comment,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to submit review');
      }
      const newReview = data.review;
      const nextReviews = [newReview, ...reviews];
      setReviews(nextReviews);

      if (itemId == null) {
        const shopRevs = nextReviews.filter((r) => r.item_id === null);
        setShopRating({
          count: shopRevs.length,
          average: Number((shopRevs.reduce((s, r) => s + Number(r.rating), 0) / shopRevs.length).toFixed(1)),
        });
      } else {
        const itemRevs = nextReviews.filter((r) => Number(r.item_id) === Number(itemId));
        setItemRatings((prev) => ({
          ...prev,
          [itemId]: {
            count: itemRevs.length,
            average: Number((itemRevs.reduce((s, r) => s + Number(r.rating), 0) / itemRevs.length).toFixed(1)),
          },
        }));
      }
      setReviewForm({ reviewer_name: '', rating: 5, comment: '' });
    } catch (err) {
      setReviewError(err.message || 'Unable to submit review.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const clearAllFilters = () => {
    setSearch('');
    setCategoryFilter('ALL');
    setGroupFilter('ALL');
    setMetalFilter('ALL');
    setStoneFilter('ALL');
    setMaxPrice('');
  };

  const scrollToCatalog = () => {
    catalogRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="text-sm text-neutral-500">Loading boutique storefront...</div>
      </div>
    );
  }

  if (error || !shop) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 max-w-md w-full text-center">
          <Gem className="w-8 h-8 text-neutral-400 mx-auto mb-3" />
          <h1 className="text-lg font-semibold text-neutral-900">Storefront Not Found</h1>
          <p className="text-sm text-neutral-500 mt-1">{error || 'This boutique link may be invalid or inactive.'}</p>
        </div>
      </div>
    );
  }

  const currencySymbol = shop.currency_symbol || '₹';
  const socialEntries = [
    { key: 'instagram', label: 'Instagram', icon: Instagram, href: config.social_links.instagram },
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      icon: MessageCircle,
      href: config.social_links.whatsapp
        ? config.social_links.whatsapp.startsWith('http')
          ? config.social_links.whatsapp
          : `https://wa.me/${config.social_links.whatsapp.replace(/[^0-9]/g, '')}`
        : '',
    },
    { key: 'facebook', label: 'Facebook', icon: Facebook, href: config.social_links.facebook },
    { key: 'youtube', label: 'YouTube', icon: Youtube, href: config.social_links.youtube },
    { key: 'pinterest', label: 'Pinterest', icon: Share2, href: config.social_links.pinterest },
    { key: 'website', label: 'Website', icon: Globe, href: config.social_links.website },
  ].filter((s) => Boolean(s.href && s.href.trim()));

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      {/* Top Boutique Header & Navigation */}
      <header ref={navRef} className="bg-white border-b border-neutral-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => {
              clearAllFilters();
              if (itemId) navigate(`/shop/${slug}`);
            }}
            className="flex items-center gap-3 text-left cursor-pointer"
          >
            {shop.logo_url ? (
              <img
                src={resolveImageUrl(shop.logo_url)}
                alt={shop.name}
                className="w-9 h-9 rounded-lg object-cover border border-neutral-200"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center font-semibold text-sm">
                {shop.name?.charAt(0)?.toUpperCase() || 'B'}
              </div>
            )}
            <div>
              <h1 className="text-base font-semibold tracking-tight text-neutral-900 leading-tight">{shop.name}</h1>
              {shop.tagline && <p className="text-[11px] text-neutral-500 leading-tight hidden sm:block">{shop.tagline}</p>}
            </div>
          </button>

          {/* Top Navigation Links with Submenus */}
          {config.show_nav_links && (
            <nav className="hidden md:flex items-center gap-1">
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-3 py-1.5 text-xs font-medium text-neutral-700 hover:text-amber-700 rounded-lg hover:bg-neutral-50 cursor-pointer"
              >
                All
              </button>
              {navMenus.map((menu) => (
                <div
                  key={menu.label}
                  className="relative"
                  onMouseEnter={() => setOpenMenu(menu.label)}
                  onMouseLeave={() => setOpenMenu(null)}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (menu.type === 'category') {
                        setCategoryFilter(menu.label);
                        setGroupFilter('ALL');
                      } else {
                        setGroupFilter(menu.label);
                        setCategoryFilter('ALL');
                      }
                      setOpenMenu(openMenu === menu.label ? null : menu.label);
                      scrollToCatalog();
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-neutral-700 hover:text-amber-700 rounded-lg hover:bg-neutral-50 flex items-center gap-1 cursor-pointer"
                  >
                    <span>{menu.label}</span>
                    {menu.subItems.length > 0 && <ChevronDown className="w-3 h-3 text-neutral-400" />}
                  </button>

                  {openMenu === menu.label && menu.subItems.length > 0 && (
                    <div className="absolute left-0 top-full pt-1 w-52 z-40">
                      <div className="bg-white border border-neutral-200 rounded-xl shadow-lg py-1.5">
                        {menu.subItems.map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => {
                              setSearch(sub);
                              setOpenMenu(null);
                              scrollToCatalog();
                            }}
                            className="w-full text-left px-3.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 hover:text-amber-700 cursor-pointer"
                          >
                            {sub}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </nav>
          )}

          {/* Right Actions: Search + Sort + Custom Design Request */}
          <div className="flex items-center gap-2">
            <div className="relative hidden sm:block">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search pieces..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg w-40 focus:outline-none focus:border-amber-700"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort products"
              className="hidden sm:block px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-700 focus:outline-none focus:border-amber-700 cursor-pointer"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Sort: Newest</option>
            </select>

            <button
              type="button"
              onClick={() => openInquiryModal('')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Custom Design</span>
            </button>

            {customer ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    refreshCustomerProfile();
                    setAccountModalOpen(true);
                  }}
                  className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-amber-700" />
                  <span>Hi, {customer.full_name?.split(' ')[0]}</span>
                  {repliedCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-600 text-white rounded-full leading-none">
                      {repliedCount}
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Account</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {cart.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-700 text-white rounded-full leading-none">
                  {cart.reduce((s, c) => s + Number(c.quantity || 1), 0)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Optional Hero Banner (hidden on Product Detail Page) */}
      {!itemId && config.show_hero && (() => {
        const heroImg = resolveImageUrl(config.hero_image_url || shop.banner_url);
        return (
          <section className={`relative min-h-[380px] md:min-h-[440px] flex items-center overflow-hidden border-b border-neutral-200 ${heroImg ? 'bg-neutral-100' : 'bg-gradient-to-br from-amber-50/70 via-white to-neutral-100'}`}>
            {heroImg && (
              <>
                <img
                  src={heroImg}
                  alt={shop.name}
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-35 sm:opacity-100"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-white via-white/95 to-white/45" />
              </>
            )}
            <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-16">
              <div className="max-w-xl space-y-4">
                <span className="inline-block text-[11px] font-medium uppercase tracking-widest text-amber-700">
                  {shop.name} Collection
                </span>
                <h2 className="text-3xl sm:text-4xl md:text-5xl font-serif font-semibold tracking-tight text-neutral-900 leading-tight">
                  {config.hero_headline}
                </h2>
                <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                  {config.hero_subtext}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={scrollToCatalog}
                    className="px-6 py-3 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium tracking-wide rounded-lg transition-colors cursor-pointer"
                  >
                    {config.hero_cta_text || 'Explore Collection'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Main Content: Product Detail Page OR Catalog Grid */}
      {itemId ? (() => {
        const activeProduct = items.find((it) => String(it.id) === String(itemId));
        if (!activeProduct) {
          return (
            <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-16 text-center space-y-3">
              <Gem className="w-10 h-10 text-neutral-300 mx-auto" />
              <h2 className="text-base font-semibold text-neutral-900">Product Not Found</h2>
              <button
                type="button"
                onClick={() => navigate(`/shop/${slug}`)}
                className="px-4 py-2 bg-amber-700 text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Back to Shop
              </button>
            </main>
          );
        }

        const productImages = (
          Array.isArray(activeProduct.images) && activeProduct.images.length > 0
            ? activeProduct.images
            : activeProduct.image_url
              ? [activeProduct.image_url]
              : []
        ).map(resolveImageUrl).filter(Boolean);

        const safeIdx = activeImageIdx < productImages.length ? activeImageIdx : 0;
        const productRating = itemRatings[activeProduct.id];
        const productReviews = reviews.filter((r) => Number(r.item_id) === Number(activeProduct.id));

        const specs = [
          { label: 'Metal', value: activeProduct.metal_type },
          { label: 'Purity', value: activeProduct.purity },
          { label: 'Gross Weight', value: activeProduct.gross_weight && !Number.isNaN(Number(activeProduct.gross_weight)) ? `${activeProduct.gross_weight}g` : null },
          { label: 'Net Weight', value: activeProduct.net_weight && !Number.isNaN(Number(activeProduct.net_weight)) ? `${activeProduct.net_weight}g` : null },
          { label: 'HUID Hallmark', value: activeProduct.huid_hallmark },
          { label: 'Stone', value: activeProduct.stone_type },
          { label: 'Carat', value: activeProduct.carat_weight && !Number.isNaN(Number(activeProduct.carat_weight)) ? `${activeProduct.carat_weight} ct` : null },
          { label: 'Color', value: activeProduct.color },
          { label: 'Clarity', value: activeProduct.clarity },
        ].filter((s) => s.value !== null && s.value !== undefined && String(s.value).trim() !== '' && String(s.value) !== 'NaN');

        const relatedItems = items
          .filter((it) => String(it.id) !== String(activeProduct.id))
          .sort((a, b) => {
            const aMatch = a.category === activeProduct.category ? 1 : 0;
            const bMatch = b.category === activeProduct.category ? 1 : 0;
            return bMatch - aMatch;
          })
          .slice(0, 4);

        return (
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-12">
            {/* Breadcrumb */}
            <nav className="flex items-center gap-2 text-xs text-neutral-500">
              <button
                type="button"
                onClick={() => navigate(`/shop/${slug}`)}
                className="hover:text-amber-700 cursor-pointer"
              >
                Home
              </button>
              <span>&gt;</span>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter(activeProduct.category || 'ALL');
                  navigate(`/shop/${slug}`);
                }}
                className="hover:text-amber-700 cursor-pointer"
              >
                {activeProduct.category || inferItemGroup(activeProduct)}
              </button>
              <span>&gt;</span>
              <span className="text-neutral-900 font-medium truncate">{activeProduct.name}</span>
            </nav>

            {/* Two-Column Boutique Product Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Thumbnails + Main Viewer */}
              <div className="lg:col-span-7 flex flex-col-reverse sm:flex-row gap-4">
                {productImages.length > 1 && (
                  <div className="flex sm:flex-col gap-2.5 overflow-x-auto sm:w-20 flex-shrink-0">
                    {productImages.map((imgSrc, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 flex-shrink-0 cursor-pointer ${
                          safeIdx === idx ? 'border-amber-700' : 'border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        <img src={imgSrc} alt={`${activeProduct.name} ${idx + 1}`} className="w-full h-full object-contain p-1 bg-white" />
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className={`flex-1 bg-white border border-neutral-200 rounded-2xl overflow-hidden relative h-[420px] sm:h-[460px] w-full p-6 flex items-center justify-center select-none ${
                    zoomLevel > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
                  }`}
                  onMouseDown={(e) => {
                    if (zoomLevel <= 1) return;
                    setIsDragging(true);
                    setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
                  }}
                  onMouseMove={(e) => {
                    if (!isDragging || zoomLevel <= 1) return;
                    setPanOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
                  }}
                  onMouseUp={() => setIsDragging(false)}
                  onMouseLeave={() => setIsDragging(false)}
                >
                  {productImages.length > 0 ? (
                    <img
                      src={productImages[safeIdx]}
                      alt={activeProduct.name}
                      draggable={false}
                      style={{
                        transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`,
                        transition: isDragging ? 'none' : 'transform 0.2s ease-out',
                      }}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Gem className="w-16 h-16 text-neutral-300" />
                  )}

                  {productImages.length > 0 && (
                    <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 bg-white/95 border border-neutral-200 rounded-lg p-1 shadow-xs">
                      <button
                        type="button"
                        title="Zoom Out"
                        onClick={() => {
                          const next = Math.max(1, Number((zoomLevel - 0.5).toFixed(1)));
                          setZoomLevel(next);
                          if (next === 1) setPanOffset({ x: 0, y: 0 });
                        }}
                        disabled={zoomLevel <= 1}
                        className="p-1.5 rounded text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 cursor-pointer"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Reset Zoom"
                        onClick={() => {
                          setZoomLevel(1);
                          setPanOffset({ x: 0, y: 0 });
                        }}
                        className="px-1.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 rounded cursor-pointer inline-flex items-center gap-1"
                      >
                        {zoomLevel}x
                        {zoomLevel > 1 && <RotateCcw className="w-3 h-3 text-neutral-400" />}
                      </button>
                      <button
                        type="button"
                        title="Zoom In"
                        onClick={() => setZoomLevel((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                        disabled={zoomLevel >= 2.5}
                        className="p-1.5 rounded text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {productImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveImageIdx((safeIdx - 1 + productImages.length) % productImages.length);
                          setZoomLevel(1);
                          setPanOffset({ x: 0, y: 0 });
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 border border-neutral-200 text-neutral-700 hover:bg-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveImageIdx((safeIdx + 1) % productImages.length);
                          setZoomLevel(1);
                          setPanOffset({ x: 0, y: 0 });
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 border border-neutral-200 text-neutral-700 hover:bg-white cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Right Column: Details, Specs & Actions */}
              <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-6 space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-amber-700">
                      {activeProduct.category}
                    </span>
                    {productRating?.count > 0 && (
                      <button
                        type="button"
                        onClick={() => reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        {productRating.average} ({productRating.count} reviews)
                      </button>
                    )}
                  </div>
                  <h2 className="text-xl font-semibold text-neutral-900">{activeProduct.name}</h2>
                  {activeProduct.sku && (
                    <p className="text-xs text-neutral-400 font-mono">SKU: {activeProduct.sku}</p>
                  )}
                </div>

                <div className="pt-2 border-t border-neutral-100">
                  <p className="text-2xl font-semibold text-neutral-900">
                    {activeProduct.selling_price
                      ? `${currencySymbol}${Number(activeProduct.selling_price).toLocaleString()}`
                      : 'Price on Request'}
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-1">
                    Inclusive of insured boutique shipping &amp; authenticity certification.
                  </p>
                </div>

                {activeProduct.description && (
                  <p className="text-xs text-neutral-600 leading-relaxed">{activeProduct.description}</p>
                )}

                {specs.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 text-xs pt-3 border-t border-neutral-100">
                    {specs.map((s) => (
                      <div key={s.label} className="bg-neutral-50 border border-neutral-100 rounded-lg px-3 py-2">
                        <span className="text-[10px] uppercase tracking-wider text-neutral-400 block">{s.label}</span>
                        <span className="font-medium text-neutral-900">{s.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-neutral-100 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => addToCart(activeProduct)}
                    className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
                  >
                    Add to Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => openInquiryModal(`${activeProduct.name}${activeProduct.sku ? ` (${activeProduct.sku})` : ''}`)}
                    className="flex-1 py-2.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
                  >
                    Order / Enquire
                  </button>
                </div>
              </div>
            </div>

            {/* Customer Reviews Section */}
            <section ref={reviewsSectionRef} id="product-reviews" className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-neutral-900">Customer Reviews</h3>
                {productRating?.count > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    {productRating.average} / 5 ({productRating.count} reviews)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3">
                  {productReviews.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-4">No reviews yet. Be the first to review this piece.</p>
                  ) : (
                    productReviews.map((rev) => (
                      <div key={rev.id} className="bg-neutral-50 border border-neutral-100 rounded-xl p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-neutral-900">{rev.reviewer_name}</span>
                          <span className="inline-flex items-center gap-0.5 text-amber-600 font-medium">
                            <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                            {rev.rating}
                          </span>
                        </div>
                        {rev.comment && <p className="text-neutral-600">{rev.comment}</p>}
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={(e) => handleReviewSubmit(e, activeProduct.id)} className="lg:col-span-5 bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-3 h-fit">
                  <h4 className="text-xs font-semibold text-neutral-900">Write a Review</h4>
                  {reviewError && <p className="text-[11px] text-red-600">{reviewError}</p>}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Your name"
                      value={reviewForm.reviewer_name}
                      onChange={(e) => setReviewForm((p) => ({ ...p, reviewer_name: e.target.value }))}
                      className="flex-1 px-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                    />
                    <select
                      value={reviewForm.rating}
                      onChange={(e) => setReviewForm((p) => ({ ...p, rating: Number(e.target.value) }))}
                      className="px-2.5 py-2 text-xs bg-white border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} ★</option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Share your thoughts on this piece..."
                    value={reviewForm.comment}
                    onChange={(e) => setReviewForm((p) => ({ ...p, comment: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className="w-full py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
                  </button>
                </form>
              </div>
            </section>

            {/* Related Products Section */}
            {relatedItems.length > 0 && (
              <section className="space-y-4">
                <h3 className="text-base font-semibold text-neutral-900">Related Pieces</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {relatedItems.map((rel) => (
                    <div
                      key={rel.id}
                      onClick={() => navigate(`/shop/${slug}/product/${rel.id}`)}
                      className="bg-white border border-neutral-200 rounded-2xl overflow-hidden hover:border-neutral-300 transition-colors cursor-pointer group flex flex-col"
                    >
                      <div className="h-48 w-full p-4 bg-white overflow-hidden">
                        {rel.image_url ? (
                          <img
                            src={resolveImageUrl(rel.image_url)}
                            alt={rel.name}
                            className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-neutral-300">
                            <Gem className="w-8 h-8" />
                          </div>
                        )}
                      </div>
                      <div className="p-4">
                        <span className="text-[10px] font-medium text-neutral-400 uppercase tracking-wider">{rel.category}</span>
                        <h4 className="text-xs font-semibold text-neutral-900 mt-0.5 line-clamp-1">{rel.name}</h4>
                        <p className="text-xs font-semibold text-neutral-900 mt-1.5">
                          {rel.selling_price ? `${currencySymbol}${Number(rel.selling_price).toLocaleString()}` : 'Price on Request'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </main>
        );
      })() : (
      <main ref={catalogRef} className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h3 className="text-base font-semibold text-neutral-900">
              {groupFilter !== 'ALL'
                ? groupFilter
                : categoryFilter !== 'ALL'
                  ? categoryFilter
                  : 'All Pieces'}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Showing {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {config.show_sidebar_filters && (
              <button
                type="button"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-neutral-200 rounded-lg text-neutral-700"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
              </button>
            )}
            {(categoryFilter !== 'ALL' || groupFilter !== 'ALL' || metalFilter !== 'ALL' || stoneFilter !== 'ALL' || maxPrice || search) && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-medium text-amber-700 hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          {/* Optional Left Filter Sidebar */}
          {config.show_sidebar_filters && (
            <aside
              className={`w-full lg:w-60 flex-shrink-0 bg-white border border-neutral-200 rounded-2xl p-5 space-y-5 lg:sticky lg:top-24 ${
                sidebarOpen ? 'block' : 'hidden lg:block'
              }`}
            >
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2.5">Category</h4>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('ALL')}
                    className={`w-full text-left text-xs px-2.5 py-1.5 rounded-lg cursor-pointer ${
                      categoryFilter === 'ALL' ? 'bg-amber-50 text-amber-800 font-medium' : 'text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    All Categories
                  </button>
                  {filterOptions.categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`w-full text-left text-xs px-2.5 py-1.5 rounded-lg cursor-pointer ${
                        categoryFilter === cat ? 'bg-amber-50 text-amber-800 font-medium' : 'text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {filterOptions.groups.length > 0 && (
                <div className="pt-4 border-t border-neutral-100">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2.5">Item Group</h4>
                  <select
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white focus:outline-none focus:border-amber-700"
                  >
                    <option value="ALL">All Groups</option>
                    {filterOptions.groups.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              )}

              {filterOptions.metals.length > 0 && (
                <div className="pt-4 border-t border-neutral-100">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2.5">Metal / Purity</h4>
                  <select
                    value={metalFilter}
                    onChange={(e) => setMetalFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white focus:outline-none focus:border-amber-700"
                  >
                    <option value="ALL">Any Metal / Purity</option>
                    {filterOptions.metals.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              )}

              {filterOptions.stones.length > 0 && (
                <div className="pt-4 border-t border-neutral-100">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2.5">Stone / Gemstone</h4>
                  <select
                    value={stoneFilter}
                    onChange={(e) => setStoneFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white focus:outline-none focus:border-amber-700"
                  >
                    <option value="ALL">Any Stone</option>
                    {filterOptions.stones.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-4 border-t border-neutral-100">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2.5">Max Price ({currencySymbol})</h4>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 50000"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white focus:outline-none focus:border-amber-700"
                />
              </div>
            </aside>
          )}

          {/* Product Grid */}
          <div className="flex-1 w-full">
            {filteredItems.length === 0 ? (
              <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center">
                <Gem className="w-8 h-8 text-neutral-300 mx-auto mb-3" />
                <p className="text-sm font-medium text-neutral-700">No items match your current selection.</p>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-3 text-xs font-medium text-amber-700 hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => navigate(`/shop/${slug}/product/${item.id}`)}
                    className="bg-white border border-neutral-200 rounded-2xl overflow-hidden hover:border-neutral-300 transition-colors cursor-pointer group flex flex-col"
                  >
                    <div className="h-52 w-full p-4 bg-white overflow-hidden relative">
                      {item.image_url ? (
                        <img
                          src={resolveImageUrl(item.image_url)}
                          alt={item.name}
                          className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-300">
                          <Gem className="w-10 h-10" />
                        </div>
                      )}
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
                          {item.category}
                        </span>
                        <h4 className="text-sm font-semibold text-neutral-900 mt-0.5 line-clamp-1">{item.name}</h4>
                        <p className="text-xs text-neutral-500 mt-1 line-clamp-1">
                          {[item.metal_type, item.purity, item.stone_type, item.carat_weight ? `${item.carat_weight} ct` : null]
                            .filter(Boolean)
                            .join(' • ') || item.sku}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-neutral-100 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-neutral-900">
                            {item.selling_price ? `${currencySymbol}${Number(item.selling_price).toLocaleString()}` : 'Price on Request'}
                          </span>
                          {itemRatings[item.id]?.count > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-amber-700">
                              <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                              {itemRatings[item.id].average} ({itemRatings[item.id].count})
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-amber-700">View &rarr;</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
      )}

      {/* Optional Footer & Social Links */}
      {config.show_footer && (
        <footer className="bg-white border-t border-neutral-200 mt-12">
          <div className="border-b border-neutral-100 bg-neutral-50/60">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-[11px] font-medium text-neutral-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                BIS Hallmarked
              </span>
              <span>•</span>
              <span>Certified Gemstones</span>
              <span>•</span>
              <span>Insured Shipping</span>
            </div>
          </div>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-md">
              <h4 className="text-sm font-semibold text-neutral-900">{shop.name}</h4>
              {config.footer_about && <p className="text-xs text-neutral-500">{config.footer_about}</p>}
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-neutral-500">
                {shop.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {shop.phone}
                  </span>
                )}
                {shop.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {shop.address}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setReviewError('');
                    setReviewForm({ reviewer_name: '', rating: 5, comment: '' });
                    setShopReviewModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-amber-700 hover:underline font-medium cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  {shopRating.count > 0
                    ? `${shopRating.average} (${shopRating.count} reviews) • Rate Our Shop`
                    : 'Rate Our Shop'}
                </button>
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
                    title={label}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-lg hover:border-amber-700 hover:text-amber-700 transition-colors"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </footer>
      )}

      {/* Rate Our Shop Modal */}
      {shopReviewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Rate {shop.name}</h3>
                {shopRating.count > 0 && (
                  <p className="text-[11px] text-neutral-500">
                    Average {shopRating.average} / 5 from {shopRating.count} reviews
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShopReviewModalOpen(false)}
                className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <form onSubmit={(e) => handleReviewSubmit(e, null)} className="space-y-3">
                {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Your name"
                    value={reviewForm.reviewer_name}
                    onChange={(e) => setReviewForm((p) => ({ ...p, reviewer_name: e.target.value }))}
                    className="flex-1 px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                  <select
                    value={reviewForm.rating}
                    onChange={(e) => setReviewForm((p) => ({ ...p, rating: Number(e.target.value) }))}
                    className="px-3 py-2 text-xs border border-neutral-200 rounded-lg bg-white focus:outline-none focus:border-amber-700"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} ★</option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={2}
                  placeholder="Share your experience with our boutique..."
                  value={reviewForm.comment}
                  onChange={(e) => setReviewForm((p) => ({ ...p, comment: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className="w-full py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>

              {reviews.filter((r) => r.item_id === null).length > 0 && (
                <div className="pt-3 border-t border-neutral-100 space-y-2">
                  <h4 className="text-xs font-semibold text-neutral-700">Recent Shop Reviews</h4>
                  {reviews.filter((r) => r.item_id === null).slice(0, 5).map((rev) => (
                    <div key={rev.id} className="bg-neutral-50 border border-neutral-100 rounded-lg p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-neutral-900">{rev.reviewer_name}</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-600">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          {rev.rating}
                        </span>
                      </div>
                      {rev.comment && <p className="text-neutral-600 mt-1">{rev.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Design Request / Order Inquiry Modal */}
      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">
                {inquirySubject ? 'Order / Product Inquiry' : 'Custom Design Request'}
              </h3>
              <button
                type="button"
                onClick={() => setInquiryModalOpen(false)}
                className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {inquirySubmitted ? (
              <div className="p-6 text-center space-y-3">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <h4 className="text-sm font-semibold text-neutral-900">Request Received</h4>
                <p className="text-xs text-neutral-500">
                  Thank you, {inquiryForm.name}. {shop.name} will reach out to you shortly on {inquiryForm.phone}.
                </p>
                <button
                  type="button"
                  onClick={() => setInquiryModalOpen(false)}
                  className="mt-2 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="p-5 space-y-3.5">
                {!customer && (
                  <div className="px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-600 flex items-center justify-between gap-2">
                    <span>Sign in to autofill your details &amp; track replies from the shop — or continue as guest.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setInquiryModalOpen(false);
                        setAuthMode('login');
                        setAuthError('');
                        setAuthModalOpen(true);
                      }}
                      className="text-amber-700 font-semibold hover:underline flex-shrink-0 cursor-pointer"
                    >
                      Sign In
                    </button>
                  </div>
                )}
                {inquirySubject && (
                  <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Item: <span className="font-medium">{inquirySubject}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={inquiryForm.name}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Ananya Sharma"
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Phone / WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={inquiryForm.phone}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Message / Customisation Details *</label>
                  <textarea
                    rows={3}
                    required
                    value={inquiryForm.message}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, message: e.target.value }))}
                    placeholder="Share ring size, preferred metal/purity, or custom design idea..."
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-neutral-700">Reference Image (Optional)</label>
                  <input
                    type="text"
                    placeholder="Paste image URL (Google Drive or direct link)..."
                    value={inquiryForm.reference_image.startsWith('data:') ? '' : inquiryForm.reference_image}
                    onChange={(e) => setInquiryForm((p) => ({ ...p, reference_image: resolveImageUrl(e.target.value) }))}
                    className="w-full px-3 py-1.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          setInquiryForm((p) => ({ ...p, reference_image: String(reader.result || '') }));
                        };
                        reader.readAsDataURL(file);
                      }}
                      className="text-[11px] text-neutral-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border file:border-neutral-200 file:text-[11px] file:bg-neutral-50 file:text-neutral-700 hover:file:bg-neutral-100 cursor-pointer"
                    />
                  </div>
                  {inquiryForm.reference_image && (
                    <div className="relative inline-block mt-1">
                      <img
                        src={resolveImageUrl(inquiryForm.reference_image)}
                        alt="Reference preview"
                        className="h-16 w-16 object-contain rounded-lg border border-neutral-200 bg-neutral-50 p-1"
                      />
                      <button
                        type="button"
                        onClick={() => setInquiryForm((p) => ({ ...p, reference_image: '' }))}
                        className="absolute -top-1.5 -right-1.5 bg-white border border-neutral-200 rounded-full p-0.5 text-neutral-500 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setInquiryModalOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Send Request
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Storefront Customer Sign In / Create Account Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-sm w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">
                {authMode === 'login' ? 'Customer Sign In' : 'Create Account'}
              </h3>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAuthSubmit} className="p-5 space-y-3">
              {authError && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {authError}
                </div>
              )}
              {authMode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={authForm.full_name}
                      onChange={(e) => setAuthForm((p) => ({ ...p, full_name: e.target.value }))}
                      className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">Phone / WhatsApp</label>
                    <input
                      type="text"
                      value={authForm.phone}
                      onChange={(e) => setAuthForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={authForm.email}
                  onChange={(e) => setAuthForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Password *</label>
                <input
                  type="password"
                  required
                  value={authForm.password}
                  onChange={(e) => setAuthForm((p) => ({ ...p, password: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50"
              >
                {authLoading ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === 'login' ? 'register' : 'login');
                    setAuthError('');
                  }}
                  className="text-xs text-amber-700 hover:underline cursor-pointer"
                >
                  {authMode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* My Account & Inquiries Modal */}
      {accountModalOpen && customer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">My Account &amp; Inquiries</h3>
                <p className="text-[11px] text-neutral-500">{customer.full_name} • {customer.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCustomerLogout}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-600 border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                My Inquiries &amp; Replies ({customerInquiries.length})
              </h4>
              {customerInquiries.length === 0 ? (
                <div className="text-center py-8 text-xs text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
                  You haven&apos;t submitted any inquiries yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {customerInquiries.map((inq) => {
                    const isReplied = inq.status === 'REPLIED' || Boolean(inq.owner_reply);
                    return (
                      <div key={inq.id} className="border border-neutral-200 rounded-xl p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-neutral-900">{inq.subject || 'Inquiry'}</span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-medium rounded-full ${
                              isReplied ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-neutral-100 text-neutral-600'
                            }`}
                          >
                            {isReplied ? 'Replied' : 'Pending'}
                          </span>
                        </div>
                        <p className="text-neutral-600">{inq.message}</p>
                        {inq.owner_reply && (
                          <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5 text-neutral-800">
                            <span className="font-semibold text-amber-900">Shop Reply: </span>
                            {inq.owner_reply}
                          </div>
                        )}
                        <div className="text-[10px] text-neutral-400">
                          {new Date(inq.created_at).toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shopping Cart Drawer */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="bg-white w-full max-w-sm h-full flex flex-col border-l border-neutral-200">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">Your Bag ({cart.reduce((s, c) => s + Number(c.quantity || 1), 0)})</h3>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-12 text-xs text-neutral-500">Your bag is empty.</div>
              ) : (
                cart.map((c) => (
                  <div key={c.item_id} className="flex items-center gap-3 border border-neutral-200 rounded-xl p-3">
                    {c.image_url ? (
                      <img src={resolveImageUrl(c.image_url)} alt={c.name} className="w-12 h-12 rounded-lg object-cover border border-neutral-100" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-400">
                        <Gem className="w-5 h-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-neutral-900 truncate">{c.name}</p>
                      <p className="text-[11px] text-neutral-500">
                        {c.selling_price ? `${currencySymbol}${Number(c.selling_price).toLocaleString()}` : 'Price on Request'}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.item_id, -1)}
                          className="p-1 rounded border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-medium">{c.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.item_id, 1)}
                          className="p-1 rounded border border-neutral-200 hover:bg-neutral-50 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(c.item_id)}
                      className="p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
            {cart.length > 0 && (
              <div className="p-5 border-t border-neutral-200 space-y-3 bg-neutral-50">
                <div className="flex items-center justify-between text-sm font-semibold text-neutral-900">
                  <span>Subtotal</span>
                  <span>
                    {currencySymbol}
                    {cart.reduce((sum, c) => sum + Number(c.selling_price || 0) * Number(c.quantity || 1), 0).toLocaleString()}
                  </span>
                </div>
                {!customer && (
                  <p className="text-[11px] text-neutral-500">
                    Sign in to save your bag across devices.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCartDrawerOpen(false);
                    openInquiryModal(`Cart Inquiry (${cart.length} items)`);
                  }}
                  className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                >
                  Enquire / Request Order
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
