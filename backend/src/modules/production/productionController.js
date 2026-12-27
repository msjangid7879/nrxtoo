import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureSkuBomTables, upsertSharedSkuBomRecord } from '../inventory/skuBomController.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { emitFmsDomainEvent, findMatchingApprovalRules } from '../fms/fmsAutomationService.js';
import {
  computeNextSequentialOrderNo,
  ensureExtendedOrderTables,
  saveJewelleryOrder,
} from '../orders/ordersController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let productionTablesEnsured = false;

const DEFAULT_PROCESSES = [
  { code: 'BG', name: 'Bagging / Issue', sequence_order: 1, allowed_loss_pct: 0.5, requires_qc: false, default_labour_rate: 0 },
  { code: 'CAD', name: 'CAD Design', sequence_order: 2, allowed_loss_pct: 0, requires_qc: true, default_labour_rate: 250 },
  { code: 'CPX', name: 'CAM / Wax', sequence_order: 3, allowed_loss_pct: 0.5, requires_qc: false, default_labour_rate: 150 },
  { code: 'CA', name: 'Casting', sequence_order: 4, allowed_loss_pct: 2.0, requires_qc: false, default_labour_rate: 300 },
  { code: 'FL', name: 'Filing & Pre-Polish', sequence_order: 5, allowed_loss_pct: 2.5, requires_qc: false, default_labour_rate: 350 },
  { code: 'GH', name: 'Ghat / Assembly', sequence_order: 6, allowed_loss_pct: 1.5, requires_qc: false, default_labour_rate: 400 },
  { code: 'ST', name: 'Stone Setting', sequence_order: 7, allowed_loss_pct: 0.5, requires_qc: true, default_labour_rate: 500 },
  { code: 'FP', name: 'Final Polish', sequence_order: 8, allowed_loss_pct: 1.0, requires_qc: false, default_labour_rate: 200 },
  { code: 'RH', name: 'Rhodium / Plating', sequence_order: 9, allowed_loss_pct: 0, requires_qc: false, default_labour_rate: 150 },
  { code: 'QC', name: 'Final QC Gate', sequence_order: 10, allowed_loss_pct: 0, requires_qc: true, default_labour_rate: 0 },
];

