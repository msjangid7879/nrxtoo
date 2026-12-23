import React, { useEffect, useMemo, useState } from 'react';
import { X, Wrench } from 'lucide-react';
import { apiRequest } from '../../services/api.js';

const DEFAULT_DEPARTMENTS = [
  'Showroom / Sales',
  'Casting',
  'Setting',
  'Polishing',
  'CAD / Design',
  'QC / Testing',
  'Repair & Service',
  'Accounts / Admin',
  'Other',
];

export const ToolDepartmentModal = ({
  isOpen,
  onClose,
  mode = 'issue',
  toolItems = [],
  preselectedItem = null,
  onSuccess,
}) => {
  const [employees, setEmployees] = useState([]);
  const [balances, setBalances] = useState([]);
  const [department, setDepartment] = useState('Showroom / Sales');
  const [customDepartment, setCustomDepartment] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [filterByEmployee, setFilterByEmployee] = useState(false);
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const resolvedDepartment =
    department === 'Other' ? customDepartment.trim() : department;

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setQty('1');
    setNotes('');
    setItemId(preselectedItem?.id || toolItems[0]?.id || '');

    apiRequest('/inventory/tools/employees')
      .then((res) => {
        if (res.success && Array.isArray(res.employees)) {
          setEmployees(res.employees);
          if (res.employees[0]) {
            setEmployeeId((prev) => prev || res.employees[0].id);
          }
        }
      })
      .catch(() => {});

    if (mode === 'return') {
      apiRequest('/inventory/tools/register')
        .then((res) => {
          if (res.success) {
            const open = (res.balances || []).filter((b) => Number(b.remaining_balance || 0) > 0);
            setBalances(open);
            if (open[0]?.department && DEFAULT_DEPARTMENTS.includes(open[0].department)) {
              setDepartment(open[0].department);
            }
          }
        })
        .catch(() => {});
    }
  }, [isOpen, mode, preselectedItem]);

  const openToolsForDept = useMemo(() => {
    if (mode !== 'return') return [];
    return balances.filter((b) => {
      if (b.department !== resolvedDepartment) return false;
      if (filterByEmployee && employeeId && String(b.last_employee_id) !== String(employeeId)) {
        return false;
      }
      return Number(b.remaining_balance || 0) > 0;
    });
  }, [mode, balances, resolvedDepartment, filterByEmployee, employeeId]);

  useEffect(() => {
    if (!isOpen || mode !== 'return') return;
    if (openToolsForDept.length > 0) {
      if (!openToolsForDept.some((o) => String(o.item_id) === String(itemId))) {
        setItemId(openToolsForDept[0].item_id);
      }
    } else {
      setItemId('');
    }
  }, [isOpen, mode, openToolsForDept]);

  if (!isOpen) return null;

  const selectedEmp = employees.find((e) => String(e.id) === String(employeeId));
  const selectedTool = toolItems.find((t) => String(t.id) === String(itemId));
  const selectedOpenBal = openToolsForDept.find((o) => String(o.item_id) === String(itemId));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!resolvedDepartment) {
      setError('Please select or enter a department.');
      return;
    }
    if (!selectedEmp) {
      setError('Please select an employee.');
      return;
    }
    if (!itemId) {
      setError(mode === 'return' ? 'No open issued tool selected to return.' : 'Please select a tool.');
      return;
    }

    const numQty = Number(qty || 0);
    if (numQty <= 0) {
      setError('Quantity must be greater than zero.');
      return;
    }

    if (mode === 'return') {
      const maxOpen = Number(selectedOpenBal?.remaining_balance || 0);
      if (numQty > maxOpen) {
        setError(`Return quantity (${numQty}) exceeds open department balance (${maxOpen}).`);
        return;
      }
    }

    setLoading(true);
    setError('');
    try {
      const endpoint = mode === 'issue' ? '/inventory/tools/issue' : '/inventory/tools/return';
      await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          department: resolvedDepartment,
          employee_id: selectedEmp.id,
          employee_name: selectedEmp.full_name,
          employee_role: selectedEmp.role_tag || selectedEmp.role || '',
          item_id: itemId,
          qty: numQty,
          notes,
        }),
      });
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Operation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-700" />
            <h3 className="text-sm font-semibold text-neutral-900">
              {mode === 'issue' ? 'Issue Tool to Department' : 'Return Tool from Department'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Department *</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              >
                {DEFAULT_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            {department === 'Other' && (
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Custom Department *</label>
                <input
                  type="text"
                  value={customDepartment}
                  onChange={(e) => setCustomDepartment(e.target.value)}
                  placeholder="Enter department name"
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
                />
              </div>
            )}

            <div className={department === 'Other' ? 'sm:col-span-2' : ''}>
              <label className="block font-medium text-neutral-700 mb-1">
                Employee (incl. HODs) *
              </label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                required
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              >
                {employees.length === 0 ? (
                  <option value="">No active staff found</option>
                ) : (
                  employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} {emp.role_tag ? `(${emp.role_tag})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {mode === 'return' && (
            <label className="flex items-center gap-2 text-[11px] text-neutral-600 cursor-pointer">
              <input
                type="checkbox"
                checked={filterByEmployee}
                onChange={(e) => setFilterByEmployee(e.target.checked)}
                className="rounded border-neutral-300"
              />
              <span>Filter tools strictly to selected employee</span>
            </label>
          )}

          <div>
            <label className="block font-medium text-neutral-700 mb-1">Tool / Equipment *</label>
            {mode === 'issue' ? (
              <select
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                required
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              >
                {toolItems.length === 0 ? (
                  <option value="">No Tools & Equipment items available</option>
                ) : (
                  toolItems.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.sku}) — Stock: {t.current_stock}
                    </option>
                  ))
                )}
              </select>
            ) : openToolsForDept.length === 0 ? (
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-500">
                No issued tools pending return for {resolvedDepartment || 'this department'}.
              </div>
            ) : (
              <select
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                required
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              >
                {openToolsForDept.map((o) => (
                  <option key={o.item_id} value={o.item_id}>
                    {o.item_name} ({o.item_sku}) — Open Bal: {o.remaining_balance}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">
                Quantity *
                {mode === 'issue' && selectedTool ? ` (Avail: ${selectedTool.current_stock})` : ''}
                {mode === 'return' && selectedOpenBal ? ` (Open: ${selectedOpenBal.remaining_balance})` : ''}
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50 font-mono"
              />
            </div>

            <div>
              <label className="block font-medium text-neutral-700 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Condition / desk / remark"
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-neutral-50"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || (mode === 'return' && openToolsForDept.length === 0)}
              className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer disabled:opacity-40"
            >
              {loading ? 'Saving...' : mode === 'issue' ? 'Confirm Tool Issue' : 'Confirm Tool Return'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
