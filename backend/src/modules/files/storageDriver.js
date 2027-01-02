import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Storage } from '@google-cloud/storage';
import { config } from '../../config/index.js';
import { decryptSecret } from '../../utils/razorpayHelpers.js';
import {
  STANDARD_MEDIA_SUBFOLDERS,
  extractGoogleDriveFolderId,
} from '../../utils/skuMediaMatchUtils.js';
import {
  deleteGoogleDriveFile,
  downloadGoogleDriveFile,
  ensureDrivePathChain,
  ensureDriveSubfolder,
  exchangeGoogleDriveAccessToken,
  provisionGoogleDriveHierarchy,
  resolveGoogleDriveCredentials,
  uploadBufferToGoogleDrive,
  verifyDriveRootFolder,
} from './googleDriveDriver.js';

export const ALLOWED_MODULES = [
  'branding',
  'sku',
  'skus',
  'inventory',
  'designs',
  'production',
  'outsource',
  'vendor',
  'hr',
  'employees',
  'accounts',
  'invoices',
  'general',
  'platform',
];
export const ALLOWED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'svg',
  'pdf',
  'cdr',
  'ai',
  'eps',
  'dxf',
  'dwg',
  '3dm',
  'stl',
  'obj',
  'step',
  'stp',
  'igs',
  'iges',
  'glb',
  'gltf',
  'fbx',
]);

export const getMediaRootDir = () => {
  return path.resolve(process.env.MEDIA_ROOT_DIR || config.uploadDir);
};

const parseServiceAccountJson = (rawInput) => {
  if (!rawInput) return null;
  const parsed = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Service account JSON must be a valid JSON object.');
  }
  const clientEmail = String(parsed.client_email || '').trim();
  const privateKey = String(parsed.private_key || '').replace(/\\n/g, '\n').trim();
  const projectId = String(parsed.project_id || '').trim();
  if (!clientEmail || !privateKey) {
    throw new Error('Service account JSON must include client_email and private_key.');
  }
  return {
    ...parsed,
    client_email: clientEmail,
    private_key: privateKey,
    project_id: projectId,
  };
};

export const resolveGcsCredentials = ({
  credentialsJson = '',
  encryptedShopCredentials = '',
  encryptedPlatformCredentials = '',
  projectIdOverride = '',
} = {}) => {
  const overrideProject = String(projectIdOverride || '').trim();

  if (credentialsJson && String(credentialsJson).trim()) {
    const sa = parseServiceAccountJson(String(credentialsJson).trim());
    return {
      source: 'provided_json',
      credentials: sa,
      keyFilename: null,
      projectId: overrideProject || sa.project_id || process.env.GCS_PROJECT_ID || '',
      clientEmail: sa.client_email,
    };
  }

  if (encryptedShopCredentials) {
    const dec = decryptSecret(encryptedShopCredentials);
    if (dec) {
      try {
        const sa = parseServiceAccountJson(dec);
        return {
          source: 'shop_config',
          credentials: sa,
          keyFilename: null,
          projectId: overrideProject || sa.project_id || process.env.GCS_PROJECT_ID || '',
          clientEmail: sa.client_email,
        };
      } catch {
        // fallback cleanly
      }
    }
  }

  if (encryptedPlatformCredentials) {
    const dec = decryptSecret(encryptedPlatformCredentials);
    if (dec) {
      try {
        const sa = parseServiceAccountJson(dec);
        return {
          source: 'platform_config',
          credentials: sa,
          keyFilename: null,
          projectId: overrideProject || sa.project_id || process.env.GCS_PROJECT_ID || '',
          clientEmail: sa.client_email,
        };
      } catch {
        // fallback cleanly
      }
    }
  }

  if (process.env.GCS_SERVICE_ACCOUNT_JSON) {
    try {
      const sa = parseServiceAccountJson(process.env.GCS_SERVICE_ACCOUNT_JSON);
      return {
        source: 'env_json',
        credentials: sa,
        keyFilename: null,
        projectId: overrideProject || sa.project_id || process.env.GCS_PROJECT_ID || '',
        clientEmail: sa.client_email,
      };
    } catch {
      // ignore invalid env json
    }
  }

  if (process.env.GCS_CLIENT_EMAIL && process.env.GCS_PRIVATE_KEY) {
    const clientEmail = String(process.env.GCS_CLIENT_EMAIL).trim();
    const privateKey = String(process.env.GCS_PRIVATE_KEY).replace(/\\n/g, '\n').trim();
    const proj = overrideProject || String(process.env.GCS_PROJECT_ID || '').trim();
    return {
      source: 'env_vars',
      credentials: {
        client_email: clientEmail,
        private_key: privateKey,
        ...(proj ? { project_id: proj } : {}),
      },
      keyFilename: null,
      projectId: proj,
      clientEmail,
    };
  }

  const keyFile = String(process.env.GCS_KEYFILE_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (keyFile && fs.existsSync(keyFile)) {
    let clientEmail = '';
    let detectedProject = overrideProject || String(process.env.GCS_PROJECT_ID || '').trim();
    try {
      const fileSa = parseServiceAccountJson(fs.readFileSync(keyFile, 'utf8'));
      clientEmail = fileSa.client_email || '';
      detectedProject = detectedProject || fileSa.project_id || '';
    } catch {
      // keyfile might still be handled by SDK directly
    }
    return {
      source: 'env_keyfile',
      credentials: null,
      keyFilename: keyFile,
      projectId: detectedProject,
      clientEmail,
    };
  }

  return null;
};

export const createGcsStorageClient = (resolvedCreds) => {
  if (!resolvedCreds) {
    throw new Error('GCS service account credentials are not configured.');
  }
  const opts = {};
  if (resolvedCreds.projectId) opts.projectId = resolvedCreds.projectId;
  if (resolvedCreds.credentials) {
    opts.credentials = resolvedCreds.credentials;
  } else if (resolvedCreds.keyFilename) {
    opts.keyFilename = resolvedCreds.keyFilename;
  }
  return new Storage(opts);
};

export const detectDefaultDriverMode = () => {
  const envDefault = String(process.env.DEFAULT_STORAGE_DRIVER || '').trim().toUpperCase();
  if (['GCS', 'GOOGLE_DRIVE', 'OBJECT_STORAGE', 'VOLUME', 'LOCAL_DEV'].includes(envDefault)) {
    return envDefault;
  }
  if (
    process.env.S3_BUCKET &&
    process.env.S3_ENDPOINT &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY &&
    !process.env.GCS_BUCKET
  ) {
    return 'OBJECT_STORAGE';
  }
  if (
    process.env.GCS_BUCKET ||
    process.env.GCS_SERVICE_ACCOUNT_JSON ||
    (process.env.GCS_CLIENT_EMAIL && process.env.GCS_PRIVATE_KEY)
  ) {
    return 'GCS';
  }
  return 'LOCAL_DEV';
};

const createStorageError = (message, { statusCode = 400, code = 'STORAGE_ERROR', details = null } = {}) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.details = details || message;
  return err;
};

