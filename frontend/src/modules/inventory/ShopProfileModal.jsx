import React, { useEffect, useState } from 'react';
import { X, Building2, Upload, Check, AlertCircle, FolderOpen, Palette, RotateCcw, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../services/api.js';
import { uploadShopFile } from '../../utils/filesService.js';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { ErpThemeScope } from '../../components/ErpThemeScope.jsx';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import {
  DEFAULT_SHOP_THEME,
  THEME_FONT_OPTIONS,
  THEME_PRESETS,
  THEME_RADIUS_OPTIONS,
  THEME_SIDEBAR_OPTIONS,
  mergeShopTheme,
} from '../../config/themeConfig.js';

const buildInitialFormState = (shop) => ({
  name: shop?.name || '',
  tagline: shop?.tagline || '',
  logo_url: shop?.logo_url || '',
  banner_url: shop?.banner_url || '',
  address: shop?.address || '',
  phone: shop?.phone || '',
  email: shop?.email || '',
  gstin: shop?.gstin || '',
  state_code: shop?.state_code || '',
  hallmark_license_no: shop?.hallmark_license_no || '',
  bank_name: shop?.bank_name || '',
  bank_account_no: shop?.bank_account_no || '',
  bank_ifsc: shop?.bank_ifsc || '',
  bank_branch: shop?.bank_branch || '',
  invoice_terms: shop?.invoice_terms || '',
  currency: shop?.currency || 'INR',
  currency_symbol: shop?.currency_symbol || '₹',
  is_manufacturing_enabled: Boolean(shop?.is_manufacturing_enabled),
  inventory_types_config: (() => {
    const defaults = [
      { key: 'jewellery', label: 'Jewellery', is_enabled: true, is_online_enabled: true },
      { key: 'stones', label: 'Stones', is_enabled: true, is_online_enabled: true },
      { key: 'metals', label: 'Metals & Components', is_enabled: false, is_online_enabled: false },
      { key: 'tools', label: 'Tools & Equipment', is_enabled: false, is_online_enabled: false },
    ];
    const existing = Array.isArray(shop?.inventory_types_config) ? shop.inventory_types_config : [];
    if (existing.length === 0) return defaults;
    const merged = [...existing];
    defaults.forEach((d) => {
      if (!merged.some((x) => x.key === d.key)) merged.push(d);
    });
    return merged;
  })(),
  theme_config: mergeShopTheme(shop?.theme_config),
});

export const ShopProfileModal = ({ isOpen, onClose }) => {
  const { activeShop, updateActiveShop, hasRole } = useAuth();

  const [formData, setFormData] = useState(() => buildInitialFormState(activeShop));
  const [customTypeLabel, setCustomTypeLabel] = useState('');
  const [filePickerTarget, setFilePickerTarget] = useState(null);
  const [sfPaymentForm, setSfPaymentForm] = useState({
    key_id: '',
    key_secret: '',
    has_key_secret: false,
    is_enabled: false,
  });

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    if (isOpen && activeShop) {
      setFormData(buildInitialFormState(activeShop));
      setSuccessMsg(null);
      setErrorMsg(null);
      apiRequest('/payments/storefront/settings')
        .then((res) => {
          if (res.success && res.settings) {
            setSfPaymentForm({
              key_id: res.settings.key_id || '',
              key_secret: '',
              has_key_secret: Boolean(res.settings.has_key_secret),
              is_enabled: Boolean(res.settings.is_enabled),
            });
          }
        })
        .catch(() => {});
    }
  }, [isOpen, activeShop]);

  if (!isOpen) return null;

  const canEdit = hasRole(['ADMIN']);
  const themeCfg = mergeShopTheme(formData.theme_config);
  const setThemeField = (field, val) => {
    setFormData((prev) => ({
      ...prev,
      theme_config: {
        ...mergeShopTheme(prev.theme_config),
        [field]: val,
      },
    }));
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const saved = await uploadShopFile({ file, module: 'branding', entityRef: 'logo' });
      if (saved?.public_url) {
        setFormData((prev) => ({ ...prev, logo_url: saved.public_url }));
      }
    } catch (err) {
      setErrorMsg(err.message || 'Logo upload failed.');
    }
  };

  const handleBannerUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const saved = await uploadShopFile({ file, module: 'branding', entityRef: 'banners' });
      if (saved?.public_url) {
        setFormData((prev) => ({ ...prev, banner_url: saved.public_url }));
      }
    } catch (err) {
      setErrorMsg(err.message || 'Banner upload failed.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit) {
      setErrorMsg('Only Admin users can modify the shop profile.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await apiRequest('/shops/current', {
        method: 'PUT',
        body: JSON.stringify(formData),
      });

      if (sfPaymentForm.is_enabled || sfPaymentForm.key_id || sfPaymentForm.key_secret) {
        await apiRequest('/payments/storefront/settings', {
          method: 'PUT',
          body: JSON.stringify({
            key_id: sfPaymentForm.key_id,
            key_secret: sfPaymentForm.key_secret,
            is_enabled: sfPaymentForm.is_enabled,
          }),
        }).catch((payErr) => {
          throw new Error(payErr.message || 'Shop profile saved, but Razorpay settings failed');
        });
      }

      if (res.success && res.shop) {
        updateActiveShop(res.shop);
        setSuccessMsg('Shop profile updated successfully!');
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update shop profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Shop Profile & Branding</h2>
              <p className="text-xs text-slate-500">Configure shop details, logo, and banner</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs flex items-center gap-2">
              <Check className="w-4 h-4 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Banner */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Shop Header Banner
            </label>
            <div className="relative h-32 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center group">
              {formData.banner_url ? (
                <img
                  src={resolveMediaUrl(formData.banner_url)}
                  alt="Shop Banner"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs text-slate-400 font-medium">No banner specified</span>
              )}

              {canEdit && (
                <label className="absolute inset-0 bg-black/40 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 cursor-pointer text-xs font-semibold">
                  <Upload className="w-4 h-4" />
                  <span>Upload / Replace Banner</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleBannerUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {canEdit && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-amber-700" />
                  <span>Upload Banner</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleBannerUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setFilePickerTarget('banner')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                  <span>Pick from Files</span>
                </button>
                {formData.banner_url && (
                  <button
                    type="button"
                    onClick={() => setFormData((p) => ({ ...p, banner_url: '' }))}
                    className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-medium text-red-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Logo & Basic Info */}
          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <div className="w-28 flex-shrink-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shop Logo
              </label>
              <div className="relative w-24 h-24 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center group mx-auto sm:mx-0">
                {formData.logo_url ? (
                  <img
                    src={resolveMediaUrl(formData.logo_url)}
                    alt="Logo"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Building2 className="w-8 h-8 text-slate-300" />
                )}

                {canEdit && (
                  <label className="absolute inset-0 bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 cursor-pointer text-[10px] font-semibold text-center p-1">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setFilePickerTarget('logo')}
                  className="mt-1.5 w-24 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-medium text-slate-600 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FolderOpen className="w-3 h-3" /> Pick Logo
                </button>
              )}
            </div>

            <div className="flex-1 space-y-3 w-full">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Shop Name *
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  required
                  disabled={!canEdit}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tagline / Slogan
                </label>
                <input
                  type="text"
                  name="tagline"
                  value={formData.tagline}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="e.g. Certified Hallmark Jewellery & Fine Stones"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
          </div>

          {/* Enabled Inventory Types */}
          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Enabled Inventory Types &amp; Online Storefront Visibility
            </label>
            <div className="space-y-2">
              {formData.inventory_types_config.map((t, idx) => (
                <div key={t.key} className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(t.is_enabled)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFormData((prev) => ({
                          ...prev,
                          inventory_types_config: prev.inventory_types_config.map((x, i) =>
                            i === idx ? { ...x, is_enabled: checked, is_online_enabled: checked ? x.is_online_enabled : false } : x
                          ),
                        }));
                      }}
                    />
                    <span>{t.label}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit || !t.is_enabled}
                      checked={Boolean(t.is_online_enabled)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFormData((prev) => ({
                          ...prev,
                          inventory_types_config: prev.inventory_types_config.map((x, i) =>
                            i === idx ? { ...x, is_online_enabled: checked } : x
                          ),
                        }));
                      }}
                    />
                    <span>Show Online</span>
                    {t.is_enabled && t.is_online_enabled && (
                      <span className="text-[10px] text-slate-400">(Hidden online until stock &gt; 0)</span>
                    )}
                  </label>
                </div>
              ))}
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add custom type (e.g. Silverware)..."
                  value={customTypeLabel}
                  onChange={(e) => setCustomTypeLabel(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    const lbl = customTypeLabel.trim();
                    if (!lbl) return;
                    const key = lbl.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                    if (formData.inventory_types_config.some((x) => x.key === key)) return;
                    setFormData((prev) => ({
                      ...prev,
                      inventory_types_config: [
                        ...prev.inventory_types_config,
                        { key, label: lbl, is_enabled: true, is_online_enabled: true },
                      ],
                    }));
                    setCustomTypeLabel('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
          </div>

          {/* Manufacturing Job Cards Toggle */}
          <div className="pt-2 border-t border-slate-100">
            <label className="flex items-center justify-between px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs cursor-pointer">
              <div>
                <span className="font-semibold text-slate-800 block">Manufacturing Job Cards (FMS)</span>
                <span className="text-[11px] text-slate-500">Unlock Karigar Issue/Return vouchers, weight loss tracking &amp; QC gates in /fms</span>
              </div>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={Boolean(formData.is_manufacturing_enabled)}
                onChange={(e) => setFormData((p) => ({ ...p, is_manufacturing_enabled: e.target.checked }))}
              />
            </label>
          </div>

          {/* Contact Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Phone
              </label>
              <input
                type="text"
                name="phone"
                value={formData.phone}
                onChange={handleInputChange}
                disabled={!canEdit}
                placeholder="+91 98290 12345"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Official Email
              </label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                disabled={!canEdit}
                placeholder="contact@shop.com"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* GSTIN & Currency */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GSTIN / Tax ID
              </label>
              <input
                type="text"
                name="gstin"
                value={formData.gstin}
                onChange={handleInputChange}
                disabled={!canEdit}
                placeholder="08AABCN1234F1Z5"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Currency Code
              </label>
              <input
                type="text"
                name="currency"
                value={formData.currency}
                onChange={handleInputChange}
                disabled={!canEdit}
                placeholder="INR"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Currency Symbol
              </label>
              <input
                type="text"
                name="currency_symbol"
                value={formData.currency_symbol}
                onChange={handleInputChange}
                disabled={!canEdit}
                placeholder="₹"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Showroom / Boutique Address
            </label>
            <textarea
              name="address"
              value={formData.address}
              onChange={handleInputChange}
              rows={2}
              disabled={!canEdit}
              placeholder="Suite 401, Gold Souk Heritage Plaza, MG Road, Jaipur..."
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {/* Statutory Billing, Hallmark & Bank Details */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div>
              <h3 className="text-xs font-bold text-slate-800">GST, BIS Hallmark &amp; Bank Print Profile</h3>
              <p className="text-[11px] text-slate-500">Printed automatically on Tax Invoices, Credit/Debit Notes, and Delivery Challans</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">GST State Code</label>
                <input
                  type="text"
                  name="state_code"
                  value={formData.state_code}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="e.g. 08 (Rajasthan)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">BIS Hallmark License No.</label>
                <input
                  type="text"
                  name="hallmark_license_no"
                  value={formData.hallmark_license_no}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="HM/CML-XXXXXXX"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bank Name</label>
                <input
                  type="text"
                  name="bank_name"
                  value={formData.bank_name}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="e.g. HDFC Bank"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bank Branch</label>
                <input
                  type="text"
                  name="bank_branch"
                  value={formData.bank_branch}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="e.g. Johari Bazar, Jaipur"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bank Account Number</label>
                <input
                  type="text"
                  name="bank_account_no"
                  value={formData.bank_account_no}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="XXXX XXXX XXXX"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">IFSC Code</label>
                <input
                  type="text"
                  name="bank_ifsc"
                  value={formData.bank_ifsc}
                  onChange={handleInputChange}
                  disabled={!canEdit}
                  placeholder="HDFC0000XXX"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase text-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default Invoice Terms &amp; Jurisdiction</label>
              <input
                type="text"
                name="invoice_terms"
                value={formData.invoice_terms}
                onChange={handleInputChange}
                disabled={!canEdit}
                placeholder="Subject to local jurisdiction. BIS Hallmarked Purity Guaranteed."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>
          </div>

          {/* Storefront Online Payment Gateway (Razorpay) */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-700" />
                <div>
                  <h3 className="text-xs font-bold text-slate-800">Storefront Online Payments (Razorpay)</h3>
                  <p className="text-[11px] text-slate-500">
                    Accept direct customer payments on /shop/{activeShop?.slug}. Secret is AES-256 encrypted at rest.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={sfPaymentForm.is_enabled}
                  onChange={(e) => setSfPaymentForm((p) => ({ ...p, is_enabled: e.target.checked }))}
                  className="rounded border-slate-300 text-amber-700"
                />
                <span>Enabled</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Razorpay Key ID</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={sfPaymentForm.key_id}
                  onChange={(e) => setSfPaymentForm((p) => ({ ...p, key_id: e.target.value }))}
                  placeholder="rzp_live_... or rzp_test_..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Razorpay Key Secret {sfPaymentForm.has_key_secret && <span className="text-emerald-700">(Saved)</span>}
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  disabled={!canEdit}
                  value={sfPaymentForm.key_secret}
                  onChange={(e) => setSfPaymentForm((p) => ({ ...p, key_secret: e.target.value }))}
                  placeholder={sfPaymentForm.has_key_secret ? '•••••••• (leave blank to keep)' : 'Enter Key Secret'}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Appearance & Brand Theme (ERP Only) */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-amber-700" />
                <div>
                  <h3 className="text-xs font-bold text-slate-800">
                    Appearance &amp; Brand Theme (ERP Workspace Only)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Applies to internal staff ERP screens only. Public Online Storefront (/shop/*) remains locked to platform defaults.
                  </p>
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, theme_config: { ...DEFAULT_SHOP_THEME } }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset to Default</span>
                </button>
              )}
            </div>

            {/* Jewellery-Friendly Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 block">Curated Jewellery Presets</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {THEME_PRESETS.map((preset) => {
                  const selected =
                    themeCfg.primary_color.toLowerCase() === preset.primary_color &&
                    themeCfg.secondary_color.toLowerCase() === preset.secondary_color;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          theme_config: {
                            ...mergeShopTheme(prev.theme_config),
                            primary_color: preset.primary_color,
                            secondary_color: preset.secondary_color,
                          },
                        }))
                      }
                      className={`p-2 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                        selected ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="w-4 h-4 rounded-full border border-black/10" style={{ backgroundColor: preset.primary_color }} />
                        <span className="w-3 h-3 rounded-full border border-black/10" style={{ backgroundColor: preset.secondary_color }} />
                      </div>
                      <span className="text-[11px] font-medium text-slate-800 block truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Color Pickers + Font */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Primary Color</label>
                <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <input
                    type="color"
                    disabled={!canEdit}
                    value={themeCfg.primary_color}
                    onChange={(e) => setThemeField('primary_color', e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="text-xs font-mono text-slate-700">{themeCfg.primary_color}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Secondary / Accent Color</label>
                <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <input
                    type="color"
                    disabled={!canEdit}
                    value={themeCfg.secondary_color}
                    onChange={(e) => setThemeField('secondary_color', e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="text-xs font-mono text-slate-700">{themeCfg.secondary_color}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Font Family</label>
                <select
                  disabled={!canEdit}
                  value={themeCfg.font_family}
                  onChange={(e) => setThemeField('font_family', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                >
                  {THEME_FONT_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Corner Radius & Sidebar Style */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Corner Radius</label>
                <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  {THEME_RADIUS_OPTIONS.map((rad) => (
                    <button
                      key={rad.value}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setThemeField('border_radius', rad.value)}
                      className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        themeCfg.border_radius === rad.value
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {rad.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sidebar Style</label>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  {THEME_SIDEBAR_OPTIONS.map((sb) => (
                    <button
                      key={sb.value}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setThemeField('sidebar_style', sb.value)}
                      className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        themeCfg.sidebar_style === sb.value
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {sb.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Preview Swatch */}
            <ErpThemeScope themeOverride={themeCfg} className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50">
              <div className="flex items-stretch text-xs">
                <div
                  className={`w-28 p-2.5 flex flex-col gap-1 border-r ${
                    themeCfg.sidebar_style === 'dark' ? 'border-white/10 text-neutral-200' : 'bg-white border-slate-200 text-slate-700'
                  }`}
                  style={themeCfg.sidebar_style === 'dark' ? { backgroundColor: themeCfg.secondary_color } : undefined}
                >
                  <span className="text-[10px] uppercase opacity-60 font-semibold">Sidebar</span>
                  <div className="px-2 py-1 rounded-xl bg-amber-700 text-white text-[10px] font-medium truncate">
                    Active Tab
                  </div>
                  <div className="px-2 py-1 text-[10px] opacity-80 truncate">Other Tab</div>
                </div>
                <div className="flex-1 p-3 flex flex-wrap items-center justify-between gap-2 bg-white">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Live ERP Preview • {themeCfg.font_family}
                    </div>
                    <div className="text-[11px] text-amber-700 font-medium">
                      Primary Accent &amp; {themeCfg.border_radius} corners
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="px-2.5 py-1 rounded-xl text-[10px] font-semibold text-white"
                      style={{ backgroundColor: themeCfg.secondary_color }}
                    >
                      Secondary
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-amber-700 text-white text-[11px] font-medium">
                      Primary Action
                    </span>
                  </div>
                </div>
              </div>
            </ErpThemeScope>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              {!canEdit && '⚠️ Only Admin role can save changes.'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Cancel
              </button>

              {canEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-md shadow-amber-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Profile Changes'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      <FilePickerModal
        isOpen={Boolean(filePickerTarget)}
        onClose={() => setFilePickerTarget(null)}
        module="branding"
        entityRef={filePickerTarget === 'banner' ? 'banners' : 'logo'}
        title={filePickerTarget === 'logo' ? 'Select or Upload Shop Logo' : 'Select or Upload Shop Banner'}
        onSelect={(url) => {
          if (filePickerTarget === 'logo') {
            setFormData((prev) => ({ ...prev, logo_url: url }));
          } else if (filePickerTarget === 'banner') {
            setFormData((prev) => ({ ...prev, banner_url: url }));
          }
        }}
      />
    </div>
  );
};
