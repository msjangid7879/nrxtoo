import crypto from 'crypto';
import { query } from '../../database/db.js';
import { ensureSkuBomTables, queryEnrichedShopSkuBoms } from './skuBomController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import {
  formatPublicStoneSummary,
  normalizeShareVisibilityMode,
  sanitizeSharedCatalogueItem,
} from '../../utils/designPipeline.js';

let catalogueShareTableEnsured = false;

export const ensureDesignCatalogueTables = async () => {
  if (catalogueShareTableEnsured) return;
  await ensureSkuBomTables();
  await query(`
    CREATE TABLE IF NOT EXISTS design_catalogue_shares (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      token VARCHAR(80) UNIQUE NOT NULL,
      title VARCHAR(200) DEFAULT 'Curated Jewellery Catalogue',
      visibility_mode VARCHAR(40) NOT NULL DEFAULT 'FULL',
      filters_json JSONB DEFAULT '{}'::jsonb,
      sku_snapshot JSONB DEFAULT '[]'::jsonb,
      expires_at TIMESTAMP NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      view_count INTEGER DEFAULT 0,
      created_by VARCHAR(120),
      client_id INTEGER,
      account_id VARCHAR(36),
      client_code VARCHAR(40),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS visibility_mode VARCHAR(40) NOT NULL DEFAULT 'FULL'`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS account_id VARCHAR(36)`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_design_cat_shares_shop ON design_catalogue_shares(shop_id, created_at DESC)`
  );
  await ensureAuditColumnsForTables(['design_catalogue_shares']);
  catalogueShareTableEnsured = true;
};

/**
 * Strip all private cost, BOM rate, labour, margin, and internal vault fields
 * so shared public catalogues NEVER leak confidential business data.
 */
const sanitizePublicDesign = (b, visibilityMode = 'FULL') => {
  const stoneSummary = formatPublicStoneSummary(b.stone_bom || b.stone_details || []);
  return sanitizeSharedCatalogueItem(
    {
      ...b,
      stone_details: stoneSummary.stone_details,
      total_stone_pcs: stoneSummary.total_stone_pcs,
      total_diamond_ct: stoneSummary.total_diamond_ct,
      total_gemstone_ct: stoneSummary.total_gemstone_ct,
    },
    visibilityMode
  );
};

const applyCatalogueFilters = (rows = [], filters = {}) => {
  const {
    search = '',
    category = 'ALL',
    metal = 'ALL',
    purity = 'ALL',
    stockStatus = 'ALL',
    minWeight = '',
    maxWeight = '',
    minPrice = '',
    maxPrice = '',
  } = filters || {};

  const q = String(search || '').trim().toLowerCase();
  const minW = minWeight !== '' && minWeight !== null && minWeight !== undefined ? Number(minWeight) : null;
  const maxW = maxWeight !== '' && maxWeight !== null && maxWeight !== undefined ? Number(maxWeight) : null;
  const minP = minPrice !== '' && minPrice !== null && minPrice !== undefined ? Number(minPrice) : null;
  const maxP = maxPrice !== '' && maxPrice !== null && maxPrice !== undefined ? Number(maxPrice) : null;

  return rows.filter((b) => {
    if (b.is_active === false) return false;
    if (b.is_public === false) return false;
    if (q) {
      const hay = `${b.sku || ''} ${b.item_name || ''} ${b.design_no || ''} ${b.collection || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (category && category !== 'ALL') {
      if (String(b.category || 'Jewellery').toLowerCase() !== String(category).toLowerCase()) return false;
    }
    if (metal && metal !== 'ALL') {
      if (String(b.metal || '').toLowerCase() !== String(metal).toLowerCase()) return false;
    }
    if (purity && purity !== 'ALL') {
      if (String(b.fineness || '').toLowerCase() !== String(purity).toLowerCase()) return false;
    }
    if (stockStatus && stockStatus !== 'ALL') {
      if (stockStatus === 'IN_STOCK' && Number(b.current_stock || 0) <= 0) return false;
      if (stockStatus === 'LOW_STOCK' && b.stock_status !== 'LOW_STOCK') return false;
      if (stockStatus === 'MADE_TO_ORDER' && Number(b.current_stock || 0) > 0) return false;
    }
    const wt = Number(b.gross_wt || b.net_wt || 0);
    if (minW !== null && !Number.isNaN(minW) && wt < minW) return false;
    if (maxW !== null && !Number.isNaN(maxW) && wt > maxW) return false;
    const price = Number(b.selling_price || 0);
    if (minP !== null && !Number.isNaN(minP) && price < minP) return false;
    if (maxP !== null && !Number.isNaN(maxP) && price > maxP) return false;
    return true;
  });
};

export const listCatalogueShares = async (req, res, next) => {
  try {
    await ensureDesignCatalogueTables();
    const resRows = await query(
      `SELECT id, shop_id, token, title, COALESCE(visibility_mode, 'FULL') AS visibility_mode, filters_json,
              client_id, account_id, client_code,
              jsonb_array_length(COALESCE(sku_snapshot, '[]'::jsonb)) AS item_count,
              expires_at, is_active, view_count, created_by, created_by_id, created_by_name, created_at,
              updated_by_id, updated_by_name, updated_at
       FROM design_catalogue_shares
       WHERE shop_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.shopId]
    );
    const now = Date.now();
    const shares = (resRows.rows || []).map((s) => ({
      ...s,
      is_expired: !s.is_active || new Date(s.expires_at).getTime() <= now,
      public_path: `/catalogue/${s.token}`,
    }));
    res.json({ success: true, shares });
  } catch (err) {
    next(err);
  }
};

