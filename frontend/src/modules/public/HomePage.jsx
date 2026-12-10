import React, { useEffect } from 'react';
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
} from 'lucide-react';
import { PublicNavbar } from './PublicNavbar.jsx';
import { PublicFooter } from './PublicFooter.jsx';
import { PRODUCTS_DATA } from '../../data/productsData.js';

export const HomePage = ({ scrollTo }) => {
  const location = useLocation();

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

      {/* Products Section */}
      <section id="products-section" className="py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 font-serif">
              Seven Modular Applications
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

      <PublicFooter />
    </div>
  );
};
