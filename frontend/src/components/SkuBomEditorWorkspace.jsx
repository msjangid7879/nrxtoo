import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Calculator,
  Check,
  FileCode2,
  FileText,
  FolderOpen,
  Hammer,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  Paperclip,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useModulePermissions } from '../hooks/usePermission.js';
import { apiRequest } from '../services/api.js';
import { uploadShopFiles } from '../utils/filesService.js';
import { resolveMediaUrl } from '../utils/imageUrl.js';
import { FilePickerModal } from './FilePickerModal.jsx';
import { ScaleReadButton } from './ScaleReadButton.jsx';
import { MasterSelect } from './MasterSelect.jsx';
import { AuditBadge } from './AuditBadge.jsx';
import {
  COMPONENT_RATE_IN_OPTIONS,
  IMAGE_SLOT_LABELS,
  LABOUR_BASIS_OPTIONS,
  MAX_SKU_IMAGES,
  MOULD_TYPE_OPTIONS,
  assignUrlsToOpenImageSlots,
  calculateGrossWeightFromBom,
  computeComponentLineAmount,
  computeLabourLineAmount,
  computeSkuBomCostTotals,
  computeStoneLineAmount,
  normalizeComponentRateIn,
  normalizeLabourRows,
  normalizeMouldRows,
  normalizeSkuImageSlots,
  packSkuImagesFromSlots,
  promoteImageSlotToMain,
  swapImageSlots,
} from '../utils/skuBomUtils.js';

export const createEmptySkuBomForm = ({ showCreateInventoryOption = false } = {}) => ({
  id: null,
  sku: '',
  item_name: '',
  design_no: '',
  collection: '',
  category: '',
  metal: 'Gold',
  fineness: '22K (916)',
  color: 'Yellow',
  size: '',
  gross_wt: '',
  net_wt: '',
  weight_verified: false,
  manual_wt_override: false,
  comp_wt: '',
  fine_wt: '',
  wastage_pct: '',
  metal_rate_per_g: '',
  labour_rate: '',
  margin_percent: '',
  price_override: false,
  default_process_ids: [],
  stone_bom: [],
  component_bom: [],
  mould_details: [],
  labour_bom: [],
  image_slots: Array(MAX_SKU_IMAGES).fill(''),
  cad_files: [],
  source_design_request_id: null,
  is_public: true,
  assigned_client_id: '',
  assigned_client_code: '',
  assigned_client_name: '',
  also_create_inventory: Boolean(showCreateInventoryOption),
  selling_price: '',
  current_stock: '1',
});

export const hydrateSkuBomForm = (initialBom, { showCreateInventoryOption = false } = {}) => {
  const base = createEmptySkuBomForm({ showCreateInventoryOption });
  if (!initialBom || typeof initialBom !== 'object') return base;

  const isPopoutDraft = Array.isArray(initialBom.image_slots);
  const snap =
    initialBom.cost_breakdown_snapshot && typeof initialBom.cost_breakdown_snapshot === 'object'
      ? initialBom.cost_breakdown_snapshot
      : {};
  const loadedCost = Number(snap.totalCost ?? snap.total_cost ?? 0);
  const loadedMarginPct =
    initialBom.margin_percent ?? initialBom.marginPercent ?? snap.margin_percent ?? snap.marginPercent ?? '';
  const loadedSellingPrice =
    initialBom.catalogue_price ??
    initialBom.cataloguePrice ??
    initialBom.selling_price ??
    snap.catalogue_price ??
    snap.cataloguePrice ??
    '';
  const isLegacyFixedPrice =
    initialBom.price_override === undefined &&
    snap.price_override === undefined &&
    Number(loadedSellingPrice || 0) > 0 &&
    Number(loadedMarginPct || 0) === 0 &&
    Number(loadedSellingPrice) !== loadedCost;
  const imageSlots = isPopoutDraft
    ? normalizeSkuImageSlots(initialBom.image_slots)
    : normalizeSkuImageSlots(initialBom.images);

  const stoneRows = Array.isArray(initialBom.stone_bom)
    ? initialBom.stone_bom.map((st) => ({
        stone_sku: st.stone_sku || st.stone_type || '',
        shape: st.shape || '',
        color: st.color || '',
        quality: st.quality || '',
        setting_type: st.setting_type || 'Prong',
        pcs: st.pcs ?? 1,
        wt_per_pcs: st.wt_per_pcs ?? 0,
        total_ct: st.total_ct ?? Number((Number(st.pcs || 0) * Number(st.wt_per_pcs || 0)).toFixed(3)),
        rate_per_ct: st.rate_per_ct ?? st.stone_rate ?? 0,
        setting_rate: st.setting_rate ?? 0,
      }))
    : [];

  const componentRows = Array.isArray(initialBom.component_bom)
    ? initialBom.component_bom.map((cp) => {
        const weightVal = cp.weight ?? cp.wt ?? 0;
        const metalVal = cp.metal || initialBom.metal || 'Gold';
        return {
          comp_sku: cp.comp_sku || cp.component_name || cp.name || '',
          name: cp.name || cp.component_name || cp.comp_sku || '',
          metal: metalVal,
          purity: cp.purity || initialBom.fineness || '22K (916)',
          pcs: cp.pcs ?? cp.qty ?? 1,
          weight: weightVal,
          loss_pct: cp.loss_pct ?? 0,
          apply_loss_to_amt: Boolean(cp.apply_loss_to_amt ?? cp.loss_on_amt),
          rate_in: normalizeComponentRateIn(cp.rate_in ?? cp.basis, weightVal, { metal: metalVal }),
          rate: cp.rate ?? 0,
        };
      })
    : [];

  const mouldRows = normalizeMouldRows(initialBom.mould_details);
  const labourRows = normalizeLabourRows(initialBom.labour_bom);

  return {
    ...base,
    ...initialBom,
    id: initialBom.request_no ? null : initialBom.id || null,
    sku: initialBom.sku || '',
    item_name: initialBom.item_name || '',
    design_no: initialBom.design_no || '',
    collection: initialBom.collection || '',
    category: initialBom.category || '',
    metal: initialBom.metal || 'Gold',
    fineness: initialBom.fineness || '22K (916)',
    color: initialBom.color || 'Yellow',
    size: initialBom.size || '',
    gross_wt: initialBom.gross_wt ?? '',
    net_wt: initialBom.net_wt ?? '',
    comp_wt: initialBom.comp_wt ?? '',
    fine_wt: initialBom.fine_wt ?? '',
    wastage_pct: initialBom.wastage_pct ?? '',
    metal_rate_per_g: initialBom.metal_rate_per_g ?? '',
    labour_rate: initialBom.labour_rate ?? '',
    margin_percent: loadedMarginPct ?? '',
    price_override: Boolean(initialBom.price_override ?? snap.price_override ?? isLegacyFixedPrice),
    selling_price: loadedSellingPrice ?? '',
    current_stock: initialBom.current_stock ?? '1',
    stone_bom: stoneRows,
    component_bom: componentRows,
    mould_details: mouldRows,
    labour_bom: labourRows,
    image_slots: imageSlots,
    cad_files: Array.isArray(initialBom.cad_files) ? initialBom.cad_files : [],
    source_design_request_id:
      initialBom.source_design_request_id ||
      (initialBom.id && initialBom.request_no ? initialBom.id : null),
    default_process_ids: Array.isArray(initialBom.default_process_ids)
      ? initialBom.default_process_ids
      : [],
    is_public: initialBom.is_public === undefined ? true : Boolean(initialBom.is_public),
    weight_verified: Boolean(initialBom.weight_verified),
    manual_wt_override: Boolean(initialBom.manual_wt_override),
    assigned_client_id: initialBom.assigned_client_id ? String(initialBom.assigned_client_id) : '',
    assigned_client_code: initialBom.assigned_client_code || '',
    assigned_client_name: initialBom.assigned_client_name || '',
    also_create_inventory: isPopoutDraft
      ? Boolean(initialBom.also_create_inventory)
      : showCreateInventoryOption && !(initialBom.id && !initialBom.request_no),
  };
};

