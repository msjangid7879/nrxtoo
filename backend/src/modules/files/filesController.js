import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { getClient, query } from '../../database/db.js';
import { encryptSecret } from '../../utils/razorpayHelpers.js';
import { ensureSkuBomTables } from '../inventory/skuBomController.js';
import {
  STANDARD_MEDIA_SUBFOLDERS,
  SKU_MATCH_CATEGORY_FOLDERS,
  extractGoogleDriveFolderId,
  matchFilenameToSkuMap,
  sortAndDedupeMatchedUrls,
} from '../../utils/skuMediaMatchUtils.js';
import {
  parseGoogleDriveCredentials,
  resolveGoogleDriveCredentials,
  listGoogleDriveFolderFiles,
  exchangeGoogleDriveAccessToken,
} from './googleDriveDriver.js';
import {
  ALLOWED_MODULES,
  assertSafeRelativePath,
  checkStorageWritability,
  createGcsStorageClient,
  deleteFileFromStorage,
  detectDefaultDriverMode,
  fetchObjectGcs,
  fetchObjectGoogleDrive,
  formatShopFolder,
  getMediaRootDir,
  getMimeTypeFromExt,
  normalizeModuleName,
  probeGcsConnection,
  probeGoogleDriveConnection,
  provisionShopFolderHierarchy,
  resolveGcsCredentials,
  sanitizeSegment,
  saveFileToStorage,
} from './storageDriver.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let tablesEnsured = false;

