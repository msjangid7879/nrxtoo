import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Fingerprint,
  Laptop,
  Loader2,
  RefreshCw,
  ScanFace,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';

const BRAND_OPTIONS = [
  {
    value: 'ZKTeco',
    label: 'ZKTeco',
    models: ['K40 Pro (Fingerprint)', 'MB160 (Face + Finger)', 'SpeedFace V5L', 'iClock 880', 'Other ZKTeco Model'],
  },
  {
    value: 'eSSL',
    label: 'eSSL',
    models: ['X990 (Fingerprint)', 'AiFace-Mars (Face)', 'Identix K30 Pro', 'uFace 800', 'Other eSSL Model'],
  },
  {
    value: 'BioMax',
    label: 'BioMax',
    models: ['N-WL20 (WiFi Finger)', 'BioMax SmartFace', 'BM-550', 'Other BioMax Model'],
  },
  {
    value: 'Hikvision',
    label: 'Hikvision',
    models: ['DS-K1T341 (Face Terminal)', 'DS-K1A8503 (Fingerprint)', 'MinMoe Value Series', 'Other Hikvision Model'],
  },
  {
    value: 'Matrix',
    label: 'Matrix',
    models: ['COSEC VEGA FAX', 'COSEC ARGO FACE', 'COSEC DOOR FOM', 'Other Matrix Model'],
  },
  {
    value: 'CP Plus',
    label: 'CP Plus',
    models: ['CP-VTA-T2324 (Face)', 'CP-BTA-F101 (Finger)', 'Other CP Plus Model'],
  },
  {
    value: 'Generic / Other Brand',
    label: 'Generic / Other Brand',
    models: ['Cloud ADMS / IClock Device', 'LAN TCP/IP Terminal', 'USB / Desktop Sync'],
  },
];

const BRAND_BADGES = ['Matrix', 'ZKTeco', 'eSSL', 'BioMax', 'Hikvision', 'CP Plus'];

const formatLastPunchTime = (ts) => {
  if (!ts) return 'Awaiting first punch';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Awaiting first punch';
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diffSec < 60 && diffSec >= 0) return 'Just now';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const ToggleSwitch = ({ checked, disabled, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={Boolean(checked)}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
      checked ? 'bg-blue-600' : 'bg-neutral-300'
    }`}
  >
    <span
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
        checked ? 'translate-x-4.5' : 'translate-x-1'
      }`}
      style={{ transform: checked ? 'translateX(18px)' : 'translateX(3px)' }}
    />
  </button>
);

