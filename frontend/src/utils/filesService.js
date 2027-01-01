import { apiRequest, getAuthToken } from '../services/api.js';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export async function uploadShopFiles({ files, module = 'general', entityRef = 'misc' }) {
  const token = getAuthToken();
  const formData = new FormData();
  formData.append('module', module);
  formData.append('entityRef', entityRef);

  const list = Array.from(files || []);
  for (const f of list) {
    formData.append('files', f);
  }

  const headers = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/files/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const baseMsg = data?.error || data?.message || `Upload failed (${response.status})`;
    const details = data?.details && data.details !== baseMsg ? ` — ${data.details}` : '';
    const err = new Error(`${baseMsg}${details}`);
    err.status = response.status;
    err.details = data?.details || null;
    throw err;
  }
  return data;
}

export async function uploadShopFile({ file, module = 'general', entityRef = 'misc' }) {
  const res = await uploadShopFiles({ files: [file], module, entityRef });
  return res.file || res.files?.[0];
}

export async function uploadTaskProofFiles({ files, entityRef = 'my-work-proof' }) {
  const token = getAuthToken();
  const formData = new FormData();
  formData.append('entityRef', entityRef);

  const list = Array.from(files || []);
  for (const f of list) {
    formData.append('files', f);
  }

  const headers = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/dashboard/my-work/upload-proof`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.message || `Proof upload failed (${response.status})`);
  }
  return data;
}

export async function listShopFiles({ module = 'all', ext = 'all', q = '' } = {}) {
  const params = new URLSearchParams();
  if (module && module !== 'all') params.set('module', module);
  if (ext && ext !== 'all') params.set('ext', ext);
  if (q && q.trim()) params.set('q', q.trim());
  const qs = params.toString();
  return apiRequest(`/files${qs ? `?${qs}` : ''}`);
}

export async function deleteShopFile(id) {
  return apiRequest(`/files/${id}`, { method: 'DELETE' });
}

export async function getFilesConfig() {
  return apiRequest('/files/config');
}

export async function updateFilesConfig(payload) {
  return apiRequest('/files/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function testGcsConnection(payload) {
  return apiRequest('/files/test-gcs', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
}

export async function testGoogleDriveConnection(payload) {
  return apiRequest('/files/test-gdrive', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
}

export async function provisionShopFolders(payload) {
  return apiRequest('/files/provision-folders', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
}

export async function syncSkuMedia(payload) {
  return apiRequest('/files/sync-skus', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
}

export async function getFilesExportManifest() {
  return apiRequest('/files/export-manifest');
}