export const sanitizeSegment = (value, fallback = 'misc') => {
  const raw = String(value || '').trim();
  if (!raw || raw.includes('..') || raw.includes('\0')) {
    return fallback;
  }
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
};

export const formatShopFolder = (shopId) => {
  const safe = sanitizeSegment(shopId, 'unknown');
  const stripped = safe.replace(/^shop[-_]+/i, '');
  return `shop_${stripped || safe}`;
};

export const getMimeTypeFromExt = (extOrPath = '') => {
  const ext = String(extOrPath).split('.').pop().toLowerCase();
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'svg':
      return 'image/svg+xml';
    case 'pdf':
      return 'application/pdf';
    case 'cdr':
      return 'application/x-cdr';
    case 'ai':
    case 'eps':
      return 'application/postscript';
    case 'dxf':
      return 'application/dxf';
    case 'dwg':
      return 'application/acad';
    case 'stl':
      return 'model/stl';
    case 'obj':
      return 'model/obj';
    case 'glb':
      return 'model/gltf-binary';
    case 'gltf':
      return 'model/gltf+json';
    case '3dm':
    case 'step':
    case 'stp':
    case 'igs':
    case 'iges':
    case 'fbx':
      return 'application/octet-stream';
    default:
      return 'application/octet-stream';
  }
};

export const normalizeModuleName = (mod) => {
  const candidate = String(mod || 'general').trim().toLowerCase();
  if (candidate.includes('..') || candidate.includes('/') || candidate.includes('\\')) {
    throw new Error('Invalid module path segment.');
  }
  if (candidate === 'skus') return 'sku';
  return ALLOWED_MODULES.includes(candidate) ? candidate : 'general';
};

export const mapModuleEntityToStandardSubfolder = ({ module = 'general', entityRef = 'misc' } = {}) => {
  const mod = normalizeModuleName(module);
  const rawEntity = String(entityRef || 'misc').trim().toLowerCase();

  // Direct match if a caller passes full relative folder name as entityRef or module
  for (const std of STANDARD_MEDIA_SUBFOLDERS) {
    if (rawEntity === std) return std;
  }

  if (mod === 'branding') {
    if (rawEntity.includes('banners-logos') || rawEntity.includes('logo') || rawEntity.includes('banner')) {
      return 'branding/banners-logos';
    }
    return 'branding/banners-logos';
  }
  if (mod === 'designs') return 'designs/npd-cad';
  if (mod === 'inventory') {
    if (rawEntity.includes('jewellery')) return 'inventory/jewellery-sku';
    if (rawEntity.includes('stone')) return 'inventory/stones';
    if (rawEntity.includes('metal') || rawEntity.includes('component')) return 'inventory/metals-components';
    if (rawEntity.includes('tool') || rawEntity.includes('equipment')) return 'inventory/tools-equipment';
    return 'inventory/jewellery-sku';
  }
  if (mod === 'production') {
    if (rawEntity.includes('qc')) return 'production/qc-inspection';
    return 'production/qc-inspection';
  }
  if (mod === 'employees' || mod === 'hr') {
    if (rawEntity.includes('photo')) return 'employees/photos';
    return 'employees/documents';
  }
  if (mod === 'accounts') return 'accounts/kyc-documents';
  if (mod === 'sku') return 'inventory/jewellery-sku';
  return `${mod}/${sanitizeSegment(entityRef, 'misc')}`;
};