export const createCatalogueShare = async (req, res, next) => {
  try {
    await ensureDesignCatalogueTables();
    const {
      title = 'Curated Jewellery Catalogue',
      visibility_mode = 'FULL',
      duration_hours = 168,
      expires_at = null,
      filters = {},
      sku_ids = null,
      client_id = null,
      account_id = null,
      client_code = '',
    } = req.body || {};
    const resolvedVisibility = normalizeShareVisibilityMode(visibility_mode);

    let expiresDate;
    if (expires_at) {
      expiresDate = new Date(expires_at);
    } else {
      const hours = Math.max(1, Math.min(24 * 365, Number(duration_hours || 168)));
      expiresDate = new Date(Date.now() + hours * 3600 * 1000);
    }

    if (Number.isNaN(expiresDate.getTime()) || expiresDate.getTime() <= Date.now()) {
      return res.status(400).json({
        success: false,
        message: 'Expiry date/time must be in the future.',
      });
    }

    const allDesigns = await queryEnrichedShopSkuBoms(req.shopId);
    let matched = applyCatalogueFilters(allDesigns, filters);

    if (Array.isArray(sku_ids) && sku_ids.length > 0) {
      const idSet = new Set(sku_ids.map((x) => String(x)));
      matched = matched.filter((b) => idSet.has(String(b.id)) || idSet.has(String(b.sku)));
    }

    if (matched.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No designs match the selected filter criteria.',
      });
    }

    const snapshot = matched.map((d) => sanitizePublicDesign(d, resolvedVisibility));
    const id = crypto.randomUUID();
    const token = crypto.randomBytes(20).toString('hex');
    const actor = getAuditActor(req);

    let targetClientId = client_id ? Number(client_id) : null;
    let targetAccountId = account_id ? String(account_id).trim() : null;
    let targetClientCode = String(client_code || '').trim().toUpperCase();
    if (targetClientId || targetAccountId || targetClientCode) {
      const custLookup = await query(
        `SELECT id, client_id, client_code FROM shop_accounts
         WHERE shop_id = $1
           AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
           AND (($2::int IS NOT NULL AND client_id = $2) OR ($3 <> '' AND id = $3) OR ($4 <> '' AND UPPER(COALESCE(client_code,'')) = UPPER($4)))
         LIMIT 1`,
        [req.shopId, targetClientId, targetAccountId || '', targetClientCode]
      );
      if (custLookup.rowCount > 0) {
        targetClientId = custLookup.rows[0].client_id ? Number(custLookup.rows[0].client_id) : targetClientId;
        targetAccountId = custLookup.rows[0].id || targetAccountId;
        targetClientCode = custLookup.rows[0].client_code || targetClientCode;
      }
    }

    const inserted = await query(
      `INSERT INTO design_catalogue_shares (
         id, shop_id, token, title, visibility_mode, filters_json, sku_snapshot, expires_at, is_active,
         client_id, account_id, client_code, created_by, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,TRUE,$9,$10,$11,$12,$13,$14)
       RETURNING id, shop_id, token, title, visibility_mode, filters_json, client_id, account_id, client_code, expires_at, is_active, view_count, created_by, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
      [
        id,
        req.shopId,
        token,
        String(title || 'Curated Jewellery Catalogue').trim().slice(0, 200),
        resolvedVisibility,
        JSON.stringify(filters || {}),
        JSON.stringify(snapshot),
        expiresDate.toISOString(),
        targetClientId,
        targetAccountId,
        targetClientCode || null,
        actor.name || actor.id || null,
        actor.id,
        actor.name,
      ]
    );

    const share = {
      ...inserted.rows[0],
      item_count: snapshot.length,
      is_expired: false,
      public_path: `/catalogue/${token}`,
    };

    res.status(201).json({ success: true, share });
  } catch (err) {
    next(err);
  }
};

export const revokeCatalogueShare = async (req, res, next) => {
  try {
    await ensureDesignCatalogueTables();
    const { id } = req.params;
    const actor = getAuditActor(req);
    const upd = await query(
      `UPDATE design_catalogue_shares
       SET is_active = FALSE, updated_by_id = $3, updated_by_name = $4, updated_at = NOW()
       WHERE id = $1 AND shop_id = $2
       RETURNING id`,
      [id, req.shopId, actor.id, actor.name]
    );
    if (upd.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Share link not found.' });
    }
    res.json({ success: true, message: 'Share link revoked.' });
  } catch (err) {
    next(err);
  }
};

export const getPublicSharedCatalogue = async (req, res) => {
  try {
    await ensureDesignCatalogueTables();
    const { token } = req.params;
    if (!token) {
      return res.status(404).json({
        success: false,
        expired: false,
        error_code: 'CATALOGUE_NOT_FOUND',
        message: 'Catalogue link not found.',
      });
    }

    const shareRes = await query(
      `SELECT dcs.id, dcs.shop_id, dcs.title, COALESCE(dcs.visibility_mode, 'FULL') AS visibility_mode,
              dcs.filters_json, dcs.sku_snapshot,
              dcs.expires_at, dcs.is_active,
              s.name AS shop_name, s.slug, s.logo_url, s.currency_symbol, s.tagline
       FROM design_catalogue_shares dcs
       JOIN shops s ON s.id = dcs.shop_id
       WHERE dcs.token = $1
       LIMIT 1`,
      [token]
    );

    if (shareRes.rowCount === 0) {
      return res.status(404).json({
        success: false,
        expired: false,
        error_code: 'CATALOGUE_NOT_FOUND',
        message: 'Catalogue link not found.',
      });
    }

    const row = shareRes.rows[0];
    const isExpired = !row.is_active || new Date(row.expires_at).getTime() <= Date.now();
    if (isExpired) {
      // Strictly avoid leaking shop details, filters, SKUs, or cost data once expired
      return res.status(404).json({
        success: false,
        expired: true,
        error_code: 'CATALOGUE_EXPIRED',
        message: 'This catalogue link has expired',
      });
    }

    await query(`UPDATE design_catalogue_shares SET view_count = view_count + 1 WHERE id = $1`, [row.id]);

    const visibilityMode = normalizeShareVisibilityMode(row.visibility_mode);

    // Refresh public availability & images strictly scoped to row.shop_id, falling back to snapshot
    // Enforce visibilityMode strictly server-side so hidden weights/stone specs/prices never leak.
    const snapshotItems = Array.isArray(row.sku_snapshot) ? row.sku_snapshot : [];
    const liveDesigns = await queryEnrichedShopSkuBoms(row.shop_id, { includeClientNames: false });
    const liveBySku = new Map(
      liveDesigns
        .filter((d) => d.is_public !== false && d.is_active !== false)
        .map((d) => [String(d.sku || '').toUpperCase(), sanitizePublicDesign(d, visibilityMode)])
    );
    const privateSkus = new Set(
      liveDesigns.filter((d) => d.is_public === false).map((d) => String(d.sku || '').toUpperCase())
    );

    const items = snapshotItems
      .filter((snap) => !privateSkus.has(String(snap.sku || '').toUpperCase()))
      .map((snap) => {
        const live = liveBySku.get(String(snap.sku || '').toUpperCase());
        return live ? sanitizePublicDesign(live, visibilityMode) : sanitizePublicDesign(snap, visibilityMode);
      });

    res.json({
      success: true,
      shop: {
        name: row.shop_name || 'Fine Jewellery Boutique',
        slug: row.slug || '',
        logo_url: row.logo_url || '',
        currency_symbol: row.currency_symbol || '₹',
        tagline: row.tagline || '',
      },
      catalogue: {
        title: row.title,
        visibility_mode: visibilityMode,
        expires_at: row.expires_at,
        items,
      },
    });
  } catch (err) {
    console.error('[getPublicSharedCatalogue Error]:', err);
    return res.status(500).json({
      success: false,
      expired: false,
      error_code: 'CATALOGUE_DB_ERROR',
      message: 'Database request failed while loading shared catalogue.',
    });
  }
};
