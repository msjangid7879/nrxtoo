import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Calendar, Building2, Mail, MapPin, ShieldCheck, FileText } from 'lucide-react';
import { PublicNavbar } from './PublicNavbar.jsx';
import { PublicFooter } from './PublicFooter.jsx';

export const LegalDocumentShell = ({
  badgeLabel,
  title,
  subtitle,
  activePage = 'privacy',
  legalConfig,
  sections = [],
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activePage]);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicNavbar />

      <section className="bg-white border-b border-neutral-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-amber-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to NRXTOO Home</span>
            </Link>

            <div className="inline-flex items-center rounded-xl bg-neutral-100 p-1 text-xs font-medium">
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

          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold uppercase tracking-wider">
              {badgeLabel}
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900 font-serif tracking-tight">
              {title}
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-3xl">{subtitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-700" />
                Effective Date
              </span>
              <span className="text-xs font-semibold text-neutral-900 mt-1 block">
                {legalConfig.effectiveDate}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-amber-700" />
                Legal Entity
              </span>
              <span className="text-xs font-semibold text-neutral-900 mt-1 block">
                {legalConfig.legalEntityName}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-amber-700" />
                Support / Legal Email
              </span>
              <a
                href={`mailto:${legalConfig.legalEmail}`}
                className="text-xs font-semibold text-amber-700 hover:underline mt-1 block truncate"
              >
                {legalConfig.legalEmail}
              </a>
            </div>
            <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-700" />
                Registered Address
              </span>
              <span className="text-xs font-semibold text-neutral-900 mt-1 block">
                {legalConfig.registeredAddress}
              </span>
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white border border-neutral-200 rounded-2xl p-5 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Contents
          </h2>
          <nav className="space-y-1.5">
            {sections.map((sec, idx) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="block text-xs text-neutral-600 hover:text-amber-700 py-1 transition-colors"
              >
                {idx + 1}. {sec.title}
              </a>
            ))}
          </nav>
          <div className="pt-3 border-t border-neutral-100 text-[11px] text-neutral-500 space-y-1">
            <div>Questions or Data Requests:</div>
            <a href={`mailto:${legalConfig.legalEmail}`} className="text-amber-700 font-medium hover:underline block">
              {legalConfig.legalEmail}
            </a>
            {legalConfig.supportPhone && (
              <a href={`tel:+91${String(legalConfig.supportPhone).replace(/\D/g, '')}`} className="font-mono text-neutral-700 block">
                {legalConfig.supportPhone}
              </a>
            )}
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-5">
          {sections.map((sec, idx) => (
            <section
              key={sec.id}
              id={sec.id}
              className="scroll-mt-24 bg-white border border-neutral-200 rounded-2xl p-6 sm:p-7 space-y-3"
            >
              <h2 className="text-lg font-bold text-neutral-900 font-serif">
                {idx + 1}. {sec.title}
              </h2>
              <div className="space-y-3 text-xs sm:text-sm text-neutral-600 leading-relaxed">
                {sec.body}
              </div>
            </section>
          ))}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};
