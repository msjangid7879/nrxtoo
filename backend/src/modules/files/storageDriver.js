import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Storage } from '@google-cloud/storage';
import { config } from '../../config/index.js';
import { decryptSecret } from '../../utils/razorpayHelpers.js';

export const ALLOWED_MODULES = [
  'branding',
  'sku',
  'skus',
  'inventory',
  'production',
  'hr',
  'invoices',
  'general',
  'platform',
];
export const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'pdf', '3dm', 'stl', 'obj']);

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
  if (process.env.GCS_BUCKET && resolveGcsCredentials()) {
    return 'GCS';
  }
  if (
    process.env.S3_BUCKET &&
    process.env.S3_ENDPOINT &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY
  ) {
    return 'OBJECT_STORAGE';
  }
  if (process.env.MEDIA_ROOT_DIR || process.env.NODE_ENV === 'production') {
    return 'VOLUME';
  }
  return 'LOCAL_DEV';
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
    case 'stl':
      return 'model/stl';
    case 'obj':
      return 'model/obj';
    case '3dm':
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
    const bucket = rawEntity.includes('banner') ? 'banners' : 'logo';
    return `shops/${shopFolder}/branding/${bucket}/${storedName}`;
  }

  if (mod === 'sku') {
    const skuFolder = sanitizeSegment(entityRef, 'unassigned');
    return `shops/${shopFolder}/sku/${skuFolder}/${storedName}`;
  }

  if (mod === 'inventory') {
    let invSub = 'general';
    if (rawEntity.includes('stone')) invSub = 'stones';
    else if (rawEntity.includes('metal') || rawEntity.includes('component')) invSub = 'metals';
    else if (rawEntity.includes('tool') || rawEntity.includes('equipment')) invSub = 'tools';
    else if (rawEntity.includes('old')) invSub = 'old-gold';
    else if (rawEntity && rawEntity !== 'misc') invSub = sanitizeSegment(entityRef, 'general');
    return `shops/${shopFolder}/inventory/${invSub}/${storedName}`;
  }

  if (mod === 'production') {
    const prodSub = rawEntity.includes('qc') || rawEntity.includes('defect') ? 'qc' : sanitizeSegment(entityRef, 'qc');
    return `shops/${shopFolder}/production/${prodSub}/${storedName}`;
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
    throw new Error('shopId is required for multi-tenant file storage.');
  }
  if (String(originalName).includes('..') || String(entityRef).includes('..')) {
    throw new Error('Invalid path characters detected.');
  }

  const parsed = path.parse(path.basename(originalName));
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
    throw new Error(`Unsupported file type ".${fileExt}". Allowed: jpg, jpeg, png, webp, gif, svg, pdf, 3dm, stl, obj.`);
  }

  const baseName = sanitizeSegment(parsed.name, 'asset').slice(0, 60);
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storedName = `${uniqueSuffix}-${baseName}.${fileExt}`;

  const relativePath = buildTenantObjectKey({
    shopId,
    module,
    entityRef,
    storedName,
    isPlatformInternal,
  });
  const driverMode = driverConfig.driver_mode || detectDefaultDriverMode();

  if (driverMode === 'GCS') {
    const bucket = driverConfig.gcs_bucket || process.env.GCS_BUCKET;
    if (!bucket) {
      throw new Error('GCS selected, but GCS bucket name is missing.');
    }
    const gcsCreds = resolveGcsCredentials({
      credentialsJson: driverConfig.gcs_credentials_json || '',
      encryptedShopCredentials:
        driverConfig.gcs_credentials_encrypted || driverConfig.encryptedShopCredentials || '',
      encryptedPlatformCredentials:
        driverConfig.platform_gcs_credentials_encrypted || driverConfig.encryptedPlatformCredentials || '',
      projectIdOverride: driverConfig.gcs_project_id || '',
    });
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
  }

  if (driverMode === 'OBJECT_STORAGE') {
    const endpoint = driverConfig.s3_endpoint || process.env.S3_ENDPOINT;
    const bucket = driverConfig.s3_bucket || process.env.S3_BUCKET;
    const region = driverConfig.s3_region || process.env.S3_REGION || 'auto';
    const accessKey = process.env.S3_ACCESS_KEY_ID;
    const secretKey = process.env.S3_SECRET_ACCESS_KEY;

    if (!endpoint || !bucket || !accessKey || !secretKey) {
      throw new Error('OBJECT_STORAGE selected, but S3/R2 environment credentials are missing.');
    }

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
  }

  const rootDir = getMediaRootDir();
  const targetPath = assertSafeRelativePath(rootDir, relativePath);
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