export const buildTenantObjectKey = ({
  shopId,
  module = 'general',
  entityRef = 'misc',
  storedName,
  isPlatformInternal = false,
}) => {
  if (isPlatformInternal || String(module).toLowerCase() === 'platform') {
    const safeInternalRef = sanitizeSegment(entityRef, 'assets');
    return `platform/internal/${safeInternalRef}/${storedName}`;
  }

  const shopFolder = formatShopFolder(shopId);
  const mod = normalizeModuleName(module);
  const rawEntity = String(entityRef || 'misc').trim().toLowerCase();

  if (mod === 'branding') {
    if (rawEntity.includes('banners-logos')) {
      return `shops/${shopFolder}/branding/banners-logos/${storedName}`;
    }
    const bucket = rawEntity.includes('banner') ? 'banners' : 'logo';
    return `shops/${shopFolder}/branding/${bucket}/${storedName}`;
  }

  if (mod === 'sku') {
    const skuFolder = sanitizeSegment(entityRef, 'unassigned');
    return `shops/${shopFolder}/sku/${skuFolder}/${storedName}`;
  }

  if (mod === 'inventory') {
    let invSub = 'general';
    if (rawEntity.includes('jewellery-sku') || rawEntity === 'jewellery') invSub = 'jewellery-sku';
    else if (rawEntity.includes('stone')) invSub = 'stones';
    else if (rawEntity.includes('metals-components')) invSub = 'metals-components';
    else if (rawEntity.includes('metal') || rawEntity.includes('component')) invSub = 'metals';
    else if (rawEntity.includes('tools-equipment')) invSub = 'tools-equipment';
    else if (rawEntity.includes('tool') || rawEntity.includes('equipment')) invSub = 'tools';
    else if (rawEntity.includes('old')) invSub = 'old-gold';
    else if (rawEntity && rawEntity !== 'misc') invSub = sanitizeSegment(entityRef, 'general');
    return `shops/${shopFolder}/inventory/${invSub}/${storedName}`;
  }

  if (mod === 'designs') {
    return `shops/${shopFolder}/designs/npd-cad/${storedName}`;
  }

  if (mod === 'production') {
    if (rawEntity.includes('qc-inspection')) {
      return `shops/${shopFolder}/production/qc-inspection/${storedName}`;
    }
    const prodSub = rawEntity.includes('qc') || rawEntity.includes('defect') ? 'qc' : sanitizeSegment(entityRef, 'qc');
    return `shops/${shopFolder}/production/${prodSub}/${storedName}`;
  }

  if (mod === 'employees') {
    const empSub = rawEntity.includes('photo') ? 'photos' : 'documents';
    return `shops/${shopFolder}/employees/${empSub}/${storedName}`;
  }

  if (mod === 'accounts') {
    return `shops/${shopFolder}/accounts/kyc-documents/${storedName}`;
  }

  if (mod === 'hr') {
    const hrSub = rawEntity === 'misc' || rawEntity.includes('doc') ? 'documents' : sanitizeSegment(entityRef, 'documents');
    return `shops/${shopFolder}/hr/${hrSub}/${storedName}`;
  }

  const safeEntityRef = sanitizeSegment(entityRef, 'misc');
  return `shops/${shopFolder}/${mod}/${safeEntityRef}/${storedName}`;
};

export const assertSafeRelativePath = (rootDir, relativePath) => {
  if (!relativePath || relativePath.includes('..') || relativePath.includes('\0') || path.isAbsolute(relativePath)) {
    throw new Error('Invalid file path: path traversal rejected.');
  }
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relativePath);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Invalid file path: escapes media root directory.');
  }
  return resolvedTarget;
};

const putObjectGcs = async ({ bucket, objectKey, buffer, mimeType, gcsCreds, storageClient = null }) => {
  const storage = storageClient || createGcsStorageClient(gcsCreds);
  const fileRef = storage.bucket(bucket).file(objectKey);
  await fileRef.save(buffer, {
    resumable: false,
    contentType: mimeType || 'application/octet-stream',
    metadata: {
      cacheControl: 'public, max-age=86400',
    },
  });
};

export const fetchObjectGcs = async ({ bucket, objectKey, driverConfig = {}, storageClient = null }) => {
  if (!bucket || !objectKey) return null;
  const gcsCreds = resolveGcsCredentials({
    credentialsJson: driverConfig.gcs_credentials_json || '',
    encryptedShopCredentials: driverConfig.gcs_credentials_encrypted || driverConfig.encryptedShopCredentials || '',
    encryptedPlatformCredentials:
      driverConfig.platform_gcs_credentials_encrypted || driverConfig.encryptedPlatformCredentials || '',
    projectIdOverride: driverConfig.gcs_project_id || '',
  });
  if (!gcsCreds && !storageClient) return null;
  const storage = storageClient || createGcsStorageClient(gcsCreds);
  const fileRef = storage.bucket(bucket).file(objectKey);
  const [exists] = await fileRef.exists();
  if (!exists) return null;
  const [contents] = await fileRef.download();
  return contents;
};

export const deleteObjectGcs = async ({ bucket, objectKey, driverConfig = {}, storageClient = null }) => {
  if (!bucket || !objectKey) return;
  const gcsCreds = resolveGcsCredentials({
    credentialsJson: driverConfig.gcs_credentials_json || '',
    encryptedShopCredentials: driverConfig.gcs_credentials_encrypted || driverConfig.encryptedShopCredentials || '',
    encryptedPlatformCredentials:
      driverConfig.platform_gcs_credentials_encrypted || driverConfig.encryptedPlatformCredentials || '',
    projectIdOverride: driverConfig.gcs_project_id || '',
  });
  if (!gcsCreds && !storageClient) return;
  const storage = storageClient || createGcsStorageClient(gcsCreds);
  await storage.bucket(bucket).file(objectKey).delete({ ignoreNotFound: true });
};

