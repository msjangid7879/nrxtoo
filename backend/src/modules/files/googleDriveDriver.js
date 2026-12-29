import crypto from 'node:crypto';
import { decryptSecret } from '../../utils/razorpayHelpers.js';
import { STANDARD_MEDIA_SUBFOLDERS, extractGoogleDriveFolderId } from '../../utils/skuMediaMatchUtils.js';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

const base64Url = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

export const parseGoogleDriveCredentials = (rawInput) => {
  if (!rawInput) return null;
  const parsed = typeof rawInput === 'string' ? JSON.parse(String(rawInput).trim()) : rawInput;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Google Drive credentials must be a valid JSON object.');
  }

  // Case 1: Service Account JSON
  if (parsed.client_email && parsed.private_key) {
    const clientEmail = String(parsed.client_email).trim();
    const privateKey = String(parsed.private_key).replace(/\\n/g, '\n').trim();
    return {
      authType: 'SERVICE_ACCOUNT',
      accountLabel: clientEmail,
      clientEmail,
      privateKey,
      projectId: String(parsed.project_id || '').trim(),
    };
  }

  // Case 2: OAuth 2.0 JSON (client_id + client_secret + refresh_token, or nested installed/web format)
  const oauthSrc = parsed.installed || parsed.web || parsed;
  const clientId = String(oauthSrc.client_id || parsed.client_id || '').trim();
  const clientSecret = String(oauthSrc.client_secret || parsed.client_secret || '').trim();
  const refreshToken = String(parsed.refresh_token || oauthSrc.refresh_token || '').trim();

  if (clientId && clientSecret && refreshToken) {
    return {
      authType: 'OAUTH',
      accountLabel: String(parsed.account_email || parsed.email || `OAuth:${clientId.slice(0, 12)}...`),
      clientId,
      clientSecret,
      refreshToken,
    };
  }

  // Case 3: Direct short-lived access_token (only if explicitly supplied for testing)
  if (parsed.access_token) {
    return {
      authType: 'OAUTH',
      accountLabel: String(parsed.account_email || parsed.email || 'OAuth Token'),
      accessToken: String(parsed.access_token).trim(),
    };
  }

  throw new Error(
    'Google Drive credentials JSON must contain either Service Account fields ("client_email" & "private_key") or OAuth fields ("client_id", "client_secret", "refresh_token").'
  );
};

export const resolveGoogleDriveCredentials = ({
  credentialsJson = '',
  encryptedShopCredentials = '',
  encryptedPlatformCredentials = '',
} = {}) => {
  if (credentialsJson && String(credentialsJson).trim()) {
    const parsed = parseGoogleDriveCredentials(String(credentialsJson).trim());
    return { ...parsed, source: 'provided_json' };
  }

  if (encryptedShopCredentials) {
    const dec = decryptSecret(encryptedShopCredentials);
    if (dec) {
      try {
        const parsed = parseGoogleDriveCredentials(dec);
        return { ...parsed, source: 'shop_config' };
      } catch {
        // ignore invalid stored payload
      }
    }
  }

  if (encryptedPlatformCredentials) {
    const dec = decryptSecret(encryptedPlatformCredentials);
    if (dec) {
      try {
        const parsed = parseGoogleDriveCredentials(dec);
        return { ...parsed, source: 'platform_config' };
      } catch {
        // ignore invalid stored payload
      }
    }
  }

  if (process.env.GOOGLE_DRIVE_CREDENTIALS_JSON) {
    try {
      const parsed = parseGoogleDriveCredentials(process.env.GOOGLE_DRIVE_CREDENTIALS_JSON);
      return { ...parsed, source: 'env_json' };
    } catch {
      // ignore invalid env json
    }
  }

  return null;
};

