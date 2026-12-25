import React, { useState, useEffect } from 'react';
import { X, Gem, AlertCircle, Check, FolderOpen } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';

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

  useEffect(() => {
    if (initialItem) {
      setCategory(initialItem.category);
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
      setFormData((prev) => ({
        ...prev,
        ...getCategorySpecDefaults(targetCat),
        category: targetCat,
        sku: `${prefix}-${randomCode}`,
      }));
    }
  }, [initialItem, isOpen, defaultCategory]);

  if (!isOpen) return null;

  const handleCategorySwitch = (newCat) => {
    setCategory(newCat);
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
      return {
        ...prev,
        ...getCategorySpecDefaults(newCat),
        category: newCat,
        sku: !isEditing ? `${prefix}-${randomCode}` : prev.sku,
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
                <select
                  name="vault_location"
                  value={formData.vault_location}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                >
                  <option value="MAIN_VAULT">Main Vault</option>
                  <option value="SHOWROOM">Showroom</option>
                  <option value="SAFE">Safe</option>
                  <option value="EXHIBITION">Exhibition</option>
                </select>
              </div>
            </div>

            {/* Common General Fields */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              General Item Information
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  placeholder="e.g. JWL-GLD-001"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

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

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Product Images (Up to 3 Views)
              </label>
              {[
                { field: 'image_url', placeholder: 'View 1: Front / Main Image URL' },
                { field: 'image_url_2', placeholder: 'View 2: Side / Detail Image URL (optional)' },
                { field: 'image_url_3', placeholder: 'View 3: On-Model / Alternate URL (optional)' },
              ].map((row) => (
                <div key={row.field} className="flex items-center gap-2">
                  <input
                    type="text"
                    name={row.field}
                    value={formData[row.field]}
                    onChange={handleInputChange}
                    placeholder={row.placeholder}
                    className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setFilePickerField(row.field)}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
                    title="Upload or pick from Files"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                    <span>Files</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* DYNAMIC CATEGORY FIELDS: JEWELLERY */}
          {category === 'Jewellery' && (
            <div className="p-5 bg-amber-50/60 rounded-2xl border border-amber-200 space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-amber-600"></div>
                <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                  Dynamic Category Fields — Jewellery Specs
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Metal Type *
                  </label>
                  <select
                    name="metal_type"
                    value={formData.metal_type}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="Gold">Yellow Gold</option>
                    <option value="Rose Gold">Rose Gold</option>
                    <option value="White Gold">White Gold</option>
                    <option value="Silver">Silver</option>
                    <option value="Platinum">Platinum</option>
                    <option value="Kundan Polki">Kundan Polki</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Purity *
                  </label>
                  <select
                    name="purity"
                    value={formData.purity}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="24K (999)">24K (999) Pure</option>
                    <option value="22K (916)">22K (916) Hallmark</option>
                    <option value="18K (750)">18K (750) Hallmark</option>
                    <option value="14K (585)">14K (585)</option>
                    <option value="925 Sterling">925 Sterling Silver</option>
                    <option value="950 Platinum">950 Pure Platinum</option>
                  </select>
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
                  <select
                    name="metal_type"
                    value={formData.metal_type}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-slate-800"
                  >
                    <option value="Gold">Gold</option>
                    <option value="Silver">Silver</option>
                    <option value="Platinum">Platinum</option>
                    <option value="Brass">Brass</option>
                    <option value="Alloy">Alloy</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Purity / Touch</label>
                  <input
                    type="text"
                    name="purity"
                    value={formData.purity}
                    onChange={handleInputChange}
                    placeholder="e.g. 24K (999), 22K (916), 925"
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Component Form</label>
                  <select
                    name="shape_cut"
                    value={formData.shape_cut}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-slate-800"
                  >
                    <option value="Bar/Bullion">Bar / Bullion</option>
                    <option value="Grain/Casting">Grain / Casting</option>
                    <option value="Wire">Wire</option>
                    <option value="Sheet">Sheet</option>
                    <option value="Finding/Clasp">Finding / Clasp</option>
                    <option value="Chain">Chain</option>
                    <option value="Solder">Solder</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">Weight Unit</label>
                  <select
                    name="unit"
                    value={formData.unit}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-slate-800"
                  >
                    <option value="g">Grams (g)</option>
                    <option value="kg">Kilograms (kg)</option>
                    <option value="pcs">Pieces (pcs)</option>
                  </select>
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
                  <input
                    type="text"
                    name="tool_type"
                    value={formData.tool_type}
                    onChange={handleInputChange}
                    placeholder="e.g. Scale, Torch, Microscope"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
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
                  <input
                    type="text"
                    name="department_custodian"
                    value={formData.department_custodian}
                    onChange={handleInputChange}
                    placeholder="e.g. QC / Testing"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800"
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
                  <select
                    name="stone_type"
                    value={formData.stone_type}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Diamond">Natural Diamond</option>
                    <option value="Blue Sapphire">Blue Sapphire (Neelam)</option>
                    <option value="Yellow Sapphire">Yellow Sapphire (Pukhraj)</option>
                    <option value="Emerald">Emerald (Panna)</option>
                    <option value="Ruby">Ruby (Manik)</option>
                    <option value="Opal">Natural Opal</option>
                    <option value="Pearl">South Sea Pearl (Moti)</option>
                    <option value="Tanzanite">Tanzanite</option>
                    <option value="Lab-Grown Diamond">Lab-Grown Diamond</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                    Shape & Cut *
                  </label>
                  <select
                    name="shape_cut"
                    value={formData.shape_cut}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Round Brilliant">Round Brilliant</option>
                    <option value="Princess Cut">Princess Cut</option>
                    <option value="Cushion Mixed Cut">Cushion Mixed Cut</option>
                    <option value="Oval Brilliant">Oval Brilliant</option>
                    <option value="Emerald Cut">Octagonal Emerald Cut</option>
                    <option value="Pear Shape">Pear Shape</option>
                    <option value="Radiant Cut">Radiant Cut</option>
                    <option value="Marquise">Marquise</option>
                  </select>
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
                  <select
                    name="clarity"
                    value={formData.clarity}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="FL">FL (Flawless)</option>
                    <option value="IF">IF (Internally Flawless)</option>
                    <option value="VVS1">VVS1 (Very Very Slightly Included 1)</option>
                    <option value="VVS2">VVS2 (Very Very Slightly Included 2)</option>
                    <option value="VS1">VS1 (Very Slightly Included 1)</option>
                    <option value="VS2">VS2 (Very Slightly Included 2)</option>
                    <option value="SI1">SI1 (Slightly Included)</option>
                  </select>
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

          {/* Read-only BOM Costing Snapshot (from Production) */}
          {initialItem?.cost_breakdown_snapshot && (
            <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2 text-xs">
              <div className="font-semibold text-neutral-800 uppercase tracking-wider text-[11px]">
                Read-Only BOM Costing Snapshot (Synced from Production)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px]">
                <div>Metal: {activeShop?.currency_symbol || '₹'}{Number(initialItem.cost_breakdown_snapshot.metal_cost || 0).toLocaleString()}</div>
                <div>Stones: {activeShop?.currency_symbol || '₹'}{Number(initialItem.cost_breakdown_snapshot.stone_cost || 0).toLocaleString()}</div>
                <div>Comp: {activeShop?.currency_symbol || '₹'}{Number(initialItem.cost_breakdown_snapshot.component_cost || 0).toLocaleString()}</div>
                <div>Labour: {activeShop?.currency_symbol || '₹'}{Number(initialItem.cost_breakdown_snapshot.labour_cost || 0).toLocaleString()}</div>
                <div className="font-semibold text-amber-800">Total: {activeShop?.currency_symbol || '₹'}{Number(initialItem.cost_breakdown_snapshot.total_cost || 0).toLocaleString()}</div>
              </div>
            </div>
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
        module="inventory"
        entityRef={formData.sku || 'item'}
        title="Upload or Pick Product Image"
        onSelect={(url) => {
          if (!filePickerField) return;
          handleInputChange({ target: { name: filePickerField, value: url } });
        }}
      />
    </div>
  );
};
