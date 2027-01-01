import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Printer,
  Tags,
  Save,
  X,
  Search,
  ShoppingCart,
  FileDown,
  Gem,
  Barcode,
  Upload,
  FolderOpen,
  Calendar,
  Sparkles,
  Boxes,
  Wallet,
  Paperclip,
  Hammer,
  Ruler,
  Wrench,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { uploadShopFiles } from '../utils/filesService.js';
import { resolveMediaUrl } from '../utils/imageUrl.js';
import { FilePickerModal } from './FilePickerModal.jsx';
import { SkuBomModal } from './SkuBomModal.jsx';
import { ScaleReadButton } from './ScaleReadButton.jsx';
import { WORKSPACE_ALERTS_REFRESH_EVENT } from './NotificationBellMenu.jsx';
import { MasterSelect } from './MasterSelect.jsx';
import {
  computeComponentLineAmt,
  computeOrderLabourLineAmt,
  computeOrderLineCalculations,
  computeOrderTotals,
  round2,
  round3,
} from '../utils/orderCalculations.js';
import { COMPONENT_RATE_IN_OPTIONS, LABOUR_BASIS_OPTIONS } from '../utils/skuBomUtils.js';
import { printJewelleryOrder, printOrderTagList } from '../utils/printDocument.js';
import { AuditBadge } from './AuditBadge.jsx';

const createEmptyLineItem = (defaultDelDate = '') =>
  computeOrderLineCalculations({
    local_key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sku: '',
    design_no: '',
    item_name: '',
    metal: 'Gold',
    fineness: '22K (916)',
    color: 'Yellow',
    size: '',
    loss_pct: 0,
    gross_wt: '',
    net_wt: '',
    comp_wt: 0,
    stone_wt: 0,
    pcs: 1,
    metal_rate: '',
    metal_amt: 0,
    comp_amt: 0,
    stone_amt: 0,
    setting_amt: 0,
    labour_amt: 0,
    del_date: defaultDelDate || '',
    order_remarks: '',
    stone_bom: [],
    component_bom: [],
    advance_details: {
      cash_amount: '',
      payment_mode: 'UPI',
      receipt_ref: '',
      metal_wt: '',
      metal_purity: '24K (999)',
      received_date: '',
      notes: '',
    },
    attachments: [],
    mould_details: {
      mould_no: '',
      wax_wt: '',
      rubber_mould_ref: '',
      cavity_qty: '1',
      mould_status: 'Ready',
      notes: '',
    },
    plating_size_details: {
      plating: 'None',
      micron: '',
      ring_size: '',
      chain_length: '',
      hallmark_stamp: 'BIS HUID',
      notes: '',
    },
    labour_details: {
      rate_type: 'PER_GRAM',
      rate: '',
      extra_charges: '',
      karigar_hint: '',
      notes: '',
    },
  });

