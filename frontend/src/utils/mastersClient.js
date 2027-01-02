import { apiRequest } from '../services/api.js';

let cachedMasters = null;
let cachedScopeKey = '';
let inflightPromise = null;

const getMastersScopeKey = () => {
  try {
    const rawShop = localStorage.getItem('nrxtoo_shop');
    const shopId = rawShop ? JSON.parse(rawShop)?.id || 'no-shop' : 'no-shop';
    const tok = localStorage.getItem('nrxtoo_token') || '';
    return `${shopId}:${tok.slice(-12)}`;
  } catch {
    return 'no-shop:anon';
  }
};

export const MASTERS_UPDATED_EVENT = 'nrxtoo:masters-updated';

export const invalidateMastersCache = () => {
  cachedMasters = null;
  cachedScopeKey = '';
  inflightPromise = null;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTERS_UPDATED_EVENT));
  }
};

export const fetchAllShopMasters = async ({ force = false } = {}) => {
  const scopeKey = getMastersScopeKey();
  if (cachedScopeKey && cachedScopeKey !== scopeKey) {
    cachedMasters = null;
    inflightPromise = null;
  }
  if (!force && Array.isArray(cachedMasters) && cachedScopeKey === scopeKey) {
    return cachedMasters;
  }
  if (!force && inflightPromise && cachedScopeKey === scopeKey) {
    return inflightPromise;
  }
  cachedScopeKey = scopeKey;
  inflightPromise = apiRequest('/masters?include_inactive=true', force ? { skipCache: true } : {})
    .then((res) => {
      if (res?.success && Array.isArray(res.masters)) {
        cachedMasters = res.masters;
        return cachedMasters;
      }
      return [];
    })
    .catch(() => [])
    .finally(() => {
      inflightPromise = null;
    });
  return inflightPromise;
};
