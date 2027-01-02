import { query } from '../database/db.js';

const safeTableCount = async (tableName, sql, params = []) => {
  try {
    const reg = await query(`SELECT to_regclass($1) AS tbl`, [tableName]);
    if (!reg.rows?.[0]?.tbl) return 0;
    const res = await query(sql, params);
    return Number(res.rows?.[0]?.cnt || 0);
  } catch {
    return 0;
  }
};

export const buildUsageResult = ({ masterLabel, code, breakdown = [] }) => {
  const nonZero = (Array.isArray(breakdown) ? breakdown : [])
    .filter((b) => Number(b?.count || 0) > 0)
    .map((b) => ({ source: b.source, count: Number(b.count) }));
  const totalCount = nonZero.reduce((s, b) => s + b.count, 0);
  const summary = nonZero.map((b) => `${b.count} ${b.source}`).join(', ');
  const displayKey = code || masterLabel || 'Master Record';
  const message =
    totalCount > 0
      ? `Cannot delete master '${displayKey}': in use by ${summary}. Archive / mark Inactive instead.`
      : '';
  return {
    inUse: totalCount > 0,
    totalCount,
    breakdown: nonZero,
    summary,
    message,
  };
};

const jsonArrayMatches = (col, keys = [], pIdxA = 2, pIdxB = 3) => {
  const clauses = keys.map(
    (k) => `LOWER(TRIM(COALESCE(elem->>'${k}', ''))) IN (LOWER($${pIdxA}), LOWER($${pIdxB}))`
  );
  return `EXISTS (
    SELECT 1 FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(COALESCE(${col}, '[]'::jsonb)) = 'array' THEN COALESCE(${col}, '[]'::jsonb) ELSE '[]'::jsonb END
    ) elem
    WHERE ${clauses.join(' OR ')}
  )`;
};

const jsonObjectOrArrayMatches = (col, keys = [], pIdxA = 2, pIdxB = 3) => {
  const elemClauses = keys.map(
    (k) => `LOWER(TRIM(COALESCE(elem->>'${k}', ''))) IN (LOWER($${pIdxA}), LOWER($${pIdxB}))`
  );
  const objClauses = keys.map(
    (k) => `LOWER(TRIM(COALESCE(${col}->>'${k}', ''))) IN (LOWER($${pIdxA}), LOWER($${pIdxB}))`
  );
  return `(
    (jsonb_typeof(COALESCE(${col}, '{}'::jsonb)) = 'object' AND (${objClauses.join(' OR ')}))
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(COALESCE(${col}, '[]'::jsonb)) = 'array' THEN COALESCE(${col}, '[]'::jsonb) ELSE '[]'::jsonb END
      ) elem
      WHERE ${elemClauses.join(' OR ')}
    )
  )`;
};

/**
 * Counts tenant-scoped operational references for any shop_masters row across ALL modules.
 * Never allows bypass — used to enforce strict 409 Conflict referential integrity.
 */