export const exchangeGoogleDriveAccessToken = async (creds, fetchImpl = fetch) => {
  if (!creds) {
    throw new Error('Google Drive credentials are not configured.');
  }
  if (creds.accessToken) {
    return creds.accessToken;
  }

  if (creds.authType === 'SERVICE_ACCOUNT') {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claimSet = base64Url(
      JSON.stringify({
        iss: creds.clientEmail,
        scope: 'https://www.googleapis.com/auth/drive',
        aud: OAUTH_TOKEN_URL,
        exp: nowSec + 3600,
        iat: nowSec,
      })
    );
    const unsignedJwt = `${header}.${claimSet}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsignedJwt);
    const signature = base64Url(signer.sign(creds.privateKey));
    const assertion = `${unsignedJwt}.${signature}`;

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });
    const res = await fetchImpl(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || `Drive OAuth JWT exchange failed (${res.status})`);
    }
    return data.access_token;
  }

  if (creds.authType === 'OAUTH') {
    const body = new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    });
    const res = await fetchImpl(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || `Drive OAuth refresh failed (${res.status})`);
    }
    return data.access_token;
  }

  throw new Error('Unsupported Google Drive authentication type.');
};

const escapeDriveQueryVal = (val) => String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

const driveRequest = async ({ url, method = 'GET', accessToken, body = null, headers = {}, fetchImpl = fetch, raw = false }) => {
  const res = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...headers,
    },
    ...(body !== null && body !== undefined ? { body } : {}),
  });
  if (raw) {
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Google Drive request failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Google Drive API error (${res.status})`);
  }
  return data;
};

export const verifyDriveRootFolder = async ({
  rootFolderId,
  accessToken,
  accountEmail = '',
  fetchImpl = fetch,
}) => {
  const id = extractGoogleDriveFolderId(rootFolderId);
  if (!id) throw new Error('Google Drive Folder Link or ID is required.');
  const shareHint = accountEmail
    ? `Please share the folder in Google Drive with "${accountEmail}" as "Editor" and try again.`
    : `Please share the folder in Google Drive with the platform Service Account email as "Editor" and try again.`;
  let data;
  try {
    data = await driveRequest({
      url: `${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?fields=id,name,mimeType,capabilities&supportsAllDrives=true`,
      accessToken,
      fetchImpl,
    });
  } catch (err) {
    const rawMsg = String(err.message || '');
    if (/not found|404|403|permission|insufficient|forbidden/i.test(rawMsg)) {
      throw new Error(`Google Drive folder is not accessible (${rawMsg}). ${shareHint}`);
    }
    throw err;
  }
  if (data.mimeType !== DRIVE_FOLDER_MIME) {
    throw new Error(`Google Drive target "${data.name || id}" is not a folder.`);
  }
  const canAddChildren = data.capabilities?.canAddChildren !== false;
  if (!canAddChildren) {
    throw new Error(`Google Drive folder "${data.name || id}" is read-only. ${shareHint}`);
  }
  return {
    id: data.id,
    name: data.name || id,
    canAddChildren,
  };
};

