import React, { useState, useEffect } from 'react';
import { X, Send, LifeBuoy, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../services/api.js';

export const HelpTicketModal = ({ isOpen, onClose, currentModuleName = '' }) => {
  const [activeTab, setActiveTab] = useState('new'); // 'new' | 'my'
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    subject: '',
    category: 'Bug / Error',
    module_name: currentModuleName || '',
    priority: 'Normal',
    description: '',
  });

  const loadMyTickets = () => {
    apiRequest('/help-tickets/my')
      .then((res) => {
        if (res.success && Array.isArray(res.tickets)) {
          setTickets(res.tickets);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (isOpen) {
      setSubmitted(false);
      setError('');
      setForm((p) => ({ ...p, module_name: currentModuleName || p.module_name }));
      loadMyTickets();
    }
  }, [isOpen, currentModuleName]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/help-tickets', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          page_url: window.location.pathname,
        }),
      });
      if (res.success) {
        setSubmitted(true);
        setForm({
          subject: '',
          category: 'Bug / Error',
          module_name: currentModuleName || '',
          priority: 'Normal',
          description: '',
        });
        loadMyTickets();
      }
    } catch (err) {
      setError(err.message || 'Failed to submit ticket.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-amber-700" />
            <h2 className="text-sm font-semibold text-neutral-900">Help &amp; Support Ticket</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-neutral-100 flex gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('new');
              setSubmitted(false);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-t-lg border-b-2 cursor-pointer ${
              activeTab === 'new' ? 'border-amber-700 text-amber-800' : 'border-transparent text-neutral-500'
            }`}
          >
            Raise Ticket
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('my')}
            className={`px-3 py-1.5 text-xs font-medium rounded-t-lg border-b-2 cursor-pointer ${
              activeTab === 'my' ? 'border-amber-700 text-amber-800' : 'border-transparent text-neutral-500'
            }`}
          >
            My Tickets ({tickets.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {activeTab === 'new' ? (
            submitted ? (
              <div className="py-8 text-center space-y-3">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <h3 className="text-sm font-semibold text-neutral-900">Ticket Submitted</h3>
                <p className="text-neutral-500">Our platform team has received your request and will reply shortly.</p>
                <div className="pt-2 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('my')}
                    className="px-4 py-2 bg-neutral-900 text-white rounded-lg font-medium cursor-pointer"
                  >
                    View My Tickets
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {error && (
                  <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700">
                    {error}
                  </div>
                )}
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    value={form.subject}
                    onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                    placeholder="Brief summary of the issue or request..."
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Category</label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                      className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                    >
                      <option>Bug / Error</option>
                      <option>Custom Requirement</option>
                      <option>Feature Request</option>
                      <option>General Help</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Module</label>
                    <input
                      type="text"
                      value={form.module_name}
                      onChange={(e) => setForm((p) => ({ ...p, module_name: e.target.value }))}
                      placeholder="e.g. Inventory"
                      className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Priority</label>
                    <select
                      value={form.priority}
                      onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                      className="w-full px-2.5 py-2 border border-neutral-200 rounded-lg bg-white"
                    >
                      <option>Low</option>
                      <option>Normal</option>
                      <option>High</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Description *</label>
                  <textarea
                    rows={4}
                    required
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Describe what happened or what you need..."
                    className="w-full px-3 py-2 border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{loading ? 'Submitting...' : 'Submit Ticket'}</span>
                </button>
              </form>
            )
          ) : tickets.length === 0 ? (
            <div className="py-10 text-center text-neutral-500">No tickets submitted yet.</div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="border border-neutral-200 rounded-xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900">{t.subject}</span>
                    <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-neutral-100 text-neutral-700">
                      {t.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-400">
                    {t.category} {t.module_name ? `• ${t.module_name}` : ''} • {t.priority} • {new Date(t.created_at).toLocaleDateString()}
                  </div>
                  <p className="text-neutral-600">{t.description}</p>
                  {t.admin_reply && (
                    <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5 text-neutral-800 mt-1">
                      <span className="font-semibold text-amber-900">Admin Reply: </span>
                      {t.admin_reply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
