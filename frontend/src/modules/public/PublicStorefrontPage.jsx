import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Gem, Store, Search, Phone, MapPin, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../services/api.js';

export const PublicStorefrontPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [shop, setShop] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    apiRequest(`/public/shop/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (!active) return;
        if (res.success && res.shop) {
          if (res.redirected_from && res.shop.slug && res.shop.slug !== slug) {
            navigate(`/shop/${res.shop.slug}`, { replace: true });
            return;
          }
          setShop(res.shop);
          setItems(res.items || []);
          document.title = `${res.shop.name} — Online Boutique`;
        } else {
          setError('Boutique storefront not found.');
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Boutique storefront not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, navigate]);

  const filteredItems = items.filter((item) => {
    if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.metal_type && item.metal_type.toLowerCase().includes(q)) ||
        (item.stone_type && item.stone_type.toLowerCase().includes(q))
      );
    }
    return true;
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-amber-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !shop) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-neutral-200 p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center mx-auto">
            <Store className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-semibold text-neutral-900">Storefront Not Found</h1>
          <p className="text-xs text-neutral-500">
            {error || 'This boutique storefront link is unavailable.'}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    );
  }

  const currency = shop.currency_symbol || '₹';

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
      {/* Minimalist Storefront Header */}
      <header className="bg-white border-b border-neutral-200">
        {shop.banner_url && (
          <div className="h-36 sm:h-48 w-full overflow-hidden border-b border-neutral-200 bg-neutral-100">
            <img
              src={shop.banner_url}
              alt={shop.name}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {shop.logo_url ? (
              <img
                src={shop.logo_url}
                alt={shop.name}
                className="w-14 h-14 rounded-xl object-cover border border-neutral-200 flex-shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-neutral-900 text-amber-400 flex items-center justify-center font-serif text-xl font-bold flex-shrink-0">
                {shop.name.charAt(0).toUpperCase()}
              </div>
            )}

            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 font-serif">
                {shop.name}
              </h1>
              {shop.tagline && (
                <p className="text-xs text-neutral-500 mt-0.5">{shop.tagline}</p>
              )}
              <div className="flex flex-wrap items-center gap-4 mt-1.5 text-[11px] text-neutral-500">
                {shop.address && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {shop.address}
                  </span>
                )}
                {shop.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {shop.phone}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Catalogue */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-white border border-neutral-200 rounded-xl w-fit">
            {[
              { key: 'ALL', label: `All (${items.length})` },
              { key: 'Jewellery', label: 'Jewellery' },
              { key: 'Stones', label: 'Stones' },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setCategoryFilter(tab.key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  categoryFilter === tab.key
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search jewellery, stones, SKU..."
              className="w-full pl-9 pr-4 py-2 bg-white border border-neutral-200 rounded-xl text-xs text-neutral-800 focus:outline-none focus:border-amber-700"
            />
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-12 text-center text-neutral-500">
            <Gem className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-neutral-700">No items available</p>
            <p className="text-xs text-neutral-400 mt-1">Try another category or search term.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-neutral-200 overflow-hidden flex flex-col justify-between"
              >
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.name}
                    className="w-full h-48 object-cover border-b border-neutral-100"
                  />
                ) : (
                  <div className="w-full h-48 bg-neutral-100 border-b border-neutral-100 flex items-center justify-center text-neutral-300">
                    <Gem className="w-8 h-8" />
                  </div>
                )}

                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-neutral-400">
                      <span>{item.category}</span>
                      <span className="font-mono">{item.sku}</span>
                    </div>
                    <h2 className="text-sm font-semibold text-neutral-900 mt-1">
                      {item.name}
                    </h2>

                    <p className="text-xs text-neutral-500 mt-1.5">
                      {item.category === 'Jewellery'
                        ? [
                            item.metal_type,
                            item.purity,
                            item.net_weight ? `${item.net_weight}g net` : null,
                            item.huid_hallmark ? `HUID ${item.huid_hallmark}` : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')
                        : [
                            item.stone_type,
                            item.shape_cut,
                            item.carat_weight ? `${item.carat_weight} ct` : null,
                            item.lab_certificate_no ? `Cert ${item.lab_certificate_no}` : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-neutral-100 flex items-center justify-between">
                    <span className="text-base font-semibold font-mono text-neutral-900">
                      {currency}{Number(item.selling_price).toLocaleString('en-IN')}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        item.current_stock > 0 ? 'text-emerald-700' : 'text-neutral-400'
                      }`}
                    >
                      {item.current_stock > 0 ? 'Available' : 'Made to Order'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