export const ensureFilesTables = async () => {
  if (tablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS shop_files (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      module VARCHAR(40) NOT NULL DEFAULT 'general',
      entity_ref VARCHAR(120) DEFAULT 'misc',
      original_name VARCHAR(255) NOT NULL,
      stored_name VARCHAR(255) NOT NULL,
      relative_path TEXT NOT NULL,
      public_url TEXT NOT NULL,
      mime_type VARCHAR(120),
      file_ext VARCHAR(20),
      size_bytes BIGINT DEFAULT 0,
      storage_driver VARCHAR(30) NOT NULL,
      bucket_name TEXT,
      object_key TEXT,
      uploaded_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await query(`ALTER TABLE shop_files ADD COLUMN IF NOT EXISTS bucket_name TEXT;`);
  await query(`ALTER TABLE shop_files ADD COLUMN IF NOT EXISTS object_key TEXT;`);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_shop_files_shop_module
    ON shop_files (shop_id, module, created_at DESC);
  `);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_shop_files_shop_date
    ON shop_files (shop_id, created_at DESC);
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS shop_storage_configs (
      shop_id VARCHAR(36) PRIMARY KEY,
      driver_mode VARCHAR(30),
      public_base_url TEXT,
      gcs_bucket TEXT,
      gcs_project_id TEXT,
      gcs_credentials_encrypted TEXT,
      gcs_service_account_email VARCHAR(255),
      s3_endpoint TEXT,
      s3_bucket TEXT,
      s3_region VARCHAR(60),
      s3_public_base_url TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gcs_bucket TEXT;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gcs_project_id TEXT;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gcs_credentials_encrypted TEXT;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gcs_service_account_email VARCHAR(255);`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gdrive_folder_id TEXT;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gdrive_folder_name VARCHAR(255);`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gdrive_auth_type VARCHAR(30);`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gdrive_credentials_encrypted TEXT;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gdrive_account_email VARCHAR(255);`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gdrive_folder_map JSONB DEFAULT '{}'::jsonb;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS provisioned_folders JSONB DEFAULT '[]'::jsonb;`);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS last_provisioned_at TIMESTAMPTZ;`);
  await query(`
    CREATE TABLE IF NOT EXISTS platform_storage_configs (
      id VARCHAR(32) PRIMARY KEY DEFAULT 'DEFAULT',
      driver_mode VARCHAR(30),
      public_base_url TEXT,
      gcs_bucket TEXT,
      gcs_project_id TEXT,
      gcs_credentials_encrypted TEXT,
      gcs_service_account_email VARCHAR(255),
      gdrive_folder_id TEXT,
      gdrive_folder_name VARCHAR(255),
      gdrive_auth_type VARCHAR(30),
      gdrive_credentials_encrypted TEXT,
      gdrive_account_email VARCHAR(255),
      gdrive_folder_map JSONB DEFAULT '{}'::jsonb,
      provisioned_folders JSONB DEFAULT '[]'::jsonb,
      last_provisioned_at TIMESTAMPTZ,
      s3_endpoint TEXT,
      s3_bucket TEXT,
      s3_region VARCHAR(60),
      s3_public_base_url TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS gdrive_folder_id TEXT;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS gdrive_folder_name VARCHAR(255);`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS gdrive_auth_type VARCHAR(30);`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS gdrive_credentials_encrypted TEXT;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS gdrive_account_email VARCHAR(255);`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS gdrive_folder_map JSONB DEFAULT '{}'::jsonb;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS provisioned_folders JSONB DEFAULT '[]'::jsonb;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS last_provisioned_at TIMESTAMPTZ;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS s3_endpoint TEXT;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS s3_bucket TEXT;`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS s3_region VARCHAR(60);`);
  await query(`ALTER TABLE platform_storage_configs ADD COLUMN IF NOT EXISTS s3_public_base_url TEXT;`);
  await ensureAuditColumnsForTables(['shop_files', 'shop_storage_configs', 'platform_storage_configs']);
  tablesEnsured = true;
};

const getFilesActor = (req) => {
  const actor = getAuditActor(req);
  if (actor.id || actor.name) return actor;
  const p = req?.platformUser;
  if (p) {
    return {
      id: p.id ? String(p.id) : null,
      name: String(p.full_name || p.user_id || p.email || 'Platform Admin'),
    };
  }
  return { id: null, name: 'System' };
};

const validateAndEncryptGcsCredentials = (rawJson, fallbackProjectId = '') => {
  const trimmed = String(rawJson || '').trim();
  if (!trimmed) {
    return {
      provided: false,
      encrypted: '',
      clientEmail: '',
      projectId: String(fallbackProjectId || '').trim(),
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('GCS Service Account JSON must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.client_email || !parsed.private_key) {
    throw new Error('GCS Service Account JSON must contain "client_email" and "private_key".');
  }
  return {
    provided: true,
    encrypted: encryptSecret(trimmed),
    clientEmail: String(parsed.client_email).trim(),
    projectId: String(fallbackProjectId || parsed.project_id || '').trim(),
  };
};

const validateAndEncryptGoogleDriveCredentials = ({
  credentialsJson = '',
  oauthClientId = '',
  oauthClientSecret = '',
  oauthRefreshToken = '',
} = {}) => {
  const rawJson = String(credentialsJson || '').trim();
  const cid = String(oauthClientId || '').trim();
  const csec = String(oauthClientSecret || '').trim();
  const rtok = String(oauthRefreshToken || '').trim();

  if (!rawJson && !(cid || csec || rtok)) {
    return {
      provided: false,
      encrypted: '',
      authType: '',
      accountEmail: '',
    };
  }

  let payloadStr = rawJson;
  if (!payloadStr) {
    if (!cid || !csec || !rtok) {
      throw new Error('Google Drive OAuth requires Client ID, Client Secret, and Refresh Token.');
    }
    payloadStr = JSON.stringify({
      auth_type: 'OAUTH',
      client_id: cid,
      client_secret: csec,
      refresh_token: rtok,
    });
  }

  const parsed = parseGoogleDriveCredentials(payloadStr);
  return {
    provided: true,
    encrypted: encryptSecret(payloadStr),
    authType: parsed.authType,
    accountEmail: parsed.accountLabel || '',
    normalizedJson: payloadStr,
  };
};

export const getPlatformDriverConfig = async () => {
  await ensureFilesTables();
  const res = await query(`SELECT * FROM platform_storage_configs WHERE id = 'DEFAULT' LIMIT 1`);
  const row = res.rows[0] || {};
  return {
    driver_mode: row.driver_mode || detectDefaultDriverMode(),
    public_base_url: row.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '',
    gcs_bucket: row.gcs_bucket || process.env.GCS_BUCKET || '',
    gcs_project_id: row.gcs_project_id || process.env.GCS_PROJECT_ID || '',
    gcs_credentials_encrypted: '',
    platform_gcs_credentials_encrypted: row.gcs_credentials_encrypted || '',
    encryptedPlatformCredentials: row.gcs_credentials_encrypted || '',
    gcs_service_account_email: row.gcs_service_account_email || '',
    gdrive_folder_id: row.gdrive_folder_id || process.env.GOOGLE_DRIVE_FOLDER_ID || '',
    gdrive_folder_name: row.gdrive_folder_name || '',
    gdrive_auth_type: row.gdrive_auth_type || '',
    gdrive_credentials_encrypted: '',
    platform_gdrive_credentials_encrypted: row.gdrive_credentials_encrypted || '',
    gdrive_account_email: row.gdrive_account_email || '',
    gdrive_folder_map: row.gdrive_folder_map && typeof row.gdrive_folder_map === 'object' ? row.gdrive_folder_map : {},
    provisioned_folders: Array.isArray(row.provisioned_folders) ? row.provisioned_folders : [],
    last_provisioned_at: row.last_provisioned_at || null,
    s3_endpoint: row.s3_endpoint || process.env.S3_ENDPOINT || '',
    s3_bucket: row.s3_bucket || process.env.S3_BUCKET || '',
    s3_region: row.s3_region || process.env.S3_REGION || 'auto',
    s3_public_base_url: row.s3_public_base_url || process.env.S3_PUBLIC_BASE_URL || '',
    has_platform_override: Boolean(
      res.rows[0]?.driver_mode ||
      res.rows[0]?.gcs_bucket ||
      res.rows[0]?.gcs_credentials_encrypted ||
      res.rows[0]?.gdrive_folder_id ||
      res.rows[0]?.gdrive_credentials_encrypted ||
      res.rows[0]?.s3_endpoint
    ),
    updated_at: row.updated_at || null,
  };
};

export const getShopDriverConfig = async (shopId) => {
  await ensureFilesTables();
  const [shopRes, platformCfg] = await Promise.all([
    query(`SELECT * FROM shop_storage_configs WHERE shop_id = $1`, [shopId]),
    getPlatformDriverConfig(),
  ]);
  const row = shopRes.rows[0] || {};
  const resolvedGcsBucket = row.gcs_bucket || platformCfg.gcs_bucket || process.env.GCS_BUCKET || '';
  const hasExplicitGcs = Boolean(
    row.driver_mode === 'GCS' ||
      platformCfg.driver_mode === 'GCS' ||
      resolvedGcsBucket ||
      row.gcs_credentials_encrypted ||
      platformCfg.encryptedPlatformCredentials ||
      process.env.GCS_SERVICE_ACCOUNT_JSON ||
      process.env.GCS_CLIENT_EMAIL ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
  const rawMode = row.driver_mode || (platformCfg.has_platform_override ? platformCfg.driver_mode : '') || detectDefaultDriverMode();
  return {
    driver_mode: rawMode || 'LOCAL_DEV',
    has_explicit_gcs_config: hasExplicitGcs,
    public_base_url: row.public_base_url || platformCfg.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '',
    gcs_bucket: resolvedGcsBucket,
    gcs_project_id: row.gcs_project_id || platformCfg.gcs_project_id || process.env.GCS_PROJECT_ID || '',
    gcs_credentials_encrypted: row.gcs_credentials_encrypted || '',
    platform_gcs_credentials_encrypted: platformCfg.encryptedPlatformCredentials || '',
    encryptedShopCredentials: row.gcs_credentials_encrypted || '',
    encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials || '',
    gcs_service_account_email: row.gcs_service_account_email || platformCfg.gcs_service_account_email || '',
    gdrive_folder_id: row.gdrive_folder_id || '',
    gdrive_folder_name: row.gdrive_folder_name || '',
    gdrive_auth_type: row.gdrive_auth_type || platformCfg.gdrive_auth_type || '',
    gdrive_credentials_encrypted: '',
    platform_gdrive_credentials_encrypted: platformCfg.platform_gdrive_credentials_encrypted || '',
    gdrive_account_email: platformCfg.gdrive_account_email || row.gdrive_account_email || '',
    gdrive_folder_map:
      row.gdrive_folder_map && typeof row.gdrive_folder_map === 'object' ? row.gdrive_folder_map : {},
    provisioned_folders: Array.isArray(row.provisioned_folders) ? row.provisioned_folders : [],
    last_provisioned_at: row.last_provisioned_at || null,
    s3_endpoint: row.s3_endpoint || platformCfg.s3_endpoint || process.env.S3_ENDPOINT || '',
    s3_bucket: row.s3_bucket || platformCfg.s3_bucket || process.env.S3_BUCKET || '',
    s3_region: row.s3_region || platformCfg.s3_region || process.env.S3_REGION || 'auto',
    s3_public_base_url: row.s3_public_base_url || platformCfg.s3_public_base_url || process.env.S3_PUBLIC_BASE_URL || '',
    has_shop_override: Boolean(
      row.driver_mode ||
      row.gcs_bucket ||
      row.gcs_credentials_encrypted ||
      row.gdrive_folder_id ||
      row.gdrive_credentials_encrypted
    ),
    updated_at: row.updated_at || platformCfg.updated_at || null,
  };
};

const sanitizeDriverConfigForResponse = (
  driverConfig,
  extras = {},
  { forPlatformAdmin = false } = {}
) => {
  const credMeta = resolveGcsCredentials({
    encryptedShopCredentials: driverConfig.encryptedShopCredentials,
    encryptedPlatformCredentials: driverConfig.encryptedPlatformCredentials,
    projectIdOverride: driverConfig.gcs_project_id,
  });
  const gdriveCredMeta = resolveGoogleDriveCredentials({
    encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted,
  });
  const rawWritability = extras?.writability || null;
  const safeTenantWritability = rawWritability
    ? {
        writable: Boolean(rawWritability.writable),
        mode: rawWritability.mode || driverConfig.driver_mode,
        target:
          driverConfig.driver_mode === 'GOOGLE_DRIVE'
            ? driverConfig.gdrive_folder_name || 'Google Drive (Connected Folder)'
            : 'NRXTOO Cloud Storage',
        ...(rawWritability.error && !rawWritability.writable
          ? {
              error:
                driverConfig.driver_mode === 'GCS'
                  ? 'Managed Cloud Storage (GCS) is awaiting Super Admin setup.'
                  : rawWritability.error,
            }
          : {}),
      }
    : null;

  const baseTenant = {
    driver_mode: driverConfig.driver_mode,
    storage_choice: driverConfig.driver_mode === 'GOOGLE_DRIVE' ? 'GOOGLE_DRIVE' : 'GCS',
    gcs_credentials_configured: Boolean(credMeta && driverConfig.gcs_bucket),
    cloud_storage_configured: Boolean(credMeta && driverConfig.gcs_bucket),
    gdrive_folder_id: driverConfig.gdrive_folder_id || '',
    gdrive_folder_name: driverConfig.gdrive_folder_name || '',
    gdrive_auth_type: gdriveCredMeta?.authType || driverConfig.gdrive_auth_type || '',
    gdrive_credentials_configured: Boolean(gdriveCredMeta),
    gdrive_platform_email: gdriveCredMeta?.accountLabel || driverConfig.gdrive_account_email || null,
    gdrive_account_email: gdriveCredMeta?.accountLabel || driverConfig.gdrive_account_email || null,
    gdrive_connected: Boolean(driverConfig.driver_mode === 'GOOGLE_DRIVE' && driverConfig.gdrive_folder_id && gdriveCredMeta),
    gdrive_folder_map: driverConfig.gdrive_folder_map || {},
    provisioned_folders: Array.isArray(driverConfig.provisioned_folders) ? driverConfig.provisioned_folders : [],
    last_provisioned_at: driverConfig.last_provisioned_at || null,
    standard_subfolders: STANDARD_MEDIA_SUBFOLDERS,
    allowed_modules: ALLOWED_MODULES,
    ...extras,
    ...(safeTenantWritability && !forPlatformAdmin ? { writability: safeTenantWritability } : {}),
  };

  if (!forPlatformAdmin) {
    return baseTenant;
  }

  return {
    ...baseTenant,
    detected_env_driver: detectDefaultDriverMode(),
    media_root_dir: getMediaRootDir(),
    public_base_url: driverConfig.public_base_url || '',
    gcs_bucket: driverConfig.gcs_bucket || '',
    gcs_project_id: driverConfig.gcs_project_id || credMeta?.projectId || '',
    gcs_shop_credentials_saved: Boolean(driverConfig.encryptedShopCredentials),
    gcs_platform_credentials_saved: Boolean(driverConfig.encryptedPlatformCredentials),
    gcs_credential_source: credMeta?.source || null,
    gcs_service_account_email: credMeta?.clientEmail || driverConfig.gcs_service_account_email || null,
    gdrive_platform_credentials_saved: Boolean(driverConfig.platform_gdrive_credentials_encrypted),
    gdrive_credential_source: gdriveCredMeta?.source || null,
    s3_endpoint: driverConfig.s3_endpoint || '',
    s3_bucket: driverConfig.s3_bucket || '',
    s3_region: driverConfig.s3_region || 'auto',
    s3_public_base_url: driverConfig.s3_public_base_url || '',
    s3_credentials_configured: Boolean(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY),
  };
};

const parseDataUrl = (dataUrl, fallbackName = 'upload.png') => {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid base64 dataUrl payload.');
  }
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return { mimeType, buffer, originalName: fallbackName };
};

export const uploadShopFiles = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    const rawModule = req.body?.module || req.query?.module || 'general';
    const rawEntityRef = req.body?.entityRef || req.body?.entity_ref || req.query?.entityRef || 'misc';

    if (String(rawModule).includes('..') || String(rawEntityRef).includes('..')) {
      return res.status(400).json({ success: false, message: 'Invalid path segment.' });
    }

    const isPlatformInternal = String(rawModule).toLowerCase() === 'platform';
    if (isPlatformInternal && req.user?.role !== 'PLATFORM_SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Forbidden: platform/internal storage is restricted.' });
    }

    const moduleName = normalizeModuleName(rawModule);
    const entityRef = sanitizeSegment(rawEntityRef, 'misc');
    const driverConfig = await getShopDriverConfig(shopId);

    const incoming = [];
    if (req.files?.file) {
      incoming.push(...req.files.file);
    }
    if (req.files?.files) {
      incoming.push(...req.files.files);
    }
    if (req.file) {
      incoming.push(req.file);
    }
    if (incoming.length === 0 && req.body?.dataUrl) {
      const parsed = parseDataUrl(req.body.dataUrl, req.body.filename || 'asset.png');
      incoming.push({
        originalname: parsed.originalName,
        mimetype: parsed.mimeType,
        buffer: parsed.buffer,
      });
    }

    if (incoming.length === 0) {
      return res.status(400).json({ success: false, message: 'No file or dataUrl provided.' });
    }

    const savedRecords = [];
    fs.mkdirSync(getMediaRootDir(), { recursive: true });
    for (const item of incoming) {
      const origName = String(item.originalname || 'upload.bin').trim() || 'upload.bin';
      const mime = String(item.mimetype || 'application/octet-stream').trim();
      const stored = await saveFileToStorage({
        shopId,
        module: moduleName,
        entityRef,
        originalName: origName,
        mimeType: mime,
        buffer: item.buffer,
        driverConfig,
        isPlatformInternal,
      });

      const id = crypto.randomUUID();
      const actor = getAuditActor(req);
      const uploadedBy = actor.name || actor.id || null;
      const insertRes = await query(
        `INSERT INTO shop_files (
          id, shop_id, module, entity_ref, original_name, stored_name,
          relative_path, public_url, mime_type, file_ext, size_bytes,
          storage_driver, bucket_name, object_key,
          uploaded_by, created_by_id, created_by_name, updated_by_id, updated_by_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        RETURNING *`,
        [
          id,
          shopId,
          moduleName,
          entityRef,
          origName,
          stored.storedName,
          stored.relativePath,
          stored.publicUrl,
          mime,
          stored.fileExt,
          stored.sizeBytes,
          stored.storageDriver,
          stored.bucketName || null,
          stored.objectKey || stored.relativePath,
          uploadedBy,
          actor.id,
          actor.name,
          actor.id,
          actor.name,
        ]
      );
      savedRecords.push(insertRes.rows[0]);
    }

    res.status(201).json({
      success: true,
      file: savedRecords[0],
      files: savedRecords,
    });
  } catch (err) {
    console.error('[uploadShopFiles Error]:', err);
    const status =
      Number(err?.statusCode) ||
      (err?.message && (err.message.includes('Invalid') || err.message.includes('Unsupported')) ? 400 : 500);
    const errMsg = err?.message || 'File upload failed';
    const details = err?.details || err?.code || null;
    return res.status(status).json({
      success: false,
      error: errMsg,
      details,
      code: err?.code || 'FILE_UPLOAD_FAILED',
      message: details && details !== errMsg ? `${errMsg} (${details})` : errMsg,
    });
  }
};

const STORAGE_QUOTA_GB_MAP = {
  storage_free: 5,
  storage_25: 25,
  storage_100: 100,
  storage_500: 500,
};

const getShopStorageQuota = async (shopId) => {
  await ensureFilesTables();
  let tierId = 'storage_free';
  try {
    const shopRes = await query(`SELECT selected_storage_tier FROM shops WHERE id = $1`, [shopId]);
    if (shopRes.rows[0]?.selected_storage_tier) {
      tierId = shopRes.rows[0].selected_storage_tier;
    }
  } catch (_colMissing) {
    // fallback if column not yet migrated
  }
  const quotaGb = STORAGE_QUOTA_GB_MAP[tierId] || 5;
  const quotaBytes = quotaGb * 1024 * 1024 * 1024;
  const usageRes = await query(
    `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes FROM shop_files WHERE shop_id = $1`,
    [shopId]
  );
  const usedBytes = Number(usageRes.rows[0]?.used_bytes || 0);
  const percentUsed = Math.min(100, Number(((usedBytes / quotaBytes) * 100).toFixed(2)));
  return {
    used_bytes: usedBytes,
    quota_gb: quotaGb,
    quota_bytes: quotaBytes,
    percent_used: percentUsed,
    plan_label: `${quotaGb} GB Plan`,
  };
};

export const listShopFiles = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    const { module: modFilter, ext, q } = req.query;

    const params = [shopId];
    const where = ['shop_id = $1'];

    if (modFilter && modFilter !== 'all') {
      params.push(String(modFilter).toLowerCase());
      where.push(`module = $${params.length}`);
    }
    if (ext && ext !== 'all') {
      const normalizedExt = String(ext).toLowerCase() === 'jpeg' ? 'jpg' : String(ext).toLowerCase();
      params.push(normalizedExt);
      where.push(`LOWER(file_ext) = $${params.length}`);
    }
    if (q && String(q).trim()) {
      params.push(`%${String(q).trim()}%`);
      where.push(`(original_name ILIKE $${params.length} OR entity_ref ILIKE $${params.length} OR relative_path ILIKE $${params.length})`);
    }

    const filesRes = await query(
      `SELECT * FROM shop_files WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 500`,
      params
    );

    const statsRes = await query(
      `SELECT
        COUNT(*)::int AS total_count,
        COALESCE(SUM(size_bytes), 0)::bigint AS total_bytes,
        COUNT(*) FILTER (WHERE module = 'branding')::int AS branding_count,
        COUNT(*) FILTER (WHERE module IN ('sku', 'skus', 'inventory'))::int AS inventory_sku_count,
        COUNT(*) FILTER (WHERE module = 'production')::int AS production_count
       FROM shop_files
       WHERE shop_id = $1`,
      [shopId]
    );

    const quota = await getShopStorageQuota(shopId);

    res.json({
      success: true,
      files: filesRes.rows,
      stats: statsRes.rows[0] || {
        total_count: 0,
        total_bytes: 0,
        branding_count: 0,
        inventory_sku_count: 0,
        production_count: 0,
      },
      quota,
    });
  } catch (err) {
    next(err);
  }
};

export const deleteShopFile = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const { id } = req.params;
    const shopId = req.shopId;

    const existing = await query(
      `SELECT * FROM shop_files WHERE id = $1 AND shop_id = $2`,
      [id, shopId]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'File not found for this shop.' });
    }

    const file = existing.rows[0];
    const driverConfig = await getShopDriverConfig(shopId);
    await deleteFileFromStorage({
      relativePath: file.relative_path,
      objectKey: file.object_key || file.relative_path,
      storageDriver: file.storage_driver,
      bucketName: file.bucket_name,
      driverConfig,
    });

    await query(`DELETE FROM shop_files WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    res.json({ success: true, message: 'File deleted.' });
  } catch (err) {
    next(err);
  }
};

export const getFilesConfig = async (req, res, next) => {
  try {
    const driverConfig = await getShopDriverConfig(req.shopId);
    const [writability, quota] = await Promise.all([
      checkStorageWritability(driverConfig),
      getShopStorageQuota(req.shopId),
    ]);
    res.json({
      success: true,
      config: sanitizeDriverConfigForResponse(driverConfig, { writability, quota }),
    });
  } catch (err) {
    next(err);
  }
};

export const updateFilesConfig = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    const {
      driver_mode,
      public_base_url = '',
      gcs_bucket = '',
      gcs_project_id = '',
      gcs_credentials_json = '',
      clear_gcs_credentials = false,
      gdrive_folder_id = '',
      gdrive_credentials_json = '',
      gdrive_client_id = '',
      gdrive_client_secret = '',
      gdrive_refresh_token = '',
      clear_gdrive_credentials = false,
      s3_endpoint = '',
      s3_bucket = '',
    } = req.body || {};

    if (
      String(gcs_credentials_json || '').trim() ||
      String(gcs_bucket || '').trim() ||
      String(gcs_project_id || '').trim() ||
      clear_gcs_credentials ||
      String(public_base_url || '').trim() ||
      String(s3_endpoint || '').trim() ||
      String(s3_bucket || '').trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Cloud bucket, project ID, and Service Account credentials are managed centrally by NRXTOO Super Admin.',
      });
    }

    if (
      String(gdrive_credentials_json || '').trim() ||
      String(gdrive_client_id || '').trim() ||
      String(gdrive_client_secret || '').trim() ||
      String(gdrive_refresh_token || '').trim() ||
      clear_gdrive_credentials
    ) {
      return res.status(400).json({
        success: false,
        message: 'Google Drive credentials are managed exclusively by Super Admin. Share your Drive folder with the platform Service Account email and provide only your Drive Folder Link or ID.',
      });
    }

    if (driver_mode && !['GCS', 'GOOGLE_DRIVE'].includes(driver_mode)) {
      return res.status(400).json({
        success: false,
        message: 'Tenants can select NRXTOO Cloud Storage (GCS) or Google Drive (GOOGLE_DRIVE).',
      });
    }

    const nextDriver = driver_mode === 'GOOGLE_DRIVE' ? 'GOOGLE_DRIVE' : 'GCS';

    const [existingShopRes, platformCfg] = await Promise.all([
      query(`SELECT * FROM shop_storage_configs WHERE shop_id = $1`, [shopId]),
      getPlatformDriverConfig(),
    ]);
    const existingRow = existingShopRes.rows[0] || {};

    const nextEncryptedCreds = '';
    const nextServiceAccountEmail = '';
    const nextBucket = String(platformCfg.gcs_bucket || process.env.GCS_BUCKET || '').trim();
    const nextProjectId = String(platformCfg.gcs_project_id || process.env.GCS_PROJECT_ID || '').trim();

    const normalizedDriveFolderId = extractGoogleDriveFolderId(
      gdrive_folder_id || existingRow.gdrive_folder_id || ''
    );
    if (gdrive_folder_id && !normalizedDriveFolderId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Google Drive Folder Link or ID.',
      });
    }
    if (nextDriver === 'GOOGLE_DRIVE' && !normalizedDriveFolderId) {
      return res.status(400).json({
        success: false,
        message: 'Please paste your Google Drive Folder Link or ID before connecting.',
      });
    }
    const nextDriveEncryptedCreds = '';
    const nextDriveAuthType = platformCfg.gdrive_auth_type || '';
    const nextDriveAccountEmail = platformCfg.gdrive_account_email || '';

    const candidateDriverConfig = {
      driver_mode: nextDriver,
      public_base_url: platformCfg.public_base_url || '',
      gcs_bucket: nextBucket,
      gcs_project_id: nextProjectId,
      gcs_credentials_json: '',
      gcs_credentials_encrypted: '',
      platform_gcs_credentials_encrypted: platformCfg.encryptedPlatformCredentials,
      encryptedShopCredentials: '',
      encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials,
      gdrive_folder_id: normalizedDriveFolderId,
      gdrive_credentials_json: '',
      gdrive_credentials_encrypted: '',
      platform_gdrive_credentials_encrypted: platformCfg.platform_gdrive_credentials_encrypted,
    };

    const writability = await checkStorageWritability(candidateDriverConfig);
    if (!writability.writable) {
      return res.status(400).json({
        success: false,
        message:
          nextDriver === 'GCS'
            ? 'NRXTOO Cloud Storage (GCS) is not configured yet by Super Admin. Please contact your platform administrator.'
            : writability.error || 'Target storage driver is not writable.',
        writability,
      });
    }

    let probe = null;
    let folderProv = null;
    let nextDriveFolderName = existingRow.gdrive_folder_name || '';
    let nextDriveFolderMap = existingRow.gdrive_folder_map || {};
    let nextProvisionedFolders = Array.isArray(existingRow.provisioned_folders) ? existingRow.provisioned_folders : [];

    if (nextDriver === 'GOOGLE_DRIVE') {
      probe = await probeGoogleDriveConnection({
        shopId,
        folderIdOrUrl: normalizedDriveFolderId,
        encryptedPlatformCredentials: platformCfg.platform_gdrive_credentials_encrypted,
      });
      if (!probe.ok) {
        return res.status(400).json({
          success: false,
          message: probe.error || 'Google Drive connection verification failed.',
          writability: { ...writability, writable: false, error: probe.error },
          probe,
        });
      }
      nextDriveFolderName = probe.folder_name || nextDriveFolderName;
      nextDriveFolderMap = probe.folder_map || nextDriveFolderMap;
      nextProvisionedFolders = probe.folders || nextProvisionedFolders;
    } else if (nextDriver === 'GCS') {
      probe = await probeGcsConnection({
        shopId,
        bucket: nextBucket,
        projectId: nextProjectId,
        encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials,
      });
      if (!probe.ok) {
        return res.status(400).json({
          success: false,
          message: 'NRXTOO Cloud Storage check failed. Contact Super Admin.',
          writability: { ...writability, writable: false },
        });
      }
      folderProv = await provisionShopFolderHierarchy({ shopId, driverConfig: candidateDriverConfig });
      nextProvisionedFolders = folderProv.folders || nextProvisionedFolders;
    }

    const cfgActor = getFilesActor(req);
    await query(
      `INSERT INTO shop_storage_configs (
        shop_id, driver_mode, public_base_url, gcs_bucket, gcs_project_id,
        gcs_credentials_encrypted, gcs_service_account_email,
        gdrive_folder_id, gdrive_folder_name, gdrive_auth_type,
        gdrive_credentials_encrypted, gdrive_account_email, gdrive_folder_map,
        provisioned_folders, last_provisioned_at,
        created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
      ) VALUES ($1,$2,'','','','','',$3,$4,$5,'',$6,$7::jsonb,$8::jsonb,NOW(),$9,$10,$9,$10,NOW())
      ON CONFLICT (shop_id) DO UPDATE SET
        driver_mode = EXCLUDED.driver_mode,
        public_base_url = '',
        gcs_bucket = '',
        gcs_project_id = '',
        gcs_credentials_encrypted = '',
        gcs_service_account_email = '',
        gdrive_folder_id = EXCLUDED.gdrive_folder_id,
        gdrive_folder_name = EXCLUDED.gdrive_folder_name,
        gdrive_auth_type = EXCLUDED.gdrive_auth_type,
        gdrive_credentials_encrypted = '',
        gdrive_account_email = EXCLUDED.gdrive_account_email,
        gdrive_folder_map = EXCLUDED.gdrive_folder_map,
        provisioned_folders = EXCLUDED.provisioned_folders,
        last_provisioned_at = NOW(),
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [
        shopId,
        nextDriver,
        normalizedDriveFolderId || '',
        nextDriveFolderName,
        nextDriveAuthType,
        nextDriveAccountEmail,
        JSON.stringify(nextDriveFolderMap || {}),
        JSON.stringify(nextProvisionedFolders || []),
        cfgActor.id,
        cfgActor.name,
      ]
    );

    const updatedConfig = await getShopDriverConfig(shopId);
    const updatedWritability = await checkStorageWritability(updatedConfig);
    const quota = await getShopStorageQuota(shopId);

    res.json({
      success: true,
      message:
        nextDriver === 'GOOGLE_DRIVE'
          ? `Connected to Google Drive and initialized ${nextProvisionedFolders.length} subfolders.`
          : `Active storage set to NRXTOO Cloud Storage with ${nextProvisionedFolders.length} subfolders ready.`,
      config: sanitizeDriverConfigForResponse(updatedConfig, { writability: updatedWritability, quota }),
      writability: updatedWritability,
      folders: nextProvisionedFolders,
    });
  } catch (err) {
    next(err);
  }
};

export const testGoogleDriveConnectionHandler = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    const {
      gdrive_folder_id = '',
      gdrive_credentials_json = '',
      gdrive_client_id = '',
      gdrive_client_secret = '',
      gdrive_refresh_token = '',
    } = req.body || {};

    if (
      String(gdrive_credentials_json || '').trim() ||
      String(gdrive_client_id || '').trim() ||
      String(gdrive_client_secret || '').trim() ||
      String(gdrive_refresh_token || '').trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Google Drive credentials are managed exclusively by Super Admin. Share your Drive folder with the platform Service Account email and pass only your Folder Link or ID.',
      });
    }

    const driverConfig = await getShopDriverConfig(shopId);
    const targetFolderId = extractGoogleDriveFolderId(gdrive_folder_id || driverConfig.gdrive_folder_id || '');
    if (!targetFolderId) {
      return res.status(400).json({
        success: false,
        message: 'Please paste a valid Google Drive Folder Link or Folder ID.',
      });
    }

    const probe = await probeGoogleDriveConnection({
      shopId,
      folderIdOrUrl: targetFolderId,
      encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted,
    });

    if (!probe.ok) {
      return res.status(400).json({
        success: false,
        message: probe.error,
        probe,
        folders: probe.folders || [],
      });
    }

    const actor = getFilesActor(req);
    await query(
      `INSERT INTO shop_storage_configs (
        shop_id, driver_mode, gdrive_folder_id, gdrive_folder_name, gdrive_auth_type,
        gdrive_credentials_encrypted, gdrive_account_email, gdrive_folder_map,
        provisioned_folders, last_provisioned_at,
        created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
      ) VALUES ($1,'GOOGLE_DRIVE',$2,$3,$4,'',$5,$6::jsonb,$7::jsonb,NOW(),$8,$9,$8,$9,NOW())
      ON CONFLICT (shop_id) DO UPDATE SET
        driver_mode = 'GOOGLE_DRIVE',
        gdrive_folder_id = EXCLUDED.gdrive_folder_id,
        gdrive_folder_name = COALESCE(NULLIF(EXCLUDED.gdrive_folder_name, ''), shop_storage_configs.gdrive_folder_name),
        gdrive_auth_type = COALESCE(NULLIF(EXCLUDED.gdrive_auth_type, ''), shop_storage_configs.gdrive_auth_type),
        gdrive_credentials_encrypted = '',
        gdrive_account_email = COALESCE(NULLIF(EXCLUDED.gdrive_account_email, ''), shop_storage_configs.gdrive_account_email),
        gdrive_folder_map = EXCLUDED.gdrive_folder_map,
        provisioned_folders = EXCLUDED.provisioned_folders,
        last_provisioned_at = NOW(),
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [
        shopId,
        targetFolderId,
        probe.folder_name || '',
        probe.auth_type || '',
        probe.account_email || '',
        JSON.stringify(probe.folder_map || {}),
        JSON.stringify(probe.folders || []),
        actor.id,
        actor.name,
      ]
    );

    const updatedConfig = await getShopDriverConfig(shopId);
    const [writability, quota] = await Promise.all([
      checkStorageWritability(updatedConfig),
      getShopStorageQuota(shopId),
    ]);

    res.status(200).json({
      success: true,
      message: probe.message,
      config: sanitizeDriverConfigForResponse(updatedConfig, { writability, quota }),
      probe,
      folders: probe.folders || [],
    });
  } catch (err) {
    next(err);
  }
};

