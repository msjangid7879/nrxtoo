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
} from 'lucide-react';
import { PublicNavbar } from './PublicNavbar.jsx';
import { PublicFooter } from './PublicFooter.jsx';
import { PRODUCTS_DATA } from '../../data/productsData.js';

export const HomePage = ({ scrollTo }) => {
  const location = useLocation();
  const [activeSlug, setActiveSlug] = useState(PRODUCTS_DATA[0]?.slug || 'shop-inventory');
  const [modulePricing, setModulePricing] = useState([]);
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'yearly'
  const stripRef = useRef(null);

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
    fetch(`${apiBase}/module-pricing`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.pricing)) setModulePricing(res.pricing);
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
      default:
        return <Gem className="w-5 h-5" />;
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
      <PublicNavbar />

      {/* Minimalist Hero */}
      <section className="bg-white border-b border-neutral-200 py-20 lg:py-28">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
            Jewellery & Gemstone Operating Suite
          </p>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 font-serif tracking-tight leading-tight">
            Focused software for fine jewellery showrooms and gemstone ateliers.
          </h1>

          <p className="text-base sm:text-lg text-neutral-500 max-w-2xl mx-auto leading-relaxed">
            Unite hallmark HUID inventory, user and role administration, Senior/Junior HR management, VIP client catalogues, custom process flows (FMS), GST invoicing, and your online storefront in one clean workspace.
          </p>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/signup"
              className="w-full sm:w-auto px-7 py-3 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <span>Register Boutique & Account</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <Link
              to="/login"
              className="w-full sm:w-auto px-7 py-3 bg-white hover:bg-neutral-50 text-neutral-800 font-medium text-xs rounded-xl border border-neutral-200 transition-colors"
            >
              Sign In with User ID
            </Link>
          </div>
        </div>
      </section>

      {/* NRXTOO Includes: Interactive Module Strip */}
      <section className="py-10 bg-neutral-50/70 border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              NRXTOO includes:
            </span>
            <div className="flex items-center gap-1.5 sm:hidden">
              <button
                type="button"
                onClick={() => stripRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
                className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-600 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stripRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
                className="p-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-600 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Horizontal Icon Row */}
          <div
            ref={stripRef}
            className="flex items-center justify-between gap-2 overflow-x-auto pb-2 no-scrollbar"
          >
            {PRODUCTS_DATA.map((prod) => {
              const isActive = activeSlug === prod.slug;
              return (
                <button
                  key={prod.slug}
                  type="button"
                  onMouseEnter={() => setActiveSlug(prod.slug)}
                  onClick={() => setActiveSlug(prod.slug)}
                  className={`flex flex-col items-center gap-2 px-3 py-2.5 rounded-xl min-w-[92px] transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white border border-amber-700/40 shadow-xs text-amber-700'
                      : 'text-neutral-500 hover:text-neutral-900 hover:bg-white/60 border border-transparent'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                    isActive ? 'bg-amber-50 text-amber-700' : 'bg-white border border-neutral-200 text-neutral-700'
                  }`}>
                    {getProductIcon(prod.iconName || prod.icon)}
                  </div>
                  <span className="text-[11px] font-medium whitespace-nowrap">
                    {prod.shortTitle || prod.title || prod.name}
                  </span>
                </button>
              );
            })}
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
          <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 font-serif">
            Set up your boutique workspace in minutes
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 max-w-lg mx-auto">
            Register as a Shop Owner or sign in with your staff User ID to enter the showroom launcher.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              to="/signup"
              className="w-full sm:w-auto px-7 py-3 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl transition-colors"
            >
              Register Boutique & Account
            </Link>
            <Link
              to="/login"
              className="w-full sm:w-auto px-7 py-3 bg-white hover:bg-neutral-50 text-neutral-800 font-medium text-xs rounded-xl border border-neutral-200 transition-colors"
            >
              Sign In
            </Link>
          </div>
        </div>
      </section>

      {/* Module-Wise Pricing Section */}
      {modulePricing.length > 0 && (
        <section id="pricing-section" className="py-16 bg-neutral-50 border-t border-neutral-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 font-serif">
                  Module-Wise Pricing
                </h2>
                <p className="text-sm text-neutral-500 mt-1">
                  Pay only for the modules your jewellery showroom or atelier needs.
                </p>
              </div>
              <div className="inline-flex items-center bg-white border border-neutral-200 rounded-xl p-1 self-start">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                    billingCycle === 'monthly' ? 'bg-amber-700 text-white' : 'text-neutral-600'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                    billingCycle === 'yearly' ? 'bg-amber-700 text-white' : 'text-neutral-600'
                  }`}
                >
                  Yearly
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {modulePricing.map((mod) => {
                const price = billingCycle === 'yearly' ? Number(mod.yearly_price || 0) : Number(mod.monthly_price || 0);
                return (
                  <div key={mod.module_key} className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-neutral-900">{mod.module_name}</h3>
                      <p className="text-xs text-neutral-500 mt-1">{mod.description}</p>
                    </div>
                    <div className="pt-3 border-t border-neutral-100 flex items-baseline justify-between">
                      <span className="text-lg font-semibold text-neutral-900 font-mono">
                        {price === 0 ? 'Included' : `₹${price.toLocaleString()}`}
                      </span>
                      {price > 0 && (
                        <span className="text-[11px] text-neutral-400">
                          /{billingCycle === 'yearly' ? 'year' : 'month'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <PublicFooter />
    </div>
  );
};
