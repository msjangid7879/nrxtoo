import React, { useEffect, useMemo, useState } from 'react';
import { X, AlertTriangle, Download, Lock } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import { ApprovalMemoRegister } from './ApprovalMemoRegister.jsx';
import { AUDIT_CSV_HEADERS, getAuditCsvValues } from '../../components/AuditBadge.jsx';

export const StoneJobCardModal = ({
  isOpen,
  onClose,
  mode = 'issue',
  materialType = 'STONE',
  stoneItems = [],
  preselectedItem,
  preselectedTargetRow = null,
  defaultTargetType = 'JOB_CARD',
  lockedTargetType = null,
  preselectedDesignRequest = null,
  onQuickReturn = null,
  onSuccess,
  canCreateOutward = false,
  canCreateInward = false,
  canConvertSale = false,
  canConvertPurchase = false,
  canReturnApproval = false,
  canRevealClientNames = false,
  onOpenNewMemo,
  onOpenShowApproval,
  memoRefreshKey = 0,
}) => {
  const [targetType, setTargetType] = useState(lockedTargetType || defaultTargetType || 'JOB_CARD');
  const [jobs, setJobs] = useState([]);
  const [designRequests, setDesignRequests] = useState([]);
  const [fetchedStoneItems, setFetchedStoneItems] = useState([]);
  const [registerRows, setRegisterRows] = useState([]);
  const [registerSubTab, setRegisterSubTab] = useState('JOB_CARDS'); // 'JOB_CARDS' | 'APPROVAL_MEMO'
  const [registerTargetFilter, setRegisterTargetFilter] = useState('ALL'); // 'ALL' | 'JOB_CARD' | 'NPD'
  const [selectedJobId, setSelectedJobId] = useState('');
  const [selectedDrId, setSelectedDrId] = useState(preselectedDesignRequest?.id || '');
  const [itemId, setItemId] = useState(preselectedItem?.id || '');
  const [processCode, setProcessCode] = useState(
    (lockedTargetType || defaultTargetType) === 'NPD' ? 'STONE_DEPT' : 'ST'
  );
  const [workerName, setWorkerName] = useState('');
  const [pcs, setPcs] = useState('1');
  const [caratWt, setCaratWt] = useState('');
  const [usedPcs, setUsedPcs] = useState('0');
  const [breakPcs, setBreakPcs] = useState('0');
  const [lostPcs, setLostPcs] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isStoneCategory = materialType !== 'METAL_COMPONENT';
  const isNpdLocked = Boolean(
    isStoneCategory && (lockedTargetType === 'NPD' || preselectedDesignRequest?.id)
  );

  const effectiveStoneItems = useMemo(
    () => (Array.isArray(stoneItems) && stoneItems.length > 0 ? stoneItems : fetchedStoneItems),
    [stoneItems, fetchedStoneItems]
  );

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    const rowMode = String(
      preselectedTargetRow?.target_mode || preselectedTargetRow?.target_type || ''
    ).toUpperCase();
    const initTarget = isStoneCategory
      ? lockedTargetType || (rowMode === 'NPD' ? 'NPD' : defaultTargetType) || 'JOB_CARD'
      : 'JOB_CARD';
    setTargetType(initTarget);
    setProcessCode(initTarget === 'NPD' ? 'STONE_DEPT' : 'ST');
    setItemId(preselectedTargetRow?.item_id || preselectedItem?.id || stoneItems[0]?.id || '');

    if (preselectedDesignRequest?.id) {
      setDesignRequests([preselectedDesignRequest]);
      setSelectedDrId(preselectedDesignRequest.id);
    } else if (preselectedTargetRow?.design_request_id) {
      setSelectedDrId(preselectedTargetRow.design_request_id);
    }

    if (preselectedTargetRow && rowMode !== 'NPD') {
      setSelectedJobId(preselectedTargetRow.job_card_id || preselectedTargetRow.flow_run_id || '');
    }

    if (!isNpdLocked) {
      apiRequest('/production/overview')
        .then((res) => {
          if (res.success && Array.isArray(res.jobs)) {
            setJobs(res.jobs);
            const matchedJob = preselectedTargetRow
              ? res.jobs.find(
                  (j) =>
                    j.id === (preselectedTargetRow.job_card_id || preselectedTargetRow.flow_run_id) ||
                    j.job_no === preselectedTargetRow.job_no
                )
              : null;
            if (matchedJob) {
              setSelectedJobId(matchedJob.id);
            } else if (res.jobs[0]) {
              setSelectedJobId((prev) => prev || res.jobs[0].id);
            }
          }
        })
        .catch(() => {});

      if (isStoneCategory) {
        apiRequest('/inventory/design-requests')
          .then((res) => {
            if (res.success && Array.isArray(res.requests)) {
              setDesignRequests(res.requests);
              if (res.requests[0]) {
                setSelectedDrId((prev) => prev || res.requests[0].id);
              }
            }
          })
          .catch(() => {});
      }
    }

    if (isStoneCategory && mode !== 'register' && (!Array.isArray(stoneItems) || stoneItems.length === 0)) {
      apiRequest('/inventory?category=Stones')
        .then((res) => {
          if (res.success && Array.isArray(res.items)) {
            const list = res.items.filter((it) => String(it.category || '').toLowerCase() === 'stones');
            setFetchedStoneItems(list);
            setItemId((prev) => prev || preselectedTargetRow?.item_id || preselectedItem?.id || list[0]?.id || '');
          }
        })
        .catch(() => {});
    }

    if (mode === 'register' || mode === 'return') {
      const regUrl =
        isNpdLocked && preselectedDesignRequest?.id
          ? `/fms/job-cards/stone-register?type=STONE&target_mode=NPD&design_request_id=${encodeURIComponent(
              preselectedDesignRequest.id
            )}`
          : `/fms/job-cards/stone-register?type=${encodeURIComponent(materialType)}`;
      apiRequest(regUrl)
        .then((res) => {
          if (res.success) setRegisterRows(res.rows || []);
        })
        .catch(() => {});
    }
  }, [
    isOpen,
    mode,
    materialType,
    preselectedItem,
    preselectedTargetRow,
    defaultTargetType,
    lockedTargetType,
    preselectedDesignRequest?.id,
    isStoneCategory,
    isNpdLocked,
    memoRefreshKey,
  ]);

  const selectedJob = jobs.find((j) => j.id === selectedJobId);
  const selectedDr =
    designRequests.find((d) => String(d.id) === String(selectedDrId)) || preselectedDesignRequest || null;

  const openStonesForJob = useMemo(() => {
    if (mode !== 'return') return [];
    if (isStoneCategory && targetType === 'NPD') {
      if (!selectedDr) return [];
      return registerRows.filter(
        (r) =>
          String(r.target_mode || r.target_type || '').toUpperCase() === 'NPD' &&
          (String(r.design_request_id || '') === String(selectedDr.id) ||
            (selectedDr.request_no && r.dr_no === selectedDr.request_no)) &&
          Number(r.pending_pcs || 0) > 0
      );
    }
    return registerRows.filter(
      (r) =>
        String(r.target_mode || r.target_type || 'JOB_CARD').toUpperCase() !== 'NPD' &&
        (r.job_no === selectedJob?.job_no ||
          (selectedJob?.id && (r.job_card_id === selectedJob.id || r.flow_run_id === selectedJob.id))) &&
        Number(r.pending_pcs || 0) > 0
    );
  }, [mode, isStoneCategory, targetType, selectedDr, selectedJob, registerRows]);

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
    } else if (mode === 'issue' && !itemId && effectiveStoneItems.length > 0) {
      setItemId(preselectedItem?.id || effectiveStoneItems[0]?.id || '');
    }
  }, [isOpen, mode, targetType, selectedJobId, selectedDrId, registerRows, openStonesForJob, effectiveStoneItems]);

  if (!isOpen) return null;

  const selectedOpenRow = openStonesForTargetLookup();

  function openStonesForTargetLookup() {
    return openStonesForJob.find((o) => String(o.item_id) === String(itemId));
  }

  const selectedStone = effectiveStoneItems.find((s) => s.id === itemId);
  const availStock = Number(selectedStone?.current_stock || 0);
  const aboveBom = targetType === 'JOB_CARD' && selectedJob && Number(pcs || 0) > Number(selectedJob.job_pcs || 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (targetType === 'NPD' && !selectedDr?.id && !selectedDr?.request_no) {
      setError('Select a Design Request (DR#) first.');
      return;
    }
    if (targetType === 'JOB_CARD' && !selectedJob) {
      setError('Select a Job Card first.');
      return;
    }
    if (!itemId) {
      setError('Select a stone item.');
      return;
    }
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
      const targetPayload =
        isStoneCategory && targetType === 'NPD'
          ? {
              target_mode: 'NPD',
              target_type: 'NPD',
              job_card_id: null,
              design_request_id: selectedDr.id,
              dr_no: selectedDr.request_no,
            }
          : {
              target_mode: 'JOB_CARD',
              target_type: 'JOB_CARD',
              job_card_id: selectedJob?.id || null,
              job_id: selectedJob?.id,
              job_no: selectedJob?.job_no || 'JOB-MANUAL',
            };
      const payload =
        mode === 'issue'
          ? {
              ...targetPayload,
              process_code: processCode,
              worker_name: workerName,
              inventory_item_id: itemId,
              pcs: Number(pcs || 0),
              carat_wt: Number(caratWt || 0),
              material_type: materialType === 'METAL_COMPONENT' ? 'METAL' : 'STONE',
              remarks,
            }
          : {
              ...targetPayload,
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

  const visibleRegisterRows = registerRows.filter((r) => {
    const modeVal = String(r.target_mode || r.target_type || 'JOB_CARD').toUpperCase();
    if (registerTargetFilter === 'NPD') return modeVal === 'NPD';
    if (registerTargetFilter === 'JOB_CARD') return modeVal !== 'NPD';
    return true;
  });

  const exportCsv = () => {
    const headers = ['Issued To / Target', 'Ref No (Job / DR#)', 'Stone', 'Worker', 'Issued Pcs', 'Issued Ct', 'Returned Pcs', 'Used Pcs', 'Break Pcs', 'Lost Pcs', 'Pending Pcs', ...AUDIT_CSV_HEADERS];
    const csv = [
      headers.join(','),
      ...visibleRegisterRows.map((r) => [String(r.target_mode || r.target_type || '').toUpperCase() === 'NPD' ? 'NPD' : 'Job Card', r.dr_no || r.job_no, `"${r.stone_name}"`, `"${r.worker_name}"`, r.issued_pcs, r.issued_ct, r.returned_pcs, r.used_pcs, r.break_pcs, r.lost_pcs, r.pending_pcs, ...getAuditCsvValues(r).map((v) => `"${String(v).replace(/"/g, '""')}"`)].join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      materialType === 'METAL_COMPONENT'
        ? 'job-card-metal-component-register.csv'
        : 'stone-issue-return-register.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'register') {
    const isStoneReg = materialType !== 'METAL_COMPONENT';
    return (
      <div className="space-y-4">
        {isStoneReg && (
          <div className="flex flex-wrap items-center gap-1.5 bg-white border border-neutral-200 rounded-2xl p-2 w-fit">
            <button
              type="button"
              onClick={() => setRegisterSubTab('JOB_CARDS')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                registerSubTab === 'JOB_CARDS'
                  ? 'bg-amber-700 text-white'
                  : 'text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              Stone Issue Register
            </button>
            <button
              type="button"
              onClick={() => setRegisterSubTab('APPROVAL_MEMO')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                registerSubTab === 'APPROVAL_MEMO'
                  ? 'bg-amber-700 text-white'
                  : 'text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              Approval Memo
            </button>
          </div>
        )}

        {isStoneReg && registerSubTab === 'APPROVAL_MEMO' ? (
          <ApprovalMemoRegister
            directionFilter="ALL"
            categoryFilter="Stones"
            canCreateOutward={canCreateOutward}
            canCreateInward={canCreateInward}
            canConvertSale={canConvertSale}
            canConvertPurchase={canConvertPurchase}
            canReturn={canReturnApproval}
            canRevealClientNames={canRevealClientNames}
            onOpenNewMemo={onOpenNewMemo}
            onOpenShowApproval={onOpenShowApproval}
            onRefreshParent={onSuccess}
            refreshKey={memoRefreshKey}
          />
        ) : (
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/70">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              {materialType === 'METAL_COMPONENT'
                ? 'Metal & Component Register'
                : 'Stone Issue Register (Job Card & NPD)'}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {visibleRegisterRows.length} tracked movement(s)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {materialType !== 'METAL_COMPONENT' && (
              <div className="inline-flex rounded-xl border border-neutral-200 bg-white p-0.5 text-[11px]">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'JOB_CARD', label: 'Job Card' },
                  { id: 'NPD', label: 'NPD' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRegisterTargetFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                      registerTargetFilter === opt.id
                        ? 'bg-amber-700 text-white'
                        : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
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
                <th className="py-3 px-4">Issued To / Target</th>
                <th className="py-3 px-4">{materialType === 'METAL_COMPONENT' ? 'Metal / Comp' : 'Stone'}</th>
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4 text-right">Iss Pcs / Ct</th>
                <th className="py-3 px-4 text-right">Rtn Pcs</th>
                <th className="py-3 px-4 text-right">Used</th>
                <th className="py-3 px-4 text-right">Break</th>
                <th className="py-3 px-4 text-right">Lost</th>
                <th className="py-3 px-4 text-right">Pending</th>
                {onQuickReturn && <th className="py-3 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {visibleRegisterRows.length === 0 ? (
                <tr>
                  <td colSpan={onQuickReturn ? 10 : 9} className="py-12 text-center text-neutral-400">
                    {materialType === 'METAL_COMPONENT'
                      ? 'No metal/component movements recorded yet.'
                      : 'No stone movements recorded yet.'}
                  </td>
                </tr>
              ) : (
                visibleRegisterRows.map((r) => {
                  const isNpdRow = String(r.target_mode || r.target_type || '').toUpperCase() === 'NPD';
                  return (
                    <tr key={r.key} className="hover:bg-neutral-50">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              isNpdRow
                                ? 'bg-sky-50 text-sky-800 border-sky-200'
                                : 'bg-neutral-100 text-neutral-700 border-neutral-200'
                            }`}
                          >
                            {isNpdRow ? 'NPD' : 'Job Card'}
                          </span>
                          <span className="font-mono font-semibold text-amber-800">{r.dr_no || r.job_no}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">{r.stone_name}</td>
                      <td className="py-3 px-4">{r.worker_name}</td>
                      <td className="py-3 px-4 text-right font-mono">{r.issued_pcs} / {r.issued_ct.toFixed(2)}ct</td>
                      <td className="py-3 px-4 text-right">{r.returned_pcs}</td>
                      <td className="py-3 px-4 text-right">{r.used_pcs}</td>
                      <td className="py-3 px-4 text-right">{r.break_pcs}</td>
                      <td className="py-3 px-4 text-right">{r.lost_pcs}</td>
                      <td className="py-3 px-4 text-right font-semibold">{r.pending_pcs}</td>
                      {onQuickReturn && (
                        <td className="py-3 px-4 text-right">
                          {Number(r.pending_pcs || 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() => onQuickReturn(r)}
                              className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-800 font-medium text-[11px] cursor-pointer"
                            >
                              Return Stone
                            </button>
                          ) : (
                            <span className="text-[11px] text-neutral-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        )}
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
                ? 'Issue Stone'
                : mode === 'return'
                  ? 'Return Stone'
                  : 'Stone Register'}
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

            {isStoneCategory && (
              <div className="space-y-1.5">
                <label className="block font-medium text-neutral-700">Target Mode *</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-neutral-100 border border-neutral-200">
                  <button
                    type="button"
                    disabled={isNpdLocked}
                    onClick={() => {
                      setTargetType('JOB_CARD');
                      setProcessCode('ST');
                      setError('');
                    }}
                    className={`py-1.5 px-2.5 rounded-lg font-medium transition-colors ${
                      targetType === 'JOB_CARD'
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    } ${isNpdLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    Job Card
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetType('NPD');
                      setProcessCode('STONE_DEPT');
                      setError('');
                    }}
                    className={`py-1.5 px-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      targetType === 'NPD'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    NPD (Design Request)
                  </button>
                </div>
              </div>
            )}

            {isStoneCategory && targetType === 'NPD' ? (
              <div>
                <label className="block font-medium text-neutral-700 mb-1">NPD Design Request (DR#) *</label>
                {isNpdLocked && selectedDr ? (
                  <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50/70 text-amber-950 font-medium flex items-center justify-between gap-2">
                    <span className="truncate font-mono">
                      {selectedDr.request_no} — {selectedDr.title}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-amber-800 shrink-0">
                      <Lock className="w-3 h-3" /> Locked
                    </span>
                  </div>
                ) : designRequests.length === 0 ? (
                  <div className="px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-500">
                    No design requests available in Design Pipeline yet.
                  </div>
                ) : (
                  <select
                    value={selectedDrId}
                    onChange={(e) => setSelectedDrId(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white font-mono"
                  >
                    {designRequests.map((dr) => (
                      <option key={dr.id} value={dr.id}>
                        {dr.request_no} — {dr.title} ({dr.current_stage})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Job Card *</label>
                {jobs.length === 0 ? (
                  <div className="px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-500">
                    No active Job Cards available{isStoneCategory ? ' — switch to NPD (Design Request) or create a job.' : '.'}
                  </div>
                ) : (
                  <select value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>{j.job_no} — {j.sku} ({j.client_code || j.client_name || 'Stock'})</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                {materialType === 'METAL_COMPONENT' ? 'Metal / Component Item *' : 'Stone Item *'}
              </label>
              {mode === 'return' ? (
                openStonesForJob.length === 0 ? (
                  <div className="px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-500">
                    {targetType === 'NPD'
                      ? 'No issued stones pending return on this Design Request.'
                      : 'No issued stones pending return on this Job Card.'}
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
              ) : effectiveStoneItems.length === 0 ? (
                <div className="px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-500">
                  No inventory stones found for this shop.
                </div>
              ) : (
                <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                  {effectiveStoneItems.map((s) => (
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