const buildOrderHeaderDefaults = ({
  nextOrderNo = '1',
  preselectedClient = null,
  sourceModule = 'production',
  shopCurrency = 'INR',
  userFullName = '',
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const delDateObj = new Date(Date.now() + 14 * 86400000);
  const defaultDelStr = delDateObj.toISOString().slice(0, 10);

  return {
    id: null,
    order_no: String(nextOrderNo || '1'),
    order_date: todayStr,
    del_date: defaultDelStr,
    order_type: preselectedClient ? 'Client Order' : 'Client Order',
    client_id: preselectedClient?.id ? String(preselectedClient.id) : '',
    client_code: preselectedClient?.client_code || '',
    client_name: preselectedClient?.client_name || preselectedClient?.full_name || '',
    location_vault: 'MAIN_VAULT',
    currency: shopCurrency || 'INR',
    exchange_rate: '1.0000',
    price_type: 'Retail',
    associate_name: userFullName || '',
    ref_no: '',
    po_no: '',
    ship_to: '',
    shipping_method: 'Hand Delivery',
    barcode_scan: '',
    remarks: '',
    terms: '',
    source_module: sourceModule,
    status: 'PENDING',
  };
};

const DETAIL_TABS = [
  { id: 'stone', label: 'Stone', icon: Sparkles },
  { id: 'component', label: 'Component', icon: Boxes },
  { id: 'advance', label: 'Advance', icon: Wallet },
  { id: 'attachments', label: 'Attachments', icon: Paperclip },
  { id: 'mould', label: 'Mould', icon: Hammer },
  { id: 'plating', label: 'Plating / Size', icon: Ruler },
  { id: 'labour', label: 'Labour', icon: Wrench },
];

export const JewelleryOrderForm = ({
  initialOrder = null,
  preselectedClient = null,
  preselectedSku = '',
  sourceModule = 'production',
  bootstrapData = null,
  activeShop = null,
  currentUser = null,
  canRevealNames = false,
  canCreate = true,
  canUpdate = true,
  canDelete = false,
  onSaved,
  onDeleted,
  onCancel,
  onReloadBootstrap,
}) => {
  const currencySym = activeShop?.currency_symbol || '₹';
  const clients = bootstrapData?.clients || [];
  const boms = bootstrapData?.boms || [];
  const inventoryItems = bootstrapData?.inventory_items || [];
  const existingOrders = bootstrapData?.orders || [];
  const nextOrderNo = bootstrapData?.next_order_no || '1';

  const [header, setHeader] = useState(() =>
    buildOrderHeaderDefaults({
      nextOrderNo,
      preselectedClient,
      sourceModule,
      shopCurrency: activeShop?.currency || 'INR',
      userFullName: currentUser?.full_name || '',
    })
  );
  const [items, setItems] = useState(() => [createEmptyLineItem()]);
  const [selectedRowIdx, setSelectedRowIdx] = useState(0);
  const [detailTab, setDetailTab] = useState('stone');

  const [clientSearch, setClientSearch] = useState('');
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);

  // Pickers & Modals
  const [pickSkuOpen, setPickSkuOpen] = useState(false);
  const [skuSearch, setSkuSearch] = useState('');
  const [pickCartOpen, setPickCartOpen] = useState(false);
  const [loadOrdOpen, setLoadOrdOpen] = useState(false);
  const [ordSearch, setOrdSearch] = useState('');
  const [skuBomModalOpen, setSkuBomModalOpen] = useState(false);
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Hydrate when initialOrder or preselectedClient changes
  useEffect(() => {
    setErrorMsg('');
    setStatusMsg('');
    if (initialOrder) {
      setHeader({
        id: initialOrder.id,
        order_no: String(initialOrder.order_no || ''),
        order_date: initialOrder.order_date ? String(initialOrder.order_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
        del_date: initialOrder.del_date ? String(initialOrder.del_date).slice(0, 10) : '',
        order_type: initialOrder.order_type || 'Client Order',
        client_id: initialOrder.client_id ? String(initialOrder.client_id) : '',
        client_code: initialOrder.client_code || '',
        client_name: initialOrder.client_name || '',
        location_vault: initialOrder.location_vault || 'MAIN_VAULT',
        currency: initialOrder.currency || activeShop?.currency || 'INR',
        exchange_rate: initialOrder.exchange_rate !== undefined ? String(initialOrder.exchange_rate) : '1.0000',
        price_type: initialOrder.price_type || 'Retail',
        associate_name: initialOrder.associate_name || '',
        ref_no: initialOrder.ref_no || '',
        po_no: initialOrder.po_no || '',
        ship_to: initialOrder.ship_to || '',
        shipping_method: initialOrder.shipping_method || 'Hand Delivery',
        barcode_scan: initialOrder.barcode_scan || '',
        remarks: initialOrder.remarks || '',
        terms: initialOrder.terms || '',
        source_module: initialOrder.source_module || sourceModule,
        status: initialOrder.status || 'PENDING',
      });
      const hydratedRows = (Array.isArray(initialOrder.items) ? initialOrder.items : []).map((it) =>
        computeOrderLineCalculations({
          ...createEmptyLineItem(initialOrder.del_date ? String(initialOrder.del_date).slice(0, 10) : ''),
          ...it,
          local_key: it.id || `row-${Math.random().toString(36).slice(2, 8)}`,
          del_date: it.del_date ? String(it.del_date).slice(0, 10) : initialOrder.del_date ? String(initialOrder.del_date).slice(0, 10) : '',
          stone_bom: Array.isArray(it.stone_bom) ? it.stone_bom : [],
          component_bom: Array.isArray(it.component_bom) ? it.component_bom : [],
          attachments: Array.isArray(it.attachments) ? it.attachments : [],
          advance_details: it.advance_details && typeof it.advance_details === 'object' ? { ...createEmptyLineItem().advance_details, ...it.advance_details } : createEmptyLineItem().advance_details,
          mould_details: it.mould_details && typeof it.mould_details === 'object' ? { ...createEmptyLineItem().mould_details, ...it.mould_details } : createEmptyLineItem().mould_details,
          plating_size_details: it.plating_size_details && typeof it.plating_size_details === 'object' ? { ...createEmptyLineItem().plating_size_details, ...it.plating_size_details } : createEmptyLineItem().plating_size_details,
          labour_details: it.labour_details && typeof it.labour_details === 'object' ? { ...createEmptyLineItem().labour_details, ...it.labour_details } : createEmptyLineItem().labour_details,
        })
      );
      setItems(hydratedRows.length > 0 ? hydratedRows : [createEmptyLineItem()]);
      setSelectedRowIdx(0);
    } else {
      const defaults = buildOrderHeaderDefaults({
        nextOrderNo,
        preselectedClient,
        sourceModule,
        shopCurrency: activeShop?.currency || 'INR',
        userFullName: currentUser?.full_name || '',
      });
      setHeader(defaults);
      setItems([createEmptyLineItem(defaults.del_date)]);
      setSelectedRowIdx(0);
    }
  }, [initialOrder, preselectedClient, nextOrderNo]);

  const orderTotals = useMemo(() => computeOrderTotals(items, header.del_date), [items, header.del_date]);
  const computedRows = orderTotals.items;
  const activeRow = computedRows[selectedRowIdx] || computedRows[0] || createEmptyLineItem();

  const isEditing = Boolean(header.id);
  const canPersist = isEditing ? canUpdate : canCreate;

  const formatClientOptionLabel = (c) => {
    if (!c) return '';
    const code = c.client_code || `CL-${1000 + Number(c.id)}`;
    if (canRevealNames && (c.full_name || c.client_name)) {
      return `${code} — ${c.full_name || c.client_name}`;
    }
    return code;
  };

  const selectedClientObj = useMemo(
    () => clients.find((c) => String(c.id) === String(header.client_id)),
    [clients, header.client_id]
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      const code = String(c.client_code || '').toLowerCase();
      const city = String(c.city || '').toLowerCase();
      const pref = String(c.preference || '').toLowerCase();
      if (code.includes(q) || city.includes(q) || pref.includes(q)) return true;
      if (canRevealNames && String(c.full_name || c.client_name || '').toLowerCase().includes(q)) return true;
      return false;
    });
  }, [clients, clientSearch, canRevealNames]);

  // Combined searchable SKU catalog (SKU BOMs prioritized + Jewellery/Stones inventory fallbacks)
  const combinedSkuCatalog = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const b of boms) {
      const key = String(b.sku || '').toUpperCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({
        source: 'BOM',
        sku: b.sku,
        design_no: b.design_no || '',
        item_name: b.item_name || b.sku,
        metal: b.metal || 'Gold',
        fineness: b.fineness || '22K (916)',
        color: b.color || 'Yellow',
        size: b.size || '',
        loss_pct: Number(b.wastage_pct || 0),
        gross_wt: Number(b.gross_wt || 0),
        net_wt: Number(b.net_wt || 0),
        metal_rate: Number(b.metal_rate_per_g || 0),
        labour_rate: Number(b.labour_rate || 0),
        labour_bom: Array.isArray(b.labour_bom) ? b.labour_bom : [],
        stone_bom: Array.isArray(b.stone_bom) ? b.stone_bom : [],
        component_bom: Array.isArray(b.component_bom) ? b.component_bom : [],
        images: Array.isArray(b.images) ? b.images : [],
      });
    }
    for (const it of inventoryItems) {
      const key = String(it.sku || '').toUpperCase().trim();
      if (!key || seen.has(key)) continue;
      if (['Tools & Equipment'].includes(it.category)) continue;
      seen.add(key);
      list.push({
        source: 'INVENTORY',
        sku: it.sku,
        design_no: '',
        barcode_value: it.barcode_value || '',
        rfid_tag_id: it.rfid_tag_id || '',
        item_name: it.name || it.sku,
        metal: it.metal_type || 'Gold',
        fineness: it.purity || '22K (916)',
        color: 'Yellow',
        size: '',
        loss_pct: 0,
        gross_wt: Number(it.gross_weight || 0),
        net_wt: Number(it.net_weight || 0),
        metal_rate: 0,
        labour_rate: 0,
        stone_bom: [],
        component_bom: [],
        images: Array.isArray(it.images) ? it.images : it.image_url ? [it.image_url] : [],
      });
    }
    return list;
  }, [boms, inventoryItems]);

  const [preseededSkuDone, setPreseededSkuDone] = useState(false);

  const filteredSkuCatalog = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return combinedSkuCatalog;
    return combinedSkuCatalog.filter((entry) =>
      `${entry.sku} ${entry.design_no || ''} ${entry.item_name} ${entry.metal} ${entry.barcode_value || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [combinedSkuCatalog, skuSearch]);

  const buildRowFromCatalogEntry = (entry, existingRow = null) => {
    const base = existingRow || createEmptyLineItem(header.del_date);
    const stoneRows = (Array.isArray(entry.stone_bom) ? entry.stone_bom : []).map((st) => ({
      stone_sku: st.stone_sku || '',
      stone_type: st.stone_type || st.stone_sku || 'Diamond',
      shape: st.shape || 'Round Brilliant',
      quality: st.quality || '',
      color: st.color || '',
      size: st.size || '',
      pcs: Number(st.pcs || 1),
      wt_per_pcs: Number(st.wt_per_pcs || 0),
      total_ct: Number(st.total_ct || Number(st.pcs || 1) * Number(st.wt_per_pcs || 0)),
      rate_per_ct: Number(st.rate_per_ct || st.stone_rate || 0),
      setting_type: st.setting_type || 'Prong',
      setting_rate: Number(st.setting_rate || 0),
      remarks: st.remarks || '',
    }));
    const compRows = (Array.isArray(entry.component_bom) ? entry.component_bom : []).map((cp) => {
      const qty = Number(cp.qty ?? cp.pcs ?? 1);
      const unitOrRowWt = Number(cp.wt !== undefined ? cp.wt : Number(cp.weight || 0) * qty);
      return {
        comp_sku: cp.comp_sku || '',
        name: cp.name || cp.comp_sku || 'Component',
        form: cp.form || '',
        metal: cp.metal || entry.metal || 'Gold',
        qty,
        wt: round3(unitOrRowWt),
        loss_pct: Number(cp.loss_pct || 0),
        apply_loss_to_amt: Boolean(cp.apply_loss_to_amt ?? cp.loss_on_amt),
        rate_in: cp.rate_in || (Number(cp.weight ?? cp.wt ?? 0) > 0 || cp.metal ? 'WEIGHT_G' : 'PER_PC'),
        rate: Number(cp.rate || 0),
        remarks: cp.remarks || '',
      };
    });
    const firstMould = Array.isArray(entry.mould_details)
      ? entry.mould_details[0]
      : entry.mould_details && typeof entry.mould_details === 'object'
        ? entry.mould_details
        : null;

    const clonedLabourLines = Array.isArray(entry.labour_bom)
      ? entry.labour_bom.map((l) => ({
          labour_type: String(l?.labour_type || 'LABOUR').trim(),
          basis: String(l?.basis || 'FIXED').toUpperCase().trim(),
          rate: Number(l?.rate || 0),
        }))
      : [];

    return computeOrderLineCalculations({
      ...base,
      sku: entry.sku,
      design_no: entry.design_no || base.design_no || '',
      item_name: entry.item_name || entry.sku,
      metal: entry.metal || 'Gold',
      fineness: entry.fineness || '22K (916)',
      color: entry.color || 'Yellow',
      size: entry.size || base.size || '',
      loss_pct: Number(entry.loss_pct || 0),
      gross_wt: Number(entry.gross_wt || 0),
      net_wt: Number(entry.net_wt || 0),
      metal_rate: Number(entry.metal_rate || base.metal_rate || 0),
      stone_bom: stoneRows,
      component_bom: compRows,
      attachments:
        Array.isArray(entry.images) && entry.images.length > 0
          ? Array.from(new Set([...(base.attachments || []), ...entry.images.slice(0, 3)]))
          : base.attachments || [],
      labour_details: {
        ...base.labour_details,
        rate_type: Number(entry.labour_rate || 0) > 0 ? 'FIXED' : base.labour_details?.rate_type || 'PER_GRAM',
        rate: Number(entry.labour_rate || 0) > 0 ? String(entry.labour_rate) : base.labour_details?.rate || '',
        labour_lines: clonedLabourLines,
      },
      ...(firstMould
        ? {
            mould_details: {
              ...base.mould_details,
              mould_no: firstMould.mould_no || base.mould_details?.mould_no || '',
              wax_wt: firstMould.wax_wt ?? base.mould_details?.wax_wt ?? '',
              cavity_qty: String(firstMould.pcs || base.mould_details?.cavity_qty || '1'),
              notes: firstMould.notes || base.mould_details?.notes || '',
            },
          }
        : {}),
      del_date: base.del_date || header.del_date || '',
    });
  };

  useEffect(() => {
    if (initialOrder || !preselectedSku || preseededSkuDone || combinedSkuCatalog.length === 0) return;
    const match = combinedSkuCatalog.find(
      (entry) => String(entry.sku || '').toUpperCase().trim() === String(preselectedSku).toUpperCase().trim()
    );
    if (match) {
      setItems((prev) => [
        buildRowFromCatalogEntry(match, prev[0]),
        ...prev.slice(1),
      ]);
      setSelectedRowIdx(0);
      setPreseededSkuDone(true);
    }
  }, [initialOrder, preselectedSku, preseededSkuDone, combinedSkuCatalog]);

  const updateRowAt = (idx, updater) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const patched = typeof updater === 'function' ? updater(row) : { ...row, ...updater };
        return computeOrderLineCalculations(patched);
      })
    );
  };

  const handleBarcodeScanEnter = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = String(header.barcode_scan || '').trim().toLowerCase();
    if (!code) return;
    const match = combinedSkuCatalog.find(
      (x) =>
        String(x.sku || '').toLowerCase() === code ||
        String(x.design_no || '').toLowerCase() === code ||
        String(x.barcode_value || '').toLowerCase() === code ||
        String(x.rfid_tag_id || '').toLowerCase() === code
    );
    if (!match) {
      setErrorMsg(`No SKU / Barcode match found for "${header.barcode_scan}".`);
      return;
    }
    setErrorMsg('');
    setItems((prev) => {
      const existingIdx = prev.findIndex((r) => String(r.sku || '').toUpperCase() === String(match.sku).toUpperCase());
      if (existingIdx >= 0) {
        setSelectedRowIdx(existingIdx);
        return prev.map((r, i) =>
          i === existingIdx ? computeOrderLineCalculations({ ...r, pcs: Number(r.pcs || 1) + 1 }) : r
        );
      }
      const nextRow = buildRowFromCatalogEntry(match);
      const replaceBlank = prev.length === 1 && !prev[0].sku;
      const nextList = replaceBlank ? [nextRow] : [...prev, nextRow];
      setSelectedRowIdx(nextList.length - 1);
      return nextList;
    });
    setHeader((h) => ({ ...h, barcode_scan: '' }));
    setStatusMsg(`Added ${match.sku} via scan.`);
  };

  const handleApplyPickSku = (entry) => {
    setItems((prev) => {
      const nextRow = buildRowFromCatalogEntry(entry);
      const replaceBlank = prev.length === 1 && !prev[0].sku;
      const nextList = replaceBlank ? [nextRow] : [...prev, nextRow];
      setSelectedRowIdx(nextList.length - 1);
      return nextList;
    });
    setPickSkuOpen(false);
    setSkuSearch('');
  };

  const handleLoadClientCart = (cust) => {
    const cartList = Array.isArray(cust?.cart_items) ? cust.cart_items : [];
    if (cartList.length === 0) return;

    const mappedRows = cartList.map((ci) => {
      const catalogMatch = combinedSkuCatalog.find(
        (x) => String(x.sku || '').toUpperCase() === String(ci.sku || '').toUpperCase()
      );
      if (catalogMatch) {
        const built = buildRowFromCatalogEntry(catalogMatch);
        return computeOrderLineCalculations({
          ...built,
          pcs: Math.max(1, Number(ci.quantity || 1)),
          size: ci.selected_variant || built.size || '',
        });
      }
      return computeOrderLineCalculations({
        ...createEmptyLineItem(header.del_date),
        sku: ci.sku || ci.name || '',
        item_name: ci.name || ci.sku || '',
        metal: ci.metal_type || 'Gold',
        fineness: ci.purity || '22K (916)',
        gross_wt: Number(ci.gross_weight || 0),
        net_wt: Number(ci.net_weight || 0),
        pcs: Math.max(1, Number(ci.quantity || 1)),
        size: ci.selected_variant || '',
      });
    });

    const firstCat = cartList.find((ci) => ci.catalogue_id || ci.source_catalogue_token);
    setHeader((h) => ({
      ...h,
      order_type: 'Client Order',
      client_id: String(cust.id),
      client_code: cust.client_code || '',
      client_name: cust.full_name || cust.client_name || '',
      catalogue_id: firstCat?.catalogue_id || h.catalogue_id || null,
      source_catalogue_token: firstCat?.source_catalogue_token || h.source_catalogue_token || null,
      catalogue_title: firstCat?.catalogue_title || h.catalogue_title || null,
    }));

    setItems((prev) => {
      const hasOnlyBlank = prev.length === 1 && !prev[0].sku;
      const next = hasOnlyBlank ? mappedRows : [...prev, ...mappedRows];
      setSelectedRowIdx(next.length - 1);
      return next;
    });
    setPickCartOpen(false);
    setStatusMsg(`Loaded ${mappedRows.length} cart item(s) for ${cust.client_code || 'client'}.`);
  };

  const handleLoadFromExistingOrder = (ord, mode = 'clone') => {
    const srcItems = Array.isArray(ord.items) ? ord.items : [];
    if (mode === 'edit') {
      setLoadOrdOpen(false);
      setHeader({
        id: ord.id,
        order_no: String(ord.order_no || ''),
        order_date: ord.order_date ? String(ord.order_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
        del_date: ord.del_date ? String(ord.del_date).slice(0, 10) : '',
        order_type: ord.order_type || 'Client Order',
        client_id: ord.client_id ? String(ord.client_id) : '',
        client_code: ord.client_code || '',
        client_name: ord.client_name || '',
        location_vault: ord.location_vault || 'MAIN_VAULT',
        currency: ord.currency || 'INR',
        exchange_rate: String(ord.exchange_rate || '1.0000'),
        price_type: ord.price_type || 'Retail',
        associate_name: ord.associate_name || '',
        ref_no: ord.ref_no || '',
        po_no: ord.po_no || '',
        ship_to: ord.ship_to || '',
        shipping_method: ord.shipping_method || 'Hand Delivery',
        barcode_scan: ord.barcode_scan || '',
        remarks: ord.remarks || '',
        terms: ord.terms || '',
        source_module: ord.source_module || sourceModule,
        status: ord.status || 'PENDING',
      });
      setItems(
        srcItems.map((it) =>
          computeOrderLineCalculations({
            ...createEmptyLineItem(),
            ...it,
            local_key: it.id || `row-${Math.random().toString(36).slice(2, 7)}`,
          })
        )
      );
      setSelectedRowIdx(0);
      return;
    }

    // Clone lines into current draft order
    const cloned = srcItems.map((it) =>
      computeOrderLineCalculations({
        ...createEmptyLineItem(header.del_date),
        ...it,
        id: undefined,
        assigned_pcs: 0,
        local_key: `clone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      })
    );
    if (ord.client_id) {
      setHeader((h) => ({
        ...h,
        client_id: String(ord.client_id),
        client_code: ord.client_code || '',
        client_name: ord.client_name || '',
      }));
    }
    setItems((prev) => {
      const hasOnlyBlank = prev.length === 1 && !prev[0].sku;
      const next = hasOnlyBlank ? cloned : [...prev, ...cloned];
      setSelectedRowIdx(next.length - 1);
      return next;
    });
    setLoadOrdOpen(false);
    setStatusMsg(`Loaded ${cloned.length} line item(s) from Order #${ord.order_no}.`);
  };

  const handleSaveOrder = async (e, statusOverride = null) => {
    if (e?.preventDefault) e.preventDefault();
    if (!canPersist) return;
    setErrorMsg('');
    setStatusMsg('');

    const validRows = computedRows.filter((r) => String(r.sku || '').trim() !== '');
    if (validRows.length === 0) {
      setErrorMsg('Please select or enter at least one SKU row.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...header,
        status: statusOverride || header.status,
        exchange_rate: Number(header.exchange_rate || 1),
        client_id: header.order_type === 'Stock' ? null : header.client_id ? Number(header.client_id) : null,
        client_code: header.order_type === 'Stock' ? 'STOCK' : header.client_code || '',
        client_name: header.order_type === 'Stock' ? 'Stock' : header.client_name || '',
        items: validRows,
      };
      const endpoint = header.id ? `/orders/${header.id}` : '/orders';
      const method = header.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify(payload),
      });
      if (res.success && res.order) {
        setHeader((h) => ({ ...h, id: res.order.id, order_no: res.order.order_no, status: res.order.status }));
        if (res.confirmation_paused) {
          setStatusMsg(
            `Order #${res.order.order_no} saved with status AWAITING CONFIRMATION — FMS approval gate triggered.`
          );
        } else {
          setStatusMsg(`Order #${res.order.order_no} saved successfully (${res.order.status || 'PENDING'}).`);
        }
        window.dispatchEvent(new Event(WORKSPACE_ALERTS_REFRESH_EVENT));
        await onReloadBootstrap?.();
        onSaved?.(res.order);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!header.id || !canDelete) return;
    if (!window.confirm(`Delete Order #${header.order_no}? This action cannot be undone.`)) return;
    setDeleting(true);
    setErrorMsg('');
    try {
      const res = await apiRequest(`/orders/${header.id}`, { method: 'DELETE' });
      if (res.success) {
        await onReloadBootstrap?.();
        onDeleted?.(header.id);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete order.');
    } finally {
      setDeleting(false);
    }
  };

  const handleAttachmentUpload = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setUploadingAttach(true);
    try {
      const uploaded = await uploadShopFiles({
        files,
        module: 'production',
        entityRef: `order-${header.order_no || 'draft'}`,
      });
      const list = Array.isArray(uploaded?.files)
        ? uploaded.files
        : uploaded?.file
        ? [uploaded.file]
        : Array.isArray(uploaded)
        ? uploaded
        : [];
      const urls = list.map((f) => f?.public_url).filter(Boolean);
      if (urls.length > 0) {
        updateRowAt(selectedRowIdx, (r) => ({
          ...r,
          attachments: Array.from(new Set([...(r.attachments || []), ...urls])),
        }));
      }
    } catch (err) {
      setErrorMsg(err.message || 'Attachment upload failed.');
    } finally {
      setUploadingAttach(false);
    }
  };

  return (
    <form onSubmit={handleSaveOrder} className="space-y-4">
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {statusMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {statusMsg}
        </div>
      )}

      {/* ZONE 1: HEADER ZONE */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-neutral-900">
                {isEditing ? `Edit Jewellery Order #${header.order_no}` : 'New Jewellery Order'}
              </h2>
              {header.status && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    header.status === 'CONFIRMED'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : header.status === 'AWAITING_CONFIRMATION'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : header.status === 'CONFIRMATION_REJECTED'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                  }`}
                >
                  {header.status.replace(/_/g, ' ')}
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-500">
              Shared SKU &amp; BOM order entry synced with Client Portal &amp; Production Job Cards.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPickCartOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-amber-700" />
              <span>Pick Cart</span>
            </button>
            <button
              type="button"
              onClick={() => setLoadOrdOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 text-amber-700" />
              <span>Load Quot/Ord</span>
            </button>
            <button
              type="button"
              onClick={() => setPickSkuOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
            >
              <Gem className="w-3.5 h-3.5" />
              <span>Pick SKU</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Order No *</label>
            <input
              type="text"
              required
              value={header.order_no}
              onChange={(e) => setHeader((h) => ({ ...h, order_no: e.target.value }))}
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono font-semibold bg-neutral-50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Order Date *</label>
            <input
              type="date"
              required
              value={header.order_date}
              onChange={(e) => setHeader((h) => ({ ...h, order_date: e.target.value }))}
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Delivery Date</label>
            <input
              type="date"
              value={header.del_date}
              onChange={(e) => setHeader((h) => ({ ...h, del_date: e.target.value }))}
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Order Type</label>
            <select
              value={header.order_type}
              onChange={(e) => setHeader((h) => ({ ...h, order_type: e.target.value }))}
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            >
              <option>Client Order</option>
              <option>Stock</option>
              <option>Repair</option>
              <option>Sample</option>
            </select>
          </div>

          {/* Searchable Client Selector by client_code */}
          <div className="col-span-2 relative">
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">
              Client (by Client Code)
            </label>
            {header.order_type === 'Stock' ? (
              <input
                type="text"
                readOnly
                value="STOCK (Internal Vault)"
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-100 font-mono text-neutral-500"
              />
            ) : (
              <div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={
                      clientDropdownOpen
                        ? clientSearch
                        : selectedClientObj
                        ? formatClientOptionLabel(selectedClientObj)
                        : header.client_code || ''
                    }
                    onFocus={() => {
                      setClientSearch('');
                      setClientDropdownOpen(true);
                    }}
                    onChange={(e) => {
                      setClientSearch(e.target.value);
                      setClientDropdownOpen(true);
                    }}
                    placeholder="Search Client Code (CL-1001)..."
                    className="w-full pl-8 pr-8 py-2 border border-neutral-200 rounded-xl bg-white font-mono"
                  />
                  {header.client_id && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeader((h) => ({ ...h, client_id: '', client_code: '', client_name: '' }));
                        setClientSearch('');
                      }}
                      className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {clientDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white border border-neutral-200 rounded-xl shadow-lg z-30 divide-y divide-neutral-100">
                    {filteredClients.length === 0 ? (
                      <div className="p-3 text-center text-neutral-400">No clients matched.</div>
                    ) : (
                      filteredClients.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setHeader((h) => ({
                              ...h,
                              client_id: String(c.id),
                              client_code: c.client_code || `CL-${1000 + Number(c.id)}`,
                              client_name: c.full_name || c.client_name || '',
                            }));
                            setClientDropdownOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="font-mono font-semibold text-amber-800">{formatClientOptionLabel(c)}</span>
                          <span className="text-[11px] text-neutral-400 truncate">
                            {[c.city, c.preference].filter(Boolean).join(' • ')}
                          </span>
                        </button>
                      ))
                    )}
                    <div className="p-1.5 bg-neutral-50 text-right">
                      <button
                        type="button"
                        onClick={() => setClientDropdownOpen(false)}
                        className="text-[11px] text-neutral-500 hover:text-neutral-900 px-2 py-0.5 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Location / Vault</label>
            <MasterSelect
              moduleKey="inventory"
              masterType="vault_location"
              value={header.location_vault}
              onChange={(val) => setHeader((h) => ({ ...h, location_vault: val }))}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Currency</label>
              <select
                value={header.currency}
                onChange={(e) => setHeader((h) => ({ ...h, currency: e.target.value }))}
                className="w-full px-2 py-2 border border-neutral-200 rounded-xl bg-white"
              >
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="AED">AED</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Exch Rate</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                value={header.exchange_rate}
                onChange={(e) => setHeader((h) => ({ ...h, exchange_rate: e.target.value }))}
                className="w-full px-2 py-2 border border-neutral-200 rounded-xl font-mono bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Price Type</label>
            <select
              value={header.price_type}
              onChange={(e) => setHeader((h) => ({ ...h, price_type: e.target.value }))}
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            >
              <option>Retail</option>
              <option>Wholesale</option>
              <option>Job Work</option>
              <option>Export</option>
              <option>Custom Quote</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Associate / Sales Man</label>
            <input
              type="text"
              value={header.associate_name}
              onChange={(e) => setHeader((h) => ({ ...h, associate_name: e.target.value }))}
              placeholder="Sales associate"
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Ref. No</label>
              <input
                type="text"
                value={header.ref_no}
                onChange={(e) => setHeader((h) => ({ ...h, ref_no: e.target.value }))}
                placeholder="Ref"
                className="w-full px-2 py-2 border border-neutral-200 rounded-xl font-mono bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">PO No</label>
              <input
                type="text"
                value={header.po_no}
                onChange={(e) => setHeader((h) => ({ ...h, po_no: e.target.value }))}
                placeholder="PO"
                className="w-full px-2 py-2 border border-neutral-200 rounded-xl font-mono bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1 flex items-center gap-1">
              <Barcode className="w-3.5 h-3.5 text-amber-700" />
              <span>Barcode / SKU Scan</span>
            </label>
            <input
              type="text"
              value={header.barcode_scan}
              onChange={(e) => setHeader((h) => ({ ...h, barcode_scan: e.target.value }))}
              onKeyDown={handleBarcodeScanEnter}
              placeholder="Scan SKU / tag & Enter"
              className="w-full px-2.5 py-2 border border-amber-300 bg-amber-50/40 rounded-xl font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Shipping / Ship To</label>
            <div className="flex gap-1.5">
              <select
                value={header.shipping_method}
                onChange={(e) => setHeader((h) => ({ ...h, shipping_method: e.target.value }))}
                className="px-2.5 py-2 border border-neutral-200 rounded-xl bg-white w-36 shrink-0"
              >
                <option>Hand Delivery</option>
                <option>Insured Courier</option>
                <option>Showroom Pickup</option>
                <option>Armored Transit</option>
              </select>
              <input
                type="text"
                value={header.ship_to}
                onChange={(e) => setHeader((h) => ({ ...h, ship_to: e.target.value }))}
                placeholder="Delivery address / instructions"
                className="flex-1 min-w-0 px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Order Remarks</label>
            <input
              type="text"
              value={header.remarks}
              onChange={(e) => setHeader((h) => ({ ...h, remarks: e.target.value }))}
              placeholder="Special customization or hall-marking notes"
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Terms / Agreement</label>
            <input
              type="text"
              value={header.terms}
              onChange={(e) => setHeader((h) => ({ ...h, terms: e.target.value }))}
              placeholder="Delivery timeline, tolerances or advance terms"
              className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
            />
          </div>
        </div>
      </div>

      {/* ZONE 2: LINE ITEMS GRID (SKU & BOM LINKED) */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-neutral-900">Order Line Items Grid ({computedRows.length})</h3>
            <p className="text-[11px] text-neutral-500">Click any row to edit Stone, Component, Advance, Attachments, Mould, Plating / Size &amp; Labour details below.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSkuBomModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
            >
              + New SKU &amp; BOM
            </button>
            <button
              type="button"
              onClick={() => {
                setItems((prev) => {
                  const next = [...prev, createEmptyLineItem(header.del_date)];
                  setSelectedRowIdx(next.length - 1);
                  return next;
                });
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Row</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto min-h-[210px]">
          <table className="w-full text-left border-collapse text-[11px] min-w-[1250px]">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider">
                <th className="py-2 px-2 text-center w-8">#</th>
                <th className="py-2 px-2 min-w-[165px]">SKU (BOM Linked)</th>
                <th className="py-2 px-2 w-24">Design No</th>
                <th className="py-2 px-2 min-w-[140px]">Item Description</th>
                <th className="py-2 px-2 w-24">Metal</th>
                <th className="py-2 px-2 w-28">Purity</th>
                <th className="py-2 px-2 w-20">Color</th>
                <th className="py-2 px-2 w-16">Size</th>
                <th className="py-2 px-2 w-14 text-right">Pcs</th>
                <th className="py-2 px-2 w-20 text-right">Gross Wt</th>
                <th className="py-2 px-2 w-20 text-right">Net Wt</th>
                <th className="py-2 px-2 w-16 text-right">Loss %</th>
                <th className="py-2 px-2 w-20 text-right">Fine Wt</th>
                <th className="py-2 px-2 w-22 text-right">Rate/g</th>
                <th className="py-2 px-2 w-22 text-right">Metal Amt</th>
                <th className="py-2 px-2 w-20 text-right">Comp Amt</th>
                <th className="py-2 px-2 w-20 text-right">Stone Amt</th>
                <th className="py-2 px-2 w-20 text-right">Setting Amt</th>
                <th className="py-2 px-2 w-20 text-right">Labour Amt</th>
                <th className="py-2 px-2 w-24 text-right">Total / Net</th>
                <th className="py-2 px-2 w-28">Del Date</th>
                <th className="py-2 px-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {computedRows.map((row, idx) => {
                const isSelected = idx === selectedRowIdx;
                return (
                  <tr
                    key={row.local_key || idx}
                    onClick={() => setSelectedRowIdx(idx)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-amber-50/70' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <td className="py-1.5 px-2 text-center font-mono font-semibold text-neutral-600">
                      <span
                        className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] ${
                          isSelected ? 'bg-amber-700 text-white' : 'bg-neutral-100 text-neutral-600'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="py-1.5 px-2">
                      <select
                        value={row.sku}
                        onChange={(e) => {
                          const skuVal = e.target.value;
                          const matched = combinedSkuCatalog.find((x) => x.sku === skuVal);
                          if (matched) {
                            updateRowAt(idx, (r) => buildRowFromCatalogEntry(matched, r));
                          } else {
                            updateRowAt(idx, { sku: skuVal });
                          }
                        }}
                        className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono text-[11px]"
                      >
                        <option value="">Select SKU...</option>
                        {row.sku && !combinedSkuCatalog.some((x) => x.sku === row.sku) && (
                          <option value={row.sku}>{row.sku}</option>
                        )}
                        {combinedSkuCatalog.map((entry) => (
                          <option key={entry.sku} value={entry.sku}>
                            {entry.sku} — {entry.item_name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.design_no || ''}
                        onChange={(e) => updateRowAt(idx, { design_no: e.target.value })}
                        placeholder="Design #"
                        className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg font-mono bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.item_name || ''}
                        onChange={(e) => updateRowAt(idx, { item_name: e.target.value })}
                        placeholder="Item title"
                        className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <MasterSelect
                        moduleKey="inventory"
                        masterType="metal_type"
                        value={row.metal || 'Gold'}
                        onChange={(val) => updateRowAt(idx, { metal: val })}
                        className="w-full"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <MasterSelect
                        moduleKey="inventory"
                        masterType="purity"
                        value={row.fineness || '22K (916)'}
                        onChange={(val) => updateRowAt(idx, { fineness: val })}
                        className="w-full"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.color || ''}
                        onChange={(e) => updateRowAt(idx, { color: e.target.value })}
                        placeholder="Yellow"
                        className="w-full px-2 py-1.5 border border-neutral-200 rounded-lg bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.size || ''}
                        onChange={(e) => updateRowAt(idx, { size: e.target.value })}
                        placeholder="Size"
                        className="w-full px-1.5 py-1.5 border border-neutral-200 rounded-lg bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min="1"
                        value={row.pcs}
                        onChange={(e) => updateRowAt(idx, { pcs: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-neutral-200 rounded-lg text-right font-mono bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="flex items-center gap-0.5">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={row.gross_wt}
                          onChange={(e) => {
                            const g = e.target.value;
                            const numG = Number(g || 0);
                            const netCalc = round3(Math.max(0, numG - Number(row.stone_wt || 0) - Number(row.comp_wt || 0)));
                            updateRowAt(idx, { gross_wt: g, net_wt: netCalc });
                          }}
                          className="w-full px-1.5 py-1.5 border border-neutral-200 rounded-lg text-right font-mono bg-white"
                        />
                        <ScaleReadButton
                          currentValue={row.gross_wt}
                          onWeight={(wt) => {
                            const netCalc = round3(Math.max(0, Number(wt || 0) - Number(row.stone_wt || 0) - Number(row.comp_wt || 0)));
                            updateRowAt(idx, { gross_wt: wt, net_wt: netCalc });
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={row.net_wt}
                        onChange={(e) => updateRowAt(idx, { net_wt: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-neutral-200 rounded-lg text-right font-mono bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.loss_pct}
                        onChange={(e) => updateRowAt(idx, { loss_pct: e.target.value })}
                        className="w-full px-1.5 py-1.5 border border-neutral-200 rounded-lg text-right font-mono bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-medium text-neutral-800">
                      {Number(row.fine_wt || 0).toFixed(3)}
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.metal_rate}
                        onChange={(e) => updateRowAt(idx, { metal_rate: e.target.value })}
                        placeholder="0"
                        className="w-full px-1.5 py-1.5 border border-neutral-200 rounded-lg text-right font-mono bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-neutral-800">
                      {Number(row.metal_amt || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-neutral-700">
                      {Number(row.comp_amt || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-neutral-700">
                      {Number(row.stone_amt || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-neutral-700">
                      {Number(row.setting_amt || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-neutral-700">
                      {Number(row.labour_amt || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-neutral-900">
                      {currencySym}{Number(row.net_amt || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="date"
                        value={row.del_date || ''}
                        onChange={(e) => updateRowAt(idx, { del_date: e.target.value })}
                        className="w-full px-1.5 py-1 border border-neutral-200 rounded-lg bg-white text-[11px]"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      {computedRows.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setItems((prev) => {
                              const next = prev.filter((_, i) => i !== idx);
                              setSelectedRowIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
                              return next;
                            });
                          }}
                          className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-neutral-100 border-t border-neutral-200 font-semibold text-neutral-900">
                <td colSpan={8} className="py-2 px-3 text-right">Totals</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_pcs}</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_gross_wt.toFixed(3)}</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_net_wt.toFixed(3)}</td>
                <td className="py-2 px-2"></td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_fine_wt.toFixed(3)}</td>
                <td className="py-2 px-2"></td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_metal_amt.toLocaleString('en-IN')}</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_comp_amt.toLocaleString('en-IN')}</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_stone_amt.toLocaleString('en-IN')}</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_setting_amt.toLocaleString('en-IN')}</td>
                <td className="py-2 px-2 text-right font-mono">{orderTotals.total_labour_amt.toLocaleString('en-IN')}</td>
                <td className="py-2 px-2 text-right font-mono text-amber-800">
                  {currencySym}{orderTotals.total_amount.toLocaleString('en-IN')}
                </td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ZONE 3: BOTTOM DETAIL TABS (FOR SELECTED ROW) */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-4 pt-3 pb-2 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/70">
          <div className="flex flex-wrap items-center gap-1.5">
            {DETAIL_TABS.map((t) => {
              const Icon = t.icon;
              const isAct = detailTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    isAct ? 'bg-amber-700 text-white' : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          <span className="text-[11px] font-mono text-neutral-500">
            Row #{selectedRowIdx + 1}: <strong>{activeRow.sku || 'Unassigned SKU'}</strong>
          </span>
        </div>

        <div className="p-4 text-xs">
          {/* 3.1 STONE BREAKDOWN */}
          {detailTab === 'stone' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-neutral-600">
                  Total Stone Weight: <strong className="font-mono text-neutral-900">{Number(activeRow.stone_wt || 0).toFixed(3)} g</strong> • Stone Amt: <strong className="font-mono">{currencySym}{Number(activeRow.stone_amt || 0).toLocaleString('en-IN')}</strong> • Setting: <strong className="font-mono">{currencySym}{Number(activeRow.setting_amt || 0).toLocaleString('en-IN')}</strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      stone_bom: [
                        ...(r.stone_bom || []),
                        {
                          stone_sku: '',
                          stone_type: 'Diamond',
                          shape: 'Round Brilliant',
                          quality: 'VVS1',
                          color: 'F-G',
                          size: '',
                          pcs: 1,
                          wt_per_pcs: 0.05,
                          total_ct: 0.05,
                          rate_per_ct: 0,
                          setting_type: 'Prong',
                          setting_rate: 0,
                          remarks: '',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-900 text-white text-[11px] font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Stone
                </button>
              </div>

              {(activeRow.stone_bom || []).length === 0 ? (
                <div className="p-6 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                  No stones added to Row #{selectedRowIdx + 1}.
                </div>
              ) : (
                <div className="overflow-x-auto min-h-[210px] border border-neutral-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px] min-w-[920px]">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                        <th className="py-2 px-2">Stone Type</th>
                        <th className="py-2 px-2">Shape</th>
                        <th className="py-2 px-2">Quality</th>
                        <th className="py-2 px-2">Size</th>
                        <th className="py-2 px-2 text-right w-16">Pcs</th>
                        <th className="py-2 px-2 text-right w-20">Wt/Pc(ct)</th>
                        <th className="py-2 px-2 text-right w-20">Total Ct</th>
                        <th className="py-2 px-2 text-right w-22">Rate/Ct</th>
                        <th className="py-2 px-2">Setting Type</th>
                        <th className="py-2 px-2 text-right w-22">Set. Rate</th>
                        <th className="py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {activeRow.stone_bom.map((st, sIdx) => {
                        const patchStone = (fields) => {
                          updateRowAt(selectedRowIdx, (r) => {
                            const nextStones = (r.stone_bom || []).map((x, j) => {
                              if (j !== sIdx) return x;
                              const merged = { ...x, ...fields };
                              const nextCt =
                                fields.total_ct !== undefined
                                  ? Number(fields.total_ct || 0)
                                  : round3(Number(merged.pcs || 0) * Number(merged.wt_per_pcs || 0));
                              return { ...merged, total_ct: nextCt };
                            });
                            return { ...r, stone_bom: nextStones };
                          });
                        };
                        return (
                          <tr key={sIdx}>
                            <td className="py-1.5 px-2">
                              <MasterSelect
                                moduleKey="inventory"
                                masterType="stone_type"
                                value={st.stone_type || st.stone_sku || 'Diamond'}
                                onChange={(val) => patchStone({ stone_type: val, stone_sku: val })}
                                className="w-full"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <MasterSelect
                                moduleKey="inventory"
                                masterType="stone_shape"
                                value={st.shape || 'Round Brilliant'}
                                onChange={(val) => patchStone({ shape: val })}
                                className="w-full"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <MasterSelect
                                moduleKey="inventory"
                                masterType="stone_clarity"
                                value={st.quality || 'VVS1'}
                                onChange={(val) => patchStone({ quality: val })}
                                className="w-full"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="text" value={st.size || ''} onChange={(e) => patchStone({ size: e.target.value })} placeholder="mm" className="w-16 px-2 py-1 border border-neutral-200 rounded-lg" />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" min="0" value={st.pcs ?? 1} onChange={(e) => patchStone({ pcs: Number(e.target.value) })} className="w-14 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.001" min="0" value={st.wt_per_pcs ?? 0} onChange={(e) => patchStone({ wt_per_pcs: Number(e.target.value) })} className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.001" min="0" value={st.total_ct ?? 0} onChange={(e) => patchStone({ total_ct: Number(e.target.value) })} className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.01" min="0" value={st.rate_per_ct ?? 0} onChange={(e) => patchStone({ rate_per_ct: Number(e.target.value) })} className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2">
                              <MasterSelect
                                moduleKey="production"
                                masterType="setting_type"
                                value={st.setting_type || 'Prong'}
                                onChange={(val) => patchStone({ setting_type: val })}
                                className="w-full"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.01" min="0" value={st.setting_rate ?? 0} onChange={(e) => patchStone({ setting_rate: Number(e.target.value) })} className="w-18 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowAt(selectedRowIdx, (r) => ({
                                    ...r,
                                    stone_bom: r.stone_bom.filter((_, j) => j !== sIdx),
                                  }))
                                }
                                className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3.2 COMPONENT BREAKDOWN */}
          {detailTab === 'component' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-neutral-600">
                  Total Component Weight: <strong className="font-mono text-neutral-900">{Number(activeRow.comp_wt || 0).toFixed(3)} g</strong> • Comp Amt: <strong className="font-mono">{currencySym}{Number(activeRow.comp_amt || 0).toLocaleString('en-IN')}</strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      component_bom: [
                        ...(r.component_bom || []),
                        { comp_sku: '', name: '', form: 'Finding/Clasp', metal: r.metal || 'Gold', qty: 1, wt: 0, loss_pct: 0, apply_loss_to_amt: false, rate_in: 'WEIGHT_G', rate: 0, remarks: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-900 text-white text-[11px] font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Component
                </button>
              </div>
              {(activeRow.component_bom || []).length === 0 ? (
                <div className="p-6 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                  No components added to Row #{selectedRowIdx + 1}.
                </div>
              ) : (
                <div className="overflow-x-auto min-h-[210px] border border-neutral-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                        <th className="py-2 px-2">Component Name / SKU</th>
                        <th className="py-2 px-2">Metal</th>
                        <th className="py-2 px-2 text-right w-20">Qty</th>
                        <th className="py-2 px-2 text-right w-24">Wt (g)</th>
                        <th className="py-2 px-2 text-right w-16">Loss %</th>
                        <th className="py-2 px-2 text-center w-16">Loss Amt</th>
                        <th className="py-2 px-2 w-28">Rate In</th>
                        <th className="py-2 px-2 text-right w-24">Rate</th>
                        <th className="py-2 px-2 text-right w-24">Amount</th>
                        <th className="py-2 px-2">Remarks</th>
                        <th className="py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {activeRow.component_bom.map((cp, cIdx) => {
                        const patchComp = (fields) =>
                          updateRowAt(selectedRowIdx, (r) => ({
                            ...r,
                            component_bom: r.component_bom.map((x, j) => (j === cIdx ? { ...x, ...fields } : x)),
                          }));
                        const rowRateIn = cp.rate_in || 'PER_PC';
                        const rowAmt = computeComponentLineAmt({ ...cp, rate_in: rowRateIn });
                        return (
                          <tr key={cIdx}>
                            <td className="py-1.5 px-2">
                              <input type="text" value={cp.name || cp.comp_sku || ''} onChange={(e) => patchComp({ name: e.target.value, comp_sku: e.target.value })} placeholder="Clasp / Chain / Stud post" className="w-full px-2 py-1 border border-neutral-200 rounded-lg" />
                            </td>
                            <td className="py-1.5 px-2">
                              <MasterSelect
                                moduleKey="inventory"
                                masterType="metal_type"
                                value={cp.metal || 'Gold'}
                                onChange={(val) => patchComp({ metal: val })}
                                className="w-full"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" min="0" value={cp.qty ?? 1} onChange={(e) => patchComp({ qty: Number(e.target.value) })} className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.001" min="0" value={cp.wt ?? 0} onChange={(e) => patchComp({ wt: Number(e.target.value) })} className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.01" min="0" value={cp.loss_pct ?? 0} onChange={(e) => patchComp({ loss_pct: Number(e.target.value) })} className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={Boolean(cp.apply_loss_to_amt ?? cp.loss_on_amt)}
                                onChange={(e) => patchComp({ apply_loss_to_amt: e.target.checked })}
                                title="Apply Loss % to component Amount"
                                className="w-4 h-4 accent-amber-700 cursor-pointer"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={rowRateIn}
                                onChange={(e) => patchComp({ rate_in: e.target.value })}
                                className="w-full px-1.5 py-1 border border-neutral-200 rounded-lg bg-white text-[11px]"
                              >
                                {COMPONENT_RATE_IN_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="number" step="0.01" min="0" value={cp.rate ?? 0} onChange={(e) => patchComp({ rate: Number(e.target.value) })} className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono" />
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono font-semibold">
                              {currencySym}{rowAmt.toLocaleString('en-IN')}
                            </td>
                            <td className="py-1.5 px-2">
                              <input type="text" value={cp.remarks || ''} onChange={(e) => patchComp({ remarks: e.target.value })} placeholder="Notes" className="w-full px-2 py-1 border border-neutral-200 rounded-lg" />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowAt(selectedRowIdx, (r) => ({
                                    ...r,
                                    component_bom: r.component_bom.filter((_, j) => j !== cIdx),
                                  }))
                                }
                                className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3.3 ADVANCE */}
          {detailTab === 'advance' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Advance Cash ({currencySym})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={activeRow.advance_details?.cash_amount ?? ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      advance_details: { ...r.advance_details, cash_amount: e.target.value },
                    }))
                  }
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Payment Mode</label>
                <MasterSelect
                  moduleKey="accounting"
                  masterType="payment_mode"
                  value={activeRow.advance_details?.payment_mode || 'UPI'}
                  onChange={(val) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      advance_details: { ...r.advance_details, payment_mode: val },
                    }))
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Receipt / UTR Ref</label>
                <input
                  type="text"
                  value={activeRow.advance_details?.receipt_ref || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      advance_details: { ...r.advance_details, receipt_ref: e.target.value },
                    }))
                  }
                  placeholder="REC-..."
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Advance Metal Wt (g)</label>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={activeRow.advance_details?.metal_wt ?? ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      advance_details: { ...r.advance_details, metal_wt: e.target.value },
                    }))
                  }
                  placeholder="0.000"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Advance Purity</label>
                <MasterSelect
                  moduleKey="inventory"
                  masterType="purity"
                  value={activeRow.advance_details?.metal_purity || '24K (999)'}
                  onChange={(val) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      advance_details: { ...r.advance_details, metal_purity: val },
                    }))
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Received Date</label>
                <input
                  type="date"
                  value={activeRow.advance_details?.received_date || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      advance_details: { ...r.advance_details, received_date: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
            </div>
          )}

          {/* 3.4 ATTACHMENTS */}
          {detailTab === 'attachments' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAttach ? 'Uploading...' : 'Upload CAD / Sketch'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    onChange={(e) => handleAttachmentUpload(e.target.files)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setAttachPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                  <span>Pick from Files Vault</span>
                </button>
              </div>
              {(activeRow.attachments || []).length === 0 ? (
                <div className="p-6 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                  No attachments on Row #{selectedRowIdx + 1}.
                </div>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {activeRow.attachments.map((url, aIdx) => (
                    <div key={aIdx} className="relative w-24 h-24 border border-neutral-200 rounded-xl overflow-hidden bg-neutral-50 group">
                      <img src={resolveMediaUrl(url)} alt={`Attachment ${aIdx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          updateRowAt(selectedRowIdx, (r) => ({
                            ...r,
                            attachments: r.attachments.filter((_, j) => j !== aIdx),
                          }))
                        }
                        className="absolute top-1 right-1 p-1 rounded-full bg-white/90 text-rose-600 shadow cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3.5 MOULD */}
          {detailTab === 'mould' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Mould / CAM No</label>
                <input
                  type="text"
                  value={activeRow.mould_details?.mould_no || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      mould_details: { ...r.mould_details, mould_no: e.target.value },
                    }))
                  }
                  placeholder="MLD-104"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Wax Weight (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={activeRow.mould_details?.wax_wt ?? ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      mould_details: { ...r.mould_details, wax_wt: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Rubber Mould Ref</label>
                <input
                  type="text"
                  value={activeRow.mould_details?.rubber_mould_ref || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      mould_details: { ...r.mould_details, rubber_mould_ref: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Cavity Qty</label>
                <input
                  type="number"
                  min="1"
                  value={activeRow.mould_details?.cavity_qty ?? '1'}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      mould_details: { ...r.mould_details, cavity_qty: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Mould Status</label>
                <select
                  value={activeRow.mould_details?.mould_status || 'Ready'}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      mould_details: { ...r.mould_details, mould_status: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
                >
                  <option>Ready</option>
                  <option>New CAD Needed</option>
                  <option>Modify Existing</option>
                  <option>3D Wax Print</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Mould Notes</label>
                <input
                  type="text"
                  value={activeRow.mould_details?.notes || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      mould_details: { ...r.mould_details, notes: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
            </div>
          )}

          {/* 3.6 PLATING / SIZE */}
          {detailTab === 'plating' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Plating / Finish</label>
                <select
                  value={activeRow.plating_size_details?.plating || 'None'}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      plating_size_details: { ...r.plating_size_details, plating: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white"
                >
                  <option>None</option>
                  <option>Full Rhodium White</option>
                  <option>Two-Tone Rhodium</option>
                  <option>Rose Gold Micron</option>
                  <option>Yellow Gold Micron</option>
                  <option>Antique / Geru Finish</option>
                  <option>Matte Satin</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Micron Thickness</label>
                <input
                  type="text"
                  value={activeRow.plating_size_details?.micron || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      plating_size_details: { ...r.plating_size_details, micron: e.target.value },
                    }))
                  }
                  placeholder="e.g. 2 Micron"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Ring / Bangle Size</label>
                <input
                  type="text"
                  value={activeRow.plating_size_details?.ring_size || activeRow.size || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      size: e.target.value,
                      plating_size_details: { ...r.plating_size_details, ring_size: e.target.value },
                    }))
                  }
                  placeholder="e.g. IN-14 / 2-4"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Length / Drop (in/cm)</label>
                <input
                  type="text"
                  value={activeRow.plating_size_details?.chain_length || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      plating_size_details: { ...r.plating_size_details, chain_length: e.target.value },
                    }))
                  }
                  placeholder="e.g. 18 inches"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Stamp / Hallmark</label>
                <input
                  type="text"
                  value={activeRow.plating_size_details?.hallmark_stamp || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      plating_size_details: { ...r.plating_size_details, hallmark_stamp: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Engraving / Notes</label>
                <input
                  type="text"
                  value={activeRow.plating_size_details?.notes || ''}
                  onChange={(e) =>
                    updateRowAt(selectedRowIdx, (r) => ({
                      ...r,
                      plating_size_details: { ...r.plating_size_details, notes: e.target.value },
                    }))
                  }
                  placeholder="Inside engraving"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                />
              </div>
            </div>
          )}

          {/* 3.7 LABOUR */}
          {detailTab === 'labour' && (
            <div className="space-y-3">
              {Array.isArray(activeRow.labour_details?.labour_lines) && activeRow.labour_details.labour_lines.length > 0 ? (
                <div className="border border-neutral-200 rounded-xl overflow-hidden bg-white">
                  <div className="px-3 py-2 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-neutral-700">
                      Order Labour Breakdown (Order-level override — does not mutate SKU Master)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateRowAt(selectedRowIdx, (r) => ({
                          ...r,
                          labour_details: {
                            ...r.labour_details,
                            labour_lines: [
                              ...(r.labour_details?.labour_lines || []),
                              { labour_type: '', basis: 'FIXED', rate: 0 },
                            ],
                          },
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Labour Line
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                      <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                        <tr>
                          <th className="py-1.5 px-2 min-w-[180px]">Labour Type</th>
                          <th className="py-1.5 px-2 min-w-[150px]">Basis</th>
                          <th className="py-1.5 px-2 w-28 text-right">Rate</th>
                          <th className="py-1.5 px-2 text-right">Amount ({currencySym})</th>
                          <th className="py-1.5 px-2 w-10 text-center">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {activeRow.labour_details.labour_lines.map((lb, lIdx) => {
                          const totalStoneCt = (activeRow.stone_bom || []).reduce(
                            (s, st) => s + Number(st.total_ct || Number(st.pcs || 0) * Number(st.wt_per_pcs || 0)),
                            0
                          );
                          const amt = computeOrderLabourLineAmt(lb, {
                            net_wt: activeRow.net_wt,
                            gross_wt: activeRow.gross_wt,
                            fine_wt: activeRow.fine_wt,
                            stone_ct: totalStoneCt,
                            pcs: activeRow.pcs,
                            metal_amt: activeRow.metal_amt,
                          });
                          return (
                            <tr key={lIdx}>
                              <td className="py-1 px-2">
                                <input
                                  type="text"
                                  value={lb.labour_type || ''}
                                  onChange={(e) =>
                                    updateRowAt(selectedRowIdx, (r) => ({
                                      ...r,
                                      labour_details: {
                                        ...r.labour_details,
                                        labour_lines: r.labour_details.labour_lines.map((x, j) =>
                                          j === lIdx ? { ...x, labour_type: e.target.value } : x
                                        ),
                                      },
                                    }))
                                  }
                                  placeholder="Labour Type"
                                  className="w-full h-[30px] px-2 border border-neutral-200 rounded-lg"
                                />
                              </td>
                              <td className="py-1 px-2">
                                <select
                                  value={lb.basis || 'FIXED'}
                                  onChange={(e) =>
                                    updateRowAt(selectedRowIdx, (r) => ({
                                      ...r,
                                      labour_details: {
                                        ...r.labour_details,
                                        labour_lines: r.labour_details.labour_lines.map((x, j) =>
                                          j === lIdx ? { ...x, basis: e.target.value } : x
                                        ),
                                      },
                                    }))
                                  }
                                  className="w-full h-[30px] px-2 border border-neutral-200 rounded-lg bg-white"
                                >
                                  {LABOUR_BASIS_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>{o.label}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-1 px-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={lb.rate ?? 0}
                                  onChange={(e) =>
                                    updateRowAt(selectedRowIdx, (r) => ({
                                      ...r,
                                      labour_details: {
                                        ...r.labour_details,
                                        labour_lines: r.labour_details.labour_lines.map((x, j) =>
                                          j === lIdx ? { ...x, rate: Number(e.target.value || 0) } : x
                                        ),
                                      },
                                    }))
                                  }
                                  className="w-28 h-[30px] px-2 border border-neutral-200 rounded-lg text-right font-mono"
                                />
                              </td>
                              <td className="py-1 px-2 text-right font-mono font-semibold">
                                {currencySym}{amt.toLocaleString('en-IN')}
                              </td>
                              <td className="py-1 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRowAt(selectedRowIdx, (r) => ({
                                      ...r,
                                      labour_details: {
                                        ...r.labour_details,
                                        labour_lines: r.labour_details.labour_lines.filter((_, j) => j !== lIdx),
                                      },
                                    }))
                                  }
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Rate Basis</label>
                  <select
                    disabled={Array.isArray(activeRow.labour_details?.labour_lines) && activeRow.labour_details.labour_lines.length > 0}
                    value={activeRow.labour_details?.rate_type || 'PER_GRAM'}
                    onChange={(e) =>
                      updateRowAt(selectedRowIdx, (r) => ({
                        ...r,
                        labour_details: { ...r.labour_details, rate_type: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-white disabled:bg-neutral-50"
                  >
                    <option value="PER_GRAM">Per Gram (Net Wt)</option>
                    <option value="PER_PC">Per Piece</option>
                    <option value="FIXED">Fixed Total</option>
                    <option value="PERCENT_METAL">% of Metal Amt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Flat Fallback Rate</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={Array.isArray(activeRow.labour_details?.labour_lines) && activeRow.labour_details.labour_lines.length > 0}
                    value={activeRow.labour_details?.rate ?? ''}
                    onChange={(e) =>
                      updateRowAt(selectedRowIdx, (r) => ({
                        ...r,
                        labour_details: { ...r.labour_details, rate: e.target.value },
                      }))
                    }
                    placeholder="0.00"
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono disabled:bg-neutral-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Extra Charges ({currencySym})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={activeRow.labour_details?.extra_charges ?? ''}
                    onChange={(e) =>
                      updateRowAt(selectedRowIdx, (r) => ({
                        ...r,
                        labour_details: { ...r.labour_details, extra_charges: e.target.value },
                      }))
                    }
                    placeholder="0.00"
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Computed Labour</label>
                  <input
                    type="text"
                    readOnly
                    value={`${currencySym}${Number(activeRow.labour_amt || 0).toLocaleString('en-IN')}`}
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-neutral-50 font-mono font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Karigar / Bench</label>
                  <input
                    type="text"
                    value={activeRow.labour_details?.karigar_hint || ''}
                    onChange={(e) =>
                      updateRowAt(selectedRowIdx, (r) => ({
                        ...r,
                        labour_details: { ...r.labour_details, karigar_hint: e.target.value },
                      }))
                    }
                    placeholder="Suggested bench"
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Bench Instructions</label>
                  <input
                    type="text"
                    value={activeRow.labour_details?.notes || ''}
                    onChange={(e) =>
                      updateRowAt(selectedRowIdx, (r) => ({
                        ...r,
                        labour_details: { ...r.labour_details, notes: e.target.value },
                      }))
                    }
                    placeholder="Finishing / polish notes"
                    className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* FOOTER ZONE: SUMMARY & ACTIONS */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-medium">
            <Calendar className="w-3.5 h-3.5 text-amber-700" />
            <span>
              Approx Delivery Date:{' '}
              <strong className="font-mono">
                {orderTotals.approx_delivery_date
                  ? String(orderTotals.approx_delivery_date).slice(0, 10)
                  : '—'}
              </strong>
            </span>
          </div>
          {orderTotals.total_advance_cash > 0 && (
            <span className="text-neutral-600 font-mono">
              Advance Cash: <strong className="text-neutral-900">{currencySym}{orderTotals.total_advance_cash.toLocaleString('en-IN')}</strong>
            </span>
          )}
          <span className="text-neutral-600 font-mono">
            Grand Total: <strong className="text-neutral-900">{currencySym}{orderTotals.total_amount.toLocaleString('en-IN')}</strong>
          </span>
          {isEditing && <AuditBadge variant="inline" record={header} />}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              printJewelleryOrder({
                shop: activeShop || {},
                order: { ...header, approx_delivery_date: orderTotals.approx_delivery_date, total_amount: orderTotals.total_amount },
                items: computedRows,
                canRevealClientNames: canRevealNames,
                currencySymbol: currencySym,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-amber-700" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() =>
              printOrderTagList({
                shop: activeShop || {},
                order: { ...header, approx_delivery_date: orderTotals.approx_delivery_date },
                items: computedRows,
                canRevealClientNames: canRevealNames,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer"
          >
            <Tags className="w-3.5 h-3.5 text-amber-700" />
            <span>Print Tag List</span>
          </button>

          {isEditing && canDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteOrder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Deleting...' : 'Delete'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
          >
            Cancel
          </button>

          {canPersist && header.status !== 'CONFIRMED' && (
            <button
              type="button"
              disabled={saving}
              onClick={(e) => handleSaveOrder(e, 'CONFIRMED')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saving ? 'Confirming...' : 'Save & Confirm Order'}</span>
            </button>
          )}

          {canPersist && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : isEditing ? 'Update Order' : 'Save Order'}</span>
            </button>
          )}
        </div>
      </div>

      {/* PICK SKU MODAL */}
      {pickSkuOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full max-h-[82vh] flex flex-col shadow-xl">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Pick SKU from Shared Master BOM</h3>
                <p className="text-[11px] text-neutral-500">Auto-fills Design No, Metal, Purity, Weights, Stone &amp; Component recipes.</p>
              </div>
              <button type="button" onClick={() => setPickSkuOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 border-b border-neutral-100 flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  autoFocus
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Search SKU code, Design No, Item name..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-neutral-200 rounded-xl bg-neutral-50"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setPickSkuOpen(false);
                  setSkuBomModalOpen(true);
                }}
                className="px-3 py-2 rounded-xl bg-neutral-900 text-white text-xs font-medium cursor-pointer shrink-0"
              >
                + Create SKU &amp; BOM
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 text-xs">
              {filteredSkuCatalog.length === 0 ? (
                <div className="p-8 text-center text-neutral-400">No SKUs matched.</div>
              ) : (
                filteredSkuCatalog.map((entry) => (
                  <button
                    key={entry.sku}
                    type="button"
                    onClick={() => handleApplyPickSku(entry)}
                    className="w-full text-left px-5 py-3 hover:bg-amber-50/70 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-neutral-900">{entry.sku}</span>
                        {entry.design_no && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">{entry.design_no}</span>
                        )}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">{entry.source}</span>
                      </div>
                      <p className="text-neutral-600 truncate mt-0.5">{entry.item_name}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-neutral-500 shrink-0">
                      <div>{entry.metal} {entry.fineness}</div>
                      <div>Gr: {Number(entry.gross_wt || 0).toFixed(3)}g • Net: {Number(entry.net_wt || 0).toFixed(3)}g</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PICK CART MODAL */}
      {pickCartOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-xl w-full max-h-[80vh] flex flex-col shadow-xl">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Pick Client Storefront Cart</h3>
                <p className="text-[11px] text-neutral-500">Load items directly from an active client bag into this order.</p>
              </div>
              <button type="button" onClick={() => setPickCartOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 text-xs">
              {clients.filter((c) => (c.cart_items || []).length > 0).length === 0 ? (
                <div className="p-8 text-center text-neutral-400">No active client carts found.</div>
              ) : (
                clients
                  .filter((c) => (c.cart_items || []).length > 0)
                  .map((c) => (
                    <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-amber-800">{formatClientOptionLabel(c)}</div>
                        <div className="text-[11px] text-neutral-600 mt-0.5 truncate">
                          {c.cart_items.map((ci) => `${ci.sku} x${ci.quantity}`).join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLoadClientCart(c)}
                        className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium shrink-0 cursor-pointer"
                      >
                        Load Cart ({c.cart_items.length})
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* LOAD QUOT / ORD MODAL */}
      {loadOrdOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full max-h-[80vh] flex flex-col shadow-xl">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Load Existing Order / Quotation</h3>
                <p className="text-[11px] text-neutral-500">Clone line items into this order or open an order for editing.</p>
              </div>
              <button type="button" onClick={() => setLoadOrdOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-neutral-100">
              <input
                type="text"
                value={ordSearch}
                onChange={(e) => setOrdSearch(e.target.value)}
                placeholder="Search Order No, Client Code, Ref No..."
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-neutral-50"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 text-xs">
              {existingOrders.filter((o) =>
                !ordSearch.trim()
                  ? true
                  : `${o.order_no} ${o.client_code || ''} ${canRevealNames ? o.client_name || '' : ''} ${o.ref_no || ''}`
                      .toLowerCase()
                      .includes(ordSearch.trim().toLowerCase())
              ).length === 0 ? (
                <div className="p-8 text-center text-neutral-400">No record</div>
              ) : (
                existingOrders
                  .filter((o) =>
                    !ordSearch.trim()
                      ? true
                      : `${o.order_no} ${o.client_code || ''} ${canRevealNames ? o.client_name || '' : ''} ${o.ref_no || ''}`
                          .toLowerCase()
                          .includes(ordSearch.trim().toLowerCase())
                  )
                  .map((ord) => (
                    <div key={ord.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-neutral-900">#{ord.order_no}</span>
                        <span className="ml-2 font-mono text-amber-800">{ord.order_type === 'Stock' ? 'STOCK' : ord.client_code || '—'}</span>
                        <span className="ml-2 text-neutral-500">{(ord.items || []).length} line(s) • {Number(ord.total_pcs || 0)} pcs</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadFromExistingOrder(ord, 'clone')}
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                        >
                          Clone Lines
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadFromExistingOrder(ord, 'edit')}
                          className="px-2.5 py-1.5 rounded-lg bg-neutral-900 text-white font-medium cursor-pointer"
                        >
                          Open to Edit
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      <SkuBomModal
        isOpen={skuBomModalOpen}
        onClose={() => setSkuBomModalOpen(false)}
        onSaved={async (savedBom) => {
          await onReloadBootstrap?.();
          if (savedBom?.sku) {
            handleApplyPickSku(savedBom);
          }
          setSkuBomModalOpen(false);
        }}
      />

      <FilePickerModal
        isOpen={attachPickerOpen}
        onClose={() => setAttachPickerOpen(false)}
        module="production"
        entityRef="orders"
        title="Select Attachment from Files Vault"
        onSelect={(url) => {
          if (url) {
            updateRowAt(selectedRowIdx, (r) => ({
              ...r,
              attachments: Array.from(new Set([...(r.attachments || []), url])),
            }));
          }
        }}
      />
    </form>
  );
};
