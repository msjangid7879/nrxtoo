import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureInventoryOpsTables } from './inventoryOpsController.js';
import { ensureStorefrontCustomerTables } from '../storefront/storefrontCustomerController.js';
import { applyAccountingClientMask, CREDIT_PAYMENT_METHODS, resolveHsnCode } from '../../utils/accountingCalculations.js';
import { isClientPiiAuthorized } from '../../utils/clientMasking.js';
import { checkTabPermission } from '../../config/modulePermissionsConfig.js';
import { emitFmsDomainEvent } from '../fms/fmsAutomationService.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import {
  computeApprovalLineState,
  computeApprovalMemoSummary,
  computeInventoryApprovalStatus,
  round2,
  round3,
} from '../../utils/approvalMemoUtils.js';

let approvalTablesEnsured = false;

export const ensureApprovalMemoTables = async () => {
  if (approvalTablesEnsured) return;

  await ensureStorefrontCustomerTables();
  await ensureInventoryOpsTables();

  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(5,2) DEFAULT 0`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT NULL`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS supply_type VARCHAR(20) DEFAULT 'INTRA'`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS party_gstin VARCHAR(30)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS approval_reserved_qty NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);
  await query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_status_check`);

  await query(`
    CREATE TABLE IF NOT EXISTS approval_memos (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      memo_no VARCHAR(80) NOT NULL,
      direction VARCHAR(20) NOT NULL,
      memo_date DATE DEFAULT CURRENT_DATE,
      due_date DATE,
      party_type VARCHAR(20) NOT NULL DEFAULT 'CLIENT',
      client_id INTEGER,
      account_id VARCHAR(36),
      client_code VARCHAR(40),
      party_name VARCHAR(255) NOT NULL,
      party_contact VARCHAR(80),
      party_gstin VARCHAR(30),
      status VARCHAR(30) DEFAULT 'PENDING_APPROVAL',
      total_qty NUMERIC(12,3) DEFAULT 0,
      pending_qty NUMERIC(12,3) DEFAULT 0,
      total_value NUMERIC(14,2) DEFAULT 0,
      pending_value NUMERIC(14,2) DEFAULT 0,
      converted_ref VARCHAR(120),
      client_action_status VARCHAR(40),
      client_action_notes TEXT,
      client_requested_at TIMESTAMP WITH TIME ZONE,
      notes TEXT,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE (shop_id, memo_no)
    )
  `);
  await query(`ALTER TABLE approval_memos ADD COLUMN IF NOT EXISTS account_id VARCHAR(36)`);
  await query(`ALTER TABLE approval_memos ADD COLUMN IF NOT EXISTS client_action_status VARCHAR(40)`);
  await query(`ALTER TABLE approval_memos ADD COLUMN IF NOT EXISTS client_action_notes TEXT`);
  await query(`ALTER TABLE approval_memos ADD COLUMN IF NOT EXISTS client_requested_at TIMESTAMP WITH TIME ZONE`);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_approval_memos_shop_dir_status ON approval_memos (shop_id, direction, status, created_at DESC)`
  );

  await query(`
    CREATE TABLE IF NOT EXISTS approval_memo_items (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      memo_id VARCHAR(36) NOT NULL REFERENCES approval_memos(id) ON DELETE CASCADE,
      direction VARCHAR(20) NOT NULL,
      inventory_item_id VARCHAR(36),
      sku VARCHAR(120),
      item_name VARCHAR(255) NOT NULL,
      category VARCHAR(80) NOT NULL DEFAULT 'Jewellery',
      qty NUMERIC(12,3) NOT NULL DEFAULT 1,
      converted_qty NUMERIC(12,3) DEFAULT 0,
      returned_qty NUMERIC(12,3) DEFAULT 0,
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      carat_wt NUMERIC(12,3) DEFAULT 0,
      unit VARCHAR(20) DEFAULT 'pcs',
      unit_price NUMERIC(14,2) DEFAULT 0,
      selling_price NUMERIC(14,2) DEFAULT 0,
      specs_json JSONB DEFAULT '{}'::jsonb,
      status VARCHAR(30) DEFAULT 'PENDING_APPROVAL',
      converted_txn_id VARCHAR(60),
      converted_voucher_no VARCHAR(120),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_approval_memo_items_memo ON approval_memo_items (shop_id, memo_id)`
  );
  await query(
    `CREATE INDEX IF NOT EXISTS idx_approval_memo_items_filter ON approval_memo_items (shop_id, category, direction, status)`
  );

  await query(`
    CREATE TABLE IF NOT EXISTS approval_memo_actions (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      memo_id VARCHAR(36),
      action_type VARCHAR(40) NOT NULL,
      idempotency_key VARCHAR(160),
      target_ref VARCHAR(120),
      total_amount NUMERIC(14,2) DEFAULT 0,
      payload_json JSONB DEFAULT '{}'::jsonb,
      performed_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_approval_actions_idem ON approval_memo_actions (shop_id, idempotency_key) WHERE idempotency_key IS NOT NULL AND idempotency_key <> ''`
  );

  await ensureAuditColumnsForTables([
    'approval_memos',
    'approval_memo_items',
    'approval_memo_actions',
    'stock_transactions',
    'inventory_items',
  ]);

  approvalTablesEnsured = true;
};

const isPrivileged = (user) =>
  user?.role === 'ADMIN' || user?.role === 'PLATFORM_SUPER_ADMIN' || user?.hr_level === 'DIRECTOR';

const hasMemoDirectionPermission = ({ user, direction, action = 'read' }) => {
  if (!user) return false;
  if (isPrivileged(user)) return true;
  if (direction === 'OUTWARD') {
    return (
      checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'SALES', action }) ||
      checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'Jewellery', action }) ||
      checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'Stones', action }) ||
      checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'Metals & Components', action }) ||
      checkTabPermission({ user, moduleKey: 'accounting', tabKey: 'vouchers', action })
    );
  }
  return (
    checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'PURCHASES', action }) ||
    checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'Jewellery', action }) ||
    checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'Stones', action }) ||
    checkTabPermission({ user, moduleKey: 'inventory', tabKey: 'Metals & Components', action }) ||
    checkTabPermission({ user, moduleKey: 'accounting', tabKey: 'vouchers', action })
  );
};

const checkIdempotencyOrThrow = async (dbClient, shopId, idempotencyKey) => {
  const clean = String(idempotencyKey || '').trim();
  if (!clean) return;
  const dup = await dbClient.query(
    `SELECT id, action_type, target_ref FROM approval_memo_actions WHERE shop_id = $1 AND idempotency_key = $2 LIMIT 1`,
    [shopId, clean]
  );
  if (dup.rowCount > 0) {
    const err = new Error(`Duplicate request prevented (already processed as ${dup.rows[0].target_ref || dup.rows[0].action_type}).`);
    err.statusCode = 409;
    throw err;
  }
};

const recordActionLog = async (dbClient, { shopId, memoId, actionType, idempotencyKey, targetRef, totalAmount = 0, payload = {}, actorId, actorName = null }) => {
  await dbClient.query(
    `INSERT INTO approval_memo_actions (id, shop_id, memo_id, action_type, idempotency_key, target_ref, total_amount, payload_json, performed_by, created_by_id, created_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)`,
    [
      crypto.randomUUID(),
      shopId,
      memoId || null,
      actionType,
      String(idempotencyKey || '').trim() || null,
      targetRef || null,
      round2(totalAmount),
      JSON.stringify(payload || {}),
      actorId || null,
      actorId || null,
      actorName || null,
    ]
  );
};

const recomputeAndSaveMemoHeader = async (dbClient, shopId, memoId, extraRef = null, actor = null) => {
  const lineRes = await dbClient.query(
    `SELECT * FROM approval_memo_items WHERE shop_id = $1 AND memo_id = $2`,
    [shopId, memoId]
  );
  const summary = computeApprovalMemoSummary(lineRes.rows || []);
  const setModifierSql = actor
    ? `, updated_by_id = $9, updated_by_name = $10, updated_at = NOW()`
    : `, updated_at = NOW()`;
  const params = [
    summary.status,
    summary.total_qty,
    summary.pending_qty,
    summary.total_value,
    summary.pending_value,
    extraRef || null,
    memoId,
    shopId,
  ];
  if (actor) {
    params.push(actor.id, actor.name);
  }
  const upd = await dbClient.query(
    `UPDATE approval_memos
     SET status = $1,
         total_qty = $2,
         pending_qty = $3,
         total_value = $4,
         pending_value = $5,
         converted_ref = COALESCE($6, converted_ref)
         ${setModifierSql}
     WHERE id = $7 AND shop_id = $8
     RETURNING *`,
    params
  );
  return upd.rows[0];
};

const generateUniqueMemoNo = async (dbClient, shopId, direction) => {
  const prefix = direction === 'OUTWARD' ? 'APP-OUT-' : 'APP-IN-';
  const cntRes = await dbClient.query(
    `SELECT COUNT(*)::int AS c FROM approval_memos WHERE shop_id = $1 AND direction = $2`,
    [shopId, direction]
  );
  let seq = 1001 + Number(cntRes.rows[0]?.c || 0);
  for (let i = 0; i < 15; i++) {
    const candidate = `${prefix}${seq + i}`;
    const chk = await dbClient.query(
      `SELECT 1 FROM approval_memos WHERE shop_id = $1 AND memo_no = $2 LIMIT 1`,
      [shopId, candidate]
    );
    if (chk.rowCount === 0) return candidate;
  }
  return `${prefix}${Date.now().toString().slice(-6)}`;
};

const hydrateAndMaskMemos = async ({ shopId, user, memos = [], items = [], categoryFilter = 'ALL' }) => {
  const canSeeNames = isClientPiiAuthorized(user);
  const itemsByMemo = new Map();
  for (const row of items) {
    if (categoryFilter !== 'ALL' && String(row.category || '').toLowerCase() !== String(categoryFilter).toLowerCase()) {
      continue;
    }
    const lineState = computeApprovalLineState(row);
    const enrichedLine = {
      ...row,
      qty: lineState.qty,
      converted_qty: lineState.converted_qty,
      returned_qty: lineState.returned_qty,
      pending_qty: lineState.pending_qty,
      status: lineState.status,
    };
    if (!itemsByMemo.has(row.memo_id)) itemsByMemo.set(row.memo_id, []);
    itemsByMemo.get(row.memo_id).push(enrichedLine);
  }

  return memos
    .map((m) => {
      const memoItems = itemsByMemo.get(m.id) || [];
      if (categoryFilter !== 'ALL' && memoItems.length === 0) return null;

      const isOutward = m.direction === 'OUTWARD';
      const masked = applyAccountingClientMask({
        partyType: isOutward ? 'CLIENT' : 'VENDOR',
        clientId: m.client_id,
        clientCode: m.client_code || m.resolved_client_code || '',
        partyName: m.party_name,
        partyContact: m.party_contact,
        canSeeClientNames: canSeeNames,
      });

      const summary = computeApprovalMemoSummary(memoItems);
      return {
        ...m,
        party_name: masked.party_name,
        party_contact: masked.party_contact,
        client_code: masked.client_code || m.client_code || '',
        is_masked: masked.is_masked,
        pending_qty: memoItems.length > 0 ? summary.pending_qty : Number(m.pending_qty || 0),
        pending_value: memoItems.length > 0 ? summary.pending_value : Number(m.pending_value || 0),
        items: memoItems,
      };
    })
    .filter(Boolean);
};

export const listApprovalMemos = async (req, res) => {
  try {
    await ensureApprovalMemoTables();
    const shopId = req.shopId;
    const {
      direction = 'ALL',
      status = 'ALL',
      category = 'ALL',
      search = '',
      limit = 100,
    } = req.query;

    let sql = `
      SELECT m.*, sc.client_code AS resolved_client_code
      FROM approval_memos m
      LEFT JOIN shop_accounts sc ON sc.client_id = m.client_id AND sc.shop_id = m.shop_id
      WHERE m.shop_id = $1
    `;
    const params = [shopId];
    let idx = 2;

    const cleanDir = String(direction || 'ALL').toUpperCase();
    if (cleanDir === 'OUTWARD' || cleanDir === 'INWARD') {
      sql += ` AND m.direction = $${idx++}`;
      params.push(cleanDir);
    }

    const cleanStatus = String(status || 'ALL').toUpperCase();
    if (cleanStatus === 'OPEN') {
      sql += ` AND m.status IN ('PENDING_APPROVAL', 'PARTIAL')`;
    } else if (['PENDING_APPROVAL', 'PARTIAL', 'CONVERTED', 'RETURNED'].includes(cleanStatus)) {
      sql += ` AND m.status = $${idx++}`;
      params.push(cleanStatus);
    }

    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      sql += ` AND (
        m.memo_no ILIKE $${idx} OR
        m.party_name ILIKE $${idx} OR
        COALESCE(m.client_code, '') ILIKE $${idx} OR
        COALESCE(m.converted_ref, '') ILIKE $${idx} OR
        EXISTS (
          SELECT 1 FROM approval_memo_items mi
          WHERE mi.memo_id = m.id AND mi.shop_id = m.shop_id
            AND (mi.sku ILIKE $${idx} OR mi.item_name ILIKE $${idx})
        )
      )`;
      params.push(q);
      idx++;
    }

    sql += ` ORDER BY m.created_at DESC LIMIT $${idx}`;
    params.push(Math.min(250, parseInt(limit, 10) || 100));

    const memosRes = await query(sql, params);
    const memoIds = (memosRes.rows || []).map((r) => r.id);

    let itemsRows = [];
    if (memoIds.length > 0) {
      const itemsRes = await query(
        `SELECT ami.*, i.current_stock AS current_vault_stock, i.approval_reserved_qty AS item_reserved_qty
         FROM approval_memo_items ami
         LEFT JOIN inventory_items i ON i.id = ami.inventory_item_id AND i.shop_id = ami.shop_id
         WHERE ami.shop_id = $1 AND ami.memo_id = ANY($2::text[])
         ORDER BY ami.created_at ASC`,
        [shopId, memoIds]
      );
      itemsRows = itemsRes.rows || [];
    }

    const hydrated = await hydrateAndMaskMemos({
      shopId,
      user: req.user,
      memos: memosRes.rows || [],
      items: itemsRows,
      categoryFilter: category || 'ALL',
    });

    res.json({
      success: true,
      count: hydrated.length,
      memos: hydrated,
    });
  } catch (err) {
    console.error('[listApprovalMemos Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load approval memos', error: err.message });
  }
};

export const listPendingInwardApprovals = async (req, res) => {
  req.query = {
    ...req.query,
    direction: 'INWARD',
    status: 'OPEN',
  };
  return listApprovalMemos(req, res);
};

export const createApprovalMemo = async (req, res) => {
  const client = await getClient();
  try {
    await ensureApprovalMemoTables();
    const shopId = req.shopId;
    const actor = getAuditActor(req);
    const actorId = actor.id || req.user?.userId || 'staff';
    const {
      direction = 'OUTWARD',
      memo_no,
      memo_date,
      due_date = null,
      client_id = null,
      account_id = null,
      client_code = '',
      party_name = '',
      party_contact = '',
      party_gstin = '',
      items = [],
      notes = '',
      idempotency_key = '',
    } = req.body || {};

    const cleanDir = String(direction || 'OUTWARD').toUpperCase() === 'INWARD' ? 'INWARD' : 'OUTWARD';
    if (!hasMemoDirectionPermission({ user: req.user, direction: cleanDir, action: 'create' })) {
      return res.status(403).json({
        success: false,
        message: `Access denied: Missing permission to create ${cleanDir} approval memo.`,
      });
    }

    const rawLines = Array.isArray(items) ? items : [];
    if (rawLines.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one approval line item is required.' });
    }

    await client.query('BEGIN');
    await checkIdempotencyOrThrow(client, shopId, idempotency_key);

    let resolvedClientId = client_id ? Number(client_id) : null;
    let resolvedAccountId = account_id ? String(account_id).trim() : null;
    let resolvedClientCode = String(client_code || '').trim().toUpperCase();
    let resolvedPartyName = String(party_name || '').trim();
    let resolvedPartyContact = String(party_contact || '').trim();

    if (cleanDir === 'OUTWARD' && (resolvedClientId || resolvedAccountId || resolvedClientCode)) {
      const custRes = await client.query(
        `SELECT id AS account_id, client_id AS id, account_name AS full_name, mobile AS phone, client_code
         FROM shop_accounts
         WHERE shop_id = $1
           AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
           AND (
             ($2::int IS NOT NULL AND client_id = $2)
             OR ($3 <> '' AND id = $3)
             OR ($4 <> '' AND UPPER(COALESCE(client_code, '')) = UPPER($4))
           )
         LIMIT 1`,
        [shopId, resolvedClientId, resolvedAccountId || '', resolvedClientCode]
      );
      if (custRes.rowCount > 0) {
        resolvedClientId = custRes.rows[0].id ? Number(custRes.rows[0].id) : resolvedClientId;
        resolvedAccountId = custRes.rows[0].account_id || resolvedAccountId;
        resolvedPartyName = custRes.rows[0].full_name || resolvedPartyName;
        resolvedPartyContact = custRes.rows[0].phone || resolvedPartyContact;
        resolvedClientCode = custRes.rows[0].client_code || resolvedClientCode;
      }
    }

    if (!resolvedPartyName && resolvedClientCode) resolvedPartyName = resolvedClientCode;
    if (!resolvedPartyName) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: cleanDir === 'OUTWARD' ? 'Client / Buyer is required for Outward Approval.' : 'Supplier / Stone Vendor name is required for Inward Approval.',
      });
    }

    const finalMemoNo = String(memo_no || '').trim().toUpperCase() || (await generateUniqueMemoNo(client, shopId, cleanDir));
    const memoId = crypto.randomUUID();

    await client.query(
      `INSERT INTO approval_memos (
        id, shop_id, memo_no, direction, memo_date, due_date, party_type,
        client_id, account_id, client_code, party_name, party_contact, party_gstin,
        status, notes, created_by, created_by_id, created_by_name
      ) VALUES (
        $1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7,
        $8, $9, $10, $11, $12, $13,
        'PENDING_APPROVAL', $14, $15, $16, $17
      )`,
      [
        memoId,
        shopId,
        finalMemoNo,
        cleanDir,
        memo_date || null,
        due_date || null,
        cleanDir === 'OUTWARD' ? 'CLIENT' : 'VENDOR',
        resolvedClientId,
        resolvedAccountId,
        resolvedClientCode || null,
        resolvedPartyName,
        resolvedPartyContact,
        String(party_gstin || '').trim(),
        String(notes || '').trim(),
        actor.name || actorId,
        actor.id,
        actor.name,
      ]
    );

    const insertedLines = [];
    for (let idx = 0; idx < rawLines.length; idx++) {
      const line = rawLines[idx];
      const qty = round3(line.qty ?? line.quantity ?? 0);
      if (qty <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Line quantity must be greater than zero.' });
      }

      let invItem = null;
      if (line.inventory_item_id) {
        const invRes = await client.query(
          `SELECT * FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [line.inventory_item_id, shopId]
        );
        if (invRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ success: false, message: 'Referenced inventory item not found.' });
        }
        invItem = invRes.rows[0];
      }

      if (cleanDir === 'OUTWARD') {
        if (!invItem) {
          await client.query('ROLLBACK');
          return res.status(400).json({ success: false, message: 'Outward Approval requires selecting existing Jewellery, Stone, or Metal inventory items.' });
        }
        const avail = round3(invItem.current_stock || 0);
        if (avail < qty) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            success: false,
            message: `Insufficient unreserved stock for ${invItem.name} (${invItem.sku}). Available: ${avail}, Requested: ${qty}.`,
          });
        }
        const nextStock = round3(avail - qty);
        const nextReserved = round3(Number(invItem.approval_reserved_qty || 0) + qty);
        const nextStatus = computeInventoryApprovalStatus({
          currentStock: nextStock,
          minimumStock: invItem.minimum_stock,
          approvalReservedQty: nextReserved,
        });

        await client.query(
          `UPDATE inventory_items
           SET current_stock = $1,
               approval_reserved_qty = $2,
               status = $3,
               updated_by_id = $6,
               updated_by_name = $7,
               updated_at = NOW()
           WHERE id = $4 AND shop_id = $5`,
          [nextStock, nextReserved, nextStatus, invItem.id, shopId, actor.id, actor.name]
        );

        await client.query(
          `INSERT INTO stock_transactions (
             id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
             party_name, party_contact, client_id, invoice_no, payment_method,
             origin_type, origin_ref, notes, performed_by, created_by_id, created_by_name
           ) VALUES ($1,$2,$3,'APPROVAL_OUT',$4,$5,$6,$7,$8,$9,$10,'APPROVAL_MEMO','APPROVAL',$11,$12,$13,$14,$15)`,
          [
            `txn-app-out-${Date.now()}-${idx}`,
            shopId,
            invItem.id,
            qty,
            round2(line.unit_price ?? invItem.selling_price ?? 0),
            round2(qty * Number(line.unit_price ?? invItem.selling_price ?? 0)),
            resolvedPartyName,
            resolvedPartyContact,
            resolvedClientId,
            finalMemoNo,
            finalMemoNo,
            notes || `Outward Approval Memo ${finalMemoNo}`,
            actorId,
            actor.id,
            actor.name,
          ]
        );
      }

      const category = line.category || invItem?.category || 'Stones';
      const sku = String(line.sku || invItem?.sku || '').trim().toUpperCase();
      const itemName = String(line.item_name || invItem?.name || '').trim();
      if (!itemName) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Item name is required on every approval line.' });
      }

      const unitPrice = round2(
        line.unit_price ?? (cleanDir === 'OUTWARD' ? invItem?.selling_price : invItem?.cost_price) ?? 0
      );
      const sellingPrice = round2(line.selling_price ?? invItem?.selling_price ?? round2(unitPrice * 1.25));
      const grossWt = round3(line.gross_wt ?? invItem?.gross_weight ?? 0);
      const netWt = round3(line.net_wt ?? invItem?.net_weight ?? 0);
      const caratWt = round3(line.carat_wt ?? invItem?.carat_weight ?? 0);
      const unit = String(line.unit || invItem?.unit || 'pcs');
      const specsJson = {
        metal_type: line.metal_type ?? invItem?.metal_type ?? '',
        purity: line.purity ?? invItem?.purity ?? '',
        stone_type: line.stone_type ?? invItem?.stone_type ?? '',
        shape_cut: line.shape_cut ?? invItem?.shape_cut ?? '',
        color: line.color ?? invItem?.color ?? '',
        clarity: line.clarity ?? invItem?.clarity ?? '',
        lot_code: line.lot_code ?? invItem?.lot_code ?? '',
        lab_certificate_no: line.lab_certificate_no ?? invItem?.lab_certificate_no ?? '',
        hsn_code: line.hsn_code ?? invItem?.hsn_code ?? resolveHsnCode(category, itemName),
        vault_location: line.vault_location ?? invItem?.vault_location ?? 'MAIN_VAULT',
      };

      const lineId = crypto.randomUUID();
      const lineInsert = await client.query(
        `INSERT INTO approval_memo_items (
          id, shop_id, memo_id, direction, inventory_item_id, sku, item_name, category,
          qty, converted_qty, returned_qty, gross_wt, net_wt, carat_wt, unit,
          unit_price, selling_price, specs_json, status, created_by_id, created_by_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,0,$10,$11,$12,$13,$14,$15,$16::jsonb,'PENDING_APPROVAL',$17,$18)
        RETURNING *`,
        [
          lineId,
          shopId,
          memoId,
          cleanDir,
          invItem?.id || null,
          sku || null,
          itemName,
          category,
          qty,
          grossWt,
          netWt,
          caratWt,
          unit,
          unitPrice,
          sellingPrice,
          JSON.stringify(specsJson),
          actor.id,
          actor.name,
        ]
      );
      insertedLines.push(lineInsert.rows[0]);
    }

    const updatedMemo = await recomputeAndSaveMemoHeader(client, shopId, memoId);
    await recordActionLog(client, {
      shopId,
      memoId,
      actionType: cleanDir === 'OUTWARD' ? 'CREATE_OUT' : 'CREATE_IN',
      idempotencyKey: idempotency_key,
      targetRef: finalMemoNo,
      totalAmount: updatedMemo?.total_value || 0,
      payload: { line_count: insertedLines.length },
      actorId: actor.id,
      actorName: actor.name,
    });

    await client.query('COMMIT');

    const [maskedMemo] = await hydrateAndMaskMemos({
      shopId,
      user: req.user,
      memos: [updatedMemo],
      items: insertedLines,
    });

    res.status(201).json({
      success: true,
      message: `${cleanDir === 'OUTWARD' ? 'Approval Out' : 'Approval In'} memo ${finalMemoNo} recorded.`,
      memo: maskedMemo,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[createApprovalMemo Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to create approval memo',
    });
  } finally {
    client.release();
  }
};

