import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookUser,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
  ChevronDown,
  ChevronRight,
  Building2,
  Landmark,
  ShieldAlert,
  Check,
  Package,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { apiRequest } from '../../services/api.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { printDocument } from '../../utils/printDocument.js';
import {
  ACCOUNT_TYPE_LABELS,
  OPENING_ENTRY_TYPES,
  RATE_PREFERENCES,
  buildAccountsCsv,
  computeOpeningSummary,
} from '../../utils/accountMasterHelpers.js';

const ACCOUNT_TYPE_BADGE_MAP = {
  CLIENT: 'bg-sky-50 text-sky-800 border-sky-200',
  VENDOR: 'bg-purple-50 text-purple-800 border-purple-200',
  KARIGAR: 'bg-amber-50 text-amber-800 border-amber-200',
  BANK_CASH: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  EXPENSE: 'bg-rose-50 text-rose-800 border-rose-200',
  INCOME: 'bg-teal-50 text-teal-800 border-teal-200',
  ASSET: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  LIABILITY: 'bg-orange-50 text-orange-800 border-orange-200',
  CAPITAL: 'bg-neutral-100 text-neutral-800 border-neutral-300',
  LOAN: 'bg-pink-50 text-pink-800 border-pink-200',
  REFINERY: 'bg-yellow-50 text-yellow-800 border-yellow-200',
};

const emptyBank = () => ({
  bank_name: '',
  ac_name: '',
  ac_no: '',
  branch_address: '',
  ifsc: '',
  swift: '',
});

const emptyShipping = () => ({
  acc_name: '',
  address_1: '',
  address_2: '',
  city: '',
  pincode: '',
  state: '',
  state_code: '',
  country: 'India',
});

const emptyOpeningRow = (currency = 'INR', exchangeRate = 1) => ({
  id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  entry_type: 'NEW_REF',
  bill_no: '',
  ref_no: '',
  entry_date: new Date().toISOString().slice(0, 10),
  currency,
  exchange_rate: exchangeRate,
  amount: '',
  drcr: 'Dr',
  weight_value: '',
  weight_unit: 'g',
  pcs: '',
  linked_item_id: '',
  remarks: '',
});

const buildInitialForm = (nextSeq = 1, nextCode = 'ACC-0001', overrides = {}) => ({
  id: null,
  account_seq: nextSeq,
  account_code: nextCode,
  account_name: '',
  account_group: 'SUNDRY_DEBTORS',
  account_type: 'CLIENT',
  department: '',
  currency: 'INR',
  location: 'MAIN_VAULT',
  stamp: '',
  as_of_date: new Date().toISOString().slice(0, 10),
  close_date: '',
  is_active: true,
  dp_qty_enabled: false,
  client_id: '',
  client_code: '',
  preference: '',
  client_source: 'OFFLINE',
  sync_to_client_passport: false,
  employee_id: '',
  more_employee_details: false,
  login_id: '',
  portal_password: '',
  has_portal_credentials: false,
  opening_amount: '',
  opening_exchange_rate: '1',
  opening_drcr: 'Dr',
  maintain_bill_wise: false,
  opening_entries: [],
  billing_acc_name: '',
  billing_address_1: '',
  billing_address_2: '',
  billing_city: '',
  billing_pincode: '',
  billing_state: '',
  billing_state_code: '',
  billing_country: 'India',
  mobile: '',
  contact_no: '',
  fax: '',
  email: '',
  web: '',
  same_as_billing: true,
  shipping_addresses: [],
  contact_person: '',
  gstin: '',
  pan_no: '',
  iec_code: '',
  uid_no: '',
  other_1: '',
  other_2: '',
  other_3: '',
  remarks: '',
  price_type: '',
  tds_applicable: false,
  tds_percent: '',
  tcs_applicable: false,
  tcs_percent: '',
  discount_percent: '',
  credit_days: '',
  no_of_inst: '',
  credit_limit: '',
  dob: '',
  target_amount: '',
  tax_percent: '',
  rate_preference: 'PRICE_ON_SALE',
  margin_percent: '',
  salesman_name: '',
  comm1_percent: '',
  comm2_percent: '',
  bank_primary: emptyBank(),
  bank_secondary: emptyBank(),
  attachment_url: '',
  attachment_file_id: '',
  attachment_driver: '',
  ...overrides,
});

