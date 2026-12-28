import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import {
  MASTER_TYPES_REGISTRY,
  checkMasterPermission,
} from '../../config/modulePermissionsConfig.js';
import {
  findMasterConflict,
  normalizeMasterCode,
  normalizeMasterLabel,
  validateMasterPayload,
} from '../../utils/mastersValidation.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let mastersTablesEnsured = false;
let mastersEnsurePromise = null;

export const ensureMastersTables = async () => {
  if (mastersTablesEnsured) return;
  if (mastersEnsurePromise) return mastersEnsurePromise;
  mastersEnsurePromise = (async () => {

  await query(`
    CREATE TABLE IF NOT EXISTS shop_masters (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      module_key VARCHAR(40) NOT NULL,
      master_type VARCHAR(60) NOT NULL,
      code VARCHAR(80) NOT NULL,
      label VARCHAR(160) NOT NULL,
      meta JSONB DEFAULT '{}'::jsonb,
      is_active BOOLEAN DEFAULT TRUE,
      sort_order INTEGER DEFAULT 0,
      is_system_default BOOLEAN DEFAULT FALSE,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_masters_code
    ON shop_masters (shop_id, module_key, master_type, UPPER(code))
  `);
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_masters_label
    ON shop_masters (shop_id, module_key, master_type, LOWER(label))
  `);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_shop_masters_lookup
    ON shop_masters (shop_id, module_key, master_type, is_active, sort_order)
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS shop_master_seeds (
      shop_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
      seeded_at TIMESTAMP DEFAULT NOW()
    )
  `);

  mastersTablesEnsured = true;
  await ensureAuditColumnsForTables(['shop_masters']);
  })();
  try {
    await mastersEnsurePromise;
  } finally {
    mastersEnsurePromise = null;
  }
};

export const ensureShopMastersSeeded = async (shopId) => {
  if (!shopId) return;
  await ensureMastersTables();

  const existingTypesRes = await query(
    `SELECT DISTINCT module_key, master_type FROM shop_masters WHERE shop_id = $1`,
    [shopId]
  );
  const existingTypeSet = new Set(
    (existingTypesRes.rows || []).map((r) => `${r.module_key}::${r.master_type}`)
  );

  await query(
    `INSERT INTO shop_master_seeds (shop_id) VALUES ($1) ON CONFLICT (shop_id) DO NOTHING`,
    [shopId]
  );

  for (const [moduleKey, types] of Object.entries(MASTER_TYPES_REGISTRY)) {
    for (const mt of types) {
      if (existingTypeSet.has(`${moduleKey}::${mt.key}`)) continue;
      for (const def of mt.defaults || []) {
        await query(
          `INSERT INTO shop_masters (
            id, shop_id, module_key, master_type, code, label, meta, is_active, sort_order, is_system_default, created_by
          ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,TRUE,$8,TRUE,'system')
          ON CONFLICT DO NOTHING`,
          [
            crypto.randomUUID(),
            shopId,
            moduleKey,
            mt.key,
            def.code,
            def.label,
            JSON.stringify(def.meta || {}),
            Number(def.sort_order || 0),
          ]
        );
      }
    }
  }
};

const safeCount = async (sql, params = []) => {
  try {
    const res = await query(sql, params);
    return Number(res.rows[0]?.cnt || 0);
  } catch {
    return 0;
  }
};

/**
 * Counts real references for a master record inside the caller's shop_id across operational tables.
 */
