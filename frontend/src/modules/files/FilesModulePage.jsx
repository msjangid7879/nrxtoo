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
  FolderCheck,
  Sparkles,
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
  provisionShopFolders,
  syncSkuMedia,
  testGoogleDriveConnection,
  updateFilesConfig,
  uploadShopFiles,
} from '../../utils/filesService.js';
import { STANDARD_MEDIA_SUBFOLDERS } from '../../utils/skuMediaMatchUtils.js';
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
    driver_mode: 'GCS',
    gdrive_folder_id: '',
  });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingDrive, setTestingDrive] = useState(false);
  const [driveProbe, setDriveProbe] = useState(null);
  const [copiedPlatformEmail, setCopiedPlatformEmail] = useState(false);
  const [provisioningFolders, setProvisioningFolders] = useState(false);
  const [folderStatuses, setFolderStatuses] = useState([]);
  const [syncingSkus, setSyncingSkus] = useState(false);
  const [skuSyncResult, setSkuSyncResult] = useState(null);
  const [extFilter, setExtFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadModule, setUploadModule] = useState('general');
  const [uploadEntityRef, setUploadEntityRef] = useState('general');
  const [uploadFolderPreset, setUploadFolderPreset] = useState('');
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
        setFolderStatuses(Array.isArray(cfgRes.config.provisioned_folders) ? cfgRes.config.provisioned_folders : []);
        setConfigForm({
          driver_mode: cfgRes.config.driver_mode === 'GOOGLE_DRIVE' ? 'GOOGLE_DRIVE' : 'GCS',
          gdrive_folder_id: cfgRes.config.gdrive_folder_id || '',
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

  useEffect(() => {
    if (activeTab !== 'settings' && configForm.driver_mode !== 'GOOGLE_DRIVE') return;
    getFilesConfig()
      .then((cfgRes) => {
        if (cfgRes?.success && cfgRes.config) {
          setConfig(cfgRes.config);
          if (cfgRes.config.quota) setQuota(cfgRes.config.quota);
          if (Array.isArray(cfgRes.config.provisioned_folders)) {
            setFolderStatuses(cfgRes.config.provisioned_folders);
          }
        }
      })
      .catch(() => {});
  }, [activeTab, configForm.driver_mode]);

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

  const handleSaveCloudStorage = async () => {
    setSavingConfig(true);
    setFeedback(null);
    setDriveProbe(null);
    try {
      const res = await updateFilesConfig({ driver_mode: 'GCS' });
      if (Array.isArray(res.folders)) setFolderStatuses(res.folders);
      setConfigForm((p) => ({ ...p, driver_mode: 'GCS' }));
      setFeedback({ type: 'success', text: res.message || 'Active storage set to NRXTOO Cloud Storage (Default).' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to activate NRXTOO Cloud Storage.' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleConnectGoogleDrive = async () => {
    setTestingDrive(true);
    setFeedback(null);
    setDriveProbe(null);
    try {
      const res = await testGoogleDriveConnection({
        gdrive_folder_id: configForm.gdrive_folder_id,
      });
      setDriveProbe(res.probe || { ok: true, message: res.message });
      if (res.config) setConfig(res.config);
      if (Array.isArray(res.folders)) setFolderStatuses(res.folders);
      setConfigForm((p) => ({ ...p, driver_mode: 'GOOGLE_DRIVE' }));
      setFeedback({ type: 'success', text: res.message || 'Google Drive connected and 10 subfolders are Ready.' });
      await loadData();
    } catch (err) {
      setDriveProbe(err?.data?.probe || { ok: false, error: err.message });
      setFeedback({ type: 'error', text: err.message || 'Google Drive connection failed.' });
    } finally {
      setTestingDrive(false);
    }
  };

  const handleCopyPlatformEmail = async () => {
    const email = config?.gdrive_platform_email || config?.gdrive_account_email || '';
    if (!email) return;
    await navigator.clipboard.writeText(email).catch(() => {});
    setCopiedPlatformEmail(true);
    setTimeout(() => setCopiedPlatformEmail(false), 1800);
  };

  const handleProvisionFolders = async () => {
    setProvisioningFolders(true);
    setFeedback(null);
    try {
      const res = await provisionShopFolders({
        driver_mode: configForm.driver_mode === 'GOOGLE_DRIVE' ? 'GOOGLE_DRIVE' : 'GCS',
        ...(configForm.driver_mode === 'GOOGLE_DRIVE' ? { gdrive_folder_id: configForm.gdrive_folder_id } : {}),
      });
      setFolderStatuses(res.folders || []);
      setFeedback({ type: 'success', text: res.message || 'Shop subfolders initialized.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to initialize subfolders.' });
    } finally {
      setProvisioningFolders(false);
    }
  };

  const handleSyncSkus = async () => {
    setSyncingSkus(true);
    setFeedback(null);
    try {
      const res = await syncSkuMedia({});
      setSkuSyncResult(res);
      setFeedback({ type: 'success', text: res.message || 'SKU media sync completed.' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'SKU media sync failed.' });
    } finally {
      setSyncingSkus(false);
    }
  };

  const handleFolderPresetChange = (folderPath) => {
    setUploadFolderPreset(folderPath);
    if (!folderPath) return;
    const parts = folderPath.split('/');
    setUploadModule(parts[0] || 'general');
    setUploadEntityRef(parts[1] || 'general');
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

  const activeDriverLabel =
    config?.driver_mode === 'GOOGLE_DRIVE'
      ? 'Google Drive (Connected Folder)'
      : 'NRXTOO Cloud Storage (Default)';

  const driverTarget =
    config?.driver_mode === 'GOOGLE_DRIVE'
      ? config?.gdrive_folder_name || config?.gdrive_folder_id || 'Connected Folder'
      : 'Managed Cloud • Isolated per shop';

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
                  <span className="text-sm font-semibold text-neutral-900">{activeDriverLabel}</span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0 ${
                      config?.writability?.writable ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {config?.writability?.writable ? 'Connected' : 'Check Needed'}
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
                {(canUploadCurrent || isAdmin) && (
                  <button
                    type="button"
                    onClick={handleSyncSkus}
                    disabled={syncingSkus}
                    className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-900 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{syncingSkus ? 'Syncing SKUs...' : 'Sync & Match SKUs'}</span>
                  </button>
                )}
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
                    Storage: <span className="font-medium text-neutral-700">{activeDriverLabel}</span> • {driverTarget}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={uploadFolderPreset}
                    onChange={(e) => handleFolderPresetChange(e.target.value)}
                    title="Target Standard Subfolder"
                    className="px-2.5 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-700 max-w-[180px]"
                  >
                    <option value="">Subfolder preset...</option>
                    {STANDARD_MEDIA_SUBFOLDERS.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                  <div className="w-36">
                    <MasterSelect
                      moduleKey="files"
                      masterType="file_folder"
                      value={uploadModule}
                      onChange={(val) => {
                        setUploadFolderPreset('');
                        setUploadModule(val);
                      }}
                      placeholder="Folder..."
                    />
                  </div>
                  <input
                    type="text"
                    value={uploadEntityRef}
                    onChange={(e) => {
                      setUploadFolderPreset('');
                      setUploadEntityRef(e.target.value);
                    }}
                    placeholder="Entity ref (e.g. SKU / logo)"
                    className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-700 w-36"
                  />
                  {(canUploadCurrent || isAdmin) && (
                    <button
                      type="button"
                      onClick={handleSyncSkus}
                      disabled={syncingSkus}
                      className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{syncingSkus ? 'Syncing...' : 'Sync & Match SKUs'}</span>
                    </button>
                  )}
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
                                f.storage_driver === 'GOOGLE_DRIVE'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : f.storage_driver === 'GCS'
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
            <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-amber-700" />
                  <h2 className="text-sm font-semibold text-neutral-900">Folder &amp; Storage Settings</h2>
                </div>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 font-medium">
                  Active: {config?.driver_mode === 'GOOGLE_DRIVE' ? 'Google Drive' : 'NRXTOO Cloud Storage'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => setConfigForm((p) => ({ ...p, driver_mode: 'GCS' }))}
                  className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                    configForm.driver_mode !== 'GOOGLE_DRIVE'
                      ? 'border-sky-600 bg-sky-50/60'
                      : 'border-neutral-200 bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900">
                      <Cloud className="w-3.5 h-3.5 text-sky-700" />
                      <span>NRXTOO Cloud Storage (Default)</span>
                    </span>
                    {config?.driver_mode !== 'GOOGLE_DRIVE' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    Managed cloud storage isolated under <code className="font-mono">shops/shop_&lt;id&gt;/</code>.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => setConfigForm((p) => ({ ...p, driver_mode: 'GOOGLE_DRIVE' }))}
                  className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                    configForm.driver_mode === 'GOOGLE_DRIVE'
                      ? 'border-emerald-600 bg-emerald-50/60'
                      : 'border-neutral-200 bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900">
                      <FolderCheck className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Google Drive (Connected Folder)</span>
                    </span>
                    {config?.gdrive_connected && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    Store media directly inside your own Google Drive folder.
                  </p>
                </button>
              </div>

              {configForm.driver_mode !== 'GOOGLE_DRIVE' ? (
                <div className="space-y-3 p-3.5 rounded-xl bg-sky-50/50 border border-sky-200/80">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                      <Cloud className="w-3.5 h-3.5 text-sky-700" />
                      NRXTOO Cloud Storage (Default)
                    </span>
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                        config?.cloud_storage_configured && config?.writability?.writable
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {config?.cloud_storage_configured && config?.writability?.writable
                        ? 'Connected (Managed Cloud)'
                        : 'Awaiting Platform Setup'}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600">
                    Your shop assets are stored safely under <code className="font-mono">shops/shop_&lt;id&gt;/...</code> with multi-tenant isolation and legacy file compatibility.
                  </p>
                  {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {config?.driver_mode === 'GOOGLE_DRIVE' && (
                        <button
                          type="button"
                          onClick={handleSaveCloudStorage}
                          disabled={savingConfig}
                          className="px-3.5 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>{savingConfig ? 'Activating...' : 'Use NRXTOO Cloud Storage'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleProvisionFolders}
                        disabled={provisioningFolders}
                        className="px-3.5 py-2 rounded-lg border border-sky-300 bg-white hover:bg-sky-50 text-sky-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${provisioningFolders ? 'animate-spin' : ''}`} />
                        <span>{provisioningFolders ? 'Provisioning...' : 'Provision / Check Folders'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/90">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-950">
                      <FolderCheck className="w-3.5 h-3.5 text-emerald-700" />
                      Google Drive (Connected Folder)
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800">
                      {config?.gdrive_connected
                        ? `Connected: ${config?.gdrive_folder_name || config?.gdrive_folder_id}`
                        : config?.gdrive_credentials_configured
                          ? 'Platform Access Ready'
                          : 'Platform Setup Required'}
                    </span>
                  </div>

                  {config?.gdrive_platform_email || config?.gdrive_account_email ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-emerald-200 text-xs">
                      <div className="min-w-0">
                        <span className="text-[11px] text-neutral-700 block">
                          Share your Google Drive folder with this email as <span className="font-semibold text-emerald-900">Editor</span>:
                        </span>
                        <span className="font-mono text-neutral-900 font-medium truncate block">
                          {config?.gdrive_platform_email || config?.gdrive_account_email}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyPlatformEmail}
                        className="shrink-0 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedPlatformEmail ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPlatformEmail ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                      Global Google Drive integration is not configured yet. Ask your Super Admin to add platform Drive credentials.
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                      Drive Folder Link or ID
                    </label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={configForm.gdrive_folder_id}
                      onChange={(e) => setConfigForm((p) => ({ ...p, gdrive_folder_id: e.target.value }))}
                      placeholder="https://drive.google.com/drive/folders/1AbC... or Folder ID"
                      className="w-full px-3 py-2 border border-neutral-200 rounded-lg text-xs font-mono bg-white"
                    />
                  </div>

                  {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleConnectGoogleDrive}
                        disabled={testingDrive || !String(configForm.gdrive_folder_id || '').trim()}
                        className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <PlugZap className="w-3.5 h-3.5" />
                        <span>{testingDrive ? 'Connecting & Auto-Creating...' : 'Connect & Auto-Create Folders'}</span>
                      </button>
                      <span className="text-[11px] text-neutral-500">
                        Verifies Editor access and creates all 10 shop subfolders.
                      </span>
                    </div>
                  )}

                  {driveProbe && (
                    <div
                      className={`p-3 rounded-lg border text-[11px] space-y-1 ${
                        driveProbe.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        {driveProbe.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />
                        )}
                        <span>
                          {driveProbe.ok
                            ? `Connected: ${driveProbe.folder_name || driveProbe.folder_id}`
                            : 'Google Drive Connection Failed'}
                        </span>
                      </div>
                      {driveProbe.checks && (
                        <div className="flex flex-wrap gap-2.5 font-mono text-[10px]">
                          <span>Creds: {driveProbe.checks.credentials ? 'OK' : 'FAIL'}</span>
                          <span>Folder: {driveProbe.checks.folder_access ? 'OK' : 'FAIL'}</span>
                          <span>Provision: {driveProbe.checks.subfolders_provisioned ? 'OK' : 'FAIL'}</span>
                          <span>Write: {driveProbe.checks.write_probe ? 'OK' : 'FAIL'}</span>
                          <span>Cleanup: {driveProbe.checks.delete_probe ? 'OK' : 'FAIL'}</span>
                        </div>
                      )}
                      {driveProbe.error && <div className="text-rose-800">{driveProbe.error}</div>}
                    </div>
                  )}

                  <div className="pt-1 text-[11px] text-neutral-500">
                    Google Drive &amp; Cloud Storage access is governed by NRXTOO&rsquo;s{' '}
                    <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-emerald-800 font-medium hover:underline">
                      Privacy Policy
                    </a>{' '}
                    and{' '}
                    <a href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="text-emerald-800 font-medium hover:underline">
                      Terms of Service
                    </a>
                    .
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

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400 pt-1">
                <span>Limited Use &amp; isolated multi-tenant media policy</span>
                <div className="flex items-center gap-3">
                  <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-amber-700 hover:underline">
                    Privacy Policy
                  </a>
                  <span>•</span>
                  <a href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="text-amber-700 hover:underline">
                    Terms of Service
                  </a>
                </div>
              </div>
            </div>

            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderCheck className="w-4 h-4 text-amber-700" />
                    <h2 className="text-sm font-semibold text-neutral-900">Standard Shop Subfolder Hierarchy</h2>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleProvisionFolders}
                      disabled={provisioningFolders}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${provisioningFolders ? 'animate-spin' : ''}`} />
                      <span>{provisioningFolders ? 'Provisioning...' : 'Provision / Check Folders'}</span>
                    </button>
                  )}
                </div>
                <p className="text-xs text-neutral-500">
                  Auto-initialized under <code className="font-mono">shop_&lt;shopId&gt;/</code> for your active storage driver (<span className="font-medium text-neutral-700">{configForm.driver_mode}</span>).
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {STANDARD_MEDIA_SUBFOLDERS.map((sub) => {
                    const matchedStatus = folderStatuses.find((f) => f.subfolder === sub || f.path === sub);
                    const badge = matchedStatus?.status || 'Pending';
                    return (
                      <div
                        key={sub}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50/70 text-[11px]"
                      >
                        <span className="font-mono text-neutral-700 truncate" title={sub}>
                          {sub}
                        </span>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            badge === 'Created' || badge === 'Ready' || badge === 'Configured'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-neutral-100 text-neutral-500'
                          }`}
                        >
                          {badge}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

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
          </div>
        )}

        {skuSyncResult && activeTab !== 'settings' && (
          <div className="bg-white rounded-2xl border border-amber-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-neutral-900">SKU Auto-Match Results</h3>
                <span className="text-xs text-neutral-500">
                  {skuSyncResult.summary?.matched_skus || 0} SKU(s) matched • {skuSyncResult.summary?.unmatched_files || 0} unmatched file(s)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSkuSyncResult(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                title="Close sync report"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
                <span className="text-[10px] text-neutral-500 block">Scanned Files</span>
                <span className="font-semibold text-neutral-900">{skuSyncResult.summary?.scanned_files || 0}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
                <span className="text-[10px] text-neutral-500 block">New Discovered</span>
                <span className="font-semibold text-neutral-900">{skuSyncResult.summary?.newly_discovered_files || 0}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] text-emerald-700 block">Matched SKUs</span>
                <span className="font-semibold text-emerald-900">{skuSyncResult.summary?.matched_skus || 0}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] text-emerald-700 block">Matched Images</span>
                <span className="font-semibold text-emerald-900">{skuSyncResult.summary?.matched_files || 0}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
                <span className="text-[10px] text-neutral-500 block">BOMs / Inv Linked</span>
                <span className="font-semibold text-neutral-900">
                  {(skuSyncResult.summary?.bom_records_updated || 0)} / {(skuSyncResult.summary?.inventory_records_updated || 0)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                <span className="text-[10px] text-amber-700 block">Unmatched Files</span>
                <span className="font-semibold text-amber-900">{skuSyncResult.summary?.unmatched_files || 0}</span>
              </div>
            </div>

            {Array.isArray(skuSyncResult.matched) && skuSyncResult.matched.length > 0 ? (
              <div className="overflow-x-auto border border-neutral-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-neutral-50 text-neutral-600">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">SKU</th>
                      <th className="text-left px-3 py-2 font-medium">Ordered Images</th>
                      <th className="text-left px-3 py-2 font-medium">BOM</th>
                      <th className="text-left px-3 py-2 font-medium">Inventory</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {skuSyncResult.matched.map((row) => (
                      <tr key={row.sku}>
                        <td className="px-3 py-2 font-mono font-semibold text-neutral-900">{row.sku}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {(row.files || []).map((f) => (
                              <div key={f.file_id || f.filename} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-neutral-50 border border-neutral-200">
                                <img src={resolveImageUrl(f.public_url)} alt={f.filename} className="w-6 h-6 object-contain rounded" />
                                <span className="text-[10px] font-mono text-neutral-700">#{f.sort_order} {f.filename}</span>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2">{row.updated_bom ? 'Updated' : '—'}</td>
                        <td className="px-3 py-2">{row.updated_inventory_count || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-neutral-400">No record matched to existing SKUs.</p>
            )}

            {Array.isArray(skuSyncResult.unmatched) && skuSyncResult.unmatched.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-neutral-700">Unmatched Files</h4>
                <div className="overflow-x-auto border border-neutral-200 rounded-xl max-h-48">
                  <table className="w-full text-xs">
                    <thead className="bg-neutral-50 text-neutral-600">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium">Filename</th>
                        <th className="text-left px-3 py-2 font-medium">Folder</th>
                        <th className="text-left px-3 py-2 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {skuSyncResult.unmatched.map((u) => (
                        <tr key={u.file_id || u.filename}>
                          <td className="px-3 py-1.5 font-mono text-neutral-800">{u.filename}</td>
                          <td className="px-3 py-1.5 text-neutral-500">{u.folder}</td>
                          <td className="px-3 py-1.5 text-rose-700">{u.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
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
