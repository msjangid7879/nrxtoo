import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Clock, Gem, Layers, Search, ZoomIn, ZoomOut, RotateCcw, X } from 'lucide-react';
import { resolveMediaUrl } from '../../utils/imageUrl.js';

export const PublicCataloguePage = () => {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shop, setShop] = useState(null);
  const [catalogue, setCatalogue] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [activeViewIdx, setActiveViewIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const apiBase = (import.meta.env?.VITE_API_URL || '/api').replace(/\/+$/, '');
    setLoading(true);
    setExpired(false);
    setErrorMsg('');

    fetch(`${apiBase}/public/catalogue/${encodeURIComponent(token || '')}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.status === 410 || data.expired) {
          setExpired(true);
          setErrorMsg(data.message || 'This catalogue link has expired');
          return;
        }
        if (res.status >= 500) {
          setErrorMsg(data.message || 'Database error loading shared catalogue. Please try again.');
          return;
        }
        if (res.status === 404 || !res.ok || !data.success) {
          setErrorMsg(data.message || 'Catalogue link not found.');
          return;
        }
        setShop(data.shop || {});
        setCatalogue(data.catalogue || { items: [] });
      })
      .catch(() => {
        setErrorMsg('Unable to load shared catalogue right now.');
      })
      .finally(() => {
        setLoading(false);
      });
  }, [token]);

  const items = useMemo(() => {
    const list = Array.isArray(catalogue?.items) ? catalogue.items : [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((it) =>
      `${it.sku || ''} ${it.item_name || ''} ${it.design_no || ''} ${it.metal || ''} ${it.fineness || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [catalogue, search]);

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2 text-xs text-neutral-500">
          <div className="w-8 h-8 rounded-full border-2 border-amber-700 border-t-transparent animate-spin mx-auto" />
          <p>Loading private catalogue...</p>
        </div>
      </div>
    );
  }

  if (expired) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-neutral-200 p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-neutral-900">
            This catalogue link has expired
          </h1>
          <p className="text-xs text-neutral-500 leading-relaxed">
            For privacy, curated jewellery selection links automatically expire after their scheduled viewing window. Please contact the boutique for a fresh link.
          </p>
        </div>
      </div>
    );
  }

  if (errorMsg || !catalogue) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-neutral-200 p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-neutral-100 text-neutral-500 flex items-center justify-center mx-auto">
            <Gem className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-neutral-900">Catalogue Unavailable</h1>
          <p className="text-xs text-neutral-500">{errorMsg || 'This catalogue link could not be found.'}</p>
        </div>
      </div>
    );
  }

  const currency = shop?.currency_symbol || '₹';
  const visibilityMode = String(catalogue?.visibility_mode || 'FULL').toUpperCase();
  const showSpecs = visibilityMode !== 'IMAGES_ONLY';
  const showPricing = visibilityMode === 'FULL';

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {shop?.logo_url ? (
              <img
                src={resolveMediaUrl(shop.logo_url)}
                alt={shop.name}
                className="w-10 h-10 rounded-xl object-contain bg-white border border-neutral-200 p-1"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
                <Gem className="w-5 h-5" />
              </div>
            )}
            <div>
              <h1 className="text-base font-semibold text-neutral-900">{shop?.name}</h1>
              {shop?.tagline && <p className="text-[11px] text-neutral-500">{shop.tagline}</p>}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
              <Clock className="w-3.5 h-3.5" />
              Valid until {new Date(catalogue.expires_at).toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-amber-700 font-semibold">
              Private Selection
            </p>
            <h2 className="text-2xl font-semibold text-neutral-900 mt-0.5">{catalogue.title}</h2>
            <p className="text-xs text-neutral-500 mt-1">{items.length} curated piece(s)</p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, design, metal..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs focus:outline-none focus:border-amber-700"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {items.map((item) => {
            const imgs = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
            const firstImg = imgs[0] || '';
            return (
              <div
                key={item.id || item.sku}
                onClick={() => {
                  setSelectedItem(item);
                  setActiveViewIdx(0);
                  setZoom(1);
                }}
                className="bg-white rounded-2xl border border-neutral-200 overflow-hidden hover:shadow-md hover:border-amber-300 transition-all cursor-pointer flex flex-col"
              >
                <div className="relative h-56 w-full bg-white p-4 border-b border-neutral-100 flex items-center justify-center">
                  {firstImg ? (
                    <img
                      src={resolveMediaUrl(firstImg)}
                      alt={item.item_name || item.sku}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Layers className="w-8 h-8 text-neutral-300" />
                  )}
                  <span
                    className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                      item.in_stock
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-neutral-100 text-neutral-600'
                    }`}
                  >
                    {item.in_stock ? 'Ready in Vault' : 'Made to Order'}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-amber-800">
                      <span>{item.sku}</span>
                      {item.design_no && <span className="text-neutral-400">{item.design_no}</span>}
                    </div>
                    <h3 className="text-sm font-semibold text-neutral-900 mt-1 line-clamp-2">
                      {item.item_name || item.sku}
                    </h3>
                    {showSpecs && (
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        {[item.metal, item.fineness, item.category].filter(Boolean).join(' • ')}
                      </p>
                    )}
                  </div>

                  {(showSpecs || showPricing) && (
                    <div className="pt-2.5 border-t border-neutral-100 space-y-1">
                      {showSpecs && (
                        <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                          <span>
                            Gr {Number(item.gross_wt || 0).toFixed(2)}g
                            {Number(item.net_wt || 0) > 0 ? ` • Net ${Number(item.net_wt).toFixed(2)}g` : ''}
                          </span>
                          {Number(item.total_stone_pcs || 0) > 0 && (
                            <span className="text-amber-800">
                              {item.total_stone_pcs} st / {(Number(item.total_diamond_ct || 0) + Number(item.total_gemstone_ct || 0)).toFixed(2)}ct
                            </span>
                          )}
                        </div>
                      )}
                      {showPricing && (
                        <div className="text-right text-sm font-semibold font-mono text-neutral-900">
                          {Number(item.selling_price || 0) > 0
                            ? `${currency}${Number(item.selling_price).toLocaleString('en-IN')}`
                            : 'Price on Request'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-neutral-200 max-w-3xl w-full overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-mono font-semibold text-amber-800">{selectedItem.sku}</span>
                <h3 className="text-base font-semibold text-neutral-900">{selectedItem.item_name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-full text-neutral-400 hover:text-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className={`p-6 grid grid-cols-1 ${showSpecs || showPricing ? 'md:grid-cols-2' : ''} gap-6 items-start`}>
              <div className="space-y-3">
                <div className="relative h-80 w-full bg-white border border-neutral-200 rounded-2xl p-6 overflow-hidden flex items-center justify-center">
                  {Array.isArray(selectedItem.images) && selectedItem.images[activeViewIdx] ? (
                    <img
                      src={resolveMediaUrl(selectedItem.images[activeViewIdx])}
                      alt={selectedItem.item_name}
                      style={{ transform: `scale(${zoom})` }}
                      className="w-full h-full object-contain transition-transform duration-200"
                    />
                  ) : (
                    <Layers className="w-12 h-12 text-neutral-300" />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                      className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1)}
                      className="px-2 py-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-mono cursor-pointer inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> {zoom}x
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                      className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {Array.isArray(selectedItem.images) && selectedItem.images.length > 1 && (
                    <div className="flex gap-1.5">
                      {selectedItem.images.map((src, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setActiveViewIdx(idx);
                            setZoom(1);
                          }}
                          className={`w-10 h-10 rounded-lg border p-1 bg-white cursor-pointer ${
                            activeViewIdx === idx ? 'border-amber-700' : 'border-neutral-200'
                          }`}
                        >
                          <img src={resolveMediaUrl(src)} alt={`View ${idx + 1}`} className="w-full h-full object-contain" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {(showSpecs || showPricing) && (
              <div className="space-y-4 text-xs">
                {showSpecs && (
                <>
                <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-neutral-50 border border-neutral-200">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">Metal</span>
                    <span className="font-semibold text-neutral-900">{selectedItem.metal || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">Purity</span>
                    <span className="font-semibold text-neutral-900">{selectedItem.fineness || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">Gross Wt</span>
                    <span className="font-mono font-semibold text-neutral-900">{Number(selectedItem.gross_wt || 0).toFixed(3)} g</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">Net Wt</span>
                    <span className="font-mono font-semibold text-neutral-900">{Number(selectedItem.net_wt || 0).toFixed(3)} g</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">Color / Size</span>
                    <span className="text-neutral-800">{[selectedItem.color, selectedItem.size].filter(Boolean).join(' • ') || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">Availability</span>
                    <span className="font-semibold text-emerald-700">{selectedItem.in_stock ? 'In Vault' : 'Made to Order'}</span>
                  </div>
                </div>

                {Array.isArray(selectedItem.stone_details) && selectedItem.stone_details.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-700">
                      <span>Stone / Diamond Details</span>
                      <span className="font-mono text-amber-800">
                        {selectedItem.total_stone_pcs || 0} pcs •{' '}
                        {selectedItem.total_diamond_ct > 0 ? `Dia ${Number(selectedItem.total_diamond_ct).toFixed(2)}ct ` : ''}
                        {selectedItem.total_gemstone_ct > 0 ? `Gem ${Number(selectedItem.total_gemstone_ct).toFixed(2)}ct` : ''}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {selectedItem.stone_details.map((st, idx) => (
                        <div key={idx} className="flex items-center justify-between text-[11px] text-neutral-600 border-t border-neutral-200/60 pt-1">
                          <span>
                            {st.stone_type}
                            {st.shape ? ` • ${st.shape}` : ''}
                            {st.quality ? ` (${st.quality})` : ''}
                            {st.color ? ` ${st.color}` : ''}
                          </span>
                          <span className="font-mono text-neutral-900">
                            {st.pcs} pcs • {Number(st.total_ct || 0).toFixed(3)} ct
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                </>
                )}

                {showPricing && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                  <span className="font-semibold text-amber-900">Retail Price</span>
                  <span className="font-mono text-lg font-bold text-amber-900">
                    {Number(selectedItem.selling_price || 0) > 0
                      ? `${currency}${Number(selectedItem.selling_price).toLocaleString('en-IN')}`
                      : 'On Request'}
                  </span>
                </div>
                )}
              </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
