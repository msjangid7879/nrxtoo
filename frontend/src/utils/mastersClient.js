import { apiRequest } from '../services/api.js';

let cachedMasters = null;
let inflightPromise = null;

export const MASTERS_UPDATED_EVENT = 'nrxtoo:masters-updated';

export const invalidateMastersCache = () => {
  cachedMasters = null;
  inflightPromise = null;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTERS_UPDATED_EVENT));
  }
};

export const fetchAllShopMasters = async ({ force = false } = {}) => {
  if (!force && Array.isArray(cachedMasters)) {
    return cachedMasters;
  }
  if (!force && inflightPromise) {
    return inflightPromise;
  }
  inflightPromise = apiRequest('/masters?include_inactive=true')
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
