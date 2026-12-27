import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Printer,
  ExternalLink,
  ArrowDownLeft,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { printDocument } from '../../utils/printDocument.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';

export const JobCardPanel = ({ runId, currentStageName = '', stages = [], onVoucherRecorded }) => {
  const { activeShop } = useAuth();
  const currency = activeShop?.currency_symbol || '₹';

  const [jobCard, setJobCard] = useState(null);
  const [vouchers, setVouchers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [summary, setSummary] = useState({
    issued_wt: 0,
    returned_wt: 0,
    scrap_dust_wt: 0,
    net_loss_wt: 0,
    net_loss_pct: 0,
    labour_amt: 0,
  });
  const [inventoryItems, setInventoryItems] = useState([]);
  const [matTab, setMatTab] = useState('METAL'); // 'METAL' | 'STONE' | 'COMPONENT'

  // Modals
  const [issueOpen, setIssueOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [qcOpen, setQcOpen] = useState(false);

  const [issueForm, setIssueForm] = useState({
    worker_name: '',
    location: 'Workshop',
    inventory_item_id: '',
    pcs: '1',
    gross_wt: '',
    remarks: '',
  });

  const [returnForm, setReturnForm] = useState({
    worker_name: '',
    pcs: '1',
    gross_wt: '',
    net_wt: '',
    scrap_wt: '0',
    dust_wt: '0',
    rej_pcs: '0',
    rej_wt: '0',
    labour_amt: '0',
    remarks: '',
  });

  const [qcForm, setQcForm] = useState({ qc_status: 'PASS', qc_remarks: '', qc_photo_url: '' });
  const [qcUploading, setQcUploading] = useState(false);

  const loadJobCard = () => {
    if (!runId) return;
    apiRequest(`/fms/job-cards/by-run/${runId}`)
      .then((res) => {
        if (res.success) {
          setJobCard(res.job_card);
          setVouchers(res.vouchers || []);
          setMaterials(res.materials || []);
          setSummary(res.summary || {});
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadJobCard();
    apiRequest('/inventory')
      .then((res) => {
        if (res.success) setInventoryItems(res.items || []);
      })
      .catch(() => {});
  }, [runId]);

  if (!jobCard) return null;

  const lossExceeded = Number(summary.net_loss_pct || 0) > Number(jobCard.allowed_loss_pct || 2.5);

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    const inv = inventoryItems.find((i) => i.id === issueForm.inventory_item_id);
    const matType =
      inv?.category === 'Stones'
        ? 'STONE'
        : inv?.category === 'Tools & Equipment'
          ? 'COMPONENT'
          : 'METAL';

    await apiRequest(`/fms/job-cards/${runId}/issue`, {
      method: 'POST',
      body: JSON.stringify({
        stage_name: currentStageName,
        worker_name: issueForm.worker_name,
        location: issueForm.location,
        remarks: issueForm.remarks,
        items: [
          {
            inventory_item_id: issueForm.inventory_item_id || null,
            item_name: inv?.name || 'Raw Material',
            material_type: matType,
            pcs: Number(issueForm.pcs || 0),
            gross_wt: Number(issueForm.gross_wt || 0),
            net_wt: Number(issueForm.gross_wt || 0),
          },
        ],
      }),
    });
    setIssueOpen(false);
    loadJobCard();
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    await apiRequest(`/fms/job-cards/${runId}/return`, {
      method: 'POST',
      body: JSON.stringify({
        stage_name: currentStageName,
        ...returnForm,
      }),
    });
    setReturnOpen(false);
    loadJobCard();
    if (onVoucherRecorded) onVoucherRecorded();
  };

  const handleQcSubmit = async (e) => {
    e.preventDefault();
    await apiRequest(`/fms/job-cards/${runId}/qc`, {
      method: 'POST',
      body: JSON.stringify(qcForm),
    });
    setQcForm({ qc_status: 'PASS', qc_remarks: '', qc_photo_url: '' });
    setQcOpen(false);
    loadJobCard();
  };

  const handlePrintJobCard = () => {
    printDocument({
      shop: activeShop || {},
      docType: 'MANUFACTURING JOB CARD',
      title: `Job Card ${jobCard.job_card_no}`,
      docNumber: jobCard.job_card_no,
      date: new Date(jobCard.created_at).toLocaleDateString(),
      party: {
        name: `Metal: ${jobCard.metal_type} (${jobCard.purity_touch})`,
        phone: `Target: ${jobCard.target_pcs} pcs • Priority: ${jobCard.priority}`,
      },
      columns: [
        { key: 'voucher', label: 'Voucher' },
        { key: 'stage', label: 'Stage' },
        { key: 'worker', label: 'Karigar' },
        { key: 'type', label: 'Type' },
        { key: 'labour', label: 'Labour', align: 'right' },
      ],
      rows: vouchers.map((v) => ({
        voucher: v.voucher_no,
        stage: v.stage_name || '—',
        worker: v.worker_name || '—',
        type: v.voucher_type,
        labour: `${currency}${Number(v.labour_amt || 0).toLocaleString()}`,
      })),
      summary: [
        { label: 'Issued Wt', value: `${summary.issued_wt} g` },
        { label: 'Returned Wt', value: `${summary.returned_wt} g` },
        { label: 'Scrap / Dust', value: `${summary.scrap_dust_wt} g` },
        { label: 'Net Loss', value: `${summary.net_loss_wt} g (${summary.net_loss_pct}%)`, bold: true },
      ],
      footerNote: `QC Status: ${jobCard.qc_status}${jobCard.qc_by ? ` by ${jobCard.qc_by}` : ''}`,
    });
  };

  const filteredMaterials = materials.filter((m) => m.material_type === matTab);

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-5 mt-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-neutral-900">{jobCard.job_card_no}</span>
            <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              {jobCard.metal_type} • {jobCard.purity_touch}
            </span>
            <span
              className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                jobCard.qc_status === 'PASS'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : jobCard.qc_status === 'REJECT'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-neutral-100 text-neutral-600 border-neutral-200'
              }`}
            >
              QC: {jobCard.qc_status}
            </span>
            {lossExceeded && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-full bg-red-50 text-red-700 border border-red-200">
                <AlertTriangle className="w-3 h-3" /> Loss &gt; {jobCard.allowed_loss_pct}%
              </span>
            )}
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">
            Target: {jobCard.target_pcs} pcs • Priority: {jobCard.priority} • Allowed Loss: {jobCard.allowed_loss_pct}%
          </p>
          {jobCard.qc_photo_url && (
            <div className="mt-2 flex items-center gap-2">
              <img
                src={resolveMediaUrl(jobCard.qc_photo_url)}
                alt="QC Inspection"
                className="w-8 h-8 rounded object-cover border border-neutral-200 bg-white"
              />
              <span className="text-[11px] text-neutral-500">Latest QC inspection photo attached</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/inventory?ref=${encodeURIComponent(jobCard.job_card_no)}&stage=${encodeURIComponent(currentStageName || '')}&jobId=${encodeURIComponent(runId)}`}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded-lg"
          >
            <ExternalLink className="w-3.5 h-3.5" /> {currentStageName ? `Issue / Re-issue (${currentStageName})` : 'Issue from Inventory'}
          </Link>
          <button
            type="button"
            onClick={() => setReturnOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium rounded-lg cursor-pointer"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" /> Receive / Return
          </button>
          <button
            type="button"
            onClick={() => setQcOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-800 text-xs font-medium rounded-lg cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-700" /> QC Gate
          </button>
          <button
            type="button"
            onClick={handlePrintJobCard}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-medium rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print Job Card
          </button>
        </div>
      </div>

      {/* Summary Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3">
          <span className="text-[10px] text-neutral-500 uppercase block">Issued Wt</span>
          <span className="font-mono font-semibold text-neutral-900">{summary.issued_wt} g</span>
        </div>
        <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3">
          <span className="text-[10px] text-neutral-500 uppercase block">Returned Wt</span>
          <span className="font-mono font-semibold text-neutral-900">{summary.returned_wt} g</span>
        </div>
        <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3">
          <span className="text-[10px] text-neutral-500 uppercase block">Scrap / Dust</span>
          <span className="font-mono font-semibold text-neutral-900">{summary.scrap_dust_wt} g</span>
        </div>
        <div className={`border rounded-xl p-3 ${lossExceeded ? 'bg-red-50 border-red-200' : 'bg-neutral-50 border-neutral-200'}`}>
          <span className="text-[10px] text-neutral-500 uppercase block">Net Loss</span>
          <span className="font-mono font-semibold text-neutral-900">
            {summary.net_loss_wt} g ({summary.net_loss_pct}%)
          </span>
        </div>
        <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3">
          <span className="text-[10px] text-neutral-500 uppercase block">Labour Amt</span>
          <span className="font-mono font-semibold text-neutral-900">{currency}{Number(summary.labour_amt || 0).toLocaleString()}</span>
        </div>
      </div>

      {/* Voucher History */}
      <div className="border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-600 uppercase">
          Stage Vouchers ({vouchers.length})
        </div>
        {vouchers.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-neutral-400">No record</div>
        ) : (
          <div className="divide-y divide-neutral-100 text-xs">
            {vouchers.map((v) => (
              <div key={v.id} className="px-4 py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-mono font-semibold text-neutral-900">{v.voucher_no}</span>
                  <span className={`ml-2 px-1.5 py-0.5 text-[10px] rounded ${v.voucher_type === 'ISSUE' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                    {v.voucher_type}
                  </span>
                  <span className="ml-2 text-neutral-500">
                    {v.stage_name || 'Stage'} • {v.worker_name || 'Karigar'}
                  </span>
                </div>
                <span className="text-[11px] text-neutral-400">
                  {new Date(v.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Material Sub-Tabs */}
      <div className="space-y-3">
        <div className="flex gap-2 border-b border-neutral-200 pb-2 text-xs">
          {[
            { id: 'METAL', label: 'Metals' },
            { id: 'STONE', label: 'Stones' },
            { id: 'COMPONENT', label: 'Components' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMatTab(t.id)}
              className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                matTab === t.id ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'text-neutral-500 hover:bg-neutral-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {filteredMaterials.length === 0 ? (
          <p className="text-xs text-neutral-400 py-3">No record</p>
        ) : (
          <div className="overflow-x-auto border border-neutral-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] font-semibold text-neutral-500 uppercase">
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Item</th>
                  <th className="py-2 px-3 text-right">Pcs</th>
                  <th className="py-2 px-3 text-right">Gross Wt</th>
                  <th className="py-2 px-3 text-right">Net Wt</th>
                  <th className="py-2 px-3 text-right">Scrap / Dust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredMaterials.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-medium">{m.action}</td>
                    <td className="py-2 px-3">{m.item_name}</td>
                    <td className="py-2 px-3 text-right">{m.pcs}</td>
                    <td className="py-2 px-3 text-right font-mono">{m.gross_wt}g</td>
                    <td className="py-2 px-3 text-right font-mono">{m.net_wt}g</td>
                    <td className="py-2 px-3 text-right font-mono">{Number(m.scrap_wt || 0) + Number(m.dust_wt || 0)}g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Issue Material Modal */}
      {issueOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h3 className="text-sm font-semibold">Issue Material ({currentStageName})</h3>
              <button type="button" onClick={() => setIssueOpen(false)} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleIssueSubmit} className="space-y-3">
              <input type="text" required placeholder="Worker / Karigar Name *" value={issueForm.worker_name} onChange={(e) => setIssueForm((p) => ({ ...p, worker_name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              <select value={issueForm.inventory_item_id} onChange={(e) => setIssueForm((p) => ({ ...p, inventory_item_id: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="">Select Inventory Item (optional)...</option>
                {inventoryItems.map((it) => (
                  <option key={it.id} value={it.id}>{it.name} ({it.category}) — Stock: {it.current_stock}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Pcs" value={issueForm.pcs} onChange={(e) => setIssueForm((p) => ({ ...p, pcs: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
                <input type="number" step="0.001" required placeholder="Gross Wt (g) *" value={issueForm.gross_wt} onChange={(e) => setIssueForm((p) => ({ ...p, gross_wt: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <button type="submit" className="w-full py-2 bg-amber-700 text-white font-medium rounded-lg cursor-pointer">Save Issue Voucher</button>
            </form>
          </div>
        </div>
      )}

      {/* Return Material Modal */}
      {returnOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h3 className="text-sm font-semibold">Receive / Return ({currentStageName})</h3>
              <button type="button" onClick={() => setReturnOpen(false)} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleReturnSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Worker / Karigar Name *</label>
                <input type="text" required placeholder="e.g. Ramesh Karigar" value={returnForm.worker_name} onChange={(e) => setReturnForm((p) => ({ ...p, worker_name: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">Returned Gross Wt (g) *</label>
                  <input type="number" step="0.001" required placeholder="e.g. 12.500" value={returnForm.gross_wt} onChange={(e) => setReturnForm((p) => ({ ...p, gross_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">Scrap Wt (g)</label>
                  <input type="number" step="0.001" placeholder="e.g. 0.450" value={returnForm.scrap_wt} onChange={(e) => setReturnForm((p) => ({ ...p, scrap_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">Dust Wt (g)</label>
                  <input type="number" step="0.001" placeholder="e.g. 0.120" value={returnForm.dust_wt} onChange={(e) => setReturnForm((p) => ({ ...p, dust_wt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">Labour Amt ({currency})</label>
                  <input type="number" placeholder="e.g. 1500" value={returnForm.labour_amt} onChange={(e) => setReturnForm((p) => ({ ...p, labour_amt: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
                </div>
              </div>
              <button type="submit" className="w-full py-2 bg-neutral-900 text-white font-medium rounded-lg cursor-pointer">Save Return Receipt</button>
            </form>
          </div>
        </div>
      )}

      {/* QC Gate Modal */}
      {qcOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-sm w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h3 className="text-sm font-semibold">QC Gate Approval</h3>
              <button type="button" onClick={() => setQcOpen(false)} className="p-1 text-neutral-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleQcSubmit} className="space-y-3">
              <select value={qcForm.qc_status} onChange={(e) => setQcForm((p) => ({ ...p, qc_status: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg bg-white">
                <option value="PASS">PASS</option>
                <option value="REJECT">REJECT</option>
              </select>
              <textarea rows={2} placeholder="QC remarks..." value={qcForm.qc_remarks} onChange={(e) => setQcForm((p) => ({ ...p, qc_remarks: e.target.value }))} className="w-full px-3 py-2 border border-neutral-200 rounded-lg" />
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Defect / Inspection Photo (optional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  disabled={qcUploading}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setQcUploading(true);
                    try {
                      const res = await uploadShopFiles({
                        files: [file],
                        module: 'production',
                        entityRef: 'qc',
                      });
                      const url = res.files?.[0]?.public_url || '';
                      if (url) setQcForm((p) => ({ ...p, qc_photo_url: url }));
                    } catch (err) {
                      alert(err.message || 'Failed to upload QC photo.');
                    } finally {
                      setQcUploading(false);
                      e.target.value = '';
                    }
                  }}
                  className="text-[11px] text-neutral-600"
                />
                {qcForm.qc_photo_url && (
                  <div className="mt-2 flex items-center gap-2">
                    <img
                      src={resolveMediaUrl(qcForm.qc_photo_url)}
                      alt="QC defect preview"
                      className="w-12 h-12 rounded-lg object-cover border border-neutral-200"
                    />
                    <button
                      type="button"
                      onClick={() => setQcForm((p) => ({ ...p, qc_photo_url: '' }))}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer"
                    >
                      Remove Photo
                    </button>
                  </div>
                )}
              </div>
              <button type="submit" disabled={qcUploading} className="w-full py-2 bg-amber-700 text-white font-medium rounded-lg cursor-pointer disabled:opacity-60">
                {qcUploading ? 'Uploading Photo...' : 'Save QC Decision'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