export const provisionShopFoldersHandler = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    if (String(req.body?.gcs_bucket || '').trim() || String(req.body?.gcs_project_id || '').trim()) {
      return res.status(400).json({
        success: false,
        message: 'GCS bucket and project ID are managed centrally by NRXTOO Super Admin.',
      });
    }
    const baseCfg = await getShopDriverConfig(shopId);
    const reqMode = req.body?.driver_mode;
    const effectiveMode = ['GOOGLE_DRIVE', 'GCS'].includes(reqMode)
      ? reqMode
      : baseCfg.driver_mode;

    const mergedCfg = {
      ...baseCfg,
      driver_mode: effectiveMode,
      ...(req.body?.gdrive_folder_id ? { gdrive_folder_id: extractGoogleDriveFolderId(req.body.gdrive_folder_id) } : {}),
    };

    const prov = await provisionShopFolderHierarchy({ shopId, driverConfig: mergedCfg });
    const actor = getFilesActor(req);

    await query(
      `INSERT INTO shop_storage_configs (
        shop_id, driver_mode, gdrive_folder_map, provisioned_folders, last_provisioned_at,
        created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
      ) VALUES ($1,$2,$3::jsonb,$4::jsonb,NOW(),$5,$6,$5,$6,NOW())
      ON CONFLICT (shop_id) DO UPDATE SET
        gdrive_folder_map = CASE WHEN jsonb_typeof(EXCLUDED.gdrive_folder_map) = 'object' AND EXCLUDED.gdrive_folder_map <> '{}'::jsonb THEN EXCLUDED.gdrive_folder_map ELSE shop_storage_configs.gdrive_folder_map END,
        provisioned_folders = EXCLUDED.provisioned_folders,
        last_provisioned_at = NOW(),
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [
        shopId,
        effectiveMode,
        JSON.stringify(prov.folder_map || {}),
        JSON.stringify(prov.folders || []),
        actor.id,
        actor.name,
      ]
    );

    res.json({
      success: true,
      message: `Initialized ${prov.folders.length} subfolders on ${effectiveMode === 'GOOGLE_DRIVE' ? 'Google Drive' : 'NRXTOO Cloud Storage'}.`,
      mode: effectiveMode,
      folders: prov.folders,
      folder_map: prov.folder_map || {},
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to provision shop folders.' });
  }
};

export const syncSkuMediaHandler = async (req, res, next) => {
  try {
    await ensureFilesTables();
    await ensureSkuBomTables();
    const shopId = req.shopId;
    const actor = getFilesActor(req);
    const driverConfig = await getShopDriverConfig(shopId);
    const shopFolder = formatShopFolder(shopId);

    // 1. Discover any new untracked files inside the 4 inventory category folders on the active driver
    const newlyIndexed = [];
    if (driverConfig.driver_mode === 'GOOGLE_DRIVE' && driverConfig.gdrive_folder_id) {
      const creds = resolveGoogleDriveCredentials({
        encryptedPlatformCredentials: driverConfig.platform_gdrive_credentials_encrypted,
      });
      if (creds) {
        let folderMap = driverConfig.gdrive_folder_map || {};
        const missingCat = SKU_MATCH_CATEGORY_FOLDERS.some((f) => !folderMap[f]);
        if (missingCat) {
          const prov = await provisionShopFolderHierarchy({ shopId, driverConfig });
          folderMap = { ...folderMap, ...(prov.folder_map || {}) };
        }
        const accessToken = await exchangeGoogleDriveAccessToken(creds);
        const existingDriveRes = await query(
          `SELECT id, object_key FROM shop_files WHERE shop_id = $1 AND storage_driver = 'GOOGLE_DRIVE'`,
          [shopId]
        );
        const existingDriveIds = new Set((existingDriveRes.rows || []).map((r) => String(r.object_key || '')));

        for (const catFolder of SKU_MATCH_CATEGORY_FOLDERS) {
          const driveFolderId = folderMap[catFolder];
          if (!driveFolderId) continue;
          const driveFiles = await listGoogleDriveFolderFiles({ folderId: driveFolderId, creds, accessToken });
          for (const df of driveFiles) {
            if (!df?.id || String(df.name || '').startsWith('.')) continue;
            if (existingDriveIds.has(String(df.id))) continue;
            const fileId = crypto.randomUUID();
            const ext = String(df.name || '').split('.').pop().toLowerCase().replace('jpeg', 'jpg');
            const relPath = `shops/${shopFolder}/${catFolder}/${df.id}-${sanitizeSegment(df.name, 'file')}.${ext || 'bin'}`;
            const publicUrl = `/api/files/raw?path=${encodeURIComponent(relPath)}`;
            const ins = await query(
              `INSERT INTO shop_files (
                 id, shop_id, module, entity_ref, original_name, stored_name,
                 relative_path, public_url, mime_type, file_ext, size_bytes,
                 storage_driver, bucket_name, object_key,
                 uploaded_by, created_by_id, created_by_name, updated_by_id, updated_by_name
               ) VALUES ($1,$2,'inventory',$3,$4,$5,$6,$7,$8,$9,$10,'GOOGLE_DRIVE',$11,$12,$13,$14,$15,$14,$15)
               RETURNING *`,
              [
                fileId,
                shopId,
                catFolder,
                df.name,
                `${df.id}-${df.name}`,
                relPath,
                publicUrl,
                df.mimeType || getMimeTypeFromExt(df.name),
                ext,
                Number(df.size || 0),
                driveFolderId,
                df.id,
                actor.name || actor.id || null,
                actor.id,
                actor.name,
              ]
            );
            newlyIndexed.push(ins.rows[0]);
            existingDriveIds.add(String(df.id));
          }
        }
      }
    } else if (driverConfig.driver_mode === 'VOLUME' || driverConfig.driver_mode === 'LOCAL_DEV') {
      const rootDir = getMediaRootDir();
      const existingPathsRes = await query(
        `SELECT relative_path FROM shop_files WHERE shop_id = $1`,
        [shopId]
      );
      const existingPaths = new Set((existingPathsRes.rows || []).map((r) => String(r.relative_path || '')));
      for (const catFolder of SKU_MATCH_CATEGORY_FOLDERS) {
        const relDir = `shops/${shopFolder}/${catFolder}`;
        const absDir = assertSafeRelativePath(rootDir, relDir);
        if (!fs.existsSync(absDir)) continue;
        const entries = fs.readdirSync(absDir, { withFileTypes: true });
        for (const ent of entries) {
          if (!ent.isFile() || ent.name.startsWith('.')) continue;
          const relPath = `${relDir}/${ent.name}`;
          if (existingPaths.has(relPath)) continue;
          const stat = fs.statSync(`${absDir}/${ent.name}`);
          const ext = ent.name.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
          const publicUrl = `/api/files/raw?path=${encodeURIComponent(relPath)}`;
          const ins = await query(
            `INSERT INTO shop_files (
               id, shop_id, module, entity_ref, original_name, stored_name,
               relative_path, public_url, mime_type, file_ext, size_bytes,
               storage_driver, bucket_name, object_key,
               uploaded_by, created_by_id, created_by_name, updated_by_id, updated_by_name
             ) VALUES ($1,$2,'inventory',$3,$4,$5,$6,$7,$8,$9,$10,$11,'',$6,$12,$13,$14,$13,$14)
             RETURNING *`,
            [
              crypto.randomUUID(),
              shopId,
              catFolder,
              ent.name,
              ent.name,
              relPath,
              publicUrl,
              getMimeTypeFromExt(ent.name),
              ext,
              stat.size,
              driverConfig.driver_mode,
              actor.name || actor.id || null,
              actor.id,
              actor.name,
            ]
          );
          newlyIndexed.push(ins.rows[0]);
          existingPaths.add(relPath);
        }
      }
    } else if (driverConfig.driver_mode === 'GCS' && driverConfig.gcs_bucket) {
      try {
        const gcsCreds = resolveGcsCredentials({
          encryptedShopCredentials: driverConfig.encryptedShopCredentials,
          encryptedPlatformCredentials: driverConfig.encryptedPlatformCredentials,
          projectIdOverride: driverConfig.gcs_project_id,
        });
        if (gcsCreds) {
          const storage = createGcsStorageClient(gcsCreds);
          const prefix = `shops/${shopFolder}/inventory/`;
          const [gcsFiles] = await storage.bucket(driverConfig.gcs_bucket).getFiles({ prefix });
          const existingKeysRes = await query(
            `SELECT object_key, relative_path FROM shop_files WHERE shop_id = $1`,
            [shopId]
          );
          const existingKeys = new Set(
            (existingKeysRes.rows || []).flatMap((r) => [r.object_key, r.relative_path]).filter(Boolean)
          );
          for (const gf of gcsFiles || []) {
            const objKey = String(gf.name || '');
            const base = objKey.split('/').pop();
            if (!base || base.startsWith('.') || existingKeys.has(objKey)) continue;
            const ext = base.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
            const publicUrl = `/api/files/raw?path=${encodeURIComponent(objKey)}`;
            const ins = await query(
              `INSERT INTO shop_files (
                 id, shop_id, module, entity_ref, original_name, stored_name,
                 relative_path, public_url, mime_type, file_ext, size_bytes,
                 storage_driver, bucket_name, object_key,
                 uploaded_by, created_by_id, created_by_name, updated_by_id, updated_by_name
               ) VALUES ($1,$2,'inventory','inventory/jewellery-sku',$3,$4,$5,$6,$7,$8,$9,'GCS',$10,$5,$11,$12,$13,$12,$13)
               RETURNING *`,
              [
                crypto.randomUUID(),
                shopId,
                base,
                base,
                objKey,
                publicUrl,
                getMimeTypeFromExt(base),
                ext,
                Number(gf.metadata?.size || 0),
                driverConfig.gcs_bucket,
                actor.name || actor.id || null,
                actor.id,
                actor.name,
              ]
            );
            newlyIndexed.push(ins.rows[0]);
            existingKeys.add(objKey);
          }
        }
      } catch {
        // fallback cleanly to indexed shop_files
      }
    }

    // 2. Gather candidate shop files in category & SKU folders
    const [filesRes, bomsRes, invRes] = await Promise.all([
      query(
        `SELECT * FROM shop_files
         WHERE shop_id = $1
           AND (module IN ('inventory', 'sku', 'skus') OR entity_ref LIKE 'inventory/%')
         ORDER BY created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT id, sku, item_name, images FROM production_sku_boms WHERE shop_id = $1`,
        [shopId]
      ),
      query(
        `SELECT id, sku, name, category, image_url, images FROM inventory_items WHERE shop_id = $1`,
        [shopId]
      ),
    ]);

    const skuSetUpper = new Set();
    const bomsBySku = new Map();
    for (const b of bomsRes.rows || []) {
      const k = String(b.sku || '').toUpperCase().trim();
      if (!k) continue;
      skuSetUpper.add(k);
      bomsBySku.set(k, b);
    }
    const invBySku = new Map();
    for (const it of invRes.rows || []) {
      const k = String(it.sku || '').toUpperCase().trim();
      if (!k) continue;
      skuSetUpper.add(k);
      if (!invBySku.has(k)) invBySku.set(k, []);
      invBySku.get(k).push(it);
    }

    const matchedGroups = new Map();
    const unmatched = [];
    for (const f of filesRes.rows || []) {
      const resMatch = matchFilenameToSkuMap(f.original_name, skuSetUpper);
      if (!resMatch.matched) {
        unmatched.push({
          file_id: f.id,
          filename: f.original_name,
          folder: f.entity_ref || f.module,
          storage_driver: f.storage_driver,
          reason: resMatch.reason,
        });
        continue;
      }
      if (!matchedGroups.has(resMatch.sku)) matchedGroups.set(resMatch.sku, []);
      matchedGroups.get(resMatch.sku).push({
        fileId: f.id,
        originalName: f.original_name,
        publicUrl: f.public_url,
        sortOrder: resMatch.sortOrder,
        storageDriver: f.storage_driver,
      });
    }

    // 3. Atomic transaction linking sorted multi-images to BOMs & Inventory (no duplicates)
    const client = await getClient();
    const matchedReport = [];
    let bomRecordsUpdated = 0;
    let inventoryRecordsUpdated = 0;
    try {
      await client.query('BEGIN');
      for (const [skuUpper, groupFiles] of matchedGroups.entries()) {
        const bom = bomsBySku.get(skuUpper) || null;
        const invList = invBySku.get(skuUpper) || [];

        const existingUrls = [
          ...(Array.isArray(bom?.images) ? bom.images : []),
          ...invList.flatMap((it) => [it.image_url, ...(Array.isArray(it.images) ? it.images : [])]),
        ].filter(Boolean);

        const merged = sortAndDedupeMatchedUrls(groupFiles, existingUrls);

        let updatedBom = false;
        if (bom) {
          await client.query(
            `UPDATE production_sku_boms
             SET images = $1::jsonb, updated_by_id = $2, updated_by_name = $3, updated_at = NOW()
             WHERE id = $4 AND shop_id = $5`,
            [JSON.stringify(merged.images), actor.id, actor.name, bom.id, shopId]
          );
          bomRecordsUpdated += 1;
          updatedBom = true;
        }

        let updatedInvCount = 0;
        for (const it of invList) {
          await client.query(
            `UPDATE inventory_items
             SET image_url = $1, images = $2::jsonb, updated_by_id = $3, updated_by_name = $4, updated_at = NOW()
             WHERE id = $5 AND shop_id = $6`,
            [merged.primaryImage, JSON.stringify(merged.images), actor.id, actor.name, it.id, shopId]
          );
          inventoryRecordsUpdated += 1;
          updatedInvCount += 1;
        }

        const fileIds = groupFiles.map((g) => g.fileId).filter(Boolean);
        if (fileIds.length > 0) {
          await client.query(
            `UPDATE shop_files
             SET entity_ref = $1, updated_by_id = $2, updated_by_name = $3, updated_at = NOW()
             WHERE shop_id = $4 AND id = ANY($5::varchar[])`,
            [skuUpper, actor.id, actor.name, shopId, fileIds]
          );
        }

        matchedReport.push({
          sku: skuUpper,
          primary_image: merged.primaryImage,
          total_images: merged.images.length,
          matched_file_count: groupFiles.length,
          files: [...groupFiles]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((g) => ({
              file_id: g.fileId,
              filename: g.originalName,
              sort_order: g.sortOrder,
              public_url: g.publicUrl,
            })),
          updated_bom: updatedBom,
          updated_inventory_count: updatedInvCount,
        });
      }
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    const totalMatchedFiles = matchedReport.reduce((s, r) => s + r.matched_file_count, 0);
    res.json({
      success: true,
      message: `Synced ${totalMatchedFiles} image(s) across ${matchedReport.length} SKU(s).`,
      summary: {
        scanned_files: (filesRes.rows || []).length,
        newly_discovered_files: newlyIndexed.length,
        matched_skus: matchedReport.length,
        matched_files: totalMatchedFiles,
        unmatched_files: unmatched.length,
        bom_records_updated: bomRecordsUpdated,
        inventory_records_updated: inventoryRecordsUpdated,
      },
      matched: matchedReport,
      unmatched,
    });
  } catch (err) {
    next(err);
  }
};

export const testGcsConnectionHandler = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    const {
      gcs_bucket = '',
      gcs_project_id = '',
      gcs_credentials_json = '',
    } = req.body || {};

    if (String(gcs_credentials_json || '').trim() || String(gcs_bucket || '').trim() || String(gcs_project_id || '').trim()) {
      return res.status(400).json({
        success: false,
        message: 'GCS bucket, project ID, and Service Account JSON are managed centrally by NRXTOO Super Admin.',
      });
    }

    const driverConfig = await getShopDriverConfig(shopId);
    const probe = await probeGcsConnection({
      shopId,
      bucket: String(driverConfig.gcs_bucket || '').trim(),
      projectId: String(driverConfig.gcs_project_id || '').trim(),
      encryptedPlatformCredentials: driverConfig.encryptedPlatformCredentials,
    });

    res.status(probe.ok ? 200 : 400).json({
      success: probe.ok,
      message: probe.ok ? 'NRXTOO Cloud Storage connection verified.' : 'Managed Cloud Storage is awaiting Super Admin setup.',
      probe: { ok: probe.ok, checks: probe.checks },
    });
  } catch (err) {
    next(err);
  }
};

export const getAdminStorageOverview = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const platformConfig = await getPlatformDriverConfig();
    const platformWritability = await checkStorageWritability(platformConfig);

    const [shopsRes, cfgRes, usageRes] = await Promise.all([
      query(`SELECT id, name, slug, selected_storage_tier FROM shops ORDER BY name ASC`),
      query(
        `SELECT shop_id, driver_mode, gcs_bucket, gcs_project_id, gcs_service_account_email, gcs_credentials_encrypted,
                gdrive_folder_id, gdrive_folder_name, last_provisioned_at, updated_at
         FROM shop_storage_configs`
      ),
      query(`SELECT shop_id, COUNT(*)::int AS file_count, COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes FROM shop_files GROUP BY shop_id`),
    ]);

    const cfgMap = new Map(cfgRes.rows.map((r) => [r.shop_id, r]));
    const usageMap = new Map(usageRes.rows.map((r) => [r.shop_id, r]));

    const shops = shopsRes.rows.map((s) => {
      const override = cfgMap.get(s.id) || null;
      const usage = usageMap.get(s.id) || { file_count: 0, used_bytes: 0 };
      const effectiveDriver = override?.driver_mode || platformConfig.driver_mode || detectDefaultDriverMode();
      const tierId = s.selected_storage_tier || 'storage_free';
      return {
        shop_id: s.id,
        shop_name: s.name,
        slug: s.slug,
        selected_storage_tier: tierId,
        quota_gb: STORAGE_QUOTA_GB_MAP[tierId] || 5,
        effective_driver_mode: effectiveDriver,
        override_driver_mode: override?.driver_mode || '',
        gcs_bucket: override?.gcs_bucket || '',
        effective_gcs_bucket: override?.gcs_bucket || platformConfig.gcs_bucket || process.env.GCS_BUCKET || '',
        gcs_project_id: override?.gcs_project_id || '',
        gdrive_folder_id: override?.gdrive_folder_id || '',
        gdrive_folder_name: override?.gdrive_folder_name || '',
        gdrive_connected: Boolean(effectiveDriver === 'GOOGLE_DRIVE' && override?.gdrive_folder_id),
        last_provisioned_at: override?.last_provisioned_at || null,
        file_count: Number(usage.file_count || 0),
        used_bytes: Number(usage.used_bytes || 0),
        updated_at: override?.updated_at || null,
      };
    });

    res.json({
      success: true,
      platform_config: sanitizeDriverConfigForResponse(
        platformConfig,
        {
          has_platform_override: platformConfig.has_platform_override,
          writability: platformWritability,
        },
        { forPlatformAdmin: true }
      ),
      shops,
    });
  } catch (err) {
    next(err);
  }
};

export const saveAdminStorageConfig = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const body = req.body || {};
    const {
      scope = 'platform',
      config_section = 'all',
      target_shop_id = '',
      driver_mode,
      public_base_url,
      s3_endpoint,
      s3_bucket,
      s3_region,
      s3_public_base_url,
      selected_storage_tier,
      gcs_bucket,
      gcs_project_id,
      gcs_credentials_json = '',
      clear_gcs_credentials = false,
      gdrive_folder_id,
      gdrive_credentials_json = '',
      gdrive_client_id = '',
      gdrive_client_secret = '',
      gdrive_refresh_token = '',
      clear_gdrive_credentials = false,
      clear_shop_override = false,
    } = body;

    const actor = getFilesActor(req);

    if (scope === 'shop') {
      if (!target_shop_id) {
        return res.status(400).json({ success: false, message: 'target_shop_id is required for shop scope.' });
      }
      if (
        String(gcs_credentials_json || '').trim() ||
        clear_gcs_credentials ||
        String(gdrive_credentials_json || '').trim() ||
        String(gdrive_client_id || '').trim() ||
        String(gdrive_client_secret || '').trim() ||
        String(gdrive_refresh_token || '').trim() ||
        clear_gdrive_credentials
      ) {
        return res.status(400).json({
          success: false,
          message: 'Google Cloud and Google Drive API credentials are managed globally in Platform Integrations, not in per-shop overrides.',
        });
      }

      if (clear_shop_override) {
        await query(`DELETE FROM shop_storage_configs WHERE shop_id = $1`, [target_shop_id]);
        return res.json({ success: true, message: 'Shop storage routing override cleared; inheriting platform default.' });
      }

      const existingShopRes = await query(`SELECT * FROM shop_storage_configs WHERE shop_id = $1`, [target_shop_id]);
      const platformCfg = await getPlatformDriverConfig();
      const existingRow = existingShopRes.rows[0] || {};
      const validDrivers = ['GOOGLE_DRIVE', 'GCS', 'VOLUME', 'OBJECT_STORAGE', 'LOCAL_DEV'];
      const hasExplicitInherit = driver_mode === '' || driver_mode === null;
      const nextOverrideDriver = hasExplicitInherit
        ? null
        : validDrivers.includes(driver_mode)
          ? driver_mode
          : (existingRow.driver_mode || null);
      const effectiveNextDriver = nextOverrideDriver || platformCfg.driver_mode || detectDefaultDriverMode();

      const nextTier =
        selected_storage_tier && Object.prototype.hasOwnProperty.call(STORAGE_QUOTA_GB_MAP, selected_storage_tier)
          ? selected_storage_tier
          : null;

      const rawBucket = gcs_bucket !== undefined ? String(gcs_bucket || '').trim() : (existingRow.gcs_bucket || '');
      const effectiveBucket = String(rawBucket || platformCfg.gcs_bucket || process.env.GCS_BUCKET || '').trim();
      const rawDriveFolder = gdrive_folder_id !== undefined ? gdrive_folder_id : (existingRow.gdrive_folder_id || '');
      const normalizedDriveFolderId = extractGoogleDriveFolderId(rawDriveFolder || '');
      if (gdrive_folder_id && !normalizedDriveFolderId) {
        return res.status(400).json({ success: false, message: 'Invalid Google Drive Folder Link or ID.' });
      }

      let probe = null;
      let nextDriveFolderName = existingRow.gdrive_folder_name || '';
      let nextDriveFolderMap = existingRow.gdrive_folder_map || {};
      let nextProvisionedFolders = Array.isArray(existingRow.provisioned_folders) ? existingRow.provisioned_folders : [];

      if (effectiveNextDriver === 'GOOGLE_DRIVE' && normalizedDriveFolderId) {
        probe = await probeGoogleDriveConnection({
          shopId: target_shop_id,
          folderIdOrUrl: normalizedDriveFolderId,
          encryptedPlatformCredentials: platformCfg.platform_gdrive_credentials_encrypted,
        });
        if (!probe.ok) {
          return res.status(400).json({ success: false, message: probe.error, probe });
        }
        nextDriveFolderName = probe.folder_name || nextDriveFolderName;
        nextDriveFolderMap = probe.folder_map || nextDriveFolderMap;
        nextProvisionedFolders = probe.folders || nextProvisionedFolders;
      } else if (nextOverrideDriver === 'GOOGLE_DRIVE' && !normalizedDriveFolderId) {
        return res.status(400).json({
          success: false,
          message: 'Shop Google Drive Folder Link or ID is required when overriding a shop to GOOGLE_DRIVE.',
        });
      } else if (nextOverrideDriver === 'GCS') {
        probe = await probeGcsConnection({
          shopId: target_shop_id,
          bucket: effectiveBucket,
          projectId: platformCfg.gcs_project_id || '',
          encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials,
        });
        if (!probe.ok) {
          return res.status(400).json({ success: false, message: probe.error, probe });
        }
      }

      if (nextTier) {
        await query(`UPDATE shops SET selected_storage_tier = $1 WHERE id = $2`, [nextTier, target_shop_id]);
      }

      const nextPublicUrl = public_base_url !== undefined ? public_base_url : (existingRow.public_base_url || '');
      await query(
        `INSERT INTO shop_storage_configs (
          shop_id, driver_mode, public_base_url, gcs_bucket, gcs_project_id,
          gcs_credentials_encrypted, gcs_service_account_email,
          gdrive_folder_id, gdrive_folder_name, gdrive_auth_type,
          gdrive_credentials_encrypted, gdrive_account_email, gdrive_folder_map, provisioned_folders,
          last_provisioned_at,
          created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
        ) VALUES ($1,$2,$3,$4,'','','',$5,$6,'','',$7,$8::jsonb,$9::jsonb,NOW(),$10,$11,$10,$11,NOW())
        ON CONFLICT (shop_id) DO UPDATE SET
          driver_mode = EXCLUDED.driver_mode,
          public_base_url = EXCLUDED.public_base_url,
          gcs_bucket = EXCLUDED.gcs_bucket,
          gdrive_folder_id = EXCLUDED.gdrive_folder_id,
          gdrive_folder_name = EXCLUDED.gdrive_folder_name,
          gdrive_folder_map = EXCLUDED.gdrive_folder_map,
          provisioned_folders = EXCLUDED.provisioned_folders,
          last_provisioned_at = NOW(),
          updated_by_id = EXCLUDED.created_by_id,
          updated_by_name = EXCLUDED.created_by_name,
          updated_at = NOW()`,
        [
          target_shop_id,
          nextOverrideDriver,
          nextPublicUrl,
          rawBucket,
          normalizedDriveFolderId || '',
          nextDriveFolderName,
          platformCfg.gdrive_account_email || '',
          JSON.stringify(nextDriveFolderMap || {}),
          JSON.stringify(nextProvisionedFolders || []),
          actor.id,
          actor.name,
        ]
      );

      return res.json({
        success: true,
        message: nextOverrideDriver
          ? `Shop routing updated to ${nextOverrideDriver}${nextTier ? ` (${STORAGE_QUOTA_GB_MAP[nextTier]} GB)` : ''}.`
          : `Shop routing set to Platform Default${nextTier ? ` (${STORAGE_QUOTA_GB_MAP[nextTier]} GB)` : ''}.`,
        probe,
      });
    }

    const existingPlatformRes = await query(`SELECT * FROM platform_storage_configs WHERE id = 'DEFAULT' LIMIT 1`);
    const existingPlatform = existingPlatformRes.rows[0] || {};
    const validDrivers = ['GOOGLE_DRIVE', 'GCS', 'VOLUME', 'OBJECT_STORAGE', 'LOCAL_DEV'];
    const nextDriver =
      driver_mode !== undefined && validDrivers.includes(driver_mode)
        ? driver_mode
        : (existingPlatform.driver_mode || detectDefaultDriverMode());

    let credParse = {
      provided: false,
      encrypted: '',
      clientEmail: '',
      projectId: String(existingPlatform.gcs_project_id || ''),
    };
    if (gcs_credentials_json) {
      try {
        credParse = validateAndEncryptGcsCredentials(
          gcs_credentials_json,
          gcs_project_id !== undefined ? gcs_project_id : (existingPlatform.gcs_project_id || '')
        );
      } catch (jsonErr) {
        return res.status(400).json({ success: false, message: jsonErr.message });
      }
    }

    let driveCredParse = { provided: false, encrypted: '', authType: '', accountEmail: '' };
    if (
      String(gdrive_credentials_json || '').trim() ||
      gdrive_client_id ||
      gdrive_client_secret ||
      gdrive_refresh_token
    ) {
      try {
        driveCredParse = validateAndEncryptGoogleDriveCredentials({
          credentialsJson: gdrive_credentials_json,
          oauthClientId: gdrive_client_id,
          oauthClientSecret: gdrive_client_secret,
          oauthRefreshToken: gdrive_refresh_token,
        });
      } catch (driveErr) {
        return res.status(400).json({ success: false, message: driveErr.message });
      }
    }

    const nextEncryptedCreds = clear_gcs_credentials
      ? ''
      : credParse.provided
        ? credParse.encrypted
        : (existingPlatform.gcs_credentials_encrypted || '');
    const nextServiceAccountEmail = clear_gcs_credentials
      ? ''
      : credParse.provided
        ? credParse.clientEmail
        : (existingPlatform.gcs_service_account_email || '');
    const nextBucketField =
      gcs_bucket !== undefined ? String(gcs_bucket || '').trim() : (existingPlatform.gcs_bucket || '');
    const nextEffectiveBucket = String(nextBucketField || process.env.GCS_BUCKET || '').trim();
    const nextProjectId = String(
      (credParse.provided && credParse.projectId) ||
        (gcs_project_id !== undefined ? gcs_project_id : existingPlatform.gcs_project_id) ||
        process.env.GCS_PROJECT_ID ||
        ''
    ).trim();

    const nextDriveEncryptedCreds = clear_gdrive_credentials
      ? ''
      : driveCredParse.provided
        ? driveCredParse.encrypted
        : (existingPlatform.gdrive_credentials_encrypted || '');
    const nextDriveAuthType = clear_gdrive_credentials
      ? ''
      : driveCredParse.provided
        ? driveCredParse.authType
        : (existingPlatform.gdrive_auth_type || '');
    const nextDriveAccountEmail = clear_gdrive_credentials
      ? ''
      : driveCredParse.provided
        ? driveCredParse.accountEmail
        : (existingPlatform.gdrive_account_email || '');
    const rawPlatformDriveFolder =
      gdrive_folder_id !== undefined ? gdrive_folder_id : (existingPlatform.gdrive_folder_id || '');
    const normalizedPlatformDriveFolderId = extractGoogleDriveFolderId(rawPlatformDriveFolder || '');

    const nextPublicBaseUrl =
      public_base_url !== undefined ? public_base_url : (existingPlatform.public_base_url || '');
    const nextS3Endpoint = s3_endpoint !== undefined ? String(s3_endpoint || '').trim() : (existingPlatform.s3_endpoint || '');
    const nextS3Bucket = s3_bucket !== undefined ? String(s3_bucket || '').trim() : (existingPlatform.s3_bucket || '');
    const nextS3Region = s3_region !== undefined ? String(s3_region || '').trim() || 'auto' : (existingPlatform.s3_region || 'auto');
    const nextS3PublicBase =
      s3_public_base_url !== undefined ? String(s3_public_base_url || '').trim() : (existingPlatform.s3_public_base_url || '');

    let probe = null;
    if ((config_section === 'gcs' || (config_section === 'all' && nextDriver === 'GCS') || (config_section === 'driver' && nextDriver === 'GCS')) && nextEffectiveBucket) {
      probe = await probeGcsConnection({
        shopId: 'PLATFORM',
        isPlatform: true,
        bucket: nextEffectiveBucket,
        projectId: nextProjectId,
        credentialsJson: credParse.provided ? String(gcs_credentials_json).trim() : undefined,
        encryptedPlatformCredentials: nextEncryptedCreds,
      });
      if (!probe.ok) {
        return res.status(400).json({ success: false, message: probe.error, probe });
      }
    } else if (config_section === 'driver' && nextDriver === 'OBJECT_STORAGE') {
      const writabilityCheck = await checkStorageWritability({
        driver_mode: 'OBJECT_STORAGE',
        s3_endpoint: nextS3Endpoint,
        s3_bucket: nextS3Bucket,
      });
      if (!writabilityCheck.writable) {
        return res.status(400).json({ success: false, message: writabilityCheck.error });
      }
    } else if ((config_section === 'gdrive' || config_section === 'all') && normalizedPlatformDriveFolderId && (driveCredParse.provided || nextDriveEncryptedCreds)) {
      probe = await probeGoogleDriveConnection({
        shopId: 'PLATFORM',
        folderIdOrUrl: normalizedPlatformDriveFolderId,
        credentialsJson: driveCredParse.provided ? driveCredParse.normalizedJson : undefined,
        encryptedPlatformCredentials: nextDriveEncryptedCreds,
      });
      if (config_section === 'gdrive' && !probe.ok) {
        return res.status(400).json({ success: false, message: probe.error, probe });
      }
    } else if (config_section === 'gdrive' && !clear_gdrive_credentials && (driveCredParse.provided || nextDriveEncryptedCreds)) {
      const resolvedDrive = resolveGoogleDriveCredentials({
        credentialsJson: driveCredParse.provided ? driveCredParse.normalizedJson : undefined,
        encryptedPlatformCredentials: nextDriveEncryptedCreds,
      });
      if (resolvedDrive) {
        probe = {
          ok: true,
          writable: true,
          mode: 'GOOGLE_DRIVE',
          auth_type: resolvedDrive.authType,
          account_email: resolvedDrive.accountLabel,
          checks: { credentials: true },
        };
      }
    }

    await query(
      `INSERT INTO platform_storage_configs (
        id, driver_mode, public_base_url, gcs_bucket, gcs_project_id,
        gcs_credentials_encrypted, gcs_service_account_email,
        gdrive_folder_id, gdrive_auth_type, gdrive_credentials_encrypted, gdrive_account_email,
        s3_endpoint, s3_bucket, s3_region, s3_public_base_url,
        created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
      ) VALUES ('DEFAULT',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$15,$16,NOW())
      ON CONFLICT (id) DO UPDATE SET
        driver_mode = EXCLUDED.driver_mode,
        public_base_url = EXCLUDED.public_base_url,
        gcs_bucket = EXCLUDED.gcs_bucket,
        gcs_project_id = EXCLUDED.gcs_project_id,
        gcs_credentials_encrypted = EXCLUDED.gcs_credentials_encrypted,
        gcs_service_account_email = EXCLUDED.gcs_service_account_email,
        gdrive_folder_id = EXCLUDED.gdrive_folder_id,
        gdrive_auth_type = EXCLUDED.gdrive_auth_type,
        gdrive_credentials_encrypted = EXCLUDED.gdrive_credentials_encrypted,
        gdrive_account_email = EXCLUDED.gdrive_account_email,
        s3_endpoint = EXCLUDED.s3_endpoint,
        s3_bucket = EXCLUDED.s3_bucket,
        s3_region = EXCLUDED.s3_region,
        s3_public_base_url = EXCLUDED.s3_public_base_url,
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [
        nextDriver,
        nextPublicBaseUrl,
        nextBucketField,
        nextProjectId,
        nextEncryptedCreds,
        nextServiceAccountEmail,
        normalizedPlatformDriveFolderId || '',
        nextDriveAuthType,
        nextDriveEncryptedCreds,
        nextDriveAccountEmail,
        nextS3Endpoint,
        nextS3Bucket,
        nextS3Region,
        nextS3PublicBase,
        actor.id,
        actor.name,
      ]
    );

    const refreshed = await getPlatformDriverConfig();
    const writability = await checkStorageWritability(refreshed);
    const savedMsg =
      config_section === 'gcs'
        ? 'Platform GCS Bucket configuration saved.'
        : config_section === 'gdrive'
          ? 'Platform Google Drive API configuration saved.'
          : config_section === 'driver'
            ? `Platform Default Driver updated to ${nextDriver}.`
            : `Platform storage settings saved (default: ${nextDriver}).`;

    res.json({
      success: true,
      message: savedMsg,
      platform_config: sanitizeDriverConfigForResponse(
        refreshed,
        {
          has_platform_override: refreshed.has_platform_override,
          writability,
        },
        { forPlatformAdmin: true }
      ),
      probe,
    });
  } catch (err) {
    next(err);
  }
};