export const checkMasterUsageCount = async ({ shopId, moduleKey, masterType, code, label }) => {
  const c = String(code || '').trim();
  const l = String(label || '').trim() || c;
  if (!c) return 0;

  let total = 0;

  if (moduleKey === 'inventory') {
    if (masterType === 'metal_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(COALESCE(metal_type,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND LOWER(COALESCE(metal,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1 AND LOWER(COALESCE(metal,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'purity') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(COALESCE(purity,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND LOWER(COALESCE(fineness,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'vault_location') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND UPPER(COALESCE(vault_location,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM vault_transfer_ledger WHERE shop_id = $1 AND (UPPER(COALESCE(location,'')) = UPPER($2) OR UPPER(COALESCE(counterparty_location,'')) = UPPER($2))`,
        [shopId, c]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(COALESCE(location,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'measurement_unit') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(COALESCE(unit,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'stone_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(COALESCE(stone_type,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'stone_shape') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(COALESCE(shape_cut,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'stone_clarity') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND LOWER(COALESCE(clarity,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'tool_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND category = 'Tools & Equipment' AND (LOWER(COALESCE(stone_type,'')) IN (LOWER($2), LOWER($3)) OR LOWER(COALESCE(description,'')) ILIKE $4)`,
        [shopId, c, l, `%${c}%`]
      );
    } else if (masterType === 'jewellery_subcategory') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND LOWER(COALESCE(category,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    }
  } else if (moduleKey === 'production') {
    if (masterType === 'process_code') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_processes WHERE shop_id = $1 AND UPPER(code) = UPPER($2)`,
        [shopId, c]
      );
    } else if (masterType === 'wip_stage') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_wip_routes WHERE shop_id = $1 AND UPPER(COALESCE(stage_code,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'setting_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1 AND stone_bom::text ILIKE $2`,
        [shopId, `%${c}%`]
      );
    }
  } else if (moduleKey === 'clients') {
    if (masterType === 'client_preference') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL) AND LOWER(COALESCE(preference,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'client_city') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL) AND LOWER(COALESCE(billing_city,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    }
  } else if (moduleKey === 'hr') {
    if (masterType === 'department') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM family_employees WHERE shop_id = $1 AND LOWER(COALESCE(department,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND LOWER(COALESCE(department,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM department_tool_movements WHERE shop_id = $1 AND LOWER(COALESCE(department,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND LOWER(COALESCE(department,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'leave_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM family_leaves WHERE shop_id = $1 AND LOWER(COALESCE(leave_type,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'designation') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM family_employees WHERE shop_id = $1 AND LOWER(COALESCE(designation,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND LOWER(COALESCE(designation,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    }
  } else if (moduleKey === 'accounting') {
    if (masterType === 'hsn_code') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM stock_transactions WHERE shop_id = $1 AND UPPER(COALESCE(hsn_code,'')) = UPPER($2)`,
        [shopId, c]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM accounting_notes WHERE shop_id = $1 AND UPPER(COALESCE(hsn_code,'')) = UPPER($2)`,
        [shopId, c]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 AND UPPER(COALESCE(hsn_code,'')) = UPPER($2)`,
        [shopId, c]
      );
    } else if (masterType === 'payment_mode') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM stock_transactions WHERE shop_id = $1 AND UPPER(COALESCE(payment_method,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM accounting_expenses WHERE shop_id = $1 AND UPPER(COALESCE(payment_method,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM accounting_voucher_payments WHERE shop_id = $1 AND UPPER(COALESCE(payment_method,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'expense_category') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM accounting_expenses WHERE shop_id = $1 AND LOWER(COALESCE(category, expense_type, '')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'challan_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM delivery_challans WHERE shop_id = $1 AND UPPER(COALESCE(challan_type,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'account_group') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(COALESCE(account_group,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'account_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(COALESCE(account_type,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'currency') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(COALESCE(currency,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'indian_state') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND LOWER(COALESCE(billing_state,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'price_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1 AND UPPER(COALESCE(price_type,'')) IN (UPPER($2), UPPER($3))`,
        [shopId, c, l]
      );
    }
  } else if (moduleKey === 'files' && masterType === 'file_folder') {
    total += await safeCount(
      `SELECT COUNT(*)::int AS cnt FROM shop_files WHERE shop_id = $1 AND LOWER(COALESCE(module,'')) IN (LOWER($2), LOWER($3))`,
      [shopId, c, l]
    );
  } else if (moduleKey === 'fms') {
    if (masterType === 'fms_category') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM fms_flows WHERE shop_id = $1 AND LOWER(COALESCE(category,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    } else if (masterType === 'fms_stage_type') {
      total += await safeCount(
        `SELECT COUNT(*)::int AS cnt FROM fms_steps s JOIN fms_flows f ON f.id = s.flow_id WHERE f.shop_id = $1 AND LOWER(COALESCE(s.step_type,'')) IN (LOWER($2), LOWER($3))`,
        [shopId, c, l]
      );
    }
  } else if (moduleKey === 'chats' && masterType === 'chat_ref_tag') {
    total += await safeCount(
      `SELECT COUNT(*)::int AS cnt FROM chat_messages WHERE shop_id = $1 AND LOWER(COALESCE(ref_tag,'')) IN (LOWER($2), LOWER($3))`,
      [shopId, c, l]
    );
  } else if (moduleKey === 'family' && masterType === 'gatepass_purpose') {
    total += await safeCount(
      `SELECT COUNT(*)::int AS cnt FROM family_gatepasses WHERE shop_id = $1 AND LOWER(COALESCE(purpose,'')) IN (LOWER($2), LOWER($3))`,
      [shopId, c, l]
    );
  }

  return total;
};

export const listMasters = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);

    const moduleKey = req.query.module_key ? String(req.query.module_key).trim() : '';
    const masterType = req.query.master_type ? String(req.query.master_type).trim() : '';
    const includeInactive = req.query.include_inactive === 'true' || req.query.include_inactive === '1';
    const withUsage = req.query.with_usage === 'true' || req.query.with_usage === '1';

    if (moduleKey && masterType) {
      if (!checkMasterPermission({ user: req.user, moduleKey, masterType, action: 'master_read' })) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_MASTER_PERMISSION',
          message: `Forbidden: Missing 'master_read' permission for ${moduleKey} → ${masterType}.`,
        });
      }
    }

    const params = [shopId];
    let sql = `SELECT * FROM shop_masters WHERE shop_id = $1`;
    if (moduleKey) {
      params.push(moduleKey);
      sql += ` AND module_key = $${params.length}`;
    }
    if (masterType) {
      params.push(masterType);
      sql += ` AND master_type = $${params.length}`;
    }
    if (!includeInactive) {
      sql += ` AND is_active = TRUE`;
    }
    sql += ` ORDER BY module_key ASC, master_type ASC, sort_order ASC, label ASC`;

    const result = await query(sql, params);
    const filtered = (result.rows || []).filter((r) =>
      checkMasterPermission({
        user: req.user,
        moduleKey: r.module_key,
        masterType: r.master_type,
        action: 'master_read',
      })
    );

    if (withUsage) {
      const enriched = await Promise.all(
        filtered.map(async (row) => ({
          ...row,
          usage_count: await checkMasterUsageCount({
            shopId,
            moduleKey: row.module_key,
            masterType: row.master_type,
            code: row.code,
            label: row.label,
          }),
        }))
      );
      return res.json({ success: true, masters: enriched });
    }

    res.json({ success: true, masters: filtered });
  } catch (err) {
    console.error('[listMasters Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load masters', error: err.message });
  }
};

export const createMaster = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);

    const validated = validateMasterPayload(req.body || {});
    if (!validated.ok) {
      return res.status(400).json({ success: false, message: validated.message });
    }
    const { module_key, master_type, code, label, sort_order, is_active, meta } = validated.data;

    if (!checkMasterPermission({ user: req.user, moduleKey: module_key, masterType: master_type, action: 'master_create' })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_MASTER_PERMISSION',
        message: `Forbidden: Missing 'master_create' permission for ${module_key} → ${master_type}.`,
      });
    }

    const existingRes = await query(
      `SELECT id, code, label, sort_order FROM shop_masters WHERE shop_id = $1 AND module_key = $2 AND master_type = $3`,
      [shopId, module_key, master_type]
    );

    const conflict = findMasterConflict({
      existingRows: existingRes.rows || [],
      code,
      label,
    });
    if (conflict.conflict) {
      return res.status(409).json({ success: false, message: conflict.message });
    }

    const maxSort = (existingRes.rows || []).reduce((m, r) => Math.max(m, Number(r.sort_order || 0)), 0);
    const nextSort = req.body?.sort_order !== undefined ? sort_order : maxSort + 1;
    const id = crypto.randomUUID();
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;

    const inserted = await query(
      `INSERT INTO shop_masters (
        id, shop_id, module_key, master_type, code, label, meta, is_active, sort_order, is_system_default, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,FALSE,$10,$11,$12)
      RETURNING *`,
      [id, shopId, module_key, master_type, code, label, JSON.stringify(meta), is_active, nextSort, createdBy, actor.id, actor.name]
    );

    res.status(201).json({
      success: true,
      message: `Master '${label}' added.`,
      master: { ...inserted.rows[0], usage_count: 0 },
    });
  } catch (err) {
    if (err?.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A master with this normalized code or label already exists.',
      });
    }
    console.error('[createMaster Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create master', error: err.message });
  }
};

