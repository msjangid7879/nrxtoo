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
  Eye,
  Printer,
  X,
  FileCheck2,
  ClipboardCheck,
  RotateCcw,
} from 'lucide-react';
import { printAccountingVoucher, printInventoryItemDetails } from '../../utils/printDocument.js';
import { AuditBadge, AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { getInventoryNavItems } from '../../config/moduleNavConfig.js';
import { hasProductionModuleAccess } from '../../utils/moduleAccess.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { apiRequest } from '../../services/api.js';
import { ItemFormModal } from './ItemFormModal.jsx';
import { PurchaseModal } from './PurchaseModal.jsx';
import { SaleModal } from './SaleModal.jsx';
import { SaleActionModal } from './SaleActionModal.jsx';
import { ApprovalMemoModal } from './ApprovalMemoModal.jsx';
import { ShowApprovalModal } from './ShowApprovalModal.jsx';
import { ApprovalMemoRegister } from './ApprovalMemoRegister.jsx';
import { ShopProfileModal } from './ShopProfileModal.jsx';
import { StoneJobCardModal } from './StoneJobCardModal.jsx';
import { ToolDepartmentModal } from './ToolDepartmentModal.jsx';
import { DesignMasterPanel } from './DesignMasterPanel.jsx';
import { SkuBomModal } from '../../components/SkuBomModal.jsx';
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
    if (t === 'PURCHASE') return 'PURCHASES';
    if (t === 'SALE') return 'SALES';
    if (!t || t === 'ALL' || t === 'STONE_REGISTER' || t === 'METAL_REGISTER') {
      return 'DASHBOARD';
    }
    return t;
  });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [originFilter, setOriginFilter] = useState('ALL');
  const [detailModal, setDetailModal] = useState({ open: false, item: null, movements: [], loading: false });

  const canShowProductionControls = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab === 'PURCHASE') {
      setActiveCategoryTab('PURCHASES');
      return;
    }
    if (urlTab === 'SALE') {
      setActiveCategoryTab('SALES');
      return;
    }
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
    } else if (urlTab) {
      setActiveCategoryTab(urlTab);
    }
  }, [searchParams, setSearchParams, canShowProductionControls]);

  const canAccessDesignMaster = enabledTypes.some((t) =>
    String(t.label || '').toLowerCase().includes('jewel')
  );

  useEffect(() => {
    if (
      activeCategoryTab !== 'DASHBOARD' &&
      !(activeCategoryTab === 'DESIGN_MASTER' && canAccessDesignMaster) &&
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
  const {
    isAdmin: isPermAdmin,
    canTab,
    canAnyTab,
    canPrint,
    canRevealClientNames,
    allowDataExport,
    hideCosting,
    hideValuation,
  } = useModulePermissions('inventory');
  const { canTab: canAdminTab } = useModulePermissions('admin');
  const isAdmin =
    isPermAdmin ||
    user?.role === 'ADMIN' ||
    user?.role === 'PLATFORM_SUPER_ADMIN' ||
    user?.hr_level === 'DIRECTOR';
  const canShowNames = Boolean(canRevealClientNames);

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isSkuBomModalOpen, setIsSkuBomModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [saleActionModal, setSaleActionModal] = useState({ open: false, mode: 'edit', txn: null });
  const [modalSelectedItem, setModalSelectedItem] = useState(null);
  const [salesSubTab, setSalesSubTab] = useState('INVOICES');
  const [purchasesSubTab, setPurchasesSubTab] = useState('BILLS');
  const [approvalModal, setApprovalModal] = useState({ open: false, direction: 'OUTWARD', item: null });
  const [showApprovalOpen, setShowApprovalOpen] = useState(false);
  const [pendingInCount, setPendingInCount] = useState(0);
  const [memoRefreshKey, setMemoRefreshKey] = useState(0);
  const [stoneJcModal, setStoneJcModal] = useState({ open: false, mode: 'issue', materialType: 'STONE' });
  const [toolModal, setToolModal] = useState({ open: false, mode: 'issue' });
  const [toolsRegister, setToolsRegister] = useState({ movements: [], balances: [] });
  const [toolsDeptFilter, setToolsDeptFilter] = useState('ALL');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);

  const enabledCatKeys = (enabledTypes || []).map((t) => t.key);
  const canCreate = activeCategoryTab
    ? canTab(activeCategoryTab, 'create')
    : activeTab === 'DESIGN_MASTER'
      ? canTab('DESIGN_MASTER', 'create')
      : canAnyTab(['DASHBOARD', ...enabledCatKeys], 'create');
  const canCreateBom = canTab('DESIGN_MASTER', 'create');
  const canPurchaseStock = canTab('PURCHASES', 'create');
  const canRecordSale = canTab('SALES', 'create');
  const canUpdateSale = canTab('SALES', 'update');
  const canDeleteSale = canTab('SALES', 'delete');
  const canPrintSale = canPrint('SALES');
  const canCreateOutwardApproval =
    canTab('SALES', 'create') || canTab('Jewellery', 'update') || canTab('Stones', 'update');
  const canCreateInwardApproval =
    canTab('PURCHASES', 'create') || canTab('Jewellery', 'update') || canTab('Stones', 'update');
  const canReturnApproval =
    canTab('SALES', 'update') ||
    canTab('PURCHASES', 'update') ||
    canTab('Jewellery', 'update') ||
    canTab('Stones', 'update');
  const canManageToolsIssue = canTab('TOOLS_REG', 'create') || canTab('Tools & Equipment', 'update');
  const canManageToolsReturn = canTab('TOOLS_REG', 'update') || canTab('Tools & Equipment', 'update');
  const canManageJcIssue =
    activeCategoryTab === 'Metals & Components'
      ? canTab('METAL_REG', 'create') || canTab('Metals & Components', 'update')
      : canTab('STONE_REG', 'create') || canTab('Stones', 'update');
  const canManageJcReturn =
    activeCategoryTab === 'Metals & Components'
      ? canTab('METAL_REG', 'update') || canTab('Metals & Components', 'update')
      : canTab('STONE_REG', 'update') || canTab('Stones', 'update');
  const canDelete = activeCategoryTab
    ? canTab(activeCategoryTab, 'delete')
    : canAnyTab(enabledCatKeys, 'delete');
  const canManageShop = isAdmin || hasPermission('shop:manage') || canAdminTab('modules', 'update');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [itemsRes, statsRes, txnRes, pendingInRes] = await Promise.all([
        apiRequest('/inventory'),
        apiRequest('/inventory/stats'),
        apiRequest('/transactions?limit=50'),
        apiRequest('/inventory/approvals/pending-in').catch(() => ({ success: false, memos: [] })),
      ]);

      if (itemsRes.success) setItems(itemsRes.items || []);
      if (statsRes.success) setStats(statsRes.stats);
      if (txnRes.success) setTransactions(txnRes.transactions || []);
      if (pendingInRes.success) setPendingInCount((pendingInRes.memos || []).length);
      setMemoRefreshKey((k) => k + 1);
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

  const handleDeleteSale = async (txn) => {
    const refLabel = txn.invoice_no || txn.id;
    if (
      !window.confirm(
        `Delete sale invoice ${refLabel} (${txn.item_name} × ${txn.quantity})? Stock will be restored automatically.`
      )
    ) {
      return;
    }
    try {
      const res = await apiRequest(`/transactions/sale/${encodeURIComponent(txn.id)}`, {
        method: 'DELETE',
      });
      if (!res.success) {
        window.alert(res.message || 'Cannot delete this sale invoice.');
        return;
      }
      fetchData();
    } catch (err) {
      window.alert(err.message || 'Cannot delete this sale invoice.');
    }
  };

  const handlePrintSaleRow = (txn) => {
    const ref = txn.invoice_no || txn.id;
    const qty = Number(txn.quantity || 0);
    const retQty = Number(txn.returned_quantity || 0);
    const netRatio = qty > 0 ? Math.max(0, (qty - retQty) / qty) : 1;
    const sub = Math.round((Number(txn.total_amount || 0) * netRatio + Number.EPSILON) * 100) / 100;
    const rate = Number(txn.gst_percent || 0);
    const gstAmt = Math.round(((sub * rate) / 100 + Number.EPSILON) * 100) / 100;
    const isInter = String(txn.supply_type || 'INTRA').toUpperCase() === 'INTER';
    printAccountingVoucher({
      shop: activeShop || {},
      currency,
      includeAudit: true,
      voucher: {
        ref,
        voucher_kind: 'SALE_INVOICE',
        type_label: 'Sale Invoice',
        created_at: txn.transaction_date || txn.created_at,
        party: txn.party_name || txn.client_code || 'Walk-in Customer',
        client_code: txn.client_code || '',
        phone: txn.party_contact || '',
        party_gstin: txn.party_gstin || '',
        mode: txn.payment_method || 'CASH',
        gst_percent: rate,
        supply_type: txn.supply_type || 'INTRA',
        subtotal: sub,
        gst_amount: gstAmt,
        cgst_amount: isInter ? 0 : gstAmt / 2,
        sgst_amount: isInter ? 0 : gstAmt / 2,
        igst_amount: isInter ? gstAmt : 0,
        total: sub + gstAmt,
        notes: txn.notes || '',
        created_by_name: txn.created_by_name,
        created_at_audit: txn.created_at,
        updated_by_name: txn.updated_by_name,
        updated_at: txn.updated_at,
        lines: [
          {
            item_name: txn.item_name || txn.item_sku || 'Jewellery Item',
            hsn_code: txn.hsn_code || '7113',
            quantity: txn.quantity,
            returned_quantity: txn.returned_quantity || 0,
            unit_price: txn.unit_price || 0,
            taxable_amount: sub,
          },
        ],
      },
    });
  };

  const filteredItems = items.filter((item) => {
    if (activeCategoryTab !== 'ALL' && activeCategoryTab !== 'DASHBOARD' && item.category !== activeCategoryTab) return false;
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
    if (locationFilter !== 'ALL' && (item.vault_location || 'MAIN_VAULT') !== locationFilter) return false;
    if (originFilter !== 'ALL' && String(item.origin_type || 'OPENING').toUpperCase() !== originFilter) return false;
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
        (item.metal_type && item.metal_type.toLowerCase().includes(q)) ||
        (item.origin_ref && item.origin_ref.toLowerCase().includes(q)) ||
        (item.origin_job_no && String(item.origin_job_no).toLowerCase().includes(q))
      );
    }
    return true;
  });

  const openItemDetailModal = async (item) => {
    setDetailModal({ open: true, item, movements: [], loading: true });
    try {
      const res = await apiRequest(`/inventory/${item.id}`);
      if (res.success && res.item) {
        setDetailModal({
          open: true,
          item: res.item,
          movements: res.movements || [],
          loading: false,
        });
      } else {
        setDetailModal((p) => ({ ...p, loading: false }));
      }
    } catch {
      setDetailModal((p) => ({ ...p, loading: false }));
    }
  };

  const renderOriginBadge = (item) => {
    const ot = String(item?.origin_type || 'OPENING').toUpperCase();
    const styles =
      ot === 'PRODUCTION'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : ot === 'PURCHASE'
        ? 'bg-blue-50 text-blue-700 border-blue-200'
        : ot === 'APPROVAL'
        ? 'bg-sky-50 text-sky-800 border-sky-200'
        : ot === 'EXCHANGE'
        ? 'bg-purple-50 text-purple-700 border-purple-200'
        : 'bg-neutral-100 text-neutral-600 border-neutral-200';
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${styles}`}>
        <span>{ot}</span>
        {item?.origin_ref && <span className="font-mono font-normal">• {item.origin_ref}</span>}
        {item?.origin_job_no && <span className="font-mono font-normal">• Job #{item.origin_job_no}</span>}
      </span>
    );
  };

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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-4 space-y-4">
        {activeCategoryTab === 'DASHBOARD' ? (
          <>
            {/* Dashboard KPI Metric Strip */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Total Items</span>
                <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.total_items}</span>
                {Number(stats.on_approval_count || 0) > 0 && (
                  <span className="text-[10px] font-medium text-sky-700 block mt-0.5">
                    {stats.on_approval_count} on approval
                  </span>
                )}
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
                  {hideValuation || stats.valuation_hidden
                    ? 'Restricted'
                    : `${currency}${(stats.total_valuation || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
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
                  {(activeCategoryTab === 'Jewellery' || activeCategoryTab === 'Stones') && (
                    <>
                      {canCreateOutwardApproval && (
                        <button
                          type="button"
                          onClick={() => setApprovalModal({ open: true, direction: 'OUTWARD', item: null })}
                          className="px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-medium cursor-pointer flex items-center gap-1"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Approval Out</span>
                        </button>
                      )}
                      {canCreateInwardApproval && (
                        <button
                          type="button"
                          onClick={() => setApprovalModal({ open: true, direction: 'INWARD', item: null })}
                          className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium cursor-pointer flex items-center gap-1"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Approval In</span>
                        </button>
                      )}
                    </>
                  )}
                  {canPurchaseStock && (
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
                  )}

                  {canRecordSale && (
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
                  )}

                  {canCreateOutwardApproval && (
                    <button
                      type="button"
                      onClick={() => setApprovalModal({ open: true, direction: 'OUTWARD', item: null })}
                      className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>Approval Out / Memo</span>
                    </button>
                  )}

                  {canCreateInwardApproval && (
                    <button
                      type="button"
                      onClick={() => setApprovalModal({ open: true, direction: 'INWARD', item: null })}
                      className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Approval In</span>
                    </button>
                  )}

                  {canCreateBom && (
                    <button
                      type="button"
                      onClick={() => setIsSkuBomModalOpen(true)}
                      className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create SKU &amp; BOM</span>
                    </button>
                  )}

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
            const subTab = isSales ? salesSubTab : purchasesSubTab;
            const setSubTab = isSales ? setSalesSubTab : setPurchasesSubTab;
            const rows = transactions.filter((t) => String(t.transaction_type || '').toUpperCase() === txnType);
            return (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div>
                      <h2 className="text-sm font-semibold text-neutral-900">
                        {isSales ? 'Sales & Outward Approvals' : 'Purchases & Inward Approvals'}
                      </h2>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        {subTab === 'APPROVAL_MEMO'
                          ? isSales
                            ? 'Client Approval Out / Memo register with 1-click Convert to Sale & Return'
                            : 'Vendor Approval In register — use Show Approval to convert matched lots to Purchase'
                          : `${rows.length} ${isSales ? 'sale' : 'purchase'} record(s) from the shop stock ledger`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setSubTab(isSales ? 'INVOICES' : 'BILLS')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                          subTab !== 'APPROVAL_MEMO' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
                        }`}
                      >
                        {isSales ? 'Sale Invoices' : 'Purchase Bills'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubTab('APPROVAL_MEMO')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                          subTab === 'APPROVAL_MEMO' ? 'bg-amber-700 text-white shadow-xs' : 'text-neutral-600'
                        }`}
                      >
                        Approval Memo
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={fetchData}
                      className="p-2 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    {!isSales && (
                      <button
                        type="button"
                        onClick={() => setShowApprovalOpen(true)}
                        className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Show Approval</span>
                        {pendingInCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-700 text-white text-[10px] font-bold">
                            {pendingInCount}
                          </span>
                        )}
                      </button>
                    )}
                    {isSales
                      ? canCreateOutwardApproval && (
                          <button
                            type="button"
                            onClick={() => setApprovalModal({ open: true, direction: 'OUTWARD', item: null })}
                            className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>Approval Out / Memo</span>
                          </button>
                        )
                      : canCreateInwardApproval && (
                          <button
                            type="button"
                            onClick={() => setApprovalModal({ open: true, direction: 'INWARD', item: null })}
                            className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>Approval In / Memo-In</span>
                          </button>
                        )}
                    {isSales ? (
                      canRecordSale && (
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
                      )
                    ) : (
                      canPurchaseStock && (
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
                      )
                    )}
                  </div>
                </div>

                {subTab === 'APPROVAL_MEMO' ? (
                  <ApprovalMemoRegister
                    directionFilter={isSales ? 'OUTWARD' : 'INWARD'}
                    canCreateOutward={isSales && canCreateOutwardApproval}
                    canCreateInward={!isSales && canCreateInwardApproval}
                    canConvertSale={isSales && canRecordSale}
                    canConvertPurchase={!isSales && canPurchaseStock}
                    canReturn={canReturnApproval}
                    canRevealClientNames={canShowNames}
                    onOpenNewMemo={(dir) => setApprovalModal({ open: true, direction: dir, item: null })}
                    onOpenShowApproval={!isSales ? () => setShowApprovalOpen(true) : undefined}
                    onRefreshParent={fetchData}
                    refreshKey={memoRefreshKey}
                  />
                ) : (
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
                            <th className="py-3 px-4">Origin</th>
                            <th className="py-3 px-4">{isSales ? 'Customer' : 'Supplier'}</th>
                            <th className="py-3 px-4">Qty</th>
                            <th className="py-3 px-4">Total Amount</th>
                            <th className="py-3 px-4">Mode</th>
                            <th className="py-3 px-4">Audit</th>
                            {isSales && <th className="py-3 px-4 text-right">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {rows.map((txn) => {
                            const soldQty = Number(txn.quantity || 0);
                            const returnedQty = Number(txn.returned_quantity || 0);
                            const canReturnMore = soldQty > returnedQty;
                            return (
                            <tr key={txn.id} className="hover:bg-neutral-50/70">
                              <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                                {(txn.transaction_date || txn.created_at) ? new Date(txn.transaction_date || txn.created_at).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-3 px-4 font-mono text-neutral-800">
                                {txn.invoice_no || txn.invoice_number || txn.reference_no || '—'}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-medium text-neutral-900">{txn.item_name || '—'}</div>
                                {(txn.item_sku || txn.sku) && <div className="text-[11px] text-neutral-400 font-mono">{txn.item_sku || txn.sku}</div>}
                              </td>
                              <td className="py-3 px-4">
                                {txn.origin_type ? renderOriginBadge({ origin_type: txn.origin_type, origin_ref: txn.origin_ref }) : '—'}
                              </td>
                              <td className="py-3 px-4 text-neutral-700">{txn.party_name || txn.client_code || '—'}</td>
                              <td className="py-3 px-4 font-mono text-neutral-800">
                                <div>{txn.quantity}</div>
                                {returnedQty > 0 && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px]">
                                    Ret: {returnedQty}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono font-semibold text-neutral-900">
                                {currency}{Number(txn.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 px-4 text-neutral-500">{txn.payment_method || txn.payment_mode || '—'}</td>
                              <td className="py-3 px-4">
                                <AuditBadge variant="table" record={txn} />
                              </td>
                              {isSales && (
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {canPrintSale && (
                                      <button
                                        type="button"
                                        onClick={() => handlePrintSaleRow(txn)}
                                        title="Print Invoice"
                                        className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                                      >
                                        <Printer className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canUpdateSale && (
                                      <button
                                        type="button"
                                        onClick={() => setSaleActionModal({ open: true, mode: 'edit', txn })}
                                        title="Edit / Update Sale"
                                        className="p-1.5 rounded-lg text-neutral-600 hover:text-amber-800 hover:bg-amber-50 cursor-pointer"
                                      >
                                        <Edit className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canUpdateSale && canReturnMore && (
                                      <button
                                        type="button"
                                        onClick={() => setSaleActionModal({ open: true, mode: 'return', txn })}
                                        title="Sale Return"
                                        className="p-1.5 rounded-lg text-amber-700 hover:text-amber-900 hover:bg-amber-50 cursor-pointer"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canDeleteSale && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSale(txn)}
                                        title={returnedQty > 0 ? 'Locked: Sale has returns recorded' : 'Delete Sale'}
                                        className={`p-1.5 rounded-lg cursor-pointer ${
                                          returnedQty > 0
                                            ? 'text-neutral-300 hover:text-neutral-500 hover:bg-neutral-50'
                                            : 'text-red-500 hover:text-red-700 hover:bg-red-50'
                                        }`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                )}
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
              const header = ['Date', 'Type', 'Department', 'Employee', 'Role', 'SKU', 'Tool', 'Qty', 'Notes', ...AUDIT_CSV_HEADERS];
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
                ...getAuditCsvValues(m),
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
                    {canManageToolsIssue && (
                      <button
                        type="button"
                        onClick={() => setToolModal({ open: true, mode: 'issue' })}
                        className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium cursor-pointer"
                      >
                        Issue Tool to Department
                      </button>
                    )}
                    {canManageToolsReturn && (
                      <button
                        type="button"
                        onClick={() => setToolModal({ open: true, mode: 'return' })}
                        className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                      >
                        Return Tool from Department
                      </button>
                    )}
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
                            <th className="py-3 px-4">Audit</th>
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
                              <td className="py-3 px-4">
                                <AuditBadge variant="table" record={m} />
                              </td>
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
        ) : activeCategoryTab === 'DESIGN_MASTER' ? (
          <DesignMasterPanel
            currency={currency}
            canCreate={canCreate}
            stoneItems={items.filter((it) => String(it.category || '').toLowerCase() === 'stones')}
            onRefreshInventory={fetchData}
          />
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
            canCreateOutward={canCreateOutwardApproval}
            canCreateInward={canCreateInwardApproval}
            canConvertSale={canRecordSale}
            canConvertPurchase={canPurchaseStock}
            canReturnApproval={canReturnApproval}
            canRevealClientNames={canShowNames}
            onOpenNewMemo={(dir) => setApprovalModal({ open: true, direction: dir, item: null })}
            onOpenShowApproval={() => setShowApprovalOpen(true)}
            onQuickReturn={
              canManageJcReturn
                ? (row) => {
                    setModalSelectedItem(null);
                    setStoneJcModal({
                      open: true,
                      mode: 'return',
                      materialType: activeCategoryTab === 'METAL_REG' ? 'METAL_COMPONENT' : 'STONE',
                      targetRow: row,
                    });
                  }
                : null
            }
            onSuccess={fetchData}
            memoRefreshKey={memoRefreshKey}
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
                      {canManageToolsIssue && (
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
                      )}
                      {canManageToolsReturn && (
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
                      )}
                      {canTab('TOOLS_REG', 'read') && (
                        <button
                          type="button"
                          onClick={() => setActiveCategoryTab('TOOLS_REG')}
                          className="px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium cursor-pointer"
                        >
                          Tools Register
                        </button>
                      )}
                    </>
                  )}
                  {canShowProductionControls && (activeCategoryTab === 'Stones' || activeCategoryTab === 'Metals & Components') && (
                    <>
                      {canManageJcIssue && (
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
                          {activeCategoryTab === 'Stones' ? 'Issue Stone' : 'Issue Metal/Comp to Job Card'}
                        </button>
                      )}
                      {canManageJcReturn && (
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
                          {activeCategoryTab === 'Stones' ? 'Return Stone' : 'Return Metal/Comp from Job Card'}
                        </button>
                      )}
                      {canTab(activeCategoryTab === 'Metals & Components' ? 'METAL_REG' : 'STONE_REG', 'read') && (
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
                      )}
                    </>
                  )}
                  {(activeCategoryTab === 'Jewellery' || activeCategoryTab === 'Stones') && (
                    <>
                      {canCreateOutwardApproval && (
                        <button
                          type="button"
                          onClick={() => setApprovalModal({ open: true, direction: 'OUTWARD', item: null })}
                          className="px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-medium cursor-pointer flex items-center gap-1"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Approval Out</span>
                        </button>
                      )}
                      {canCreateInwardApproval && (
                        <button
                          type="button"
                          onClick={() => setApprovalModal({ open: true, direction: 'INWARD', item: null })}
                          className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium cursor-pointer flex items-center gap-1"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Approval In</span>
                        </button>
                      )}
                    </>
                  )}
                  {canPurchaseStock && (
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
                  )}

                  {canRecordSale && (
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
                  )}

                  {canCreateBom && activeCategoryTab === 'Jewellery' && (
                    <button
                      type="button"
                      onClick={() => setIsSkuBomModalOpen(true)}
                      className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create SKU &amp; BOM</span>
                    </button>
                  )}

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
                    <span className="text-neutral-400 text-[11px]">Origin:</span>
                    <select
                      value={originFilter}
                      onChange={(e) => setOriginFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs text-neutral-700 focus:outline-none focus:border-amber-700"
                    >
                      <option value="ALL">All Origins</option>
                      <option value="PRODUCTION">Production</option>
                      <option value="PURCHASE">Purchase</option>
                      <option value="APPROVAL">Approval</option>
                      <option value="EXCHANGE">Exchange</option>
                      <option value="OPENING">Opening</option>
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
                      <option value="ON_APPROVAL">On Approval</option>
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
                    <th className="py-3.5 px-4">Audit</th>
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
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {renderOriginBadge(item)}
                              {(item.is_public === false || item.assigned_client_code) && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-mono font-semibold">
                                  Private{item.assigned_client_code ? ` • ${item.assigned_client_code}` : ''}
                                  {canShowNames && item.assigned_client_name ? ` (${item.assigned_client_name})` : ''}
                                </span>
                              )}
                            </div>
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
                              : item.status === 'ON_APPROVAL'
                              ? 'text-sky-700'
                              : item.status === 'LOW_STOCK'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {item.status === 'IN_STOCK'
                            ? 'In Stock'
                            : item.status === 'ON_APPROVAL'
                            ? 'On Approval'
                            : item.status === 'LOW_STOCK'
                            ? 'Low Stock'
                            : 'Out of Stock'}
                        </div>
                        {Number(item.approval_reserved_qty || 0) > 0 && (
                          <div className="text-[10px] text-sky-700 font-medium mt-0.5">
                            Reserved: {item.approval_reserved_qty} {item.unit}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-4 align-top">
                        <div className="font-mono font-semibold text-neutral-900">
                          {hideValuation || item.valuation_hidden
                            ? 'Restricted'
                            : `${currency}${Number(item.selling_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
                        </div>
                        {!hideCosting && !item.costing_hidden && item.cost_price > 0 && (
                          <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                            Cost: {currency}{Number(item.cost_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-4 align-top">
                        <AuditBadge variant="table" record={item} />
                      </td>

                      <td className="py-4 px-5 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openItemDetailModal(item)}
                            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
                            title="View Details & Origin Provenance"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {canPrint(item.category || activeCategoryTab) && (
                            <button
                              type="button"
                              onClick={() =>
                                printInventoryItemDetails({
                                  shop: activeShop || {},
                                  item,
                                  canRevealClientNames: canShowNames,
                                  currencySymbol: currency,
                                })
                              }
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                              title="Print Item Sheet"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          )}

                          {(activeCategoryTab === 'Jewellery' || activeCategoryTab === 'Stones') && (
                    <>
                      {canCreateOutwardApproval && (
                        <button
                          type="button"
                          onClick={() => setApprovalModal({ open: true, direction: 'OUTWARD', item: null })}
                          className="px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-medium cursor-pointer flex items-center gap-1"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Approval Out</span>
                        </button>
                      )}
                      {canCreateInwardApproval && (
                        <button
                          type="button"
                          onClick={() => setApprovalModal({ open: true, direction: 'INWARD', item: null })}
                          className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium cursor-pointer flex items-center gap-1"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Approval In</span>
                        </button>
                      )}
                    </>
                  )}
                  {canPurchaseStock && (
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
                          )}

                          {(item.category === 'Jewellery' || item.category === 'Stones') && canCreateOutwardApproval && (
                            <button
                              type="button"
                              onClick={() => setApprovalModal({ open: true, direction: 'OUTWARD', item })}
                              disabled={item.current_stock <= 0}
                              className="p-1.5 rounded-lg text-neutral-600 hover:text-sky-700 hover:bg-sky-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                              title="Issue on Approval Out / Memo"
                            >
                              <FileCheck2 className="w-4 h-4" />
                            </button>
                          )}

                          {canRecordSale && (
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
                          )}

                          {canTab(item.category || activeCategoryTab || 'Jewellery', 'update') && (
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

                          {canTab(item.category || activeCategoryTab || 'Jewellery', 'delete') && (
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
          onClose={() => setStoneJcModal((p) => ({ ...p, open: false, targetRow: null }))}
          mode={stoneJcModal.mode}
          materialType={stoneJcModal.materialType || (activeCategoryTab === 'Metals & Components' ? 'METAL_COMPONENT' : 'STONE')}
          stoneItems={items.filter((it) =>
            (stoneJcModal.materialType || (activeCategoryTab === 'Metals & Components' ? 'METAL_COMPONENT' : 'STONE')) === 'METAL_COMPONENT'
              ? it.category === 'Metals & Components'
              : String(it.category || '').toLowerCase() === 'stones'
          )}
          preselectedItem={modalSelectedItem}
          preselectedTargetRow={stoneJcModal.targetRow || null}
          onSuccess={() => {
            fetchData();
            setMemoRefreshKey((k) => k + 1);
          }}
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
          onOpenShowApproval={() => setShowApprovalOpen(true)}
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

      {saleActionModal.open && (
        <SaleActionModal
          isOpen={saleActionModal.open}
          mode={saleActionModal.mode}
          txn={saleActionModal.txn}
          onClose={() => setSaleActionModal({ open: false, mode: 'edit', txn: null })}
          onSuccess={fetchData}
        />
      )}

      <ApprovalMemoModal
        isOpen={approvalModal.open}
        onClose={() => setApprovalModal({ open: false, direction: 'OUTWARD', item: null })}
        direction={approvalModal.direction}
        items={items}
        preselectedItem={approvalModal.item}
        canRevealClientNames={canShowNames}
        onSuccess={fetchData}
      />

      <ShowApprovalModal
        isOpen={showApprovalOpen}
        onClose={() => setShowApprovalOpen(false)}
        canCreatePurchase={canPurchaseStock}
        onOpenNewInwardMemo={() => setApprovalModal({ open: true, direction: 'INWARD', item: null })}
        onSuccess={fetchData}
      />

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
                      <div className="flex items-center gap-2 text-[11px] flex-wrap">
                        <span
                          className={`font-semibold ${
                            txn.transaction_type === 'PURCHASE' ||
                            txn.transaction_type === 'PRODUCTION_IN' ||
                            txn.transaction_type === 'APPROVAL_RETURN'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {txn.transaction_type}
                        </span>
                        <span className="font-mono text-neutral-500">{txn.item_sku}</span>
                        {(txn.origin_type || txn.origin_ref) && (
                          <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 font-mono text-[10px]">
                            {txn.origin_type || ''}{txn.origin_ref ? ` • ${txn.origin_ref}` : ''}
                            {txn.origin_job_no ? ` • Job #${txn.origin_job_no}` : ''}
                          </span>
                        )}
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
                        {txn.transaction_type === 'PURCHASE' ||
                        txn.transaction_type === 'PRODUCTION_IN' ||
                        txn.transaction_type === 'APPROVAL_RETURN'
                          ? '+'
                          : '-'}
                        {txn.quantity}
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
      <SkuBomModal
        isOpen={isSkuBomModalOpen}
        onClose={() => setIsSkuBomModalOpen(false)}
        showCreateInventoryOption={true}
        onSaved={fetchData}
      />

      {detailModal.open && detailModal.item && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-neutral-900">{detailModal.item.sku}</span>
                  {renderOriginBadge(detailModal.item)}
                </div>
                <h3 className="text-sm font-semibold text-neutral-900 mt-1">{detailModal.item.name}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printInventoryItemDetails({
                      shop: activeShop || {},
                      item: detailModal.item,
                      canRevealClientNames: canShowNames,
                      currencySymbol: currency,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Item</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModal({ open: false, item: null, movements: [], loading: false })}
                  className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <AuditBadge variant="detail" record={detailModal.item} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-neutral-50 border border-neutral-200 rounded-xl p-3.5">
                <div>
                  <span className="text-[11px] text-neutral-500 block">Origin Source</span>
                  <span className="font-semibold text-neutral-900">{String(detailModal.item.origin_type || 'OPENING').toUpperCase()}</span>
                </div>
                <div>
                  <span className="text-[11px] text-neutral-500 block">Source Voucher / Ref</span>
                  <span className="font-mono font-medium text-neutral-900">{detailModal.item.origin_ref || '—'}</span>
                </div>
                <div>
                  <span className="text-[11px] text-neutral-500 block">Source Job #</span>
                  <span className="font-mono font-medium text-amber-800">
                    {detailModal.item.origin_job_no ? `#${detailModal.item.origin_job_no}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-neutral-500 block">Vault Location</span>
                  <span className="font-medium text-neutral-900">{detailModal.item.vault_location || 'MAIN_VAULT'}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-neutral-200">
                  <span className="text-[11px] text-neutral-500 block">Weights (Gr / Net / St)</span>
                  <span className="font-mono font-semibold text-neutral-900">
                    {detailModal.item.gross_weight || 0}g / {detailModal.item.net_weight || 0}g / {detailModal.item.stone_weight || 0}g
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-neutral-200">
                  <span className="text-[11px] text-neutral-500 block">Cost / Selling Price</span>
                  <span className="font-mono font-semibold text-neutral-900">
                    {currency}{Number(detailModal.item.cost_price || 0).toLocaleString('en-IN')} / {currency}{Number(detailModal.item.selling_price || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-neutral-200">
                  <span className="text-[11px] text-neutral-500 block">Current Stock</span>
                  <span className="font-mono font-semibold text-neutral-900">
                    {detailModal.item.current_stock} {detailModal.item.unit}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-semibold text-neutral-900">Origin &amp; Stock Movement Trail</h4>
                {detailModal.loading ? (
                  <div className="py-6 text-center text-neutral-400">Loading movement history...</div>
                ) : (detailModal.movements || []).length === 0 ? (
                  <div className="p-4 rounded-xl border border-neutral-200 text-center text-neutral-400">No record</div>
                ) : (
                  <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-100">
                    {detailModal.movements.map((mv) => (
                      <div key={mv.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-neutral-900">{mv.transaction_type}</span>
                            {mv.origin_type && (
                              <span className="px-1.5 py-0.5 rounded bg-neutral-100 font-mono text-[10px]">
                                {mv.origin_type}
                              </span>
                            )}
                            {mv.origin_ref && <span className="font-mono text-neutral-600">{mv.origin_ref}</span>}
                            {mv.origin_job_no && <span className="font-mono text-amber-800">Job #{mv.origin_job_no}</span>}
                          </div>
                          {mv.notes && <div className="text-[11px] text-neutral-500 mt-0.5">{mv.notes}</div>}
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-semibold">
                            {mv.transaction_type === 'SALE' || mv.transaction_type === 'APPROVAL_OUT' ? '-' : '+'}{mv.quantity}
                          </div>
                          <div className="text-[10px] text-neutral-400">
                            {new Date(mv.transaction_date).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
