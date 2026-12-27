import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { query } from '../../database/db.js';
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
      uploaded_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_shop_files_shop_module
    ON shop_files (shop_id, module, created_at DESC);
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS shop_storage_configs (
      shop_id VARCHAR(36) PRIMARY KEY,
      driver_mode VARCHAR(30),
      public_base_url TEXT,
      gcs_bucket TEXT,
      s3_endpoint TEXT,
      s3_bucket TEXT,
      s3_region VARCHAR(60),
      s3_public_base_url TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await query(`ALTER TABLE shop_storage_configs ADD COLUMN IF NOT EXISTS gcs_bucket TEXT;`);
  await ensureAuditColumnsForTables(['shop_files', 'shop_storage_configs']);
  tablesEnsured = true;
};

const getShopDriverConfig = async (shopId) => {
  await ensureFilesTables();
  const res = await query(`SELECT * FROM shop_storage_configs WHERE shop_id = $1`, [shopId]);
  const row = res.rows[0] || {};
  return {
    driver_mode: row.driver_mode || detectDefaultDriverMode(),
    public_base_url: row.public_base_url || process.env.PUBLIC_MEDIA_BASE_URL || '',
    gcs_bucket: row.gcs_bucket || process.env.GCS_BUCKET || '',
    s3_endpoint: row.s3_endpoint || process.env.S3_ENDPOINT || '',
    s3_bucket: row.s3_bucket || process.env.S3_BUCKET || '',
    s3_region: row.s3_region || process.env.S3_REGION || 'auto',
    s3_public_base_url: row.s3_public_base_url || process.env.S3_PUBLIC_BASE_URL || '',
    updated_at: row.updated_at || null,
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
          storage_driver, uploaded_by, created_by_id, created_by_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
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
          uploadedBy,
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
        COUNT(*) FILTER (WHERE module IN ('skus', 'inventory'))::int AS inventory_sku_count,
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
    await deleteFileFromStorage({
      relativePath: file.relative_path,
      storageDriver: file.storage_driver,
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
    const writability = await checkStorageWritability(driverConfig);
    const quota = await getShopStorageQuota(req.shopId);
    res.json({
      success: true,
      config: {
        driver_mode: driverConfig.driver_mode,
        detected_env_driver: detectDefaultDriverMode(),
        media_root_dir: getMediaRootDir(),
        public_base_url: driverConfig.public_base_url,
        gcs_bucket: driverConfig.gcs_bucket,
        gcs_credentials_configured: Boolean(
          process.env.GCS_ACCESS_TOKEN ||
          process.env.GCS_SERVICE_ACCOUNT_JSON ||
          (process.env.GCS_CLIENT_EMAIL && process.env.GCS_PRIVATE_KEY)
        ),
        s3_endpoint: driverConfig.s3_endpoint,
        s3_bucket: driverConfig.s3_bucket,
        s3_region: driverConfig.s3_region,
        s3_public_base_url: driverConfig.s3_public_base_url,
        s3_credentials_configured: Boolean(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY),
        allowed_modules: ALLOWED_MODULES,
        writability,
        quota,
      },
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
      s3_endpoint = '',
      s3_bucket = '',
      s3_region = 'auto',
      s3_public_base_url = '',
    } = req.body || {};

    const validDrivers = ['GCS', 'VOLUME', 'OBJECT_STORAGE', 'LOCAL_DEV'];
    const nextDriver = validDrivers.includes(driver_mode) ? driver_mode : detectDefaultDriverMode();

    const writability = await checkStorageWritability({
      driver_mode: nextDriver,
      gcs_bucket,
      s3_endpoint,
      s3_bucket,
    });

    if (!writability.writable) {
      return res.status(400).json({
        success: false,
        message: writability.error || 'Target storage driver is not writable.',
        writability,
      });
    }

    const cfgActor = getAuditActor(req);
    await query(
      `INSERT INTO shop_storage_configs (
        shop_id, driver_mode, public_base_url, gcs_bucket, s3_endpoint, s3_bucket, s3_region, s3_public_base_url, created_by_id, created_by_name, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
      ON CONFLICT (shop_id) DO UPDATE SET
        driver_mode = EXCLUDED.driver_mode,
        public_base_url = EXCLUDED.public_base_url,
        gcs_bucket = EXCLUDED.gcs_bucket,
        s3_endpoint = EXCLUDED.s3_endpoint,
        s3_bucket = EXCLUDED.s3_bucket,
        s3_region = EXCLUDED.s3_region,
        s3_public_base_url = EXCLUDED.s3_public_base_url,
        updated_by_id = EXCLUDED.created_by_id,
        updated_by_name = EXCLUDED.created_by_name,
        updated_at = NOW()`,
      [shopId, nextDriver, public_base_url, gcs_bucket, s3_endpoint, s3_bucket, s3_region, s3_public_base_url, cfgActor.id, cfgActor.name]
    );

    res.json({
      success: true,
      message: `Storage driver set to ${nextDriver} and verified writable.`,
      writability,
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

    if (!relativePath && fileId) {
      await ensureFilesTables();
      const lookup = await query(`SELECT relative_path, public_url, storage_driver FROM shop_files WHERE id = $1`, [fileId]);
      if (lookup.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'File not found.' });
      }
      relativePath = lookup.rows[0].relative_path;
    }

    if (!relativePath || relativePath.includes('..') || relativePath.includes('\\') || relativePath.includes('\0')) {
      return res.status(400).json({ success: false, message: 'Invalid file path.' });
    }

    // Strip optional /uploads/ prefix if passed
    relativePath = relativePath.replace(/^uploads\//, '');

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
          if (shopFolder !== expectedFolder && shopFolder !== legacyFolder && decoded.role !== 'PLATFORM_SUPER_ADMIN') {
            return res.status(403).json({ success: false, message: 'Forbidden: cross-shop file access denied.' });
          }
        } catch (_jwtErr) {
          return res.status(401).json({ success: false, message: 'Invalid token.' });
        }
      }
    }

    const rootDir = getMediaRootDir();
    const targetPath = assertSafeRelativePath(rootDir, relativePath);

    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      res.setHeader('Content-Type', getMimeTypeFromExt(targetPath));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(targetPath);
    }

    // Fallback to GCS object stream when stored via GCS driver
    if (process.env.GCS_BUCKET) {
      const buf = await fetchObjectGcs({ bucket: process.env.GCS_BUCKET, objectKey: relativePath });
      if (buf) {
        res.setHeader('Content-Type', getMimeTypeFromExt(relativePath));
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buf);
      }
    }

    return res.status(404).json({ success: false, message: 'Media file not found on storage.' });
  } catch (err) {
    if (err.message && err.message.includes('Invalid file path')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
};
