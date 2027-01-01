import React, { useState, useEffect, useRef } from 'react';
import { X, Gem, AlertCircle, Check, FolderOpen, Search, Plus, Layers, ChevronDown, Upload } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { uploadShopFile } from '../../utils/filesService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { SkuBomModal } from '../../components/SkuBomModal.jsx';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';

export const ItemFormModal = ({
  isOpen,
  onClose,
  onSaved,
  initialItem,
  enabledTypes = [
    { key: 'jewellery', label: 'Jewellery' },
    { key: 'stones', label: 'Stones' },
  ],
  defaultCategory = 'Jewellery',
  lockCategory = false,
}) => {
  const { activeShop } = useAuth();
  const isEditing = !!initialItem;

  const [category, setCategory] = useState(defaultCategory || 'Jewellery');
  const [filePickerField, setFilePickerField] = useState(null);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [uploadImgError, setUploadImgError] = useState('');
  const [formData, setFormData] = useState({
    sku: '',
    name: '',
    category: defaultCategory || 'Jewellery',
    description: '',
    image_url: '',
    image_url_2: '',
    image_url_3: '',
    cost_price: '',
    selling_price: '',
    current_stock: '1',
    minimum_stock: '1',
    unit: 'pcs',
    tag_type: 'NONE',
    barcode_value: '',
    rfid_tag_id: '',
    vault_location: 'MAIN_VAULT',
    origin_type: 'OPENING',
    origin_ref: '',
    origin_job_no: '',
    sku_bom_id: '',
    // Jewellery dynamic fields
    metal_type: 'Gold',
    purity: '22K (916)',
    gross_weight: '',
    net_weight: '',
    stone_weight: '0',
    making_charges: '',
    huid_hallmark: '',
    // Stones dynamic fields
    stone_type: 'Diamond',
    shape_cut: 'Round Brilliant',
    color: 'D (Colorless)',
    clarity: 'VVS1',
    carat_weight: '',
    treatment_origin: 'Natural Untreated',
    lab_certificate_no: '',
    lot_code: '',
    is_parcel: false,
    pcs_balance: '',
    carat_balance: '',
    avg_rate_per_ct: '',
    // Tools & Equipment dynamic fields
    tool_type: '',
    brand_model: '',
    serial_code: '',
    department_custodian: '',
  });

  const getCategorySpecDefaults = (cat) => {
    const base = {
      metal_type: '',
      purity: '',
      gross_weight: '',
      net_weight: '',
      stone_weight: '',
      making_charges: '',
      huid_hallmark: '',
      stone_type: '',
      shape_cut: '',
      color: '',
      clarity: '',
      carat_weight: '',
      treatment_origin: '',
      lab_certificate_no: '',
      lot_code: '',
      is_parcel: false,
      pcs_balance: '',
      carat_balance: '',
      avg_rate_per_ct: '',
      tool_type: '',
      brand_model: '',
      serial_code: '',
      department_custodian: '',
    };
    if (cat === 'Jewellery') {
      return { ...base, metal_type: 'Gold', purity: '22K (916)', stone_weight: '0' };
    }
    if (cat === 'Stones') {
      return {
        ...base,
        stone_type: 'Diamond',
        shape_cut: 'Round Brilliant',
        color: 'D (Colorless)',
        clarity: 'VVS1',
        treatment_origin: 'Natural Untreated',
      };
    }
    if (cat === 'Metals & Components') {
      return { ...base, metal_type: 'Gold', purity: '24K (999)', shape_cut: 'Bar/Bullion' };
    }
    return base;
  };

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [skuBoms, setSkuBoms] = useState([]);
  const [skuSearchTerm, setSkuSearchTerm] = useState('');
  const [skuDropdownOpen, setSkuDropdownOpen] = useState(false);
  const [isInlineSkuModalOpen, setIsInlineSkuModalOpen] = useState(false);
  const [selectedBomSnapshot, setSelectedBomSnapshot] = useState(null);
  const skuComboRef = useRef(null);

  const loadShopSkuBoms = async () => {
    try {
      const res = await apiRequest('/inventory/sku-boms');
      if (res.success && Array.isArray(res.boms)) {
        setSkuBoms(res.boms);
        return res.boms;
      }
    } catch {
      // ignore
    }
    return [];
  };

  useEffect(() => {
    if (!isOpen || category !== 'Jewellery') return;
    loadShopSkuBoms();
  }, [isOpen, category]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (skuComboRef.current && !skuComboRef.current.contains(e.target)) {
        setSkuDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const applyBomToForm = (matched) => {
    if (!matched) return;
    const imgs = Array.isArray(matched.images) ? matched.images.filter(Boolean) : [];
    const totalBomCost =
      matched.cost_breakdown_snapshot?.total_cost !== undefined
        ? String(matched.cost_breakdown_snapshot.total_cost)
        : matched.totalCost !== undefined && matched.totalCost !== null
          ? String(matched.totalCost)
          : '';
    const bomCataloguePrice = Number(
      matched.catalogue_price || matched.cataloguePrice || matched.selling_price || 0
    );
    setSkuSearchTerm(matched.sku || '');
    setSelectedBomSnapshot(matched.cost_breakdown_snapshot || null);
    setFormData((prev) => ({
      ...prev,
      sku_bom_id: matched.id || prev.sku_bom_id,
      sku: matched.sku || prev.sku,
      name: matched.item_name || prev.name,
      metal_type: matched.metal || prev.metal_type || 'Gold',
      purity: matched.fineness || prev.purity || '22K (916)',
      gross_weight: matched.gross_wt !== undefined && matched.gross_wt !== null && Number(matched.gross_wt) > 0 ? String(matched.gross_wt) : prev.gross_weight,
      net_weight: matched.net_wt !== undefined && matched.net_wt !== null && Number(matched.net_wt) > 0 ? String(matched.net_wt) : prev.net_weight,
      making_charges: matched.labour_rate && Number(matched.labour_rate) > 0 ? String(matched.labour_rate) : prev.making_charges,
      cost_price: totalBomCost || prev.cost_price,
      selling_price: bomCataloguePrice > 0 ? String(bomCataloguePrice) : prev.selling_price,
      image_url: imgs[0] || prev.image_url || '',
      image_url_2: imgs[1] || prev.image_url_2 || '',
      image_url_3: imgs[2] || prev.image_url_3 || '',
      images: imgs.length > 0 ? imgs : prev.images,
    }));
    setSkuDropdownOpen(false);
  };

  useEffect(() => {
    if (initialItem) {
      setCategory(initialItem.category);
      setSkuSearchTerm(initialItem.sku || '');
      setSelectedBomSnapshot(initialItem.cost_breakdown_snapshot || null);
      setFormData({
        sku: initialItem.sku || '',
        name: initialItem.name || '',
        category: initialItem.category || 'Jewellery',
        description: initialItem.description || '',
        image_url: initialItem.image_url || (Array.isArray(initialItem.images) ? initialItem.images[0] : '') || '',
        image_url_2: (Array.isArray(initialItem.images) ? initialItem.images[1] : '') || '',
        image_url_3: (Array.isArray(initialItem.images) ? initialItem.images[2] : '') || '',
        cost_price: initialItem.cost_price || '',
        selling_price: initialItem.selling_price || '',
        current_stock: initialItem.current_stock || '1',
        minimum_stock: initialItem.minimum_stock || '1',
        unit: initialItem.unit || 'pcs',
        tag_type: initialItem.tag_type || 'NONE',
        barcode_value: initialItem.barcode_value || '',
        rfid_tag_id: initialItem.rfid_tag_id || '',
        vault_location: initialItem.vault_location || 'MAIN_VAULT',
        origin_type: initialItem.origin_type || 'OPENING',
        origin_ref: initialItem.origin_ref || '',
        origin_job_no: initialItem.origin_job_no || '',
        sku_bom_id: initialItem.sku_bom_id || '',
        // Jewellery
        metal_type: initialItem.metal_type || 'Gold',
        purity: initialItem.purity || '22K (916)',
        gross_weight: initialItem.gross_weight || '',
        net_weight: initialItem.net_weight || '',
        stone_weight: initialItem.stone_weight || '0',
        making_charges: initialItem.making_charges || '',
        huid_hallmark: initialItem.huid_hallmark || '',
        // Stones
        stone_type: initialItem.stone_type || 'Diamond',
        shape_cut: initialItem.shape_cut || 'Round Brilliant',
        color: initialItem.color || 'D (Colorless)',
        clarity: initialItem.clarity || 'VVS1',
        carat_weight: initialItem.carat_weight || '',
        treatment_origin: initialItem.treatment_origin || 'Natural Untreated',
        lab_certificate_no: initialItem.lab_certificate_no || '',
        lot_code: initialItem.lot_code || '',
        is_parcel: Boolean(initialItem.is_parcel),
        pcs_balance: initialItem.pcs_balance || '',
        carat_balance: initialItem.carat_balance || '',
        avg_rate_per_ct: initialItem.avg_rate_per_ct || '',
        // Tools & Equipment
        tool_type: initialItem.tool_type || '',
        brand_model: initialItem.brand_model || '',
        serial_code: initialItem.serial_code || '',
        department_custodian: initialItem.department_custodian || '',
      });
    } else {
      const targetCat = defaultCategory || 'Jewellery';
      setCategory(targetCat);
      setSkuDropdownOpen(false);
      setSelectedBomSnapshot(null);
      const randomCode = Math.floor(100 + Math.random() * 900);
      const prefix =
        targetCat === 'Jewellery'
          ? 'JWL-GLD'
          : targetCat === 'Stones'
            ? 'STN-GEM'
            : targetCat.toLowerCase().includes('metal')
              ? 'MTL'
              : targetCat.toLowerCase().includes('tool')
                ? 'TLS'
                : 'ITM';
      const initialSku = targetCat === 'Jewellery' ? '' : `${prefix}-${randomCode}`;
      setSkuSearchTerm(initialSku);
      setFormData((prev) => ({
        ...prev,
        ...getCategorySpecDefaults(targetCat),
        category: targetCat,
        sku: initialSku,
        sku_bom_id: '',
      }));
    }
  }, [initialItem, isOpen, defaultCategory]);

  if (!isOpen) return null;

  const handleCategorySwitch = (newCat) => {
    setCategory(newCat);
    setSkuDropdownOpen(false);
    setSelectedBomSnapshot(null);
    setFormData((prev) => {
      const randomCode = Math.floor(100 + Math.random() * 900);
      const prefix =
        newCat === 'Jewellery'
          ? 'JWL-GLD'
          : newCat === 'Stones'
            ? 'STN-GEM'
            : newCat.toLowerCase().includes('metal')
              ? 'MTL'
              : newCat.toLowerCase().includes('tool')
                ? 'TLS'
                : 'ITM';
      const nextSku = !isEditing ? (newCat === 'Jewellery' ? '' : `${prefix}-${randomCode}`) : prev.sku;
      if (!isEditing) setSkuSearchTerm(nextSku);
      return {
        ...prev,
        ...getCategorySpecDefaults(newCat),
        category: newCat,
        sku: nextSku,
        sku_bom_id: newCat === 'Jewellery' ? (prev.sku_bom_id || '') : null,
      };
    });
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    const isImgField = name === 'image_url' || name === 'image_url_2' || name === 'image_url_3';
    const nextVal = isImgField ? resolveImageUrl(value) : value;
    setFormData((prev) => ({
      ...prev,
      [name]: nextVal,
      images: [
        name === 'image_url' ? nextVal : prev.image_url,
        name === 'image_url_2' ? nextVal : prev.image_url_2,
        name === 'image_url_3' ? nextVal : prev.image_url_3,
      ].filter(Boolean),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);

    try {
      const basePayload = {
        sku: formData.sku,
        name: formData.name,
        category,
        description: formData.description,
        image_url: formData.image_url,
        image_url_2: formData.image_url_2,
        image_url_3: formData.image_url_3,
        images: formData.images,
        cost_price: parseFloat(formData.cost_price) || 0,
        selling_price: parseFloat(formData.selling_price) || 0,
        current_stock: parseFloat(formData.current_stock) || 0,
        minimum_stock: parseFloat(formData.minimum_stock) || 1,
        unit: formData.unit || 'pcs',
        tag_type: formData.tag_type || 'NONE',
        barcode_value: formData.barcode_value || '',
        rfid_tag_id: formData.rfid_tag_id || '',
        vault_location: formData.vault_location || 'MAIN_VAULT',
        origin_type: formData.origin_type || 'OPENING',
        origin_ref: formData.origin_ref || '',
        origin_job_no: formData.origin_job_no || '',
        sku_bom_id: category === 'Jewellery' ? (formData.sku_bom_id || null) : null,
      };

      const categorySpecs =
        category === 'Jewellery'
          ? {
              metal_type: formData.metal_type,
              purity: formData.purity,
              gross_weight: formData.gross_weight,
              net_weight: formData.net_weight,
              stone_weight: formData.stone_weight,
              making_charges: formData.making_charges,
              huid_hallmark: formData.huid_hallmark,
            }
          : category === 'Stones'
          ? {
              stone_type: formData.stone_type,
              shape_cut: formData.shape_cut,
              color: formData.color,
              clarity: formData.clarity,
              carat_weight: formData.carat_weight,
              treatment_origin: formData.treatment_origin,
              lab_certificate_no: formData.lab_certificate_no,
              lot_code: formData.lot_code,
              is_parcel: Boolean(formData.is_parcel),
              pcs_balance: formData.pcs_balance,
              carat_balance: formData.carat_balance,
              avg_rate_per_ct: formData.avg_rate_per_ct,
            }
          : category === 'Metals & Components'
          ? {
              metal_type: formData.metal_type,
              purity: formData.purity,
              shape_cut: formData.shape_cut,
              gross_weight: formData.gross_weight,
              net_weight: formData.net_weight,
            }
          : category === 'Tools & Equipment'
          ? {
              tool_type: formData.tool_type,
              brand_model: formData.brand_model,
              serial_code: formData.serial_code,
              department_custodian: formData.department_custodian,
            }
          : {};

      const payload = {
        ...basePayload,
        ...categorySpecs,
        sku_bom_id: category === 'Jewellery' ? (formData.sku_bom_id || null) : null,
      };

      if (isEditing && initialItem) {
        await apiRequest(`/inventory/${initialItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/inventory', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save inventory item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Gem className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isEditing ? 'Edit Item' : 'New Inventory Item'}
              </h2>
              <p className="text-xs text-slate-500">
                Dynamic fields for your active inventory category
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Category Switcher Tabs */}
          {!isEditing && !lockCategory && enabledTypes.length > 1 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Select Category (Controls Dynamic Spec Fields) *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-1 bg-slate-100 rounded-2xl">
                {enabledTypes.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => handleCategorySwitch(t.label)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      category === t.label
                        ? 'bg-white text-amber-800 shadow-sm ring-1 ring-amber-300'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tag Type
                </label>
                <select
                  name="tag_type"
                  value={formData.tag_type}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                >
                  <option value="NONE">None</option>
                  <option value="BARCODE">Barcode</option>
                  <option value="RFID">RFID</option>
                  <option value="HUID">HUID</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Barcode Value
                </label>
                <input
                  type="text"
                  name="barcode_value"
                  value={formData.barcode_value}
                  onChange={handleInputChange}
                  placeholder="Scan / enter barcode"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  RFID Tag ID
                </label>
                <input
                  type="text"
                  name="rfid_tag_id"
                  value={formData.rfid_tag_id}
                  onChange={handleInputChange}
                  placeholder="EPC / RFID ID"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Vault Location
                </label>
                <MasterSelect
                  moduleKey="inventory"
                  masterType="vault_location"
                  value={formData.vault_location}
                  onChange={(val) => setFormData((p) => ({ ...p, vault_location: val }))}
                  placeholder="Select vault location..."
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Origin Source
                </label>
                <select
                  name="origin_type"
                  value={formData.origin_type}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                >
                  <option value="OPENING">Opening Stock</option>
                  <option value="PURCHASE">Purchase</option>
                  <option value="PRODUCTION">Production</option>
                  <option value="EXCHANGE">Exchange</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Source Voucher / Ref
                </label>
                <input
                  type="text"
                  name="origin_ref"
                  value={formData.origin_ref}
                  onChange={handleInputChange}
                  placeholder="e.g. PUR-101 or COSTING-1"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
            </div>

            {/* Common General Fields */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              General Item Information
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {category === 'Jewellery' ? (
                <div className="relative" ref={skuComboRef}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      SKU / Design Code *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setSkuDropdownOpen(false);
                        setIsInlineSkuModalOpen(true);
                      }}
                      className="text-[11px] font-semibold text-amber-700 hover:text-amber-800 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Create SKU &amp; BOM</span>
                    </button>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={skuSearchTerm}
                      onFocus={() => setSkuDropdownOpen(true)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const upper = raw.toUpperCase();
                        setSkuSearchTerm(raw);
                        setSkuDropdownOpen(true);
                        const exact = skuBoms.find(
                          (b) => String(b.sku || '').toUpperCase() === upper.trim()
                        );
                        setFormData((prev) => ({
                          ...prev,
                          sku: upper,
                          sku_bom_id: exact ? exact.id : '',
                        }));
                        if (!exact) setSelectedBomSnapshot(null);
                      }}
                      placeholder="Search SKU, title, or design..."
                      className="w-full pl-8 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setSkuDropdownOpen((o) => !o)}
                      className="absolute right-2 top-2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      tabIndex={-1}
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {skuDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto z-30">
                      {(() => {
                        const q = skuSearchTerm.trim().toLowerCase();
                        const filteredBoms = skuBoms.filter((b) => {
                          if (b.is_active === false) return false;
                          if (!q) return true;
                          return (
                            String(b.sku || '').toLowerCase().includes(q) ||
                            String(b.item_name || '').toLowerCase().includes(q) ||
                            String(b.design_no || '').toLowerCase().includes(q)
                          );
                        });
                        if (filteredBoms.length === 0) {
                          return (
                            <div className="p-3 text-center text-[11px] text-slate-500">
                              No saved SKU BOM matched "{skuSearchTerm}".
                            </div>
                          );
                        }
                        return filteredBoms.slice(0, 30).map((b) => {
                          const thumb = Array.isArray(b.images) ? b.images[0] : '';
                          const selected = formData.sku_bom_id === b.id;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => applyBomToForm(b)}
                              className={`w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-amber-50/70 border-b border-slate-100 last:border-b-0 cursor-pointer ${
                                selected ? 'bg-amber-50' : ''
                              }`}
                            >
                              {thumb ? (
                                <img
                                  src={resolveImageUrl(thumb)}
                                  alt={b.sku}
                                  className="w-8 h-8 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                  <Layers className="w-3.5 h-3.5 text-slate-400" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-semibold text-slate-900 truncate">
                                    {b.sku}
                                  </span>
                                  {b.design_no && (
                                    <span className="text-[10px] font-mono text-slate-400">
                                      {b.design_no}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-600 truncate">
                                  {b.item_name || b.sku} • {b.metal} {b.fineness}
                                </div>
                              </div>
                            </button>
                          );
                        });
                      })()}
                      <button
                        type="button"
                        onClick={() => {
                          setSkuDropdownOpen(false);
                          setIsInlineSkuModalOpen(true);
                        }}
                        className="w-full px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold flex items-center gap-1.5 border-t border-amber-200 cursor-pointer sticky bottom-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Create SKU &amp; BOM{skuSearchTerm ? ` (${skuSearchTerm.toUpperCase()})` : ''}</span>
                      </button>
                    </div>
                  )}

                  {formData.sku_bom_id && (
                    <p className="text-[10px] text-emerald-700 font-medium mt-1 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Linked to SKU Master BOM ({formData.sku})
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SKU / Item Code *
                  </label>
                  <input
                    type="text"
                    name="sku"
                    value={formData.sku}
                    onChange={handleInputChange}
                    required
                    placeholder="e.g. STN-GEM-001"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Title / Name *
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  required
                  placeholder={
                    category === 'Jewellery'
                      ? 'e.g. 22K Royal Bridal Kundan Necklace'
                      : 'e.g. Natural Ceylon Royal Blue Sapphire (Neelam)'
                  }
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description & Craftsmanship Notes
              </label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleInputChange}
                rows={2}
                placeholder="Details regarding crafting, origin, luster, and certification..."
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Selling Price ({activeShop?.currency_symbol || '₹'}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  name="selling_price"
                  value={formData.selling_price}
                  onChange={handleInputChange}
                  required
                  placeholder="0.00"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cost Price ({activeShop?.currency_symbol || '₹'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  name="cost_price"
                  value={formData.cost_price}
                  onChange={handleInputChange}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Stock Qty *
                </label>
                <input
                  type="number"
                  step="0.001"
                  name="current_stock"
                  value={formData.current_stock}
                  onChange={handleInputChange}
                  required
                  placeholder="1.000"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Min Stock Alert
                </label>
                <input
                  type="number"
                  step="0.001"
                  name="minimum_stock"
                  value={formData.minimum_stock}
                  onChange={handleInputChange}
                  placeholder="1.000"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Product Images (Up to 3 Views)
                </label>
                {uploadImgError && (
                  <span className="text-[11px] text-red-600 font-medium">{uploadImgError}</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { field: 'image_url', label: 'View 1 • Front / Main' },
                  { field: 'image_url_2', label: 'View 2 • Side / Detail' },
                  { field: 'image_url_3', label: 'View 3 • Alternate' },
                ].map((slot) => {
                  const currentVal = formData[slot.field];
                  const isBusy = uploadingSlot === slot.field;
                  return (
                    <div
                      key={slot.field}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-700 truncate">{slot.label}</span>
                        {currentVal && (
                          <button
                            type="button"
                            onClick={() => handleInputChange({ target: { name: slot.field, value: '' } })}
                            className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Remove image"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="h-20 rounded-lg border border-dashed border-slate-200 bg-white flex items-center justify-center overflow-hidden p-1">
                        {currentVal ? (
                          <img
                            src={resolveImageUrl(currentVal)}
                            alt={slot.label}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <span className="text-[10px] text-slate-400">No image attached</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <label className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3 text-amber-700" />
                          <span>{isBusy ? 'Uploading...' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isBusy}
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              setUploadingSlot(slot.field);
                              setUploadImgError('');
                              try {
                                const saved = await uploadShopFile({
                                  file,
                                  module: category === 'Jewellery' ? 'sku' : 'inventory',
                                  entityRef:
                                    category === 'Jewellery'
                                      ? formData.sku || 'unassigned'
                                      : category || 'inventory',
                                });
                                handleInputChange({
                                  target: { name: slot.field, value: saved.url || saved.stored_key || '' },
                                });
                              } catch (err) {
                                setUploadImgError(err.message || 'Image upload failed');
                              } finally {
                                setUploadingSlot(null);
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setFilePickerField(slot.field)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
                          title="Pick from Files"
                        >
                          <FolderOpen className="w-3 h-3 text-amber-700" />
                          <span>Files</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* DYNAMIC CATEGORY FIELDS: JEWELLERY */}
          {category === 'Jewellery' && (
            <div className="p-5 bg-amber-50/60 rounded-2xl border border-amber-200 space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-600"></div>
                  <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                    Dynamic Category Fields — Jewellery Specs
                  </h3>
                </div>
                {formData.sku_bom_id && (
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-[11px] font-medium text-amber-900">
                    SKU BOM Linked: {formData.sku}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Metal Type *
                  </label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="metal_type"
                    value={formData.metal_type}
                    onChange={(val) => setFormData((p) => ({ ...p, metal_type: val }))}
                    placeholder="Select metal..."
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Purity *
                  </label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="purity"
                    value={formData.purity}
                    onChange={(val) => setFormData((p) => ({ ...p, purity: val }))}
                    placeholder="Select purity..."
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-amber-900">
                      Gross Weight (g) *
                    </label>
                    <ScaleReadButton
                      currentValue={formData.gross_weight}
                      onWeight={(w) => setFormData((p) => ({ ...p, gross_weight: w }))}
                    />
                  </div>
                  <input
                    type="number"
                    step="0.001"
                    name="gross_weight"
                    value={formData.gross_weight}
                    onChange={handleInputChange}
                    placeholder="e.g. 15.420"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-amber-900">
                      Net Weight (g) *
                    </label>
                    <ScaleReadButton
                      currentValue={formData.net_weight}
                      onWeight={(w) => setFormData((p) => ({ ...p, net_weight: w }))}
                    />
                  </div>
                  <input
                    type="number"
                    step="0.001"
                    name="net_weight"
                    value={formData.net_weight}
                    onChange={handleInputChange}
                    placeholder="e.g. 13.200"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Stone Weight (g / cts)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    name="stone_weight"
                    value={formData.stone_weight}
                    onChange={handleInputChange}
                    placeholder="e.g. 2.220"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Making Charges ({activeShop?.currency_symbol || '₹'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    name="making_charges"
                    value={formData.making_charges}
                    onChange={handleInputChange}
                    placeholder="e.g. 4500.00"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    HUID Hallmark (6-char Alphanumeric) *
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    name="huid_hallmark"
                    value={formData.huid_hallmark}
                    onChange={handleInputChange}
                    placeholder="e.g. HA7912"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC CATEGORY FIELDS: METALS & COMPONENTS */}
          {category === 'Metals & Components' && (
            <div className="p-4 rounded-2xl bg-amber-50/40 border border-amber-200/80 space-y-3">
              <div className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Dynamic Category Fields — Metals &amp; Components
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Metal Type</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="metal_type"
                    value={formData.metal_type}
                    onChange={(val) => setFormData((p) => ({ ...p, metal_type: val }))}
                    placeholder="Select metal..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Purity / Touch</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="purity"
                    value={formData.purity}
                    onChange={(val) => setFormData((p) => ({ ...p, purity: val }))}
                    placeholder="Select purity..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Component Form</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="stone_shape"
                    value={formData.shape_cut}
                    onChange={(val) => setFormData((p) => ({ ...p, shape_cut: val }))}
                    placeholder="Select form..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Weight Unit</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="measurement_unit"
                    value={formData.unit}
                    onChange={(val) => setFormData((p) => ({ ...p, unit: val }))}
                    placeholder="Select unit..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Gross Weight</label>
                  <input
                    type="number"
                    step="0.001"
                    name="gross_weight"
                    value={formData.gross_weight}
                    onChange={handleInputChange}
                    placeholder="e.g. 100.000"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Fine / Pure Weight</label>
                  <input
                    type="number"
                    step="0.001"
                    name="net_weight"
                    value={formData.net_weight}
                    onChange={handleInputChange}
                    placeholder="e.g. 99.900"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-slate-800"
                  />
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC CATEGORY FIELDS: TOOLS & EQUIPMENT */}
          {category === 'Tools & Equipment' && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Dynamic Category Fields — Tools &amp; Equipment Specs
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Tool Type / Category</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="tool_type"
                    value={formData.tool_type}
                    onChange={(val) => setFormData((p) => ({ ...p, tool_type: val }))}
                    placeholder="Select tool type..."
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Brand / Model</label>
                  <input
                    type="text"
                    name="brand_model"
                    value={formData.brand_model}
                    onChange={handleInputChange}
                    placeholder="e.g. Mettler Toledo MS204"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Asset / Serial Code</label>
                  <input
                    type="text"
                    name="serial_code"
                    value={formData.serial_code}
                    onChange={handleInputChange}
                    placeholder="e.g. SN-2026-041"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Department / Custodian</label>
                  <MasterSelect
                    moduleKey="hr"
                    masterType="department"
                    allowEmpty
                    value={formData.department_custodian}
                    onChange={(val) => setFormData((p) => ({ ...p, department_custodian: val }))}
                    placeholder="Select department..."
                  />
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC CATEGORY FIELDS: STONES */}
          {category === 'Stones' && (
            <div className="p-5 bg-indigo-50/60 rounded-2xl border border-indigo-200 space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-indigo-600"></div>
                <h3 className="text-xs font-bold text-indigo-900 uppercase tracking-wider">
                  Dynamic Category Fields — Certified Stones Specs
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Stone Type *
                  </label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="stone_type"
                    value={formData.stone_type}
                    onChange={(val) => setFormData((p) => ({ ...p, stone_type: val }))}
                    placeholder="Select stone type..."
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Shape &amp; Cut *
                  </label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="stone_shape"
                    value={formData.shape_cut}
                    onChange={(val) => setFormData((p) => ({ ...p, shape_cut: val }))}
                    placeholder="Select shape/cut..."
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Color Grade *
                  </label>
                  <input
                    type="text"
                    name="color"
                    value={formData.color}
                    onChange={handleInputChange}
                    placeholder="e.g. D / Royal Blue / Pigeon Blood"
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Clarity Grade *
                  </label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="stone_clarity"
                    value={formData.clarity}
                    onChange={(val) => setFormData((p) => ({ ...p, clarity: val }))}
                    placeholder="Select clarity..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-indigo-900">
                      Carat Weight (cts) *
                    </label>
                    <ScaleReadButton
                      currentValue={formData.carat_weight}
                      onWeight={(w) => setFormData((p) => ({ ...p, carat_weight: w }))}
                    />
                  </div>
                  <input
                    type="number"
                    step="0.001"
                    name="carat_weight"
                    value={formData.carat_weight}
                    onChange={handleInputChange}
                    placeholder="e.g. 1.520"
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Treatment & Origin *
                  </label>
                  <input
                    type="text"
                    name="treatment_origin"
                    value={formData.treatment_origin}
                    onChange={handleInputChange}
                    placeholder="e.g. Natural Unheated - Ceylon"
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Lab Certificate Number (GIA / IGI / SGL)
                  </label>
                  <input
                    type="text"
                    name="lab_certificate_no"
                    value={formData.lab_certificate_no}
                    onChange={handleInputChange}
                    placeholder="e.g. GIA-6451928371"
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Loose Stone Parcel / Melee Lot */}
              <div className="pt-3 border-t border-indigo-200/70 space-y-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.is_parcel)}
                    onChange={(e) => setFormData((p) => ({ ...p, is_parcel: e.target.checked }))}
                    className="rounded border-indigo-300"
                  />
                  <span>Loose Stone Parcel / Melee Lot (Uncertified Bulk Tracking)</span>
                </label>

                {formData.is_parcel && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">Lot Code</label>
                      <input
                        type="text"
                        name="lot_code"
                        value={formData.lot_code}
                        onChange={handleInputChange}
                        placeholder="e.g. LOT-MELEE-01"
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">Pcs Balance</label>
                      <input
                        type="number"
                        step="1"
                        name="pcs_balance"
                        value={formData.pcs_balance}
                        onChange={handleInputChange}
                        placeholder="e.g. 250"
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">Carat Balance (ct)</label>
                      <input
                        type="number"
                        step="0.001"
                        name="carat_balance"
                        value={formData.carat_balance}
                        onChange={handleInputChange}
                        placeholder="e.g. 4.850"
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">Avg Rate / ct ({activeShop?.currency_symbol || '₹'})</label>
                      <input
                        type="number"
                        step="0.01"
                        name="avg_rate_per_ct"
                        value={formData.avg_rate_per_ct}
                        onChange={handleInputChange}
                        placeholder="e.g. 18500"
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Read-only BOM Costing Snapshot (from Production / Selected SKU) */}
          {(selectedBomSnapshot || initialItem?.cost_breakdown_snapshot) && (() => {
            const snap = selectedBomSnapshot || initialItem.cost_breakdown_snapshot;
            return (
              <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2 text-xs">
                <div className="font-semibold text-neutral-800 uppercase tracking-wider text-[11px]">
                  Read-Only BOM Costing Snapshot (Synced from SKU &amp; BOM)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px]">
                  <div>Metal: {activeShop?.currency_symbol || '₹'}{Number(snap.metal_cost || 0).toLocaleString()}</div>
                  <div>Stones: {activeShop?.currency_symbol || '₹'}{Number(snap.stone_cost || 0).toLocaleString()}</div>
                  <div>Comp: {activeShop?.currency_symbol || '₹'}{Number(snap.component_cost || 0).toLocaleString()}</div>
                  <div>Labour: {activeShop?.currency_symbol || '₹'}{Number(snap.labour_cost || 0).toLocaleString()}</div>
                  <div className="font-semibold text-amber-800">Total: {activeShop?.currency_symbol || '₹'}{Number(snap.total_cost || 0).toLocaleString()}</div>
                </div>
              </div>
            );
          })()}

          {isEditing && initialItem && (
            <AuditBadge variant="footer" record={initialItem} />
          )}

          {/* Footer CTA */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-400">
              * Required fields for inventory tracking
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-md shadow-amber-600/30 transition-all flex items-center gap-2 cursor-pointer"
              >
                {saving ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{isEditing ? 'Save Changes' : 'Create Inventory Item'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      <FilePickerModal
        isOpen={Boolean(filePickerField)}
        onClose={() => setFilePickerField(null)}
        module={category === 'Jewellery' ? 'sku' : 'inventory'}
        entityRef={category === 'Jewellery' ? formData.sku || 'unassigned' : category}
        title="Upload or Pick Product Image"
        onSelect={(url) => {
          if (!filePickerField) return;
          handleInputChange({ target: { name: filePickerField, value: url } });
        }}
      />

      <SkuBomModal
        isOpen={isInlineSkuModalOpen}
        onClose={() => setIsInlineSkuModalOpen(false)}
        showCreateInventoryOption={false}
        initialBom={{
          sku: skuSearchTerm && !formData.sku_bom_id ? skuSearchTerm.toUpperCase().trim() : '',
          item_name: formData.name || '',
          category: 'Jewellery',
          metal: formData.metal_type || 'Gold',
          fineness: formData.purity || '22K (916)',
          selling_price: formData.selling_price || '',
        }}
        onSaved={async (savedBom) => {
          const freshList = await loadShopSkuBoms();
          const matched =
            freshList.find((b) => b.id === savedBom?.id) ||
            freshList.find((b) => b.sku === savedBom?.sku) ||
            savedBom;
          if (matched) {
            applyBomToForm(matched);
          }
          setIsInlineSkuModalOpen(false);
        }}
      />
    </div>
  );
};
