import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  FileText,
  Link2,
  Mail,
  Phone,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { PublicNavbar } from './PublicNavbar.jsx';
import { PublicFooter } from './PublicFooter.jsx';

const CALLOUT_STYLES = {
  amber: {
    container: 'bg-amber-50/70 border-amber-200/90 text-amber-950',
    iconWrap: 'bg-white border-amber-200 text-amber-700',
    title: 'text-amber-950',
    body: 'text-amber-900/90',
  },
  emerald: {
    container: 'bg-emerald-50/70 border-emerald-200/90 text-emerald-950',
    iconWrap: 'bg-white border-emerald-200 text-emerald-700',
    title: 'text-emerald-950',
    body: 'text-emerald-900/90',
  },
  slate: {
    container: 'bg-neutral-50 border-neutral-200 text-neutral-900',
    iconWrap: 'bg-white border-neutral-200 text-amber-700',
    title: 'text-neutral-900',
    body: 'text-neutral-700',
  },
};

export const LegalCallout = ({
  variant = 'slate',
  icon: Icon = ShieldCheck,
  title,
  children,
}) => {
  const styles = CALLOUT_STYLES[variant] || CALLOUT_STYLES.slate;
  return (
    <div className={`my-5 rounded-xl border p-4 sm:p-5 ${styles.container}`}>
      <div className="flex items-start gap-3.5">
        <div
          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${styles.iconWrap}`}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          {title && (
            <h3 className={`text-xs sm:text-sm font-semibold leading-snug ${styles.title}`}>
              {title}
            </h3>
          )}
          <div className={`text-xs sm:text-[13px] leading-relaxed space-y-2 ${styles.body}`}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LegalDocumentShell = ({
  badgeLabel,
  title,
  subtitle,
  activePage = 'privacy',
  legalConfig,
  sections = [],
}) => {
  const location = useLocation();
  const [activeSectionId, setActiveSectionId] = useState(sections[0]?.id || '');
  const [copiedAnchorId, setCopiedAnchorId] = useState('');

  useEffect(() => {
    document.title = `${title} — ${legalConfig.brandName || 'NRXTOO'}`;
  }, [title, legalConfig.brandName]);

  useEffect(() => {
    const hashId = String(location.hash || '').replace(/^#/, '');
    if (hashId && sections.some((s) => s.id === hashId)) {
      setActiveSectionId(hashId);
      setTimeout(() => {
        document.getElementById(hashId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
      setActiveSectionId(sections[0]?.id || '');
    }
  }, [activePage, location.hash, sections]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || sections.length === 0) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: '-96px 0px -65% 0px', threshold: 0.05 }
    );

    const nodes = sections
      .map((s) => document.getElementById(s.id))
      .filter(Boolean);
    nodes.forEach((node) => observer.observe(node));

    return () => observer.disconnect();
  }, [sections]);

  const jumpToSection = (sectionId) => {
    if (!sectionId) return;
    setActiveSectionId(sectionId);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (window?.history?.replaceState) {
      window.history.replaceState(null, '', `#${sectionId}`);
    }
  };

  const handleCopyAnchor = (sectionId) => {
    const url = `${window.location.origin}${location.pathname}#${sectionId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedAnchorId(sectionId);
    setTimeout(() => setCopiedAnchorId((cur) => (cur === sectionId ? '' : cur)), 2000);
    jumpToSection(sectionId);
  };

  const cleanPhoneHref = String(legalConfig.supportPhone || '').replace(/[^0-9+]/g, '');

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
      <PublicNavbar />

      {/* Document Header + Top Summary Strip */}
      <section className="bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-amber-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to NRXTOO Home</span>
            </Link>

            <div className="inline-flex items-center rounded-xl bg-neutral-100 border border-neutral-200/70 p-1 text-xs font-medium">
              <Link
                to="/privacy-policy"
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                  activePage === 'privacy'
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                <span>Privacy Policy</span>
              </Link>
              <Link
                to="/terms-of-service"
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                  activePage === 'terms'
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-amber-700" />
                <span>Terms of Service</span>
              </Link>
            </div>
          </div>

          <div className="space-y-3 max-w-3xl">
            <span className="inline-flex items-center h-6 px-3 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold uppercase tracking-wider">
              {badgeLabel}
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900 font-serif tracking-tight">
              {title}
            </h1>
            <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Top Summary Strip: Effective Date, Entity, Jurisdiction, Support Email/Phone */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2"
            data-testid="legal-summary-strip"
          >
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1">
              <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Effective Date</span>
              </span>
              <span className="text-xs font-semibold text-neutral-900 block">
                {legalConfig.effectiveDate}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1">
              <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Entity</span>
              </span>
              <span className="text-xs font-semibold text-neutral-900 block">
                {legalConfig.legalEntityName}
              </span>
              {legalConfig.registeredAddress && (
                <span className="text-[11px] text-neutral-500 block truncate">
                  {legalConfig.registeredAddress}
                </span>
              )}
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1">
              <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Jurisdiction</span>
              </span>
              <span className="text-xs font-semibold text-neutral-900 block leading-snug">
                {legalConfig.governingLawJurisdiction}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1">
              <span className="text-[11px] font-medium text-neutral-500 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Support Email / Phone</span>
              </span>
              <a
                href={`mailto:${legalConfig.legalEmail}`}
                className="text-xs font-semibold text-amber-700 hover:underline block truncate"
              >
                {legalConfig.legalEmail}
              </a>
              {legalConfig.supportPhone && (
                <a
                  href={`tel:${cleanPhoneHref.startsWith('+') ? cleanPhoneHref : `+91${cleanPhoneHref}`}`}
                  className="text-[11px] font-mono text-neutral-700 hover:text-amber-700 inline-flex items-center gap-1"
                >
                  <Phone className="w-3 h-3 text-neutral-400" />
                  <span>{legalConfig.supportPhone}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Documentation Body */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Mobile Sticky Jump Dropdown */}
        <div className="lg:hidden sticky top-16 z-20 -mx-4 px-4 py-3 mb-6 bg-neutral-50/95 backdrop-blur-xs border-b border-neutral-200">
          <label
            htmlFor="legal-mobile-jump"
            className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-500 mb-1"
          >
            Jump to Section
          </label>
          <div className="relative">
            <select
              id="legal-mobile-jump"
              value={activeSectionId}
              onChange={(e) => jumpToSection(e.target.value)}
              className="w-full appearance-none pl-3.5 pr-9 py-2.5 rounded-xl bg-white border border-neutral-200 text-xs font-medium text-neutral-900 focus:outline-none focus:border-amber-700"
            >
              {sections.map((sec, idx) => (
                <option key={sec.id} value={sec.id}>
                  {idx + 1}. {sec.title}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10 items-start">
          {/* Desktop Sticky TOC Sidebar */}
          <aside
            className="hidden lg:block lg:col-span-3 lg:sticky lg:top-24 bg-white border border-neutral-200 rounded-2xl p-5 space-y-4"
            aria-label="Table of contents"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Contents
              </h2>
              <span className="inline-flex items-center h-5 px-2 rounded-full bg-neutral-100 text-neutral-600 text-[10px] font-mono font-medium">
                {sections.length} sections
              </span>
            </div>

            <nav className="space-y-1">
              {sections.map((sec, idx) => {
                const isActive = activeSectionId === sec.id;
                return (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      jumpToSection(sec.id);
                    }}
                    className={`block text-xs py-1.5 pl-3 pr-2 rounded-r-lg border-l-2 transition-colors ${
                      isActive
                        ? 'border-amber-700 bg-amber-50/70 text-amber-900 font-semibold'
                        : 'border-transparent text-neutral-600 hover:text-neutral-900 hover:border-neutral-300 hover:bg-neutral-50'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-neutral-400 mr-1.5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span>{sec.title}</span>
                  </a>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-neutral-100 text-[11px] text-neutral-500 space-y-1.5">
              <div className="font-medium text-neutral-700">Legal &amp; Compliance Desk</div>
              <a
                href={`mailto:${legalConfig.legalEmail}`}
                className="text-amber-700 font-medium hover:underline block truncate"
              >
                {legalConfig.legalEmail}
              </a>
              {legalConfig.supportPhone && (
                <a
                  href={`tel:${cleanPhoneHref.startsWith('+') ? cleanPhoneHref : `+91${cleanPhoneHref}`}`}
                  className="font-mono text-neutral-700 hover:text-amber-700 block"
                >
                  {legalConfig.supportPhone}
                </a>
              )}
            </div>
          </aside>

          {/* Documentation Content Column with Generous Measure (max-w-3xl) */}
          <div className="lg:col-span-9">
            <div className="max-w-3xl space-y-8 sm:space-y-10">
              {sections.map((sec, idx) => {
                const isCopied = copiedAnchorId === sec.id;
                return (
                  <section
                    key={sec.id}
                    id={sec.id}
                    className="scroll-mt-28 bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-4 shadow-2xs"
                  >
                    <div className="group flex items-start justify-between gap-3 pb-3 border-b border-neutral-100">
                      <h2 className="text-lg sm:text-xl font-bold text-neutral-900 font-serif leading-snug flex items-baseline gap-2.5">
                        <span className="text-xs font-mono font-semibold text-amber-700 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <a
                          href={`#${sec.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            handleCopyAnchor(sec.id);
                          }}
                          className="hover:text-amber-800 transition-colors"
                        >
                          {sec.title}
                        </a>
                      </h2>

                      <button
                        type="button"
                        onClick={() => handleCopyAnchor(sec.id)}
                        title={`Copy link to ${sec.title}`}
                        aria-label={`Copy link to section ${sec.title}`}
                        className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg border text-[11px] font-medium shrink-0 transition-all cursor-pointer ${
                          isCopied
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 opacity-100'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-500 hover:text-amber-800 hover:border-amber-200 hover:bg-amber-50/70 sm:opacity-60 sm:group-hover:opacity-100'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3 h-3" />
                            <span className="hidden sm:inline">Anchor</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="space-y-4 text-sm sm:text-[15px] text-neutral-700 leading-7">
                      {sec.body}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