export const SkuBomEditorWorkspace = ({
  mode = 'modal', // 'modal' | 'page' | 'inline'
  initialBom = null,
  draftForm = null,
  showCreateInventoryOption = false,
  onSaved = null,
  onCancel = null,
  onPopOut = null,
  liveFormRef = null,
  showAuditBadge = true,
}) => {
  const { hideCosting, hideValuation } = useModulePermissions('inventory');
  const [form, setForm] = useState(() =>
    hydrateSkuBomForm(draftForm || initialBom, { showCreateInventoryOption })
  );
  const [processes, setProcesses] = useState([]);
  const [clients, setClients] = useState([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [permissionAlert, setPermissionAlert] = useState('');
  const [pickerState, setPickerState] = useState({ open: false, kind: 'image_slot', index: 0 });
  const permAlertTimerRef = useRef(null);

  const isCostingRestricted = Boolean(hideCosting || form.costing_hidden);
  const isValuationRestricted = Boolean(hideValuation || form.valuation_hidden);

  useEffect(() => {
    if (liveFormRef) {
      liveFormRef.current = form;
    }
  }, [form, liveFormRef]);

  useEffect(() => {
    setError('');
    setForm(hydrateSkuBomForm(draftForm || initialBom, { showCreateInventoryOption }));
  }, [initialBom, draftForm, showCreateInventoryOption]);

  useEffect(() => {
    apiRequest('/production/overview')
      .then((res) => {
        if (res.success && Array.isArray(res.processes)) {
          setProcesses(res.processes);
        }
      })
      .catch(() => {});

    apiRequest('/inventory/client-codes')
      .then((res) => {
        if (res.success && Array.isArray(res.clients)) {
          setClients(res.clients);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => () => {
    if (permAlertTimerRef.current) clearTimeout(permAlertTimerRef.current);
  }, []);

  const triggerPermissionBanner = (msg) => {
    setPermissionAlert(msg);
    if (permAlertTimerRef.current) clearTimeout(permAlertTimerRef.current);
    permAlertTimerRef.current = setTimeout(() => setPermissionAlert(''), 5000);
  };

  // Automatic BOM weight rollup unless Manual Weight Override is enabled
  // Gross Wt = Metal Net Wt + Component Wt + ((Total Stone Ct + Total Diamond Ct) / 5)
  useEffect(() => {
    if (form.manual_wt_override) return;
    const calcWt = calculateGrossWeightFromBom({
      net_wt: form.net_wt,
      fineness: form.fineness,
      component_bom: form.component_bom,
      stone_bom: form.stone_bom,
    });
    const hasAnyInput =
      calcWt.net_wt > 0 || calcWt.comp_wt > 0 || calcWt.stone_wt_g > 0;
    if (!hasAnyInput && !form.comp_wt && !form.gross_wt && !form.fine_wt) return;

    setForm((prev) => {
      const nextCompStr = calcWt.comp_wt > 0 ? String(calcWt.comp_wt) : prev.comp_wt ? '0' : prev.comp_wt;
      const nextGrossStr = calcWt.gross_wt > 0 ? String(calcWt.gross_wt) : prev.gross_wt ? '0' : prev.gross_wt;
      const nextFineStr = calcWt.fine_wt > 0 ? String(calcWt.fine_wt) : prev.fine_wt ? '0' : prev.fine_wt;
      if (
        String(prev.comp_wt ?? '') === String(nextCompStr ?? '') &&
        String(prev.gross_wt ?? '') === String(nextGrossStr ?? '') &&
        String(prev.fine_wt ?? '') === String(nextFineStr ?? '')
      ) {
        return prev;
      }
      return {
        ...prev,
        comp_wt: nextCompStr,
        gross_wt: nextGrossStr,
        fine_wt: nextFineStr,
      };
    });
  }, [form.net_wt, form.fineness, form.stone_bom, form.component_bom, form.manual_wt_override]);

  const processExtraItems = useMemo(
    () =>
      (processes || [])
        .filter((p) => p && p.is_active !== false && p.code)
        .map((p, idx) => ({
          id: `proc-${p.id || p.code}`,
          code: p.code,
          label: `${p.code} — ${p.name || p.code}`,
          meta: {
            allowed_loss_pct: p.allowed_loss_pct,
            default_labour_rate: p.default_labour_rate,
            requires_qc: p.requires_qc,
          },
          is_active: true,
          sort_order: Number(p.sequence_order || idx + 1),
        })),
    [processes]
  );

  const totals = useMemo(
    () =>
      computeSkuBomCostTotals({
        net_wt: form.net_wt,
        gross_wt: form.gross_wt,
        fine_wt: form.fine_wt,
        wastage_pct: form.wastage_pct,
        metal_rate_per_g: form.metal_rate_per_g,
        stone_bom: form.stone_bom,
        component_bom: form.component_bom,
        labour_bom: form.labour_bom,
        labour_rate: form.labour_rate,
        margin_percent: form.margin_percent,
        selling_price: form.selling_price,
        price_override: form.price_override,
      }),
    [
      form.net_wt,
      form.gross_wt,
      form.fine_wt,
      form.wastage_pct,
      form.metal_rate_per_g,
      form.stone_bom,
      form.component_bom,
      form.labour_bom,
      form.labour_rate,
      form.margin_percent,
      form.selling_price,
      form.price_override,
    ]
  );

  const packedImages = useMemo(() => packSkuImagesFromSlots(form.image_slots), [form.image_slots]);

  const handleUploadToImageSlot = async (filesInput, targetSlotIdx = null) => {
    const files = Array.from(filesInput || []);
    if (files.length === 0) return;

    if (targetSlotIdx !== null) {
      const f = files[0];
      setUploading(true);
      setError('');
      try {
        const res = await uploadShopFiles({
          files: [f],
          module: 'sku',
          entityRef: form.sku || 'unassigned',
        });
        const uploadedUrl = (res.files || []).map((x) => x.public_url).filter(Boolean)[0] || res.file?.public_url;
        if (uploadedUrl) {
          setForm((prev) => {
            const nextSlots = [...normalizeSkuImageSlots(prev.image_slots)];
            nextSlots[targetSlotIdx] = uploadedUrl;
            return { ...prev, image_slots: nextSlots };
          });
        }
      } catch (err) {
        setError(err.message || 'Image upload failed.');
      } finally {
        setUploading(false);
      }
      return;
    }

    const openSlotsCount = (form.image_slots || []).filter((x) => !x).length;
    if (openSlotsCount === 0) {
      setError(`Maximum ${MAX_SKU_IMAGES} images allowed (1 Main + 4 Additional). Delete or replace a slot first.`);
      return;
    }
    const acceptedFiles = files.slice(0, openSlotsCount);
    setUploading(true);
    setError('');
    try {
      const res = await uploadShopFiles({
        files: acceptedFiles,
        module: 'sku',
        entityRef: form.sku || 'unassigned',
      });
      const urls = (res.files || []).map((x) => x.public_url).filter(Boolean);
      setForm((prev) => {
        const assigned = assignUrlsToOpenImageSlots(prev.image_slots, urls);
        return { ...prev, image_slots: assigned.slots };
      });
      if (files.length > acceptedFiles.length) {
        setNotice(`Uploaded ${acceptedFiles.length} image(s); extra ${files.length - acceptedFiles.length} skipped (5-slot limit).`);
      }
    } catch (err) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadMouldAttachment = async (filesInput, mouldIdx) => {
    const file = filesInput?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const res = await uploadShopFiles({
        files: [file],
        module: 'sku',
        entityRef: form.sku ? `${form.sku}-mould` : 'mould',
      });
      const savedFile = res.file || res.files?.[0];
      if (savedFile?.public_url) {
        setForm((prev) => ({
          ...prev,
          mould_details: prev.mould_details.map((m, i) =>
            i === mouldIdx
              ? {
                  ...m,
                  attachment_url: savedFile.public_url,
                  attachment_name: savedFile.original_name || file.name,
                }
              : m
          ),
        }));
      }
    } catch (err) {
      setError(err.message || 'Failed to upload mould attachment.');
    } finally {
      setUploading(false);
    }
  };

  const addProcessStage = (code) => {
    const clean = String(code || '').toUpperCase().trim();
    if (!clean) return;
    setForm((prev) => {
      const list = Array.isArray(prev.default_process_ids) ? prev.default_process_ids : [];
      if (list.includes(clean)) return prev;
      return { ...prev, default_process_ids: [...list, clean] };
    });
  };

  const moveProcessStage = (idx, delta) => {
    setForm((prev) => {
      const list = [...(prev.default_process_ids || [])];
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= list.length) return prev;
      const tmp = list[idx];
      list[idx] = list[nextIdx];
      list[nextIdx] = tmp;
      return { ...prev, default_process_ids: list };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!form.sku.trim()) {
      setError('SKU code is required.');
      return;
    }
    if (!form.item_name.trim()) {
      setError('Item Name is required.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const endpoint = form.id ? `/inventory/sku-boms/${encodeURIComponent(form.id)}` : '/inventory/sku-boms';
      const method = form.id ? 'PUT' : 'POST';
      const effectiveSellingPrice = Number(totals.catalogue_price || form.selling_price || 0);
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({
          ...form,
          sku: form.sku.toUpperCase().trim(),
          category: form.category || 'Jewellery',
          images: packedImages,
          labour_rate: totals.labour_cost,
          wastage_pct: Number(form.wastage_pct || 0),
          margin_percent: Number(totals.margin_percent || 0),
          margin_amount: Number(totals.margin_amount || 0),
          catalogue_price: effectiveSellingPrice,
          selling_price: effectiveSellingPrice,
          price_override: Boolean(form.price_override),
          weight_verified: Boolean(form.weight_verified),
          is_public: Boolean(form.is_public),
          assigned_client_id: form.assigned_client_id ? Number(form.assigned_client_id) : null,
          assigned_client_code: form.assigned_client_code || null,
          assigned_client_name: form.assigned_client_name || null,
          cost_breakdown_snapshot: {
            metal_base_amount: totals.metal_base_amount,
            metal_wastage_amount: totals.metal_wastage_amount,
            wastage_pct: totals.wastage_pct,
            component_base_amount: totals.component_base_amount,
            component_wastage_amount: totals.component_wastage_amount,
            wastage_amount: totals.wastage_amount,
            metal_cost: totals.metal_cost,
            stone_cost: totals.stone_cost,
            component_cost: totals.component_cost,
            labour_cost: totals.labour_cost,
            total_cost: totals.total_cost,
            margin_percent: totals.margin_percent,
            margin_amount: totals.margin_amount,
            catalogue_price: effectiveSellingPrice,
            price_override: Boolean(form.price_override),
            metalBaseAmount: totals.metalBaseAmount,
            metalWastageAmount: totals.metalWastageAmount,
            componentBaseAmount: totals.componentBaseAmount,
            componentWastageAmount: totals.componentWastageAmount,
            wastageAmount: totals.wastageAmount,
            metalAmount: totals.metalAmount,
            stoneSettingAmount: totals.stoneSettingAmount,
            componentAmount: totals.componentAmount,
            labourAmount: totals.labourAmount,
            totalCost: totals.totalCost,
            marginPercent: totals.marginPercent,
            marginAmount: totals.marginAmount,
            cataloguePrice: effectiveSellingPrice,
            updated_at: new Date().toISOString(),
          },
        }),
      });
      if (res.success) {
        setNotice(`Saved SKU & BOM: ${res.bom?.sku || form.sku.toUpperCase()}`);
        if (onSaved) onSaved(res.bom);
      }
    } catch (err) {
      setError(err.message || 'Failed to save SKU & BOM.');
    } finally {
      setSaving(false);
    }
  };

  const isWide = mode === 'page' || mode === 'inline';

  return (
    <form onSubmit={handleSubmit} className="space-y-5 text-xs">
      {/* Inline Top Toolbar for Inline Mode */}
      {mode === 'inline' && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-700" />
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                {form.id ? `Edit SKU & BOM: ${form.sku}` : 'Create SKU & BOM'}
              </h2>
              <p className="text-[11px] text-neutral-500">
                Single shared Master-driven SKU &amp; BOM • Focus dropdown &amp; press <kbd className="px-1 py-0.5 bg-neutral-100 border border-neutral-200 rounded font-mono text-[10px]">Insert</kbd>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onPopOut && (
              <button
                type="button"
                onClick={() => onPopOut(form)}
                className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Open Full Page</span>
              </button>
            )}
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(createEmptySkuBomForm({ showCreateInventoryOption }))}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 text-neutral-600 hover:bg-neutral-50 cursor-pointer"
              >
                Clear / New SKU
              </button>
            )}
          </div>
        </div>
      )}

      {permissionAlert && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 flex items-center justify-between gap-2 font-medium"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-700" />
            <span>{permissionAlert}</span>
          </span>
          <button type="button" onClick={() => setPermissionAlert('')} className="text-rose-500 hover:text-rose-800 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-rose-500 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-600 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* SECTION 1: Identity, Master Specs & Weights */}
      <div className="bg-neutral-50/60 border border-neutral-200 rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-neutral-900">1. SKU Identity, Master Attributes &amp; Weights</h4>
          <span className="text-[11px] text-neutral-500">
            Lookup fields are strictly Master-backed (focus dropdown &amp; press Insert)
          </span>
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 ${isWide ? 'lg:grid-cols-4' : 'md:grid-cols-3'} gap-3`}>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">SKU Code *</label>
            <input
              required
              value={form.sku}
              onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value.toUpperCase() }))}
              placeholder="e.g. JWL-1042"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono uppercase focus:outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Item Name *</label>
            <input
              required
              value={form.item_name}
              onChange={(e) => setForm((p) => ({ ...p, item_name: e.target.value }))}
              placeholder="e.g. 22K Kundan Pendant"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Design No</label>
            <input
              value={form.design_no}
              onChange={(e) => setForm((p) => ({ ...p, design_no: e.target.value }))}
              placeholder="e.g. D-201"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Item Type / Sub-Category *</label>
            <MasterSelect
              moduleKey="inventory"
              masterType="jewellery_subcategory"
              masterLabel="Item Type / Sub-Category"
              required
              value={form.category}
              onChange={(val) => setForm((p) => ({ ...p, category: val }))}
              onPermissionDenied={triggerPermissionBanner}
              placeholder="Select Item Type..."
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal *</label>
            <MasterSelect
              moduleKey="inventory"
              masterType="metal_type"
              masterLabel="Metal Master"
              value={form.metal}
              onChange={(val) => setForm((p) => ({ ...p, metal: val }))}
              onPermissionDenied={triggerPermissionBanner}
              placeholder="Select Metal"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Purity / Fineness *</label>
            <MasterSelect
              moduleKey="inventory"
              masterType="purity"
              masterLabel="Purity Master"
              value={form.fineness}
              onChange={(val) => setForm((p) => ({ ...p, fineness: val }))}
              onPermissionDenied={triggerPermissionBanner}
              placeholder="Select Purity"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal Color</label>
            <MasterSelect
              moduleKey="inventory"
              masterType="metal_color"
              masterLabel="Metal Color Master"
              value={form.color}
              onChange={(val) => setForm((p) => ({ ...p, color: val }))}
              onPermissionDenied={triggerPermissionBanner}
              placeholder="Select Metal Color"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Size / Measurement</label>
            <input
              value={form.size}
              onChange={(e) => setForm((p) => ({ ...p, size: e.target.value }))}
              placeholder="e.g. 16 / 23 mm"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-medium text-neutral-600">Net Wt (g)</label>
              <ScaleReadButton
                currentValue={form.net_wt}
                onWeight={(w) => setForm((p) => ({ ...p, net_wt: w, weight_verified: true }))}
              />
            </div>
            <input
              type="number"
              step="0.001"
              value={form.net_wt}
              onChange={(e) => setForm((p) => ({ ...p, net_wt: e.target.value }))}
              placeholder="0.000"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Comp Wt (g)</label>
            <input
              type="number"
              step="0.001"
              value={form.comp_wt}
              readOnly={!form.manual_wt_override}
              onChange={(e) => setForm((p) => ({ ...p, comp_wt: e.target.value }))}
              placeholder="0.000"
              className={`w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono ${
                form.manual_wt_override ? 'bg-white' : 'bg-neutral-100 text-neutral-700'
              }`}
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-medium text-neutral-600">
                Gross Wt (g) {!form.manual_wt_override && <span className="text-[9px] text-amber-700 font-normal">(Auto)</span>}
              </label>
              {form.manual_wt_override && (
                <ScaleReadButton
                  currentValue={form.gross_wt}
                  onWeight={(w) => setForm((p) => ({ ...p, gross_wt: w, weight_verified: true, manual_wt_override: true }))}
                />
              )}
            </div>
            <input
              type="number"
              step="0.001"
              value={form.gross_wt}
              readOnly={!form.manual_wt_override}
              onChange={(e) => {
                if (!form.manual_wt_override) return;
                setForm((p) => ({ ...p, gross_wt: e.target.value }));
              }}
              placeholder="0.000"
              title="Gross Wt = Metal Net Wt + Component Wt + ((Stone + Diamond Ct) / 5)"
              className={`w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono ${
                form.manual_wt_override ? 'bg-white' : 'bg-neutral-100 text-neutral-700 cursor-not-allowed'
              }`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Fine Wt (g)</label>
            <input
              type="number"
              step="0.001"
              value={form.fine_wt}
              readOnly={!form.manual_wt_override}
              onChange={(e) => setForm((p) => ({ ...p, fine_wt: e.target.value }))}
              placeholder="0.000"
              className={`w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono ${
                form.manual_wt_override ? 'bg-white' : 'bg-neutral-100 text-neutral-700'
              }`}
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Wastage %</label>
            <input
              type="number"
              step="0.01"
              value={form.wastage_pct}
              onChange={(e) => setForm((p) => ({ ...p, wastage_pct: e.target.value }))}
              placeholder="0.0"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal Rate / g</label>
            <input
              type="number"
              value={form.metal_rate_per_g}
              onChange={(e) => setForm((p) => ({ ...p, metal_rate_per_g: e.target.value }))}
              placeholder="e.g. 7200"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">
              Catalogue / Selling Price
            </label>
            <input
              type="number"
              value={form.price_override ? form.selling_price : (totals.catalogue_price || '')}
              disabled={isValuationRestricted}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  selling_price: e.target.value,
                  price_override: e.target.value !== '',
                }))
              }
              placeholder="0"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono disabled:bg-neutral-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Collection / Line</label>
            <input
              value={form.collection}
              onChange={(e) => setForm((p) => ({ ...p, collection: e.target.value }))}
              placeholder="e.g. Bridal Polki"
              className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[11px]">
          <label className="inline-flex items-center gap-2 font-medium text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.weight_verified)}
              onChange={(e) => setForm((p) => ({ ...p, weight_verified: e.target.checked }))}
              className="accent-amber-700"
            />
            <span>Weights explicitly verified (shows 0.00g when weight is zero)</span>
          </label>
          <label className="inline-flex items-center gap-2 font-medium text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.manual_wt_override)}
              onChange={(e) => setForm((p) => ({ ...p, manual_wt_override: e.target.checked }))}
              className="accent-amber-700"
            />
            <span>Manual Weight Override (disable auto Gross/Comp/Fine calculation)</span>
          </label>
        </div>
      </div>

      {/* SECTION 2: Multi-Image Gallery (5 Slots: 1 Primary Main + 4 Additional) */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
              <ImagePlus className="w-4 h-4 text-amber-700" />
              <span>2. Multi-Image Gallery (1 Primary Main + 4 Additional = 5 Slots)</span>
            </h4>
            <p className="text-[11px] text-neutral-500">
              Synced with tenant Google Drive / Cloud Storage (`shops/shop_&lt;id&gt;/sku/{form.sku || 'unassigned'}`). Inherited by Design Master cards &amp; Production Job Cards.
            </p>
          </div>
          <label className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading...' : 'Batch Upload (Fill Open Slots)'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              onChange={(e) => {
                handleUploadToImageSlot(e.target.files, null);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {IMAGE_SLOT_LABELS.map((slotLabel, idx) => {
            const url = (form.image_slots || [])[idx] || '';
            const isPrimary = idx === 0;
            return (
              <div
                key={idx}
                data-sku-image-slot={idx}
                className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-colors ${
                  isPrimary
                    ? 'border-amber-400 bg-amber-50/40 ring-1 ring-amber-200'
                    : 'border-neutral-200 bg-neutral-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold truncate ${
                      isPrimary
                        ? 'bg-amber-700 text-white'
                        : 'bg-white border border-neutral-200 text-neutral-600'
                    }`}
                  >
                    {isPrimary ? 'Main (Primary)' : `Extra #${idx}`}
                  </span>
                  {url && !isPrimary && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          image_slots: promoteImageSlotToMain(p.image_slots, idx),
                        }))
                      }
                      title="Set as Main (Primary) Image"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-semibold cursor-pointer"
                    >
                      <Star className="w-2.5 h-2.5" /> Set Main
                    </button>
                  )}
                </div>

                <div className="h-28 rounded-lg bg-white border border-neutral-200 flex items-center justify-center overflow-hidden p-1">
                  {url ? (
                    <img
                      src={resolveMediaUrl(url)}
                      alt={slotLabel}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-neutral-400 text-center px-2">
                      Empty Slot ({slotLabel})
                    </span>
                  )}
                </div>

                {url ? (
                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            image_slots: swapImageSlots(p.image_slots, idx, idx - 1),
                          }))
                        }
                        title="Move Left"
                        className="p-1 rounded border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === MAX_SKU_IMAGES - 1}
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            image_slots: swapImageSlots(p.image_slots, idx, idx + 1),
                          }))
                        }
                        title="Move Right"
                        className="p-1 rounded border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          image_slots: p.image_slots.map((val, i) => (i === idx ? '' : val)),
                        }))
                      }
                      title="Delete slot image"
                      className="px-2 py-1 rounded border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <label className="flex-1 py-1.5 px-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[10px] font-medium text-center cursor-pointer inline-flex items-center justify-center gap-1">
                      <Upload className="w-3 h-3" /> Upload
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploading}
                        onChange={(e) => {
                          handleUploadToImageSlot(e.target.files, idx);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setPickerState({ open: true, kind: 'image_slot', index: idx })}
                      className="py-1.5 px-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      title="Pick from Files Vault"
                    >
                      <FolderOpen className="w-3 h-3 text-amber-700" /> Files
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 3: Process Sequence (Master-Driven + Quick-Create) */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-neutral-900">3. Default Process Sequence</h4>
            <p className="text-[11px] text-neutral-500">
              Select strictly from Process Sequence Master (focus dropdown &amp; press Insert).
            </p>
          </div>
          <div className="w-full sm:w-72">
            <MasterSelect
              moduleKey="production"
              masterType="process_code"
              masterLabel="Process Sequence"
              extraItems={processExtraItems}
              clearAfterSelect
              value=""
              onChange={(code) => addProcessStage(code)}
              onPermissionDenied={triggerPermissionBanner}
              placeholder="Add Process Stage..."
            />
          </div>
        </div>

        {(form.default_process_ids || []).length === 0 ? (
          <div className="p-3 rounded-xl bg-neutral-50 border border-dashed border-neutral-200 text-center text-neutral-400">
            No default process sequence stages selected yet. Pick stages from the dropdown above.
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {(form.default_process_ids || []).map((code, idx) => (
              <div
                key={`${code}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-mono font-semibold"
              >
                <span className="text-[10px] text-amber-700">{idx + 1}.</span>
                <span>{code}</span>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveProcessStage(idx, -1)}
                  className="text-neutral-500 hover:text-neutral-900 disabled:opacity-30 cursor-pointer"
                  title="Move Earlier"
                >
                  &lt;
                </button>
                <button
                  type="button"
                  disabled={idx === (form.default_process_ids || []).length - 1}
                  onClick={() => moveProcessStage(idx, 1)}
                  className="text-neutral-500 hover:text-neutral-900 disabled:opacity-30 cursor-pointer"
                  title="Move Later"
                >
                  &gt;
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      default_process_ids: p.default_process_ids.filter((_, i) => i !== idx),
                    }))
                  }
                  className="text-rose-600 hover:text-rose-800 cursor-pointer ml-0.5"
                  title="Remove Stage"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION 4: Stone / Diamond BOM (Compact Excel-Style Single-Row Table) */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-700" />
            <span>4. Stone / Diamond BOM ({(form.stone_bom || []).length})</span>
          </h4>
          <button
            type="button"
            onClick={() =>
              setForm((p) => ({
                ...p,
                stone_bom: [
                  ...(p.stone_bom || []),
                  {
                    stone_sku: '',
                    shape: 'Round Brilliant',
                    color: 'G-H',
                    quality: 'VVS1',
                    setting_type: 'Prong',
                    pcs: 1,
                    wt_per_pcs: 0,
                    total_ct: 0,
                    rate_per_ct: 0,
                    setting_rate: 0,
                  },
                ],
              }))
            }
            className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Stone Row
          </button>
        </div>

        {(form.stone_bom || []).length === 0 ? (
          <div className="p-3 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
            No stone rows added yet. Click &ldquo;Add Stone Row&rdquo; to select from Stone / Diamond Master.
          </div>
        ) : (
          <div className="overflow-x-auto border border-neutral-200 rounded-xl bg-white" data-testid="stone-bom-table-wrap">
            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
              <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wide text-neutral-600">
                <tr>
                  <th className="py-1.5 px-2 min-w-[165px]">Stone / Diamond</th>
                  <th className="py-1.5 px-2 min-w-[115px]">Shape</th>
                  <th className="py-1.5 px-2 min-w-[95px]">Color</th>
                  <th className="py-1.5 px-2 min-w-[95px]">Clarity</th>
                  <th className="py-1.5 px-2 min-w-[115px]">Setting Type</th>
                  <th className="py-1.5 px-2 w-16 text-right">Pcs</th>
                  <th className="py-1.5 px-2 w-20 text-right">Wt/Pc (ct)</th>
                  <th className="py-1.5 px-2 w-20 text-right">Total Ct</th>
                  <th className="py-1.5 px-2 w-24 text-right">Rate / Ct</th>
                  <th className="py-1.5 px-2 w-24 text-right">Setting Rate</th>
                  <th className="py-1.5 px-2 min-w-[85px] text-right">Amount</th>
                  <th className="py-1.5 px-2 w-12 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(form.stone_bom || []).map((st, idx) => {
                  const rowAmount = computeStoneLineAmount(st);
                  return (
                    <tr key={idx} className="hover:bg-amber-50/30">
                      <td className="py-1 px-1.5 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="stone_master"
                          masterLabel="Stone / Diamond Master"
                          value={st.stone_sku || ''}
                          onChange={(code, item) => {
                            const meta = item?.meta || {};
                            const nextWt =
                              meta.wt_per_pcs !== undefined && Number(meta.wt_per_pcs) > 0
                                ? Number(meta.wt_per_pcs)
                                : Number(st.wt_per_pcs || 0);
                            const nextPcs = Number(st.pcs || 1);
                            const nextRateCt =
                              meta.rate_per_ct !== undefined && Number(meta.rate_per_ct) > 0
                                ? Number(meta.rate_per_ct)
                                : meta.setting_rate !== undefined && Number(meta.setting_rate) > 0
                                ? Number(meta.setting_rate)
                                : Number(st.rate_per_ct || 0);
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      stone_sku: code,
                                      shape: meta.shape || x.shape || 'Round Brilliant',
                                      color: meta.color || x.color || 'G',
                                      quality: meta.quality || x.quality || 'VVS1',
                                      wt_per_pcs: nextWt,
                                      total_ct: Number((nextPcs * nextWt).toFixed(3)),
                                      rate_per_ct: nextRateCt,
                                    }
                                  : x
                              ),
                            }));
                          }}
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Stone..."
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="stone_shape"
                          masterLabel="Stone Shape Master"
                          value={st.shape || ''}
                          onChange={(val) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, shape: val } : x)),
                            }))
                          }
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Shape"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="stone_color"
                          masterLabel="Stone Color Master"
                          value={st.color || ''}
                          onChange={(val) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, color: val } : x)),
                            }))
                          }
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Color"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="stone_clarity"
                          masterLabel="Stone Clarity Master"
                          value={st.quality || ''}
                          onChange={(val) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, quality: val } : x)),
                            }))
                          }
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Clarity"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="production"
                          masterType="setting_type"
                          masterLabel="Setting Type Master"
                          value={st.setting_type || ''}
                          onChange={(val) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, setting_type: val } : x)),
                            }))
                          }
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Setting"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <input
                          type="number"
                          min="0"
                          value={st.pcs ?? 1}
                          onChange={(e) => {
                            const pcs = Number(e.target.value || 0);
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) =>
                                i === idx
                                  ? { ...x, pcs, total_ct: Number((pcs * Number(x.wt_per_pcs || 0)).toFixed(3)) }
                                  : x
                              ),
                            }));
                          }}
                          className="w-16 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <input
                          type="number"
                          step="0.001"
                          value={st.wt_per_pcs ?? 0}
                          onChange={(e) => {
                            const w = Number(e.target.value || 0);
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) =>
                                i === idx
                                  ? { ...x, wt_per_pcs: w, total_ct: Number((Number(x.pcs || 0) * w).toFixed(3)) }
                                  : x
                              ),
                            }));
                          }}
                          className="w-20 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <input
                          type="number"
                          step="0.001"
                          value={st.total_ct ?? 0}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) =>
                                i === idx ? { ...x, total_ct: e.target.value } : x
                              ),
                            }))
                          }
                          className="w-20 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <input
                          type="number"
                          step="0.01"
                          value={st.rate_per_ct ?? 0}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) =>
                                i === idx ? { ...x, rate_per_ct: e.target.value } : x
                              ),
                            }))
                          }
                          className="w-24 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle">
                        <input
                          type="number"
                          step="0.01"
                          value={st.setting_rate ?? 0}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.map((x, i) =>
                                i === idx ? { ...x, setting_rate: e.target.value } : x
                              ),
                            }))
                          }
                          className="w-24 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-2 align-middle text-right font-mono font-semibold text-neutral-900">
                        ₹{rowAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-1 px-1.5 align-middle text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              stone_bom: p.stone_bom.filter((_, i) => i !== idx),
                            }))
                          }
                          title="Delete stone row"
                          className="w-7 h-[30px] rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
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

      {/* SECTION 5: Component BOM (Compact Excel-Style Single-Row Table) */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
            <Boxes className="w-4 h-4 text-amber-700" />
            <span>5. Component BOM ({(form.component_bom || []).length})</span>
          </h4>
          <button
            type="button"
            onClick={() =>
              setForm((p) => ({
                ...p,
                component_bom: [
                  ...(p.component_bom || []),
                  {
                    comp_sku: '',
                    name: '',
                    metal: p.metal || 'Gold',
                    purity: p.fineness || '22K (916)',
                    pcs: 1,
                    weight: 0,
                    loss_pct: 0,
                    apply_loss_to_amt: false,
                    rate_in: 'WEIGHT_G',
                    rate: 0,
                  },
                ],
              }))
            }
            className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Component Row
          </button>
        </div>

        {(form.component_bom || []).length === 0 ? (
          <div className="p-3 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
            No component rows added yet. Click &ldquo;Add Component Row&rdquo; to select from Component Master.
          </div>
        ) : (
          <div className="overflow-x-auto border border-neutral-200 rounded-xl bg-white" data-testid="component-bom-table-wrap">
            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
              <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wide text-neutral-600">
                <tr>
                  <th className="py-1.5 px-1.5 min-w-[145px]">Component</th>
                  <th className="py-1.5 px-1.5 min-w-[90px]">Metal</th>
                  <th className="py-1.5 px-1.5 min-w-[100px]">Purity</th>
                  <th className="py-1.5 px-1.5 w-16 text-right">Pcs / Qty</th>
                  <th className="py-1.5 px-1.5 w-16 text-right">Wt (g)</th>
                  <th className="py-1.5 px-1.5 w-14 text-right">Loss %</th>
                  <th className="py-1.5 px-1.5 w-16 text-center" title="Include Loss % in component Amount calculation">Loss on Amt</th>
                  <th className="py-1.5 px-1.5 min-w-[95px]">Rate In</th>
                  <th className="py-1.5 px-1.5 w-20 text-right">Rate</th>
                  <th className="py-1.5 px-1.5 min-w-[75px] text-right">Amount</th>
                  <th className="py-1.5 px-1.5 w-9 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(form.component_bom || []).map((cp, idx) => {
                  const activeRateIn = normalizeComponentRateIn(cp.rate_in ?? cp.basis, cp.weight ?? cp.wt, cp);
                  const rowAmt = computeComponentLineAmount({ ...cp, rate_in: activeRateIn });
                  return (
                    <tr key={idx} className="hover:bg-amber-50/30">
                      <td className="py-1 px-1 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="component_master"
                          masterLabel="Component Master"
                          value={cp.comp_sku || cp.name || ''}
                          onChange={(code, item) => {
                            const meta = item?.meta || {};
                            const nextWeight =
                              meta.weight !== undefined && Number(meta.weight) > 0
                                ? Number(meta.weight)
                                : Number(cp.weight || 0);
                            const nextMetal = meta.metal || cp.metal || form.metal || 'Gold';
                            const nextRateIn = normalizeComponentRateIn(
                              meta.rate_in || meta.default_unit || cp.rate_in,
                              nextWeight,
                              { metal: nextMetal }
                            );
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      comp_sku: code,
                                      name: item?.label || code,
                                      metal: nextMetal,
                                      purity: meta.purity || x.purity || p.fineness || '22K (916)',
                                      weight: nextWeight,
                                      rate_in: nextRateIn,
                                      rate:
                                        meta.rate !== undefined && Number(meta.rate) > 0
                                          ? Number(meta.rate)
                                          : Number(x.rate || 0),
                                    }
                                  : x
                              ),
                            }));
                          }}
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Component..."
                        />
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="metal_type"
                          masterLabel="Metal Master"
                          value={cp.metal || ''}
                          onChange={(val) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, metal: val } : x)),
                            }))
                          }
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Metal"
                        />
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <MasterSelect
                          compact
                          moduleKey="inventory"
                          masterType="purity"
                          masterLabel="Purity Master"
                          value={cp.purity || ''}
                          onChange={(val) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) => (i === idx ? { ...x, purity: val } : x)),
                            }))
                          }
                          onPermissionDenied={triggerPermissionBanner}
                          placeholder="Purity"
                        />
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <input
                          type="number"
                          min="0"
                          value={cp.pcs ?? 1}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx ? { ...x, pcs: Number(e.target.value || 0) } : x
                              ),
                            }))
                          }
                          className="w-16 h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <input
                          type="number"
                          step="0.001"
                          value={cp.weight ?? 0}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx ? { ...x, weight: Number(e.target.value || 0) } : x
                              ),
                            }))
                          }
                          className="w-18 h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <input
                          type="number"
                          step="0.01"
                          value={cp.loss_pct ?? 0}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx ? { ...x, loss_pct: Number(e.target.value || 0) } : x
                              ),
                            }))
                          }
                          className="w-14 h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1 align-middle text-center">
                        <input
                          type="checkbox"
                          aria-label={`Apply Loss % to Component Amount Row ${idx + 1}`}
                          title="Include Loss % in component Amount (unchecked = weight/audit tracking only)"
                          checked={Boolean(cp.apply_loss_to_amt ?? cp.loss_on_amt)}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx ? { ...x, apply_loss_to_amt: e.target.checked } : x
                              ),
                            }))
                          }
                          className="w-4 h-4 accent-amber-700 cursor-pointer align-middle"
                        />
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <select
                          aria-label={`Component Rate In Row ${idx + 1}`}
                          value={activeRateIn}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx ? { ...x, rate_in: e.target.value } : x
                              ),
                            }))
                          }
                          className="w-full h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-[11px]"
                        >
                          {COMPONENT_RATE_IN_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1 px-1 align-middle">
                        <input
                          type="number"
                          step="0.01"
                          value={cp.rate ?? 0}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.map((x, i) =>
                                i === idx ? { ...x, rate: Number(e.target.value || 0) } : x
                              ),
                            }))
                          }
                          className="w-20 h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                        />
                      </td>
                      <td className="py-1 px-1.5 align-middle text-right font-mono font-semibold text-neutral-900">
                        {isCostingRestricted ? '•••' : `₹${rowAmt.toLocaleString('en-IN')}`}
                      </td>
                      <td className="py-1 px-1 align-middle text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              component_bom: p.component_bom.filter((_, i) => i !== idx),
                            }))
                          }
                          title="Delete component row"
                          className="w-7 h-[30px] rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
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

      {/* SECTION 6: Die / Mould Details (Compact Excel-Style Single-Row Table) */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
              <Hammer className="w-4 h-4 text-amber-700" />
              <span>6. Die / Mould Details ({(form.mould_details || []).length})</span>
            </h4>
            <p className="text-[11px] text-neutral-500">
              Link multiple Die / Mould Masters with type, cavity pcs, wax weight, metal/alloy, notes &amp; optional attachment.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setForm((p) => ({
                ...p,
                mould_details: [
                  ...(p.mould_details || []),
                  {
                    mould_no: '',
                    mould_type: 'Rubber',
                    pcs: 1,
                    wax_wt: '',
                    metal: p.metal || 'Gold',
                    notes: '',
                    attachment_url: '',
                    attachment_name: '',
                  },
                ],
              }))
            }
            className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Mould Row
          </button>
        </div>

        {(form.mould_details || []).length === 0 ? (
          <div className="p-3 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
            No dies or moulds attached yet. Click &ldquo;Add Mould Row&rdquo; to select from Die / Mould Master.
          </div>
        ) : (
          <div className="overflow-x-auto border border-neutral-200 rounded-xl bg-white" data-testid="mould-details-table-wrap">
            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
              <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wide text-neutral-600">
                <tr>
                  <th className="py-1.5 px-2 min-w-[180px]">Mould No</th>
                  <th className="py-1.5 px-2 min-w-[120px]">Type</th>
                  <th className="py-1.5 px-2 w-16 text-right">Pcs</th>
                  <th className="py-1.5 px-2 w-24 text-right">Wax Wt (g)</th>
                  <th className="py-1.5 px-2 min-w-[115px]">Metal</th>
                  <th className="py-1.5 px-2 min-w-[180px]">Notes</th>
                  <th className="py-1.5 px-2 w-24 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(form.mould_details || []).map((md, idx) => (
                  <tr key={idx} className="hover:bg-amber-50/30">
                    <td className="py-1 px-1.5 align-middle">
                      <MasterSelect
                        compact
                        moduleKey="production"
                        masterType="die_mould"
                        masterLabel="Die / Mould Master"
                        displayCodeWithLabel
                        value={md.mould_no || ''}
                        onChange={(code, item) => {
                          const meta = item?.meta || {};
                          setForm((p) => ({
                            ...p,
                            mould_details: p.mould_details.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    mould_no: code,
                                    mould_type: meta.mould_type || x.mould_type || 'Rubber',
                                    pcs: meta.pcs ? Number(meta.pcs) : x.pcs || 1,
                                    wax_wt:
                                      meta.wax_wt !== undefined && meta.wax_wt !== ''
                                        ? meta.wax_wt
                                        : x.wax_wt,
                                    metal: meta.metal || x.metal || p.metal || 'Gold',
                                    notes: meta.notes || x.notes || '',
                                  }
                                : x
                            ),
                          }));
                        }}
                        onPermissionDenied={triggerPermissionBanner}
                        placeholder="Mould No..."
                      />
                    </td>
                    <td className="py-1 px-1.5 align-middle">
                      <select
                        value={md.mould_type || 'Rubber'}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            mould_details: p.mould_details.map((x, i) =>
                              i === idx ? { ...x, mould_type: e.target.value } : x
                            ),
                          }))
                        }
                        className="w-full h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-[11px]"
                      >
                        {MOULD_TYPE_OPTIONS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1 px-1.5 align-middle">
                      <input
                        type="number"
                        min="1"
                        value={md.pcs ?? 1}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            mould_details: p.mould_details.map((x, i) =>
                              i === idx ? { ...x, pcs: e.target.value } : x
                            ),
                          }))
                        }
                        className="w-16 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                      />
                    </td>
                    <td className="py-1 px-1.5 align-middle">
                      <input
                        type="number"
                        step="0.001"
                        value={md.wax_wt ?? ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            mould_details: p.mould_details.map((x, i) =>
                              i === idx ? { ...x, wax_wt: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="0.000"
                        className="w-24 h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                      />
                    </td>
                    <td className="py-1 px-1.5 align-middle">
                      <MasterSelect
                        compact
                        moduleKey="inventory"
                        masterType="metal_type"
                        masterLabel="Metal Master"
                        value={md.metal || ''}
                        onChange={(val) =>
                          setForm((p) => ({
                            ...p,
                            mould_details: p.mould_details.map((x, i) =>
                              i === idx ? { ...x, metal: val } : x
                            ),
                          }))
                        }
                        onPermissionDenied={triggerPermissionBanner}
                        placeholder="Metal"
                      />
                    </td>
                    <td className="py-1 px-1.5 align-middle">
                      <input
                        type="text"
                        value={md.notes || ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            mould_details: p.mould_details.map((x, i) =>
                              i === idx ? { ...x, notes: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Cavity / mould notes"
                        className="w-full h-[30px] px-2 py-1 bg-white border border-neutral-200 rounded-lg text-[11px]"
                      />
                    </td>
                    <td className="py-1 px-1.5 align-middle">
                      <div className="flex items-center justify-center gap-1">
                        <label
                          title={
                            md.attachment_url
                              ? `Attached: ${md.attachment_name || md.attachment_url} (click to replace)`
                              : 'Upload mould attachment'
                          }
                          className={`w-7 h-[30px] rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                            md.attachment_url
                              ? 'border-amber-400 bg-amber-50 text-amber-800'
                              : 'border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600'
                          }`}
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <input
                            type="file"
                            accept="image/*,.pdf,.3dm,.stl,.obj"
                            onChange={(e) => {
                              handleUploadMouldAttachment(e.target.files, idx);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setPickerState({ open: true, kind: 'mould_attach', index: idx })}
                          title="Pick mould attachment from Files"
                          className="w-7 h-[30px] rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-amber-700 inline-flex items-center justify-center cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              mould_details: p.mould_details.filter((_, i) => i !== idx),
                            }))
                          }
                          title="Delete mould row"
                          className="w-7 h-[30px] rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 7 & STOREFRONT SPLIT ROW: Labour Type Breakdown (Left 7) + Public / Catalogue Visibility (Right 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start" data-testid="sku-labour-storefront-split">
        <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-amber-700" />
                <span>7. Labour Type Breakdown ({(form.labour_bom || []).length})</span>
              </h4>
              <p className="text-[11px] text-neutral-500">
                Select charges from Labour Type Master. Total automatically rolls into BOM Labour Cost.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  labour_bom: [
                    ...(p.labour_bom || []),
                    { labour_type: '', basis: 'FIXED', rate: 0 },
                  ],
                }))
              }
              className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Labour Row
            </button>
          </div>

          {(form.labour_bom || []).length === 0 ? (
            <div className="p-3 rounded-xl bg-neutral-50 border border-dashed border-neutral-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-neutral-500">
                {Number(form.labour_rate || 0) > 0
                  ? `Using legacy flat labour amount: ₹${Number(form.labour_rate).toLocaleString('en-IN')}. Add structured Labour Type rows to override.`
                  : 'No structured labour charge rows yet. Click "Add Labour Row" to pick from Labour Type Master.'}
              </span>
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-neutral-600 font-medium">Flat Fallback Rate:</label>
                <input
                  type="number"
                  value={form.labour_rate}
                  onChange={(e) => setForm((p) => ({ ...p, labour_rate: e.target.value }))}
                  placeholder="0"
                  className="w-28 h-[30px] px-2.5 py-1 bg-white border border-neutral-200 rounded-lg font-mono text-[11px]"
                />
              </div>
            </div>
          ) : (() => {
            const totalStoneCt = (form.stone_bom || []).reduce(
              (s, st) => s + (Number(st?.total_ct || 0) || Number(st?.pcs || 0) * Number(st?.wt_per_pcs || 0)),
              0
            );
            return (
              <div className="overflow-x-auto border border-neutral-200 rounded-xl bg-white" data-testid="labour-bom-table-wrap">
                <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wide text-neutral-600">
                    <tr>
                      <th className="py-1.5 px-1.5 min-w-[155px]">Labour Type</th>
                      <th className="py-1.5 px-1.5 min-w-[105px]">Rate In</th>
                      <th className="py-1.5 px-1.5 w-20 text-right">Rate</th>
                      <th className="py-1.5 px-1.5 min-w-[75px] text-right">Amount</th>
                      <th className="py-1.5 px-1.5 w-10 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(form.labour_bom || []).map((lb, idx) => {
                      const rowAmt = computeLabourLineAmount(lb, {
                        pcs: 1,
                        net_wt: form.net_wt,
                        gross_wt: form.gross_wt,
                        fine_wt: form.fine_wt,
                        stone_ct: totalStoneCt,
                        metal_cost: totals.metal_cost,
                      });
                      const curBasis = String(lb.basis || 'FIXED').toUpperCase();
                      const hasExtraBasis =
                        curBasis && !LABOUR_BASIS_OPTIONS.some((o) => o.value === curBasis);
                      return (
                        <tr key={idx} className="hover:bg-amber-50/30">
                          <td className="py-1 px-1 align-middle">
                            <MasterSelect
                              compact
                              moduleKey="production"
                              masterType="labour_type"
                              masterLabel="Labour Type Master"
                              value={lb.labour_type || ''}
                              onChange={(code, item) => {
                                const meta = item?.meta || {};
                                setForm((p) => ({
                                  ...p,
                                  labour_bom: p.labour_bom.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          labour_type: code,
                                          basis: meta.basis || x.basis || 'FIXED',
                                          rate:
                                            meta.default_rate !== undefined && Number(meta.default_rate) > 0
                                              ? Number(meta.default_rate)
                                              : Number(x.rate || 0),
                                        }
                                      : x
                                  ),
                                }));
                              }}
                              onPermissionDenied={triggerPermissionBanner}
                              placeholder="Select Labour Type..."
                            />
                          </td>
                          <td className="py-1 px-1 align-middle">
                            <select
                              aria-label={`Labour Rate In Row ${idx + 1}`}
                              value={curBasis}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  labour_bom: p.labour_bom.map((x, i) =>
                                    i === idx ? { ...x, basis: e.target.value } : x
                                  ),
                                }))
                              }
                              className="w-full h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-[11px]"
                            >
                              {LABOUR_BASIS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                              {hasExtraBasis && <option value={curBasis}>{curBasis}</option>}
                            </select>
                          </td>
                          <td className="py-1 px-1 align-middle">
                            <input
                              type="number"
                              step="0.01"
                              value={lb.rate ?? 0}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  labour_bom: p.labour_bom.map((x, i) =>
                                    i === idx ? { ...x, rate: Number(e.target.value || 0) } : x
                                  ),
                                }))
                              }
                              className="w-20 h-[30px] px-1.5 py-1 bg-white border border-neutral-200 rounded-lg text-right font-mono text-[11px]"
                            />
                          </td>
                          <td className="py-1 px-1.5 align-middle text-right font-mono font-semibold text-neutral-900">
                            {isCostingRestricted ? '•••' : `₹${rowAmt.toLocaleString('en-IN')}`}
                          </td>
                          <td className="py-1 px-1 align-middle text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  labour_bom: p.labour_bom.filter((_, i) => i !== idx),
                                }))
                              }
                              title="Delete labour row"
                              className="w-7 h-[30px] rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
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
            );
          })()}
        </div>

        {/* Right 5 cols: Public on Storefront & Shared Public Catalogues */}
        <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-2xl p-4 space-y-3" data-testid="sku-storefront-visibility-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-semibold text-neutral-900 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_public !== false}
                onChange={(e) => setForm((p) => ({ ...p, is_public: e.target.checked }))}
                className="accent-amber-700"
              />
              <span>Public on Storefront &amp; Shared Public Catalogues</span>
            </label>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                form.is_public !== false
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {form.is_public !== false ? 'Public SKU' : 'Private / Exclusive SKU'}
            </span>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-neutral-600 mb-1">
              Assigned Client Code (Exclusive Design)
            </label>
            <select
              value={form.assigned_client_id || ''}
              onChange={(e) => {
                const cid = e.target.value;
                const match = clients.find((c) => String(c.id) === cid);
                setForm((p) => ({
                  ...p,
                  assigned_client_id: cid,
                  assigned_client_code: match?.client_code || '',
                  assigned_client_name: match?.full_name || '',
                  is_public: cid ? false : true,
                }));
              }}
              className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white font-mono text-xs"
            >
              <option value="">None (General Store Catalogue)</option>
              {clients.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.client_code}
                </option>
              ))}
            </select>
          </div>

          <p className="text-[11px] text-neutral-500 leading-relaxed">
            {form.is_public !== false
              ? 'Visible on your online storefront and shared public catalogues at the Catalogue Selling Price below (internal costs & margins are never exposed).'
              : 'Restricted strictly to the assigned anonymized client_code in Client Portal & private catalogues.'}
          </p>
        </div>
      </div>

      {/* Compact Row: CAD Attachments + Optional Add Finished Jewellery to Inventory */}
      <div className={`grid grid-cols-1 ${showCreateInventoryOption ? 'lg:grid-cols-2' : ''} gap-4`}>
        <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-neutral-800">
              CAD Attachments ({(form.cad_files || []).length})
            </label>
            {form.source_design_request_id && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                Linked Design Request
              </span>
            )}
          </div>
          {(form.cad_files || []).length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {form.cad_files.map((cf, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-neutral-200 text-[11px] font-mono text-neutral-800"
                >
                  <FileCode2 className="w-3 h-3 text-amber-700" />
                  <span>{cf.file_name || cf.url?.split('/').pop() || 'CAD'}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        cad_files: (p.cad_files || []).filter((_, idx) => idx !== i),
                      }))
                    }
                    className="text-rose-600 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-neutral-400">No CAD attachments linked.</p>
          )}
        </div>

        {showCreateInventoryOption && (
          <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
            <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.also_create_inventory)}
                onChange={(e) => setForm((p) => ({ ...p, also_create_inventory: e.target.checked }))}
                className="accent-amber-700"
              />
              <span>Also add finished Jewellery item in Inventory linked to this SKU &amp; BOM</span>
            </label>
            {form.also_create_inventory && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">
                    Synced Inventory Selling Price
                  </label>
                  <input
                    type="number"
                    placeholder="Catalogue Selling Price"
                    value={form.price_override ? form.selling_price : (totals.catalogue_price || form.selling_price || '')}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        selling_price: e.target.value,
                        price_override: e.target.value !== '',
                      }))
                    }
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">
                    Opening Stock Qty
                  </label>
                  <input
                    type="number"
                    placeholder="Opening Stock Qty"
                    value={form.current_stock}
                    onChange={(e) => setForm((p) => ({ ...p, current_stock: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 8: Structured SKU Pricing, Margin & Costing Summary */}
      {isCostingRestricted ? (
        <div
          className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
          data-testid="sku-pricing-margin-panel"
        >
          <div className="flex items-center gap-2 text-neutral-600">
            <Lock className="w-4 h-4 text-amber-700" />
            <span className="text-[11px] font-medium">
              Internal BOM cost breakdown &amp; margin controls are hidden for your role.
            </span>
          </div>
          {!isValuationRestricted && (
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wide text-neutral-500 block">Catalogue Selling Price</span>
              <span className="font-mono text-sm font-bold text-neutral-900">
                ₹{Number((form.price_override ? form.selling_price : totals.catalogue_price) || 0).toLocaleString('en-IN')}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div
          className="bg-white border border-amber-200 rounded-2xl p-4 space-y-4 shadow-xs"
          data-testid="sku-pricing-margin-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-amber-700" />
                <span>8. SKU Pricing, Margin &amp; Costing Summary</span>
              </h4>
              <p className="text-[11px] text-neutral-500">
                Live rollup of Metal (including Wastage %), Stone + Setting, Components, Labour, Margin %, and Final Catalogue Selling Price.
              </p>
            </div>
            {totals.is_price_overridden && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-semibold">
                Selling Price Override Active
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px]">
            <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[10px] text-neutral-500 block">Metal Amount</span>
              <span className="font-mono font-bold text-neutral-900 text-sm" data-testid="sku-metal-amount-value">
                ₹{Number(totals.metal_base_amount || 0).toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-neutral-400 block mt-0.5 font-mono">
                Net Wt × Rate
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[10px] text-neutral-500 block">Stone + Setting Amt</span>
              <span className="font-mono font-bold text-neutral-900 text-sm" data-testid="sku-stone-amount-value">
                ₹{Number(totals.stone_cost || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[10px] text-neutral-500 block">Component Amount</span>
              <span className="font-mono font-bold text-neutral-900 text-sm" data-testid="sku-component-amount-value">
                ₹{Number(totals.component_base_amount || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
              <span className="text-[10px] text-neutral-500 block">Labour Amount</span>
              <span className="font-mono font-bold text-neutral-900 text-sm" data-testid="sku-labour-amount-value">
                ₹{Number(totals.labour_cost || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-orange-50/60 border border-orange-200">
              <span className="text-[10px] text-orange-800 font-medium block">Wastage Amount</span>
              <span className="font-mono font-bold text-orange-950 text-sm" data-testid="sku-wastage-amount-value">
                ₹{Number(totals.wastage_amount || 0).toLocaleString('en-IN')}
              </span>
              {Number(totals.wastage_amount || 0) > 0 && (
                <span className="text-[10px] text-orange-800 block mt-0.5 font-mono">
                  {Number(totals.metal_wastage_amount || 0) > 0
                    ? `M: ₹${Number(totals.metal_wastage_amount).toLocaleString('en-IN')}`
                    : ''}
                  {Number(totals.metal_wastage_amount || 0) > 0 && Number(totals.component_wastage_amount || 0) > 0
                    ? ' • '
                    : ''}
                  {Number(totals.component_wastage_amount || 0) > 0
                    ? `C: ₹${Number(totals.component_wastage_amount).toLocaleString('en-IN')}`
                    : ''}
                </span>
              )}
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <span className="text-[10px] text-amber-800 font-semibold block">Total / Actual Cost</span>
              <span className="font-mono font-bold text-amber-950 text-sm" data-testid="sku-total-cost-value">
                ₹{Number(totals.total_cost || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-neutral-100 items-end">
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Margin % {totals.is_price_overridden && <span className="text-[10px] text-amber-700">(Effective)</span>}
              </label>
              <input
                type="number"
                step="0.01"
                data-testid="sku-margin-percent-input"
                value={totals.is_price_overridden ? totals.margin_percent : form.margin_percent}
                onChange={(e) => {
                  const pctVal = e.target.value;
                  const nextPrice =
                    pctVal === '' ? totals.total_cost : Math.round(totals.total_cost * (1 + Number(pctVal || 0) / 100));
                  setForm((p) => ({
                    ...p,
                    margin_percent: pctVal,
                    price_override: false,
                    selling_price: pctVal === '' ? '' : String(nextPrice),
                  }));
                }}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl font-mono text-xs focus:outline-none focus:border-amber-700"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Margin Amount (Auto)
              </label>
              <div
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono text-xs font-semibold text-emerald-800"
                data-testid="sku-margin-amount-value"
              >
                ₹{Number(totals.margin_amount || 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Calculated Catalogue Price
              </label>
              <div
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl font-mono text-xs font-semibold text-neutral-900"
                data-testid="sku-calculated-price-value"
              >
                ₹{Number(totals.calculated_catalogue_price || 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-semibold text-amber-900">
                  Selling Price (Catalogue Override)
                </label>
                {totals.is_price_overridden && (
                  <button
                    type="button"
                    data-testid="sku-reset-margin-btn"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        margin_percent: String(totals.margin_percent ?? p.margin_percent ?? ''),
                        price_override: false,
                        selling_price: String(
                          Math.round(totals.total_cost * (1 + Number((totals.margin_percent ?? p.margin_percent) || 0) / 100))
                        ),
                      }))
                    }
                    className="text-[10px] font-semibold text-amber-800 hover:text-amber-950 inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset to Margin %
                  </button>
                )}
              </div>
              <input
                type="number"
                step="1"
                data-testid="sku-selling-price-input"
                disabled={isValuationRestricted}
                value={form.price_override ? form.selling_price : totals.catalogue_price}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    selling_price: e.target.value,
                    price_override: e.target.value !== '',
                  }))
                }
                placeholder="0"
                className="w-full px-3 py-2 bg-amber-50/40 border border-amber-300 rounded-xl font-mono text-xs font-bold text-neutral-900 focus:outline-none focus:border-amber-700 disabled:bg-neutral-100"
              />
            </div>
          </div>
        </div>
      )}

      {showAuditBadge && initialBom && !initialBom.request_no && <AuditBadge variant="footer" record={initialBom} />}

      {/* Action Buttons */}
      <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-700 bg-white hover:bg-neutral-50 cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save SKU & BOM'}</span>
        </button>
      </div>

      <FilePickerModal
        isOpen={pickerState.open}
        onClose={() => setPickerState((p) => ({ ...p, open: false }))}
        module="sku"
        entityRef={
          pickerState.kind === 'mould_attach'
            ? form.sku
              ? `${form.sku}-mould`
              : 'mould'
            : form.sku || 'unassigned'
        }
        allowNonImage={pickerState.kind === 'mould_attach'}
        accept={pickerState.kind === 'mould_attach' ? 'image/*,.pdf,.3dm,.stl,.obj' : 'image/*'}
        title={pickerState.kind === 'mould_attach' ? 'Pick or Upload Mould Attachment' : 'Pick or Upload SKU Image'}
        onSelect={(url, fileObj) => {
          if (pickerState.kind === 'mould_attach') {
            setForm((p) => ({
              ...p,
              mould_details: p.mould_details.map((x, i) =>
                i === pickerState.index
                  ? {
                      ...x,
                      attachment_url: url,
                      attachment_name: fileObj?.original_name || url.split('/').pop() || 'Attachment',
                    }
                  : x
              ),
            }));
          } else {
            setForm((p) => {
              const nextSlots = [...normalizeSkuImageSlots(p.image_slots)];
              nextSlots[pickerState.index] = url;
              return { ...p, image_slots: nextSlots };
            });
          }
        }}
      />
    </form>
  );
};
