import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Gem,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Building2,
  Trash2,
  Edit,
  History,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { getInventoryNavItems } from '../../config/moduleNavConfig.js';
import { hasProductionModuleAccess } from '../../utils/moduleAccess.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { apiRequest } from '../../services/api.js';
import { ItemFormModal } from './ItemFormModal.jsx';
import { PurchaseModal } from './PurchaseModal.jsx';
import { SaleModal } from './SaleModal.jsx';
import { ShopProfileModal } from './ShopProfileModal.jsx';
import { StoneJobCardModal } from './StoneJobCardModal.jsx';
import { ToolDepartmentModal } from './ToolDepartmentModal.jsx';
import {
  OldGoldExchangePanel,
  StockAuditPanel,
  VAULT_LOCATIONS,
  VaultTransferPanel,
} from './InventoryOpsPanels.jsx';

export const InventoryDashboard = () => {
  const { user, activeShop, enabledModules, hasRole, hasPermission } = useAuth();

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({
    total_items: 0,
    jewellery_count: 0,
    stones_count: 0,
    low_stock_count: 0,
    total_valuation: 0,
  });
  const [transactions, setTransactions] = useState([]);

  const enabledTypes = React.useMemo(() => {
    const cfg = activeShop?.inventory_types_config;
    const base =
      Array.isArray(cfg) && cfg.length > 0 && cfg.some((t) => t.is_enabled)
        ? cfg.filter((t) => t.is_enabled)
        : [
            { key: 'jewellery', label: 'Jewellery', is_enabled: true, is_online_enabled: true },
            { key: 'stones', label: 'Stones', is_enabled: true, is_online_enabled: true },
          ];

    if (user?.role === 'ADMIN' || user?.hr_level === 'DIRECTOR') return base;
    const perms = Array.isArray(user?.permissions) ? user.permissions : [];
    const hasAnyTypePerm = perms.some((p) => String(p).startsWith('inventory:type:'));
    if (!hasAnyTypePerm) return base;
    return base.filter((t) => perms.includes(`inventory:type:${t.key}:view`));
  }, [activeShop?.inventory_types_config, user]);

  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [activeCategoryTab, setActiveCategoryTab] = useState(() => {
    const t = searchParams.get('tab');
    if (!t || t === 'ALL' || t === 'STONE_REGISTER' || t === 'METAL_REGISTER') {
      return 'DASHBOARD';
    }
    return t;
  });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');

  const canShowProductionControls = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (
      urlTab === 'ALL' ||
      (!canShowProductionControls &&
        (urlTab === 'STONE_REG' ||
          urlTab === 'METAL_REG' ||
          urlTab === 'STONE_REGISTER' ||
          urlTab === 'METAL_REGISTER'))
    ) {
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'DASHBOARD');
      setSearchParams(next, { replace: true });
      setActiveCategoryTab('DASHBOARD');
    }
  }, [searchParams, setSearchParams, canShowProductionControls]);

  useEffect(() => {
    if (
      activeCategoryTab !== 'DASHBOARD' &&
      activeCategoryTab !== 'SALES' &&
      activeCategoryTab !== 'PURCHASES' &&
      activeCategoryTab !== 'TOOLS_REG' &&
      activeCategoryTab !== 'STOCK_AUDIT' &&
      activeCategoryTab !== 'VAULT_TRANSFERS' &&
      activeCategoryTab !== 'OLD_GOLD' &&
      !(canShowProductionControls && (activeCategoryTab === 'STONE_REG' || activeCategoryTab === 'METAL_REG')) &&
      !enabledTypes.some((t) => t.label === activeCategoryTab)
    ) {
      setActiveCategoryTab('DASHBOARD');
    }
  }, [enabledTypes, activeCategoryTab, canShowProductionControls]);
  const [searchQuery, setSearchQuery] = useState('');

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [modalSelectedItem, setModalSelectedItem] = useState(null);
  const [stoneJcModal, setStoneJcModal] = useState({ open: false, mode: 'issue', materialType: 'STONE' });
  const [toolModal, setToolModal] = useState({ open: false, mode: 'issue' });
  const [toolsRegister, setToolsRegister] = useState({ movements: [], balances: [] });
  const [toolsDeptFilter, setToolsDeptFilter] = useState('ALL');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);

  const canCreate = hasRole(['ADMIN', 'SENIOR_HR']) || hasPermission('inventory:create');
  const canDelete = hasRole(['ADMIN']) || hasPermission('inventory:delete');
  const canManageShop = hasRole(['ADMIN']) || hasPermission('shop:manage');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [itemsRes, statsRes, txnRes] = await Promise.all([
        apiRequest('/inventory'),
        apiRequest('/inventory/stats'),
        apiRequest('/transactions?limit=50'),
      ]);

      if (itemsRes.success) setItems(itemsRes.items || []);
      if (statsRes.success) setStats(statsRes.stats);
      if (txnRes.success) setTransactions(txnRes.transactions || []);
    } catch (err) {
      console.error('Failed to load inventory data:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchToolsRegister = async () => {
    try {
      const res = await apiRequest('/inventory/tools/register');
      if (res.success) {
        setToolsRegister({
          movements: res.movements || [],
          balances: res.balances || [],
        });
      }
    } catch (_err) {
      // ignore if not loaded yet
    }
  };

  useEffect(() => {
    fetchData();
    fetchToolsRegister();
  }, []);

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`Are you sure you want to delete ${item.sku} — "${item.name}"?`)) {
      return;
    }
    try {
      await apiRequest(`/inventory/${item.id}`, { method: 'DELETE' });
      fetchData();
    } catch (err) {
      alert(err.message || 'Failed to delete item.');
    }
  };

  const filteredItems = items.filter((item) => {
    if (activeCategoryTab !== 'ALL' && activeCategoryTab !== 'DASHBOARD' && item.category !== activeCategoryTab) return false;
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
    if (locationFilter !== 'ALL' && (item.vault_location || 'MAIN_VAULT') !== locationFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.barcode_value && item.barcode_value.toLowerCase().includes(q)) ||
        (item.rfid_tag_id && item.rfid_tag_id.toLowerCase().includes(q)) ||
        (item.lot_code && item.lot_code.toLowerCase().includes(q)) ||
        (item.huid_hallmark && item.huid_hallmark.toLowerCase().includes(q)) ||
        (item.lab_certificate_no && item.lab_certificate_no.toLowerCase().includes(q)) ||
        (item.stone_type && item.stone_type.toLowerCase().includes(q)) ||
        (item.metal_type && item.metal_type.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const currency = activeShop?.currency_symbol || '₹';

  const inventoryNavItems = getInventoryNavItems({
    enabledTypes,
    items,
    hasProductionAccess: canShowProductionControls,
  });

  const handleInventoryNav = (tabId) => {
    setStoneJcModal((p) => (p.open ? { ...p, open: false } : p));
    setToolModal((p) => (p.open ? { ...p, open: false } : p));
    if ((tabId === 'STONE_REG' || tabId === 'METAL_REG') && !canShowProductionControls) {
      setActiveCategoryTab('DASHBOARD');
      return;
    }
    setActiveCategoryTab(tabId);
  };

  return (
    <ModuleShell
      moduleName="Shop & Inventory"
      navItems={inventoryNavItems}
      activeTab={activeCategoryTab}
      onTabChange={handleInventoryNav}
      onOpenShopProfile={canManageShop ? () => setIsProfileModalOpen(true) : undefined}
    >

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Compact Info Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-neutral-500">
            {activeShop?.gstin && <span>GSTIN: {activeShop.gstin}</span>}
            <span>Currency: {currency} ({activeShop?.currency || 'INR'})</span>
          </div>
        </div>

        {activeCategoryTab === 'DASHBOARD' ? (
          <>
            {/* Dashboard KPI Metric Strip */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Total Items</span>
                <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.total_items}</span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Jewellery</span>
                <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.jewellery_count}</span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Stones</span>
                <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.stones_count}</span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Vault Valuation</span>
                <span className="text-xl font-semibold text-neutral-900 font-mono mt-1 block">
                  {currency}{(stats.total_valuation || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Low Stock Alerts</span>
                <span
                  className={`text-2xl font-semibold mt-1 block ${
                    stats.low_stock_count > 0 ? 'text-amber-700' : 'text-neutral-900'
                  }`}
                >
                  {stats.low_stock_count}
                </span>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Quick Actions</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModalSelectedItem(null);
                      setIsPurchaseModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Purchase Stock</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModalSelectedItem(null);
                      setIsSaleModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Record Sale</span>
                  </button>

                  {canCreate && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setIsItemModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Item</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-neutral-100">
                <span className="text-[11px] text-neutral-400 mr-1">Categories:</span>
                {enabledTypes.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveCategoryTab(t.label)}
                    className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 text-xs font-medium cursor-pointer"
                  >
                    {t.label} ({items.filter((it) => String(it.category || '').toLowerCase() === t.label.toLowerCase()).length})
                  </button>
                ))}
              </div>
            </div>

            {/* Low-Stock Alerts & Recent Activity */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    <span>Low-Stock Alerts</span>
                  </h2>
                  <span className="text-[11px] text-neutral-400">
                    {items.filter((it) => it.status === 'LOW_STOCK' || it.status === 'OUT_OF_STOCK').length} flagged
                  </span>
                </div>

                {loading ? (
                  <p className="text-xs text-neutral-400 py-6 text-center">Loading alerts...</p>
                ) : items.filter((it) => it.status === 'LOW_STOCK' || it.status === 'OUT_OF_STOCK').length === 0 ? (
                  <p className="text-xs text-neutral-400 py-6 text-center">All inventory items are well stocked.</p>
                ) : (
                  <div className="divide-y divide-neutral-100">
                    {items
                      .filter((it) => it.status === 'LOW_STOCK' || it.status === 'OUT_OF_STOCK')
                      .slice(0, 6)
                      .map((it) => (
                        <div key={it.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-neutral-900 truncate">{it.name}</p>
                            <p className="text-[11px] text-neutral-500 truncate">
                              {it.sku} • {it.category}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                                it.status === 'OUT_OF_STOCK'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {it.current_stock} {it.stock_unit || 'pcs'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveCategoryTab(it.category)}
                              className="text-[11px] text-amber-700 hover:underline cursor-pointer"
                            >
                              View
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Recent Stock & Issue/Return Activity</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsHistoryDrawerOpen(true)}
                    className="text-[11px] text-amber-700 hover:underline cursor-pointer"
                  >
                    Open Ledger
                  </button>
                </div>

                {loading ? (
                  <p className="text-xs text-neutral-400 py-6 text-center">Loading activity...</p>
                ) : transactions.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-6 text-center">No recent stock movements recorded.</p>
                ) : (
                  <div className="divide-y divide-neutral-100">
                    {transactions.slice(0, 6).map((txn) => (
                      <div key={txn.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-neutral-900 truncate">
                            {txn.item_name || txn.sku || txn.invoice_number || 'Stock Movement'}
                          </p>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {txn.transaction_type} {txn.party_name ? `• ${txn.party_name}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-mono font-medium text-neutral-800 block">
                            {txn.quantity} {txn.stock_unit || 'pcs'}
                          </span>
                          <span className="text-[10px] text-neutral-400">
                            {txn.created_at ? new Date(txn.created_at).toLocaleDateString('en-IN') : ''}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : activeCategoryTab === 'SALES' || activeCategoryTab === 'PURCHASES' ? (
          (() => {
            const isSales = activeCategoryTab === 'SALES';
            const txnType = isSales ? 'SALE' : 'PURCHASE';
            const rows = transactions.filter((t) => String(t.transaction_type || '').toUpperCase() === txnType);
            return (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900">
                      {isSales ? 'Sales Transactions' : 'Purchase Transactions'}
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {rows.length} {isSales ? 'sale' : 'purchase'} record(s) from the shop stock ledger
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={fetchData}
                      className="p-2 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    {isSales ? (
                      <button
                        type="button"
                        onClick={() => {
                          setModalSelectedItem(null);
                          setIsSaleModalOpen(true);
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Record Sale</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setModalSelectedItem(null);
                          setIsPurchaseModalOpen(true);
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        <span>Purchase Stock</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                  {loading ? (
                    <div className="p-12 text-center text-xs text-neutral-400">Loading {isSales ? 'sales' : 'purchases'}...</div>
                  ) : rows.length === 0 ? (
                    <div className="p-12 text-center text-xs text-neutral-400">
                      No {isSales ? 'sales' : 'purchase'} transactions recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                            <th className="py-3 px-4">Date</th>
                            <th className="py-3 px-4">Invoice / Ref</th>
                            <th className="py-3 px-4">Item / SKU</th>
                            <th className="py-3 px-4">{isSales ? 'Customer' : 'Supplier'}</th>
                            <th className="py-3 px-4">Qty</th>
                            <th className="py-3 px-4">Total Amount</th>
                            <th className="py-3 px-4">Mode</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {rows.map((txn) => (
                            <tr key={txn.id} className="hover:bg-neutral-50/70">
                              <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                                {txn.created_at ? new Date(txn.created_at).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-3 px-4 font-mono text-neutral-800">
                                {txn.invoice_number || txn.reference_no || '—'}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-medium text-neutral-900">{txn.item_name || '—'}</div>
                                {txn.sku && <div className="text-[11px] text-neutral-400 font-mono">{txn.sku}</div>}
                              </td>
                              <td className="py-3 px-4 text-neutral-700">{txn.party_name || '—'}</td>
                              <td className="py-3 px-4 font-mono text-neutral-800">{txn.quantity}</td>
                              <td className="py-3 px-4 font-mono font-semibold text-neutral-900">
                                {currency}{Number(txn.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 px-4 text-neutral-500">{txn.payment_mode || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : activeCategoryTab === 'TOOLS_REG' ? (
          (() => {
            const depts = Array.from(new Set((toolsRegister.movements || []).map((m) => m.department).filter(Boolean)));
            const filteredMovs = (toolsRegister.movements || []).filter((m) =>
              toolsDeptFilter === 'ALL' ? true : m.department === toolsDeptFilter
            );
            const openBals = (toolsRegister.balances || []).filter(
              (b) => Number(b.remaining_balance || 0) > 0 && (toolsDeptFilter === 'ALL' || b.department === toolsDeptFilter)
            );
            const exportToolsCsv = () => {
              const header = ['Date', 'Type', 'Department', 'Employee', 'Role', 'SKU', 'Tool', 'Qty', 'Notes'];
              const rows = filteredMovs.map((m) => [
                m.created_at ? new Date(m.created_at).toISOString() : '',
                m.movement_type,
                m.department,
                m.employee_name,
                m.employee_role || '',
                m.item_sku || '',
                m.item_name || '',
                m.qty,
                m.notes || '',
              ]);
              const csv = [header, ...rows]
                .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
                .join('\n');
              const blob = new Blob([csv], { type: 'text/csv' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'tools-department-register.csv';
              a.click();
              URL.revokeObjectURL(url);
            };

            return (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900">Department Tools Register</h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {openBals.length} open department balance(s) • {filteredMovs.length} movement(s)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={toolsDeptFilter}
                      onChange={(e) => setToolsDeptFilter(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-700"
                    >
                      <option value="ALL">All Departments</option>
                      {depts.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setToolModal({ open: true, mode: 'issue' })}
                      className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                    >
                      Issue Tool to Department
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolModal({ open: true, mode: 'return' })}
                      className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                    >
                      Return Tool from Department
                    </button>
                    <button
                      type="button"
                      onClick={exportToolsCsv}
                      className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                    >
                      Export CSV
                    </button>
                  </div>
                </div>

                {openBals.length > 0 && (
                  <div className="bg-white rounded-2xl border border-neutral-200 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-3">
                      Open Tools Issued by Department
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {openBals.map((b) => (
                        <div key={`${b.department}-${b.item_id}`} className="p-3 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-neutral-900 truncate">{b.item_name}</p>
                            <p className="text-[11px] text-neutral-500 truncate">{b.department} • {b.last_employee_name || '—'}</p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold shrink-0">
                            {b.remaining_balance} open
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
                  {filteredMovs.length === 0 ? (
                    <div className="p-12 text-center text-xs text-neutral-400">
                      No department tool movements recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                            <th className="py-3 px-4">Date</th>
                            <th className="py-3 px-4">Movement</th>
                            <th className="py-3 px-4">Department</th>
                            <th className="py-3 px-4">Employee</th>
                            <th className="py-3 px-4">Tool / SKU</th>
                            <th className="py-3 px-4">Qty</th>
                            <th className="py-3 px-4">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {filteredMovs.map((m) => (
                            <tr key={m.id} className="hover:bg-neutral-50/70">
                              <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                                {m.created_at ? new Date(m.created_at).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    m.movement_type === 'DEPARTMENT_ISSUE'
                                      ? 'bg-amber-50 text-amber-800'
                                      : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {m.movement_type === 'DEPARTMENT_ISSUE' ? 'ISSUE' : 'RETURN'}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-medium text-neutral-800">{m.department}</td>
                              <td className="py-3 px-4">
                                <div className="text-neutral-900">{m.employee_name}</div>
                                {m.employee_role && <div className="text-[10px] text-neutral-400">{m.employee_role}</div>}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-medium text-neutral-900">{m.item_name}</div>
                                {m.item_sku && <div className="text-[11px] text-neutral-400 font-mono">{m.item_sku}</div>}
                              </td>
                              <td className="py-3 px-4 font-mono font-semibold text-neutral-900">{m.qty}</td>
                              <td className="py-3 px-4 text-neutral-500">{m.notes || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : activeCategoryTab === 'STOCK_AUDIT' ? (
          <StockAuditPanel items={items} onRefresh={fetchData} />
        ) : activeCategoryTab === 'VAULT_TRANSFERS' ? (
          <VaultTransferPanel items={items} onSuccess={fetchData} />
        ) : activeCategoryTab === 'OLD_GOLD' ? (
          <OldGoldExchangePanel currency={currency} />
        ) : (activeCategoryTab === 'STONE_REG' || activeCategoryTab === 'METAL_REG') && canShowProductionControls ? (
          <StoneJobCardModal
            isOpen={true}
            mode="register"
            materialType={activeCategoryTab === 'METAL_REG' ? 'METAL_COMPONENT' : 'STONE'}
            onClose={() =>
              setActiveCategoryTab(activeCategoryTab === 'METAL_REG' ? 'Metals & Components' : 'Stones')
            }
          />
        ) : (
          <>
            {/* Minimalist Category Toolbar */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="text-xs font-semibold text-neutral-700">
                  {activeCategoryTab}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {activeCategoryTab === 'Tools & Equipment' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setModalSelectedItem(null);
                          setToolModal({ open: true, mode: 'issue' });
                        }}
                        className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                      >
                        Issue Tool to Department
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalSelectedItem(null);
                          setToolModal({ open: true, mode: 'return' });
                        }}
                        className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                      >
                        Return Tool from Department
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveCategoryTab('TOOLS_REG')}
                        className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                      >
                        Tools Register
                      </button>
                    </>
                  )}
                  {canShowProductionControls && (activeCategoryTab === 'Stones' || activeCategoryTab === 'Metals & Components') && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setModalSelectedItem(null);
                          setStoneJcModal({
                            open: true,
                            mode: 'issue',
                            materialType: activeCategoryTab === 'Metals & Components' ? 'METAL_COMPONENT' : 'STONE',
                          });
                        }}
                        className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                      >
                        {activeCategoryTab === 'Stones' ? 'Issue Stone to Job Card' : 'Issue Metal/Comp to Job Card'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalSelectedItem(null);
                          setStoneJcModal({
                            open: true,
                            mode: 'return',
                            materialType: activeCategoryTab === 'Metals & Components' ? 'METAL_COMPONENT' : 'STONE',
                          });
                        }}
                        className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                      >
                        {activeCategoryTab === 'Stones' ? 'Return Stone from Job Card' : 'Return Metal/Comp from Job Card'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveCategoryTab(
                            activeCategoryTab === 'Metals & Components' ? 'METAL_REG' : 'STONE_REG'
                          )
                        }
                        className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                      >
                        {activeCategoryTab === 'Stones' ? 'Stone Register' : 'Metal/Component Register'}
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => {
                      setModalSelectedItem(null);
                      setIsPurchaseModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Purchase Stock</span>
                  </button>

                  <button
                    onClick={() => {
                      setModalSelectedItem(null);
                      setIsSaleModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Record Sale</span>
                  </button>

                  {canCreate && (
                    <button
                      onClick={() => {
                        setEditingItem(null);
                        setIsItemModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Item</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-neutral-100">
                <div className="relative w-full sm:w-80">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search SKU, name, barcode, RFID, HUID..."
                    className="w-full pl-9 pr-4 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-800 focus:outline-none focus:border-amber-700"
                  />
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-neutral-400 text-[11px]">Vault:</span>
                    <select
                      value={locationFilter}
                      onChange={(e) => setLocationFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
                    >
                      <option value="ALL">All Locations</option>
                      {VAULT_LOCATIONS.map((l) => (
                        <option key={l.id} value={l.id}>{l.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-neutral-400 text-[11px]">Status:</span>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
                    >
                      <option value="ALL">All</option>
                      <option value="IN_STOCK">In Stock</option>
                      <option value="LOW_STOCK">Low Stock</option>
                      <option value="OUT_OF_STOCK">Out of Stock</option>
                    </select>
                  </div>

                  <button
                    onClick={fetchData}
                    className="p-2 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 transition-colors cursor-pointer"
                    title="Refresh"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Clean Table */}
            <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-neutral-400 text-xs">
              Loading inventory...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-12 text-center text-neutral-500">
              <Gem className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-neutral-700">No items found</p>
              <p className="text-xs text-neutral-400 mt-1">
                Try adjusting your search or filter.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3.5 px-5">Item</th>
                    <th className="py-3.5 px-4">Specifications</th>
                    <th className="py-3.5 px-4">Stock</th>
                    <th className="py-3.5 px-4">Selling Price</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-4 px-5 align-top">
                        <div className="flex items-start gap-3">
                          {item.image_url ? (
                            <img
                              src={resolveImageUrl(item.image_url)}
                              alt={item.name}
                              className="w-11 h-11 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400 flex-shrink-0">
                              <Gem className="w-5 h-5" />
                            </div>
                          )}

                          <div>
                            <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                              <span className="font-mono font-medium text-neutral-700">{item.sku}</span>
                              <span>•</span>
                              <span>{item.category}</span>
                            </div>
                            <h4 className="font-semibold text-neutral-900 text-xs sm:text-sm mt-0.5 max-w-xs">
                              {item.name}
                            </h4>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4 align-top">
                        {item.category === 'Jewellery' ? (
                          <div className="space-y-1 text-[11px] text-neutral-600">
                            <div className="font-medium text-neutral-800">
                              {item.metal_type} • {item.purity}
                              {item.huid_hallmark && (
                                <span className="ml-2 font-mono text-amber-800">
                                  HUID: {item.huid_hallmark}
                                </span>
                              )}
                            </div>
                            <div>
                              Gross: {item.gross_weight && !Number.isNaN(Number(item.gross_weight)) ? `${item.gross_weight}g` : '—'} • Net: {item.net_weight && !Number.isNaN(Number(item.net_weight)) ? `${item.net_weight}g` : '—'}
                              {Number(item.stone_weight) > 0 && ` • Stone: ${item.stone_weight}g`}
                            </div>
                            {item.making_charges && !Number.isNaN(Number(item.making_charges)) && (
                              <div className="text-neutral-400">
                                Making: {currency}{item.making_charges}
                              </div>
                            )}
                          </div>
                        ) : item.category === 'Metals & Components' ? (
                          <div className="space-y-1 text-[11px] text-neutral-600">
                            <div className="font-medium text-neutral-800">
                              {[item.metal_type, item.purity, item.shape_cut].filter(Boolean).join(' • ') || 'Raw Metal / Component'}
                            </div>
                            <div>
                              Gross: {item.gross_weight && !Number.isNaN(Number(item.gross_weight)) ? `${item.gross_weight}${item.unit || 'g'}` : '—'} • Fine: {item.net_weight && !Number.isNaN(Number(item.net_weight)) ? `${item.net_weight}${item.unit || 'g'}` : '—'}
                            </div>
                          </div>
                        ) : item.category === 'Stones' ? (
                          <div className="space-y-1 text-[11px] text-neutral-600">
                            <div className="font-medium text-neutral-800">
                              {[item.stone_type, item.shape_cut].filter(Boolean).join(' • ')}
                              {item.carat_weight && (
                                <span className="ml-2 font-mono text-amber-800">
                                  {item.carat_weight} ct
                                </span>
                              )}
                            </div>
                            {(item.color || item.clarity) && (
                              <div>
                                {item.color ? `Color: ${item.color}` : ''}{item.color && item.clarity ? ' • ' : ''}{item.clarity ? `Clarity: ${item.clarity}` : ''}
                              </div>
                            )}
                            {item.lab_certificate_no && (
                              <div className="font-mono text-neutral-500">
                                Cert: {item.lab_certificate_no}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] text-neutral-500">
                            {item.description ? item.description : '—'}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-4 align-top">
                        <div className="font-mono font-semibold text-neutral-900">
                          {item.current_stock} <span className="font-sans font-normal text-neutral-500">{item.unit}</span>
                        </div>
                        <div
                          className={`text-[11px] font-medium mt-0.5 ${
                            item.status === 'IN_STOCK'
                              ? 'text-emerald-700'
                              : item.status === 'LOW_STOCK'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {item.status === 'IN_STOCK'
                            ? 'In Stock'
                            : item.status === 'LOW_STOCK'
                            ? 'Low Stock'
                            : 'Out of Stock'}
                        </div>
                      </td>

                      <td className="py-4 px-4 align-top">
                        <div className="font-mono font-semibold text-neutral-900">
                          {currency}{Number(item.selling_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        {item.cost_price > 0 && (
                          <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                            Cost: {currency}{Number(item.cost_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-5 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => {
                              setModalSelectedItem(item);
                              setIsPurchaseModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
                            title="Purchase Stock"
                          >
                            <ArrowDownLeft className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => {
                              setModalSelectedItem(item);
                              setIsSaleModalOpen(true);
                            }}
                            disabled={item.current_stock <= 0}
                            className="p-1.5 rounded-lg text-neutral-600 hover:text-amber-700 hover:bg-amber-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            title="Record Sale"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </button>

                          {canCreate && (
                            <button
                              onClick={() => {
                                setEditingItem(item);
                                setIsItemModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              onClick={() => handleDeleteItem(item)}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
          </>
        )}
      </main>

      {canShowProductionControls && stoneJcModal.open && stoneJcModal.mode !== 'register' && (
        <StoneJobCardModal
          isOpen={stoneJcModal.open}
          onClose={() => setStoneJcModal((p) => ({ ...p, open: false }))}
          mode={stoneJcModal.mode}
          materialType={stoneJcModal.materialType || (activeCategoryTab === 'Metals & Components' ? 'METAL_COMPONENT' : 'STONE')}
          stoneItems={items.filter((it) =>
            (stoneJcModal.materialType || (activeCategoryTab === 'Metals & Components' ? 'METAL_COMPONENT' : 'STONE')) === 'METAL_COMPONENT'
              ? it.category === 'Metals & Components'
              : String(it.category || '').toLowerCase() === 'stones'
          )}
          preselectedItem={modalSelectedItem}
          onSuccess={fetchData}
        />
      )}

      <ToolDepartmentModal
        isOpen={toolModal.open}
        onClose={() => setToolModal((p) => ({ ...p, open: false }))}
        mode={toolModal.mode}
        toolItems={items.filter((it) => String(it.category || '').toLowerCase().includes('tool'))}
        preselectedItem={modalSelectedItem}
        onSuccess={() => {
          fetchData();
          fetchToolsRegister();
        }}
      />

      {isItemModalOpen && (() => {
        const isCategoryView = enabledTypes.some((t) => t.label === activeCategoryTab);
        return (
          <ItemFormModal
            isOpen={isItemModalOpen}
            onClose={() => {
              setIsItemModalOpen(false);
              setEditingItem(null);
            }}
            onSaved={fetchData}
            initialItem={editingItem}
            enabledTypes={enabledTypes}
            defaultCategory={isCategoryView ? activeCategoryTab : enabledTypes[0]?.label || 'Jewellery'}
            lockCategory={isCategoryView}
          />
        );
      })()}

      {isPurchaseModalOpen && (
        <PurchaseModal
          isOpen={isPurchaseModalOpen}
          onClose={() => {
            setIsPurchaseModalOpen(false);
            setModalSelectedItem(null);
          }}
          onSuccess={fetchData}
          items={items}
          preselectedItem={modalSelectedItem}
        />
      )}

      {isSaleModalOpen && (
        <SaleModal
          isOpen={isSaleModalOpen}
          onClose={() => {
            setIsSaleModalOpen(false);
            setModalSelectedItem(null);
          }}
          onSuccess={fetchData}
          items={items}
          preselectedItem={modalSelectedItem}
        />
      )}

      {isProfileModalOpen && (
        <ShopProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}

      {isHistoryDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white w-full max-w-xl h-full border-l border-neutral-200 p-6 overflow-y-auto flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-neutral-600" />
                <h3 className="text-base font-semibold text-neutral-900">
                  Stock Movements
                </h3>
              </div>
              <button
                onClick={() => setIsHistoryDrawerOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="py-4 flex-1 space-y-2.5">
              {transactions.length === 0 ? (
                <div className="text-center py-12 text-neutral-400 text-xs">
                  No stock movements recorded yet.
                </div>
              ) : (
                transactions.map((txn) => (
                  <div
                    key={txn.id}
                    className="p-4 rounded-xl border border-neutral-200 bg-white flex items-start justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={`font-semibold ${
                            txn.transaction_type === 'PURCHASE' ? 'text-neutral-800' : 'text-amber-700'
                          }`}
                        >
                          {txn.transaction_type}
                        </span>
                        <span className="font-mono text-neutral-500">{txn.item_sku}</span>
                      </div>
                      <p className="font-medium text-neutral-900 mt-1">{txn.item_name}</p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        {txn.party_name || 'Counter'} {txn.invoice_no && `• ${txn.invoice_no}`}
                      </p>
                      {txn.notes && (
                        <p className="text-[11px] text-neutral-400 mt-1">{txn.notes}</p>
                      )}
                    </div>

                    <div className="text-right">
                      <span className="font-mono font-semibold text-neutral-900">
                        {txn.transaction_type === 'PURCHASE' ? '+' : '-'}{txn.quantity}
                      </span>
                      <p className="font-mono text-neutral-700 mt-0.5">
                        {currency}{Number(txn.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                      <span className="text-[10px] text-neutral-400 block mt-0.5">
                        {new Date(txn.transaction_date).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
