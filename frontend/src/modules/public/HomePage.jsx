import React, { useEffect, useState, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Gem,
  ShieldCheck,
  Users,
  BookOpen,
  Receipt,
  ShoppingBag,
  GitBranch,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Check,
  Play,
  Sparkles,
  X,
  FolderOpen,
  HardDrive,
  Pause,
  Scale,
  QrCode,
} from 'lucide-react';
import { PublicNavbar } from './PublicNavbar.jsx';
import { PublicFooter } from './PublicFooter.jsx';
import { PRODUCTS_DATA } from '../../data/productsData.js';
import {
  ALL_BUNDLE_DISCOUNT_PCT,
  ANNUAL_DISCOUNT_PCT,
  DEFAULT_STORAGE_TIERS,
  DEFAULT_USER_TIERS,
  FREE_TRIAL_DAYS,
  STARTER_STACK_KEYS,
  calculatePricingBreakdown,
} from '../../config/pricingConfig.js';

const DEMO_TABS = [
  {
    id: 'inventory',
    label: 'Vault & HUID',
    title: '22K Royal Kundan Bridal Necklace',
    sku: 'JWL-GLD-408',
    metrics: [
      { k: 'HUID Hallmark', v: 'HA7912 (Verified)' },
      { k: 'Gross / Net Wt', v: '48.20g / 42.60g' },
      { k: 'Stone Wt', v: '28.00 ct Polki & Emerald' },
      { k: 'Vault Price', v: '₹3,84,500' },
    ],
    note: 'Dynamic fields automatically adapt for Jewellery, Certified Stones, Metals & Components, and Department Tools.',
  },
  {
    id: 'billing',
    label: 'GST & Billing',
    title: 'Tax Invoice #INV-2026-1094',
    sku: 'HSN 7113 • 3% Jewellery GST',
    metrics: [
      { k: 'Customer', v: 'Ananya Rathore (VIP)' },
      { k: 'Taxable Value', v: '₹3,84,500.00' },
      { k: 'CGST + SGST (3%)', v: '₹11,535.00' },
      { k: 'Grand Total', v: '₹3,96,035.00' },
    ],
    note: 'Multi-item sale invoices, delivery challans, e-way bills, and return adjustments stay synced with vault stock.',
  },
  {
    id: 'production',
    label: 'Job Cards & QC',
    title: 'Job Card #JC-81742 (CAD → QC)',
    sku: 'Karigar: Ramesh Verma • Setting Stage',
    metrics: [
      { k: 'Gold Issued', v: '45.00g (22K 916)' },
      { k: 'Diamonds Issued', v: '42 pcs / 1.85 ct' },
      { k: 'Allowed Loss', v: '2.5% (Within Limit)' },
      { k: 'QC Gate', v: 'Pending Final Polish Check' },
    ],
    note: 'Every issue and return flows through Inventory so vault balances remain your single source of truth.',
  },
  {
    id: 'storefront',
    label: 'Online Boutique',
    title: 'nrxtoo.com/shop/bhavyagems',
    sku: 'Live Storefront + Custom Design Requests',
    metrics: [
      { k: 'Published Pieces', v: '48 Vault Items' },
      { k: 'Saved Carts', v: '12 Customer Bags' },
      { k: 'Custom Requests', v: '5 Active Inquiries' },
      { k: 'Reviews', v: '4.9 ★ (64 Verified)' },
    ],
    note: 'Customers can browse your custom-branded storefront, save carts, and submit reference-image design requests.',
  },
];

