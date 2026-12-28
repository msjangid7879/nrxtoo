import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Download,
  Eye,
  FilePlus2,
  Gem,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { apiRequest } from '../../services/api.js';
import {
  printAccountingVoucher,
  printDeliveryChallan,
  printDocument,
} from '../../utils/printDocument.js';
import { SaleModal } from '../inventory/SaleModal.jsx';
import { InvoiceLifecycleModal } from './InvoiceLifecycleModal.jsx';
import {
  AddExpenseModal,
  ConvertChallanModal,
  CreditDebitNoteModal,
  DeliveryChallanModal,
  RecordPaymentModal,
} from './AccountingModals.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

const VOUCHER_FILTERS = [
  { id: 'ALL', label: 'All Vouchers' },
  { id: 'SALE_INVOICE', label: 'Sale Invoice' },
  { id: 'PURCHASE_BILL', label: 'Purchase Bill' },
  { id: 'NOTE', label: 'Credit/Debit Note' },
  { id: 'OLD_GOLD_VOUCHER', label: 'Old Gold Voucher' },
];

const PAYMENT_STATUS_FILTERS = [
  { id: 'ALL', label: 'All Statuses' },
  { id: 'PAID', label: 'Paid' },
  { id: 'PARTIAL', label: 'Partial' },
  { id: 'UNPAID', label: 'Unpaid' },
  { id: 'UNVALUED_DRAFT', label: 'Zero / Draft Warning' },
];

const STATUS_BADGE = {
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PARTIAL: 'bg-blue-50 text-blue-700 border-blue-200',
  UNPAID: 'bg-rose-50 text-rose-700 border-rose-200',
  UNVALUED_DRAFT: 'bg-amber-50 text-amber-800 border-amber-300',
};

const STATUS_LABEL = {
  PAID: 'Paid',
  PARTIAL: 'Partial',
  UNPAID: 'Unpaid',
  UNVALUED_DRAFT: 'Unvalued / Draft',
};

