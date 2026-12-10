import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, Gem } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { apiRequest } from '../../services/api.js';

export const AccountingModulePage = () => {
  const { activeShop } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('vouchers');
  const [data, setData] = useState(null);

  useEffect(() => {
    apiRequest('/placeholders/accounting-overview')
      .then((res) => {
        if (res.success) setData(res.summary);
      })
      .catch(() => {});
  }, []);

  const currency = activeShop?.currency_symbol || '₹';

  const vouchers = [
    { ref: 'INV-2026-1042', type: 'Retail Tax Invoice', party: 'Mrs. Ananya Rathore', mode: 'UPI', hsn: '7113', amount: '4,25,000.00' },
    { ref: 'INV-2026-1049', type: 'Gemstone Invoice', party: 'Vikramaditya Roy', mode: 'Card', hsn: '7103', amount: '2,30,000.00' },
    { ref: 'CHLN-2026-019', type: 'Karigar Delivery Challan', party: 'Jaipur Goldsmith Atelier', mode: 'Rule 55 Transit', hsn: '7108', amount: '6,80,000.00' },
    { ref: 'EWB-90218471', type: 'E-Way Bill', party: 'Delhi Exhibition Consignment', mode: 'Insured Transit', hsn: '7113', amount: '18,40,000.00' },
    { ref: 'EXP-2026-004', type: 'Export Invoice (USD)', party: 'Mayfair Fine Gems, London', mode: 'Wire / SWIFT', hsn: '7102', amount: '24,10,000.00' },
  ];

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans">
      <TopNavBar currentModuleName="Accounting & Billing" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            GST tax splits, bills, invoices, delivery challans, e-way bills, and HSN export billing.
          </p>

          <button
            onClick={() => navigate('/inventory')}
            className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 ml-auto cursor-pointer"
          >
            <Gem className="w-3.5 h-3.5 text-neutral-500" />
            <span>Open Inventory</span>
          </button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Gross Revenue ({data?.fiscal_year || 'FY 26-27'})
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} 1,45,00,000.00
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">Retail, wholesale & export sales</span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Bullion & Stone Purchases
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} 89,00,000.00
            </div>
            <span className="text-[11px] text-neutral-400 mt-1 block">Hallmarked gold & certified gems</span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              GST Collected (3% Bullion / 1.5% Gems)
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} 4,35,000.00
            </div>
            <span className="text-[11px] text-emerald-700 mt-1 block">GSTR-1 & Chapter 71 compliant</span>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-neutral-200 overflow-x-auto">
          {[
            { key: 'vouchers', label: 'Invoices & Bills' },
            { key: 'challans', label: 'Delivery Challans & E-Way' },
            { key: 'hsn', label: 'Export HSN Schedule' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.key
                  ? 'border-amber-700 text-amber-800'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Table Content */}
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          {activeTab === 'hsn' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3.5 px-5">HSN Code</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-5 text-right">GST Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                <tr><td className="py-3.5 px-5 font-mono font-medium">7113</td><td className="py-3.5 px-4">Articles of Gold, Silver & Platinum Jewellery</td><td className="py-3.5 px-5 text-right">3%</td></tr>
                <tr><td className="py-3.5 px-5 font-mono font-medium">7102</td><td className="py-3.5 px-4">Cut & Polished Diamonds</td><td className="py-3.5 px-5 text-right">1.5%</td></tr>
                <tr><td className="py-3.5 px-5 font-mono font-medium">7103</td><td className="py-3.5 px-4">Precious Gemstones (Sapphire, Emerald, Ruby)</td><td className="py-3.5 px-5 text-right">0.25% / 3%</td></tr>
                <tr><td className="py-3.5 px-5 font-mono font-medium">7108</td><td className="py-3.5 px-4">Unwrought Gold Bullion & Karigar Issue</td><td className="py-3.5 px-5 text-right">3%</td></tr>
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3.5 px-5">Document Ref</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Party</th>
                  <th className="py-3.5 px-4">HSN</th>
                  <th className="py-3.5 px-5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {vouchers
                  .filter((v) =>
                    activeTab === 'challans'
                      ? v.type.includes('Challan') || v.type.includes('E-Way')
                      : !v.type.includes('Challan') && !v.type.includes('E-Way')
                  )
                  .map((v) => (
                    <tr key={v.ref} className="hover:bg-neutral-50/70">
                      <td className="py-3.5 px-5 font-mono font-medium text-neutral-900">{v.ref}</td>
                      <td className="py-3.5 px-4 text-neutral-700">{v.type}</td>
                      <td className="py-3.5 px-4 text-neutral-600">{v.party} <span className="text-neutral-400">({v.mode})</span></td>
                      <td className="py-3.5 px-4 font-mono text-neutral-500">{v.hsn}</td>
                      <td className="py-3.5 px-5 text-right font-mono font-medium text-neutral-900">
                        {currency}{v.amount}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
};