export const ensureProductionTables = async () => {
  if (productionTablesEnsured) return;
  await ensureSkuBomTables();
  await query(`
    CREATE TABLE IF NOT EXISTS production_processes (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      code VARCHAR(20) NOT NULL,
      name VARCHAR(120) NOT NULL,
      sequence_order INTEGER DEFAULT 1,
      allowed_loss_pct NUMERIC(5,2) DEFAULT 1.0,
      requires_qc BOOLEAN DEFAULT FALSE,
      default_labour_rate NUMERIC(12,2) DEFAULT 0,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, code)
    )
  `);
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
      category VARCHAR(80),
      default_process_ids JSONB DEFAULT '[]'::jsonb,
      stone_bom JSONB DEFAULT '[]'::jsonb,
      component_bom JSONB DEFAULT '[]'::jsonb,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, sku)
    )
  `);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS fine_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS wastage_pct NUMERIC(5,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS labour_rate NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS category VARCHAR(80)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
  await query(`
    CREATE TABLE IF NOT EXISTS production_orders (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      order_no VARCHAR(40) NOT NULL,
      order_date DATE DEFAULT CURRENT_DATE,
      order_type VARCHAR(40) DEFAULT 'Client Order',
      client_name VARCHAR(150),
      ref_no VARCHAR(80),
      del_date DATE,
      prod_date DATE,
      remarks TEXT,
      status VARCHAR(40) DEFAULT 'PENDING',
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_order_items (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      order_id VARCHAR(36) NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
      sku VARCHAR(80) NOT NULL,
      item_name VARCHAR(180),
      metal VARCHAR(60),
      fineness VARCHAR(40),
      color VARCHAR(40),
      size VARCHAR(40),
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      pcs INTEGER DEFAULT 1,
      assigned_pcs INTEGER DEFAULT 0,
      order_remarks TEXT,
      stone_bom JSONB DEFAULT '[]'::jsonb,
      component_bom JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_jobs (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      job_no VARCHAR(40) NOT NULL,
      order_id VARCHAR(36) REFERENCES production_orders(id) ON DELETE SET NULL,
      order_item_id VARCHAR(36) REFERENCES production_order_items(id) ON DELETE SET NULL,
      order_no VARCHAR(40),
      order_date DATE,
      client_name VARCHAR(150),
      ref_no VARCHAR(80),
      sku VARCHAR(80),
      item_name VARCHAR(180),
      metal VARCHAR(60),
      color VARCHAR(40),
      size VARCHAR(40),
      ord_pcs INTEGER DEFAULT 1,
      job_pcs INTEGER DEFAULT 1,
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      is_repair BOOLEAN DEFAULT FALSE,
      process_sequence JSONB DEFAULT '[]'::jsonb,
      current_process_idx INTEGER DEFAULT 0,
      prod_date DATE DEFAULT CURRENT_DATE,
      del_date DATE,
      jlot_no VARCHAR(60),
      remarks TEXT,
      status VARCHAR(40) DEFAULT 'IN_PROGRESS',
      qc_status VARCHAR(30) DEFAULT 'PENDING',
      job_id VARCHAR(36),
      job_no VARCHAR(40),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_wip_routes (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      job_id VARCHAR(36) NOT NULL,
      job_no VARCHAR(40) NOT NULL,
      stage_code VARCHAR(40) NOT NULL,
      karigar_name VARCHAR(150) NOT NULL,
      department VARCHAR(120) DEFAULT '',
      issued_wt NUMERIC(12,3) DEFAULT 0,
      returned_wt NUMERIC(12,3) DEFAULT 0,
      pending_wt NUMERIC(12,3) DEFAULT 0,
      pending_pcs NUMERIC(12,2) DEFAULT 0,
      status VARCHAR(30) DEFAULT 'IN_PROGRESS',
      started_at TIMESTAMP DEFAULT NOW(),
      completed_at TIMESTAMP,
      notes TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_loss_refinery_batches (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      batch_no VARCHAR(60) NOT NULL,
      job_id VARCHAR(36),
      job_no VARCHAR(40),
      batch_type VARCHAR(40) NOT NULL,
      karigar_name VARCHAR(150),
      melting_loss_wt NUMERIC(12,3) DEFAULT 0,
      ghat_wastage_wt NUMERIC(12,3) DEFAULT 0,
      breakage_wt NUMERIC(12,3) DEFAULT 0,
      scrap_sent_wt NUMERIC(12,3) DEFAULT 0,
      tested_touch_pct NUMERIC(6,2) DEFAULT 99.5,
      recovered_fine_wt NUMERIC(12,3) DEFAULT 0,
      target_bucket VARCHAR(40) DEFAULT 'Metals & Components',
      inventory_item_id VARCHAR(36),
      notes TEXT,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS current_karigar VARCHAR(150)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS stage_updated_at TIMESTAMP`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(`
    CREATE TABLE IF NOT EXISTS production_job_sequences (
      shop_id VARCHAR(36) PRIMARY KEY,
      job_number_start INTEGER NOT NULL DEFAULT 1,
      last_job_number INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  productionTablesEnsured = true;
};

const normalizeNumericJobStr = (raw) => String(raw ?? '').replace(/^JOB-/i, '').trim();

const computeJobSequenceState = async (shopId, dbExec = query) => {
  const seqRes = await dbExec(
    `SELECT job_number_start, last_job_number FROM production_job_sequences WHERE shop_id = $1`,
    [shopId]
  );
  const start = Number(seqRes.rows[0]?.job_number_start || 1);
  const last = Number(seqRes.rows[0]?.last_job_number || 0);

  const jobsRes = await dbExec(`SELECT job_no FROM production_jobs WHERE shop_id = $1`, [shopId]);
  const usedNumbers = new Set();
  for (const r of jobsRes.rows || []) {
    const clean = normalizeNumericJobStr(r.job_no);
    if (/^\d+$/.test(clean)) {
      usedNumbers.add(parseInt(clean, 10));
    }
  }

  let candidate = Math.max(start, last + 1);
  while (usedNumbers.has(candidate)) {
    candidate += 1;
  }

  return {
    job_number_start: start,
    last_job_number: last,
    next_job_number: candidate,
    usedNumbers,
  };
};

const ensureShopDefaultProcesses = async (shopId) => {
  await ensureProductionTables();
  const existing = await query(`SELECT id FROM production_processes WHERE shop_id = $1 LIMIT 1`, [shopId]);
  if (existing.rowCount === 0) {
    for (const p of DEFAULT_PROCESSES) {
      await query(
        `INSERT INTO production_processes (id, shop_id, code, name, sequence_order, allowed_loss_pct, requires_qc, default_labour_rate)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (shop_id, code) DO NOTHING`,
        [crypto.randomUUID(), shopId, p.code, p.name, p.sequence_order, p.allowed_loss_pct, p.requires_qc, p.default_labour_rate]
      );
    }
  }
};

export const getProductionOverview = async (req, res) => {
  try {
    await ensureExtendedOrderTables();
    await ensureShopDefaultProcesses(req.shopId);
    const shopId = req.shopId;

    const [procRes, bomRes, ordRes, ordItemsRes, jobsRes, wipRes, refRes, ordSeqInfo] = await Promise.all([
      query(`SELECT * FROM production_processes WHERE shop_id = $1 ORDER BY sequence_order ASC, code ASC`, [shopId]),
      query(`SELECT * FROM production_sku_boms WHERE shop_id = $1 ORDER BY updated_at DESC`, [shopId]),
      query(`SELECT * FROM production_orders WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM production_order_items WHERE shop_id = $1 ORDER BY line_no ASC, created_at DESC`, [shopId]),
      query(`SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM production_wip_routes WHERE shop_id = $1 ORDER BY updated_at DESC LIMIT 200`, [shopId]),
      query(`SELECT * FROM production_loss_refinery_batches WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 200`, [shopId]),
      computeNextSequentialOrderNo(shopId),
    ]);

    const seqState = await computeJobSequenceState(shopId);
    const canSeeNames = isClientPiiAuthorized(req.user);
    const bomBySku = new Map();
    for (const b of bomRes.rows || []) {
      bomBySku.set(String(b.sku || '').toUpperCase().trim(), b);
    }
    const jobsWithSkuMedia = (jobsRes.rows || []).map((j) => {
      const matchedBom = bomBySku.get(String(j.sku || '').toUpperCase().trim());
      return maskClientNameForRole(
        {
          ...j,
          sku_images: Array.isArray(matchedBom?.images) ? matchedBom.images : [],
        },
        canSeeNames
      );
    });

    res.json({
      success: true,
      can_view_names: canSeeNames,
      processes: procRes.rows || [],
      boms: (bomRes.rows || []).map((b) => maskClientNameForRole(b, canSeeNames)),
      orders: (ordRes.rows || []).map((o) => maskClientNameForRole(o, canSeeNames)),
      order_items: (ordItemsRes.rows || []).map((oi) => maskClientNameForRole(oi, canSeeNames)),
      jobs: jobsWithSkuMedia,
      wip_routes: wipRes.rows || [],
      loss_refinery: refRes.rows || [],
      job_sequence: {
        job_number_start: seqState.job_number_start,
        last_job_number: seqState.last_job_number,
        next_job_number: seqState.next_job_number,
      },
      next_order_no: ordSeqInfo.orderNo,
    });
  } catch (err) {
    console.error('[getProductionOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load production overview', error: err.message });
  }
};

export const upsertProcess = async (req, res) => {
  try {
    await ensureProductionTables();
    await ensureAuditColumnsForTables(['production_processes']);
    const actor = getAuditActor(req);
    const { id, code, name, sequence_order = 1, allowed_loss_pct = 1.0, requires_qc = false, default_labour_rate = 0, is_active = true } = req.body || {};
    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Process code and name are required.' });
    }
    const cleanCode = String(code).trim().toUpperCase();
    const rowId = id || crypto.randomUUID();
    const saved = await query(
      `INSERT INTO production_processes (id, shop_id, code, name, sequence_order, allowed_loss_pct, requires_qc, default_labour_rate, is_active, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (shop_id, code)
       DO UPDATE SET name = EXCLUDED.name, sequence_order = EXCLUDED.sequence_order, allowed_loss_pct = EXCLUDED.allowed_loss_pct,
                     requires_qc = EXCLUDED.requires_qc, default_labour_rate = EXCLUDED.default_labour_rate, is_active = EXCLUDED.is_active,
                     updated_by_id = EXCLUDED.created_by_id, updated_by_name = EXCLUDED.created_by_name, updated_at = NOW()
       RETURNING *`,
      [rowId, req.shopId, cleanCode, String(name).trim(), Number(sequence_order), Number(allowed_loss_pct), Boolean(requires_qc), Number(default_labour_rate), Boolean(is_active), actor.id, actor.name]
    );
    res.json({ success: true, process: saved.rows[0] });
  } catch (err) {
    console.error('[upsertProcess Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save process', error: err.message });
  }
};

export const upsertSkuBom = async (req, res) => {
  try {
    await ensureProductionTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const bom = await upsertSharedSkuBomRecord({ shopId: req.shopId, body: req.body || {}, user: req.user });
    res.json({ success: true, bom: maskClientNameForRole(bom, canSeeNames) });
  } catch (err) {
    if (err.message === 'SKU is required.') {
      return res.status(400).json({ success: false, message: err.message });
    }
    console.error('[upsertSkuBom Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save SKU BOM', error: err.message });
  }
};

export const createProductionOrder = async (req, res) => {
  try {
    const result = await saveJewelleryOrder({
      shopId: req.shopId,
      body: { source_module: 'production', ...(req.body || {}) },
      orderId: null,
      user: req.user,
    });
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    console.error('[createProductionOrder Error]:', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Failed to create order' });
  }
};

export const updateJobNumberSequence = async (req, res) => {
  try {
    await ensureProductionTables();
    const shopId = req.shopId;
    const rawStart = req.body?.job_number_start;
    const parsedStart = parseInt(String(rawStart ?? '').trim(), 10);

    if (!Number.isFinite(parsedStart) || parsedStart < 1) {
      return res.status(400).json({
        success: false,
        message: 'Start Job From must be a positive integer (1 or greater).',
      });
    }

    const seqState = await computeJobSequenceState(shopId);
    if (seqState.usedNumbers.has(parsedStart)) {
      let nextUnused = parsedStart + 1;
      while (seqState.usedNumbers.has(nextUnused)) {
        nextUnused += 1;
      }
      return res.status(409).json({
        success: false,
        message: `Job number ${parsedStart} is already used in this shop. Enter an unused number or use ${nextUnused}.`,
        next_unused: nextUnused,
      });
    }

    await query(
      `INSERT INTO production_job_sequences (shop_id, job_number_start, last_job_number, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (shop_id) DO UPDATE SET
         job_number_start = EXCLUDED.job_number_start,
         last_job_number = CASE
           WHEN production_job_sequences.last_job_number < EXCLUDED.job_number_start THEN EXCLUDED.job_number_start - 1
           ELSE production_job_sequences.last_job_number
         END,
         updated_at = NOW()`,
      [shopId, parsedStart, parsedStart - 1]
    );

    const updatedSeq = await computeJobSequenceState(shopId);
    res.json({
      success: true,
      job_sequence: {
        job_number_start: updatedSeq.job_number_start,
        last_job_number: updatedSeq.last_job_number,
        next_job_number: updatedSeq.next_job_number,
      },
    });
  } catch (err) {
    console.error('[updateJobNumberSequence Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update job sequence start.', error: err.message });
  }
};

export const createProductionJob = async (req, res) => {
  const client = await getClient();
  try {
    await ensureProductionTables();
    const shopId = req.shopId;
    const {
      order_item_id, job_no, is_repair = false, job_pcs = 1, jlot_no = '',
      prod_date = null, del_date = null, remarks = '', process_sequence = [],
    } = req.body || {};

    if (!order_item_id) return res.status(400).json({ success: false, message: 'Order item is required.' });

    await client.query('BEGIN');
    const oiRes = await client.query(
      `SELECT oi.*, o.order_no, o.order_date, o.client_id, o.client_code, o.client_name, o.ref_no, o.order_type
       FROM production_order_items oi
       JOIN production_orders o ON o.id = oi.order_id
       WHERE oi.id = $1 AND oi.shop_id = $2`,
      [order_item_id, shopId]
    );
    if (oiRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order item not found.' });
    }
    const oi = oiRes.rows[0];

    // Enforce active SKU BOM requirement for the order SKU
    const bomCheck = await client.query(
      `SELECT id FROM production_sku_boms
       WHERE shop_id = $1 AND UPPER(sku) = UPPER($2) AND COALESCE(is_active, true) = true`,
      [shopId, String(oi.sku || '').trim()]
    );
    if (bomCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        code: 'BOM_REQUIRED',
        sku: oi.sku,
        message: `Active SKU BOM is required for "${oi.sku}" before creating a Job Card. Create SKU & BOM first.`,
      });
    }

    await client.query(
      `INSERT INTO production_job_sequences (shop_id, job_number_start, last_job_number)
       VALUES ($1, 1, 0) ON CONFLICT (shop_id) DO NOTHING`,
      [shopId]
    );
    await client.query(`SELECT shop_id FROM production_job_sequences WHERE shop_id = $1 FOR UPDATE`, [shopId]);

    const seqState = await computeJobSequenceState(shopId, (sql, params) => client.query(sql, params));
    let allocatedNum = seqState.next_job_number;

    if (job_no !== undefined && String(job_no).trim() !== '') {
      const cleaned = normalizeNumericJobStr(job_no);
      if (!/^\d+$/.test(cleaned) || parseInt(cleaned, 10) < 1) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Job number must be a positive numeric integer.' });
      }
      const requestedNum = parseInt(cleaned, 10);
      if (seqState.usedNumbers.has(requestedNum)) {
        let nextUnused = Math.max(requestedNum + 1, seqState.next_job_number);
        while (seqState.usedNumbers.has(nextUnused)) nextUnused += 1;
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Job number ${requestedNum} is already used in this shop. Next unused number is ${nextUnused}.`,
          next_unused: nextUnused,
        });
      }
      allocatedNum = requestedNum;
    }

    const actor = getAuditActor(req);
    const jobNo = String(allocatedNum);
    const jobRes = await client.query(
      `INSERT INTO production_jobs (
         id, shop_id, job_no, order_id, order_item_id, order_no, order_date, client_id, client_code, client_name, ref_no,
         sku, item_name, metal, color, size, ord_pcs, job_pcs, gross_wt, net_wt,
         is_repair, process_sequence, prod_date, del_date, jlot_no, remarks,
         created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,$24,$25,$26,$27,$28)
       RETURNING *`,
      [
        crypto.randomUUID(), shopId, jobNo, oi.order_id, oi.id, oi.order_no, oi.order_date,
        oi.client_id || null, oi.client_code || null, oi.client_name, oi.ref_no, oi.sku, oi.item_name, oi.metal, oi.color, oi.size,
        oi.pcs, Number(job_pcs || 1), oi.gross_wt, oi.net_wt, Boolean(is_repair),
        JSON.stringify(process_sequence), prod_date || null, del_date || null, jlot_no, remarks,
        actor.id, actor.name,
      ]
    );

    await client.query(
      `UPDATE production_order_items SET assigned_pcs = assigned_pcs + $1 WHERE id = $2 AND shop_id = $3`,
      [Number(job_pcs || 1), oi.id, shopId]
    );

    await client.query(
      `UPDATE production_job_sequences
       SET last_job_number = GREATEST(last_job_number, $1), updated_at = NOW()
       WHERE shop_id = $2`,
      [allocatedNum, shopId]
    );

    await client.query('COMMIT');
    const canSeeNames = isClientPiiAuthorized(req.user);
    res.status(201).json({ success: true, job: maskClientNameForRole(jobRes.rows[0], canSeeNames) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[createProductionJob Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to assign job', error: err.message });
  } finally {
    client.release();
  }
};

export const advanceProductionJob = async (req, res) => {
  try {
    await ensureProductionTables();
    const { id } = req.params;
    const jobRes = await query(`SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2`, [id, req.shopId]);
    if (jobRes.rowCount === 0) return res.status(404).json({ success: false, message: 'Job not found.' });
    const job = jobRes.rows[0];
    const seq = Array.isArray(job.process_sequence) ? job.process_sequence : [];
    const currentStage = seq[job.current_process_idx] || 'STAGE';
    const nextIdx = job.current_process_idx + 1;
    const clampedIdx = Math.min(nextIdx, Math.max(0, seq.length - 1));
    const nextStatus = nextIdx >= seq.length ? 'COMPLETED' : 'IN_PROGRESS';

    const evPayload = {
      event_type: 'PROCESS_STAGE_COMPLETED',
      module_key: 'production',
      entity_type: 'PRODUCTION_JOB',
      entity_id: job.id,
      entity_ref: `Job #${job.job_no}`,
      category: currentStage,
      origin_type: 'PRODUCTION',
      weight_g: Number(job.gross_wt || 0),
      title: `Stage Completed: Job #${job.job_no} (${currentStage})`,
      summary: `SKU ${job.sku} • Stage '${currentStage}' -> ${nextStatus === 'COMPLETED' ? 'Pipeline Complete' : seq[clampedIdx]}`,
      deep_link: '/production?tab=floor',
      pending_action_payload: {
        mode: 'ADVANCE',
        next_idx: clampedIdx,
        next_status: nextStatus,
        stage_code: currentStage,
      },
    };

    const advActor = getAuditActor(req);
    const approvalRules = await findMatchingApprovalRules({ shopId: req.shopId, payload: evPayload });
    if (approvalRules.length > 0) {
      const paused = await query(
        `UPDATE production_jobs SET status = 'PENDING_APPROVAL', stage_updated_at = NOW(), updated_by_id = $3, updated_by_name = $4, updated_at = NOW() WHERE id = $1 AND shop_id = $2 RETURNING *`,
        [id, req.shopId, advActor.id, advActor.name]
      );
      await emitFmsDomainEvent({
        shopId: req.shopId,
        eventKey: `job-adv-gate-${job.id}-${currentStage}-${Date.now()}`,
        eventType: 'PROCESS_STAGE_COMPLETED',
        payload: evPayload,
        actor: req.user,
      }).catch(() => {});
      return res.json({
        success: true,
        approval_required: true,
        message: `Approval gate triggered for Job #${job.job_no} (${currentStage}). Stage advance paused awaiting supervisor approval.`,
        job: paused.rows[0],
      });
    }

    const updated = await query(
      `UPDATE production_jobs SET current_process_idx = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() WHERE id = $3 AND shop_id = $4 RETURNING *`,
      [clampedIdx, nextStatus, id, req.shopId, advActor.id, advActor.name]
    );
    await emitFmsDomainEvent({
      shopId: req.shopId,
      eventKey: `job-adv-${job.id}-${job.current_process_idx}-${nextStatus}`,
      eventType: 'PROCESS_STAGE_COMPLETED',
      payload: evPayload,
      actor: req.user,
    }).catch(() => {});
    res.json({ success: true, job: updated.rows[0] });
  } catch (err) {
    console.error('[advanceProductionJob Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to advance job', error: err.message });
  }
};

