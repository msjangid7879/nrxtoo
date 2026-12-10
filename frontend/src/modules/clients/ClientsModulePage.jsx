import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Plus,
  Link2,
  MessageSquare,
  Copy,
  Check,
  X,
  Send,
  Eye,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { TopNavBar } from '../../components/TopNavBar.jsx';
import { apiRequest } from '../../services/api.js';

export const ClientsModulePage = () => {
  const { activeShop } = useAuth();
  const [activeTab, setActiveTab] = useState('clients');
  const currency = activeShop?.currency_symbol || '₹';

  // Client directory
  const [clients, setClients] = useState([
    { id: 'cl-1', name: 'Mrs. Ananya Rathore', phone: '+91 99887 76655', city: 'Jaipur', preference: '22K Bridal Kundan & Polki', lastVisit: '2 days ago' },
    { id: 'cl-2', name: 'Vikramaditya Roy', phone: '+91 98111 22334', city: 'Kolkata', preference: 'Unheated Ceylon Sapphires', lastVisit: '1 week ago' },
    { id: 'cl-3', name: 'Meera Singhania', phone: '+91 98201 44556', city: 'Mumbai', preference: 'GIA Solitaires & Platinum', lastVisit: '2 weeks ago' },
  ]);
  const [isAddClientOpen, setIsAddClientOpen] = useState(false);
  const [clientForm, setClientForm] = useState({ name: '', phone: '', city: '', preference: '' });

  // Live Inventory for Private Catalogue builder
  const [vaultItems, setVaultItems] = useState([]);
  const [catFilter, setCatFilter] = useState('ALL');
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const [catalogueTitle, setCatalogueTitle] = useState('Private Bridal & Gemstone Selection');
  const [targetClientName, setTargetClientName] = useState('Mrs. Ananya Rathore');
  const [expiryHours, setExpiryHours] = useState('48');
  const [generatedLink, setGeneratedLink] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Showroom client messages
  const [selectedChatClient, setSelectedChatClient] = useState('Mrs. Ananya Rathore');
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState([
    { id: 'm1', client: 'Mrs. Ananya Rathore', sender: 'Client', text: 'Could you share a private link of 22K bridal chokers under ₹5,00,000?', time: '10:30 AM' },
    { id: 'm2', client: 'Mrs. Ananya Rathore', sender: 'Boutique', text: 'Certainly! Preparing a curated 48-hour private catalogue for your review.', time: '10:34 AM' },
  ]);

  useEffect(() => {
    apiRequest('/inventory')
      .then((res) => {
        if (res.success && Array.isArray(res.items)) {
          setVaultItems(res.items);
          setSelectedItemIds(res.items.slice(0, 3).map((it) => it.id));
        }
      })
      .catch(() => {});
  }, []);

  const handleAddClient = (e) => {
    e.preventDefault();
    setClients((prev) => [
      {
        id: `cl-${Date.now()}`,
        name: clientForm.name,
        phone: clientForm.phone,
        city: clientForm.city || 'Local',
        preference: clientForm.preference || 'Fine Jewellery',
        lastVisit: 'Today',
      },
      ...prev,
    ]);
    setClientForm({ name: '', phone: '', city: '', preference: '' });
    setIsAddClientOpen(false);
  };

  const toggleItemSelection = (id) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleGeneratePrivateLink = () => {
    const token = Math.random().toString(36).substring(2, 10).toUpperCase();
    const slug = activeShop?.slug || 'boutique';
    setGeneratedLink({
      url: `https://${slug}.luxuryjewellers.com/private/${token}`,
      title: catalogueTitle,
      client: targetClientName,
      expiresIn: `${expiryHours} hours`,
      items: vaultItems.filter((it) => selectedItemIds.includes(it.id)),
    });
  };

  const handleCopyLink = (url) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(url);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        client: selectedChatClient,
        sender: 'Boutique',
        text: chatInput.trim(),
        time: 'Just now',
      },
    ]);
    setChatInput('');
  };

  const filteredVault = vaultItems.filter((it) =>
    catFilter === 'ALL' ? true : it.category === catFilter
  );

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans">
      <TopNavBar currentModuleName="Client & Catalogue Portal" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Compact Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Offline VIP client records, private catalogue links, and concierge inquiries.
          </p>

          <button
            onClick={() => setIsAddClientOpen(true)}
            className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium flex items-center gap-1.5 ml-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Client</span>
          </button>
        </div>

        {/* Minimalist Tabs */}
        <div className="flex items-center gap-1 border-b border-neutral-200 overflow-x-auto">
          <button
            onClick={() => setActiveTab('clients')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'clients'
                ? 'border-amber-700 text-amber-800'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            VIP Clients ({clients.length})
          </button>

          <button
            onClick={() => setActiveTab('catalogues')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'catalogues'
                ? 'border-amber-700 text-amber-800'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            Private Catalogue Links
          </button>

          <button
            onClick={() => setActiveTab('messages')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'messages'
                ? 'border-amber-700 text-amber-800'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            Client Inquiries
          </button>
        </div>

        {/* Tab 1: VIP Clients */}
        {activeTab === 'clients' && (
          <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                    <th className="py-3.5 px-5">Client Name</th>
                    <th className="py-3.5 px-4">Phone</th>
                    <th className="py-3.5 px-4">City</th>
                    <th className="py-3.5 px-4">Collection Preference</th>
                    <th className="py-3.5 px-5 text-right">Last Visit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {clients.map((cl) => (
                    <tr key={cl.id} className="hover:bg-neutral-50/70">
                      <td className="py-3.5 px-5 font-medium text-neutral-900">{cl.name}</td>
                      <td className="py-3.5 px-4 font-mono text-neutral-600">{cl.phone}</td>
                      <td className="py-3.5 px-4 text-neutral-600">{cl.city}</td>
                      <td className="py-3.5 px-4 text-neutral-700">{cl.preference}</td>
                      <td className="py-3.5 px-5 text-right text-neutral-400">{cl.lastVisit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Filtered Private Catalogue Links */}
        {activeTab === 'catalogues' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Builder Settings */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-6 space-y-4 h-fit">
              <h2 className="text-sm font-semibold text-neutral-900">
                Create Private Link for Offline Client
              </h2>
              <p className="text-xs text-neutral-500">
                Select pieces from your vault to share a curated, cost-hidden link.
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Catalogue Title</label>
                  <input
                    type="text"
                    value={catalogueTitle}
                    onChange={(e) => setCatalogueTitle(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Select Client</label>
                  <select
                    value={targetClientName}
                    onChange={(e) => setTargetClientName(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Link Expiry</label>
                  <select
                    value={expiryHours}
                    onChange={(e) => setExpiryHours(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  >
                    <option value="24">24 Hours</option>
                    <option value="48">48 Hours</option>
                    <option value="72">72 Hours</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleGeneratePrivateLink}
                  disabled={selectedItemIds.length === 0}
                  className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Generate Private Link ({selectedItemIds.length} items)</span>
                </button>
              </div>

              {generatedLink && (
                <div className="pt-4 border-t border-neutral-100 space-y-2.5 text-xs">
                  <span className="text-[11px] font-medium text-emerald-700 block">
                    Ready to share with {generatedLink.client} (expires in {generatedLink.expiresIn})
                  </span>
                  <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-xl font-mono text-[11px] text-neutral-700 break-all">
                    {generatedLink.url}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyLink(generatedLink.url)}
                      className="flex-1 py-2 border border-neutral-200 rounded-lg text-neutral-700 hover:bg-neutral-50 font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {copiedId === generatedLink.url ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === generatedLink.url ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      onClick={() => setIsPreviewOpen(true)}
                      className="flex-1 py-2 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Vault Item Picker */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-neutral-900">Filter Vault Items</h3>
                <div className="flex items-center gap-1 text-xs">
                  {['ALL', 'Jewellery', 'Stones'].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCatFilter(cat)}
                      className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                        catFilter === cat
                          ? 'bg-neutral-900 text-white'
                          : 'text-neutral-600 hover:bg-neutral-100'
                      }`}
                    >
                      {cat === 'ALL' ? 'All' : cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-neutral-100">
                {filteredVault.map((item) => {
                  const checked = selectedItemIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-neutral-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItemSelection(item.id)}
                          className="accent-amber-700 w-4 h-4 rounded flex-shrink-0"
                        />
                        {item.image_url && (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-10 h-10 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                          />
                        )}
                        <div className="truncate">
                          <div className="font-medium text-neutral-900 truncate">{item.name}</div>
                          <div className="text-[11px] text-neutral-500">
                            {item.category} • {item.sku}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-medium text-neutral-900 flex-shrink-0">
                        {currency}{Number(item.selling_price).toLocaleString('en-IN')}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Client Inquiries */}
        {activeTab === 'messages' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-neutral-200 p-4 space-y-1.5 h-fit">
              <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider px-2 pb-2 border-b border-neutral-100">
                Active Conversations
              </h3>
              {clients.map((cl) => (
                <button
                  key={cl.id}
                  onClick={() => setSelectedChatClient(cl.name)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
                    selectedChatClient === cl.name
                      ? 'bg-amber-50/70 text-neutral-900 font-medium border border-amber-700/30'
                      : 'text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  <div>{cl.name}</div>
                  <div className="text-[11px] text-neutral-400">{cl.preference}</div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-200 flex flex-col h-[420px]">
              <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">{selectedChatClient}</h3>
                  <p className="text-[11px] text-neutral-500">Boutique Concierge Thread</p>
                </div>
                <MessageSquare className="w-4 h-4 text-neutral-400" />
              </div>

              <div className="flex-1 p-6 space-y-3 overflow-y-auto text-xs">
                {messages
                  .filter((m) => m.client === selectedChatClient)
                  .map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-md p-3.5 rounded-xl ${
                        m.sender === 'Boutique'
                          ? 'ml-auto bg-neutral-900 text-white'
                          : 'bg-neutral-100 text-neutral-800'
                      }`}
                    >
                      <p>{m.text}</p>
                      <span className="text-[10px] opacity-60 block mt-1">{m.time}</span>
                    </div>
                  ))}
                {messages.filter((m) => m.client === selectedChatClient).length === 0 && (
                  <p className="text-center text-neutral-400 pt-12">
                    Start a conversation with {selectedChatClient}.
                  </p>
                )}
              </div>

              <form onSubmit={handleSendMessage} className="p-4 border-t border-neutral-100 flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write a message or paste private catalogue link..."
                  className="flex-1 px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs focus:outline-none focus:border-amber-700"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Add Client Modal */}
      {isAddClientOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-neutral-200 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="text-base font-semibold text-neutral-900">Add VIP Client</h3>
              <button onClick={() => setIsAddClientOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddClient} className="pt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Client Full Name *</label>
                <input
                  type="text"
                  required
                  value={clientForm.name}
                  onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Phone *</label>
                  <input
                    type="text"
                    required
                    value={clientForm.phone}
                    onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">City</label>
                  <input
                    type="text"
                    value={clientForm.city}
                    onChange={(e) => setClientForm({ ...clientForm, city: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Preference Notes</label>
                <input
                  type="text"
                  value={clientForm.preference}
                  onChange={(e) => setClientForm({ ...clientForm, preference: e.target.value })}
                  placeholder="e.g. 22K Kundan, Blue Sapphires"
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
                />
              </div>
              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setIsAddClientOpen(false)} className="px-4 py-2 text-neutral-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl cursor-pointer">
                  Save Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Private Catalogue Customer Preview Modal */}
      {isPreviewOpen && generatedLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 border border-neutral-200 shadow-xl space-y-5">
            <div className="flex items-start justify-between pb-4 border-b border-neutral-100">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">
                  Private Selection for {generatedLink.client}
                </span>
                <h3 className="text-lg font-bold text-neutral-900 font-serif mt-0.5">
                  {generatedLink.title}
                </h3>
                <p className="text-xs text-neutral-500">{activeShop?.name}</p>
              </div>
              <button onClick={() => setIsPreviewOpen(false)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {generatedLink.items.map((item) => (
                <div key={item.id} className="border border-neutral-200 rounded-xl overflow-hidden">
                  {item.image_url && (
                    <img src={item.image_url} alt={item.name} className="w-full h-36 object-cover" />
                  )}
                  <div className="p-3.5 text-xs space-y-1">
                    <div className="font-semibold text-neutral-900">{item.name}</div>
                    <div className="text-neutral-500">
                      {item.category === 'Jewellery'
                        ? `${item.metal_type || ''} ${item.purity || ''} • HUID ${item.huid_hallmark || 'Verified'}`
                        : `${item.stone_type || ''} • ${item.carat_weight || ''} ct • ${item.lab_certificate_no || 'Certified'}`}
                    </div>
                    <div className="pt-1 font-mono font-semibold text-neutral-900">
                      {currency}{Number(item.selling_price).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
