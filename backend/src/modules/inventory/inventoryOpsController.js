import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { checkLocationScope } from '../../config/modulePermissionsConfig.js';
import { DEFAULT_TRANSFER_LOCATIONS, validateLocationTransferRequest } from '../../utils/locationTransferUtils.js';

let opsTablesEnsured = false;

export const ensureInventoryOpsTables = async () => {
  if (opsTablesEnsured) return;

  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS barcode_value VARCHAR(120);`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS rfid_tag_id VARCHAR(120);`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS tag_type VARCHAR(30) DEFAULT 'NONE';`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS vault_location VARCHAR(40) DEFAULT 'MAIN_VAULT';`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS lot_code VARCHAR(80);`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS is_parcel BOOLEAN DEFAULT false;`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS pcs_balance NUMERIC(12, 2) DEFAULT 0;`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS carat_balance NUMERIC(12, 3) DEFAULT 0;`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS avg_rate_per_ct NUMERIC(12, 2) DEFAULT 0;`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS cost_breakdown_snapshot JSONB;`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS origin_type VARCHAR(30) DEFAULT 'OPENING';`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS origin_ref VARCHAR(120);`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS origin_job_no VARCHAR(40);`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS approval_reserved_qty NUMERIC(12, 3) DEFAULT 0;`);

  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS origin_type VARCHAR(30);`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS origin_ref VARCHAR(120);`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS origin_job_no VARCHAR(40);`);

  await query(`
    UPDATE stock_transactions
    SET origin_type = 'PURCHASE', origin_ref = COALESCE(NULLIF(TRIM(invoice_no), ''), id)
    WHERE transaction_type = 'PURCHASE' AND origin_type IS NULL
  `);
  await query(`
    UPDATE inventory_items
    SET origin_type = 'OPENING'
    WHERE origin_type IS NULL OR TRIM(origin_type) = ''
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS stock_audit_sessions (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      session_name VARCHAR(160) NOT NULL,
      location VARCHAR(40) DEFAULT 'ALL',
      total_expected_qty NUMERIC(12, 2) DEFAULT 0,
      total_scanned_qty NUMERIC(12, 2) DEFAULT 0,
      total_variance_qty NUMERIC(12, 2) DEFAULT 0,
      total_variance_wt NUMERIC(12, 3) DEFAULT 0,
      lines_json JSONB DEFAULT '[]'::jsonb,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS vault_transfer_ledger (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      transfer_group_id VARCHAR(36) NOT NULL,
      movement_type VARCHAR(20) NOT NULL,
      item_id VARCHAR(36) NOT NULL,
      item_name VARCHAR(255),
      item_sku VARCHAR(120),
      location VARCHAR(40) NOT NULL,
      counterparty_location VARCHAR(40) NOT NULL,
      qty NUMERIC(12, 2) NOT NULL,
      notes TEXT,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS old_gold_intake (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      customer_name VARCHAR(255) NOT NULL,
      customer_phone VARCHAR(40),
      customer_ref VARCHAR(120),
      item_description VARCHAR(255) NOT NULL,
      gross_wt NUMERIC(12, 3) NOT NULL,
      tested_purity NUMERIC(6, 2) NOT NULL,
      estimated_fine_wt NUMERIC(12, 3) NOT NULL,
      rate_per_g NUMERIC(12, 2) DEFAULT 0,
      exchange_value NUMERIC(14, 2) DEFAULT 0,
      status VARCHAR(30) DEFAULT 'IN_VAULT',
      notes TEXT,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await ensureAuditColumnsForTables([
    'inventory_items',
    'stock_transactions',
    'stock_audit_sessions',
    'vault_transfer_ledger',
    'old_gold_intake',
  ]);
  opsTablesEnsured = true;
};

export const listAuditSessions = async (req, res, next) => {
  try {
    await ensureInventoryOpsTables();
    const result = await query(
      `SELECT * FROM stock_audit_sessions WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.shopId]
    );
    res.json({ success: true, audits: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

export const createAuditSession = async (req, res, next) => {
  try {
    await ensureInventoryOpsTables();
    const shopId = req.shopId;
    const { session_name = 'Vault Stock Audit', location = 'ALL', lines = [] } = req.body || {};
    const cleanLines = Array.isArray(lines) ? lines : [];

    let totalExpQty = 0;
    let totalScanQty = 0;
    let totalVarWt = 0;

    const normalized = cleanLines.map((l) => {
      const expQty = Number(l.expected_qty || 0);
      const scanQty = Number(l.scanned_qty || 0);
      const expWt = Number(l.expected_wt || 0);
      const scanWt = Number(l.scanned_wt || 0);
      const varQty = scanQty - expQty;
      const varWt = Number((scanWt - expWt).toFixed(3));
      totalExpQty += expQty;
      totalScanQty += scanQty;
      totalVarWt += varWt;
      return {
        item_id: l.item_id,
        sku: l.sku,
        name: l.name,
        expected_qty: expQty,
        scanned_qty: scanQty,
        variance_qty: varQty,
        expected_wt: expWt,
        scanned_wt: scanWt,
        variance_wt: varWt,
        notes: l.notes || '',
      };
    });

    const id = crypto.randomUUID();
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;
    const insertRes = await query(
      `INSERT INTO stock_audit_sessions (
        id, shop_id, session_name, location, total_expected_qty, total_scanned_qty,
        total_variance_qty, total_variance_wt, lines_json, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *`,
      [
        id,
        shopId,
        String(session_name).trim() || 'Vault Stock Audit',
        location,
        totalExpQty,
        totalScanQty,
        totalScanQty - totalExpQty,
        Number(totalVarWt.toFixed(3)),
        JSON.stringify(normalized),
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({ success: true, audit: insertRes.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const listVaultTransfers = async (req, res, next) => {
  try {
    await ensureInventoryOpsTables();
    const result = await query(
      `SELECT * FROM vault_transfer_ledger WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [req.shopId]
    );
    res.json({ success: true, transfers: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

const BASE_VALID_LOCATIONS = DEFAULT_TRANSFER_LOCATIONS.map((l) => l.id);

const loadShopValidLocations = async (dbQuery, shopId) => {
  const validSet = new Set(BASE_VALID_LOCATIONS);
  try {
    const res = await dbQuery(
      `SELECT code FROM shop_masters
       WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND is_active = TRUE`,
      [shopId]
    );
    for (const r of res.rows || []) {
      const code = String(r.code || '').toUpperCase().trim();
      if (code) validSet.add(code);
    }
  } catch {
    // fallback safely to default locations if shop_masters not ready
  }
  return validSet;
};

export const createVaultTransfer = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureInventoryOpsTables();
    const shopId = req.shopId;
    const { item_id, from_location, to_location, qty = 1, notes = '' } = req.body || {};

    if (!item_id || !to_location) {
      return res.status(400).json({ success: false, message: 'Inventory item and destination location are required.' });
    }

    await client.query('BEGIN');
    const validLocationCodes = await loadShopValidLocations(client.query.bind(client), shopId);

    const itemRes = await client.query(
      `SELECT id, name, sku, current_stock, approval_reserved_qty, vault_location
       FROM inventory_items
       WHERE id = $1 AND shop_id = $2
       FOR UPDATE`,
      [item_id, shopId]
    );
    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Item not found for this shop.' });
    }

    const item = itemRes.rows[0];
    const check = validateLocationTransferRequest({
      item,
      requestedFromLocation: from_location,
      toLocation: to_location,
      qty,
      validLocationCodes,
    });

    if (!check.ok) {
      await client.query('ROLLBACK');
      return res.status(check.statusCode || 400).json({
        success: false,
        code: check.code,
        message: check.message,
      });
    }

    if (
      !checkLocationScope({ user: req.user, location: check.actualFrom }) ||
      !checkLocationScope({ user: req.user, location: check.toLocation })
    ) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: Transfer between '${check.actualFrom}' and '${check.toLocation}' is outside your assigned location scope.`,
      });
    }

    const actor = getAuditActor(req);
    await client.query(
      `UPDATE inventory_items
       SET vault_location = $1,
           updated_by_id = $4,
           updated_by_name = $5,
           updated_at = NOW()
       WHERE id = $2 AND shop_id = $3`,
      [check.toLocation, item.id, shopId, actor.id, actor.name]
    );

    const groupId = crypto.randomUUID();
    const createdBy = actor.name || actor.id || null;

    await client.query(
      `INSERT INTO vault_transfer_ledger (
        id, shop_id, transfer_group_id, movement_type, item_id, item_name, item_sku,
        location, counterparty_location, qty, notes, created_by,
        created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES ($1,$2,$3,'TRANSFER_OUT',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13)`,
      [
        crypto.randomUUID(),
        shopId,
        groupId,
        item.id,
        item.name,
        item.sku,
        check.actualFrom,
        check.toLocation,
        check.qty,
        notes,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    const inRes = await client.query(
      `INSERT INTO vault_transfer_ledger (
        id, shop_id, transfer_group_id, movement_type, item_id, item_name, item_sku,
        location, counterparty_location, qty, notes, created_by,
        created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES ($1,$2,$3,'TRANSFER_IN',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13)
      RETURNING *`,
      [
        crypto.randomUUID(),
        shopId,
        groupId,
        item.id,
        item.name,
        item.sku,
        check.toLocation,
        check.actualFrom,
        check.qty,
        notes,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({ success: true, transfer: inRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
};

export const listOldGoldIntake = async (req, res, next) => {
  try {
    await ensureInventoryOpsTables();
    const shopId = req.shopId;
    const { status } = req.query;
    const params = [shopId];
    let sql = `SELECT * FROM old_gold_intake WHERE shop_id = $1`;
    if (status && ['IN_VAULT', 'SENT_TO_REFINERY', 'CONSUMED'].includes(status)) {
      params.push(status);
      sql += ` AND status = $${params.length}`;
    }
    sql += ` ORDER BY created_at DESC LIMIT 200`;
    const result = await query(sql, params);
    res.json({ success: true, records: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

export const createOldGoldIntake = async (req, res, next) => {
  try {
    await ensureInventoryOpsTables();
    const shopId = req.shopId;
    const {
      customer_name,
      customer_phone = '',
      customer_ref = '',
      item_description,
      gross_wt,
      tested_purity = 91.6,
      estimated_fine_wt,
      rate_per_g = 0,
      exchange_value,
      notes = '',
    } = req.body || {};

    if (!customer_name || !item_description || !gross_wt) {
      return res.status(400).json({
        success: false,
        message: 'Customer name, item description, and gross weight are required.',
      });
    }

    const gross = Number(gross_wt || 0);
    const purity = Number(tested_purity || 0);
    const fineWt =
      estimated_fine_wt !== undefined && estimated_fine_wt !== ''
        ? Number(estimated_fine_wt)
        : Number(((gross * purity) / 100).toFixed(3));
    const rate = Number(rate_per_g || 0);
    const val =
      exchange_value !== undefined && exchange_value !== ''
        ? Number(exchange_value)
        : Number((fineWt * rate).toFixed(2));

    const id = crypto.randomUUID();
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;
    const result = await query(
      `INSERT INTO old_gold_intake (
        id, shop_id, customer_name, customer_phone, customer_ref, item_description,
        gross_wt, tested_purity, estimated_fine_wt, rate_per_g, exchange_value,
        status, notes, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'IN_VAULT',$12,$13,$14,$15)
      RETURNING *`,
      [
        id,
        shopId,
        String(customer_name).trim(),
        customer_phone,
        customer_ref,
        String(item_description).trim(),
        gross,
        purity,
        fineWt,
        rate,
        val,
        notes,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({ success: true, record: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const updateOldGoldStatus = async (req, res, next) => {
  try {
    await ensureInventoryOpsTables();
    const { id } = req.params;
    const { status } = req.body || {};
    if (!['IN_VAULT', 'SENT_TO_REFINERY', 'CONSUMED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid Old Gold status.' });
    }
    const actor = getAuditActor(req);
    const result = await query(
      `UPDATE old_gold_intake SET status = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3 RETURNING *`,
      [status, id, req.shopId, actor.id, actor.name]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Old Gold record not found.' });
    }
    res.json({ success: true, record: result.rows[0] });
  } catch (err) {
    next(err);
  }
};
