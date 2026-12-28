import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gem,
  Hammer,
  Layers,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { getModuleMasterTypes } from '../../config/modulePermissionsConfig.js';
import { fetchAllShopMasters, invalidateMastersCache, MASTERS_UPDATED_EVENT } from '../../utils/mastersClient.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { printAccountingVoucher, printPurchaseTags, printPurchaseVoucher } from '../../utils/printDocument.js';
import {
  computePurchaseVoucherTotals,
  normalizePurchaseMode,
  PURCHASE_MODES,
  round2,
} from '../../utils/purchaseCalculations.js';
import {
  buildPurchaseModeCsv,
  buildPurchaseTemplateCsv,
  parsePurchaseImportCsv,
} from '../../utils/purchaseCsvHelpers.js';
import {
  makeDefaultPurchaseRow,
  MetalPurchaseGrid,
  StonePurchaseGrid,
  ToolsPurchaseGrid,
} from './PurchaseGrids.jsx';
import {
  PurchaseAccountsPanel,
  PurchaseApprovalPickerModal,
  PurchaseBillWisePanel,
  PurchasePoPickerModal,
} from './PurchaseBottomPanels.jsx';
import { ApprovalMemoRegister } from './ApprovalMemoRegister.jsx';

const toLocalDateTimeInput = (val) => {
  const d = val ? new Date(val) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 16);
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
};

