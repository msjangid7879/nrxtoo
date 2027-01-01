import React, { useEffect, useState } from 'react';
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
  ArrowDown,
  CheckCircle2,
  Check,
  Copy,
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
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [copiedRoute, setCopiedRoute] = useState('');

  const product = PRODUCTS_DATA.find((p) => p.slug === moduleSlug) || PRODUCTS_DATA[0];
  const steps = Array.isArray(product.howItWorks) ? product.howItWorks : [];
  const routes = Array.isArray(product.routes) ? product.routes : [];

  useEffect(() => {
    window.scrollTo(0, 0);
    setActiveStepIdx(0);
    setCopiedRoute('');
    document.title = `${product.title} — NRXTOO Jewellery & Stones Suite`;
  }, [moduleSlug, product.title]);

  const handleCopyRoute = (routePath) => {
    if (!routePath) return;
    navigator.clipboard?.writeText(routePath).catch(() => {});
    setCopiedRoute(routePath);
    setTimeout(() => setCopiedRoute((cur) => (cur === routePath ? '' : cur)), 2000);
  };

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
      <PublicNavbar isLanding />

      <main className="flex-1">
        {/* Header */}
        <section className="bg-white border-b border-neutral-200 py-10 sm:py-12">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <div className="flex items-center gap-2 text-xs text-neutral-400 mb-5">
              <Link to="/" className="hover:text-neutral-800">Home</Link>
              <span>/</span>
              <Link to="/#products" className="hover:text-neutral-800">Products</Link>
              <span>/</span>
              <span className="text-neutral-800 font-medium">{product.title}</span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-neutral-900 text-amber-400 flex items-center justify-center shrink-0">
                  {getProductIcon(product.iconName, 'w-6 h-6')}
                </div>
                <div className="space-y-1.5">
                  <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium leading-none">
                    {product.category}
                  </span>
                  <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900 font-serif">
                    {product.title}
                  </h1>
                  <p className="text-sm text-neutral-500 max-w-xl leading-relaxed">
                    {product.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-start md:self-center shrink-0">
                <Link
                  to="/signup?plan=trial&bundle=all"
                  className="px-5 py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium text-xs rounded-xl flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <span>Start 14-Day Free Trial</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-neutral-100">
              {(product.stats || []).map((st, i) => (
                <div key={i} className="rounded-xl bg-neutral-50 border border-neutral-200/80 px-3.5 py-2.5">
                  <span className="text-[11px] text-neutral-400 block">{st.label}</span>
                  <span className="text-xs sm:text-sm font-semibold text-neutral-900 mt-0.5 block truncate">
                    {st.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Overview, Capabilities, Stepper & Specs */}
        <section className="py-10 sm:py-12 max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-neutral-900 font-serif">Overview</h2>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-3xl">
              {product.overview}
            </p>
          </div>

          {/* 2-Column Scannable Capability Grid with Short 1-Line Summaries */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-neutral-900 font-serif">Key Capabilities</h2>
              <span className="text-[11px] text-neutral-400 font-medium">
                {(product.keyFeatures || []).length} core capabilities
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(product.keyFeatures || []).map((kf, i) => {
                const oneLineSummary = kf.summary || kf.description || kf.detail || '';
                const fullTooltip = kf.description || kf.detail || kf.summary || '';
                return (
                  <div
                    key={i}
                    title={fullTooltip}
                    className="p-4 rounded-xl bg-white border border-neutral-200 flex items-center gap-3.5 hover:border-amber-700/40 transition-colors"
                  >
                    <div className="w-9 h-9 rounded-lg bg-neutral-50 border border-neutral-200 text-amber-700 flex items-center justify-center shrink-0">
                      {getFeatureIcon(kf.icon)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs sm:text-sm font-semibold text-neutral-900 truncate">
                        {kf.title}
                      </h3>
                      <p className="text-xs text-neutral-500 truncate mt-0.5">
                        {oneLineSummary}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Connected Horizontal (lg+) / Vertical (<lg) "How It Works" Stepper */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-neutral-900 font-serif">How It Works</h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Connected 4-stage data flow — select any step to inspect progression
                </p>
              </div>
              {steps.length > 1 && (
                <div className="inline-flex items-center gap-2">
                  <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-mono font-medium">
                    Step {steps[activeStepIdx]?.step || `0${activeStepIdx + 1}`} / 0{steps.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveStepIdx((prev) => (prev + 1) % steps.length)}
                    className="inline-flex items-center gap-1 h-7 px-3 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer transition-colors"
                  >
                    <span>Next Step</span>
                    <ArrowRight className="w-3 h-3 text-amber-700" />
                  </button>
                </div>
              )}
            </div>

            {/* Desktop Horizontal Connected Stepper */}
            <div className="hidden lg:block space-y-3" data-testid="how-it-works-desktop-stepper">
              {/* Connected Progress & Data-Flow Node Track */}
              <div className="grid grid-cols-4 items-center px-2">
                {steps.map((hw, idx) => {
                  const isActive = idx === activeStepIdx;
                  const isDone = idx < activeStepIdx;
                  const isLast = idx === steps.length - 1;
                  const connectorActive = idx < activeStepIdx;

                  return (
                    <div key={hw.step || idx} className="flex items-center">
                      <button
                        type="button"
                        onClick={() => setActiveStepIdx(idx)}
                        className={`w-9 h-9 rounded-full border font-mono text-xs font-semibold flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                          isActive
                            ? 'bg-amber-700 border-amber-700 text-white ring-4 ring-amber-100'
                            : isDone
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-white border-neutral-300 text-neutral-600 hover:border-amber-600'
                        }`}
                        aria-current={isActive ? 'step' : undefined}
                      >
                        {isDone ? <Check className="w-4 h-4" /> : hw.step}
                      </button>

                      {!isLast && (
                        <div className="flex-1 flex items-center px-2">
                          <div
                            className={`h-0.5 flex-1 rounded-full transition-colors ${
                              connectorActive ? 'bg-amber-700' : 'bg-neutral-200'
                            }`}
                          />
                          <span
                            className={`mx-1 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              connectorActive
                                ? 'bg-amber-50 border-amber-300 text-amber-700'
                                : 'bg-white border-neutral-200 text-neutral-400'
                            }`}
                            aria-hidden="true"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </span>
                          <div
                            className={`h-0.5 flex-1 rounded-full transition-colors ${
                              connectorActive ? 'bg-amber-700' : 'bg-neutral-200'
                            }`}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Connected Step Cards */}
              <div className="grid grid-cols-4 gap-3.5 items-stretch">
                {steps.map((hw, idx) => {
                  const isActive = idx === activeStepIdx;
                  const isDone = idx < activeStepIdx;
                  const nextStep = steps[idx + 1];
                  return (
                    <button
                      key={hw.step || idx}
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      className={`text-left p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all cursor-pointer h-full ${
                        isActive
                          ? 'bg-white border-amber-700/60 ring-1 ring-amber-700/15 shadow-xs'
                          : isDone
                          ? 'bg-white border-emerald-200/80 hover:border-emerald-300'
                          : 'bg-neutral-50/80 border-neutral-200 hover:bg-white hover:border-neutral-300'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-mono font-semibold text-amber-700">
                            STEP {hw.step}
                          </span>
                          <span
                            className={`inline-flex items-center h-5 px-2 rounded-full text-[10px] font-medium ${
                              isActive
                                ? 'bg-amber-50 border border-amber-200 text-amber-800'
                                : isDone
                                ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                                : 'bg-white border border-neutral-200 text-neutral-500'
                            }`}
                          >
                            {isActive ? 'Active Flow' : isDone ? 'Completed' : 'Next Stage'}
                          </span>
                        </div>
                        <h4 className="text-sm font-semibold text-neutral-900">{hw.title}</h4>
                        <p className="text-xs text-neutral-500 leading-relaxed">{hw.description}</p>
                      </div>

                      <div className="pt-2.5 border-t border-neutral-100 flex items-center justify-between text-[10px] font-mono text-neutral-400">
                        <span>{nextStep ? `Flows to ${nextStep.step}` : 'Synced Output'}</span>
                        {nextStep ? (
                          <ArrowRight className={`w-3 h-3 ${isActive ? 'text-amber-700' : 'text-neutral-400'}`} />
                        ) : (
                          <CheckCircle2 className={`w-3 h-3 ${isActive ? 'text-emerald-600' : 'text-neutral-400'}`} />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mobile / Tablet Vertical Connected Stepper */}
            <div className="lg:hidden space-y-0" data-testid="how-it-works-vertical-stepper">
              {steps.map((hw, idx) => {
                const isActive = idx === activeStepIdx;
                const isDone = idx < activeStepIdx;
                const isLast = idx === steps.length - 1;
                const nextStep = steps[idx + 1];

                return (
                  <div key={hw.step || idx} className="relative flex gap-3.5">
                    {/* Left Timeline Rail */}
                    <div className="flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => setActiveStepIdx(idx)}
                        className={`w-8 h-8 rounded-full border font-mono text-xs font-semibold flex items-center justify-center shrink-0 z-10 cursor-pointer transition-all ${
                          isActive
                            ? 'bg-amber-700 border-amber-700 text-white ring-4 ring-amber-100'
                            : isDone
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-white border-neutral-300 text-neutral-600'
                        }`}
                      >
                        {isDone ? <Check className="w-3.5 h-3.5" /> : hw.step}
                      </button>
                      {!isLast && (
                        <div className="flex-1 flex flex-col items-center py-1">
                          <div className={`w-0.5 flex-1 ${isDone ? 'bg-amber-700' : 'bg-neutral-200'}`} />
                          <ArrowDown className={`w-3 h-3 my-0.5 ${isDone ? 'text-amber-700' : 'text-neutral-300'}`} />
                          <div className={`w-0.5 flex-1 ${isDone ? 'bg-amber-700' : 'bg-neutral-200'}`} />
                        </div>
                      )}
                    </div>

                    {/* Step Card */}
                    <button
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      className={`flex-1 text-left p-4 rounded-2xl border mb-3 transition-all cursor-pointer ${
                        isActive
                          ? 'bg-white border-amber-700/60 ring-1 ring-amber-700/15 shadow-xs'
                          : isDone
                          ? 'bg-white border-emerald-200/80'
                          : 'bg-white border-neutral-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-semibold text-amber-700">
                          STEP {hw.step}
                        </span>
                        <span
                          className={`inline-flex items-center h-5 px-2 rounded-full text-[10px] font-medium ${
                            isActive
                              ? 'bg-amber-50 border border-amber-200 text-amber-800'
                              : isDone
                              ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                              : 'bg-neutral-50 border border-neutral-200 text-neutral-500'
                          }`}
                        >
                          {isActive ? 'Active Flow' : isDone ? 'Completed' : nextStep ? `→ ${nextStep.step}` : 'Final'}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-neutral-900 mt-1">{hw.title}</h4>
                      <p className="text-xs text-neutral-500 mt-1 leading-relaxed">{hw.description}</p>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tightened Standards & Specifications Key-Value Table with Copyable Route Pills */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-neutral-900 font-serif">
                Standards &amp; Specifications
              </h2>
              {copiedRoute && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium"
                >
                  <Check className="w-3 h-3" />
                  <span>Copied {copiedRoute}</span>
                </span>
              )}
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <tbody className="divide-y divide-neutral-100">
                  {routes.length > 0 && (
                    <tr>
                      <th
                        scope="row"
                        className="py-3 px-4 sm:px-5 font-medium text-neutral-700 bg-neutral-50/70 w-40 sm:w-56 align-middle"
                      >
                        Workspace Routes
                      </th>
                      <td className="py-3 px-4 sm:px-5">
                        <div className="flex flex-wrap items-center gap-2">
                          {routes.map((routePath) => {
                            const isCopied = copiedRoute === routePath;
                            return (
                              <button
                                key={routePath}
                                type="button"
                                onClick={() => handleCopyRoute(routePath)}
                                title={`Copy route ${routePath}`}
                                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border font-mono text-[11px] transition-colors cursor-pointer ${
                                  isCopied
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-neutral-50 border-neutral-200 text-neutral-800 hover:border-amber-700/50 hover:bg-amber-50/60 hover:text-amber-900'
                                }`}
                              >
                                <span>{routePath}</span>
                                {isCopied ? (
                                  <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                ) : (
                                  <Copy className="w-3 h-3 text-neutral-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  )}
                  {(product.specifications || []).map((sp, i) => (
                    <tr key={i}>
                      <th
                        scope="row"
                        className="py-3 px-4 sm:px-5 font-medium text-neutral-700 bg-neutral-50/70 w-40 sm:w-56 align-top"
                      >
                        {sp.spec}
                      </th>
                      <td className="py-3 px-4 sm:px-5 text-neutral-600 leading-relaxed">
                        {sp.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Other Modules */}
          <div className="pt-2 space-y-4">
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
                    <div className="w-8 h-8 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-700 flex items-center justify-center shrink-0">
                      {getProductIcon(other.iconName, 'w-4 h-4')}
                    </div>
                    <span className="text-xs font-medium text-neutral-900 truncate">
                      {other.title}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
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