export const convertOutwardMemoToSale = async (req, res) => {
  const client = await getClient();
  try {
    await ensureApprovalMemoTables();
    const shopId = req.shopId;
    const actor = getAuditActor(req);
    const actorId = actor.id || req.user?.userId || 'staff';
    const { id } = req.params;
    const {
      lines,
      gst_percent = 3,
      supply_type = 'INTRA',
      payment_method = 'CASH',
      paid_amount,
      invoice_no = '',
      party_gstin,
      notes = '',
      idempotency_key = '',
    } = req.body || {};

    if (!hasMemoDirectionPermission({ user: req.user, direction: 'OUTWARD', action: 'create' })) {
      return res.status(403).json({ success: false, message: 'Access denied: Missing Sale creation permission.' });
    }

    await client.query('BEGIN');
    await checkIdempotencyOrThrow(client, shopId, idempotency_key);

    const memoRes = await client.query(
      `SELECT * FROM approval_memos WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (memoRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Approval memo not found.' });
    }
    const memo = memoRes.rows[0];
    if (memo.direction !== 'OUTWARD') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Only Outward Approval memos can convert to Sale Invoice.' });
    }

    const dbLinesRes = await client.query(
      `SELECT * FROM approval_memo_items WHERE memo_id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    const dbLinesMap = new Map((dbLinesRes.rows || []).map((r) => [r.id, r]));

    const reqLines =
      Array.isArray(lines) && lines.length > 0
        ? lines
        : (dbLinesRes.rows || [])
            .map((r) => ({ memo_line_id: r.id, qty: computeApprovalLineState(r).pending_qty, unit_price: r.unit_price }))
            .filter((r) => r.qty > 0.0001);

    if (reqLines.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'No open pending items remaining on this approval memo.' });
    }

    const resolvedLines = [];
    for (const rl of reqLines) {
      const dbLine = dbLinesMap.get(rl.memo_line_id);
      if (!dbLine) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Selected memo item does not belong to this memo.' });
      }
      const state = computeApprovalLineState(dbLine);
      const reqQty = round3(rl.qty ?? state.pending_qty);
      if (reqQty <= 0 || reqQty > state.pending_qty + 0.0001) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Cannot convert ${reqQty} of ${dbLine.item_name}; pending approval balance is ${state.pending_qty}.`,
        });
      }
      const unitPrice = round2(rl.unit_price !== undefined ? rl.unit_price : dbLine.unit_price);
      resolvedLines.push({ dbLine, reqQty, unitPrice });
    }

    const finalInvoiceNo = String(invoice_no || '').trim().toUpperCase() || `INV-${Date.now().toString().slice(-6)}`;
    const gstPct = Math.max(0, Number(gst_percent || 0));
    const cleanSupply = String(supply_type || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA';
    const grossInvoiceTotal = resolvedLines.reduce((sum, l) => {
      const sub = round2(l.reqQty * l.unitPrice);
      return sum + sub + round2((sub * gstPct) / 100);
    }, 0);
    const totalPaid =
      paid_amount !== undefined && paid_amount !== null && paid_amount !== ''
        ? Math.max(0, Math.min(grossInvoiceTotal, Number(paid_amount)))
        : CREDIT_PAYMENT_METHODS.has(String(payment_method || '').toUpperCase().trim())
        ? 0
        : grossInvoiceTotal;

    const createdTxns = [];
    for (let idx = 0; idx < resolvedLines.length; idx++) {
      const { dbLine, reqQty, unitPrice } = resolvedLines[idx];

      let hsnCode = dbLine.specs_json?.hsn_code || resolveHsnCode(dbLine.category, dbLine.item_name);
      if (dbLine.inventory_item_id) {
        const invRes = await client.query(
          `SELECT id, current_stock, minimum_stock, approval_reserved_qty, hsn_code FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [dbLine.inventory_item_id, shopId]
        );
        if (invRes.rowCount > 0) {
          const inv = invRes.rows[0];
          hsnCode = hsnCode || inv.hsn_code;
          const nextReserved = Math.max(0, round3(Number(inv.approval_reserved_qty || 0) - reqQty));
          const nextStatus = computeInventoryApprovalStatus({
            currentStock: inv.current_stock,
            minimumStock: inv.minimum_stock,
            approvalReservedQty: nextReserved,
          });
          await client.query(
            `UPDATE inventory_items
             SET approval_reserved_qty = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
             WHERE id = $3 AND shop_id = $4`,
            [nextReserved, nextStatus, inv.id, shopId, actor.id, actor.name]
          );
        }
      }

      const taxable = round2(reqQty * unitPrice);
      const lineGross = taxable + round2((taxable * gstPct) / 100);
      const linePaid = grossInvoiceTotal > 0 ? round2((totalPaid * lineGross) / grossInvoiceTotal) : 0;
      const txnId = `txn-app-sale-${Date.now()}-${idx}`;

      const insTxn = await client.query(
        `INSERT INTO stock_transactions (
          id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
          party_name, party_contact, client_id, invoice_no, payment_method, gst_percent,
          supply_type, hsn_code, party_gstin, paid_amount, origin_type, origin_ref, notes, performed_by,
          created_by_id, created_by_name
        ) VALUES ($1,$2,$3,'SALE',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'APPROVAL',$17,$18,$19,$20,$21)
        RETURNING *`,
        [
          txnId,
          shopId,
          dbLine.inventory_item_id,
          reqQty,
          unitPrice,
          taxable,
          memo.party_name,
          memo.party_contact || '',
          memo.client_id || null,
          finalInvoiceNo,
          payment_method,
          gstPct,
          cleanSupply,
          hsnCode,
          String(party_gstin ?? memo.party_gstin ?? '').trim(),
          linePaid,
          memo.memo_no,
          notes || `Converted from Approval Out Memo ${memo.memo_no}`,
          actorId,
          actor.id,
          actor.name,
        ]
      );
      createdTxns.push(insTxn.rows[0]);

      const nextConverted = round3(Number(dbLine.converted_qty || 0) + reqQty);
      const nextState = computeApprovalLineState({
        qty: dbLine.qty,
        converted_qty: nextConverted,
        returned_qty: dbLine.returned_qty,
      });
      await client.query(
        `UPDATE approval_memo_items
         SET converted_qty = $1, status = $2, converted_txn_id = $3, converted_voucher_no = $4, updated_by_id = $7, updated_by_name = $8, updated_at = NOW()
         WHERE id = $5 AND shop_id = $6`,
        [nextConverted, nextState.status, txnId, finalInvoiceNo, dbLine.id, shopId, actor.id, actor.name]
      );
    }

    const updatedMemo = await recomputeAndSaveMemoHeader(client, shopId, id, finalInvoiceNo, actor);
    await recordActionLog(client, {
      shopId,
      memoId: id,
      actionType: 'CONVERT_SALE',
      idempotencyKey: idempotency_key,
      targetRef: finalInvoiceNo,
      totalAmount: grossInvoiceTotal,
      payload: { lines: resolvedLines.map((l) => ({ line_id: l.dbLine.id, qty: l.reqQty })) },
      actorId: actor.id,
      actorName: actor.name,
    });

    await client.query('COMMIT');

    await emitFmsDomainEvent({
      shopId,
      eventKey: `sale-app-${finalInvoiceNo}-${Date.now()}`,
      eventType: 'SALE_RECORDED',
      payload: {
        module_key: 'inventory',
        entity_type: 'SALE_INVOICE',
        entity_id: createdTxns[0]?.id || finalInvoiceNo,
        entity_ref: finalInvoiceNo,
        category: resolvedLines[0]?.dbLine?.category || 'Jewellery',
        origin_type: 'APPROVAL',
        value_amount: grossInvoiceTotal,
        weight_g: resolvedLines.reduce((s, l) => s + Number(l.dbLine.gross_wt || l.dbLine.carat_wt || l.reqQty), 0),
        title: `Approval Converted to Sale: ${finalInvoiceNo}`,
        summary: `From Memo ${memo.memo_no} • ${resolvedLines.length} item(s) • ₹${Math.round(grossInvoiceTotal).toLocaleString('en-IN')}`,
        deep_link: '/inventory?tab=SALES',
      },
      actor: req.user,
    }).catch(() => {});

    res.json({
      success: true,
      message: `Converted ${resolvedLines.length} line(s) from ${memo.memo_no} to Sale Invoice ${finalInvoiceNo}.`,
      invoice_no: finalInvoiceNo,
      memo: updatedMemo,
      transactions: createdTxns,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[convertOutwardMemoToSale Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to convert approval memo to sale',
    });
  } finally {
    client.release();
  }
};

