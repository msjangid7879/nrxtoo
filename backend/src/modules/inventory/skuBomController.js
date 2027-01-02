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
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS margin_percent NUMERIC(8,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS margin_amount NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS catalogue_price NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS price_override BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS category VARCHAR(80)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS cost_breakdown_snapshot JSONB`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS assigned_client_id INTEGER`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS assigned_client_code VARCHAR(40)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS assigned_client_name VARCHAR(180)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS cad_files JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS mould_details JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS labour_bom JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS source_design_request_id VARCHAR(36)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS weight_verified BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS sku_bom_id VARCHAR(36)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS cost_breakdown_snapshot JSONB`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS assigned_client_id INTEGER`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS assigned_client_code VARCHAR(40)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS assigned_client_name VARCHAR(180)`);
  try {
    const needsBomBackfill = await query(
      `SELECT 1 FROM production_sku_boms
       WHERE assigned_client_id IS NOT NULL AND COALESCE(assigned_client_code, '') = ''
       LIMIT 1`
    );
    if (needsBomBackfill.rowCount > 0) {
      await query(
        `UPDATE production_sku_boms b
         SET assigned_client_code = sc.client_code
         FROM shop_accounts sc
         WHERE b.assigned_client_id = sc.client_id AND b.shop_id = sc.shop_id
           AND sc.client_code IS NOT NULL AND COALESCE(b.assigned_client_code, '') = ''`
      );
    }
    const needsInvBackfill = await query(
      `SELECT 1 FROM inventory_items
       WHERE assigned_client_id IS NOT NULL AND COALESCE(assigned_client_code, '') = ''
       LIMIT 1`
    );
    if (needsInvBackfill.rowCount > 0) {
      await query(
        `UPDATE inventory_items i
         SET assigned_client_code = sc.client_code
         FROM shop_accounts sc
         WHERE i.assigned_client_id = sc.client_id AND i.shop_id = sc.shop_id
           AND sc.client_code IS NOT NULL AND COALESCE(i.assigned_client_code, '') = ''`
      );
    }
  } catch {
    // shop_accounts client columns may not exist yet during earliest init
  }
  await ensureAuditColumnsForTables(['production_sku_boms', 'inventory_items']);
  skuBomTablesEnsured = true;
};

const safeNum = (val, fallback = 0) => {
  if (val === null || val === undefined || val === '') return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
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

export const MAX_SKU_IMAGES = 5;

export const normalizeMouldDetailsList = (raw) => {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : typeof raw === 'object' && raw.mould_no ? [raw] : [];
  return arr
    .filter((m) => m && typeof m === 'object')
    .map((m) => ({
      mould_no: String(m.mould_no || '').trim(),
      mould_type: String(m.mould_type || m.type || 'Rubber').trim(),
      pcs: Math.max(0, Number(m.pcs ?? m.cavity_qty ?? 1) || 0),
      wax_wt: Number(m.wax_wt || 0) || 0,
      metal: String(m.metal || '').trim(),
      notes: String(m.notes || '').trim(),
      attachment_url: String(m.attachment_url || '').trim(),
      attachment_name: String(m.attachment_name || '').trim(),
    }))
    .filter((m) => m.mould_no || m.wax_wt > 0 || m.notes || m.attachment_url);
};

export const normalizeLabourBomList = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l) => l && typeof l === 'object')
    .map((l) => ({
      labour_type: String(l.labour_type || '').trim(),
      basis: String(l.basis || 'FIXED').toUpperCase().trim(),
      rate: Number(l.rate || 0) || 0,
    }))
    .filter((l) => l.labour_type || l.rate > 0);
};

export const computeLabourLineAmt = (
  line,
  { pcs = 1, net_wt = 0, gross_wt = 0, fine_wt = 0, stone_ct = 0, metal_cost = 0 } = {}
) => {
  const rate = Number(line?.rate || 0) || 0;
  const basis = String(line?.basis || 'FIXED').toUpperCase();
  if (basis === 'NET_WT' || basis === 'MWT') return Math.round(rate * Number(net_wt || 0));
  if (basis === 'GROSS_WT' || basis === 'GWT') return Math.round(rate * Number(gross_wt || 0));
  if (basis === 'FINE_WT') return Math.round(rate * Number(fine_wt || 0));
  if (basis === 'PER_CT' || basis === 'CTS') return Math.round(rate * Number(stone_ct || 0));
  if (basis === 'PCS') return Math.round(rate * Math.max(1, Number(pcs || 1)));
  if (basis === 'PCT' || basis === 'PER') return Math.round((Number(metal_cost || 0) * rate) / 100);
  return Math.round(rate);
};

export const normalizeComponentRateIn = (rawRateIn, weight = 0, cp = null) => {
  const clean = String(rawRateIn || '').toUpperCase().trim();
  if (clean === 'WEIGHT_G' || clean === 'WT' || clean === 'G' || clean === 'GMS' || clean === 'GRAM' || clean === 'GRAMS') {
    return 'WEIGHT_G';
  }
  if (clean === 'PER_PC' || clean === 'PCS' || clean === 'PC' || clean === 'PIECE' || clean === 'QTY') {
    return 'PER_PC';
  }
  if (clean === 'FLAT' || clean === 'FIXED' || clean === 'LUMPSUM') {
    return 'FLAT';
  }
  if (Number(weight || 0) > 0 || Boolean(cp?.metal)) return 'WEIGHT_G';
  return 'PER_PC';
};

export const normalizeComponentBomList = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((cp) => cp && typeof cp === 'object')
    .map((cp) => {
      const weight = Number(cp.weight ?? cp.wt ?? 0) || 0;
      return {
        ...cp,
        comp_sku: String(cp.comp_sku || cp.component_name || cp.name || '').trim(),
        name: String(cp.name || cp.component_name || cp.comp_sku || '').trim(),
        metal: String(cp.metal || '').trim(),
        purity: String(cp.purity || '').trim(),
        pcs: Number(cp.pcs ?? cp.qty ?? 1) || 0,
        weight,
        loss_pct: Number(cp.loss_pct || 0) || 0,
        apply_loss_to_amt: Boolean(cp.apply_loss_to_amt ?? cp.loss_on_amt),
        rate_in: normalizeComponentRateIn(cp.rate_in ?? cp.basis, weight, cp),
        rate: Number(cp.rate || 0) || 0,
      };
    });
};

export const computeComponentLineBreakdown = (cp = {}) => {
  const pcs = Number(cp?.pcs ?? cp?.qty ?? 1) || 0;
  const unitWt = Number(cp?.weight ?? cp?.wt ?? 0) || 0;
  const wtG = unitWt * pcs;
  const lossPct = Math.max(0, Number(cp?.loss_pct || 0));
  const applyLoss = Boolean(cp?.apply_loss_to_amt ?? cp?.loss_on_amt);
  const rate = Number(cp?.rate || 0) || 0;
  const rateIn = normalizeComponentRateIn(cp?.rate_in ?? cp?.basis, unitWt, cp);

  let baseRaw = 0;
  if (rateIn === 'WEIGHT_G') {
    baseRaw = wtG * rate;
  } else if (rateIn === 'FLAT') {
    baseRaw = rate;
  } else {
    baseRaw = pcs * rate;
  }
  const baseAmount = Math.round(baseRaw);
  const finalAmount = Math.round(applyLoss && lossPct > 0 ? baseRaw * (1 + lossPct / 100) : baseRaw);
  return {
    baseAmount,
    wastageAmount: Math.max(0, finalAmount - baseAmount),
    finalAmount,
  };
};

export const computeComponentLineAmt = (cp = {}) =>
  computeComponentLineBreakdown(cp).finalAmount;

export const computeBomCostSnapshot = ({
  net_wt = 0,
  gross_wt = 0,
  fine_wt = 0,
  wastage_pct = 0,
  metal_rate_per_g = 0,
  stone_bom = [],
  component_bom = [],
  labour_bom = [],
  labour_rate = 0,
  margin_percent = 0,
  selling_price = null,
  catalogue_price = null,
  price_override = undefined,
} = {}) => {
  const netWtNum = Number(net_wt || 0);
  const metalRateNum = Number(metal_rate_per_g || 0);
  const wastagePct = Math.max(0, Number(wastage_pct || 0));
  const metal_base_amount = Math.round(netWtNum * metalRateNum);
  const metal_wastage_amount =
    wastagePct > 0 ? Math.round(netWtNum * (wastagePct / 100) * metalRateNum) : 0;
  const metal_cost = metal_base_amount + metal_wastage_amount;
  const stoneList = Array.isArray(stone_bom) ? stone_bom : [];
  const stone_ct = stoneList.reduce(
    (s, st) => s + (Number(st?.total_ct || 0) || Number(st?.pcs || 0) * Number(st?.wt_per_pcs || 0)),
    0
  );
  const stone_cost = Math.round(
    stoneList.reduce((s, st) => {
      const ct = Number(st?.total_ct || 0) || Number(st?.pcs || 0) * Number(st?.wt_per_pcs || 0);
      const pcs = Number(st?.pcs || 0);
      if (st?.rate_per_ct !== undefined && st?.rate_per_ct !== '' && st?.rate_per_ct !== null) {
        return s + ct * Number(st.rate_per_ct || 0) + pcs * Number(st?.setting_rate || 0);
      }
      return s + ct * Number(st?.setting_rate || 0);
    }, 0)
  );
  let component_base_amount = 0;
  let component_final_amount = 0;
  for (const cp of Array.isArray(component_bom) ? component_bom : []) {
    const bd = computeComponentLineBreakdown(cp);
    component_base_amount += bd.baseAmount;
    component_final_amount += bd.finalAmount;
  }
  component_base_amount = Math.round(component_base_amount);
  const component_cost = Math.round(component_final_amount);
  const component_wastage_amount = Math.max(0, component_cost - component_base_amount);
  const wastage_amount = metal_wastage_amount + component_wastage_amount;

  const normLabour = normalizeLabourBomList(labour_bom);
  const computedLabourFromLines =
    normLabour.length > 0
      ? normLabour.reduce(
          (s, l) => s + computeLabourLineAmt(l, { pcs: 1, net_wt, gross_wt, fine_wt, stone_ct, metal_cost }),
          0
        )
      : 0;
  const labour_cost = normLabour.length > 0 ? Math.round(computedLabourFromLines) : Math.round(Number(labour_rate || 0));
  const total_cost =
    metal_base_amount + stone_cost + component_base_amount + wastage_amount + labour_cost;

  const rawPriceCandidate =
    catalogue_price !== null && catalogue_price !== undefined && catalogue_price !== ''
      ? catalogue_price
      : selling_price;
  const marginPctInput = Math.round(((Number(margin_percent || 0)) + Number.EPSILON) * 100) / 100;
  const calculated_catalogue_price = Math.round(total_cost * (1 + marginPctInput / 100));
  const calculated_margin_amount =
    Math.round(((calculated_catalogue_price - total_cost) + Number.EPSILON) * 100) / 100;

  const explicitOverrideFlag =
    price_override === true ||
    (price_override === undefined &&
      rawPriceCandidate !== null &&
      rawPriceCandidate !== undefined &&
      rawPriceCandidate !== '' &&
      Number(rawPriceCandidate || 0) > 0 &&
      marginPctInput === 0 &&
      Number(rawPriceCandidate) !== calculated_catalogue_price);

  const finalCataloguePrice = explicitOverrideFlag
    ? Math.round(((Number(rawPriceCandidate || 0)) + Number.EPSILON) * 100) / 100
    : calculated_catalogue_price;
  const finalMarginAmount =
    Math.round(((finalCataloguePrice - total_cost) + Number.EPSILON) * 100) / 100;
  const finalMarginPercent = explicitOverrideFlag
    ? total_cost > 0
      ? Math.round((((finalCataloguePrice - total_cost) / total_cost) * 100 + Number.EPSILON) * 100) / 100
      : 0
    : marginPctInput;

  return {
    metal_base_amount,
    metal_wastage_amount,
    wastage_pct: wastagePct,
    component_base_amount,
    component_wastage_amount,
    wastage_amount,
    metal_cost,
    stone_cost,
    component_cost,
    labour_cost,
    total_cost,
    margin_percent: finalMarginPercent,
    margin_amount: finalMarginAmount,
    catalogue_price: finalCataloguePrice,
    calculated_catalogue_price,
    price_override: explicitOverrideFlag,
    metalBaseAmount: metal_base_amount,
    metalWastageAmount: metal_wastage_amount,
    componentBaseAmount: component_base_amount,
    componentWastageAmount: component_wastage_amount,
    wastageAmount: wastage_amount,
    metalAmount: metal_base_amount,
    stoneSettingAmount: stone_cost,
    componentAmount: component_base_amount,
    labourAmount: labour_cost,
    totalCost: total_cost,
    marginPercent: finalMarginPercent,
    marginAmount: finalMarginAmount,
    cataloguePrice: finalCataloguePrice,
    calculatedCataloguePrice: calculated_catalogue_price,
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

export const upsertSharedSkuBomRecord = async ({ shopId, id: targetId = null, body = {}, user = null }) => {
  await ensureSkuBomTables();
  const actor = getAuditActor(user);
  const {
    id: bodyId = null,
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
    mould_details = [],
    labour_bom = [],
    images = [],
    cad_files = [],
    source_design_request_id = null,
    npd_request_id = null,
    cost_breakdown_snapshot = null,
    is_active = true,
    is_public = true,
    assigned_client_id = null,
    assigned_client_code = null,
    assigned_client_name = null,
    also_create_inventory = false,
    selling_price = 0,
    catalogue_price = null,
    cataloguePrice = null,
    margin_percent = 0,
    marginPercent = null,
    price_override = undefined,
    current_stock = 1,
    weight_verified,
  } = body;

  const hasWeightVerified = weight_verified !== undefined && weight_verified !== null;
  const resolvedWeightVerified = hasWeightVerified ? Boolean(weight_verified) : false;

  const cleanSku = String(sku || '').toUpperCase().trim();
  if (!cleanSku) {
    throw new Error('SKU is required.');
  }

  const cleanComponentBom = normalizeComponentBomList(component_bom);
  const cleanMouldDetails = normalizeMouldDetailsList(mould_details);
  const cleanLabourBom = normalizeLabourBomList(labour_bom);
  const inputMarginPercent =
    marginPercent !== null && marginPercent !== undefined && marginPercent !== ''
      ? marginPercent
      : margin_percent;
  const inputCataloguePrice =
    cataloguePrice !== null && cataloguePrice !== undefined && cataloguePrice !== ''
      ? cataloguePrice
      : catalogue_price !== null && catalogue_price !== undefined && catalogue_price !== ''
      ? catalogue_price
      : selling_price;
  const computedSnapshot = computeBomCostSnapshot({
    net_wt,
    gross_wt,
    fine_wt,
    wastage_pct,
    metal_rate_per_g,
    stone_bom,
    component_bom: cleanComponentBom,
    labour_bom: cleanLabourBom,
    labour_rate,
    margin_percent: inputMarginPercent,
    selling_price: inputCataloguePrice,
    catalogue_price: inputCataloguePrice,
    price_override,
  });
  const snapshot =
    cost_breakdown_snapshot && typeof cost_breakdown_snapshot === 'object'
      ? {
          ...computedSnapshot,
          ...cost_breakdown_snapshot,
          metalAmount: cost_breakdown_snapshot.metalAmount ?? cost_breakdown_snapshot.metal_cost ?? computedSnapshot.metal_cost,
          stoneSettingAmount: cost_breakdown_snapshot.stoneSettingAmount ?? cost_breakdown_snapshot.stone_cost ?? computedSnapshot.stone_cost,
          componentAmount: cost_breakdown_snapshot.componentAmount ?? cost_breakdown_snapshot.component_cost ?? computedSnapshot.component_cost,
          labourAmount: cost_breakdown_snapshot.labourAmount ?? cost_breakdown_snapshot.labour_cost ?? computedSnapshot.labour_cost,
          totalCost: cost_breakdown_snapshot.totalCost ?? cost_breakdown_snapshot.total_cost ?? computedSnapshot.total_cost,
          margin_percent: cost_breakdown_snapshot.margin_percent ?? cost_breakdown_snapshot.marginPercent ?? computedSnapshot.margin_percent,
          marginPercent: cost_breakdown_snapshot.marginPercent ?? cost_breakdown_snapshot.margin_percent ?? computedSnapshot.margin_percent,
          margin_amount: cost_breakdown_snapshot.margin_amount ?? cost_breakdown_snapshot.marginAmount ?? computedSnapshot.margin_amount,
          marginAmount: cost_breakdown_snapshot.marginAmount ?? cost_breakdown_snapshot.margin_amount ?? computedSnapshot.margin_amount,
          catalogue_price: cost_breakdown_snapshot.catalogue_price ?? cost_breakdown_snapshot.cataloguePrice ?? computedSnapshot.catalogue_price,
          cataloguePrice: cost_breakdown_snapshot.cataloguePrice ?? cost_breakdown_snapshot.catalogue_price ?? computedSnapshot.catalogue_price,
          updated_at: new Date().toISOString(),
        }
      : computedSnapshot;
  const resolvedCataloguePrice = safeNum(snapshot.catalogue_price ?? inputCataloguePrice, 0);
  const resolvedMarginPercent = safeNum(snapshot.margin_percent, 0);
  const resolvedMarginAmount = safeNum(snapshot.margin_amount, 0);
  const resolvedPriceOverride = Boolean(snapshot.price_override ?? price_override);
  const effectiveLabourRate =
    cleanLabourBom.length > 0 ? safeNum(snapshot.labour_cost, safeNum(labour_rate)) : safeNum(labour_rate);

  const hasExplicitImages = Array.isArray(images);
  const cleanImages = dedupeImages(images).slice(0, MAX_SKU_IMAGES);
  const cleanCadFiles = Array.isArray(cad_files) ? cad_files.filter(Boolean) : [];
  const cleanSourceDesignReqId = source_design_request_id ? String(source_design_request_id).trim() : null;
  let cleanNpdRequestId = npd_request_id ? String(npd_request_id).trim() : null;
  if (!cleanNpdRequestId && cleanSourceDesignReqId) {
    try {
      const drNpdRes = await query(
        `SELECT npd_request_id FROM design_requests WHERE id = $1 AND shop_id = $2 LIMIT 1`,
        [cleanSourceDesignReqId, shopId]
      );
      if (drNpdRes.rows[0]?.npd_request_id) {
        cleanNpdRequestId = String(drNpdRes.rows[0].npd_request_id).trim();
      }
    } catch {
      // design_requests may not exist during earliest setup
    }
  }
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

  const resolvedEditId = targetId || (bodyId && !body?.request_no ? String(bodyId).trim() : null);
  let saved;
  if (resolvedEditId) {
    const existingById = await query(
      `SELECT id FROM production_sku_boms WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [resolvedEditId, shopId]
    );
    if (existingById.rowCount > 0) {
      const skuCollision = await query(
        `SELECT id FROM production_sku_boms WHERE shop_id = $1 AND UPPER(TRIM(sku)) = UPPER(TRIM($2)) AND id <> $3 LIMIT 1`,
        [shopId, cleanSku, resolvedEditId]
      );
      if (skuCollision.rowCount > 0) {
        const dupErr = new Error(`SKU '${cleanSku}' already exists on another BOM in this shop.`);
        dupErr.statusCode = 409;
        throw dupErr;
      }
      saved = await query(
        `UPDATE production_sku_boms
         SET sku = $3,
             item_name = $4,
             design_no = $5,
             collection = $6,
             category = $7,
             metal = $8,
             fineness = $9,
             color = $10,
             size = $11,
             gross_wt = $12,
             net_wt = $13,
             comp_wt = $14,
             fine_wt = $15,
             wastage_pct = $16,
             labour_rate = $17,
             metal_rate_per_g = $18,
             selling_price = CASE WHEN $19 > 0 THEN $19 ELSE production_sku_boms.selling_price END,
             margin_percent = $38,
             margin_amount = $39,
             catalogue_price = CASE WHEN $40 > 0 THEN $40 ELSE production_sku_boms.catalogue_price END,
             price_override = $41,
             default_process_ids = $20::jsonb,
             stone_bom = $21::jsonb,
             component_bom = $22::jsonb,
             mould_details = $23::jsonb,
             labour_bom = $24::jsonb,
             images = $25::jsonb,
             cad_files = CASE WHEN jsonb_array_length(COALESCE($26::jsonb, '[]'::jsonb)) > 0 THEN $26::jsonb ELSE production_sku_boms.cad_files END,
             source_design_request_id = COALESCE($27, production_sku_boms.source_design_request_id),
             npd_request_id = COALESCE($42, production_sku_boms.npd_request_id),
             tenant_id = COALESCE(production_sku_boms.tenant_id, $2),
             cost_breakdown_snapshot = $28::jsonb,
             is_active = $29,
             is_public = $30,
             assigned_client_id = $31,
             assigned_client_code = $32,
             assigned_client_name = $33,
             weight_verified = CASE WHEN $34::boolean THEN $35::boolean ELSE COALESCE(production_sku_boms.weight_verified, FALSE) END,
             updated_by_id = $36,
             updated_by_name = $37,
             updated_at = NOW()
         WHERE id = $1 AND shop_id = $2
         RETURNING *`,
        [
          resolvedEditId,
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
          safeNum(gross_wt),
          safeNum(net_wt),
          safeNum(comp_wt),
          safeNum(fine_wt),
          safeNum(wastage_pct),
          effectiveLabourRate,
          safeNum(metal_rate_per_g),
          resolvedCataloguePrice,
          JSON.stringify(default_process_ids),
          JSON.stringify(stone_bom),
          JSON.stringify(cleanComponentBom),
          JSON.stringify(cleanMouldDetails),
          JSON.stringify(cleanLabourBom),
          JSON.stringify(cleanImages),
          JSON.stringify(cleanCadFiles),
          cleanSourceDesignReqId,
          JSON.stringify(snapshot),
          Boolean(is_active),
          resolvedPublic,
          resolvedClientId,
          resolvedClientCode,
          resolvedClientName,
          hasWeightVerified,
          resolvedWeightVerified,
          actor.id,
          actor.name,
          resolvedMarginPercent,
          resolvedMarginAmount,
          resolvedCataloguePrice,
          resolvedPriceOverride,
          cleanNpdRequestId,
        ]
      );
    }
  }

  if (!saved) {
    saved = await query(
      `INSERT INTO production_sku_boms (
         id, shop_id, tenant_id, sku, item_name, design_no, collection, category, metal, fineness, color, size,
         gross_wt, net_wt, comp_wt, fine_wt, wastage_pct, labour_rate, metal_rate_per_g, selling_price,
         margin_percent, margin_amount, catalogue_price, price_override,
         default_process_ids, stone_bom, component_bom, mould_details, labour_bom, images, cad_files, source_design_request_id, npd_request_id,
         cost_breakdown_snapshot, is_active,
         is_public, assigned_client_id, assigned_client_code, assigned_client_name,
         created_by_id, created_by_name, weight_verified, updated_at
       ) VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$38,$39,$40,$41,$20::jsonb,$21::jsonb,$22::jsonb,$23::jsonb,$24::jsonb,$25::jsonb,$26::jsonb,$27,$42,$28::jsonb,$29,$30,$31,$32,$33,$34,$35,$36,NOW())
       ON CONFLICT (shop_id, sku)
       DO UPDATE SET item_name = EXCLUDED.item_name, design_no = EXCLUDED.design_no, collection = EXCLUDED.collection,
                     tenant_id = COALESCE(production_sku_boms.tenant_id, EXCLUDED.tenant_id),
                     category = EXCLUDED.category, metal = EXCLUDED.metal, fineness = EXCLUDED.fineness, color = EXCLUDED.color, size = EXCLUDED.size,
                     gross_wt = EXCLUDED.gross_wt, net_wt = EXCLUDED.net_wt, comp_wt = EXCLUDED.comp_wt,
                     fine_wt = EXCLUDED.fine_wt, wastage_pct = EXCLUDED.wastage_pct, labour_rate = EXCLUDED.labour_rate,
                     metal_rate_per_g = EXCLUDED.metal_rate_per_g,
                     selling_price = CASE WHEN EXCLUDED.selling_price > 0 THEN EXCLUDED.selling_price ELSE production_sku_boms.selling_price END,
                     margin_percent = EXCLUDED.margin_percent,
                     margin_amount = EXCLUDED.margin_amount,
                     catalogue_price = CASE WHEN EXCLUDED.catalogue_price > 0 THEN EXCLUDED.catalogue_price ELSE production_sku_boms.catalogue_price END,
                     price_override = EXCLUDED.price_override,
                     default_process_ids = EXCLUDED.default_process_ids,
                     stone_bom = EXCLUDED.stone_bom, component_bom = EXCLUDED.component_bom,
                     mould_details = EXCLUDED.mould_details,
                     labour_bom = EXCLUDED.labour_bom,
                     images = EXCLUDED.images,
                     cad_files = CASE WHEN jsonb_array_length(COALESCE(EXCLUDED.cad_files, '[]'::jsonb)) > 0 THEN EXCLUDED.cad_files ELSE production_sku_boms.cad_files END,
                     source_design_request_id = COALESCE(EXCLUDED.source_design_request_id, production_sku_boms.source_design_request_id),
                     npd_request_id = COALESCE(EXCLUDED.npd_request_id, production_sku_boms.npd_request_id),
                     cost_breakdown_snapshot = EXCLUDED.cost_breakdown_snapshot,
                     is_active = EXCLUDED.is_active,
                     is_public = EXCLUDED.is_public,
                     assigned_client_id = EXCLUDED.assigned_client_id,
                     assigned_client_code = EXCLUDED.assigned_client_code,
                     assigned_client_name = EXCLUDED.assigned_client_name,
                     weight_verified = CASE WHEN $37::boolean THEN $36::boolean ELSE COALESCE(production_sku_boms.weight_verified, FALSE) END,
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
        safeNum(gross_wt),
        safeNum(net_wt),
        safeNum(comp_wt),
        safeNum(fine_wt),
        safeNum(wastage_pct),
        effectiveLabourRate,
        safeNum(metal_rate_per_g),
        resolvedCataloguePrice,
        JSON.stringify(default_process_ids),
        JSON.stringify(stone_bom),
        JSON.stringify(cleanComponentBom),
        JSON.stringify(cleanMouldDetails),
        JSON.stringify(cleanLabourBom),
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
        resolvedWeightVerified,
        hasWeightVerified,
        resolvedMarginPercent,
        resolvedMarginAmount,
        resolvedCataloguePrice,
        resolvedPriceOverride,
        cleanNpdRequestId,
      ]
    );
  }

  const bom = saved.rows[0];
  const primaryImage = cleanImages[0] || null;

  const existingInv = await query(
    `UPDATE inventory_items
     SET sku_bom_id = $1,
         cost_breakdown_snapshot = $2::jsonb,
         cost_price = CASE WHEN $14::numeric > 0 THEN $14 ELSE cost_price END,
         selling_price = CASE WHEN $15::numeric > 0 THEN $15 ELSE selling_price END,
         image_url = CASE WHEN $13::boolean THEN $3 ELSE COALESCE(NULLIF(image_url, ''), $3) END,
         images = CASE WHEN $13::boolean THEN $4::jsonb ELSE images END,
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
      hasExplicitImages,
      Number(snapshot.total_cost || 0),
      Number(resolvedCataloguePrice || 0),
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
        Number(resolvedCataloguePrice > 0 ? resolvedCataloguePrice : snapshot.total_cost || 0),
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

  if (bom?.npd_request_id || cleanNpdRequestId) {
    const linkedNpdId = bom.npd_request_id || cleanNpdRequestId;
    await query(
      `UPDATE npd_requests
       SET linked_sku_id = COALESCE(linked_sku_id, $1), updated_by_id = $2, updated_by_name = $3, updated_at = NOW()
       WHERE id = $4 AND tenant_id = $5`,
      [bom.id, actor.id, actor.name, linkedNpdId, shopId]
    ).catch(() => {});
  }

  if (cleanSourceDesignReqId) {
    try {
      const drUpd = await query(
        `UPDATE design_requests
         SET resulting_sku_id = $1,
             resulting_sku = $2,
             lifecycle_status = CASE
               WHEN linked_order_id IS NOT NULL OR linked_order_no IS NOT NULL THEN 'DONE'
               WHEN current_stage = 'APPROVED' THEN 'ORDER_PENDING'
               ELSE lifecycle_status
             END,
             updated_by_id = $3,
             updated_by_name = $4,
             updated_at = NOW()
         WHERE id = $5 AND shop_id = $6
         RETURNING id, current_stage, rework_count, npd_request_id`,
        [bom.id, bom.sku, actor.id, actor.name, cleanSourceDesignReqId, shopId]
      );
      if (drUpd.rowCount > 0) {
        if (drUpd.rows[0].npd_request_id) {
          await query(
            `UPDATE production_sku_boms
             SET npd_request_id = COALESCE(npd_request_id, $1)
             WHERE id = $2 AND shop_id = $3`,
            [drUpd.rows[0].npd_request_id, bom.id, shopId]
          ).catch(() => {});
          bom.npd_request_id = bom.npd_request_id || drUpd.rows[0].npd_request_id;
          await query(
            `UPDATE npd_requests
             SET linked_sku_id = $1, updated_by_id = $2, updated_by_name = $3, updated_at = NOW()
             WHERE id = $4 AND tenant_id = $5`,
            [bom.id, actor.id, actor.name, drUpd.rows[0].npd_request_id, shopId]
          ).catch(() => {});
        }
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
            `Created shared SKU & BOM: ${bom.sku} (Lifecycle -> ORDER_PENDING)`,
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

export const queryEnrichedShopSkuBoms = async (shopId, { includeClientNames = true, bomId = null } = {}) => {
  await ensureSkuBomTables();
  await backfillShopJewellerySkus(shopId);

  const [drExistsRes, npdExistsRes] = await Promise.all([
    query(`SELECT to_regclass('design_requests') AS tbl`),
    query(`SELECT to_regclass('npd_requests') AS tbl`),
  ]);
  const hasDesignRequests = Boolean(drExistsRes.rows?.[0]?.tbl);
  const hasNpdRequests = Boolean(npdExistsRes.rows?.[0]?.tbl);

  const params = bomId ? [shopId, bomId] : [shopId];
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
            inv.huid_hallmark AS inv_huid_hallmark${
              hasDesignRequests
                ? `,
            dr.id AS dr_id,
            dr.request_no AS dr_request_no,
            dr.current_stage AS dr_current_stage,
            dr.status AS dr_status,
            dr.approved_at AS dr_approved_at,
            dr.approved_by_name AS dr_approved_by_name`
                : ''
            }${
              hasNpdRequests
                ? `,
            nr.id AS resolved_npd_request_id,
            nr.request_code AS npd_request_code,
            nr.title AS npd_request_title,
            nr.status AS npd_status`
                : ''
            }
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
     ) inv ON TRUE${
       hasDesignRequests
         ? `
     LEFT JOIN LATERAL (
       SELECT dr.id, dr.request_no, dr.current_stage, dr.status, dr.approved_at, dr.approved_by_name, dr.npd_request_id
       FROM design_requests dr
       WHERE dr.shop_id = b.shop_id
         AND (
           dr.id = b.source_design_request_id
           OR dr.resulting_sku_id = b.id
           OR (COALESCE(dr.resulting_sku, '') <> '' AND UPPER(TRIM(dr.resulting_sku)) = UPPER(TRIM(b.sku)))
         )
       ORDER BY
         CASE WHEN dr.id = b.source_design_request_id THEN 0 ELSE 1 END,
         CASE WHEN dr.current_stage = 'APPROVED' OR dr.status = 'APPROVED' THEN 0 ELSE 1 END,
         dr.updated_at DESC
       LIMIT 1
     ) dr ON TRUE`
         : ''
     }${
       hasNpdRequests
         ? `
     LEFT JOIN npd_requests nr
       ON nr.tenant_id = COALESCE(b.tenant_id, b.shop_id)
      AND (
        nr.id = b.npd_request_id
        OR nr.linked_sku_id = b.id
        ${hasDesignRequests ? 'OR nr.id = dr.npd_request_id' : ''}
      )`
         : ''
     }
     WHERE b.shop_id = $1${bomId ? ` AND b.id = $2` : ''}
     ORDER BY b.updated_at DESC`,
    params
  );

  return (resRows.rows || []).map((row) => {
    const mergedImages = dedupeImages(row.images, row.inv_image_url, row.inv_images).slice(0, MAX_SKU_IMAGES);
    const hasLinkedInv = Boolean(row.linked_item_id);
    const resolvedCode = row.joined_client_code || row.assigned_client_code || null;
    const rawName = row.joined_client_name || row.assigned_client_name || null;
    const isApproved = Boolean(
      row.is_approved ||
        String(row.dr_current_stage || '').toUpperCase() === 'APPROVED' ||
        String(row.dr_status || '').toUpperCase() === 'APPROVED' ||
        row.dr_approved_at ||
        row.approved_at
    );
    const snap =
      row.cost_breakdown_snapshot && typeof row.cost_breakdown_snapshot === 'object'
        ? row.cost_breakdown_snapshot
        : {};
    const resolvedPrice =
      Number(row.inv_selling_price || 0) > 0
        ? Number(row.inv_selling_price)
        : Number(row.catalogue_price || row.selling_price || snap.catalogue_price || 0);
    const resolvedMetalBaseAmt = Number(snap.metalBaseAmount ?? snap.metal_base_amount ?? snap.metal_cost ?? 0);
    const resolvedMetalWastAmt = Number(snap.metalWastageAmount ?? snap.metal_wastage_amount ?? 0);
    const resolvedCompBaseAmt = Number(snap.componentBaseAmount ?? snap.component_base_amount ?? snap.component_cost ?? 0);
    const resolvedCompWastAmt = Number(snap.componentWastageAmount ?? snap.component_wastage_amount ?? 0);
    const resolvedWastAmt = Number(snap.wastageAmount ?? snap.wastage_amount ?? resolvedMetalWastAmt + resolvedCompWastAmt);
    const resolvedMetalAmt = resolvedMetalBaseAmt;
    const resolvedStoneAmt = Number(snap.stoneSettingAmount ?? snap.stone_cost ?? 0);
    const resolvedCompAmt = resolvedCompBaseAmt;
    const resolvedLabourAmt = Number(snap.labourAmount ?? snap.labour_cost ?? row.labour_rate ?? 0);
    const resolvedTotalCost = Number(snap.totalCost ?? snap.total_cost ?? 0);
    const resolvedMarginPct = Number(row.margin_percent ?? snap.margin_percent ?? snap.marginPercent ?? 0);
    const resolvedMarginAmt = Number(row.margin_amount ?? snap.margin_amount ?? snap.marginAmount ?? 0);

    return maskClientNameForRole(
      {
        ...row,
        assigned_client_code: resolvedCode,
        assigned_client_name: rawName,
        images: mergedImages,
        component_bom: normalizeComponentBomList(row.component_bom),
        mould_details: normalizeMouldDetailsList(row.mould_details),
        labour_bom: normalizeLabourBomList(row.labour_bom),
        selling_price: resolvedPrice,
        catalogue_price: resolvedPrice,
        cataloguePrice: resolvedPrice,
        metalBaseAmount: resolvedMetalBaseAmt,
        metalWastageAmount: resolvedMetalWastAmt,
        componentBaseAmount: resolvedCompBaseAmt,
        componentWastageAmount: resolvedCompWastAmt,
        wastageAmount: resolvedWastAmt,
        metalAmount: resolvedMetalAmt,
        stoneSettingAmount: resolvedStoneAmt,
        componentAmount: resolvedCompAmt,
        labourAmount: resolvedLabourAmt,
        totalCost: resolvedTotalCost,
        margin_percent: resolvedMarginPct,
        marginPercent: resolvedMarginPct,
        margin_amount: resolvedMarginAmt,
        marginAmount: resolvedMarginAmt,
        price_override: Boolean(row.price_override ?? snap.price_override),
        current_stock: hasLinkedInv ? Number(row.inv_current_stock || 0) : 0,
        stock_status: hasLinkedInv ? row.inv_stock_status || 'IN_STOCK' : 'MADE_TO_ORDER',
        vault_location: row.inv_vault_location || null,
        huid_hallmark: row.inv_huid_hallmark || null,
        weight_verified: Boolean(row.weight_verified),
        design_request_id: row.dr_id || row.source_design_request_id || null,
        design_request_no: row.dr_request_no || null,
        design_request_stage: row.dr_current_stage || null,
        design_request_status: row.dr_status || null,
        approved_at: row.dr_approved_at || row.approved_at || null,
        approved_by_name: row.dr_approved_by_name || row.approved_by_name || null,
        is_approved: isApproved,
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

export const getShopSkuBomById = async (req, res, next) => {
  try {
    const canSeeNames = isClientPiiAuthorized(req.user);
    const rows = await queryEnrichedShopSkuBoms(req.shopId, {
      includeClientNames: canSeeNames,
      bomId: req.params.id,
    });
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'SKU & BOM not found.' });
    }
    const bom = redactCostingAndValuation(rows[0], req.user);
    res.json({ success: true, bom, can_view_names: canSeeNames });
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
    const bomsRaw = await queryEnrichedShopSkuBoms(req.shopId, { includeClientNames: canSeeNames });
    const boms = bomsRaw.map((b) => redactCostingAndValuation(b, req.user));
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
    const bom = await upsertSharedSkuBomRecord({
      shopId: req.shopId,
      id: req.params.id || null,
      body: req.body || {},
      user: req.user,
    });
    const safeBom = redactCostingAndValuation(maskClientNameForRole(bom, canSeeNames), req.user);
    res.json({ success: true, bom: safeBom });
  } catch (err) {
    if (err.message === 'SKU is required.') {
      return res.status(400).json({ success: false, message: err.message });
    }
    if (err.statusCode === 409) {
      return res.status(409).json({ success: false, message: err.message });
    }
    next(err);
  }
};