export const updateMaster = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);
    const { id } = req.params;

    const existingRes = await query(
      `SELECT * FROM shop_masters WHERE id = $1 AND shop_id = $2`,
      [id, shopId]
    );
    if (existingRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Master record not found.' });
    }
    const existing = existingRes.rows[0];

    if (
      !checkMasterPermission({
        user: req.user,
        moduleKey: existing.module_key,
        masterType: existing.master_type,
        action: 'master_update',
      })
    ) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_MASTER_PERMISSION',
        message: `Forbidden: Missing 'master_update' permission for ${existing.module_key} → ${existing.master_type}.`,
      });
    }

    const nextCode = req.body?.code !== undefined ? normalizeMasterCode(req.body.code, existing.label) : existing.code;
    const nextLabel = req.body?.label !== undefined ? normalizeMasterLabel(req.body.label) : existing.label;
    const nextActive = typeof req.body?.is_active === 'boolean' ? req.body.is_active : existing.is_active;
    const nextSort =
      req.body?.sort_order !== undefined && Number.isFinite(Number(req.body.sort_order))
        ? Math.round(Number(req.body.sort_order))
        : existing.sort_order;
    const nextMeta =
      req.body?.meta && typeof req.body.meta === 'object' && !Array.isArray(req.body.meta)
        ? req.body.meta
        : existing.meta || {};

    if (!nextCode || !nextLabel) {
      return res.status(400).json({ success: false, message: 'Master code and label cannot be empty.' });
    }

    const siblings = await query(
      `SELECT id, code, label FROM shop_masters WHERE shop_id = $1 AND module_key = $2 AND master_type = $3`,
      [shopId, existing.module_key, existing.master_type]
    );
    const conflict = findMasterConflict({
      existingRows: siblings.rows || [],
      code: nextCode,
      label: nextLabel,
      excludeId: existing.id,
    });
    if (conflict.conflict) {
      return res.status(409).json({ success: false, message: conflict.message });
    }

    const actor = getAuditActor(req);
    const updated = await query(
      `UPDATE shop_masters
       SET code = $1,
           label = $2,
           meta = $3::jsonb,
           is_active = $4,
           sort_order = $5,
           updated_by_id = $8,
           updated_by_name = $9,
           updated_at = NOW()
       WHERE id = $6 AND shop_id = $7
       RETURNING *`,
      [nextCode, nextLabel, JSON.stringify(nextMeta), nextActive, nextSort, id, shopId, actor.id, actor.name]
    );

    const usageCount = await checkMasterUsageCount({
      shopId,
      moduleKey: existing.module_key,
      masterType: existing.master_type,
      code: updated.rows[0].code,
      label: updated.rows[0].label,
    });

    res.json({
      success: true,
      message: 'Master updated.',
      master: { ...updated.rows[0], usage_count: usageCount },
    });
  } catch (err) {
    if (err?.code === '23505') {
      return res.status(409).json({ success: false, message: 'Duplicate normalized code or label.' });
    }
    console.error('[updateMaster Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update master', error: err.message });
  }
};

