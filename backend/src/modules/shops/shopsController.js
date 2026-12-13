import { query } from '../../database/db.js';
import {
  DEFAULT_SHOP_MODULES,
  MODULE_ORDER_SQL,
  ensureShopModules,
} from '../../config/modulesCatalog.js';

let slugColumnEnsured = false;

const ensurePreviousSlugsColumn = async () => {
  if (slugColumnEnsured) return;
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS previous_slugs TEXT[] DEFAULT '{}'`);
  slugColumnEnsured = true;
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

    res.json({
      success: true,
      shop: shopResult.rows[0],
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
        updated_at = NOW()
      WHERE id = $13
      RETURNING *
    `;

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
      shopId,
    ]);

    res.json({
      success: true,
      message: 'Shop profile updated successfully.',
      shop: result.rows[0],
    });
  } catch (err) {
    console.error('[updateCurrentShop Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update shop profile', error: err.message });
  }
};

export const getPublicShopBySlug = async (req, res) => {
  try {
    await ensurePreviousSlugsColumn();
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    if (!rawSlug) {
      return res.status(400).json({ success: false, message: 'Shop slug is required.' });
    }

    let redirectedFrom = null;
    let shopRes = await query(
      `SELECT id, name, slug, tagline, logo_url, banner_url, address, phone, currency, currency_symbol
       FROM shops
       WHERE LOWER(slug) = LOWER($1) AND is_active = TRUE`,
      [rawSlug]
    );

    if (shopRes.rowCount === 0) {
      const oldRes = await query(
        `SELECT id, name, slug, tagline, logo_url, banner_url, address, phone, currency, currency_symbol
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

    const shop = shopRes.rows[0];
    const itemsRes = await query(
      `SELECT id, sku, name, category, description, image_url, selling_price, current_stock, unit, status,
              metal_type, purity, gross_weight, net_weight, stone_weight, huid_hallmark,
              stone_type, shape_cut, color, clarity, carat_weight, treatment_origin, lab_certificate_no
       FROM inventory_items
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [shop.id]
    );

    res.json({
      success: true,
      redirected_from: redirectedFrom,
      shop,
      items: itemsRes.rows,
    });
  } catch (err) {
    console.error('[getPublicShopBySlug Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load storefront', error: err.message });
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