export const AccountingModulePage = () => {
  const { activeShop } = useAuth();
  const { isAdmin, canTab, canPrint, canExport, allowDataExport } = useModulePermissions('accounting');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const validTabIds = useMemo(() => MODULE_NAV_CONFIG.accounting.map((t) => t.id), []);
  const readableTabs = useMemo(
    () =>
      MODULE_NAV_CONFIG.accounting.filter((t) => isAdmin || canTab(t.id, 'read')),
    [isAdmin, canTab]
  );

  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    if (t && validTabIds.includes(t)) return t;
    return 'dashboard';
  });

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && validTabIds.includes(t) && t !== activeTab) {
      setActiveTab(t);
    }
  }, [searchParams, validTabIds]);

  const switchTab = (nextId) => {
    setActiveTab(nextId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextId);
    setSearchParams(next, { replace: true });
  };

  const canCreateVoucher = isAdmin || canTab('vouchers', 'create');
  const canUpdateVoucher = isAdmin || canTab('vouchers', 'update');
  const canCreateExpense = isAdmin || canTab('expenses', 'create');
  const canUpdateExpense = isAdmin || canTab('expenses', 'update');
  const canDeleteExpense = isAdmin || canTab('expenses', 'delete');
  const canCreateChallan = isAdmin || canTab('challans', 'create');
  const canUpdateChallan = isAdmin || canTab('challans', 'update');
  const canUpdateLedger = isAdmin || canTab('ledgers', 'update');

  const currency = activeShop?.currency_symbol || '₹';
  const fmt = (n) => `${currency}${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [canViewClientNames, setCanViewClientNames] = useState(true);
  const [metrics, setMetrics] = useState(null);
  const [vouchers, setVouchers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [challans, setChallans] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [hsnRows, setHsnRows] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [clients, setClients] = useState([]);

  // Tab-local filters
  const [voucherKindFilter, setVoucherKindFilter] = useState('ALL');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('ALL');
  const [voucherSearch, setVoucherSearch] = useState('');
  const [expenseFilter, setExpenseFilter] = useState('ALL');
  const [challanFilter, setChallanFilter] = useState('ALL');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('ALL');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [hsnScope, setHsnScope] = useState('ALL');

  // Modals
  const [isSaleOpen, setIsSaleOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [isChallanOpen, setIsChallanOpen] = useState(false);
  const [convertTarget, setConvertTarget] = useState(null);
  const [editingOpeningParty, setEditingOpeningParty] = useState(null);
  const [openingVal, setOpeningVal] = useState('');

  const loadData = async (silent = false, nextHsnScope = hsnScope) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const [ovRes, invRes, custRes] = await Promise.all([
        apiRequest(`/accounting/overview?hsn_scope=${encodeURIComponent(nextHsnScope)}`).catch(() => null),
        apiRequest('/inventory').catch(() => null),
        apiRequest('/shops/current/storefront-customers').catch(() => null),
      ]);

      if (ovRes?.success) {
        setCanViewClientNames(ovRes.can_view_client_names !== false);
        setMetrics(ovRes.metrics || null);
        setVouchers(ovRes.vouchers || []);
        setExpenses(ovRes.expenses || []);
        setChallans(ovRes.challans || []);
        setLedgers(ovRes.ledgers || []);
        setPayments(ovRes.payments || []);
        setHsnRows(ovRes.hsn_schedule || []);
      }
      if (invRes?.success && Array.isArray(invRes.items)) setInventoryItems(invRes.items);
      if (custRes?.success && Array.isArray(custRes.customers)) setClients(custRes.customers);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(false, hsnScope);
  }, [hsnScope]);

  // Tab 2: Filtered Invoices & Bills
  const filteredVouchers = useMemo(() => {
    const q = voucherSearch.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (voucherKindFilter === 'NOTE') {
        if (v.voucher_kind !== 'CREDIT_NOTE' && v.voucher_kind !== 'DEBIT_NOTE') return false;
      } else if (voucherKindFilter !== 'ALL' && v.voucher_kind !== voucherKindFilter) {
        return false;
      }
      if (paymentStatusFilter !== 'ALL' && v.payment_status !== paymentStatusFilter) return false;
      if (q) {
        const hay = `${v.ref} ${v.party} ${v.client_code || ''} ${v.type_label} ${(v.lines || [])
          .map((l) => `${l.item_name || ''} ${l.sku || ''}`)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vouchers, voucherKindFilter, paymentStatusFilter, voucherSearch]);

  // Tab 3: Filtered Expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const cat = String(e.category || e.expense_type || '').toLowerCase();
      if (expenseFilter === 'SALARY') return cat.includes('salary');
      if (expenseFilter === 'STATUTORY') return cat.includes('epf') || cat.includes('esi') || cat.includes('pt');
      if (expenseFilter === 'OPERATIONAL') {
        return !cat.includes('salary') && !cat.includes('epf') && !cat.includes('esi') && !cat.includes('pt');
      }
      return true;
    });
  }, [expenses, expenseFilter]);

  const expenseStats = useMemo(() => {
    let total = 0;
    let paid = 0;
    let pending = 0;
    for (const e of expenses) {
      if (String(e.approval_status || 'APPROVED').toUpperCase() === 'REJECTED') continue;
      const amt = Number(e.amount || 0);
      total += amt;
      if (String(e.status || 'paid').toLowerCase() === 'paid') paid += amt;
      else pending += amt;
    }
    return { total, paid, pending };
  }, [expenses]);

  // Tab 4: Filtered Challans
  const filteredChallans = useMemo(() => {
    if (challanFilter === 'ALL') return challans;
    return challans.filter((c) => String(c.status || '').toUpperCase() === challanFilter);
  }, [challans, challanFilter]);

  // Tab 5: Filtered Party Ledgers
  const filteredLedgers = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return ledgers.filter((l) => {
      if (ledgerTypeFilter !== 'ALL' && l.party_type !== ledgerTypeFilter) return false;
      if (q) {
        const hay = `${l.party_name} ${l.client_code || ''} ${l.party_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledgers, ledgerTypeFilter, ledgerSearch]);

  const handleExpenseAction = async (exp, patch) => {
    await apiRequest(`/accounting/expenses/${exp.id}/status`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    loadData(true);
  };

  const handleDeleteExpense = async (exp) => {
    if (!window.confirm(`Delete expense voucher "${exp.title}"?`)) return;
    await apiRequest(`/accounting/expenses/${exp.id}`, { method: 'DELETE' });
    loadData(true);
  };

  const handleUpdateChallanEway = async (ch) => {
    const nextNo = window.prompt(`Enter E-Way Bill No. for ${ch.challan_no} (leave blank if N/A):`, ch.eway_bill_no || '');
    if (nextNo === null) return;
    const nextVeh = window.prompt(`Vehicle / Dispatch Ref for ${ch.challan_no}:`, ch.vehicle_dispatch_ref || '');
    if (nextVeh === null) return;
    await apiRequest(`/accounting/challans/${ch.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        eway_bill_no: nextNo.trim(),
        eway_status: nextNo.trim() ? 'GENERATED' : ch.eway_status || 'NOT_REQUIRED',
        vehicle_dispatch_ref: nextVeh.trim(),
        status: ch.status === 'OPEN' ? 'DISPATCHED' : ch.status,
      }),
    });
    loadData(true);
  };

  const handleSaveOpening = async (e) => {
    e.preventDefault();
    if (!editingOpeningParty) return;
    await apiRequest('/accounting/ledgers/opening', {
      method: 'PUT',
      body: JSON.stringify({
        party_key: editingOpeningParty.party_key,
        party_type: editingOpeningParty.party_type,
        client_id: editingOpeningParty.client_id,
        party_name: editingOpeningParty.party_name,
        opening_balance: parseFloat(openingVal) || 0,
      }),
    });
    setEditingOpeningParty(null);
    loadData(true);
  };

  const handlePrintExpense = (exp) => {
    printDocument({
      shop: activeShop || {},
      docType: 'EXPENSE / PAYMENT VOUCHER',
      title: `Expense Voucher ${exp.voucher_no || exp.id}`,
      docNumber: exp.voucher_no || `EXP-${exp.id}`,
      date: exp.expense_date
        ? new Date(exp.expense_date).toLocaleDateString('en-IN')
        : new Date(exp.created_at).toLocaleDateString('en-IN'),
      party: {
        name: exp.vendor_name || exp.category || 'Payee',
        paymentMode: `${exp.payment_method || 'BANK_TRANSFER'} • ${(exp.status || 'paid').toUpperCase()}`,
      },
      metaLines: [
        { label: 'Category', value: exp.category || exp.expense_type },
        { label: 'Approval', value: exp.approval_status || 'APPROVED' },
        ...(exp.period ? [{ label: 'Period', value: exp.period }] : []),
      ],
      columns: [
        { key: 'desc', label: 'Particulars' },
        { key: 'cat', label: 'Head' },
        { key: 'amt', label: 'Amount', align: 'right' },
      ],
      rows: [
        {
          desc: exp.title,
          cat: exp.category || exp.expense_type,
          amt: fmt(exp.amount),
        },
      ],
      summary: [{ label: 'Voucher Total', value: fmt(exp.amount), bold: true }],
      footerNote: exp.notes || 'Authorised internal payment voucher.',
      audit: exp,
    });
  };

  const handlePrintPartyStatement = (ledger) => {
    const partyVouchers = vouchers.filter((v) => v.party_key === ledger.party_key);
    const partyPayments = payments.filter((p) => p.party_key === ledger.party_key);
    const rows = [
      ...partyVouchers.map((v) => ({
        date: v.created_at ? new Date(v.created_at).toLocaleDateString('en-IN') : '—',
        ref: v.ref,
        desc: `${v.type_label}${v.is_zero_draft ? ' (Unvalued Draft)' : ''}`,
        debit: v.voucher_kind === 'SALE_INVOICE' || v.voucher_kind === 'DEBIT_NOTE' ? fmt(v.total) : '—',
        credit: v.voucher_kind === 'PURCHASE_BILL' || v.voucher_kind === 'OLD_GOLD_VOUCHER' || v.voucher_kind === 'CREDIT_NOTE' ? fmt(v.total) : fmt(v.paid_amount),
      })),
      ...partyPayments.map((p) => ({
        date: p.payment_date ? new Date(p.payment_date).toLocaleDateString('en-IN') : '—',
        ref: p.voucher_ref || p.reference_no || 'PMT',
        desc: `Payment (${p.payment_method})`,
        debit: '—',
        credit: fmt(p.amount),
      })),
    ];

    printDocument({
      shop: activeShop || {},
      docType: `PARTY STATEMENT (${ledger.party_type})`,
      title: `Ledger - ${ledger.party_name}`,
      docNumber: ledger.client_code || ledger.party_type,
      date: new Date().toLocaleDateString('en-IN'),
      party: {
        name: ledger.party_name,
        clientCode: ledger.client_code || '',
        phone: ledger.contact || '',
      },
      columns: [
        { key: 'date', label: 'Date' },
        { key: 'ref', label: 'Voucher Ref' },
        { key: 'desc', label: 'Particulars' },
        { key: 'debit', label: 'Billed / Debit', align: 'right' },
        { key: 'credit', label: 'Settled / Credit', align: 'right' },
      ],
      rows:
        rows.length > 0
          ? rows
          : [{ date: '—', ref: '—', desc: 'Opening Balance Carry Forward', debit: fmt(ledger.opening), credit: fmt(0) }],
      summary: [
        { label: 'Opening Balance', value: fmt(ledger.opening) },
        { label: 'Total Billed', value: fmt(ledger.billed) },
        { label: 'Total Settled', value: fmt(ledger.settled) },
        { label: 'Closing Balance', value: fmt(ledger.balance), bold: true },
      ],
    });
  };

  const handleDownloadHsnCsv = () => {
    const sanitize = (v) => {
      const s = String(v ?? '');
      const esc = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return /[",\n\r]/.test(esc) ? `"${esc.replace(/"/g, '""')}"` : esc;
    };
    const headers = ['HSN/SAC', 'Description', 'GST Rate %', 'Vouchers', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total'];
    const csvLines = [
      headers.map(sanitize).join(','),
      ...hsnRows.map((r) =>
        [
          r.hsn_code,
          r.description,
          r.gst_rate,
          r.voucher_count,
          r.total_qty,
          r.taxable_value,
          r.cgst_amount,
          r.sgst_amount,
          r.igst_amount,
          r.total_value,
        ]
          .map(sanitize)
          .join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nrxtoo-hsn-schedule-${hsnScope.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintHsnSchedule = () => {
    const totals = hsnRows.reduce(
      (acc, r) => ({
        taxable: acc.taxable + Number(r.taxable_value || 0),
        cgst: acc.cgst + Number(r.cgst_amount || 0),
        sgst: acc.sgst + Number(r.sgst_amount || 0),
        igst: acc.igst + Number(r.igst_amount || 0),
        total: acc.total + Number(r.total_value || 0),
      }),
      { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }
    );
    printDocument({
      shop: activeShop || {},
      docType: `HSN / SAC SUMMARY (${hsnScope})`,
      title: `HSN Schedule ${hsnScope}`,
      date: new Date().toLocaleDateString('en-IN'),
      columns: [
        { key: 'hsn', label: 'HSN/SAC' },
        { key: 'desc', label: 'Description' },
        { key: 'rate', label: 'Rate', align: 'right' },
        { key: 'taxable', label: 'Taxable', align: 'right' },
        { key: 'cgst', label: 'CGST', align: 'right' },
        { key: 'sgst', label: 'SGST', align: 'right' },
        { key: 'igst', label: 'IGST', align: 'right' },
        { key: 'total', label: 'Total', align: 'right' },
      ],
      rows: hsnRows.map((r) => ({
        hsn: r.hsn_code,
        desc: r.description,
        rate: `${r.gst_rate}%`,
        taxable: fmt(r.taxable_value),
        cgst: fmt(r.cgst_amount),
        sgst: fmt(r.sgst_amount),
        igst: fmt(r.igst_amount),
        total: fmt(r.total_value),
      })),
      summary: [
        { label: 'Total Taxable', value: fmt(totals.taxable) },
        { label: 'CGST + SGST', value: `${fmt(totals.cgst)} + ${fmt(totals.sgst)}` },
        { label: 'IGST', value: fmt(totals.igst) },
        { label: 'Grand Total', value: fmt(totals.total), bold: true },
      ],
    });
  };

  const navItems = useMemo(
    () =>
      readableTabs.length > 0 ? readableTabs : MODULE_NAV_CONFIG.accounting,
    [readableTabs]
  );

  const gstSplit = metrics?.gst_split || { cgst: 0, sgst: 0, igst: 0 };

  return (
    <ModuleShell
      moduleName="Accounting & Billing"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={switchTab}
    >
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs text-neutral-500">
              Indian GST (CGST/SGST/IGST), B2B/retail invoices, Old Gold &amp; Credit/Debit notes, Delivery Challans, Party Ledgers &amp; HSN exports.
            </p>
            {!canViewClientNames && (
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                <Lock className="w-3 h-3" />
                <span>Client names masked by role policy — showing client_code</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => loadData(true)}
              className="h-9 px-3 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="h-9 px-3.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Gem className="w-3.5 h-3.5 text-neutral-500" />
              <span>Open Inventory</span>
            </button>
            {canCreateVoucher && (
              <button
                type="button"
                onClick={() => setIsSaleOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Sale</span>
              </button>
            )}
          </div>
        </div>

        {/* Zero/Draft Warning Banner */}
        {Number(metrics?.zero_draft_count || 0) > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>{metrics.zero_draft_count}</strong> voucher(s) have ₹0 total and are flagged as <strong>Unvalued / Draft</strong> (kept out of revenue/payable KPIs until valued).
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setVoucherKindFilter('ALL');
                setPaymentStatusFilter('UNVALUED_DRAFT');
                switchTab('vouchers');
              }}
              className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-medium hover:bg-amber-100 cursor-pointer"
            >
              Review Drafts
            </button>
          </div>
        )}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-5">
            {/* 6-Card KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Gross Revenue</span>
                <div className="text-xl font-bold text-neutral-900 font-mono mt-1">
                  {fmt(metrics?.gross_revenue)}
                </div>
                <span className="text-[10px] text-neutral-400">Net Sales &amp; Debit Notes</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Bullion / Stone Purchases</span>
                <div className="text-xl font-bold text-neutral-900 font-mono mt-1">
                  {fmt(metrics?.total_purchases)}
                </div>
                <span className="text-[10px] text-neutral-400">Purchases + Old Gold</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">GST Split (Outward)</span>
                <div className="text-xl font-bold text-neutral-900 font-mono mt-1">
                  {fmt(metrics?.gst_collected)}
                </div>
                <div className="text-[10px] font-mono text-neutral-500 mt-0.5 truncate" title={`CGST ${fmt(gstSplit.cgst)} | SGST ${fmt(gstSplit.sgst)} | IGST ${fmt(gstSplit.igst)}`}>
                  C:{fmt(gstSplit.cgst)} · S:{fmt(gstSplit.sgst)} · I:{fmt(gstSplit.igst)}
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Receivables</span>
                <div className="text-xl font-bold text-amber-700 font-mono mt-1">
                  {fmt(metrics?.receivables)}
                </div>
                <span className="text-[10px] text-neutral-400">Open client dues</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Payables</span>
                <div className="text-xl font-bold text-rose-700 font-mono mt-1">
                  {fmt(metrics?.payables)}
                </div>
                <span className="text-[10px] text-neutral-400">Bills + unpaid expenses</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Payroll / Expenses</span>
                <div className="text-xl font-bold text-neutral-900 font-mono mt-1">
                  {fmt(metrics?.expenses_total)}
                </div>
                <span className="text-[10px] text-neutral-400">Approved &amp; paid vouchers</span>
              </div>
            </div>

            {/* Compact Cashflow & GST Chart */}
            <div className="bg-white border border-neutral-200 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">Cashflow &amp; GST Trend</h2>
                  <p className="text-[11px] text-neutral-500">Monthly comparison derived from real vouchers (excludes ₹0 unvalued drafts)</p>
                </div>
                <div className="flex flex-wrap gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-neutral-600"><span className="w-2.5 h-2.5 rounded-sm bg-amber-600" /> Sales</span>
                  <span className="inline-flex items-center gap-1.5 text-neutral-600"><span className="w-2.5 h-2.5 rounded-sm bg-blue-600" /> Purchases</span>
                  <span className="inline-flex items-center gap-1.5 text-neutral-600"><span className="w-2.5 h-2.5 rounded-sm bg-neutral-700" /> Expenses</span>
                  <span className="inline-flex items-center gap-1.5 text-neutral-600"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Output GST</span>
                </div>
              </div>

              {loading ? (
                <div className="py-10 text-center text-xs text-neutral-400">Loading cashflow chart...</div>
              ) : !metrics?.cashflow_series || metrics.cashflow_series.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-400">No record</div>
              ) : (
                (() => {
                  const series = metrics.cashflow_series;
                  const maxVal = Math.max(
                    ...series.flatMap((m) => [m.sales, m.purchases, m.expenses, m.gst]),
                    1
                  );
                  return (
                    <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 items-end">
                      {series.map((m) => {
                        const h = (v) => Math.max(Math.round((Number(v || 0) / maxVal) * 92), Number(v || 0) > 0 ? 6 : 2);
                        return (
                          <div key={m.period} className="space-y-2">
                            <div className="h-28 flex items-end justify-center gap-1.5 bg-neutral-50/70 border border-neutral-100 rounded-xl px-2 pt-3 pb-2">
                              <div title={`Sales: ${fmt(m.sales)}`} className="w-3 bg-amber-600 rounded-t" style={{ height: `${h(m.sales)}%` }} />
                              <div title={`Purchases: ${fmt(m.purchases)}`} className="w-3 bg-blue-600 rounded-t" style={{ height: `${h(m.purchases)}%` }} />
                              <div title={`Expenses: ${fmt(m.expenses)}`} className="w-3 bg-neutral-700 rounded-t" style={{ height: `${h(m.expenses)}%` }} />
                              <div title={`GST: ${fmt(m.gst)}`} className="w-3 bg-emerald-600 rounded-t" style={{ height: `${h(m.gst)}%` }} />
                            </div>
                            <div className="text-center">
                              <p className="text-[11px] font-mono font-semibold text-neutral-800">{m.period}</p>
                              <p className="text-[10px] font-mono text-neutral-400 truncate">{fmt(m.sales)}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </div>

            {/* Queues: Unpaid Invoices + Pending Challans */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Unpaid & Partial Invoices Queue */}
              <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-neutral-900">Unpaid &amp; Partial Invoices Queue</h3>
                    <p className="text-[11px] text-neutral-400">Open receivables &amp; payables awaiting settlement</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('vouchers')}
                    className="text-[11px] font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    All Vouchers →
                  </button>
                </div>
                {!metrics?.unpaid_invoices || metrics.unpaid_invoices.length === 0 ? (
                  <div className="py-10 text-center text-xs text-neutral-400">No record</div>
                ) : (
                  <div className="divide-y divide-neutral-100 text-xs">
                    {metrics.unpaid_invoices.map((inv) => (
                      <div key={`${inv.voucher_kind}-${inv.ref}`} className="px-5 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-neutral-900">{inv.ref}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${STATUS_BADGE[inv.payment_status] || STATUS_BADGE.UNPAID}`}>
                              {STATUS_LABEL[inv.payment_status] || inv.payment_status}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {inv.type_label} • {inv.party}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="font-mono font-semibold text-neutral-900">{fmt(inv.balance_due)}</div>
                            <div className="text-[10px] text-neutral-400">of {fmt(inv.total)}</div>
                          </div>
                          {canUpdateVoucher && (
                            <button
                              type="button"
                              onClick={() => setPaymentTarget(inv)}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 text-[11px] font-medium cursor-pointer"
                            >
                              Settle
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending Delivery Challans Queue */}
              <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-neutral-900">Pending Delivery Challans</h3>
                    <p className="text-[11px] text-neutral-400">Open approval memos &amp; dispatches ready to invoice</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('challans')}
                    className="text-[11px] font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    Manage Challans →
                  </button>
                </div>
                {!metrics?.pending_challans || metrics.pending_challans.length === 0 ? (
                  <div className="py-10 text-center text-xs text-neutral-400">No record</div>
                ) : (
                  <div className="divide-y divide-neutral-100 text-xs">
                    {metrics.pending_challans.map((ch) => (
                      <div key={ch.id} className="px-5 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-neutral-900">{ch.challan_no}</span>
                            <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px] font-medium">
                              {String(ch.challan_type || 'APPROVAL').replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {ch.party_name} • E-Way: {ch.eway_bill_no || ch.eway_status}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-semibold text-neutral-900">{fmt(ch.subtotal)}</span>
                          {canUpdateChallan && canCreateVoucher && (
                            <button
                              type="button"
                              onClick={() => setConvertTarget(ch)}
                              className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer"
                            >
                              To Invoice
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: INVOICES & BILLS */}
        {activeTab === 'vouchers' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="p-4 border-b border-neutral-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {VOUCHER_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setVoucherKindFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer ${
                        voucherKindFilter === f.id
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {canCreateVoucher && (
                  <button
                    type="button"
                    onClick={() => setIsNoteOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-amber-700" />
                    <span>Credit / Debit Note</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={voucherSearch}
                    onChange={(e) => setVoucherSearch(e.target.value)}
                    placeholder="Search invoice ref, client code, supplier, item or SKU..."
                    className="w-full pl-8 pr-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-xl"
                  />
                </div>
                <select
                  value={paymentStatusFilter}
                  onChange={(e) => setPaymentStatusFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-neutral-200 rounded-xl font-medium text-neutral-700"
                >
                  {PAYMENT_STATUS_FILTERS.map((sf) => (
                    <option key={sf.id} value={sf.id}>{sf.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Voucher / Date</th>
                    <th className="py-3 px-4">Kind</th>
                    <th className="py-3 px-4">Party</th>
                    <th className="py-3 px-4 text-right">Taxable + GST</th>
                    <th className="py-3 px-4 text-right">Total / Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Audit</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {filteredVouchers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-neutral-400">
                        No record
                      </td>
                    </tr>
                  ) : (
                    filteredVouchers.map((v) => (
                      <tr key={`${v.voucher_kind}-${v.id}-${v.ref}`} className={`hover:bg-neutral-50/70 ${v.is_zero_draft ? 'bg-amber-50/30' : ''}`}>
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-neutral-900">{v.ref}</div>
                          <div className="text-[10px] text-neutral-400">
                            {v.created_at ? new Date(v.created_at).toLocaleDateString('en-IN') : '—'} • {(v.lines || []).length} item(s)
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-700 border border-neutral-200">
                            {v.type_label}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-neutral-900">{v.party}</div>
                          <div className="text-[10px] text-neutral-400">
                            {v.mode} {v.party_gstin ? `• GSTIN: ${v.party_gstin}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          <div className="text-neutral-800">{fmt(v.subtotal)}</div>
                          <div className="text-[10px] text-neutral-400">
                            {Number(v.gst_amount || 0) > 0
                              ? v.supply_type === 'INTER'
                                ? `IGST ${fmt(v.igst_amount)}`
                                : `C+S ${fmt(v.gst_amount)}`
                              : 'No GST'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          <div className="font-semibold text-neutral-900">{fmt(v.total)}</div>
                          {!v.is_zero_draft && Number(v.balance_due || 0) > 0 && (
                            <div className="text-[10px] font-semibold text-rose-600">Due: {fmt(v.balance_due)}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              STATUS_BADGE[v.payment_status] || STATUS_BADGE.UNPAID
                            }`}
                          >
                            {v.is_zero_draft && <AlertTriangle className="w-2.5 h-2.5" />}
                            <span>{STATUS_LABEL[v.payment_status] || v.payment_status}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <AuditBadge variant="table" record={v} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canUpdateVoucher && !v.is_zero_draft && Number(v.balance_due || 0) > 0 && !v.is_return_note && (
                              <button
                                type="button"
                                onClick={() => setPaymentTarget(v)}
                                className="px-2.5 py-1 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                              >
                                Record Payment
                              </button>
                            )}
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
                              onClick={() => printAccountingVoucher({ shop: activeShop || {}, voucher: v, currency })}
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
            </div>
          </div>
        )}

        {/* TAB 3: EXPENSES / PAYROLL */}
        {activeTab === 'expenses' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Approved Expenses &amp; Payroll</span>
                <div className="text-xl font-bold font-mono text-neutral-900 mt-1">{fmt(expenseStats.total)}</div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Paid / Disbursed</span>
                <div className="text-xl font-bold font-mono text-emerald-700 mt-1">{fmt(expenseStats.paid)}</div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Pending Payment</span>
                <div className="text-xl font-bold font-mono text-amber-700 mt-1">{fmt(expenseStats.pending)}</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
              <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {[
                    { id: 'ALL', label: 'All Vouchers' },
                    { id: 'SALARY', label: 'Salary / Payroll' },
                    { id: 'STATUTORY', label: 'Statutory (EPF/ESI/PT)' },
                    { id: 'OPERATIONAL', label: 'Operational' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setExpenseFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer ${
                        expenseFilter === f.id
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {canCreateExpense && (
                  <button
                    type="button"
                    onClick={() => setIsExpenseOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Expense</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Voucher / Date</th>
                      <th className="py-3 px-4">Title &amp; Category</th>
                      <th className="py-3 px-4">Payee / Period</th>
                      <th className="py-3 px-4">Mode &amp; Status</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Audit</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-xs">
                    {filteredExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-neutral-400">
                          No record
                        </td>
                      </tr>
                    ) : (
                      filteredExpenses.map((exp) => {
                        const isPaid = String(exp.status || 'paid').toLowerCase() === 'paid';
                        const approval = String(exp.approval_status || 'APPROVED').toUpperCase();
                        const isZero = Number(exp.amount || 0) <= 0;
                        return (
                          <tr key={exp.id} className="hover:bg-neutral-50/70">
                            <td className="py-3 px-4">
                              <div className="font-mono font-semibold text-neutral-900">{exp.voucher_no || `EXP-${exp.id}`}</div>
                              <div className="text-[10px] text-neutral-400">
                                {exp.expense_date
                                  ? new Date(exp.expense_date).toLocaleDateString('en-IN')
                                  : new Date(exp.created_at).toLocaleDateString('en-IN')}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-medium text-neutral-900">{exp.title}</div>
                              <div className="text-[10px] text-neutral-500">{exp.category || exp.expense_type}</div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-neutral-700">{exp.vendor_name || '—'}</div>
                              <div className="text-[10px] font-mono text-neutral-400">{exp.period || '—'}</div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-neutral-600">{exp.payment_method}</span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase border ${approval === 'APPROVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : approval === 'REJECTED' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                                  {approval}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase border ${isPaid ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-neutral-100 text-neutral-700 border-neutral-200'}`}>
                                  {isPaid ? 'Paid' : 'Pending'}
                                </span>
                                {isZero && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-semibold">
                                    Unvalued ₹0
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-neutral-900">
                              {fmt(exp.amount)}
                            </td>
                            <td className="py-3 px-4">
                              <AuditBadge variant="table" record={exp} />
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {canUpdateExpense && approval === 'PENDING' && (
                                  <button
                                    type="button"
                                    onClick={() => handleExpenseAction(exp, { approval_status: 'APPROVED' })}
                                    className="px-2 py-1 text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}
                                {canUpdateExpense && (
                                  <button
                                    type="button"
                                    onClick={() => handleExpenseAction(exp, { status: isPaid ? 'pending' : 'paid' })}
                                    className="px-2 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                                  >
                                    {isPaid ? 'Mark Pending' : 'Mark Paid'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handlePrintExpense(exp)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                </button>
                                {canDeleteExpense && !String(exp.source_ref || '').startsWith('payroll:') && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteExpense(exp)}
                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 cursor-pointer"
                                    title="Delete expense"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: DELIVERY CHALLANS & E-WAY */}
        {activeTab === 'challans' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {['ALL', 'OPEN', 'DISPATCHED', 'CONVERTED', 'RETURNED'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setChallanFilter(st)}
                    className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer ${
                      challanFilter === st
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    {st === 'ALL' ? 'All Challans' : st}
                  </button>
                ))}
              </div>

              {canCreateChallan && (
                <button
                  type="button"
                  onClick={() => setIsChallanOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>New Delivery Challan</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Challan No / Date</th>
                    <th className="py-3 px-4">Purpose &amp; Consignee</th>
                    <th className="py-3 px-4">E-Way Bill &amp; Dispatch</th>
                    <th className="py-3 px-4 text-right">Declared Value</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Audit</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {filteredChallans.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-neutral-400">
                        No record
                      </td>
                    </tr>
                  ) : (
                    filteredChallans.map((ch) => {
                      const itemsList = Array.isArray(ch.items_json) ? ch.items_json : [];
                      const isConverted = ch.status === 'CONVERTED' || Boolean(ch.converted_invoice_no);
                      return (
                        <tr key={ch.id} className="hover:bg-neutral-50/70">
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-neutral-900">{ch.challan_no}</div>
                            <div className="text-[10px] text-neutral-400">
                              {ch.challan_date ? new Date(ch.challan_date).toLocaleDateString('en-IN') : '—'} • {itemsList.length} item(s)
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-neutral-900">{ch.party_name}</div>
                            <div className="text-[10px] text-neutral-500">
                              {String(ch.challan_type || 'APPROVAL').replace(/_/g, ' ')} ({ch.party_type})
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono text-neutral-800">
                              {ch.eway_bill_no || '—'}{' '}
                              <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-[10px] font-sans text-neutral-600">
                                {ch.eway_status || 'NOT_REQUIRED'}
                              </span>
                            </div>
                            <div className="text-[10px] text-neutral-500">
                              {ch.vehicle_dispatch_ref || 'No dispatch ref'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-neutral-900">
                            {fmt(ch.subtotal)}
                          </td>
                          <td className="py-3 px-4">
                            {isConverted ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <Check className="w-2.5 h-2.5" />
                                Converted ({ch.converted_invoice_no})
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                {ch.status}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <AuditBadge variant="table" record={ch} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {canUpdateChallan && !isConverted && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateChallanEway(ch)}
                                  className="px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                                >
                                  E-Way / Ref
                                </button>
                              )}
                              {canUpdateChallan && canCreateVoucher && !isConverted && ch.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  onClick={() => setConvertTarget(ch)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-amber-700 hover:bg-amber-800 text-white rounded-lg cursor-pointer"
                                >
                                  <ArrowRightLeft className="w-3 h-3" />
                                  <span>Convert to Tax Invoice</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => printDeliveryChallan({ shop: activeShop || {}, challan: ch, currency })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Print</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: PARTY LEDGERS */}
        {activeTab === 'ledgers' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { id: 'ALL', label: 'All Parties' },
                  { id: 'CLIENT', label: 'Clients' },
                  { id: 'VENDOR', label: 'Vendors / Suppliers' },
                  { id: 'KARIGAR', label: 'Karigars' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLedgerTypeFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer ${
                      ledgerTypeFilter === f.id
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Search party or client_code..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-xl"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Party / Code</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Opening</th>
                    <th className="py-3 px-4 text-right">Billed</th>
                    <th className="py-3 px-4 text-right">Settled</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {filteredLedgers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-neutral-400">
                        No record
                      </td>
                    </tr>
                  ) : (
                    filteredLedgers.map((l) => (
                      <tr key={l.party_key} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-neutral-900">{l.party_name}</div>
                          <div className="text-[10px] text-neutral-400">
                            {l.voucher_count} voucher(s)
                            {l.unvalued_count > 0 ? ` • ${l.unvalued_count} unvalued draft(s)` : ''}
                            {l.contact ? ` • ${l.contact}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 text-neutral-700 border border-neutral-200">
                            {l.party_type}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-neutral-700">{fmt(l.opening)}</td>
                        <td className="py-3 px-4 text-right font-mono text-neutral-900">{fmt(l.billed)}</td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-700">{fmt(l.settled)}</td>
                        <td className={`py-3 px-4 text-right font-mono font-semibold ${l.balance > 0 ? 'text-amber-700' : l.balance < 0 ? 'text-blue-700' : 'text-neutral-600'}`}>
                          {fmt(l.balance)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canUpdateLedger && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOpeningParty(l);
                                  setOpeningVal(String(l.opening || 0));
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                              >
                                Opening
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePrintPartyStatement(l)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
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
            </div>
          </div>
        )}

        {/* TAB 6: EXPORT HSN SCHEDULE */}
        {activeTab === 'hsn' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { id: 'ALL', label: 'All Taxable Supplies' },
                  { id: 'SALE', label: 'Outward Sales (GSTR-1)' },
                  { id: 'PURCHASE', label: 'Inward Purchases (ITC)' },
                ].map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setHsnScope(sc.id)}
                    className={`px-3 py-1.5 rounded-xl font-medium border cursor-pointer ${
                      hsnScope === sc.id
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {canPrint('hsn') && (
                  <button
                    type="button"
                    disabled={hsnRows.length === 0}
                    onClick={handlePrintHsnSchedule}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-medium rounded-xl disabled:opacity-40 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                )}
                {allowDataExport && canExport('gst_hsn_report') && (
                  <button
                    type="button"
                    disabled={hsnRows.length === 0}
                    onClick={handleDownloadHsnCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-xl disabled:opacity-40 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV / Excel</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3 px-4">HSN / SAC</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">GST %</th>
                    <th className="py-3 px-4 text-right">Taxable Value</th>
                    <th className="py-3 px-4 text-right">CGST</th>
                    <th className="py-3 px-4 text-right">SGST</th>
                    <th className="py-3 px-4 text-right">IGST</th>
                    <th className="py-3 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {hsnRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-neutral-400">
                        No record
                      </td>
                    </tr>
                  ) : (
                    hsnRows.map((r) => (
                      <tr key={`${r.hsn_code}-${r.gst_rate}`} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-neutral-900">{r.hsn_code}</td>
                        <td className="py-3 px-4 text-neutral-700">
                          <div>{r.description}</div>
                          <div className="text-[10px] text-neutral-400">{r.voucher_count} voucher(s) • Qty {r.total_qty}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono">{r.gst_rate}%</td>
                        <td className="py-3 px-4 text-right font-mono">{fmt(r.taxable_value)}</td>
                        <td className="py-3 px-4 text-right font-mono">{fmt(r.cgst_amount)}</td>
                        <td className="py-3 px-4 text-right font-mono">{fmt(r.sgst_amount)}</td>
                        <td className="py-3 px-4 text-right font-mono">{fmt(r.igst_amount)}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-neutral-900">{fmt(r.total_value)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <SaleModal
        isOpen={isSaleOpen}
        onClose={() => setIsSaleOpen(false)}
        onSuccess={() => loadData(true)}
        items={inventoryItems}
      />

      <InvoiceLifecycleModal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        invoice={selectedInvoice}
        activeShop={activeShop}
        onUpdated={() => loadData(true)}
      />

      <RecordPaymentModal
        isOpen={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        target={paymentTarget}
        currency={currency}
        onSaved={() => loadData(true)}
      />

      <CreditDebitNoteModal
        isOpen={isNoteOpen}
        onClose={() => setIsNoteOpen(false)}
        clients={clients}
        currency={currency}
        onSaved={() => loadData(true)}
      />

      <AddExpenseModal
        isOpen={isExpenseOpen}
        onClose={() => setIsExpenseOpen(false)}
        currency={currency}
        onSaved={() => loadData(true)}
      />

      <DeliveryChallanModal
        isOpen={isChallanOpen}
        onClose={() => setIsChallanOpen(false)}
        items={inventoryItems}
        clients={clients}
        currency={currency}
        onSaved={() => loadData(true)}
      />

      <ConvertChallanModal
        isOpen={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        challan={convertTarget}
        activeShop={activeShop}
        currency={currency}
        onConverted={() => loadData(true)}
      />

      {editingOpeningParty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSaveOpening} className="bg-white border border-neutral-200 rounded-2xl max-w-sm w-full p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">Opening Balance</h3>
              <span className="text-[11px] font-mono text-neutral-500">{editingOpeningParty.party_name}</span>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Opening Balance ({currency})</label>
              <input
                type="number"
                step="0.01"
                value={openingVal}
                onChange={(e) => setOpeningVal(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditingOpeningParty(null)} className="px-3.5 py-2 text-neutral-600 rounded-xl hover:bg-neutral-100 cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 bg-amber-700 text-white rounded-xl font-medium cursor-pointer">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </ModuleShell>
  );
};
