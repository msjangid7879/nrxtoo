import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Database,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest, getAuthToken } from '../../services/api.js';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { checkImportPermission, getEffectiveSecurityControls } from '../../config/modulePermissionsConfig.js';
import { DATA_MIGRATION_MODULES, buildErrorRowsCsvText } from '../../utils/dataMigrationSpec.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const downloadAuthenticatedBlob = async (endpoint, fallbackFilename) => {
  const token = getAuthToken();
  const url = `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const resp = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(errBody?.message || `Download failed (${resp.status})`);
  }
  const disp = resp.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;
  const blob = await resp.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
};

export const DataMigrationCenter = ({ onFeedback = null }) => {
  const { user, activeShop } = useAuth();
  const { canTab } = useModulePermissions('admin');

  const controls = useMemo(() => getEffectiveSecurityControls(user), [user]);
  const isShopAdmin = user?.role === 'ADMIN' || user?.role === 'PLATFORM_SUPER_ADMIN';
  const canExport = isShopAdmin || Boolean(controls.allow_data_export);
  const canImport = isShopAdmin || checkImportPermission({ user });

  const [modules, setModules] = useState(DATA_MIGRATION_MODULES.map((m) => ({ ...m, record_count: 0 })));
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [banner, setBanner] = useState(null);

  const [selectedKey, setSelectedKey] = useState('accounts');
  const selectedModule = useMemo(
    () => modules.find((m) => m.key === selectedKey) || modules[0],
    [modules, selectedKey]
  );

  // 3-Step Import Wizard state
  const [wizardStep, setWizardStep] = useState(1);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [validationRes, setValidationRes] = useState(null);
  const [previewFilter, setPreviewFilter] = useState('ALL');
  const [duplicateMode, setDuplicateMode] = useState('SKIP');
  const [skipErrorRows, setSkipErrorRows] = useState(false);

  const notify = (text, type = 'success') => {
    setBanner({ text, type });
    if (typeof onFeedback === 'function') {
      onFeedback(text, type);
    }
  };

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/data-migration/overview');
      if (res?.success) {
        if (Array.isArray(res.modules) && res.modules.length > 0) {
          setModules(res.modules);
        }
        setHistory(Array.isArray(res.history) ? res.history : []);
      }
    } catch (err) {
      notify(err.message || 'Failed to load Data Import & Export Center.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const resetWizardForModule = (modKey) => {
    setSelectedKey(modKey);
    setWizardStep(1);
    setUploadedFile(null);
    setValidationRes(null);
    setPreviewFilter('ALL');
    setDuplicateMode('SKIP');
    setSkipErrorRows(false);
  };

  const handleDownloadTemplate = async (format) => {
    if (!selectedModule) return;
    setBusyAction(`tpl_${format}`);
    setBanner(null);
    try {
      await downloadAuthenticatedBlob(
        `/data-migration/modules/${selectedModule.key}/template?format=${format}`,
        `nrxtoo-${selectedModule.key}-template.${format}`
      );
      notify(`Downloaded ${format.toUpperCase()} sample template for ${selectedModule.shortLabel}.`);
    } catch (err) {
      notify(err.message || 'Failed to download template.', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleExportModule = async (format) => {
    if (!selectedModule) return;
    if (!canExport) {
      notify('Data export is disabled for your user account.', 'error');
      return;
    }
    setBusyAction(`exp_${format}`);
    setBanner(null);
    try {
      await downloadAuthenticatedBlob(
        `/data-migration/modules/${selectedModule.key}/export?format=${format}`,
        `nrxtoo-${selectedModule.key}-export.${format}`
      );
      notify(`Exported ${selectedModule.shortLabel} data as ${format.toUpperCase()}.`);
    } catch (err) {
      notify(err.message || 'Export failed.', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleExportFullBackupZip = async () => {
    if (!isShopAdmin) {
      notify('Full Shop ZIP Backup is restricted to Shop Administrators.', 'error');
      return;
    }
    setBusyAction('backup_zip');
    setBanner(null);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadAuthenticatedBlob(
        '/data-migration/backup-zip',
        `nrxtoo-shop-backup-${stamp}.zip`
      );
      notify('Downloaded full multi-module shop backup ZIP.');
    } catch (err) {
      notify(err.message || 'Failed to generate shop ZIP backup.', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleRunDryValidation = async () => {
    if (!selectedModule?.supportsImport || !uploadedFile) return;
    if (!canImport) {
      notify('You do not have Allow Data Import permission.', 'error');
      return;
    }
    setBusyAction('validate');
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', uploadedFile);
      const token = getAuthToken();
      const resp = await fetch(`${API_BASE}/data-migration/modules/${selectedModule.key}/validate`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) {
        throw new Error(data?.message || 'Validation failed.');
      }
      setValidationRes(data);
      setWizardStep(2);
      setPreviewFilter(data.summary?.error_count > 0 ? 'ERROR' : 'ALL');
      notify(
        data.summary?.error_count > 0
          ? `Dry-run checked ${data.summary.total_rows} row(s): ${data.summary.error_count} error(s) found.`
          : `Dry-run verified ${data.summary?.total_rows || 0} row(s) with 0 errors.`,
        data.summary?.error_count > 0 ? 'error' : 'success'
      );
    } catch (err) {
      notify(err.message || 'Failed to validate file.', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleDownloadErrorsCsv = () => {
    if (!validationRes || !selectedModule) return;
    const csvContent =
      validationRes.error_csv_text || buildErrorRowsCsvText(selectedModule.key, validationRes.error_rows || []);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nrxtoo-${selectedModule.key}-import-errors.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleCommitImport = async () => {
    if (!selectedModule?.supportsImport || !uploadedFile || !validationRes) return;
    if (!canImport) {
      notify('Data import permission is missing.', 'error');
      return;
    }
    setBusyAction('commit');
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', uploadedFile);
      fd.append('duplicate_mode', duplicateMode);
      fd.append('skip_error_rows', skipErrorRows ? 'true' : 'false');
      const token = getAuthToken();
      const resp = await fetch(`${API_BASE}/data-migration/modules/${selectedModule.key}/commit`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) {
        throw new Error(data?.message || 'Import commit failed.');
      }
      notify(data.message || 'Import committed successfully.');
      setWizardStep(1);
      setUploadedFile(null);
      setValidationRes(null);
      setSkipErrorRows(false);
      await loadOverview();
    } catch (err) {
      notify(err.message || 'Transaction rolled back.', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const importExportModules = useMemo(() => modules.filter((m) => m.supportsImport), [modules]);
  const exportOnlyModules = useMemo(() => modules.filter((m) => !m.supportsImport), [modules]);

  const filteredPreviewRows = useMemo(() => {
    const rows = validationRes?.preview_rows || [];
    if (previewFilter === 'ALL') return rows;
    return rows.filter((r) => r.status === previewFilter);
  }, [validationRes, previewFilter]);

  const masterTags = useMemo(() => {
    if (!selectedModule?.columns) return [];
    const seen = new Set();
    const out = [];
    for (const c of selectedModule.columns) {
      if (c.masterRef) {
        const label = `${c.masterRef.moduleKey}.${c.masterRef.masterType}`;
        if (!seen.has(label)) {
          seen.add(label);
          out.push(label);
        }
      }
    }
    return out;
  }, [selectedModule]);

  const canCommitNow =
    canImport &&
    Boolean(uploadedFile) &&
    Boolean(validationRes) &&
    ((validationRes.summary?.error_count || 0) === 0 || skipErrorRows) &&
    ((validationRes.summary?.valid_new_count || 0) > 0 ||
      (duplicateMode === 'UPDATE' && (validationRes.summary?.duplicate_count || 0) > 0));

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
            <ArrowUpDown className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Data Import &amp; Export Center</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Safely onboard legacy records for <strong>{activeShop?.name || 'your shop'}</strong> using validated{' '}
              <code>.xlsx</code> / <code>.csv</code> templates matched against Shop Masters, or export live shop data anytime.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="h-9 px-3 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {isShopAdmin && (
            <button
              type="button"
              onClick={handleExportFullBackupZip}
              disabled={busyAction === 'backup_zip' || !canExport}
              className="h-9 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Download full shop backup archive containing .xlsx & .csv per module + Shop Masters"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>{busyAction === 'backup_zip' ? 'Packaging ZIP...' : 'Export All Shop Data (.zip)'}</span>
            </button>
          )}
        </div>
      </div>

      {/* RBAC Policy Notices */}
      {(!canImport || !canExport) && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Lock className="w-3.5 h-3.5 text-amber-700" />
            Account Restrictions:
          </span>
          {!canImport && <span>Bulk Data Import is disabled for your profile.</span>}
          {!canExport && <span>Data Export (CSV / Excel) is disabled for your profile.</span>}
        </div>
      )}

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {banner.type === 'error' ? (
              <XCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-[11px] underline opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Two-Column Center */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Module List */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-xs font-semibold text-neutral-800 uppercase tracking-wider">
                Import &amp; Export Modules
              </h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                {importExportModules.length} Modules
              </span>
            </div>
            <div className="space-y-1.5">
              {importExportModules.map((m) => {
                const active = selectedModule?.key === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => resetWizardForModule(m.key)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-amber-700 text-white border-amber-700 shadow-xs'
                        : 'bg-neutral-50/70 text-neutral-800 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{m.label}</div>
                      <div className={`text-[10px] truncate ${active ? 'text-amber-100' : 'text-neutral-500'}`}>
                        Template • Dry-Run Import • Export
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                        active ? 'bg-white/20 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
                      }`}
                    >
                      {m.record_count ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
              <h3 className="text-xs font-semibold text-neutral-800 uppercase tracking-wider">
                Registers &amp; Operational Exports
              </h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-medium">
                Export Only
              </span>
            </div>
            <div className="space-y-1.5">
              {exportOnlyModules.map((m) => {
                const active = selectedModule?.key === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => resetWizardForModule(m.key)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-neutral-900 text-white border-neutral-900'
                        : 'bg-neutral-50/70 text-neutral-800 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{m.label}</div>
                      <div className={`text-[10px] truncate ${active ? 'text-neutral-300' : 'text-neutral-500'}`}>
                        Excel (.xlsx) &amp; CSV Export
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                        active ? 'bg-white/20 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
                      }`}
                    >
                      {m.record_count ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Active Module Actions + 3-Step Import Wizard */}
        <div className="lg:col-span-8 space-y-5">
          {selectedModule && (
            <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-5">
              {/* Module Title + Export / Template Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-neutral-100">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-neutral-900">{selectedModule.label}</h3>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">
                      {selectedModule.record_count ?? 0} saved record(s)
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500">{selectedModule.description}</p>
                  {masterTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-semibold text-neutral-500 uppercase">Validated Masters:</span>
                      {masterTags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-mono"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Strip: Templates & Live Exports */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectedModule.supportsTemplate ? (
                  <div className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200/80 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-900">1. Download Sample Template</span>
                      <span className="text-[10px] text-amber-800">* = Required Columns</span>
                    </div>
                    <p className="text-[11px] text-neutral-600">
                      Includes active shop <strong>Master Values</strong> &amp; format notes without adding dummy rows to your DB.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadTemplate('xlsx')}
                        disabled={Boolean(busyAction)}
                        className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>{busyAction === 'tpl_xlsx' ? 'Preparing...' : 'Sample Template (.xlsx)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadTemplate('csv')}
                        disabled={Boolean(busyAction)}
                        className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{busyAction === 'tpl_csv' ? 'Preparing...' : 'Template (.csv)'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-1.5">
                    <span className="text-xs font-semibold text-neutral-800">Audit &amp; Transaction Integrity</span>
                    <p className="text-[11px] text-neutral-500">
                      {selectedModule.label} records are generated through operational vouchers &amp; job sheets and are export-only to preserve accounting &amp; stock integrity.
                    </p>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-900">Export Live Shop Data</span>
                    {!canExport && <span className="text-[10px] text-rose-600 font-medium">Disabled by Admin</span>}
                  </div>
                  <p className="text-[11px] text-neutral-600">
                    Exports active shop rows strictly scoped to your tenant &amp; role masking policies.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportModule('xlsx')}
                      disabled={!canExport || Boolean(busyAction)}
                      className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{busyAction === 'exp_xlsx' ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportModule('csv')}
                      disabled={!canExport || Boolean(busyAction)}
                      className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{busyAction === 'exp_csv' ? 'Exporting...' : 'Export CSV'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 3-Step Import Wizard */}
              {selectedModule.supportsImport && (
                <div className="border border-neutral-200 rounded-2xl overflow-hidden">
                  {/* Stepper Bar */}
                  <div className="px-4 py-3 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {[
                        { step: 1, label: 'Step 1: Upload File' },
                        { step: 2, label: 'Step 2: Dry-Run Validation' },
                        { step: 3, label: 'Step 3: Choose Duplicate Mode & Commit' },
                      ].map((s) => {
                        const active = wizardStep === s.step;
                        const completed = wizardStep > s.step;
                        return (
                          <button
                            key={s.step}
                            type="button"
                            disabled={s.step > 1 && !validationRes}
                            onClick={() => setWizardStep(s.step)}
                            className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                              active
                                ? 'bg-amber-700 text-white'
                                : completed
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-white text-neutral-600 border border-neutral-200'
                            }`}
                          >
                            {completed && <CheckCircle2 className="w-3.5 h-3.5" />}
                            <span>{s.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {uploadedFile && (
                      <button
                        type="button"
                        onClick={() => resetWizardForModule(selectedModule.key)}
                        className="text-[11px] text-neutral-500 hover:text-neutral-800 underline cursor-pointer"
                      >
                        Reset Upload
                      </button>
                    )}
                  </div>

                  {/* Step 1 Content */}
                  {wizardStep === 1 && (
                    <div className="p-5 space-y-4">
                      <div className="border-2 border-dashed border-neutral-300 rounded-xl p-6 text-center bg-neutral-50/50 space-y-3">
                        <Upload className="w-8 h-8 text-amber-700 mx-auto" />
                        <div>
                          <p className="text-xs font-semibold text-neutral-800">
                            Upload filled <code>.xlsx</code> or <code>.csv</code> spreadsheet for {selectedModule.shortLabel}
                          </p>
                          <p className="text-[11px] text-neutral-500 mt-0.5">
                            Step 2 runs a read-only dry-run validation first — nothing touches the database until Step 3.
                          </p>
                        </div>

                        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-neutral-300 hover:bg-neutral-50 text-xs font-medium text-neutral-800 cursor-pointer shadow-2xs">
                          <FileSpreadsheet className="w-4 h-4 text-amber-700" />
                          <span>{uploadedFile ? uploadedFile.name : 'Choose .xlsx or .csv file'}</span>
                          <input
                            type="file"
                            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                            onChange={(e) => {
                              const f = e.target.files?.[0] || null;
                              setUploadedFile(f);
                              setValidationRes(null);
                            }}
                            className="hidden"
                          />
                        </label>

                        {uploadedFile && (
                          <div className="text-[11px] text-neutral-500 font-mono">
                            Selected: {uploadedFile.name} ({Math.max(1, Math.round(uploadedFile.size / 1024))} KB)
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="text-[11px] text-neutral-500">
                          Required columns ({selectedModule.columns.filter((c) => c.required).length}):{' '}
                          <span className="font-medium text-neutral-700">
                            {selectedModule.columns
                              .filter((c) => c.required)
                              .map((c) => `${c.header}*`)
                              .join(', ')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleRunDryValidation}
                          disabled={!uploadedFile || !canImport || busyAction === 'validate'}
                          className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{busyAction === 'validate' ? 'Validating...' : 'Validate Before Saving'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step 2 & 3 Content */}
                  {wizardStep >= 2 && validationRes && (
                    <div className="p-5 space-y-4">
                      {/* Summary Counts */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                          <div className="text-[11px] text-neutral-500">Rows Scanned</div>
                          <div className="text-lg font-semibold font-mono text-neutral-900">
                            {validationRes.summary?.total_rows || 0}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                          <div className="text-[11px] text-emerald-700">Valid New Rows</div>
                          <div className="text-lg font-semibold font-mono text-emerald-900">
                            {validationRes.summary?.valid_new_count || 0}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                          <div className="text-[11px] text-amber-800">Existing Duplicates</div>
                          <div className="text-lg font-semibold font-mono text-amber-900">
                            {validationRes.summary?.duplicate_count || 0}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                          <div className="text-[11px] text-rose-700">Validation Errors</div>
                          <div className="text-lg font-semibold font-mono text-rose-900">
                            {validationRes.summary?.error_count || 0}
                          </div>
                        </div>
                      </div>

                      {/* Missing Headers or Row Errors Toolbar */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          {[
                            { id: 'ALL', label: `All (${validationRes.preview_rows?.length || 0})` },
                            { id: 'NEW', label: `Valid (${validationRes.summary?.valid_new_count || 0})` },
                            { id: 'DUPLICATE', label: `Duplicates (${validationRes.summary?.duplicate_count || 0})` },
                            { id: 'ERROR', label: `Errors (${validationRes.summary?.error_count || 0})` },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setPreviewFilter(f.id)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                previewFilter === f.id
                                  ? 'bg-neutral-900 text-white border-neutral-900'
                                  : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>

                        {(validationRes.summary?.error_count || 0) > 0 && (
                          <button
                            type="button"
                            onClick={handleDownloadErrorsCsv}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download Error Rows CSV</span>
                          </button>
                        )}
                      </div>

                      {/* Validation Preview Table */}
                      <div className="overflow-x-auto border border-neutral-200 rounded-xl max-h-72">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500 font-semibold">
                            <tr>
                              <th className="py-2 px-3 w-16">Row</th>
                              <th className="py-2 px-3">Primary Key</th>
                              <th className="py-2 px-3 w-28">Status</th>
                              <th className="py-2 px-3">Summary</th>
                              <th className="py-2 px-3">Validation Details</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {filteredPreviewRows.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="py-6 text-center text-neutral-500">
                                  No record matching current filter.
                                </td>
                              </tr>
                            ) : (
                              filteredPreviewRows.map((row) => (
                                <tr key={`${row.rowNumber}-${row.keyValue}`} className="hover:bg-neutral-50/70">
                                  <td className="py-2 px-3 font-mono text-neutral-500">{row.rowNumber}</td>
                                  <td className="py-2 px-3 font-mono font-medium text-neutral-900">{row.keyValue}</td>
                                  <td className="py-2 px-3">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                        row.status === 'NEW'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : row.status === 'DUPLICATE'
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                      }`}
                                    >
                                      {row.status}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-neutral-600 max-w-xs truncate">
                                    {Object.entries(row.record || {})
                                      .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                                      .slice(0, 4)
                                      .map(([k, v]) => `${k}:${v}`)
                                      .join(' • ') || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-neutral-700">
                                    {(row.errorMessages || []).length > 0 ? (
                                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-700">
                                        {row.errorMessages.map((msg, idx) => (
                                          <li key={idx}>{msg}</li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <span className="text-emerald-700 text-[11px]">Ready to insert</span>
                                    )}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Step 2 -> Step 3 Explicit Commit Controls */}
                      <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <span className="text-xs font-semibold text-neutral-900 block">
                              Duplicate Handling Strategy (Step 3)
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {[
                                {
                                  id: 'SKIP',
                                  title: 'Skip Duplicates',
                                  desc: `Insert ${validationRes.summary?.valid_new_count || 0} new, keep existing unchanged`,
                                },
                                {
                                  id: 'UPDATE',
                                  title: 'Update Existing',
                                  desc: `Insert ${validationRes.summary?.valid_new_count || 0} new & update ${validationRes.summary?.duplicate_count || 0} existing`,
                                },
                              ].map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setDuplicateMode(opt.id);
                                    setWizardStep(3);
                                  }}
                                  className={`px-3 py-2 rounded-xl border text-left text-xs cursor-pointer ${
                                    duplicateMode === opt.id
                                      ? 'bg-amber-700 text-white border-amber-700'
                                      : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                                  }`}
                                >
                                  <div className="font-semibold">{opt.title}</div>
                                  <div className={`text-[10px] ${duplicateMode === opt.id ? 'text-amber-100' : 'text-neutral-500'}`}>
                                    {opt.desc}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-2">
                            {(validationRes.summary?.error_count || 0) > 0 && (
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-900 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={skipErrorRows}
                                  onChange={(e) => setSkipErrorRows(e.target.checked)}
                                  className="accent-amber-700"
                                />
                                <span>Exclude {validationRes.summary.error_count} error row(s) and commit remaining valid rows</span>
                              </label>
                            )}

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setWizardStep(1)}
                                className="px-3 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                              >
                                Re-Upload Fixed File
                              </button>
                              <button
                                type="button"
                                onClick={handleCommitImport}
                                disabled={!canCommitNow || busyAction === 'commit'}
                                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Database className="w-3.5 h-3.5" />
                                <span>{busyAction === 'commit' ? 'Committing Transaction...' : 'Commit Import'}</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {(validationRes.summary?.error_count || 0) > 0 && !skipErrorRows && (
                          <div className="flex items-center gap-2 text-[11px] text-rose-700 pt-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Download Error Rows CSV to fix {validationRes.summary.error_count} invalid row(s) and re-upload, or check &quot;Exclude error rows&quot; above.
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Import History Ledger */}
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-neutral-500" />
                <h3 className="text-sm font-semibold text-neutral-900">Import History</h3>
              </div>
              <span className="text-[11px] text-neutral-500 font-mono">{history.length} run(s)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500 font-semibold">
                    <th className="py-2.5 px-4">Date / Time</th>
                    <th className="py-2.5 px-4">Module</th>
                    <th className="py-2.5 px-4">File Name</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Inserted</th>
                    <th className="py-2.5 px-4 text-right">Updated</th>
                    <th className="py-2.5 px-4 text-right">Skipped</th>
                    <th className="py-2.5 px-4 text-right">Failed</th>
                    <th className="py-2.5 px-4">Imported By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-neutral-500">
                        No record
                      </td>
                    </tr>
                  ) : (
                    history.map((job) => (
                      <tr key={job.id} className="hover:bg-neutral-50/70">
                        <td className="py-2.5 px-4 whitespace-nowrap text-neutral-600 font-mono text-[11px]">
                          {job.created_at ? new Date(job.created_at).toLocaleString() : '—'}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-neutral-900">{job.module_key}</td>
                        <td className="py-2.5 px-4 text-neutral-600 truncate max-w-[180px]" title={job.file_name}>
                          {job.file_name}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10px] font-mono">
                            {job.duplicate_mode}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-emerald-700 font-medium">
                          +{job.inserted_count ?? 0}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-amber-800">
                          ~{job.updated_count ?? 0}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-neutral-500">
                          {job.skipped_count ?? 0}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-rose-700">
                          {job.failed_count ?? 0}
                        </td>
                        <td className="py-2.5 px-4">
                          <AuditBadge variant="table" record={job} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
