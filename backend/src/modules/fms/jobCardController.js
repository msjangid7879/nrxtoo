import crypto from 'crypto';
import { query, getClient } from '../../database/db.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { ensureDesignRequestTables } from '../inventory/designRequestsController.js';
import { ensureProductionTables } from '../production/productionController.js';

let jobCardTablesEnsured = false;
let jobCardEnsurePromise = null;

const sendStoneControllerError = (res, err, logTag, fallbackMessage) => {
  console.error(`[${logTag} Error]:`, err);
  const pgCode = String(err?.code || '');
  if (pgCode === '23505') {
    return res.status(409).json({
      success: false,
      message: 'A duplicate voucher or transaction reference occurred. Please retry.',
    });
  }
  if (pgCode === '22001' || pgCode === '23502' || pgCode === '23503' || pgCode === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Invalid stone issue/return target or reference.',
    });
  }
  const status = Number(err?.statusCode || 500);
  const msg = status < 500 && err?.message ? err.message : fallbackMessage;
  return res.status(status).json({ success: false, message: msg });
};

export const ensureJobCardTables = async () => {
  if (jobCardTablesEnsured) return;
  if (jobCardEnsurePromise) return jobCardEnsurePromise;

  jobCardEnsurePromise = (async () => {
    await ensureProductionTables();
    await ensureDesignRequestTables();

    await query(`
      CREATE TABLE IF NOT EXISTS job_cards (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        flow_run_id VARCHAR(36) NOT NULL,
        job_card_no VARCHAR(40) NOT NULL,
        order_no VARCHAR(60),
        sku VARCHAR(80),
        design_no VARCHAR(80),
        priority VARCHAR(30) DEFAULT 'Normal',
        due_date DATE,
        target_pcs INTEGER DEFAULT 1,
        metal_type VARCHAR(60) DEFAULT 'Gold',
        purity_touch VARCHAR(60) DEFAULT '22K (916)',
        allowed_loss_pct NUMERIC(5,2) DEFAULT 2.50,
        qc_status VARCHAR(30) DEFAULT 'PENDING',
        qc_by VARCHAR(120),
        qc_remarks TEXT,
        qc_photo_url TEXT,
        qc_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(shop_id, flow_run_id)
      )
    `);
    await query(`ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS qc_photo_url TEXT`);
    await query(`
      CREATE TABLE IF NOT EXISTS job_card_vouchers (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        voucher_no VARCHAR(40) NOT NULL,
        voucher_type VARCHAR(20) NOT NULL,
        flow_run_id VARCHAR(80),
        job_card_id VARCHAR(36),
        target_mode VARCHAR(20) DEFAULT 'JOB_CARD',
        target_type VARCHAR(20) DEFAULT 'JOB_CARD',
        design_request_id VARCHAR(36),
        dr_no VARCHAR(40),
        stage_id VARCHAR(80),
        stage_name VARCHAR(120),
        worker_name VARCHAR(150),
        location VARCHAR(120),
        labour_rate NUMERIC(12,2) DEFAULT 0,
        labour_amt NUMERIC(12,2) DEFAULT 0,
        created_by VARCHAR(120),
        remarks TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS job_card_materials (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        voucher_id VARCHAR(36) NOT NULL REFERENCES job_card_vouchers(id) ON DELETE CASCADE,
        flow_run_id VARCHAR(80),
        job_card_id VARCHAR(36),
        target_mode VARCHAR(20) DEFAULT 'JOB_CARD',
        target_type VARCHAR(20) DEFAULT 'JOB_CARD',
        design_request_id VARCHAR(36),
        dr_no VARCHAR(40),
        stage_id VARCHAR(80),
        inventory_item_id VARCHAR(36),
        item_name VARCHAR(180),
        material_type VARCHAR(30) NOT NULL DEFAULT 'METAL',
        action VARCHAR(20) NOT NULL DEFAULT 'ISSUE',
        pcs INTEGER DEFAULT 0,
        gross_wt NUMERIC(12,3) DEFAULT 0,
        net_wt NUMERIC(12,3) DEFAULT 0,
        fine_wt NUMERIC(12,3) DEFAULT 0,
        stone_wt_ct NUMERIC(12,3) DEFAULT 0,
        scrap_wt NUMERIC(12,3) DEFAULT 0,
        dust_wt NUMERIC(12,3) DEFAULT 0,
        rej_pcs INTEGER DEFAULT 0,
        rej_wt NUMERIC(12,3) DEFAULT 0,
        rate NUMERIC(12,2) DEFAULT 0,
        amount NUMERIC(12,2) DEFAULT 0,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await query(`ALTER TABLE job_card_vouchers ALTER COLUMN flow_run_id TYPE VARCHAR(80)`);
    await query(`ALTER TABLE job_card_vouchers ALTER COLUMN flow_run_id DROP NOT NULL`);
    await query(`ALTER TABLE job_card_vouchers ADD COLUMN IF NOT EXISTS job_card_id VARCHAR(36)`);
    await query(`ALTER TABLE job_card_vouchers ADD COLUMN IF NOT EXISTS target_mode VARCHAR(20) DEFAULT 'JOB_CARD'`);
    await query(`ALTER TABLE job_card_vouchers ADD COLUMN IF NOT EXISTS target_type VARCHAR(20) DEFAULT 'JOB_CARD'`);
    await query(`ALTER TABLE job_card_vouchers ADD COLUMN IF NOT EXISTS design_request_id VARCHAR(36)`);
    await query(`ALTER TABLE job_card_vouchers ADD COLUMN IF NOT EXISTS dr_no VARCHAR(40)`);

    await query(`ALTER TABLE job_card_materials ALTER COLUMN flow_run_id TYPE VARCHAR(80)`);
    await query(`ALTER TABLE job_card_materials ALTER COLUMN flow_run_id DROP NOT NULL`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS job_card_id VARCHAR(36)`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS target_mode VARCHAR(20) DEFAULT 'JOB_CARD'`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS target_type VARCHAR(20) DEFAULT 'JOB_CARD'`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS design_request_id VARCHAR(36)`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS dr_no VARCHAR(40)`);

    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS target_mode VARCHAR(20) DEFAULT 'JOB_CARD'`);
    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS design_request_id VARCHAR(36)`);
    await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS dr_no VARCHAR(40)`);

    await query(`CREATE INDEX IF NOT EXISTS idx_jcm_shop_dr ON job_card_materials (shop_id, design_request_id, material_type)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_st_txn_shop_dr ON stock_transactions (shop_id, design_request_id)`);
    await ensureAuditColumnsForTables(['job_cards', 'job_card_vouchers', 'job_card_materials', 'inventory_items', 'stock_transactions', 'production_jobs']);
    jobCardTablesEnsured = true;
  })();

  try {
    await jobCardEnsurePromise;
  } catch (err) {
    jobCardEnsurePromise = null;
    throw err;
  }
};

export const getJobCardByRun = async (req, res) => {
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;

    let jcRes = await query(
      `SELECT * FROM job_cards WHERE shop_id = $1 AND flow_run_id = $2`,
      [shopId, runId]
    );
    if (jcRes.rowCount === 0) {
      const jcNo = `JC-${Date.now().toString().slice(-5)}`;
      const actor = getAuditActor(req);
      jcRes = await query(
        `INSERT INTO job_cards (id, shop_id, flow_run_id, job_card_no, created_by_id, created_by_name)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [crypto.randomUUID(), shopId, runId, jcNo, actor.id, actor.name]
      );
    }

    const vouchersRes = await query(
      `SELECT * FROM job_card_vouchers WHERE shop_id = $1 AND flow_run_id = $2 ORDER BY created_at DESC`,
      [shopId, runId]
    );
    const materialsRes = await query(
      `SELECT * FROM job_card_materials WHERE shop_id = $1 AND flow_run_id = $2 ORDER BY created_at ASC`,
      [shopId, runId]
    );

    const materials = materialsRes.rows || [];
    const vouchers = vouchersRes.rows || [];

    const issuedWt = materials
      .filter((m) => m.action === 'ISSUE')
      .reduce((s, m) => s + Number(m.gross_wt || 0), 0);
    const returnedWt = materials
      .filter((m) => m.action === 'RETURN')
      .reduce((s, m) => s + Number(m.gross_wt || 0), 0);
    const scrapDustWt = materials
      .reduce((s, m) => s + Number(m.scrap_wt || 0) + Number(m.dust_wt || 0), 0);
    const netLossWt = Math.max(0, issuedWt - (returnedWt + scrapDustWt));
    const netLossPct = issuedWt > 0 ? Number(((netLossWt / issuedWt) * 100).toFixed(2)) : 0;
    const labourAmt = vouchers.reduce((s, v) => s + Number(v.labour_amt || 0), 0);

    res.json({
      success: true,
      job_card: jcRes.rows[0],
      vouchers,
      materials,
      summary: {
        issued_wt: Number(issuedWt.toFixed(3)),
        returned_wt: Number(returnedWt.toFixed(3)),
        scrap_dust_wt: Number(scrapDustWt.toFixed(3)),
        net_loss_wt: Number(netLossWt.toFixed(3)),
        net_loss_pct: netLossPct,
        labour_amt: Number(labourAmt.toFixed(2)),
      },
    });
  } catch (err) {
    console.error('[getJobCardByRun Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load job card', error: err.message });
  }
};

