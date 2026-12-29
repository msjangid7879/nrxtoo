import React, { useEffect, useMemo, useState } from 'react';
import { QrCode, ArrowLeftRight, Coins, Check, RefreshCw, Lock } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { ScaleReadButton } from '../../components/ScaleReadButton.jsx';
import { useModulePermissions } from '../../hooks/usePermission.js';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { fetchAllShopMasters } from '../../utils/mastersClient.js';
import {
  DEFAULT_TRANSFER_LOCATIONS,
  getItemTransferState,
  getLocationLabel,
  validateLocationTransferRequest,
} from '../../utils/locationTransferUtils.js';

export const VAULT_LOCATIONS = DEFAULT_TRANSFER_LOCATIONS;

export const StockAuditPanel = ({ items = [], onRefresh }) => {
  const { canTab } = useModulePermissions('inventory');
  const canCreateAudit = canTab('STOCK_AUDIT', 'create');
  const [location, setLocation] = useState('ALL');
  const [sessionName, setSessionName] = useState(() => `Audit ${new Date().toLocaleDateString('en-IN')}`);
  const [scanCode, setScanCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState('');
  const [scannedMap, setScannedMap] = useState({});
  const [audits, setAudits] = useState([]);
  const [saving, setSaving] = useState(false);

  const loadAudits = async () => {
    try {
      const res = await apiRequest('/inventory/audits');
      if (res.success) setAudits(res.audits || []);
    } catch (_err) {
      // ignore
    }
  };

  useEffect(() => {
    loadAudits();
  }, []);

  const scopedItems = items.filter((it) =>
    location === 'ALL' ? true : (it.vault_location || 'MAIN_VAULT') === location
  );

  const handleScanSubmit = (e) => {
    e.preventDefault();
    const q = scanCode.trim().toLowerCase();
    if (!q) return;
    const match = scopedItems.find(
      (it) =>
        String(it.sku || '').toLowerCase() === q ||
        String(it.barcode_value || '').toLowerCase() === q ||
        String(it.rfid_tag_id || '').toLowerCase() === q ||
        String(it.huid_hallmark || '').toLowerCase() === q
    );
    if (!match) {
      setScanFeedback(`No item matched "${scanCode.trim()}" in ${location === 'ALL' ? 'vault' : location}.`);
      return;
    }
    setScannedMap((prev) => {
      const cur = prev[match.id] || {
        scanned_qty: 0,
        scanned_wt: Number(match.gross_weight || match.carat_weight || 0),
      };
      return {
        ...prev,
        [match.id]: {
          ...cur,
          scanned_qty: Number(cur.scanned_qty || 0) + 1,
        },
      };
    });
    setScanFeedback(`Scanned +1: ${match.name} (${match.sku})`);
    setScanCode('');
  };

  const handleSaveAudit = async () => {
    setSaving(true);
    try {
      const lines = scopedItems.map((it) => {
        const sc = scannedMap[it.id] || {};
        const expWt = Number(it.gross_weight || it.carat_weight || 0);
        return {
          item_id: it.id,
          sku: it.sku,
          name: it.name,
          expected_qty: Number(it.current_stock || 0),
          scanned_qty: Number(sc.scanned_qty || 0),
          expected_wt: expWt,
          scanned_wt: sc.scanned_wt !== undefined ? Number(sc.scanned_wt) : expWt,
        };
      });
      await apiRequest('/inventory/audits', {
        method: 'POST',
        body: JSON.stringify({ session_name: sessionName, location, lines }),
      });
      setScanFeedback('Stock audit session saved.');
      await loadAudits();
      if (onRefresh) onRefresh();
    } catch (err) {
      setScanFeedback(err.message || 'Failed to save audit.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-amber-700" />
              <span>Barcode / RFID Stock Audit Session</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Scan SKU, Barcode, RFID tag, or HUID to reconcile expected vs physical counts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs w-44"
              placeholder="Audit session name"
            />
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
            >
              <option value="ALL">All Locations</option>
              {VAULT_LOCATIONS.map((l) => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
            {canCreateAudit && (
              <button
                type="button"
                onClick={handleSaveAudit}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Audit Report'}</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleScanSubmit} className="flex flex-wrap items-center gap-2 pt-3 border-t border-neutral-100">
          <input
            type="text"
            value={scanCode}
            onChange={(e) => setScanCode(e.target.value)}
            placeholder="Scan or enter Barcode / RFID / SKU / HUID and press Enter..."
            className="flex-1 min-w-[240px] px-3.5 py-2 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-mono focus:outline-none focus:border-amber-700"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-medium cursor-pointer"
          >
            Scan Item
          </button>
          {scanFeedback && <span className="text-xs text-amber-800 font-medium">{scanFeedback}</span>}
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                <th className="py-3 px-4">Item / SKU</th>
                <th className="py-3 px-4">Tag / Location</th>
                <th className="py-3 px-4 text-right">Expected Qty</th>
                <th className="py-3 px-4 text-right">Scanned Qty</th>
                <th className="py-3 px-4 text-right">Variance Qty</th>
                <th className="py-3 px-4 text-right">Expected Wt</th>
                <th className="py-3 px-4 text-right">Scanned Wt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {scopedItems.map((it) => {
                const expQty = Number(it.current_stock || 0);
                const expWt = Number(it.gross_weight || it.carat_weight || 0);
                const sc = scannedMap[it.id] || { scanned_qty: 0, scanned_wt: expWt };
                const varQty = Number(sc.scanned_qty || 0) - expQty;
                return (
                  <tr key={it.id} className="hover:bg-neutral-50/60">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-neutral-900">{it.name}</div>
                      <div className="text-[11px] text-neutral-400 font-mono">{it.sku}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-neutral-500">
                      <div>{it.tag_type && it.tag_type !== 'NONE' ? `${it.tag_type}: ${it.barcode_value || it.rfid_tag_id || it.huid_hallmark || '—'}` : 'No Tag'}</div>
                      <div className="text-neutral-400">{it.vault_location || 'MAIN_VAULT'}</div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{expQty}</td>
                    <td className="py-2.5 px-4 text-right">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={sc.scanned_qty}
                        onChange={(e) =>
                          setScannedMap((p) => ({
                            ...p,
                            [it.id]: { ...sc, scanned_qty: e.target.value },
                          }))
                        }
                        className="w-20 px-2 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                      />
                    </td>
                    <td className={`py-2.5 px-4 text-right font-mono font-semibold ${varQty === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {varQty > 0 ? `+${varQty}` : varQty}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{expWt.toFixed(3)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          step="0.001"
                          value={sc.scanned_wt}
                          onChange={(e) =>
                            setScannedMap((p) => ({
                              ...p,
                              [it.id]: { ...sc, scanned_wt: e.target.value },
                            }))
                          }
                          className="w-24 px-2 py-1 border border-neutral-200 rounded-lg text-right font-mono"
                        />
                        <ScaleReadButton
                          currentValue={sc.scanned_wt}
                          onWeight={(w) =>
                            setScannedMap((p) => ({
                              ...p,
                              [it.id]: { ...sc, scanned_wt: w },
                            }))
                          }
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {audits.length > 0 && (
        <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Past Audit Sessions</h3>
          <div className="divide-y divide-neutral-100 text-xs">
            {audits.slice(0, 5).map((a) => (
              <div key={a.id} className="py-2 flex items-center justify-between">
                <div>
                  <span className="font-medium text-neutral-900">{a.session_name}</span>
                  <span className="text-neutral-400 ml-2">({a.location})</span>
                </div>
                <div className="font-mono text-neutral-600">
                  Exp: {a.total_expected_qty} • Scanned: {a.total_scanned_qty} • Var: {a.total_variance_qty}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const VaultTransferPanel = ({ items = [], onSuccess }) => {
  const { canTab } = useModulePermissions('inventory');
  const canCreateTransfer = canTab('VAULT_TRANSFERS', 'create');
  const [transfers, setTransfers] = useState([]);
  const [locationOptions, setLocationOptions] = useState(VAULT_LOCATIONS);
  const [itemId, setItemId] = useState(items[0]?.id || '');
  const [toLoc, setToLoc] = useState('');
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadTransfers = async () => {
    try {
      const res = await apiRequest('/inventory/transfers');
      if (res.success) setTransfers(res.transfers || []);
    } catch (_err) {
      // ignore
    }
  };

  useEffect(() => {
    loadTransfers();
    fetchAllShopMasters()
      .then((all) => {
        const dynamicLocs = (all || [])
          .filter(
            (m) =>
              m.module_key === 'inventory' &&
              m.master_type === 'vault_location' &&
              m.is_active !== false
          )
          .map((m) => ({
            id: String(m.code || '').toUpperCase().trim(),
            label: m.label || m.code,
          }))
          .filter((l) => l.id);
        if (dynamicLocs.length > 0) {
          const mergedMap = new Map(VAULT_LOCATIONS.map((d) => [d.id, d]));
          for (const d of dynamicLocs) {
            mergedMap.set(d.id, d);
          }
          setLocationOptions(Array.from(mergedMap.values()));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if ((!itemId || !items.some((it) => it.id === itemId)) && items[0]?.id) {
      setItemId(items[0].id);
    }
  }, [items, itemId]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === itemId) || null,
    [items, itemId]
  );

  const transferState = useMemo(() => getItemTransferState(selectedItem), [selectedItem]);
  const actualFromLoc = transferState.fromLocation;
  const availableBalance = transferState.availableBalance;
  const fromLabel = actualFromLoc ? getLocationLabel(actualFromLoc, locationOptions) : '—';

  const destinationOptions = useMemo(
    () => locationOptions.filter((l) => l.id !== actualFromLoc),
    [locationOptions, actualFromLoc]
  );

  // Keep destination valid whenever selected item's source location changes
  useEffect(() => {
    if (actualFromLoc && toLoc === actualFromLoc) {
      setToLoc('');
    }
  }, [actualFromLoc, toLoc]);

  const liveValidation = useMemo(() => {
    if (!selectedItem) {
      return { ok: false, message: 'Select an inventory item first.' };
    }
    if (!toLoc) {
      return { ok: false, message: '' };
    }
    return validateLocationTransferRequest({
      item: selectedItem,
      requestedFromLocation: actualFromLoc,
      toLocation: toLoc,
      qty: Number(qty),
    });
  }, [selectedItem, actualFromLoc, toLoc, qty]);

  const handleTransfer = async (e) => {
    e.preventDefault();
    setError('');
    if (!selectedItem) {
      setError('Select an inventory item first.');
      return;
    }
    const clientCheck = validateLocationTransferRequest({
      item: selectedItem,
      requestedFromLocation: actualFromLoc,
      toLocation: toLoc,
      qty: Number(qty),
    });
    if (!clientCheck.ok) {
      setError(clientCheck.message);
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/inventory/transfers', {
        method: 'POST',
        body: JSON.stringify({
          item_id: itemId,
          from_location: actualFromLoc,
          to_location: toLoc,
          qty: clientCheck.qty,
          notes,
        }),
      });
      setNotes('');
      setToLoc('');
      setQty('1');
      await loadTransfers();
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.message || 'Location transfer failed.');
    } finally {
      setSaving(false);
    }
  };

  const canSubmit =
    Boolean(selectedItem) &&
    Boolean(actualFromLoc) &&
    Boolean(toLoc) &&
    toLoc !== actualFromLoc &&
    availableBalance > 0 &&
    Number(qty) > 0 &&
    Number(qty) <= availableBalance &&
    !saving;

  return (
    <div className="space-y-4">
      {canCreateTransfer && (
        <form onSubmit={handleTransfer} className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-amber-700" />
                <span>Location Transfers</span>
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Move stock exclusively out of the selected item&apos;s locked current location with paired TRANSFER_OUT / TRANSFER_IN audit entries.
              </p>
            </div>
            <button type="button" onClick={loadTransfers} className="p-2 text-neutral-400 hover:text-neutral-800 cursor-pointer" title="Refresh Location Transfers">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {error && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}
          {!error && toLoc && !liveValidation.ok && liveValidation.message && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">{liveValidation.message}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="lg:col-span-2">
              <label className="block font-medium text-neutral-700 mb-1">Inventory Item *</label>
              <select
                value={itemId}
                onChange={(e) => {
                  setItemId(e.target.value);
                  setError('');
                }}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              >
                {items.map((it) => {
                  const st = getItemTransferState(it);
                  return (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.sku}) — {getLocationLabel(st.fromLocation, locationOptions)} ({st.availableBalance} {it.unit || 'pcs'})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                From <span className="text-[10px] text-amber-800 font-semibold">(Auto-Locked)</span>
              </label>
              <div
                aria-label="Locked source location"
                className="w-full px-3 py-2 border border-amber-200 bg-amber-50/70 rounded-xl text-neutral-900 flex items-center justify-between gap-2 select-none"
                title="Automatically locked to the selected item's current location"
              >
                <span className="font-medium truncate">{fromLabel}</span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold shrink-0">
                  <Lock className="w-2.5 h-2.5" />
                  <span>Locked</span>
                </span>
              </div>
              <input type="hidden" value={actualFromLoc} readOnly />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">To Destination *</label>
              <select
                value={toLoc}
                onChange={(e) => {
                  setToLoc(e.target.value);
                  setError('');
                }}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              >
                <option value="">Select destination...</option>
                {destinationOptions.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Qty *{' '}
                {selectedItem && (
                  <span className={`text-[10px] font-mono ${availableBalance > 0 ? 'text-neutral-500' : 'text-rose-600'}`}>
                    (Max: {availableBalance} {selectedItem.unit || 'pcs'})
                  </span>
                )}
              </label>
              <input
                type="number"
                min="0.01"
                max={availableBalance > 0 ? availableBalance : undefined}
                step="any"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value);
                  setError('');
                }}
                disabled={!selectedItem || availableBalance <= 0}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 font-mono disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Transfer notes / custodian..."
              className="flex-1 min-w-[220px] px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 text-xs"
            />
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Transferring...' : 'Execute Location Transfer'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-100 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-neutral-900 uppercase tracking-wider">
            Location Transfers Register
          </h3>
          <span className="text-[11px] font-mono text-neutral-500">{transfers.length} entry(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Item / SKU</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Counterparty</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {transfers.length === 0 ? (
                <tr><td colSpan={8} className="py-10 text-center text-neutral-400">No location transfers recorded yet.</td></tr>
              ) : (
                transfers.map((t) => (
                  <tr key={t.id} className="hover:bg-neutral-50">
                    <td className="py-2.5 px-4 text-neutral-500">{t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : '—'}</td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${t.movement_type === 'TRANSFER_IN' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                        {t.movement_type}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-neutral-900">{t.item_name} <span className="text-neutral-400 font-mono">({t.item_sku})</span></td>
                    <td className="py-2.5 px-4">{getLocationLabel(t.location, locationOptions)}</td>
                    <td className="py-2.5 px-4 text-neutral-500">{getLocationLabel(t.counterparty_location, locationOptions)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">{t.qty}</td>
                    <td className="py-2.5 px-4 text-neutral-500">{t.notes || '—'}</td>
                    <td className="py-2.5 px-4">
                      <AuditBadge variant="table" record={t} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const OldGoldExchangePanel = ({ currency = '₹' }) => {
  const { canTab } = useModulePermissions('inventory');
  const canCreateOldGold = canTab('OLD_GOLD', 'create');
  const canUpdateOldGold = canTab('OLD_GOLD', 'update');
  const [records, setRecords] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [form, setForm] = useState({
    customer_name: '',
    customer_phone: '',
    customer_ref: '',
    item_description: '',
    gross_wt: '',
    tested_purity: '91.6',
    rate_per_g: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const loadRecords = async () => {
    try {
      const qs = statusFilter !== 'ALL' ? `?status=${statusFilter}` : '';
      const res = await apiRequest(`/inventory/old-gold${qs}`);
      if (res.success) setRecords(res.records || []);
    } catch (_err) {
      // ignore
    }
  };

  useEffect(() => {
    loadRecords();
  }, [statusFilter]);

  const estFineWt = ((Number(form.gross_wt || 0) * Number(form.tested_purity || 0)) / 100).toFixed(3);
  const estValue = (Number(estFineWt) * Number(form.rate_per_g || 0)).toFixed(2);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/inventory/old-gold', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          estimated_fine_wt: Number(estFineWt),
          exchange_value: Number(estValue),
        }),
      });
      setForm({
        customer_name: '',
        customer_phone: '',
        customer_ref: '',
        item_description: '',
        gross_wt: '',
        tested_purity: '91.6',
        rate_per_g: '',
        notes: '',
      });
      await loadRecords();
    } catch (err) {
      alert(err.message || 'Failed to record Old Gold intake.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await apiRequest(`/inventory/old-gold/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadRecords();
    } catch (err) {
      alert(err.message || 'Failed to update status.');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <Coins className="w-4 h-4 text-amber-700" />
              <span>Old Gold Exchange Intake (Isolated Bucket)</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Separate from fresh Jewellery inventory. Track tested touch, estimated fine gold, and refinery status.
            </p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="IN_VAULT">IN_VAULT</option>
            <option value="SENT_TO_REFINERY">SENT_TO_REFINERY</option>
            <option value="CONSUMED">CONSUMED</option>
          </select>
        </div>

        {canCreateOldGold && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input required placeholder="Customer Name *" value={form.customer_name} onChange={(e) => setForm((p) => ({ ...p, customer_name: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50" />
              <input placeholder="Customer Phone / Ref" value={form.customer_phone} onChange={(e) => setForm((p) => ({ ...p, customer_phone: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50" />
              <input required placeholder="Old Gold Item Description *" value={form.item_description} onChange={(e) => setForm((p) => ({ ...p, item_description: e.target.value }))} className="sm:col-span-2 px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50" />
              <input required type="number" step="0.001" placeholder="Gross Wt (g) *" value={form.gross_wt} onChange={(e) => setForm((p) => ({ ...p, gross_wt: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 font-mono" />
              <input required type="number" step="0.01" placeholder="Tested Purity % *" value={form.tested_purity} onChange={(e) => setForm((p) => ({ ...p, tested_purity: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 font-mono" />
              <input type="number" step="0.01" placeholder={`Rate/g (${currency})`} value={form.rate_per_g} onChange={(e) => setForm((p) => ({ ...p, rate_per_g: e.target.value }))} className="px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 font-mono" />
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-mono flex items-center justify-between">
                <span>Fine: {estFineWt}g</span>
                <span>{currency}{Number(estValue).toLocaleString()}</span>
              </div>
            </div>

            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer">
              {saving ? 'Recording...' : 'Record Old Gold Exchange'}
            </button>
          </>
        )}
      </form>

      <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4 text-right">Gross Wt</th>
                <th className="py-3 px-4 text-right">Touch %</th>
                <th className="py-3 px-4 text-right">Fine Wt</th>
                <th className="py-3 px-4 text-right">Value</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Audit</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {records.length === 0 ? (
                <tr><td colSpan={10} className="py-10 text-center text-neutral-400">No Old Gold exchange records yet.</td></tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50">
                    <td className="py-2.5 px-4 text-neutral-500">{r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : '—'}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-neutral-900">{r.customer_name}</div>
                      <div className="text-[11px] text-neutral-400">{r.customer_phone || r.customer_ref || '—'}</div>
                    </td>
                    <td className="py-2.5 px-4 text-neutral-800">{r.item_description}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{Number(r.gross_wt).toFixed(3)}g</td>
                    <td className="py-2.5 px-4 text-right font-mono">{Number(r.tested_purity).toFixed(2)}%</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-amber-800">{Number(r.estimated_fine_wt).toFixed(3)}g</td>
                    <td className="py-2.5 px-4 text-right font-mono">{currency}{Number(r.exchange_value || 0).toLocaleString()}</td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-semibold">
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <AuditBadge variant="table" record={r} />
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-1">
                      {canUpdateOldGold && r.status !== 'SENT_TO_REFINERY' && (
                        <button type="button" onClick={() => handleStatusChange(r.id, 'SENT_TO_REFINERY')} className="px-2 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-[11px] cursor-pointer">
                          Refinery
                        </button>
                      )}
                      {canUpdateOldGold && r.status !== 'CONSUMED' && (
                        <button type="button" onClick={() => handleStatusChange(r.id, 'CONSUMED')} className="px-2 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-[11px] cursor-pointer">
                          Consume
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