export const testGdriveAdminHandler = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const {
      target_shop_id = '',
      gdrive_folder_id = '',
      gdrive_credentials_json = '',
      gdrive_client_id = '',
      gdrive_client_secret = '',
      gdrive_refresh_token = '',
    } = req.body || {};

    let driveCredParse = { provided: false, normalizedJson: '' };
    if (
      String(gdrive_credentials_json || '').trim() ||
      gdrive_client_id ||
      gdrive_client_secret ||
      gdrive_refresh_token
    ) {
      try {
        driveCredParse = validateAndEncryptGoogleDriveCredentials({
          credentialsJson: gdrive_credentials_json,
          oauthClientId: gdrive_client_id,
          oauthClientSecret: gdrive_client_secret,
          oauthRefreshToken: gdrive_refresh_token,
        });
      } catch (driveErr) {
        return res.status(400).json({ success: false, message: driveErr.message });
      }
    }

    const platformCfg = await getPlatformDriverConfig();
    const creds = resolveGoogleDriveCredentials({
      credentialsJson: driveCredParse.provided ? driveCredParse.normalizedJson : undefined,
      encryptedPlatformCredentials: platformCfg.platform_gdrive_credentials_encrypted || '',
    });

    if (!creds) {
      return res.status(400).json({
        success: false,
        message: 'No global Google Drive Service Account JSON or OAuth credentials configured.',
        probe: { ok: false, mode: 'GOOGLE_DRIVE', checks: { credentials: false, token_exchange: false } },
      });
    }

    const targetFolderId = extractGoogleDriveFolderId(
      gdrive_folder_id || (target_shop_id ? (await getShopDriverConfig(target_shop_id)).gdrive_folder_id : '')
    );

    if (targetFolderId) {
      const probe = await probeGoogleDriveConnection({
        shopId: target_shop_id || 'PLATFORM',
        folderIdOrUrl: targetFolderId,
        credentialsJson: driveCredParse.provided ? driveCredParse.normalizedJson : undefined,
        encryptedPlatformCredentials: platformCfg.platform_gdrive_credentials_encrypted || '',
      });
      return res.status(probe.ok ? 200 : 400).json({
        success: probe.ok,
        message: probe.ok ? probe.message : probe.error,
        probe,
      });
    }

    try {
      await exchangeGoogleDriveAccessToken(creds);
      return res.json({
        success: true,
        message: `Global Google Drive credentials verified for ${creds.accountLabel}.`,
        probe: {
          ok: true,
          writable: true,
          mode: 'GOOGLE_DRIVE',
          auth_type: creds.authType,
          account_email: creds.accountLabel,
          credential_source: creds.source,
          checks: { credentials: true, token_exchange: true },
        },
      });
    } catch (tokenErr) {
      return res.status(400).json({
        success: false,
        message: tokenErr.message || 'Google Drive token verification failed.',
        probe: {
          ok: false,
          writable: false,
          mode: 'GOOGLE_DRIVE',
          auth_type: creds.authType,
          account_email: creds.accountLabel,
          checks: { credentials: true, token_exchange: false },
          error: tokenErr.message,
        },
      });
    }
  } catch (err) {
    next(err);
  }
};

