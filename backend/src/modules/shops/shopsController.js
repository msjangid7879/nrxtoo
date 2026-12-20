import { query } from '../../database/db.js';
import {
  DEFAULT_SHOP_MODULES,
  MODULE_ORDER_SQL,
  ensureShopModules,
} from '../../config/modulesCatalog.js';

let slugColumnEnsured = false;
let storefrontColumnEnsured = false;
let reviewsTableEnsured = false;

const DEFAULT_STOREFRONT_CONFIG = {
  nav_mode: 'item_group',
  show_nav_links: true,
  show_hero: true,
  hero_headline: 'Timeless Craftsmanship in Gold & Rare Gemstones',
  hero_subtext: 'Certified BIS hallmarked jewellery and natural gemstones crafted for generations.',
  hero_cta_text: 'Explore Collection',
  hero_image_url: '',
  show_sidebar_filters: true,
  show_footer: true,
  footer_about: '',
  social_links: {
    instagram: '',
    whatsapp: '',
    facebook: '',
    youtube: '',
    pinterest: '',
    website: '',
  },
};

const mergeStorefrontConfig = (raw) => {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  return {
    ...DEFAULT_STOREFRONT_CONFIG,
    ...cfg,
    social_links: {
      ...DEFAULT_STOREFRONT_CONFIG.social_links,
      ...(cfg.social_links && typeof cfg.social_links === 'object' ? cfg.social_links : {}),
    },
  };
};

const ensurePreviousSlugsColumn = async () => {
  if (slugColumnEnsured) return;
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS previous_slugs TEXT[] DEFAULT '{}'`);
  slugColumnEnsured = true;
};

const DEFAULT_INVENTORY_TYPES = [
  { key: 'jewellery', label: 'Jewellery', is_enabled: true, is_online_enabled: true },
  { key: 'stones', label: 'Stones', is_enabled: true, is_online_enabled: true },
  { key: 'metals', label: 'Metals & Components', is_enabled: false, is_online_enabled: false },
  { key: 'tools', label: 'Tools & Equipment', is_enabled: false, is_online_enabled: false },
];

let inventoryTypesColumnEnsured = false;
let manufacturingColumnEnsured = false;

const ensureManufacturingColumn = async () => {
  if (manufacturingColumnEnsured) return;
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS is_manufacturing_enabled BOOLEAN DEFAULT FALSE`);
  manufacturingColumnEnsured = true;
};

const mergeInventoryTypes = (raw) => {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_INVENTORY_TYPES;
  const normalized = raw
    .filter((t) => t && (t.key || t.label))
    .map((t) => ({
      key: String(t.key || t.label).toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      label: String(t.label || t.key).trim(),
      is_enabled: t.is_enabled !== false,
      is_online_enabled: t.is_online_enabled !== false,
    }));
  DEFAULT_INVENTORY_TYPES.forEach((def) => {
    if (!normalized.some((x) => x.key === def.key)) {
      normalized.push({ ...def });
    }
  });
  return normalized;
};

const ensureInventoryTypesColumn = async () => {
  if (inventoryTypesColumnEnsured) return;
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS inventory_types_config JSONB`);
  inventoryTypesColumnEnsured = true;
};

const ensureStorefrontConfigColumn = async () => {
  if (storefrontColumnEnsured) return;
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS storefront_config JSONB DEFAULT '{}'::jsonb`);
  storefrontColumnEnsured = true;
};

