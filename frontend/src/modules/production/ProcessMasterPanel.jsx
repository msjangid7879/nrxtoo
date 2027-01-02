import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Download,
  Edit3,
  Layers,
  ListChecks,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { printDocument } from '../../utils/printDocument.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

const PROCESS_GROUPS = [
  'PRODUCTION',
  'CAD & CAM',
  'CASTING & ALLOY',
  'FILING & POLISHING',
  'STONE SETTING',
  'FINISHING & PLATING',
  'QC & HALLMARKING',
];

const LABOUR_PER_OPTIONS = ['PCS', 'NET_WT', 'GROSS_WT', 'FINE_WT', 'FIXED', 'HR'];
const LABOUR_MODE_OPTIONS = [
  { value: 'PER_PIECE', label: 'PER_PIECE (Per Pcs)', labourPer: 'PCS' },
  { value: 'GROSS_WT', label: 'GROSS_WT (Gross Weight g)', labourPer: 'GROSS_WT' },
  { value: 'NET_WT', label: 'NET_WT (Net Metal Weight g)', labourPer: 'NET_WT' },
];
const normalizeClientLabourMode = (labourMode, labourPer) => {
  const m = String(labourMode || '').trim().toUpperCase();
  if (m === 'PER_PIECE' || m === 'GROSS_WT' || m === 'NET_WT') return m;
  const lp = String(labourPer || '').trim().toUpperCase();
  if (lp === 'GROSS_WT' || lp === 'GWT') return 'GROSS_WT';
  if (lp === 'NET_WT' || lp === 'MWT') return 'NET_WT';
  return 'PER_PIECE';
};
const PROCESS_METAL_OPTIONS = ['Gold', 'Silver', 'Alloy', 'Platinum', 'Others', 'Copper', 'Zinc', 'Tin'];
const ITEM_CATEGORY_OPTIONS = ['ALL', 'RING', 'PENDANT', 'EARRING', 'BANGLE', 'BRACELET', 'NECKLACE', 'CHAIN', 'SET'];

const buildDefaultMetalLossRows = (baseLossPct = 1.0) =>
  PROCESS_METAL_OPTIONS.map((metal) => ({
    metal,
    allowed_loss_pct: Number(baseLossPct || 0),
    variance_pct: 0,
    remarks: '',
  }));

const buildEmptyProcessForm = (nextSeq = 1) => ({
  id: null,
  process_group: 'PRODUCTION',
  name: '',
  code: '',
  sequence_order: nextSeq,
  dust_ratio: 0,
  default_labour_rate: 0,
  allowed_loss_pct: 1.0,
  labour_per: 'PCS',
  labour_mode: 'PER_PIECE',
  labour_exp_account: 'Factory / Karigar Labour',
  requires_qc: false,
  approval_required: false,
  allow_metal_issue: true,
  allow_stone_issue: false,
  hod_user_id: '',
  is_active: true,
  effective_from: '',
  effective_to: '',
  metal_loss_rules: [],
  worker_rate_cards: [],
  checklist_items: [],
});

const hydrateProcessForm = (p) => ({
  id: p.id || null,
  process_group: p.process_group || 'PRODUCTION',
  name: p.name || '',
  code: p.code || '',
  sequence_order: Number(p.sequence_order || 1),
  dust_ratio: Number(p.dust_ratio || 0),
  default_labour_rate: Number(p.default_labour_rate || 0),
  allowed_loss_pct: Number(p.allowed_loss_pct ?? 1.0),
  labour_per: p.labour_per || 'PCS',
  labour_mode: normalizeClientLabourMode(p.labour_mode, p.labour_per),
  labour_exp_account: p.labour_exp_account || 'Factory / Karigar Labour',
  requires_qc: Boolean(p.approval_required ?? p.requires_qc),
  approval_required: Boolean(p.approval_required ?? p.requires_qc),
  allow_metal_issue: p.allow_metal_issue !== false,
  allow_stone_issue: Boolean(p.allow_stone_issue),
  hod_user_id: p.hod_user_id || '',
  is_active: p.is_active !== false,
  effective_from: p.effective_from ? String(p.effective_from).slice(0, 10) : '',
  effective_to: p.effective_to ? String(p.effective_to).slice(0, 10) : '',
  metal_loss_rules: Array.isArray(p.metal_loss_rules) ? p.metal_loss_rules : [],
  worker_rate_cards: Array.isArray(p.worker_rate_cards) ? p.worker_rate_cards : [],
  checklist_items: Array.isArray(p.checklist_items) ? p.checklist_items : [],
  created_by_id: p.created_by_id,
  created_by_name: p.created_by_name,
  created_at: p.created_at,
  updated_by_id: p.updated_by_id,
  updated_by_name: p.updated_by_name,
  updated_at: p.updated_at,
});