export const probeGcsConnection = async ({
  shopId = '',
  bucket = '',
  projectId = '',
  credentialsJson = '',
  encryptedShopCredentials = '',
  encryptedPlatformCredentials = '',
  isPlatform = false,
  storageClient = null,
} = {}) => {
  const cleanBucket = String(bucket || process.env.GCS_BUCKET || '').trim();
  if (!cleanBucket) {
    return {
      ok: false,
      writable: false,
      mode: 'GCS',
      bucket: '',
      target: 'GCS (unconfigured)',
      checks: { credentials: false, bucket_access: false, write_probe: false, delete_probe: false },
      error: 'GCS Bucket Name is required.',
    };
  }

  let resolvedCreds = null;
  try {
    resolvedCreds = resolveGcsCredentials({
      credentialsJson,
      encryptedShopCredentials,
      encryptedPlatformCredentials,
      projectIdOverride: projectId,
    });
  } catch (parseErr) {
    return {
      ok: false,
      writable: false,
      mode: 'GCS',
      bucket: cleanBucket,
      target: `gcs://${cleanBucket}`,
      checks: { credentials: false, bucket_access: false, write_probe: false, delete_probe: false },
      error: parseErr.message || 'Invalid GCS Service Account JSON.',
    };
  }

  if (!resolvedCreds) {
    return {
      ok: false,
      writable: false,
      mode: 'GCS',
      bucket: cleanBucket,
      target: `gcs://${cleanBucket}`,
      checks: { credentials: false, bucket_access: false, write_probe: false, delete_probe: false },
      error:
        'GCS credentials not configured. Paste Service Account JSON or configure GCS_SERVICE_ACCOUNT_JSON / GOOGLE_APPLICATION_CREDENTIALS.',
    };
  }

  const probeKey = isPlatform
    ? `platform/internal/probes/.nrxtoo-gcs-probe-${Date.now()}.tmp`
    : `shops/${formatShopFolder(shopId)}/general/probes/.nrxtoo-gcs-probe-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.tmp`;

  const checks = {
    credentials: true,
    bucket_access: false,
    write_probe: false,
    delete_probe: false,
  };

  try {
    const storage = storageClient || createGcsStorageClient(resolvedCreds);
    const bucketRef = storage.bucket(cleanBucket);
    const [exists] = await bucketRef.exists();
    if (!exists) {
      return {
        ok: false,
        writable: false,
        mode: 'GCS',
        bucket: cleanBucket,
        target: `gcs://${cleanBucket}`,
        service_account_email: resolvedCreds.clientEmail || '',
        credential_source: resolvedCreds.source,
        checks,
        error: `GCS bucket "${cleanBucket}" does not exist or service account lacks storage.buckets.get permission.`,
      };
    }
    checks.bucket_access = true;

    const probeFile = bucketRef.file(probeKey);
    await probeFile.save(Buffer.from('nrxtoo-gcs-probe-ok'), {
      resumable: false,
      contentType: 'text/plain',
    });
    checks.write_probe = true;

    await probeFile.delete({ ignoreNotFound: true });
    checks.delete_probe = true;

    return {
      ok: true,
      writable: true,
      mode: 'GCS',
      bucket: cleanBucket,
      target: `gcs://${cleanBucket}`,
      probe_key: probeKey,
      service_account_email: resolvedCreds.clientEmail || '',
      credential_source: resolvedCreds.source,
      checks,
      message: `GCS connection verified for bucket "${cleanBucket}" (bucket access, write & delete probes passed).`,
    };
  } catch (err) {
    return {
      ok: false,
      writable: false,
      mode: 'GCS',
      bucket: cleanBucket,
      target: `gcs://${cleanBucket}`,
      probe_key: probeKey,
      service_account_email: resolvedCreds.clientEmail || '',
      credential_source: resolvedCreds.source,
      checks,
      error: err.message || 'GCS connection check failed.',
    };
  }
};

export const checkStorageWritability = async (driverConfig = {}) => {
  const mode = driverConfig.driver_mode || detectDefaultDriverMode();

  if (mode === 'GOOGLE_DRIVE') {
    const folderId = extractGoogleDriveFolderId(
      driverConfig.gdrive_folder_id || process.env.GOOGLE_DRIVE_FOLDER_ID || ''
    );
    const creds = resolveGoogleDriveCredentials({
      credentialsJson: driverConfig.gdrive_credentials_json || '',
      encryptedShopCredentials: driverConfig.gdrive_credentials_encrypted || '',
      encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted || '',
    });
    if (!folderId || !creds) {
      return {
        writable: false,
        mode,
        target: folderId ? `gdrive://${folderId}` : 'Google Drive (unconfigured)',
        error: 'Google Drive Folder ID/URL or credentials are not configured.',
      };
    }
    return {
      writable: true,
      mode,
      target: `gdrive://${folderId}`,
    };
  }

  if (mode === 'GCS') {
    const bucket = driverConfig.gcs_bucket || process.env.GCS_BUCKET || '';
    const hasCreds = Boolean(
      resolveGcsCredentials({
        credentialsJson: driverConfig.gcs_credentials_json || '',
        encryptedShopCredentials:
          driverConfig.gcs_credentials_encrypted || driverConfig.encryptedShopCredentials || '',
        encryptedPlatformCredentials:
          driverConfig.platform_gcs_credentials_encrypted || driverConfig.encryptedPlatformCredentials || '',
        projectIdOverride: driverConfig.gcs_project_id || '',
      })
    );
    if (!bucket || !hasCreds) {
      return {
        writable: false,
        mode,
        target: bucket ? `gcs://${bucket}` : 'GCS (unconfigured)',
        error: 'GCS bucket name or service account credentials are not configured.',
      };
    }
    return {
      writable: true,
      mode,
      target: `gcs://${bucket}`,
    };
  }

  if (mode === 'OBJECT_STORAGE') {
    const endpoint = driverConfig.s3_endpoint || process.env.S3_ENDPOINT || '';
    const bucket = driverConfig.s3_bucket || process.env.S3_BUCKET || '';
    const accessKey = process.env.S3_ACCESS_KEY_ID || '';
    const secretKey = process.env.S3_SECRET_ACCESS_KEY || '';

    if (!endpoint || !bucket || !accessKey || !secretKey) {
      return {
        writable: false,
        mode,
        target: endpoint ? `${endpoint}/${bucket}` : 'Object Storage (unconfigured)',
        error: 'S3/R2 credentials or bucket/endpoint environment variables are incomplete.',
      };
    }

    return {
      writable: true,
      mode,
      target: `${endpoint.replace(/\/+$/, '')}/${bucket}`,
    };
  }

  const rootDir = getMediaRootDir();
  try {
    fs.mkdirSync(rootDir, { recursive: true });
    const probeFile = path.join(rootDir, `.nrxtoo-write-probe-${Date.now()}.tmp`);
    fs.writeFileSync(probeFile, 'ok');
    fs.unlinkSync(probeFile);
    return {
      writable: true,
      mode,
      target: rootDir,
    };
  } catch (err) {
    return {
      writable: false,
      mode,
      target: rootDir,
      error: err.message,
    };
  }
};