const makeClientIdempKey = () =>
  `pv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const makeFreshVoucherState = ({
  mode = 'STONE',
  nextVrNos = {},
  shopCurrency = 'INR',
  associateName = '',
} = {}) => {
  const cleanMode = normalizePurchaseMode(mode);
  const prefix = cleanMode === 'METAL' ? 'MTP' : cleanMode === 'TOOLS' ? 'TLP' : 'STP';
  return {
    id: null,
    vr_no: nextVrNos[cleanMode] || `${prefix}-1`,
    vr_date: toLocalDateTimeInput(new Date()),
    purchase_mode: cleanMode,
    supplier_account_id: '',
    supplier_name: '',
    vendor_name: '',
    party_contact: '',
    party_gstin: '',
    salesman_name: '',
    associate_name: associateName || '',
    ref_no: '',
    ref_date: '',
    currency: shopCurrency || 'INR',
    exchange_rate: '1',
    location_vault: 'MAIN_VAULT',
    po_id: null,
    po_no: '',
    approval_memo_id: null,
    approval_memo_no: '',
    pay_mode: 'CREDIT',
    cheque_no: '',
    cheque_date: '',
    bank_name: '',
    settlement_mode: 'UNPAID',
    paid_amount: '',
    supply_type: 'INTRA',
    remarks: '',
    attachments: [],
    idempotency_key: makeClientIdempKey(),
    rows: [makeDefaultPurchaseRow(cleanMode, 'MAIN_VAULT')],
    accounts_details: [],
    bill_wise_details: [],
  };
};

const downloadCsvFile = (filename, content) => {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const PurchaseWorkspacePanel = ({
  initialView = 'STONE',
  legacyTransactions = [],
  onOpenShowApprovalModal,
  onOpenNewInwardMemo,
  onParentRefresh,
  memoRefreshKey = 0,
}) => {
  const { user, activeShop } = useAuth();
  const {
    canTab,
    canPrint,
    canRevealClientNames,
    allowDataExport,
    hideCosting,
    hideValuation,
  } = useModulePermissions('inventory');

  const canCreate = canTab('PURCHASES', 'create');
  const canUpdate = canTab('PURCHASES', 'update');
  const canDelete = canTab('PURCHASES', 'delete');
  const canPrintPurchase = canPrint('PURCHASES');
  const canStoneMode = canTab('Stones', 'read') || canTab('PURCHASES', 'read');
  const canMetalMode = canTab('Metals & Components', 'read') || canTab('PURCHASES', 'read');
  const canToolsMode = canTab('Tools & Equipment', 'read') || canTab('PURCHASES', 'read');
  const currencySym = activeShop?.currency_symbol || '₹';
  const defaultAssociate = user?.full_name || user?.user_id || '';

  const [activeView, setActiveView] = useState(() => {
    const clean = String(initialView || 'STONE').toUpperCase();
    return ['STONE', 'METAL', 'TOOLS', 'REGISTER', 'APPROVAL_MEMO'].includes(clean) ? clean : 'STONE';
  });

  useEffect(() => {
    const clean = String(initialView || '').toUpperCase();
    if (['STONE', 'METAL', 'TOOLS', 'REGISTER', 'APPROVAL_MEMO'].includes(clean)) {
      setActiveView(clean);
      if (['STONE', 'METAL', 'TOOLS'].includes(clean)) {
        setVoucher((prev) =>
          prev.id
            ? prev
            : makeFreshVoucherState({
                mode: clean,
                nextVrNos: bootstrap.next_vr_nos,
                shopCurrency: activeShop?.currency || 'INR',
                associateName: defaultAssociate,
              })
        );
      }
    }
  }, [initialView]);

  const [bootstrap, setBootstrap] = useState({
    next_vr_nos: { STONE: 'STP-1', METAL: 'MTP-1', TOOLS: 'TLP-1' },
    accounts: [],
    staff: [],
    items: [],
    pos: [],
    pending_approvals: [],
    vouchers: [],
  });
  const [mastersMap, setMastersMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [voucher, setVoucher] = useState(() =>
    makeFreshVoucherState({
      mode: ['STONE', 'METAL', 'TOOLS'].includes(initialView) ? initialView : 'STONE',
      shopCurrency: activeShop?.currency || 'INR',
      associateName: defaultAssociate,
    })
  );

  const [poModalOpen, setPoModalOpen] = useState(false);
  const [approvalPickerOpen, setApprovalPickerOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [registerFilterMode, setRegisterFilterMode] = useState('ALL');

  const loadMasters = async (force = false) => {
    const list = await fetchAllShopMasters({ force });
    const map = {};
    for (const mk of ['inventory', 'accounting']) {
      for (const def of getModuleMasterTypes(mk)) {
        const key = `${mk}::${def.key}`;
        const custom = list.filter((m) => m.module_key === mk && m.master_type === def.key && m.is_active !== false);
        map[key] =
          custom.length > 0
            ? custom
            : (def.defaults || []).map((d, i) => ({
                id: `def-${mk}-${def.key}-${i}`,
                code: d.code,
                label: d.label,
                meta: d.meta || {},
              }));
      }
    }
    setMastersMap(map);
  };

  const loadBootstrap = async (preserveActiveVoucher = false) => {
    setLoading(true);
    try {
      const [bootRes] = await Promise.all([
        apiRequest('/transactions/purchase-vouchers/bootstrap'),
        loadMasters(),
      ]);
      if (bootRes.success) {
        const nextBoot = {
          next_vr_nos: bootRes.next_vr_nos || { STONE: 'STP-1', METAL: 'MTP-1', TOOLS: 'TLP-1' },
          accounts: bootRes.accounts || [],
          staff: bootRes.staff || [],
          items: bootRes.items || [],
          pos: bootRes.pos || [],
          pending_approvals: bootRes.pending_approvals || [],
          vouchers: bootRes.vouchers || [],
        };
        setBootstrap(nextBoot);
        if (!preserveActiveVoucher && !voucher.id) {
          setVoucher((prev) => ({
            ...prev,
            vr_no: nextBoot.next_vr_nos[prev.purchase_mode] || prev.vr_no,
          }));
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load purchase voucher workspace.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
    const handler = () => loadMasters(true);
    window.addEventListener(MASTERS_UPDATED_EVENT, handler);
    return () => window.removeEventListener(MASTERS_UPDATED_EVENT, handler);
  }, []);

  const switchFormMode = (targetMode) => {
    const cleanMode = normalizePurchaseMode(targetMode);
    setActiveView(cleanMode);
    if (!voucher.id || voucher.purchase_mode !== cleanMode) {
      setVoucher(
        makeFreshVoucherState({
          mode: cleanMode,
          nextVrNos: bootstrap.next_vr_nos,
          shopCurrency: activeShop?.currency || 'INR',
          associateName: defaultAssociate,
        })
      );
    }
  };

  const startNewVoucher = (mode = activeView) => {
    const cleanMode = ['STONE', 'METAL', 'TOOLS'].includes(mode) ? mode : voucher.purchase_mode || 'STONE';
    setActiveView(cleanMode);
    setFeedback(null);
    setVoucher(
      makeFreshVoucherState({
        mode: cleanMode,
        nextVrNos: bootstrap.next_vr_nos,
        shopCurrency: activeShop?.currency || 'INR',
        associateName: defaultAssociate,
      })
    );
  };

  const loadVoucherIntoEditor = (savedVoucher) => {
    const cleanMode = normalizePurchaseMode(savedVoucher.purchase_mode);
    setActiveView(cleanMode);
    setFeedback(null);
    setVoucher({
      ...savedVoucher,
      vr_date: toLocalDateTimeInput(savedVoucher.vr_date || savedVoucher.created_at),
      ref_date: savedVoucher.ref_date ? String(savedVoucher.ref_date).slice(0, 10) : '',
      cheque_date: savedVoucher.cheque_date ? String(savedVoucher.cheque_date).slice(0, 10) : '',
      supplier_account_id: savedVoucher.supplier_account_id || '',
      supplier_name: savedVoucher.supplier_name || '',
      vendor_name: savedVoucher.vendor_name || '',
      salesman_name: savedVoucher.salesman_name || '',
      associate_name: savedVoucher.associate_name || defaultAssociate,
      exchange_rate: String(savedVoucher.exchange_rate || '1'),
      paid_amount: savedVoucher.paid_amount ? String(savedVoucher.paid_amount) : '',
      attachments: Array.isArray(savedVoucher.attachments) ? savedVoucher.attachments : [],
      rows:
        Array.isArray(savedVoucher.items) && savedVoucher.items.length > 0
          ? savedVoucher.items
          : [makeDefaultPurchaseRow(cleanMode, savedVoucher.location_vault || 'MAIN_VAULT')],
      accounts_details: Array.isArray(savedVoucher.accounts_details) ? savedVoucher.accounts_details : [],
      bill_wise_details: Array.isArray(savedVoucher.bill_wise_details) ? savedVoucher.bill_wise_details : [],
      idempotency_key: makeClientIdempKey(),
    });
  };

  const calc = useMemo(
    () =>
      computePurchaseVoucherTotals({
        purchase_mode: voucher.purchase_mode,
        rows: voucher.rows,
        accounts_details: voucher.accounts_details,
        bill_wise_details: voucher.bill_wise_details,
        exchange_rate: voucher.exchange_rate,
      }),
    [voucher.purchase_mode, voucher.rows, voucher.accounts_details, voucher.bill_wise_details, voucher.exchange_rate]
  );

  const selectedSupplierAcc = useMemo(
    () => (bootstrap.accounts || []).find((a) => String(a.id) === String(voucher.supplier_account_id || '')),
    [bootstrap.accounts, voucher.supplier_account_id]
  );

  const isEditing = Boolean(voucher.id);
  const canSaveCurrent = isEditing ? canUpdate : canCreate;

  const handleSaveVoucher = async (e) => {
    if (e) e.preventDefault();
    setFeedback(null);
    if (!voucher.supplier_name && !voucher.supplier_account_id) {
      setFeedback({ type: 'error', text: 'Select a Supplier from Account Master or enter Supplier Name.' });
      return;
    }
    if (!voucher.rows || voucher.rows.length === 0) {
      setFeedback({ type: 'error', text: 'Add at least one item row before saving.' });
      return;
    }

    setSaving(true);
    try {
      const endpoint = isEditing
        ? `/transactions/purchase-vouchers/${encodeURIComponent(voucher.id)}`
        : '/transactions/purchase-vouchers';
      const method = isEditing ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: {
          ...voucher,
          items: calc.rows,
          accounts_details: calc.accounts_details,
          bill_wise_details: calc.bill_wise_details,
          exchange_rate: Number(voucher.exchange_rate || 1),
          paid_amount:
            voucher.settlement_mode === 'PARTIAL'
              ? Number(voucher.paid_amount || 0)
              : voucher.settlement_mode === 'FULL'
              ? calc.total_amount
              : 0,
        },
      });
      if (res.success && res.voucher) {
        if (calc.rows.some((r) => r.update_masters)) {
          invalidateMastersCache();
        }
        loadVoucherIntoEditor(res.voucher);
        await loadBootstrap(true);
        onParentRefresh?.();
        setFeedback({ type: 'success', text: res.message || `Saved ${res.voucher.vr_no}.` });
      } else {
        setFeedback({ type: 'error', text: res.message || 'Failed to save purchase voucher.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to save purchase voucher.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVoucher = async (targetVoucher = voucher) => {
    if (!targetVoucher?.id) return;
    if (
      !window.confirm(
        `Delete Purchase Voucher ${targetVoucher.vr_no}? Stock quantities and accounting payables added by this voucher will be reversed.`
      )
    ) {
      return;
    }
    setFeedback(null);
    try {
      const res = await apiRequest(`/transactions/purchase-vouchers/${encodeURIComponent(targetVoucher.id)}`, {
        method: 'DELETE',
      });
      if (!res.success) {
        setFeedback({ type: 'error', text: res.message || 'Could not delete purchase voucher.' });
        return;
      }
      setFeedback({ type: 'success', text: res.message || `Deleted ${targetVoucher.vr_no}.` });
      if (voucher.id === targetVoucher.id) {
        startNewVoucher(activeView === 'REGISTER' ? 'REGISTER' : targetVoucher.purchase_mode);
      }
      await loadBootstrap(true);
      onParentRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not delete purchase voucher.' });
    }
  };

  const handlePullPo = (ord) => {
    const cleanMode = voucher.purchase_mode;
    const ordItems = Array.isArray(ord.items) ? ord.items : [];
    const mappedRows =
      ordItems.length > 0
        ? ordItems.map((it) => {
            if (cleanMode === 'METAL') {
              return makeDefaultPurchaseRow('METAL', ord.location_vault || voucher.location_vault);
            }
            if (cleanMode === 'TOOLS') {
              return makeDefaultPurchaseRow('TOOLS', ord.location_vault || voucher.location_vault);
            }
            return {
              ...makeDefaultPurchaseRow('STONE', ord.location_vault || voucher.location_vault),
              po_item_id: it.id,
              stone_sku: it.sku || '',
              pcs: Number(it.pcs || 1),
              weight_cts: Number(it.stone_wt || 0),
              size: it.size || '',
            };
          })
        : voucher.rows;

    if (cleanMode === 'METAL' && ordItems.length > 0) {
      ordItems.forEach((it, idx) => {
        mappedRows[idx] = {
          ...mappedRows[idx],
          po_item_id: it.id,
          metal: it.metal || 'Gold',
          metal_code: it.sku || '',
          title: it.purity || '22K (916)',
          metal_color: it.color || 'Yellow',
          size_len: it.size || '',
          pcs: Number(it.pcs || 1),
          weight: Number(it.gross_wt || it.net_wt || 0),
          cost_rate: Number(it.metal_rate || 0),
        };
      });
    }

    setVoucher((prev) => ({
      ...prev,
      po_id: ord.id,
      po_no: ord.po_no || `ORD-${ord.order_no}`,
      location_vault: ord.location_vault || prev.location_vault,
      currency: ord.currency || prev.currency,
      exchange_rate: String(ord.exchange_rate || prev.exchange_rate || 1),
      remarks: prev.remarks || `Against Order #${ord.order_no}${ord.po_no ? ` / PO ${ord.po_no}` : ''}`,
      rows: mappedRows,
    }));
  };

  const handleImportApprovals = (pickedLines = []) => {
    if (!pickedLines.length) return;
    const first = pickedLines[0];
    const targetMode =
      first.category === 'Metals & Components'
        ? 'METAL'
        : first.category === 'Tools & Equipment'
        ? 'TOOLS'
        : 'STONE';

    setActiveView(targetMode);
    const mapped = pickedLines.map((ln) => {
      const specs = ln.specs_json && typeof ln.specs_json === 'object' ? ln.specs_json : {};
      if (targetMode === 'METAL') {
        return {
          ...makeDefaultPurchaseRow('METAL', specs.vault_location || 'MAIN_VAULT'),
          inventory_item_id: ln.inventory_item_id || null,
          approval_memo_line_id: ln.id,
          metal_code: ln.sku || '',
          metal: specs.metal_type || 'Gold',
          title: specs.purity || '22K (916)',
          lot_no: specs.lot_code || '',
          weight: Number(ln.pending_qty || 0),
          cost_rate: Number(ln.unit_price || 0),
        };
      }
      if (targetMode === 'TOOLS') {
        return {
          ...makeDefaultPurchaseRow('TOOLS', specs.vault_location || 'MAIN_VAULT'),
          inventory_item_id: ln.inventory_item_id || null,
          approval_memo_line_id: ln.id,
          tools_name: ln.item_name || '',
          lot_no: specs.lot_code || ln.sku || '',
          pcs: Number(ln.pending_qty || 0),
          cost_rate: Number(ln.unit_price || 0),
        };
      }
      return {
        ...makeDefaultPurchaseRow('STONE', specs.vault_location || 'MAIN_VAULT'),
        inventory_item_id: ln.inventory_item_id || null,
        approval_memo_line_id: ln.id,
        line_type: 'Actual',
        lot_no: specs.lot_code || '',
        stone_sku: ln.sku || '',
        stone: specs.stone_type || ln.item_name || 'Diamond',
        shape: specs.shape_cut || '',
        color: specs.color || '',
        quality: specs.clarity || '',
        weight_cts: Number(ln.carat_wt || ln.pending_qty || 0),
        pcs: Number(ln.pending_qty || 1),
        cost_rate: Number(ln.unit_price || 0),
      };
    });

    setVoucher((prev) => ({
      ...prev,
      purchase_mode: targetMode,
      vr_no: prev.id ? prev.vr_no : bootstrap.next_vr_nos[targetMode] || prev.vr_no,
      supplier_name: prev.supplier_name || first.memo_party_name || '',
      party_contact: prev.party_contact || first.memo_party_contact || '',
      party_gstin: prev.party_gstin || first.memo_party_gstin || '',
      approval_memo_id: first.memo_id || null,
      approval_memo_no: first.memo_no || '',
      rows: mapped,
    }));
  };

  const handleUploadAttachments = async (filesList) => {
    const arr = Array.from(filesList || []);
    if (!arr.length) return;
    setUploadingAttach(true);
    try {
      const uploaded = await uploadShopFiles({
        files: arr,
        module: 'invoices',
        entityRef: voucher.vr_no || 'purchase-draft',
      });
      const mapped = (Array.isArray(uploaded) ? uploaded : []).map((u) => ({
        id: u.id,
        name: u.original_name || u.stored_key || 'Attachment',
        stored_key: u.stored_key || '',
        url: u.public_url || u.url || '',
        mime_type: u.mime_type || '',
        size_bytes: u.size_bytes || 0,
      }));
      setVoucher((prev) => ({
        ...prev,
        attachments: [...(prev.attachments || []), ...mapped].slice(0, 12),
      }));
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Attachment upload failed.' });
    } finally {
      setUploadingAttach(false);
    }
  };

  const handleImportCsvFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { rows: importedRows, error } = parsePurchaseImportCsv(text, voucher.purchase_mode);
      if (error) {
        setFeedback({ type: 'error', text: error });
        return;
      }
      setVoucher((prev) => ({
        ...prev,
        rows: importedRows,
      }));
      setFeedback({
        type: 'success',
        text: `Imported ${importedRows.length} ${voucher.purchase_mode} row(s) from CSV.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to parse CSV file.' });
    }
  };

  const pendingApprovalCount = (bootstrap.pending_approvals || []).filter((p) => Number(p.pending_qty || 0) > 0).length;
  const legacyOnlyPurchases = (legacyTransactions || []).filter(
    (t) => String(t.transaction_type || '').toUpperCase() === 'PURCHASE' && !t.purchase_voucher_id
  );
  const filteredSavedVouchers = (bootstrap.vouchers || []).filter((v) =>
    registerFilterMode === 'ALL' ? true : String(v.purchase_mode).toUpperCase() === registerFilterMode
  );

  const isFormView = activeView === 'STONE' || activeView === 'METAL' || activeView === 'TOOLS';

  return (
    <div className="space-y-4">
      {/* Top Mode & Action Switcher */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              Purchase Vouchers &amp; Inward Procurement
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Dedicated Stone, Metal &amp; Tools purchase vouchers with Account Master, PO &amp; Approval integration
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-neutral-100 p-1 rounded-xl">
            {canStoneMode && (
              <button
                type="button"
                onClick={() => switchFormMode('STONE')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  activeView === 'STONE' ? 'bg-amber-700 text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <Gem className="w-3.5 h-3.5" />
                <span>Diamond / Stone</span>
              </button>
            )}
            {canMetalMode && (
              <button
                type="button"
                onClick={() => switchFormMode('METAL')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  activeView === 'METAL' ? 'bg-amber-700 text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Metal Purchase</span>
              </button>
            )}
            {canToolsMode && (
              <button
                type="button"
                onClick={() => switchFormMode('TOOLS')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  activeView === 'TOOLS' ? 'bg-amber-700 text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <Hammer className="w-3.5 h-3.5" />
                <span>Tools Purchase</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveView('REGISTER')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                activeView === 'REGISTER' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Purchase Register ({(bootstrap.vouchers || []).length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('APPROVAL_MEMO')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                activeView === 'APPROVAL_MEMO' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Approval Memo</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadBootstrap(true)}
            className="p-2 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onOpenShowApprovalModal && (
            <button
              type="button"
              onClick={onOpenShowApprovalModal}
              className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Show Approval</span>
              {pendingApprovalCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-700 text-white text-[10px] font-bold">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          )}
          {canCreate && isFormView && (
            <button
              type="button"
              onClick={() => startNewVoucher(activeView)}
              className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Voucher</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeView === 'APPROVAL_MEMO' ? (
        <ApprovalMemoRegister
          directionFilter="INWARD"
          canCreateOutward={false}
          canCreateInward={canCreate}
          canConvertSale={false}
          canConvertPurchase={canCreate}
          canReturn={canUpdate}
          canRevealClientNames={Boolean(canRevealClientNames)}
          onOpenNewMemo={onOpenNewInwardMemo}
          onOpenShowApproval={onOpenShowApprovalModal}
          onRefreshParent={() => {
            loadBootstrap(true);
            onParentRefresh?.();
          }}
          refreshKey={memoRefreshKey}
        />
      ) : activeView === 'REGISTER' ? (
        <div className="space-y-4">
          <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 bg-neutral-50/70">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-neutral-900">Saved Purchase Vouchers</h3>
                <div className="flex items-center gap-1 bg-neutral-100 p-0.5 rounded-lg text-[11px]">
                  {['ALL', 'STONE', 'METAL', 'TOOLS'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setRegisterFilterMode(m)}
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        registerFilterMode === m ? 'bg-white text-neutral-900 font-semibold shadow-2xs' : 'text-neutral-600'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              {allowDataExport && (
                <button
                  type="button"
                  onClick={() => {
                    const rows = filteredSavedVouchers.flatMap((v) =>
                      (v.items || []).map((it) => ({ ...it, _v: v }))
                    );
                    const lines = filteredSavedVouchers.map((v) => ({
                      vr_no: v.vr_no,
                      vr_date: v.vr_date ? String(v.vr_date).slice(0, 10) : '',
                      purchase_mode: v.purchase_mode,
                      supplier_name: v.supplier_name,
                      po_no: v.po_no || '',
                      total_pcs: v.total_pcs,
                      total_weight: v.total_weight,
                      total_amount: hideValuation ? '' : v.total_amount,
                    }));
                    const csv =
                      '\uFEFF' +
                      ['Vr No,Date,Mode,Supplier,PO No,Total Pcs,Total Wt,Total Amount']
                        .concat(
                          lines.map((l) =>
                            [l.vr_no, l.vr_date, l.purchase_mode, l.supplier_name, l.po_no, l.total_pcs, l.total_weight, l.total_amount].join(',')
                          )
                        )
                        .join('\r\n');
                    downloadCsvFile(`purchase-register-${new Date().toISOString().slice(0, 10)}.csv`, csv);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Register CSV</span>
                </button>
              )}
            </div>

            {filteredSavedVouchers.length === 0 ? (
              <div className="p-10 text-center text-xs text-neutral-400">
                No structured purchase vouchers recorded yet. Use Diamond/Stone, Metal, or Tools Purchase tabs above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                      <th className="py-3 px-4">Vr No</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Supplier</th>
                      <th className="py-3 px-4">Ref / PO / Appr</th>
                      <th className="py-3 px-4 text-right">Lines / Wt</th>
                      {!hideValuation && <th className="py-3 px-4 text-right">Net Total</th>}
                      <th className="py-3 px-4">Audit</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredSavedVouchers.map((v) => (
                      <tr key={v.id} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-neutral-900">{v.vr_no}</td>
                        <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                          {v.vr_date ? new Date(v.vr_date).toLocaleDateString('en-IN') : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold">
                            {v.purchase_mode}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-neutral-900">{v.supplier_name}</div>
                          {v.vendor_name && <div className="text-[11px] text-neutral-500">Broker: {v.vendor_name}</div>}
                        </td>
                        <td className="py-3 px-4 text-[11px] font-mono text-neutral-600">
                          {[v.ref_no, v.po_no && `PO:${v.po_no}`, v.approval_memo_no && `APR:${v.approval_memo_no}`]
                            .filter(Boolean)
                            .join(' • ') || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono">
                          {(v.items || []).length} ln • {Number(v.total_weight || 0).toFixed(3)}
                        </td>
                        {!hideValuation && (
                          <td className="py-3 px-4 text-right font-mono font-semibold text-neutral-900">
                            {v.currency !== 'INR' ? `${v.currency} ` : currencySym}
                            {Number(v.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <AuditBadge variant="table" record={v} />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canPrintPurchase && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    printPurchaseVoucher({ shop: activeShop || {}, voucher: v, currencySymbol: currencySym })
                                  }
                                  title="Print Voucher"
                                  className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    printPurchaseTags({ shop: activeShop || {}, voucher: v, currencySymbol: currencySym })
                                  }
                                  title="Print Lot Tags"
                                  className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-50 cursor-pointer"
                                >
                                  <Tag className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canUpdate && (
                              <button
                                type="button"
                                onClick={() => loadVoucherIntoEditor(v)}
                                title="Edit Voucher"
                                className="p-1.5 rounded-lg text-neutral-600 hover:text-amber-800 hover:bg-amber-50 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVoucher(v)}
                                title="Delete Voucher"
                                className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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

          {legacyOnlyPurchases.length > 0 && (
            <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-100 bg-neutral-50/70">
                <h3 className="text-xs font-semibold text-neutral-900">
                  Direct Stock Purchase Entries ({legacyOnlyPurchases.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Invoice</th>
                      <th className="py-2.5 px-4">Item</th>
                      <th className="py-2.5 px-4">Supplier</th>
                      <th className="py-2.5 px-4 text-right">Qty</th>
                      {!hideValuation && <th className="py-2.5 px-4 text-right">Total</th>}
                      <th className="py-2.5 px-4">Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {legacyOnlyPurchases.map((t) => (
                      <tr key={t.id} className="hover:bg-neutral-50/70">
                        <td className="py-2.5 px-4 text-neutral-500">
                          {t.transaction_date ? new Date(t.transaction_date).toLocaleDateString('en-IN') : '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono">{t.invoice_no || t.id}</td>
                        <td className="py-2.5 px-4">{t.item_name}</td>
                        <td className="py-2.5 px-4">{t.party_name || '—'}</td>
                        <td className="py-2.5 px-4 text-right font-mono">{t.quantity}</td>
                        {!hideValuation && (
                          <td className="py-2.5 px-4 text-right font-mono font-semibold">
                            {currencySym}{Number(t.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                        )}
                        <td className="py-2.5 px-4">
                          <AuditBadge variant="table" record={t} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSaveVoucher} className="space-y-4">
          {/* SHARED VOUCHER HEADER */}
          <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-100">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  {PURCHASE_MODES.find((m) => m.key === voucher.purchase_mode)?.label}
                </span>
                {isEditing && (
                  <span className="px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 font-mono font-semibold">
                    Editing: {voucher.vr_no}
                  </span>
                )}
                {voucher.po_no && (
                  <span className="px-2 py-0.5 rounded-lg bg-neutral-100 font-mono text-neutral-700">
                    PO: {voucher.po_no}
                  </span>
                )}
                {voucher.approval_memo_no && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-50 font-mono text-amber-800">
                    Approval: {voucher.approval_memo_no}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPoModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-700" />
                  <span>Show PO ({(bootstrap.pos || []).length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setApprovalPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>Show Approval ({pendingApprovalCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAttachmentsOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                >
                  <Paperclip className="w-3.5 h-3.5 text-amber-700" />
                  <span>Attachments ({(voucher.attachments || []).length})</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Vr No *</label>
                <input
                  type="text"
                  required
                  value={voucher.vr_no}
                  onChange={(e) => setVoucher((p) => ({ ...p, vr_no: e.target.value.toUpperCase() }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono uppercase bg-neutral-50"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Date / Time *</label>
                <input
                  type="datetime-local"
                  required
                  value={voucher.vr_date}
                  onChange={(e) => setVoucher((p) => ({ ...p, vr_date: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-neutral-700 mb-1">Supplier (Account Master) *</label>
                <select
                  value={voucher.supplier_account_id}
                  onChange={(e) => {
                    const id = e.target.value;
                    const acc = (bootstrap.accounts || []).find((a) => String(a.id) === String(id));
                    setVoucher((p) => ({
                      ...p,
                      supplier_account_id: id,
                      supplier_name: acc ? acc.account_name : p.supplier_name,
                      party_contact: acc?.mobile || '',
                      party_gstin: acc?.gstin || '',
                      currency: acc?.currency || p.currency,
                    }));
                  }}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                >
                  <option value="">-- Select Account Master Supplier --</option>
                  {(bootstrap.accounts || []).map((a) => (
                    <option key={a.id} value={a.id}>
                      [{a.account_code}] {a.account_name} ({a.account_type})
                    </option>
                  ))}
                </select>
                {!voucher.supplier_account_id && (
                  <input
                    type="text"
                    placeholder="Or enter supplier party name..."
                    value={voucher.supplier_name}
                    onChange={(e) => setVoucher((p) => ({ ...p, supplier_name: e.target.value }))}
                    className="mt-1.5 w-full px-3 py-1.5 border border-neutral-200 rounded-lg text-[11px]"
                  />
                )}
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Vendor / Broker</label>
                <input
                  type="text"
                  value={voucher.vendor_name}
                  onChange={(e) => setVoucher((p) => ({ ...p, vendor_name: e.target.value }))}
                  placeholder="Sub-vendor or broker"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Location / Vault</label>
                <MasterSelect
                  moduleKey="inventory"
                  masterType="vault_location"
                  value={voucher.location_vault}
                  onChange={(val) => setVoucher((p) => ({ ...p, location_vault: val || 'MAIN_VAULT' }))}
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Salesman</label>
                <input
                  type="text"
                  list="purchase-staff-list"
                  value={voucher.salesman_name}
                  onChange={(e) => setVoucher((p) => ({ ...p, salesman_name: e.target.value }))}
                  placeholder="Salesman..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Associate</label>
                <input
                  type="text"
                  list="purchase-staff-list"
                  value={voucher.associate_name}
                  onChange={(e) => setVoucher((p) => ({ ...p, associate_name: e.target.value }))}
                  placeholder="Associate..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Ref. No</label>
                <input
                  type="text"
                  value={voucher.ref_no}
                  onChange={(e) => setVoucher((p) => ({ ...p, ref_no: e.target.value }))}
                  placeholder="Supplier bill #"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Ref. Date</label>
                <input
                  type="date"
                  value={voucher.ref_date}
                  onChange={(e) => setVoucher((p) => ({ ...p, ref_date: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Currency</label>
                <MasterSelect
                  moduleKey="accounting"
                  masterType="currency"
                  value={voucher.currency}
                  onChange={(code, opt) =>
                    setVoucher((p) => ({
                      ...p,
                      currency: code || 'INR',
                      exchange_rate: opt?.meta?.exchange_rate ? String(opt.meta.exchange_rate) : p.exchange_rate,
                    }))
                  }
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Exchange Rate</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={voucher.exchange_rate}
                  onChange={(e) => setVoucher((p) => ({ ...p, exchange_rate: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Supply Tax Type</label>
                <select
                  value={voucher.supply_type}
                  onChange={(e) => setVoucher((p) => ({ ...p, supply_type: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                >
                  <option value="INTRA">Intra-State (CGST + SGST)</option>
                  <option value="INTER">Inter-State (IGST)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Settlement Status</label>
                <select
                  value={voucher.settlement_mode}
                  onChange={(e) => setVoucher((p) => ({ ...p, settlement_mode: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                >
                  <option value="UNPAID">Unpaid / On Credit (Bill-Wise)</option>
                  <option value="PARTIAL">Partial Payment</option>
                  <option value="FULL">Paid in Full</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Pay Mode</label>
                <MasterSelect
                  moduleKey="accounting"
                  masterType="payment_mode"
                  value={voucher.pay_mode}
                  onChange={(v) => setVoucher((p) => ({ ...p, pay_mode: v }))}
                />
              </div>
              {voucher.settlement_mode === 'PARTIAL' ? (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Paid Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={calc.total_amount}
                    value={voucher.paid_amount}
                    onChange={(e) => setVoucher((p) => ({ ...p, paid_amount: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Cheque / Ref No</label>
                  <input
                    type="text"
                    value={voucher.cheque_no}
                    onChange={(e) => setVoucher((p) => ({ ...p, cheque_no: e.target.value }))}
                    placeholder="Cheque / UTR #"
                    className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block font-medium text-neutral-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={voucher.remarks}
                  onChange={(e) => setVoucher((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Voucher notes, certification or terms..."
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
            </div>

            {attachmentsOpen && (
              <div className="pt-3 mt-2 border-t border-neutral-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-800">
                    Voucher Attachments (Upload or Pick from Files — No external URLs)
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-amber-700" />
                      <span>{uploadingAttach ? 'Uploading...' : 'Upload Files'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,.pdf,.csv"
                        disabled={uploadingAttach}
                        className="hidden"
                        onChange={(e) => {
                          handleUploadAttachments(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setFilePickerOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                      <span>Pick from Files</span>
                    </button>
                  </div>
                </div>

                {(voucher.attachments || []).length === 0 ? (
                  <p className="text-[11px] text-neutral-400">No supplier invoices or certificates attached yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {voucher.attachments.map((att, idx) => (
                      <div
                        key={att.id || idx}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-[11px]"
                      >
                        {att.mime_type?.startsWith('image/') && att.url && (
                          <img src={resolveMediaUrl(att.url)} alt={att.name} className="w-6 h-6 rounded object-cover" />
                        )}
                        <a
                          href={resolveMediaUrl(att.url || att.stored_key)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-neutral-800 hover:underline max-w-[160px] truncate"
                        >
                          {att.name}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setVoucher((p) => ({
                              ...p,
                              attachments: p.attachments.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-neutral-400 hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <datalist id="purchase-staff-list">
              {(bootstrap.staff || []).map((st) => (
                <option key={st.id} value={st.full_name || st.user_id}>
                  {st.designation || st.role}
                </option>
              ))}
            </datalist>
          </div>

          {/* MODE-SPECIFIC LINE ITEM GRID */}
          {voucher.purchase_mode === 'METAL' ? (
            <MetalPurchaseGrid
              rows={voucher.rows}
              onChangeRows={(nextRows) => setVoucher((p) => ({ ...p, rows: nextRows }))}
              mastersMap={mastersMap}
              inventoryItems={bootstrap.items}
              currency={currencySym}
              hideCosting={hideCosting}
              canEdit={canSaveCurrent}
              defaultVault={voucher.location_vault}
            />
          ) : voucher.purchase_mode === 'TOOLS' ? (
            <ToolsPurchaseGrid
              rows={voucher.rows}
              onChangeRows={(nextRows) => setVoucher((p) => ({ ...p, rows: nextRows }))}
              mastersMap={mastersMap}
              inventoryItems={bootstrap.items}
              currency={currencySym}
              hideCosting={hideCosting}
              canEdit={canSaveCurrent}
              defaultVault={voucher.location_vault}
            />
          ) : (
            <StonePurchaseGrid
              rows={voucher.rows}
              onChangeRows={(nextRows) => setVoucher((p) => ({ ...p, rows: nextRows }))}
              mastersMap={mastersMap}
              inventoryItems={bootstrap.items}
              currency={currencySym}
              hideCosting={hideCosting}
              canEdit={canSaveCurrent}
              defaultVault={voucher.location_vault}
            />
          )}

          {/* BOTTOM ACCOUNTS & BILL-WISE LEDGERS */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <PurchaseAccountsPanel
              accountsDetails={voucher.accounts_details}
              onChangeAccounts={(nextAcc) => setVoucher((p) => ({ ...p, accounts_details: nextAcc }))}
              accountsMaster={bootstrap.accounts}
              mastersMap={mastersMap}
              subtotal={calc.subtotal}
              supplyType={voucher.supply_type}
              defaultGstPct={PURCHASE_MODES.find((m) => m.key === voucher.purchase_mode)?.defaultGst ?? 3}
              currency={currencySym}
              canEdit={canSaveCurrent}
            />

            <PurchaseBillWisePanel
              billWiseDetails={voucher.bill_wise_details}
              onChangeBills={(nextBills) => setVoucher((p) => ({ ...p, bill_wise_details: nextBills }))}
              vrNo={voucher.vr_no}
              vrDate={voucher.vr_date}
              netTotal={calc.total_amount}
              currency={voucher.currency}
              defaultCreditDays={selectedSupplierAcc?.credit_days || 0}
              canEdit={canSaveCurrent}
            />
          </div>

          {/* BOTTOM SUMMARY, EXCEL IMPORT/EXPORT, PRINT & SAVE BAR */}
          <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              {!hideValuation && (
                <>
                  <div>
                    <span className="text-[10px] uppercase text-neutral-500 block">Items Taxable</span>
                    <span className="font-mono font-semibold text-neutral-900 text-sm">
                      {voucher.currency !== 'INR' ? `${voucher.currency} ` : currencySym}
                      {calc.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-neutral-500 block">Accounts / Tax Delta</span>
                    <span className="font-mono font-semibold text-neutral-800 text-sm">
                      {calc.accounts_delta >= 0 ? '+' : ''}
                      {calc.accounts_delta.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-amber-700 font-semibold block">Net Purchase Total</span>
                    <span className="font-mono font-bold text-amber-900 text-base">
                      {voucher.currency !== 'INR' ? `${voucher.currency} ` : currencySym}
                      {calc.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  {Number(voucher.exchange_rate || 1) !== 1 && (
                    <div>
                      <span className="text-[10px] uppercase text-neutral-500 block">Base ({activeShop?.currency || 'INR'})</span>
                      <span className="font-mono font-semibold text-neutral-800 text-sm">
                        {currencySym}{calc.base_total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canSaveCurrent && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvFile(
                        `template-${voucher.purchase_mode.toLowerCase()}.csv`,
                        buildPurchaseTemplateCsv(voucher.purchase_mode)
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                    title="Download Excel/CSV Import Template"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Template</span>
                  </button>
                  <label className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-amber-700" />
                    <span>Excel Import</span>
                    <input type="file" accept=".csv,text/csv" onChange={handleImportCsvFile} className="hidden" />
                  </label>
                </>
              )}

              {allowDataExport && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvFile(
                      `${voucher.vr_no || 'purchase'}-${voucher.purchase_mode.toLowerCase()}.csv`,
                      buildPurchaseModeCsv({ mode: voucher.purchase_mode, voucher, rows: calc.rows })
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Excel Export</span>
                </button>
              )}

              {canPrintPurchase && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      printPurchaseVoucher({
                        shop: activeShop || {},
                        voucher: {
                          ...voucher,
                          items: calc.rows,
                          accounts_details: calc.accounts_details,
                          bill_wise_details: calc.bill_wise_details,
                          subtotal: calc.subtotal,
                          total_amount: calc.total_amount,
                        },
                        currencySymbol: currencySym,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-700" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      printPurchaseTags({
                        shop: activeShop || {},
                        voucher: { ...voucher, items: calc.rows },
                        currencySymbol: currencySym,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5 text-amber-700" />
                    <span>Print Tag</span>
                  </button>
                </>
              )}

              {isEditing && canDelete && (
                <button
                  type="button"
                  onClick={() => handleDeleteVoucher(voucher)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-medium cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}

              {canSaveCurrent && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Posting...' : isEditing ? 'Update Purchase Voucher' : 'Save Purchase Voucher'}</span>
                </button>
              )}
            </div>

            {isEditing && (
              <div className="w-full pt-2 border-t border-neutral-100">
                <AuditBadge variant="footer" record={voucher} />
              </div>
            )}
          </div>
        </form>
      )}

      <PurchasePoPickerModal
        isOpen={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        pos={bootstrap.pos}
        onSelectPo={handlePullPo}
      />

      <PurchaseApprovalPickerModal
        isOpen={approvalPickerOpen}
        onClose={() => setApprovalPickerOpen(false)}
        pendingApprovals={bootstrap.pending_approvals}
        onImportLines={handleImportApprovals}
        onOpenLegacyConverter={onOpenShowApprovalModal}
      />

      <FilePickerModal
        isOpen={filePickerOpen}
        onClose={() => setFilePickerOpen(false)}
        module="invoices"
        entityRef={voucher.vr_no || 'purchase-draft'}
        allowNonImage
        title="Pick Invoice or Certificate from Files"
        onSelect={(url, fileRec) => {
          setVoucher((p) => ({
            ...p,
            attachments: [
              ...(p.attachments || []),
              {
                id: fileRec?.id || `pick-${Date.now()}`,
                name: fileRec?.original_name || 'Picked File',
                stored_key: fileRec?.stored_key || '',
                url: url || fileRec?.public_url || '',
                mime_type: fileRec?.mime_type || '',
                size_bytes: fileRec?.size_bytes || 0,
              },
            ].slice(0, 12),
          }));
          setFilePickerOpen(false);
        }}
      />
    </div>
  );
};
