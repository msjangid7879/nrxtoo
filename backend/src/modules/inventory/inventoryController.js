import { query } from '../../database/db.js';
import { ensureInventoryOpsTables } from './inventoryOpsController.js';
import { ensureSkuBomTables } from './skuBomController.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { emitFmsDomainEvent } from '../fms/fmsAutomationService.js';
import {
  checkLocationScope,
  checkTabPermission,
  getEffectiveSecurityControls,
  redactCostingAndValuation,
} from '../../config/modulePermissionsConfig.js';
import { enforceBackdateWindow } from '../../middleware/roleGuard.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

const hasCategoryPermission = (user, category, action = 'view') => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const crudAction =
    action === 'view' || action === 'read'
      ? 'read'
      : action === 'write' || action === 'create'
        ? 'create'
        : action === 'update'
          ? 'update'
          : action === 'stock' || action === 'delete'
            ? 'delete'
            : 'read';
  return checkTabPermission({ user, moduleKey: 'inventory', tabKey: category, action: crudAction });
};

export const getInventoryItems = async (req, res) => {
  try {
    await ensureInventoryOpsTables();
    const shopId = req.shopId;
    const { category, search, status, location, origin_type, sort_by = 'created_at', sort_dir = 'DESC' } = req.query;

    let sql = `SELECT * FROM inventory_items WHERE shop_id = $1`;
    const params = [shopId];
    let paramIndex = 2;

    if (category && category !== 'ALL') {
      sql += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (status && ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'ON_APPROVAL'].includes(status)) {
      sql += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (location && ['MAIN_VAULT', 'SHOWROOM', 'SAFE', 'EXHIBITION'].includes(location)) {
      sql += ` AND COALESCE(vault_location, 'MAIN_VAULT') = $${paramIndex}`;
      params.push(location);
      paramIndex++;
    }

    if (origin_type && ['PRODUCTION', 'PURCHASE', 'APPROVAL', 'EXCHANGE', 'OPENING'].includes(String(origin_type).toUpperCase())) {
      sql += ` AND UPPER(COALESCE(origin_type, 'OPENING')) = $${paramIndex}`;
      params.push(String(origin_type).toUpperCase());
      paramIndex++;
    }

    if (search && String(search).trim()) {
      const term = `%${String(search).trim()}%`;
      sql += ` AND (
        sku ILIKE $${paramIndex} OR 
        name ILIKE $${paramIndex} OR 
        huid_hallmark ILIKE $${paramIndex} OR 
        barcode_value ILIKE $${paramIndex} OR
        rfid_tag_id ILIKE $${paramIndex} OR
        lot_code ILIKE $${paramIndex} OR
        lab_certificate_no ILIKE $${paramIndex} OR
        stone_type ILIKE $${paramIndex} OR
        metal_type ILIKE $${paramIndex} OR
        COALESCE(origin_ref, '') ILIKE $${paramIndex} OR
        COALESCE(origin_job_no, '') ILIKE $${paramIndex}
      )`;
      params.push(term);
      paramIndex++;
    }

    const safeSortCols = ['name', 'sku', 'selling_price', 'current_stock', 'created_at', 'category'];
    const col = safeSortCols.includes(sort_by) ? sort_by : 'created_at';
    const dir = sort_dir === 'ASC' ? 'ASC' : 'DESC';

    sql += ` ORDER BY ${col} ${dir}`;

    const result = await query(sql, params);
    const canSeeNames = isClientPiiAuthorized(req.user);
    const filteredRows = (result.rows || [])
      .filter(
        (row) =>
          hasCategoryPermission(req.user, row.category, 'view') &&
          checkLocationScope({ user: req.user, location: row.vault_location || 'MAIN_VAULT' })
      )
      .map((row) => redactCostingAndValuation(maskClientNameForRole(row, canSeeNames), req.user));

    res.json({
      success: true,
      count: filteredRows.length,
      can_view_names: canSeeNames,
      items: filteredRows,
    });
  } catch (err) {
    console.error('[getInventoryItems Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve inventory items', error: err.message });
  }
};

