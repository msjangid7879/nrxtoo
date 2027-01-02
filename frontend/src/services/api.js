const API_BASE_URL =
  import.meta?.env?.VITE_API_URL ||
  (import.meta?.env?.DEV
    ? '/api'
    : 'https://nep0daqcdnnb8ytmagma0thy.189.72.155.182.sslip.io/api');

// Short-lived GET deduplication & TTL cache (keyed by auth scope + active shop_id + URL)
const DEFAULT_GET_CACHE_TTL_MS = 4000;
const inflightGetRequests = new Map();
const recentGetCache = new Map();

// Enable API request logging in dev via: window.__NRXTOO_DEBUG_API__ = true
const isApiDebugLoggingEnabled = () =>
  Boolean(import.meta?.env?.DEV) &&
  typeof window !== 'undefined' &&
  Boolean(window.__NRXTOO_DEBUG_API__);

const getActiveScopeKey = (token) => {
  let shopId = 'no-shop';
  try {
    const rawShop = localStorage.getItem('nrxtoo_shop');
    if (rawShop) {
      const parsed = JSON.parse(rawShop);
      if (parsed?.id) shopId = String(parsed.id);
    }
  } catch {
    // ignore storage parse error
  }
  const tokSuffix = token ? String(token).slice(-12) : 'anon';
  return `${shopId}:${tokSuffix}`;
};

export const clearApiGetCache = () => {
  inflightGetRequests.clear();
  recentGetCache.clear();
};

export const getAuthToken = () => {
  return localStorage.getItem('nrxtoo_token');
};

export const getPlatformToken = () => {
  return localStorage.getItem('nrxtoo_platform_token');
};

export async function apiRequest(endpoint, options = {}, isPlatform = false) {
  const token = isPlatform ? getPlatformToken() : getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const method = String(options.method || 'GET').toUpperCase();

  // Any write/mutation invalidates cached GET snapshots so fresh data loads next
  if (method !== 'GET' && method !== 'HEAD') {
    clearApiGetCache();
  }

  const {
    skipCache = false,
    ttlMs = DEFAULT_GET_CACHE_TTL_MS,
    dedupe = true,
    ...fetchOptions
  } = options;

  const isCacheableGet = method === 'GET' && dedupe !== false;
  const cacheKey = isCacheableGet
    ? `${isPlatform ? 'P' : 'U'}:${getActiveScopeKey(token)}:${url}`
    : '';

  if (isCacheableGet && !skipCache && ttlMs > 0) {
    const cached = recentGetCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < ttlMs) {
      return cached.data;
    }
    if (cached) {
      recentGetCache.delete(cacheKey);
    }
  }

  if (isCacheableGet && !skipCache && inflightGetRequests.has(cacheKey)) {
    return inflightGetRequests.get(cacheKey);
  }

  const executeFetch = async () => {
    if (isApiDebugLoggingEnabled()) {
      console.info(`[NRXTOO API] ${method} ${url}`);
    }

    const response = await fetch(url, {
      ...fetchOptions,
      cache: fetchOptions.cache || (method === 'GET' ? 'no-store' : undefined),
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const baseMsg = data?.message || `Request failed with status ${response.status}`;
      const detailMsg = data?.error && data.error !== data.message ? String(data.error) : '';
      const errorMsg = detailMsg && !baseMsg.includes(detailMsg) ? `${baseMsg}: ${detailMsg}` : baseMsg;
      const err = new Error(errorMsg);
      err.status = response.status;
      err.code = data?.code || null;
      err.details = data?.details || null;
      err.data = data;
      throw err;
    }

    if (isCacheableGet && ttlMs > 0) {
      recentGetCache.set(cacheKey, { ts: Date.now(), data });
      if (recentGetCache.size > 120) {
        const oldestKey = recentGetCache.keys().next().value;
        if (oldestKey) recentGetCache.delete(oldestKey);
      }
    }

    return data;
  };

  if (!isCacheableGet || skipCache) {
    return executeFetch();
  }

  // Share a single in-flight GET promise across simultaneous callers; individual caller signals won't abort siblings
  const promise = executeFetch().finally(() => {
    inflightGetRequests.delete(cacheKey);
  });
  inflightGetRequests.set(cacheKey, promise);
  return promise;
}
