import crypto from 'crypto';
import { query } from '../../database/db.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { redactCostingAndValuation } from '../../config/modulePermissionsConfig.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let skuBomTablesEnsured = false;

export const ensureSkuBomTables = async () => {
  if (skuBomTablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS production_sku_boms (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      inventory_item_id VARCHAR(36),
      sku VARCHAR(80) NOT NULL,
      item_name VARCHAR(180),
      design_no VARCHAR(80),
      collection VARCHAR(120),
      metal VARCHAR(60) DEFAULT 'Gold',
      fineness VARCHAR(40) DEFAULT '22K (916)',
      color VARCHAR(40) DEFAULT 'Yellow',
      size VARCHAR(40),
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      comp_wt NUMERIC(12,3) DEFAULT 0,
      fine_wt NUMERIC(12,3) DEFAULT 0,
      wastage_pct NUMERIC(5,2) DEFAULT 0,
      labour_rate NUMERIC(12,2) DEFAULT 0,
      metal_rate_per_g NUMERIC(12,2) DEFAULT 0,
      selling_price NUMERIC(12,2) DEFAULT 0,
      category VARCHAR(80),
      default_process_ids JSONB DEFAULT '[]'::jsonb,
      stone_bom JSONB DEFAULT '[]'::jsonb,
      component_bom JSONB DEFAULT '[]'::jsonb,
      images JSONB DEFAULT '[]'::jsonb,
      cost_breakdown_snapshot JSONB,
      is_active BOOLEAN DEFAULT TRUE,
      is_public BOOLEAN DEFAULT TRUE,
      assigned_client_id INTEGER,
      assigned_client_code VARCHAR(40),
      assigned_client_name VARCHAR(180),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, sku)
    )
  `);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS fine_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS wastage_pct NUMERIC(5,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS labour_rate NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS metal_rate_per_g NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS selling_price NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS category VARCHAR(80)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS cost_breakdown_snapshot JSONB`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS assigned_client_id INTEGER`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS assigned_client_code VARCHAR(40)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS assigned_client_name VARCHAR(180)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS cad_files JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS source_design_request_id VARCHAR(36)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS sku_bom_id VARCHAR(36)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS cost_breakdown_snapshot JSONB`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS assigned_client_id INTEGER`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS assigned_client_code VARCHAR(40)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS assigned_client_name VARCHAR(180)`);
  try {
    await query(
      `UPDATE production_sku_boms b
       SET assigned_client_code = sc.client_code
       FROM shop_accounts sc
       WHERE b.assigned_client_id = sc.client_id AND b.shop_id = sc.shop_id
         AND sc.client_code IS NOT NULL AND COALESCE(b.assigned_client_code, '') = ''`
    );
    await query(
      `UPDATE inventory_items i
       SET assigned_client_code = sc.client_code
       FROM shop_accounts sc
       WHERE i.assigned_client_id = sc.client_id AND i.shop_id = sc.shop_id
         AND sc.client_code IS NOT NULL AND COALESCE(i.assigned_client_code, '') = ''`
    );
  } catch {
    // shop_accounts client columns may not exist yet during earliest init
  }
  await ensureAuditColumnsForTables(['production_sku_boms', 'inventory_items']);
  skuBomTablesEnsured = true;
};

