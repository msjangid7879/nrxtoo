import React, { useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Gem,
  Sparkles,
  ShieldCheck,
  Users,
  BookOpen,
  Receipt,
  ShoppingBag,
  GitBranch,
  ArrowRight,
  CheckCircle2,
  Lock,
  ChevronRight,
  Clock,
  Truck,
  FileText,
  BadgeCheck,
  TrendingUp,
  Globe,
  Sliders,
  Award,
  ArrowDownLeft,
  MessageSquare,
  Factory,
  FolderOpen,
  UserCheck,
} from 'lucide-react';
import { PublicNavbar } from './PublicNavbar.jsx';
import { PublicFooter } from './PublicFooter.jsx';
import { PRODUCTS_DATA } from '../../data/productsData.js';

export const ProductDetailPage = () => {
  const { moduleSlug } = useParams();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [moduleSlug]);

  const product = PRODUCTS_DATA.find((p) => p.slug === moduleSlug) || PRODUCTS_DATA[0];

  const getProductIcon = (name, cls = 'w-6 h-6') => {
    switch (name) {
      case 'Gem':
        return <Gem className={cls} />;
      case 'ShieldCheck':
        return <ShieldCheck className={cls} />;
      case 'Users':
        return <Users className={cls} />;
      case 'BookOpen':
        return <BookOpen className={cls} />;
      case 'Receipt':
        return <Receipt className={cls} />;
      case 'ShoppingBag':
        return <ShoppingBag className={cls} />;
      case 'GitBranch':
        return <GitBranch className={cls} />;
      case 'Factory':
        return <Factory className={cls} />;
      case 'MessageSquare':
        return <MessageSquare className={cls} />;
      case 'UserCheck':
        return <UserCheck className={cls} />;
      case 'FolderOpen':
        return <FolderOpen className={cls} />;
      default:
        return <Gem className={cls} />;
    }
  };

  const getFeatureIcon = (name) => {
    switch (name) {
      case 'Sparkles':
        return <Sparkles className="w-4 h-4" />;
      case 'Award':
        return <Award className="w-4 h-4" />;
      case 'ArrowDownLeft':
        return <ArrowDownLeft className="w-4 h-4" />;
      case 'FileText':
        return <FileText className="w-4 h-4" />;
      case 'Shield':
        return <ShieldCheck className="w-4 h-4" />;
      case 'BadgeCheck':
        return <BadgeCheck className="w-4 h-4" />;
      case 'Lock':
        return <Lock className="w-4 h-4" />;
      case 'MessageSquare':
        return <MessageSquare className="w-4 h-4" />;
      case 'TrendingUp':
        return <TrendingUp className="w-4 h-4" />;
      case 'Receipt':
        return <Receipt className="w-4 h-4" />;
      case 'Truck':
        return <Truck className="w-4 h-4" />;
      case 'Globe':
        return <Globe className="w-4 h-4" />;
      case 'ShoppingBag':
        return <ShoppingBag className="w-4 h-4" />;
      case 'Clock':
        return <Clock className="w-4 h-4" />;
      case 'Sliders':
        return <Sliders className="w-4 h-4" />;
      case 'ShieldCheck':
        return <ShieldCheck className="w-4 h-4" />;
      case 'Users':
        return <Users className="w-4 h-4" />;
      case 'GitBranch':
        return <GitBranch className="w-4 h-4" />;
      default:
        return <CheckCircle2 className="w-4 h-4" />;
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
      <PublicNavbar />

      <main className="flex-1">
        {/* Header */}
        <section className="bg-white border-b border-neutral-200 py-14">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <div className="flex items-center gap-2 text-xs text-neutral-400 mb-6">
              <Link to="/" className="hover:text-neutral-800">Home</Link>
              <span>/</span>
              <Link to="/#products" className="hover:text-neutral-800">Products</Link>
              <span>/</span>
              <span className="text-neutral-800 font-medium">{product.title}</span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-neutral-900 text-amber-400 flex items-center justify-center flex-shrink-0">
                  {getProductIcon(product.iconName, 'w-6 h-6')}
                </div>
                <div>
                  <span className="text-[11px] font-medium text-amber-700 uppercase tracking-wider block">
                    {product.category}
                  </span>
                  <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900 font-serif mt-1">
                    {product.title}
                  </h1>
                  <p className="text-sm text-neutral-500 mt-1.5 max-w-xl">
                    {product.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-start md:self-center">
                <Link
                  to="/login"
                  className="px-5 py-2.5 bg-white hover:bg-neutral-50 text-neutral-800 font-medium text-xs rounded-xl border border-neutral-200 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  className="px-5 py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <span>Register Shop</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-10 pt-8 border-t border-neutral-100">
              {(product.stats || []).map((st, i) => (
                <div key={i}>
                  <span className="text-[11px] text-neutral-400 block">{st.label}</span>
                  <span className="text-sm font-semibold text-neutral-900 mt-0.5 block">{st.value}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Overview & Features */}
        <section className="py-16 max-w-5xl mx-auto px-4 sm:px-6 space-y-14">
          <div className="space-y-3">
            <h2 className="text-xl font-bold text-neutral-900 font-serif">Overview</h2>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-3xl">
              {product.overview}
            </p>
          </div>

          <div className="space-y-5">
            <h2 className="text-xl font-bold text-neutral-900 font-serif">Key Capabilities</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(product.keyFeatures || []).map((kf, i) => (
                <div
                  key={i}
                  className="p-6 rounded-2xl bg-white border border-neutral-200 space-y-2.5"
                >
                  <div className="w-9 h-9 rounded-lg bg-neutral-100 text-neutral-800 flex items-center justify-center">
                    {getFeatureIcon(kf.icon)}
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-900">{kf.title}</h3>
                  <p className="text-xs text-neutral-500 leading-relaxed">{kf.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* How It Works */}
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-neutral-900 font-serif">How It Works</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(product.howItWorks || []).map((hw, i) => (
                <div
                  key={i}
                  className="p-5 rounded-2xl bg-white border border-neutral-200 space-y-2"
                >
                  <span className="text-xs font-mono font-semibold text-amber-700 block">
                    Step {hw.step}
                  </span>
                  <h4 className="text-sm font-semibold text-neutral-900">{hw.title}</h4>
                  <p className="text-xs text-neutral-500 leading-relaxed">{hw.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Specifications */}
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-neutral-900 font-serif">
              Standards & Specifications
            </h2>
            <div className="bg-white border border-neutral-200 rounded-2xl divide-y divide-neutral-100 text-xs">
              {(product.specifications || []).map((sp, i) => (
                <div
                  key={i}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                >
                  <span className="font-medium text-neutral-900 sm:w-1/3">{sp.spec}</span>
                  <span className="text-neutral-600 sm:w-2/3">{sp.detail}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Other Modules */}
          <div className="pt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">Other Modules</h3>
              <Link to="/#products" className="text-xs font-medium text-amber-700 hover:underline">
                View All &rarr;
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {PRODUCTS_DATA.filter((p) => p.slug !== product.slug).map((other) => (
                <Link
                  key={other.slug}
                  to={`/products/${other.slug}`}
                  className="p-4 rounded-xl bg-white border border-neutral-200 hover:border-amber-700/40 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-700 flex items-center justify-center flex-shrink-0">
                      {getProductIcon(other.iconName, 'w-4 h-4')}
                    </div>
                    <span className="text-xs font-medium text-neutral-900 truncate">
                      {other.title}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
};