export const updateJobCardMeta = async (req, res) => {
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;
    const { order_no, sku, design_no, priority, due_date, target_pcs, metal_type, purity_touch, allowed_loss_pct } = req.body || {};

    const actor = getAuditActor(req);
    const updated = await query(
      `UPDATE job_cards
       SET order_no = COALESCE($1, order_no),
           sku = COALESCE($2, sku),
           design_no = COALESCE($3, design_no),
           priority = COALESCE($4, priority),
           due_date = COALESCE($5, due_date),
           target_pcs = COALESCE($6, target_pcs),
           metal_type = COALESCE($7, metal_type),
           purity_touch = COALESCE($8, purity_touch),
           allowed_loss_pct = COALESCE($9, allowed_loss_pct),
           updated_by_id = $10,
           updated_by_name = $11,
           updated_at = NOW()
       WHERE shop_id = $10 AND flow_run_id = $11
       RETURNING *`,
      [
        order_no ?? null,
        sku ?? null,
        design_no ?? null,
        priority ?? null,
        due_date || null,
        target_pcs ? Number(target_pcs) : null,
        metal_type ?? null,
        purity_touch ?? null,
        allowed_loss_pct !== undefined ? Number(allowed_loss_pct) : null,
        shopId,
        runId,
      ]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Job card not found' });
    }
    res.json({ success: true, job_card: updated.rows[0] });
  } catch (err) {
    console.error('[updateJobCardMeta Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update job card', error: err.message });
  }
};