const dedupeImages = (...sources) => {
  const seen = new Set();
  const out = [];
  for (const src of sources) {
    if (Array.isArray(src)) {
      for (const item of src) {
        const s = String(item || '').trim();
        if (s && !seen.has(s)) {
          seen.add(s);
          out.push(s);
        }
      }
    } else if (typeof src === 'string') {
      const s = src.trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out;
};

export const computeBomCostSnapshot = ({
  net_wt = 0,
  metal_rate_per_g = 0,
  stone_bom = [],
  component_bom = [],
  labour_rate = 0,
}) => {
  const metal_cost = Math.round(Number(net_wt || 0) * Number(metal_rate_per_g || 0));
  const stone_cost = Math.round(
    (Array.isArray(stone_bom) ? stone_bom : []).reduce(
      (s, st) => s + Number(st.total_ct || 0) * Number(st.setting_rate || 0),
      0
    )
  );
  const component_cost = Math.round(
    (Array.isArray(component_bom) ? component_bom : []).reduce(
      (s, cp) => s + Number(cp.qty || cp.pcs || 0) * Number(cp.rate || 0),
      0
    )
  );
  const labour_cost = Math.round(Number(labour_rate || 0));
  return {
    metal_cost,
    stone_cost,
    component_cost,
    labour_cost,
    total_cost: metal_cost + stone_cost + component_cost + labour_cost,
    updated_at: new Date().toISOString(),
  };
};

/**
 * Safely & idempotently backfill existing Jewellery inventory items into production_sku_boms
 * scoped strictly by shop_id, preserving existing curated BOMs without overwriting.
 */
export const backfillShopJewellerySkus = async (shopId) => {
  if (!shopId) return { created_count: 0, linked_count: 0, total_jewellery: 0 };
  await ensureSkuBomTables();

  const invRes = await query(
    `SELECT * FROM inventory_items
     WHERE shop_id = $1 AND LOWER(COALESCE(category, '')) IN ('jewellery', 'jewelry')
     ORDER BY created_at ASC`,
    [shopId]
  );

  let createdCount = 0;
  let linkedCount = 0;

  for (const item of invRes.rows || []) {
    const cleanSku = String(item.sku || '').toUpperCase().trim();
    if (!cleanSku) continue;

    const existingBomRes = await query(
      `SELECT id, images, selling_price, cost_breakdown_snapshot, inventory_item_id
       FROM production_sku_boms
       WHERE shop_id = $1 AND UPPER(TRIM(sku)) = $2
       LIMIT 1`,
      [shopId, cleanSku]
    );

    const itemImages = dedupeImages(item.image_url, item.images);
    const defaultSnapshot =
      item.cost_breakdown_snapshot ||
      {
        metal_cost: 0,
        stone_cost: 0,
        component_cost: 0,
        labour_cost: Math.round(Number(item.making_charges || 0)),
        total_cost: Math.round(Number(item.cost_price || 0)),
        updated_at: new Date().toISOString(),
      };

    let bomRow = existingBomRes.rows[0] || null;

    if (!bomRow) {
      const bomId = crypto.randomUUID();
      const inserted = await query(
        `INSERT INTO production_sku_boms (
           id, shop_id, inventory_item_id, sku, item_name, category,
           metal, fineness, gross_wt, net_wt, labour_rate, selling_price,
           images, cost_breakdown_snapshot, is_active, is_public,
           assigned_client_id, assigned_client_code, assigned_client_name, updated_at
         ) VALUES ($1,$2,$3,$4,$5,'Jewellery',$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,TRUE,$14,$15,$16,$17,NOW())
         ON CONFLICT (shop_id, sku) DO NOTHING
         RETURNING *`,
        [
          bomId,
          shopId,
          item.id,
          cleanSku,
          item.name || cleanSku,
          item.metal_type || 'Gold',
          item.purity || '22K (916)',
          Number(item.gross_weight || 0),
          Number(item.net_weight || 0),
          Number(item.making_charges || 0),
          Number(item.selling_price || 0),
          JSON.stringify(itemImages),
          JSON.stringify(defaultSnapshot),
          item.is_public !== false,
          item.assigned_client_id ? Number(item.assigned_client_id) : null,
          item.assigned_client_code || null,
          item.assigned_client_name || null,
        ]
      );
      if (inserted.rows[0]) {
        bomRow = inserted.rows[0];
        createdCount += 1;
      } else {
        const refetch = await query(
          `SELECT * FROM production_sku_boms WHERE shop_id = $1 AND UPPER(TRIM(sku)) = $2 LIMIT 1`,
          [shopId, cleanSku]
        );
        bomRow = refetch.rows[0] || null;
      }
    }

    if (bomRow) {
      // Preserve existing curated BOM fields; only fill missing links, selling_price, or images
      if (!bomRow.inventory_item_id || Number(bomRow.selling_price || 0) === 0 || (!Array.isArray(bomRow.images) || bomRow.images.length === 0)) {
        const mergedBomImages = Array.isArray(bomRow.images) && bomRow.images.length > 0 ? bomRow.images : itemImages;
        await query(
          `UPDATE production_sku_boms
           SET inventory_item_id = COALESCE(inventory_item_id, $1),
               selling_price = CASE WHEN COALESCE(selling_price, 0) = 0 THEN $2 ELSE selling_price END,
               images = $3::jsonb
           WHERE id = $4 AND shop_id = $5`,
          [item.id, Number(item.selling_price || 0), JSON.stringify(mergedBomImages), bomRow.id, shopId]
        );
      }

      if (!item.sku_bom_id || !item.cost_breakdown_snapshot) {
        const primaryImg = (Array.isArray(bomRow.images) && bomRow.images[0]) || itemImages[0] || null;
        await query(
          `UPDATE inventory_items
           SET sku_bom_id = COALESCE(sku_bom_id, $1),
               cost_breakdown_snapshot = COALESCE(cost_breakdown_snapshot, $2::jsonb),
               image_url = COALESCE(NULLIF(image_url, ''), $3)
           WHERE id = $4 AND shop_id = $5`,
          [
            bomRow.id,
            JSON.stringify(bomRow.cost_breakdown_snapshot || defaultSnapshot),
            primaryImg,
            item.id,
            shopId,
          ]
        );
        linkedCount += 1;
      }
    }
  }

  return {
    created_count: createdCount,
    linked_count: linkedCount,
    total_jewellery: (invRes.rows || []).length,
  };
};

export const backfillAllShopsJewellerySkus = async () => {
  await ensureSkuBomTables();
  const shopsRes = await query(
    `SELECT DISTINCT shop_id FROM inventory_items WHERE LOWER(COALESCE(category, '')) IN ('jewellery', 'jewelry')`
  );
  let totalCreated = 0;
  let totalLinked = 0;
  for (const row of shopsRes.rows || []) {
    const r = await backfillShopJewellerySkus(row.shop_id);
    totalCreated += r.created_count;
    totalLinked += r.linked_count;
  }
  return { total_created: totalCreated, total_linked: totalLinked };
};

export const upsertSharedSkuBomRecord = async ({ shopId, body = {}, user = null }) => {
  await ensureSkuBomTables();
  const actor = getAuditActor(user);
  const {
    sku,
    item_name = '',
    design_no = '',
    collection = '',
    category = 'Jewellery',
    metal = 'Gold',
    fineness = '22K (916)',
    color = 'Yellow',
    size = '',
    gross_wt = 0,
    net_wt = 0,
    comp_wt = 0,
    fine_wt = 0,
    wastage_pct = 0,
    labour_rate = 0,
    metal_rate_per_g = 0,
    default_process_ids = [],
    stone_bom = [],
    component_bom = [],
    images = [],
    cad_files = [],
    source_design_request_id = null,
    cost_breakdown_snapshot = null,
    is_active = true,
    is_public = true,
    assigned_client_id = null,
    assigned_client_code = null,
    assigned_client_name = null,
    also_create_inventory = false,
    selling_price = 0,
    current_stock = 1,
  } = body;

  const cleanSku = String(sku || '').toUpperCase().trim();
  if (!cleanSku) {
    throw new Error('SKU is required.');
  }

  const snapshot =
    cost_breakdown_snapshot ||
    computeBomCostSnapshot({ net_wt, metal_rate_per_g, stone_bom, component_bom, labour_rate });

  const cleanImages = dedupeImages(images);
  const cleanCadFiles = Array.isArray(cad_files) ? cad_files.filter(Boolean) : [];
  const cleanSourceDesignReqId = source_design_request_id ? String(source_design_request_id).trim() : null;
  const resolvedPublic = is_public === undefined ? true : Boolean(is_public);
  let resolvedClientId = assigned_client_id ? Number(assigned_client_id) : null;
  let resolvedClientCode = assigned_client_code ? String(assigned_client_code).toUpperCase().trim() : null;
  let resolvedClientName = assigned_client_name ? String(assigned_client_name).trim() : null;

  if (resolvedClientId || resolvedClientCode) {
    try {
      const custRes = await query(
        `SELECT client_id AS id, client_code, account_name AS full_name
         FROM shop_accounts
         WHERE shop_id = $1 AND (client_id = $2 OR ($3 <> '' AND UPPER(COALESCE(client_code, '')) = UPPER($3)))
         LIMIT 1`,
        [shopId, resolvedClientId || 0, resolvedClientCode || '']
      );
      if (custRes.rowCount > 0) {
        resolvedClientId = custRes.rows[0].id;
        resolvedClientCode = custRes.rows[0].client_code || resolvedClientCode;
        resolvedClientName = custRes.rows[0].full_name || resolvedClientName;
      }
    } catch {
      // ignore if shop_accounts absent
    }
  } else {
    resolvedClientId = null;
    resolvedClientCode = null;
    resolvedClientName = null;
  }

  const saved = await query(
    `INSERT INTO production_sku_boms (
       id, shop_id, sku, item_name, design_no, collection, category, metal, fineness, color, size,
       gross_wt, net_wt, comp_wt, fine_wt, wastage_pct, labour_rate, metal_rate_per_g, selling_price,
       default_process_ids, stone_bom, component_bom, images, cad_files, source_design_request_id,
       cost_breakdown_snapshot, is_active,
       is_public, assigned_client_id, assigned_client_code, assigned_client_name,
       created_by_id, created_by_name, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21::jsonb,$22::jsonb,$23::jsonb,$24::jsonb,$25,$26::jsonb,$27,$28,$29,$30,$31,$32,$33,NOW())
     ON CONFLICT (shop_id, sku)
     DO UPDATE SET item_name = EXCLUDED.item_name, design_no = EXCLUDED.design_no, collection = EXCLUDED.collection,
                   category = EXCLUDED.category, metal = EXCLUDED.metal, fineness = EXCLUDED.fineness, color = EXCLUDED.color, size = EXCLUDED.size,
                   gross_wt = EXCLUDED.gross_wt, net_wt = EXCLUDED.net_wt, comp_wt = EXCLUDED.comp_wt,
                   fine_wt = EXCLUDED.fine_wt, wastage_pct = EXCLUDED.wastage_pct, labour_rate = EXCLUDED.labour_rate,
                   metal_rate_per_g = EXCLUDED.metal_rate_per_g,
                   selling_price = CASE WHEN EXCLUDED.selling_price > 0 THEN EXCLUDED.selling_price ELSE production_sku_boms.selling_price END,
                   default_process_ids = EXCLUDED.default_process_ids,
                   stone_bom = EXCLUDED.stone_bom, component_bom = EXCLUDED.component_bom,
                   images = EXCLUDED.images,
                   cad_files = CASE WHEN jsonb_array_length(COALESCE(EXCLUDED.cad_files, '[]'::jsonb)) > 0 THEN EXCLUDED.cad_files ELSE production_sku_boms.cad_files END,
                   source_design_request_id = COALESCE(EXCLUDED.source_design_request_id, production_sku_boms.source_design_request_id),
                   cost_breakdown_snapshot = EXCLUDED.cost_breakdown_snapshot,
                   is_active = EXCLUDED.is_active,
                   is_public = EXCLUDED.is_public,
                   assigned_client_id = EXCLUDED.assigned_client_id,
                   assigned_client_code = EXCLUDED.assigned_client_code,
                   assigned_client_name = EXCLUDED.assigned_client_name,
                   updated_by_id = EXCLUDED.created_by_id,
                   updated_by_name = EXCLUDED.created_by_name,
                   updated_at = NOW()
     RETURNING *`,
    [
      crypto.randomUUID(),
      shopId,
      cleanSku,
      item_name,
      design_no,
      collection,
      category,
      metal,
      fineness,
      color,
      size,
      Number(gross_wt || 0),
      Number(net_wt || 0),
      Number(comp_wt || 0),
      Number(fine_wt || 0),
      Number(wastage_pct || 0),
      Number(labour_rate || 0),
      Number(metal_rate_per_g || 0),
      Number(selling_price || 0),
      JSON.stringify(default_process_ids),
      JSON.stringify(stone_bom),
      JSON.stringify(component_bom),
      JSON.stringify(cleanImages),
      JSON.stringify(cleanCadFiles),
      cleanSourceDesignReqId,
      JSON.stringify(snapshot),
      Boolean(is_active),
      resolvedPublic,
      resolvedClientId,
      resolvedClientCode,
      resolvedClientName,
      actor.id,
      actor.name,
    ]
  );

  const bom = saved.rows[0];
  const primaryImage = cleanImages[0] || null;

  const existingInv = await query(
    `UPDATE inventory_items
     SET sku_bom_id = $1,
         cost_breakdown_snapshot = $2::jsonb,
         image_url = COALESCE(NULLIF(image_url, ''), $3),
         images = CASE WHEN COALESCE(jsonb_array_length(images), 0) = 0 AND jsonb_array_length($4::jsonb) > 0 THEN $4::jsonb ELSE images END,
         is_public = $5,
         assigned_client_id = $6,
         assigned_client_code = $7,
         assigned_client_name = $8,
         updated_by_id = $11,
         updated_by_name = $12,
         updated_at = NOW()
     WHERE shop_id = $9 AND UPPER(TRIM(sku)) = UPPER(TRIM($10))
     RETURNING id`,
    [
      bom.id,
      JSON.stringify(snapshot),
      primaryImage,
      JSON.stringify(cleanImages),
      resolvedPublic,
      resolvedClientId,
      resolvedClientCode,
      resolvedClientName,
      shopId,
      cleanSku,
      actor.id,
      actor.name,
    ]
  );

  let linkedInventoryId = existingInv.rows[0]?.id || null;

  if (!linkedInventoryId && also_create_inventory) {
    await query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);
    const newInvId = `item-${Date.now()}`;
    const stockNum = Number(current_stock || 0);
    const invStatus = stockNum <= 0 ? 'OUT_OF_STOCK' : stockNum <= 1 ? 'LOW_STOCK' : 'IN_STOCK';
    await query(
      `INSERT INTO inventory_items (
        id, shop_id, sku, name, category, image_url, images, cost_price, selling_price,
        current_stock, minimum_stock, unit, status, metal_type, purity,
        gross_weight, net_weight, sku_bom_id, cost_breakdown_snapshot,
        is_public, assigned_client_id, assigned_client_code, assigned_client_name,
        created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,'Jewellery',$5,$6::jsonb,$7,$8,$9,1,'pcs',$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,$20,$21,$22)`,
      [
        newInvId,
        shopId,
        cleanSku,
        item_name || cleanSku,
        primaryImage,
        JSON.stringify(cleanImages),
        Number(snapshot.total_cost || 0),
        Number(selling_price || snapshot.total_cost || 0),
        stockNum,
        invStatus,
        metal || 'Gold',
        fineness || '22K (916)',
        Number(gross_wt || 0),
        Number(net_wt || 0),
        bom.id,
        JSON.stringify(snapshot),
        resolvedPublic,
        resolvedClientId,
        resolvedClientCode,
        resolvedClientName,
        actor.id,
        actor.name,
      ]
    );
    linkedInventoryId = newInvId;
  }

  if (linkedInventoryId) {
    await query(
      `UPDATE production_sku_boms SET inventory_item_id = $1 WHERE id = $2 AND shop_id = $3`,
      [linkedInventoryId, bom.id, shopId]
    );
    bom.inventory_item_id = linkedInventoryId;
  }

  if (cleanSourceDesignReqId) {
    try {
      const drUpd = await query(
        `UPDATE design_requests
         SET resulting_sku_id = $1,
             resulting_sku = $2,
             updated_by_id = $3,
             updated_by_name = $4,
             updated_at = NOW()
         WHERE id = $5 AND shop_id = $6
         RETURNING id, current_stage, rework_count`,
        [bom.id, bom.sku, actor.id, actor.name, cleanSourceDesignReqId, shopId]
      );
      if (drUpd.rowCount > 0) {
        await query(
          `INSERT INTO design_request_history (
             id, shop_id, request_id, action_type, from_stage, to_stage, rework_cycle, remarks,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,'SKU_BOM_CREATED',$4,$4,$5,$6,$7,$8,$7,$8)`,
          [
            crypto.randomUUID(),
            shopId,
            cleanSourceDesignReqId,
            drUpd.rows[0].current_stage,
            Number(drUpd.rows[0].rework_count || 0),
            `Created shared SKU & BOM: ${bom.sku}`,
            actor.id,
            actor.name,
          ]
        );
      }
    } catch {
      // ignore if design_requests not yet initialized
    }
  }

  return bom;
};

export const queryEnrichedShopSkuBoms = async (shopId, { includeClientNames = true } = {}) => {
  await ensureSkuBomTables();
  await backfillShopJewellerySkus(shopId);

  const resRows = await query(
    `SELECT b.*,
            sc.client_code AS joined_client_code,
            sc.account_name AS joined_client_name,
            inv.id AS linked_item_id,
            inv.current_stock AS inv_current_stock,
            inv.status AS inv_stock_status,
            inv.selling_price AS inv_selling_price,
            inv.image_url AS inv_image_url,
            inv.images AS inv_images,
            inv.vault_location AS inv_vault_location,
            inv.huid_hallmark AS inv_huid_hallmark
     FROM production_sku_boms b
     LEFT JOIN shop_accounts sc
       ON sc.client_id = b.assigned_client_id AND sc.shop_id = b.shop_id
     LEFT JOIN LATERAL (
       SELECT id, current_stock, status, selling_price, image_url, images, vault_location, huid_hallmark
       FROM inventory_items i
       WHERE i.shop_id = b.shop_id
         AND (i.id = b.inventory_item_id OR UPPER(TRIM(i.sku)) = UPPER(TRIM(b.sku)))
       ORDER BY i.created_at DESC
       LIMIT 1
     ) inv ON TRUE
     WHERE b.shop_id = $1
     ORDER BY b.updated_at DESC`,
    [shopId]
  );

  return (resRows.rows || []).map((row) => {
    const mergedImages = dedupeImages(row.images, row.inv_image_url, row.inv_images);
    const hasLinkedInv = Boolean(row.linked_item_id);
    const resolvedCode = row.joined_client_code || row.assigned_client_code || null;
    const rawName = row.joined_client_name || row.assigned_client_name || null;
    return maskClientNameForRole(
      {
        ...row,
        assigned_client_code: resolvedCode,
        assigned_client_name: rawName,
        images: mergedImages,
        selling_price: Number(row.inv_selling_price || row.selling_price || 0),
        current_stock: hasLinkedInv ? Number(row.inv_current_stock || 0) : 0,
        stock_status: hasLinkedInv ? row.inv_stock_status || 'IN_STOCK' : 'MADE_TO_ORDER',
        vault_location: row.inv_vault_location || null,
        huid_hallmark: row.inv_huid_hallmark || null,
      },
      includeClientNames
    );
  });
};

export const listShopSkuBoms = async (req, res, next) => {
  try {
    const canSeeNames = isClientPiiAuthorized(req.user);
    const rawBoms = await queryEnrichedShopSkuBoms(req.shopId, { includeClientNames: canSeeNames });
    const boms = rawBoms.map((b) => redactCostingAndValuation(b, req.user));
    res.json({ success: true, boms, can_view_names: canSeeNames });
  } catch (err) {
    next(err);
  }
};

export const listShopClientCodes = async (req, res, next) => {
  try {
    await ensureSkuBomTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const rowsRes = await query(
      `SELECT id AS account_id, client_id AS id, client_code, COALESCE(client_source, 'OFFLINE') AS client_source, account_name AS full_name
       FROM shop_accounts
       WHERE shop_id = $1
         AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         AND client_code IS NOT NULL AND TRIM(client_code) <> ''
       ORDER BY client_code ASC`,
      [req.shopId]
    );
    const clients = (rowsRes.rows || []).map((r) => ({
      id: r.id,
      account_id: r.account_id,
      client_code: r.client_code,
      client_source: r.client_source || 'OFFLINE',
      ...(canSeeNames ? { full_name: r.full_name, label: r.full_name } : {}),
    }));
    res.json({ success: true, clients, can_view_names: canSeeNames });
  } catch (err) {
    next(err);
  }
};

export const backfillShopSkuBoms = async (req, res, next) => {
  try {
    const canSeeNames = isClientPiiAuthorized(req.user);
    const summary = await backfillShopJewellerySkus(req.shopId);
    const boms = await queryEnrichedShopSkuBoms(req.shopId, { includeClientNames: canSeeNames });
    res.json({
      success: true,
      summary,
      boms,
      can_view_names: canSeeNames,
      message: `Synced ${summary.created_count} new SKU(s) and linked ${summary.linked_count} item(s).`,
    });
  } catch (err) {
    next(err);
  }
};

export const saveShopSkuBom = async (req, res, next) => {
  try {
    const canSeeNames = isClientPiiAuthorized(req.user);
    const bom = await upsertSharedSkuBomRecord({ shopId: req.shopId, body: req.body || {}, user: req.user });
    res.json({ success: true, bom: maskClientNameForRole(bom, canSeeNames) });
  } catch (err) {
    if (err.message === 'SKU is required.') {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
};