export const HomePage = ({ scrollTo }) => {
  const location = useLocation();
  const [activeSlug, setActiveSlug] = useState(PRODUCTS_DATA[0]?.slug || 'shop-inventory');
  const [modulePricing, setModulePricing] = useState([]);
  const [userTiers, setUserTiers] = useState(DEFAULT_USER_TIERS);
  const [storageTiers, setStorageTiers] = useState(DEFAULT_STORAGE_TIERS);
  const [selectedPricingKeys, setSelectedPricingKeys] = useState([]);
  const [selectedUserTierId, setSelectedUserTierId] = useState('1_user');
  const [selectedStorageTierId, setSelectedStorageTierId] = useState('storage_free');
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'yearly'
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);
  const [demoTab, setDemoTab] = useState('inventory');
  const [isMarqueePinnedPaused, setIsMarqueePinnedPaused] = useState(false);
  const [isMarqueeHovered, setIsMarqueeHovered] = useState(false);
  const stripRef = useRef(null);

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    fetch(`${apiBase}/module-pricing`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.pricing)) {
          setModulePricing(res.pricing);
          setSelectedPricingKeys(res.pricing.map((m) => m.module_key));
          if (Array.isArray(res.user_tiers) && res.user_tiers.length > 0) {
            setUserTiers(res.user_tiers);
          }
          if (Array.isArray(res.storage_tiers) && res.storage_tiers.length > 0) {
            setStorageTiers(res.storage_tiers);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    document.title = 'NRXTOO — Jewellery & Stones Suite';
    if (scrollTo === 'products' || location.hash === '#products') {
      const el = document.getElementById('products-section');
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      }
    }
  }, [scrollTo, location]);

  const getProductIcon = (name) => {
    switch (name) {
      case 'Gem':
        return <Gem className="w-5 h-5" />;
      case 'ShieldCheck':
        return <ShieldCheck className="w-5 h-5" />;
      case 'Users':
        return <Users className="w-5 h-5" />;
      case 'BookOpen':
        return <BookOpen className="w-5 h-5" />;
      case 'Receipt':
        return <Receipt className="w-5 h-5" />;
      case 'ShoppingBag':
        return <ShoppingBag className="w-5 h-5" />;
      case 'GitBranch':
        return <GitBranch className="w-5 h-5" />;
      case 'FolderOpen':
        return <FolderOpen className="w-5 h-5" />;
      default:
        return <Gem className="w-5 h-5" />;
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
      <PublicNavbar />

      {/* Minimalist High-Converting Hero */}
      <section className="relative overflow-hidden bg-white border-b border-neutral-200 pt-14 pb-16 lg:pt-20 lg:pb-20">
        <div className="pointer-events-none absolute inset-x-0 -top-24 h-72 bg-gradient-to-b from-amber-50/70 via-amber-50/20 to-transparent" />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{FREE_TRIAL_DAYS}-Day Full-Access Free Trial • No Card Required</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 font-serif tracking-tight leading-tight">
            Operating software built for fine jewellery showrooms &amp; gemstone ateliers.
          </h1>

          <p className="text-base sm:text-lg text-neutral-500 max-w-2xl mx-auto leading-relaxed">
            Unite Barcode/RFID vault audits, multi-vault stock transfers, Old Gold exchange, karigar WIP job cards, BOM costing, digital scale input, GST billing, and your boutique storefront in one workspace.
          </p>

          <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/signup?plan=trial&bundle=all"
              className="w-full sm:w-auto px-7 py-3 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <span>Start {FREE_TRIAL_DAYS}-Day Free Trial</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => setIsDemoModalOpen(true)}
              className="w-full sm:w-auto px-6 py-3 bg-neutral-900 hover:bg-neutral-800 text-white font-medium text-xs rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Launch Guided Demo</span>
            </button>

            <Link
              to="/login"
              className="w-full sm:w-auto px-6 py-3 bg-white hover:bg-neutral-50 text-neutral-800 font-medium text-xs rounded-xl border border-neutral-200 transition-colors"
            >
              Sign In with User ID
            </Link>
          </div>
          <p className="text-[11px] text-neutral-400">
            Full access to all 11 modules for {FREE_TRIAL_DAYS} days. No upfront card charge — pick your bundle anytime.
          </p>

          {/* Compact Hardware & Precision Capabilities Strip */}
          <div className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-4xl mx-auto text-left">
            <div className="p-3.5 rounded-2xl bg-neutral-50/90 border border-neutral-200/90 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-neutral-900">Barcode/RFID &amp; Multi-Vault</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">Stock audits, loose stone parcels, transfers &amp; Old Gold bucket.</div>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-neutral-50/90 border border-neutral-200/90 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-neutral-900">Weighing Scale Bridge</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">Read Gross, Stone &amp; Net weights directly across Inventory &amp; Production.</div>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-neutral-50/90 border border-neutral-200/90 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <GitBranch className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-neutral-900">WIP, BOM &amp; Refinery Recovery</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">CAD/WAX to Hallmarking routing, SKU cost snapshots &amp; loss tracking.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* NRXTOO Includes: Single-Line Smooth-Scrolling Marquee */}
      <section className="py-10 bg-neutral-50/80 border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              NRXTOO includes:
            </span>
            <button
              type="button"
              onClick={() => setIsMarqueePinnedPaused((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                isMarqueePinnedPaused
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-neutral-200 text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {isMarqueePinnedPaused ? (
                <>
                  <Play className="w-3 h-3" />
                  <span>Paused • Resume Marquee</span>
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" />
                  <span>Pause Marquee</span>
                </>
              )}
            </button>
          </div>

          {/* Single Horizontal Marquee with Gradient Edge Fades */}
          <div
            ref={stripRef}
            onMouseEnter={() => setIsMarqueeHovered(true)}
            onMouseLeave={() => setIsMarqueeHovered(false)}
            className="relative overflow-hidden py-1"
          >
            <div className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-neutral-50 to-transparent z-10" />
            <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-neutral-50 to-transparent z-10" />

            <div
              className={`animate-nrxtoo-marquee gap-3 ${
                isMarqueePinnedPaused || isMarqueeHovered ? 'is-paused' : ''
              }`}
            >
              {[...PRODUCTS_DATA, ...PRODUCTS_DATA].map((prod, idx) => {
                const isActive = activeSlug === prod.slug;
                return (
                  <button
                    key={`${prod.slug}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (isActive && isMarqueePinnedPaused) {
                        setIsMarqueePinnedPaused(false);
                      } else {
                        setActiveSlug(prod.slug);
                        setIsMarqueePinnedPaused(true);
                      }
                    }}
                    className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-white border-amber-700/60 shadow-xs text-amber-800'
                        : 'bg-white/90 border-neutral-200 text-neutral-700 hover:border-amber-700/40 hover:text-neutral-900'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-amber-50 text-amber-700' : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {getProductIcon(prod.iconName || prod.icon)}
                    </span>
                    <span className="text-xs font-medium">
                      {prod.shortTitle || prod.title || prod.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Module Highlight Card */}
          {(() => {
            const activeMod = PRODUCTS_DATA.find((p) => p.slug === activeSlug) || PRODUCTS_DATA[0];
            if (!activeMod) return null;
            return (
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center flex-shrink-0">
                    {getProductIcon(activeMod.iconName || activeMod.icon)}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900">
                      {activeMod.title || activeMod.name}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {activeMod.tagline}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/products/${activeMod.slug}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-xl transition-colors self-start sm:self-center flex-shrink-0"
                >
                  <span>Learn More</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            );
          })()}
        </div>
      </section>

      {/* Products Section */}
      <section id="products-section" className="py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 font-serif">
              Modular Applications
            </h2>
            <p className="text-sm text-neutral-500 mt-2">
              Each module has a dedicated workspace and clear role boundaries, connected through a single 9-dots app switcher.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {PRODUCTS_DATA.map((product) => (
              <Link
                key={product.slug}
                to={`/products/${product.slug}`}
                className="group bg-white rounded-2xl border border-neutral-200 hover:border-amber-700/50 p-6 flex flex-col justify-between transition-colors"
              >
                <div className="space-y-4">
                  <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-800 group-hover:bg-amber-700 group-hover:text-white transition-colors flex items-center justify-center">
                    {getProductIcon(product.iconName)}
                  </div>

                  <div>
                    <span className="text-[11px] font-medium text-neutral-400 block">
                      {product.category}
                    </span>
                    <h3 className="text-lg font-semibold text-neutral-900 group-hover:text-amber-700 transition-colors mt-0.5">
                      {product.title}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-2 leading-relaxed">
                      {product.overview}
                    </p>
                  </div>

                  <ul className="space-y-1.5 pt-2 border-t border-neutral-100 text-xs text-neutral-600">
                    {product.keyFeatures.slice(0, 3).map((kf, i) => (
                      <li key={i} className="truncate">
                        • {kf.title}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center justify-between text-xs font-medium text-amber-700">
                  <span>Explore {product.title}</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Clean CTA Strip */}
      <section className="py-16 bg-white border-t border-neutral-200">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-5">
          <span className="inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
            {FREE_TRIAL_DAYS}-Day Full-Access Trial • No Upfront Card Charge
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 font-serif">
            Set up your boutique workspace in minutes
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 max-w-lg mx-auto">
            Try every module free for {FREE_TRIAL_DAYS} days or explore our guided sample showroom before choosing a bundle.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              to="/signup?plan=trial&bundle=all"
              className="w-full sm:w-auto px-7 py-3 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl transition-colors"
            >
              Start {FREE_TRIAL_DAYS}-Day Free Trial
            </Link>
            <button
              type="button"
              onClick={() => setIsDemoModalOpen(true)}
              className="w-full sm:w-auto px-7 py-3 bg-white hover:bg-neutral-50 text-neutral-800 font-medium text-xs rounded-xl border border-neutral-200 transition-colors cursor-pointer"
            >
              Launch Guided Demo
            </button>
          </div>
        </div>
      </section>

      {/* Transparent Bundled Pricing & Savings Calculator */}
      {modulePricing.length > 0 && (() => {
        const togglePricingKey = (key) => {
          setSelectedPricingKeys((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
          );
        };
        const applyStarterStack = () => {
          const validStarter = STARTER_STACK_KEYS.filter((k) =>
            modulePricing.some((m) => m.module_key === k)
          );
          setSelectedPricingKeys(validStarter);
        };
        const applyAllBundle = () => {
          setSelectedPricingKeys(modulePricing.map((m) => m.module_key));
        };

        const activeUserTier = userTiers.find((t) => t.id === selectedUserTierId) || userTiers[0];
        const activeStorageTier = storageTiers.find((t) => t.id === selectedStorageTierId) || storageTiers[0];

        const breakdown = calculatePricingBreakdown({
          modules: modulePricing,
          selectedKeys: selectedPricingKeys,
          billingCycle,
          userTier: activeUserTier,
          storageTier: activeStorageTier,
        });

        const isStarterSelected =
          selectedPricingKeys.length === STARTER_STACK_KEYS.length &&
          STARTER_STACK_KEYS.every((k) => selectedPricingKeys.includes(k));
        const bundleParam = breakdown.isAllBundle
          ? 'all'
          : isStarterSelected
          ? 'starter'
          : 'custom';
        const signupHref = `/signup?plan=trial&bundle=${bundleParam}&modules=${encodeURIComponent(
          selectedPricingKeys.join(',')
        )}&cycle=${billingCycle}&users=${encodeURIComponent(selectedUserTierId)}&storage=${encodeURIComponent(
          selectedStorageTierId
        )}`;

        return (
          <section id="pricing-section" className="py-12 scroll-mt-20 bg-neutral-50 border-t border-neutral-200">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                <div>
                  <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-amber-700 mb-0.5">
                    {FREE_TRIAL_DAYS}-Day Free Trial on Every Stack
                  </span>
                  <h2 className="text-2xl font-bold text-neutral-900 font-serif">
                    Transparent Module &amp; Bundle Pricing
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={applyStarterStack}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      isStarterSelected
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    Starter Stack (Inventory + Billing)
                  </button>
                  <button
                    type="button"
                    onClick={applyAllBundle}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      breakdown.isAllBundle
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    All Modules Bundle (-{ALL_BUNDLE_DISCOUNT_PCT}%)
                  </button>

                  <div className="inline-flex items-center bg-white border border-neutral-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        billingCycle === 'monthly' ? 'bg-amber-700 text-white' : 'text-neutral-600'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('yearly')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        billingCycle === 'yearly' ? 'bg-amber-700 text-white' : 'text-neutral-600'
                      }`}
                    >
                      Yearly (-{ANNUAL_DISCOUNT_PCT}%)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                <div className="lg:col-span-2 space-y-4">
                  {/* Compact Team Size & Storage Bar */}
                  <div className="bg-white border border-neutral-200 rounded-2xl p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5 shrink-0">
                        <Users className="w-3.5 h-3.5 text-amber-700" />
                        <span>Team Size</span>
                      </span>
                      <div className="inline-flex flex-wrap items-center bg-neutral-100 rounded-xl p-1 gap-1">
                        {userTiers.map((tier) => {
                          const active = selectedUserTierId === tier.id;
                          const price = billingCycle === 'yearly' ? tier.yearly_price : tier.monthly_price;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              onClick={() => setSelectedUserTierId(tier.id)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                                active
                                  ? 'bg-white text-neutral-900 shadow-xs ring-1 ring-neutral-200'
                                  : 'text-neutral-600 hover:text-neutral-900'
                              }`}
                            >
                              <span>{tier.label}</span>
                              <span className={`text-[10px] font-mono ${active ? 'text-amber-700 font-semibold' : 'text-neutral-400'}`}>
                                {Number(price) === 0 ? 'Free' : `+₹${Number(price).toLocaleString()}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5 shrink-0">
                        <HardDrive className="w-3.5 h-3.5 text-amber-700" />
                        <span>Storage</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {storageTiers.map((tier) => {
                          const active = selectedStorageTierId === tier.id;
                          const price = billingCycle === 'yearly' ? tier.yearly_price : tier.monthly_price;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              onClick={() => setSelectedStorageTierId(tier.id)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all cursor-pointer flex items-center gap-1.5 ${
                                active
                                  ? 'border-amber-700 bg-amber-50 text-amber-900'
                                  : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                              }`}
                            >
                              <span>{tier.label}</span>
                              <span className={`font-mono text-[10px] ${active ? 'text-amber-800 font-semibold' : 'text-neutral-400'}`}>
                                {Number(price) === 0 ? 'Included' : `₹${Number(price).toLocaleString()}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Compact 3-Column Module Chips */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {modulePricing.map((mod) => {
                    const isSelected = selectedPricingKeys.includes(mod.module_key);
                    const monthly = Number(mod.monthly_price || 0);
                    const displayPrice =
                      billingCycle === 'yearly'
                        ? Number(mod.yearly_price || 0) > 0 && Number(mod.yearly_price) < monthly * 12
                          ? Number(mod.yearly_price)
                          : Math.round(monthly * 12 * (1 - ANNUAL_DISCOUNT_PCT / 100))
                        : monthly;

                    return (
                      <button
                        key={mod.module_key}
                        type="button"
                        onClick={() => togglePricingKey(mod.module_key)}
                        className={`text-left bg-white rounded-xl px-3.5 py-2.5 border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected
                            ? 'border-amber-700 ring-1 ring-amber-700/20'
                            : 'border-neutral-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-neutral-900 truncate">
                            {mod.module_name}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-500 mt-0.5">
                            {monthly === 0
                              ? 'Included'
                              : `₹${displayPrice.toLocaleString()}/${billingCycle === 'yearly' ? 'yr' : 'mo'}`}
                          </div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-amber-700 border-amber-700 text-white'
                              : 'border-neutral-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                  </div>
                </div>

                {/* Live Savings & GST Breakdown Card */}
                <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3.5 lg:sticky lg:top-24">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-neutral-900">
                      {breakdown.isAllBundle
                        ? 'All Modules Bundle'
                        : isStarterSelected
                        ? 'Recommended Starter Stack'
                        : 'Custom Module Stack'}
                    </h3>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 font-medium">
                      {breakdown.selectedCount}/{breakdown.totalModuleCount} modules
                    </span>
                  </div>

                  <div className="space-y-2 text-xs pt-2 border-t border-neutral-100">
                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Modules Subtotal ({billingCycle})</span>
                      <span className="font-mono font-medium text-neutral-900">
                        ₹{breakdown.rawPeriodSubtotal.toLocaleString()}
                      </span>
                    </div>

                    {breakdown.bundleDiscount > 0 && (
                      <div className="flex items-center justify-between text-emerald-700">
                        <span>All-Module Bundle Discount ({ALL_BUNDLE_DISCOUNT_PCT}%)</span>
                        <span className="font-mono font-medium">
                          -₹{breakdown.bundleDiscount.toLocaleString()}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Team Tier ({activeUserTier?.label || '1 User'})</span>
                      <span className="font-mono font-medium text-neutral-900">
                        {breakdown.userTierCost === 0 ? 'Included' : `₹${breakdown.userTierCost.toLocaleString()}`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Storage ({activeStorageTier?.label || '5 GB Starter'})</span>
                      <span className="font-mono font-medium text-neutral-900">
                        {breakdown.storageTierCost === 0 ? 'Included' : `₹${breakdown.storageTierCost.toLocaleString()}`}
                      </span>
                    </div>

                    {breakdown.annualSavings > 0 && (
                      <div className="flex items-center justify-between text-emerald-700">
                        <span>Annual Plan Savings</span>
                        <span className="font-mono font-medium">
                          Save ₹{breakdown.annualSavings.toLocaleString()}/yr
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Taxable Subtotal</span>
                      <span className="font-mono font-medium text-neutral-900">
                        ₹{breakdown.afterDiscount.toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-neutral-600">
                      <span>+ 18% GST</span>
                      <span className="font-mono font-medium text-neutral-900">
                        ₹{breakdown.gstAmount.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-200">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-semibold text-neutral-700">
                        Total (incl. 18% GST)
                      </span>
                      <span className="text-2xl font-bold text-neutral-900 font-mono">
                        ₹{breakdown.grandTotal.toLocaleString()}
                        <span className="text-xs font-normal text-neutral-500">
                          /{billingCycle === 'yearly' ? 'yr' : 'mo'}
                        </span>
                      </span>
                    </div>
                    {billingCycle === 'yearly' && (
                      <p className="text-[11px] text-neutral-500 text-right mt-0.5">
                        Effective ₹{breakdown.monthlyEquivalent.toLocaleString()}/mo + GST (₹{breakdown.monthlyEquivalentWithGst.toLocaleString()}/mo incl. GST)
                      </p>
                    )}
                  </div>

                  <Link
                    to={signupHref}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Start {FREE_TRIAL_DAYS}-Day Free Trial</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <p className="text-[11px] text-center text-neutral-400">
                    ₹0 due today. Full {FREE_TRIAL_DAYS}-day trial before any billing.
                  </p>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Guided Demo / Sample Showroom Walkthrough Modal */}
      {isDemoModalOpen && (() => {
        const activeDemo = DEMO_TABS.find((t) => t.id === demoTab) || DEMO_TABS[0];
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setIsDemoModalOpen(false)}>
            <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                    Interactive Sample Workspace
                  </span>
                  <h3 className="text-sm font-semibold text-neutral-900">
                    Guided Demo — Royal Heritage Jewellers (Sample Data)
                  </h3>
                </div>
                <button type="button" onClick={() => setIsDemoModalOpen(false)} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 pt-3 border-b border-neutral-100 flex flex-wrap gap-2">
                {DEMO_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDemoTab(t.id)}
                    className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                      demoTab === t.id
                        ? 'border-amber-700 text-amber-800'
                        : 'border-transparent text-neutral-500 hover:text-neutral-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <h4 className="text-base font-semibold text-neutral-900">{activeDemo.title}</h4>
                  <p className="text-xs text-neutral-500 font-mono mt-0.5">{activeDemo.sku}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeDemo.metrics.map((m) => (
                    <div key={m.k} className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                      <span className="text-[11px] text-neutral-500 block">{m.k}</span>
                      <span className="text-xs font-semibold text-neutral-900 mt-0.5 block">{m.v}</span>
                    </div>
                  ))}
                </div>

                <p className="text-xs text-neutral-600 leading-relaxed">{activeDemo.note}</p>
              </div>

              <div className="px-5 py-3.5 bg-neutral-50 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-neutral-500">
                  Ready to try with your own boutique?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsDemoModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium text-neutral-700 cursor-pointer"
                  >
                    Close
                  </button>
                  <Link
                    to="/signup?plan=trial&bundle=all"
                    className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <span>Start {FREE_TRIAL_DAYS}-Day Free Trial</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <PublicFooter />
    </div>
  );
};
