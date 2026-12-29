import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query } from '../../database/db.js';
import { ensureSkuBomTables, queryEnrichedShopSkuBoms } from './skuBomController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import {
  evaluateCatalogueClientAccess,
  formatPublicStoneSummary,
  normalizeShareVisibilityMode,
  normalizeShareVisibilityScope,
  sanitizeSharedCatalogueItem,
} from '../../utils/designPipeline.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nrxtoo_dev_secret_key_change_me';

const extractCatalogueClientAuth = (req) => {
  const auth = req.headers?.authorization || '';
  const tok = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!tok) return null;
  try {
    const decoded = jwt.verify(tok, JWT_SECRET);
    if (decoded?.type !== 'storefront_customer') return null;
    return decoded;
  } catch {
    return null;
  }
};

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
      visibility_scope VARCHAR(30) NOT NULL DEFAULT 'PUBLIC',
      filters_json JSONB DEFAULT '{}'::jsonb,
      sku_snapshot JSONB DEFAULT '[]'::jsonb,
      expires_at TIMESTAMP NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      view_count INTEGER DEFAULT 0,
      created_by VARCHAR(120),
      client_id INTEGER,
      account_id VARCHAR(36),
      client_account_id VARCHAR(36),
      client_code VARCHAR(40),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS visibility_mode VARCHAR(40) NOT NULL DEFAULT 'FULL'`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS visibility_scope VARCHAR(30) NOT NULL DEFAULT 'PUBLIC'`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS account_id VARCHAR(36)`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS client_account_id VARCHAR(36)`);
  await query(`ALTER TABLE design_catalogue_shares ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(`
    UPDATE design_catalogue_shares
    SET client_account_id = COALESCE(client_account_id, account_id)
    WHERE client_account_id IS NULL AND account_id IS NOT NULL
  `);
  await query(`
    UPDATE design_catalogue_shares
    SET visibility_scope = 'PRIVATE_CLIENT'
    WHERE COALESCE(visibility_scope, 'PUBLIC') = 'PUBLIC'
      AND (client_id IS NOT NULL OR COALESCE(client_account_id, account_id, '') <> '' OR COALESCE(client_code, '') <> '')
  `);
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

const applyCatalogueFilters = (rows = [], filters = {}, { allowPrivateForClient = null } = {}) => {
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
    if (b.is_public === false) {
      if (!allowPrivateForClient) return false;
      const matchesClientId = allowPrivateForClient.clientId && Number(b.assigned_client_id) === Number(allowPrivateForClient.clientId);
      const matchesClientCode =
        allowPrivateForClient.clientCode &&
        String(b.assigned_client_code || '').trim().toUpperCase() === String(allowPrivateForClient.clientCode).trim().toUpperCase();
      if (!matchesClientId && !matchesClientCode) return false;
    }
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
      `SELECT dcs.id, dcs.shop_id, dcs.token, dcs.title,
              COALESCE(dcs.visibility_mode, 'FULL') AS visibility_mode,
              COALESCE(dcs.visibility_scope, CASE WHEN dcs.client_id IS NOT NULL OR COALESCE(dcs.client_account_id, dcs.account_id, dcs.client_code, '') <> '' THEN 'PRIVATE_CLIENT' ELSE 'PUBLIC' END) AS visibility_scope,
              dcs.filters_json,
              dcs.client_id, COALESCE(dcs.client_account_id, dcs.account_id) AS client_account_id, dcs.account_id, dcs.client_code,
              jsonb_array_length(COALESCE(dcs.sku_snapshot, '[]'::jsonb)) AS item_count,
              dcs.expires_at, dcs.is_active, dcs.view_count, dcs.created_by, dcs.created_by_id, dcs.created_by_name, dcs.created_at,
              dcs.updated_by_id, dcs.updated_by_name, dcs.updated_at,
              s.slug AS shop_slug,
              (SELECT COUNT(*)::int FROM storefront_orders so WHERE so.shop_id = dcs.shop_id AND (so.catalogue_id = dcs.id OR so.source_catalogue_token = dcs.token)) AS conversion_order_count,
              (SELECT COALESCE(SUM(so.total_amount), 0)::numeric FROM storefront_orders so WHERE so.shop_id = dcs.shop_id AND (so.catalogue_id = dcs.id OR so.source_catalogue_token = dcs.token)) AS conversion_revenue,
              (SELECT COUNT(*)::int FROM storefront_inquiries si WHERE si.shop_id = dcs.shop_id AND (si.catalogue_id = dcs.id OR si.source_catalogue_token = dcs.token)) AS conversion_inquiry_count
       FROM design_catalogue_shares dcs
       JOIN shops s ON s.id = dcs.shop_id
       WHERE dcs.shop_id = $1
       ORDER BY dcs.created_at DESC
       LIMIT 50`,
      [req.shopId]
    );
    const now = Date.now();
    const shares = (resRows.rows || []).map((s) => ({
      ...s,
      conversion_revenue: Number(s.conversion_revenue || 0),
      is_expired: !s.is_active || new Date(s.expires_at).getTime() <= now,
      public_path: s.shop_slug ? `/shop/${s.shop_slug}/catalogue/${s.token}` : `/catalogue/${s.token}`,
      legacy_public_path: `/catalogue/${s.token}`,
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
      visibility_scope = '',
      duration_hours = 168,
      expires_at = null,
      filters = {},
      sku_ids = null,
      client_id = null,
      account_id = null,
      client_account_id = null,
      client_code = '',
    } = req.body || {};
    const resolvedVisibility = normalizeShareVisibilityMode(visibility_mode);

    let targetClientId = client_id ? Number(client_id) : null;
    let targetAccountId = String(client_account_id || account_id || '').trim() || null;
    let targetClientCode = String(client_code || '').trim().toUpperCase();
    const hasTargetInput = Boolean(targetClientId || targetAccountId || targetClientCode);
    const resolvedScope = normalizeShareVisibilityScope(visibility_scope, hasTargetInput);

    if (resolvedScope === 'PRIVATE_CLIENT') {
      if (!hasTargetInput) {
        return res.status(400).json({
          success: false,
          message: 'Please select a specific client account from Account Master for a Private Client catalogue.',
        });
      }
      const custLookup = await query(
        `SELECT id, client_id, client_code FROM shop_accounts
         WHERE shop_id = $1
           AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
           AND (($2::int IS NOT NULL AND client_id = $2) OR ($3 <> '' AND id = $3) OR ($4 <> '' AND UPPER(COALESCE(client_code,'')) = UPPER($4)))
         LIMIT 1`,
        [req.shopId, targetClientId, targetAccountId || '', targetClientCode]
      );
      if (custLookup.rowCount === 0) {
        return res.status(404).json({
          success: false,
          message: 'Selected client account was not found in this shop.',
        });
      }
      targetClientId = custLookup.rows[0].client_id ? Number(custLookup.rows[0].client_id) : targetClientId;
      targetAccountId = custLookup.rows[0].id;
      targetClientCode = custLookup.rows[0].client_code || targetClientCode;
    } else {
      targetClientId = null;
      targetAccountId = null;
      targetClientCode = '';
    }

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
    let matched = applyCatalogueFilters(allDesigns, filters, {
      allowPrivateForClient:
        resolvedScope === 'PRIVATE_CLIENT'
          ? { clientId: targetClientId, clientCode: targetClientCode }
          : null,
    });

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

    const inserted = await query(
      `INSERT INTO design_catalogue_shares (
         id, shop_id, token, title, visibility_mode, visibility_scope, filters_json, sku_snapshot, expires_at, is_active,
         client_id, account_id, client_account_id, client_code, created_by, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,TRUE,$10,$11,$12,$13,$14,$15,$16)
       RETURNING id, shop_id, token, title, visibility_mode, visibility_scope, filters_json, client_id, account_id, client_account_id, client_code, expires_at, is_active, view_count, created_by, created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at`,
      [
        id,
        req.shopId,
        token,
        String(title || 'Curated Jewellery Catalogue').trim().slice(0, 200),
        resolvedVisibility,
        resolvedScope,
        JSON.stringify(filters || {}),
        JSON.stringify(snapshot),
        expiresDate.toISOString(),
        targetClientId,
        targetAccountId,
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
      conversion_order_count: 0,
      conversion_inquiry_count: 0,
      conversion_revenue: 0,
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

const DEFAULT_CAT_STOREFRONT_CONFIG = {
  nav_mode: 'item_group',
  show_nav_links: true,
  show_hero: true,
  hero_headline: 'Timeless Fine Jewellery & Certified Gemstones',
  hero_subtext: 'Discover handcrafted pieces, hallmarked gold, and ethically sourced stones.',
  hero_cta_text: 'Explore Collection',
  hero_image_url: '',
  show_sidebar_filters: true,
  show_footer: true,
  footer_about: 'Crafted with precision, certified purity, and generations of trust.',
  social_links: {
    instagram: '',
    whatsapp: '',
    facebook: '',
    youtube: '',
    pinterest: '',
    website: '',
  },
};

export const getPublicSharedCatalogue = async (req, res) => {
  try {
    await ensureDesignCatalogueTables();
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS previous_slugs TEXT[] DEFAULT '{}'`);
    await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS storefront_config JSONB DEFAULT '{}'::jsonb`);
    const { token, slug: paramSlug } = req.params;
    const requestedSlug = String(paramSlug || req.query?.slug || '').trim().toLowerCase();

    if (!token) {
      return res.status(404).json({
        success: false,
        expired: false,
        error_code: 'CATALOGUE_NOT_FOUND',
        message: 'Catalogue link not found.',
      });
    }

    const shareRes = await query(
      `SELECT dcs.id, dcs.shop_id, dcs.token, dcs.title,
              COALESCE(dcs.visibility_mode, 'FULL') AS visibility_mode,
              COALESCE(dcs.visibility_scope, CASE WHEN dcs.client_id IS NOT NULL OR COALESCE(dcs.client_account_id, dcs.account_id, dcs.client_code, '') <> '' THEN 'PRIVATE_CLIENT' ELSE 'PUBLIC' END) AS visibility_scope,
              dcs.filters_json, dcs.sku_snapshot,
              dcs.expires_at, dcs.is_active, dcs.client_id, dcs.account_id, dcs.client_account_id, dcs.client_code,
              s.name AS shop_name, s.slug, s.previous_slugs, s.logo_url, s.banner_url, s.address, s.phone,
              s.currency, s.currency_symbol, s.tagline, s.storefront_config
       FROM design_catalogue_shares dcs
       JOIN shops s ON s.id = dcs.shop_id
       WHERE dcs.token = $1
         AND COALESCE(s.is_active, TRUE) = TRUE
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
    if (requestedSlug) {
      const matchesCurrent = String(row.slug || '').trim().toLowerCase() === requestedSlug;
      const matchesPrev =
        Array.isArray(row.previous_slugs) &&
        row.previous_slugs.some((ps) => String(ps || '').trim().toLowerCase() === requestedSlug);
      if (!matchesCurrent && !matchesPrev) {
        return res.status(404).json({
          success: false,
          expired: false,
          error_code: 'CATALOGUE_NOT_FOUND',
          message: 'Catalogue link not found for this boutique.',
        });
      }
    }

    const isExpired = !row.is_active || (row.expires_at && new Date(row.expires_at).getTime() <= Date.now());
    if (isExpired) {
      // Strictly avoid leaking filters, SKUs, client PII, or cost data once expired; keep slug/name for Return to Shop CTA
      return res.status(404).json({
        success: false,
        expired: true,
        error_code: 'CATALOGUE_EXPIRED',
        message: 'This catalogue link has expired',
        shop: {
          name: row.shop_name || 'Boutique',
          slug: row.slug || '',
          logo_url: row.logo_url || '',
        },
      });
    }

    // Server-side Public vs Private Client Access Check
    const customerAuth = extractCatalogueClientAuth(req);
    let callerAccount = null;
    if (customerAuth?.customerId) {
      const callerRes = await query(
        `SELECT id, shop_id, client_id, client_code, COALESCE(is_active, TRUE) AS is_active
         FROM shop_accounts
         WHERE client_id = $1 AND shop_id = $2
         LIMIT 1`,
        [customerAuth.customerId, row.shop_id]
      );
      callerAccount = callerRes.rows[0] || null;
    }

    const accessCheck = evaluateCatalogueClientAccess({
      catalogueRow: row,
      customerAuth,
      callerAccount,
    });

    if (!accessCheck.allowed) {
      return res.status(accessCheck.status).json({
        success: false,
        requires_auth: accessCheck.status === 401,
        forbidden: accessCheck.status === 403,
        visibility_scope: 'PRIVATE_CLIENT',
        error_code: accessCheck.error_code,
        message: accessCheck.message,
        shop: {
          name: row.shop_name || 'Boutique',
          slug: row.slug || '',
          logo_url: row.logo_url || '',
          tagline: row.tagline || '',
          currency_symbol: row.currency_symbol || '₹',
        },
        catalogue: {
          id: row.id,
          token: row.token,
          title: accessCheck.status === 401 ? row.title || 'Private Client Catalogue' : 'Private Client Catalogue',
          visibility_scope: 'PRIVATE_CLIENT',
          expires_at: row.expires_at,
        },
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
        .filter((d) => d.is_active !== false)
        .filter((d) => {
          if (d.is_public !== false) return true;
          if (row.client_id && Number(d.assigned_client_id) === Number(row.client_id)) return true;
          if (row.client_code && String(d.assigned_client_code || '').toUpperCase() === String(row.client_code).toUpperCase()) return true;
          return false;
        })
        .map((d) => [String(d.sku || '').toUpperCase(), sanitizePublicDesign(d, visibilityMode)])
    );
    const privateOtherSkus = new Set(
      liveDesigns
        .filter((d) => {
          if (d.is_public !== false) return false;
          if (row.client_id && Number(d.assigned_client_id) === Number(row.client_id)) return false;
          if (row.client_code && String(d.assigned_client_code || '').toUpperCase() === String(row.client_code).toUpperCase()) return false;
          return true;
        })
        .map((d) => String(d.sku || '').toUpperCase())
    );

    const items = snapshotItems
      .filter((snap) => !privateOtherSkus.has(String(snap.sku || '').toUpperCase()))
      .map((snap) => {
        const live = liveBySku.get(String(snap.sku || '').toUpperCase());
        return live ? sanitizePublicDesign(live, visibilityMode) : sanitizePublicDesign(snap, visibilityMode);
      });

    let onlinePaymentEnabled = false;
    try {
      const { getShopPublicPaymentConfig } = await import('../payments/paymentsController.js');
      const payCfg = await getShopPublicPaymentConfig(row.shop_id);
      onlinePaymentEnabled = Boolean(payCfg?.online_payment_enabled);
    } catch {
      // optional
    }

    const rawCfg = row.storefront_config && typeof row.storefront_config === 'object' ? row.storefront_config : {};
    const storefrontConfig = {
      ...DEFAULT_CAT_STOREFRONT_CONFIG,
      ...rawCfg,
      social_links: {
        ...DEFAULT_CAT_STOREFRONT_CONFIG.social_links,
        ...(rawCfg.social_links && typeof rawCfg.social_links === 'object' ? rawCfg.social_links : {}),
      },
    };

    res.json({
      success: true,
      shop: {
        name: row.shop_name || 'Fine Jewellery Boutique',
        slug: row.slug || '',
        logo_url: row.logo_url || '',
        banner_url: row.banner_url || '',
        address: row.address || '',
        phone: row.phone || '',
        currency: row.currency || 'INR',
        currency_symbol: row.currency_symbol || '₹',
        tagline: row.tagline || '',
        storefront_config: storefrontConfig,
        online_payment_enabled: onlinePaymentEnabled,
      },
      catalogue: {
        id: row.id,
        token: row.token,
        title: row.title,
        visibility_mode: visibilityMode,
        visibility_scope: accessCheck.visibility_scope,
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