export const issueJobCardMaterial = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;
    const {
      stage_id = '',
      stage_name = '',
      worker_name = '',
      location = 'Workshop',
      remarks = '',
      items = [],
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one material to issue.' });
    }

    await client.query('BEGIN');
    const actor = getAuditActor(req);
    const voucherId = crypto.randomUUID();
    const voucherNo = `VR-ISS-${Date.now().toString().slice(-5)}`;

    const jcRes = await client.query(`SELECT job_card_no FROM job_cards WHERE shop_id = $1 AND flow_run_id = $2`, [shopId, runId]);
    const jcNo = jcRes.rows[0]?.job_card_no || runId;

    await client.query(
      `INSERT INTO job_card_vouchers (id, shop_id, voucher_no, voucher_type, flow_run_id, stage_id, stage_name, worker_name, location, created_by, created_by_id, created_by_name, remarks)
       VALUES ($1, $2, $3, 'ISSUE', $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [voucherId, shopId, voucherNo, runId, stage_id, stage_name, worker_name, location, actor.name || req.user?.full_name || 'Staff', actor.id, actor.name, remarks]
    );

    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const invId = it.inventory_item_id || null;
      const qtyToDeduct = Number(it.gross_wt || it.pcs || 0);

      if (invId && qtyToDeduct > 0) {
        const invRes = await client.query(
          `SELECT id, name, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [invId, shopId]
        );
        if (invRes.rowCount > 0) {
          const cur = Number(invRes.rows[0].current_stock || 0);
          const next = Math.max(0, cur - qtyToDeduct);
          await client.query(
            `UPDATE inventory_items SET current_stock = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
            [next, invId, shopId, actor.id, actor.name]
          );
          await client.query(
            `INSERT INTO stock_transactions (id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount, party_name, invoice_no, notes, performed_by, created_by_id, created_by_name)
             VALUES ($1, $2, $3, 'SALE', $4, 0, 0, $5, $6, $7, $8, $9, $10)`,
            [
              `txn-jc-iss-${Date.now()}-${idx}`,
              shopId,
              invId,
              qtyToDeduct,
              worker_name || 'Karigar',
              `${jcNo} / ${voucherNo}`,
              `Issued to ${stage_name || 'Stage'}`,
              actor.id || req.user?.userId || null,
              actor.id,
              actor.name,
            ]
          );
        }
      }

      await client.query(
        `INSERT INTO job_card_materials (
          id, shop_id, voucher_id, flow_run_id, stage_id, inventory_item_id, item_name, material_type, action,
          pcs, gross_wt, net_wt, fine_wt, stone_wt_ct, rate, amount
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ISSUE', $9, $10, $11, $12, $13, $14, $15)`,
        [
          crypto.randomUUID(),
          shopId,
          voucherId,
          runId,
          stage_id,
          invId,
          it.item_name || 'Material',
          it.material_type || 'METAL',
          Number(it.pcs || 0),
          Number(it.gross_wt || 0),
          Number(it.net_wt || it.gross_wt || 0),
          Number(it.fine_wt || 0),
          Number(it.stone_wt_ct || 0),
          Number(it.rate || 0),
          Number(it.amount || 0),
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, voucher_no: voucherNo });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[issueJobCardMaterial Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to issue material', error: err.message });
  } finally {
    client.release();
  }
};

export const returnJobCardMaterial = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;
    const {
      stage_id = '',
      stage_name = '',
      worker_name = '',
      labour_rate = 0,
      labour_amt = 0,
      remarks = '',
      pcs = 0,
      gross_wt = 0,
      net_wt = 0,
      scrap_wt = 0,
      dust_wt = 0,
      rej_pcs = 0,
      rej_wt = 0,
      stone_wt_ct = 0,
      material_type = 'METAL',
      inventory_item_id = null,
      item_name = 'Returned Piece',
    } = req.body || {};

    await client.query('BEGIN');
    const actor = getAuditActor(req);
    const voucherId = crypto.randomUUID();
    const voucherNo = `VR-RET-${Date.now().toString().slice(-5)}`;

    await client.query(
      `INSERT INTO job_card_vouchers (id, shop_id, voucher_no, voucher_type, flow_run_id, stage_id, stage_name, worker_name, labour_rate, labour_amt, created_by, created_by_id, created_by_name, remarks)
       VALUES ($1, $2, $3, 'RETURN', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        voucherId,
        shopId,
        voucherNo,
        runId,
        stage_id,
        stage_name,
        worker_name,
        Number(labour_rate || 0),
        Number(labour_amt || 0),
        actor.name || req.user?.full_name || 'Staff',
        actor.id,
        actor.name,
        remarks,
      ]
    );

    await client.query(
      `INSERT INTO job_card_materials (
        id, shop_id, voucher_id, flow_run_id, stage_id, inventory_item_id, item_name, material_type, action,
        pcs, gross_wt, net_wt, stone_wt_ct, scrap_wt, dust_wt, rej_pcs, rej_wt
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'RETURN', $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        crypto.randomUUID(),
        shopId,
        voucherId,
        runId,
        stage_id,
        inventory_item_id,
        item_name,
        material_type,
        Number(pcs || 0),
        Number(gross_wt || 0),
        Number(net_wt || gross_wt || 0),
        Number(stone_wt_ct || 0),
        Number(scrap_wt || 0),
        Number(dust_wt || 0),
        Number(rej_pcs || 0),
        Number(rej_wt || 0),
      ]
    );

    // Keep the job card pinned to its defined stage so re-issuing targets that defined process automatically
    if (stage_name) {
      try {
        const jobRes = await client.query(
          `SELECT id, process_sequence FROM production_jobs WHERE id = $1 AND shop_id = $2`,
          [runId, shopId]
        );
        if (jobRes.rowCount > 0) {
          const seq = Array.isArray(jobRes.rows[0].process_sequence) ? jobRes.rows[0].process_sequence : [];
          const stageIdx = seq.findIndex((c) => String(c).toUpperCase() === String(stage_name).toUpperCase());
          if (stageIdx >= 0) {
            await client.query(
              `UPDATE production_jobs SET current_process_idx = $1, status = 'IN_PROGRESS', stage_updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
              [stageIdx, runId, shopId]
            );
          }
        }
      } catch (_syncErr) {
        // Ignore if run is an FMS flow_run rather than production_jobs
      }
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, voucher_no: voucherNo });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[returnJobCardMaterial Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record return', error: err.message });
  } finally {
    client.release();
  }
};

export const recordJobCardQc = async (req, res) => {
  try {
    await ensureJobCardTables();
    const { runId } = req.params;
    const { qc_status = 'PASS', qc_remarks = '', qc_photo_url = '' } = req.body || {};
    const actor = getAuditActor(req);
    const updated = await query(
      `UPDATE job_cards
       SET qc_status = $1, qc_by = $2, qc_remarks = $3, qc_photo_url = COALESCE(NULLIF($4, ''), qc_photo_url), qc_at = NOW(),
           updated_by_id = $7, updated_by_name = $8, updated_at = NOW()
       WHERE shop_id = $5 AND flow_run_id = $6
       RETURNING *`,
      [String(qc_status), actor.name || req.user?.full_name || 'QC Staff', String(qc_remarks), String(qc_photo_url || ''), req.shopId, runId, actor.id, actor.name]
    );
    res.json({ success: true, job_card: updated.rows[0] });
  } catch (err) {
    console.error('[recordJobCardQc Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record QC', error: err.message });
  }
};

const checkProductionAccess = async (req, res) => {
  const shopRes = await query(`SELECT is_manufacturing_enabled FROM shops WHERE id = $1`, [req.shopId]);
  if (!shopRes.rows[0]?.is_manufacturing_enabled) {
    res.status(403).json({ success: false, message: 'Manufacturing module is disabled for this shop.' });
    return false;
  }
  const modRes = await query(
    `SELECT is_enabled FROM shop_modules WHERE shop_id = $1 AND module_key = 'production'`,
    [req.shopId]
  );
  if (!modRes.rows[0]?.is_enabled) {
    res.status(403).json({ success: false, message: 'Production module is disabled for this shop.' });
    return false;
  }
  const user = req.user || {};
  if (user.role === 'ADMIN' || user.hr_level === 'DIRECTOR') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.some((p) => String(p).startsWith('production:')) && !perms.includes('production:view')) {
    res.status(403).json({ success: false, message: 'Forbidden: Production permission required.' });
    return false;
  }
  return true;
};

const resolvePerformedByUserId = (req) => {
  const uid = req.user?.userId ? String(req.user.userId).trim() : '';
  if (!uid || uid.length > 36 || uid.startsWith('fam-') || req.user?.type === 'family') {
    return null;
  }
  return uid;
};

const resolveStoneTarget = async ({
  shopId,
  target_mode,
  target_type,
  job_id,
  job_card_id,
  job_no,
  design_request_id,
  dr_no,
}) => {
  const explicitMode = String(target_mode || target_type || '').trim().toUpperCase();
  const isNpd =
    explicitMode === 'NPD' ||
    (!explicitMode && Boolean(design_request_id || dr_no) && !job_id && !job_card_id);

  if (isNpd) {
    const cleanId = String(design_request_id || '').trim();
    const cleanDrNo = String(dr_no || '').trim();
    if (!cleanId && !cleanDrNo) {
      return { errorStatus: 400, errorMessage: 'Select a valid NPD Design Request (DR#).' };
    }
    const drRes = await query(
      `SELECT id, request_no, title, current_stage, rework_count
       FROM design_requests
       WHERE shop_id = $1 AND (id = $2 OR ($3 <> '' AND UPPER(TRIM(request_no)) = UPPER(TRIM($3))))
       LIMIT 1`,
      [shopId, cleanId || '__none__', cleanDrNo]
    );
    if (drRes.rowCount === 0) {
      return { errorStatus: 404, errorMessage: 'Selected NPD Design Request not found in this shop.' };
    }
    const dr = drRes.rows[0];
    return {
      targetMode: 'NPD',
      targetType: 'NPD',
      runId: null,
      jobCardId: null,
      designRequestId: dr.id,
      drNo: dr.request_no,
      drRow: dr,
      refLabel: dr.request_no,
    };
  }

  const rawJobId = String(job_id || job_card_id || '').trim();
  const rawJobNo = String(job_no || '').trim();
  if (!rawJobNo && !rawJobId) {
    return { errorStatus: 400, errorMessage: 'Job Card or Design Request target and Stone item are required.' };
  }
  return {
    targetMode: 'JOB_CARD',
    targetType: 'JOB_CARD',
    runId: (rawJobId || rawJobNo).slice(0, 80),
    jobCardId: rawJobId ? rawJobId.slice(0, 36) : null,
    designRequestId: null,
    drNo: null,
    drRow: null,
    refLabel: rawJobNo || rawJobId,
  };
};

export const issueStoneToJobCard = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const {
      target_mode,
      target_type,
      job_id,
      job_card_id,
      job_no,
      design_request_id,
      dr_no,
      process_code = 'ST',
      worker_name = '',
      inventory_item_id,
      pcs = 1,
      carat_wt = 0,
      material_type = 'STONE',
      remarks = '',
    } = req.body || {};

    const explicitMode = String(target_mode || target_type || '').trim().toUpperCase();
    const requestedTargetMode =
      explicitMode === 'NPD' || (!explicitMode && Boolean(design_request_id || dr_no) && !job_id && !job_card_id)
        ? 'NPD'
        : 'JOB_CARD';

    if (requestedTargetMode !== 'NPD') {
      if (!(await checkProductionAccess(req, res))) return;
    }

    if (!inventory_item_id) {
      return res.status(400).json({ success: false, message: 'Stone item is required.' });
    }

    const target = await resolveStoneTarget({
      shopId,
      target_mode: requestedTargetMode,
      target_type: requestedTargetMode,
      job_id,
      job_card_id,
      job_no,
      design_request_id,
      dr_no,
    });
    if (target.errorStatus) {
      return res.status(target.errorStatus).json({ success: false, message: target.errorMessage });
    }

    const qtyPcs = Number(pcs || 0);
    const qtyCt = Number(carat_wt || 0);
    if (!Number.isFinite(qtyPcs) || qtyPcs <= 0) {
      return res.status(400).json({ success: false, message: 'Pcs must be greater than zero.' });
    }

    await client.query('BEGIN');
    const actor = getAuditActor(req);
    const performedBy = resolvePerformedByUserId(req);
    const invRes = await client.query(
      `SELECT id, name, sku, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [inventory_item_id, shopId]
    );
    if (invRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Stone item not found in this shop.' });
    }
    const inv = invRes.rows[0];
    const avail = Number(inv.current_stock || 0);
    if (qtyPcs > avail) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: `Insufficient stock! Available: ${avail}` });
    }

    const nextStock = avail - qtyPcs;
    await client.query(
      `UPDATE inventory_items SET current_stock = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
      [nextStock, inventory_item_id, shopId, actor.id, actor.name]
    );

    const voucherId = crypto.randomUUID();
    const voucherNo = `VR-ST-ISS-${Date.now().toString().slice(-5)}`;
    const resolvedProcessCode = process_code || (target.targetMode === 'NPD' ? 'STONE_DEPT' : 'ST');

    await client.query(
      `INSERT INTO stock_transactions (
         id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
         party_name, invoice_no, notes, performed_by, target_mode, design_request_id, dr_no,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,'PRODUCTION_ISSUE',$4,0,0,$5,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13)`,
      [
        crypto.randomUUID(),
        shopId,
        inventory_item_id,
        qtyPcs,
        worker_name || (target.targetMode === 'NPD' ? 'Stone Dept (NPD)' : 'Karigar'),
        `${target.refLabel} / ${voucherNo}`,
        remarks || `Issued to ${resolvedProcessCode}`,
        performedBy,
        target.targetMode,
        target.designRequestId,
        target.drNo,
        actor.id,
        actor.name,
      ]
    );

    await client.query(
      `INSERT INTO job_card_vouchers (
         id, shop_id, voucher_no, voucher_type, flow_run_id, job_card_id, target_mode, target_type, design_request_id, dr_no,
         stage_name, worker_name, created_by, created_by_id, created_by_name, updated_by_id, updated_by_name, remarks
       ) VALUES ($1,$2,$3,'ISSUE',$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13,$14)`,
      [
        voucherId,
        shopId,
        voucherNo,
        target.runId,
        target.jobCardId,
        target.targetMode,
        target.designRequestId,
        target.drNo,
        resolvedProcessCode,
        worker_name,
        actor.name || req.user?.full_name || 'Staff',
        actor.id,
        actor.name,
        remarks,
      ]
    );

    await client.query(
      `INSERT INTO job_card_materials (
         id, shop_id, voucher_id, flow_run_id, job_card_id, target_mode, target_type, design_request_id, dr_no,
         stage_id, inventory_item_id, item_name, material_type, action, pcs, gross_wt, net_wt, stone_wt_ct,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,'ISSUE',$13,$14,$15,$16,$17,$18,$17,$18)`,
      [
        crypto.randomUUID(),
        shopId,
        voucherId,
        target.runId,
        target.jobCardId,
        target.targetMode,
        target.designRequestId,
        target.drNo,
        resolvedProcessCode,
        inventory_item_id,
        inv.name,
        material_type,
        qtyPcs,
        material_type === 'STONE' ? 0 : qtyCt,
        material_type === 'STONE' ? 0 : qtyCt,
        material_type === 'STONE' ? qtyCt : 0,
        actor.id,
        actor.name,
      ]
    );

    if (target.targetMode === 'NPD' && target.designRequestId) {
      await client.query(
        `INSERT INTO design_request_history (
           id, shop_id, request_id, action_type, from_stage, to_stage, assignee_name, rework_cycle, remarks,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES ($1,$2,$3,'STONE_ISSUED',$4,$4,$5,$6,$7,$8,$9,$8,$9)`,
        [
          crypto.randomUUID(),
          shopId,
          target.designRequestId,
          target.drRow?.current_stage || 'STONE_DEPT',
          worker_name || actor.name || null,
          Number(target.drRow?.rework_count || 0),
          `Issued ${qtyPcs} pcs (${qtyCt.toFixed(3)} ct) of ${inv.name} (${voucherNo})${remarks ? ` — ${remarks}` : ''}`,
          actor.id,
          actor.name,
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      voucher_no: voucherNo,
      new_stock: nextStock,
      target_mode: target.targetMode,
      target_type: target.targetType,
      job_card_id: target.jobCardId,
      design_request_id: target.designRequestId,
      dr_no: target.drNo,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return sendStoneControllerError(res, err, 'issueStoneToJobCard', 'Failed to issue stone right now.');
  } finally {
    client.release();
  }
};

export const returnStoneFromJobCard = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const {
      target_mode,
      target_type,
      job_id,
      job_card_id,
      job_no,
      design_request_id,
      dr_no,
      process_code = 'ST',
      worker_name = '',
      inventory_item_id,
      return_pcs = 0,
      return_ct = 0,
      used_pcs = 0,
      break_pcs = 0,
      lost_pcs = 0,
      material_type = 'STONE',
      remarks = '',
    } = req.body || {};

    const explicitMode = String(target_mode || target_type || '').trim().toUpperCase();
    const requestedTargetMode =
      explicitMode === 'NPD' || (!explicitMode && Boolean(design_request_id || dr_no) && !job_id && !job_card_id)
        ? 'NPD'
        : 'JOB_CARD';

    if (requestedTargetMode !== 'NPD') {
      if (!(await checkProductionAccess(req, res))) return;
    }

    if (!inventory_item_id) {
      return res.status(400).json({ success: false, message: 'Stone item is required.' });
    }

    const target = await resolveStoneTarget({
      shopId,
      target_mode: requestedTargetMode,
      target_type: requestedTargetMode,
      job_id,
      job_card_id,
      job_no,
      design_request_id,
      dr_no,
    });
    if (target.errorStatus) {
      return res.status(target.errorStatus).json({ success: false, message: target.errorMessage });
    }

    await client.query('BEGIN');
    const invRes = await client.query(
      `SELECT id, name, current_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [inventory_item_id, shopId]
    );
    if (invRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Stone item not found in this shop.' });
    }
    const inv = invRes.rows[0];
    const retPcs = Number(return_pcs || 0);
    const retCt = Number(return_ct || 0);
    const usedPcsNum = Number(used_pcs || 0);
    const breakPcsNum = Number(break_pcs || 0);
    const lostPcsNum = Number(lost_pcs || 0);
    const totalReconciled = retPcs + usedPcsNum + breakPcsNum + lostPcsNum;
    const resolvedProcessCode = process_code || (target.targetMode === 'NPD' ? 'STONE_DEPT' : 'ST');

    if (totalReconciled <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Enter at least one return, used, break, or lost quantity.' });
    }

    const balRes =
      target.targetMode === 'NPD'
        ? await client.query(
            `SELECT action, COALESCE(SUM(pcs), 0)::int AS total_pcs
             FROM job_card_materials
             WHERE shop_id = $1
               AND inventory_item_id = $2
               AND (
                 design_request_id = $3
                 OR ($4 <> '' AND UPPER(COALESCE(dr_no, '')) = UPPER($4))
                 OR flow_run_id = $5
               )
             GROUP BY action`,
            [
              shopId,
              inventory_item_id,
              target.designRequestId,
              target.drNo || '',
              `NPD:${target.designRequestId}`,
            ]
          )
        : await client.query(
            `SELECT action, COALESCE(SUM(pcs), 0)::int AS total_pcs
             FROM job_card_materials
             WHERE shop_id = $1
               AND inventory_item_id = $2
               AND UPPER(COALESCE(NULLIF(target_mode, ''), NULLIF(target_type, ''), 'JOB_CARD')) = 'JOB_CARD'
               AND (flow_run_id = $3 OR job_card_id = $4)
             GROUP BY action`,
            [shopId, inventory_item_id, target.runId, target.jobCardId || target.runId]
          );

    let issuedTotal = 0;
    let closedTotal = 0;
    (balRes.rows || []).forEach((r) => {
      if (r.action === 'ISSUE') issuedTotal += Number(r.total_pcs || 0);
      else if (['RETURN', 'USED', 'BREAK', 'LOST'].includes(r.action)) closedTotal += Number(r.total_pcs || 0);
    });
    const openBalance = Math.max(0, issuedTotal - closedTotal);

    if (issuedTotal <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message:
          target.targetMode === 'NPD'
            ? `No stones of this item were issued to ${target.drNo}.`
            : 'No stones of this item were issued to this Job Card.',
      });
    }
    if (totalReconciled > openBalance) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Total reconciled (${totalReconciled} pcs) exceeds open balance (${openBalance} pcs).`,
      });
    }

    const stRetActor = getAuditActor(req);
    const performedBy = resolvePerformedByUserId(req);
    if (retPcs > 0) {
      const nextStock = Number(inv.current_stock || 0) + retPcs;
      await client.query(
        `UPDATE inventory_items SET current_stock = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
        [nextStock, inventory_item_id, shopId, stRetActor.id, stRetActor.name]
      );
      await client.query(
        `INSERT INTO stock_transactions (
           id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
           party_name, invoice_no, notes, performed_by, target_mode, design_request_id, dr_no,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES ($1,$2,$3,'PRODUCTION_RETURN',$4,0,0,$5,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13)`,
        [
          crypto.randomUUID(),
          shopId,
          inventory_item_id,
          retPcs,
          worker_name || (target.targetMode === 'NPD' ? 'Stone Dept (NPD)' : 'Karigar'),
          target.refLabel,
          remarks || 'Unused stone return',
          performedBy,
          target.targetMode,
          target.designRequestId,
          target.drNo,
          stRetActor.id,
          stRetActor.name,
        ]
      );
    }

    const voucherId = crypto.randomUUID();
    const voucherNo = `VR-ST-RET-${Date.now().toString().slice(-5)}`;

    await client.query(
      `INSERT INTO job_card_vouchers (
         id, shop_id, voucher_no, voucher_type, flow_run_id, job_card_id, target_mode, target_type, design_request_id, dr_no,
         stage_name, worker_name, created_by, created_by_id, created_by_name, updated_by_id, updated_by_name, remarks
       ) VALUES ($1,$2,$3,'RETURN',$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$12,$13,$14)`,
      [
        voucherId,
        shopId,
        voucherNo,
        target.runId,
        target.jobCardId,
        target.targetMode,
        target.designRequestId,
        target.drNo,
        resolvedProcessCode,
        worker_name,
        stRetActor.name || req.user?.full_name || 'Staff',
        stRetActor.id,
        stRetActor.name,
        remarks,
      ]
    );

    const actions = [
      { action: 'RETURN', pcs: retPcs, ct: retCt },
      { action: 'USED', pcs: usedPcsNum, ct: 0 },
      { action: 'BREAK', pcs: breakPcsNum, ct: 0 },
      { action: 'LOST', pcs: lostPcsNum, ct: 0 },
    ];
    for (const a of actions) {
      if (a.pcs > 0 || a.ct > 0) {
        await client.query(
          `INSERT INTO job_card_materials (
             id, shop_id, voucher_id, flow_run_id, job_card_id, target_mode, target_type, design_request_id, dr_no,
             stage_id, inventory_item_id, item_name, material_type, action, pcs, gross_wt, net_wt, stone_wt_ct,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$18,$19)`,
          [
            crypto.randomUUID(),
            shopId,
            voucherId,
            target.runId,
            target.jobCardId,
            target.targetMode,
            target.designRequestId,
            target.drNo,
            resolvedProcessCode,
            inventory_item_id,
            inv.name,
            material_type,
            a.action,
            a.pcs,
            material_type === 'STONE' ? 0 : a.ct,
            material_type === 'STONE' ? 0 : a.ct,
            material_type === 'STONE' ? a.ct : 0,
            stRetActor.id,
            stRetActor.name,
          ]
        );
      }
    }

    if (target.targetMode === 'NPD' && target.designRequestId) {
      await client.query(
        `INSERT INTO design_request_history (
           id, shop_id, request_id, action_type, from_stage, to_stage, assignee_name, rework_cycle, remarks,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES ($1,$2,$3,'STONE_RETURNED',$4,$4,$5,$6,$7,$8,$9,$8,$9)`,
        [
          crypto.randomUUID(),
          shopId,
          target.designRequestId,
          target.drRow?.current_stage || 'STONE_DEPT',
          worker_name || stRetActor.name || null,
          Number(target.drRow?.rework_count || 0),
          `Stone reconciliation for ${inv.name} (${voucherNo}): Return ${retPcs}, Used ${usedPcsNum}, Break ${breakPcsNum}, Lost ${lostPcsNum}${remarks ? ` — ${remarks}` : ''}`,
          stRetActor.id,
          stRetActor.name,
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      voucher_no: voucherNo,
      target_mode: target.targetMode,
      target_type: target.targetType,
      job_card_id: target.jobCardId,
      design_request_id: target.designRequestId,
      dr_no: target.drNo,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return sendStoneControllerError(res, err, 'returnStoneFromJobCard', 'Failed to return stone right now.');
  } finally {
    client.release();
  }
};

export const getJobCardStoneRegister = async (req, res) => {
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;

    const filterType = String(req.query.type || 'STONE').toUpperCase();
    const filterTarget = String(req.query.target_mode || req.query.target_type || 'ALL').toUpperCase();
    const filterDrId = String(req.query.design_request_id || '').trim();

    if (!(filterTarget === 'NPD' && filterDrId)) {
      if (!(await checkProductionAccess(req, res))) return;
    }

    const typeClause =
      filterType === 'METAL_COMPONENT'
        ? `m.material_type IN ('METAL', 'COMPONENT')`
        : `m.material_type = 'STONE'`;

    const params = [shopId];
    let extraWhere = '';
    if (filterTarget === 'NPD') {
      extraWhere += ` AND UPPER(COALESCE(NULLIF(m.target_mode, ''), NULLIF(m.target_type, ''), 'JOB_CARD')) = 'NPD'`;
    } else if (filterTarget === 'JOB_CARD') {
      extraWhere += ` AND UPPER(COALESCE(NULLIF(m.target_mode, ''), NULLIF(m.target_type, ''), 'JOB_CARD')) = 'JOB_CARD'`;
    }
    if (filterDrId) {
      params.push(filterDrId);
      extraWhere += ` AND m.design_request_id = $${params.length}`;
    }

    const matsRes = await query(
      `SELECT m.*,
              v.voucher_no, v.worker_name, v.stage_name,
              j.job_no,
              dr.request_no AS joined_dr_no,
              dr.title AS dr_title
       FROM job_card_materials m
       LEFT JOIN job_card_vouchers v ON v.id = m.voucher_id
       LEFT JOIN production_jobs j ON j.id = m.flow_run_id
       LEFT JOIN design_requests dr ON dr.id = m.design_request_id AND dr.shop_id = m.shop_id
       WHERE m.shop_id = $1 AND ${typeClause}${extraWhere}
       ORDER BY m.created_at DESC`,
      params
    );

    const map = {};
    (matsRes.rows || []).forEach((m) => {
      const rawMode = String(m.target_mode || m.target_type || '').toUpperCase();
      const targetMode = rawMode === 'NPD' || m.design_request_id ? 'NPD' : 'JOB_CARD';
      const resolvedDrNo = m.dr_no || m.joined_dr_no || null;
      const refNo =
        targetMode === 'NPD'
          ? resolvedDrNo || String(m.flow_run_id || '').replace(/^NPD:/, '')
          : m.job_no || m.job_card_id || m.flow_run_id;
      const key =
        targetMode === 'NPD'
          ? `NPD::${m.design_request_id || refNo}::${m.inventory_item_id || m.item_name}`
          : `JC::${refNo}::${m.inventory_item_id || m.item_name}`;
      if (!map[key]) {
        map[key] = {
          key,
          target_mode: targetMode,
          target_type: targetMode,
          issued_to_label: targetMode === 'NPD' ? 'NPD' : 'Job Card',
          job_card_id: targetMode === 'JOB_CARD' ? m.job_card_id || m.flow_run_id || null : null,
          design_request_id: m.design_request_id || null,
          dr_no: resolvedDrNo,
          dr_title: m.dr_title || null,
          flow_run_id: m.flow_run_id || null,
          job_no: refNo,
          item_id: m.inventory_item_id,
          stone_name: m.item_name,
          worker_name: m.worker_name || '—',
          issued_pcs: 0,
          issued_ct: 0,
          returned_pcs: 0,
          returned_ct: 0,
          used_pcs: 0,
          break_pcs: 0,
          lost_pcs: 0,
          created_by_name: m.created_by_name || null,
          updated_by_name: m.updated_by_name || null,
          created_at: m.created_at || null,
          updated_at: m.updated_at || null,
        };
      }
      const r = map[key];
      if (!r.created_by_name && m.created_by_name) r.created_by_name = m.created_by_name;
      if (m.updated_by_name) r.updated_by_name = m.updated_by_name;
      if (m.updated_at) r.updated_at = m.updated_at;
      if (m.action === 'ISSUE') {
        r.issued_pcs += Number(m.pcs || 0);
        r.issued_ct += Number(m.stone_wt_ct || 0);
      } else if (m.action === 'RETURN') {
        r.returned_pcs += Number(m.pcs || 0);
        r.returned_ct += Number(m.stone_wt_ct || 0);
      } else if (m.action === 'USED') {
        r.used_pcs += Number(m.pcs || 0);
      } else if (m.action === 'BREAK') {
        r.break_pcs += Number(m.pcs || 0);
      } else if (m.action === 'LOST') {
        r.lost_pcs += Number(m.pcs || 0);
      }
    });

    const rows = Object.values(map).map((r) => ({
      ...r,
      pending_pcs: Math.max(0, r.issued_pcs - (r.returned_pcs + r.used_pcs + r.break_pcs + r.lost_pcs)),
    }));

    res.json({ success: true, rows });
  } catch (err) {
    return sendStoneControllerError(res, err, 'getJobCardStoneRegister', 'Failed to load stone register.');
  }
};
