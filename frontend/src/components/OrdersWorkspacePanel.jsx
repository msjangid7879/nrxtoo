import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Tags,
  Edit3,
  Trash2,
  ClipboardList,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { JewelleryOrderForm } from './JewelleryOrderForm.jsx';
import { printJewelleryOrder, printOrderTagList } from '../utils/printDocument.js';
import { AuditBadge } from './AuditBadge.jsx';

export const OrdersWorkspacePanel = ({
  sourceModule = 'production',
  activeShop = null,
  currentUser = null,
  canRevealNames = false,
  canCreate = true,
  canUpdate = true,
  canDelete = false,
  preselectedClient = null,
  initialOrderSku = '',
  initialClientCode = '',
  openFormOnMount = false,
  onOrderChanged,
}) => {
  const currencySym = activeShop?.currency_symbol || '₹';
  const [bootstrap, setBootstrap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [formOpen, setFormOpen] = useState(Boolean(openFormOnMount || preselectedClient || initialOrderSku));
  const [editingOrder, setEditingOrder] = useState(null);
  const [activePreselectedClient, setActivePreselectedClient] = useState(preselectedClient);
  const [activeInitialSku, setActiveInitialSku] = useState(initialOrderSku);
  const [feedback, setFeedback] = useState('');

  const loadBootstrap = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/orders/bootstrap');
      if (res.success) {
        setBootstrap(res);
      }
    } catch {
      // ignore if user lacks read permission
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (preselectedClient) {
      setActivePreselectedClient(preselectedClient);
      setEditingOrder(null);
      setFormOpen(true);
    }
  }, [preselectedClient]);

  useEffect(() => {
    if (initialOrderSku) {
      setActiveInitialSku(initialOrderSku);
      setEditingOrder(null);
      setFormOpen(true);
    }
    if (initialClientCode && Array.isArray(bootstrap?.clients)) {
      const matched = bootstrap.clients.find(
        (c) => String(c.client_code || '').toUpperCase() === String(initialClientCode).toUpperCase()
      );
      if (matched) setActivePreselectedClient(matched);
    }
  }, [initialOrderSku, initialClientCode, bootstrap?.clients]);

  const notify = (msg) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const orders = bootstrap?.orders || [];

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (typeFilter !== 'ALL' && o.order_type !== typeFilter) return false;
      if (!q) return true;
      const itemSkus = (o.items || []).map((i) => `${i.sku} ${i.design_no || ''} ${i.item_name || ''}`).join(' ');
      const clientText = `${o.client_code || ''} ${canRevealNames ? o.client_name || '' : ''}`;
      return `${o.order_no} ${clientText} ${o.ref_no || ''} ${o.po_no || ''} ${itemSkus}`.toLowerCase().includes(q);
    });
  }, [orders, search, typeFilter, canRevealNames]);

  const formatClientCol = (ord) => {
    if (ord.order_type === 'Stock') return 'STOCK';
    if (canRevealNames && ord.client_name) {
      return ord.client_code && ord.client_code !== ord.client_name
        ? `${ord.client_code} (${ord.client_name})`
        : ord.client_name;
    }
    return ord.client_code || '—';
  };

  const handleDeleteRow = async (ord) => {
    if (!canDelete) return;
    if (!window.confirm(`Delete Order #${ord.order_no}?`)) return;
    try {
      const res = await apiRequest(`/orders/${ord.id}`, { method: 'DELETE' });
      if (res.success) {
        await loadBootstrap();
        onOrderChanged?.();
        notify(`Order #${ord.order_no} deleted.`);
      }
    } catch (err) {
      notify(err.message || 'Failed to delete order.');
    }
  };

  if (formOpen) {
    return (
      <div className="space-y-4">
        <JewelleryOrderForm
          initialOrder={editingOrder}
          preselectedClient={editingOrder ? null : activePreselectedClient}
          preselectedSku={editingOrder ? '' : activeInitialSku}
          sourceModule={sourceModule}
          bootstrapData={bootstrap}
          activeShop={activeShop}
          currentUser={currentUser}
          canRevealNames={canRevealNames}
          canCreate={canCreate}
          canUpdate={canUpdate}
          canDelete={canDelete}
          onReloadBootstrap={loadBootstrap}
          onSaved={(saved) => {
            setFormOpen(false);
            setEditingOrder(null);
            setActivePreselectedClient(null);
            setActiveInitialSku('');
            onOrderChanged?.(saved);
            notify(`Order #${saved.order_no} saved.`);
          }}
          onDeleted={() => {
            setFormOpen(false);
            setEditingOrder(null);
            setActiveInitialSku('');
            onOrderChanged?.();
            notify('Order removed.');
          }}
          onCancel={() => {
            setFormOpen(false);
            setEditingOrder(null);
            setActivePreselectedClient(null);
            setActiveInitialSku('');
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">
              Jewellery Orders Register ({filteredOrders.length})
            </h2>
            <p className="text-[11px] text-neutral-500">
              Shared manufacturing &amp; client order book with BOM rollups, printable job sheets, and tag lists.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order #, Client Code, SKU..."
              className="pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-xl bg-neutral-50 w-52"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-neutral-200 rounded-xl bg-white"
          >
            <option value="ALL">All Types</option>
            <option>Client Order</option>
            <option>Stock</option>
            <option>Repair</option>
            <option>Sample</option>
          </select>

          <button
            type="button"
            onClick={loadBootstrap}
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setActivePreselectedClient(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Jewellery Order</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        {loading && !bootstrap ? (
          <div className="py-12 text-center text-xs text-neutral-400">Loading orders...</div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-12 text-center text-xs text-neutral-400">No record</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-500 uppercase">
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Client Code</th>
                  <th className="py-3 px-3">SKUs / Lines</th>
                  <th className="py-3 px-3 text-right">Pcs</th>
                  <th className="py-3 px-3 text-right">Net Wt</th>
                  <th className="py-3 px-3 text-right">Total Amt</th>
                  <th className="py-3 px-3">Del Date</th>
                  <th className="py-3 px-3">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredOrders.map((ord) => {
                  const rowItems = Array.isArray(ord.items) ? ord.items : [];
                  const totalPcs = Number(ord.total_pcs || rowItems.reduce((s, x) => s + Number(x.pcs || 1), 0));
                  const totalNet = Number(ord.total_net_wt || rowItems.reduce((s, x) => s + Number(x.net_wt || 0), 0));
                  const totalAmt = Number(ord.total_amount || rowItems.reduce((s, x) => s + Number(x.net_amt || 0), 0));
                  const delStr = ord.approx_delivery_date || ord.del_date;
                  return (
                    <tr key={ord.id} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-neutral-900">
                        <div>#{ord.order_no}</div>
                        {(ord.catalogue_title || ord.source_catalogue_token) && (
                          <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-800 text-[10px] font-sans font-medium">
                            Cat: {ord.catalogue_title || ord.source_catalogue_token}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-neutral-600">
                        {ord.order_date ? String(ord.order_date).slice(0, 10) : new Date(ord.created_at).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                          {ord.order_type || 'Client Order'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono font-medium text-neutral-800">
                        {formatClientCol(ord)}
                      </td>
                      <td className="py-3 px-3 text-neutral-600 max-w-[220px] truncate font-mono text-[11px]">
                        {rowItems.map((x) => `${x.sku} (${x.pcs || 1})`).join(', ') || '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">{totalPcs}</td>
                      <td className="py-3 px-3 text-right font-mono">{totalNet.toFixed(3)} g</td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-neutral-900">
                        {currencySym}{totalAmt.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 text-neutral-600 font-mono text-[11px]">
                        {delStr ? String(delStr).slice(0, 10) : '—'}
                      </td>
                      <td className="py-3 px-3">
                        <AuditBadge variant="table" record={ord} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrder(ord);
                              setFormOpen(true);
                            }}
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            title={canUpdate ? 'Open / Edit Order' : 'View Order'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printJewelleryOrder({
                                shop: activeShop || {},
                                order: ord,
                                items: rowItems,
                                canRevealClientNames: canRevealNames,
                                currencySymbol: currencySym,
                              })
                            }
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            title="Print Order"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printOrderTagList({
                                shop: activeShop || {},
                                order: ord,
                                items: rowItems,
                                canRevealClientNames: canRevealNames,
                              })
                            }
                            className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            title="Print Tag List"
                          >
                            <Tags className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(ord)}
                              className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Delete Order"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
