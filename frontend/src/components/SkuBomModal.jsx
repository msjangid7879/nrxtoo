import React, { useEffect, useState } from 'react';
import { X, Layers, Check, FolderOpen } from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { uploadShopFiles } from '../utils/filesService.js';
import { resolveMediaUrl } from '../utils/imageUrl.js';
import { FilePickerModal } from './FilePickerModal.jsx';
import { ScaleReadButton } from './ScaleReadButton.jsx';
import { MasterSelect } from './MasterSelect.jsx';
import { AuditBadge } from './AuditBadge.jsx';

export const SkuBomModal = ({
  isOpen,
  onClose,
  onSaved,
  initialBom = null,
  showCreateInventoryOption = false,
}) => {
  const emptyForm = {
    sku: '',
    item_name: '',
    design_no: '',
    category: 'Jewellery',
    metal: 'Gold',
    fineness: '22K (916)',
    color: 'Yellow',
    size: '',
    gross_wt: '',
    net_wt: '',
    comp_wt: '',
    fine_wt: '',
    wastage_pct: '',
    metal_rate_per_g: '',
    labour_rate: '',
    default_process_ids: [],
    stone_bom: [],
    component_bom: [],
    images: [],
    cad_files: [],
    source_design_request_id: null,
    is_public: true,
    assigned_client_id: '',
    assigned_client_code: '',
    assigned_client_name: '',
    also_create_inventory: showCreateInventoryOption,
    selling_price: '',
    current_stock: '1',
  };

  const [form, setForm] = useState(emptyForm);
  const [processes, setProcesses] = useState([]);
  const [clients, setClients] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (initialBom) {
      setForm({
        ...emptyForm,
        ...initialBom,
        sku: initialBom.sku || '',
        item_name: initialBom.item_name || '',
        stone_bom: Array.isArray(initialBom.stone_bom) ? initialBom.stone_bom : [],
        component_bom: Array.isArray(initialBom.component_bom) ? initialBom.component_bom : [],
        images: Array.isArray(initialBom.images) ? initialBom.images : [],
        cad_files: Array.isArray(initialBom.cad_files) ? initialBom.cad_files : [],
        source_design_request_id: initialBom.source_design_request_id || initialBom.id && initialBom.request_no ? initialBom.id : null,
        default_process_ids: Array.isArray(initialBom.default_process_ids)
          ? initialBom.default_process_ids
          : [],
        is_public: initialBom.is_public === undefined ? true : Boolean(initialBom.is_public),
        assigned_client_id: initialBom.assigned_client_id ? String(initialBom.assigned_client_id) : '',
        assigned_client_code: initialBom.assigned_client_code || '',
        assigned_client_name: initialBom.assigned_client_name || '',
        also_create_inventory: showCreateInventoryOption && !initialBom.id,
      });
    } else {
      setForm({ ...emptyForm, also_create_inventory: showCreateInventoryOption });
    }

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
  }, [isOpen, initialBom]);

  if (!isOpen) return null;

  const metalCost = Math.round(Number(form.net_wt || 0) * Number(form.metal_rate_per_g || 0));
  const stoneCost = Math.round(
    (form.stone_bom || []).reduce((s, st) => s + Number(st.total_ct || 0) * Number(st.setting_rate || 0), 0)
  );
  const componentCost = Math.round(
    (form.component_bom || []).reduce((s, cp) => s + Number(cp.pcs || 1) * Number(cp.rate || 0), 0)
  );
  const labourCost = Math.round(Number(form.labour_rate || 0));
  const totalCost = metalCost + stoneCost + componentCost + labourCost;

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!form.sku.trim()) {
      setError('SKU code is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest('/inventory/sku-boms', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          sku: form.sku.toUpperCase().trim(),
          is_public: Boolean(form.is_public),
          assigned_client_id: form.assigned_client_id ? Number(form.assigned_client_id) : null,
          assigned_client_code: form.assigned_client_code || null,
          assigned_client_name: form.assigned_client_name || null,
          cost_breakdown_snapshot: {
            metal_cost: metalCost,
            stone_cost: stoneCost,
            component_cost: componentCost,
            labour_cost: labourCost,
            total_cost: totalCost,
            updated_at: new Date().toISOString(),
          },
        }),
      });
      if (res.success) {
        if (onSaved) onSaved(res.bom);
        onClose();
      }
    } catch (err) {
      setError(err.message || 'Failed to save SKU & BOM.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Create / Update SKU &amp; BOM</h3>
              <p className="text-[11px] text-neutral-500">Single shared SKU master for Inventory &amp; Production</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {error && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">SKU Code *</label>
              <input
                required
                value={form.sku}
                onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value.toUpperCase() }))}
                placeholder="e.g. JWL-1042"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Item Name *</label>
              <input
                required
                value={form.item_name}
                onChange={(e) => setForm((p) => ({ ...p, item_name: e.target.value }))}
                placeholder="e.g. 22K Kundan Pendant"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Design No</label>
              <input
                value={form.design_no}
                onChange={(e) => setForm((p) => ({ ...p, design_no: e.target.value }))}
                placeholder="e.g. D-201"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Item Type / Sub-Category</label>
              <MasterSelect
                moduleKey="inventory"
                masterType="jewellery_subcategory"
                value={form.category}
                onChange={(val) => setForm((p) => ({ ...p, category: val }))}
                placeholder="Select category..."
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal &amp; Purity</label>
              <div className="grid grid-cols-2 gap-1.5">
                <MasterSelect
                  moduleKey="inventory"
                  masterType="metal_type"
                  value={form.metal}
                  onChange={(val) => setForm((p) => ({ ...p, metal: val }))}
                  placeholder="Metal"
                />
                <MasterSelect
                  moduleKey="inventory"
                  masterType="purity"
                  value={form.fineness}
                  onChange={(val) => setForm((p) => ({ ...p, fineness: val }))}
                  placeholder="Purity"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-medium text-neutral-600">Net Wt (g)</label>
                <ScaleReadButton currentValue={form.net_wt} onWeight={(w) => setForm((p) => ({ ...p, net_wt: w }))} />
              </div>
              <input
                type="number"
                step="0.001"
                value={form.net_wt}
                onChange={(e) => setForm((p) => ({ ...p, net_wt: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-medium text-neutral-600">Gross Wt (g)</label>
                <ScaleReadButton currentValue={form.gross_wt} onWeight={(w) => setForm((p) => ({ ...p, gross_wt: w }))} />
              </div>
              <input
                type="number"
                step="0.001"
                value={form.gross_wt}
                onChange={(e) => setForm((p) => ({ ...p, gross_wt: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Metal Rate / g</label>
              <input
                type="number"
                value={form.metal_rate_per_g}
                onChange={(e) => setForm((p) => ({ ...p, metal_rate_per_g: e.target.value }))}
                placeholder="e.g. 7200"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Labour Rate</label>
              <input
                type="number"
                value={form.labour_rate}
                onChange={(e) => setForm((p) => ({ ...p, labour_rate: e.target.value }))}
                placeholder="0"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Selling Price (Retail)</label>
              <input
                type="number"
                value={form.selling_price}
                onChange={(e) => setForm((p) => ({ ...p, selling_price: e.target.value }))}
                placeholder="0"
                className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
          </div>

          {processes.length > 0 && (
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1.5">Default Process Sequence</label>
              <div className="flex flex-wrap gap-1.5">
                {processes.map((pr) => {
                  const active = (form.default_process_ids || []).includes(pr.code);
                  return (
                    <button
                      key={pr.code}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          default_process_ids: active
                            ? p.default_process_ids.filter((c) => c !== pr.code)
                            : [...p.default_process_ids, pr.code],
                        }))
                      }
                      className={`px-2.5 py-1 rounded-lg font-mono border cursor-pointer ${
                        active ? 'bg-amber-700 text-white border-amber-700' : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                      }`}
                    >
                      {pr.code}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stone BOM */}
          <div className="space-y-2 pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-800">Stone BOM Lines</span>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    stone_bom: [...(p.stone_bom || []), { stone_sku: '', pcs: 1, wt_per_pcs: 0, total_ct: 0, setting_rate: 0 }],
                  }))
                }
                className="px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 rounded-lg font-medium cursor-pointer"
              >
                + Add Stone Row
              </button>
            </div>
            {(form.stone_bom || []).map((st, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 bg-neutral-50 p-2 rounded-xl border border-neutral-200">
                <input
                  placeholder="Stone SKU / Name"
                  value={st.stone_sku}
                  onChange={(e) => setForm((p) => ({ ...p, stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, stone_sku: e.target.value } : x)) }))}
                  className="px-2 py-1 bg-white border border-neutral-200 rounded"
                />
                <input
                  type="number"
                  placeholder="Pcs"
                  value={st.pcs}
                  onChange={(e) => {
                    const pcs = Number(e.target.value || 0);
                    setForm((p) => ({
                      ...p,
                      stone_bom: p.stone_bom.map((x, i) =>
                        i === idx ? { ...x, pcs, total_ct: Number((pcs * Number(x.wt_per_pcs || 0)).toFixed(3)) } : x
                      ),
                    }));
                  }}
                  className="px-2 py-1 bg-white border border-neutral-200 rounded"
                />
                <input
                  type="number"
                  step="0.001"
                  placeholder="Wt/Pcs (ct)"
                  value={st.wt_per_pcs}
                  onChange={(e) => {
                    const w = Number(e.target.value || 0);
                    setForm((p) => ({
                      ...p,
                      stone_bom: p.stone_bom.map((x, i) =>
                        i === idx ? { ...x, wt_per_pcs: w, total_ct: Number((Number(x.pcs || 0) * w).toFixed(3)) } : x
                      ),
                    }));
                  }}
                  className="px-2 py-1 bg-white border border-neutral-200 rounded"
                />
                <input
                  type="number"
                  placeholder="Rate / ct"
                  value={st.setting_rate}
                  onChange={(e) => setForm((p) => ({ ...p, stone_bom: p.stone_bom.map((x, i) => (i === idx ? { ...x, setting_rate: e.target.value } : x)) }))}
                  className="px-2 py-1 bg-white border border-neutral-200 rounded"
                />
                <span className="px-2 py-1 bg-neutral-100 rounded font-mono text-center">{st.total_ct} ct</span>
                <button type="button" onClick={() => setForm((p) => ({ ...p, stone_bom: p.stone_bom.filter((_, i) => i !== idx) }))} className="text-rose-600 cursor-pointer">Remove</button>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <label className="block font-semibold text-neutral-800">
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 border border-neutral-200 text-[11px] font-mono text-neutral-800"
                  >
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
              <p className="text-[11px] text-neutral-400">No CAD attachments linked yet.</p>
            )}
          </div>

          {/* SKU Images (stored under shops/shop_<id>/sku/<skuId>/) */}
          <div className="space-y-2 pt-2 border-t border-neutral-100">
            <label className="block font-semibold text-neutral-800">SKU Images (Inherited by Job Cards)</label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length === 0) return;
                  try {
                    const res = await uploadShopFiles({
                      files,
                      module: 'sku',
                      entityRef: form.sku || 'unassigned',
                    });
                    const urls = (res.files || []).map((f) => f.public_url).filter(Boolean);
                    setForm((p) => ({ ...p, images: [...(p.images || []), ...urls] }));
                  } catch (err) {
                    setError(err.message || 'Upload failed.');
                  } finally {
                    e.target.value = '';
                  }
                }}
                className="text-[11px] text-neutral-500 file:mr-2 file:py-1 file:px-3 file:rounded-lg file:border file:border-neutral-200 file:bg-neutral-50 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-700" /> Pick from Files
              </button>
            </div>
            {(form.images || []).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {(form.images || []).map((src, i) => (
                  <div key={i} className="relative border border-neutral-200 rounded-xl p-1 bg-neutral-50">
                    <img src={resolveMediaUrl(src)} alt={`SKU ${i + 1}`} className="w-14 h-14 object-contain rounded-lg" />
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, images: p.images.filter((_, idx) => idx !== i) }))}
                      className="text-[10px] text-rose-600 block mx-auto mt-0.5 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Visibility & Client Assignment */}
          <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_public !== false}
                  onChange={(e) => setForm((p) => ({ ...p, is_public: e.target.checked }))}
                />
                <span>Public on Storefront &amp; Shared Public Catalogues</span>
              </label>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  form.is_public !== false
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {form.is_public !== false ? 'Public SKU' : 'Private / Exclusive SKU'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                  Assigned Client Code (Optional — Exclusive Design)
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
                  className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono text-xs"
                >
                  <option value="">None (General Store Catalogue)</option>
                  {clients.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.client_code}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-neutral-500">
                {form.is_public !== false
                  ? 'Visible in the online storefront and shareable public catalogues.'
                  : 'Assigned strictly by anonymized client_code; hidden from public storefront and visible only to the assigned client and authorized admins.'}
              </p>
            </div>
          </div>

          {showCreateInventoryOption && (
            <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
              <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.also_create_inventory)}
                  onChange={(e) => setForm((p) => ({ ...p, also_create_inventory: e.target.checked }))}
                />
                <span>Also add finished Jewellery item in Inventory linked to this SKU &amp; BOM</span>
              </label>
              {form.also_create_inventory && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <input
                    type="number"
                    placeholder="Selling Price"
                    value={form.selling_price}
                    onChange={(e) => setForm((p) => ({ ...p, selling_price: e.target.value }))}
                    className="px-3 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    placeholder="Opening Stock Qty"
                    value={form.current_stock}
                    onChange={(e) => setForm((p) => ({ ...p, current_stock: e.target.value }))}
                    className="px-3 py-1.5 border border-neutral-200 rounded-lg bg-white"
                  />
                </div>
              )}
            </div>
          )}

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-amber-900">Estimated BOM Cost:</span>
            <span className="font-mono font-semibold text-amber-900">
              Metal ₹{metalCost.toLocaleString()} + Stone ₹{stoneCost.toLocaleString()} + Labour ₹{labourCost.toLocaleString()} = Total ₹{totalCost.toLocaleString()}
            </span>
          </div>

          {initialBom && (
            <AuditBadge variant="footer" record={initialBom} />
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-700 cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save SKU & BOM'}</span>
            </button>
          </div>
        </form>
      </div>

      <FilePickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        module="sku"
        entityRef={form.sku || 'unassigned'}
        title="Pick or Upload SKU Image"
        onSelect={(url) => setForm((p) => ({ ...p, images: [...(p.images || []), url] }))}
      />
    </div>
  );
};