export const convertInwardApprovalsToPurchase = async (req, res) => {
  const client = await getClient();
  try {
    await ensureApprovalMemoTables();
    const shopId = req.shopId;
    const actor = getAuditActor(req);
    const actorId = actor.id || req.user?.userId || 'staff';
    const memoIdParam = req.params?.id || null;
    const {
      lines,
      party_name,
      party_contact = '',
      party_gstin = '',
      invoice_no = '',
      gst_percent = 3,
      supply_type = 'INTRA',
      payment_method = 'Bank Transfer',
      paid_amount,
      notes = '',
      idempotency_key = '',
    } = req.body || {};

    if (!hasMemoDirectionPermission({ user: req.user, direction: 'INWARD', action: 'create' })) {
      return res.status(403).json({ success: false, message: 'Access denied: Missing Purchase creation permission.' });
    }

    await client.query('BEGIN');
    await checkIdempotencyOrThrow(client, shopId, idempotency_key);

    let reqLines = Array.isArray(lines) ? lines : [];
    if (reqLines.length === 0 && memoIdParam) {
      const mLines = await client.query(
        `SELECT * FROM approval_memo_items WHERE shop_id = $1 AND memo_id = $2 FOR UPDATE`,
        [shopId, memoIdParam]
      );
      reqLines = (mLines.rows || [])
        .map((r) => ({ memo_line_id: r.id, qty: computeApprovalLineState(r).pending_qty, unit_price: r.unit_price }))
        .filter((r) => r.qty > 0.0001);
    }

    if (reqLines.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Select at least one pending Approval In item/lot to convert.' });
    }

    const lineIds = Array.from(new Set(reqLines.map((l) => l.memo_line_id).filter(Boolean)));
    const dbLinesRes = await client.query(
      `SELECT ami.*, m.memo_no, m.party_name AS memo_party_name, m.party_contact AS memo_party_contact, m.party_gstin AS memo_party_gstin
       FROM approval_memo_items ami
       JOIN approval_memos m ON m.id = ami.memo_id AND m.shop_id = ami.shop_id
       WHERE ami.shop_id = $1 AND ami.id = ANY($2::text[])
       FOR UPDATE`,
      [shopId, lineIds]
    );
    const dbLinesMap = new Map((dbLinesRes.rows || []).map((r) => [r.id, r]));

    const resolvedLines = [];
    for (const rl of reqLines) {
      const dbLine = dbLinesMap.get(rl.memo_line_id);
      if (!dbLine) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Approval item not found in this shop.' });
      }
      if (dbLine.direction !== 'INWARD') {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Only Inward Approval memos can convert to Purchase.' });
      }
      const state = computeApprovalLineState(dbLine);
      const reqQty = round3(rl.qty ?? state.pending_qty);
      if (reqQty <= 0 || reqQty > state.pending_qty + 0.0001) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Cannot convert ${reqQty} of ${dbLine.item_name}; pending approval balance is ${state.pending_qty}.`,
        });
      }
      resolvedLines.push({
        dbLine,
        reqQty,
        unitPrice: round2(rl.unit_price !== undefined ? rl.unit_price : dbLine.unit_price),
        sellingPrice: round2(rl.selling_price !== undefined ? rl.selling_price : dbLine.selling_price),
        vaultLocation: String(rl.vault_location || dbLine.specs_json?.vault_location || 'MAIN_VAULT'),
      });
    }

    const finalInvoiceNo = String(invoice_no || '').trim().toUpperCase() || `PUR-${Date.now().toString().slice(-6)}`;
    const gstPct = Math.max(0, Number(gst_percent || 0));
    const cleanSupply = String(supply_type || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA';
    const grossTotal = resolvedLines.reduce((s, l) => {
      const sub = round2(l.reqQty * l.unitPrice);
      return s + sub + round2((sub * gstPct) / 100);
    }, 0);
    const totalPaid =
      paid_amount !== undefined && paid_amount !== null && paid_amount !== ''
        ? Math.max(0, Math.min(grossTotal, Number(paid_amount)))
        : CREDIT_PAYMENT_METHODS.has(String(payment_method || '').toUpperCase().trim())
        ? 0
        : grossTotal;

    const firstMemo = resolvedLines[0].dbLine;
    const resolvedVendor = String(party_name || firstMemo.memo_party_name || 'Supplier / Stone Vendor').trim();
    const resolvedVendorPhone = String(party_contact || firstMemo.memo_party_contact || '').trim();
    const resolvedVendorGstin = String(party_gstin || firstMemo.memo_party_gstin || '').trim();

    const touchedMemos = new Set();
    const createdTxns = [];

    for (let idx = 0; idx < resolvedLines.length; idx++) {
      const { dbLine, reqQty, unitPrice, sellingPrice, vaultLocation } = resolvedLines[idx];
      let invId = dbLine.inventory_item_id;
      const specs = dbLine.specs_json || {};
      const hsnCode = specs.hsn_code || resolveHsnCode(dbLine.category, dbLine.item_name);

      if (invId) {
        const invRes = await client.query(
          `SELECT id, current_stock, minimum_stock, approval_reserved_qty FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [invId, shopId]
        );
        if (invRes.rowCount > 0) {
          const inv = invRes.rows[0];
          const nextStock = round3(Number(inv.current_stock || 0) + reqQty);
          const nextStatus = computeInventoryApprovalStatus({
            currentStock: nextStock,
            minimumStock: inv.minimum_stock,
            approvalReservedQty: inv.approval_reserved_qty,
          });
          await client.query(
            `UPDATE inventory_items
             SET current_stock = $1,
                 cost_price = $2,
                 status = $3,
                 origin_type = 'PURCHASE',
                 origin_ref = $4,
                 updated_by_id = $7,
                 updated_by_name = $8,
                 updated_at = NOW()
             WHERE id = $5 AND shop_id = $6`,
            [nextStock, unitPrice, nextStatus, finalInvoiceNo, invId, shopId, actor.id, actor.name]
          );
        } else {
          invId = null;
        }
      }

      if (!invId) {
        invId = `item-${Date.now()}-${idx}`;
        const baseSku =
          String(dbLine.sku || '').trim().toUpperCase() ||
          `${dbLine.category === 'Jewellery' ? 'JWL' : 'STN'}-${Date.now().toString().slice(-5)}-${idx + 1}`;
        let finalSku = baseSku;
        const dupSku = await client.query(
          `SELECT 1 FROM inventory_items WHERE shop_id = $1 AND sku = $2 LIMIT 1`,
          [shopId, finalSku]
        );
        if (dupSku.rowCount > 0) {
          finalSku = `${baseSku}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
        }

        const isJewel = dbLine.category === 'Jewellery';
        const isStone = dbLine.category === 'Stones';
        const resolvedSell = sellingPrice > 0 ? sellingPrice : round2(unitPrice * 1.25);

        await client.query(
          `INSERT INTO inventory_items (
            id, shop_id, sku, name, category, description,
            cost_price, selling_price, current_stock, minimum_stock, unit, status,
            metal_type, purity, gross_weight, net_weight,
            stone_type, shape_cut, color, clarity, carat_weight, lab_certificate_no,
            lot_code, vault_location, hsn_code, origin_type, origin_ref, created_by_id, created_by_name
          ) VALUES (
            $1,$2,$3,$4,$5,$6,
            $7,$8,$9,1,$10,'IN_STOCK',
            $11,$12,$13,$14,
            $15,$16,$17,$18,$19,$20,
            $21,$22,$23,'PURCHASE',$24,$25,$26
          )`,
          [
            invId,
            shopId,
            finalSku,
            dbLine.item_name,
            dbLine.category || 'Stones',
            `Converted from Approval In ${dbLine.memo_no}`,
            unitPrice,
            resolvedSell,
            reqQty,
            dbLine.unit || 'pcs',
            isJewel ? specs.metal_type || null : null,
            isJewel ? specs.purity || null : null,
            isJewel && Number(dbLine.gross_wt) > 0 ? Number(dbLine.gross_wt) : null,
            isJewel && Number(dbLine.net_wt) > 0 ? Number(dbLine.net_wt) : null,
            isStone ? specs.stone_type || null : null,
            isStone ? specs.shape_cut || null : null,
            isStone ? specs.color || null : null,
            isStone ? specs.clarity || null : null,
            isStone && Number(dbLine.carat_wt) > 0 ? Number(dbLine.carat_wt) : null,
            isStone ? specs.lab_certificate_no || null : null,
            specs.lot_code ? String(specs.lot_code).toUpperCase().trim() : null,
            vaultLocation,
            hsnCode,
            finalInvoiceNo,
            actor.id,
            actor.name,
          ]
        );
      }

      const taxable = round2(reqQty * unitPrice);
      const lineGross = taxable + round2((taxable * gstPct) / 100);
      const linePaid = grossTotal > 0 ? round2((totalPaid * lineGross) / grossTotal) : 0;
      const txnId = `txn-app-pur-${Date.now()}-${idx}`;

      const txnIns = await client.query(
        `INSERT INTO stock_transactions (
          id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
          party_name, party_contact, party_gstin, invoice_no, payment_method, gst_percent,
          supply_type, hsn_code, paid_amount, origin_type, origin_ref, notes, performed_by,
          created_by_id, created_by_name
        ) VALUES ($1,$2,$3,'PURCHASE',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'PURCHASE',$16,$17,$18,$19,$20)
        RETURNING *`,
        [
          txnId,
          shopId,
          invId,
          reqQty,
          unitPrice,
          taxable,
          resolvedVendor,
          resolvedVendorPhone,
          resolvedVendorGstin,
          finalInvoiceNo,
          payment_method,
          gstPct,
          cleanSupply,
          hsnCode,
          linePaid,
          `${finalInvoiceNo} (${dbLine.memo_no})`,
          notes || `Converted from Approval In ${dbLine.memo_no}`,
          actorId,
          actor.id,
          actor.name,
        ]
      );
      createdTxns.push(txnIns.rows[0]);

      const nextConverted = round3(Number(dbLine.converted_qty || 0) + reqQty);
      const nextState = computeApprovalLineState({
        qty: dbLine.qty,
        converted_qty: nextConverted,
        returned_qty: dbLine.returned_qty,
      });

      await client.query(
        `UPDATE approval_memo_items
         SET inventory_item_id = $1,
             converted_qty = $2,
             status = $3,
             converted_txn_id = $4,
             converted_voucher_no = $5,
             updated_by_id = $8,
             updated_by_name = $9,
             updated_at = NOW()
         WHERE id = $6 AND shop_id = $7`,
        [invId, nextConverted, nextState.status, txnId, finalInvoiceNo, dbLine.id, shopId, actor.id, actor.name]
      );
      touchedMemos.add(dbLine.memo_id);
    }

    for (const mId of touchedMemos) {
      await recomputeAndSaveMemoHeader(client, shopId, mId, finalInvoiceNo, actor);
    }

    await recordActionLog(client, {
      shopId,
      memoId: firstMemo.memo_id,
      actionType: 'CONVERT_PURCHASE',
      idempotencyKey: idempotency_key,
      targetRef: finalInvoiceNo,
      totalAmount: grossTotal,
      payload: { memo_ids: Array.from(touchedMemos), lines: resolvedLines.map((l) => ({ line_id: l.dbLine.id, qty: l.reqQty })) },
      actorId: actor.id,
      actorName: actor.name,
    });

    await client.query('COMMIT');

    await emitFmsDomainEvent({
      shopId,
      eventKey: `pur-app-${finalInvoiceNo}-${Date.now()}`,
      eventType: 'INVENTORY_STOCK_IN',
      payload: {
        module_key: 'inventory',
        entity_type: 'INVENTORY_TXN',
        entity_id: createdTxns[0]?.id || finalInvoiceNo,
        entity_ref: finalInvoiceNo,
        category: resolvedLines[0]?.dbLine?.category || 'Stones',
        origin_type: 'PURCHASE',
        value_amount: grossTotal,
        weight_g: resolvedLines.reduce((s, l) => s + Number(l.dbLine.gross_wt || l.dbLine.carat_wt || l.reqQty), 0),
        title: `Approval In Converted to Purchase: ${finalInvoiceNo}`,
        summary: `${resolvedLines.length} item(s) • ₹${Math.round(grossTotal).toLocaleString('en-IN')}`,
        deep_link: '/inventory?tab=PURCHASE',
      },
      actor: req.user,
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Purchase Voucher ${finalInvoiceNo} created for ${resolvedLines.length} approval item(s) with origin_type = PURCHASE.`,
      invoice_no: finalInvoiceNo,
      transactions: createdTxns,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[convertInwardApprovalsToPurchase Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to convert approval items to purchase',
    });
  } finally {
    client.release();
  }
};

