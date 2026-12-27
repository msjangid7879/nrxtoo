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
  Factory,
  MessageSquare,
  UserCheck,
  Boxes,
  BadgeCheck,
  ClipboardList,
  Building2,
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
    id: 'production',
    label: 'Manufacturing & Costing',
    title: 'Multi-Job Costing Vr #COSTING-2339',
    sku: 'Jobs #10904, #10905 • CAD → Setting → QC → Costing',
    metrics: [
      { k: 'Locked Order / SKU', v: 'BGP-1160 • 14K Gold (Fine 58.5%)' },
      { k: 'Gross / Net Wt', v: '3.490g / 2.068g (Dia 0.44ct + CS 6.67ct)' },
      { k: 'Prod. Loss / Ghat', v: '0.366g (Within 12% Threshold)' },
      { k: 'Inventory Sync', v: 'Atomic PRODUCTION IN (Idempotent)' },
    ],
    note: 'Select pending completed job cards via Show Detail, adjust floor variance, and post finished stock atomically into Inventory.',
  },
  {
    id: 'inventory',
    label: 'SKU & BOM / Vault',
    title: '22K Royal Kundan Bridal Necklace',
    sku: 'JWL-GLD-408 • Shared SKU & Design Master',
    metrics: [
      { k: 'HUID Hallmark', v: 'HA7912 (Verified)' },
      { k: 'Gross / Net Wt', v: '48.200g / 42.600g' },
      { k: 'Stone & Comp BOM', v: '28.00 ct Polki + Gold Clasp Finding' },
      { k: 'Multi-Vault Bucket', v: 'MAIN_VAULT / SHOWROOM Transfer' },
    ],
    note: 'Shared SKU & BOM master powers Manufacturing orders, Costing specs, Barcode/RFID stock audits, and expiring B2B catalogues.',
  },
  {
    id: 'clients',
    label: 'Client Passport & Billing',
    title: 'Client Code CL-1042 • Tax Invoice & Passport',
    sku: 'HSN 7113 • 3% GST + Masked Staff View',
    metrics: [
      { k: 'Client Identity', v: 'Masked as CL-1042 for Staff (Admin Toggle)' },
      { k: 'Unified Buyer Account', v: 'Online Cart + Offline Purchases + Custom Orders' },
      { k: 'CGST + SGST / E-Way', v: '3% Jewellery GST + Approval Challan' },
      { k: 'Payment Collection', v: 'Razorpay Shop Checkout (Encrypted Keys)' },
    ],
    note: 'Online and offline buyers share one Client Passport per tenant with granular RBAC controls and masked internal workflows.',
  },
  {
    id: 'storefront',
    label: 'Online Commerce',
    title: 'nrxtoo.com/shop/bhavyagems',
    sku: 'Fixed Platform Storefront + Custom Design Portal',
    metrics: [
      { k: 'Storefront Theme', v: 'Locked Platform Default (ERP Theme Isolated)' },
      { k: 'Published Inventory', v: 'Real-Time Stock + Exclusive Client SKUs' },
      { k: 'Custom Requests', v: 'Reference Uploads & Quotation Sync' },
      { k: 'Marketplace Ready', v: 'Architected for Multi-Vendor Evolution' },
    ],
    note: 'Keep your public storefront clean on platform styling while customizing your internal ERP workspace theme freely.',
  },
];

const AUDIENCE_HIGHLIGHT_SLUGS = {
  manufacturers: ['production', 'shop-inventory', 'flow-chart-management', 'hr-management', 'admin-panel', 'files'],
  wholesalers: ['clients-portal', 'accounting-billing', 'shop-inventory', 'production', 'chats', 'admin-panel'],
  showrooms: ['shop-inventory', 'accounting-billing', 'ecommerce', 'clients-portal', 'hr-management', 'family'],
};