const mapAccountToFormState = (acc, mode = 'admin') => {
  const entries = Array.isArray(acc.opening_entries)
    ? acc.opening_entries.map((r) => ({
        ...r,
        entry_date: r.entry_date ? String(r.entry_date).slice(0, 10) : '',
        amount: r.amount ?? '',
        exchange_rate: r.exchange_rate ?? 1,
        weight_value: r.weight_value ?? '',
        pcs: r.pcs ?? '',
        linked_item_id: r.linked_item_id || '',
      }))
    : [];
  return {
    ...buildInitialForm(acc.account_seq || 1, acc.account_code || 'ACC-0001'),
    ...acc,
    account_group:
      mode === 'client' ? acc.account_group || 'SUNDRY_DEBTORS' : acc.account_group || 'SUNDRY_DEBTORS',
    account_type: mode === 'client' ? 'CLIENT' : acc.account_type || 'CLIENT',
    as_of_date: acc.as_of_date ? String(acc.as_of_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
    close_date: acc.close_date ? String(acc.close_date).slice(0, 10) : '',
    dob: acc.dob ? String(acc.dob).slice(0, 10) : '',
    client_id: acc.client_id ? String(acc.client_id) : '',
    client_code: acc.client_code || '',
    preference: acc.preference || '',
    client_source: acc.client_source || (mode === 'client' ? 'OFFLINE' : 'ACCOUNT_MASTER'),
    portal_password: '',
    has_portal_credentials: Boolean(acc.has_portal_credentials),
    opening_amount: acc.opening_amount ?? '',
    opening_exchange_rate: acc.opening_exchange_rate ?? '1',
    opening_entries: entries,
    shipping_addresses: Array.isArray(acc.shipping_addresses) ? acc.shipping_addresses : [],
    bank_primary: { ...emptyBank(), ...(acc.bank_primary || {}) },
    bank_secondary: { ...emptyBank(), ...(acc.bank_secondary || {}) },
    tds_percent: acc.tds_percent ?? '',
    tcs_percent: acc.tcs_percent ?? '',
    discount_percent: acc.discount_percent ?? '',
    credit_days: acc.credit_days ?? '',
    no_of_inst: acc.no_of_inst ?? '',
    credit_limit: acc.credit_limit ?? '',
    target_amount: acc.target_amount ?? '',
    tax_percent: acc.tax_percent ?? '',
    margin_percent: acc.margin_percent ?? '',
    comm1_percent: acc.comm1_percent ?? '',
    comm2_percent: acc.comm2_percent ?? '',
  };
};

const formatCurrency = (n, symbol = '₹') =>
  `${symbol}${Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const AccountMasterPanel = () => {
  const { activeShop } = useAuth();
  const { canTab, canPrint, allowDataExport } = useModulePermissions('admin');
  const canCreate = canTab('accounts', 'create');
  const canUpdate = canTab('accounts', 'update');
  const canDelete = canTab('accounts', 'delete');
  const canPrintAccounts = canPrint('accounts');

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'form' | 'stock_ledger'
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [conflictAccount, setConflictAccount] = useState(null);
  const [selectedAccount, setSelectedAccount] = useState(null);

  const [accounts, setAccounts] = useState([]);
  const [stockLedger, setStockLedger] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, total_dr: 0, total_cr: 0 });
  const [canEditAccountCode, setCanEditAccountCode] = useState(false);
  const [canViewClientNames, setCanViewClientNames] = useState(true);

  const [options, setOptions] = useState({
    next_seq: 1,
    next_account_code: 'ACC-0001',
    suggested_next_client_code: 'CL-1001',
    clients: [],
    employees: [],
    inventory_items: [],
  });

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const showToast = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadAll = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const accRes = await apiRequest('/accounts?with_options=1');
      if (!accRes?.success) {
        throw new Error(accRes?.message || 'Failed to load Account Master.');
      }
      setAccounts(accRes.accounts || []);
      setStockLedger(accRes.stock_opening_ledger || []);
      setStats(accRes.stats || { total: 0, active: 0, total_dr: 0, total_cr: 0 });
      setCanEditAccountCode(Boolean(accRes.can_edit_account_code));
      setCanViewClientNames(Boolean(accRes.can_view_client_names));
      const optRes = accRes.form_options;
      if (optRes) {
        setOptions({
          next_seq: optRes.next_seq || 1,
          next_account_code: optRes.next_account_code || 'ACC-0001',
          suggested_next_client_code: optRes.suggested_next_client_code || 'CL-1001',
          clients: optRes.clients || [],
          employees: optRes.employees || [],
          inventory_items: optRes.inventory_items || [],
        });
      }
    } catch (err) {
      const msg = err.message || 'Failed to load Account Master.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (accounts || []).filter((a) => {
      if (typeFilter !== 'ALL' && String(a.account_type || '').toUpperCase() !== typeFilter) return false;
      if (groupFilter !== 'ALL' && String(a.account_group || '').toUpperCase() !== groupFilter) return false;
      if (statusFilter === 'ACTIVE' && a.is_active === false) return false;
      if (statusFilter === 'INACTIVE' && a.is_active !== false) return false;
      if (!q) return true;
      return [
        a.account_code,
        a.account_name,
        a.client_code,
        a.account_group,
        a.account_type,
        a.gstin,
        a.pan_no,
        a.mobile,
        a.billing_city,
        String(a.account_seq || ''),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [accounts, typeFilter, groupFilter, statusFilter, search]);

  const stockTotals = useMemo(() => {
    return (Array.isArray(stockLedger) ? stockLedger : []).reduce(
      (acc, l) => {
        const w = Number(l?.weight_value || 0);
        if (l?.weight_unit === 'ct') acc.ct += w;
        else if (l?.weight_unit === 'kg') acc.g += w * 1000;
        else acc.g += w;
        acc.pcs += Number(l?.pcs || 0);
        return acc;
      },
      { g: 0, ct: 0, pcs: 0 }
    );
  }, [stockLedger]);

  const openNewForm = () => {
    setSelectedAccount(null);
    setViewMode('form');
  };

  const openEditForm = (acc) => {
    setSelectedAccount(acc);
    setViewMode('form');
  };

  const handleDuplicate = async (accId) => {
    try {
      const res = await apiRequest(`/accounts/${accId}/duplicate`, { method: 'POST' });
      if (res?.success) {
        showToast(res.message || 'Account duplicated.');
        await loadAll();
        if (res.account) {
          setSelectedAccount(res.account);
          setViewMode('form');
        }
      }
    } catch (err) {
      showToast(err.message || 'Failed to duplicate account.', 'error');
    }
  };

  const handleDelete = async (acc) => {
    if (Number(acc?.usage_count || 0) > 0) return;
    if (!window.confirm(`Delete account '${acc.account_code} — ${acc.account_name}'?`)) return;
    setConflictAccount(null);
    try {
      const res = await apiRequest(`/accounts/${acc.id}`, { method: 'DELETE' });
      if (res?.success) {
        showToast(res.message || 'Account deleted.');
        await loadAll();
        if (selectedAccount?.id === acc.id) {
          setSelectedAccount(null);
          setViewMode('list');
        }
      }
    } catch (err) {
      const msg = err.message || 'Failed to delete account.';
      if (msg.toLowerCase().includes('in use') || msg.toLowerCase().includes('referenced')) {
        setConflictAccount(acc);
      }
      showToast(msg, 'error');
    }
  };

  const handleToggleAccountActive = async (acc) => {
    if (!acc?.id || !canUpdate) return;
    try {
      const nextActive = acc.is_active === false;
      const res = await apiRequest(`/accounts/${acc.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...acc, is_active: nextActive }),
      });
      if (res?.success) {
        setConflictAccount(null);
        showToast(nextActive ? `Restored '${acc.account_code}' to Active.` : `Marked '${acc.account_code}' Inactive.`);
        await loadAll();
      }
    } catch (err) {
      showToast(err.message || 'Failed to update account status.', 'error');
    }
  };

  const handleExportCsv = () => {
    const csv = buildAccountsCsv(filteredAccounts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `account-master-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintRegister = () => {
    printDocument({
      shop: activeShop || {},
      docType: 'ACCOUNT MASTER REGISTER',
      title: 'Account Master Register',
      docNumber: `ACCOUNTS-${filteredAccounts.length}`,
      columns: [
        { key: 'code', label: 'Code' },
        { key: 'name', label: 'Account Name' },
        { key: 'type', label: 'Type' },
        { key: 'group', label: 'Group' },
        { key: 'gstin', label: 'GSTIN' },
        { key: 'opening', label: 'Opening', align: 'right' },
      ],
      rows: filteredAccounts.map((a) => ({
        code: a.account_code,
        name: a.client_code ? `${a.account_name} (${a.client_code})` : a.account_name,
        type: ACCOUNT_TYPE_LABELS[a.account_type] || a.account_type,
        group: a.account_group,
        gstin: a.is_masked ? '—' : a.gstin || '—',
        opening: `${formatCurrency(a.opening_base_amount)} ${a.opening_drcr || 'Dr'}`,
      })),
      summary: [
        { label: 'Total Accounts', value: String(stats.total) },
        { label: 'Total Opening (Dr)', value: formatCurrency(stats.total_dr) },
        { label: 'Total Opening (Cr)', value: formatCurrency(stats.total_cr), bold: true },
      ],
    });
  };

  return (
    <div className="space-y-5">
      {/* Error State Banner */}
      {loadError && !loading && (
        <div className="px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadAll}
            className="px-3 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 font-medium hover:bg-rose-100 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex items-center gap-2">
            {conflictAccount && canUpdate && conflictAccount.is_active !== false && (
              <button
                type="button"
                onClick={() => handleToggleAccountActive(conflictAccount)}
                className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
              >
                Mark Inactive Instead
              </button>
            )}
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Header Strip & Sub-Mode Pills */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
            <BookUser className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Master Account Manager (Account Master)</h2>
            <p className="text-[11px] text-neutral-500">
              Unified ledger setup for Clients, Vendors, Karigars, Banks, Expenses, Income, Assets, Loans &amp; Refineries with idempotent openings.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                viewMode === 'list' ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
              }`}
            >
              Account Register ({accounts.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('stock_ledger')}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                viewMode === 'stock_ledger' ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
              }`}
            >
              Stock Opening Ledger ({stockLedger.length})
            </button>
          </div>

          {canCreate && viewMode !== 'form' && (
            <button
              type="button"
              onClick={openNewForm}
              className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Account</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Registered Accounts</span>
          <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats?.total ?? 0}</span>
          <span className="text-[11px] text-neutral-400">{stats?.active ?? 0} Active</span>
        </div>
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Total Opening (Dr)</span>
          <span className="text-xl font-semibold text-emerald-700 font-mono mt-1 block">
            {formatCurrency(stats?.total_dr ?? 0)}
          </span>
        </div>
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Total Opening (Cr)</span>
          <span className="text-xl font-semibold text-amber-800 font-mono mt-1 block">
            {formatCurrency(stats?.total_cr ?? 0)}
          </span>
        </div>
        <div className="bg-white rounded-2xl border border-neutral-200 p-4">
          <span className="text-[11px] font-medium text-neutral-500 block">Stock Opening Ledger</span>
          <span className="text-lg font-semibold text-neutral-900 font-mono mt-1 block">
            {Number(stockTotals?.g || 0).toFixed(3)} g • {Number(stockTotals?.ct || 0).toFixed(3)} ct
          </span>
          <span className="text-[11px] text-neutral-400">
            {(stockLedger || []).length} entries • {Number(stockTotals?.pcs || 0)} pcs
          </span>
        </div>
      </div>

      {/* VIEW 1: Account Register List */}
      {viewMode === 'list' && (
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search code, name, CL-code, GSTIN, mobile..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="w-44">
                <MasterSelect
                  moduleKey="accounting"
                  masterType="account_type"
                  value={typeFilter === 'ALL' ? '' : typeFilter}
                  onChange={(val) => setTypeFilter(val || 'ALL')}
                  allowEmpty
                  emptyLabel="All Types"
                  forceReadOnly
                />
              </div>

              <div className="w-48">
                <MasterSelect
                  moduleKey="accounting"
                  masterType="account_group"
                  value={groupFilter === 'ALL' ? '' : groupFilter}
                  onChange={(val) => setGroupFilter(val || 'ALL')}
                  allowEmpty
                  emptyLabel="All Groups"
                  forceReadOnly
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">De-Activated Only</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {allowDataExport && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              )}
              {canPrintAccounts && (
                <button
                  type="button"
                  onClick={handlePrintRegister}
                  className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              )}
              <button
                type="button"
                onClick={loadAll}
                className="p-1.5 rounded-xl border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3 px-4">ID / Code</th>
                  <th className="py-3 px-4">Account Name</th>
                  <th className="py-3 px-4">Origin / Type &amp; Group</th>
                  <th className="py-3 px-4 text-right">Opening Balance</th>
                  <th className="py-3 px-4">Tax / Credit Terms</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-neutral-400">
                      Loading accounts...
                    </td>
                  </tr>
                ) : filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-neutral-400">
                      No record
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((acc) => {
                    const typeBadgeCls =
                      ACCOUNT_TYPE_BADGE_MAP[String(acc.account_type || '').toUpperCase()] ||
                      'bg-neutral-100 text-neutral-700 border-neutral-200';
                    const entriesCount = Array.isArray(acc.opening_entries) ? acc.opening_entries.length : 0;
                    return (
                      <tr key={acc.id} className="hover:bg-neutral-50/70 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-neutral-900">{acc.account_code}</div>
                          <div className="text-[10px] text-neutral-400 font-mono">
                            #{acc.account_seq}
                            {acc.client_code ? ` • ${acc.client_code}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            {acc.attachment_url && (
                              <img
                                src={resolveImageUrl(acc.attachment_url)}
                                alt={acc.account_code}
                                className="w-7 h-7 rounded-lg object-cover border border-neutral-200 shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="font-medium text-neutral-900 flex items-center gap-1.5">
                                <span>{acc.account_name}</span>
                                {acc.is_masked && (
                                  <span
                                    title="Real client name masked per staff RBAC privacy rules"
                                    className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[9px] font-mono inline-flex items-center gap-0.5"
                                  >
                                    <Lock className="w-2.5 h-2.5" /> Masked
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {acc.billing_city || '—'}
                                {!acc.is_masked && acc.mobile ? ` • ${acc.mobile}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${typeBadgeCls}`}>
                            {ACCOUNT_TYPE_LABELS[acc.account_type] || acc.account_type}
                          </span>
                          <div className="text-[11px] text-neutral-500 mt-1">{acc.account_group}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono whitespace-nowrap">
                          <div className="font-semibold text-neutral-900">
                            {formatCurrency(acc.opening_base_amount)}{' '}
                            <span className={acc.opening_drcr === 'Cr' ? 'text-amber-800' : 'text-emerald-700'}>
                              {acc.opening_drcr || 'Dr'}
                            </span>
                          </div>
                          {acc.maintain_bill_wise && (
                            <div className="text-[10px] text-neutral-500">Bill-wise ({entriesCount} rows)</div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-[11px] text-neutral-600">
                          <div>{acc.gstin ? `GST: ${acc.gstin}` : 'No GSTIN'}</div>
                          <div className="text-neutral-400">
                            {acc.credit_days || 0}d • Limit {formatCurrency(acc.credit_limit)}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap space-y-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                              acc.is_active !== false
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                            }`}
                          >
                            {acc.is_active !== false ? 'Active' : 'De-Activated'}
                          </span>
                          {Number(acc.usage_count || 0) > 0 && (
                            <div
                              title={`In use by: ${acc.usage_summary || `${acc.usage_count} record(s)`}`}
                              className="text-[10px] font-mono text-blue-700"
                            >
                              {acc.usage_count} ref{Number(acc.usage_count) === 1 ? '' : 's'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <AuditBadge variant="table" record={acc} />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => openEditForm(acc)}
                            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                            title={canUpdate ? 'Edit Account' : 'View Account'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canCreate && (
                            <button
                              type="button"
                              onClick={() => handleDuplicate(acc.id)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-amber-800 hover:bg-amber-50 cursor-pointer"
                              title="Duplicate Account"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => handleToggleAccountActive(acc)}
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-amber-900 hover:bg-amber-50 cursor-pointer"
                              title={acc.is_active !== false ? 'Archive / Mark Inactive' : 'Restore Active'}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (() => {
                            const accUsage = Number(acc.usage_count || 0);
                            return (
                              <button
                                type="button"
                                disabled={accUsage > 0}
                                onClick={() => handleDelete(acc)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                title={
                                  accUsage > 0
                                    ? `Cannot delete '${acc.client_code || acc.account_code}': in use by ${acc.usage_summary || `${accUsage} record(s)`}. Archive / Mark Inactive instead.`
                                    : 'Delete Account'
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            );
                          })()}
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

      {/* VIEW 2: Stock Opening Ledger */}
      {viewMode === 'stock_ledger' && (
        <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Stock &amp; Metal Opening Ledger</h3>
              <p className="text-[11px] text-neutral-500">
                Idempotently posted weight, carat, piece &amp; currency opening rows linked from Account Master entries.
              </p>
            </div>
            <span className="text-xs font-mono text-neutral-500">{stockLedger.length} entries</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Account</th>
                  <th className="py-3 px-4">Ref No</th>
                  <th className="py-3 px-4">Linked Inventory SKU</th>
                  <th className="py-3 px-4 text-right">Weight</th>
                  <th className="py-3 px-4 text-right">Pcs</th>
                  <th className="py-3 px-4 text-right">Base Amount</th>
                  <th className="py-3 px-4">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {stockLedger.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-neutral-400">
                      No record
                    </td>
                  </tr>
                ) : (
                  stockLedger.map((l) => (
                    <tr key={l.id} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-neutral-600">
                        {l.entry_date ? String(l.entry_date).slice(0, 10) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-neutral-900">{l.party_name}</div>
                        <div className="text-[11px] font-mono text-neutral-500">{l.account_code}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-neutral-700">{l.ref_no || '—'}</td>
                      <td className="py-3 px-4 text-neutral-700">
                        {l.item_sku ? `${l.item_sku} — ${l.item_name}` : 'Opening Account Metal/Qty Balance'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {Number(l.weight_value || 0).toFixed(3)} {l.weight_unit || 'g'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{l.pcs || 0}</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {formatCurrency(l.base_amount)} {l.drcr}
                      </td>
                      <td className="py-3 px-4">
                        <AuditBadge variant="table" record={l} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: Account Master Create / Edit Form */}
      {viewMode === 'form' && (
        <AccountMasterForm
          mode="admin"
          initialAccount={selectedAccount}
          initialOptions={options}
          canCreate={canCreate}
          canUpdate={canUpdate}
          canEditAccountCode={canEditAccountCode}
          canViewClientNames={canViewClientNames}
          activeShop={activeShop}
          showToast={showToast}
          onCancel={() => {
            setSelectedAccount(null);
            setViewMode('list');
          }}
          onSaved={async () => {
            setSelectedAccount(null);
            await loadAll();
            setViewMode('list');
          }}
          onDuplicate={handleDuplicate}
        />
      )}
    </div>
  );
};

export const AccountMasterForm = ({
  mode = 'admin',
  initialAccount = null,
  editingAccountId = null,
  initialOptions = null,
  canCreate = true,
  canUpdate = true,
  canEditAccountCode: propCanEditCode = false,
  canViewClientNames: propCanViewNames = true,
  onCancel,
  onSaved,
  onDuplicate,
  activeShop: propActiveShop,
  showToast: propShowToast,
}) => {
  const { activeShop: ctxShop } = useAuth();
  const activeShop = propActiveShop || ctxShop;
  const isClientMode = mode === 'client';
  const apiBase = isClientMode ? '/clients' : '/accounts';

  const [localOptions, setLocalOptions] = useState(
    initialOptions || {
      next_seq: 1,
      next_account_code: 'ACC-0001',
      suggested_next_client_code: 'CL-1001',
      can_edit_account_code: false,
      can_view_client_names: true,
      clients: [],
      employees: [],
      inventory_items: [],
    }
  );
  const options = initialOptions || localOptions;
  const canEditAccountCode = Boolean(propCanEditCode || options?.can_edit_account_code);
  const canViewClientNames = Boolean(propCanViewNames && options?.can_view_client_names !== false);

  const [form, setForm] = useState(() => {
    if (initialAccount) return mapAccountToFormState(initialAccount, mode);
    return buildInitialForm(
      options?.next_seq || 1,
      options?.next_account_code || 'ACC-0001',
      isClientMode
        ? {
            account_type: 'CLIENT',
            account_group: 'SUNDRY_DEBTORS',
            client_code: options?.suggested_next_client_code || 'CL-1001',
            client_source: 'OFFLINE',
          }
        : {}
    );
  });
  const [loadingForm, setLoadingForm] = useState(Boolean(editingAccountId && !initialAccount?.id));
  const [saving, setSaving] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [formError, setFormError] = useState('');
  const [expandOpeningGrid, setExpandOpeningGrid] = useState(() =>
    Boolean(initialAccount?.maintain_bill_wise) ||
    (Array.isArray(initialAccount?.opening_entries) && initialAccount.opening_entries.length > 0)
  );
  const [showSecondaryBank, setShowSecondaryBank] = useState(() => {
    const b2 = initialAccount?.bank_secondary || {};
    return Boolean(b2.bank_name || b2.ac_no || b2.ifsc);
  });

  const notify = (msg, type = 'success') => {
    if (type === 'error') setFormError(msg);
    else setFormError('');
    if (typeof propShowToast === 'function') {
      propShowToast(msg, type);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        let fetchedOpt = initialOptions;
        if (!initialOptions) {
          const optRes = await apiRequest(`${apiBase}/form-options`);
          if (!cancelled && optRes?.success) {
            fetchedOpt = {
              next_seq: optRes.next_seq || 1,
              next_account_code: optRes.next_account_code || 'ACC-0001',
              suggested_next_client_code: optRes.suggested_next_client_code || 'CL-1001',
              can_edit_account_code: Boolean(optRes.can_edit_account_code),
              can_view_client_names: optRes.can_view_client_names !== false,
              clients: optRes.clients || [],
              employees: optRes.employees || [],
              inventory_items: optRes.inventory_items || [],
            };
            setLocalOptions(fetchedOpt);
          }
        }

        if (editingAccountId) {
          setLoadingForm(true);
          const detailRes = await apiRequest(`${apiBase}/${editingAccountId}`);
          if (!cancelled && detailRes?.success && detailRes.account) {
            const acc = detailRes.account;
            setForm(mapAccountToFormState(acc, mode));
            setExpandOpeningGrid(
              Boolean(acc.maintain_bill_wise) || (Array.isArray(acc.opening_entries) && acc.opening_entries.length > 0)
            );
            const b2 = acc.bank_secondary || {};
            setShowSecondaryBank(Boolean(b2.bank_name || b2.ac_no || b2.ifsc));
          }
        } else if (initialAccount) {
          if (!cancelled) {
            setForm(mapAccountToFormState(initialAccount, mode));
          }
        } else if (fetchedOpt && !cancelled) {
          setForm((prev) => ({
            ...prev,
            account_seq: prev.id ? prev.account_seq : fetchedOpt.next_seq || prev.account_seq,
            account_code: prev.id ? prev.account_code : fetchedOpt.next_account_code || prev.account_code,
            client_code:
              prev.id || prev.client_code
                ? prev.client_code
                : isClientMode
                  ? fetchedOpt.suggested_next_client_code || 'CL-1001'
                  : '',
          }));
        }
      } catch (err) {
        if (!cancelled) setFormError(err.message || 'Failed to load account details.');
      } finally {
        if (!cancelled) setLoadingForm(false);
      }
    };
    hydrate();
    return () => {
      cancelled = true;
    };
  }, [editingAccountId, apiBase, mode]);

  const openingSummary = useMemo(
    () =>
      computeOpeningSummary({
        openingAmount: form.opening_amount,
        exchangeRate: form.opening_exchange_rate,
        openingDrCr: form.opening_drcr,
        maintainBillWise: form.maintain_bill_wise,
        openingEntries: form.opening_entries,
        currency: form.currency,
      }),
    [
      form.opening_amount,
      form.opening_exchange_rate,
      form.opening_drcr,
      form.maintain_bill_wise,
      form.opening_entries,
      form.currency,
    ]
  );

  const handleSave = async (e) => {
    e.preventDefault();
    if (!String(form.account_name || '').trim()) {
      notify(isClientMode ? 'Client Name is required.' : 'Account Name is required.', 'error');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        account_type: isClientMode ? 'CLIENT' : form.account_type,
        account_group: isClientMode ? form.account_group || 'SUNDRY_DEBTORS' : form.account_group,
        client_id: form.client_id ? Number(form.client_id) : null,
      };
      if (form.portal_password && String(form.portal_password).trim()) {
        payload.portal_password = String(form.portal_password).trim();
      } else {
        delete payload.portal_password;
      }
      const isEditing = Boolean(form.id);
      const res = await apiRequest(isEditing ? `${apiBase}/${form.id}` : apiBase, {
        method: isEditing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        notify(res.message || (isClientMode ? 'Client saved.' : 'Account saved.'));
        if (typeof onSaved === 'function') {
          await onSaved(res.account || res);
        }
      }
    } catch (err) {
      notify(err.message || 'Failed to save record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const res = await uploadShopFiles({
        files: [file],
        module: isClientMode ? 'clients' : 'general',
        entityRef: form.client_code || form.account_code || 'accounts',
      });
      const uploaded = res?.file || res?.files?.[0];
      if (uploaded) {
        setForm((p) => ({
          ...p,
          attachment_url: uploaded.public_url || uploaded.relative_path,
          attachment_file_id: uploaded.id || '',
          attachment_driver: uploaded.storage_driver || '',
        }));
        notify(`Uploaded via ${uploaded.storage_driver || 'Files'} driver.`);
      }
    } catch (err) {
      notify(err.message || 'Failed to upload attachment.', 'error');
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  };

  const handlePrintSingleAccount = () => {
    printDocument({
      shop: activeShop || {},
      docType: isClientMode ? 'CLIENT MASTER CARD' : 'ACCOUNT MASTER CARD',
      title: form.account_name || form.account_code,
      docNumber: form.client_code || form.account_code,
      date: form.as_of_date,
      party: {
        name: form.account_name,
        phone: form.mobile || form.contact_no,
        address: [form.billing_address_1, form.billing_address_2, form.billing_city, form.billing_state]
          .filter(Boolean)
          .join(', '),
        gstin: form.gstin,
      },
      metaLines: [
        `Group: ${form.account_group}`,
        `Type: ${ACCOUNT_TYPE_LABELS[form.account_type] || form.account_type}`,
        form.client_code ? `Client Code: ${form.client_code}` : null,
        `Currency: ${form.currency} (Exch @ ${form.opening_exchange_rate})`,
        `Credit Terms: ${form.credit_days || 0} Days • Limit: ${formatCurrency(form.credit_limit)}`,
      ].filter(Boolean),
      columns: [
        { key: 'type', label: 'Entry Type' },
        { key: 'ref', label: 'Bill / Ref No' },
        { key: 'date', label: 'Date' },
        { key: 'wt', label: 'Wt / Pcs', align: 'right' },
        { key: 'amt', label: 'Base Amt', align: 'right' },
        { key: 'drcr', label: 'Dr/Cr', align: 'right' },
      ],
      rows:
        openingSummary.rows.length > 0
          ? openingSummary.rows.map((r) => ({
              type: r.entry_type,
              ref: [r.bill_no, r.ref_no].filter(Boolean).join(' / ') || '—',
              date: r.entry_date || '—',
              wt: `${r.weight_value || 0} ${r.weight_unit} / ${r.pcs || 0} pcs`,
              amt: formatCurrency(r.base_amount),
              drcr: r.drcr,
            }))
          : [
              {
                type: 'OPENING_BALANCE',
                ref: form.account_code,
                date: form.as_of_date,
                wt: '—',
                amt: formatCurrency(openingSummary.opening_base_amount),
                drcr: openingSummary.opening_drcr,
              },
            ],
      summary: [
        {
          label: 'Net Opening Balance',
          value: `${formatCurrency(openingSummary.opening_base_amount)} ${openingSummary.opening_drcr}`,
          bold: true,
        },
      ],
      audit: form.id ? form : null,
    });
  };

  const isClientType = isClientMode || String(form.account_type || '').toUpperCase() === 'CLIENT';

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {formError && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <span>{formError}</span>
          <button type="button" onClick={() => setFormError('')} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loadingForm && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          Loading full Account Master details...
        </div>
      )}

      {/* Form Sticky Action Bar */}
      <div className="bg-white rounded-2xl border border-neutral-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-mono font-semibold">
            ID #{form.account_seq}
          </span>
          <span className="text-sm font-semibold text-neutral-900">
            {form.id
              ? `${isClientMode ? 'Edit Client Account' : 'Edit Account'}: ${form.client_code || form.account_code}`
              : isClientMode
                ? 'New Unified Client (Account Master)'
                : 'Create Account Master'}
          </span>
          {!canViewClientNames && form.is_masked && (
            <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 text-[11px] inline-flex items-center gap-1">
              <Lock className="w-3 h-3" /> Client PII Masked
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isClientMode && form.id && canCreate && typeof onDuplicate === 'function' && (
            <button
              type="button"
              onClick={() => onDuplicate(form.id)}
              className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicate</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintSingleAccount}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          {typeof onCancel === 'function' && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-600 cursor-pointer"
            >
              {isClientMode ? 'Cancel' : 'Cancel / Register'}
            </button>
          )}
          {(form.id ? canUpdate : canCreate) && (
            <button
              type="submit"
              disabled={saving || loadingForm}
              className="px-5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : isClientMode ? 'Save Client Account' : 'Save Account'}</span>
            </button>
          )}
        </div>
      </div>

          {/* Zone A: Core Classification + Opening Header */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-white rounded-2xl border border-neutral-200 p-5 space-y-3.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
                <h3 className="font-semibold text-neutral-900">Account Classification &amp; Hierarchy</h3>
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_active === false}
                      onChange={(e) => setForm((p) => ({ ...p, is_active: !e.target.checked }))}
                      className="accent-rose-600"
                    />
                    <span>De-Active Acc.</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.dp_qty_enabled)}
                      onChange={(e) => setForm((p) => ({ ...p, dp_qty_enabled: e.target.checked }))}
                      className="accent-amber-700"
                    />
                    <span>DP Qty</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Account Code {canEditAccountCode ? '' : '(Auto / Locked)'}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={form.account_code}
                      readOnly={!canEditAccountCode}
                      disabled={!canEditAccountCode}
                      onChange={(e) => setForm((p) => ({ ...p, account_code: e.target.value.toUpperCase() }))}
                      className={`w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono ${
                        canEditAccountCode ? 'bg-white' : 'bg-neutral-100 text-neutral-600'
                      }`}
                    />
                    {!canEditAccountCode && <Lock className="w-3.5 h-3.5 text-neutral-400 absolute right-3 top-2.5" />}
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Opening / As-Of Date</label>
                  <input
                    type="date"
                    value={form.as_of_date}
                    onChange={(e) => setForm((p) => ({ ...p, as_of_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Close Date (C.Date)</label>
                  <input
                    type="date"
                    value={form.close_date}
                    onChange={(e) => setForm((p) => ({ ...p, close_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  {isClientMode ? 'Client Full Name *' : 'Account Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.account_name}
                  onChange={(e) => setForm((p) => ({ ...p, account_name: e.target.value }))}
                  placeholder={
                    isClientMode
                      ? 'e.g. Ananya Rajawat / Showroom VIP Buyer'
                      : 'e.g. Bhavya Bullion & Refiners / HDFC Current A/c / Karigar Ramesh'
                  }
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Account Group (Under Group) *</label>
                  {isClientMode ? (
                    <div className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-100 text-neutral-700 font-medium flex items-center justify-between">
                      <span>Sundry Debtors ({form.account_group || 'SUNDRY_DEBTORS'})</span>
                      <Lock className="w-3.5 h-3.5 text-neutral-400" />
                    </div>
                  ) : (
                    <MasterSelect
                      moduleKey="accounting"
                      masterType="account_group"
                      value={form.account_group}
                      required
                      onChange={(val) => setForm((p) => ({ ...p, account_group: val }))}
                      placeholder="Select Account Group..."
                    />
                  )}
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Account Type *</label>
                  {isClientMode ? (
                    <div className="w-full px-3 py-2 border border-amber-200 rounded-xl bg-amber-50 text-amber-900 font-medium flex items-center justify-between">
                      <span>Client / Customer (CLIENT)</span>
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                    </div>
                  ) : (
                    <MasterSelect
                      moduleKey="accounting"
                      masterType="account_type"
                      value={form.account_type}
                      required
                      onChange={(val) => setForm((p) => ({ ...p, account_type: val }))}
                      placeholder="Select Type..."
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Department</label>
                  <MasterSelect
                    moduleKey="hr"
                    masterType="department"
                    value={form.department}
                    allowEmpty
                    emptyLabel="None"
                    onChange={(val) => setForm((p) => ({ ...p, department: val }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Currency *</label>
                  <MasterSelect
                    moduleKey="accounting"
                    masterType="currency"
                    value={form.currency}
                    required
                    onChange={(val, masterObj) => {
                      const defRate = masterObj?.meta?.exchange_rate;
                      setForm((p) => ({
                        ...p,
                        currency: val || 'INR',
                        opening_exchange_rate: defRate ? String(defRate) : p.opening_exchange_rate,
                      }));
                    }}
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Location / Vault</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="vault_location"
                    value={form.location}
                    allowEmpty
                    emptyLabel="Default"
                    onChange={(val) => setForm((p) => ({ ...p, location: val }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Stamp / Hallmark Tag</label>
                  <input
                    type="text"
                    value={form.stamp}
                    onChange={(e) => setForm((p) => ({ ...p, stamp: e.target.value }))}
                    placeholder="e.g. BIS 916 / Brand Stamp"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                  />
                </div>
                {isClientType ? (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-medium text-neutral-700">Unique Client Code</label>
                      {options?.suggested_next_client_code && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({ ...p, client_code: options.suggested_next_client_code }))
                          }
                          className="text-[11px] text-amber-700 hover:underline cursor-pointer"
                        >
                          Auto ({options.suggested_next_client_code})
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={form.client_code}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          client_code: e.target.value.toUpperCase().replace(/\s+/g, '-'),
                        }))
                      }
                      placeholder={options?.suggested_next_client_code || 'Auto CL-1001'}
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono uppercase bg-neutral-50"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Link Client Code (Client Passport)</label>
                    <select
                      value={form.client_id}
                      onChange={(e) => {
                        const cid = e.target.value;
                        const found = options.clients.find((c) => String(c.id) === cid);
                        setForm((p) => ({
                          ...p,
                          client_id: cid,
                          client_code: found ? found.client_code : '',
                        }));
                      }}
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                    >
                      <option value="">-- Optional Client Link --</option>
                      {options.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.display_name} {c.city ? `(${c.city})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {isClientType && (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Client Preference / Taste Tag</label>
                  <MasterSelect
                    moduleKey="clients"
                    masterType="client_preference"
                    allowEmpty
                    emptyLabel="Select preference..."
                    value={form.preference}
                    onChange={(val) => setForm((p) => ({ ...p, preference: val }))}
                    placeholder="Select preference..."
                  />
                </div>
              )}

              {!isClientMode && form.account_type === 'CLIENT' && !form.client_id && (
                <label className="inline-flex items-center gap-2 pt-1 text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.sync_to_client_passport)}
                    onChange={(e) => setForm((p) => ({ ...p, sync_to_client_passport: e.target.checked }))}
                    className="accent-amber-700"
                  />
                  <span>Auto-create linked Client Passport &amp; anonymized client_code on save</span>
                </label>
              )}
            </div>

            {/* Opening Summary Card */}
            <div className="lg:col-span-6 bg-white rounded-2xl border border-neutral-200 p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-100">
                <h3 className="font-semibold text-neutral-900">Opening Balance &amp; Bill-Wise Ledger</h3>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 font-medium text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.maintain_bill_wise)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setForm((p) => ({
                          ...p,
                          maintain_bill_wise: checked,
                          opening_entries:
                            checked && (!p.opening_entries || p.opening_entries.length === 0)
                              ? [emptyOpeningRow(p.currency, Number(p.opening_exchange_rate || 1))]
                              : p.opening_entries,
                        }));
                        if (checked) setExpandOpeningGrid(true);
                      }}
                      className="accent-amber-700"
                    />
                    <span>Maintain Bill Wise Detail</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setExpandOpeningGrid((v) => !v)}
                    className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {expandOpeningGrid ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    <span>Opening Entries Grid ({form.opening_entries?.length || 0})</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Opening Amount ({form.currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={Boolean(form.maintain_bill_wise && form.opening_entries.length > 0)}
                    value={form.maintain_bill_wise && form.opening_entries.length > 0 ? openingSummary.opening_amount : form.opening_amount}
                    onChange={(e) => setForm((p) => ({ ...p, opening_amount: e.target.value }))}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono bg-white disabled:bg-neutral-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Exch Rate</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={form.opening_exchange_rate}
                    onChange={(e) => setForm((p) => ({ ...p, opening_exchange_rate: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Base Opening (INR)</label>
                  <div className="px-3 py-2 border border-neutral-200 rounded-xl font-mono font-semibold bg-neutral-50 text-neutral-900">
                    {formatCurrency(openingSummary.opening_base_amount)}
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Dr / Cr</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {['Dr', 'Cr'].map((side) => (
                      <button
                        key={side}
                        type="button"
                        disabled={Boolean(form.maintain_bill_wise && form.opening_entries.length > 0)}
                        onClick={() => setForm((p) => ({ ...p, opening_drcr: side }))}
                        className={`py-2 rounded-xl border font-semibold cursor-pointer ${
                          openingSummary.opening_drcr === side
                            ? side === 'Dr'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white text-neutral-600 border-neutral-200'
                        }`}
                      >
                        {side}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/80 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  On save, opening balances post idempotently to <strong>Accounting Party Ledgers</strong> and weight/pcs rows post to the <strong>Stock Opening Ledger</strong>.
                </span>
                <span className="font-mono font-semibold">
                  Dr {formatCurrency(openingSummary.total_dr)} | Cr {formatCurrency(openingSummary.total_cr)}
                </span>
              </div>
            </div>
          </div>

          {/* Zone B: Expandable Multi-Row Opening Entries Grid */}
          {expandOpeningGrid && (
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">Opening Entries Grid</h3>
                  <p className="text-[11px] text-neutral-500">
                    Add bill-wise receivables/payables or opening gold/stone weights &amp; pieces.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      opening_entries: [
                        ...(p.opening_entries || []),
                        emptyOpeningRow(p.currency, Number(p.opening_exchange_rate || 1)),
                      ],
                    }))
                  }
                  className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Opening Row</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs min-w-[1120px]">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold text-neutral-500 uppercase">
                      <th className="py-2.5 px-2.5 w-10">Sr</th>
                      <th className="py-2.5 px-2.5 w-36">Type</th>
                      <th className="py-2.5 px-2.5 w-28">Bill No</th>
                      <th className="py-2.5 px-2.5 w-28">Ref No</th>
                      <th className="py-2.5 px-2.5 w-32">Date / Due Date</th>
                      <th className="py-2.5 px-2.5 w-24">Currency</th>
                      <th className="py-2.5 px-2.5 w-20">Exch Rate</th>
                      <th className="py-2.5 px-2.5 w-28">Amount</th>
                      <th className="py-2.5 px-2.5 w-28 text-right">Base Amt</th>
                      <th className="py-2.5 px-2.5 w-20">Dr / Cr</th>
                      <th className="py-2.5 px-2.5 w-24">Weight</th>
                      <th className="py-2.5 px-2.5 w-20">Unit</th>
                      <th className="py-2.5 px-2.5 w-20">Pcs</th>
                      <th className="py-2.5 px-2.5 w-44">Linked Stock Item</th>
                      <th className="py-2.5 px-2.5 w-40">Remarks</th>
                      <th className="py-2.5 px-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(form.opening_entries || []).length === 0 ? (
                      <tr>
                        <td colSpan={16} className="py-6 text-center text-neutral-400">
                          No opening entry rows. Click "+ Add Opening Row" to record bill-wise or stock openings.
                        </td>
                      </tr>
                    ) : (
                      form.opening_entries.map((row, idx) => {
                        const rowBase =
                          Math.round(
                            (Number(row.amount || 0) * (Number(row.exchange_rate || 1) || 1) + Number.EPSILON) * 100
                          ) / 100;
                        const updateRow = (patch) =>
                          setForm((p) => ({
                            ...p,
                            opening_entries: p.opening_entries.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
                          }));
                        return (
                          <tr key={row.id || idx} className="hover:bg-neutral-50/50">
                            <td className="py-2 px-2.5 font-mono text-neutral-500">{idx + 1}</td>
                            <td className="py-2 px-2">
                              <select
                                value={row.entry_type}
                                onChange={(e) => updateRow({ entry_type: e.target.value })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white"
                              >
                                {OPENING_ENTRY_TYPES.map((t) => (
                                  <option key={t.key} value={t.key}>
                                    {t.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.bill_no || ''}
                                onChange={(e) => updateRow({ bill_no: e.target.value })}
                                placeholder="BILL-..."
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.ref_no || ''}
                                onChange={(e) => updateRow({ ref_no: e.target.value })}
                                placeholder="REF-..."
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="date"
                                value={row.entry_date || ''}
                                onChange={(e) => updateRow({ entry_date: e.target.value })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.currency || 'INR'}
                                onChange={(e) => updateRow({ currency: e.target.value.toUpperCase() })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.0001"
                                min="0.0001"
                                value={row.exchange_rate ?? 1}
                                onChange={(e) => updateRow({ exchange_rate: e.target.value })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.amount ?? ''}
                                onChange={(e) => updateRow({ amount: e.target.value })}
                                placeholder="0.00"
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono font-semibold text-neutral-900">
                              {formatCurrency(rowBase)}
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={row.drcr || 'Dr'}
                                onChange={(e) => updateRow({ drcr: e.target.value })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white font-semibold"
                              >
                                <option value="Dr">Dr</option>
                                <option value="Cr">Cr</option>
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={row.weight_value ?? ''}
                                onChange={(e) => updateRow({ weight_value: e.target.value })}
                                placeholder="0.000"
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={row.weight_unit || 'g'}
                                onChange={(e) => updateRow({ weight_unit: e.target.value })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white"
                              >
                                <option value="g">g</option>
                                <option value="ct">ct</option>
                                <option value="kg">kg</option>
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                value={row.pcs ?? ''}
                                onChange={(e) => updateRow({ pcs: e.target.value })}
                                placeholder="0"
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={row.linked_item_id || ''}
                                onChange={(e) => updateRow({ linked_item_id: e.target.value })}
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white"
                              >
                                <option value="">Account Ledger Only</option>
                                {options.inventory_items.map((it) => (
                                  <option key={it.id} value={it.id}>
                                    {it.sku} — {it.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.remarks || ''}
                                onChange={(e) => updateRow({ remarks: e.target.value })}
                                placeholder="Remarks..."
                                className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    opening_entries: p.opening_entries.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-neutral-50 border-t border-neutral-200 font-mono text-[11px] font-semibold">
                      <td colSpan={8} className="py-2.5 px-3 text-right text-neutral-600">
                        Opening Totals:
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-neutral-900">
                        {formatCurrency(openingSummary.opening_base_amount)} {openingSummary.opening_drcr}
                      </td>
                      <td className="py-2.5 px-2 text-neutral-700">{openingSummary.opening_drcr}</td>
                      <td colSpan={2} className="py-2.5 px-2 text-neutral-800">
                        {openingSummary.total_weight_g.toFixed(3)}g / {openingSummary.total_weight_ct.toFixed(3)}ct
                      </td>
                      <td className="py-2.5 px-2 text-neutral-800">{openingSummary.total_pcs} pcs</td>
                      <td colSpan={3}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Zone C: 3-Column Enterprise Form Body */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Column 1: Billing, Shipping & Dual Bank Details */}
            <div className="lg:col-span-4 space-y-5 text-xs">
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
                  <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-amber-700" />
                    <span>Billing Details</span>
                  </h4>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!form.same_as_billing}
                      onChange={(e) => {
                        const enableShipping = e.target.checked;
                        setForm((p) => ({
                          ...p,
                          same_as_billing: !enableShipping,
                          shipping_addresses:
                            enableShipping && (!p.shipping_addresses || p.shipping_addresses.length === 0)
                              ? [emptyShipping()]
                              : p.shipping_addresses,
                        }));
                      }}
                      className="accent-amber-700"
                    />
                    <span>Add Shipping Addresses</span>
                  </label>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Billing Account Name</label>
                  <input
                    type="text"
                    value={form.billing_acc_name}
                    onChange={(e) => setForm((p) => ({ ...p, billing_acc_name: e.target.value }))}
                    placeholder="Defaults to Account Name"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>
                <input
                  type="text"
                  value={form.billing_address_1}
                  onChange={(e) => setForm((p) => ({ ...p, billing_address_1: e.target.value }))}
                  placeholder="Address Line 1"
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                />
                <input
                  type="text"
                  value={form.billing_address_2}
                  onChange={(e) => setForm((p) => ({ ...p, billing_address_2: e.target.value }))}
                  placeholder="Address Line 2 / Market"
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={form.billing_city}
                    onChange={(e) => setForm((p) => ({ ...p, billing_city: e.target.value }))}
                    placeholder="City"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                  <input
                    type="text"
                    value={form.billing_pincode}
                    onChange={(e) => setForm((p) => ({ ...p, billing_pincode: e.target.value }))}
                    placeholder="Pin / Zip"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <MasterSelect
                      moduleKey="accounting"
                      masterType="indian_state"
                      value={form.billing_state}
                      allowEmpty
                      emptyLabel="Select State"
                      onChange={(val, m) =>
                        setForm((p) => ({
                          ...p,
                          billing_state: val,
                          billing_state_code: m?.meta?.state_code || p.billing_state_code,
                        }))
                      }
                    />
                  </div>
                  <input
                    type="text"
                    value={form.billing_state_code}
                    onChange={(e) => setForm((p) => ({ ...p, billing_state_code: e.target.value }))}
                    placeholder="Code (27)"
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={form.billing_country}
                    onChange={(e) => setForm((p) => ({ ...p, billing_country: e.target.value }))}
                    placeholder="Country"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                  <input
                    type="text"
                    value={form.mobile}
                    onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder="Mobile"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={form.contact_no}
                    onChange={(e) => setForm((p) => ({ ...p, contact_no: e.target.value }))}
                    placeholder="Contact No"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="E-Mail"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={form.fax}
                    onChange={(e) => setForm((p) => ({ ...p, fax: e.target.value }))}
                    placeholder="Fax"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                  <input
                    type="text"
                    value={form.web}
                    onChange={(e) => setForm((p) => ({ ...p, web: e.target.value }))}
                    placeholder="Website"
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>

                {/* Separate Shipping Addresses Toggle */}
                {!form.same_as_billing && (
                  <div className="pt-3 border-t border-neutral-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-neutral-800">Shipping Addresses</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            shipping_addresses: [...(p.shipping_addresses || []), emptyShipping()],
                          }))
                        }
                        className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-[11px] font-medium cursor-pointer"
                      >
                        + Add Branch/Ship To
                      </button>
                    </div>
                    {(form.shipping_addresses || []).map((ship, sIdx) => (
                      <div key={sIdx} className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase text-neutral-500">
                            Shipping #{sIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                shipping_addresses: p.shipping_addresses.filter((_, i) => i !== sIdx),
                              }))
                            }
                            className="text-rose-600 hover:text-rose-800 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={ship.acc_name || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              shipping_addresses: p.shipping_addresses.map((s, i) =>
                                i === sIdx ? { ...s, acc_name: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder="Shipping Consignee Name"
                          className="w-full px-2.5 py-1 border border-neutral-200 rounded bg-white"
                        />
                        <input
                          type="text"
                          value={ship.address_1 || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              shipping_addresses: p.shipping_addresses.map((s, i) =>
                                i === sIdx ? { ...s, address_1: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder="Shipping Address"
                          className="w-full px-2.5 py-1 border border-neutral-200 rounded bg-white"
                        />
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            value={ship.city || ''}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                shipping_addresses: p.shipping_addresses.map((s, i) =>
                                  i === sIdx ? { ...s, city: e.target.value } : s
                                ),
                              }))
                            }
                            placeholder="City"
                            className="w-full px-2 py-1 border border-neutral-200 rounded bg-white"
                          />
                          <input
                            type="text"
                            value={ship.state || ''}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                shipping_addresses: p.shipping_addresses.map((s, i) =>
                                  i === sIdx ? { ...s, state: e.target.value } : s
                                ),
                              }))
                            }
                            placeholder="State"
                            className="w-full px-2 py-1 border border-neutral-200 rounded bg-white"
                          />
                          <input
                            type="text"
                            value={ship.pincode || ''}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                shipping_addresses: p.shipping_addresses.map((s, i) =>
                                  i === sIdx ? { ...s, pincode: e.target.value } : s
                                ),
                              }))
                            }
                            placeholder="PIN"
                            className="w-full px-2 py-1 border border-neutral-200 rounded bg-white"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Bank A/c Details */}
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
                  <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-amber-700" />
                    <span>Bank A/c Details</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowSecondaryBank((v) => !v)}
                    className="text-[11px] font-medium text-amber-700 hover:underline cursor-pointer"
                  >
                    {showSecondaryBank ? 'Hide 2nd Bank' : '+ 2nd Bank A/c'}
                  </button>
                </div>

                {[
                  { key: 'bank_primary', title: 'Primary Bank' },
                  ...(showSecondaryBank ? [{ key: 'bank_secondary', title: 'Bank A/c Details 2' }] : []),
                ].map((bk) => (
                  <div key={bk.key} className="space-y-2 pt-1">
                    {showSecondaryBank && (
                      <div className="text-[10px] font-semibold uppercase text-neutral-500">{bk.title}</div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={form[bk.key]?.bank_name || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, [bk.key]: { ...p[bk.key], bank_name: e.target.value } }))
                        }
                        placeholder="Bank Name"
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                      />
                      <input
                        type="text"
                        value={form[bk.key]?.ac_name || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, [bk.key]: { ...p[bk.key], ac_name: e.target.value } }))
                        }
                        placeholder="A/C Holder Name"
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                      />
                    </div>
                    <input
                      type="text"
                      value={form[bk.key]?.ac_no || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, [bk.key]: { ...p[bk.key], ac_no: e.target.value } }))
                      }
                      placeholder="Bank A/C No"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                    <input
                      type="text"
                      value={form[bk.key]?.branch_address || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, [bk.key]: { ...p[bk.key], branch_address: e.target.value } }))
                      }
                      placeholder="Branch / Bank Address"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={form[bk.key]?.ifsc || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, [bk.key]: { ...p[bk.key], ifsc: e.target.value.toUpperCase() } }))
                        }
                        placeholder="IFSC Code"
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase bg-neutral-50"
                      />
                      <input
                        type="text"
                        value={form[bk.key]?.swift || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, [bk.key]: { ...p[bk.key], swift: e.target.value.toUpperCase() } }))
                        }
                        placeholder="SWIFT Code"
                        className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase bg-neutral-50"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Column 2: Commercial, Tax (GSTIN/PAN/TDS/TCS), Credit Terms */}
            <div className="lg:col-span-4 space-y-5 text-xs">
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
                  <h4 className="font-semibold text-neutral-900">Tax &amp; Commercial Details</h4>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.more_employee_details)}
                      onChange={(e) => setForm((p) => ({ ...p, more_employee_details: e.target.checked }))}
                      className="accent-amber-700"
                    />
                    <span>More Employee Details</span>
                  </label>
                </div>

                {form.more_employee_details && (
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Linked Employee / Karigar</label>
                    <select
                      value={form.employee_id}
                      onChange={(e) => setForm((p) => ({ ...p, employee_id: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-amber-50/40"
                    >
                      <option value="">-- Select Staff / Karigar --</option>
                      {options.employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.full_name} ({emp.designation})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Contact Person</label>
                    <input
                      type="text"
                      value={form.contact_person}
                      onChange={(e) => setForm((p) => ({ ...p, contact_person: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Price Type</label>
                    <MasterSelect
                      moduleKey="accounting"
                      masterType="price_type"
                      value={form.price_type}
                      allowEmpty
                      emptyLabel="Default"
                      onChange={(val) => setForm((p) => ({ ...p, price_type: val }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">TAX / GSTIN</label>
                    <input
                      type="text"
                      value={form.gstin}
                      onChange={(e) => setForm((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
                      placeholder="15-char GSTIN"
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">PAN No</label>
                    <input
                      type="text"
                      value={form.pan_no}
                      onChange={(e) => setForm((p) => ({ ...p, pan_no: e.target.value.toUpperCase() }))}
                      placeholder="ABCDE1234F"
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase bg-neutral-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">IEC Code</label>
                    <input
                      type="text"
                      value={form.iec_code}
                      onChange={(e) => setForm((p) => ({ ...p, iec_code: e.target.value.toUpperCase() }))}
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">UID No</label>
                    <input
                      type="text"
                      value={form.uid_no}
                      onChange={(e) => setForm((p) => ({ ...p, uid_no: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                </div>

                {/* TDS / TCS Flags */}
                <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 grid grid-cols-2 gap-3">
                  <div>
                    <label className="inline-flex items-center gap-1.5 font-medium text-neutral-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.tds_applicable)}
                        onChange={(e) => setForm((p) => ({ ...p, tds_applicable: e.target.checked }))}
                        className="accent-amber-700"
                      />
                      <span>TDS Applicable</span>
                    </label>
                    {form.tds_applicable && (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.tds_percent}
                        onChange={(e) => setForm((p) => ({ ...p, tds_percent: e.target.value }))}
                        placeholder="TDS %"
                        className="mt-1.5 w-full px-2.5 py-1 border border-neutral-200 rounded bg-white font-mono"
                      />
                    )}
                  </div>
                  <div>
                    <label className="inline-flex items-center gap-1.5 font-medium text-neutral-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.tcs_applicable)}
                        onChange={(e) => setForm((p) => ({ ...p, tcs_applicable: e.target.checked }))}
                        className="accent-amber-700"
                      />
                      <span>TCS Applicable</span>
                    </label>
                    {form.tcs_applicable && (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.tcs_percent}
                        onChange={(e) => setForm((p) => ({ ...p, tcs_percent: e.target.value }))}
                        placeholder="TCS %"
                        className="mt-1.5 w-full px-2.5 py-1 border border-neutral-200 rounded bg-white font-mono"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={form.other_1}
                    onChange={(e) => setForm((p) => ({ ...p, other_1: e.target.value }))}
                    placeholder="Other 1"
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                  <input
                    type="text"
                    value={form.other_2}
                    onChange={(e) => setForm((p) => ({ ...p, other_2: e.target.value }))}
                    placeholder="Other 2"
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                  <input
                    type="text"
                    value={form.other_3}
                    onChange={(e) => setForm((p) => ({ ...p, other_3: e.target.value }))}
                    placeholder="Other 3"
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>

                <textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Account / Billing Remarks..."
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                />
              </div>

              {/* Credit & Other Terms */}
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                <h4 className="font-semibold text-neutral-900 pb-2 border-b border-neutral-100">Credit &amp; Other Terms</h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Disc %</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.discount_percent}
                      onChange={(e) => setForm((p) => ({ ...p, discount_percent: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Credit Days</label>
                    <input
                      type="number"
                      min="0"
                      value={form.credit_days}
                      onChange={(e) => setForm((p) => ({ ...p, credit_days: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Credit Limit (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.credit_limit}
                      onChange={(e) => setForm((p) => ({ ...p, credit_limit: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">No. of Inst.</label>
                    <input
                      type="number"
                      min="0"
                      value={form.no_of_inst}
                      onChange={(e) => setForm((p) => ({ ...p, no_of_inst: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">D.O.B. / Anniversary</label>
                  <input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm((p) => ({ ...p, dob: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                  />
                </div>
              </div>
            </div>

            {/* Column 3: Rate Preferences, Commission, Login Ref & Attachment Upload */}
            <div className="lg:col-span-4 space-y-5 text-xs">
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                <h4 className="font-semibold text-neutral-900 pb-2 border-b border-neutral-100">
                  Rate Preference &amp; Commissions
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Target (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.target_amount}
                      onChange={(e) => setForm((p) => ({ ...p, target_amount: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Default Tax %</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.tax_percent}
                      onChange={(e) => setForm((p) => ({ ...p, tax_percent: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1.5">Rate Preference</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RATE_PREFERENCES.map((rp) => (
                      <label
                        key={rp.key}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer ${
                          form.rate_preference === rp.key
                            ? 'bg-amber-50 border-amber-300 text-amber-900 font-medium'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="rate_preference"
                          checked={form.rate_preference === rp.key}
                          onChange={() => setForm((p) => ({ ...p, rate_preference: rp.key }))}
                          className="accent-amber-700"
                        />
                        <span>{rp.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Margin %</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.margin_percent}
                      onChange={(e) => setForm((p) => ({ ...p, margin_percent: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Comm1 %</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.comm1_percent}
                      onChange={(e) => setForm((p) => ({ ...p, comm1_percent: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Comm2 %</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.comm2_percent}
                      onChange={(e) => setForm((p) => ({ ...p, comm2_percent: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Salesman / Associate</label>
                    <input
                      type="text"
                      value={form.salesman_name}
                      onChange={(e) => setForm((p) => ({ ...p, salesman_name: e.target.value }))}
                      placeholder="Assigned Salesman"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-neutral-50"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Client Portal Login</label>
                    <input
                      type="text"
                      value={form.login_id}
                      onChange={(e) => setForm((p) => ({ ...p, login_id: e.target.value }))}
                      placeholder="Client Portal Login"
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono bg-neutral-50"
                    />
                  </div>
                </div>

                {isClientType && (
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                    <label className="block font-medium text-amber-950">
                      {form.has_portal_credentials
                        ? 'Reset Client Portal Password (optional)'
                        : 'Client Portal Password (optional)'}
                    </label>
                    <input
                      type="password"
                      value={form.portal_password || ''}
                      onChange={(e) => setForm((p) => ({ ...p, portal_password: e.target.value }))}
                      placeholder={
                        form.has_portal_credentials
                          ? 'Leave blank to keep existing password'
                          : 'Min 4 characters (stored hashed)'
                      }
                      className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                    />
                    <p className="text-[10px] text-amber-900/80">
                      Clients sign in at{' '}
                      <span className="font-mono">/shop/{activeShop?.slug || 'shop'}/account</span>.
                    </p>
                  </div>
                )}
              </div>

              {/* Attachment / Logo Upload via Files Driver (VOLUME / GCS) */}
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
                  <h4 className="font-semibold text-neutral-900">Attachment / Party Logo</h4>
                  {form.attachment_driver && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">
                      Driver: {form.attachment_driver}
                    </span>
                  )}
                </div>

                <div className="border-2 border-dashed border-neutral-200 rounded-xl p-4 bg-neutral-50 flex flex-col items-center justify-center gap-2.5">
                  {form.attachment_url ? (
                    <div className="relative">
                      <img
                        src={resolveImageUrl(form.attachment_url)}
                        alt={form.account_code}
                        className="max-h-36 rounded-lg border border-neutral-200 object-contain bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            attachment_url: '',
                            attachment_file_id: '',
                            attachment_driver: '',
                          }))
                        }
                        className="absolute -top-2 -right-2 p-1 rounded-full bg-rose-600 text-white shadow cursor-pointer"
                        title="Remove Attachment"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="text-center text-neutral-400 py-3">
                      <Package className="w-7 h-7 mx-auto mb-1 text-neutral-300" />
                      <p className="text-[11px]">Upload logo, KYC, or GST certificate via active storage driver</p>
                    </div>
                  )}

                  <label className="px-3.5 py-1.5 rounded-lg bg-white border border-neutral-300 hover:bg-neutral-50 text-xs font-medium text-neutral-800 inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingAttachment ? 'Uploading...' : 'Upload Attachment'}</span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleAttachmentUpload}
                      disabled={uploadingAttachment}
                      className="hidden"
                    />
                  </label>
                </div>

                {form.id && <AuditBadge variant="footer" record={form} />}
              </div>
            </div>
          </div>
        </form>
  );
};

export const AccountMasterFormModal = ({
  isOpen,
  onClose,
  title = 'Client Account Master',
  subtitle = 'Unified ledger, client code, portal login, GST & opening balances',
  ...formProps
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-900/50 backdrop-blur-xs p-3 sm:p-6 flex items-start justify-center">
      <div className="bg-neutral-50 rounded-2xl max-w-6xl w-full border border-neutral-200 shadow-2xl my-2 sm:my-4 overflow-hidden">
        <div className="bg-white px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
              <BookUser className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">{title}</h3>
              <p className="text-[11px] text-neutral-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-5 max-h-[84vh] overflow-y-auto">
          <AccountMasterForm onCancel={onClose} {...formProps} />
        </div>
      </div>
    </div>
  );
};
