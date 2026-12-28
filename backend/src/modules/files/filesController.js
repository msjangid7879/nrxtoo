import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { query } from '../../database/db.js';
import { encryptSecret } from '../../utils/razorpayHelpers.js';
import {
  ALLOWED_MODULES,
  assertSafeRelativePath,
  checkStorageWritability,
  deleteFileFromStorage,
  detectDefaultDriverMode,
  fetchObjectGcs,
  formatShopFolder,
  getMediaRootDir,
  getMimeTypeFromExt,
  normalizeModuleName,
  probeGcsConnection,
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
  await query(`
    CREATE TABLE IF NOT EXISTS platform_storage_configs (
      id VARCHAR(32) PRIMARY KEY DEFAULT 'DEFAULT',
      driver_mode VARCHAR(30),
      public_base_url TEXT,
      gcs_bucket TEXT,
      gcs_project_id TEXT,
      gcs_credentials_encrypted TEXT,
      gcs_service_account_email VARCHAR(255),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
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
    has_platform_override: Boolean(res.rows[0]?.driver_mode || res.rows[0]?.gcs_bucket || res.rows[0]?.gcs_credentials_encrypted),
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
  return {
    driver_mode: row.driver_mode || platformCfg.driver_mode || detectDefaultDriverMode(),
    public_base_url: row.public_base_url || platformCfg.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '',
    gcs_bucket: row.gcs_bucket || platformCfg.gcs_bucket || process.env.GCS_BUCKET || '',
    gcs_project_id: row.gcs_project_id || platformCfg.gcs_project_id || process.env.GCS_PROJECT_ID || '',
    gcs_credentials_encrypted: row.gcs_credentials_encrypted || '',
    platform_gcs_credentials_encrypted: platformCfg.encryptedPlatformCredentials || '',
    encryptedShopCredentials: row.gcs_credentials_encrypted || '',
    encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials || '',
    gcs_service_account_email: row.gcs_service_account_email || platformCfg.gcs_service_account_email || '',
    s3_endpoint: row.s3_endpoint || process.env.S3_ENDPOINT || '',
    s3_bucket: row.s3_bucket || process.env.S3_BUCKET || '',
    s3_region: row.s3_region || process.env.S3_REGION || 'auto',
    s3_public_base_url: row.s3_public_base_url || process.env.S3_PUBLIC_BASE_URL || '',
    has_shop_override: Boolean(row.driver_mode || row.gcs_bucket || row.gcs_credentials_encrypted),
    updated_at: row.updated_at || platformCfg.updated_at || null,
  };
};

const sanitizeDriverConfigForResponse = (driverConfig, extras = {}) => {
  const credMeta = resolveGcsCredentials({
    encryptedShopCredentials: driverConfig.encryptedShopCredentials,
    encryptedPlatformCredentials: driverConfig.encryptedPlatformCredentials,
    projectIdOverride: driverConfig.gcs_project_id,
  });
  return {
    driver_mode: driverConfig.driver_mode,
    detected_env_driver: detectDefaultDriverMode(),
    media_root_dir: getMediaRootDir(),
    public_base_url: driverConfig.public_base_url || '',
    gcs_bucket: driverConfig.gcs_bucket || '',
    gcs_project_id: driverConfig.gcs_project_id || credMeta?.projectId || '',
    gcs_credentials_configured: Boolean(credMeta),
    gcs_shop_credentials_saved: Boolean(driverConfig.encryptedShopCredentials),
    gcs_platform_credentials_saved: Boolean(driverConfig.encryptedPlatformCredentials),
    gcs_credential_source: credMeta?.source || null,
    gcs_service_account_email: credMeta?.clientEmail || driverConfig.gcs_service_account_email || null,
    s3_endpoint: driverConfig.s3_endpoint || '',
    s3_bucket: driverConfig.s3_bucket || '',
    s3_region: driverConfig.s3_region || 'auto',
    s3_public_base_url: driverConfig.s3_public_base_url || '',
    s3_credentials_configured: Boolean(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY),
    allowed_modules: ALLOWED_MODULES,
    ...extras,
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
    for (const item of incoming) {
      const stored = await saveFileToStorage({
        shopId,
        module: moduleName,
        entityRef,
        originalName: item.originalname,
        mimeType: item.mimetype,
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
          item.originalname,
          stored.storedName,
          stored.relativePath,
          stored.publicUrl,
          item.mimetype,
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
    if (err.message && (err.message.includes('Invalid') || err.message.includes('Unsupported'))) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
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
      s3_endpoint = '',
      s3_bucket = '',
      s3_region = 'auto',
      s3_public_base_url = '',
    } = req.body || {};

    const validDrivers = ['GCS', 'VOLUME', 'OBJECT_STORAGE', 'LOCAL_DEV'];
    const nextDriver = validDrivers.includes(driver_mode) ? driver_mode : detectDefaultDriverMode();

    const [existingShopRes, platformCfg] = await Promise.all([
      query(`SELECT * FROM shop_storage_configs WHERE shop_id = $1`, [shopId]),
      getPlatformDriverConfig(),
    ]);
    const existingRow = existingShopRes.rows[0] || {};

    let credParse;
    try {
      credParse = validateAndEncryptGcsCredentials(gcs_credentials_json, gcs_project_id || existingRow.gcs_project_id || '');
    } catch (jsonErr) {
      return res.status(400).json({ success: false, message: jsonErr.message });
    }

    const nextEncryptedCreds = clear_gcs_credentials
      ? ''
      : credParse.provided
        ? credParse.encrypted
        : (existingRow.gcs_credentials_encrypted || '');
    const nextServiceAccountEmail = clear_gcs_credentials
      ? ''
      : credParse.provided
        ? credParse.clientEmail
        : (existingRow.gcs_service_account_email || '');
    const nextBucket = String(gcs_bucket || platformCfg.gcs_bucket || process.env.GCS_BUCKET || '').trim();
    const nextProjectId = String(credParse.projectId || gcs_project_id || existingRow.gcs_project_id || platformCfg.gcs_project_id || '').trim();

    const candidateDriverConfig = {
      driver_mode: nextDriver,
      public_base_url,
      gcs_bucket: nextBucket,
      gcs_project_id: nextProjectId,
      gcs_credentials_json: credParse.provided ? String(gcs_credentials_json).trim() : '',
      gcs_credentials_encrypted: nextEncryptedCreds,
      platform_gcs_credentials_encrypted: platformCfg.encryptedPlatformCredentials,
      encryptedShopCredentials: nextEncryptedCreds,
      encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials,
      s3_endpoint,
      s3_bucket,
    };

    const writability = await checkStorageWritability(candidateDriverConfig);
    if (!writability.writable) {
      return res.status(400).json({
        success: false,
        message: writability.error || 'Target storage driver is not writable.',
        writability,
      });
    }

    let probe = null;
    if (nextDriver === 'GCS') {
      probe = await probeGcsConnection({
        shopId,
        bucket: nextBucket,
        projectId: nextProjectId,
        credentialsJson: credParse.provided ? String(gcs_credentials_json).trim() : undefined,
        encryptedShopCredentials: nextEncryptedCreds,
        encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials,
      });
      if (!probe.ok) {
        return res.status(400).json({
          success: false,
          message: probe.error || 'GCS connection verification failed.',
          writability: { ...writability, writable: false, error: probe.error },
          probe,
        });
      }
    }

    const cfgActor = getFilesActor(req);
    await query(
      `INSERT INTO shop_storage_configs (
        shop_id, driver_mode, public_base_url, gcs_bucket, gcs_project_id,
        gcs_credentials_encrypted, gcs_service_account_email,
        s3_endpoint, s3_bucket, s3_region, s3_public_base_url,
        created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13,NOW())
      ON CONFLICT (shop_id) DO UPDATE SET
        driver_mode = EXCLUDED.driver_mode,
        public_base_url = EXCLUDED.public_base_url,
        gcs_bucket = EXCLUDED.gcs_bucket,
        gcs_project_id = EXCLUDED.gcs_project_id,
        gcs_credentials_encrypted = EXCLUDED.gcs_credentials_encrypted,
        gcs_service_account_email = EXCLUDED.gcs_service_account_email,
        s3_endpoint = EXCLUDED.s3_endpoint,
        s3_bucket = EXCLUDED.s3_bucket,
        s3_region = EXCLUDED.s3_region,
        s3_public_base_url = EXCLUDED.s3_public_base_url,
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [
        shopId,
        nextDriver,
        public_base_url,
        String(gcs_bucket || '').trim(),
        nextProjectId,
        nextEncryptedCreds,
        nextServiceAccountEmail,
        s3_endpoint,
        s3_bucket,
        s3_region,
        s3_public_base_url,
        cfgActor.id,
        cfgActor.name,
      ]
    );

    const updatedConfig = await getShopDriverConfig(shopId);
    const updatedWritability = await checkStorageWritability(updatedConfig);
    const quota = await getShopStorageQuota(shopId);

    res.json({
      success: true,
      message: `Storage driver set to ${nextDriver} and verified writable.`,
      config: sanitizeDriverConfigForResponse(updatedConfig, { writability: updatedWritability, quota }),
      writability: updatedWritability,
      probe,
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

    const driverConfig = await getShopDriverConfig(shopId);
    if (String(gcs_credentials_json || '').trim()) {
      try {
        validateAndEncryptGcsCredentials(gcs_credentials_json, gcs_project_id);
      } catch (jsonErr) {
        return res.status(400).json({ success: false, message: jsonErr.message });
      }
    }

    const probe = await probeGcsConnection({
      shopId,
      bucket: String(gcs_bucket || driverConfig.gcs_bucket || '').trim(),
      projectId: String(gcs_project_id || driverConfig.gcs_project_id || '').trim(),
      credentialsJson: String(gcs_credentials_json || '').trim() || undefined,
      encryptedShopCredentials: driverConfig.encryptedShopCredentials,
      encryptedPlatformCredentials: driverConfig.encryptedPlatformCredentials,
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

export const getAdminStorageOverview = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const platformConfig = await getPlatformDriverConfig();
    const platformWritability = await checkStorageWritability(platformConfig);

    const [shopsRes, cfgRes, usageRes] = await Promise.all([
      query(`SELECT id, name, slug, selected_storage_tier FROM shops ORDER BY name ASC`),
      query(`SELECT shop_id, driver_mode, gcs_bucket, gcs_project_id, gcs_service_account_email, gcs_credentials_encrypted, updated_at FROM shop_storage_configs`),
      query(`SELECT shop_id, COUNT(*)::int AS file_count, COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes FROM shop_files GROUP BY shop_id`),
    ]);

    const cfgMap = new Map(cfgRes.rows.map((r) => [r.shop_id, r]));
    const usageMap = new Map(usageRes.rows.map((r) => [r.shop_id, r]));

    const shops = shopsRes.rows.map((s) => {
      const override = cfgMap.get(s.id) || null;
      const usage = usageMap.get(s.id) || { file_count: 0, used_bytes: 0 };
      const effectiveDriver = override?.driver_mode || platformConfig.driver_mode || detectDefaultDriverMode();
      return {
        shop_id: s.id,
        shop_name: s.name,
        slug: s.slug,
        selected_storage_tier: s.selected_storage_tier || 'storage_free',
        effective_driver_mode: effectiveDriver,
        override_driver_mode: override?.driver_mode || '',
        gcs_bucket: override?.gcs_bucket || '',
        effective_gcs_bucket: override?.gcs_bucket || platformConfig.gcs_bucket || process.env.GCS_BUCKET || '',
        gcs_project_id: override?.gcs_project_id || '',
        gcs_shop_credentials_saved: Boolean(override?.gcs_credentials_encrypted),
        gcs_service_account_email: override?.gcs_service_account_email || null,
        file_count: Number(usage.file_count || 0),
        used_bytes: Number(usage.used_bytes || 0),
        updated_at: override?.updated_at || null,
      };
    });

    res.json({
      success: true,
      platform_config: sanitizeDriverConfigForResponse(platformConfig, {
        has_platform_override: platformConfig.has_platform_override,
        writability: platformWritability,
      }),
      shops,
    });
  } catch (err) {
    next(err);
  }
};

export const saveAdminStorageConfig = async (req, res, next) => {
  try {
    await ensureFilesTables();
    const {
      scope = 'platform',
      target_shop_id = '',
      driver_mode = '',
      public_base_url = '',
      gcs_bucket = '',
      gcs_project_id = '',
      gcs_credentials_json = '',
      clear_gcs_credentials = false,
      clear_shop_override = false,
    } = req.body || {};

    const actor = getFilesActor(req);

    if (scope === 'shop') {
      if (!target_shop_id) {
        return res.status(400).json({ success: false, message: 'target_shop_id is required for shop scope.' });
      }
      if (clear_shop_override) {
        await query(`DELETE FROM shop_storage_configs WHERE shop_id = $1`, [target_shop_id]);
        return res.json({ success: true, message: 'Shop storage override cleared; inheriting platform default.' });
      }

      const [existingShopRes, platformCfg] = await Promise.all([
        query(`SELECT * FROM shop_storage_configs WHERE shop_id = $1`, [target_shop_id]),
        getPlatformDriverConfig(),
      ]);
      const existingRow = existingShopRes.rows[0] || {};
      const validDrivers = ['GCS', 'VOLUME', 'OBJECT_STORAGE', 'LOCAL_DEV'];
      const nextDriver = validDrivers.includes(driver_mode) ? driver_mode : (platformCfg.driver_mode || detectDefaultDriverMode());

      let credParse;
      try {
        credParse = validateAndEncryptGcsCredentials(gcs_credentials_json, gcs_project_id || existingRow.gcs_project_id || '');
      } catch (jsonErr) {
        return res.status(400).json({ success: false, message: jsonErr.message });
      }

      const nextEncryptedCreds = clear_gcs_credentials
        ? ''
        : credParse.provided
          ? credParse.encrypted
          : (existingRow.gcs_credentials_encrypted || '');
      const nextServiceAccountEmail = clear_gcs_credentials
        ? ''
        : credParse.provided
          ? credParse.clientEmail
          : (existingRow.gcs_service_account_email || '');
      const nextBucket = String(gcs_bucket || platformCfg.gcs_bucket || process.env.GCS_BUCKET || '').trim();
      const nextProjectId = String(credParse.projectId || gcs_project_id || existingRow.gcs_project_id || platformCfg.gcs_project_id || '').trim();

      let probe = null;
      if (nextDriver === 'GCS') {
        probe = await probeGcsConnection({
          shopId: target_shop_id,
          bucket: nextBucket,
          projectId: nextProjectId,
          credentialsJson: credParse.provided ? String(gcs_credentials_json).trim() : undefined,
          encryptedShopCredentials: nextEncryptedCreds,
          encryptedPlatformCredentials: platformCfg.encryptedPlatformCredentials,
        });
        if (!probe.ok) {
          return res.status(400).json({ success: false, message: probe.error, probe });
        }
      }

      await query(
        `INSERT INTO shop_storage_configs (
          shop_id, driver_mode, public_base_url, gcs_bucket, gcs_project_id,
          gcs_credentials_encrypted, gcs_service_account_email,
          created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8,$9,NOW())
        ON CONFLICT (shop_id) DO UPDATE SET
          driver_mode = EXCLUDED.driver_mode,
          public_base_url = EXCLUDED.public_base_url,
          gcs_bucket = EXCLUDED.gcs_bucket,
          gcs_project_id = EXCLUDED.gcs_project_id,
          gcs_credentials_encrypted = EXCLUDED.gcs_credentials_encrypted,
          gcs_service_account_email = EXCLUDED.gcs_service_account_email,
          updated_by_id = EXCLUDED.created_by_id,
          updated_by_name = EXCLUDED.created_by_name,
          updated_at = NOW()`,
        [
          target_shop_id,
          nextDriver,
          public_base_url,
          String(gcs_bucket || '').trim(),
          nextProjectId,
          nextEncryptedCreds,
          nextServiceAccountEmail,
          actor.id,
          actor.name,
        ]
      );

      return res.json({ success: true, message: `Shop storage updated to ${nextDriver}.`, probe });
    }

    const existingPlatformRes = await query(`SELECT * FROM platform_storage_configs WHERE id = 'DEFAULT' LIMIT 1`);
    const existingPlatform = existingPlatformRes.rows[0] || {};
    const validDrivers = ['GCS', 'VOLUME', 'OBJECT_STORAGE', 'LOCAL_DEV'];
    const nextDriver = validDrivers.includes(driver_mode) ? driver_mode : detectDefaultDriverMode();

    let credParse;
    try {
      credParse = validateAndEncryptGcsCredentials(gcs_credentials_json, gcs_project_id || existingPlatform.gcs_project_id || '');
    } catch (jsonErr) {
      return res.status(400).json({ success: false, message: jsonErr.message });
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
    const nextBucket = String(gcs_bucket || process.env.GCS_BUCKET || '').trim();
    const nextProjectId = String(credParse.projectId || gcs_project_id || existingPlatform.gcs_project_id || process.env.GCS_PROJECT_ID || '').trim();

    let probe = null;
    if (nextDriver === 'GCS') {
      probe = await probeGcsConnection({
        shopId: 'PLATFORM',
        isPlatform: true,
        bucket: nextBucket,
        projectId: nextProjectId,
        credentialsJson: credParse.provided ? String(gcs_credentials_json).trim() : undefined,
        encryptedPlatformCredentials: nextEncryptedCreds,
      });
      if (!probe.ok) {
        return res.status(400).json({ success: false, message: probe.error, probe });
      }
    }

    await query(
      `INSERT INTO platform_storage_configs (
        id, driver_mode, public_base_url, gcs_bucket, gcs_project_id,
        gcs_credentials_encrypted, gcs_service_account_email,
        created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
      ) VALUES ('DEFAULT',$1,$2,$3,$4,$5,$6,$7,$8,$7,$8,NOW())
      ON CONFLICT (id) DO UPDATE SET
        driver_mode = EXCLUDED.driver_mode,
        public_base_url = EXCLUDED.public_base_url,
        gcs_bucket = EXCLUDED.gcs_bucket,
        gcs_project_id = EXCLUDED.gcs_project_id,
        gcs_credentials_encrypted = EXCLUDED.gcs_credentials_encrypted,
        gcs_service_account_email = EXCLUDED.gcs_service_account_email,
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [
        nextDriver,
        public_base_url,
        String(gcs_bucket || '').trim(),
        nextProjectId,
        nextEncryptedCreds,
        nextServiceAccountEmail,
        actor.id,
        actor.name,
      ]
    );

    const refreshed = await getPlatformDriverConfig();
    const writability = await checkStorageWritability(refreshed);
    res.json({
      success: true,
      message: `Platform default storage updated to ${nextDriver}.`,
      platform_config: sanitizeDriverConfigForResponse(refreshed, {
        has_platform_override: refreshed.has_platform_override,
        writability,
      }),
      probe,
    });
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
