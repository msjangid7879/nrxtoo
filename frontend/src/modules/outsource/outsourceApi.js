import { apiRequest } from '../../services/api.js';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const OUTSOURCE_TOKEN_KEY = 'nrxtoo_outsource_token';
const OUTSOURCE_PARTNER_KEY = 'nrxtoo_outsource_partner';

export const getOutsourceToken = () => localStorage.getItem(OUTSOURCE_TOKEN_KEY) || '';

export const getSavedOutsourcePartner = () => {
  try {
    const raw = localStorage.getItem(OUTSOURCE_PARTNER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const saveOutsourceSession = (token, partner) => {
  if (token) localStorage.setItem(OUTSOURCE_TOKEN_KEY, token);
  if (partner) localStorage.setItem(OUTSOURCE_PARTNER_KEY, JSON.stringify(partner));
};

export const clearOutsourceSession = () => {
  localStorage.removeItem(OUTSOURCE_TOKEN_KEY);
  localStorage.removeItem(OUTSOURCE_PARTNER_KEY);
};

async function outsourcePortalRequest(endpoint, options = {}) {
  const token = getOutsourceToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code || null;
    throw err;
  }
  return data;
}

// Partner Portal APIs
export const registerOutsourcePartner = (payload) =>
  outsourcePortalRequest('/outsource/portal/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const loginOutsourcePartner = (payload) =>
  outsourcePortalRequest('/outsource/portal/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchOutsourcePartnerDashboard = () =>
  outsourcePortalRequest('/outsource/portal/dashboard');

export const acceptOutsourceJobAsPartner = (jobId) =>
  outsourcePortalRequest(`/outsource/portal/jobs/${jobId}/accept`, {
    method: 'POST',
  });

export const updateOutsourceJobStatusAsPartner = (jobId, { status, completion_remarks }) =>
  outsourcePortalRequest(`/outsource/portal/jobs/${jobId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, completion_remarks }),
  });

// Company Admin Internal ERP APIs (multi-company isolated via active shop JWT)
export const fetchCompanyOutsourcePartners = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
  if (filters.search && filters.search.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  return apiRequest(`/outsource/admin/partners${qs ? `?${qs}` : ''}`, { skipCache: true });
};

export const updateCompanyOutsourcePartnerStatus = (partnerId, status, notes = '') =>
  apiRequest(`/outsource/admin/partners/${partnerId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, notes }),
  });

export const fetchCompanyOutsourceJobs = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.visibility && filters.visibility !== 'ALL') params.set('visibility', filters.visibility);
  if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
  if (filters.search && filters.search.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  return apiRequest(`/outsource/admin/jobs${qs ? `?${qs}` : ''}`, { skipCache: true });
};

export const createCompanyOutsourceJob = (payload) =>
  apiRequest('/outsource/admin/jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const cancelCompanyOutsourceJob = (jobId, reason = '') =>
  apiRequest(`/outsource/admin/jobs/${jobId}/cancel`, {
    method: 'PATCH',
    body: JSON.stringify({ reason }),
  });
