import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Gem, Smartphone, Download, Share, X } from 'lucide-react';
import { PRODUCTS_DATA } from '../../data/productsData.js';

export const PublicFooter = () => {
  const [installModalOpen, setInstallModalOpen] = useState(false);

  return (
    <footer className="bg-white border-t border-neutral-200 text-neutral-600 pt-14 pb-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 pb-10 border-b border-neutral-100">
          <div className="space-y-3">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-neutral-900 text-white flex items-center justify-center">
                <Gem className="w-4 h-4 text-amber-400" />
              </div>
              <span className="font-bold text-base tracking-wide text-neutral-900 font-serif">
                NRXTOO
              </span>
            </Link>
            <p className="text-xs text-neutral-500 leading-relaxed">
              Modern boutique software engineered for hallmarked jewellery showrooms, bullion merchants, and gemstone ateliers.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-neutral-900 mb-3">
              Products
            </h4>
            <ul className="space-y-2 text-xs text-neutral-500">
              {PRODUCTS_DATA.map((prod) => (
                <li key={prod.slug}>
                  <Link
                    to={`/products/${prod.slug}`}
                    className="hover:text-amber-700 transition-colors"
                  >
                    {prod.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-neutral-900 mb-3">
              Access
            </h4>
            <ul className="space-y-2 text-xs text-neutral-500">
              <li>
                <Link to="/login" className="hover:text-amber-700 transition-colors">
                  Staff Sign In (User ID)
                </Link>
              </li>
              <li>
                <Link to="/signup" className="hover:text-amber-700 transition-colors">
                  Register Boutique
                </Link>
              </li>
              <li>
                <Link to="/launcher" className="hover:text-amber-700 transition-colors">
                  App Launcher
                </Link>
              </li>
              <li>
                <Link to="/platform-admin/login" className="hover:text-neutral-900 transition-colors">
                  Platform Super Admin
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-neutral-900 mb-3">
              Standards
            </h4>
            <p className="text-xs text-neutral-500 leading-relaxed">
              Built for BIS HUID hallmarking, GIA/IGI gemstone grading, GST Chapter 71 billing, and isolated boutique privacy.
            </p>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-neutral-400 gap-4">
          <p>© {new Date().getFullYear()} NRXTOO Jewellery & Stones Suite. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-amber-700 hover:text-amber-800 font-medium cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Install Mobile App</span>
            </button>
            <Link to="/login" className="hover:text-neutral-700">Sign In</Link>
            <Link to="/signup" className="hover:text-neutral-700">Register</Link>
            <Link to="/platform-admin/login" className="hover:text-neutral-700">Super Admin</Link>
          </div>
        </div>
      </div>

      {installModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-6 space-y-5 text-neutral-900">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold">Install NRXTOO Mobile App</h3>
              </div>
              <button
                type="button"
                onClick={() => setInstallModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2.5">
                <div className="font-semibold text-neutral-900">Android (Direct APK)</div>
                <p className="text-neutral-500">
                  Download the official NRXTOO Android app directly with automatic live updates.
                </p>
                <a
                  href="/downloads/nrxtoo.apk"
                  download
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Android APK</span>
                </a>
                <p className="text-[11px] text-neutral-400">
                  Host file at <code className="font-mono">public/downloads/nrxtoo.apk</code>
                </p>
              </div>

              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1.5">
                <div className="font-semibold text-neutral-900 flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-amber-700" />
                  <span>iPhone / iPad (iOS)</span>
                </div>
                <p className="text-neutral-600">
                  Open in Safari &rarr; Tap <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
