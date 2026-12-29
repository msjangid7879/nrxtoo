import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureInventoryOpsTables } from '../inventory/inventoryOpsController.js';
import { ensureSkuBomTables } from '../inventory/skuBomController.js';
import { ensureProductionTables } from './productionController.js';
import {
  buildPostedJobIndex,
  computeReadyCostingTotals,
  computeVoucherTotals,
  extractJobCostingLineDefaults,
  extractLockedJobSpecs,
  isJobEligibleForCosting,
  isJobPipelineCompleted,
  normalizeCostingJobNo,
} from '../../utils/costingCalculations.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { resolveHsnCode } from '../../utils/accountingCalculations.js';
import { emitFmsDomainEvent } from '../fms/fmsAutomationService.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { deriveTargetReadyDate, formatDateIso, normalizeStageSchedule } from '../../utils/productionScheduleUtils.js';

let costingTableEnsured = false;

export const ensureCostingTables = async () => {
  if (costingTableEnsured) return;
  await ensureInventoryOpsTables();
  await ensureSkuBomTables();
  await ensureProductionTables();

  await query(`
    CREATE TABLE IF NOT EXISTS ready_jewellery_costings (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      vr_no VARCHAR(40) NOT NULL,
      vr_seq INTEGER,
      vr_date DATE DEFAULT CURRENT_DATE,
      job_id VARCHAR(36),
      job_no VARCHAR(40),
      sku_bom_id VARCHAR(36),
      sku VARCHAR(80) NOT NULL,
      design_no VARCHAR(80),
      item_name VARCHAR(255),
      client_id INTEGER,
      client_code VARCHAR(40),
      client_name VARCHAR(180),
      vault_location VARCHAR(40) DEFAULT 'MAIN_VAULT',
      metal VARCHAR(60) DEFAULT 'Gold',
      purity VARCHAR(40) DEFAULT '22K (916)',
      loss_pct NUMERIC(6,2) DEFAULT 0,
      fine_pct NUMERIC(6,3) DEFAULT 91.6,
      color VARCHAR(40) DEFAULT 'Yellow',
      size VARCHAR(40) DEFAULT '',
      pcs INTEGER DEFAULT 1,
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      fine_wt NUMERIC(12,3) DEFAULT 0,
      stone_wt NUMERIC(12,3) DEFAULT 0,
      comp_wt NUMERIC(12,3) DEFAULT 0,
      ghat_wt NUMERIC(12,3) DEFAULT 0,
      metal_rate NUMERIC(12,2) DEFAULT 0,
      metal_amt NUMERIC(14,2) DEFAULT 0,
      stone_amt NUMERIC(14,2) DEFAULT 0,
      setting_amt NUMERIC(14,2) DEFAULT 0,
      comp_amt NUMERIC(14,2) DEFAULT 0,
      labour_amt NUMERIC(14,2) DEFAULT 0,
      hallmarking_charges NUMERIC(12,2) DEFAULT 0,
      plating_charges NUMERIC(12,2) DEFAULT 0,
      other_charges NUMERIC(12,2) DEFAULT 0,
      total_labour_cost NUMERIC(14,2) DEFAULT 0,
      total_cost NUMERIC(14,2) DEFAULT 0,
      unit_cost NUMERIC(14,2) DEFAULT 0,
      markup_pct NUMERIC(6,2) DEFAULT 0,
      selling_price NUMERIC(14,2) DEFAULT 0,
      stone_bom JSONB DEFAULT '[]'::jsonb,
      component_bom JSONB DEFAULT '[]'::jsonb,
      labour_details JSONB DEFAULT '{}'::jsonb,
      notes TEXT DEFAULT '',
      status VARCHAR(30) DEFAULT 'DRAFT',
      inventory_posted BOOLEAN DEFAULT FALSE,
      inventory_item_id VARCHAR(36),
      stock_txn_id VARCHAR(60),
      mark_job_completed BOOLEAN DEFAULT TRUE,
      posted_at TIMESTAMP,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, vr_no)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS ready_jewellery_costing_vouchers (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      vr_no VARCHAR(40) NOT NULL,
      vr_seq INTEGER,
      vr_date DATE DEFAULT CURRENT_DATE,
      supplier_name VARCHAR(180) DEFAULT '',
      ref_no VARCHAR(80) DEFAULT '',
      vnd_ref_no VARCHAR(80) DEFAULT '',
      currency VARCHAR(20) DEFAULT 'INR',
      exchange_rate NUMERIC(12,6) DEFAULT 1,
      associate_name VARCHAR(150) DEFAULT '',
      remarks TEXT DEFAULT '',
      attachments JSONB DEFAULT '[]'::jsonb,
      tag_template VARCHAR(20) DEFAULT 'Tag-1',
      status VARCHAR(30) DEFAULT 'DRAFT',
      inventory_posted BOOLEAN DEFAULT FALSE,
      posted_at TIMESTAMP,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, vr_no)
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_costings_shop_date ON ready_jewellery_costings (shop_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_costing_vouchers_shop_date ON ready_jewellery_costing_vouchers (shop_id, created_at DESC)`);
  await query(`ALTER TABLE ready_jewellery_costings DROP CONSTRAINT IF EXISTS ready_jewellery_costings_shop_id_vr_no_key`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS order_no VARCHAR(40)`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS voucher_id VARCHAR(36)`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS line_no INTEGER DEFAULT 1`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS category_item VARCHAR(100) DEFAULT 'Jewellery'`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS collection VARCHAR(100) DEFAULT ''`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS prod_loss_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS prod_loss_pct NUMERIC(8,3) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS tot_net_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS dia_wt_ct NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS cs_wt_ct NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS metal_crate NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS metal_camt NUMERIC(14,2) DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS currency VARCHAR(20) DEFAULT 'INR'`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(12,6) DEFAULT 1`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(180) DEFAULT ''`);
  await ensureAuditColumnsForTables([
    'ready_jewellery_costings',
    'ready_jewellery_costing_vouchers',
    'inventory_items',
    'stock_transactions',
    'production_jobs',
    'production_sku_boms',
  ]);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS ref_no VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS vnd_ref_no VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS associate_name VARCHAR(150) DEFAULT ''`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS labour_lines JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS sku_images JSONB DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS repair_cycle INTEGER DEFAULT 0`);
  await query(`ALTER TABLE ready_jewellery_costings ADD COLUMN IF NOT EXISTS target_ready_date DATE`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS costing_status VARCHAR(30) DEFAULT 'PENDING'`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS costing_voucher_id VARCHAR(36)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_flag BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS repair_cycle INTEGER DEFAULT 0`);
  await query(`CREATE INDEX IF NOT EXISTS idx_costings_voucher_id ON ready_jewellery_costings (shop_id, voucher_id)`);
  try {
    await query(
      `UPDATE production_jobs j
       SET costing_status = 'POSTED',
           costing_voucher_id = COALESCE(j.costing_voucher_id, c.voucher_id, c.id)
       FROM ready_jewellery_costings c
       WHERE c.shop_id = j.shop_id
         AND (c.inventory_posted = TRUE OR UPPER(COALESCE(c.status, '')) = 'POSTED')
         AND (c.job_id = j.id OR UPPER(REPLACE(COALESCE(j.job_no, ''), 'JOB-', '')) = UPPER(REPLACE(COALESCE(c.job_no, ''), 'JOB-', '')))
         AND COALESCE(j.costing_status, 'PENDING') <> 'POSTED'
         AND COALESCE(j.repair_flag, FALSE) = FALSE`
    );
  } catch {
    // ignore partial schema states on initial startup
  }
  costingTableEnsured = true;
};

