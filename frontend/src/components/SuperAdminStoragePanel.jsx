import React, { useEffect, useState } from 'react';
import {
  Cloud,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  PlugZap,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';

const formatBytes = (bytes = 0) => {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export const SuperAdminStoragePanel = ({ mode = 'platform-admin' }) => {
  const usePlatformToken = mode === 'platform-admin';
  const basePath = mode === 'super-admin' ? '/super-admin/storage-config' : '/platform-admin/storage-config';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [probeResult, setProbeResult] = useState(null);
  const [platformCfg, setPlatformCfg] = useState(null);
  const [shops, setShops] = useState([]);

  const [scope, setScope] = useState('platform');
  const [targetShopId, setTargetShopId] = useState('');
  const [form, setForm] = useState({
    driver_mode: 'VOLUME',
    public_base_url: '',
    gcs_bucket: '',
    gcs_project_id: '',
    gcs_credentials_json: '',
    clear_gcs_credentials: false,
  });

  const loadStorageOverview = async () => {
    setLoading(true);
    try {
      const res = await apiRequest(basePath, {}, usePlatformToken);
      if (res.success) {
        setPlatformCfg(res.platform_config || null);
        setShops(Array.isArray(res.shops) ? res.shops : []);
        if (scope === 'platform' && res.platform_config) {
          setForm({
            driver_mode: res.platform_config.driver_mode || 'VOLUME',
            public_base_url: res.platform_config.public_base_url || '',
            gcs_bucket: res.platform_config.gcs_bucket || '',
            gcs_project_id: res.platform_config.gcs_project_id || '',
            gcs_credentials_json: '',
            clear_gcs_credentials: false,
          });
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load storage settings.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStorageOverview();
  }, [basePath]);

  const handleSelectScope = (nextScope, shopId = '') => {
    setScope(nextScope);
    setTargetShopId(shopId);
    setProbeResult(null);
    setFeedback(null);
    if (nextScope === 'platform') {
      setForm({
        driver_mode: platformCfg?.driver_mode || 'VOLUME',
        public_base_url: platformCfg?.public_base_url || '',
        gcs_bucket: platformCfg?.gcs_bucket || '',
        gcs_project_id: platformCfg?.gcs_project_id || '',
        gcs_credentials_json: '',
        clear_gcs_credentials: false,
      });
    } else {
      const shop = shops.find((s) => s.shop_id === shopId);
      setForm({
        driver_mode: shop?.override_driver_mode || platformCfg?.driver_mode || 'VOLUME',
        public_base_url: '',
        gcs_bucket: shop?.gcs_bucket || platformCfg?.gcs_bucket || '',
        gcs_project_id: shop?.gcs_project_id || platformCfg?.gcs_project_id || '',
        gcs_credentials_json: '',
        clear_gcs_credentials: false,
      });
    }
  };

  const handleTestGcs = async () => {
    setTesting(true);
    setFeedback(null);
    setProbeResult(null);
    try {
      const res = await apiRequest(
        `${basePath}/test-gcs`,
        {
          method: 'POST',
          body: JSON.stringify({
            target_shop_id: scope === 'shop' ? targetShopId : '',
            gcs_bucket: form.gcs_bucket,
            gcs_project_id: form.gcs_project_id,
            gcs_credentials_json: form.gcs_credentials_json,
          }),
        },
        usePlatformToken
      );
      setProbeResult(res.probe || { ok: true, message: res.message });
      setFeedback({ type: 'success', text: res.message || 'GCS connection verified.' });
    } catch (err) {
      setProbeResult(err?.data?.probe || { ok: false, error: err.message });
      setFeedback({ type: 'error', text: err.message || 'GCS connection probe failed.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest(
        basePath,
        {
          method: 'PUT',
          body: JSON.stringify({
            scope,
            target_shop_id: scope === 'shop' ? targetShopId : '',
            ...form,
          }),
        },
        usePlatformToken
      );
      if (res.probe) setProbeResult(res.probe);
      setFeedback({ type: 'success', text: res.message || 'Storage configuration saved.' });
      await loadStorageOverview();
      if (scope === 'shop' && targetShopId) {
        setForm((prev) => ({ ...prev, gcs_credentials_json: '', clear_gcs_credentials: false }));
      }
    } catch (err) {
      if (err?.data?.probe) setProbeResult(err.data.probe);
      setFeedback({ type: 'error', text: err.message || 'Failed to save storage configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const handleClearShopOverride = async (shopId) => {
    setSaving(true);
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
      setFeedback({ type: 'success', text: res.message || 'Shop override cleared.' });
      await loadStorageOverview();
      if (targetShopId === shopId) {
        handleSelectScope('platform');
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to clear override.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !platformCfg) {
    return (
      <div className="bg-white rounded-2xl border border-neutral-200 p-8 text-center text-xs text-neutral-500">
        Loading Cloud &amp; Volume storage configuration...
      </div>
    );
  }

  return (
    <div className="space-y-5">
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleSave} className="lg:col-span-6 bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {form.driver_mode === 'GCS' ? (
                <Cloud className="w-4 h-4 text-sky-700" />
              ) : (
                <HardDrive className="w-4 h-4 text-amber-700" />
              )}
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  {scope === 'platform'
                    ? 'Platform Default Media Driver'
                    : `Shop Override: ${shops.find((s) => s.shop_id === targetShopId)?.shop_name || targetShopId}`}
                </h3>
                <p className="text-[11px] text-neutral-500">
                  Legacy VOLUME assets stay readable; new uploads target the selected driver.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadStorageOverview}
              className="p-2 rounded-lg border border-neutral-200 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              title="Refresh Storage Status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectScope('platform')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                scope === 'platform' ? 'bg-amber-700 text-white' : 'bg-neutral-100 text-neutral-700'
              }`}
            >
              Platform Default
            </button>
            <select
              value={scope === 'shop' ? targetShopId : ''}
              onChange={(e) => {
                if (e.target.value) handleSelectScope('shop', e.target.value);
                else handleSelectScope('platform');
              }}
              className="flex-1 px-3 py-1.5 rounded-lg border border-neutral-200 text-xs bg-neutral-50"
            >
              <option value="">-- Edit Per-Shop Override (optional) --</option>
              {shops.map((s) => (
                <option key={s.shop_id} value={s.shop_id}>
                  {s.shop_name} ({s.effective_driver_mode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">Active Driver Mode</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'VOLUME', label: 'VOLUME (Docker Disk)' },
                { id: 'GCS', label: 'GCS (Google Cloud)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, driver_mode: opt.id }))}
                  className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    form.driver_mode === opt.id
                      ? 'border-amber-700 bg-amber-50 text-amber-900'
                      : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                  }`}
                >
                  {opt.id === 'GCS' ? <Cloud className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {form.driver_mode === 'GCS' && (
            <div className="space-y-3 p-3.5 rounded-xl bg-sky-50/50 border border-sky-200/80">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">GCS Bucket Name</label>
                  <input
                    type="text"
                    value={form.gcs_bucket}
                    onChange={(e) => setForm((p) => ({ ...p, gcs_bucket: e.target.value }))}
                    placeholder="nrxtoo-media"
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">GCP Project ID (optional)</label>
                  <input
                    type="text"
                    value={form.gcs_project_id}
                    onChange={(e) => setForm((p) => ({ ...p, gcs_project_id: e.target.value }))}
                    placeholder="nrxtoo-prod"
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-neutral-700">
                    Service Account JSON (Encrypted Write-Only)
                  </label>
                  <span className="text-[10px] font-medium text-neutral-500">
                    {(scope === 'platform'
                      ? platformCfg?.gcs_platform_credentials_saved
                      : shops.find((s) => s.shop_id === targetShopId)?.gcs_shop_credentials_saved)
                      ? 'Encrypted key saved'
                      : platformCfg?.gcs_credentials_configured
                        ? `Using ${platformCfg.gcs_credential_source || 'env'}`
                        : 'Not configured'}
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={form.gcs_credentials_json}
                  onChange={(e) => setForm((p) => ({ ...p, gcs_credentials_json: e.target.value, clear_gcs_credentials: false }))}
                  placeholder='Paste new GCP Service Account JSON to encrypt & store (leave blank to keep existing key).'
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-[11px] font-mono"
                />
                {((scope === 'platform' && platformCfg?.gcs_platform_credentials_saved) ||
                  (scope === 'shop' && shops.find((s) => s.shop_id === targetShopId)?.gcs_shop_credentials_saved)) && (
                  <label className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] text-rose-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.clear_gcs_credentials}
                      onChange={(e) => setForm((p) => ({ ...p, clear_gcs_credentials: e.target.checked, gcs_credentials_json: '' }))}
                    />
                    <span>Clear saved encrypted JSON on save</span>
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTestGcs}
                  disabled={testing}
                  className="px-3 py-1.5 rounded-lg border border-sky-300 bg-white hover:bg-sky-50 text-sky-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  <span>{testing ? 'Probing GCS...' : 'Test GCS Connection'}</span>
                </button>
                <span className="text-[11px] text-neutral-500">
                  Prefix: <code className="font-mono">shops/shop_&lt;id&gt;/...</code>
                </span>
              </div>
            </div>
          )}

          {probeResult && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                probeResult.ok ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-rose-50/70 border-rose-200 text-rose-900'
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{probeResult.ok ? 'GCS Probe Passed' : 'GCS Probe Failed'}</span>
              </div>
              {probeResult.service_account_email && (
                <div>Service Account: <span className="font-mono">{probeResult.service_account_email}</span></div>
              )}
              {probeResult.checks && (
                <div className="flex flex-wrap gap-2 pt-0.5 font-mono text-[10px]">
                  <span>Creds: {probeResult.checks.credentials ? 'OK' : 'FAIL'}</span>
                  <span>Bucket: {probeResult.checks.bucket_access ? 'OK' : 'FAIL'}</span>
                  <span>Write: {probeResult.checks.write_probe ? 'OK' : 'FAIL'}</span>
                  <span>Cleanup: {probeResult.checks.delete_probe ? 'OK' : 'FAIL'}</span>
                </div>
              )}
              {probeResult.error && <div className="text-rose-800">{probeResult.error}</div>}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving & Verifying...' : scope === 'platform' ? 'Save Platform Default Storage' : 'Save Shop Storage Override'}
          </button>
        </form>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-neutral-200 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Per-Shop Storage Routing &amp; Usage</h3>
              <p className="text-[11px] text-neutral-500">
                Platform Default: <span className="font-semibold text-neutral-800">{platformCfg?.driver_mode}</span>
                {platformCfg?.driver_mode === 'GCS' && platformCfg?.gcs_bucket ? ` • ${platformCfg.gcs_bucket}` : ''}
              </p>
            </div>
            <span className="text-xs text-neutral-500">{shops.length} shops</span>
          </div>

          <div className="divide-y divide-neutral-100 overflow-y-auto max-h-[460px]">
            {shops.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">No record</div>
            ) : (
              shops.map((s) => (
                <div key={s.shop_id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="font-medium text-neutral-900 truncate">{s.shop_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          s.effective_driver_mode === 'GCS'
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {s.effective_driver_mode}
                        {s.effective_driver_mode === 'GCS' && s.effective_gcs_bucket ? ` • ${s.effective_gcs_bucket}` : ''}
                      </span>
                      {s.override_driver_mode && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">Custom</span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      {s.file_count} files • {formatBytes(s.used_bytes)} used
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSelectScope('shop', s.shop_id)}
                      className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[11px] font-medium text-neutral-700 cursor-pointer"
                    >
                      Configure
                    </button>
                    {s.override_driver_mode && (
                      <button
                        type="button"
                        onClick={() => handleClearShopOverride(s.shop_id)}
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
      </div>
    </div>
  );
};