const hmac = (key, data, encoding) => crypto.createHmac('sha256', key).update(data).digest(encoding);
const sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');

const putObjectS3Compat = async ({ endpoint, bucket, region, accessKey, secretKey, objectKey, buffer, mimeType }) => {
  const cleanEndpoint = endpoint.replace(/\/+$/, '');
  const url = new URL(`${cleanEndpoint}/${bucket}/${objectKey}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';
  const payloadHash = sha256Hex(buffer);

  const canonicalHeaders =
    `content-type:${mimeType || 'application/octet-stream'}\n` +
    `host:${url.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    url.pathname,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign, 'hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType || 'application/octet-stream',
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
    body: buffer,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Object storage upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
};

export const fetchObjectGoogleDrive = async ({ driveFileId, driverConfig = {}, fetchImpl = fetch }) => {
  if (!driveFileId) return null;
  const creds = resolveGoogleDriveCredentials({
    credentialsJson: driverConfig.gdrive_credentials_json || '',
    encryptedShopCredentials: driverConfig.gdrive_credentials_encrypted || '',
    encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted || '',
  });
  if (!creds) return null;
  return downloadGoogleDriveFile({ driveFileId, creds, fetchImpl });
};

export const probeGoogleDriveConnection = async ({
  shopId = '',
  folderIdOrUrl = '',
  credentialsJson = '',
  encryptedShopCredentials = '',
  encryptedPlatformCredentials = '',
  fetchImpl = fetch,
} = {}) => {
  const rootFolderId = extractGoogleDriveFolderId(folderIdOrUrl || process.env.GOOGLE_DRIVE_FOLDER_ID || '');
  if (!rootFolderId) {
    return {
      ok: false,
      writable: false,
      mode: 'GOOGLE_DRIVE',
      folder_id: '',
      target: 'Google Drive (unconfigured)',
      checks: { credentials: false, folder_access: false, subfolders_provisioned: false, write_probe: false, delete_probe: false },
      error: 'Google Drive Folder ID or URL is required.',
    };
  }

  let creds;
  try {
    creds = resolveGoogleDriveCredentials({
      credentialsJson,
      encryptedShopCredentials,
      encryptedPlatformCredentials,
    });
  } catch (parseErr) {
    return {
      ok: false,
      writable: false,
      mode: 'GOOGLE_DRIVE',
      folder_id: rootFolderId,
      target: `gdrive://${rootFolderId}`,
      checks: { credentials: false, folder_access: false, subfolders_provisioned: false, write_probe: false, delete_probe: false },
      error: parseErr.message || 'Invalid Google Drive credentials JSON.',
    };
  }

  if (!creds) {
    return {
      ok: false,
      writable: false,
      mode: 'GOOGLE_DRIVE',
      folder_id: rootFolderId,
      target: `gdrive://${rootFolderId}`,
      checks: { credentials: false, folder_access: false, subfolders_provisioned: false, write_probe: false, delete_probe: false },
      error: 'Platform Google Drive credentials are not configured yet. Ask your NRXTOO Super Admin to configure global Google Drive credentials.',
    };
  }

  const checks = {
    credentials: true,
    folder_access: false,
    subfolders_provisioned: false,
    write_probe: false,
    delete_probe: false,
  };

  try {
    const shopFolderName = formatShopFolder(shopId || 'platform');
    const prov = await provisionGoogleDriveHierarchy({
      shopFolderName,
      rootFolderId,
      creds,
      fetchImpl,
    });
    checks.folder_access = true;
    checks.subfolders_provisioned = prov.provisionedFolders.length === STANDARD_MEDIA_SUBFOLDERS.length;

    const probeFile = await uploadBufferToGoogleDrive({
      folderId: prov.shopFolderId,
      fileName: `.nrxtoo-drive-probe-${Date.now()}.tmp`,
      mimeType: 'text/plain',
      buffer: Buffer.from('nrxtoo-gdrive-probe-ok'),
      creds,
      accessToken: prov.accessToken,
      fetchImpl,
    });
    checks.write_probe = Boolean(probeFile?.id);

    if (probeFile?.id) {
      await deleteGoogleDriveFile({
        driveFileId: probeFile.id,
        creds,
        accessToken: prov.accessToken,
        fetchImpl,
      });
      checks.delete_probe = true;
    }

    return {
      ok: true,
      writable: true,
      mode: 'GOOGLE_DRIVE',
      folder_id: rootFolderId,
      folder_name: prov.rootFolder.name,
      shop_folder_id: prov.shopFolderId,
      folder_map: prov.folderMap,
      folders: prov.provisionedFolders,
      auth_type: creds.authType,
      account_email: creds.accountLabel,
      credential_source: creds.source,
      target: `gdrive://${rootFolderId}/${shopFolderName}`,
      checks,
      message: `Connected to Google Drive folder "${prov.rootFolder.name}" and provisioned ${prov.provisionedFolders.length} shop subfolders.`,
    };
  } catch (err) {
    return {
      ok: false,
      writable: false,
      mode: 'GOOGLE_DRIVE',
      folder_id: rootFolderId,
      auth_type: creds.authType,
      account_email: creds.accountLabel,
      credential_source: creds.source,
      target: `gdrive://${rootFolderId}`,
      checks,
      error: err.message || 'Google Drive verification failed.',
    };
  }
};

export const provisionShopFolderHierarchy = async ({
  shopId,
  driverConfig = {},
  storageClient = null,
  fetchImpl = fetch,
} = {}) => {
  if (!shopId) throw new Error('shopId is required to provision shop media folders.');
  const mode = driverConfig.driver_mode || detectDefaultDriverMode();
  const shopFolder = formatShopFolder(shopId);

  if (mode === 'GOOGLE_DRIVE') {
    const rootFolderId = extractGoogleDriveFolderId(
      driverConfig.gdrive_folder_id || process.env.GOOGLE_DRIVE_FOLDER_ID || ''
    );
    const creds = resolveGoogleDriveCredentials({
      credentialsJson: driverConfig.gdrive_credentials_json || '',
      encryptedShopCredentials: driverConfig.gdrive_credentials_encrypted || '',
      encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted || '',
    });
    if (!rootFolderId || !creds) {
      throw new Error('Google Drive Folder ID and credentials are required to initialize subfolders.');
    }
    const prov = await provisionGoogleDriveHierarchy({
      shopFolderName: shopFolder,
      rootFolderId,
      creds,
      fetchImpl,
    });
    return {
      mode,
      shop_folder: shopFolder,
      root_folder_id: prov.rootFolder.id,
      root_folder_name: prov.rootFolder.name,
      folder_map: prov.folderMap,
      folders: prov.provisionedFolders,
    };
  }

  if (mode === 'GCS') {
    const bucket = driverConfig.gcs_bucket || process.env.GCS_BUCKET || '';
    const gcsCreds = resolveGcsCredentials({
      credentialsJson: driverConfig.gcs_credentials_json || '',
      encryptedShopCredentials:
        driverConfig.gcs_credentials_encrypted || driverConfig.encryptedShopCredentials || '',
      encryptedPlatformCredentials:
        driverConfig.platform_gcs_credentials_encrypted || driverConfig.encryptedPlatformCredentials || '',
      projectIdOverride: driverConfig.gcs_project_id || '',
    });
    const storage = storageClient || createGcsStorageClient(gcsCreds);
    const bucketRef = storage.bucket(bucket);
    const folders = [];
    for (const subPath of STANDARD_MEDIA_SUBFOLDERS) {
      const markerKey = `shops/${shopFolder}/${subPath}/.keep`;
      const fRef = bucketRef.file(markerKey);
      const [exists] = await fRef.exists();
      if (!exists) {
        await fRef.save(Buffer.from(''), { resumable: false, contentType: 'text/plain' });
      }
      folders.push({
        subfolder: subPath,
        full_path: `shops/${shopFolder}/${subPath}`,
        created: !exists,
        status: 'Ready',
      });
    }
    return { mode, shop_folder: shopFolder, folder_map: {}, folders };
  }

  if (mode === 'OBJECT_STORAGE') {
    const endpoint = driverConfig.s3_endpoint || process.env.S3_ENDPOINT;
    const bucket = driverConfig.s3_bucket || process.env.S3_BUCKET;
    const region = driverConfig.s3_region || process.env.S3_REGION || 'auto';
    const accessKey = process.env.S3_ACCESS_KEY_ID;
    const secretKey = process.env.S3_SECRET_ACCESS_KEY;
    if (!endpoint || !bucket || !accessKey || !secretKey) {
      throw new Error('OBJECT_STORAGE selected, but S3/R2 endpoint or credentials are incomplete.');
    }
    const folders = [];
    for (const subPath of STANDARD_MEDIA_SUBFOLDERS) {
      const markerKey = `shops/${shopFolder}/${subPath}/.keep`;
      await putObjectS3Compat({
        endpoint,
        bucket,
        region,
        accessKey,
        secretKey,
        objectKey: markerKey,
        buffer: Buffer.from(''),
        mimeType: 'text/plain',
      });
      folders.push({
        subfolder: subPath,
        full_path: `shops/${shopFolder}/${subPath}`,
        status: 'Ready',
      });
    }
    return { mode, shop_folder: shopFolder, folder_map: {}, folders };
  }

  // VOLUME / LOCAL_DEV
  const rootDir = getMediaRootDir();
  const folders = [];
  for (const subPath of STANDARD_MEDIA_SUBFOLDERS) {
    const relFolder = `shops/${shopFolder}/${subPath}`;
    const absFolder = assertSafeRelativePath(rootDir, relFolder);
    const existed = fs.existsSync(absFolder);
    if (!existed) {
      fs.mkdirSync(absFolder, { recursive: true });
    }
    folders.push({
      subfolder: subPath,
      full_path: relFolder,
      created: !existed,
      status: 'Ready',
    });
  }
  return { mode, shop_folder: shopFolder, folder_map: {}, folders };
};

export const saveFileToStorage = async ({
  shopId,
  module = 'general',
  entityRef = 'misc',
  originalName = 'file',
  mimeType = 'application/octet-stream',
  buffer,
  driverConfig = {},
  isPlatformInternal = false,
}) => {
  if (!shopId && !isPlatformInternal) {
    throw createStorageError('shopId is required for multi-tenant file storage.', {
      statusCode: 400,
      code: 'STORAGE_TENANT_REQUIRED',
    });
  }
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw createStorageError('Uploaded file buffer is empty or invalid.', {
      statusCode: 400,
      code: 'STORAGE_EMPTY_BUFFER',
    });
  }
  const safeOriginalName = String(originalName || 'upload.bin');
  const safeEntityRef = String(entityRef || 'misc');
  if (safeOriginalName.includes('..') || safeEntityRef.includes('..')) {
    throw createStorageError('Invalid path characters detected.', {
      statusCode: 400,
      code: 'STORAGE_INVALID_PATH',
    });
  }

  // Always auto-create local/staging upload directory cleanly
  const stagingRootDir = getMediaRootDir();
  fs.mkdirSync(stagingRootDir, { recursive: true });

  const parsed = path.parse(path.basename(safeOriginalName));
  const rawExt = (parsed.ext || '').replace('.', '').toLowerCase();
  const extFromMime = mimeType === 'application/pdf'
    ? 'pdf'
    : mimeType === 'image/png'
    ? 'png'
    : mimeType === 'image/webp'
    ? 'webp'
    : mimeType === 'image/svg+xml'
    ? 'svg'
    : mimeType === 'image/jpeg'
    ? 'jpg'
    : '';
  const fileExt = rawExt || extFromMime || 'bin';

  if (!ALLOWED_EXTENSIONS.has(fileExt)) {
    throw createStorageError(
      `Unsupported file type ".${fileExt}". Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}.`,
      { statusCode: 400, code: 'STORAGE_UNSUPPORTED_FILE_TYPE' }
    );
  }

  const baseName = sanitizeSegment(parsed.name, 'asset').slice(0, 60);
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storedName = `${uniqueSuffix}-${baseName}.${fileExt}`;

  const relativePath = buildTenantObjectKey({
    shopId,
    module,
    entityRef: safeEntityRef,
    storedName,
    isPlatformInternal,
  });
  let driverMode = driverConfig.driver_mode || detectDefaultDriverMode();

  if (driverMode === 'GOOGLE_DRIVE') {
    const rootFolderId = extractGoogleDriveFolderId(
      driverConfig.gdrive_folder_id || process.env.GOOGLE_DRIVE_FOLDER_ID || ''
    );
    let creds = null;
    try {
      creds = resolveGoogleDriveCredentials({
        credentialsJson: driverConfig.gdrive_credentials_json || '',
        encryptedShopCredentials: driverConfig.gdrive_credentials_encrypted || '',
        encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted || '',
      });
    } catch (credErr) {
      throw createStorageError('Google Drive credentials are invalid or corrupted.', {
        statusCode: 400,
        code: 'STORAGE_GDRIVE_INVALID_CREDENTIALS',
        details: credErr.message,
      });
    }
    if (!rootFolderId || !creds) {
      throw createStorageError(
        'Google Drive is selected, but the target Folder ID or OAuth/Service Account credentials are missing.',
        {
          statusCode: 400,
          code: 'STORAGE_GDRIVE_NOT_CONFIGURED',
          details: !rootFolderId ? 'Missing gdrive_folder_id' : 'Missing Google Drive credentials',
        }
      );
    }
    try {
      const fetchImpl = driverConfig.fetchImpl || fetch;
      const accessToken = await exchangeGoogleDriveAccessToken(creds, fetchImpl);
      const shopFolderName = formatShopFolder(shopId);
      const stdSubfolder = mapModuleEntityToStandardSubfolder({ module, entityRef: safeEntityRef });
      let targetFolderId = driverConfig.gdrive_folder_map?.[stdSubfolder] || '';
      if (!targetFolderId) {
        const shopRoot = await ensureDriveSubfolder({
          parentId: rootFolderId,
          folderName: shopFolderName,
          accessToken,
          fetchImpl,
        });
        const ensured = await ensureDrivePathChain({
          rootFolderId: shopRoot.id,
          pathSegments: stdSubfolder.split('/').filter(Boolean),
          accessToken,
          fetchImpl,
        });
        targetFolderId = ensured.id;
      }
      const uploaded = await uploadBufferToGoogleDrive({
        folderId: targetFolderId,
        fileName: storedName,
        mimeType,
        buffer,
        creds,
        accessToken,
        fetchImpl,
      });
      const publicBase = (driverConfig.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '').replace(/\/+$/, '');
      const rawRoute = `/api/files/raw?path=${encodeURIComponent(relativePath)}`;
      return {
        relativePath,
        objectKey: uploaded.id,
        bucketName: targetFolderId,
        publicUrl: publicBase ? `${publicBase}${rawRoute}` : rawRoute,
        storedName,
        fileExt: fileExt === 'jpeg' ? 'jpg' : fileExt,
        sizeBytes: buffer.length,
        storageDriver: 'GOOGLE_DRIVE',
      };
    } catch (driveErr) {
      const msg = String(driveErr?.message || 'Google Drive upload failed');
      const isAuthErr = /invalid_grant|unauthorized|token|oauth|401|403|permission|credentials/i.test(msg);
      throw createStorageError(
        isAuthErr
          ? `Google Drive authentication failed or token expired: ${msg}`
          : `Google Drive upload failed: ${msg}`,
        {
          statusCode: isAuthErr ? 401 : 502,
          code: isAuthErr ? 'STORAGE_GDRIVE_AUTH_FAILED' : 'STORAGE_GDRIVE_UPLOAD_FAILED',
          details: msg,
        }
      );
    }
  }

  if (driverMode === 'GCS') {
    const bucket = driverConfig.gcs_bucket || process.env.GCS_BUCKET;
    let gcsCreds = null;
    try {
      gcsCreds = resolveGcsCredentials({
        credentialsJson: driverConfig.gcs_credentials_json || '',
        encryptedShopCredentials:
          driverConfig.gcs_credentials_encrypted || driverConfig.encryptedShopCredentials || '',
        encryptedPlatformCredentials:
          driverConfig.platform_gcs_credentials_encrypted || driverConfig.encryptedPlatformCredentials || '',
        projectIdOverride: driverConfig.gcs_project_id || '',
      });
    } catch (gcsCredErr) {
      throw createStorageError('GCS service account credentials are invalid.', {
        statusCode: 400,
        code: 'STORAGE_GCS_INVALID_CREDENTIALS',
        details: gcsCredErr.message,
      });
    }

    if (!bucket || (!gcsCreds && !driverConfig.storageClient)) {
      if (!driverConfig.has_explicit_gcs_config) {
        // Fallback cleanly to local disk staging volume when GCS is unconfigured in dev/default
        driverMode = 'LOCAL_DEV';
      } else {
        throw createStorageError(
          !bucket
            ? 'GCS storage is active, but the GCS bucket name is missing.'
            : 'GCS storage is active, but service account credentials are missing.',
          {
            statusCode: 400,
            code: 'STORAGE_GCS_NOT_CONFIGURED',
            details: !bucket ? 'Missing gcs_bucket' : 'Missing GCS service account credentials',
          }
        );
      }
    }

    if (driverMode === 'GCS') {
      try {
        await putObjectGcs({
          bucket,
          objectKey: relativePath,
          buffer,
          mimeType,
          gcsCreds,
          storageClient: driverConfig.storageClient || null,
        });
        const publicBase = (driverConfig.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '').replace(/\/+$/, '');
        const rawRoute = `/api/files/raw?path=${encodeURIComponent(relativePath)}`;
        return {
          relativePath,
          objectKey: relativePath,
          bucketName: bucket,
          publicUrl: publicBase ? `${publicBase}${rawRoute}` : rawRoute,
          storedName,
          fileExt: fileExt === 'jpeg' ? 'jpg' : fileExt,
          sizeBytes: buffer.length,
          storageDriver: 'GCS',
        };
      } catch (gcsErr) {
        const msg = String(gcsErr?.message || 'GCS upload failed');
        throw createStorageError(`GCS upload failed: ${msg}`, {
          statusCode: 502,
          code: 'STORAGE_GCS_UPLOAD_FAILED',
          details: msg,
        });
      }
    }
  }

  if (driverMode === 'OBJECT_STORAGE') {
    const endpoint = driverConfig.s3_endpoint || process.env.S3_ENDPOINT;
    const bucket = driverConfig.s3_bucket || process.env.S3_BUCKET;
    const region = driverConfig.s3_region || process.env.S3_REGION || 'auto';
    const accessKey = process.env.S3_ACCESS_KEY_ID;
    const secretKey = process.env.S3_SECRET_ACCESS_KEY;

    if (!endpoint || !bucket || !accessKey || !secretKey) {
      throw createStorageError('OBJECT_STORAGE selected, but S3/R2 endpoint or credentials are incomplete.', {
        statusCode: 400,
        code: 'STORAGE_S3_NOT_CONFIGURED',
      });
    }

    try {
      await putObjectS3Compat({
        endpoint,
        bucket,
        region,
        accessKey,
        secretKey,
        objectKey: relativePath,
        buffer,
        mimeType,
      });

      const publicBase = (driverConfig.s3_public_base_url || process.env.S3_PUBLIC_BASE_URL || `${endpoint.replace(/\/+$/, '')}/${bucket}`).replace(/\/+$/, '');
      return {
        relativePath,
        objectKey: relativePath,
        bucketName: bucket,
        publicUrl: `${publicBase}/${relativePath}`,
        storedName,
        fileExt: fileExt === 'jpeg' ? 'jpg' : fileExt,
        sizeBytes: buffer.length,
        storageDriver: 'OBJECT_STORAGE',
      };
    } catch (s3Err) {
      throw createStorageError(`Object storage upload failed: ${s3Err.message}`, {
        statusCode: 502,
        code: 'STORAGE_S3_UPLOAD_FAILED',
        details: s3Err.message,
      });
    }
  }

  const targetPath = assertSafeRelativePath(stagingRootDir, relativePath);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, buffer);

  const publicBase = (driverConfig.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '').replace(/\/+$/, '');
  const rawRoute = `/api/files/raw?path=${encodeURIComponent(relativePath)}`;
  const publicUrl = publicBase ? `${publicBase}${rawRoute}` : rawRoute;

  return {
    relativePath,
    objectKey: relativePath,
    bucketName: '',
    publicUrl,
    storedName,
    fileExt: fileExt === 'jpeg' ? 'jpg' : fileExt,
    sizeBytes: buffer.length,
    storageDriver: driverMode,
  };
};

export const deleteFileFromStorage = async ({
  relativePath,
  objectKey = '',
  storageDriver,
  bucketName = '',
  driverConfig = {},
}) => {
  const key = objectKey || relativePath;
  if (!key) return;
  if (storageDriver === 'GOOGLE_DRIVE') {
    const creds = resolveGoogleDriveCredentials({
      credentialsJson: driverConfig.gdrive_credentials_json || '',
      encryptedShopCredentials: driverConfig.gdrive_credentials_encrypted || '',
      encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted || '',
    });
    if (creds && objectKey) {
      await deleteGoogleDriveFile({
        driveFileId: objectKey,
        creds,
        fetchImpl: driverConfig.fetchImpl || fetch,
      });
    }
    return;
  }
  if (storageDriver === 'GCS') {
    const bucket = bucketName || driverConfig.gcs_bucket || process.env.GCS_BUCKET || '';
    await deleteObjectGcs({
      bucket,
      objectKey: key,
      driverConfig,
      storageClient: driverConfig.storageClient || null,
    });
    return;
  }
  if (storageDriver === 'OBJECT_STORAGE') {
    return;
  }
  const rootDir = getMediaRootDir();
  const targetPath = assertSafeRelativePath(rootDir, relativePath);
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
};
