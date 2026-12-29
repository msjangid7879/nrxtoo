import React, { useEffect, useState } from 'react';
import {
  Cloud,
  HardDrive,
  FolderCheck,
  Database,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  PlugZap,
  ShieldCheck,
  Building2,
  Copy,
  Check,
  Sliders,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';

const formatBytes = (bytes = 0) => {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const STORAGE_TIER_OPTIONS = [
  { id: 'storage_free', label: '5 GB Starter' },
  { id: 'storage_25', label: '25 GB Vault' },
  { id: 'storage_100', label: '100 GB Studio' },
  { id: 'storage_500', label: '500 GB Enterprise' },
];

const DRIVER_OPTIONS = [
  { id: 'GCS', label: 'GCS (Google Cloud)', sub: 'Managed Cloud Default', icon: Cloud },
  { id: 'VOLUME', label: 'VOLUME (Docker Disk)', sub: 'Persistent Server Volume', icon: HardDrive },
  { id: 'GOOGLE_DRIVE', label: 'GOOGLE_DRIVE', sub: 'Shop Connected Folders', icon: FolderCheck },
  { id: 'OBJECT_STORAGE', label: 'OBJECT_STORAGE', sub: 'S3 / Cloudflare R2', icon: Database },
];

export const SuperAdminStoragePanel = ({ mode = 'platform-admin' }) => {
  const usePlatformToken = mode === 'platform-admin';
  const basePath = mode === 'super-admin' ? '/super-admin/storage-config' : '/platform-admin/storage-config';

  const [loading, setLoading] = useState(true);
  const [savingSection, setSavingSection] = useState('');
  const [testingGcs, setTestingGcs] = useState(false);
  const [testingDrive, setTestingDrive] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [gcsProbe, setGcsProbe] = useState(null);
  const [driveProbe, setDriveProbe] = useState(null);
  const [copiedDriveEmail, setCopiedDriveEmail] = useState(false);

  const [platformCfg, setPlatformCfg] = useState(null);
  const [shops, setShops] = useState([]);

  // 1. Platform Default Driver Form
  const [defaultDriverForm, setDefaultDriverForm] = useState({
    driver_mode: 'GCS',
    public_base_url: '',
    s3_endpoint: '',
    s3_bucket: '',
    s3_region: 'auto',
    s3_public_base_url: '',
  });

  // 2A. Global GCS Bucket Integration Form
  const [gcsForm, setGcsForm] = useState({
    gcs_bucket: '',
    gcs_project_id: '',
    gcs_credentials_json: '',
    clear_gcs_credentials: false,
  });

  // 2B. Global Google Drive API Integration Form
  const [driveForm, setDriveForm] = useState({
    gdrive_auth_mode: 'SERVICE_ACCOUNT',
    gdrive_credentials_json: '',
    gdrive_client_id: '',
    gdrive_client_secret: '',
    gdrive_refresh_token: '',
    gdrive_folder_id: '',
    clear_gdrive_credentials: false,
  });

  // 3. Per-Shop Routing & Quota Override Form (strictly credential-free)
  const [selectedShopId, setSelectedShopId] = useState('');
  const [shopOverrideForm, setShopOverrideForm] = useState({
    driver_mode: '',
    selected_storage_tier: 'storage_free',
    gcs_bucket: '',
    gdrive_folder_id: '',
  });

  const loadStorageOverview = async () => {
    setLoading(true);
    try {
      const res = await apiRequest(basePath, {}, usePlatformToken);
      if (res.success) {
        const pc = res.platform_config || null;
        const shopList = Array.isArray(res.shops) ? res.shops : [];
        setPlatformCfg(pc);
        setShops(shopList);

        if (pc) {
          setDefaultDriverForm({
            driver_mode: pc.driver_mode || 'GCS',
            public_base_url: pc.public_base_url || '',
            s3_endpoint: pc.s3_endpoint || '',
            s3_bucket: pc.s3_bucket || '',
            s3_region: pc.s3_region || 'auto',
            s3_public_base_url: pc.s3_public_base_url || '',
          });
          setGcsForm({
            gcs_bucket: pc.gcs_bucket || '',
            gcs_project_id: pc.gcs_project_id || '',
            gcs_credentials_json: '',
            clear_gcs_credentials: false,
          });
          setDriveForm((prev) => ({
            ...prev,
            gdrive_auth_mode: pc.gdrive_auth_type === 'OAUTH' ? 'OAUTH' : 'SERVICE_ACCOUNT',
            gdrive_credentials_json: '',
            gdrive_client_id: '',
            gdrive_client_secret: '',
            gdrive_refresh_token: '',
            gdrive_folder_id: pc.gdrive_folder_id || '',
            clear_gdrive_credentials: false,
          }));
        }

        if (selectedShopId) {
          const activeShop = shopList.find((s) => s.shop_id === selectedShopId);
          if (activeShop) {
            setShopOverrideForm({
              driver_mode: activeShop.override_driver_mode || '',
              selected_storage_tier: activeShop.selected_storage_tier || 'storage_free',
              gcs_bucket: activeShop.gcs_bucket || '',
              gdrive_folder_id: activeShop.gdrive_folder_id || '',
            });
          }
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load platform storage settings.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStorageOverview();
  }, [basePath]);

  const handleSelectShopOverride = (shop) => {
    if (!shop) {
      setSelectedShopId('');
      return;
    }
    setSelectedShopId(shop.shop_id);
    setShopOverrideForm({
      driver_mode: shop.override_driver_mode || '',
      selected_storage_tier: shop.selected_storage_tier || 'storage_free',
      gcs_bucket: shop.gcs_bucket || '',
      gdrive_folder_id: shop.gdrive_folder_id || '',
    });
    setFeedback(null);
  };

  const handleSaveDefaultDriver = async (e) => {
    e.preventDefault();
    setSavingSection('driver');
    setFeedback(null);
    try {
      const res = await apiRequest(
        basePath,
        {
          method: 'PUT',
          body: JSON.stringify({
            scope: 'platform',
            config_section: 'driver',
            ...defaultDriverForm,
          }),
        },
        usePlatformToken
      );
      setFeedback({ type: 'success', text: res.message || 'Platform Default Driver saved.' });
      await loadStorageOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update Platform Default Driver.' });
    } finally {
      setSavingSection('');
    }
  };

  const handleTestGcsBucket = async () => {
    setTestingGcs(true);
    setFeedback(null);
    setGcsProbe(null);
    try {
      const res = await apiRequest(
        `${basePath}/test-gcs`,
        {
          method: 'POST',
          body: JSON.stringify({
            gcs_bucket: gcsForm.gcs_bucket,
            gcs_project_id: gcsForm.gcs_project_id,
            gcs_credentials_json: gcsForm.gcs_credentials_json,
          }),
        },
        usePlatformToken
      );
      setGcsProbe(res.probe || { ok: true, message: res.message });
      setFeedback({ type: 'success', text: res.message || 'GCS Bucket connection verified.' });
    } catch (err) {
      setGcsProbe(err?.data?.probe || { ok: false, error: err.message });
      setFeedback({ type: 'error', text: err.message || 'GCS Bucket check failed.' });
    } finally {
      setTestingGcs(false);
    }
  };

  const handleSaveGcsConfig = async (e) => {
    e.preventDefault();
    setSavingSection('gcs');
    setFeedback(null);
    setGcsProbe(null);
    try {
      const res = await apiRequest(
        basePath,
        {
          method: 'PUT',
          body: JSON.stringify({
            scope: 'platform',
            config_section: 'gcs',
            ...gcsForm,
          }),
        },
        usePlatformToken
      );
      if (res.probe) setGcsProbe(res.probe);
      setFeedback({ type: 'success', text: res.message || 'GCS Bucket configuration saved.' });
      setGcsForm((p) => ({ ...p, gcs_credentials_json: '', clear_gcs_credentials: false }));
      await loadStorageOverview();
    } catch (err) {
      if (err?.data?.probe) setGcsProbe(err.data.probe);
      setFeedback({ type: 'error', text: err.message || 'Failed to save GCS Bucket configuration.' });
    } finally {
      setSavingSection('');
    }
  };

  const handleTestDriveApi = async () => {
    setTestingDrive(true);
    setFeedback(null);
    setDriveProbe(null);
    try {
      const res = await apiRequest(
        `${basePath}/test-gdrive`,
        {
          method: 'POST',
          body: JSON.stringify({
            gdrive_folder_id: driveForm.gdrive_folder_id,
            ...(driveForm.gdrive_auth_mode === 'SERVICE_ACCOUNT'
              ? { gdrive_credentials_json: driveForm.gdrive_credentials_json }
              : {
                  gdrive_client_id: driveForm.gdrive_client_id,
                  gdrive_client_secret: driveForm.gdrive_client_secret,
                  gdrive_refresh_token: driveForm.gdrive_refresh_token,
                }),
          }),
        },
        usePlatformToken
      );
      setDriveProbe(res.probe || { ok: true, message: res.message });
      setFeedback({ type: 'success', text: res.message || 'Google Drive API credentials verified.' });
    } catch (err) {
      setDriveProbe(err?.data?.probe || { ok: false, error: err.message });
      setFeedback({ type: 'error', text: err.message || 'Google Drive API verification failed.' });
    } finally {
      setTestingDrive(false);
    }
  };

  const handleSaveDriveConfig = async (e) => {
    e.preventDefault();
    setSavingSection('gdrive');
    setFeedback(null);
    setDriveProbe(null);
    try {
      const payload = {
        scope: 'platform',
        config_section: 'gdrive',
        gdrive_folder_id: driveForm.gdrive_folder_id,
        clear_gdrive_credentials: driveForm.clear_gdrive_credentials,
        ...(driveForm.gdrive_auth_mode === 'SERVICE_ACCOUNT'
          ? { gdrive_credentials_json: driveForm.gdrive_credentials_json }
          : {
              gdrive_client_id: driveForm.gdrive_client_id,
              gdrive_client_secret: driveForm.gdrive_client_secret,
              gdrive_refresh_token: driveForm.gdrive_refresh_token,
            }),
      };
      const res = await apiRequest(
        basePath,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
        usePlatformToken
      );
      if (res.probe) setDriveProbe(res.probe);
      setFeedback({ type: 'success', text: res.message || 'Google Drive API configuration saved.' });
      setDriveForm((p) => ({
        ...p,
        gdrive_credentials_json: '',
        gdrive_client_id: '',
        gdrive_client_secret: '',
        gdrive_refresh_token: '',
        clear_gdrive_credentials: false,
      }));
      await loadStorageOverview();
    } catch (err) {
      if (err?.data?.probe) setDriveProbe(err.data.probe);
      setFeedback({ type: 'error', text: err.message || 'Failed to save Google Drive API configuration.' });
    } finally {
      setSavingSection('');
    }
  };

  const handleCopyDriveEmail = async () => {
    const email = platformCfg?.gdrive_platform_email || platformCfg?.gdrive_account_email || '';
    if (!email) return;
    await navigator.clipboard.writeText(email).catch(() => {});
    setCopiedDriveEmail(true);
    setTimeout(() => setCopiedDriveEmail(false), 1800);
  };

  const handleSaveShopOverride = async (e) => {
    e.preventDefault();
    if (!selectedShopId) return;
    setSavingSection('shop');
    setFeedback(null);
    try {
      const res = await apiRequest(
        basePath,
        {
          method: 'PUT',
          body: JSON.stringify({
            scope: 'shop',
            target_shop_id: selectedShopId,
            driver_mode: shopOverrideForm.driver_mode,
            selected_storage_tier: shopOverrideForm.selected_storage_tier,
            gcs_bucket: shopOverrideForm.gcs_bucket,
            gdrive_folder_id: shopOverrideForm.gdrive_folder_id,
          }),
        },
        usePlatformToken
      );
      setFeedback({ type: 'success', text: res.message || 'Shop storage override saved.' });
      await loadStorageOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to save shop storage override.' });
    } finally {
      setSavingSection('');
    }
  };

  const handleResetShopOverride = async (shopId) => {
    setSavingSection('shop');
    setFeedback(null);
    try {
      const res = await apiRequest(
        basePath,
        {
          method: 'PUT',
          body: JSON.stringify({
            scope: 'shop',
            target_shop_id: shopId,
            clear_shop_override: true,
          }),
        },
        usePlatformToken
      );
      setFeedback({ type: 'success', text: res.message || 'Shop routing override cleared; inheriting Platform Default.' });
      await loadStorageOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to reset shop override.' });
    } finally {
      setSavingSection('');
    }
  };

  if (loading && !platformCfg) {
    return (
      <div className="bg-white rounded-2xl border border-neutral-200 p-8 text-center text-xs text-neutral-500">
        Loading Global Storage &amp; Cloud Integrations...
      </div>
    );
  }

  const selectedShopObj = shops.find((s) => s.shop_id === selectedShopId) || null;
  const serviceEmail = platformCfg?.gdrive_platform_email || platformCfg?.gdrive_account_email || '';

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. PLATFORM DEFAULT DRIVER */}
      <form onSubmit={handleSaveDefaultDriver} className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Platform Default Media Driver</h3>
              <p className="text-[11px] text-neutral-500">
                Applies automatically whenever a shop does not have a custom routing override.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-medium">
              Active Default: {platformCfg?.driver_mode || 'GCS'}
            </span>
            <button
              type="button"
              onClick={loadStorageOverview}
              className="p-2 rounded-lg border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              title="Refresh Storage Status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1.5">Active Driver Mode</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {DRIVER_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = defaultDriverForm.driver_mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDefaultDriverForm((p) => ({ ...p, driver_mode: opt.id }))}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-2.5 ${
                  active
                    ? 'border-amber-700 bg-amber-50/70 text-amber-950'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-amber-700' : 'text-neutral-400'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[10px] text-neutral-500 truncate">{opt.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">
              Public Media Base URL (optional)
            </label>
            <input
              type="text"
              value={defaultDriverForm.public_base_url}
              onChange={(e) => setDefaultDriverForm((p) => ({ ...p, public_base_url: e.target.value }))}
              placeholder="https://nrxtoo.com (leave blank for relative /api/files/raw paths)"
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={savingSection === 'driver'}
            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {savingSection === 'driver' ? 'Saving Driver...' : 'Save Platform Default Driver'}
          </button>
        </div>

        {defaultDriverForm.driver_mode === 'OBJECT_STORAGE' && (
          <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3">
            <p className="text-[11px] text-neutral-600">
              S3 / Cloudflare R2 keys are read from server environment (<code className="font-mono">S3_ACCESS_KEY_ID</code> / <code className="font-mono">S3_SECRET_ACCESS_KEY</code>).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">S3 Endpoint</label>
                <input
                  type="text"
                  value={defaultDriverForm.s3_endpoint}
                  onChange={(e) => setDefaultDriverForm((p) => ({ ...p, s3_endpoint: e.target.value }))}
                  placeholder="https://<account>.r2.cloudflarestorage.com"
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">S3 Bucket</label>
                <input
                  type="text"
                  value={defaultDriverForm.s3_bucket}
                  onChange={(e) => setDefaultDriverForm((p) => ({ ...p, s3_bucket: e.target.value }))}
                  placeholder="nrxtoo-media"
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Region</label>
                <input
                  type="text"
                  value={defaultDriverForm.s3_region}
                  onChange={(e) => setDefaultDriverForm((p) => ({ ...p, s3_region: e.target.value }))}
                  placeholder="auto"
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">S3 Public CDN URL</label>
                <input
                  type="text"
                  value={defaultDriverForm.s3_public_base_url}
                  onChange={(e) => setDefaultDriverForm((p) => ({ ...p, s3_public_base_url: e.target.value }))}
                  placeholder="https://cdn.nrxtoo.com"
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                />
              </div>
            </div>
          </div>
        )}
      </form>

      {/* 2. DEDICATED GOOGLE DRIVE API (GLOBAL) & GCS BUCKET INTEGRATIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 2A. GOOGLE DRIVE API (GLOBAL) */}
        <form onSubmit={handleSaveDriveConfig} className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderCheck className="w-4 h-4 text-emerald-700" />
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">Google Drive API (Global)</h3>
                <p className="text-[11px] text-neutral-500">
                  Global Drive credentials; shops connect using only their Drive folder link.
                </p>
              </div>
            </div>
            <span
              className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full border ${
                platformCfg?.gdrive_credentials_configured || driveProbe?.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-neutral-100 border-neutral-200 text-neutral-600'
              }`}
            >
              {platformCfg?.gdrive_credentials_configured || driveProbe?.ok ? 'Connected' : 'Not configured'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/50 border border-emerald-200 text-xs">
            <div className="min-w-0">
              <span className="text-[10px] font-medium text-neutral-600 block">
                Service Account Email — Shops share their Drive folder with this email as <span className="font-semibold text-emerald-900">Editor</span>
              </span>
              <span className="font-mono text-neutral-900 font-medium truncate block">
                {serviceEmail || 'Save Service Account JSON below to extract email'}
              </span>
            </div>
            {serviceEmail && (
              <button
                type="button"
                onClick={handleCopyDriveEmail}
                className="shrink-0 px-2.5 py-1 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedDriveEmail ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedDriveEmail ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Credential Mode</label>
              <select
                value={driveForm.gdrive_auth_mode}
                onChange={(e) => setDriveForm((p) => ({ ...p, gdrive_auth_mode: e.target.value }))}
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs"
              >
                <option value="SERVICE_ACCOUNT">Service Account JSON</option>
                <option value="OAUTH">OAuth 2.0 Client ID + Secret + Refresh Token</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Test Folder Link / ID (optional)
              </label>
              <input
                type="text"
                value={driveForm.gdrive_folder_id}
                onChange={(e) => setDriveForm((p) => ({ ...p, gdrive_folder_id: e.target.value }))}
                placeholder="Optional admin probe folder ID"
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono"
              />
            </div>
          </div>

          {driveForm.gdrive_auth_mode === 'SERVICE_ACCOUNT' ? (
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Drive Service Account JSON (Encrypted Write-Only)
              </label>
              <textarea
                rows={3}
                value={driveForm.gdrive_credentials_json}
                onChange={(e) =>
                  setDriveForm((p) => ({
                    ...p,
                    gdrive_credentials_json: e.target.value,
                    clear_gdrive_credentials: false,
                  }))
                }
                placeholder='Paste Google Drive Service Account JSON ({"type":"service_account",...}); leave blank to keep active key.'
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-[11px] font-mono"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                value={driveForm.gdrive_client_id}
                onChange={(e) =>
                  setDriveForm((p) => ({ ...p, gdrive_client_id: e.target.value, clear_gdrive_credentials: false }))
                }
                placeholder="OAuth Client ID (xxx.apps.googleusercontent.com)"
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={driveForm.gdrive_client_secret}
                  onChange={(e) =>
                    setDriveForm((p) => ({ ...p, gdrive_client_secret: e.target.value, clear_gdrive_credentials: false }))
                  }
                  placeholder="OAuth Client Secret (write-only)"
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono"
                />
                <input
                  type="password"
                  value={driveForm.gdrive_refresh_token}
                  onChange={(e) =>
                    setDriveForm((p) => ({ ...p, gdrive_refresh_token: e.target.value, clear_gdrive_credentials: false }))
                  }
                  placeholder="OAuth Refresh Token (1//0...)"
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono"
                />
              </div>
            </div>
          )}

          {platformCfg?.gdrive_platform_credentials_saved && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-rose-700 cursor-pointer">
              <input
                type="checkbox"
                checked={driveForm.clear_gdrive_credentials}
                onChange={(e) =>
                  setDriveForm((p) => ({
                    ...p,
                    clear_gdrive_credentials: e.target.checked,
                    gdrive_credentials_json: '',
                    gdrive_client_id: '',
                    gdrive_client_secret: '',
                    gdrive_refresh_token: '',
                  }))
                }
              />
              <span>Clear saved Google Drive API credentials on save</span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleTestDriveApi}
              disabled={testingDrive}
              className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <PlugZap className="w-3.5 h-3.5" />
              <span>{testingDrive ? 'Testing Drive API...' : 'Test Drive API'}</span>
            </button>
            <button
              type="submit"
              disabled={savingSection === 'gdrive'}
              className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {savingSection === 'gdrive' ? 'Saving...' : 'Save Google Drive API'}
            </button>
          </div>

          {driveProbe && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                driveProbe.ok ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-rose-50/70 border-rose-200 text-rose-900'
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{driveProbe.ok ? 'Google Drive API Verified' : 'Google Drive API Check Failed'}</span>
              </div>
              {driveProbe.account_email && (
                <div className="font-mono text-[10px]">Email: {driveProbe.account_email}</div>
              )}
              {driveProbe.error && <div className="text-rose-800">{driveProbe.error}</div>}
            </div>
          )}

          <div className="text-[11px] text-neutral-500 pt-0.5">
            Google Drive integration is subject to NRXTOO&rsquo;s{' '}
            <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-emerald-800 font-medium hover:underline">
              Privacy Policy
            </a>{' '}
            (including Google API Limited Use disclosure) &amp;{' '}
            <a href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="text-emerald-800 font-medium hover:underline">
              Terms of Service
            </a>
            .
          </div>
        </form>

        {/* 2B. GCS BUCKET CONFIGURATION */}
        <form onSubmit={handleSaveGcsConfig} className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-sky-700" />
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">GCS Bucket Configuration</h3>
                <p className="text-[11px] text-neutral-500">Global Google Cloud Storage bucket &amp; Service Account.</p>
              </div>
            </div>
            <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-900">
              {platformCfg?.gcs_platform_credentials_saved
                ? 'SA Saved (Encrypted)'
                : platformCfg?.gcs_credentials_configured
                  ? `Env: ${platformCfg.gcs_credential_source}`
                  : 'Not Configured'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Bucket Name</label>
              <input
                type="text"
                value={gcsForm.gcs_bucket}
                onChange={(e) => setGcsForm((p) => ({ ...p, gcs_bucket: e.target.value }))}
                placeholder="nrxtoo-media"
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">GCP Project ID (optional)</label>
              <input
                type="text"
                value={gcsForm.gcs_project_id}
                onChange={(e) => setGcsForm((p) => ({ ...p, gcs_project_id: e.target.value }))}
                placeholder="nrxtoo-prod"
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-neutral-700">
                GCS Service Account JSON (Encrypted Write-Only)
              </label>
              {platformCfg?.gcs_service_account_email && (
                <span className="text-[10px] font-mono text-neutral-500 truncate max-w-[200px]">
                  {platformCfg.gcs_service_account_email}
                </span>
              )}
            </div>
            <textarea
              rows={3}
              value={gcsForm.gcs_credentials_json}
              onChange={(e) => setGcsForm((p) => ({ ...p, gcs_credentials_json: e.target.value, clear_gcs_credentials: false }))}
              placeholder='Paste GCP Service Account JSON ({"type":"service_account",...}); leave blank to keep existing encrypted key.'
              className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-[11px] font-mono"
            />
            {platformCfg?.gcs_platform_credentials_saved && (
              <label className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] text-rose-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gcsForm.clear_gcs_credentials}
                  onChange={(e) =>
                    setGcsForm((p) => ({ ...p, clear_gcs_credentials: e.target.checked, gcs_credentials_json: '' }))
                  }
                />
                <span>Clear saved GCS Service Account JSON on save</span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleTestGcsBucket}
              disabled={testingGcs}
              className="px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50/70 hover:bg-sky-100 text-sky-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <PlugZap className="w-3.5 h-3.5" />
              <span>{testingGcs ? 'Testing GCS...' : 'Test GCS Bucket'}</span>
            </button>
            <button
              type="submit"
              disabled={savingSection === 'gcs'}
              className="px-4 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {savingSection === 'gcs' ? 'Saving...' : 'Save GCS Bucket'}
            </button>
          </div>

          {gcsProbe && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                gcsProbe.ok ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-rose-50/70 border-rose-200 text-rose-900'
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{gcsProbe.ok ? 'GCS Bucket Verified' : 'GCS Bucket Check Failed'}</span>
              </div>
              {gcsProbe.checks && (
                <div className="flex flex-wrap gap-2 font-mono text-[10px]">
                  <span>Creds: {gcsProbe.checks.credentials ? 'OK' : 'FAIL'}</span>
                  <span>Bucket: {gcsProbe.checks.bucket_access ? 'OK' : 'FAIL'}</span>
                  <span>Write: {gcsProbe.checks.write_probe ? 'OK' : 'FAIL'}</span>
                  <span>Cleanup: {gcsProbe.checks.delete_probe ? 'OK' : 'FAIL'}</span>
                </div>
              )}
              {gcsProbe.error && <div className="text-rose-800">{gcsProbe.error}</div>}
            </div>
          )}
        </form>
      </div>

      {/* 3. PER-SHOP STORAGE ROUTING & QUOTA OVERRIDES (NO CREDENTIALS HERE) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-neutral-200 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Per-Shop Storage Routing &amp; Usage</h3>
              <p className="text-[11px] text-neutral-500">
                Routing overrides use global Platform credentials automatically.
              </p>
            </div>
            <span className="text-xs text-neutral-500">{shops.length} shops</span>
          </div>

          <div className="divide-y divide-neutral-100 overflow-y-auto max-h-[420px]">
            {shops.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">No record</div>
            ) : (
              shops.map((s) => (
                <div
                  key={s.shop_id}
                  className={`px-5 py-3.5 flex items-center justify-between gap-3 text-xs ${
                    selectedShopId === s.shop_id ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="font-medium text-neutral-900 truncate">{s.shop_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          s.effective_driver_mode === 'GOOGLE_DRIVE'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : s.effective_driver_mode === 'GCS'
                              ? 'bg-sky-50 text-sky-800 border border-sky-200'
                              : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {s.effective_driver_mode}
                        {s.effective_driver_mode === 'GOOGLE_DRIVE' && (s.gdrive_folder_name || s.gdrive_folder_id)
                          ? ` • ${s.gdrive_folder_name || s.gdrive_folder_id}`
                          : ''}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">
                        {s.quota_gb || 5} GB Plan
                      </span>
                      {s.override_driver_mode && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-medium">
                          Override
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      {s.file_count} files • {formatBytes(s.used_bytes)} used
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSelectShopOverride(s)}
                      className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 cursor-pointer"
                    >
                      Configure
                    </button>
                    {s.override_driver_mode && (
                      <button
                        type="button"
                        onClick={() => handleResetShopOverride(s.shop_id)}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <form onSubmit={handleSaveShopOverride} className="lg:col-span-5 bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Shop Override (Routing &amp; Quota)</h3>
              <p className="text-[11px] text-neutral-500">
                {selectedShopObj ? selectedShopObj.shop_name : 'Select a shop on the left to customize routing or quota.'}
              </p>
            </div>
            {selectedShopObj && (
              <button
                type="button"
                onClick={() => handleSelectShopOverride(null)}
                className="text-[11px] text-neutral-500 hover:text-neutral-800 cursor-pointer"
              >
                Clear Selection
              </button>
            )}
          </div>

          {!selectedShopObj ? (
            <div className="py-12 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
              Click <span className="font-medium text-neutral-600">Configure</span> on any shop in the list to override its storage driver route or storage quota tier.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Routing Driver Override</label>
                <select
                  value={shopOverrideForm.driver_mode}
                  onChange={(e) => setShopOverrideForm((p) => ({ ...p, driver_mode: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
                >
                  <option value="">Inherit Platform Default ({platformCfg?.driver_mode || 'GCS'})</option>
                  <option value="VOLUME">VOLUME (Docker Persistent Mount)</option>
                  <option value="GCS">GCS (Platform Bucket / Custom Route)</option>
                  <option value="OBJECT_STORAGE">OBJECT_STORAGE (S3 / R2)</option>
                  <option value="GOOGLE_DRIVE">GOOGLE_DRIVE (Connected Shop Folder)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Storage Quota Plan</label>
                <select
                  value={shopOverrideForm.selected_storage_tier}
                  onChange={(e) => setShopOverrideForm((p) => ({ ...p, selected_storage_tier: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
                >
                  {STORAGE_TIER_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              {shopOverrideForm.driver_mode === 'GOOGLE_DRIVE' && (
                <div className="space-y-1.5 p-3 rounded-xl bg-emerald-50/50 border border-emerald-200">
                  <label className="block text-[11px] font-medium text-neutral-700">
                    Shop Google Drive Folder Link or ID
                  </label>
                  <input
                    type="text"
                    value={shopOverrideForm.gdrive_folder_id}
                    onChange={(e) => setShopOverrideForm((p) => ({ ...p, gdrive_folder_id: e.target.value }))}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                  />
                  <p className="text-[10px] text-neutral-600">
                    Uses Platform Google Drive API automatically ({serviceEmail || 'configure Drive API above'}).
                  </p>
                </div>
              )}

              {shopOverrideForm.driver_mode === 'GCS' && (
                <div className="space-y-1.5 p-3 rounded-xl bg-sky-50/50 border border-sky-200">
                  <label className="block text-[11px] font-medium text-neutral-700">
                    Custom Bucket Route Override (optional)
                  </label>
                  <input
                    type="text"
                    value={shopOverrideForm.gcs_bucket}
                    onChange={(e) => setShopOverrideForm((p) => ({ ...p, gcs_bucket: e.target.value }))}
                    placeholder={platformCfg?.gcs_bucket || 'Inherits global Platform GCS Bucket'}
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                  />
                  <p className="text-[10px] text-neutral-600">
                    Uses global Platform GCS Service Account automatically.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingSection === 'shop'}
                  className="flex-1 py-2 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {savingSection === 'shop' ? 'Saving...' : 'Save Shop Override'}
                </button>
                {selectedShopObj.override_driver_mode && (
                  <button
                    type="button"
                    onClick={() => handleResetShopOverride(selectedShopObj.shop_id)}
                    className="py-2 px-3 rounded-xl border border-neutral-200 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Reset Routing
                  </button>
                )}
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