export const ensureDriveSubfolder = async ({ parentId, folderName, accessToken, fetchImpl = fetch }) => {
  const q = `name='${escapeDriveQueryVal(folderName)}' and '${escapeDriveQueryVal(parentId)}' in parents and mimeType='${DRIVE_FOLDER_MIME}' and trashed=false`;
  const searchRes = await driveRequest({
    url: `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    accessToken,
    fetchImpl,
  });
  if (Array.isArray(searchRes.files) && searchRes.files.length > 0) {
    return { id: searchRes.files[0].id, name: searchRes.files[0].name || folderName, created: false };
  }

  const created = await driveRequest({
    url: `${DRIVE_API_BASE}/files?supportsAllDrives=true&fields=id,name`,
    method: 'POST',
    accessToken,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parentId],
    }),
    fetchImpl,
  });
  return { id: created.id, name: created.name || folderName, created: true };
};

export const ensureDrivePathChain = async ({ rootFolderId, pathSegments = [], accessToken, cache = new Map(), fetchImpl = fetch }) => {
  let currentParentId = rootFolderId;
  let currentKey = '';
  let anyCreated = false;
  for (const seg of pathSegments) {
    currentKey = currentKey ? `${currentKey}/${seg}` : seg;
    if (cache.has(currentKey)) {
      currentParentId = cache.get(currentKey).id;
      continue;
    }
    const ensured = await ensureDriveSubfolder({
      parentId: currentParentId,
      folderName: seg,
      accessToken,
      fetchImpl,
    });
    cache.set(currentKey, ensured);
    currentParentId = ensured.id;
    if (ensured.created) anyCreated = true;
  }
  return { id: currentParentId, created: anyCreated };
};

export const provisionGoogleDriveHierarchy = async ({
  shopFolderName,
  rootFolderId,
  creds,
  fetchImpl = fetch,
}) => {
  const cleanRootId = extractGoogleDriveFolderId(rootFolderId);
  const accessToken = await exchangeGoogleDriveAccessToken(creds, fetchImpl);
  const rootMeta = await verifyDriveRootFolder({
    rootFolderId: cleanRootId,
    accessToken,
    accountEmail: creds?.accountLabel || '',
    fetchImpl,
  });

  const cache = new Map();
  const shopRoot = await ensureDriveSubfolder({
    parentId: rootMeta.id,
    folderName: shopFolderName,
    accessToken,
    fetchImpl,
  });

  const folderMap = {};
  const provisionedFolders = [];

  for (const subPath of STANDARD_MEDIA_SUBFOLDERS) {
    const segments = subPath.split('/');
    const result = await ensureDrivePathChain({
      rootFolderId: shopRoot.id,
      pathSegments: segments,
      accessToken,
      cache,
      fetchImpl,
    });
    folderMap[subPath] = result.id;
    provisionedFolders.push({
      subfolder: subPath,
      full_path: `${shopFolderName}/${subPath}`,
      drive_folder_id: result.id,
      created: Boolean(result.created),
      status: 'Ready',
    });
  }

  return {
    rootFolder: rootMeta,
    shopFolderId: shopRoot.id,
    folderMap,
    provisionedFolders,
    accessToken,
  };
};

export const uploadBufferToGoogleDrive = async ({
  folderId,
  fileName,
  mimeType = 'application/octet-stream',
  buffer,
  creds,
  accessToken: preAuthToken = null,
  fetchImpl = fetch,
}) => {
  const accessToken = preAuthToken || (await exchangeGoogleDriveAccessToken(creds, fetchImpl));
  const boundary = `nrxtoo_${crypto.randomBytes(8).toString('hex')}`;
  const metadataPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({
      name: fileName,
      parents: [folderId],
    })}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const closeBoundary = Buffer.from(`\r\n--${boundary}--`);
  const multipartBody = Buffer.concat([metadataPart, Buffer.from(buffer), closeBoundary]);

  return driveRequest({
    url: `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size`,
    method: 'POST',
    accessToken,
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
    fetchImpl,
  });
};

export const listGoogleDriveFolderFiles = async ({ folderId, creds, accessToken: preAuthToken = null, fetchImpl = fetch }) => {
  const accessToken = preAuthToken || (await exchangeGoogleDriveAccessToken(creds, fetchImpl));
  const q = `'${escapeDriveQueryVal(folderId)}' in parents and trashed=false and mimeType!='${DRIVE_FOLDER_MIME}'`;
  const data = await driveRequest({
    url: `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,modifiedTime)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    accessToken,
    fetchImpl,
  });
  return Array.isArray(data.files) ? data.files : [];
};

export const downloadGoogleDriveFile = async ({ driveFileId, creds, accessToken: preAuthToken = null, fetchImpl = fetch }) => {
  const accessToken = preAuthToken || (await exchangeGoogleDriveAccessToken(creds, fetchImpl));
  return driveRequest({
    url: `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?alt=media&supportsAllDrives=true`,
    accessToken,
    fetchImpl,
    raw: true,
  });
};

export const deleteGoogleDriveFile = async ({ driveFileId, creds, accessToken: preAuthToken = null, fetchImpl = fetch }) => {
  const accessToken = preAuthToken || (await exchangeGoogleDriveAccessToken(creds, fetchImpl));
  const res = await fetchImpl(`${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?supportsAllDrives=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok && res.status !== 404) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Google Drive delete failed (${res.status})`);
  }
};
