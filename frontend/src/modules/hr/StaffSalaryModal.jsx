import React, { useEffect, useState } from 'react';
import { X, Wallet, Check } from 'lucide-react';
import { apiRequest } from '../../services/api.js';

const buildDefaults = (emp) => {
  const s = emp?.salary_structure || {};
  return {
    basic_pay: s.basic_pay ?? 0,
    hra: s.hra ?? 0,
    special_allowance: s.special_allowance ?? 0,
    overtime_rate: s.overtime_rate ?? 0,
    pf_enabled: s.pf_enabled !== undefined ? Boolean(s.pf_enabled) : true,
    pf_cap_applied: s.pf_cap_applied !== undefined ? Boolean(s.pf_cap_applied) : true,
    esi_enabled: s.esi_enabled !== undefined ? Boolean(s.esi_enabled) : true,
    pt_enabled: s.pt_enabled !== undefined ? Boolean(s.pt_enabled) : true,
    pt_amount: s.pt_amount ?? 200,
    tds_monthly: s.tds_monthly ?? 0,
    advance_emi_default: s.advance_emi_default ?? 0,
    uan_number: s.uan_number || '',
    esi_number: s.esi_number || '',
    pan_number: s.pan_number || '',
    bank_account: s.bank_account || '',
  };
};