export const computeNextCostingVrNo = async (shopId, dbExec = query) => {
  const [cRes, vRes] = await Promise.all([
    dbExec(`SELECT vr_no, vr_seq FROM ready_jewellery_costings WHERE shop_id = $1`, [shopId]),
    dbExec(`SELECT vr_no, vr_seq FROM ready_jewellery_costing_vouchers WHERE shop_id = $1`, [shopId]),
  ]);
  let maxSeq = 0;
  const used = new Set();
  for (const row of [...(cRes.rows || []), ...(vRes.rows || [])]) {
    if (Number.isFinite(Number(row.vr_seq)) && Number(row.vr_seq) > maxSeq) {
      maxSeq = Number(row.vr_seq);
    }
    const clean = String(row.vr_no || '').trim();
    if (clean) used.add(clean.toUpperCase());
    if (/^\d+$/.test(clean)) {
      const n = parseInt(clean, 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  let candidate = maxSeq + 1;
  while (used.has(String(candidate))) {
    candidate += 1;
  }
  return { vrSeq: candidate, vrNo: String(candidate) };
};

const groupRowsIntoVouchers = ({ vouchersRows = [], costingsRows = [], allJobsMap = new Map(), canSeeNames = false }) => {
  const voucherHeaderMap = new Map((vouchersRows || []).map((v) => [v.id, v]));
  const grouped = new Map();

  const maskedCostings = (costingsRows || []).map((c) => {
    const linkedJob = c.job_id ? allJobsMap.get(c.job_id) : null;
    const rowTargetReady =
      formatDateIso(c.target_ready_date) ||
      formatDateIso(linkedJob?.target_ready_date) ||
      formatDateIso(linkedJob?.del_date) ||
      null;
    return maskClientNameForRole(
      {
        ...c,
        order_no: c.order_no || linkedJob?.order_no || '',
        target_ready_date: rowTargetReady,
        linked_job_status: linkedJob ? linkedJob.status : null,
        linked_job_completed: linkedJob ? isJobPipelineCompleted(linkedJob) : null,
      },
      canSeeNames
    );
  });

  for (const row of maskedCostings) {
    const key = row.voucher_id || row.id;
    if (!grouped.has(key)) {
      const hdr = row.voucher_id ? voucherHeaderMap.get(row.voucher_id) : null;
      grouped.set(key, {
        id: key,
        is_voucher: Boolean(hdr || row.voucher_id),
        vr_no: hdr?.vr_no || row.vr_no,
        vr_seq: hdr?.vr_seq || row.vr_seq,
        vr_date: hdr?.vr_date || row.vr_date,
        supplier_name: hdr?.supplier_name ?? row.supplier_name ?? '',
        ref_no: hdr?.ref_no ?? row.ref_no ?? '',
        vnd_ref_no: hdr?.vnd_ref_no ?? row.vnd_ref_no ?? '',
        currency: hdr?.currency || row.currency || 'INR',
        exchange_rate: Number(hdr?.exchange_rate || row.exchange_rate || 1),
        associate_name: hdr?.associate_name ?? row.associate_name ?? '',
        remarks: hdr?.remarks ?? row.notes ?? '',
        attachments: Array.isArray(hdr?.attachments)
          ? hdr.attachments
          : Array.isArray(row.attachments)
          ? row.attachments
          : [],
        tag_template: hdr?.tag_template || 'Tag-1',
        status: hdr?.status || row.status || 'DRAFT',
        inventory_posted: Boolean(hdr ? hdr.inventory_posted : row.inventory_posted),
        posted_at: hdr?.posted_at || row.posted_at || null,
        created_at: hdr?.created_at || row.created_at,
        rows: [],
      });
    }
    grouped.get(key).rows.push(row);
  }

  for (const hdr of vouchersRows || []) {
    if (!grouped.has(hdr.id)) {
      grouped.set(hdr.id, {
        ...hdr,
        is_voucher: true,
        rows: [],
      });
    }
  }

  const vouchers = Array.from(grouped.values()).map((v) => {
    const sortedRows = [...v.rows].sort((a, b) => Number(a.line_no || 1) - Number(b.line_no || 1));
    const totals = computeVoucherTotals(sortedRows);
    let maxTargetReady = '';
    for (const r of sortedRows) {
      const iso = formatDateIso(r.target_ready_date);
      if (iso && iso > maxTargetReady) maxTargetReady = iso;
    }
    return {
      ...v,
      rows: sortedRows,
      target_ready_date: maxTargetReady || null,
      inventory_posted: v.inventory_posted || sortedRows.some((r) => Boolean(r.inventory_posted)),
      totals,
    };
  });

  vouchers.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  return { costings: maskedCostings, vouchers };
};

export const getCostingsBootstrap = async (req, res) => {
  try {
    await ensureCostingTables();
    const shopId = req.shopId;
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [vrInfo, vouchersRes, costingsRes, jobsRes, jobStagesRes, bomsRes, ordItemsRes, ordsRes, invRes] = await Promise.all([
      computeNextCostingVrNo(shopId),
      query(`SELECT * FROM ready_jewellery_costing_vouchers WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM ready_jewellery_costings WHERE shop_id = $1 ORDER BY created_at DESC, line_no ASC`, [shopId]),
      query(`SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT job_id, stage_order, process_code, stage_due_date, p_date, process_remark, stage_status FROM production_job_stages WHERE shop_id = $1 ORDER BY stage_order ASC`, [shopId]).catch(() => ({ rows: [] })),
      query(`SELECT * FROM production_sku_boms WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE ORDER BY updated_at DESC`, [shopId]),
      query(`SELECT id, order_id, sku, design_no, fineness, del_date, stone_bom, component_bom, gross_wt, net_wt, loss_pct, metal_rate, labour_amt, labour_details FROM production_order_items WHERE shop_id = $1`, [shopId]),
      query(`SELECT id, order_no, del_date, client_id, client_code, client_name FROM production_orders WHERE shop_id = $1`, [shopId]),
      query(`SELECT id, sku, name, category, vault_location, current_stock, cost_price, selling_price, origin_type, origin_ref, origin_job_no FROM inventory_items WHERE shop_id = $1 AND category = 'Jewellery' ORDER BY created_at DESC`, [shopId]),
    ]);

    // Derive floor production loss per job card & active karigars safely
    const lossByJobId = new Map();
    const suppliersSet = new Set();
    try {
      const [vRes, mRes, staffRes] = await Promise.all([
        query(`SELECT id, flow_run_id, voucher_type, worker_name FROM job_card_vouchers WHERE shop_id = $1`, [shopId]),
        query(`SELECT voucher_id, gross_wt, scrap_wt, dust_wt FROM job_card_materials WHERE shop_id = $1`, [shopId]),
        query(`SELECT name, role, designation FROM hr_employees WHERE shop_id = $1 AND COALESCE(status, 'Active') <> 'Inactive' ORDER BY name ASC`, [shopId]).catch(() => ({ rows: [] })),
      ]);
      for (const s of staffRes.rows || []) {
        if (s.name) suppliersSet.add(String(s.name).trim());
      }
      const issByJob = new Map();
      const retByJob = new Map();
      const vTypeMap = new Map();
      for (const v of vRes.rows || []) {
        if (v.worker_name) suppliersSet.add(String(v.worker_name).trim());
        vTypeMap.set(v.id, v);
      }
      for (const m of mRes.rows || []) {
        const v = vTypeMap.get(m.voucher_id);
        if (!v?.flow_run_id) continue;
        if (v.voucher_type === 'ISSUE') {
          issByJob.set(v.flow_run_id, (issByJob.get(v.flow_run_id) || 0) + Number(m.gross_wt || 0));
        } else if (v.voucher_type === 'RETURN') {
          retByJob.set(
            v.flow_run_id,
            (retByJob.get(v.flow_run_id) || 0) + Number(m.gross_wt || 0) + Number(m.scrap_wt || 0) + Number(m.dust_wt || 0)
          );
        }
      }
      for (const [jid, issWt] of issByJob.entries()) {
        const retWt = retByJob.get(jid) || 0;
        if (issWt > 0 && retWt > 0) {
          lossByJobId.set(jid, Math.max(0, Number((issWt - retWt).toFixed(3))));
        }
      }
    } catch {
      // ignore if voucher/employee tables not initialized yet
    }

    const oiMap = new Map((ordItemsRes.rows || []).map((oi) => [oi.id, oi]));
    const ordMap = new Map((ordsRes.rows || []).map((o) => [o.id, o]));
    const bomBySku = new Map((bomsRes.rows || []).map((b) => [String(b.sku || '').toUpperCase().trim(), b]));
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

    const hydratedJobs = (jobsRes.rows || []).map((j) => {
      const oi = oiMap.get(j.order_item_id);
      const ord = ordMap.get(j.order_id);
      const bom = bomBySku.get(String(j.sku || '').toUpperCase().trim());
      const normSched = normalizeStageSchedule({
        process_sequence: j.process_sequence || [],
        process_due_dates: j.process_due_dates || {},
        stage_schedule: stagesByJob.get(j.id) || j.stage_schedule || [],
      });
      const derivedTargetReady =
        formatDateIso(j.target_ready_date) ||
        deriveTargetReadyDate({
          stage_schedule: normSched.stageSchedule,
          process_due_dates: normSched.processDueDates,
          del_date: j.del_date || oi?.del_date || ord?.del_date,
        }) ||
        null;
      const hydratedJ = {
        ...j,
        target_ready_date: derivedTargetReady,
        process_sequence: normSched.processSequence,
        process_due_dates: normSched.processDueDates,
        stage_schedule: normSched.stageSchedule,
        stages: normSched.stageSchedule,
      };
      const defaults = extractJobCostingLineDefaults({
        job: hydratedJ,
        orderItem: oi,
        orderRow: ord,
        bom,
        prodLossWt: lossByJobId.get(j.id) || 0,
      });
      return maskClientNameForRole(
        {
          ...hydratedJ,
          ...defaults,
          fineness: defaults.purity,
          labour_rate: bom?.labour_rate || 0,
        },
        canSeeNames
      );
    });

    const jobRepairCycleMap = new Map(
      (jobsRes.rows || []).map((j) => [String(j.id), Number(j.repair_cycle || 0)])
    );
    const { postedJobIds, postedJobNos } = buildPostedJobIndex(costingsRes.rows || [], null, {
      includeDrafts: true,
      jobRepairCycleMap,
    });
    const allJobsMap = new Map(hydratedJobs.map((j) => [j.id, j]));
    const eligibleJobs = hydratedJobs.filter((j) =>
      isJobEligibleForCosting({ job: j, postedJobIds, postedJobNos })
    );

    const { costings: hydratedCostings, vouchers } = groupRowsIntoVouchers({
      vouchersRows: vouchersRes.rows || [],
      costingsRows: costingsRes.rows || [],
      allJobsMap,
      canSeeNames,
    });

    res.json({
      success: true,
      can_view_names: canSeeNames,
      next_vr_no: vrInfo.vrNo,
      costings: hydratedCostings,
      vouchers,
      jobs: eligibleJobs,
      eligible_jobs: eligibleJobs,
      suppliers: Array.from(suppliersSet).filter(Boolean).sort(),
      boms: (bomsRes.rows || []).map((b) => maskClientNameForRole(b, canSeeNames)),
      inventory_items: invRes.rows || [],
    });
  } catch (err) {
    console.error('[getCostingsBootstrap Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load costing workspace', error: err.message });
  }
};

export const listCostings = async (req, res) => {
  try {
    await ensureCostingTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const [vRes, cRes] = await Promise.all([
      query(`SELECT * FROM ready_jewellery_costing_vouchers WHERE shop_id = $1 ORDER BY created_at DESC`, [req.shopId]),
      query(`SELECT * FROM ready_jewellery_costings WHERE shop_id = $1 ORDER BY created_at DESC, line_no ASC`, [req.shopId]),
    ]);
    const { costings, vouchers } = groupRowsIntoVouchers({
      vouchersRows: vRes.rows || [],
      costingsRows: cRes.rows || [],
      canSeeNames,
    });
    res.json({
      success: true,
      can_view_names: canSeeNames,
      costings,
      vouchers,
    });
  } catch (err) {
    console.error('[listCostings Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to list costings', error: err.message });
  }
};

/**
 * Persist one costing line row (with job pipeline gate, locked job identity specs, and idempotent Inventory-IN).
 */
const persistCostingRowTx = async ({
  dbExec,
  shopId,
  userId,
  actor = { id: null, name: null },
  voucherId,
  finalVrNo,
  finalVrSeq,
  lineNo = 1,
  voucherHeader = {},
  rowInput = {},
  existingRow = null,
  isPosting = false,
}) => {
  const rawInput = { ...(existingRow || {}), ...(rowInput || {}) };
  const finalId = existingRow?.id || crypto.randomUUID();
  const rawJobId = rawInput.job_id || null;
  const rawCleanJobNo = normalizeCostingJobNo(rawInput.job_no) || null;

  let linkedJob = null;
  let linkedBom = null;
  let lockedSpecs = {};
  let linkedOrdItem = null;

  if (!existingRow?.inventory_posted && (rawJobId || rawCleanJobNo)) {
    const jobLookupRes = rawJobId
      ? await dbExec(`SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2`, [rawJobId, shopId])
      : await dbExec(
          `SELECT * FROM production_jobs
           WHERE shop_id = $1 AND UPPER(REPLACE(COALESCE(job_no, ''), 'JOB-', '')) = UPPER($2)
           LIMIT 1`,
          [shopId, rawCleanJobNo]
        );

    if (jobLookupRes.rowCount === 0) {
      const err = new Error(
        rawCleanJobNo
          ? `Job #${rawCleanJobNo} was not found for this shop.`
          : 'Linked job card was not found for this shop.'
      );
      err.statusCode = 404;
      throw err;
    }
    linkedJob = jobLookupRes.rows[0];

    if (!isJobPipelineCompleted(linkedJob)) {
      const err = new Error(
        `Job #${normalizeCostingJobNo(linkedJob.job_no)} has status '${linkedJob.status || 'IN_PROGRESS'}' and cannot enter Costing until its defined process pipeline is completed.`
      );
      err.statusCode = 400;
      throw err;
    }

    const canonicalJobNo = normalizeCostingJobNo(linkedJob.job_no);
    const jobCycle = Number(linkedJob.repair_cycle || 0);
    if (
      String(linkedJob.costing_status || '').toUpperCase() === 'POSTED' &&
      (!existingRow || existingRow.voucher_id !== linkedJob.costing_voucher_id)
    ) {
      const err = new Error(`Job #${canonicalJobNo} is already marked POSTED to Costing.`);
      err.statusCode = 409;
      throw err;
    }

    const dupPostedRes = await dbExec(
      `SELECT id, vr_no FROM ready_jewellery_costings
       WHERE shop_id = $1
         AND id <> $2
         AND COALESCE(repair_cycle, 0) = $5
         AND (inventory_posted = TRUE OR UPPER(COALESCE(status, '')) = 'POSTED')
         AND (job_id = $3 OR ($4::text <> '' AND UPPER(REPLACE(COALESCE(job_no, ''), 'JOB-', '')) = UPPER($4)))
       LIMIT 1`,
      [shopId, finalId, linkedJob.id, canonicalJobNo, jobCycle]
    );
    if (dupPostedRes.rowCount > 0) {
      const err = new Error(`Job #${canonicalJobNo} is already posted to Costing Vr #${dupPostedRes.rows[0].vr_no}.`);
      err.statusCode = 409;
      throw err;
    }

    const [oiRes, ordRes, jobBomRes] = await Promise.all([
      linkedJob.order_item_id
        ? dbExec(`SELECT * FROM production_order_items WHERE id = $1 AND shop_id = $2`, [linkedJob.order_item_id, shopId])
        : Promise.resolve({ rows: [] }),
      linkedJob.order_id
        ? dbExec(`SELECT * FROM production_orders WHERE id = $1 AND shop_id = $2`, [linkedJob.order_id, shopId])
        : Promise.resolve({ rows: [] }),
      dbExec(
        `SELECT * FROM production_sku_boms WHERE shop_id = $1 AND UPPER(TRIM(sku)) = UPPER(TRIM($2)) LIMIT 1`,
        [shopId, String(linkedJob.sku || '')]
      ),
    ]);
    linkedOrdItem = oiRes.rows[0] || null;
    linkedBom = jobBomRes.rows[0] || null;
    lockedSpecs = extractLockedJobSpecs({
      job: linkedJob,
      orderItem: linkedOrdItem,
      orderRow: ordRes.rows[0] || null,
      bom: linkedBom,
    });
    lockedSpecs.category_item = String(
      linkedJob.category || linkedBom?.category || linkedOrdItem?.category || rawInput.category_item || 'Jewellery'
    );
    lockedSpecs.collection = String(
      linkedBom?.collection || linkedJob.collection || linkedOrdItem?.collection || rawInput.collection || ''
    );
  }

  const mergedInput = linkedJob ? { ...rawInput, ...lockedSpecs } : rawInput;
  const cleanSku = String(mergedInput.sku || '').toUpperCase().trim();
  if (!cleanSku) {
    const err = new Error(`Row #${lineNo}: SKU is required for Costing voucher.`);
    err.statusCode = 400;
    throw err;
  }

  if (existingRow?.inventory_posted) {
    const updMeta = await dbExec(
      `UPDATE ready_jewellery_costings
       SET notes = $1, selling_price = $2, updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [String(mergedInput.notes || ''), Number(mergedInput.selling_price ?? existingRow.selling_price ?? 0), finalId, shopId]
    );
    return {
      row: updMeta.rows[0],
      alreadyPosted: true,
      inventoryPosted: true,
      inventoryItemId: existingRow.inventory_item_id,
    };
  }

  const calc = computeReadyCostingTotals(mergedInput);
  const cleanJobNo = normalizeCostingJobNo(mergedInput.job_no) || null;
  const jobId = linkedJob?.id || mergedInput.job_id || null;
  const originRef = `COSTING-${finalVrNo}`;
  const targetVault = mergedInput.vault_location || 'MAIN_VAULT';
  const stoneBom = Array.isArray(mergedInput.stone_bom) ? mergedInput.stone_bom : [];
  const compBom = Array.isArray(mergedInput.component_bom) ? mergedInput.component_bom : [];
  const labourLines = Array.isArray(mergedInput.labour_lines) ? mergedInput.labour_lines : [];
  const baseLabourDetails =
    mergedInput.labour_details && typeof mergedInput.labour_details === 'object' ? mergedInput.labour_details : {};
  const labourDetails =
    mergedInput.stone_wt_manual !== undefined
      ? { ...baseLabourDetails, stone_wt_manual: Boolean(mergedInput.stone_wt_manual), labour_lines: labourLines }
      : { ...baseLabourDetails, labour_lines: labourLines };
  const markJobCompleted =
    mergedInput.mark_job_completed !== undefined ? Boolean(mergedInput.mark_job_completed) : true;

  const bom =
    linkedBom ||
    (
      await dbExec(
        `SELECT * FROM production_sku_boms
         WHERE shop_id = $1 AND (id = $2 OR UPPER(TRIM(sku)) = UPPER(TRIM($3)))
         ORDER BY CASE WHEN id = $2 THEN 0 ELSE 1 END
         LIMIT 1`,
        [shopId, mergedInput.sku_bom_id || null, cleanSku]
      )
    ).rows[0] ||
    null;

  const bomImgs = Array.isArray(bom?.images)
    ? bom.images
    : Array.isArray(mergedInput.sku_images)
    ? mergedInput.sku_images
    : [];
  const headerAttach = Array.isArray(voucherHeader.attachments)
    ? voucherHeader.attachments
    : Array.isArray(mergedInput.attachments)
    ? mergedInput.attachments
    : [];
  const nextStatus = isPosting ? 'POSTED' : 'DRAFT';
  const rowVrDate = voucherHeader.vr_date || mergedInput.vr_date || null;
  const rowCategory = String(mergedInput.category_item || bom?.category || 'Jewellery');
  const rowCollection = String(mergedInput.collection || bom?.collection || '');
  const rowRepairCycle = Number(linkedJob?.repair_cycle ?? rawInput.repair_cycle ?? 0);
  const rowTargetReadyDate =
    formatDateIso(mergedInput.target_ready_date) ||
    formatDateIso(linkedJob?.target_ready_date) ||
    deriveTargetReadyDate({
      stage_schedule: linkedJob?.stage_schedule || [],
      process_due_dates: linkedJob?.process_due_dates || {},
      del_date: linkedJob?.del_date || linkedOrdItem?.del_date,
    }) ||
    null;

  if (existingRow) {
    await dbExec(
      `UPDATE ready_jewellery_costings
       SET voucher_id = $1, line_no = $2, vr_no = $3, vr_seq = $4, vr_date = COALESCE($5, vr_date),
           job_id = $6, job_no = $7, order_no = $8, sku_bom_id = $9, sku = $10, design_no = $11, item_name = $12,
           category_item = $13, collection = $14,
           client_id = $15, client_code = $16, client_name = $17, vault_location = $18,
           metal = $19, purity = $20, loss_pct = $21, fine_pct = $22, color = $23, size = $24, pcs = $25,
           gross_wt = $26, net_wt = $27, tot_net_wt = $28, fine_wt = $29, stone_wt = $30, comp_wt = $31, ghat_wt = $32,
           prod_loss_wt = $33, prod_loss_pct = $34, dia_wt_ct = $35, cs_wt_ct = $36,
           metal_crate = $37, metal_camt = $38, metal_rate = $39, metal_amt = $40,
           stone_amt = $41, setting_amt = $42, comp_amt = $43,
           labour_amt = $44, hallmarking_charges = $45, plating_charges = $46, other_charges = $47,
           total_labour_cost = $48, total_cost = $49, unit_cost = $50, markup_pct = $51, selling_price = $52,
           stone_bom = $53::jsonb, component_bom = $54::jsonb, labour_details = $55::jsonb, labour_lines = $56::jsonb,
           currency = $57, exchange_rate = $58, supplier_name = $59, ref_no = $60, vnd_ref_no = $61, associate_name = $62,
           attachments = $63::jsonb, sku_images = $64::jsonb,
           notes = $65, status = $66, mark_job_completed = $67, repair_cycle = $72,
           target_ready_date = COALESCE($73, target_ready_date),
           updated_by_id = $70, updated_by_name = $71, updated_at = NOW()
       WHERE id = $68 AND shop_id = $69`,
      [
        voucherId || null, lineNo, finalVrNo, finalVrSeq, rowVrDate,
        jobId, cleanJobNo, String(mergedInput.order_no || ''),
        bom?.id || mergedInput.sku_bom_id || null, cleanSku, String(mergedInput.design_no || bom?.design_no || ''),
        String(mergedInput.item_name || bom?.item_name || cleanSku),
        rowCategory, rowCollection,
        mergedInput.client_id ? Number(mergedInput.client_id) : bom?.assigned_client_id || null,
        String(mergedInput.client_code || bom?.assigned_client_code || ''),
        String(mergedInput.client_name || bom?.assigned_client_name || ''),
        targetVault,
        String(mergedInput.metal || bom?.metal || 'Gold'),
        String(mergedInput.purity || bom?.fineness || '22K (916)'),
        calc.loss_pct, calc.fine_pct, String(mergedInput.color || bom?.color || 'Yellow'),
        String(mergedInput.size || bom?.size || ''), calc.pcs,
        calc.gross_wt, calc.net_wt, calc.tot_net_wt, calc.fine_wt, calc.stone_wt, calc.comp_wt, calc.ghat_wt,
        calc.prod_loss_wt, calc.prod_loss_pct, calc.dia_wt_ct, calc.cs_wt_ct,
        calc.metal_crate, calc.metal_camt, calc.metal_rate, calc.metal_amt,
        calc.stone_amt, calc.setting_amt, calc.comp_amt,
        calc.labour_amt, calc.hallmarking_charges, calc.plating_charges, calc.other_charges,
        calc.total_labour_cost, calc.total_cost, calc.unit_cost, calc.markup_pct, calc.selling_price,
        JSON.stringify(stoneBom), JSON.stringify(compBom), JSON.stringify(labourDetails), JSON.stringify(labourLines),
        String(voucherHeader.currency || mergedInput.currency || 'INR'),
        Number(voucherHeader.exchange_rate || mergedInput.exchange_rate || 1),
        String(voucherHeader.supplier_name ?? mergedInput.supplier_name ?? ''),
        String(voucherHeader.ref_no ?? mergedInput.ref_no ?? ''),
        String(voucherHeader.vnd_ref_no ?? mergedInput.vnd_ref_no ?? ''),
        String(voucherHeader.associate_name ?? mergedInput.associate_name ?? ''),
        JSON.stringify(headerAttach), JSON.stringify(bomImgs),
        String(voucherHeader.remarks ?? mergedInput.notes ?? ''), nextStatus, markJobCompleted,
        finalId, shopId, actor.id, actor.name, rowRepairCycle, rowTargetReadyDate,
      ]
    );
  } else {
    await dbExec(
      `INSERT INTO ready_jewellery_costings (
         id, shop_id, voucher_id, line_no, vr_no, vr_seq, vr_date, job_id, job_no, order_no,
         sku_bom_id, sku, design_no, item_name, category_item, collection,
         client_id, client_code, client_name, vault_location, metal, purity, loss_pct, fine_pct, color, size, pcs,
         gross_wt, net_wt, tot_net_wt, fine_wt, stone_wt, comp_wt, ghat_wt,
         prod_loss_wt, prod_loss_pct, dia_wt_ct, cs_wt_ct,
         metal_crate, metal_camt, metal_rate, metal_amt, stone_amt, setting_amt, comp_amt,
         labour_amt, hallmarking_charges, plating_charges, other_charges, total_labour_cost,
         total_cost, unit_cost, markup_pct, selling_price,
         stone_bom, component_bom, labour_details, labour_lines,
         currency, exchange_rate, supplier_name, ref_no, vnd_ref_no, associate_name, attachments, sku_images,
         notes, status, mark_job_completed, repair_cycle, target_ready_date, created_by, created_by_id, created_by_name
       ) VALUES (
         $1,$2,$3,$4,$5,$6,COALESCE($7, CURRENT_DATE),$8,$9,$10,
         $11,$12,$13,$14,$15,$16,
         $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,
         $28,$29,$30,$31,$32,$33,$34,
         $35,$36,$37,$38,
         $39,$40,$41,$42,$43,$44,$45,
         $46,$47,$48,$49,$50,
         $51,$52,$53,$54,
         $55::jsonb,$56::jsonb,$57::jsonb,$58::jsonb,
         $59,$60,$61,$62,$63,$64,$65::jsonb,$66::jsonb,
         $67,$68,$69,$73,$74,$70,$71,$72
       )`,
      [
        finalId, shopId, voucherId || null, lineNo, finalVrNo, finalVrSeq, rowVrDate,
        jobId, cleanJobNo, String(mergedInput.order_no || ''),
        bom?.id || mergedInput.sku_bom_id || null, cleanSku, String(mergedInput.design_no || bom?.design_no || ''),
        String(mergedInput.item_name || bom?.item_name || cleanSku), rowCategory, rowCollection,
        mergedInput.client_id ? Number(mergedInput.client_id) : bom?.assigned_client_id || null,
        String(mergedInput.client_code || bom?.assigned_client_code || ''),
        String(mergedInput.client_name || bom?.assigned_client_name || ''),
        targetVault,
        String(mergedInput.metal || bom?.metal || 'Gold'),
        String(mergedInput.purity || bom?.fineness || '22K (916)'),
        calc.loss_pct, calc.fine_pct, String(mergedInput.color || bom?.color || 'Yellow'),
        String(mergedInput.size || bom?.size || ''), calc.pcs,
        calc.gross_wt, calc.net_wt, calc.tot_net_wt, calc.fine_wt, calc.stone_wt, calc.comp_wt, calc.ghat_wt,
        calc.prod_loss_wt, calc.prod_loss_pct, calc.dia_wt_ct, calc.cs_wt_ct,
        calc.metal_crate, calc.metal_camt, calc.metal_rate, calc.metal_amt, calc.stone_amt, calc.setting_amt, calc.comp_amt,
        calc.labour_amt, calc.hallmarking_charges, calc.plating_charges, calc.other_charges, calc.total_labour_cost,
        calc.total_cost, calc.unit_cost, calc.markup_pct, calc.selling_price,
        JSON.stringify(stoneBom), JSON.stringify(compBom), JSON.stringify(labourDetails), JSON.stringify(labourLines),
        String(voucherHeader.currency || mergedInput.currency || 'INR'),
        Number(voucherHeader.exchange_rate || mergedInput.exchange_rate || 1),
        String(voucherHeader.supplier_name ?? mergedInput.supplier_name ?? ''),
        String(voucherHeader.ref_no ?? mergedInput.ref_no ?? ''),
        String(voucherHeader.vnd_ref_no ?? mergedInput.vnd_ref_no ?? ''),
        String(voucherHeader.associate_name ?? mergedInput.associate_name ?? ''),
        JSON.stringify(headerAttach), JSON.stringify(bomImgs),
        String(voucherHeader.remarks ?? mergedInput.notes ?? ''), nextStatus, markJobCompleted, actor.name || userId || null,
        actor.id, actor.name, rowRepairCycle, rowTargetReadyDate,
      ]
    );
  }

  if (!isPosting && jobId) {
    await dbExec(
      `UPDATE production_jobs
       SET costing_voucher_id = COALESCE(costing_voucher_id, $3),
           updated_by_id = $4,
           updated_by_name = $5,
           updated_at = NOW()
       WHERE id = $1 AND shop_id = $2 AND COALESCE(costing_status, 'PENDING') <> 'POSTED'`,
      [jobId, shopId, voucherId || finalId, actor.id, actor.name]
    );
  }

  let inventoryPosted = false;
  let inventoryItemId = existingRow?.inventory_item_id || null;
  let stockTxnId = existingRow?.stock_txn_id || null;

  if (isPosting) {
    await dbExec(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);
    const existingInvRes = await dbExec(
      `SELECT * FROM inventory_items
       WHERE shop_id = $1 AND UPPER(TRIM(sku)) = UPPER(TRIM($2))
       LIMIT 1 FOR UPDATE`,
      [shopId, cleanSku]
    );

    const snapshotJson = JSON.stringify(calc.cost_breakdown_snapshot);
    const hsnCode = resolveHsnCode('Jewellery', String(mergedInput.item_name || bom?.item_name || cleanSku));

    if (existingInvRes.rowCount > 0) {
      const inv = existingInvRes.rows[0];
      inventoryItemId = inv.id;
      const nextStock = Number(inv.current_stock || 0) + calc.pcs;
      const minStock = Number(inv.minimum_stock || 1);
      const nextInvStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= minStock ? 'LOW_STOCK' : 'IN_STOCK';
      const nextSellPrice = calc.selling_price > 0 ? calc.selling_price : Number(inv.selling_price || calc.unit_cost);

      await dbExec(
        `UPDATE inventory_items
         SET category = 'Jewellery',
             name = COALESCE(NULLIF($1, ''), name),
             cost_price = $2,
             selling_price = $3,
             current_stock = $4,
             status = $5,
             metal_type = COALESCE(NULLIF($6, ''), metal_type),
             purity = COALESCE(NULLIF($7, ''), purity),
             gross_weight = CASE WHEN $8 > 0 THEN $8 ELSE gross_weight END,
             net_weight = CASE WHEN $9 > 0 THEN $9 ELSE net_weight END,
             stone_weight = CASE WHEN $10 > 0 THEN $10 ELSE stone_weight END,
             making_charges = $11,
             vault_location = $12,
             sku_bom_id = COALESCE(sku_bom_id, $13),
             cost_breakdown_snapshot = $14::jsonb,
             origin_type = 'PRODUCTION',
             origin_ref = $15,
             origin_job_no = COALESCE($16, origin_job_no),
             updated_by_id = $19,
             updated_by_name = $20,
             updated_at = NOW()
         WHERE id = $17 AND shop_id = $18`,
        [
          String(mergedInput.item_name || bom?.item_name || ''),
          calc.unit_cost,
          nextSellPrice,
          nextStock,
          nextInvStatus,
          String(mergedInput.metal || bom?.metal || ''),
          String(mergedInput.purity || bom?.fineness || ''),
          calc.gross_wt,
          calc.net_wt,
          calc.stone_wt,
          calc.total_labour_cost,
          targetVault,
          bom?.id || null,
          snapshotJson,
          originRef,
          cleanJobNo,
          inventoryItemId,
          shopId,
          actor.id,
          actor.name,
        ]
      );
    } else {
      inventoryItemId = `item-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const minStock = 1;
      const invStatus = calc.pcs <= 0 ? 'OUT_OF_STOCK' : calc.pcs <= minStock ? 'LOW_STOCK' : 'IN_STOCK';
      const sellPrice = calc.selling_price > 0 ? calc.selling_price : calc.unit_cost;

      await dbExec(
        `INSERT INTO inventory_items (
           id, shop_id, sku, name, category, description, image_url, images,
           cost_price, selling_price, current_stock, minimum_stock, unit, status,
           metal_type, purity, gross_weight, net_weight, stone_weight, making_charges,
           vault_location, sku_bom_id, cost_breakdown_snapshot,
           is_public, assigned_client_id, assigned_client_code, assigned_client_name,
           origin_type, origin_ref, origin_job_no, hsn_code, created_by_id, created_by_name
         ) VALUES (
           $1,$2,$3,$4,'Jewellery',$5,$6,$7::jsonb,
           $8,$9,$10,1,'pcs',$11,
           $12,$13,$14,$15,$16,$17,
           $18,$19,$20::jsonb,
           $21,$22,$23,$24,
           'PRODUCTION',$25,$26,$27,$28,$29
         )`,
        [
          inventoryItemId,
          shopId,
          cleanSku,
          String(mergedInput.item_name || bom?.item_name || cleanSku),
          mergedInput.notes || `Finished jewellery posted from Ready Costing Vr #${finalVrNo}`,
          bomImgs[0] || null,
          JSON.stringify(bomImgs),
          calc.unit_cost,
          sellPrice,
          calc.pcs,
          invStatus,
          String(mergedInput.metal || bom?.metal || 'Gold'),
          String(mergedInput.purity || bom?.fineness || '22K (916)'),
          calc.gross_wt,
          calc.net_wt,
          calc.stone_wt,
          calc.total_labour_cost,
          targetVault,
          bom?.id || null,
          snapshotJson,
          bom ? bom.is_public !== false : true,
          mergedInput.client_id ? Number(mergedInput.client_id) : bom?.assigned_client_id || null,
          String(mergedInput.client_code || bom?.assigned_client_code || '') || null,
          String(mergedInput.client_name || bom?.assigned_client_name || '') || null,
          originRef,
          cleanJobNo,
          hsnCode,
          actor.id,
          actor.name,
        ]
      );
    }

    stockTxnId = `txn-cst-${finalId}`;
    await dbExec(
      `INSERT INTO stock_transactions (
         id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
         party_name, invoice_no, payment_method, gst_percent, hsn_code,
         origin_type, origin_ref, origin_job_no, notes, performed_by, created_by_id, created_by_name
       ) VALUES (
         $1,$2,$3,'PRODUCTION_IN',$4,$5,$6,
         $7,$8,'INTERNAL',0,$9,
         'PRODUCTION',$10,$11,$12,$13,$14,$15
       ) ON CONFLICT (id) DO NOTHING`,
      [
        stockTxnId,
        shopId,
        inventoryItemId,
        calc.pcs,
        calc.unit_cost,
        calc.total_cost,
        cleanJobNo ? `Workshop Job #${cleanJobNo}` : 'Ready Jewellery Costing',
        originRef,
        hsnCode,
        originRef,
        cleanJobNo,
        voucherHeader.remarks || mergedInput.notes || `Ready Jewellery Costing ${originRef}${cleanJobNo ? ` (Job #${cleanJobNo})` : ''} added to ${targetVault}`,
        actor.id || userId || 'production',
        actor.id,
        actor.name,
      ]
    );

    if (bom?.id) {
      await dbExec(
        `UPDATE production_sku_boms
         SET inventory_item_id = COALESCE(inventory_item_id, $1),
             cost_breakdown_snapshot = $2::jsonb,
             updated_by_id = $5,
             updated_by_name = $6,
             updated_at = NOW()
         WHERE id = $3 AND shop_id = $4`,
        [inventoryItemId, snapshotJson, bom.id, shopId, actor.id, actor.name]
      );
    }

    if (jobId) {
      await dbExec(
        `UPDATE production_jobs
         SET status = CASE WHEN $3 THEN 'COMPLETED' ELSE status END,
             qc_status = CASE WHEN $3 THEN 'PASSED' ELSE qc_status END,
             costing_status = 'POSTED',
             costing_voucher_id = $4,
             updated_by_id = $5,
             updated_by_name = $6,
             updated_at = NOW()
         WHERE id = $1 AND shop_id = $2`,
        [jobId, shopId, Boolean(markJobCompleted), voucherId || finalId, actor.id, actor.name]
      );
    }

    inventoryPosted = true;
    await dbExec(
      `UPDATE ready_jewellery_costings
       SET status = 'POSTED', inventory_posted = TRUE, inventory_item_id = $1, stock_txn_id = $2, posted_at = NOW(), updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
       WHERE id = $3 AND shop_id = $4`,
      [inventoryItemId, stockTxnId, finalId, shopId, actor.id, actor.name]
    );
  }

  const finalRowRes = await dbExec(`SELECT * FROM ready_jewellery_costings WHERE id = $1 AND shop_id = $2`, [finalId, shopId]);
  return {
    row: finalRowRes.rows[0],
    alreadyPosted: false,
    inventoryPosted,
    inventoryItemId,
  };
};

export const saveOrPostCosting = async (req, res) => {
  const client = await getClient();
  try {
    await ensureCostingTables();
    const shopId = req.shopId;
    const paramId = req.params?.id || req.body?.id || null;
    const action = String(req.body?.action || (req.path.endsWith('/post') ? 'POST' : 'DRAFT')).toUpperCase();
    const isPosting = action === 'POST';
    const isMultiVoucherPayload = Array.isArray(req.body?.rows);

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    if (isMultiVoucherPayload) {
      const rowsInput = req.body.rows || [];
      if (rowsInput.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Add at least one completed job card before saving costing.' });
      }

      // Guard against duplicate jobs within the same voucher
      const seenJobIds = new Set();
      const seenJobNos = new Set();
      for (const r of rowsInput) {
        const jid = r?.job_id ? String(r.job_id) : '';
        const jno = normalizeCostingJobNo(r?.job_no).toUpperCase();
        if (jid && seenJobIds.has(jid)) {
          await client.query('ROLLBACK');
          return res.status(400).json({ success: false, message: `Duplicate Job #${jno || jid} in voucher.` });
        }
        if (jno && seenJobNos.has(jno)) {
          await client.query('ROLLBACK');
          return res.status(400).json({ success: false, message: `Duplicate Job #${jno} in voucher.` });
        }
        if (jid) seenJobIds.add(jid);
        if (jno) seenJobNos.add(jno);
      }

      let existingVoucher = null;
      let existingRows = [];
      if (paramId) {
        const vRes = await dbExec(
          `SELECT * FROM ready_jewellery_costing_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [paramId, shopId]
        );
        if (vRes.rowCount > 0) {
          existingVoucher = vRes.rows[0];
          const crRes = await dbExec(
            `SELECT * FROM ready_jewellery_costings WHERE voucher_id = $1 AND shop_id = $2 FOR UPDATE`,
            [existingVoucher.id, shopId]
          );
          existingRows = crRes.rows || [];
        } else {
          // Handle opening a legacy single-row costing inside multi-row editor cleanly
          const legacyRes = await dbExec(
            `SELECT * FROM ready_jewellery_costings WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
            [paramId, shopId]
          );
          if (legacyRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ success: false, message: 'Costing voucher not found for this shop.' });
          }
          existingRows = legacyRes.rows;
        }
      }

      if (existingVoucher?.inventory_posted || existingRows.some((r) => Boolean(r.inventory_posted))) {
        const postActor = getAuditActor(req);
        await dbExec(
          `UPDATE ready_jewellery_costing_vouchers SET remarks = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
          [String(req.body?.remarks || ''), existingVoucher?.id || paramId, shopId, postActor.id, postActor.name]
        );
        for (const r of rowsInput) {
          if (r.id) {
            await dbExec(
              `UPDATE ready_jewellery_costings SET selling_price = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
              [Number(r.selling_price || 0), r.id, shopId, postActor.id, postActor.name]
            );
          }
        }
        const [vUpd, rUpd] = await Promise.all([
          dbExec(`SELECT * FROM ready_jewellery_costing_vouchers WHERE id = $1 AND shop_id = $2`, [existingVoucher?.id || paramId, shopId]),
          dbExec(`SELECT * FROM ready_jewellery_costings WHERE (voucher_id = $1 OR id = $1) AND shop_id = $2 ORDER BY line_no ASC`, [existingVoucher?.id || paramId, shopId]),
        ]);
        await client.query('COMMIT');
        const canSeeNames = isClientPiiAuthorized(req.user);
        const { vouchers } = groupRowsIntoVouchers({
          vouchersRows: vUpd.rows,
          costingsRows: rUpd.rows,
          canSeeNames,
        });
        return res.json({
          success: true,
          already_posted: isPosting,
          message: `Costing Vr #${existingVoucher?.vr_no || existingRows[0]?.vr_no} was already posted to Inventory (no duplicate stock added).`,
          voucher: vouchers[0],
          costing: vouchers[0]?.rows?.[0] || null,
        });
      }

      const vrNoInput = String(req.body?.vr_no || '').trim();
      let finalVrNo = existingVoucher ? existingVoucher.vr_no : existingRows[0]?.vr_no || vrNoInput;
      let finalVrSeq = existingVoucher ? existingVoucher.vr_seq : existingRows[0]?.vr_seq || null;
      const voucherId = existingVoucher?.id || existingRows[0]?.voucher_id || crypto.randomUUID();

      if (!existingVoucher && existingRows.length === 0) {
        if (!finalVrNo) {
          const nextInfo = await computeNextCostingVrNo(shopId, dbExec);
          finalVrNo = nextInfo.vrNo;
          finalVrSeq = nextInfo.vrSeq;
        } else {
          const dup = await dbExec(
            `SELECT id FROM ready_jewellery_costing_vouchers WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2)
             UNION
             SELECT id FROM ready_jewellery_costings WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2) AND voucher_id IS NULL`,
            [shopId, finalVrNo]
          );
          if (dup.rowCount > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({ success: false, message: `Costing Vr No '${finalVrNo}' already exists.` });
          }
          finalVrSeq = /^\d+$/.test(finalVrNo) ? parseInt(finalVrNo, 10) : null;
        }
      } else if (vrNoInput && vrNoInput.toUpperCase() !== String(finalVrNo).toUpperCase()) {
        const dup = await dbExec(
          `SELECT id FROM ready_jewellery_costing_vouchers WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2) AND id <> $3`,
          [shopId, vrNoInput, voucherId]
        );
        if (dup.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({ success: false, message: `Costing Vr No '${vrNoInput}' already exists.` });
        }
        finalVrNo = vrNoInput;
        finalVrSeq = /^\d+$/.test(finalVrNo) ? parseInt(finalVrNo, 10) : finalVrSeq;
      }

      const voucherHeader = {
        vr_date: req.body?.vr_date || null,
        supplier_name: String(req.body?.supplier_name || ''),
        ref_no: String(req.body?.ref_no || ''),
        vnd_ref_no: String(req.body?.vnd_ref_no || ''),
        currency: String(req.body?.currency || 'INR'),
        exchange_rate: Number(req.body?.exchange_rate || 1),
        associate_name: String(req.body?.associate_name || ''),
        remarks: String(req.body?.remarks || ''),
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
        tag_template: String(req.body?.tag_template || 'Tag-1'),
      };
      const vStatus = isPosting ? 'POSTED' : 'DRAFT';

      const costActor = getAuditActor(req);
      await dbExec(
        `INSERT INTO ready_jewellery_costing_vouchers (
           id, shop_id, vr_no, vr_seq, vr_date, supplier_name, ref_no, vnd_ref_no,
           currency, exchange_rate, associate_name, remarks, attachments, tag_template,
           status, inventory_posted, posted_at, created_by, created_by_id, created_by_name
         ) VALUES (
           $1,$2,$3,$4,COALESCE($5, CURRENT_DATE),$6,$7,$8,
           $9,$10,$11,$12,$13::jsonb,$14,
           $15,$16,$17,$18,$19,$20
         )
         ON CONFLICT (id) DO UPDATE SET
           vr_no = EXCLUDED.vr_no,
           vr_seq = EXCLUDED.vr_seq,
           vr_date = COALESCE(EXCLUDED.vr_date, ready_jewellery_costing_vouchers.vr_date),
           supplier_name = EXCLUDED.supplier_name,
           ref_no = EXCLUDED.ref_no,
           vnd_ref_no = EXCLUDED.vnd_ref_no,
           currency = EXCLUDED.currency,
           exchange_rate = EXCLUDED.exchange_rate,
           associate_name = EXCLUDED.associate_name,
           remarks = EXCLUDED.remarks,
           attachments = EXCLUDED.attachments,
           tag_template = EXCLUDED.tag_template,
           status = EXCLUDED.status,
           inventory_posted = EXCLUDED.inventory_posted,
           posted_at = EXCLUDED.posted_at,
           updated_by_id = EXCLUDED.created_by_id,
           updated_by_name = EXCLUDED.created_by_name,
           updated_at = NOW()`,
        [
          voucherId, shopId, finalVrNo, finalVrSeq, voucherHeader.vr_date,
          voucherHeader.supplier_name, voucherHeader.ref_no, voucherHeader.vnd_ref_no,
          voucherHeader.currency, voucherHeader.exchange_rate, voucherHeader.associate_name,
          voucherHeader.remarks, JSON.stringify(voucherHeader.attachments), voucherHeader.tag_template,
          vStatus, isPosting, isPosting ? new Date() : null, costActor.name || req.user?.userId || 'production',
          costActor.id, costActor.name,
        ]
      );

      const existingRowMap = new Map(existingRows.map((r) => [r.id, r]));
      const keptIds = rowsInput.map((r) => r.id).filter((id) => Boolean(id && existingRowMap.has(id)));
      if (existingRows.length > 0) {
        const delDraftRes = await dbExec(
          `DELETE FROM ready_jewellery_costings
           WHERE voucher_id = $1 AND shop_id = $2 AND inventory_posted = FALSE AND id <> ALL($3::text[])
           RETURNING job_id`,
          [voucherId, shopId, keptIds.length > 0 ? keptIds : ['__NONE__']]
        );
        const removedJobIds = (delDraftRes.rows || []).map((r) => r.job_id).filter(Boolean);
        if (removedJobIds.length > 0) {
          await dbExec(
            `UPDATE production_jobs
             SET costing_voucher_id = NULL, updated_at = NOW()
             WHERE shop_id = $1 AND id = ANY($2::text[]) AND costing_voucher_id = $3 AND COALESCE(costing_status, 'PENDING') <> 'POSTED'`,
            [shopId, removedJobIds, voucherId]
          );
        }
      }

      const savedRows = [];
      let totalPcsPosted = 0;
      for (let i = 0; i < rowsInput.length; i++) {
        const rIn = rowsInput[i];
        const matchExisting = rIn.id ? existingRowMap.get(rIn.id) : null;
        const result = await persistCostingRowTx({
          dbExec,
          shopId,
          userId: req.user?.userId || 'production',
          actor: costActor,
          voucherId,
          finalVrNo,
          finalVrSeq,
          lineNo: i + 1,
          voucherHeader,
          rowInput: rIn,
          existingRow: matchExisting,
          isPosting,
        });
        savedRows.push(result.row);
        totalPcsPosted += Number(result.row?.pcs || 1);
      }

      const vFinalRes = await dbExec(`SELECT * FROM ready_jewellery_costing_vouchers WHERE id = $1 AND shop_id = $2`, [voucherId, shopId]);
      await client.query('COMMIT');

      if (isPosting) {
        const totals = computeVoucherTotals(savedRows);
        await emitFmsDomainEvent({
          shopId,
          eventKey: `costing-post-${voucherId}-${finalVrNo}`,
          eventType: 'COSTING_POSTED',
          payload: {
            module_key: 'production',
            entity_type: 'COSTING',
            entity_id: voucherId,
            entity_ref: `COSTING-${finalVrNo}`,
            category: 'Jewellery',
            origin_type: 'PRODUCTION',
            value_amount: totals.total_cost,
            weight_g: totals.gross_wt,
            title: `Costing Posted: COSTING-${finalVrNo}`,
            summary: `${savedRows.length} job(s), ${totalPcsPosted} pc(s) • Total Cost ₹${Math.round(totals.total_cost).toLocaleString('en-IN')}`,
            deep_link: '/production?tab=costing',
          },
          actor: req.user,
        }).catch(() => {});

        await emitFmsDomainEvent({
          shopId,
          eventKey: `inv-in-cst-${voucherId}-${finalVrNo}`,
          eventType: 'INVENTORY_STOCK_IN',
          payload: {
            module_key: 'inventory',
            entity_type: 'COSTING',
            entity_id: voucherId,
            entity_ref: `COSTING-${finalVrNo}`,
            category: 'Jewellery',
            origin_type: 'PRODUCTION',
            value_amount: totals.total_cost,
            weight_g: totals.gross_wt,
            title: `Production Inventory-IN: COSTING-${finalVrNo}`,
            summary: `${totalPcsPosted} ready jewellery pc(s) added from Production Costing`,
            deep_link: '/inventory?tab=Jewellery',
          },
          actor: req.user,
        }).catch(() => {});
      }

      const canSeeNames = isClientPiiAuthorized(req.user);
      const { vouchers } = groupRowsIntoVouchers({
        vouchersRows: vFinalRes.rows,
        costingsRows: savedRows,
        canSeeNames,
      });

      return res.status(existingVoucher || existingRows.length > 0 ? 200 : 201).json({
        success: true,
        already_posted: false,
        inventory_posted: isPosting,
        message: isPosting
          ? `Posted Costing Vr #${finalVrNo} (${savedRows.length} job(s), ${totalPcsPosted} pcs) into Inventory.`
          : `Saved Costing Draft #${finalVrNo} (${savedRows.length} job(s)).`,
        voucher: vouchers[0],
        costing: vouchers[0]?.rows?.[0] || null,
      });
    }

    // Legacy / single-row API path (keeps 1:1 compatibility)
    let existing = null;
    if (paramId) {
      const exRes = await dbExec(
        `SELECT * FROM ready_jewellery_costings WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [paramId, shopId]
      );
      if (exRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Costing voucher not found for this shop.' });
      }
      existing = exRes.rows[0];
    }

    const vrNoInput = String(req.body?.vr_no || '').trim();
    let finalVrNo = existing ? existing.vr_no : vrNoInput;
    let finalVrSeq = existing ? existing.vr_seq : null;

    if (!existing) {
      if (!finalVrNo) {
        const nextInfo = await computeNextCostingVrNo(shopId, dbExec);
        finalVrNo = nextInfo.vrNo;
        finalVrSeq = nextInfo.vrSeq;
      } else {
        const dup = await dbExec(
          `SELECT id FROM ready_jewellery_costings WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2)`,
          [shopId, finalVrNo]
        );
        if (dup.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({ success: false, message: `Costing Vr No '${finalVrNo}' already exists.` });
        }
        finalVrSeq = /^\d+$/.test(finalVrNo) ? parseInt(finalVrNo, 10) : null;
      }
    } else if (vrNoInput && vrNoInput.toUpperCase() !== String(existing.vr_no).toUpperCase() && !existing.inventory_posted) {
      const dup = await dbExec(
        `SELECT id FROM ready_jewellery_costings WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2) AND id <> $3`,
        [shopId, vrNoInput, existing.id]
      );
      if (dup.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ success: false, message: `Costing Vr No '${vrNoInput}' already exists.` });
      }
      finalVrNo = vrNoInput;
      finalVrSeq = /^\d+$/.test(finalVrNo) ? parseInt(finalVrNo, 10) : existing.vr_seq;
    }

    const singleActor = getAuditActor(req);
    const singleOut = await persistCostingRowTx({
      dbExec,
      shopId,
      userId: req.user?.userId || 'production',
      actor: singleActor,
      voucherId: existing?.voucher_id || null,
      finalVrNo,
      finalVrSeq,
      lineNo: existing?.line_no || 1,
      voucherHeader: {},
      rowInput: req.body || {},
      existingRow: existing,
      isPosting,
    });

    await client.query('COMMIT');

    if (isPosting && !singleOut.alreadyPosted && singleOut.row) {
      const r = singleOut.row;
      await emitFmsDomainEvent({
        shopId,
        eventKey: `costing-post-single-${r.id}`,
        eventType: 'COSTING_POSTED',
        payload: {
          module_key: 'production',
          entity_type: 'COSTING',
          entity_id: r.id,
          entity_ref: `COSTING-${finalVrNo}`,
          category: 'Jewellery',
          origin_type: 'PRODUCTION',
          value_amount: Number(r.total_cost || 0),
          weight_g: Number(r.gross_wt || 0),
          title: `Costing Posted: COSTING-${finalVrNo} (${r.sku})`,
          summary: `${r.pcs || 1} pc(s) • Total Cost ₹${Math.round(Number(r.total_cost || 0)).toLocaleString('en-IN')}`,
          deep_link: '/production?tab=costing',
        },
        actor: req.user,
      }).catch(() => {});

      await emitFmsDomainEvent({
        shopId,
        eventKey: `inv-in-cst-single-${r.id}`,
        eventType: 'INVENTORY_STOCK_IN',
        payload: {
          module_key: 'inventory',
          entity_type: 'COSTING',
          entity_id: r.id,
          entity_ref: `COSTING-${finalVrNo}`,
          category: 'Jewellery',
          origin_type: 'PRODUCTION',
          value_amount: Number(r.total_cost || 0),
          weight_g: Number(r.gross_wt || 0),
          title: `Production Inventory-IN: ${r.sku}`,
          summary: `${r.pcs || 1} pc(s) added from COSTING-${finalVrNo}`,
          deep_link: '/inventory?tab=Jewellery',
        },
        actor: req.user,
      }).catch(() => {});
    }

    const canSeeNames = isClientPiiAuthorized(req.user);

    if (singleOut.alreadyPosted) {
      return res.json({
        success: true,
        already_posted: isPosting,
        message: `Costing Vr #${finalVrNo} was already posted to Inventory (no duplicate stock added).`,
        costing: maskClientNameForRole(singleOut.row, canSeeNames),
      });
    }

    return res.status(existing ? 200 : 201).json({
      success: true,
      already_posted: false,
      inventory_posted: singleOut.inventoryPosted,
      inventory_item_id: singleOut.inventoryItemId,
      message: isPosting
        ? `Posted Costing Vr #${finalVrNo} and added ${singleOut.row.pcs} pc(s) of ${singleOut.row.sku} into Inventory (${singleOut.row.vault_location || 'MAIN_VAULT'}).`
        : `Saved Costing Draft #${finalVrNo}.`,
      costing: maskClientNameForRole(singleOut.row, canSeeNames),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[saveOrPostCosting Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save costing voucher', error: err.message });
  } finally {
    client.release();
  }
};

export const deleteCosting = async (req, res) => {
  const client = await getClient();
  try {
    await ensureCostingTables();
    await client.query('BEGIN');
    const vRes = await client.query(
      `SELECT id, vr_no, inventory_posted FROM ready_jewellery_costing_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [req.params.id, req.shopId]
    );
    if (vRes.rowCount > 0) {
      const voucher = vRes.rows[0];
      const postedChild = await client.query(
        `SELECT id FROM ready_jewellery_costings WHERE voucher_id = $1 AND shop_id = $2 AND inventory_posted = TRUE LIMIT 1`,
        [voucher.id, req.shopId]
      );
      if (voucher.inventory_posted || postedChild.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Costing Vr #${voucher.vr_no} has already posted stock into Inventory and cannot be deleted.`,
        });
      }
      await client.query(`DELETE FROM ready_jewellery_costings WHERE voucher_id = $1 AND shop_id = $2`, [voucher.id, req.shopId]);
      await client.query(`DELETE FROM ready_jewellery_costing_vouchers WHERE id = $1 AND shop_id = $2`, [voucher.id, req.shopId]);
      await client.query(
        `UPDATE production_jobs
         SET costing_voucher_id = NULL,
             costing_status = CASE WHEN COALESCE(costing_status, 'PENDING') = 'POSTED' THEN costing_status ELSE 'PENDING' END,
             updated_at = NOW()
         WHERE shop_id = $1 AND costing_voucher_id = $2 AND COALESCE(costing_status, 'PENDING') <> 'POSTED'`,
        [req.shopId, voucher.id]
      );
      await client.query('COMMIT');
      return res.json({ success: true, message: `Draft Costing Vr #${voucher.vr_no} deleted.` });
    }

    const resRow = await client.query(
      `SELECT id, vr_no, inventory_posted FROM ready_jewellery_costings WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [req.params.id, req.shopId]
    );
    if (resRow.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Costing voucher not found.' });
    }
    if (resRow.rows[0].inventory_posted) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Costing Vr #${resRow.rows[0].vr_no} has already posted stock into Inventory and cannot be deleted.`,
      });
    }
    await client.query(`DELETE FROM ready_jewellery_costings WHERE id = $1 AND shop_id = $2`, [req.params.id, req.shopId]);
    await client.query(
      `UPDATE production_jobs
       SET costing_voucher_id = NULL,
           costing_status = CASE WHEN COALESCE(costing_status, 'PENDING') = 'POSTED' THEN costing_status ELSE 'PENDING' END,
           updated_at = NOW()
       WHERE shop_id = $1 AND costing_voucher_id = $2 AND COALESCE(costing_status, 'PENDING') <> 'POSTED'`,
      [req.shopId, req.params.id]
    );
    await client.query('COMMIT');
    res.json({ success: true, message: `Draft Costing Vr #${resRow.rows[0].vr_no} deleted.` });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[deleteCosting Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete costing voucher', error: err.message });
  } finally {
    client.release();
  }
};