const MODULE_CARD_META = {
  'shop-inventory': {
    summary: 'Hallmarked vaults, Barcode/RFID stock audits, 4-location transfers, loose stone parcels & isolated Old Gold intake.',
    bullets: ['Barcode/RFID stock audits & multi-vault transfers', 'Loose melee parcels & isolated Old Gold bucket', 'Weighing Scale bridge & Design Master'],
  },
  production: {
    summary: 'Shared SKU & BOM master, multi-job Ready Costing with Show Detail picker, locked order specs & atomic Inventory-IN.',
    bullets: ['Multi-job Ready Costing + Show Detail picker', 'Locked order/SKU specs & atomic PRODUCTION IN', 'Karigar WIP stages, ghat loss & refinery recovery'],
  },
  'clients-portal': {
    summary: 'Unified online & offline Client Passport accounts, expiring B2B catalogue links & role-based client_code masking.',
    bullets: ['Unified online/offline Client Passport history', 'Staff client_code masking & portal credentials', 'Expiring filtered private catalogue links'],
  },
  'admin-panel': {
    summary: 'Per-module and per-tab Read/Create/Update/Delete RBAC paired with dropdown-first Masters Registry across the ERP.',
    bullets: ['Per-module & per-tab CRUD permission matrix', 'Centralized dropdown-first Masters Registry', 'Strict per-shop tenant isolation & User ID logins'],
  },
  'hr-management': {
    summary: 'Deduplicated attendance, shift grace/OT rules, monthly Muster Roll, Indian EPF/ESI/PT payroll & split-pane HR dashboard.',
    bullets: ['Deduplicated attendance, shifts, grace & OT math', 'Indian EPF/ESI/PT statutory payroll & slips', 'Chats-style split-pane HR queue & analytics'],
  },
  'accounting-billing': {
    summary: 'GST vouchers, delivery challans, E-Way readiness, HSN schedules, party ledgers, Razorpay billing & Super Admin quotas.',
    bullets: ['GST vouchers (CGST/SGST/IGST), challans & E-Way', 'Export HSN schedules & real-time party ledgers', 'Razorpay platform subscriptions & quota billing'],
  },
  ecommerce: {
    summary: 'Fixed-theme online showroom storefront with customer accounts, Razorpay checkout & roadmap for multi-vendor commerce.',
    bullets: ['Locked platform storefront (isolated from ERP theme)', 'AES-encrypted shop-level Razorpay checkout', 'Customer Account portal & multi-vendor roadmap'],
  },
  'flow-chart-management': {
    summary: 'Custom checklists, branching stages, SLA timers & real-time bottleneck alerts tailored to jewellery teams.',
    bullets: ['Custom checklists & conditional stage branching', 'SLA timers & overdue escalation tracking', 'Zero-mutation read-only job ledger sync'],
  },
  family: {
    summary: 'Mobile + PIN self-service portal for showroom and bench teams synced live with HR attendance, leaves & My Chats.',
    bullets: ['Mobile + PIN multi-shop employee login', 'Daily check-in/out synced with HR Muster Roll', 'Leave, gatepass requests & embedded My Chats'],
  },
  chats: {
    summary: 'Policy-controlled internal team channels and client escalation messaging with SKU, job & invoice reference tagging.',
    bullets: ['Configurable employee/client DM boundaries', 'Inline SKU, job-card & invoice references', 'Client escalation flagging for Admin review'],
  },
  files: {
    summary: 'Persistent volume/cloud media vault scoped per shop with plan storage quota tracking & 1-click asset reuse.',
    bullets: ['Per-shop folder isolation & plan storage quotas', 'Used vs. plan limit visibility in Files & Settings', '1-click picker across BOM, Inventory & Profile'],
  },
};

const END_TO_END_FLOW = [
  {
    step: '01',
    title: 'SKU & BOM',
    subtitle: 'Master weights, stones, components, wastage & design media',
    icon: Boxes,
  },
  {
    step: '02',
    title: 'Order & Job Cards',
    subtitle: 'Client-coded orders routed across CAD, Casting, Setting & QC',
    icon: ClipboardList,
  },
  {
    step: '03',
    title: 'Costing & Inventory IN',
    subtitle: 'Multi-job completed picker, locked specs & atomic stock posting',
    icon: Factory,
  },
  {
    step: '04',
    title: 'Client Passport & Billing',
    subtitle: 'Unified history, Razorpay checkout, GST vouchers & e-way',
    icon: BadgeCheck,
  },
];

