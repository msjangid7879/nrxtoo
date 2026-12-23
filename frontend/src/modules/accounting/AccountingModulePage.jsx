import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, Gem, Printer, Plus, Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { apiRequest } from '../../services/api.js';
import { printDocument } from '../../utils/printDocument.js';
import { SaleModal } from '../inventory/SaleModal.jsx';
import { InvoiceLifecycleModal } from './InvoiceLifecycleModal.jsx';

export const AccountingModulePage = () => {
  const { activeShop } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('vouchers');
  const [transactions, setTransactions] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [isSaleOpen, setIsSaleOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  const loadData = () => {
    apiRequest('/transactions')
      .then((res) => {
        if (res.success && Array.isArray(res.transactions)) {
          setTransactions(res.transactions);
        }
      })
      .catch(() => {});

    apiRequest('/inventory')
      .then((res) => {
        if (res.success && Array.isArray(res.items)) {
          setInventoryItems(res.items);
        }
      })
      .catch(() => {});

    apiRequest('/shops/current/accounting-expenses')
      .then((res) => {
        if (res.success && Array.isArray(res.expenses)) {
          setExpenses(res.expenses);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  const currency = activeShop?.currency_symbol || '₹';

  const { grossRevenue, totalPurchases, gstCollected, groupedInvoices } = useMemo(() => {
    let rev = 0;
    let pur = 0;
    let gst = 0;
    const map = new Map();

    transactions.forEach((t) => {
      const qty = Number(t.quantity || 0);
      const retQty = Number(t.returned_quantity || 0);
      const netRatio = qty > 0 ? Math.max(0, (qty - retQty) / qty) : 1;
      const amt = Number(t.total_amount || 0) * netRatio;
      const gstPct = Number(t.gst_percent || 0);
      const lineGst = (amt * gstPct) / 100;

      if (t.transaction_type === 'SALE') {
        rev += amt;
        gst += lineGst;
      } else if (t.transaction_type === 'PURCHASE') {
        pur += amt;
      }

      const key = t.invoice_no || t.id;
      if (!map.has(key)) {
        map.set(key, {
          ref: key,
          type: t.transaction_type === 'SALE' ? 'Sale Invoice' : 'Purchase Bill',
          transaction_type: t.transaction_type,
          party: t.party_name || 'Walk-in Customer',
          phone: t.party_contact || '',
          mode: t.payment_method || 'CASH',
          gst_percent: gstPct,
          subtotal: 0,
          gst_amount: 0,
          total: 0,
          created_at: t.created_at,
          lines: [],
        });
      }
      const grp = map.get(key);
      grp.subtotal += amt;
      grp.gst_amount += lineGst;
      grp.total += amt + lineGst;
      grp.lines.push(t);
    });

    return {
      grossRevenue: rev,
      totalPurchases: pur,
      gstCollected: gst,
      groupedInvoices: Array.from(map.values()),
    };
  }, [transactions]);

  const handlePrintInvoice = (inv) => {
    printDocument({
      shop: activeShop || {},
      docType: inv.transaction_type === 'SALE' ? (inv.gst_percent > 0 ? 'TAX INVOICE' : 'SALE INVOICE') : 'PURCHASE BILL',
      title: `${inv.type} ${inv.ref}`,
      docNumber: inv.ref,
      date: inv.created_at ? new Date(inv.created_at).toLocaleDateString() : new Date().toLocaleDateString(),
      party: {
        name: inv.party,
        phone: inv.phone,
        paymentMode: inv.mode,
      },
      columns: [
        { key: 'name', label: 'Item / Description' },
        { key: 'sku', label: 'SKU' },
        { key: 'qty', label: 'Qty', align: 'right' },
        { key: 'rate', label: 'Rate', align: 'right' },
        { key: 'amount', label: 'Amount', align: 'right' },
      ],
      rows: inv.lines.map((l) => ({
        name: l.item_name || l.item_id,
        sku: l.sku || '',
        qty: l.quantity,
        rate: `${currency}${Number(l.unit_price || 0).toLocaleString()}`,
        amount: `${currency}${Number(l.total_amount || 0).toLocaleString()}`,
      })),
      summary: [
        { label: 'Subtotal', value: `${currency}${inv.subtotal.toLocaleString()}` },
        ...(inv.gst_amount > 0
          ? [{ label: `GST (${inv.gst_percent}%)`, value: `${currency}${inv.gst_amount.toLocaleString()}` }]
          : []),
        { label: 'Grand Total', value: `${currency}${inv.total.toLocaleString()}`, bold: true },
      ],
    });
  };

  return (
    <ModuleShell
      moduleName="Accounting & Billing"
      navItems={MODULE_NAV_CONFIG.accounting}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            GST tax splits, bills, invoices, delivery challans, e-way bills, and HSN export billing.
          </p>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => navigate('/inventory')}
              className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Gem className="w-3.5 h-3.5 text-neutral-500" />
              <span>Open Inventory</span>
            </button>
            <button
              onClick={() => setIsSaleOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Sale</span>
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Gross Revenue (Sales)
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} {grossRevenue.toLocaleString()}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Bullion &amp; Stone Purchases
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} {totalPurchases.toLocaleString()}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              GST Collected
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} {gstCollected.toLocaleString()}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-neutral-200">
            <span className="text-[11px] font-medium text-neutral-500 block">
              Payroll &amp; Expenses
            </span>
            <div className="text-2xl font-semibold text-neutral-900 font-mono mt-1">
              {currency} {expenses.reduce((s, e) => s + Number(e.amount || 0), 0).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Dashboard View */}
        {activeTab === 'dashboard' && (
          <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">Accounting &amp; Billing Overview</h2>
              <p className="text-xs text-neutral-500">Jump to invoices, payroll expenses, challans, or HSN schedules.</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <button type="button" onClick={() => setActiveTab('vouchers')} className="px-3.5 py-2 bg-amber-700 text-white rounded-xl font-medium cursor-pointer">Invoices &amp; Bills</button>
              <button type="button" onClick={() => setActiveTab('expenses')} className="px-3.5 py-2 bg-white border border-neutral-200 rounded-xl font-medium cursor-pointer">Expenses / Payroll</button>
            </div>
          </div>
        )}

        {/* Table Content */}
        {activeTab !== 'dashboard' && (
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          {activeTab === 'expenses' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3.5 px-5">Expense / Voucher</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Period</th>
                  <th className="py-3.5 px-4">Method</th>
                  <th className="py-3.5 px-5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-neutral-500">
                      No payroll or expense entries recorded yet.
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-neutral-50/70">
                      <td className="py-3.5 px-5 font-medium text-neutral-900">{exp.title}</td>
                      <td className="py-3.5 px-4 text-neutral-600">{exp.expense_type}</td>
                      <td className="py-3.5 px-4 font-mono text-neutral-500">{exp.period || '—'}</td>
                      <td className="py-3.5 px-4 text-neutral-600">{exp.payment_method}</td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold text-neutral-900">
                        {currency}{Number(exp.amount || 0).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : activeTab === 'hsn' ? (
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
                  <th className="py-3.5 px-4">Items</th>
                  <th className="py-3.5 px-4 text-right">Amount</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {groupedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-neutral-500">
                      No invoices or bills recorded yet.
                    </td>
                  </tr>
                ) : (
                  groupedInvoices.map((v) => (
                    <tr key={v.ref} className="hover:bg-neutral-50/70">
                      <td className="py-3.5 px-5 font-mono font-medium text-neutral-900">{v.ref}</td>
                      <td className="py-3.5 px-4 text-neutral-700">{v.type}</td>
                      <td className="py-3.5 px-4 text-neutral-600">
                        {v.party} <span className="text-neutral-400">({v.mode})</span>
                      </td>
                      <td className="py-3.5 px-4 text-neutral-500">{v.lines.length} item(s)</td>
                      <td className="py-3.5 px-4 text-right font-mono font-medium text-neutral-900">
                        {currency}{v.total.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintInvoice(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Print</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
        )}
      </main>

      <SaleModal
        isOpen={isSaleOpen}
        onClose={() => setIsSaleOpen(false)}
        onSuccess={loadData}
        items={inventoryItems}
      />

      <InvoiceLifecycleModal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        invoice={selectedInvoice}
        activeShop={activeShop}
        onUpdated={loadData}
      />
    </ModuleShell>
  );
};