export const testGcsAdminHandler = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const {
      target_shop_id = '',
      gcs_bucket = '',
      gcs_project_id = '',
      gcs_credentials_json = '',
    } = req.body || {};

    if (String(gcs_credentials_json || '').trim()) {
      try {
        validateAndEncryptGcsCredentials(gcs_credentials_json, gcs_project_id);
      } catch (jsonErr) {
        return res.status(400).json({ success: false, message: jsonErr.message });
      }
    }

    const baseCfg = target_shop_id
      ? await getShopDriverConfig(target_shop_id)
      : await getPlatformDriverConfig();

    const probe = await probeGcsConnection({
      shopId: target_shop_id || 'PLATFORM',
      isPlatform: !target_shop_id,
      bucket: String(gcs_bucket || baseCfg.gcs_bucket || '').trim(),
      projectId: String(gcs_project_id || baseCfg.gcs_project_id || '').trim(),
      credentialsJson: String(gcs_credentials_json || '').trim() || undefined,
      encryptedShopCredentials: baseCfg.encryptedShopCredentials || '',
      encryptedPlatformCredentials: baseCfg.encryptedPlatformCredentials || '',
    });

    res.status(probe.ok ? 200 : 400).json({
      success: probe.ok,
      message: probe.ok ? probe.message : probe.error,
      probe,
    });
  } catch (err) {
    next(err);
  }
};

