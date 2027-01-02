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
import {
  buildBulkProcessUsageMap,
  checkProcessMasterUsageBreakdown,
} from '../../utils/masterReferentialGuard.js';
import { checkLocationScope } from '../../config/modulePermissionsConfig.js';
import { deriveTargetReadyDate, formatDateIso, getStageDueStatus, normalizeStageSchedule, resolveStageDueDate } from '../../utils/productionScheduleUtils.js';
import { normalizeLabourMode } from './workshopEngine.js';
import { createWorkshopJobCardTx } from './workshopController.js';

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
      process_group VARCHAR(80) DEFAULT 'PRODUCTION',
      sequence_order INTEGER DEFAULT 1,
      allowed_loss_pct NUMERIC(5,2) DEFAULT 1.0,
      dust_ratio NUMERIC(6,2) DEFAULT 0,
      requires_qc BOOLEAN DEFAULT FALSE,
      default_labour_rate NUMERIC(12,2) DEFAULT 0,
      labour_per VARCHAR(30) DEFAULT 'PCS',
      labour_exp_account VARCHAR(150) DEFAULT '',
      effective_from DATE,
      effective_to DATE,
      metal_loss_rules JSONB DEFAULT '[]'::jsonb,
      worker_rate_cards JSONB DEFAULT '[]'::jsonb,
      checklist_items JSONB DEFAULT '[]'::jsonb,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, code)
    )
  `);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS allowed_loss_pct NUMERIC(6,2) DEFAULT 1.0`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS process_group VARCHAR(80) DEFAULT 'PRODUCTION'`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS dust_ratio NUMERIC(6,2) DEFAULT 0`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS labour_per VARCHAR(30) DEFAULT 'PCS'`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS labour_exp_account VARCHAR(150) DEFAULT ''`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS effective_from DATE`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS effective_to DATE`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS metal_loss_rules JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS worker_rate_cards JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS checklist_items JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36)`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS seq_order INTEGER DEFAULT 1`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS allow_metal_issue BOOLEAN DEFAULT TRUE`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS allow_stone_issue BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS approval_required BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS labour_mode VARCHAR(20) DEFAULT 'PER_PIECE'`);
  await query(`ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS hod_user_id VARCHAR(36)`);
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
      completed_at TIMESTAMP,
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
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS client_code VARCHAR(40)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS costing_status VARCHAR(30) DEFAULT 'PENDING'`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS costing_voucher_id VARCHAR(36)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_flag BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_cycle INTEGER DEFAULT 0`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_source_inventory_id VARCHAR(36)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_source_costing_id VARCHAR(36)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_reason TEXT DEFAULT ''`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS process_due_dates JSONB DEFAULT '{}'::jsonb`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS stage_schedule JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS target_ready_date DATE`);
  await query(`
    CREATE TABLE IF NOT EXISTS production_job_stages (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      job_id VARCHAR(36) NOT NULL REFERENCES production_jobs(id) ON DELETE CASCADE,
      stage_order INTEGER NOT NULL DEFAULT 1,
      process_code VARCHAR(30) NOT NULL,
      stage_due_date DATE,
      p_date DATE,
      process_remark TEXT DEFAULT '',
      stage_status VARCHAR(30) DEFAULT 'PENDING',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (job_id, stage_order, process_code)
    )
  `);
  await query(`ALTER TABLE production_job_stages ADD COLUMN IF NOT EXISTS p_date DATE`);
  await query(`UPDATE production_job_stages SET p_date = stage_due_date WHERE p_date IS NULL AND stage_due_date IS NOT NULL`).catch(() => {});
  await query(`CREATE INDEX IF NOT EXISTS idx_prod_job_stages_shop_job ON production_job_stages (shop_id, job_id, stage_order)`);
  await query(`
    CREATE TABLE IF NOT EXISTS production_repair_logs (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      job_id VARCHAR(36) NOT NULL REFERENCES production_jobs(id) ON DELETE CASCADE,
      job_no VARCHAR(40) NOT NULL,
      repair_cycle INTEGER NOT NULL DEFAULT 1,
      inventory_item_id VARCHAR(36),
      costing_id VARCHAR(36),
      costing_voucher_id VARCHAR(36),
      sku VARCHAR(80),
      qty NUMERIC(12,3) DEFAULT 1,
      vault_location VARCHAR(40) DEFAULT 'MAIN_VAULT',
      reason TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_prod_repair_logs_shop_job ON production_repair_logs (shop_id, job_id, repair_cycle)`);
  await query(`
    CREATE TABLE IF NOT EXISTS production_job_sequences (
      shop_id VARCHAR(36) PRIMARY KEY,
      job_number_start INTEGER NOT NULL DEFAULT 1,
      last_job_number INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await ensureAuditColumnsForTables(['production_jobs', 'production_job_stages', 'production_repair_logs']);
  productionTablesEnsured = true;
};

const syncJobProcessStagesTx = async ({
  dbExec,
  shopId,
  jobId,
  processSequence = [],
  processDueDates = {},
  stageSchedule = [],
  actor = { id: null, name: null },
}) => {
  const norm = normalizeStageSchedule({
    process_sequence: processSequence,
    process_due_dates: processDueDates,
    stage_schedule: stageSchedule,
  });

  await dbExec(`DELETE FROM production_job_stages WHERE shop_id = $1 AND job_id = $2`, [shopId, jobId]);
  for (const st of norm.stageSchedule) {
    const stageDate = st.p_date || st.stage_due_date || null;
    await dbExec(
      `INSERT INTO production_job_stages (
         id, shop_id, job_id, stage_order, process_code, stage_due_date, p_date, process_remark, stage_status,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$9,$10)`,
      [
        crypto.randomUUID(),
        shopId,
        jobId,
        st.stage_order,
        st.process_code,
        stageDate,
        st.process_remark || '',
        st.stage_status || 'PENDING',
        actor.id,
        actor.name,
      ]
    );
  }
  return norm;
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

export const ensureShopDefaultProcesses = async (shopId) => {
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

    const [procRes, bomRes, ordRes, ordItemsRes, jobsRes, jobStagesRes, wipRes, refRes, ordSeqInfo, invJewelRes, costRowsRes, accountsRes, usersRes] = await Promise.all([
      query(`SELECT * FROM production_processes WHERE shop_id = $1 ORDER BY sequence_order ASC, code ASC`, [shopId]),
      query(`SELECT * FROM production_sku_boms WHERE shop_id = $1 ORDER BY updated_at DESC`, [shopId]),
      query(`SELECT * FROM production_orders WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM production_order_items WHERE shop_id = $1 ORDER BY line_no ASC, created_at DESC`, [shopId]),
      query(`SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM production_job_stages WHERE shop_id = $1 ORDER BY stage_order ASC`, [shopId]).catch(() => ({ rows: [] })),
      query(`SELECT * FROM production_wip_routes WHERE shop_id = $1 ORDER BY updated_at DESC LIMIT 200`, [shopId]),
      query(`SELECT * FROM production_loss_refinery_batches WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 200`, [shopId]),
      computeNextSequentialOrderNo(shopId),
      query(
        `SELECT id, sku, name, vault_location, current_stock, approval_reserved_qty,
                origin_type, origin_ref, origin_job_no, gross_weight, net_weight, metal_type, purity, cost_price
         FROM inventory_items
         WHERE shop_id = $1
           AND category = 'Jewellery'
           AND (COALESCE(current_stock, 0) - COALESCE(approval_reserved_qty, 0)) > 0
           AND (UPPER(COALESCE(origin_type, '')) = 'PRODUCTION' OR COALESCE(origin_job_no, '') <> '')
         ORDER BY updated_at DESC NULLS LAST, created_at DESC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, voucher_id, vr_no, job_id, job_no, inventory_item_id, sku, inventory_posted, status
         FROM ready_jewellery_costings
         WHERE shop_id = $1 AND (inventory_posted = TRUE OR UPPER(COALESCE(status, '')) = 'POSTED')
         ORDER BY created_at DESC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, account_name, account_code, account_type, account_group
         FROM shop_accounts
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY account_name ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, full_name, user_id, role
         FROM users
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY full_name ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
    ]);

    const workerMap = new Map();
    const expenseAccounts = [];
    for (const acc of accountsRes.rows || []) {
      const aType = String(acc.account_type || '').toUpperCase();
      const aGroup = String(acc.account_group || '').toUpperCase();
      const key = String(acc.account_name || '').trim().toLowerCase();
      if (aType.includes('EXPENSE') || aGroup.includes('EXPENSE') || aGroup.includes('FACTORY')) {
        expenseAccounts.push({
          id: acc.id,
          name: acc.account_name,
          code: acc.account_code || '',
          account_group: acc.account_group || '',
        });
      }
      if (
        aType.includes('KARIGAR') ||
        aType.includes('JOB') ||
        aType.includes('VENDOR') ||
        aType.includes('WORKER') ||
        aType.includes('STAFF') ||
        aType.includes('SUPPLIER') ||
        aGroup.includes('KARIGAR') ||
        aGroup.includes('JOB') ||
        aGroup.includes('WORKER')
      ) {
        if (key && !workerMap.has(key)) {
          workerMap.set(key, {
            id: acc.id,
            name: acc.account_name,
            code: acc.account_code || '',
            source: 'ACCOUNT_MASTER',
            role: acc.account_type || 'KARIGAR',
          });
        }
      }
    }
    for (const u of usersRes.rows || []) {
      const key = String(u.full_name || '').trim().toLowerCase();
      if (key && !workerMap.has(key)) {
        workerMap.set(key, {
          id: u.id,
          name: u.full_name,
          code: u.user_id || '',
          source: 'STAFF',
          role: u.role || 'STAFF',
        });
      }
    }

    const seqState = await computeJobSequenceState(shopId);
    const canSeeNames = isClientPiiAuthorized(req.user);
    const bomBySku = new Map();
    for (const b of bomRes.rows || []) {
      bomBySku.set(String(b.sku || '').toUpperCase().trim(), b);
    }

    const stagesByJobId = new Map();
    for (const st of jobStagesRes.rows || []) {
      if (!stagesByJobId.has(st.job_id)) stagesByJobId.set(st.job_id, []);
      const stageIso = formatDateIso(st.p_date || st.stage_due_date) || null;
      stagesByJobId.get(st.job_id).push({
        stage_order: Number(st.stage_order || 1),
        process_code: st.process_code,
        p_date: stageIso,
        stage_due_date: stageIso,
        process_remark: st.process_remark || '',
        stage_status: st.stage_status || 'PENDING',
      });
    }

    const jobsById = new Map();
    const jobsByNo = new Map();
    const jobsWithSkuMedia = (jobsRes.rows || []).map((j) => {
      const matchedBom = bomBySku.get(String(j.sku || '').toUpperCase().trim());
      const normSched = normalizeStageSchedule({
        process_sequence: j.process_sequence || [],
        process_due_dates: j.process_due_dates || {},
        stage_schedule: stagesByJobId.get(j.id) || j.stage_schedule || [],
      });
      const derivedTargetReady =
        formatDateIso(j.target_ready_date) ||
        deriveTargetReadyDate({
          stage_schedule: normSched.stageSchedule,
          process_due_dates: normSched.processDueDates,
          del_date: j.del_date,
        }) ||
        null;
      const enriched = maskClientNameForRole(
        {
          ...j,
          target_ready_date: derivedTargetReady,
          process_sequence: normSched.processSequence,
          process_due_dates: normSched.processDueDates,
          stage_schedule: normSched.stageSchedule,
          stages: normSched.stageSchedule,
          sku_images: Array.isArray(matchedBom?.images) ? matchedBom.images : [],
        },
        canSeeNames
      );
      jobsById.set(enriched.id, enriched);
      const cleanNo = normalizeNumericJobStr(enriched.job_no).toUpperCase();
      if (cleanNo) jobsByNo.set(cleanNo, enriched);
      return enriched;
    });

    const repairableStockItems = [];
    for (const inv of invJewelRes.rows || []) {
      const availableStock = Math.max(0, Number(inv.current_stock || 0) - Number(inv.approval_reserved_qty || 0));
      if (availableStock <= 0) continue;

      const invJobNo = normalizeNumericJobStr(inv.origin_job_no).toUpperCase();
      const matchedCosting = (costRowsRes.rows || []).find(
        (c) =>
          (c.inventory_item_id && c.inventory_item_id === inv.id) ||
          (invJobNo && normalizeNumericJobStr(c.job_no).toUpperCase() === invJobNo) ||
          (inv.origin_ref && `COSTING-${c.vr_no}` === String(inv.origin_ref).toUpperCase())
      );
      const origJob =
        (matchedCosting?.job_id && jobsById.get(matchedCosting.job_id)) ||
        (invJobNo && jobsByNo.get(invJobNo)) ||
        (matchedCosting?.job_no && jobsByNo.get(normalizeNumericJobStr(matchedCosting.job_no).toUpperCase())) ||
        null;

      if (!origJob) continue;
      repairableStockItems.push({
        inventory_item_id: inv.id,
        sku: inv.sku,
        name: inv.name,
        vault_location: inv.vault_location || 'MAIN_VAULT',
        current_stock: Number(inv.current_stock || 0),
        available_stock: Number(availableStock.toFixed(3)),
        origin_type: inv.origin_type || 'PRODUCTION',
        origin_ref: inv.origin_ref || (matchedCosting ? `COSTING-${matchedCosting.vr_no}` : ''),
        gross_weight: Number(inv.gross_weight || origJob.gross_wt || 0),
        net_weight: Number(inv.net_weight || origJob.net_wt || 0),
        metal_type: inv.metal_type || origJob.metal || '',
        purity: inv.purity || '',
        costing_id: matchedCosting?.id || origJob.costing_voucher_id || null,
        costing_voucher_id: matchedCosting?.voucher_id || matchedCosting?.id || null,
        costing_vr_no: matchedCosting?.vr_no || null,
        original_job_id: origJob.id,
        original_job_no: normalizeNumericJobStr(origJob.job_no),
        original_job_status: origJob.status,
        repair_cycle: Number(origJob.repair_cycle || 0),
        process_sequence: origJob.process_sequence || [],
        process_due_dates: origJob.process_due_dates || {},
        stage_schedule: origJob.stage_schedule || [],
      });
    }

    const procUsageMap = await buildBulkProcessUsageMap(shopId, procRes.rows || []);
    const enrichedProcesses = (procRes.rows || []).map((p) => {
      const usage = procUsageMap.get(p.id);
      return {
        ...p,
        usage_count: usage ? usage.totalCount : 0,
        usage_breakdown: usage ? usage.breakdown : [],
        usage_summary: usage ? usage.summary : '',
      };
    });

    res.json({
      success: true,
      can_view_names: canSeeNames,
      processes: enrichedProcesses,
      workers: Array.from(workerMap.values()),
      expense_accounts: expenseAccounts,
      boms: (bomRes.rows || []).map((b) => maskClientNameForRole(b, canSeeNames)),
      orders: (ordRes.rows || []).map((o) => maskClientNameForRole(o, canSeeNames)),
      order_items: (ordItemsRes.rows || []).map((oi) => maskClientNameForRole(oi, canSeeNames)),
      jobs: jobsWithSkuMedia,
      repairable_stock_items: repairableStockItems,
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
    const {
      id,
      code,
      name,
      process_group = 'PRODUCTION',
      sequence_order = 1,
      seq_order,
      allowed_loss_pct = 1.0,
      dust_ratio = 0,
      requires_qc = false,
      allow_metal_issue = true,
      allow_stone_issue = false,
      approval_required,
      default_labour_rate = 0,
      labour_per = 'PCS',
      labour_mode,
      hod_user_id = null,
      labour_exp_account = '',
      effective_from = null,
      effective_to = null,
      metal_loss_rules = [],
      worker_rate_cards = [],
      checklist_items = [],
      is_active = true,
    } = req.body || {};
    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Process code and name are required.' });
    }
    const cleanCode = String(code).trim().toUpperCase();
    const rowId = id || crypto.randomUUID();
    const cleanFrom = effective_from ? String(effective_from).slice(0, 10) : null;
    const cleanTo = effective_to ? String(effective_to).slice(0, 10) : null;
    const metalJson = JSON.stringify(Array.isArray(metal_loss_rules) ? metal_loss_rules : []);
    const workerJson = JSON.stringify(Array.isArray(worker_rate_cards) ? worker_rate_cards : []);
    const checklistJson = JSON.stringify(Array.isArray(checklist_items) ? checklist_items : []);
    const resolvedSeq = Number(seq_order ?? sequence_order ?? 1);
    const resolvedApprovalReq =
      approval_required !== undefined ? Boolean(approval_required) : Boolean(requires_qc);
    const resolvedLabourMode = normalizeLabourMode(labour_mode, labour_per);
    const resolvedLabourPer = String(
      labour_per ||
        (resolvedLabourMode === 'NET_WT' ? 'NET_WT' : resolvedLabourMode === 'GROSS_WT' ? 'GROSS_WT' : 'PCS')
    )
      .trim()
      .toUpperCase();
    const resolvedHodUserId = hod_user_id ? String(hod_user_id).trim() : null;

    const saved = await query(
      `INSERT INTO production_processes (
         id, shop_id, tenant_id, code, name, process_group, sequence_order, seq_order, allowed_loss_pct, dust_ratio,
         requires_qc, allow_metal_issue, allow_stone_issue, approval_required,
         default_labour_rate, labour_per, labour_mode, hod_user_id, labour_exp_account, effective_from, effective_to,
         metal_loss_rules, worker_rate_cards, checklist_items, is_active, created_by_id, created_by_name
       )
       VALUES ($1,$2,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21::jsonb,$22::jsonb,$23,$24,$25)
       ON CONFLICT (shop_id, code)
       DO UPDATE SET
         tenant_id = EXCLUDED.tenant_id,
         name = EXCLUDED.name,
         process_group = EXCLUDED.process_group,
         sequence_order = EXCLUDED.sequence_order,
         seq_order = EXCLUDED.seq_order,
         allowed_loss_pct = EXCLUDED.allowed_loss_pct,
         dust_ratio = EXCLUDED.dust_ratio,
         requires_qc = EXCLUDED.requires_qc,
         allow_metal_issue = EXCLUDED.allow_metal_issue,
         allow_stone_issue = EXCLUDED.allow_stone_issue,
         approval_required = EXCLUDED.approval_required,
         default_labour_rate = EXCLUDED.default_labour_rate,
         labour_per = EXCLUDED.labour_per,
         labour_mode = EXCLUDED.labour_mode,
         hod_user_id = EXCLUDED.hod_user_id,
         labour_exp_account = EXCLUDED.labour_exp_account,
         effective_from = EXCLUDED.effective_from,
         effective_to = EXCLUDED.effective_to,
         metal_loss_rules = EXCLUDED.metal_loss_rules,
         worker_rate_cards = EXCLUDED.worker_rate_cards,
         checklist_items = EXCLUDED.checklist_items,
         is_active = EXCLUDED.is_active,
         updated_by_id = EXCLUDED.created_by_id,
         updated_by_name = EXCLUDED.created_by_name,
         updated_at = NOW()
       RETURNING *`,
      [
        rowId,
        req.shopId,
        cleanCode,
        String(name).trim(),
        String(process_group || 'PRODUCTION').trim(),
        resolvedSeq,
        Number(allowed_loss_pct || 0),
        Number(dust_ratio || 0),
        resolvedApprovalReq,
        allow_metal_issue !== false,
        Boolean(allow_stone_issue),
        resolvedApprovalReq,
        Number(default_labour_rate || 0),
        resolvedLabourPer,
        resolvedLabourMode,
        resolvedHodUserId,
        String(labour_exp_account || '').trim(),
        cleanFrom,
        cleanTo,
        metalJson,
        workerJson,
        checklistJson,
        Boolean(is_active),
        actor.id,
        actor.name,
      ]
    );
    res.json({ success: true, process: saved.rows[0] });
  } catch (err) {
    console.error('[upsertProcess Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save process', error: err.message });
  }
};

export const deleteProcess = async (req, res) => {
  try {
    await ensureProductionTables();
    const { id } = req.params;
    const shopId = req.shopId;
    const existing = await query(
      `SELECT id, code, name FROM production_processes WHERE id = $1 AND shop_id = $2`,
      [id, shopId]
    );
    if (existing.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Process not found for this shop.' });
    }
    const code = existing.rows[0].code;
    const name = existing.rows[0].name;
    // Hard referential-integrity guard: NEVER allow deletion if referenced (even for ADMIN / SHOP_ADMIN; no force bypass)
    const usage = await checkProcessMasterUsageBreakdown({ shopId, code, name });
    if (usage.inUse) {
      return res.status(409).json({
        success: false,
        in_use: true,
        usage_count: usage.totalCount,
        usage_breakdown: usage.breakdown,
        usage_summary: usage.summary,
        message: usage.message,
      });
    }
    await query(`DELETE FROM production_processes WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    res.json({ success: true, message: `Deleted process ${code}.` });
  } catch (err) {
    console.error('[deleteProcess Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete process.', error: err.message });
  }
};

export const importProcesses = async (req, res) => {
  const client = await getClient();
  try {
    await ensureProductionTables();
    await ensureAuditColumnsForTables(['production_processes']);
    const shopId = req.shopId;
    const actor = getAuditActor(req);
    const items = Array.isArray(req.body?.processes) ? req.body.processes : [];
    if (items.length === 0) {
      return res.status(400).json({ success: false, message: 'No process rows provided for import.' });
    }

    await client.query('BEGIN');
    let importedCount = 0;
    for (let i = 0; i < items.length; i += 1) {
      const p = items[i];
      const code = String(p?.code || '').trim().toUpperCase();
      const name = String(p?.name || '').trim();
      if (!code || !name) continue;

      const impSeq = Number(p.seq_order ?? p.sequence_order ?? i + 1);
      const impApproval = p.approval_required !== undefined ? Boolean(p.approval_required) : Boolean(p.requires_qc);
      const impLabourMode = normalizeLabourMode(p.labour_mode, p.labour_per);
      const impLabourPer = String(p.labour_per || 'PCS').trim().toUpperCase();

      await client.query(
        `INSERT INTO production_processes (
           id, shop_id, tenant_id, code, name, process_group, sequence_order, seq_order, allowed_loss_pct, dust_ratio,
           requires_qc, allow_metal_issue, allow_stone_issue, approval_required,
           default_labour_rate, labour_per, labour_mode, labour_exp_account,
           metal_loss_rules, worker_rate_cards, checklist_items, is_active, created_by_id, created_by_name
         )
         VALUES ($1,$2,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19::jsonb,$20,$21,$22)
         ON CONFLICT (shop_id, code)
         DO UPDATE SET
           tenant_id = EXCLUDED.tenant_id,
           name = EXCLUDED.name,
           process_group = EXCLUDED.process_group,
           sequence_order = EXCLUDED.sequence_order,
           seq_order = EXCLUDED.seq_order,
           allowed_loss_pct = EXCLUDED.allowed_loss_pct,
           dust_ratio = EXCLUDED.dust_ratio,
           requires_qc = EXCLUDED.requires_qc,
           allow_metal_issue = EXCLUDED.allow_metal_issue,
           allow_stone_issue = EXCLUDED.allow_stone_issue,
           approval_required = EXCLUDED.approval_required,
           default_labour_rate = EXCLUDED.default_labour_rate,
           labour_per = EXCLUDED.labour_per,
           labour_mode = EXCLUDED.labour_mode,
           labour_exp_account = EXCLUDED.labour_exp_account,
           is_active = EXCLUDED.is_active,
           updated_by_id = EXCLUDED.created_by_id,
           updated_by_name = EXCLUDED.created_by_name,
           updated_at = NOW()`,
        [
          crypto.randomUUID(),
          shopId,
          code,
          name,
          String(p.process_group || 'PRODUCTION').trim(),
          impSeq,
          Number(p.allowed_loss_pct || 0),
          Number(p.dust_ratio || 0),
          impApproval,
          p.allow_metal_issue !== false,
          Boolean(p.allow_stone_issue),
          impApproval,
          Number(p.default_labour_rate || 0),
          impLabourPer,
          impLabourMode,
          String(p.labour_exp_account || '').trim(),
          JSON.stringify(Array.isArray(p.metal_loss_rules) ? p.metal_loss_rules : []),
          JSON.stringify(Array.isArray(p.worker_rate_cards) ? p.worker_rate_cards : []),
          JSON.stringify(Array.isArray(p.checklist_items) ? p.checklist_items : []),
          p.is_active !== false,
          actor.id,
          actor.name,
        ]
      );
      importedCount += 1;
    }
    await client.query('COMMIT');
    res.json({ success: true, imported_count: importedCount, message: `Imported ${importedCount} process(es).` });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[importProcesses Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to import processes.', error: err.message });
  } finally {
    client.release();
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
      process_due_dates = {}, stage_schedule = [],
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
      `SELECT id, npd_request_id FROM production_sku_boms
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
    const jobId = crypto.randomUUID();
    const jobNo = String(allocatedNum);
    const normSched = normalizeStageSchedule({
      process_sequence,
      process_due_dates,
      stage_schedule,
    });
    const derivedTargetReady = deriveTargetReadyDate({
      stage_schedule: normSched.stageSchedule,
      process_due_dates: normSched.processDueDates,
      del_date: del_date || oi.del_date,
    });
    const jobRes = await client.query(
      `INSERT INTO production_jobs (
         id, shop_id, job_no, order_id, order_item_id, order_no, order_date, client_id, client_code, client_name, ref_no,
         sku, item_name, metal, color, size, ord_pcs, job_pcs, gross_wt, net_wt,
         is_repair, repair_flag, repair_cycle, costing_status,
         process_sequence, process_due_dates, stage_schedule, prod_date, del_date, target_ready_date, jlot_no, remarks,
         created_by_id, created_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$21,0,'PENDING',$22::jsonb,$23::jsonb,$24::jsonb,$25,$26,$31,$27,$28,$29,$30)
       RETURNING *`,
      [
        jobId, shopId, jobNo, oi.order_id, oi.id, oi.order_no, oi.order_date,
        oi.client_id || null, oi.client_code || null, oi.client_name, oi.ref_no, oi.sku, oi.item_name, oi.metal, oi.color, oi.size,
        oi.pcs, Number(job_pcs || 1), oi.gross_wt, oi.net_wt, Boolean(is_repair),
        JSON.stringify(normSched.processSequence),
        JSON.stringify(normSched.processDueDates),
        JSON.stringify(normSched.stageSchedule),
        prod_date || null, del_date || null, jlot_no, remarks,
        actor.id, actor.name, derivedTargetReady,
      ]
    );

    await syncJobProcessStagesTx({
      dbExec: (sql, params) => client.query(sql, params),
      shopId,
      jobId,
      processSequence: normSched.processSequence,
      processDueDates: normSched.processDueDates,
      stageSchedule: normSched.stageSchedule,
      actor,
    });

    await createWorkshopJobCardTx({
      dbExec: (sql, params) => client.query(sql, params),
      tenantId: shopId,
      actor,
      orderId: oi.order_id,
      orderItemId: oi.id,
      productionJobId: jobId,
      orderNo: oi.order_no,
      skuId: bomCheck.rows[0].id,
      sku: oi.sku,
      itemName: oi.item_name,
      npdRequestId: oi.npd_request_id || bomCheck.rows[0].npd_request_id || null,
      qtyPcs: Number(job_pcs || 1),
      grossWt: Number(oi.gross_wt || 0),
      netWt: Number(oi.net_wt || 0),
      metalType: oi.metal,
      purityTouch: oi.fineness,
      clientId: oi.client_id,
      clientCode: oi.client_code,
      clientName: oi.client_name,
      delDate: del_date || oi.del_date,
      prodDate: prod_date,
      remarks,
      requestedJobNo: jobNo,
      processCodes: normSched.processSequence,
    });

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

export const updateJobProcessDefinition = async (req, res) => {
  const client = await getClient();
  try {
    await ensureProductionTables();
    const { id } = req.params;
    const shopId = req.shopId;
    const { process_sequence = [], process_due_dates = {}, stage_schedule = [] } = req.body || {};

    await client.query('BEGIN');
    const jobRes = await client.query(
      `SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (jobRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job card not found for this shop.' });
    }
    const job = jobRes.rows[0];
    const actor = getAuditActor(req);

    const synced = await syncJobProcessStagesTx({
      dbExec: (sql, params) => client.query(sql, params),
      shopId,
      jobId: job.id,
      processSequence: process_sequence,
      processDueDates: process_due_dates,
      stageSchedule: stage_schedule,
      actor,
    });

    if (synced.processSequence.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Select at least one stage in the Job Process Definition.' });
    }

    const clampedIdx = Math.min(
      Math.max(0, Number(job.current_process_idx || 0)),
      Math.max(0, synced.processSequence.length - 1)
    );

    const derivedTargetReady = deriveTargetReadyDate({
      stage_schedule: synced.stageSchedule,
      process_due_dates: synced.processDueDates,
      del_date: job.del_date,
      target_ready_date: job.target_ready_date,
    });

    const updRes = await client.query(
      `UPDATE production_jobs
       SET process_sequence = $1::jsonb,
           process_due_dates = $2::jsonb,
           stage_schedule = $3::jsonb,
           target_ready_date = COALESCE($9, target_ready_date),
           current_process_idx = $4,
           updated_by_id = $7,
           updated_by_name = $8,
           updated_at = NOW()
       WHERE id = $5 AND shop_id = $6
       RETURNING *`,
      [
        JSON.stringify(synced.processSequence),
        JSON.stringify(synced.processDueDates),
        JSON.stringify(synced.stageSchedule),
        clampedIdx,
        job.id,
        shopId,
        actor.id,
        actor.name,
        derivedTargetReady,
      ]
    );

    await client.query('COMMIT');
    const canSeeNames = isClientPiiAuthorized(req.user);
    res.json({ success: true, job: maskClientNameForRole(updRes.rows[0], canSeeNames) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[updateJobProcessDefinition Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update job process definition', error: err.message });
  } finally {
    client.release();
  }
};

export const createRepairJobFromStock = async (req, res) => {
  const client = await getClient();
  try {
    await ensureProductionTables();
    const shopId = req.shopId;
    const {
      inventory_item_id,
      qty = 1,
      reason = '',
      process_sequence = [],
      process_due_dates = {},
      stage_schedule = [],
      remarks = '',
    } = req.body || {};

    if (!inventory_item_id) {
      return res.status(400).json({ success: false, message: 'Select a costed inventory item to repair.' });
    }
    const repairQty = Number(qty || 1);
    if (!Number.isFinite(repairQty) || repairQty <= 0) {
      return res.status(400).json({ success: false, message: 'Repair quantity must be greater than zero.' });
    }

    await client.query('BEGIN');
    const invRes = await client.query(
      `SELECT * FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [inventory_item_id, shopId]
    );
    if (invRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Inventory item not found for this shop.' });
    }
    const inv = invRes.rows[0];
    if (inv.category !== 'Jewellery') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Repair from Stock applies to finished Jewellery items posted via Costing.' });
    }

    const itemVault = String(inv.vault_location || 'MAIN_VAULT').toUpperCase().trim() || 'MAIN_VAULT';
    if (!checkLocationScope({ user: req.user, location: itemVault })) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Access denied: Vault '${itemVault}' is outside your assigned location scope.`,
      });
    }

    const availableStock = Math.max(0, Number(inv.current_stock || 0) - Number(inv.approval_reserved_qty || 0));
    if (repairQty > availableStock + 0.0001) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Requested repair qty (${repairQty}) exceeds available unreserved stock (${availableStock}) in '${itemVault}'.`,
      });
    }

    // Locate linked costing record & original job card (must reuse existing/original job_no)
    const invOriginJobNo = normalizeNumericJobStr(inv.origin_job_no);
    const costingLookupRes = await client.query(
      `SELECT * FROM ready_jewellery_costings
       WHERE shop_id = $1
         AND (inventory_posted = TRUE OR UPPER(COALESCE(status, '')) = 'POSTED')
         AND (
           inventory_item_id = $2
           OR ($3::text <> '' AND UPPER(REPLACE(COALESCE(job_no, ''), 'JOB-', '')) = UPPER($3))
         )
       ORDER BY created_at DESC
       LIMIT 1`,
      [shopId, inv.id, invOriginJobNo || '']
    );
    const linkedCosting = costingLookupRes.rows[0] || null;
    if (!linkedCosting && String(inv.origin_type || '').toUpperCase() !== 'PRODUCTION') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Selected inventory item is not linked to a posted Costing / Production job card.',
      });
    }

    const candidateJobId = linkedCosting?.job_id || null;
    const candidateJobNo = normalizeNumericJobStr(linkedCosting?.job_no || invOriginJobNo);
    const jobLookupRes = candidateJobId
      ? await client.query(`SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2 FOR UPDATE`, [candidateJobId, shopId])
      : candidateJobNo
        ? await client.query(
            `SELECT * FROM production_jobs
             WHERE shop_id = $1 AND UPPER(REPLACE(COALESCE(job_no, ''), 'JOB-', '')) = UPPER($2)
             LIMIT 1 FOR UPDATE`,
            [shopId, candidateJobNo]
          )
        : { rowCount: 0, rows: [] };

    if (jobLookupRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Original Job Card for this inventory item was not found in this shop.',
      });
    }
    const origJob = jobLookupRes.rows[0];
    if (String(origJob.status || '').toUpperCase() !== 'COMPLETED') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Job #${normalizeNumericJobStr(origJob.job_no)} is currently '${origJob.status}' in production. Complete its active cycle before creating another Repair from Stock.`,
      });
    }

    const actor = getAuditActor(req);
    const nextCycle = Number(origJob.repair_cycle || 0) + 1;
    const reusedJobNo = normalizeNumericJobStr(origJob.job_no);

    const hasExplicitSchedule =
      (Array.isArray(stage_schedule) && stage_schedule.length > 0) ||
      (Array.isArray(process_sequence) && process_sequence.length > 0);
    const synced = await syncJobProcessStagesTx({
      dbExec: (sql, params) => client.query(sql, params),
      shopId,
      jobId: origJob.id,
      processSequence: hasExplicitSchedule ? process_sequence : origJob.process_sequence || [],
      processDueDates: hasExplicitSchedule ? process_due_dates : origJob.process_due_dates || {},
      stageSchedule: hasExplicitSchedule ? stage_schedule : origJob.stage_schedule || [],
      actor,
    });

    if (synced.processSequence.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Select at least one repair process stage.' });
    }

    // Deduct/lock inventory stock back into Production cleanly
    const nextInvStock = Math.max(0, Number((Number(inv.current_stock || 0) - repairQty).toFixed(3)));
    const minInvStock = Number(inv.minimum_stock || 1);
    const nextInvStatus =
      nextInvStock <= 0
        ? 'OUT_OF_STOCK'
        : nextInvStock <= minInvStock
          ? 'LOW_STOCK'
          : 'IN_STOCK';

    await client.query(
      `UPDATE inventory_items
       SET current_stock = $1,
           status = $2,
           updated_by_id = $5,
           updated_by_name = $6,
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4`,
      [nextInvStock, nextInvStatus, inv.id, shopId, actor.id, actor.name]
    );

    const cleanReason = String(reason || remarks || '').trim();
    const nextRemarks = cleanReason
      ? `${origJob.remarks ? `${origJob.remarks} | ` : ''}Repair C${nextCycle}: ${cleanReason}`
      : origJob.remarks || `Repair Cycle ${nextCycle} from Stock (${inv.sku})`;

    const repairTargetReady = deriveTargetReadyDate({
      stage_schedule: synced.stageSchedule,
      process_due_dates: synced.processDueDates,
      del_date: origJob.del_date,
      target_ready_date: origJob.target_ready_date,
    });

    const updJobRes = await client.query(
      `UPDATE production_jobs
       SET is_repair = TRUE,
           repair_flag = TRUE,
           repair_cycle = $1,
           repair_source_inventory_id = $2,
           repair_source_costing_id = $3,
           repair_reason = $4,
           job_pcs = $5,
           status = 'IN_PROGRESS',
           qc_status = 'PENDING',
           current_process_idx = 0,
           costing_status = 'PENDING',
           costing_voucher_id = NULL,
           process_sequence = $6::jsonb,
           process_due_dates = $7::jsonb,
           stage_schedule = $8::jsonb,
           target_ready_date = COALESCE($14, target_ready_date),
           remarks = $9,
           stage_updated_at = NOW(),
           updated_by_id = $12,
           updated_by_name = $13,
           updated_at = NOW()
       WHERE id = $10 AND shop_id = $11
       RETURNING *`,
      [
        nextCycle,
        inv.id,
        linkedCosting?.id || null,
        cleanReason,
        repairQty,
        JSON.stringify(synced.processSequence),
        JSON.stringify(synced.processDueDates),
        JSON.stringify(synced.stageSchedule),
        nextRemarks,
        origJob.id,
        shopId,
        actor.id,
        actor.name,
        repairTargetReady,
      ]
    );

    const unitCost = Number(inv.cost_price || linkedCosting?.unit_cost || 0);
    await client.query(
      `INSERT INTO stock_transactions (
         id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
         invoice_no, origin_type, origin_ref, origin_job_no, notes, performed_by,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,'ADJUSTMENT',$4,$5,$6,$7,'REPAIR',$8,$9,$10,$11,$12,$13,$12,$13)`,
      [
        crypto.randomUUID(),
        shopId,
        inv.id,
        repairQty,
        unitCost,
        Number((repairQty * unitCost).toFixed(2)),
        `REPAIR-JOB-${reusedJobNo}-C${nextCycle}`,
        inv.origin_ref || (linkedCosting ? `COSTING-${linkedCosting.vr_no}` : 'COSTING'),
        reusedJobNo,
        `Repair from Stock -> Job #${reusedJobNo} (Cycle ${nextCycle})${cleanReason ? `: ${cleanReason}` : ''}`,
        actor.id || null,
        actor.id,
        actor.name,
      ]
    );

    await client.query(
      `INSERT INTO production_repair_logs (
         id, shop_id, job_id, job_no, repair_cycle, inventory_item_id,
         costing_id, costing_voucher_id, sku, qty, vault_location, reason,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$13,$14)`,
      [
        crypto.randomUUID(),
        shopId,
        origJob.id,
        reusedJobNo,
        nextCycle,
        inv.id,
        linkedCosting?.id || null,
        linkedCosting?.voucher_id || null,
        inv.sku,
        repairQty,
        itemVault,
        cleanReason,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');
    const canSeeNames = isClientPiiAuthorized(req.user);
    res.status(200).json({
      success: true,
      reused_job_no: reusedJobNo,
      repair_cycle: nextCycle,
      message: `Repair from Stock initiated on existing Job #${reusedJobNo} (Cycle ${nextCycle}). Deducted ${repairQty} pc(s) from ${itemVault}.`,
      job: maskClientNameForRole(updJobRes.rows[0], canSeeNames),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[createRepairJobFromStock Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create repair job from stock', error: err.message });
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

    const [jobsRes, jobStagesRes, processesRes, bomsRes, ordersRes] = await Promise.all([
      query(`SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(
        `SELECT job_id, stage_order, process_code, stage_due_date, p_date, process_remark, stage_status
         FROM production_job_stages WHERE shop_id = $1 ORDER BY stage_order ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT code, name, is_active FROM production_processes WHERE shop_id = $1 ORDER BY sequence_order ASC, code ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, sku, item_name, metal, fineness, gross_wt, net_wt, fine_wt, wastage_pct, images
         FROM production_sku_boms WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT order_no, order_date, del_date FROM production_orders WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
    ]);

    const stagesByJob = new Map();
    for (const st of jobStagesRes.rows || []) {
      if (!stagesByJob.has(st.job_id)) stagesByJob.set(st.job_id, []);
      const stageIso = formatDateIso(st.p_date || st.stage_due_date) || null;
      stagesByJob.get(st.job_id).push({
        stage_order: Number(st.stage_order || 1),
        process_code: st.process_code,
        p_date: stageIso,
        stage_due_date: stageIso,
        process_remark: st.process_remark || '',
        stage_status: st.stage_status || 'PENDING',
      });
    }

    const processMap = new Map();
    for (const p of processesRes.rows || []) {
      if (p.code) processMap.set(String(p.code).toUpperCase(), p);
    }

    const bomMap = new Map();
    for (const b of bomsRes.rows || []) {
      if (b.sku) bomMap.set(String(b.sku).trim().toLowerCase(), b);
    }

    const orderMap = new Map();
    for (const o of ordersRes.rows || []) {
      if (o.order_no) orderMap.set(String(o.order_no).trim().toUpperCase(), o);
    }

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
    (jobsRes.rows || [])
      .filter((job) => checkLocationScope({ user: req.user, location: job.location_vault || 'MAIN_VAULT' }))
      .forEach((job) => {
      const normSched = normalizeStageSchedule({
        process_sequence: job.process_sequence || [],
        process_due_dates: job.process_due_dates || {},
        stage_schedule: stagesByJob.get(job.id) || job.stage_schedule || [],
      });
      const hydratedJob = {
        ...job,
        process_sequence: normSched.processSequence,
        process_due_dates: normSched.processDueDates,
        stage_schedule: normSched.stageSchedule,
      };
      const targetReadyDate =
        formatDateIso(job.target_ready_date) ||
        deriveTargetReadyDate({
          stage_schedule: normSched.stageSchedule,
          process_due_dates: normSched.processDueDates,
          del_date: job.del_date,
        }) ||
        null;

      const bomMeta = bomMap.get(String(job.sku || '').trim().toLowerCase()) || null;
      const orderMeta = orderMap.get(String(job.order_no || '').trim().toUpperCase()) || null;
      const skuImages = Array.isArray(bomMeta?.images) && bomMeta.images.length > 0
        ? bomMeta.images
        : job.snap_url
        ? [job.snap_url]
        : [];
      const jobPcs = Math.max(1, Number(job.job_pcs || job.ord_pcs || 1));
      const baseGrossWt = Number(job.gross_wt ?? (Number(bomMeta?.gross_wt || 0) * jobPcs));
      const baseNetWt = Number(job.net_wt ?? (Number(bomMeta?.net_wt || 0) * jobPcs));
      const upperJobStatus = String(job.status || 'IN_PROGRESS').toUpperCase();
      const isHold = ['QC_HOLD', 'HOLD', 'ON_HOLD', 'PENDING_APPROVAL'].includes(upperJobStatus);

      const seq = normSched.processSequence;
      seq.forEach((procCode, idx) => {
        const procUpper = String(procCode || '').toUpperCase();
        const procInfo = processMap.get(procUpper);
        const issVs = vouchers.filter(
          (v) => v.flow_run_id === job.id && v.voucher_type === 'ISSUE' && String(v.stage_name || '').toUpperCase() === procUpper
        );
        const retVs = vouchers.filter(
          (v) => v.flow_run_id === job.id && v.voucher_type === 'RETURN' && String(v.stage_name || '').toUpperCase() === procUpper
        );
        const issV = issVs[0] || null;
        const retV = retVs[0] || null;
        const issVoucherIds = new Set(issVs.map((v) => v.id));
        const retVoucherIds = new Set(retVs.map((v) => v.id));
        const issMats = materials.filter((m) => issVoucherIds.has(m.voucher_id));
        const retMats = materials.filter((m) => retVoucherIds.has(m.voucher_id));

        const issGross = issMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
        const issNet = issMats.reduce((s, m) => s + Number(m.net_wt || 0), 0);
        const issPcs = issMats.reduce((s, m) => s + Number(m.pcs || 0), 0);
        const retGross = retMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
        const retNet = retMats.reduce((s, m) => s + Number(m.net_wt || 0), 0);
        const retPcs = retMats.reduce((s, m) => s + Number(m.pcs || 0), 0);
        const scrap = retMats.reduce((s, m) => s + Number(m.scrap_wt || 0), 0);
        const dust = retMats.reduce((s, m) => s + Number(m.dust_wt || 0), 0);
        const lossWt = Math.max(0, issGross - (retGross + scrap + dust));
        const lossPct = issGross > 0 ? Number(((lossWt / issGross) * 100).toFixed(2)) : 0;

        const stageMeta = normSched.stageSchedule[idx] || {};
        const explicitStageStatus = String(stageMeta.stage_status || '').toUpperCase();
        let stageStatus = 'PENDING';
        if (job.status === 'COMPLETED' || idx < job.current_process_idx || explicitStageStatus === 'COMPLETED') {
          stageStatus = 'COMPLETED';
        } else if (idx === job.current_process_idx || explicitStageStatus === 'WIP') {
          stageStatus = 'WIP';
        }

        const stageDueIso = resolveStageDueDate(hydratedJob, procCode);
        const dueState = getStageDueStatus(stageDueIso, stageStatus === 'COMPLETED');
        const derivedMetalWt = issNet > 0 ? issNet : issGross > 0 ? issGross : baseNetWt;
        const issueVoucherLabel = issVs.length > 0 ? issVs.map((v) => v.voucher_no).filter(Boolean).join(', ') : '—';
        const returnVoucherLabel = retVs.length > 0 ? retVs.map((v) => v.voucher_no).filter(Boolean).join(', ') : '—';

        rows.push(
          maskClientNameForRole(
            {
              row_id: `${job.id}-${procCode}-${idx}`,
              job_id: job.id,
              job_no: job.job_no,
              repair_flag: Boolean(job.repair_flag || job.is_repair),
              repair_cycle: Number(job.repair_cycle || 0),
              order_no: job.order_no || '',
              ord_date: formatDateIso(orderMeta?.order_date || job.ord_date) || null,
              del_date: formatDateIso(job.del_date || orderMeta?.del_date) || null,
              client_code: job.client_code || null,
              client_name: job.client_name || 'Stock',
              sku: job.sku || '',
              item_name: job.item_name || bomMeta?.item_name || '',
              metal: job.metal || bomMeta?.metal || '',
              fineness: job.fineness || bomMeta?.fineness || '',
              process_code: procCode,
              process_name: procInfo?.name || procCode,
              stage_status: stageStatus,
              job_status: upperJobStatus,
              is_hold: isHold,
              costing_status: String(job.costing_status || 'PENDING').toUpperCase(),
              costing_voucher_id: job.costing_voucher_id || null,
              p_date: dueState.dueDate || null,
              stage_due_date: dueState.dueDate || null,
              target_ready_date: targetReadyDate,
              due_label: dueState.label || '',
              is_overdue: Boolean(dueState.isOverdue),
              is_due_today: Boolean(dueState.isDueToday),
              process_remark: stageMeta.process_remark || '',
              worker_name: retV?.worker_name || issV?.worker_name || '—',
              issue_voucher: issueVoucherLabel,
              return_voucher: returnVoucherLabel,
              iss_date: issV?.created_at || null,
              ret_date: retV?.created_at || null,
              job_pcs: jobPcs,
              ord_pcs: Number(job.ord_pcs || jobPcs),
              job_gross_wt: Number(baseGrossWt.toFixed(3)),
              job_net_wt: Number(baseNetWt.toFixed(3)),
              metal_wt: Number(derivedMetalWt.toFixed(3)),
              iss_pcs: issPcs,
              ret_pcs: retPcs,
              iss_gross_wt: Number(issGross.toFixed(3)),
              iss_net_wt: Number(issNet.toFixed(3)),
              ret_gross_wt: Number(retGross.toFixed(3)),
              ret_net_wt: Number(retNet.toFixed(3)),
              scrap_wt: Number(scrap.toFixed(3)),
              dust_wt: Number(dust.toFixed(3)),
              loss_wt: Number(lossWt.toFixed(3)),
              loss_pct: lossPct,
              allow_loss_pct: Number(bomMeta?.wastage_pct || 0),
              qc_status: job.qc_status || 'PENDING',
              sku_images: skuImages,
              created_by_id: job.created_by_id || null,
              created_by_name: job.created_by_name || null,
              updated_by_id: job.updated_by_id || null,
              updated_by_name: job.updated_by_name || null,
              created_at: job.created_at,
              updated_at: job.updated_at || null,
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