export const getInventoryStats = async (req, res) => {
  try {
    const shopId = req.shopId;
    const controls = getEffectiveSecurityControls(req.user);
    const hasLocFilter = Array.isArray(controls.assigned_locations) && controls.assigned_locations.length > 0;

    const statsResult = await query(
      `SELECT 
        COUNT(*) as total_items,
        COUNT(*) FILTER (WHERE category = 'Jewellery') as jewellery_count,
        COUNT(*) FILTER (WHERE category = 'Stones') as stones_count,
        COUNT(*) FILTER (WHERE status = 'LOW_STOCK') as low_stock_count,
        COUNT(*) FILTER (WHERE status = 'OUT_OF_STOCK') as out_of_stock_count,
        COUNT(*) FILTER (WHERE status = 'ON_APPROVAL' OR COALESCE(approval_reserved_qty, 0) > 0) as on_approval_count,
        COALESCE(SUM(current_stock * selling_price), 0) as total_valuation,
        COALESCE(SUM(current_stock * cost_price), 0) as total_cost_valuation,
        COALESCE(SUM(current_stock), 0) as total_units
       FROM inventory_items 
       WHERE shop_id = $1
         ${hasLocFilter ? "AND UPPER(COALESCE(vault_location, 'MAIN_VAULT')) = ANY($2::text[])" : ''}`,
      hasLocFilter ? [shopId, controls.assigned_locations] : [shopId]
    );

    const s = statsResult.rows[0];
    res.json({
      success: true,
      stats: {
        total_items: parseInt(s.total_items, 10),
        jewellery_count: parseInt(s.jewellery_count, 10),
        stones_count: parseInt(s.stones_count, 10),
        low_stock_count: parseInt(s.low_stock_count, 10),
        out_of_stock_count: parseInt(s.out_of_stock_count, 10),
        on_approval_count: parseInt(s.on_approval_count || 0, 10),
        total_valuation: controls.hide_valuation ? null : parseFloat(s.total_valuation),
        total_cost_valuation: controls.hide_costing ? null : parseFloat(s.total_cost_valuation),
        total_units: parseFloat(s.total_units),
        costing_hidden: Boolean(controls.hide_costing),
        valuation_hidden: Boolean(controls.hide_valuation),
      },
    });
  } catch (err) {
    console.error('[getInventoryStats Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to get inventory stats', error: err.message });
  }
};