const ensureStorefrontReviewsTable = async () => {
  if (reviewsTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS storefront_reviews (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      item_id VARCHAR(36) NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      reviewer_name VARCHAR(120) NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  reviewsTableEnsured = true;
};

const sanitizeSlug = (raw) =>
  String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const getCurrentShop = async (req, res) => {
  try {
    const shopId = req.shopId;
    if (!shopId) {
      return res.status(400).json({ success: false, message: 'Shop ID context missing' });
    }

    await ensureStorefrontConfigColumn();
    await ensureInventoryTypesColumn();
    await ensureManufacturingColumn();
    const shopResult = await query(`SELECT * FROM shops WHERE id = $1`, [shopId]);
    if (shopResult.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Shop not found' });
    }

    await ensureShopModules(shopId);

    const modulesResult = await query(
      `SELECT module_key, module_name, description, icon_name, is_enabled 
       FROM shop_modules 
       WHERE shop_id = $1
       ORDER BY ${MODULE_ORDER_SQL}`,
      [shopId]
    );

    const shopData = {
      ...shopResult.rows[0],
      storefront_config: mergeStorefrontConfig(shopResult.rows[0].storefront_config),
      inventory_types_config: mergeInventoryTypes(shopResult.rows[0].inventory_types_config),
    };
    res.json({
      success: true,
      shop: shopData,
      modules: modulesResult.rows,
    });
  } catch (err) {
    console.error('[getCurrentShop Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve shop profile', error: err.message });
  }
};

export const updateCurrentShop = async (req, res) => {
  try {
    await ensurePreviousSlugsColumn();
    await ensureInventoryTypesColumn();
    await ensureManufacturingColumn();
    const shopId = req.shopId;
    const {
      name,
      slug,
      tagline,
      logo_url,
      banner_url,
      address,
      phone,
      email,
      gstin,
      currency,
      currency_symbol,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Shop name is required' });
    }

    const currentRes = await query(`SELECT slug, previous_slugs FROM shops WHERE id = $1`, [shopId]);
    if (currentRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Shop not found' });
    }

    const currentShop = currentRes.rows[0];
    let nextSlug = currentShop.slug;
    let nextPreviousSlugs = Array.isArray(currentShop.previous_slugs) ? [...currentShop.previous_slugs] : [];

    if (slug !== undefined && String(slug).trim() !== '') {
      const cleanSlug = sanitizeSlug(slug);
      if (!cleanSlug) {
        return res.status(400).json({ success: false, message: 'Shop URL slug must contain letters or numbers.' });
      }

      if (cleanSlug !== currentShop.slug) {
        const conflict = await query(
          `SELECT id FROM shops WHERE (LOWER(slug) = LOWER($1) OR LOWER($1) = ANY(previous_slugs)) AND id != $2`,
          [cleanSlug, shopId]
        );
        if (conflict.rowCount > 0) {
          return res.status(409).json({
            success: false,
            message: `Shop URL '${cleanSlug}' is already taken. Please choose another.`,
          });
        }

        if (currentShop.slug && !nextPreviousSlugs.includes(currentShop.slug)) {
          nextPreviousSlugs.push(currentShop.slug);
        }
        nextPreviousSlugs = nextPreviousSlugs.filter((s) => s !== cleanSlug);
        nextSlug = cleanSlug;
      }
    }

    const updateQuery = `
      UPDATE shops 
      SET 
        name = COALESCE($1, name),
        slug = $2,
        previous_slugs = $3,
        tagline = COALESCE($4, tagline),
        logo_url = COALESCE($5, logo_url),
        banner_url = COALESCE($6, banner_url),
        address = COALESCE($7, address),
        phone = COALESCE($8, phone),
        email = COALESCE($9, email),
        gstin = COALESCE($10, gstin),
        currency = COALESCE($11, currency),
        currency_symbol = COALESCE($12, currency_symbol),
        inventory_types_config = COALESCE($13::jsonb, inventory_types_config),
        is_manufacturing_enabled = COALESCE($14, is_manufacturing_enabled),
        updated_at = NOW()
      WHERE id = $15
      RETURNING *
    `;

    const nextInvTypes = req.body.inventory_types_config
      ? JSON.stringify(mergeInventoryTypes(req.body.inventory_types_config))
      : null;

    const result = await query(updateQuery, [
      String(name).trim(),
      nextSlug,
      nextPreviousSlugs,
      tagline,
      logo_url,
      banner_url,
      address,
      phone,
      email,
      gstin,
      currency,
      currency_symbol,
      nextInvTypes,
      req.body.is_manufacturing_enabled !== undefined ? Boolean(req.body.is_manufacturing_enabled) : null,
      shopId,
    ]);

    res.json({
      success: true,
      message: 'Shop profile updated successfully.',
      shop: {
        ...result.rows[0],
        inventory_types_config: mergeInventoryTypes(result.rows[0].inventory_types_config),
      },
    });
  } catch (err) {
    console.error('[updateCurrentShop Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update shop profile', error: err.message });
  }
};

