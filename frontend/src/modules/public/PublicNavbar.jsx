import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Gem,
  ChevronDown,
  Users,
  BookOpen,
  Receipt,
  ShoppingBag,
  ShieldCheck,
  GitBranch,
  ArrowRight,
  Menu,
  X,
  FolderOpen,
  Factory,
  MessageSquare,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { PRODUCTS_DATA } from '../../data/productsData.js';

export const PublicNavbar = ({ isLanding = false }) => {
  const [isProductsDropdownOpen, setIsProductsDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { token } = useAuth();

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsProductsDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsProductsDropdownOpen(false);
      }
    };
    if (isProductsDropdownOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProductsDropdownOpen]);

  const scrollToLandingSection = (sectionId, hashPath) => {
    setIsProductsDropdownOpen(false);
    setIsMobileMenuOpen(false);

    if (location.pathname === '/' || location.pathname === '/products') {
      const section = document.getElementById(sectionId);
      if (section) {
        section.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    navigate(hashPath);
  };

  const handleProductsClick = (e) => {
    e.preventDefault();
    scrollToLandingSection('products-section', '/#products');
  };

  const handlePricingClick = (e) => {
    e.preventDefault();
    scrollToLandingSection('pricing-section', '/#pricing');
  };

  const getProductIcon = (name) => {
    switch (name) {
      case 'Gem':
        return <Gem className="w-4 h-4" />;
      case 'ShieldCheck':
        return <ShieldCheck className="w-4 h-4" />;
      case 'Users':
        return <Users className="w-4 h-4" />;
      case 'BookOpen':
        return <BookOpen className="w-4 h-4" />;
      case 'Receipt':
        return <Receipt className="w-4 h-4" />;
      case 'ShoppingBag':
        return <ShoppingBag className="w-4 h-4" />;
      case 'GitBranch':
        return <GitBranch className="w-4 h-4" />;
      case 'Factory':
        return <Factory className="w-4 h-4" />;
      case 'MessageSquare':
        return <MessageSquare className="w-4 h-4" />;
      case 'UserCheck':
        return <UserCheck className="w-4 h-4" />;
      case 'FolderOpen':
        return <FolderOpen className="w-4 h-4" />;
      default:
        return <Gem className="w-4 h-4" />;
    }
  };

  return (
    <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-xs border-b border-neutral-200 text-neutral-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-neutral-900 text-white flex items-center justify-center">
              <Gem className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-wide text-neutral-900 font-serif block leading-none">
                NRXTOO
              </span>
              <span className="text-[11px] text-neutral-500">
                Jewellery & Stones Suite
              </span>
            </div>
          </Link>

          {/* Center Navigation */}
          <div className="hidden md:flex items-center gap-1 rounded-full bg-neutral-100/80 border border-neutral-200/80 p-1">
            <Link
              to="/"
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                location.pathname === '/'
                  ? 'bg-white text-neutral-900 shadow-2xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Home
            </Link>

            <div ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setIsProductsDropdownOpen(!isProductsDropdownOpen)}
                className={`flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  location.pathname.startsWith('/products') || isProductsDropdownOpen
                    ? 'bg-white text-neutral-900 shadow-2xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <span>Products</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    isProductsDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isProductsDropdownOpen && (
                <div className="fixed left-0 right-0 top-16 bg-white border-b border-neutral-200 shadow-lg z-50">
                  <div className="max-w-6xl mx-auto grid grid-cols-12">
                    {/* Left: 3-column grid of all 8 modules */}
                    <div className="col-span-9 p-6">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 px-2">
                        NRXTOO Suite Modules
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {PRODUCTS_DATA.map((prod) => (
                          <Link
                            key={prod.slug}
                            to={`/products/${prod.slug}`}
                            onClick={() => setIsProductsDropdownOpen(false)}
                            className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-neutral-50 transition-colors group"
                          >
                            <div className="w-8 h-8 rounded-lg bg-neutral-100 group-hover:bg-amber-50 text-neutral-700 group-hover:text-amber-700 flex items-center justify-center flex-shrink-0 transition-colors">
                              {getProductIcon(prod.iconName)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-neutral-900 group-hover:text-amber-700 transition-colors">
                                {prod.title || prod.name}
                              </div>
                              <p className="text-[11px] text-neutral-500 line-clamp-1 mt-0.5">
                                {prod.tagline}
                              </p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>

                    {/* Right Sidebar */}
                    <div className="col-span-3 bg-[#f8f9fa] border-l border-neutral-200 p-6 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                            Quick Links
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsProductsDropdownOpen(false)}
                            aria-label="Close menu"
                            className="p-1 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="space-y-2 text-xs">
                          <button
                            type="button"
                            onClick={handleProductsClick}
                            className="block w-full text-left py-1.5 font-medium text-neutral-700 hover:text-amber-700 cursor-pointer"
                          >
                            Overview
                          </button>
                          <button
                            type="button"
                            onClick={handleProductsClick}
                            className="block w-full text-left py-1.5 font-medium text-neutral-700 hover:text-amber-700 cursor-pointer"
                          >
                            View All Modules
                          </button>
                          <Link
                            to="/signup"
                            onClick={() => setIsProductsDropdownOpen(false)}
                            className="block py-1.5 font-medium text-neutral-700 hover:text-amber-700"
                          >
                            Register Shop
                          </Link>
                          <Link
                            to={token ? '/dashboard' : '/login'}
                            onClick={() => setIsProductsDropdownOpen(false)}
                            className="block py-1.5 font-medium text-amber-700 hover:text-amber-800"
                          >
                            {token ? 'Open Master Dashboard →' : 'Sign In →'}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleProductsClick}
              className="px-3.5 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 transition-colors cursor-pointer"
            >
              Modules
            </button>

            <button
              type="button"
              onClick={handlePricingClick}
              className="px-3.5 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 transition-colors cursor-pointer"
            >
              Pricing
            </button>
          </div>

          {/* Right Actions */}
          <div className="hidden sm:flex items-center gap-1.5">
            {token ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl transition-colors"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : isLanding ? (
              <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-neutral-50 border border-neutral-200">
                <Link
                  to="/login"
                  className="px-3 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:bg-white rounded-lg transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup?plan=trial&bundle=all"
                  className="px-3 py-1.5 text-xs font-medium text-neutral-900 bg-white border border-neutral-200 hover:border-amber-700/50 hover:text-amber-800 rounded-lg transition-colors"
                >
                  Register Shop
                </Link>
              </div>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100 rounded-xl transition-colors"
                >
                  Sign In
                </Link>

                <Link
                  to="/signup"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl transition-colors"
                >
                  <span>Register Shop</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <div className="flex md:hidden items-center">
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="md:hidden bg-white border-b border-neutral-200 px-4 py-4 space-y-3">
          <Link
            to="/"
            onClick={() => setIsMobileMenuOpen(false)}
            className="block text-xs font-medium text-neutral-800"
          >
            Home
          </Link>

          <button
            type="button"
            onClick={handlePricingClick}
            className="block text-xs font-medium text-neutral-700 hover:text-amber-700 cursor-pointer"
          >
            Pricing
          </button>

          <div className="pt-2 border-t border-neutral-100 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 block">
              Products
            </span>
            {PRODUCTS_DATA.map((prod) => (
              <Link
                key={prod.slug}
                to={`/products/${prod.slug}`}
                onClick={() => setIsMobileMenuOpen(false)}
                className="block py-1.5 text-xs font-medium text-neutral-700 hover:text-amber-700"
              >
                {prod.title}
              </Link>
            ))}
          </div>

          <div className="pt-3 border-t border-neutral-100 space-y-2">
            {token ? (
              <Link
                to="/dashboard"
                onClick={() => setIsMobileMenuOpen(false)}
                className="w-full py-2.5 bg-amber-700 text-white font-medium text-xs rounded-xl flex items-center justify-center gap-1.5"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="w-full py-2.5 border border-neutral-200 text-neutral-800 font-medium text-xs rounded-xl flex items-center justify-center"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="w-full py-2.5 bg-amber-700 text-white font-medium text-xs rounded-xl flex items-center justify-center gap-1.5"
                >
                  <span>Register Shop</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
};