export const returnApprovalItems = async (req, res) => {
  const client = await getClient();
  try {
    await ensureApprovalMemoTables();
    const shopId = req.shopId;
    const actor = getAuditActor(req);
    const actorId = actor.id || req.user?.userId || 'staff';
    const memoIdParam = req.params?.id || req.body?.memo_id || null;
    const { lines, notes = '', idempotency_key = '' } = req.body || {};

    await client.query('BEGIN');
    await checkIdempotencyOrThrow(client, shopId, idempotency_key);

    let reqLines = Array.isArray(lines) ? lines : [];
    if (reqLines.length === 0 && memoIdParam) {
      const mLines = await client.query(
        `SELECT * FROM approval_memo_items WHERE shop_id = $1 AND memo_id = $2 FOR UPDATE`,
        [shopId, memoIdParam]
      );
      reqLines = (mLines.rows || [])
        .map((r) => ({ memo_line_id: r.id, qty: computeApprovalLineState(r).pending_qty }))
        .filter((r) => r.qty > 0.0001);
    }

    if (reqLines.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'No pending approval items selected to return.' });
    }

    const lineIds = Array.from(new Set(reqLines.map((l) => l.memo_line_id).filter(Boolean)));
    const dbLinesRes = await client.query(
      `SELECT ami.*, m.memo_no, m.party_name AS memo_party_name, m.party_contact AS memo_party_contact, m.client_id AS memo_client_id
       FROM approval_memo_items ami
       JOIN approval_memos m ON m.id = ami.memo_id AND m.shop_id = ami.shop_id
       WHERE ami.shop_id = $1 AND ami.id = ANY($2::text[])
       FOR UPDATE`,
      [shopId, lineIds]
    );
    const dbLinesMap = new Map((dbLinesRes.rows || []).map((r) => [r.id, r]));

    const resolvedLines = [];
    for (const rl of reqLines) {
      const dbLine = dbLinesMap.get(rl.memo_line_id);
      if (!dbLine) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Approval item not found.' });
      }
      if (!hasMemoDirectionPermission({ user: req.user, direction: dbLine.direction, action: 'update' })) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, message: 'Access denied for returning approval items.' });
      }
      const state = computeApprovalLineState(dbLine);
      const reqQty = round3(rl.qty ?? state.pending_qty);
      if (reqQty <= 0 || reqQty > state.pending_qty + 0.0001) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Cannot return ${reqQty} of ${dbLine.item_name}; pending balance is ${state.pending_qty}.`,
        });
      }
      resolvedLines.push({ dbLine, reqQty });
    }

    const touchedMemos = new Set();
    for (let idx = 0; idx < resolvedLines.length; idx++) {
      const { dbLine, reqQty } = resolvedLines[idx];

      if (dbLine.direction === 'OUTWARD' && dbLine.inventory_item_id) {
        const invRes = await client.query(
          `SELECT id, current_stock, minimum_stock, approval_reserved_qty FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [dbLine.inventory_item_id, shopId]
        );
        if (invRes.rowCount > 0) {
          const inv = invRes.rows[0];
          const nextStock = round3(Number(inv.current_stock || 0) + reqQty);
          const nextReserved = Math.max(0, round3(Number(inv.approval_reserved_qty || 0) - reqQty));
          const nextStatus = computeInventoryApprovalStatus({
            currentStock: nextStock,
            minimumStock: inv.minimum_stock,
            approvalReservedQty: nextReserved,
          });
          await client.query(
            `UPDATE inventory_items
             SET current_stock = $1,
                 approval_reserved_qty = $2,
                 status = $3,
                 updated_by_id = $6,
                 updated_by_name = $7,
                 updated_at = NOW()
             WHERE id = $4 AND shop_id = $5`,
            [nextStock, nextReserved, nextStatus, inv.id, shopId, actor.id, actor.name]
          );

          await client.query(
            `INSERT INTO stock_transactions (
               id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
               party_name, party_contact, client_id, invoice_no, payment_method,
               origin_type, origin_ref, notes, performed_by, created_by_id, created_by_name
             ) VALUES ($1,$2,$3,'APPROVAL_RETURN',$4,$5,$6,$7,$8,$9,$10,'APPROVAL_RETURN','APPROVAL',$11,$12,$13,$14,$15)`,
            [
              `txn-app-ret-${Date.now()}-${idx}`,
              shopId,
              inv.id,
              reqQty,
              round2(dbLine.unit_price || 0),
              round2(reqQty * Number(dbLine.unit_price || 0)),
              dbLine.memo_party_name,
              dbLine.memo_party_contact || '',
              dbLine.memo_client_id || null,
              dbLine.memo_no,
              dbLine.memo_no,
              notes || `Returned from Approval Out ${dbLine.memo_no}`,
              actorId,
              actor.id,
              actor.name,
            ]
          );
        }
      }

      const nextReturned = round3(Number(dbLine.returned_qty || 0) + reqQty);
      const nextState = computeApprovalLineState({
        qty: dbLine.qty,
        converted_qty: dbLine.converted_qty,
        returned_qty: nextReturned,
      });

      await client.query(
        `UPDATE approval_memo_items
         SET returned_qty = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
         WHERE id = $3 AND shop_id = $4`,
        [nextReturned, nextState.status, dbLine.id, shopId, actor.id, actor.name]
      );
      touchedMemos.add(dbLine.memo_id);
    }

    for (const mId of touchedMemos) {
      await recomputeAndSaveMemoHeader(client, shopId, mId, null, actor);
    }

    const firstLine = resolvedLines[0].dbLine;
    await recordActionLog(client, {
      shopId,
      memoId: firstLine.memo_id,
      actionType: firstLine.direction === 'OUTWARD' ? 'RETURN_OUT' : 'RETURN_IN',
      idempotencyKey: idempotency_key,
      targetRef: firstLine.memo_no,
      payload: { memo_ids: Array.from(touchedMemos), lines: resolvedLines.map((l) => ({ line_id: l.dbLine.id, qty: l.reqQty })) },
      actorId: actor.id,
      actorName: actor.name,
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      message:
        firstLine.direction === 'OUTWARD'
          ? `Restored ${resolvedLines.length} item(s) back to vault stock.`
          : `Closed ${resolvedLines.length} unmatched Approval In item(s) as Returned (no purchase bill created).`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[returnApprovalItems Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to return approval items',
    });
  } finally {
    client.release();
  }
};
