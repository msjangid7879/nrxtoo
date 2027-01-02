import { apiRequest } from '../../services/api.js';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const VENDOR_TOKEN_KEY = 'nrxtoo_vendor_token';
const VENDOR_PROFILE_KEY = 'nrxtoo_vendor_profile';

export const getVendorToken = () => localStorage.getItem(VENDOR_TOKEN_KEY) || '';

export const getSavedVendorProfile = () => {
  try {
    const raw = localStorage.getItem(VENDOR_PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const saveVendorSession = (token, vendor) => {
  if (token) localStorage.setItem(VENDOR_TOKEN_KEY, token);
  if (vendor) localStorage.setItem(VENDOR_PROFILE_KEY, JSON.stringify(vendor));
};

export const clearVendorSession = () => {
  localStorage.removeItem(VENDOR_TOKEN_KEY);
  localStorage.removeItem(VENDOR_PROFILE_KEY);
};

async function vendorPortalRequest(endpoint, options = {}) {
  const token = getVendorToken();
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

// Vendor Portal APIs
export const registerVendorAccount = (payload) =>
  vendorPortalRequest('/vendor/portal/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const loginVendorAccount = (payload) =>
  vendorPortalRequest('/vendor/portal/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchVendorDashboard = () =>
  vendorPortalRequest('/vendor/portal/dashboard');

export const respondToVendorRequirement = (requirementId, payload) =>
  vendorPortalRequest(`/vendor/portal/requirements/${requirementId}/respond`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateVendorOrderStatus = (responseId, { status, vendor_remarks }) =>
  vendorPortalRequest(`/vendor/portal/responses/${responseId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, vendor_remarks }),
  });

// Company Admin Internal ERP APIs (multi-company isolated via active shop JWT)
export const fetchCompanyVendors = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
  if (filters.search && filters.search.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  return apiRequest(`/vendor/admin/vendors${qs ? `?${qs}` : ''}`, { skipCache: true });
};

export const updateCompanyVendorStatus = (vendorId, status, notes = '') =>
  apiRequest(`/vendor/admin/vendors/${vendorId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, notes }),
  });

export const fetchCompanyVendorRequirements = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.visibility && filters.visibility !== 'ALL') params.set('visibility', filters.visibility);
  if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
  if (filters.search && filters.search.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  return apiRequest(`/vendor/admin/requirements${qs ? `?${qs}` : ''}`, { skipCache: true });
};

export const createCompanyVendorRequirement = (payload) =>
  apiRequest('/vendor/admin/requirements', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateCompanyVendorRequirementStatus = (requirementId, status, reason = '') =>
  apiRequest(`/vendor/admin/requirements/${requirementId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, reason }),
  });
