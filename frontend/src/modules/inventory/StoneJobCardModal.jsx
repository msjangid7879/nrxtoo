import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, Download } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';

export const StoneJobCardModal = ({ isOpen, onClose, mode = 'issue', materialType = 'STONE', stoneItems = [], preselectedItem, onSuccess }) => {
  const [jobs, setJobs] = useState([]);
  const [registerRows, setRegisterRows] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [itemId, setItemId] = useState(preselectedItem?.id || '');
  const [processCode, setProcessCode] = useState('ST');
  const [workerName, setWorkerName] = useState('');
  const [pcs, setPcs] = useState('1');
  const [caratWt, setCaratWt] = useState('');
  const [usedPcs, setUsedPcs] = useState('0');
  const [breakPcs, setBreakPcs] = useState('0');
  const [lostPcs, setLostPcs] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setItemId(preselectedItem?.id || stoneItems[0]?.id || '');
    apiRequest('/production/overview')
      .then((res) => {
        if (res.success && Array.isArray(res.jobs)) {
          setJobs(res.jobs);
          if (res.jobs[0]) setSelectedJobId(res.jobs[0].id);
        }
      })
      .catch(() => {});

    if (mode === 'register' || mode === 'return') {
      apiRequest(`/fms/job-cards/stone-register?type=${encodeURIComponent(materialType)}`)
        .then((res) => {
          if (res.success) setRegisterRows(res.rows || []);
        })
        .catch(() => {});
    }
  }, [isOpen, mode, materialType, preselectedItem]);

  const selectedJob = jobs.find((j) => j.id === selectedJobId);
  const openStonesForJob =
    mode === 'return'
      ? registerRows.filter((r) => r.job_no === selectedJob?.job_no && Number(r.pending_pcs || 0) > 0)
      : [];

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'return') {
      if (openStonesForJob.length > 0) {
        if (!openStonesForJob.some((o) => String(o.item_id) === String(itemId))) {
          setItemId(openStonesForJob[0].item_id || '');
        }
      } else {
        setItemId('');
      }
    }
  }, [isOpen, mode, selectedJobId, registerRows]);

  if (!isOpen) return null;

  const selectedOpenRow = openStonesForJob.find((o) => String(o.item_id) === String(itemId));
  const selectedStone = stoneItems.find((s) => s.id === itemId);
  const availStock = Number(selectedStone?.current_stock || 0);
  const aboveBom = selectedJob && Number(pcs || 0) > Number(selectedJob.job_pcs || 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'return') {
      const openBal = Number(selectedOpenRow?.pending_pcs || 0);
      const totalRec = Number(pcs || 0) + Number(usedPcs || 0) + Number(breakPcs || 0) + Number(lostPcs || 0);
      if (totalRec <= 0) {
        setError('Enter at least one return, used, break, or lost quantity.');
        return;
      }
      if (totalRec > openBal) {
        setError(`Total (${totalRec} pcs) exceeds open balance (${openBal} pcs).`);
        return;
      }
    }
    setLoading(true);
    setError('');
    try {
      const endpoint = mode === 'issue' ? '/fms/job-cards/stone-issue' : '/fms/job-cards/stone-return';
      const payload =
        mode === 'issue'
          ? {
              job_id: selectedJob?.id,
              job_no: selectedJob?.job_no || 'JOB-MANUAL',
              process_code: processCode,
              worker_name: workerName,
              inventory_item_id: itemId,
              pcs: Number(pcs || 0),
              carat_wt: Number(caratWt || 0),
              material_type: materialType === 'METAL_COMPONENT' ? 'METAL' : 'STONE',
              remarks,
            }
          : {
              job_id: selectedJob?.id,
              job_no: selectedJob?.job_no || 'JOB-MANUAL',
              process_code: processCode,
              worker_name: workerName,
              inventory_item_id: itemId,
              return_pcs: Number(pcs || 0),
              return_ct: Number(caratWt || 0),
              used_pcs: Number(usedPcs || 0),
              break_pcs: Number(breakPcs || 0),
              lost_pcs: Number(lostPcs || 0),
              material_type: materialType === 'METAL_COMPONENT' ? 'METAL' : 'STONE',
              remarks,
            };

      await apiRequest(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Operation failed.');
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = () => {
    const headers = ['Job No', 'Stone', 'Worker', 'Issued Pcs', 'Issued Ct', 'Returned Pcs', 'Used Pcs', 'Break Pcs', 'Lost Pcs', 'Pending Pcs'];
    const csv = [
      headers.join(','),
      ...registerRows.map((r) => [r.job_no, `"${r.stone_name}"`, `"${r.worker_name}"`, r.issued_pcs, r.issued_ct, r.returned_pcs, r.used_pcs, r.break_pcs, r.lost_pcs, r.pending_pcs].join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      materialType === 'METAL_COMPONENT'
        ? 'job-card-metal-component-register.csv'
        : 'job-card-stone-register.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'register') {
    return (
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/70">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              {materialType === 'METAL_COMPONENT'
                ? 'Metal & Component Register'
                : 'Job Card Stone Register'}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {registerRows.length} tracked movement(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
              >
                Back
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold uppercase text-neutral-500">
                <th className="py-3 px-4">Job No</th>
                <th className="py-3 px-4">{materialType === 'METAL_COMPONENT' ? 'Metal / Comp' : 'Stone'}</th>
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4 text-right">Iss Pcs / Ct</th>
                <th className="py-3 px-4 text-right">Rtn Pcs</th>
                <th className="py-3 px-4 text-right">Used</th>
                <th className="py-3 px-4 text-right">Break</th>
                <th className="py-3 px-4 text-right">Lost</th>
                <th className="py-3 px-4 text-right">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {registerRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-neutral-400">
                    {materialType === 'METAL_COMPONENT'
                      ? 'No metal/component movements recorded yet.'
                      : 'No stone movements recorded yet.'}
                  </td>
                </tr>
              ) : (
                registerRows.map((r) => (
                  <tr key={r.key} className="hover:bg-neutral-50">
                    <td className="py-3 px-4 font-mono font-semibold text-amber-800">{r.job_no}</td>
                    <td className="py-3 px-4">{r.stone_name}</td>
                    <td className="py-3 px-4">{r.worker_name}</td>
                    <td className="py-3 px-4 text-right font-mono">{r.issued_pcs} / {r.issued_ct.toFixed(2)}ct</td>
                    <td className="py-3 px-4 text-right">{r.returned_pcs}</td>
                    <td className="py-3 px-4 text-right">{r.used_pcs}</td>
                    <td className="py-3 px-4 text-right">{r.break_pcs}</td>
                    <td className="py-3 px-4 text-right">{r.lost_pcs}</td>
                    <td className="py-3 px-4 text-right font-semibold">{r.pending_pcs}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl w-full max-w-md max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neutral-900">
            {materialType === 'METAL_COMPONENT'
              ? mode === 'issue'
                ? 'Issue Metal / Component to Job Card'
                : mode === 'return'
                  ? 'Return Metal / Component from Job Card'
                  : 'Metal & Component Register'
              : mode === 'issue'
                ? 'Issue Stone to Job Card'
                : mode === 'return'
                  ? 'Return Unused Stones from Job Card'
                  : 'Job Card Stone Register'}
          </h3>
          <div className="flex items-center gap-2">
            {mode === 'register' && (
              <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-900 text-white text-xs rounded-lg cursor-pointer">
                <Download className="w-3 h-3" /> CSV
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        </div>

        {mode === 'register' ? (
          <div className="flex-1 overflow-auto p-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold uppercase text-neutral-500">
                  <th className="py-2 px-3">Job No</th>
                  <th className="py-2 px-3">Stone</th>
                  <th className="py-2 px-3">Worker</th>
                  <th className="py-2 px-3 text-right">Iss Pcs / Ct</th>
                  <th className="py-2 px-3 text-right">Rtn Pcs</th>
                  <th className="py-2 px-3 text-right">Used</th>
                  <th className="py-2 px-3 text-right">Break</th>
                  <th className="py-2 px-3 text-right">Lost</th>
                  <th className="py-2 px-3 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {registerRows.length === 0 ? (
                  <tr><td colSpan={9} className="py-8 text-center text-neutral-400">No stone movements recorded yet.</td></tr>
                ) : (
                  registerRows.map((r) => (
                    <tr key={r.key}>
                      <td className="py-2 px-3 font-mono font-semibold text-amber-800">{r.job_no}</td>
                      <td className="py-2 px-3">{r.stone_name}</td>
                      <td className="py-2 px-3">{r.worker_name}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.issued_pcs} / {r.issued_ct.toFixed(2)}ct</td>
                      <td className="py-2 px-3 text-right">{r.returned_pcs}</td>
                      <td className="py-2 px-3 text-right">{r.used_pcs}</td>
                      <td className="py-2 px-3 text-right">{r.break_pcs}</td>
                      <td className="py-2 px-3 text-right">{r.lost_pcs}</td>
                      <td className="py-2 px-3 text-right font-semibold">{r.pending_pcs}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs overflow-y-auto">
            {error && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Job Card *</label>
              <select value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.job_no} — {j.sku} ({j.client_code || j.client_name || 'Stock'})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Stone Item *</label>
              {mode === 'return' ? (
                openStonesForJob.length === 0 ? (
                  <div className="px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-500">
                    No issued stones pending return on this Job Card.
                  </div>
                ) : (
                  <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                    {openStonesForJob.map((o) => (
                      <option key={o.key} value={o.item_id}>
                        {o.stone_name} — Open Bal: {o.pending_pcs} pcs
                      </option>
                    ))}
                  </select>
                )
              ) : (
                <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                  {stoneItems.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.sku}) — Stock: {s.current_stock}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Process Code</label>
                <input type="text" value={processCode} onChange={(e) => setProcessCode(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Worker / Karigar</label>
                <input type="text" value={workerName} onChange={(e) => setWorkerName(e.target.value)} placeholder="e.g. Ramesh" className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  {mode === 'issue' ? `Issue Pcs * (Avail: ${availStock})` : 'Return Unused Pcs *'}
                </label>
                <input type="number" min="0" required value={pcs} onChange={(e) => setPcs(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-medium text-neutral-700">Carat Wt (ct)</label>
                  <ScaleReadButton currentValue={caratWt} onWeight={setCaratWt} />
                </div>
                <input type="number" step="0.001" value={caratWt} onChange={(e) => setCaratWt(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
            </div>
            {mode === 'issue' && aboveBom && (
              <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Above BOM qty (allowed up to available stock)</span>
              </div>
            )}
            {mode === 'return' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Used Pcs</label>
                  <input type="number" min="0" value={usedPcs} onChange={(e) => setUsedPcs(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Break Pcs</label>
                  <input type="number" min="0" value={breakPcs} onChange={(e) => setBreakPcs(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Lost Pcs</label>
                  <input type="number" min="0" value={lostPcs} onChange={(e) => setLostPcs(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg" />
                </div>
              </div>
            )}
            <button type="submit" disabled={loading || (mode === 'return' && openStonesForJob.length === 0)} className="w-full py-2.5 bg-amber-700 text-white font-medium rounded-xl cursor-pointer disabled:opacity-50">
              {loading ? 'Saving...' : mode === 'issue' ? 'Confirm Stone Issue' : 'Confirm Stone Return'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