export const reorderMasters = async (req, res) => {
  const client = await getClient();
  try {
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);
    const { module_key, master_type, ordered_ids = [] } = req.body || {};
    if (!module_key || !master_type || !Array.isArray(ordered_ids) || ordered_ids.length === 0) {
      return res.status(400).json({ success: false, message: 'module_key, master_type, and ordered_ids are required.' });
    }

    if (!checkMasterPermission({ user: req.user, moduleKey: module_key, masterType: master_type, action: 'master_update' })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_MASTER_PERMISSION',
        message: `Forbidden: Missing 'master_update' permission for ${module_key} → ${master_type}.`,
      });
    }

    await client.query('BEGIN');
    for (let i = 0; i < ordered_ids.length; i++) {
      await client.query(
        `UPDATE shop_masters SET sort_order = $1, updated_at = NOW()
         WHERE id = $2 AND shop_id = $3 AND module_key = $4 AND master_type = $5`,
        [i + 1, ordered_ids[i], shopId, module_key, master_type]
      );
    }
    await client.query('COMMIT');
    res.json({ success: true, message: 'Master order saved.' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[reorderMasters Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to reorder masters', error: err.message });
  } finally {
    client.release();
  }
};

export const deleteMaster = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);
    const { id } = req.params;

    const existingRes = await query(
      `SELECT * FROM shop_masters WHERE id = $1 AND shop_id = $2`,
      [id, shopId]
    );
    if (existingRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Master record not found.' });
    }
    const existing = existingRes.rows[0];

    if (
      !checkMasterPermission({
        user: req.user,
        moduleKey: existing.module_key,
        masterType: existing.master_type,
        action: 'master_delete',
      })
    ) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_MASTER_PERMISSION',
        message: `Forbidden: Missing 'master_delete' permission for ${existing.module_key} → ${existing.master_type}.`,
      });
    }

    const usageCount = await checkMasterUsageCount({
      shopId,
      moduleKey: existing.module_key,
      masterType: existing.master_type,
      code: existing.code,
      label: existing.label,
    });

    if (usageCount > 0) {
      return res.status(409).json({
        success: false,
        in_use: true,
        usage_count: usageCount,
        message: `Cannot delete '${existing.label}' because it is actively referenced by ${usageCount} record(s). Archive / mark Inactive instead.`,
      });
    }

    await query(`DELETE FROM shop_masters WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    res.json({ success: true, message: `Deleted master '${existing.label}'.` });
  } catch (err) {
    console.error('[deleteMaster Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete master', error: err.message });
  }
};

export const restoreDefaultMasters = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureMastersTables();
    const filterMod = req.body?.module_key ? String(req.body.module_key).trim() : '';

    let insertedCount = 0;
    for (const [moduleKey, types] of Object.entries(MASTER_TYPES_REGISTRY)) {
      if (filterMod && moduleKey !== filterMod) continue;
      for (const mt of types) {
        if (!checkMasterPermission({ user: req.user, moduleKey, masterType: mt.key, action: 'master_create' })) {
          continue;
        }
        for (const def of mt.defaults || []) {
          const r = await query(
            `INSERT INTO shop_masters (
              id, shop_id, module_key, master_type, code, label, meta, is_active, sort_order, is_system_default, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,TRUE,$8,TRUE,'system')
            ON CONFLICT DO NOTHING`,
            [
              crypto.randomUUID(),
              shopId,
              moduleKey,
              mt.key,
              def.code,
              def.label,
              JSON.stringify(def.meta || {}),
              Number(def.sort_order || 0),
            ]
          );
          insertedCount += r.rowCount || 0;
        }
      }
    }

    res.json({ success: true, inserted_count: insertedCount, message: `Restored ${insertedCount} missing default master(s).` });
  } catch (err) {
    console.error('[restoreDefaultMasters Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to restore defaults', error: err.message });
  }
};

/**
 * Read-only master options for Employee Self-Service (/family portal tokens).
 */
export const listFamilyMasters = async (req, res) => {
  try {
    const shopId = req.familyShopId;
    await ensureShopMastersSeeded(shopId);
    const result = await query(
      `SELECT id, module_key, master_type, code, label, sort_order
       FROM shop_masters
       WHERE shop_id = $1
         AND is_active = TRUE
         AND ((module_key = 'hr' AND master_type = 'leave_type') OR (module_key = 'family' AND master_type = 'gatepass_purpose'))
       ORDER BY sort_order ASC, label ASC`,
      [shopId]
    );
    res.json({ success: true, masters: result.rows || [] });
  } catch (err) {
    console.error('[listFamilyMasters Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load family masters', error: err.message });
  }
};
