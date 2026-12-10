import { query } from '../../database/db.js';
import {
  DEFAULT_SHOP_MODULES,
  MODULE_ORDER_SQL,
  ensureShopModules,
} from '../../config/modulesCatalog.js';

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
    const shopId = req.shopId;
    const {
      name,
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

    if (!name) {
      return res.status(400).json({ success: false, message: 'Shop name is required' });
    }

    const updateQuery = `
      UPDATE shops 
      SET 
        name = COALESCE($1, name),
        tagline = COALESCE($2, tagline),
        logo_url = COALESCE($3, logo_url),
        banner_url = COALESCE($4, banner_url),
        address = COALESCE($5, address),
        phone = COALESCE($6, phone),
        email = COALESCE($7, email),
        gstin = COALESCE($8, gstin),
        currency = COALESCE($9, currency),
        currency_symbol = COALESCE($10, currency_symbol),
        updated_at = NOW()
      WHERE id = $11
      RETURNING *
    `;

    const result = await query(updateQuery, [
      name,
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

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Shop not found' });
    }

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
