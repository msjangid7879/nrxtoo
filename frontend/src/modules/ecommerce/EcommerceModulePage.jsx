import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  ExternalLink,
  Globe,
  Gem,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { apiRequest } from '../../services/api.js';

export const EcommerceModulePage = () => {
  const { activeShop } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => {
    apiRequest('/placeholders/ecommerce-overview')
      .then((res) => {
        if (res.success) setData(res.summary);
      })
      .catch(() => {});
  }, []);

  const orders = [
    { id: 'ORD-8821', customer: 'Priya Nair', type: 'Storefront Order', stage: 'Dispatched (Sequel Secure #SQ90218)', eta: '2 days' },
    { id: 'CUS-4019', customer: 'Rohan Malhotra', type: 'Custom Design Request', stage: 'In Karigar Setting • BIS Hallmarking Next', eta: '5 days' },
    { id: 'ORD-8814', customer: 'Nandini Kulkarni', type: 'Storefront Order', stage: 'Delivered • Insured OTP Verified', eta: 'Completed' },
  ];

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans">
      <TopNavBar currentModuleName="Online Shop & E-Commerce" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Public boutique URL, custom design requests, manufacturing stages, and parcel tracking.
          </p>

          <button
            onClick={() => navigate('/inventory')}
            className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 ml-auto cursor-pointer"
          >
            <Gem className="w-3.5 h-3.5 text-neutral-500" />
            <span>Open Inventory</span>
          </button>
        </div>

        {/* Storefront URL Strip */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-700 flex items-center justify-center">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] font-medium text-emerald-700 block">
                Live Storefront • SSL Secured
              </span>
              <p className="text-sm font-semibold text-neutral-900 mt-0.5">
                https://{activeShop?.slug || 'royal-jewellers'}.luxuryjewellers.com
              </p>
            </div>
          </div>

          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              alert(`Opening customer storefront preview for ${activeShop?.name || 'your boutique'}`);
            }}
            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 self-start sm:self-center transition-colors"
          >
            <span>Preview Storefront</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Published Items
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">
              {data?.published_products || 48}
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">Synced with vault inventory</span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Active Online & Custom Orders
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">
              {data?.pending_online_orders || 5}
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">2 crafting • 3 insured transit</span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Storefront Conversion
            </span>
            <div className="text-2xl font-semibold text-neutral-900 mt-1">
              {data?.cart_conversion_rate || '3.4%'}
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">Average order: ₹85,000</span>
          </div>
        </div>

        {/* Orders, Manufacturing & Courier Tracking */}
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Orders, Custom Requests & Parcel Tracking
              </h2>
              <p className="text-xs text-neutral-500">
                Live crafting stages and third-party insured courier updates
              </p>
            </div>
            <Truck className="w-4 h-4 text-neutral-400" />
          </div>

          <div className="divide-y divide-neutral-100 text-xs">
            {orders.map((ord) => (
              <div key={ord.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-neutral-900">{ord.id}</span>
                    <span className="text-neutral-400">•</span>
                    <span className="font-medium text-neutral-800">{ord.customer}</span>
                    <span className="text-neutral-400">•</span>
                    <span className="text-neutral-500">{ord.type}</span>
                  </div>
                  <p className="text-neutral-600 mt-1">{ord.stage}</p>
                </div>
                <span className="text-[11px] font-medium text-neutral-500 self-start sm:self-center">
                  ETA: {ord.eta}
                </span>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
};