export const checkShopMasterUsageBreakdown = async ({
  shopId,
  moduleKey,
  masterType,
  code,
  label,
}) => {
  const c = String(code || '').trim();
  const l = String(label || '').trim() || c;
  if (!shopId || !c) {
    return buildUsageResult({ masterLabel: l, code: c, breakdown: [] });
  }

  const breakdown = [];
  const pushCount = (source, count) => {
    if (Number(count || 0) > 0) breakdown.push({ source, count: Number(count) });
  };

  if (moduleKey === 'inventory') {
    if (masterType === 'metal_type') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(metal_type,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms
           WHERE shop_id = $1 AND (
             LOWER(TRIM(COALESCE(metal,''))) IN (LOWER($2), LOWER($3))
             OR ${jsonArrayMatches('component_bom', ['metal'])}
             OR ${jsonArrayMatches('mould_details', ['metal'])}
           )`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Design Request(s)',
        await safeTableCount(
          'design_requests',
          `SELECT COUNT(*)::int AS cnt FROM design_requests WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(metal,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items
           WHERE shop_id = $1 AND (
             LOWER(TRIM(COALESCE(metal,''))) IN (LOWER($2), LOWER($3))
             OR ${jsonArrayMatches('component_bom', ['metal'])}
           )`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Job Card(s)',
        await safeTableCount(
          'production_jobs',
          `SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(metal,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(metal,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(metal_or_stone,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'purity') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(purity,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms
           WHERE shop_id = $1 AND (
             LOWER(TRIM(COALESCE(fineness,''))) IN (LOWER($2), LOWER($3))
             OR ${jsonArrayMatches('component_bom', ['purity'])}
           )`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Design Request(s)',
        await safeTableCount(
          'design_requests',
          `SELECT COUNT(*)::int AS cnt FROM design_requests WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(fineness,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(fineness,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(purity,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(title_purity,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'metal_color') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Design Request(s)',
        await safeTableCount(
          'design_requests',
          `SELECT COUNT(*)::int AS cnt FROM design_requests WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Job Card(s)',
        await safeTableCount(
          'production_jobs',
          `SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'jewellery_subcategory') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(category,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Design Request(s)',
        await safeTableCount(
          'design_requests',
          `SELECT COUNT(*)::int AS cnt FROM design_requests WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(category,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(category,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(category_item,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(item_group,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'vault_location') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(vault_location,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Location Transfer(s)',
        await safeTableCount(
          'vault_transfer_ledger',
          `SELECT COUNT(*)::int AS cnt FROM vault_transfer_ledger WHERE shop_id = $1 AND (UPPER(TRIM(COALESCE(location,''))) IN (UPPER($2), UPPER($3)) OR UPPER(TRIM(COALESCE(counterparty_location,''))) IN (UPPER($2), UPPER($3)))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(location,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order(s)',
        await safeTableCount(
          'production_orders',
          `SELECT COUNT(*)::int AS cnt FROM production_orders WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(location_vault,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Job Card(s)',
        await safeTableCount(
          'production_jobs',
          `SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(location_vault,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Stage Voucher(s)',
        await safeTableCount(
          'production_stage_vouchers',
          `SELECT COUNT(*)::int AS cnt FROM production_stage_vouchers WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(location_vault,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(vault_location,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Voucher(s)',
        await safeTableCount(
          'purchase_vouchers',
          `SELECT COUNT(*)::int AS cnt FROM purchase_vouchers WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(location_vault,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'measurement_unit') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(unit,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(unit,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Approval Item(s)',
        await safeTableCount(
          'approval_memo_items',
          `SELECT COUNT(*)::int AS cnt FROM approval_memo_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(unit,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Account Opening(s)',
        await safeTableCount(
          'shop_account_opening_entries',
          `SELECT COUNT(*)::int AS cnt FROM shop_account_opening_entries WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(weight_unit,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'stone_master') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['stone_sku', 'stone_type', 'stone_name'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['stone_sku', 'stone_type', 'stone_name'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['stone_sku', 'stone_type', 'stone_name'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND (LOWER(TRIM(COALESCE(sku,''))) IN (LOWER($2), LOWER($3)) OR LOWER(TRIM(COALESCE(stone_type,''))) IN (LOWER($2), LOWER($3)))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND (LOWER(TRIM(COALESCE(sku,''))) IN (LOWER($2), LOWER($3)) OR LOWER(TRIM(COALESCE(metal_or_stone,''))) IN (LOWER($2), LOWER($3)))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Job Card Material(s)',
        await safeTableCount(
          'job_card_materials',
          `SELECT COUNT(*)::int AS cnt FROM job_card_materials WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(item_name,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'stone_type') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(stone_type,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['stone_type', 'stone'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['stone_type', 'stone'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(metal_or_stone,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'stone_shape') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(shape_cut,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['shape'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['shape'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(shape,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'stone_color') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['color'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(color,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'stone_clarity') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(clarity,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['quality', 'clarity'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(quality,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'stone_origin' || masterType === 'stone_treatment') {
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(treatment_origin,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Item(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND (LOWER(TRIM(COALESCE(origin,''))) IN (LOWER($2), LOWER($3)) OR LOWER(TRIM(COALESCE(treatment,''))) IN (LOWER($2), LOWER($3)))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'tool_type') {
      pushCount(
        'Inventory Tool(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND category = 'Tools & Equipment' AND (LOWER(TRIM(COALESCE(stone_type,''))) IN (LOWER($2), LOWER($3)) OR LOWER(COALESCE(description,'')) ILIKE $4)`,
          [shopId, c, l, `%${c}%`]
        )
      );
      pushCount(
        'Tool Issue/Return(s)',
        await safeTableCount(
          'department_tool_movements',
          `SELECT COUNT(*)::int AS cnt FROM department_tool_movements WHERE shop_id = $1 AND LOWER(COALESCE(tool_name,'')) ILIKE $2`,
          [shopId, `%${c}%`]
        )
      );
      pushCount(
        'Tool Purchase(s)',
        await safeTableCount(
          'purchase_voucher_items',
          `SELECT COUNT(*)::int AS cnt FROM purchase_voucher_items WHERE shop_id = $1 AND purchase_mode = 'TOOLS' AND (LOWER(TRIM(COALESCE(item_group,''))) IN (LOWER($2), LOWER($3)) OR LOWER(TRIM(COALESCE(metal_or_stone,''))) IN (LOWER($2), LOWER($3)))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'component_master') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('component_bom', ['comp_sku', 'name', 'component_name'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND ${jsonArrayMatches('component_bom', ['comp_sku', 'name', 'component_name'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND ${jsonArrayMatches('component_bom', ['comp_sku', 'name', 'component_name'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND (LOWER(TRIM(COALESCE(sku,''))) IN (LOWER($2), LOWER($3)) OR LOWER(TRIM(COALESCE(name,''))) IN (LOWER($2), LOWER($3)))`,
          [shopId, c, l]
        )
      );
    }
  } else if (moduleKey === 'production') {
    if (masterType === 'process_code') {
      pushCount(
        'Process Master(s)',
        await safeTableCount(
          'production_processes',
          `SELECT COUNT(*)::int AS cnt FROM production_processes WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(code,''))) = UPPER($2)`,
          [shopId, c]
        )
      );
      pushCount(
        'Job Stage(s)',
        await safeTableCount(
          'production_job_stages',
          `SELECT COUNT(*)::int AS cnt FROM production_job_stages WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(process_code,''))) = UPPER($2)`,
          [shopId, c]
        )
      );
      pushCount(
        'Job Card(s)',
        await safeTableCount(
          'production_jobs',
          `SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(COALESCE(process_sequence, '[]'::jsonb)) = 'array' THEN COALESCE(process_sequence, '[]'::jsonb) ELSE '[]'::jsonb END) x WHERE UPPER(TRIM(x)) = UPPER($2))`,
          [shopId, c]
        )
      );
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(COALESCE(default_process_ids, '[]'::jsonb)) = 'array' THEN COALESCE(default_process_ids, '[]'::jsonb) ELSE '[]'::jsonb END) x WHERE UPPER(TRIM(x)) = UPPER($2))`,
          [shopId, c]
        )
      );
      pushCount(
        'Stage Voucher(s)',
        await safeTableCount(
          'production_stage_vouchers',
          `SELECT COUNT(*)::int AS cnt FROM production_stage_vouchers WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(process_code,''))) = UPPER($2)`,
          [shopId, c]
        )
      );
    } else if (masterType === 'wip_stage') {
      pushCount(
        'WIP Route(s)',
        await safeTableCount(
          'production_wip_routes',
          `SELECT COUNT(*)::int AS cnt FROM production_wip_routes WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(stage_code,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Job Stage(s)',
        await safeTableCount(
          'production_job_stages',
          `SELECT COUNT(*)::int AS cnt FROM production_job_stages WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(process_code,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'setting_type') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['setting_type'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['setting_type'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND ${jsonArrayMatches('stone_bom', ['setting_type'])}`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'die_mould') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonObjectOrArrayMatches('mould_details', ['mould_no', 'rubber_mould_ref'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND ${jsonObjectOrArrayMatches('mould_details', ['mould_no', 'rubber_mould_ref'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Mould Attachment(s)',
        await safeTableCount(
          'shop_files',
          `SELECT COUNT(*)::int AS cnt FROM shop_files WHERE shop_id = $1 AND (LOWER(TRIM(COALESCE(entity_ref,''))) = LOWER($2) OR LOWER(COALESCE(original_name,'')) ILIKE $3)`,
          [shopId, `${c}-mould`, `%${c}%`]
        )
      );
    } else if (masterType === 'labour_type') {
      pushCount(
        'SKU BOM(s)',
        await safeTableCount(
          'production_sku_boms',
          `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND ${jsonArrayMatches('labour_bom', ['labour_type'])}`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order Line(s)',
        await safeTableCount(
          'production_order_items',
          `SELECT COUNT(*)::int AS cnt FROM production_order_items WHERE shop_id = $1 AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(COALESCE(labour_details->'labour_lines', '[]'::jsonb)) = 'array' THEN COALESCE(labour_details->'labour_lines', '[]'::jsonb) ELSE '[]'::jsonb END) elem WHERE LOWER(TRIM(COALESCE(elem->>'labour_type',''))) IN (LOWER($2), LOWER($3)))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Costing Sheet(s)',
        await safeTableCount(
          'ready_jewellery_costings',
          `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings WHERE shop_id = $1 AND ${jsonArrayMatches('labour_lines', ['labour_type'])}`,
          [shopId, c, l]
        )
      );
    }
  } else if (moduleKey === 'clients') {
    if (masterType === 'client_preference') {
      pushCount(
        'Client Account(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL) AND LOWER(TRIM(COALESCE(preference,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'client_city') {
      pushCount(
        'Client Account(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL) AND LOWER(TRIM(COALESCE(billing_city,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    }
  } else if (moduleKey === 'hr') {
    if (masterType === 'department') {
      pushCount(
        'Employee(s)',
        await safeTableCount(
          'family_employees',
          `SELECT COUNT(*)::int AS cnt FROM family_employees WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(department,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'User Account(s)',
        await safeTableCount(
          'users',
          `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(department,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Tool Movement(s)',
        await safeTableCount(
          'department_tool_movements',
          `SELECT COUNT(*)::int AS cnt FROM department_tool_movements WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(department,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(department,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'leave_type') {
      pushCount(
        'Leave Request(s)',
        await safeTableCount(
          'family_leaves',
          `SELECT COUNT(*)::int AS cnt FROM family_leaves WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(leave_type,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'designation') {
      pushCount(
        'Employee(s)',
        await safeTableCount(
          'family_employees',
          `SELECT COUNT(*)::int AS cnt FROM family_employees WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(designation,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'User Account(s)',
        await safeTableCount(
          'users',
          `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(designation,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    }
  } else if (moduleKey === 'accounting') {
    if (masterType === 'hsn_code') {
      pushCount(
        'Stock Ledger(s)',
        await safeTableCount(
          'stock_transactions',
          `SELECT COUNT(*)::int AS cnt FROM stock_transactions WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(hsn_code,''))) = UPPER($2)`,
          [shopId, c]
        )
      );
      pushCount(
        'Accounting Note(s)',
        await safeTableCount(
          'accounting_notes',
          `SELECT COUNT(*)::int AS cnt FROM accounting_notes WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(hsn_code,''))) = UPPER($2)`,
          [shopId, c]
        )
      );
      pushCount(
        'Inventory Item(s)',
        await safeTableCount(
          'inventory_items',
          `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(hsn_code,''))) = UPPER($2)`,
          [shopId, c]
        )
      );
    } else if (masterType === 'payment_mode') {
      pushCount(
        'Stock Transaction(s)',
        await safeTableCount(
          'stock_transactions',
          `SELECT COUNT(*)::int AS cnt FROM stock_transactions WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(payment_method,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Expense(s)',
        await safeTableCount(
          'accounting_expenses',
          `SELECT COUNT(*)::int AS cnt FROM accounting_expenses WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(payment_method,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Voucher Payment(s)',
        await safeTableCount(
          'accounting_voucher_payments',
          `SELECT COUNT(*)::int AS cnt FROM accounting_voucher_payments WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(payment_method,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Purchase Voucher(s)',
        await safeTableCount(
          'purchase_vouchers',
          `SELECT COUNT(*)::int AS cnt FROM purchase_vouchers WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(pay_mode,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'expense_category') {
      pushCount(
        'Expense(s)',
        await safeTableCount(
          'accounting_expenses',
          `SELECT COUNT(*)::int AS cnt FROM accounting_expenses WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(category, expense_type, ''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'challan_type') {
      pushCount(
        'Delivery Challan(s)',
        await safeTableCount(
          'delivery_challans',
          `SELECT COUNT(*)::int AS cnt FROM delivery_challans WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(challan_type,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'account_group') {
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(account_group,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'account_type') {
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(account_type,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'currency') {
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(currency,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order(s)',
        await safeTableCount(
          'production_orders',
          `SELECT COUNT(*)::int AS cnt FROM production_orders WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(currency,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'indian_state') {
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(billing_state,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'price_type') {
      pushCount(
        'Account Master(s)',
        await safeTableCount(
          'shop_accounts',
          `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(price_type,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
      pushCount(
        'Order(s)',
        await safeTableCount(
          'production_orders',
          `SELECT COUNT(*)::int AS cnt FROM production_orders WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(price_type,''))) IN (UPPER($2), UPPER($3))`,
          [shopId, c, l]
        )
      );
    }
  } else if (moduleKey === 'files' && masterType === 'file_folder') {
    pushCount(
      'Uploaded File(s)',
      await safeTableCount(
        'shop_files',
        `SELECT COUNT(*)::int AS cnt FROM shop_files WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(module,''))) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      )
    );
  } else if (moduleKey === 'fms') {
    if (masterType === 'fms_category') {
      pushCount(
        'FMS Flow(s)',
        await safeTableCount(
          'fms_flows',
          `SELECT COUNT(*)::int AS cnt FROM fms_flows WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(category,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    } else if (masterType === 'fms_stage_type') {
      pushCount(
        'FMS Step(s)',
        await safeTableCount(
          'fms_steps',
          `SELECT COUNT(*)::int AS cnt FROM fms_steps s JOIN fms_flows f ON f.id = s.flow_id WHERE f.shop_id = $1 AND LOWER(TRIM(COALESCE(s.step_type,''))) IN (LOWER($2), LOWER($3))`,
          [shopId, c, l]
        )
      );
    }
  } else if (moduleKey === 'chats' && masterType === 'chat_ref_tag') {
    pushCount(
      'Chat Message(s)',
      await safeTableCount(
        'chat_messages',
        `SELECT COUNT(*)::int AS cnt FROM chat_messages WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(ref_tag,''))) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      )
    );
  } else if (moduleKey === 'family' && masterType === 'gatepass_purpose') {
    pushCount(
      'Gate Pass(es)',
      await safeTableCount(
        'family_gatepasses',
        `SELECT COUNT(*)::int AS cnt FROM family_gatepasses WHERE shop_id = $1 AND LOWER(TRIM(COALESCE(purpose,''))) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      )
    );
  }

  return buildUsageResult({ masterLabel: l, code: c, breakdown });
};

/**
 * Counts all references to a Manufacturing Process (production_processes row).
 */
export const checkProcessMasterUsageBreakdown = async ({ shopId, code, name = '' }) => {
  const c = String(code || '').trim().toUpperCase();
  if (!shopId || !c) {
    return buildUsageResult({ masterLabel: name || c, code: c, breakdown: [] });
  }
  const breakdown = [];
  const pushCount = (source, count) => {
    if (Number(count || 0) > 0) breakdown.push({ source, count: Number(count) });
  };

  pushCount(
    'Job Stage(s)',
    await safeTableCount(
      'production_job_stages',
      `SELECT COUNT(*)::int AS cnt FROM production_job_stages WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(process_code,''))) = UPPER($2)`,
      [shopId, c]
    )
  );
  pushCount(
    'Job Card(s)',
    await safeTableCount(
      'production_jobs',
      `SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(COALESCE(process_sequence, '[]'::jsonb)) = 'array' THEN COALESCE(process_sequence, '[]'::jsonb) ELSE '[]'::jsonb END) x WHERE UPPER(TRIM(x)) = UPPER($2))`,
      [shopId, c]
    )
  );
  pushCount(
    'SKU BOM(s)',
    await safeTableCount(
      'production_sku_boms',
      `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(COALESCE(default_process_ids, '[]'::jsonb)) = 'array' THEN COALESCE(default_process_ids, '[]'::jsonb) ELSE '[]'::jsonb END) x WHERE UPPER(TRIM(x)) = UPPER($2))`,
      [shopId, c]
    )
  );
  pushCount(
    'WIP Route(s)',
    await safeTableCount(
      'production_wip_routes',
      `SELECT COUNT(*)::int AS cnt FROM production_wip_routes WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(stage_code,''))) = UPPER($2)`,
      [shopId, c]
    )
  );
  pushCount(
    'Stage Voucher(s)',
    await safeTableCount(
      'production_stage_vouchers',
      `SELECT COUNT(*)::int AS cnt FROM production_stage_vouchers WHERE shop_id = $1 AND UPPER(TRIM(COALESCE(process_code,''))) = UPPER($2)`,
      [shopId, c]
    )
  );
  pushCount(
    'Workshop Job Stage(s)',
    await safeTableCount(
      'job_card_stages',
      `SELECT COUNT(*)::int AS cnt
       FROM job_card_stages s
       JOIN production_processes p ON p.id = s.process_id
       WHERE s.tenant_id = $1 AND UPPER(TRIM(COALESCE(p.code,''))) = UPPER($2)`,
      [shopId, c]
    )
  );

  return buildUsageResult({ masterLabel: name || c, code: c, breakdown });
};

/**
 * Counts all references to an Account Master / Client Code row across ERP & Storefront tables.
 */
export const checkAccountMasterUsageBreakdown = async ({ shopId, account = {} }) => {
  const accId = String(account.id || '').trim();
  const accCode = String(account.account_code || '').trim();
  const accName = String(account.account_name || '').trim();
  const clientId = account.client_id ? Number(account.client_id) : null;
  const clientCode = String(account.client_code || '').trim().toUpperCase();
  const displayKey = clientCode || accCode || accName || accId;

  if (!shopId || !accId) {
    return buildUsageResult({ masterLabel: accName, code: displayKey, breakdown: [] });
  }

  const breakdown = [];
  const pushCount = (source, count) => {
    if (Number(count || 0) > 0) breakdown.push({ source, count: Number(count) });
  };

  pushCount(
    'SKU BOM(s)',
    await safeTableCount(
      'production_sku_boms',
      `SELECT COUNT(*)::int AS cnt FROM production_sku_boms
       WHERE shop_id = $1 AND (
         ($2::int IS NOT NULL AND assigned_client_id = $2)
         OR ($3 <> '' AND UPPER(TRIM(COALESCE(assigned_client_code,''))) = UPPER($3))
       )`,
      [shopId, clientId, clientCode]
    )
  );
  pushCount(
    'Inventory Item(s)',
    await safeTableCount(
      'inventory_items',
      `SELECT COUNT(*)::int AS cnt FROM inventory_items
       WHERE shop_id = $1 AND (
         ($2::int IS NOT NULL AND assigned_client_id = $2)
         OR ($3 <> '' AND UPPER(TRIM(COALESCE(assigned_client_code,''))) = UPPER($3))
       )`,
      [shopId, clientId, clientCode]
    )
  );
  pushCount(
    'Design Request(s)',
    await safeTableCount(
      'design_requests',
      `SELECT COUNT(*)::int AS cnt FROM design_requests
       WHERE shop_id = $1 AND (
         ($2::int IS NOT NULL AND client_id = $2)
         OR ($3 <> '' AND UPPER(TRIM(COALESCE(client_code,''))) = UPPER($3))
       )`,
      [shopId, clientId, clientCode]
    )
  );
  pushCount(
    'Shared Catalogue(s)',
    await safeTableCount(
      'design_catalogue_shares',
      `SELECT COUNT(*)::int AS cnt FROM design_catalogue_shares
       WHERE shop_id = $1 AND (
         account_id = $2 OR client_account_id = $2
         OR ($3::int IS NOT NULL AND client_id = $3)
         OR ($4 <> '' AND UPPER(TRIM(COALESCE(client_code,''))) = UPPER($4))
       )`,
      [shopId, accId, clientId, clientCode]
    )
  );
  pushCount(
    'Order(s)',
    await safeTableCount(
      'production_orders',
      `SELECT COUNT(*)::int AS cnt FROM production_orders
       WHERE shop_id = $1 AND (
         ($2::int IS NOT NULL AND client_id = $2)
         OR ($3 <> '' AND UPPER(TRIM(COALESCE(client_code,''))) = UPPER($3))
         OR ($4 <> '' AND LOWER(TRIM(COALESCE(client_name,''))) = LOWER($4))
       )`,
      [shopId, clientId, clientCode, accName]
    )
  );
  pushCount(
    'Job Card(s)',
    await safeTableCount(
      'production_jobs',
      `SELECT COUNT(*)::int AS cnt FROM production_jobs
       WHERE shop_id = $1 AND (
         ($2::int IS NOT NULL AND client_id = $2)
         OR ($3 <> '' AND UPPER(TRIM(COALESCE(client_code,''))) = UPPER($3))
       )`,
      [shopId, clientId, clientCode]
    )
  );
  pushCount(
    'Stage Voucher(s)',
    await safeTableCount(
      'production_stage_vouchers',
      `SELECT COUNT(*)::int AS cnt FROM production_stage_vouchers
       WHERE shop_id = $1 AND (worker_account_id = $2 OR ($3 <> '' AND LOWER(TRIM(COALESCE(worker_name,''))) = LOWER($3)))`,
      [shopId, accId, accName]
    )
  );
  pushCount(
    'Approval Memo(s)',
    await safeTableCount(
      'approval_memos',
      `SELECT COUNT(*)::int AS cnt FROM approval_memos
       WHERE shop_id = $1 AND (
         account_id = $2
         OR ($3::int IS NOT NULL AND client_id = $3)
         OR ($4 <> '' AND UPPER(TRIM(COALESCE(client_code,''))) = UPPER($4))
         OR ($5 <> '' AND LOWER(TRIM(COALESCE(party_name,''))) IN (LOWER($5), LOWER($6)))
       )`,
      [shopId, accId, clientId, clientCode, accName, accCode]
    )
  );
  pushCount(
    'Purchase Voucher(s)',
    await safeTableCount(
      'purchase_vouchers',
      `SELECT COUNT(*)::int AS cnt FROM purchase_vouchers
       WHERE shop_id = $1 AND (
         supplier_account_id = $2
         OR ($3 <> '' AND LOWER(TRIM(COALESCE(supplier_name,''))) IN (LOWER($3), LOWER($4)))
       )`,
      [shopId, accId, accName, accCode]
    )
  );
  pushCount(
    'Costing Sheet(s)',
    await safeTableCount(
      'ready_jewellery_costings',
      `SELECT COUNT(*)::int AS cnt FROM ready_jewellery_costings
       WHERE shop_id = $1 AND (
         ($2::int IS NOT NULL AND client_id = $2)
         OR ($3 <> '' AND UPPER(TRIM(COALESCE(client_code,''))) = UPPER($3))
         OR ($4 <> '' AND LOWER(TRIM(COALESCE(supplier_name,''))) = LOWER($4))
       )`,
      [shopId, clientId, clientCode, accName]
    )
  );
  pushCount(
    'Stock Ledger(s)',
    await safeTableCount(
      'stock_transactions',
      `SELECT COUNT(*)::int AS cnt FROM stock_transactions
       WHERE shop_id = $1 AND (
         ($2 <> '' AND LOWER(TRIM(COALESCE(party_name,''))) IN (LOWER($2), LOWER($3), LOWER($4)))
       )`,
      [shopId, accName, accCode, clientCode]
    )
  );
  pushCount(
    'Storefront Order(s)',
    await safeTableCount(
      'storefront_orders',
      `SELECT COUNT(*)::int AS cnt FROM storefront_orders
       WHERE shop_id = $1 AND ($2::int IS NOT NULL AND customer_id = $2)`,
      [shopId, clientId]
    )
  );
  pushCount(
    'Custom Inquiry(ies)',
    await safeTableCount(
      'storefront_inquiries',
      `SELECT COUNT(*)::int AS cnt FROM storefront_inquiries
       WHERE shop_id = $1 AND ($2::int IS NOT NULL AND customer_id = $2)`,
      [shopId, clientId]
    )
  );

  return buildUsageResult({ masterLabel: accName, code: displayKey, breakdown });
};

const safeTableRows = async (tableName, sql, params = []) => {
  try {
    const reg = await query(`SELECT to_regclass($1) AS tbl`, [tableName]);
    if (!reg.rows?.[0]?.tbl) return [];
    const res = await query(sql, params);
    return res.rows || [];
  } catch {
    return [];
  }
};

/**
 * O(1)-query bulk usage map for all production_processes in a shop.
 */
export const buildBulkProcessUsageMap = async (shopId, processes = []) => {
  if (!shopId || !Array.isArray(processes) || processes.length === 0) return new Map();

  const [stages, jobs, boms, wipRoutes, vouchers, workshopStages] = await Promise.all([
    safeTableRows(
      'production_job_stages',
      `SELECT UPPER(TRIM(COALESCE(process_code,''))) AS code, COUNT(*)::int AS cnt FROM production_job_stages WHERE shop_id = $1 GROUP BY 1`,
      [shopId]
    ),
    safeTableRows(
      'production_jobs',
      `SELECT UPPER(TRIM(x)) AS code, COUNT(*)::int AS cnt FROM production_jobs, jsonb_array_elements_text(CASE WHEN jsonb_typeof(COALESCE(process_sequence, '[]'::jsonb)) = 'array' THEN COALESCE(process_sequence, '[]'::jsonb) ELSE '[]'::jsonb END) x WHERE shop_id = $1 GROUP BY 1`,
      [shopId]
    ),
    safeTableRows(
      'production_sku_boms',
      `SELECT UPPER(TRIM(x)) AS code, COUNT(*)::int AS cnt FROM production_sku_boms, jsonb_array_elements_text(CASE WHEN jsonb_typeof(COALESCE(default_process_ids, '[]'::jsonb)) = 'array' THEN COALESCE(default_process_ids, '[]'::jsonb) ELSE '[]'::jsonb END) x WHERE shop_id = $1 GROUP BY 1`,
      [shopId]
    ),
    safeTableRows(
      'production_wip_routes',
      `SELECT UPPER(TRIM(COALESCE(stage_code,''))) AS code, COUNT(*)::int AS cnt FROM production_wip_routes WHERE shop_id = $1 GROUP BY 1`,
      [shopId]
    ),
    safeTableRows(
      'production_stage_vouchers',
      `SELECT UPPER(TRIM(COALESCE(process_code,''))) AS code, COUNT(*)::int AS cnt FROM production_stage_vouchers WHERE shop_id = $1 GROUP BY 1`,
      [shopId]
    ),
    safeTableRows(
      'job_card_stages',
      `SELECT UPPER(TRIM(COALESCE(p.code,''))) AS code, COUNT(*)::int AS cnt
       FROM job_card_stages s
       JOIN production_processes p ON p.id = s.process_id
       WHERE s.tenant_id = $1 GROUP BY 1`,
      [shopId]
    ),
  ]);

  const mapBySource = [
    ['Job Stage(s)', stages],
    ['Job Card(s)', jobs],
    ['SKU BOM(s)', boms],
    ['WIP Route(s)', wipRoutes],
    ['Stage Voucher(s)', vouchers],
    ['Workshop Job Stage(s)', workshopStages],
  ];

  const out = new Map();
  for (const p of processes) {
    const code = String(p.code || '').trim().toUpperCase();
    const breakdown = [];
    for (const [label, rows] of mapBySource) {
      const hit = rows.find((r) => r.code === code);
      if (hit && Number(hit.cnt) > 0) breakdown.push({ source: label, count: Number(hit.cnt) });
    }
    out.set(p.id, buildUsageResult({ masterLabel: p.name || code, code, breakdown }));
  }
  return out;
};

/**
 * O(1)-query bulk usage map for all shop_accounts in a shop.
 */
export const buildBulkAccountUsageMap = async (shopId, accounts = []) => {
  if (!shopId || !Array.isArray(accounts) || accounts.length === 0) return new Map();

  const [boms, inv, designReqs, shares, orders, jobs, stageVouchers, approvals, purchases, costings, stockTxns, sfOrders, sfInq] =
    await Promise.all([
      safeTableRows(
        'production_sku_boms',
        `SELECT assigned_client_id, UPPER(TRIM(COALESCE(assigned_client_code,''))) AS client_code FROM production_sku_boms WHERE shop_id = $1 AND (assigned_client_id IS NOT NULL OR COALESCE(assigned_client_code,'') <> '')`,
        [shopId]
      ),
      safeTableRows(
        'inventory_items',
        `SELECT assigned_client_id, UPPER(TRIM(COALESCE(assigned_client_code,''))) AS client_code FROM inventory_items WHERE shop_id = $1 AND (assigned_client_id IS NOT NULL OR COALESCE(assigned_client_code,'') <> '')`,
        [shopId]
      ),
      safeTableRows(
        'design_requests',
        `SELECT client_id, UPPER(TRIM(COALESCE(client_code,''))) AS client_code FROM design_requests WHERE shop_id = $1 AND (client_id IS NOT NULL OR COALESCE(client_code,'') <> '')`,
        [shopId]
      ),
      safeTableRows(
        'design_catalogue_shares',
        `SELECT account_id, client_account_id, client_id, UPPER(TRIM(COALESCE(client_code,''))) AS client_code FROM design_catalogue_shares WHERE shop_id = $1 AND (account_id IS NOT NULL OR client_account_id IS NOT NULL OR client_id IS NOT NULL OR COALESCE(client_code,'') <> '')`,
        [shopId]
      ),
      safeTableRows(
        'production_orders',
        `SELECT client_id, UPPER(TRIM(COALESCE(client_code,''))) AS client_code, LOWER(TRIM(COALESCE(client_name,''))) AS party_name FROM production_orders WHERE shop_id = $1`,
        [shopId]
      ),
      safeTableRows(
        'production_jobs',
        `SELECT client_id, UPPER(TRIM(COALESCE(client_code,''))) AS client_code FROM production_jobs WHERE shop_id = $1 AND (client_id IS NOT NULL OR COALESCE(client_code,'') <> '')`,
        [shopId]
      ),
      safeTableRows(
        'production_stage_vouchers',
        `SELECT worker_account_id AS account_id, LOWER(TRIM(COALESCE(worker_name,''))) AS party_name FROM production_stage_vouchers WHERE shop_id = $1`,
        [shopId]
      ),
      safeTableRows(
        'approval_memos',
        `SELECT account_id, client_id, UPPER(TRIM(COALESCE(client_code,''))) AS client_code, LOWER(TRIM(COALESCE(party_name,''))) AS party_name FROM approval_memos WHERE shop_id = $1`,
        [shopId]
      ),
      safeTableRows(
        'purchase_vouchers',
        `SELECT supplier_account_id AS account_id, LOWER(TRIM(COALESCE(supplier_name,''))) AS party_name FROM purchase_vouchers WHERE shop_id = $1`,
        [shopId]
      ),
      safeTableRows(
        'ready_jewellery_costings',
        `SELECT client_id, UPPER(TRIM(COALESCE(client_code,''))) AS client_code, LOWER(TRIM(COALESCE(supplier_name,''))) AS party_name FROM ready_jewellery_costings WHERE shop_id = $1`,
        [shopId]
      ),
      safeTableRows(
        'stock_transactions',
        `SELECT LOWER(TRIM(COALESCE(party_name,''))) AS party_name FROM stock_transactions WHERE shop_id = $1 AND COALESCE(party_name,'') <> ''`,
        [shopId]
      ),
      safeTableRows(
        'storefront_orders',
        `SELECT customer_id AS client_id FROM storefront_orders WHERE shop_id = $1 AND customer_id IS NOT NULL`,
        [shopId]
      ),
      safeTableRows(
        'storefront_inquiries',
        `SELECT customer_id AS client_id FROM storefront_inquiries WHERE shop_id = $1 AND customer_id IS NOT NULL`,
        [shopId]
      ),
    ]);

  const countMatching = (rows, pred) => rows.reduce((s, r) => (pred(r) ? s + 1 : s), 0);
  const out = new Map();

  for (const acc of accounts) {
    const accId = String(acc.id || '').trim();
    const accCodeLower = String(acc.account_code || '').trim().toLowerCase();
    const accNameLower = String(acc.account_name || '').trim().toLowerCase();
    const clientId = acc.client_id ? Number(acc.client_id) : null;
    const clientCodeUpper = String(acc.client_code || '').trim().toUpperCase();
    const clientCodeLower = clientCodeUpper.toLowerCase();

    const matchesClient = (cid, ccode) =>
      (clientId && cid && Number(cid) === clientId) || (clientCodeUpper && ccode && ccode === clientCodeUpper);
    const matchesPartyName = (pn) =>
      Boolean(pn && ((accNameLower && pn === accNameLower) || (accCodeLower && pn === accCodeLower) || (clientCodeLower && pn === clientCodeLower)));

    const breakdown = [
      { source: 'SKU BOM(s)', count: countMatching(boms, (r) => matchesClient(r.assigned_client_id, r.client_code)) },
      { source: 'Inventory Item(s)', count: countMatching(inv, (r) => matchesClient(r.assigned_client_id, r.client_code)) },
      { source: 'Design Request(s)', count: countMatching(designReqs, (r) => matchesClient(r.client_id, r.client_code)) },
      {
        source: 'Shared Catalogue(s)',
        count: countMatching(
          shares,
          (r) => r.account_id === accId || r.client_account_id === accId || matchesClient(r.client_id, r.client_code)
        ),
      },
      {
        source: 'Order(s)',
        count: countMatching(orders, (r) => matchesClient(r.client_id, r.client_code) || (accNameLower && r.party_name === accNameLower)),
      },
      { source: 'Job Card(s)', count: countMatching(jobs, (r) => matchesClient(r.client_id, r.client_code)) },
      {
        source: 'Stage Voucher(s)',
        count: countMatching(stageVouchers, (r) => r.account_id === accId || (accNameLower && r.party_name === accNameLower)),
      },
      {
        source: 'Approval Memo(s)',
        count: countMatching(
          approvals,
          (r) => r.account_id === accId || matchesClient(r.client_id, r.client_code) || matchesPartyName(r.party_name)
        ),
      },
      {
        source: 'Purchase Voucher(s)',
        count: countMatching(purchases, (r) => r.account_id === accId || matchesPartyName(r.party_name)),
      },
      {
        source: 'Costing Sheet(s)',
        count: countMatching(
          costings,
          (r) => matchesClient(r.client_id, r.client_code) || (accNameLower && r.party_name === accNameLower)
        ),
      },
      { source: 'Stock Ledger(s)', count: countMatching(stockTxns, (r) => matchesPartyName(r.party_name)) },
      { source: 'Storefront Order(s)', count: countMatching(sfOrders, (r) => clientId && Number(r.client_id) === clientId) },
      { source: 'Custom Inquiry(ies)', count: countMatching(sfInq, (r) => clientId && Number(r.client_id) === clientId) },
    ];

    out.set(
      accId,
      buildUsageResult({
        masterLabel: acc.account_name,
        code: acc.client_code || acc.account_code || accId,
        breakdown,
      })
    );
  }
  return out;
};