const WHO_ITS_FOR_SEGMENTS = [
  {
    id: 'manufacturers',
    label: 'Manufacturers',
    icon: Factory,
    headline: 'Karigar floor control from BOM recipe to multi-job costing',
    summary:
      'Standardize SKU & BOM weights, issue raw stones/metals strictly from Inventory, enforce QC gates, cost completed batches in Show Detail, and recover fine gold from melting loss.',
  },
  {
    id: 'wholesalers',
    label: 'Wholesalers',
    icon: Building2,
    headline: 'Privacy-first B2B catalogues, job-work dispatch & multi-vault stock',
    summary:
      'Share expiring private catalogues to buyers, mask internal client identities with client_code, issue approval/job-work challans with HSN exports, and transfer stock across vaults cleanly.',
  },
  {
    id: 'showrooms',
    label: 'Showrooms & Boutiques',
    icon: Gem,
    headline: 'Barcode/RFID vault accuracy, Old Gold exchange & Razorpay storefront',
    summary:
      'Run rapid vault audits, keep Old Gold isolated from fresh HUID stock, give buyers one unified online/offline Client Passport, accept Razorpay payments, and manage showroom payroll.',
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
  const [demoTab, setDemoTab] = useState('production');
  const [selectedAudience, setSelectedAudience] = useState('manufacturers');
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
    document.title = 'NRXTOO — All-in-One Jewellery ERP, Manufacturing & Commerce Solution';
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
      case 'Factory':
        return <Factory className="w-5 h-5" />;
      case 'MessageSquare':
        return <MessageSquare className="w-5 h-5" />;
      case 'UserCheck':
        return <UserCheck className="w-5 h-5" />;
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
      <section className="relative overflow-hidden bg-white border-b border-neutral-200 pt-12 pb-14 lg:pt-16 lg:pb-16">
        <div className="pointer-events-none absolute inset-x-0 -top-24 h-72 bg-gradient-to-b from-amber-50/70 via-amber-50/20 to-transparent" />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>All-in-One Jewellery ERP, Manufacturing &amp; Commerce • {FREE_TRIAL_DAYS}-Day Free Trial</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 font-serif tracking-tight leading-tight">
            All-in-One Jewellery ERP, Manufacturing &amp; Commerce Solution.
          </h1>

          <p className="text-base sm:text-lg text-neutral-500 max-w-3xl mx-auto leading-relaxed">
            Built for jewellery manufacturers, job-work karigar units, wholesalers, showrooms, and boutiques. Unite SKU &amp; BOM masters, multi-job ready costing, Client Passport privacy, granular RBAC, GST billing, HR payroll, Razorpay checkout, and your online storefront in one tenant-isolated suite.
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
              <span>Interactive Workflow Demo</span>
            </button>

            <Link
              to="/login"
              className="w-full sm:w-auto px-6 py-3 bg-white hover:bg-neutral-50 text-neutral-800 font-medium text-xs rounded-xl border border-neutral-200 transition-colors"
            >
              Sign In with User ID
            </Link>
          </div>
          <p className="text-[11px] text-neutral-400">
            Full access to all 11 modules for {FREE_TRIAL_DAYS} days. Configure ERP workflows for manufacturing factories, wholesale desks, or retail storefronts — with fixed platform storefront styling.
          </p>

          {/* Compact Hardware & Precision Capabilities Strip */}
          <div className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-4xl mx-auto text-left">
            <div className="p-3.5 rounded-2xl bg-neutral-50/90 border border-neutral-200/90 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-neutral-900">Barcode/RFID &amp; Multi-Vault</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">Stock audits, loose stone parcels, vault transfers &amp; Old Gold bucket.</div>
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
                <Factory className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-neutral-900">Multi-Job Costing &amp; Refinery</div>
                <div className="text-[11px] text-neutral-500 mt-0.5">Pending job picker, locked order specs, ghat recovery &amp; atomic Inventory IN.</div>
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

      {/* End-to-End Jewellery Workflow + Unified 11-Module Suite */}
      <section id="products-section" className="py-14 lg:py-16 scroll-mt-24 bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
          {/* 4-Step End-to-End Workflow */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                  Connected Operations Pipeline
                </span>
                <h2 className="text-2xl font-bold text-neutral-900 font-serif mt-0.5">
                  One continuous workflow from raw bullion &amp; stones to client billing
                </h2>
              </div>
              <span className="text-[11px] text-neutral-500">
                Single source of truth across Inventory, Workshop &amp; Commerce
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {END_TO_END_FLOW.map((item, idx) => {
                const StepIcon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-9 h-9 rounded-xl bg-white border border-neutral-200 text-amber-700 flex items-center justify-center">
                        <StepIcon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-mono font-bold text-neutral-400">
                        STEP {item.step}
                      </span>
                    </div>
                    <div className="pt-1">
                      <div className="text-xs font-semibold text-neutral-900 flex items-center gap-1.5">
                        <span>{item.title}</span>
                        {idx < END_TO_END_FLOW.length - 1 && (
                          <ArrowRight className="w-3.5 h-3.5 text-amber-700 hidden lg:inline" />
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-1 leading-relaxed">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Who It's For Comparison Selector + Unified 11 Modular Applications */}
          <div className="space-y-6 pt-4 border-t border-neutral-100">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                  Unified 11-Module Suite &amp; Who It&apos;s For
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 font-serif mt-0.5">
                  Modular Applications
                </h2>
                <p className="text-xs sm:text-sm text-neutral-500 mt-1">
                  Every role, vault, workshop stage, and commerce workflow in one unified suite — select your business focus to highlight recommended modules.
                </p>
              </div>

              <div className="inline-flex flex-wrap items-center bg-neutral-100 rounded-xl p-1 gap-1 self-start shrink-0">
                {WHO_ITS_FOR_SEGMENTS.map((seg) => {
                  const SegIcon = seg.icon;
                  const active = selectedAudience === seg.id;
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => setSelectedAudience(seg.id)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-white text-neutral-900 shadow-xs ring-1 ring-amber-700/30'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <SegIcon className={`w-3.5 h-3.5 ${active ? 'text-amber-700' : 'text-neutral-500'}`} />
                      <span>{seg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {(() => {
              const activePersona =
                WHO_ITS_FOR_SEGMENTS.find((s) => s.id === selectedAudience) || WHO_ITS_FOR_SEGMENTS[0];
              const PersonaIcon = activePersona.icon;
              return (
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-700 text-white flex items-center justify-center shrink-0">
                      <PersonaIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                        Highlighted for {activePersona.label}
                      </div>
                      <h3 className="text-sm font-semibold text-neutral-900 mt-0.5">
                        {activePersona.headline}
                      </h3>
                      <p className="text-xs text-neutral-600 mt-1 max-w-3xl leading-relaxed">
                        {activePersona.summary}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/signup?plan=trial&bundle=all"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium shrink-0 self-start md:self-center"
                  >
                    <span>Start {FREE_TRIAL_DAYS}-Day Free Trial</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })()}

            {/* Unified 11 Modules Grid (Distinct Icons + Persona Highlighting) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {PRODUCTS_DATA.map((product) => {
                const isHighlighted = (AUDIENCE_HIGHLIGHT_SLUGS[selectedAudience] || []).includes(product.slug);
                const meta = MODULE_CARD_META[product.slug];
                const summaryText = meta?.summary || product.overview;
                const bullets = meta?.bullets || product.keyFeatures.slice(0, 3).map((kf) => kf.title);

                return (
                  <Link
                    key={product.slug}
                    to={`/products/${product.slug}`}
                    className={`group rounded-2xl border p-6 flex flex-col justify-between transition-all ${
                      isHighlighted
                        ? 'bg-white border-amber-700/60 ring-1 ring-amber-700/15 shadow-xs'
                        : 'bg-neutral-50/60 border-neutral-200 hover:bg-white hover:border-amber-700/40'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                            isHighlighted
                              ? 'bg-amber-50 text-amber-700 group-hover:bg-amber-700 group-hover:text-white'
                              : 'bg-neutral-100 text-neutral-800 group-hover:bg-amber-700 group-hover:text-white'
                          }`}
                        >
                          {getProductIcon(product.iconName)}
                        </div>
                        {isHighlighted && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                            Recommended
                          </span>
                        )}
                      </div>

                      <div>
                        <span className="text-[11px] font-medium text-neutral-400 block">
                          {product.category}
                        </span>
                        <h3 className="text-lg font-semibold text-neutral-900 group-hover:text-amber-700 transition-colors mt-0.5">
                          {product.title}
                        </h3>
                        <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">
                          {summaryText}
                        </p>
                      </div>

                      <ul className="space-y-1.5 pt-2.5 border-t border-neutral-100 text-xs text-neutral-600">
                        {bullets.slice(0, 3).map((b, i) => (
                          <li key={i} className="truncate">
                            • {b}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-5 pt-3.5 border-t border-neutral-100 flex items-center justify-between text-xs font-medium text-amber-700">
                      <span>Explore {product.title}</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </Link>
                );
              })}
            </div>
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
          <section id="pricing-section" className="py-14 scroll-mt-24 bg-neutral-50 border-t border-neutral-200">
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
                <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3.5 lg:sticky lg:top-24 z-10">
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
                    Guided Demo — Jewellery Manufacturing, Wholesale &amp; Commerce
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
                  Ready to launch for your manufacturing unit, wholesale desk, or showroom?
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
                    <span>Get Started Free</span>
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
