const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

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

  const response = await fetch(url, {
    ...options,
    cache: options.cache || (method === 'GET' ? 'no-store' : undefined),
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

  return data;
}
