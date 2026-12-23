import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../../config/index.js';

export const ALLOWED_MODULES = ['branding', 'skus', 'inventory', 'production', 'invoices', 'general'];
export const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'pdf']);

export const getMediaRootDir = () => {
  return path.resolve(process.env.MEDIA_ROOT_DIR || config.uploadDir);
};

export const detectDefaultDriverMode = () => {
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
    default:
      return 'application/octet-stream';
  }
};

export const sanitizeSegment = (value, fallback = 'misc') => {
  const raw = String(value || '').trim();
  if (!raw || raw.includes('..') || raw.includes('\0')) {
    return fallback;
  }
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
};

export const normalizeModuleName = (mod) => {
  const candidate = String(mod || 'general').trim().toLowerCase();
  if (candidate.includes('..') || candidate.includes('/') || candidate.includes('\\')) {
    throw new Error('Invalid module path segment.');
  }
  return ALLOWED_MODULES.includes(candidate) ? candidate : 'general';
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

export const checkStorageWritability = async (driverConfig = {}) => {
  const mode = driverConfig.driver_mode || detectDefaultDriverMode();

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
}) => {
  if (!shopId) {
    throw new Error('shopId is required for multi-tenant file storage.');
  }
  if (String(originalName).includes('..') || String(entityRef).includes('..')) {
    throw new Error('Invalid path characters detected.');
  }

  const shopFolder = formatShopFolder(shopId);
  const safeModule = normalizeModuleName(module);
  const safeEntityRef = sanitizeSegment(entityRef, 'misc');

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
    throw new Error(`Unsupported file type ".${fileExt}". Allowed: jpg, jpeg, png, webp, gif, svg, pdf.`);
  }

  const baseName = sanitizeSegment(parsed.name, 'asset').slice(0, 60);
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storedName = `${uniqueSuffix}-${baseName}.${fileExt}`;

  const relativePath = `${shopFolder}/${safeModule}/${safeEntityRef}/${storedName}`;
  const driverMode = driverConfig.driver_mode || detectDefaultDriverMode();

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
    publicUrl,
    storedName,
    fileExt: fileExt === 'jpeg' ? 'jpg' : fileExt,
    sizeBytes: buffer.length,
    storageDriver: driverMode,
  };
};

export const deleteFileFromStorage = async ({ relativePath, storageDriver }) => {
  if (!relativePath || storageDriver === 'OBJECT_STORAGE') {
    return;
  }
  const rootDir = getMediaRootDir();
  const targetPath = assertSafeRelativePath(rootDir, relativePath);
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
};
