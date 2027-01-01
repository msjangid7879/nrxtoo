import React from 'react';
import { Boxes, Lock, Plus, Sparkles, Trash2, Wrench } from 'lucide-react';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import {
  computeCostingLabourLines,
  computeCostingStoneRollup,
  computeReadyCostingTotals,
  normalizeCostingJobNo,
  round2,
  round3,
} from '../../utils/costingCalculations.js';
import { computeComponentLineAmt } from '../../utils/orderCalculations.js';
import { COMPONENT_RATE_IN_OPTIONS } from '../../utils/skuBomUtils.js';

const LABOUR_BASIS_OPTIONS = [
  { value: 'MWt', label: 'MWt (Net)' },
  { value: 'GWt', label: 'GWt (Gross)' },
  { value: 'Pcs', label: 'Pcs' },
  { value: 'PerCt', label: 'Per Ct' },
  { value: 'FineWt', label: 'Fine Wt' },
  { value: 'Fixed', label: 'Fixed' },
  { value: 'Per', label: 'Per (%)' },
];

const LABOUR_PRESETS = ['LABOUR', 'Gold wastage', 'Hallmarking', 'Plating', 'Setting', 'Rhodium', 'Polishing', 'Other'];

export const CostingBottomWorkspace = ({
  activeRow,
  activeRowIdx,
  bottomTab,
  setBottomTab,
  canEditRow,
  currency = '₹',
  onUpdateRow,
}) => {
  if (!activeRow) {
    return (
      <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center text-xs text-neutral-400">
        Select a job row in the costing grid above (or click <strong>Show Detail</strong> to add completed job cards) to view &amp; edit its Stone, Component, and Labour breakdown.
      </div>
    );
  }

  const rowCalc = computeReadyCostingTotals(activeRow);
  const stoneBom = Array.isArray(activeRow.stone_bom) ? activeRow.stone_bom : [];
  const compBom = Array.isArray(activeRow.component_bom) ? activeRow.component_bom : [];
  const stoneRoll = computeCostingStoneRollup(stoneBom);

  const rawLabourLines = Array.isArray(activeRow.labour_lines) ? activeRow.labour_lines : [];
  const labourEval = computeCostingLabourLines(rawLabourLines, {
    net_wt: rowCalc.net_wt,
    gross_wt: rowCalc.gross_wt,
    fine_wt: rowCalc.fine_wt,
    stone_ct: rowCalc.stone_ct,
    pcs: rowCalc.pcs,
    metal_amt: rowCalc.metal_amt,
  });

  const patchStoneRow = (idx, fields) => {
    onUpdateRow((prev) => ({
      ...prev,
      stone_wt: '',
      stone_wt_manual: false,
      net_wt: '',
      stone_bom: (prev.stone_bom || []).map((row, j) => {
        if (j !== idx) return row;
        const next = { ...row, ...fields };
        const nextCt =
          fields.total_ct !== undefined
            ? Number(fields.total_ct || 0)
            : round3(Number(next.pcs || 0) * Number(next.wt_per_pcs || 0));
        return { ...next, total_ct: nextCt };
      }),
    }));
  };

  const patchComponentRow = (idx, fields) => {
    onUpdateRow((prev) => ({
      ...prev,
      net_wt: '',
      component_bom: (prev.component_bom || []).map((row, j) =>
        j === idx ? { ...row, ...fields } : row
      ),
    }));
  };

  const patchLabourRow = (idx, fields) => {
    onUpdateRow((prev) => ({
      ...prev,
      labour_lines: (prev.labour_lines || []).map((row, j) =>
        j === idx ? { ...row, ...fields } : row
      ),
    }));
  };

  const jobLabel = activeRow.job_no
    ? `Job #${normalizeCostingJobNo(activeRow.job_no)} • ${activeRow.sku}`
    : `Row #${activeRowIdx + 1} • ${activeRow.sku}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* LEFT 8 COLS: STONE / COMPONENT GRID */}
      <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-2.5 border-b border-neutral-200 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBottomTab('stone')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                bottomTab === 'stone'
                  ? 'bg-amber-700 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Stone ({stoneBom.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('component')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                bottomTab === 'component'
                  ? 'bg-amber-700 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-700'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>Component ({compBom.length})</span>
            </button>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-mono font-semibold text-amber-900">
              <Lock className="w-3 h-3 text-amber-700" />
              <span>{jobLabel}</span>
            </span>
          </div>

          {canEditRow && (
            <button
              type="button"
              onClick={() => {
                if (bottomTab === 'stone') {
                  onUpdateRow((prev) => ({
                    ...prev,
                    stone_wt: '',
                    stone_wt_manual: false,
                    net_wt: '',
                    stone_bom: [
                      ...(prev.stone_bom || []),
                      {
                        stone_sku: '',
                        stone_type: 'DIAMOND',
                        type: 'FULL CUT',
                        shape: 'ROUND',
                        quality: 'VVS1',
                        color: 'G-H',
                        size: '',
                        wt_per_pcs: 0.01,
                        pcs: 1,
                        total_ct: 0.01,
                        break_pcs: 0,
                        break_wt_ct: 0,
                        lost_pcs: 0,
                        lost_wt_ct: 0,
                        net_r_pct: 0,
                        cost_rate: 0,
                        breakage_pct: 0,
                        rate_per_ct: 0,
                        rate_in: 'Cts',
                        setting_rate: 0,
                      },
                    ],
                  }));
                } else {
                  onUpdateRow((prev) => ({
                    ...prev,
                    net_wt: '',
                    component_bom: [
                      ...(prev.component_bom || []),
                      { name: '', metal: prev.metal || 'Gold', qty: 1, wt: 0, rate: 0 },
                    ],
                  }));
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{bottomTab === 'stone' ? 'Add Stone' : 'Add Component'}</span>
            </button>
          )}
        </div>

        <div className="p-3 flex-1 text-xs">
          {bottomTab === 'stone' ? (
            stoneBom.length === 0 ? (
              <div className="py-10 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                No stone lines recorded on {jobLabel}.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[260px] border border-neutral-200 rounded-xl">
                <table className="w-full text-left border-collapse text-[11px] min-w-[1480px]">
                  <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                    <tr>
                      <th className="py-2 px-2 w-10">SNo</th>
                      <th className="py-2 px-2">Stone SKU</th>
                      <th className="py-2 px-2">Stone</th>
                      <th className="py-2 px-2">Type</th>
                      <th className="py-2 px-2">Shape</th>
                      <th className="py-2 px-2">Quality</th>
                      <th className="py-2 px-2">Color</th>
                      <th className="py-2 px-2">Size</th>
                      <th className="py-2 px-2 text-right">Wt/Pcs</th>
                      <th className="py-2 px-2 text-right">Pcs</th>
                      <th className="py-2 px-2 text-right">Weight (Cts)</th>
                      <th className="py-2 px-2 text-right">Weight (Gms)</th>
                      <th className="py-2 px-2 text-right">Break Pcs</th>
                      <th className="py-2 px-2 text-right">Break Wt (Cts)</th>
                      <th className="py-2 px-2 text-right">Lost Pcs</th>
                      <th className="py-2 px-2 text-right">Lost Wt (Cts)</th>
                      <th className="py-2 px-2 text-right">NetR(%)</th>
                      <th className="py-2 px-2 text-right">Cost Rate</th>
                      <th className="py-2 px-2 text-right">Breakage %</th>
                      <th className="py-2 px-2 text-right">Rate</th>
                      <th className="py-2 px-2">Rate In</th>
                      <th className="py-2 px-2 text-right">Cost Amt</th>
                      <th className="py-2 px-2 text-right">Set. Rate</th>
                      <th className="py-2 px-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {stoneBom.map((st, idx) => {
                      const ctVal =
                        st.total_ct !== undefined && st.total_ct !== '' && Number(st.total_ct) > 0
                          ? Number(st.total_ct)
                          : Number(st.pcs || 0) * Number(st.wt_per_pcs || 0);
                      const gmsVal = round3(ctVal * 0.2);
                      const rateIn = String(st.rate_in || 'Cts');
                      const unitRate = Number(st.cost_rate ?? st.rate_per_ct ?? st.rate ?? 0);
                      const brkPct = Number(st.breakage_pct || 0);
                      const rawAmt =
                        rateIn === 'Pcs'
                          ? Number(st.pcs || 0) * unitRate
                          : rateIn === 'Gms'
                          ? gmsVal * unitRate
                          : ctVal * unitRate;
                      const costAmt = round2(rawAmt * (1 + brkPct / 100));

                      return (
                        <tr key={idx} className="hover:bg-neutral-50/70">
                          <td className="py-1.5 px-2 font-mono text-neutral-500">{idx + 1}</td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              disabled={!canEditRow}
                              value={st.stone_sku || ''}
                              onChange={(e) => patchStoneRow(idx, { stone_sku: e.target.value })}
                              placeholder="DIR..."
                              className="w-24 px-1.5 py-1 border border-neutral-200 rounded-lg font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <MasterSelect
                              moduleKey="inventory"
                              masterType="stone_type"
                              disabled={!canEditRow}
                              value={st.stone_type || st.stone || 'Diamond'}
                              onChange={(val) => patchStoneRow(idx, { stone_type: val, stone: val })}
                              className="w-28"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              disabled={!canEditRow}
                              value={st.type || ''}
                              onChange={(e) => patchStoneRow(idx, { type: e.target.value })}
                              placeholder="FULL CUT"
                              className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <MasterSelect
                              moduleKey="inventory"
                              masterType="stone_shape"
                              disabled={!canEditRow}
                              value={st.shape || 'Round Brilliant'}
                              onChange={(val) => patchStoneRow(idx, { shape: val })}
                              className="w-24"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              disabled={!canEditRow}
                              value={st.quality || ''}
                              onChange={(e) => patchStoneRow(idx, { quality: e.target.value })}
                              placeholder="I1-I2"
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              disabled={!canEditRow}
                              value={st.color || ''}
                              onChange={(e) => patchStoneRow(idx, { color: e.target.value })}
                              placeholder="G-H"
                              className="w-14 px-1.5 py-1 border border-neutral-200 rounded-lg"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              disabled={!canEditRow}
                              value={st.size || ''}
                              onChange={(e) => patchStoneRow(idx, { size: e.target.value })}
                              placeholder="1.20mm"
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              disabled={!canEditRow}
                              value={st.wt_per_pcs ?? 0}
                              onChange={(e) => patchStoneRow(idx, { wt_per_pcs: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min="0"
                              disabled={!canEditRow}
                              value={st.pcs ?? 0}
                              onChange={(e) => patchStoneRow(idx, { pcs: Number(e.target.value) })}
                              className="w-14 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              disabled={!canEditRow}
                              value={st.total_ct ?? 0}
                              onChange={(e) => patchStoneRow(idx, { total_ct: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-neutral-600">{gmsVal.toFixed(3)}</td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min="0"
                              disabled={!canEditRow}
                              value={st.break_pcs ?? 0}
                              onChange={(e) => patchStoneRow(idx, { break_pcs: Number(e.target.value) })}
                              className="w-14 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.break_wt_ct ?? 0}
                              onChange={(e) => patchStoneRow(idx, { break_wt_ct: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min="0"
                              disabled={!canEditRow}
                              value={st.lost_pcs ?? 0}
                              onChange={(e) => patchStoneRow(idx, { lost_pcs: Number(e.target.value) })}
                              className="w-14 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.lost_wt_ct ?? 0}
                              onChange={(e) => patchStoneRow(idx, { lost_wt_ct: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.net_r_pct ?? 0}
                              onChange={(e) => patchStoneRow(idx, { net_r_pct: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.cost_rate ?? st.rate_per_ct ?? 0}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                patchStoneRow(idx, { cost_rate: v, rate_per_ct: v });
                              }}
                              className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.breakage_pct ?? 0}
                              onChange={(e) => patchStoneRow(idx, { breakage_pct: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.rate_per_ct ?? 0}
                              onChange={(e) => patchStoneRow(idx, { rate_per_ct: Number(e.target.value) })}
                              className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <select
                              disabled={!canEditRow}
                              value={rateIn}
                              onChange={(e) => patchStoneRow(idx, { rate_in: e.target.value })}
                              className="px-1.5 py-1 border border-neutral-200 rounded-lg bg-white"
                            >
                              <option value="Cts">Cts</option>
                              <option value="Pcs">Pcs</option>
                              <option value="Gms">Gms</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-neutral-900">
                            {currency}{costAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditRow}
                              value={st.setting_rate ?? 0}
                              onChange={(e) => patchStoneRow(idx, { setting_rate: Number(e.target.value) })}
                              className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            {canEditRow && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateRow((prev) => ({
                                    ...prev,
                                    stone_wt: '',
                                    stone_wt_manual: false,
                                    net_wt: '',
                                    stone_bom: prev.stone_bom.filter((_, j) => j !== idx),
                                  }))
                                }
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
                  <tfoot className="sticky bottom-0 bg-neutral-100 border-t border-neutral-200 font-mono font-semibold text-[11px] text-neutral-900">
                    <tr>
                      <td colSpan={9} className="py-2 px-2 text-right font-sans text-neutral-600">Totals</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.total_pcs}</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.total_ct.toFixed(3)}</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.stone_wt_g.toFixed(3)}</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.break_pcs}</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.break_wt_ct.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.lost_pcs}</td>
                      <td className="py-2 px-2 text-right">{stoneRoll.lost_wt_ct.toFixed(2)}</td>
                      <td colSpan={5}></td>
                      <td className="py-2 px-2 text-right">{currency}{stoneRoll.stone_amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-2 px-2 text-right text-amber-800">{currency}{stoneRoll.setting_amt.toLocaleString('en-IN')}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          ) : compBom.length === 0 ? (
            <div className="py-10 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
              No components recorded on {jobLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[260px] border border-neutral-200 rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                  <tr>
                    <th className="py-2 px-2 w-10">SNo</th>
                    <th className="py-2 px-2">Component</th>
                    <th className="py-2 px-2">Metal</th>
                    <th className="py-2 px-2 text-right">Qty</th>
                    <th className="py-2 px-2 text-right">Wt (g)</th>
                    <th className="py-2 px-2 text-right">Loss %</th>
                    <th className="py-2 px-2 text-center">Loss Amt</th>
                    <th className="py-2 px-2">Rate In</th>
                    <th className="py-2 px-2 text-right">Rate</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                    <th className="py-2 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {compBom.map((cp, idx) => {
                    const activeRateIn = cp.rate_in || 'PER_PC';
                    const amt = computeComponentLineAmt({ ...cp, rate_in: activeRateIn });
                    return (
                      <tr key={idx}>
                        <td className="py-1.5 px-2 font-mono text-neutral-500">{idx + 1}</td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            disabled={!canEditRow}
                            value={cp.name || cp.comp_sku || ''}
                            onChange={(e) => patchComponentRow(idx, { name: e.target.value, comp_sku: e.target.value })}
                            placeholder="Clasp / Finding"
                            className="w-full px-2 py-1 border border-neutral-200 rounded-lg"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <MasterSelect
                            moduleKey="inventory"
                            masterType="metal_type"
                            disabled={!canEditRow}
                            value={cp.metal || 'Gold'}
                            onChange={(val) => patchComponentRow(idx, { metal: val })}
                            className="w-full"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            min="0"
                            disabled={!canEditRow}
                            value={cp.qty ?? 1}
                            onChange={(e) => patchComponentRow(idx, { qty: Number(e.target.value) })}
                            className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            disabled={!canEditRow}
                            value={cp.wt ?? 0}
                            onChange={(e) => patchComponentRow(idx, { wt: Number(e.target.value) })}
                            className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={!canEditRow}
                            value={cp.loss_pct ?? 0}
                            onChange={(e) => patchComponentRow(idx, { loss_pct: Number(e.target.value) })}
                            className="w-16 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            disabled={!canEditRow}
                            checked={Boolean(cp.apply_loss_to_amt ?? cp.loss_on_amt)}
                            onChange={(e) => patchComponentRow(idx, { apply_loss_to_amt: e.target.checked })}
                            title="Apply Loss % to component Amount"
                            className="w-4 h-4 accent-amber-700 cursor-pointer"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            disabled={!canEditRow}
                            value={activeRateIn}
                            onChange={(e) => patchComponentRow(idx, { rate_in: e.target.value })}
                            className="px-1.5 py-1 border border-neutral-200 rounded-lg bg-white text-[11px]"
                          >
                            {COMPONENT_RATE_IN_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={!canEditRow}
                            value={cp.rate ?? 0}
                            onChange={(e) => patchComponentRow(idx, { rate: Number(e.target.value) })}
                            className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono font-semibold">
                          {currency}{amt.toLocaleString('en-IN')}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateRow((prev) => ({
                                  ...prev,
                                  net_wt: '',
                                  component_bom: prev.component_bom.filter((_, j) => j !== idx),
                                }))
                              }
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
                <tfoot className="bg-neutral-100 border-t border-neutral-200 font-mono font-semibold text-[11px]">
                  <tr>
                    <td colSpan={3} className="py-2 px-2 text-right font-sans text-neutral-600">Totals</td>
                    <td className="py-2 px-2 text-right">
                      {compBom.reduce((s, r) => s + Number(r.qty || 0), 0)}
                    </td>
                    <td className="py-2 px-2 text-right">{rowCalc.comp_wt.toFixed(3)}</td>
                    <td colSpan={4}></td>
                    <td className="py-2 px-2 text-right">{currency}{rowCalc.comp_amt.toLocaleString('en-IN')}</td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT 4 COLS: LABOUR GRID + ROW COSTING SUMMARY */}
      <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl p-4 space-y-3 text-xs flex flex-col">
        <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-700" />
            <h3 className="text-xs font-semibold text-neutral-900">Labour ({rawLabourLines.length})</h3>
          </div>
          {canEditRow && (
            <button
              type="button"
              onClick={() =>
                onUpdateRow((prev) => ({
                  ...prev,
                  labour_lines: [
                    ...(prev.labour_lines || []),
                    { labour_type: 'LABOUR', rate: 0, basis: 'MWt', amount: 0 },
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Labour</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto border border-neutral-200 rounded-xl max-h-[170px]">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
              <tr>
                <th className="py-1.5 px-2 w-8">SNo</th>
                <th className="py-1.5 px-2">Labour Type</th>
                <th className="py-1.5 px-2 text-right">Labour Cost Rate</th>
                <th className="py-1.5 px-2">Labour Per</th>
                <th className="py-1.5 px-2 text-right">Amt</th>
                <th className="py-1.5 px-1.5 w-6"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {labourEval.lines.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-neutral-400">
                    No labour rows added.
                  </td>
                </tr>
              ) : (
                labourEval.lines.map((line, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 px-2 font-mono text-neutral-500">{idx + 1}</td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        list="labour-type-presets"
                        disabled={!canEditRow}
                        value={line.labour_type || ''}
                        onChange={(e) => patchLabourRow(idx, { labour_type: e.target.value })}
                        placeholder="LABOUR"
                        className="w-full min-w-[88px] px-1.5 py-1 border border-neutral-200 rounded-lg"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={!canEditRow}
                        value={line.rate ?? 0}
                        onChange={(e) => patchLabourRow(idx, { rate: Number(e.target.value) })}
                        className="w-20 px-1.5 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <select
                        disabled={!canEditRow}
                        value={line.basis || 'MWt'}
                        onChange={(e) => patchLabourRow(idx, { basis: e.target.value })}
                        className="px-1.5 py-1 border border-neutral-200 rounded-lg bg-white"
                      >
                        {LABOUR_BASIS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-neutral-900">
                      {currency}{Number(line.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-1.5 px-1.5 text-center">
                      {canEditRow && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRow((prev) => ({
                              ...prev,
                              labour_lines: prev.labour_lines.filter((_, j) => j !== idx),
                            }))
                          }
                          className="p-0.5 text-neutral-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <datalist id="labour-type-presets">
            {LABOUR_PRESETS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </div>

        {/* Selected Row Valuation Summary */}
        <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1 text-[11px]">
          <div className="flex justify-between text-neutral-600">
            <span>Metal ({rowCalc.net_wt.toFixed(3)}g + {rowCalc.ghat_wt.toFixed(3)}g ghat)</span>
            <span className="font-mono font-medium">{currency}{rowCalc.metal_amt.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-neutral-600">
            <span>Stones ({rowCalc.stone_ct.toFixed(2)}ct) + Setting</span>
            <span className="font-mono font-medium">{currency}{(rowCalc.stone_amt + rowCalc.setting_amt).toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-neutral-600">
            <span>Components + Labour</span>
            <span className="font-mono font-medium">
              {currency}{(rowCalc.comp_amt + rowCalc.total_labour_cost - rowCalc.setting_amt).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-neutral-200 font-semibold text-neutral-900 text-xs">
            <span>Row Total Cost ({rowCalc.pcs} pcs)</span>
            <span className="font-mono">{currency}{rowCalc.total_cost.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1.5">
            <span className="text-neutral-600 font-medium">Sell Price / Pc ({currency})</span>
            <input
              type="number"
              step="0.01"
              value={activeRow.selling_price === '' ? rowCalc.selling_price : activeRow.selling_price}
              onChange={(e) => onUpdateRow((prev) => ({ ...prev, selling_price: e.target.value }))}
              className="w-28 px-2 py-1 border border-amber-300 bg-white rounded-lg font-mono text-right font-semibold text-neutral-900"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