export const getPublicShopBySlug = async (req, res) => {
  try {
    await ensurePreviousSlugsColumn();
    await ensureStorefrontConfigColumn();
    await ensureInventoryTypesColumn();
    await ensureManufacturingColumn();
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    if (!rawSlug) {
      return res.status(400).json({ success: false, message: 'Shop slug is required.' });
    }

    let redirectedFrom = null;
    let shopRes = await query(
      `SELECT id, name, slug, tagline, logo_url, banner_url, address, phone, currency, currency_symbol, storefront_config, inventory_types_config
       FROM shops
       WHERE LOWER(slug) = LOWER($1) AND is_active = TRUE`,
      [rawSlug]
    );

    if (shopRes.rowCount === 0) {
      const oldRes = await query(
        `SELECT id, name, slug, tagline, logo_url, banner_url, address, phone, currency, currency_symbol, storefront_config, inventory_types_config
         FROM shops
         WHERE LOWER($1) = ANY(previous_slugs) AND is_active = TRUE
         LIMIT 1`,
        [rawSlug]
      );
      if (oldRes.rowCount > 0) {
        shopRes = oldRes;
        redirectedFrom = rawSlug;
      }
    }

    if (shopRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Boutique storefront not found.' });
    }

    const shop = {
      ...shopRes.rows[0],
      storefront_config: mergeStorefrontConfig(shopRes.rows[0].storefront_config),
    };
    await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
    const itemsRes = await query(
      `SELECT id, sku, name, category, description, image_url, images, selling_price, current_stock, unit, status,
              metal_type, purity, gross_weight, net_weight, stone_weight, huid_hallmark,
              stone_type, shape_cut, color, clarity, carat_weight, treatment_origin, lab_certificate_no
       FROM inventory_items
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [shop.id]
    );

    let reviews = [];
    try {
      await ensureStorefrontReviewsTable();
      const reviewsRes = await query(
        `SELECT id, item_id, reviewer_name, rating, comment, created_at
         FROM storefront_reviews
         WHERE shop_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [shop.id]
      );
      reviews = reviewsRes.rows || [];
    } catch (reviewErr) {
      console.warn('[getPublicShopBySlug Reviews Warning]:', reviewErr.message);
    }
    const shopReviews = reviews.filter((r) => r.item_id === null);
    const shop_rating = {
      count: shopReviews.length,
      average:
        shopReviews.length > 0
          ? Number((shopReviews.reduce((sum, r) => sum + Number(r.rating), 0) / shopReviews.length).toFixed(1))
          : 0,
    };

    const item_ratings = {};
    reviews.forEach((r) => {
      if (r.item_id != null) {
        if (!item_ratings[r.item_id]) {
          item_ratings[r.item_id] = { total: 0, count: 0, average: 0 };
        }
        item_ratings[r.item_id].total += Number(r.rating);
        item_ratings[r.item_id].count += 1;
      }
    });
    Object.keys(item_ratings).forEach((key) => {
      const entry = item_ratings[key];
      entry.average = Number((entry.total / entry.count).toFixed(1));
      delete entry.total;
    });

    const inventoryTypes = mergeInventoryTypes(shopRes.rows[0].inventory_types_config);
    const onlineAllowedLabels = new Set(
      inventoryTypes
        .filter((t) => t.is_enabled && t.is_online_enabled)
        .map((t) => t.label.toLowerCase())
    );
    const filteredPublicItems = (itemsRes.rows || []).filter((it) =>
      onlineAllowedLabels.has(String(it.category || 'Jewellery').toLowerCase())
    );

    res.json({
      success: true,
      redirected_from: redirectedFrom,
      shop,
      items: filteredPublicItems,
      reviews,
      shop_rating,
      item_ratings,
    });
  } catch (err) {
    console.error('[getPublicShopBySlug Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load storefront', error: err.message });
  }
};

