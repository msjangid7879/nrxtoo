import React from 'react';
import { Plus, Trash2, CheckSquare } from 'lucide-react';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import {
  computeMetalPurchaseRow,
  computeStonePurchaseRow,
  computeToolsPurchaseRow,
} from '../../utils/purchaseCalculations.js';

export const makeDefaultPurchaseRow = (mode = 'STONE', defaultVault = 'MAIN_VAULT') => {
  if (mode === 'METAL') {
    return computeMetalPurchaseRow({
      mt_type: 'Raw / Bullion',
      metal: 'Gold',
      metal_code: '',
      title: '24K (999)',
      wastage_pct: 0,
      final_fine_pct: 99.9,
      metal_color: 'Yellow',
      size_len: '',
      lot_no: '',
      wt_per_pcs: '',
      pcs: 1,
      weight: '',
      rate_in: 'Gms',
      cost_rate: '',
      discount_pct: 0,
      discount_amt: 0,
      margin_pct: 0,
      mtm_lrate: 0,
      location: defaultVault,
    });
  }
  if (mode === 'TOOLS') {
    return computeToolsPurchaseRow({
      tools_name: '',
      tools_group: 'Weighing Scale',
      lot_no: '',
      pcs: 1,
      weight: 0,
      unit: 'pcs',
      rate_in: 'Pcs',
      cost_rate: '',
      discount_pct: 0,
      discount_amt: 0,
      location: defaultVault,
      remark: '',
      pay_mode: '',
      cheque_no: '',
      cheque_date: '',
      bank_name: '',
    });
  }
  return computeStonePurchaseRow({
    line_type: 'Actual',
    lot_no: '',
    stone_sku: '',
    stone: 'Diamond',
    stone_group: 'Natural Diamond',
    shape: 'Round Brilliant',
    color: 'F',
    quality: 'VVS1',
    origin: 'Natural',
    treatment: 'Untreated',
    size: '',
    wt_per_pcs: '',
    pcs: 1,
    weight_cts: '',
    weight_gms: '',
    gross_wt: '',
    net_ratio_pct: 100,
    rate_in: 'Cts',
    cost_rate: '',
    discount_pct: 0,
    discount_amt: 0,
    update_masters: false,
    location: defaultVault,
  });
};