export const getInventoryItemById = async (req, res) => {
  try {
    await ensureInventoryOpsTables();
    const { id } = req.params;
    const shopId = req.shopId;

    const result = await query(`SELECT * FROM inventory_items WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }
    if (!hasCategoryPermission(req.user, result.rows[0].category, 'read')) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Missing 'read' permission for '${result.rows[0].category}'.`,
      });
    }
    if (!checkLocationScope({ user: req.user, location: result.rows[0].vault_location || 'MAIN_VAULT' })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: Item vault '${result.rows[0].vault_location || 'MAIN_VAULT'}' is outside your assigned location scope.`,
      });
    }

    const txnRes = await query(
      `SELECT id, transaction_type, quantity, unit_price, total_amount, invoice_no, origin_type, origin_ref, origin_job_no, notes, transaction_date
       FROM stock_transactions
       WHERE shop_id = $1 AND item_id = $2
       ORDER BY transaction_date DESC
       LIMIT 20`,
      [shopId, id]
    );

    const canSeeNames = isClientPiiAuthorized(req.user);
    res.json({
      success: true,
      item: redactCostingAndValuation(maskClientNameForRole(result.rows[0], canSeeNames), req.user),
      movements: (txnRes.rows || []).map((m) => redactCostingAndValuation(m, req.user)),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch item', error: err.message });
  }
};

export const createInventoryItem = async (req, res) => {
  try {
    const shopId = req.shopId;
    const {
      sku,
      name,
      category,
      description,
      image_url,
      cost_price,
      selling_price,
      current_stock = 0,
      minimum_stock = 1,
      unit = 'pcs',
      metal_type,
      purity,
      gross_weight,
      net_weight,
      stone_weight,
      making_charges,
      huid_hallmark,
      stone_type,
      shape_cut,
      color,
      clarity,
      carat_weight,
      treatment_origin,
      lab_certificate_no,
    } = req.body;

    if (!sku || !name || !category || selling_price === undefined) {
      return res.status(400).json({
        success: false,
        message: 'SKU, item name, category, and selling price are required.',
      });
    }

    if (!hasCategoryPermission(req.user, category, 'create')) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Missing 'create' permission for '${category}' items.`,
      });
    }
    const targetVault = req.body?.vault_location || 'MAIN_VAULT';
    if (!checkLocationScope({ user: req.user, location: targetVault })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: You do not have write permission for vault '${targetVault}'.`,
      });
    }

    await ensureInventoryOpsTables();
    await ensureSkuBomTables();
    await ensureAuditColumnsForTables(['inventory_items']);
    await query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);

    const {
      barcode_value = null,
      rfid_tag_id = null,
      tag_type = 'NONE',
      vault_location = 'MAIN_VAULT',
      lot_code = null,
      is_parcel = false,
      pcs_balance = 0,
      carat_balance = 0,
      avg_rate_per_ct = 0,
      sku_bom_id = null,
      image_url_2 = null,
      image_url_3 = null,
      images = null,
      is_public = true,
      assigned_client_id = null,
      assigned_client_code = null,
      assigned_client_name = null,
      origin_type = 'OPENING',
      origin_ref = null,
      origin_job_no = null,
    } = req.body || {};

    const cleanOriginType = ['PRODUCTION', 'PURCHASE', 'APPROVAL', 'EXCHANGE', 'OPENING'].includes(String(origin_type || '').toUpperCase())
      ? String(origin_type).toUpperCase()
      : 'OPENING';

    const cleanImages = Array.from(
      new Set(
        [image_url, image_url_2, image_url_3, ...(Array.isArray(images) ? images : [])]
          .map((u) => (u ? String(u).trim() : ''))
          .filter(Boolean)
      )
    );
    const primaryImage = image_url || cleanImages[0] || null;

    const stockNum = parseFloat(current_stock) || 0;
    const minStockNum = parseFloat(minimum_stock) || 1;
    let status = 'IN_STOCK';
    if (stockNum <= 0) {
      status = 'OUT_OF_STOCK';
    } else if (stockNum <= minStockNum) {
      status = 'LOW_STOCK';
    }

    const actor = getAuditActor(req);
    const itemId = `item-${Date.now()}`;

    const insertSql = `
      INSERT INTO inventory_items (
        id, shop_id, sku, name, category, description, image_url, images,
        cost_price, selling_price, current_stock, minimum_stock, unit, status,
        metal_type, purity, gross_weight, net_weight, stone_weight, making_charges, huid_hallmark,
        stone_type, shape_cut, color, clarity, carat_weight, treatment_origin, lab_certificate_no,
        barcode_value, rfid_tag_id, tag_type, vault_location,
        lot_code, is_parcel, pcs_balance, carat_balance, avg_rate_per_ct, sku_bom_id,
        is_public, assigned_client_id, assigned_client_code, assigned_client_name,
        origin_type, origin_ref, origin_job_no, created_by_id, created_by_name
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8::jsonb,
        $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20, $21,
        $22, $23, $24, $25, $26, $27, $28,
        $29, $30, $31, $32,
        $33, $34, $35, $36, $37, $38,
        $39, $40, $41, $42,
        $43, $44, $45, $46, $47
      ) RETURNING *
    `;

    let inheritedPublic = is_public === undefined ? true : Boolean(is_public);
    let inheritedClientId = assigned_client_id ? Number(assigned_client_id) : null;
    let inheritedClientCode = assigned_client_code ? String(assigned_client_code).toUpperCase().trim() : null;
    let inheritedClientName = assigned_client_name ? String(assigned_client_name).trim() : null;
    if (category === 'Jewellery' && sku_bom_id) {
      const bomInfo = await query(
        `SELECT is_public, assigned_client_id, assigned_client_code, assigned_client_name FROM production_sku_boms WHERE id = $1 AND shop_id = $2`,
        [sku_bom_id, shopId]
      );
      if (bomInfo.rowCount > 0) {
        if (req.body?.is_public === undefined) inheritedPublic = bomInfo.rows[0].is_public !== false;
        if (!inheritedClientId && bomInfo.rows[0].assigned_client_id) {
          inheritedClientId = Number(bomInfo.rows[0].assigned_client_id);
          inheritedClientCode = bomInfo.rows[0].assigned_client_code || inheritedClientCode;
          inheritedClientName = bomInfo.rows[0].assigned_client_name || null;
        }
      }
    }

    const values = [
      itemId,
      shopId,
      sku.toUpperCase().trim(),
      name.trim(),
      category,
      description || null,
      primaryImage,
      JSON.stringify(cleanImages),
      parseFloat(cost_price) || 0,
      parseFloat(selling_price) || 0,
      stockNum,
      minStockNum,
      unit,
      status,
      category === 'Jewellery' ? metal_type || null : null,
      category === 'Jewellery' ? purity || null : null,
      category === 'Jewellery' ? (gross_weight ? parseFloat(gross_weight) : null) : null,
      category === 'Jewellery' ? (net_weight ? parseFloat(net_weight) : null) : null,
      category === 'Jewellery' ? (stone_weight ? parseFloat(stone_weight) : null) : null,
      category === 'Jewellery' ? (making_charges ? parseFloat(making_charges) : null) : null,
      category === 'Jewellery' ? (huid_hallmark ? huid_hallmark.toUpperCase().trim() : null) : null,
      category === 'Stones' ? stone_type || null : null,
      category === 'Stones' ? shape_cut || null : null,
      category === 'Stones' ? color || null : null,
      category === 'Stones' ? clarity || null : null,
      category === 'Stones' ? (carat_weight ? parseFloat(carat_weight) : null) : null,
      category === 'Stones' ? treatment_origin || null : null,
      category === 'Stones' ? (lab_certificate_no ? lab_certificate_no.toUpperCase().trim() : null) : null,
      barcode_value ? String(barcode_value).trim() : null,
      rfid_tag_id ? String(rfid_tag_id).trim() : null,
      tag_type || 'NONE',
      vault_location || 'MAIN_VAULT',
      lot_code ? String(lot_code).toUpperCase().trim() : null,
      Boolean(is_parcel),
      parseFloat(pcs_balance) || 0,
      parseFloat(carat_balance) || 0,
      parseFloat(avg_rate_per_ct) || 0,
      category === 'Jewellery' ? (sku_bom_id || null) : null,
      inheritedPublic,
      inheritedClientId,
      inheritedClientCode,
      inheritedClientName,
      cleanOriginType,
      origin_ref ? String(origin_ref).trim() : null,
      origin_job_no ? String(origin_job_no).replace(/^JOB-/i, '').trim() : null,
      actor.id,
      actor.name,
    ];

    const result = await query(insertSql, values);

    if (category === 'Jewellery' && sku_bom_id) {
      await query(
        `UPDATE production_sku_boms
         SET inventory_item_id = COALESCE(inventory_item_id, $1)
         WHERE id = $2 AND shop_id = $3`,
        [itemId, sku_bom_id, shopId]
      );
    }

    if (stockNum > 0) {
      await emitFmsDomainEvent({
        shopId,
        eventKey: `inv-in-item-${itemId}`,
        eventType: 'INVENTORY_STOCK_IN',
        payload: {
          module_key: 'inventory',
          entity_type: 'INVENTORY_ITEM',
          entity_id: itemId,
          entity_ref: sku.toUpperCase().trim(),
          category,
          origin_type: cleanOriginType,
          value_amount: stockNum * (parseFloat(cost_price) || parseFloat(selling_price) || 0),
          weight_g: (parseFloat(gross_weight) || parseFloat(carat_weight) || 0) * stockNum,
          title: `New Stock IN (${category}): ${sku.toUpperCase().trim()}`,
          summary: `${name.trim()} • ${stockNum} ${unit || 'pcs'} • Origin: ${cleanOriginType}`,
          deep_link: `/inventory?tab=${encodeURIComponent(category)}`,
        },
        actor: req.user,
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: `${category} item created successfully.`,
      item: result.rows[0],
    });
  } catch (err) {
    console.error('[createInventoryItem Error]:', err);
    if (err.code === '23505') {
      return res.status(409).json({ success: false, message: 'An item with this SKU already exists in this shop.' });
    }
    res.status(500).json({ success: false, message: 'Failed to create item', error: err.message });
  }
};

export const updateInventoryItem = async (req, res) => {
  try {
    const { id } = req.params;
    const shopId = req.shopId;
    const {
      name,
      description,
      image_url,
      cost_price,
      selling_price,
      current_stock,
      minimum_stock,
      unit,
      metal_type,
      purity,
      gross_weight,
      net_weight,
      stone_weight,
      making_charges,
      huid_hallmark,
      stone_type,
      shape_cut,
      color,
      clarity,
      carat_weight,
      treatment_origin,
      lab_certificate_no,
    } = req.body;

    const existingResult = await query(`SELECT * FROM inventory_items WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (existingResult.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }
    if (!hasCategoryPermission(req.user, existingResult.rows[0].category, 'update')) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Missing 'update' permission for '${existingResult.rows[0].category}' items.`,
      });
    }
    const existingVault = existingResult.rows[0].vault_location || 'MAIN_VAULT';
    const nextVault = req.body?.vault_location || existingVault;
    if (
      !checkLocationScope({ user: req.user, location: existingVault }) ||
      !checkLocationScope({ user: req.user, location: nextVault })
    ) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: Vault '${nextVault}' is outside your assigned location scope.`,
      });
    }
    if (!enforceBackdateWindow(req.user, existingResult.rows[0].created_at, res)) {
      return;
    }

    const curStock = current_stock !== undefined ? parseFloat(current_stock) : parseFloat(existingResult.rows[0].current_stock);
    const minStock = minimum_stock !== undefined ? parseFloat(minimum_stock) : parseFloat(existingResult.rows[0].minimum_stock);
    const reservedQty = parseFloat(existingResult.rows[0].approval_reserved_qty || 0);
    let status = 'IN_STOCK';
    if (curStock <= 0 && reservedQty > 0) {
      status = 'ON_APPROVAL';
    } else if (curStock <= 0) {
      status = 'OUT_OF_STOCK';
    } else if (curStock <= minStock) {
      status = 'LOW_STOCK';
    }

    const cleanUpdateImages =
      req.body?.images !== undefined || req.body?.image_url_2 !== undefined || req.body?.image_url_3 !== undefined || image_url !== undefined
        ? Array.from(
            new Set(
              [image_url, req.body?.image_url_2, req.body?.image_url_3, ...(Array.isArray(req.body?.images) ? req.body.images : [])]
                .map((u) => (u ? String(u).trim() : ''))
                .filter(Boolean)
            )
          )
        : null;

    await ensureAuditColumnsForTables(['inventory_items']);
    const actor = getAuditActor(req);

    const updateSql = `
      UPDATE inventory_items SET
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        image_url = COALESCE($3, image_url),
        cost_price = COALESCE($4, cost_price),
        selling_price = COALESCE($5, selling_price),
        current_stock = COALESCE($6, current_stock),
        minimum_stock = COALESCE($7, minimum_stock),
        unit = COALESCE($8, unit),
        status = $9,
        metal_type = COALESCE($10, metal_type),
        purity = COALESCE($11, purity),
        gross_weight = COALESCE($12, gross_weight),
        net_weight = COALESCE($13, net_weight),
        stone_weight = COALESCE($14, stone_weight),
        making_charges = COALESCE($15, making_charges),
        huid_hallmark = COALESCE($16, huid_hallmark),
        stone_type = COALESCE($17, stone_type),
        shape_cut = COALESCE($18, shape_cut),
        color = COALESCE($19, color),
        clarity = COALESCE($20, clarity),
        carat_weight = COALESCE($21, carat_weight),
        treatment_origin = COALESCE($22, treatment_origin),
        lab_certificate_no = COALESCE($23, lab_certificate_no),
        barcode_value = COALESCE($26, barcode_value),
        rfid_tag_id = COALESCE($27, rfid_tag_id),
        tag_type = COALESCE($28, tag_type),
        vault_location = COALESCE($29, vault_location),
        lot_code = COALESCE($30, lot_code),
        is_parcel = COALESCE($31, is_parcel),
        pcs_balance = COALESCE($32, pcs_balance),
        carat_balance = COALESCE($33, carat_balance),
        avg_rate_per_ct = COALESCE($34, avg_rate_per_ct),
        sku_bom_id = COALESCE($35, sku_bom_id),
        images = COALESCE($36::jsonb, images),
        is_public = COALESCE($37, is_public),
        assigned_client_id = COALESCE($38, assigned_client_id),
        assigned_client_code = COALESCE($39, assigned_client_code),
        assigned_client_name = COALESCE($40, assigned_client_name),
        origin_type = COALESCE($41, origin_type),
        origin_ref = COALESCE($42, origin_ref),
        origin_job_no = COALESCE($43, origin_job_no),
        updated_by_id = $44,
        updated_by_name = $45,
        updated_at = NOW()
      WHERE id = $24 AND shop_id = $25
      RETURNING *
    `;

    const values = [
      name,
      description,
      image_url || (cleanUpdateImages && cleanUpdateImages[0]) || null,
      cost_price !== undefined ? parseFloat(cost_price) : null,
      selling_price !== undefined ? parseFloat(selling_price) : null,
      current_stock !== undefined ? curStock : null,
      minimum_stock !== undefined ? minStock : null,
      unit,
      status,
      metal_type,
      purity,
      gross_weight !== undefined ? parseFloat(gross_weight) : null,
      net_weight !== undefined ? parseFloat(net_weight) : null,
      stone_weight !== undefined ? parseFloat(stone_weight) : null,
      making_charges !== undefined ? parseFloat(making_charges) : null,
      huid_hallmark ? huid_hallmark.toUpperCase().trim() : null,
      stone_type,
      shape_cut,
      color,
      clarity,
      carat_weight !== undefined ? parseFloat(carat_weight) : null,
      treatment_origin,
      lab_certificate_no ? lab_certificate_no.toUpperCase().trim() : null,
      id,
      shopId,
      req.body?.barcode_value !== undefined ? (req.body.barcode_value ? String(req.body.barcode_value).trim() : null) : null,
      req.body?.rfid_tag_id !== undefined ? (req.body.rfid_tag_id ? String(req.body.rfid_tag_id).trim() : null) : null,
      req.body?.tag_type || null,
      req.body?.vault_location || null,
      req.body?.lot_code !== undefined ? (req.body.lot_code ? String(req.body.lot_code).toUpperCase().trim() : null) : null,
      req.body?.is_parcel !== undefined ? Boolean(req.body.is_parcel) : null,
      req.body?.pcs_balance !== undefined ? parseFloat(req.body.pcs_balance) : null,
      req.body?.carat_balance !== undefined ? parseFloat(req.body.carat_balance) : null,
      req.body?.avg_rate_per_ct !== undefined ? parseFloat(req.body.avg_rate_per_ct) : null,
      req.body?.sku_bom_id !== undefined ? (req.body.sku_bom_id || null) : null,
      cleanUpdateImages !== null ? JSON.stringify(cleanUpdateImages) : null,
      req.body?.is_public !== undefined ? Boolean(req.body.is_public) : null,
      req.body?.assigned_client_id !== undefined ? (req.body.assigned_client_id ? Number(req.body.assigned_client_id) : null) : null,
      req.body?.assigned_client_code !== undefined ? (req.body.assigned_client_code ? String(req.body.assigned_client_code).toUpperCase().trim() : null) : null,
      req.body?.assigned_client_name !== undefined ? (req.body.assigned_client_name ? String(req.body.assigned_client_name).trim() : null) : null,
      req.body?.origin_type && ['PRODUCTION', 'PURCHASE', 'APPROVAL', 'EXCHANGE', 'OPENING'].includes(String(req.body.origin_type).toUpperCase())
        ? String(req.body.origin_type).toUpperCase()
        : null,
      req.body?.origin_ref !== undefined ? (req.body.origin_ref ? String(req.body.origin_ref).trim() : null) : null,
      req.body?.origin_job_no !== undefined ? (req.body.origin_job_no ? String(req.body.origin_job_no).replace(/^JOB-/i, '').trim() : null) : null,
      actor.id,
      actor.name,
    ];

    const result = await query(updateSql, values);

    res.json({
      success: true,
      message: 'Item updated successfully.',
      item: result.rows[0],
    });
  } catch (err) {
    console.error('[updateInventoryItem Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update item', error: err.message });
  }
};

export const deleteInventoryItem = async (req, res) => {
  try {
    const { id } = req.params;
    const shopId = req.shopId;

    const existing = await query(`SELECT id, category, vault_location, created_at FROM inventory_items WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (existing.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }
    if (!hasCategoryPermission(req.user, existing.rows[0].category, 'delete')) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Missing 'delete' permission for '${existing.rows[0].category}' items.`,
      });
    }
    if (!checkLocationScope({ user: req.user, location: existing.rows[0].vault_location || 'MAIN_VAULT' })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: Item vault '${existing.rows[0].vault_location || 'MAIN_VAULT'}' is outside your assigned location scope.`,
      });
    }
    if (!enforceBackdateWindow(req.user, existing.rows[0].created_at, res)) {
      return;
    }

    await query(`DELETE FROM inventory_items WHERE id = $1 AND shop_id = $2`, [id, shopId]);

    res.json({ success: true, message: 'Item deleted successfully.' });
  } catch (err) {
    console.error('[deleteInventoryItem Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete item', error: err.message });
  }
};