export const getExportManifest = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const shopId = req.shopId;
    const filesRes = await query(
      `SELECT id, module, entity_ref, original_name, relative_path, public_url, size_bytes, storage_driver, created_at
       FROM shop_files
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [shopId]
    );

    res.json({
      success: true,
      shop_id: shopId,
      generated_at: new Date().toISOString(),
      total_files: filesRes.rows.length,
      files: filesRes.rows,
    });
  } catch (err) {
    next(err);
  }
};

export const serveRawFile = async (req, res, next) => {
  try {
    let relativePath = String(req.query.path || '').replace(/^\/+/, '').trim();
    const fileId = req.query.id ? String(req.query.id).trim() : '';
    let fileRecord = null;

    await ensureFilesTables();
    if (!relativePath && fileId) {
      const lookup = await query(
        `SELECT id, shop_id, relative_path, object_key, bucket_name, public_url, storage_driver FROM shop_files WHERE id = $1`,
        [fileId]
      );
      if (lookup.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'File not found.' });
      }
      fileRecord = lookup.rows[0];
      relativePath = fileRecord.relative_path;
    }

    if (!relativePath || relativePath.includes('..') || relativePath.includes('\\') || relativePath.includes('\0')) {
      return res.status(400).json({ success: false, message: 'Invalid file path.' });
    }

    // Strip optional /uploads/ prefix if passed
    relativePath = relativePath.replace(/^uploads\//, '');

    if (!fileRecord) {
      const pathLookup = await query(
        `SELECT id, shop_id, relative_path, object_key, bucket_name, storage_driver FROM shop_files WHERE relative_path = $1 OR object_key = $1 LIMIT 1`,
        [relativePath]
      );
      if (pathLookup.rows.length > 0) {
        fileRecord = pathLookup.rows[0];
      }
    }

    const segments = relativePath.split('/');
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : req.query.token ? String(req.query.token) : '';

    // Restricted platform/internal assets require PLATFORM_SUPER_ADMIN token
    if (segments[0] === 'platform' && segments[1] === 'internal') {
      if (!token) {
        return res.status(401).json({ success: false, message: 'Platform authorization required.' });
      }
      try {
        const decoded = jwt.verify(token, config.jwtSecret);
        if (decoded.role !== 'PLATFORM_SUPER_ADMIN') {
          return res.status(403).json({ success: false, message: 'Forbidden: restricted platform asset.' });
        }
      } catch (_jwtErr) {
        return res.status(401).json({ success: false, message: 'Invalid token.' });
      }
    } else {
      // Support both new shops/shop_<id>/<module>/... and legacy shop_<id>/<module>/...
      const isNewLayout = segments[0] === 'shops' && segments[1]?.startsWith('shop_');
      const shopFolder = isNewLayout ? segments[1] : segments[0];
      const modSeg = isNewLayout ? segments[2] : segments[1];

      if (!shopFolder?.startsWith('shop_') || !ALLOWED_MODULES.includes(modSeg)) {
        return res.status(400).json({ success: false, message: 'Invalid shop media path structure.' });
      }

      if (token) {
        try {
          const decoded = jwt.verify(token, config.jwtSecret);
          const expectedFolder = formatShopFolder(decoded.shopId);
          const legacyFolder = `shop_${sanitizeSegment(decoded.shopId, 'unknown')}`;
          const crossShopRecord = fileRecord?.shop_id && fileRecord.shop_id !== decoded.shopId;
          if ((crossShopRecord || (shopFolder !== expectedFolder && shopFolder !== legacyFolder)) && decoded.role !== 'PLATFORM_SUPER_ADMIN') {
            return res.status(403).json({ success: false, message: 'Forbidden: cross-shop file access denied.' });
          }
        } catch (_jwtErr) {
          return res.status(401).json({ success: false, message: 'Invalid token.' });
        }
      }
    }

    const rootDir = getMediaRootDir();
    const targetPath = assertSafeRelativePath(rootDir, relativePath);
    const resolveCfg = fileRecord?.shop_id
      ? await getShopDriverConfig(fileRecord.shop_id)
      : await getPlatformDriverConfig();
    const targetBucket = fileRecord?.bucket_name || resolveCfg.gcs_bucket || process.env.GCS_BUCKET || '';
    const targetObjectKey = fileRecord?.object_key || relativePath;

    const sendFromGcsIfAvailable = async () => {
      if (!targetBucket) return false;
      const buf = await fetchObjectGcs({
        bucket: targetBucket,
        objectKey: targetObjectKey,
        driverConfig: resolveCfg,
      });
      if (!buf) return false;
      res.setHeader('Content-Type', getMimeTypeFromExt(relativePath));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
      return true;
    };

    if (fileRecord?.storage_driver === 'GOOGLE_DRIVE' && fileRecord?.object_key) {
      const buf = await fetchObjectGoogleDrive({
        driveFileId: fileRecord.object_key,
        driverConfig: resolveCfg,
      });
      if (buf) {
        res.setHeader('Content-Type', getMimeTypeFromExt(relativePath));
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buf);
      }
      return res.status(404).json({ success: false, message: 'Media file not found on Google Drive.' });
    }

    if (fileRecord?.storage_driver === 'GCS') {
      if (await sendFromGcsIfAvailable()) return;
      if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
        res.setHeader('Content-Type', getMimeTypeFromExt(targetPath));
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(targetPath);
      }
      return res.status(404).json({ success: false, message: 'Media file not found on storage.' });
    }

    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      res.setHeader('Content-Type', getMimeTypeFromExt(targetPath));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(targetPath);
    }

    if (await sendFromGcsIfAvailable()) return;

    return res.status(404).json({ success: false, message: 'Media file not found on storage.' });
  } catch (err) {
    if (err.message && err.message.includes('Invalid file path')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
};