export const createPublicShopReview = async (req, res) => {
  try {
    await ensurePreviousSlugsColumn();
    await ensureStorefrontReviewsTable();
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    const { item_id = null, reviewer_name, rating, comment = '' } = req.body || {};

    if (!rawSlug) {
      return res.status(400).json({ success: false, message: 'Shop slug is required.' });
    }
    if (!reviewer_name || !String(reviewer_name).trim()) {
      return res.status(400).json({ success: false, message: 'Your name is required.' });
    }
    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5.' });
    }

    let shopRes = await query(
      `SELECT id FROM shops WHERE LOWER(slug) = LOWER($1) AND is_active = TRUE`,
      [rawSlug]
    );
    if (shopRes.rowCount === 0) {
      shopRes = await query(
        `SELECT id FROM shops WHERE LOWER($1) = ANY(previous_slugs) AND is_active = TRUE LIMIT 1`,
        [rawSlug]
      );
    }
    if (shopRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Boutique storefront not found.' });
    }

    const shopId = shopRes.rows[0].id;
    const parsedItemId = item_id ? String(item_id).trim() : null;

    const insertRes = await query(
      `INSERT INTO storefront_reviews (shop_id, item_id, reviewer_name, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, item_id, reviewer_name, rating, comment, created_at`,
      [shopId, parsedItemId, String(reviewer_name).trim(), numericRating, String(comment || '').trim()]
    );

    res.status(201).json({
      success: true,
      message: 'Thank you for your review!',
      review: insertRes.rows[0],
    });
  } catch (err) {
    console.error('[createPublicShopReview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit review', error: err.message });
  }
};

export const updateStorefrontConfig = async (req, res) => {
  try {
    await ensureStorefrontConfigColumn();
    const shopId = req.shopId;
    if (!shopId) {
      return res.status(400).json({ success: false, message: 'Shop ID context missing' });
    }

    const mergedConfig = mergeStorefrontConfig(req.body || {});
    const result = await query(
      `UPDATE shops
       SET storefront_config = $1::jsonb, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [JSON.stringify(mergedConfig), shopId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Shop not found' });
    }

    const shopData = {
      ...result.rows[0],
      storefront_config: mergedConfig,
    };

    res.json({
      success: true,
      message: 'Storefront settings saved.',
      shop: shopData,
      storefront_config: mergedConfig,
    });
  } catch (err) {
    console.error('[updateStorefrontConfig Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save storefront settings', error: err.message });
  }
};

export const toggleCurrentShopModule = async (req, res) => {
  try {
    const shopId = req.shopId;
    const { module_key, is_enabled } = req.body;

    if (!module_key || typeof is_enabled !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'module_key and boolean is_enabled are required.',
      });
    }

    if ((module_key === 'inventory' || module_key === 'admin') && !is_enabled) {
      return res.status(400).json({
        success: false,
        message: 'Core Shop & Inventory and Admin Panel modules cannot be disabled from inside the shop.',
      });
    }

    await ensureShopModules(shopId);

    const modDef = DEFAULT_SHOP_MODULES.find((m) => m.key === module_key);
    if (!modDef) {
      return res.status(400).json({ success: false, message: `Unknown module: ${module_key}` });
    }

    await query(
      `UPDATE shop_modules SET is_enabled = $1, updated_at = NOW() WHERE shop_id = $2 AND module_key = $3`,
      [is_enabled, shopId, module_key]
    );

    const modulesResult = await query(
      `SELECT module_key, module_name, description, icon_name, is_enabled 
       FROM shop_modules 
       WHERE shop_id = $1
       ORDER BY ${MODULE_ORDER_SQL}`,
      [shopId]
    );

    res.json({
      success: true,
      message: `${modDef.name} is now ${is_enabled ? 'enabled' : 'hidden'}.`,
      modules: modulesResult.rows,
    });
  } catch (err) {
    console.error('[toggleCurrentShopModule Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update module visibility', error: err.message });
  }
};