const MasterDropdownCell = ({
  options = [],
  value = '',
  onChange,
  allowFreeText = false,
  placeholder = 'Select...',
  widthClass = 'min-w-[110px]',
}) => {
  const hasMatch = options.some(
    (o) =>
      String(o.code || '').toUpperCase() === String(value || '').toUpperCase() ||
      String(o.label || '').toLowerCase() === String(value || '').toLowerCase()
  );

  if (allowFreeText) {
    const listId = `dl-${placeholder.replace(/[^a-z0-9]/gi, '')}-${options.length}`;
    return (
      <>
        <input
          type="text"
          list={listId}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${widthClass} w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg text-[11px] focus:outline-none focus:border-amber-700`}
        />
        <datalist id={listId}>
          {options.map((opt) => (
            <option key={opt.id || opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </datalist>
      </>
    );
  }

  return (
    <select
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      className={`${widthClass} w-full px-2 py-1.5 bg-white border border-neutral-200 rounded-lg text-[11px] focus:outline-none focus:border-amber-700`}
    >
      <option value="">{placeholder}</option>
      {!hasMatch && value && <option value={value}>{value}</option>}
      {options.map((opt) => (
        <option key={opt.id || opt.code} value={opt.code}>
          {opt.label !== opt.code ? `${opt.code} — ${opt.label}` : opt.label}
        </option>
      ))}
    </select>
  );
};

export const StonePurchaseGrid = ({
  rows = [],
  onChangeRows,
  mastersMap = {},
  inventoryItems = [],
  currency = '₹',
  hideCosting = false,
  canEdit = true,
  defaultVault = 'MAIN_VAULT',
}) => {
  const stoneItems = (inventoryItems || []).filter((it) => it.category === 'Stones');
  const originOptions = [
    { code: 'Natural', label: 'Natural' },
    { code: 'Lab Grown', label: 'Lab Grown' },
    { code: 'Burma', label: 'Burma' },
    { code: 'Ceylon', label: 'Ceylon' },
    { code: 'Zambia', label: 'Zambia' },
    { code: 'Colombia', label: 'Colombia' },
    { code: 'Surat', label: 'Surat' },
  ];

  const updateRow = (idx, patch, extra = {}) => {
    onChangeRows(
      rows.map((r, i) => {
        if (i !== idx) return r;
        const merged = { ...r, ...patch, ...extra };
        return computeStonePurchaseRow(merged);
      })
    );
  };

  const applyInventorySku = (idx, skuVal) => {
    const clean = String(skuVal || '').trim().toUpperCase();
    const match = stoneItems.find(
      (it) => String(it.sku || '').toUpperCase() === clean || String(it.lot_code || '').toUpperCase() === clean
    );
    if (!match) {
      updateRow(idx, { stone_sku: clean, sku: clean });
      return;
    }
    updateRow(idx, {
      inventory_item_id: match.id,
      stone_sku: match.sku,
      sku: match.sku,
      lot_no: match.lot_code || rows[idx]?.lot_no || '',
      stone: match.stone_type || rows[idx]?.stone || '',
      stone_group: match.stone_group || rows[idx]?.stone_group || '',
      shape: match.shape_cut || rows[idx]?.shape || '',
      color: match.color || rows[idx]?.color || '',
      quality: match.clarity || rows[idx]?.quality || '',
      cost_rate: match.avg_rate_per_ct || match.cost_price || rows[idx]?.cost_rate || '',
      item_name: match.name || match.stone_type || match.sku,
    });
  };

  const totals = rows.reduce(
    (acc, r) => {
      const c = computeStonePurchaseRow(r);
      return {
        pcs: acc.pcs + Number(c.pcs || 0),
        cts: acc.cts + Number(c.weight_cts || 0),
        gms: acc.gms + Number(c.weight_gms || 0),
        gross: acc.gross + Number(c.gross_wt || 0),
        disc: acc.disc + Number(c.discount_amt || 0),
        amt: acc.amt + Number(c.line_type === 'Approval' ? 0 : c.cost_amt || 0),
      };
    },
    { pcs: 0, cts: 0, gms: 0, gross: 0, disc: 0, amt: 0 }
  );

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 bg-neutral-50/70">
        <div>
          <h3 className="text-xs font-semibold text-neutral-900">Diamond / Stone Purchase Line Grid</h3>
          <p className="text-[11px] text-neutral-500">
            Ct ↔ Gm auto-converts (1 ct = 0.2 g). Check Update Stone Masters to register new stone values on save.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => onChangeRows([...rows, makeDefaultPurchaseRow('STONE', defaultVault)])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stone Row</span>
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wider text-neutral-600 whitespace-nowrap">
              <th className="py-2.5 px-2 sticky left-0 bg-neutral-50 z-10">#</th>
              <th className="py-2.5 px-2">Type</th>
              <th className="py-2.5 px-2">Lot No</th>
              <th className="py-2.5 px-2">Stone SKU</th>
              <th className="py-2.5 px-2">Stone</th>
              <th className="py-2.5 px-2">Group</th>
              <th className="py-2.5 px-2">Shape</th>
              <th className="py-2.5 px-2">Color</th>
              <th className="py-2.5 px-2">Quality</th>
              <th className="py-2.5 px-2">Origin</th>
              <th className="py-2.5 px-2">Treatment</th>
              <th className="py-2.5 px-2">Size</th>
              <th className="py-2.5 px-2 text-right">Avg Wt</th>
              <th className="py-2.5 px-2 text-right">Wt/Pcs</th>
              <th className="py-2.5 px-2 text-right">Pcs</th>
              <th className="py-2.5 px-2 text-right">Weight (Cts)</th>
              <th className="py-2.5 px-2 text-right">Weight (Gms)</th>
              <th className="py-2.5 px-2 text-right">Gross Wt</th>
              <th className="py-2.5 px-2 text-right">Net Ratio %</th>
              <th className="py-2.5 px-2">Rate In</th>
              {!hideCosting && <th className="py-2.5 px-2 text-right">Cost Rate</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Disc %</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Disc Amt</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Cost Amt</th>}
              <th className="py-2.5 px-2 text-center" title="Update Stone Masters on Save">
                Upd.Master
              </th>
              <th className="py-2.5 px-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((raw, idx) => {
              const r = computeStonePurchaseRow(raw);
              const allowCustom = Boolean(r.update_masters);
              return (
                <tr key={idx} className="hover:bg-amber-50/20 whitespace-nowrap">
                  <td className="py-2 px-2 font-mono text-neutral-500 sticky left-0 bg-white z-10">{idx + 1}</td>
                  <td className="py-2 px-2">
                    <select
                      value={r.line_type}
                      onChange={(e) => updateRow(idx, { line_type: e.target.value })}
                      className="min-w-[82px] px-2 py-1.5 bg-white border border-neutral-200 rounded-lg text-[11px]"
                    >
                      <option value="Actual">Actual</option>
                      <option value="Approval">Approval</option>
                    </select>
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.lot_no}
                      onChange={(e) => updateRow(idx, { lot_no: e.target.value.toUpperCase() })}
                      placeholder="LOT-01"
                      className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      list="stone-sku-options"
                      value={r.stone_sku}
                      onChange={(e) => applyInventorySku(idx, e.target.value)}
                      placeholder="STN-..."
                      className="w-28 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::stone_type'] || []}
                      value={r.stone}
                      allowFreeText={allowCustom}
                      onChange={(v) => updateRow(idx, { stone: v, item_name: v || r.stone_sku })}
                      placeholder="Stone..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::stone_group'] || []}
                      value={r.stone_group}
                      allowFreeText={allowCustom}
                      onChange={(v) => updateRow(idx, { stone_group: v })}
                      placeholder="Group..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::stone_shape'] || []}
                      value={r.shape}
                      allowFreeText={allowCustom}
                      onChange={(v) => updateRow(idx, { shape: v })}
                      placeholder="Shape..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::stone_color'] || []}
                      value={r.color}
                      allowFreeText={allowCustom}
                      onChange={(v) => updateRow(idx, { color: v })}
                      placeholder="Color..."
                      widthClass="min-w-[85px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::stone_clarity'] || []}
                      value={r.quality}
                      allowFreeText={allowCustom}
                      onChange={(v) => updateRow(idx, { quality: v })}
                      placeholder="Quality..."
                      widthClass="min-w-[85px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={originOptions}
                      value={r.origin}
                      allowFreeText
                      onChange={(v) => updateRow(idx, { origin: v })}
                      placeholder="Origin..."
                      widthClass="min-w-[95px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::stone_treatment'] || []}
                      value={r.treatment}
                      allowFreeText={allowCustom}
                      onChange={(v) => updateRow(idx, { treatment: v })}
                      placeholder="Treatment..."
                      widthClass="min-w-[95px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.size}
                      onChange={(e) => updateRow(idx, { size: e.target.value })}
                      placeholder="mm"
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-neutral-600">{Number(r.avg_wt || 0).toFixed(4)}</td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.0001"
                      value={raw.wt_per_pcs ?? ''}
                      onChange={(e) => updateRow(idx, { wt_per_pcs: e.target.value })}
                      placeholder="0.000"
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={raw.pcs ?? ''}
                      onChange={(e) => updateRow(idx, { pcs: e.target.value })}
                      className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={raw.weight_cts ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const num = parseFloat(val);
                          updateRow(idx, {
                            weight_cts: val,
                            weight_gms: !Number.isNaN(num) ? String(Math.round(num * 0.2 * 1000) / 1000) : '',
                          });
                        }}
                        placeholder="0.000"
                        className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                      <ScaleReadButton
                        currentValue={raw.weight_cts}
                        onWeight={(w) => updateRow(idx, { weight_cts: w })}
                      />
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={raw.weight_gms !== '' && raw.weight_gms !== undefined ? raw.weight_gms : r.weight_gms || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const num = parseFloat(val);
                        updateRow(idx, {
                          weight_gms: val,
                          weight_cts: !Number.isNaN(num) ? String(Math.round(num * 5 * 1000) / 1000) : '',
                        });
                      }}
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={raw.gross_wt ?? ''}
                      onChange={(e) => updateRow(idx, { gross_wt: e.target.value })}
                      placeholder={String(r.weight_gms || 0)}
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={raw.net_ratio_pct ?? r.net_ratio_pct}
                      onChange={(e) => updateRow(idx, { net_ratio_pct: e.target.value })}
                      className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <select
                      value={r.rate_in}
                      onChange={(e) => updateRow(idx, { rate_in: e.target.value })}
                      className="w-16 px-1.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                    >
                      <option value="Cts">Cts</option>
                      <option value="Gms">Gms</option>
                      <option value="Pcs">Pcs</option>
                    </select>
                  </td>
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.cost_rate ?? ''}
                        onChange={(e) => updateRow(idx, { cost_rate: e.target.value })}
                        placeholder="0.00"
                        className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={raw.discount_pct ?? ''}
                        onChange={(e) => updateRow(idx, { discount_pct: e.target.value, discount_mode: 'PCT' })}
                        placeholder="0"
                        className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.discount_mode === 'PCT' ? r.discount_amt : raw.discount_amt ?? ''}
                        onChange={(e) =>
                          updateRow(idx, { discount_amt: e.target.value, discount_pct: 0, discount_mode: 'AMT' })
                        }
                        placeholder="0.00"
                        className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2 text-right font-mono font-semibold text-neutral-900">
                      {currency}{Number(r.cost_amt || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  )}
                  <td className="py-2 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => updateRow(idx, { update_masters: !r.update_masters })}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        r.update_masters
                          ? 'bg-amber-50 border-amber-400 text-amber-800'
                          : 'bg-white border-neutral-200 text-neutral-400'
                      }`}
                      title="Register new values to Stone Masters"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                    </button>
                  </td>
                  <td className="py-2 px-2">
                    {canEdit && rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onChangeRows(rows.filter((_, i) => i !== idx))}
                        className="p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                        title="Remove Row"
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
            <tr className="bg-amber-50/70 border-t border-amber-200 font-mono font-semibold text-amber-950 text-[11px]">
              <td colSpan={14} className="py-2 px-3 text-right uppercase text-[10px]">Totals</td>
              <td className="py-2 px-2 text-right">{totals.pcs}</td>
              <td className="py-2 px-2 text-right">{totals.cts.toFixed(3)} ct</td>
              <td className="py-2 px-2 text-right">{totals.gms.toFixed(3)} g</td>
              <td className="py-2 px-2 text-right">{totals.gross.toFixed(3)} g</td>
              <td colSpan={hideCosting ? 3 : 5}></td>
              {!hideCosting && <td className="py-2 px-2 text-right">{currency}{totals.disc.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
              {!hideCosting && <td className="py-2 px-2 text-right">{currency}{totals.amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
              <td colSpan={2}></td>
            </tr>
          </tfoot>
        </table>
        <datalist id="stone-sku-options">
          {stoneItems.map((it) => (
            <option key={it.id} value={it.sku}>
              {it.name} ({it.current_stock} {it.unit})
            </option>
          ))}
        </datalist>
      </div>
    </div>
  );
};

export const MetalPurchaseGrid = ({
  rows = [],
  onChangeRows,
  mastersMap = {},
  inventoryItems = [],
  currency = '₹',
  hideCosting = false,
  canEdit = true,
  defaultVault = 'MAIN_VAULT',
}) => {
  const metalItems = (inventoryItems || []).filter((it) => it.category === 'Metals & Components');

  const updateRow = (idx, patch) => {
    onChangeRows(
      rows.map((r, i) => (i === idx ? computeMetalPurchaseRow({ ...r, ...patch }) : r))
    );
  };

  const applyMetalCode = (idx, codeVal) => {
    const clean = String(codeVal || '').trim().toUpperCase();
    const match = metalItems.find((it) => String(it.sku || '').toUpperCase() === clean);
    if (!match) {
      updateRow(idx, { metal_code: clean, sku: clean });
      return;
    }
    updateRow(idx, {
      inventory_item_id: match.id,
      metal_code: match.sku,
      sku: match.sku,
      metal: match.metal_type || rows[idx]?.metal || 'Gold',
      title: match.purity || rows[idx]?.title || '24K (999)',
      metal_color: match.metal_color || rows[idx]?.metal_color || 'Yellow',
      mt_type: match.shape_cut || rows[idx]?.mt_type || 'Raw / Bullion',
      lot_no: match.lot_code || rows[idx]?.lot_no || '',
      cost_rate: match.cost_price || rows[idx]?.cost_rate || '',
      item_name: match.name || `${match.metal_type || 'Gold'} ${match.purity || ''}`.trim(),
    });
  };

  const totals = rows.reduce(
    (acc, r) => {
      const c = computeMetalPurchaseRow(r);
      return {
        pcs: acc.pcs + Number(c.pcs || 0),
        wt: acc.wt + Number(c.weight || 0),
        fine: acc.fine + Number(c.fine_wt || 0),
        amt: acc.amt + Number(c.final_amt || 0),
      };
    },
    { pcs: 0, wt: 0, fine: 0, amt: 0 }
  );

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 bg-neutral-50/70">
        <div>
          <h3 className="text-xs font-semibold text-neutral-900">Metal &amp; Component Purchase Line Grid</h3>
          <p className="text-[11px] text-neutral-500">
            Fine Wt is derived from Weight × Final Fine % (Purity % + Wastage). Supports Gms, Kg, Fine Wt &amp; Pcs rates.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => onChangeRows([...rows, makeDefaultPurchaseRow('METAL', defaultVault)])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Metal Row</span>
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wider text-neutral-600 whitespace-nowrap">
              <th className="py-2.5 px-2 sticky left-0 bg-neutral-50 z-10">#</th>
              <th className="py-2.5 px-2">Mt.Type</th>
              <th className="py-2.5 px-2">Metal</th>
              <th className="py-2.5 px-2">Metal Code</th>
              <th className="py-2.5 px-2">Title (Purity)</th>
              <th className="py-2.5 px-2 text-right">Wastage %</th>
              <th className="py-2.5 px-2 text-right">Final Fine %</th>
              <th className="py-2.5 px-2">Metal Color</th>
              <th className="py-2.5 px-2">Size/L</th>
              <th className="py-2.5 px-2">LotNo</th>
              <th className="py-2.5 px-2 text-right">Wt/Pcs</th>
              <th className="py-2.5 px-2 text-right">Pcs</th>
              <th className="py-2.5 px-2 text-right">Weight</th>
              <th className="py-2.5 px-2 text-right">Fine Wt</th>
              <th className="py-2.5 px-2">Rate In</th>
              {!hideCosting && <th className="py-2.5 px-2 text-right">Cost Rate</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Disc %</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Disc Amt</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Final Rate</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Final Amt</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Margin %</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">MtM LRate</th>}
              <th className="py-2.5 px-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((raw, idx) => {
              const r = computeMetalPurchaseRow(raw);
              return (
                <tr key={idx} className="hover:bg-amber-50/20 whitespace-nowrap">
                  <td className="py-2 px-2 font-mono text-neutral-500 sticky left-0 bg-white z-10">{idx + 1}</td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::metal_purchase_type'] || []}
                      value={r.mt_type}
                      onChange={(v) => updateRow(idx, { mt_type: v })}
                      placeholder="Mt.Type..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::metal_type'] || []}
                      value={r.metal}
                      onChange={(v) => updateRow(idx, { metal: v, item_name: `${v || 'Metal'} ${r.title || ''}`.trim() })}
                      placeholder="Metal..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      list="metal-code-options"
                      value={r.metal_code}
                      onChange={(e) => applyMetalCode(idx, e.target.value)}
                      placeholder="MTL-..."
                      className="w-28 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::purity'] || []}
                      value={r.title}
                      onChange={(v) =>
                        updateRow(idx, {
                          title: v,
                          final_fine_pct: undefined,
                          fine_wt_manual: false,
                          item_name: `${r.metal || 'Metal'} ${v || ''}`.trim(),
                        })
                      }
                      placeholder="Title..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={raw.wastage_pct ?? 0}
                      onChange={(e) => updateRow(idx, { wastage_pct: e.target.value, final_fine_pct: undefined, fine_wt_manual: false })}
                      className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={raw.final_fine_pct !== undefined && raw.final_fine_pct !== '' ? raw.final_fine_pct : r.final_fine_pct}
                      onChange={(e) => updateRow(idx, { final_fine_pct: e.target.value, fine_wt_manual: false })}
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::metal_color'] || []}
                      value={r.metal_color}
                      onChange={(v) => updateRow(idx, { metal_color: v })}
                      placeholder="Color..."
                      widthClass="min-w-[90px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.size_len}
                      onChange={(e) => updateRow(idx, { size_len: e.target.value })}
                      placeholder="Size/mm"
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.lot_no}
                      onChange={(e) => updateRow(idx, { lot_no: e.target.value.toUpperCase() })}
                      placeholder="LOT-1"
                      className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={raw.wt_per_pcs ?? ''}
                      onChange={(e) => updateRow(idx, { wt_per_pcs: e.target.value })}
                      placeholder="0.000"
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={raw.pcs ?? ''}
                      onChange={(e) => updateRow(idx, { pcs: e.target.value })}
                      className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={raw.weight ?? ''}
                        onChange={(e) => updateRow(idx, { weight: e.target.value, fine_wt_manual: false })}
                        placeholder="0.000"
                        className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                      <ScaleReadButton
                        currentValue={raw.weight}
                        onWeight={(w) => updateRow(idx, { weight: w, fine_wt_manual: false })}
                      />
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={raw.fine_wt_manual ? raw.fine_wt : r.fine_wt}
                      onChange={(e) => updateRow(idx, { fine_wt: e.target.value, fine_wt_manual: true })}
                      className="w-20 px-2 py-1.5 border border-amber-200 bg-amber-50/40 rounded-lg font-mono text-right font-semibold"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <select
                      value={r.rate_in}
                      onChange={(e) => updateRow(idx, { rate_in: e.target.value })}
                      className="w-20 px-1.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                    >
                      <option value="Gms">Gms</option>
                      <option value="Kg">Kg</option>
                      <option value="Fine Wt">Fine Wt</option>
                      <option value="Pcs">Pcs</option>
                    </select>
                  </td>
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.cost_rate ?? ''}
                        onChange={(e) => updateRow(idx, { cost_rate: e.target.value })}
                        placeholder="0.00"
                        className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={raw.discount_pct ?? ''}
                        onChange={(e) => updateRow(idx, { discount_pct: e.target.value, discount_mode: 'PCT' })}
                        placeholder="0"
                        className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.discount_mode === 'PCT' ? r.discount_amt : raw.discount_amt ?? ''}
                        onChange={(e) =>
                          updateRow(idx, { discount_amt: e.target.value, discount_pct: 0, discount_mode: 'AMT' })
                        }
                        placeholder="0.00"
                        className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2 text-right font-mono text-neutral-700">
                      {currency}{Number(r.final_rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2 text-right font-mono font-semibold text-neutral-900">
                      {currency}{Number(r.final_amt || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.margin_pct ?? 0}
                        onChange={(e) => updateRow(idx, { margin_pct: e.target.value })}
                        className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.mtm_lrate ?? 0}
                        onChange={(e) => updateRow(idx, { mtm_lrate: e.target.value })}
                        className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  <td className="py-2 px-2">
                    {canEdit && rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onChangeRows(rows.filter((_, i) => i !== idx))}
                        className="p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                        title="Remove Row"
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
            <tr className="bg-amber-50/70 border-t border-amber-200 font-mono font-semibold text-amber-950 text-[11px]">
              <td colSpan={11} className="py-2 px-3 text-right uppercase text-[10px]">Totals</td>
              <td className="py-2 px-2 text-right">{totals.pcs}</td>
              <td className="py-2 px-2 text-right">{totals.wt.toFixed(3)} g</td>
              <td className="py-2 px-2 text-right">{totals.fine.toFixed(3)} g</td>
              <td colSpan={hideCosting ? 1 : 5}></td>
              {!hideCosting && <td className="py-2 px-2 text-right">{currency}{totals.amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
              <td colSpan={3}></td>
            </tr>
          </tfoot>
        </table>
        <datalist id="metal-code-options">
          {metalItems.map((it) => (
            <option key={it.id} value={it.sku}>
              {it.name} ({it.current_stock} {it.unit})
            </option>
          ))}
        </datalist>
      </div>
    </div>
  );
};

export const ToolsPurchaseGrid = ({
  rows = [],
  onChangeRows,
  mastersMap = {},
  inventoryItems = [],
  currency = '₹',
  hideCosting = false,
  canEdit = true,
  defaultVault = 'MAIN_VAULT',
}) => {
  const toolItems = (inventoryItems || []).filter((it) => it.category === 'Tools & Equipment');

  const updateRow = (idx, patch) => {
    onChangeRows(
      rows.map((r, i) => (i === idx ? computeToolsPurchaseRow({ ...r, ...patch }) : r))
    );
  };

  const applyToolPick = (idx, val) => {
    const clean = String(val || '').trim();
    const match = toolItems.find(
      (it) => String(it.name || '').toLowerCase() === clean.toLowerCase() || String(it.sku || '').toUpperCase() === clean.toUpperCase()
    );
    if (!match) {
      updateRow(idx, { tools_name: clean, item_name: clean });
      return;
    }
    updateRow(idx, {
      inventory_item_id: match.id,
      tools_name: match.name,
      item_name: match.name,
      tools_group: match.tool_type || rows[idx]?.tools_group || '',
      lot_no: match.lot_code || match.sku || rows[idx]?.lot_no || '',
      sku: match.sku,
      unit: match.unit || 'pcs',
      cost_rate: match.cost_price || rows[idx]?.cost_rate || '',
      location: match.vault_location || rows[idx]?.location || defaultVault,
    });
  };

  const totals = rows.reduce(
    (acc, r) => {
      const c = computeToolsPurchaseRow(r);
      return {
        pcs: acc.pcs + Number(c.pcs || 0),
        wt: acc.wt + Number(c.weight || 0),
        amt: acc.amt + Number(c.final_amt || 0),
      };
    },
    { pcs: 0, wt: 0, amt: 0 }
  );

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 bg-neutral-50/70">
        <div>
          <h3 className="text-xs font-semibold text-neutral-900">Tools &amp; Equipment Purchase Line Grid</h3>
          <p className="text-[11px] text-neutral-500">
            Track tools, bench instruments, vault placement, pay mode and cheque metadata cleanly.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => onChangeRows([...rows, makeDefaultPurchaseRow('TOOLS', defaultVault)])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Tool Row</span>
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-wider text-neutral-600 whitespace-nowrap">
              <th className="py-2.5 px-2 sticky left-0 bg-neutral-50 z-10">#</th>
              <th className="py-2.5 px-2">Tools</th>
              <th className="py-2.5 px-2">Tools Group</th>
              <th className="py-2.5 px-2">LotNo</th>
              <th className="py-2.5 px-2 text-right">Pcs</th>
              <th className="py-2.5 px-2 text-right">Weight</th>
              <th className="py-2.5 px-2">Unit</th>
              <th className="py-2.5 px-2">Rate In</th>
              {!hideCosting && <th className="py-2.5 px-2 text-right">Cost Rate</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Disc %</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Disc Amt</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Final Rate</th>}
              {!hideCosting && <th className="py-2.5 px-2 text-right">Final Amt</th>}
              <th className="py-2.5 px-2">Location</th>
              <th className="py-2.5 px-2">Remark</th>
              <th className="py-2.5 px-2">Pay Mode</th>
              <th className="py-2.5 px-2">Cheque No</th>
              <th className="py-2.5 px-2">Cheque Date</th>
              <th className="py-2.5 px-2">Bank</th>
              <th className="py-2.5 px-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((raw, idx) => {
              const r = computeToolsPurchaseRow(raw);
              return (
                <tr key={idx} className="hover:bg-amber-50/20 whitespace-nowrap">
                  <td className="py-2 px-2 font-mono text-neutral-500 sticky left-0 bg-white z-10">{idx + 1}</td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      list="tools-item-options"
                      value={r.tools_name}
                      onChange={(e) => applyToolPick(idx, e.target.value)}
                      placeholder="Tool / Instrument..."
                      className="w-40 px-2 py-1.5 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::tool_type'] || []}
                      value={r.tools_group}
                      onChange={(v) => updateRow(idx, { tools_group: v })}
                      placeholder="Group..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.lot_no}
                      onChange={(e) => updateRow(idx, { lot_no: e.target.value.toUpperCase(), sku: e.target.value.toUpperCase() })}
                      placeholder="TOL-01"
                      className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={raw.pcs ?? ''}
                      onChange={(e) => updateRow(idx, { pcs: e.target.value })}
                      className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={raw.weight ?? ''}
                      onChange={(e) => updateRow(idx, { weight: e.target.value })}
                      className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::measurement_unit'] || []}
                      value={r.unit}
                      onChange={(v) => updateRow(idx, { unit: v || 'pcs' })}
                      placeholder="Unit..."
                      widthClass="min-w-[82px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <select
                      value={r.rate_in}
                      onChange={(e) => updateRow(idx, { rate_in: e.target.value })}
                      className="w-20 px-1.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
                    >
                      <option value="Pcs">Pcs</option>
                      <option value="Weight">Weight</option>
                    </select>
                  </td>
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.cost_rate ?? ''}
                        onChange={(e) => updateRow(idx, { cost_rate: e.target.value })}
                        placeholder="0.00"
                        className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={raw.discount_pct ?? ''}
                        onChange={(e) => updateRow(idx, { discount_pct: e.target.value, discount_mode: 'PCT' })}
                        placeholder="0"
                        className="w-16 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={raw.discount_mode === 'PCT' ? r.discount_amt : raw.discount_amt ?? ''}
                        onChange={(e) =>
                          updateRow(idx, { discount_amt: e.target.value, discount_pct: 0, discount_mode: 'AMT' })
                        }
                        placeholder="0.00"
                        className="w-20 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono text-right"
                      />
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2 text-right font-mono text-neutral-700">
                      {currency}{Number(r.final_rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  )}
                  {!hideCosting && (
                    <td className="py-2 px-2 text-right font-mono font-semibold text-neutral-900">
                      {currency}{Number(r.final_amt || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  )}
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['inventory::vault_location'] || []}
                      value={r.location}
                      onChange={(v) => updateRow(idx, { location: v || 'MAIN_VAULT' })}
                      placeholder="Location..."
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.remark}
                      onChange={(e) => updateRow(idx, { remark: e.target.value })}
                      placeholder="Note..."
                      className="w-28 px-2 py-1.5 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <MasterDropdownCell
                      options={mastersMap['accounting::payment_mode'] || []}
                      value={r.pay_mode}
                      onChange={(v) => updateRow(idx, { pay_mode: v })}
                      placeholder="Header..."
                      widthClass="min-w-[100px]"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.cheque_no}
                      onChange={(e) => updateRow(idx, { cheque_no: e.target.value })}
                      placeholder="Chq #"
                      className="w-24 px-2 py-1.5 border border-neutral-200 rounded-lg font-mono"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="date"
                      value={r.cheque_date ? String(r.cheque_date).slice(0, 10) : ''}
                      onChange={(e) => updateRow(idx, { cheque_date: e.target.value })}
                      className="px-2 py-1.5 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={r.bank_name}
                      onChange={(e) => updateRow(idx, { bank_name: e.target.value })}
                      placeholder="Bank"
                      className="w-28 px-2 py-1.5 border border-neutral-200 rounded-lg"
                    />
                  </td>
                  <td className="py-2 px-2">
                    {canEdit && rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onChangeRows(rows.filter((_, i) => i !== idx))}
                        className="p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                        title="Remove Row"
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
            <tr className="bg-amber-50/70 border-t border-amber-200 font-mono font-semibold text-amber-950 text-[11px]">
              <td colSpan={4} className="py-2 px-3 text-right uppercase text-[10px]">Totals</td>
              <td className="py-2 px-2 text-right">{totals.pcs}</td>
              <td className="py-2 px-2 text-right">{totals.wt.toFixed(3)}</td>
              <td colSpan={hideCosting ? 2 : 6}></td>
              {!hideCosting && <td className="py-2 px-2 text-right">{currency}{totals.amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>}
              <td colSpan={7}></td>
            </tr>
          </tfoot>
        </table>
        <datalist id="tools-item-options">
          {toolItems.map((it) => (
            <option key={it.id} value={it.name}>
              [{it.sku}] {it.current_stock} {it.unit}
            </option>
          ))}
        </datalist>
      </div>
    </div>
  );
};
