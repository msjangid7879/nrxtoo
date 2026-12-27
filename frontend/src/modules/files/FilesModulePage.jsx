import React, { useEffect, useState } from 'react';
import {
  FolderOpen,
  Upload,
  Search,
  Copy,
  Check,
  Trash2,
  Eye,
  X,
  HardDrive,
  Cloud,
  PlugZap,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Download,
  FileText,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';
import { ModuleShell } from '../../components/ModuleShell.jsx';
import { MODULE_NAV_CONFIG } from '../../config/moduleNavConfig.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import {
  deleteShopFile,
  getFilesConfig,
  getFilesExportManifest,
  listShopFiles,
  testGcsConnection,
  updateFilesConfig,
  uploadShopFiles,
} from '../../utils/filesService.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';

const formatBytes = (bytes = 0) => {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

export const FilesModulePage = () => {
  const { canTab } = useModulePermissions('files');
  const [activeTab, setActiveTab] = useState('dashboard');
  const activeFilePermTab = activeTab === 'dashboard' ? 'all' : activeTab;
  const canUploadCurrent = canTab(activeFilePermTab, 'create') || canTab('all', 'create');
  const canDeleteCurrent = canTab(activeFilePermTab, 'delete') || canTab('all', 'delete');
  const isAdmin = canTab('settings', 'update');
  const [files, setFiles] = useState([]);
  const [stats, setStats] = useState({
    total_count: 0,
    total_bytes: 0,
    branding_count: 0,
    inventory_sku_count: 0,
    production_count: 0,
  });
  const [quota, setQuota] = useState({
    used_bytes: 0,
    quota_gb: 5,
    quota_bytes: 5 * 1024 * 1024 * 1024,
    percent_used: 0,
    plan_label: '5 GB Plan',
  });
  const [config, setConfig] = useState(null);
  const [configForm, setConfigForm] = useState({
    driver_mode: 'LOCAL_DEV',
    public_base_url: '',
    s3_endpoint: '',
    s3_bucket: '',
    s3_region: 'auto',
    s3_public_base_url: '',
    gcs_bucket: '',
    gcs_project_id: '',
    gcs_credentials_json: '',
    clear_gcs_credentials: false,
  });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingGcs, setTestingGcs] = useState(false);
  const [gcsProbe, setGcsProbe] = useState(null);
  const [extFilter, setExtFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadModule, setUploadModule] = useState('general');
  const [uploadEntityRef, setUploadEntityRef] = useState('general');
  const [copiedId, setCopiedId] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [manifestData, setManifestData] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [filesRes, cfgRes] = await Promise.all([
        listShopFiles({ ext: extFilter, q: searchQuery }),
        getFilesConfig(),
      ]);
      if (filesRes.success) {
        setFiles(filesRes.files || []);
        setStats(filesRes.stats || {});
        if (filesRes.quota) setQuota(filesRes.quota);
      }
      if (cfgRes.success && cfgRes.config) {
        setConfig(cfgRes.config);
        if (cfgRes.config.quota) setQuota(cfgRes.config.quota);
        setConfigForm({
          driver_mode: cfgRes.config.driver_mode || 'LOCAL_DEV',
          public_base_url: cfgRes.config.public_base_url || '',
          s3_endpoint: cfgRes.config.s3_endpoint || '',
          s3_bucket: cfgRes.config.s3_bucket || '',
          s3_region: cfgRes.config.s3_region || 'auto',
          s3_public_base_url: cfgRes.config.s3_public_base_url || '',
          gcs_bucket: cfgRes.config.gcs_bucket || '',
          gcs_project_id: cfgRes.config.gcs_project_id || '',
          gcs_credentials_json: '',
          clear_gcs_credentials: false,
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load files.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [extFilter]);

  useEffect(() => {
    if (activeTab === 'branding') setUploadModule('branding');
    else if (activeTab === 'skus_inventory') setUploadModule('inventory');
    else if (activeTab === 'production') setUploadModule('production');
  }, [activeTab]);

  const filteredFiles = files.filter((f) => {
    if (activeTab === 'branding' && f.module !== 'branding') return false;
    if (activeTab === 'skus_inventory' && f.module !== 'sku' && f.module !== 'skus' && f.module !== 'inventory') return false;
    if (activeTab === 'production' && f.module !== 'production') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        String(f.original_name || '').toLowerCase().includes(q) ||
        String(f.entity_ref || '').toLowerCase().includes(q) ||
        String(f.relative_path || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleUpload = async (e) => {
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;
    setUploading(true);
    setFeedback(null);
    try {
      const res = await uploadShopFiles({
        files: selected,
        module: uploadModule,
        entityRef: uploadEntityRef || 'misc',
      });
      setFeedback({
        type: 'success',
        text: `Uploaded ${res.files?.length || 1} file(s) to ${uploadModule}/${uploadEntityRef || 'misc'}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Upload failed.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCopyUrl = async (file) => {
    const fullUrl = file.public_url.startsWith('http')
      ? file.public_url
      : `${window.location.origin}${file.public_url}`;
    await navigator.clipboard.writeText(fullUrl).catch(() => {});
    setCopiedId(file.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDelete = async (file) => {
    if (!window.confirm(`Delete "${file.original_name}" from storage?`)) return;
    try {
      await deleteShopFile(file.id);
      setFeedback({ type: 'success', text: `Deleted ${file.original_name}.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to delete file.' });
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback(null);
    setGcsProbe(null);
    try {
      const res = await updateFilesConfig(configForm);
      if (res.probe) setGcsProbe(res.probe);
      setFeedback({ type: 'success', text: res.message || 'Storage configuration updated.' });
      await loadData();
    } catch (err) {
      if (err?.data?.probe) setGcsProbe(err.data.probe);
      setFeedback({ type: 'error', text: err.message || 'Failed to update storage config.' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestGcsConnection = async () => {
    setTestingGcs(true);
    setFeedback(null);
    setGcsProbe(null);
    try {
      const res = await testGcsConnection({
        gcs_bucket: configForm.gcs_bucket,
        gcs_project_id: configForm.gcs_project_id,
        gcs_credentials_json: configForm.gcs_credentials_json,
      });
      setGcsProbe(res.probe || { ok: true, message: res.message });
      setFeedback({ type: 'success', text: res.message || 'GCS connection verified.' });
    } catch (err) {
      setGcsProbe(err?.data?.probe || { ok: false, error: err.message });
      setFeedback({ type: 'error', text: err.message || 'GCS connection check failed.' });
    } finally {
      setTestingGcs(false);
    }
  };

  const handleDownloadManifest = async () => {
    try {
      const manifest = await getFilesExportManifest();
      setManifestData(manifest);
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nrxtoo-files-manifest-${manifest.shop_id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to export manifest.' });
    }
  };

  const driverTarget =
    config?.driver_mode === 'GCS'
      ? config?.gcs_bucket || 'Bucket not set'
      : config?.driver_mode === 'OBJECT_STORAGE'
        ? `${config?.s3_endpoint || ''}/${config?.s3_bucket || ''}`
        : config?.media_root_dir || '/uploads';

  return (
    <ModuleShell
      moduleName="Files & Media"
      navItems={MODULE_NAV_CONFIG.files}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Storage Driver</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-base font-semibold text-neutral-900">{config?.driver_mode || 'LOCAL_DEV'}</span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                      config?.writability?.writable ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {config?.writability?.writable ? 'Writable' : 'Check Needed'}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 mt-1 truncate" title={driverTarget}>
                  {driverTarget}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Storage Quota ({quota.plan_label})</span>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-lg font-semibold text-neutral-900">{formatBytes(quota.used_bytes)}</span>
                  <span className="text-[11px] text-neutral-500">/ {quota.quota_gb} GB ({quota.percent_used}%)</span>
                </div>
                <div className="w-full h-1.5 bg-neutral-100 rounded-full overflow-hidden mt-2">
                  <div
                    className={`h-full rounded-full ${quota.percent_used >= 90 ? 'bg-rose-600' : 'bg-amber-700'}`}
                    style={{ width: `${Math.min(100, Math.max(quota.used_bytes > 0 ? 2 : 0, quota.percent_used))}%` }}
                  />
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">Branding & SKU Assets</span>
                <span className="text-2xl font-semibold text-neutral-900 mt-1 block">
                  {(stats.branding_count || 0) + (stats.inventory_sku_count || 0)}
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  {stats.branding_count || 0} branding • {stats.inventory_sku_count || 0} SKU/inventory
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200">
                <span className="text-[11px] font-medium text-neutral-500 block">QC & Production</span>
                <span className="text-2xl font-semibold text-neutral-900 mt-1 block">{stats.production_count || 0}</span>
                <p className="text-[11px] text-neutral-400 mt-1">Isolated to active shop</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Quick Upload & Persistent Media Vault</h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Assets are scoped under <code className="text-neutral-700">shop_&lt;shopId&gt;/&lt;module&gt;/&lt;entityRef&gt;/</code> so container redeploys never lose files.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                >
                  Browse All Files
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                >
                  Storage Settings
                </button>
                {canUploadCurrent && (
                  <label className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Upload Asset'}</span>
                    <input type="file" multiple accept="image/*,.pdf" onChange={handleUpload} disabled={uploading} className="hidden" />
                  </label>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Recent Uploads</h3>
                <button type="button" onClick={() => setActiveTab('all')} className="text-xs text-amber-700 hover:underline cursor-pointer">
                  View all
                </button>
              </div>
              {files.length === 0 ? (
                <p className="text-xs text-neutral-400 py-8 text-center">No uploaded files yet.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {files.slice(0, 6).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPreviewFile(f)}
                      className="text-left border border-neutral-200 rounded-xl overflow-hidden hover:border-amber-700 bg-neutral-50 cursor-pointer"
                    >
                      <div className="h-24 bg-white p-2 flex items-center justify-center">
                        {f.file_ext === 'pdf' ? (
                          <FileText className="w-8 h-8 text-rose-500" />
                        ) : (
                          <img src={resolveImageUrl(f.public_url)} alt={f.original_name} className="max-h-full max-w-full object-contain" />
                        )}
                      </div>
                      <div className="p-2 border-t border-neutral-100">
                        <p className="text-[11px] font-medium text-neutral-800 truncate">{f.original_name}</p>
                        <p className="text-[10px] text-neutral-400 truncate">{f.module}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {(activeTab === 'all' || activeTab === 'branding' || activeTab === 'skus_inventory' || activeTab === 'production') && (
          <>
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">
                    {activeTab === 'all'
                      ? 'All Shop Files'
                      : activeTab === 'branding'
                      ? 'Branding & Banners'
                      : activeTab === 'skus_inventory'
                      ? 'SKU & Inventory Media'
                      : 'QC & Production Media'}
                  </h2>
                  <p className="text-[11px] text-neutral-500">
                    Driver: <span className="font-medium text-neutral-700">{config?.driver_mode || 'LOCAL_DEV'}</span> • {driverTarget}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-40">
                    <MasterSelect
                      moduleKey="files"
                      masterType="file_folder"
                      value={uploadModule}
                      onChange={(val) => setUploadModule(val)}
                      placeholder="Folder..."
                    />
                  </div>
                  <input
                    type="text"
                    value={uploadEntityRef}
                    onChange={(e) => setUploadEntityRef(e.target.value)}
                    placeholder="Entity ref (e.g. SKU / logo)"
                    className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-700 w-40"
                  />
                  {canUploadCurrent && (
                    <label className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Uploading...' : 'Upload Files'}</span>
                      <input type="file" multiple accept="image/*,.pdf" onChange={handleUpload} disabled={uploading} className="hidden" />
                    </label>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-100">
                <div className="relative w-full sm:w-72">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search filename, entity ref, path..."
                    className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                  />
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
                </div>

                <div className="flex items-center gap-2">
                  {['all', 'jpg', 'png', 'webp', 'pdf'].map((ext) => (
                    <button
                      key={ext}
                      type="button"
                      onClick={() => setExtFilter(ext)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium uppercase cursor-pointer ${
                        extFilter === ext
                          ? 'bg-amber-700 text-white'
                          : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                      }`}
                    >
                      {ext === 'all' ? 'All Types' : ext}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={loadData}
                    className="p-2 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                    title="Refresh"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200 p-4">
              {loading ? (
                <div className="py-12 text-center text-xs text-neutral-400">Loading files...</div>
              ) : filteredFiles.length === 0 ? (
                <div className="py-12 text-center text-neutral-400">
                  <FolderOpen className="w-8 h-8 mx-auto mb-2 text-neutral-300" />
                  <p className="text-xs">No matching files found.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {filteredFiles.map((f) => (
                    <div key={f.id} className="border border-neutral-200 rounded-2xl overflow-hidden bg-neutral-50 flex flex-col">
                      <div
                        onClick={() => setPreviewFile(f)}
                        className="h-36 bg-white p-3 flex items-center justify-center cursor-pointer relative group"
                      >
                        {f.file_ext === 'pdf' ? (
                          <FileText className="w-10 h-10 text-rose-500" />
                        ) : (
                          <img src={resolveImageUrl(f.public_url)} alt={f.original_name} className="max-h-full max-w-full object-contain" />
                        )}
                        <span className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-black/25 flex items-center justify-center text-white text-xs font-medium gap-1 transition-opacity">
                          <Eye className="w-4 h-4" /> Preview
                        </span>
                      </div>
                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="text-xs font-medium text-neutral-900 truncate" title={f.original_name}>
                              {f.original_name}
                            </p>
                            <span
                              title={f.bucket_name ? `${f.storage_driver} (${f.bucket_name})` : f.storage_driver}
                              className={`shrink-0 text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase ${
                                f.storage_driver === 'GCS'
                                  ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                  : 'bg-white text-neutral-600 border border-neutral-200'
                              }`}
                            >
                              {f.storage_driver || 'VOLUME'}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-500 truncate">
                            {f.module}/{f.entity_ref} • {formatBytes(f.size_bytes)}
                          </p>
                          <AuditBadge variant="table" record={f} className="mt-1" />
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-neutral-200/70">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(f)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                          >
                            {copiedId === f.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedId === f.id ? 'Copied' : 'Copy URL'}</span>
                          </button>
                          {canDeleteCurrent && (
                            <button
                              type="button"
                              onClick={() => handleDelete(f)}
                              className="p-1 text-neutral-400 hover:text-rose-700 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form onSubmit={handleSaveConfig} className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-amber-700" />
                  <h2 className="text-sm font-semibold text-neutral-900">Storage Driver Configuration</h2>
                </div>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 font-medium">
                  Active: {config?.driver_mode || 'LOCAL_DEV'}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Driver Mode</label>
                <select
                  value={configForm.driver_mode}
                  disabled={!isAdmin}
                  onChange={(e) => setConfigForm((p) => ({ ...p, driver_mode: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl text-xs bg-neutral-50"
                >
                  <option value="VOLUME">VOLUME (Coolify / Docker Persistent Mount)</option>
                  <option value="GCS">GCS (Cloud Bucket Storage)</option>
                  <option value="OBJECT_STORAGE">OBJECT_STORAGE (S3 / Cloudflare R2)</option>
                  <option value="LOCAL_DEV">LOCAL_DEV (Local ./uploads folder)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Public Media Base URL (optional)</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={configForm.public_base_url}
                  onChange={(e) => setConfigForm((p) => ({ ...p, public_base_url: e.target.value }))}
                  placeholder="https://nrxtoo.com (leave blank for relative /uploads/...)"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl text-xs font-mono bg-neutral-50"
                />
              </div>

              {configForm.driver_mode === 'GCS' && (
                <div className="space-y-3 p-3.5 rounded-xl bg-sky-50/50 border border-sky-200/80">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-900">
                      <Cloud className="w-3.5 h-3.5 text-sky-700" />
                      Google Cloud Storage (GCS)
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white border border-sky-200 text-sky-800">
                      {config?.gcs_shop_credentials_saved
                        ? 'Shop SA Saved (Encrypted)'
                        : config?.gcs_platform_credentials_saved
                          ? 'Using Platform SA'
                          : config?.gcs_credentials_configured
                            ? `Env: ${config?.gcs_credential_source || 'Configured'}`
                            : 'No Credentials'}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600">
                    Stores new assets under <code className="font-mono">shops/shop_&lt;id&gt;/...</code> while keeping existing <code className="font-mono">VOLUME</code> files accessible.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Bucket Name</label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={configForm.gcs_bucket}
                        onChange={(e) => setConfigForm((p) => ({ ...p, gcs_bucket: e.target.value }))}
                        placeholder="nrxtoo-media"
                        className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg text-xs font-mono bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">GCP Project ID (optional)</label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={configForm.gcs_project_id}
                        onChange={(e) => setConfigForm((p) => ({ ...p, gcs_project_id: e.target.value }))}
                        placeholder="nrxtoo-prod"
                        className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg text-xs font-mono bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-medium text-neutral-600">
                        Service Account JSON (Encrypted Write-Only Override)
                      </label>
                      {config?.gcs_service_account_email && (
                        <span className="text-[10px] font-mono text-neutral-500 truncate max-w-[200px]">
                          {config.gcs_service_account_email}
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      disabled={!isAdmin}
                      value={configForm.gcs_credentials_json}
                      onChange={(e) =>
                        setConfigForm((p) => ({ ...p, gcs_credentials_json: e.target.value, clear_gcs_credentials: false }))
                      }
                      placeholder='Paste GCS Service Account JSON ({"type":"service_account",...}) to encrypt; leave blank to keep active key'
                      className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg text-[11px] font-mono bg-white"
                    />
                    {config?.gcs_shop_credentials_saved && isAdmin && (
                      <label className="inline-flex items-center gap-1.5 mt-1 text-[11px] text-rose-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={configForm.clear_gcs_credentials}
                          onChange={(e) =>
                            setConfigForm((p) => ({
                              ...p,
                              clear_gcs_credentials: e.target.checked,
                              gcs_credentials_json: '',
                            }))
                          }
                        />
                        <span>Clear saved shop credentials on save</span>
                      </label>
                    )}
                  </div>
                  {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleTestGcsConnection}
                        disabled={testingGcs}
                        className="px-3 py-1.5 rounded-lg border border-sky-300 bg-white hover:bg-sky-50 text-sky-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <PlugZap className="w-3.5 h-3.5" />
                        <span>{testingGcs ? 'Testing GCS...' : 'Test GCS Connection'}</span>
                      </button>
                      <span className="text-[11px] text-neutral-500">
                        Verifies bucket access + temporary write/delete probe for this shop.
                      </span>
                    </div>
                  )}
                  {gcsProbe && (
                    <div
                      className={`p-3 rounded-lg border text-[11px] space-y-1 ${
                        gcsProbe.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        {gcsProbe.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />
                        )}
                        <span>{gcsProbe.ok ? 'GCS Connection Verified' : 'GCS Connection Failed'}</span>
                      </div>
                      {gcsProbe.checks && (
                        <div className="flex flex-wrap gap-2.5 font-mono text-[10px]">
                          <span>Creds: {gcsProbe.checks.credentials ? 'OK' : 'FAIL'}</span>
                          <span>Bucket: {gcsProbe.checks.bucket_access ? 'OK' : 'FAIL'}</span>
                          <span>Write: {gcsProbe.checks.write_probe ? 'OK' : 'FAIL'}</span>
                          <span>Cleanup: {gcsProbe.checks.delete_probe ? 'OK' : 'FAIL'}</span>
                        </div>
                      )}
                      {gcsProbe.service_account_email && (
                        <div className="text-[10px] font-mono">SA: {gcsProbe.service_account_email}</div>
                      )}
                      {gcsProbe.error && <div className="text-rose-800">{gcsProbe.error}</div>}
                    </div>
                  )}
                </div>
              )}

              {configForm.driver_mode === 'OBJECT_STORAGE' && (
                <div className="space-y-3 p-3.5 rounded-xl bg-neutral-50 border border-neutral-200">
                  <p className="text-[11px] text-neutral-600">
                    Set <code className="font-mono">S3_ACCESS_KEY_ID</code> and <code className="font-mono">S3_SECRET_ACCESS_KEY</code> in Coolify environment variables.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">S3/R2 Endpoint</label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={configForm.s3_endpoint}
                        onChange={(e) => setConfigForm((p) => ({ ...p, s3_endpoint: e.target.value }))}
                        placeholder="https://<account>.r2.cloudflarestorage.com"
                        className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg text-xs font-mono bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Bucket Name</label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={configForm.s3_bucket}
                        onChange={(e) => setConfigForm((p) => ({ ...p, s3_bucket: e.target.value }))}
                        placeholder="nrxtoo-media"
                        className="w-full px-3 py-1.5 border border-neutral-200 rounded-lg text-xs font-mono bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-neutral-800">Plan Storage Usage ({quota.plan_label})</span>
                  <span className="font-mono text-neutral-600">
                    {formatBytes(quota.used_bytes)} / {quota.quota_gb} GB ({quota.percent_used}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-neutral-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${quota.percent_used >= 90 ? 'bg-rose-600' : 'bg-amber-700'}`}
                    style={{ width: `${Math.min(100, Math.max(quota.used_bytes > 0 ? 2 : 0, quota.percent_used))}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-medium text-neutral-800">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Container Volume Path:</span>
                </div>
                <p className="font-mono text-[11px] text-neutral-600 break-all">{config?.media_root_dir}</p>
              </div>

              {isAdmin && (
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {savingConfig ? 'Validating & Saving...' : 'Validate Writability & Save Config'}
                </button>
              )}
            </form>

            <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-amber-700" />
                <h2 className="text-sm font-semibold text-neutral-900">Local PC Test Sync & Export Manifest</h2>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Download a shop-scoped JSON manifest of all uploaded files so your local PC dev environment can mirror live assets into <code className="font-mono">backend/uploads/</code> without breaking storefront URLs.
              </p>
              <button
                type="button"
                onClick={handleDownloadManifest}
                className="px-4 py-2 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-800 inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Shop Export Manifest (.json)</span>
              </button>
              {manifestData && (
                <div className="p-3 rounded-xl bg-neutral-900 text-neutral-100 text-[11px] font-mono overflow-x-auto">
                  <div># Synced {manifestData.total_files} files for shop {manifestData.shop_id}</div>
                  <div># Each entry includes relative_path &amp; public_url</div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {previewFile && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewFile(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-neutral-900 truncate">{previewFile.original_name}</h3>
                <p className="text-[11px] text-neutral-500 truncate">{previewFile.relative_path}</p>
              </div>
              <button type="button" onClick={() => setPreviewFile(null)} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-neutral-50 flex items-center justify-center max-h-[65vh] overflow-auto">
              {previewFile.file_ext === 'pdf' ? (
                <a
                  href={previewFile.public_url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-xl bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-2"
                >
                  <FileText className="w-4 h-4" /> Open PDF Document
                </a>
              ) : (
                <img
                  src={resolveImageUrl(previewFile.public_url)}
                  alt={previewFile.original_name}
                  className="max-h-[55vh] max-w-full object-contain rounded-lg"
                />
              )}
            </div>
            <div className="px-5 py-3 border-t border-neutral-200 bg-white space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-neutral-500">
                  {formatBytes(previewFile.size_bytes)} • {previewFile.storage_driver}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyUrl(previewFile)}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId === previewFile.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === previewFile.id ? 'Copied URL' : 'Copy Public URL'}</span>
                </button>
              </div>
              <AuditBadge variant="footer" record={previewFile} />
            </div>
          </div>
        </div>
      )}
    </ModuleShell>
  );
};