export const getProductionRegister = async (req, res) => {
  try {
    await ensureProductionTables();
    const shopId = req.shopId;

    const jobsRes = await query(
      `SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`,
      [shopId]
    );
    let vouchers = [];
    let materials = [];
    try {
      const vRes = await query(`SELECT * FROM job_card_vouchers WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]);
      const mRes = await query(`SELECT * FROM job_card_materials WHERE shop_id = $1`, [shopId]);
      vouchers = vRes.rows || [];
      materials = mRes.rows || [];
    } catch {
      // tables may not be initialized yet if no job card opened
    }

    const canSeeNames = isClientPiiAuthorized(req.user);
    const rows = [];
    (jobsRes.rows || []).forEach((job) => {
      const seq = Array.isArray(job.process_sequence) ? job.process_sequence : [];
      seq.forEach((procCode, idx) => {
        const issV = vouchers.find((v) => v.flow_run_id === job.id && v.voucher_type === 'ISSUE' && v.stage_name === procCode);
        const retV = vouchers.find((v) => v.flow_run_id === job.id && v.voucher_type === 'RETURN' && v.stage_name === procCode);
        const issMats = materials.filter((m) => m.voucher_id === issV?.id);
        const retMats = materials.filter((m) => m.voucher_id === retV?.id);

        const issGross = issMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
        const retGross = retMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
        const scrap = retMats.reduce((s, m) => s + Number(m.scrap_wt || 0), 0);
        const dust = retMats.reduce((s, m) => s + Number(m.dust_wt || 0), 0);
        const lossWt = Math.max(0, issGross - (retGross + scrap + dust));
        const lossPct = issGross > 0 ? Number(((lossWt / issGross) * 100).toFixed(2)) : 0;

        let stageStatus = 'PENDING';
        if (job.status === 'COMPLETED' || idx < job.current_process_idx) stageStatus = 'COMPLETED';
        else if (idx === job.current_process_idx) stageStatus = 'WIP';

        rows.push(
          maskClientNameForRole(
            {
              row_id: `${job.id}-${procCode}-${idx}`,
              job_id: job.id,
              job_no: job.job_no,
              order_no: job.order_no || '',
              client_code: job.client_code || null,
              client_name: job.client_name || 'Stock',
              sku: job.sku || '',
              item_name: job.item_name || '',
              metal: job.metal || '',
              process_code: procCode,
              stage_status: stageStatus,
              worker_name: retV?.worker_name || issV?.worker_name || '—',
              issue_voucher: issV?.voucher_no || '—',
              return_voucher: retV?.voucher_no || '—',
              iss_gross_wt: Number(issGross.toFixed(3)),
              ret_gross_wt: Number(retGross.toFixed(3)),
              scrap_wt: Number(scrap.toFixed(3)),
              dust_wt: Number(dust.toFixed(3)),
              loss_wt: Number(lossWt.toFixed(3)),
              loss_pct: lossPct,
              qc_status: job.qc_status || 'PENDING',
              created_at: job.created_at,
            },
            canSeeNames
          )
        );
      });
    });

    res.json({ success: true, rows, can_view_names: canSeeNames });
  } catch (err) {
    console.error('[getProductionRegister Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load production register', error: err.message });
  }
};

export const routeProductionJobWip = async (req, res) => {
  try {
    await ensureProductionTables();
    const { id } = req.params;
    const shopId = req.shopId;
    const {
      stage_code = 'CAD/WAX',
      karigar_name,
      department = '',
      issued_wt = 0,
      returned_wt = 0,
      pending_pcs = 0,
      status = 'IN_PROGRESS',
      notes = '',
    } = req.body || {};

    if (!karigar_name || !String(karigar_name).trim()) {
      return res.status(400).json({ success: false, message: 'Assigned Karigar / Department Lead is required.' });
    }

    const jobRes = await query(`SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (jobRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Job card not found for this shop.' });
    }
    const job = jobRes.rows[0];
    const iss = Number(issued_wt || 0);
    const ret = Number(returned_wt || 0);
    const pendingWt = Math.max(0, Number((iss - ret).toFixed(3)));
    const completedAt = status === 'COMPLETED' ? new Date() : null;

    const cleanStage = String(stage_code).toUpperCase().trim();
    const jobStatus = status === 'QC_HOLD' ? 'QC_HOLD' : status === 'COMPLETED' && cleanStage === 'HALLMARKING' ? 'COMPLETED' : 'IN_PROGRESS';
    const routeId = crypto.randomUUID();

    if (status === 'COMPLETED') {
      const wipEvPayload = {
        event_type: 'PROCESS_STAGE_COMPLETED',
        module_key: 'production',
        entity_type: 'PRODUCTION_JOB',
        entity_id: job.id,
        entity_ref: `Job #${job.job_no}`,
        category: cleanStage,
        origin_type: 'PRODUCTION',
        weight_g: ret || iss || Number(job.gross_wt || 0),
        title: `WIP Stage Completed: Job #${job.job_no} (${cleanStage})`,
        summary: `SKU ${job.sku} • Karigar: ${String(karigar_name || '').trim() || 'Bench'} • Ret ${ret}g`,
        deep_link: '/production?tab=floor',
        pending_action_payload: {
          mode: 'WIP_ROUTE',
          wip_id: routeId,
          next_job_status: jobStatus,
          stage_code: cleanStage,
        },
      };
      const wipActor = getAuditActor(req);
      const approvalRules = await findMatchingApprovalRules({ shopId, payload: wipEvPayload });
      if (approvalRules.length > 0) {
        const pausedRoute = await query(
          `INSERT INTO production_wip_routes (
            id, shop_id, job_id, job_no, stage_code, karigar_name, department,
            issued_wt, returned_wt, pending_wt, pending_pcs, status, started_at, completed_at, notes,
            created_by_id, created_by_name, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'PENDING_APPROVAL',NOW(),NULL,$12,$13,$14,NOW())
          RETURNING *`,
          [
            routeId, shopId, job.id, job.job_no, cleanStage,
            String(karigar_name).trim(), String(department).trim(),
            iss, ret, pendingWt, Number(pending_pcs || 0), notes, wipActor.id, wipActor.name,
          ]
        );
        await query(
          `UPDATE production_jobs SET current_karigar = $1, stage_updated_at = NOW(), status = 'PENDING_APPROVAL', updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
          [String(karigar_name).trim(), job.id, shopId, wipActor.id, wipActor.name]
        );
        await emitFmsDomainEvent({
          shopId,
          eventKey: `wip-gate-${routeId}`,
          eventType: 'PROCESS_STAGE_COMPLETED',
          payload: wipEvPayload,
          actor: req.user,
        }).catch(() => {});
        return res.status(201).json({
          success: true,
          approval_required: true,
          message: `Stage '${cleanStage}' paused awaiting supervisor approval.`,
          route: pausedRoute.rows[0],
        });
      }
    }

    const wipActorFinal = getAuditActor(req);
    const routeRes = await query(
      `INSERT INTO production_wip_routes (
        id, shop_id, job_id, job_no, stage_code, karigar_name, department,
        issued_wt, returned_wt, pending_wt, pending_pcs, status, started_at, completed_at, notes,
        created_by_id, created_by_name, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),$13,$14,$15,$16,NOW())
      RETURNING *`,
      [
        routeId,
        shopId,
        job.id,
        job.job_no,
        cleanStage,
        String(karigar_name).trim(),
        String(department).trim(),
        iss,
        ret,
        pendingWt,
        Number(pending_pcs || 0),
        status,
        completedAt,
        notes,
        wipActorFinal.id,
        wipActorFinal.name,
      ]
    );

    await query(
      `UPDATE production_jobs SET current_karigar = $1, stage_updated_at = NOW(), status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
      [String(karigar_name).trim(), jobStatus, job.id, shopId, wipActorFinal.id, wipActorFinal.name]
    );

    if (status === 'COMPLETED') {
      await emitFmsDomainEvent({
        shopId,
        eventKey: `wip-complete-${routeId}`,
        eventType: 'PROCESS_STAGE_COMPLETED',
        payload: {
          module_key: 'production',
          entity_type: 'PRODUCTION_JOB',
          entity_id: job.id,
          entity_ref: `Job #${job.job_no}`,
          category: cleanStage,
          origin_type: 'PRODUCTION',
          weight_g: ret || iss || Number(job.gross_wt || 0),
          title: `WIP Stage Completed: Job #${job.job_no} (${cleanStage})`,
          summary: `SKU ${job.sku} • Karigar: ${String(karigar_name || '').trim() || 'Bench'}`,
          deep_link: '/production?tab=floor',
        },
        actor: req.user,
      }).catch(() => {});
    }

    res.status(201).json({ success: true, route: routeRes.rows[0] });
  } catch (err) {
    console.error('[routeProductionJobWip Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to route WIP stage', error: err.message });
  }
};

export const recordLossOrRefineryRecovery = async (req, res) => {
  const client = await getClient();
  try {
    await ensureProductionTables();
    const shopId = req.shopId;
    const {
      job_id = null,
      job_no = '',
      batch_type = 'LOSS_ENTRY',
      karigar_name = '',
      melting_loss_wt = 0,
      ghat_wastage_wt = 0,
      breakage_wt = 0,
      scrap_sent_wt = 0,
      tested_touch_pct = 99.5,
      recovered_fine_wt,
      target_bucket = 'Metals & Components',
      inventory_item_id = null,
      notes = '',
    } = req.body || {};

    const scrap = Number(scrap_sent_wt || 0);
    const touch = Number(tested_touch_pct || 0);
    const fineRecovered =
      recovered_fine_wt !== undefined && recovered_fine_wt !== ''
        ? Number(recovered_fine_wt)
        : Number(((scrap * touch) / 100).toFixed(3));
    const batchNo = `REF-${Date.now().toString().slice(-6)}`;
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;

    await client.query('BEGIN');
    await ensureAuditColumnsForTables([
      'production_loss_refinery_batches',
      'old_gold_intake',
      'inventory_items',
    ], (s, p) => client.query(s, p));

    if (job_id) {
      const jCheck = await client.query(`SELECT id, job_no FROM production_jobs WHERE id = $1 AND shop_id = $2`, [job_id, shopId]);
      if (jCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Job card not found for this shop.' });
      }
    }

    const batchRes = await client.query(
      `INSERT INTO production_loss_refinery_batches (
        id, shop_id, batch_no, job_id, job_no, batch_type, karigar_name,
        melting_loss_wt, ghat_wastage_wt, breakage_wt, scrap_sent_wt, tested_touch_pct,
        recovered_fine_wt, target_bucket, inventory_item_id, notes, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
      RETURNING *`,
      [
        crypto.randomUUID(),
        shopId,
        batchNo,
        job_id,
        job_no,
        batch_type,
        karigar_name,
        Number(melting_loss_wt || 0),
        Number(ghat_wastage_wt || 0),
        Number(breakage_wt || 0),
        scrap,
        touch,
        fineRecovered,
        target_bucket,
        inventory_item_id || null,
        notes,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    let inventorySync = null;

    if (batch_type === 'FINE_GOLD_RECOVERY' && fineRecovered > 0) {
      if (target_bucket === 'OLD_GOLD') {
        await client.query(`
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
          )
        `);
        const ogId = crypto.randomUUID();
        await client.query(
          `INSERT INTO old_gold_intake (
            id, shop_id, customer_name, customer_ref, item_description,
            gross_wt, tested_purity, estimated_fine_wt, status, notes, created_by, created_by_id, created_by_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IN_VAULT',$9,$10,$11,$12)`,
          [
            ogId,
            shopId,
            karigar_name ? `Refinery (${karigar_name})` : 'Refinery Recovery',
            batchNo,
            `Recovered Fine Gold Batch ${batchNo}`,
            scrap || fineRecovered,
            touch,
            fineRecovered,
            notes || `Posted atomically from Production ${job_no || batchNo}`,
            createdBy,
            actor.id,
            actor.name,
          ]
        );
        inventorySync = { bucket: 'OLD_GOLD', id: ogId, added_wt: fineRecovered };
      } else if (inventory_item_id) {
        const invRes = await client.query(
          `SELECT id, current_stock, minimum_stock, net_weight FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [inventory_item_id, shopId]
        );
        if (invRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ success: false, message: 'Target Metals & Components item not found for this shop.' });
        }
        const cur = Number(invRes.rows[0].current_stock || 0);
        const min = Number(invRes.rows[0].minimum_stock || 1);
        const nextStock = Number((cur + fineRecovered).toFixed(3));
        const nextNet = Number((Number(invRes.rows[0].net_weight || 0) + fineRecovered).toFixed(3));
        const nextStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= min ? 'LOW_STOCK' : 'IN_STOCK';
        await client.query(
          `UPDATE inventory_items SET current_stock = $1, net_weight = $2, status = $3, updated_by_id = $6, updated_by_name = $7, updated_at = NOW() WHERE id = $4 AND shop_id = $5`,
          [nextStock, nextNet, nextStatus, inventory_item_id, shopId, actor.id, actor.name]
        );
        inventorySync = { bucket: 'Metals & Components', item_id: inventory_item_id, new_stock: nextStock };
      } else {
        await client.query(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);
        const newItemId = `item-${Date.now()}`;
        const sku = `MTL-REF-${Date.now().toString().slice(-4)}`;
        await client.query(
          `INSERT INTO inventory_items (
            id, shop_id, sku, name, category, description,
            cost_price, selling_price, current_stock, minimum_stock, unit, status,
            metal_type, purity, gross_weight, net_weight, created_by_id, created_by_name
          ) VALUES ($1,$2,$3,$4,'Metals & Components',$5,0,0,$6,1,'g','IN_STOCK','Gold',$7,$8,$9,$10,$11)`,
          [
            newItemId,
            shopId,
            sku,
            `Refinery Fine Gold (${batchNo})`,
            notes || `Recovered from ${job_no || 'workshop batch'}`,
            fineRecovered,
            `${touch}%`,
            scrap || fineRecovered,
            fineRecovered,
            actor.id,
            actor.name,
          ]
        );
        inventorySync = { bucket: 'Metals & Components', item_id: newItemId, sku, new_stock: fineRecovered };
      }
    }

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      batch: batchRes.rows[0],
      inventory_sync: inventorySync,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[recordLossOrRefineryRecovery Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record loss/refinery recovery', error: err.message });
  } finally {
    client.release();
  }
};