export const ProcessMasterPanel = ({
  processes = [],
  workers = [],
  users = [],
  expenseAccounts = [],
  activeShop = null,
  canCreate = false,
  canUpdate = false,
  canDelete = false,
  canPrint = false,
  onChanged,
}) => {
  const currency = activeShop?.currency_symbol || '₹';

  const [listSearch, setListSearch] = useState('');
  const [listFilter, setListFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'QC' | 'RATE_CARD'
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState('VIEW'); // 'VIEW' | 'EDIT' | 'ADD'
  const [form, setForm] = useState(() => buildEmptyProcessForm(processes.length + 1));
  const [subTab, setSubTab] = useState('METAL_LOSS'); // 'METAL_LOSS' | 'WORKER_RATE' | 'CHECKLIST' | 'LOCATIONS'
  const [processLocations, setProcessLocations] = useState([]);
  const [workshopUsers, setWorkshopUsers] = useState([]);
  const [newLocForm, setNewLocForm] = useState({ name: '', code: '', hod_user_id: '' });
  const [savingLoc, setSavingLoc] = useState(false);

  const loadWorkshopLocMeta = async () => {
    try {
      const res = await apiRequest('/production/workshop/bootstrap');
      if (res?.success) {
        setProcessLocations(res.process_locations || []);
        setWorkshopUsers(res.users || []);
      }
    } catch {
      // ignore gracefully if workshop bootstrap is restricted
    }
  };

  useEffect(() => {
    loadWorkshopLocMeta();
  }, []);

  const effectiveUsers = useMemo(
    () => (Array.isArray(users) && users.length > 0 ? users : workshopUsers),
    [users, workshopUsers]
  );

  const selectedProcessLocations = useMemo(
    () => (processLocations || []).filter((pl) => pl.process_id === form.id),
    [processLocations, form.id]
  );

  const handleSaveLocation = async (e) => {
    e?.preventDefault();
    if (!form.id || !newLocForm.name.trim()) return;
    setSavingLoc(true);
    try {
      const res = await apiRequest('/production/workshop/process-locations', {
        method: 'POST',
        body: JSON.stringify({
          process_id: form.id,
          name: newLocForm.name.trim(),
          code: newLocForm.code.trim(),
          hod_user_id: newLocForm.hod_user_id || form.hod_user_id || null,
          is_active: true,
        }),
      });
      if (res?.success) {
        setNewLocForm({ name: '', code: '', hod_user_id: '' });
        await loadWorkshopLocMeta();
        notify(`Saved process location: ${res.location?.name || ''}`);
      }
    } catch (err) {
      notify(err.message || 'Failed to save process location.', 'error');
    } finally {
      setSavingLoc(false);
    }
  };

  const handleToggleLocationActive = async (loc) => {
    if (!canUpdate && !canCreate) return;
    try {
      await apiRequest(`/production/workshop/process-locations/${loc.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          id: loc.id,
          process_id: loc.process_id,
          name: loc.name,
          code: loc.code || '',
          hod_user_id: loc.hod_user_id || null,
          is_active: !loc.is_active,
        }),
      });
      await loadWorkshopLocMeta();
    } catch (err) {
      notify(err.message || 'Failed to update location status.', 'error');
    }
  };

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [conflictProcess, setConflictProcess] = useState(null);

  const selectedProcess = useMemo(
    () => (processes || []).find((p) => p.id === selectedId) || null,
    [processes, selectedId]
  );
  const selectedUsageCount = Number(selectedProcess?.usage_count || 0);
  const selectedUsageSummary = selectedProcess?.usage_summary || '';

  // Import CSV modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importPreviewRows, setImportPreviewRows] = useState([]);
  const [importing, setImporting] = useState(false);

  const notify = (text, type = 'success') => {
    setFeedback({ text, type });
    if (type !== 'error') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const filteredProcesses = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return (processes || []).filter((p) => {
      if (listFilter === 'ACTIVE' && p.is_active === false) return false;
      if (listFilter === 'QC' && !p.requires_qc) return false;
      if (listFilter === 'RATE_CARD' && (!Array.isArray(p.worker_rate_cards) || p.worker_rate_cards.length === 0)) {
        return false;
      }
      if (!q) return true;
      return `${p.code || ''} ${p.name || ''} ${p.process_group || ''}`.toLowerCase().includes(q);
    });
  }, [processes, listSearch, listFilter]);

  useEffect(() => {
    if (mode === 'ADD') return;
    if (filteredProcesses.length === 0) {
      if (!selectedId) {
        setForm(buildEmptyProcessForm(1));
      }
      return;
    }
    const cur = processes.find((p) => p.id === selectedId) || filteredProcesses[0];
    if (cur && cur.id !== selectedId) {
      setSelectedId(cur.id);
      setForm(hydrateProcessForm(cur));
      setMode('VIEW');
    } else if (cur && mode === 'VIEW') {
      setForm(hydrateProcessForm(cur));
    }
  }, [processes, filteredProcesses, selectedId, mode]);

  const handleSelectProcess = (p) => {
    setSelectedId(p.id);
    setForm(hydrateProcessForm(p));
    setMode('VIEW');
    setFeedback(null);
  };

  const handleAddNew = () => {
    const maxSeq = processes.reduce((m, p) => Math.max(m, Number(p.sequence_order || 0)), 0);
    setForm(buildEmptyProcessForm(maxSeq + 1));
    setMode('ADD');
    setFeedback(null);
  };

  const handleStartEdit = () => {
    if (!selectedId || !canUpdate) return;
    setMode('EDIT');
    setFeedback(null);
  };

  const handleCancel = () => {
    const cur = processes.find((p) => p.id === selectedId) || processes[0] || null;
    if (cur) {
      setSelectedId(cur.id);
      setForm(hydrateProcessForm(cur));
    } else {
      setForm(buildEmptyProcessForm(1));
    }
    setMode('VIEW');
    setFeedback(null);
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!String(form.code || '').trim() || !String(form.name || '').trim()) {
      notify('Process Code and Process Name are required.', 'error');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const endpoint = mode === 'EDIT' && form.id ? `/production/processes/${form.id}` : '/production/processes';
      const method = mode === 'EDIT' && form.id ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify(form),
      });
      if (res?.success && res.process) {
        setSelectedId(res.process.id);
        setForm(hydrateProcessForm(res.process));
        setMode('VIEW');
        await onChanged?.();
        notify(`Saved Process Master: ${res.process.code} — ${res.process.name}.`);
      }
    } catch (err) {
      notify(err.message || 'Failed to save process.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!form.id || !canDelete || selectedUsageCount > 0) return;
    if (!window.confirm(`Delete process ${form.code} (${form.name})?`)) return;
    setDeleting(true);
    setConflictProcess(null);
    try {
      const res = await apiRequest(`/production/processes/${form.id}`, { method: 'DELETE' });
      if (res?.success) {
        notify(res.message || 'Process deleted.');
        setSelectedId(null);
        setMode('VIEW');
        await onChanged?.();
      }
    } catch (err) {
      const msg = err.message || 'Failed to delete process.';
      if (msg.toLowerCase().includes('in use') || msg.toLowerCase().includes('referenced')) {
        setConflictProcess(selectedProcess || form);
      }
      notify(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleMarkProcessInactive = async (targetProc) => {
    if (!targetProc?.id || !canUpdate) return;
    setSaving(true);
    try {
      const res = await apiRequest('/production/processes', {
        method: 'POST',
        body: JSON.stringify({
          ...targetProc,
          is_active: false,
        }),
      });
      if (res?.success) {
        setConflictProcess(null);
        notify(`Marked process ${targetProc.code} as Inactive.`);
        await onChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Failed to archive process.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    if (!canPrint || !form.code) return;
    const rowsForPrint = [
      ...(form.metal_loss_rules || []).map((m) => ({
        section: 'Metal Loss',
        item: m.metal,
        spec: `Allowed: ${Number(m.allowed_loss_pct || 0)}% • Var: ±${Number(m.variance_pct || 0)}%`,
        rate: '—',
        notes: m.remarks || '—',
      })),
      ...(form.worker_rate_cards || []).map((w) => ({
        section: 'Worker Rate Card',
        item: `${w.worker_name} (${w.item_category || 'ALL'})`,
        spec: `Wt <= ${Number(w.wt_up_to || 0)}g • APQty: ${w.ap_qty ? 'Yes' : 'No'}`,
        rate: `${currency}${Number(w.rate || 0)} / ${w.rate_per || 'PCS'}`,
        notes: 'Rate Card',
      })),
      ...(form.checklist_items || []).map((c, idx) => ({
        section: 'CheckList',
        item: `#${c.sno || idx + 1} ${c.title}`,
        spec: c.mandatory ? 'Mandatory' : 'Optional',
        rate: '—',
        notes: c.notes || '—',
      })),
    ];

    printDocument({
      shop: activeShop || {},
      docType: 'PROCESS MASTER SHEET',
      title: `${form.code} — ${form.name}`,
      docNumber: form.code,
      date: new Date().toLocaleDateString('en-IN'),
      metaLines: [
        { label: 'Process Group', value: form.process_group || 'PRODUCTION' },
        { label: 'Seq No / Active', value: `${form.sequence_order} / ${form.is_active ? 'Active' : 'Inactive'}` },
        { label: 'Default Loss / Dust Ratio', value: `${form.allowed_loss_pct}% / ${form.dust_ratio}%` },
        { label: 'Default Labour', value: `${currency}${form.default_labour_rate} per ${form.labour_per}` },
        { label: 'Lab. Exp. Acc.', value: form.labour_exp_account || '—' },
        { label: 'QC Gate', value: form.requires_qc ? 'Required' : 'Optional' },
      ],
      columns: [
        { key: 'section', label: 'Rule Type' },
        { key: 'item', label: 'Metal / Worker / Check Point' },
        { key: 'spec', label: 'Specification' },
        { key: 'rate', label: 'Rate', align: 'right' },
        { key: 'notes', label: 'Remarks / Notes' },
      ],
      rows: rowsForPrint.length > 0 ? rowsForPrint : [{ section: 'Summary', item: form.name, spec: `${form.allowed_loss_pct}% Loss`, rate: `${currency}${form.default_labour_rate}`, notes: 'Base process setup' }],
      audit: form.id ? form : null,
    });
  };

  // CSV Template Download & Parse for Import
  const downloadImportTemplate = () => {
    const csv = [
      'ProcessGroup,Code,Name,SeqNo,AllowedLossPct,DustRatio,LabourRate,LabourPer,LabExpAcc,RequiresQC,Active',
      'CASTING & ALLOY,CA,Casting,4,2.0,0.5,300,PCS,Factory / Karigar Labour,FALSE,TRUE',
      'STONE SETTING,ST,Stone Setting,7,0.5,0.1,500,PCS,Factory / Karigar Labour,TRUE,TRUE',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'process-master-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleImportFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      setImportPreviewRows([]);
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const parsed = lines.slice(1).map((line, i) => {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });
      return {
        process_group: row.processgroup || row.process_group || 'PRODUCTION',
        code: (row.code || '').toUpperCase(),
        name: row.name || '',
        sequence_order: Number(row.seqno || row.sequence_order || i + 1),
        allowed_loss_pct: Number(row.allowedlosspct || row.allowed_loss_pct || 1.0),
        dust_ratio: Number(row.dustratio || row.dust_ratio || 0),
        default_labour_rate: Number(row.labourrate || row.default_labour_rate || 0),
        labour_per: (row.labourper || row.labour_per || 'PCS').toUpperCase(),
        labour_exp_account: row.labexpacc || row.labour_exp_account || 'Factory / Karigar Labour',
        requires_qc: ['true', 'yes', '1'].includes(String(row.requiresqc || row.requires_qc || '').toLowerCase()),
        is_active: !['false', 'no', '0'].includes(String(row.active || row.is_active || 'true').toLowerCase()),
      };
    }).filter((r) => r.code && r.name);
    setImportPreviewRows(parsed);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (importPreviewRows.length === 0) return;
    setImporting(true);
    try {
      const res = await apiRequest('/production/processes/import', {
        method: 'POST',
        body: JSON.stringify({ processes: importPreviewRows }),
      });
      if (res?.success) {
        notify(res.message || `Imported ${res.imported_count} processes.`);
        setImportPreviewRows([]);
        setImportOpen(false);
        await onChanged?.();
      }
    } catch (err) {
      notify(err.message || 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const isEditable = mode === 'EDIT' || mode === 'ADD';
  const canSubmit = (mode === 'ADD' && canCreate) || (mode === 'EDIT' && canUpdate);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Searchable Process Directory */}
      <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="p-3.5 border-b border-neutral-200 bg-neutral-50 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-700 flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-amber-700" />
              Processes ({filteredProcesses.length})
            </h2>
            {canCreate && (
              <button
                type="button"
                onClick={handleAddNew}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            )}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search code, name, group..."
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'ACTIVE', label: 'Active' },
              { id: 'QC', label: 'QC Gate' },
              { id: 'RATE_CARD', label: 'Rate Cards' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setListFilter(f.id)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer ${
                  listFilter === f.id
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 text-xs">
          {filteredProcesses.length === 0 ? (
            <div className="py-12 text-center text-neutral-400">No data</div>
          ) : (
            filteredProcesses.map((p) => {
              const active = selectedId === p.id && mode !== 'ADD';
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectProcess(p)}
                  className={`w-full text-left px-3.5 py-2.5 cursor-pointer transition-colors ${
                    active ? 'bg-amber-50/75 border-l-4 border-l-amber-700' : 'hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">
                        #{p.sequence_order}
                      </span>
                      <span className="font-mono font-bold text-amber-800">{p.code}</span>
                      <span className="font-semibold text-neutral-900 truncate">{p.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-neutral-600 shrink-0">
                      Loss {Number(p.allowed_loss_pct || 0)}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 mt-1 text-[10px] text-neutral-500">
                    <span>{p.process_group || 'PRODUCTION'}</span>
                    <div className="flex items-center gap-1">
                      {p.requires_qc && (
                        <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
                          QC
                        </span>
                      )}
                      {Number(p.usage_count || 0) > 0 && (
                        <span
                          title={`In use by: ${p.usage_summary || `${p.usage_count} record(s)`}`}
                          className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono font-semibold"
                        >
                          {p.usage_count} used
                        </span>
                      )}
                      {p.is_active === false && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                          Inactive
                        </span>
                      )}
                      {Array.isArray(p.worker_rate_cards) && p.worker_rate_cards.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                          {p.worker_rate_cards.length} Rates
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Process Master Editor & 3 Sub-Grids */}
      <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 space-y-4">
        {/* Toolbar: Add, Edit, Save, Cancel, Delete, Import, Print */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              {mode === 'ADD'
                ? 'New Process Definition'
                : form.code
                ? `Process Master — ${form.code} (${form.name})`
                : 'Process Master'}
            </h2>
            <p className="text-[11px] text-neutral-500">
              Configure workflow stage metadata, metal-wise loss tolerance, worker rate cards &amp; QC checklist.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {canCreate && (
              <button
                type="button"
                onClick={handleAddNew}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            )}
            {canUpdate && form.id && mode === 'VIEW' && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
            )}
            {isEditable && canSubmit && (
              <>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Cancel
                </button>
              </>
            )}
            {canDelete && form.id && mode === 'VIEW' && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || selectedUsageCount > 0}
                title={
                  selectedUsageCount > 0
                    ? `Cannot delete ${form.code}: in use by ${selectedUsageSummary || `${selectedUsageCount} record(s)`}. Mark Inactive instead.`
                    : `Delete process ${form.code}`
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
            {canUpdate && form.id && mode === 'VIEW' && form.is_active !== false && selectedUsageCount > 0 && (
              <button
                type="button"
                onClick={() => handleMarkProcessInactive(selectedProcess || form)}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                title="Safely archive / mark process Inactive without breaking history"
              >
                <Archive className="w-3.5 h-3.5" /> Mark Inactive
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Import
              </button>
            )}
            {canPrint && form.code && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2 rounded-xl text-xs border flex flex-wrap items-center justify-between gap-2 ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <div className="flex items-center gap-2">
              {conflictProcess && canUpdate && conflictProcess.is_active !== false && (
                <button
                  type="button"
                  onClick={() => handleMarkProcessInactive(conflictProcess)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                >
                  Mark Inactive Instead
                </button>
              )}
              <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Process Master Header Fields */}
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-neutral-50 border border-neutral-200 rounded-xl p-3.5">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Process Group</label>
              <select
                disabled={!isEditable}
                value={form.process_group}
                onChange={(e) => setForm((p) => ({ ...p, process_group: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white disabled:bg-neutral-100"
              >
                {PROCESS_GROUPS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Process Code *</label>
              <input
                type="text"
                required
                disabled={!isEditable || mode === 'EDIT'}
                placeholder="e.g. CA"
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono font-semibold uppercase disabled:bg-neutral-100"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Process Name *</label>
              <input
                type="text"
                required
                disabled={!isEditable}
                placeholder="e.g. Casting & Alloy"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Seq No</label>
              <input
                type="number"
                min="1"
                disabled={!isEditable}
                value={form.sequence_order}
                onChange={(e) => setForm((p) => ({ ...p, sequence_order: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Loss %</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isEditable}
                value={form.allowed_loss_pct}
                onChange={(e) => setForm((p) => ({ ...p, allowed_loss_pct: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Dust Ratio (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isEditable}
                value={form.dust_ratio}
                onChange={(e) => setForm((p) => ({ ...p, dust_ratio: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Labour ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!isEditable}
                value={form.default_labour_rate}
                onChange={(e) => setForm((p) => ({ ...p, default_labour_rate: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Labour Mode (Part B)</label>
              <select
                disabled={!isEditable}
                value={form.labour_mode || 'PER_PIECE'}
                onChange={(e) => {
                  const nextMode = e.target.value;
                  const meta = LABOUR_MODE_OPTIONS.find((o) => o.value === nextMode);
                  setForm((p) => ({
                    ...p,
                    labour_mode: nextMode,
                    labour_per: meta?.labourPer || p.labour_per,
                  }));
                }}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white disabled:bg-neutral-100"
              >
                {LABOUR_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Department HOD</label>
              <select
                disabled={!isEditable}
                value={form.hod_user_id || ''}
                onChange={(e) => setForm((p) => ({ ...p, hod_user_id: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white disabled:bg-neutral-100"
              >
                <option value="">Any Floor HOD</option>
                {effectiveUsers.map((u) => (
                  <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Lab. Exp. Acc.</label>
              <select
                disabled={!isEditable}
                value={form.labour_exp_account}
                onChange={(e) => setForm((p) => ({ ...p, labour_exp_account: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white disabled:bg-neutral-100"
              >
                <option value="Factory / Karigar Labour">Factory / Karigar Labour</option>
                {expenseAccounts.map((acc) => (
                  <option key={acc.id} value={acc.name}>
                    {acc.name}{acc.code ? ` (${acc.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Effective From</label>
              <input
                type="date"
                disabled={!isEditable}
                value={form.effective_from}
                onChange={(e) => setForm((p) => ({ ...p, effective_from: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Effective To</label>
              <input
                type="date"
                disabled={!isEditable}
                value={form.effective_to}
                onChange={(e) => setForm((p) => ({ ...p, effective_to: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono disabled:bg-neutral-100"
              />
            </div>

            <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-200">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isEditable}
                    checked={form.allow_metal_issue !== false}
                    onChange={(e) => setForm((p) => ({ ...p, allow_metal_issue: e.target.checked }))}
                    className="accent-amber-700"
                  />
                  <span>Allow Metal & Component Issue</span>
                </label>
                <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isEditable}
                    checked={Boolean(form.allow_stone_issue)}
                    onChange={(e) => setForm((p) => ({ ...p, allow_stone_issue: e.target.checked }))}
                    className="accent-indigo-700"
                  />
                  <span>Allow Stone / Diamond Issue</span>
                </label>
                <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isEditable}
                    checked={Boolean(form.approval_required || form.requires_qc)}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        approval_required: e.target.checked,
                        requires_qc: e.target.checked,
                      }))
                    }
                    className="accent-sky-700"
                  />
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-700" />
                  <span>Approval Required</span>
                </label>
                <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isEditable}
                    checked={form.is_active !== false}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                    className="accent-emerald-700"
                  />
                  <span>Active Process</span>
                </label>
              </div>
              {form.id && <AuditBadge variant="inline" record={form} />}
            </div>
          </div>

          {/* 4 Sub-Grids: Metal-Wise Loss | Worker / Rate Card | CheckList | Process Locations */}
          <div className="border border-neutral-200 rounded-xl overflow-hidden bg-white">
            <div className="px-3.5 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap bg-white border border-neutral-200 rounded-xl p-0.5 text-[11px] font-medium">
                {[
                  { id: 'METAL_LOSS', label: 'Metal-Wise Allowed Loss & Variance', icon: Layers, count: form.metal_loss_rules?.length || 0 },
                  { id: 'WORKER_RATE', label: 'Worker / Rate Card', icon: Users, count: form.worker_rate_cards?.length || 0 },
                  { id: 'CHECKLIST', label: 'CheckList', icon: ListChecks, count: form.checklist_items?.length || 0 },
                  { id: 'LOCATIONS', label: 'Floor Locations', icon: MapPin, count: selectedProcessLocations.length },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg cursor-pointer ${
                      subTab === t.id ? 'bg-amber-700 text-white' : 'text-neutral-600 hover:bg-neutral-50'
                    }`}
                  >
                    <t.icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${subTab === t.id ? 'bg-amber-900/40 text-white' : 'bg-neutral-100 text-neutral-700'}`}>
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              {isEditable && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  {subTab === 'METAL_LOSS' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            metal_loss_rules: buildDefaultMetalLossRows(p.allowed_loss_pct),
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
                      >
                        Populate 8 Metals
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            metal_loss_rules: [
                              ...(p.metal_loss_rules || []),
                              { metal: 'Gold', allowed_loss_pct: Number(p.allowed_loss_pct || 0), variance_pct: 0, remarks: '' },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 text-white font-medium cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Metal
                      </button>
                    </>
                  )}
                  {subTab === 'WORKER_RATE' && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          worker_rate_cards: [
                            ...(p.worker_rate_cards || []),
                            {
                              worker_id: workers[0]?.id || '',
                              worker_name: workers[0]?.name || '',
                              item_category: 'ALL',
                              wt_up_to: 0,
                              rate: Number(p.default_labour_rate || 0),
                              rate_per: p.labour_per || 'PCS',
                              ap_qty: true,
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 text-white font-medium cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Worker Rate
                    </button>
                  )}
                  {subTab === 'CHECKLIST' && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          checklist_items: [
                            ...(p.checklist_items || []),
                            {
                              sno: (p.checklist_items?.length || 0) + 1,
                              title: '',
                              mandatory: true,
                              notes: '',
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 text-white font-medium cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Check Point
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Sub-Grid 1: Metal-Wise Allowed Loss & Variance */}
            {subTab === 'METAL_LOSS' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase text-neutral-500">
                      <th className="py-2 px-3">Metal</th>
                      <th className="py-2 px-3 text-right">Allowed Loss %</th>
                      <th className="py-2 px-3 text-right">Variance (+/- %)</th>
                      <th className="py-2 px-3">Remarks</th>
                      {isEditable && <th className="py-2 px-3 text-right">Remove</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(form.metal_loss_rules || []).length === 0 ? (
                      <tr>
                        <td colSpan={isEditable ? 5 : 4} className="py-7 text-center text-neutral-400">
                          No data {isEditable ? '— click Populate 8 Metals or Add Metal' : ''}
                        </td>
                      </tr>
                    ) : (
                      (form.metal_loss_rules || []).map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-3">
                            <select
                              disabled={!isEditable}
                              value={row.metal}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  metal_loss_rules: p.metal_loss_rules.map((m, i) =>
                                    i === idx ? { ...m, metal: e.target.value } : m
                                  ),
                                }))
                              }
                              className="px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100 font-medium"
                            >
                              {PROCESS_METAL_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!isEditable}
                              value={row.allowed_loss_pct ?? 0}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  metal_loss_rules: p.metal_loss_rules.map((m, i) =>
                                    i === idx ? { ...m, allowed_loss_pct: e.target.value } : m
                                  ),
                                }))
                              }
                              className="w-24 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono disabled:bg-neutral-100"
                            />
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!isEditable}
                              value={row.variance_pct ?? 0}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  metal_loss_rules: p.metal_loss_rules.map((m, i) =>
                                    i === idx ? { ...m, variance_pct: e.target.value } : m
                                  ),
                                }))
                              }
                              className="w-24 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono disabled:bg-neutral-100"
                            />
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              disabled={!isEditable}
                              placeholder="Optional note..."
                              value={row.remarks || ''}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  metal_loss_rules: p.metal_loss_rules.map((m, i) =>
                                    i === idx ? { ...m, remarks: e.target.value } : m
                                  ),
                                }))
                              }
                              className="w-full px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100"
                            />
                          </td>
                          {isEditable && (
                            <td className="py-1.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    metal_loss_rules: p.metal_loss_rules.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Sub-Grid 2: Worker / Rate Card */}
            {subTab === 'WORKER_RATE' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase text-neutral-500">
                      <th className="py-2 px-3">Worker / Karigar</th>
                      <th className="py-2 px-3">Item</th>
                      <th className="py-2 px-3 text-right">WtUpTo (g)</th>
                      <th className="py-2 px-3 text-right">Rate ({currency})</th>
                      <th className="py-2 px-3">Rate Per</th>
                      <th className="py-2 px-3 text-center">APQty</th>
                      {isEditable && <th className="py-2 px-3 text-right">Remove</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(form.worker_rate_cards || []).length === 0 ? (
                      <tr>
                        <td colSpan={isEditable ? 7 : 6} className="py-7 text-center text-neutral-400">
                          No data
                        </td>
                      </tr>
                    ) : (
                      (form.worker_rate_cards || []).map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-3">
                            <select
                              disabled={!isEditable}
                              value={row.worker_name || ''}
                              onChange={(e) => {
                                const w = workers.find((wk) => wk.name === e.target.value);
                                setForm((p) => ({
                                  ...p,
                                  worker_rate_cards: p.worker_rate_cards.map((rc, i) =>
                                    i === idx ? { ...rc, worker_name: e.target.value, worker_id: w?.id || '' } : rc
                                  ),
                                }));
                              }}
                              className="px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100 min-w-[160px]"
                            >
                              <option value="">Select Karigar / Worker...</option>
                              {workers.map((w) => (
                                <option key={`${w.source}-${w.id}`} value={w.name}>
                                  {w.name} ({w.role})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3">
                            <select
                              disabled={!isEditable}
                              value={row.item_category || 'ALL'}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  worker_rate_cards: p.worker_rate_cards.map((rc, i) =>
                                    i === idx ? { ...rc, item_category: e.target.value } : rc
                                  ),
                                }))
                              }
                              className="px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100"
                            >
                              {ITEM_CATEGORY_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              disabled={!isEditable}
                              value={row.wt_up_to ?? 0}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  worker_rate_cards: p.worker_rate_cards.map((rc, i) =>
                                    i === idx ? { ...rc, wt_up_to: e.target.value } : rc
                                  ),
                                }))
                              }
                              className="w-20 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono disabled:bg-neutral-100"
                            />
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!isEditable}
                              value={row.rate ?? 0}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  worker_rate_cards: p.worker_rate_cards.map((rc, i) =>
                                    i === idx ? { ...rc, rate: e.target.value } : rc
                                  ),
                                }))
                              }
                              className="w-24 px-2 py-1 border border-neutral-200 rounded bg-white text-right font-mono disabled:bg-neutral-100"
                            />
                          </td>
                          <td className="py-1.5 px-3">
                            <select
                              disabled={!isEditable}
                              value={row.rate_per || 'PCS'}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  worker_rate_cards: p.worker_rate_cards.map((rc, i) =>
                                    i === idx ? { ...rc, rate_per: e.target.value } : rc
                                  ),
                                }))
                              }
                              className="px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100"
                            >
                              {LABOUR_PER_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!isEditable}
                              checked={Boolean(row.ap_qty)}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  worker_rate_cards: p.worker_rate_cards.map((rc, i) =>
                                    i === idx ? { ...rc, ap_qty: e.target.checked } : rc
                                  ),
                                }))
                              }
                              className="accent-amber-700"
                            />
                          </td>
                          {isEditable && (
                            <td className="py-1.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    worker_rate_cards: p.worker_rate_cards.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Sub-Grid 3: CheckList */}
            {subTab === 'CHECKLIST' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase text-neutral-500">
                      <th className="py-2 px-3 w-12">SNo</th>
                      <th className="py-2 px-3">Check Point / Stage Rule</th>
                      <th className="py-2 px-3 text-center">Mandatory</th>
                      <th className="py-2 px-3">Notes</th>
                      {isEditable && <th className="py-2 px-3 text-right">Remove</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(form.checklist_items || []).length === 0 ? (
                      <tr>
                        <td colSpan={isEditable ? 5 : 4} className="py-7 text-center text-neutral-400">
                          No data
                        </td>
                      </tr>
                    ) : (
                      (form.checklist_items || []).map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-3 font-mono text-neutral-500">{idx + 1}</td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              disabled={!isEditable}
                              placeholder="e.g. Verify casting porosity & hallmark stamp slot"
                              value={row.title || ''}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  checklist_items: p.checklist_items.map((c, i) =>
                                    i === idx ? { ...c, sno: idx + 1, title: e.target.value } : c
                                  ),
                                }))
                              }
                              className="w-full px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100"
                            />
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!isEditable}
                              checked={row.mandatory !== false}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  checklist_items: p.checklist_items.map((c, i) =>
                                    i === idx ? { ...c, mandatory: e.target.checked } : c
                                  ),
                                }))
                              }
                              className="accent-amber-700"
                            />
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              disabled={!isEditable}
                              placeholder="Notes..."
                              value={row.notes || ''}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  checklist_items: p.checklist_items.map((c, i) =>
                                    i === idx ? { ...c, notes: e.target.value } : c
                                  ),
                                }))
                              }
                              className="w-full px-2 py-1 border border-neutral-200 rounded bg-white disabled:bg-neutral-100"
                            />
                          </td>
                          {isEditable && (
                            <td className="py-1.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    checklist_items: p.checklist_items.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Sub-Grid 4: Process Locations */}
            {subTab === 'LOCATIONS' && (
              <div className="p-3.5 space-y-3">
                {!form.id ? (
                  <div className="py-6 text-center text-xs text-neutral-500">
                    Save this process first before adding floor locations.
                  </div>
                ) : (
                  <>
                    {(canCreate || canUpdate) && (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end bg-neutral-50 border border-neutral-200 rounded-xl p-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Location Name *</label>
                          <input
                            type="text"
                            placeholder={`e.g. ${form.name} Bench 2`}
                            value={newLocForm.name}
                            onChange={(e) => setNewLocForm((p) => ({ ...p, name: e.target.value }))}
                            className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Code</label>
                          <input
                            type="text"
                            placeholder="LOC-02"
                            value={newLocForm.code}
                            onChange={(e) => setNewLocForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                            className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">Location HOD</label>
                          <select
                            value={newLocForm.hod_user_id}
                            onChange={(e) => setNewLocForm((p) => ({ ...p, hod_user_id: e.target.value }))}
                            className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg bg-white text-xs"
                          >
                            <option value="">Inherit Process HOD</option>
                            {effectiveUsers.map((u) => (
                              <option key={u.id} value={u.id}>{u.full_name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <button
                            type="button"
                            disabled={savingLoc || !newLocForm.name.trim()}
                            onClick={handleSaveLocation}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold text-xs cursor-pointer disabled:opacity-45"
                          >
                            <Plus className="w-3.5 h-3.5" /> {savingLoc ? 'Adding...' : 'Add Location'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-neutral-50 text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
                            <th className="py-2 px-3">Location Name</th>
                            <th className="py-2 px-3">Code</th>
                            <th className="py-2 px-3">HOD</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {selectedProcessLocations.length === 0 ? (
                            <tr>
                              <td colSpan="5" className="py-5 text-center text-neutral-400">
                                No process floor locations configured yet.
                              </td>
                            </tr>
                          ) : (
                            selectedProcessLocations.map((loc) => (
                              <tr key={loc.id}>
                                <td className="py-2 px-3 font-medium text-neutral-900">{loc.name}</td>
                                <td className="py-2 px-3 font-mono text-neutral-600">{loc.code || '—'}</td>
                                <td className="py-2 px-3 text-neutral-700">{loc.hod_name || 'Process Default'}</td>
                                <td className="py-2 px-3">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${loc.is_active ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-neutral-100 text-neutral-500'}`}>
                                    {loc.is_active ? 'ACTIVE' : 'INACTIVE'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {(canUpdate || canCreate) && (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleLocationActive(loc)}
                                      className="px-2.5 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-[11px] font-medium cursor-pointer"
                                    >
                                      {loc.is_active ? 'Deactivate' : 'Activate'}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Import Processes CSV Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 text-xs shadow-xl border border-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Import Process Master (CSV)</h3>
                <p className="text-[11px] text-neutral-500">
                  Upsert processes for this shop cleanly using the CSV template.
                </p>
              </div>
              <button type="button" onClick={() => setImportOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={downloadImportTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Sample CSV
              </button>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleImportFileChange}
                className="text-[11px] text-neutral-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-neutral-200 file:bg-white file:text-neutral-800 cursor-pointer"
              />
            </div>

            {importPreviewRows.length > 0 && (
              <div className="border border-neutral-200 rounded-xl overflow-x-auto max-h-52">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase">
                    <tr>
                      <th className="py-1.5 px-2.5">Group</th>
                      <th className="py-1.5 px-2.5">Code</th>
                      <th className="py-1.5 px-2.5">Name</th>
                      <th className="py-1.5 px-2.5 text-right">Loss %</th>
                      <th className="py-1.5 px-2.5 text-right">Labour</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {importPreviewRows.map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-2.5">{r.process_group}</td>
                        <td className="py-1.5 px-2.5 font-mono font-semibold text-amber-800">{r.code}</td>
                        <td className="py-1.5 px-2.5">{r.name}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{r.allowed_loss_pct}%</td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{currency}{r.default_labour_rate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || importPreviewRows.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-45"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {importing ? 'Importing...' : `Import ${importPreviewRows.length} Row(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