export const StaffSalaryModal = ({ isOpen, onClose, employee, currency = '₹', onSaved }) => {
  const [form, setForm] = useState(() => buildDefaults(employee));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && employee) {
      setForm(buildDefaults(employee));
      setError('');
    }
  }, [isOpen, employee]);

  if (!isOpen || !employee) return null;

  const fixedGross =
    (Number(form.basic_pay) || 0) +
    (Number(form.hra) || 0) +
    (Number(form.special_allowance) || 0);
  const pfBase = form.pf_cap_applied ? Math.min(Number(form.basic_pay) || 0, 15000) : Number(form.basic_pay) || 0;
  const estPf = form.pf_enabled ? Math.round(pfBase * 0.12) : 0;
  const esiEligible = form.esi_enabled && fixedGross > 0 && fixedGross <= 21000;
  const estEsi = esiEligible ? Math.ceil(fixedGross * 0.0075) : 0;
  const estPt = form.pt_enabled && fixedGross > 0 ? Math.round(Number(form.pt_amount) || 0) : 0;
  const estNetFullMonth = Math.max(
    0,
    fixedGross - estPf - estEsi - estPt - (Number(form.tds_monthly) || 0) - (Number(form.advance_emi_default) || 0)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest(`/shops/current/hr-staff-salary/${encodeURIComponent(employee.staff_key)}`, {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      if (res.success) {
        if (onSaved) onSaved(employee.staff_key, res.structure);
        onClose();
      }
    } catch (err) {
      setError(err.message || 'Failed to save salary structure.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-neutral-200 shadow-2xl">
        <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">
                Indian Salary Structure — {employee.full_name}
              </h3>
              <p className="text-[11px] text-neutral-500">
                {employee.designation || 'Staff'} • {employee.mobile_number || 'No mobile'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>}

          {/* Earnings */}
          <div className="space-y-2.5">
            <h4 className="font-semibold text-neutral-800 uppercase tracking-wider text-[11px]">
              Monthly Earnings Master ({currency})
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Basic Pay *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={form.basic_pay}
                  onChange={(e) => setForm((p) => ({ ...p, basic_pay: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">HRA</label>
                <input
                  type="number"
                  min="0"
                  value={form.hra}
                  onChange={(e) => setForm((p) => ({ ...p, hra: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Conv. / Special Allow.</label>
                <input
                  type="number"
                  min="0"
                  value={form.special_allowance}
                  onChange={(e) => setForm((p) => ({ ...p, special_allowance: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">OT Rate ({currency}/hr)</label>
                <input
                  type="number"
                  min="0"
                  value={form.overtime_rate}
                  onChange={(e) => setForm((p) => ({ ...p, overtime_rate: e.target.value }))}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl font-mono"
                />
              </div>
            </div>
          </div>

          {/* Statutory Toggles */}
          <div className="space-y-3 pt-2 border-t border-neutral-100">
            <h4 className="font-semibold text-neutral-800 uppercase tracking-wider text-[11px]">
              Indian Statutory Deductions &amp; Caps
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                <label className="flex items-center justify-between font-medium text-neutral-800 cursor-pointer">
                  <span>EPF / PF Deduction (12% Basic)</span>
                  <input
                    type="checkbox"
                    checked={form.pf_enabled}
                    onChange={(e) => setForm((p) => ({ ...p, pf_enabled: e.target.checked }))}
                  />
                </label>
                <label className="flex items-center justify-between text-[11px] text-neutral-600 cursor-pointer">
                  <span>Cap PF wage ceiling at ₹15,000</span>
                  <input
                    type="checkbox"
                    disabled={!form.pf_enabled}
                    checked={form.pf_cap_applied}
                    onChange={(e) => setForm((p) => ({ ...p, pf_cap_applied: e.target.checked }))}
                  />
                </label>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                <label className="flex items-center justify-between font-medium text-neutral-800 cursor-pointer">
                  <span>ESI Applicable (0.75% Emp / 3.25% Er)</span>
                  <input
                    type="checkbox"
                    checked={form.esi_enabled}
                    onChange={(e) => setForm((p) => ({ ...p, esi_enabled: e.target.checked }))}
                  />
                </label>
                <div className="text-[11px] text-neutral-500">
                  {fixedGross > 21000
                    ? 'Gross exceeds ₹21,000 cap (ESI auto-exempt)'
                    : 'Eligible when Gross ≤ ₹21,000/mo'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.pt_enabled}
                    onChange={(e) => setForm((p) => ({ ...p, pt_enabled: e.target.checked }))}
                  />
                  <span>Professional Tax (PT)</span>
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={!form.pt_enabled}
                  value={form.pt_amount}
                  onChange={(e) => setForm((p) => ({ ...p, pt_amount: e.target.value }))}
                  className="w-24 px-2.5 py-1 border border-neutral-200 rounded-lg bg-white font-mono text-right"
                />
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Monthly TDS</label>
                  <input
                    type="number"
                    min="0"
                    value={form.tds_monthly}
                    onChange={(e) => setForm((p) => ({ ...p, tds_monthly: e.target.value }))}
                    className="w-full px-2.5 py-1 border border-neutral-200 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Advance / Loan EMI</label>
                  <input
                    type="number"
                    min="0"
                    value={form.advance_emi_default}
                    onChange={(e) => setForm((p) => ({ ...p, advance_emi_default: e.target.value }))}
                    className="w-full px-2.5 py-1 border border-neutral-200 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Statutory Identifiers */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-neutral-100">
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">UAN Number</label>
              <input
                type="text"
                value={form.uan_number}
                onChange={(e) => setForm((p) => ({ ...p, uan_number: e.target.value }))}
                placeholder="100xxxxxxxx"
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">ESIC IP No.</label>
              <input
                type="text"
                value={form.esi_number}
                onChange={(e) => setForm((p) => ({ ...p, esi_number: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">PAN</label>
              <input
                type="text"
                value={form.pan_number}
                onChange={(e) => setForm((p) => ({ ...p, pan_number: e.target.value.toUpperCase() }))}
                placeholder="ABCDE1234F"
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Bank Account</label>
              <input
                type="text"
                value={form.bank_account}
                onChange={(e) => setForm((p) => ({ ...p, bank_account: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Live Estimation Banner */}
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-amber-950">
            <div className="space-y-0.5">
              <div className="text-[11px]">
                Fixed Gross: <strong className="font-mono">{currency}{fixedGross.toLocaleString('en-IN')}</strong> • PF: {currency}{estPf} • ESI: {currency}{estEsi} • PT: {currency}{estPt}
              </div>
              <div className="text-[10px] text-amber-800">
                Full-month take-home estimate (actual monthly payroll pro-rates by Paid Days from Muster Roll).
              </div>
            </div>
            <div className="text-sm font-bold font-mono">
              Est. Net: {currency}{estNetFullMonth.toLocaleString('en-IN')}
            </div>
          </div>

          <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Salary Structure'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