export const HrBiometricSection = ({ canManage = true, onOpenDirectory = null }) => {
  const [loading, setLoading] = useState(true);
  const [companyId, setCompanyId] = useState('');
  const [devices, setDevices] = useState([]);
  const [settings, setSettings] = useState({
    auto_match_employee_id: true,
    auto_sync_attendance_payroll: true,
    send_whatsapp_app_notification: false,
  });
  const [stream, setStream] = useState({
    today_staff_synced: 0,
    total_staff: 0,
    total_punches_today: 0,
    matched_punches_today: 0,
    matching_success_rate: null,
    last_punch_at: null,
    recent_punches: [],
  });

  // 4-Card Wizard state
  const [brand, setBrand] = useState('ZKTeco');
  const [model, setModel] = useState('K40 Pro (Fingerprint)');
  const [deviceName, setDeviceName] = useState('');
  const [ipOrSerial, setIpOrSerial] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkStatus, setLinkStatus] = useState(null); // { type: 'success' | 'error', text: string }

  // Actions state
  const [syncingDeviceId, setSyncingDeviceId] = useState(null);
  const [syncFeedback, setSyncFeedback] = useState('');
  const [savingRuleKey, setSavingRuleKey] = useState(null);
  const [showDesktopBanner, setShowDesktopBanner] = useState(true);
  const [downloadNote, setDownloadNote] = useState('');

  const selectedBrandEntry = BRAND_OPTIONS.find((b) => b.value === brand) || BRAND_OPTIONS[0];

  const loadOverview = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/hr/biometric/overview');
      if (res.success) {
        setCompanyId(res.company_id || '');
        setDevices(res.devices || []);
        if (res.settings) setSettings(res.settings);
        if (res.stream) setStream(res.stream);
      }
    } catch (err) {
      if (!silent) {
        setLinkStatus({ type: 'error', text: err.message || 'Unable to load biometric devices.' });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleBrandChange = (nextBrand) => {
    setBrand(nextBrand);
    const found = BRAND_OPTIONS.find((b) => b.value === nextBrand);
    setModel(found?.models?.[0] || '');
    setLinkStatus(null);
  };

  const handleTestAndLink = async () => {
    if (!ipOrSerial.trim()) {
      setLinkStatus({
        type: 'error',
        text: 'Enter the Machine IP or Serial No. from the machine sticker or screen.',
      });
      return;
    }

    setLinking(true);
    setLinkStatus(null);
    try {
      const inferredType = /face/i.test(`${brand} ${model}`) ? 'Face' : 'Fingerprint';
      const res = await apiRequest('/hr/biometric/test-link', {
        method: 'POST',
        body: JSON.stringify({
          brand,
          model,
          device_name: deviceName.trim(),
          ip_or_serial: ipOrSerial.trim(),
          device_type: inferredType,
        }),
      });
      if (res.success) {
        setLinkStatus({
          type: 'success',
          text: res.message || 'Connected Successfully',
        });
        setIpOrSerial('');
        setDeviceName('');
        await loadOverview({ silent: true });
      }
    } catch (err) {
      setLinkStatus({
        type: 'error',
        text: err.message || 'Could not connect machine. Please verify IP / Serial No.',
      });
    } finally {
      setLinking(false);
    }
  };

  const handleSyncNow = async (device) => {
    setSyncingDeviceId(device.id);
    setSyncFeedback('');
    try {
      const res = await apiRequest(`/hr/biometric/devices/${device.id}/sync`, {
        method: 'POST',
      });
      if (res.success) {
        if (res.device) {
          setDevices((prev) => prev.map((d) => (d.id === device.id ? res.device : d)));
        }
        if (res.stream) setStream(res.stream);
        setSyncFeedback(res.message || `${device.device_name} synced.`);
      }
    } catch (err) {
      setSyncFeedback(err.message || 'Sync failed. Please retry.');
    } finally {
      setSyncingDeviceId(null);
    }
  };

  const handleRemoveDevice = async (device) => {
    try {
      const res = await apiRequest(`/hr/biometric/devices/${device.id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setDevices((prev) => prev.filter((d) => d.id !== device.id));
        setSyncFeedback(`${device.device_name} removed.`);
      }
    } catch (err) {
      setSyncFeedback(err.message || 'Failed to remove device.');
    }
  };

  const handleToggleRule = async (fieldKey, nextVal) => {
    const previous = { ...settings };
    setSettings((prev) => ({ ...prev, [fieldKey]: nextVal }));
    setSavingRuleKey(fieldKey);
    try {
      const res = await apiRequest('/hr/biometric/settings', {
        method: 'PUT',
        body: JSON.stringify({ [fieldKey]: nextVal }),
      });
      if (res.success && res.settings) {
        setSettings(res.settings);
      }
    } catch (err) {
      setSettings(previous);
      setSyncFeedback(err.message || 'Failed to update rule.');
    } finally {
      setSavingRuleKey(null);
    }
  };

  const successRateDisplay =
    stream.matching_success_rate !== null && stream.matching_success_rate !== undefined
      ? `${stream.matching_success_rate}%`
      : '100%';

  return (
    <div className="space-y-5">
      {/* A. TOP INFO BANNER */}
      <section className="bg-white rounded-2xl border border-neutral-200 px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-neutral-900 tracking-tight">
              Device &amp; Attendance Sync Hub
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 mt-0.5">
              Connect any biometric, fingerprint, or face recognition machine in 1 click (No technical coding required)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-medium">
            <Wifi className="w-3.5 h-3.5" />
            <span>{devices.length} Machine{devices.length === 1 ? '' : 's'} Linked</span>
          </span>
        </div>
      </section>

      {/* B. ADD & MANAGE BIOMETRIC DEVICES (4-CARD HORIZONTAL WIZARD) */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Auto-Detect / Any Brand */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              <Sparkles className="w-3 h-3" />
              <span>All Brands Supported</span>
            </span>
            <h2 className="text-sm font-semibold text-neutral-900 leading-snug">
              Connect New Machine (Auto-Detect / Any Brand)
            </h2>
            <p className="text-xs text-neutral-500">
              Works with cloud-push (ADMS/IClock) and local LAN biometric terminals.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {BRAND_BADGES.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => handleBrandChange(b)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  brand === b
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-blue-50 hover:border-blue-200'
                }`}
              >
                {b}
              </button>
            ))}
            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-50 text-neutral-500 border border-neutral-200">
              + More
            </span>
          </div>
        </div>

        {/* Card 2: Step 1 - Choose Brand & Model */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                Step 1
              </span>
              <span className="text-[11px] text-neutral-400">Hardware</span>
            </div>
            <h2 className="text-sm font-semibold text-neutral-900">Choose Brand &amp; Model</h2>
            <div className="space-y-2">
              <select
                value={brand}
                onChange={(e) => handleBrandChange(e.target.value)}
                disabled={!canManage}
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-800 focus:outline-none focus:border-blue-500"
              >
                {BRAND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                disabled={!canManage}
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-700 focus:outline-none focus:border-blue-500"
              >
                {selectedBrandEntry.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <input
            type="text"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            disabled={!canManage}
            placeholder="Location label (e.g. Front Office)"
            className="w-full px-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-xl text-neutral-700 placeholder:text-neutral-400 focus:outline-none focus:bg-white focus:border-blue-500"
          />
        </div>

        {/* Card 3: Step 2 - Enter Machine IP / Serial No. */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                Step 2
              </span>
              <span className="text-[11px] text-neutral-400">Identifier</span>
            </div>
            <h2 className="text-sm font-semibold text-neutral-900">Enter Machine IP / Serial No.</h2>
            <input
              type="text"
              value={ipOrSerial}
              onChange={(e) => {
                setIpOrSerial(e.target.value);
                if (linkStatus) setLinkStatus(null);
              }}
              disabled={!canManage}
              placeholder="e.g. 192.168.1.201 or ZK-884920"
              className="w-full px-3 py-2.5 text-xs font-mono bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-blue-500"
            />
          </div>
          <p className="text-[11px] text-neutral-500 leading-relaxed">
            Found on your machine&apos;s back sticker or screen
          </p>
        </div>

        {/* Card 4: Step 3 - Click Test & Link */}
        <div className="bg-white rounded-2xl border border-neutral-200 p-5 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600">
                Step 3
              </span>
              <span className="text-[11px] text-neutral-400">1-Click Setup</span>
            </div>
            <h2 className="text-sm font-semibold text-neutral-900">Click Test &amp; Link</h2>
            <button
              type="button"
              onClick={handleTestAndLink}
              disabled={!canManage || linking}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {linking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Testing Connection...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Test Connection &amp; Link</span>
                </>
              )}
            </button>
          </div>

          <div className="min-h-[28px] flex items-center">
            {linkStatus ? (
              <p
                className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                  linkStatus.type === 'success' ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {linkStatus.type === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{linkStatus.text}</span>
              </p>
            ) : (
              <p className="text-[11px] text-neutral-400">
                Auto-detects push protocol &amp; saves for this company.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* C. BOTTOM TWO-COLUMN SECTION */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Active Devices + Desktop Cloud Sync App Banner */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Active Devices</h2>
                <p className="text-xs text-neutral-500">
                  Connected machines synced exclusively to this company
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenDirectory && onOpenDirectory()}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Directory</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {syncFeedback && (
              <div className="px-5 py-2.5 bg-blue-50/70 border-b border-blue-100 text-xs text-blue-800 flex items-center justify-between">
                <span>{syncFeedback}</span>
                <button
                  type="button"
                  onClick={() => setSyncFeedback('')}
                  className="text-blue-500 hover:text-blue-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {loading ? (
              <div className="py-12 text-center text-xs text-neutral-400 inline-flex items-center justify-center w-full gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading connected machines...</span>
              </div>
            ) : devices.length === 0 ? (
              <div className="py-10 px-6 text-center space-y-1.5">
                <p className="text-xs font-medium text-neutral-700">No biometric devices connected yet</p>
                <p className="text-[11px] text-neutral-400">
                  Select your brand, enter the IP or Serial No. above, and click &ldquo;Test Connection &amp; Link&rdquo;.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {devices.map((dev) => {
                  const isFace = /face/i.test(`${dev.device_type} ${dev.model}`);
                  const isSyncing = syncingDeviceId === dev.id;
                  return (
                    <div
                      key={dev.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50/60 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                          {isFace ? (
                            <ScanFace className="w-5 h-5" />
                          ) : (
                            <Fingerprint className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-neutral-900 truncate">
                              {dev.device_name}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>{dev.status || 'Live Syncing'}</span>
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-600 truncate">
                            {dev.brand}
                            {dev.model ? ` • ${dev.model}` : ''}
                            <span className="text-neutral-300 mx-1.5">•</span>
                            <span className="font-mono text-neutral-500">{dev.ip_or_serial}</span>
                          </p>
                          <p className="text-[11px] text-neutral-400">
                            Last punch received: <span className="text-neutral-600">{formatLastPunchTime(dev.last_sync_at)}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleSyncNow(dev)}
                          disabled={!canManage || isSyncing}
                          className="px-3 py-1.5 rounded-xl bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isSyncing ? 'animate-spin' : ''}`} />
                          <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDevice(dev)}
                            title="Unlink machine"
                            className="p-1.5 rounded-xl text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop Cloud Sync App Banner */}
          {showDesktopBanner && (
            <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative">
              <button
                type="button"
                aria-label="Dismiss Desktop Sync banner"
                onClick={() => setShowDesktopBanner(false)}
                className="absolute top-3 right-3 p-1 rounded-lg text-blue-500 hover:text-blue-700 hover:bg-blue-100/70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-start gap-3 pr-6">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Laptop className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-blue-950">Desktop Cloud Sync App</p>
                  <p className="text-xs text-blue-800/90 leading-relaxed">
                    Using local LAN machine? Download 1-Click Sync Utility (Windows/Mac) — Runs in background, automatically pushes punches to nrxtoo Cloud.
                  </p>
                  {downloadNote && (
                    <p className="text-[11px] font-medium text-blue-700 pt-1">{downloadNote}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDownloadNote(
                    `Sync Utility installer placeholder ready (Windows/Mac). Company Sync ID: ${companyId || 'Active Company'}`
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Utility</span>
              </button>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Attendance Matching Rule + Live Punch Stream */}
        <div className="lg:col-span-5 space-y-4">
          {/* Attendance Matching Rule (Zero-Config) */}
          <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Attendance Matching Rule (Zero-Config)
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Saved automatically per company for hands-free daily attendance
              </p>
            </div>

            <div className="divide-y divide-neutral-100">
              <div className="py-3 first:pt-0 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-neutral-800">
                    Enable Face / Fingerprint Auto-Match with Employee ID
                  </p>
                  <p className="text-[11px] text-neutral-400">
                    Automatically matches biometric IDs, staff codes, or phone numbers.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.auto_match_employee_id}
                  disabled={!canManage || savingRuleKey === 'auto_match_employee_id'}
                  onChange={(val) => handleToggleRule('auto_match_employee_id', val)}
                  label="Enable Face / Fingerprint Auto-Match with Employee ID"
                />
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-neutral-800">
                    Auto-sync live punches with Attendance &amp; Payroll Module
                  </p>
                  <p className="text-[11px] text-neutral-400">
                    Updates daily Check-In, Check-Out, late marks &amp; muster roll live.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.auto_sync_attendance_payroll}
                  disabled={!canManage || savingRuleKey === 'auto_sync_attendance_payroll'}
                  onChange={(val) => handleToggleRule('auto_sync_attendance_payroll', val)}
                  label="Auto-sync live punches with Attendance and Payroll Module"
                />
              </div>

              <div className="py-3 last:pb-0 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-neutral-800">
                    Send WhatsApp/App notification on punch-in
                  </p>
                  <p className="text-[11px] text-neutral-400">
                    Notifies staff / HR when a morning punch-in is recorded.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.send_whatsapp_app_notification}
                  disabled={!canManage || savingRuleKey === 'send_whatsapp_app_notification'}
                  onChange={(val) => handleToggleRule('send_whatsapp_app_notification', val)}
                  label="Send WhatsApp/App notification on punch-in"
                />
              </div>
            </div>
          </div>

          {/* Live Punch Stream Status Box (Soft Green Highlight) */}
          <div className="bg-emerald-50/75 border border-emerald-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-emerald-950">Live Punch Stream</h2>
                  <p className="text-[11px] text-emerald-700">Real-time sync summary for today</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadOverview({ silent: true })}
                title="Refresh stream"
                className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white/90 rounded-xl border border-emerald-200/80 p-3">
                <p className="text-[11px] text-emerald-800/80 font-medium">Staff Synced Today</p>
                <p className="text-lg font-bold text-emerald-950 mt-0.5 font-mono">
                  {stream.today_staff_synced}
                  {stream.total_staff > 0 && (
                    <span className="text-xs font-normal text-emerald-700"> / {stream.total_staff}</span>
                  )}
                </p>
              </div>
              <div className="bg-white/90 rounded-xl border border-emerald-200/80 p-3">
                <p className="text-[11px] text-emerald-800/80 font-medium">Matching Success Rate</p>
                <p className="text-lg font-bold text-emerald-700 mt-0.5 font-mono">
                  {successRateDisplay}
                </p>
              </div>
            </div>

            <div className="bg-white/80 rounded-xl border border-emerald-200/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-emerald-900 font-medium">
                <span>Recent Punches ({stream.total_punches_today || 0} today)</span>
                <span className="text-emerald-700">{formatLastPunchTime(stream.last_punch_at)}</span>
              </div>

              {!stream.recent_punches || stream.recent_punches.length === 0 ? (
                <p className="text-[11px] text-emerald-800/70 py-1">
                  Stream ready — incoming punches from linked devices will appear here automatically.
                </p>
              ) : (
                <div className="divide-y divide-emerald-100 max-h-44 overflow-y-auto">
                  {stream.recent_punches.slice(0, 5).map((p) => (
                    <div key={p.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-semibold text-neutral-800 truncate block">
                          {p.staff_name || `ID: ${p.employee_biometric_id}`}
                        </span>
                        <span className="text-[10px] text-neutral-500">
                          {p.punch_type || 'AUTO'} • {formatLastPunchTime(p.punch_time)}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                          p.matched
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {p.matched ? 'Matched' : 'Unmatched'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
