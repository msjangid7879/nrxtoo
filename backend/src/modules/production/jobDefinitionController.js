import crypto from 'node:crypto';
import { getClient, query } from '../../database/db.js';
import { ensureProductionTables } from './productionController.js';
import { ensureCostingTables } from './costingController.js';
import { ensureExtendedOrderTables } from '../orders/ordersController.js';
import { ensureMastersTables, ensureShopMastersSeeded } from '../masters/mastersController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { ensureJobCardTemplateTables } from './jobCardTemplateController.js';
import { MAX_JOB_CARD_TEMPLATES_PER_SHOP, normalizeJobCardLayout } from '../../utils/jobCardTemplateUtils.js';
import { checkLocationScope, redactCostingAndValuation } from '../../config/modulePermissionsConfig.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { deriveTargetReadyDate, formatDateIso, normalizeStageSchedule } from '../../utils/productionScheduleUtils.js';
import { createWorkshopJobCardTx } from './workshopController.js';

let jobDefTablesEnsured = false;

export const ensureJobDefinitionTables = async () => {
  if (jobDefTablesEnsured) return;
  await ensureProductionTables();
  await ensureExtendedOrderTables();
  await ensureCostingTables();
  await ensureMastersTables();

  await query(`
    CREATE TABLE IF NOT EXISTS production_job_vouchers (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      vr_seq INTEGER NOT NULL DEFAULT 1,
      vr_no VARCHAR(40) NOT NULL,
      vr_date DATE NOT NULL DEFAULT CURRENT_DATE,
      cnt_person VARCHAR(150) DEFAULT '',
      location_vault VARCHAR(60) DEFAULT 'MAIN_VAULT',
      show_mould_parts BOOLEAN DEFAULT FALSE,
      fill_tentative_pdate BOOLEAN DEFAULT FALSE,
      tentative_pdate DATE,
      remarks TEXT DEFAULT '',
      status VARCHAR(30) DEFAULT 'SAVED',
      created_by_id VARCHAR(60),
      created_by_name VARCHAR(180),
      updated_by_id VARCHAR(60),
      updated_by_name VARCHAR(180),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (shop_id, vr_no)
    )
  `);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_prod_job_vouchers_shop_date ON production_job_vouchers (shop_id, vr_date DESC, created_at DESC)`
  );

  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS voucher_id VARCHAR(36)`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS line_no INTEGER DEFAULT 1`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS snap_url TEXT DEFAULT ''`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS plating VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS udf1 VARCHAR(120) DEFAULT ''`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS udf2 VARCHAR(120) DEFAULT ''`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS barcode_value VARCHAR(120) DEFAULT ''`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS metal_rate NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS location_vault VARCHAR(60) DEFAULT 'MAIN_VAULT'`);
  await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS target_ready_date DATE`);

  await query(`ALTER TABLE production_job_stages ADD COLUMN IF NOT EXISTS p_date DATE`);
  await query(`ALTER TABLE production_job_stages ADD COLUMN IF NOT EXISTS process_remark TEXT DEFAULT ''`);
  await query(`ALTER TABLE production_job_stages ADD COLUMN IF NOT EXISTS stage_status VARCHAR(30) DEFAULT 'PENDING'`);
  await query(`UPDATE production_job_stages SET p_date = stage_due_date WHERE p_date IS NULL AND stage_due_date IS NOT NULL`).catch(() => {});

  await ensureAuditColumnsForTables([
    'production_job_vouchers',
    'production_jobs',
    'production_job_stages',
    'production_repair_logs',
  ]);
  jobDefTablesEnsured = true;
};

const normalizeNumJobStr = (raw) => String(raw ?? '').replace(/^JOB-/i, '').trim();

const computeNextVoucherSeqNo = async (shopId, dbExec = query) => {
  const res = await dbExec(
    `SELECT vr_no, vr_seq FROM production_job_vouchers WHERE shop_id = $1`,
    [shopId]
  );
  let maxSeq = 0;
  const used = new Set();
  for (const r of res.rows || []) {
    if (Number(r.vr_seq) > maxSeq) maxSeq = Number(r.vr_seq);
    const clean = String(r.vr_no || '').trim();
    if (clean) used.add(clean.toUpperCase());
    if (/^\d+$/.test(clean) && parseInt(clean, 10) > maxSeq) {
      maxSeq = parseInt(clean, 10);
    }
  }
  let candidate = maxSeq + 1;
  while (used.has(String(candidate))) candidate += 1;
  return { vrSeq: candidate, vrNo: String(candidate) };
};

const computeNextJobSeqState = async (shopId, dbExec = query) => {
  const seqRes = await dbExec(
    `SELECT job_number_start, last_job_number FROM production_job_sequences WHERE shop_id = $1`,
    [shopId]
  );
  const start = Number(seqRes.rows[0]?.job_number_start || 1);
  const last = Number(seqRes.rows[0]?.last_job_number || 0);
  const jobsRes = await dbExec(`SELECT job_no FROM production_jobs WHERE shop_id = $1`, [shopId]);
  const usedNumbers = new Set();
  const usedStrings = new Set();
  for (const r of jobsRes.rows || []) {
    const clean = normalizeNumJobStr(r.job_no);
    if (clean) usedStrings.add(clean.toUpperCase());
    if (/^\d+$/.test(clean)) usedNumbers.add(parseInt(clean, 10));
  }
  let nextNum = Math.max(start, last + 1);
  while (usedNumbers.has(nextNum)) nextNum += 1;
  return { job_number_start: start, last_job_number: last, next_job_number: nextNum, usedNumbers, usedStrings };
};

const syncStagesTx = async ({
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
        String(st.process_code || '').slice(0, 30),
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

export const getJobDefinitionBootstrap = async (req, res) => {
  try {
    await ensureJobDefinitionTables();
    await ensureJobCardTemplateTables();
    const shopId = req.shopId;
    await ensureShopMastersSeeded(shopId);
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [
      nextVr,
      seqState,
      vouchersRes,
      jobsRes,
      stagesRes,
      ordItemsRes,
      ordsRes,
      bomsRes,
      procsRes,
      usersRes,
      invRes,
      costRes,
      vaultsRes,
      templatesRes,
    ] = await Promise.all([
      computeNextVoucherSeqNo(shopId),
      computeNextJobSeqState(shopId),
      query(
        `SELECT * FROM production_job_vouchers WHERE shop_id = $1 ORDER BY vr_date DESC, created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC, line_no ASC`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_job_stages WHERE shop_id = $1 ORDER BY stage_order ASC`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_order_items WHERE shop_id = $1 ORDER BY line_no ASC, created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT id, order_no, order_date, del_date, order_type, ref_no, po_no, client_id, client_code, client_name, location_vault, status
         FROM production_orders
         WHERE shop_id = $1 AND UPPER(COALESCE(status, '')) NOT IN ('CANCELLED')`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_sku_boms WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_processes WHERE shop_id = $1 ORDER BY sequence_order ASC, code ASC`,
        [shopId]
      ),
      query(
        `SELECT id, full_name, user_id, role FROM users WHERE shop_id = $1 AND is_active = TRUE ORDER BY full_name ASC`,
        [shopId]
      ),
      query(
        `SELECT id, sku, name, vault_location, current_stock, approval_reserved_qty,
                origin_type, origin_ref, origin_job_no, gross_weight, net_weight, metal_type, purity, metal_color, cost_price
         FROM inventory_items
         WHERE shop_id = $1
           AND category = 'Jewellery'
           AND (COALESCE(current_stock, 0) - COALESCE(approval_reserved_qty, 0)) > 0
           AND (UPPER(COALESCE(origin_type, '')) = 'PRODUCTION' OR COALESCE(origin_job_no, '') <> '')
         ORDER BY updated_at DESC NULLS LAST, created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT id, voucher_id, vr_no, job_id, job_no, inventory_item_id, sku, inventory_posted, status
         FROM ready_jewellery_costings
         WHERE shop_id = $1 AND (inventory_posted = TRUE OR UPPER(COALESCE(status, '')) = 'POSTED')
         ORDER BY created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT code, label FROM shop_masters
         WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND is_active = TRUE
         ORDER BY sort_order ASC`,
        [shopId]
      ),
      query(
        `SELECT * FROM job_card_templates
         WHERE shop_id = $1
         ORDER BY is_default DESC, updated_at DESC, created_at ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
    ]);

    const stagesByJob = new Map();
    for (const s of stagesRes.rows || []) {
      if (!stagesByJob.has(s.job_id)) stagesByJob.set(s.job_id, []);
      const stageDueIso = formatDateIso(s.p_date || s.stage_due_date) || null;
      stagesByJob.get(s.job_id).push({
        stage_order: Number(s.stage_order || 1),
        process_code: s.process_code,
        p_date: stageDueIso,
        stage_due_date: stageDueIso,
        process_remark: s.process_remark || '',
        stage_status: s.stage_status || 'PENDING',
      });
    }

    const bomBySku = new Map((bomsRes.rows || []).map((b) => [String(b.sku || '').toUpperCase().trim(), b]));
    const ordMap = new Map((ordsRes.rows || []).map((o) => [o.id, o]));
    const oiMap = new Map((ordItemsRes.rows || []).map((oi) => [oi.id, oi]));

    const jobsById = new Map();
    const jobsByNo = new Map();
    const hydratedJobs = (jobsRes.rows || []).map((j) => {
      const oi = oiMap.get(j.order_item_id);
      const ord = ordMap.get(j.order_id);
      const bom = bomBySku.get(String(j.sku || '').toUpperCase().trim());
      const normSched = normalizeStageSchedule({
        process_sequence: j.process_sequence || [],
        process_due_dates: j.process_due_dates || {},
        stage_schedule: stagesByJob.get(j.id) || j.stage_schedule || [],
      });
      const resolvedDelDate = formatDateIso(j.del_date || oi?.del_date || ord?.del_date) || '';
      const resolvedTargetReadyDate =
        formatDateIso(j.target_ready_date) ||
        deriveTargetReadyDate({
          stage_schedule: normSched.stageSchedule,
          process_due_dates: normSched.processDueDates,
          del_date: resolvedDelDate,
        }) ||
        '';
      const enriched = maskClientNameForRole(
        redactCostingAndValuation(
          {
            ...j,
            ref_no: j.ref_no || ord?.ref_no || ord?.po_no || '',
            del_date: resolvedDelDate,
            target_ready_date: resolvedTargetReadyDate,
            ord_pcs: Number(j.ord_pcs || oi?.pcs || 1),
            metal_rate: Number(j.metal_rate || oi?.metal_rate || bom?.metal_rate_per_g || 0),
            snap_url: j.snap_url || (Array.isArray(bom?.images) && bom.images[0]) || '',
            plating: j.plating || oi?.plating_size_details?.plating || '',
            process_sequence: normSched.processSequence,
            process_due_dates: normSched.processDueDates,
            stage_schedule: normSched.stageSchedule,
            stages: normSched.stageSchedule,
            sku_images: Array.isArray(bom?.images) ? bom.images : [],
            component_bom: Array.isArray(oi?.component_bom) && oi.component_bom.length > 0 ? oi.component_bom : bom?.component_bom || [],
            stone_bom: Array.isArray(oi?.stone_bom) && oi.stone_bom.length > 0 ? oi.stone_bom : bom?.stone_bom || [],
          },
          req.user
        ),
        canSeeNames
      );
      jobsById.set(enriched.id, enriched);
      const cleanNo = normalizeNumJobStr(enriched.job_no).toUpperCase();
      if (cleanNo) jobsByNo.set(cleanNo, enriched);
      return enriched;
    });

    const jobsByVoucher = new Map();
    for (const j of hydratedJobs) {
      if (!j.voucher_id) continue;
      if (!jobsByVoucher.has(j.voucher_id)) jobsByVoucher.set(j.voucher_id, []);
      jobsByVoucher.get(j.voucher_id).push(j);
    }

    const hydratedVouchers = (vouchersRes.rows || [])
      .filter((v) => checkLocationScope({ user: req.user, location: v.location_vault || 'MAIN_VAULT' }))
      .map((v) => ({
        ...v,
        vr_date: formatDateIso(v.vr_date),
        tentative_pdate: formatDateIso(v.tentative_pdate),
        rows: (jobsByVoucher.get(v.id) || []).sort((a, b) => Number(a.line_no || 1) - Number(b.line_no || 1)),
      }));

    const pendingOrderItems = (ordItemsRes.rows || [])
      .filter((oi) => Number(oi.pcs || 0) - Number(oi.assigned_pcs || 0) > 0)
      .map((oi) => {
        const ord = ordMap.get(oi.order_id);
        if (!ord) return null;
        if (!checkLocationScope({ user: req.user, location: ord.location_vault || 'MAIN_VAULT' })) return null;
        const bom = bomBySku.get(String(oi.sku || '').toUpperCase().trim());
        return maskClientNameForRole(
          redactCostingAndValuation(
            {
              order_item_id: oi.id,
              order_id: ord.id,
              order_no: ord.order_no,
              ref_no: ord.ref_no || ord.po_no || '',
              order_date: formatDateIso(ord.order_date),
              del_date: formatDateIso(oi.del_date || ord.del_date),
              client_id: ord.client_id || null,
              client_code: ord.client_code || null,
              client_name: ord.client_name || 'Stock',
              order_type: ord.order_type || 'Client Order',
              sku: oi.sku,
              item_name: oi.item_name || bom?.item_name || oi.sku,
              metal: oi.metal || bom?.metal || 'Gold',
              fineness: oi.fineness || bom?.fineness || '22K (916)',
              color: oi.color || bom?.color || 'Yellow',
              size: oi.size || bom?.size || '',
              ord_pcs: Number(oi.pcs || 1),
              assigned_pcs: Number(oi.assigned_pcs || 0),
              pending_pcs: Math.max(0, Number(oi.pcs || 1) - Number(oi.assigned_pcs || 0)),
              gross_wt: Number(oi.gross_wt || bom?.gross_wt || 0),
              net_wt: Number(oi.net_wt || bom?.net_wt || 0),
              metal_rate: Number(oi.metal_rate || bom?.metal_rate_per_g || 0),
              plating: oi.plating_size_details?.plating || '',
              remarks: oi.order_remarks || '',
              snap_url: (Array.isArray(bom?.images) && bom.images[0]) || '',
              has_bom: Boolean(bom),
              default_process_ids: Array.isArray(bom?.default_process_ids) ? bom.default_process_ids : [],
              component_bom: Array.isArray(oi.component_bom) && oi.component_bom.length > 0 ? oi.component_bom : bom?.component_bom || [],
              stone_bom: Array.isArray(oi.stone_bom) && oi.stone_bom.length > 0 ? oi.stone_bom : bom?.stone_bom || [],
              mould_details: oi.mould_details || {},
            },
            req.user
          ),
          canSeeNames
        );
      })
      .filter(Boolean);

    const repairableStockItems = [];
    for (const inv of invRes.rows || []) {
      const avail = Math.max(0, Number(inv.current_stock || 0) - Number(inv.approval_reserved_qty || 0));
      if (avail <= 0) continue;
      if (!checkLocationScope({ user: req.user, location: inv.vault_location || 'MAIN_VAULT' })) continue;

      const invJobNo = normalizeNumJobStr(inv.origin_job_no).toUpperCase();
      const matchedCosting = (costRes.rows || []).find(
        (c) =>
          (c.inventory_item_id && c.inventory_item_id === inv.id) ||
          (invJobNo && normalizeNumJobStr(c.job_no).toUpperCase() === invJobNo)
      );
      const origJob =
        (matchedCosting?.job_id && jobsById.get(matchedCosting.job_id)) ||
        (invJobNo && jobsByNo.get(invJobNo)) ||
        (matchedCosting?.job_no && jobsByNo.get(normalizeNumJobStr(matchedCosting.job_no).toUpperCase())) ||
        null;
      if (!origJob) continue;
      const bom = bomBySku.get(String(inv.sku || '').toUpperCase().trim());

      repairableStockItems.push(
        maskClientNameForRole(
          redactCostingAndValuation(
            {
              inventory_item_id: inv.id,
              sku: inv.sku,
              name: inv.name || origJob.item_name,
              vault_location: inv.vault_location || 'MAIN_VAULT',
              available_stock: Number(avail.toFixed(3)),
              origin_ref: inv.origin_ref || (matchedCosting ? `COSTING-${matchedCosting.vr_no}` : ''),
              costing_id: matchedCosting?.id || null,
              costing_voucher_id: matchedCosting?.voucher_id || matchedCosting?.id || null,
              original_job_id: origJob.id,
              original_job_no: normalizeNumJobStr(origJob.job_no),
              original_job_status: origJob.status,
              order_id: origJob.order_id || null,
              order_item_id: origJob.order_item_id || null,
              order_no: origJob.order_no || '',
              ref_no: origJob.ref_no || '',
              order_date: formatDateIso(origJob.order_date),
              del_date: formatDateIso(origJob.del_date),
              client_id: origJob.client_id || null,
              client_code: origJob.client_code || null,
              client_name: origJob.client_name || 'Stock',
              metal: inv.metal_type || origJob.metal || 'Gold',
              color: inv.metal_color || origJob.color || 'Yellow',
              size: origJob.size || '',
              ord_pcs: Number(origJob.ord_pcs || 1),
              gross_wt: Number(inv.gross_weight || origJob.gross_wt || 0),
              net_wt: Number(inv.net_weight || origJob.net_wt || 0),
              metal_rate: Number(origJob.metal_rate || bom?.metal_rate_per_g || 0),
              snap_url: origJob.snap_url || (Array.isArray(bom?.images) && bom.images[0]) || '',
              repair_cycle: Number(origJob.repair_cycle || 0),
              process_sequence: origJob.process_sequence || [],
              process_due_dates: origJob.process_due_dates || {},
              stage_schedule: origJob.stage_schedule || [],
              component_bom: origJob.component_bom || bom?.component_bom || [],
              stone_bom: origJob.stone_bom || bom?.stone_bom || [],
            },
            req.user
          ),
          canSeeNames
        )
      );
    }

    res.json({
      success: true,
      can_view_names: canSeeNames,
      next_vr_no: nextVr.vrNo,
      job_sequence: {
        job_number_start: seqState.job_number_start,
        last_job_number: seqState.last_job_number,
        next_job_number: seqState.next_job_number,
      },
      vouchers: hydratedVouchers,
      jobs: hydratedJobs,
      pending_order_items: pendingOrderItems,
      repairable_stock_items: repairableStockItems,
      processes: procsRes.rows || [],
      boms: (bomsRes.rows || []).map((b) => maskClientNameForRole(b, canSeeNames)),
      staff_list: usersRes.rows || [],
      locations: vaultsRes.rows || [],
      job_card_template_limit: MAX_JOB_CARD_TEMPLATES_PER_SHOP,
      job_card_templates: (templatesRes.rows || []).map((t) => ({
        ...t,
        is_default: Boolean(t.is_default),
        layout_json: normalizeJobCardLayout(t.layout_json, t.page_size),
      })),
    });
  } catch (err) {
    console.error('[getJobDefinitionBootstrap Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load Job Definition workspace', error: err.message });
  }
};

export const saveJobDefinitionVoucher = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobDefinitionTables();
    const shopId = req.shopId;
    const paramVoucherId = req.params?.id || req.body?.id || null;
    const {
      vr_no,
      vr_date,
      cnt_person = '',
      location_vault = 'MAIN_VAULT',
      show_mould_parts = false,
      fill_tentative_pdate = false,
      tentative_pdate = null,
      remarks = '',
      rows = [],
    } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one job line before saving.' });
    }

    const cleanLoc = String(location_vault || 'MAIN_VAULT').toUpperCase().trim() || 'MAIN_VAULT';
    if (!checkLocationScope({ user: req.user, location: cleanLoc })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Location '${cleanLoc}' is outside your assigned location scope.`,
      });
    }

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);
    const actor = getAuditActor(req);

    // Validate Location master when non-default
    const locMasterCheck = await dbExec(
      `SELECT code FROM shop_masters
       WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND is_active = TRUE`,
      [shopId]
    );
    const validLocSet = new Set(['MAIN_VAULT', 'SHOWROOM', 'SAFE', 'EXHIBITION']);
    for (const r of locMasterCheck.rows || []) {
      if (r.code) validLocSet.add(String(r.code).toUpperCase().trim());
    }
    if (!validLocSet.has(cleanLoc)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Invalid location '${cleanLoc}'. Must be an active shop location master.`,
      });
    }

    let existingVoucher = null;
    if (paramVoucherId) {
      const vRes = await dbExec(
        `SELECT * FROM production_job_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [paramVoucherId, shopId]
      );
      if (vRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Job Definition Voucher not found.' });
      }
      existingVoucher = vRes.rows[0];
    }

    let finalVrNo = existingVoucher ? existingVoucher.vr_no : String(vr_no || '').trim();
    let finalVrSeq = existingVoucher ? existingVoucher.vr_seq : null;

    if (!existingVoucher) {
      if (!finalVrNo) {
        const nextInfo = await computeNextVoucherSeqNo(shopId, dbExec);
        finalVrNo = nextInfo.vrNo;
        finalVrSeq = nextInfo.vrSeq;
      } else {
        const dup = await dbExec(
          `SELECT id FROM production_job_vouchers WHERE shop_id = $1 AND UPPER(vr_no) = UPPER($2)`,
          [shopId, finalVrNo]
        );
        if (dup.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({ success: false, message: `Voucher No '${finalVrNo}' already exists.` });
        }
        finalVrSeq = /^\d+$/.test(finalVrNo) ? parseInt(finalVrNo, 10) : 1;
      }
    }

    const voucherId = existingVoucher?.id || crypto.randomUUID();
    if (existingVoucher) {
      await dbExec(
        `UPDATE production_job_vouchers
         SET vr_date = COALESCE($1, vr_date),
             cnt_person = $2,
             location_vault = $3,
             show_mould_parts = $4,
             fill_tentative_pdate = $5,
             tentative_pdate = $6,
             remarks = $7,
             updated_by_id = $8,
             updated_by_name = $9,
             updated_at = NOW()
         WHERE id = $10 AND shop_id = $11`,
        [
          formatDateIso(vr_date) || null,
          String(cnt_person || ''),
          cleanLoc,
          Boolean(show_mould_parts),
          Boolean(fill_tentative_pdate),
          formatDateIso(tentative_pdate) || null,
          String(remarks || ''),
          actor.id,
          actor.name,
          voucherId,
          shopId,
        ]
      );
    } else {
      await dbExec(
        `INSERT INTO production_job_vouchers (
           id, shop_id, vr_seq, vr_no, vr_date, cnt_person, location_vault,
           show_mould_parts, fill_tentative_pdate, tentative_pdate, remarks,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES ($1,$2,$3,$4,COALESCE($5, CURRENT_DATE),$6,$7,$8,$9,$10,$11,$12,$13,$12,$13)`,
        [
          voucherId,
          shopId,
          finalVrSeq || 1,
          finalVrNo,
          formatDateIso(vr_date) || null,
          String(cnt_person || ''),
          cleanLoc,
          Boolean(show_mould_parts),
          Boolean(fill_tentative_pdate),
          formatDateIso(tentative_pdate) || null,
          String(remarks || ''),
          actor.id,
          actor.name,
        ]
      );
    }

    // In Edit mode (PUT), unassign/delete clean draft rows explicitly removed from voucher.rows
    if (existingVoucher) {
      const keptJobIds = new Set(rows.map((r) => r?.id).filter(Boolean).map(String));
      const existingChildrenRes = await dbExec(
        `SELECT * FROM production_jobs WHERE voucher_id = $1 AND shop_id = $2 FOR UPDATE`,
        [voucherId, shopId]
      );
      for (const oldJob of existingChildrenRes.rows || []) {
        if (keptJobIds.has(String(oldJob.id))) continue;
        if (oldJob.repair_flag || oldJob.repair_source_inventory_id) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Cannot remove Job #${normalizeNumJobStr(oldJob.job_no)} from Vr #${finalVrNo}: linked to Repair-from-Stock.`,
          });
        }
        if (String(oldJob.costing_status || '').toUpperCase() === 'POSTED' || oldJob.costing_voucher_id) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Cannot remove Job #${normalizeNumJobStr(oldJob.job_no)} from Vr #${finalVrNo}: already linked to Costing.`,
          });
        }
        const floorCheck = await dbExec(
          `SELECT id FROM job_card_vouchers WHERE flow_run_id = $1 AND shop_id = $2 LIMIT 1`,
          [oldJob.id, shopId]
        ).catch(() => ({ rowCount: 0 }));
        if (floorCheck.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Cannot remove Job #${normalizeNumJobStr(oldJob.job_no)} from Vr #${finalVrNo}: already has floor Issue/Return vouchers.`,
          });
        }
        if (oldJob.order_item_id && Number(oldJob.job_pcs || 0) > 0) {
          await dbExec(
            `UPDATE production_order_items SET assigned_pcs = GREATEST(0, COALESCE(assigned_pcs, 0) - $1)
             WHERE id = $2 AND shop_id = $3`,
            [Number(oldJob.job_pcs || 0), oldJob.order_item_id, shopId]
          );
        }
        await dbExec(
          `DELETE FROM production_jobs WHERE id = $1 AND shop_id = $2`,
          [oldJob.id, shopId]
        );
      }
    }

    // Lock job sequence row for any brand-new non-repair jobs
    await dbExec(
      `INSERT INTO production_job_sequences (shop_id, job_number_start, last_job_number)
       VALUES ($1, 1, 0) ON CONFLICT (shop_id) DO NOTHING`,
      [shopId]
    );
    await dbExec(`SELECT shop_id FROM production_job_sequences WHERE shop_id = $1 FOR UPDATE`, [shopId]);
    const seqState = await computeNextJobSeqState(shopId, dbExec);
    let nextAlloc = seqState.next_job_number;
    const batchUsedNums = new Set(seqState.usedNumbers);
    const batchUsedStrings = new Set(seqState.usedStrings || []);
    let maxAllocated = seqState.last_job_number;

    const cleanTentativePDate = formatDateIso(tentative_pdate) || null;
    const savedJobs = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i] || {};
      const lineNo = i + 1;
      const numPcs = Math.max(1, Number(r.job_pcs || 1));
      const rowLabel = `${r.order_no || r.sku || 'Job'}`;
      const rawRowDue = r.del_date ?? r.due_date;
      if (rawRowDue !== undefined && rawRowDue !== null && String(rawRowDue).trim() !== '' && !formatDateIso(rawRowDue)) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Row #${lineNo} (${rowLabel}): invalid Due Date '${rawRowDue}'. Expected YYYY-MM-DD.`,
        });
      }
      if (r.prod_date !== undefined && r.prod_date !== null && String(r.prod_date).trim() !== '' && !formatDateIso(r.prod_date)) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Row #${lineNo} (${rowLabel}): invalid Prod. Date '${r.prod_date}'. Expected YYYY-MM-DD.`,
        });
      }

      const normSched = normalizeStageSchedule({
        process_sequence: r.process_sequence || [],
        process_due_dates: r.process_due_dates || {},
        stage_schedule: r.stage_schedule || [],
      });
      if (normSched.processSequence.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Row #${lineNo} (${rowLabel}): select at least one Process stage.`,
        });
      }

      const rowExplicitDue = formatDateIso(rawRowDue) || null;
      const hasAnyStagePDate = normSched.stageSchedule.some((s) => Boolean(s.p_date || s.stage_due_date));

      const isNewRepairFromStock = Boolean(r.repair_from_stock && r.repair_source_inventory_id && !r._repair_committed);
      if (isNewRepairFromStock) {
        // Reuse original job_no (never assign a new job number), deduct stock atomically
        const invRes = await dbExec(
          `SELECT * FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [r.repair_source_inventory_id, shopId]
        );
        if (invRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ success: false, message: `Row #${lineNo}: inventory item for repair not found.` });
        }
        const inv = invRes.rows[0];
        const itemVault = String(inv.vault_location || 'MAIN_VAULT').toUpperCase().trim() || 'MAIN_VAULT';
        if (!checkLocationScope({ user: req.user, location: itemVault })) {
          await client.query('ROLLBACK');
          return res.status(403).json({ success: false, message: `Location '${itemVault}' is outside your vault scope.` });
        }
        const avail = Math.max(0, Number(inv.current_stock || 0) - Number(inv.approval_reserved_qty || 0));
        if (numPcs > avail + 0.0001) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            success: false,
            message: `Row #${lineNo}: repair qty (${numPcs}) exceeds available stock (${avail}) for ${inv.sku}.`,
          });
        }

        const origJobId = r.original_job_id || r.id || null;
        const origNo = normalizeNumJobStr(r.original_job_no || r.job_no || inv.origin_job_no);
        const origJobRes = origJobId
          ? await dbExec(`SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2 FOR UPDATE`, [origJobId, shopId])
          : origNo
            ? await dbExec(
                `SELECT * FROM production_jobs WHERE shop_id = $1 AND UPPER(REPLACE(COALESCE(job_no, ''), 'JOB-', '')) = UPPER($2) LIMIT 1 FOR UPDATE`,
                [shopId, origNo]
              )
            : { rowCount: 0, rows: [] };

        if (origJobRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({
            success: false,
            message: `Row #${lineNo}: original Job #${origNo || ''} not found for repair from stock.`,
          });
        }
        const origJob = origJobRes.rows[0];
        if (String(origJob.status || '').toUpperCase() !== 'COMPLETED') {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Job #${normalizeNumJobStr(origJob.job_no)} is currently '${origJob.status}' in production. Complete it before repairing again.`,
          });
        }

        const reusedNo = normalizeNumJobStr(origJob.job_no);
        const nextCycle = Number(origJob.repair_cycle || 0) + 1;
        const repairDueDate = rowExplicitDue || formatDateIso(origJob.del_date) || null;
        const repairTargetReady = deriveTargetReadyDate({
          stage_schedule: normSched.stageSchedule,
          process_due_dates: normSched.processDueDates,
          del_date: repairDueDate,
          tentative_pdate: cleanTentativePDate,
        });
        const nextInvStock = Math.max(0, Number((Number(inv.current_stock || 0) - numPcs).toFixed(3)));
        const minInvStock = Number(inv.minimum_stock || 1);
        const nextInvStatus = nextInvStock <= 0 ? 'OUT_OF_STOCK' : nextInvStock <= minInvStock ? 'LOW_STOCK' : 'IN_STOCK';

        await dbExec(
          `UPDATE inventory_items SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [nextInvStock, nextInvStatus, inv.id, shopId, actor.id, actor.name]
        );

        const updJobRes = await dbExec(
          `UPDATE production_jobs
           SET voucher_id = $1,
               line_no = $2,
               is_repair = TRUE,
               repair_flag = TRUE,
               repair_cycle = $3,
               repair_source_inventory_id = $4,
               repair_source_costing_id = $5,
               repair_reason = $6,
               job_pcs = $7,
               status = 'IN_PROGRESS',
               qc_status = 'PENDING',
               current_process_idx = 0,
               costing_status = 'PENDING',
               costing_voucher_id = NULL,
               prod_date = COALESCE($8, prod_date),
               del_date = COALESCE($9, del_date),
               target_ready_date = COALESCE($26, target_ready_date),
               jlot_no = $10,
               snap_url = $11,
               remarks = $12,
               plating = $13,
               udf1 = $14,
               udf2 = $15,
               barcode_value = $16,
               metal_rate = $17,
               location_vault = $18,
               process_sequence = $19::jsonb,
               process_due_dates = $20::jsonb,
               stage_schedule = $21::jsonb,
               stage_updated_at = NOW(),
               updated_by_id = $24,
               updated_by_name = $25,
               updated_at = NOW()
           WHERE id = $22 AND shop_id = $23
           RETURNING *`,
          [
            voucherId,
            lineNo,
            nextCycle,
            inv.id,
            r.costing_id || null,
            String(r.repair_reason || r.remarks || ''),
            numPcs,
            formatDateIso(r.prod_date) || null,
            repairDueDate,
            String(r.jlot_no || ''),
            String(r.snap_url || ''),
            String(r.remarks || ''),
            String(r.plating || ''),
            String(r.udf1 || ''),
            String(r.udf2 || ''),
            String(r.barcode_value || ''),
            Number(r.metal_rate || origJob.metal_rate || 0),
            cleanLoc,
            JSON.stringify(normSched.processSequence),
            JSON.stringify(normSched.processDueDates),
            JSON.stringify(normSched.stageSchedule),
            origJob.id,
            shopId,
            actor.id,
            actor.name,
            repairTargetReady,
          ]
        );

        await syncStagesTx({
          dbExec,
          shopId,
          jobId: origJob.id,
          processSequence: normSched.processSequence,
          processDueDates: normSched.processDueDates,
          stageSchedule: normSched.stageSchedule,
          actor,
        });

        const unitCost = Number(inv.cost_price || 0);
        await dbExec(
          `INSERT INTO stock_transactions (
             id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
             invoice_no, origin_type, origin_ref, origin_job_no, notes, performed_by,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,'ADJUSTMENT',$4,$5,$6,$7,'REPAIR',$8,$9,$10,$11,$12,$13,$12,$13)`,
          [
            crypto.randomUUID(),
            shopId,
            inv.id,
            numPcs,
            unitCost,
            Number((numPcs * unitCost).toFixed(2)),
            `REPAIR-JOB-${reusedNo}-C${nextCycle}`,
            inv.origin_ref || `JDV-${finalVrNo}`,
            reusedNo,
            `Job Def Vr #${finalVrNo}: Repair from Stock -> Job #${reusedNo} (Cycle ${nextCycle})`,
            actor.id || null,
            actor.id,
            actor.name,
          ]
        );

        await dbExec(
          `INSERT INTO production_repair_logs (
             id, shop_id, job_id, job_no, repair_cycle, inventory_item_id,
             costing_id, costing_voucher_id, sku, qty, vault_location, reason,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$13,$14)`,
          [
            crypto.randomUUID(),
            shopId,
            origJob.id,
            reusedNo,
            nextCycle,
            inv.id,
            r.costing_id || null,
            r.costing_voucher_id || null,
            inv.sku,
            numPcs,
            itemVault,
            String(r.repair_reason || r.remarks || ''),
            actor.id,
            actor.name,
          ]
        );

        savedJobs.push({ ...updJobRes.rows[0], stages: normSched.stageSchedule });
        continue;
      }

      if (r.id) {
        // Update existing job row under this shop
        const exRes = await dbExec(
          `SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [r.id, shopId]
        );
        if (exRes.rowCount > 0) {
          const exJob = exRes.rows[0];
          const existingDue = rowExplicitDue || formatDateIso(exJob.del_date) || null;
          if (!existingDue && !hasAnyStagePDate && !cleanTentativePDate) {
            await client.query('ROLLBACK');
            return res.status(400).json({
              success: false,
              message: `Row #${lineNo} (${exJob.order_no || exJob.sku || 'Job'}): Due Date or at least one stage P-Date is required.`,
            });
          }
          const existingTargetReady = deriveTargetReadyDate({
            stage_schedule: normSched.stageSchedule,
            process_due_dates: normSched.processDueDates,
            del_date: existingDue,
            tentative_pdate: cleanTentativePDate,
            target_ready_date: exJob.target_ready_date,
          });
          const clampedIdx = Math.min(
            Math.max(0, Number(exJob.current_process_idx || 0)),
            Math.max(0, normSched.processSequence.length - 1)
          );
          const pcsDelta = numPcs - Number(exJob.job_pcs || 0);
          if (pcsDelta !== 0 && exJob.order_item_id && !exJob.repair_flag) {
            await dbExec(
              `UPDATE production_order_items SET assigned_pcs = GREATEST(0, COALESCE(assigned_pcs, 0) + $1)
               WHERE id = $2 AND shop_id = $3`,
              [pcsDelta, exJob.order_item_id, shopId]
            );
          }

          const updRes = await dbExec(
            `UPDATE production_jobs
             SET voucher_id = $1,
                 line_no = $2,
                 job_pcs = $3,
                 prod_date = COALESCE($4, prod_date),
                 del_date = COALESCE($5, del_date),
                 target_ready_date = COALESCE($23, target_ready_date),
                 jlot_no = $6,
                 snap_url = $7,
                 remarks = $8,
                 plating = $9,
                 udf1 = $10,
                 udf2 = $11,
                 barcode_value = $12,
                 metal_rate = $13,
                 location_vault = $14,
                 process_sequence = $15::jsonb,
                 process_due_dates = $16::jsonb,
                 stage_schedule = $17::jsonb,
                 current_process_idx = $18,
                 updated_by_id = $21,
                 updated_by_name = $22,
                 updated_at = NOW()
             WHERE id = $19 AND shop_id = $20
             RETURNING *`,
            [
              voucherId,
              lineNo,
              numPcs,
              formatDateIso(r.prod_date) || null,
              existingDue,
              String(r.jlot_no || ''),
              String(r.snap_url || ''),
              String(r.remarks || ''),
              String(r.plating || ''),
              String(r.udf1 || ''),
              String(r.udf2 || ''),
              String(r.barcode_value || ''),
              Number(r.metal_rate || exJob.metal_rate || 0),
              cleanLoc,
              JSON.stringify(normSched.processSequence),
              JSON.stringify(normSched.processDueDates),
              JSON.stringify(normSched.stageSchedule),
              clampedIdx,
              exJob.id,
              shopId,
              actor.id,
              actor.name,
              existingTargetReady,
            ]
          );

          await syncStagesTx({
            dbExec,
            shopId,
            jobId: exJob.id,
            processSequence: normSched.processSequence,
            processDueDates: normSched.processDueDates,
            stageSchedule: normSched.stageSchedule,
            actor,
          });
          savedJobs.push({ ...updRes.rows[0], stages: normSched.stageSchedule });
          continue;
        }
      }

      // Brand-new job line (requires order_item_id + active SKU BOM)
      if (!r.order_item_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Row #${lineNo}: brand-new job lines must reference a pending Order Item.`,
        });
      }

      const oiRes = await dbExec(
        `SELECT oi.*, o.order_no, o.order_date, o.ref_no, o.po_no, o.client_id, o.client_code, o.client_name, o.del_date AS order_del_date
         FROM production_order_items oi
         JOIN production_orders o ON o.id = oi.order_id
         WHERE oi.id = $1 AND oi.shop_id = $2`,
        [r.order_item_id, shopId]
      );
      if (oiRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: `Row #${lineNo}: linked order item not found.` });
      }
      const oi = oiRes.rows[0];

      const bomRes = await dbExec(
        `SELECT id FROM production_sku_boms
         WHERE shop_id = $1 AND UPPER(TRIM(sku)) = UPPER(TRIM($2)) AND COALESCE(is_active, TRUE) = TRUE
         LIMIT 1`,
        [shopId, String(oi.sku || r.sku || '')]
      );
      if (bomRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          code: 'BOM_REQUIRED',
          message: `Active SKU BOM is required for '${oi.sku}' before assigning a Job Card.`,
        });
      }

      let allocatedNum;
      const reqJobStr = normalizeNumJobStr(r.job_no);
      if (reqJobStr && /^\d+$/.test(reqJobStr)) {
        const parsed = parseInt(reqJobStr, 10);
        if (parsed < 1) {
          await client.query('ROLLBACK');
          return res.status(400).json({ success: false, message: `Row #${lineNo}: Job No must be >= 1.` });
        }
        if (batchUsedNums.has(parsed) || batchUsedStrings.has(String(parsed))) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Job No ${parsed} is already used in this shop.`,
          });
        }
        allocatedNum = parsed;
      } else {
        while (batchUsedNums.has(nextAlloc) || batchUsedStrings.has(String(nextAlloc))) nextAlloc += 1;
        allocatedNum = nextAlloc;
        nextAlloc += 1;
      }
      batchUsedNums.add(allocatedNum);
      batchUsedStrings.add(String(allocatedNum));
      if (allocatedNum > maxAllocated) maxAllocated = allocatedNum;

      const resolvedOrderDue = rowExplicitDue || formatDateIso(oi.del_date || oi.order_del_date) || null;
      if (!resolvedOrderDue && !hasAnyStagePDate && !cleanTentativePDate) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Row #${lineNo} (${oi.order_no || oi.sku}): Due Date (or at least one stage P-Date) is required before saving.`,
        });
      }
      const targetReadyDate = deriveTargetReadyDate({
        stage_schedule: normSched.stageSchedule,
        process_due_dates: normSched.processDueDates,
        del_date: resolvedOrderDue,
        tentative_pdate: cleanTentativePDate,
      });

      const newJobId = crypto.randomUUID();
      const jobNo = String(allocatedNum);
      const isRepairManual = Boolean(r.repair_flag || r.is_repair);
      const safeClientId =
        oi.client_id !== null && oi.client_id !== undefined && Number.isFinite(Number(oi.client_id)) && Number(oi.client_id) > 0
          ? parseInt(oi.client_id, 10)
          : null;

      const insRes = await dbExec(
        `INSERT INTO production_jobs (
           id, shop_id, voucher_id, line_no, job_no, order_id, order_item_id, order_no, order_date,
           client_id, client_code, client_name, ref_no, sku, item_name, metal, color, size,
           ord_pcs, job_pcs, gross_wt, net_wt, is_repair, repair_flag, repair_cycle, costing_status,
           process_sequence, process_due_dates, stage_schedule, prod_date, del_date, target_ready_date, jlot_no,
           snap_url, remarks, plating, udf1, udf2, barcode_value, metal_rate, location_vault,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,
           $10,$11,$12,$13,$14,$15,$16,$17,$18,
           $19,$20,$21,$22,$23,$23,$24,'PENDING',
           $25::jsonb,$26::jsonb,$27::jsonb,$28,$29,$41,$30,
           $31,$32,$33,$34,$35,$36,$37,$38,
           $39,$40,$39,$40
         ) RETURNING *`,
        [
          newJobId,
          shopId,
          voucherId,
          lineNo,
          jobNo,
          oi.order_id,
          oi.id,
          oi.order_no,
          formatDateIso(oi.order_date) || null,
          safeClientId,
          oi.client_code || null,
          oi.client_name || 'Stock',
          String(r.ref_no || oi.ref_no || oi.po_no || '').slice(0, 80),
          String(oi.sku || '').slice(0, 80),
          String(oi.item_name || '').slice(0, 180),
          String(oi.metal || '').slice(0, 60),
          String(oi.color || '').slice(0, 40),
          String(oi.size || '').slice(0, 40),
          Number(oi.pcs || 1),
          numPcs,
          Number(r.gross_wt ?? oi.gross_wt ?? 0),
          Number(r.net_wt ?? oi.net_wt ?? 0),
          isRepairManual,
          isRepairManual ? 1 : 0,
          JSON.stringify(normSched.processSequence),
          JSON.stringify(normSched.processDueDates),
          JSON.stringify(normSched.stageSchedule),
          formatDateIso(r.prod_date) || null,
          resolvedOrderDue,
          String(r.jlot_no || '').slice(0, 60),
          String(r.snap_url || ''),
          String(r.remarks || ''),
          String(r.plating || oi.plating_size_details?.plating || '').slice(0, 80),
          String(r.udf1 || '').slice(0, 120),
          String(r.udf2 || '').slice(0, 120),
          String(r.barcode_value || '').slice(0, 120),
          Number(r.metal_rate ?? oi.metal_rate ?? 0),
          cleanLoc,
          actor.id,
          actor.name,
          targetReadyDate,
        ]
      );

      await syncStagesTx({
        dbExec,
        shopId,
        jobId: newJobId,
        processSequence: normSched.processSequence,
        processDueDates: normSched.processDueDates,
        stageSchedule: normSched.stageSchedule,
        actor,
      });

      const existingJcChk = await dbExec(
        `SELECT id FROM job_cards WHERE tenant_id = $1 AND job_no = $2 LIMIT 1`,
        [shopId, jobNo]
      );
      if (existingJcChk.rowCount === 0) {
        await createWorkshopJobCardTx({
          dbExec,
          tenantId: shopId,
          actor,
          orderId: oi.order_id,
          orderItemId: oi.id,
          productionJobId: newJobId,
          orderNo: oi.order_no,
          sku: oi.sku,
          itemName: oi.item_name,
          npdRequestId: oi.npd_request_id || null,
          qtyPcs: numPcs,
          grossWt: Number(r.gross_wt ?? oi.gross_wt ?? 0),
          netWt: Number(r.net_wt ?? oi.net_wt ?? 0),
          metalType: oi.metal,
          purityTouch: oi.fineness,
          clientId: oi.client_id,
          clientCode: oi.client_code,
          clientName: oi.client_name,
          delDate: resolvedOrderDue,
          prodDate: formatDateIso(r.prod_date) || null,
          remarks: String(r.remarks || ''),
          requestedJobNo: jobNo,
          processCodes: normSched.processSequence,
          locationVault: cleanLoc,
        });
      }

      await dbExec(
        `UPDATE production_order_items SET assigned_pcs = COALESCE(assigned_pcs, 0) + $1 WHERE id = $2 AND shop_id = $3`,
        [numPcs, oi.id, shopId]
      );

      savedJobs.push({ ...insRes.rows[0], stages: normSched.stageSchedule });
    }

    await dbExec(
      `UPDATE production_job_sequences
       SET last_job_number = GREATEST(last_job_number, $1), updated_at = NOW()
       WHERE shop_id = $2`,
      [maxAllocated, shopId]
    );

    const finalVRes = await dbExec(
      `SELECT * FROM production_job_vouchers WHERE id = $1 AND shop_id = $2`,
      [voucherId, shopId]
    );

    await client.query('COMMIT');
    const canSeeNames = isClientPiiAuthorized(req.user);

    res.status(existingVoucher ? 200 : 201).json({
      success: true,
      message: `Saved Job Definition Vr #${finalVrNo} (${savedJobs.length} job card line(s)).`,
      voucher: {
        ...finalVRes.rows[0],
        rows: savedJobs.map((j) =>
          maskClientNameForRole(redactCostingAndValuation(j, req.user), canSeeNames)
        ),
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[saveJobDefinitionVoucher Error]:', err);
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_KEY',
        message: `Duplicate record while saving Job Definition Voucher: ${err.detail || err.message}`,
        error: err.message,
      });
    }
    if (err.code === '22001' || err.code === '23502' || err.code === '23503' || err.code === '22007' || err.code === '22008') {
      return res.status(400).json({
        success: false,
        code: `PG_${err.code}`,
        message: `Validation/Database error saving Job Definition Voucher: ${err.message}${err.column ? ` (column: ${err.column})` : ''}`,
        error: err.message,
      });
    }
    res.status(500).json({
      success: false,
      message: `Failed to save Job Definition Voucher: ${err.message}`,
      error: err.message,
    });
  } finally {
    client.release();
  }
};

export const deleteJobDefinitionVoucher = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobDefinitionTables();
    const { id } = req.params;
    const shopId = req.shopId;

    await client.query('BEGIN');
    const vRes = await client.query(
      `SELECT * FROM production_job_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (vRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job Definition Voucher not found.' });
    }
    const voucher = vRes.rows[0];
    const childRes = await client.query(
      `SELECT * FROM production_jobs WHERE voucher_id = $1 AND shop_id = $2 FOR UPDATE`,
      [voucher.id, shopId]
    );

    for (const j of childRes.rows || []) {
      if (j.repair_flag || j.repair_source_inventory_id) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Cannot delete Vr #${voucher.vr_no}: Job #${j.job_no} is a Repair-from-Stock entry linked to stock deductions.`,
        });
      }
      if (String(j.costing_status || '').toUpperCase() === 'POSTED' || j.costing_voucher_id) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Cannot delete Vr #${voucher.vr_no}: Job #${j.job_no} is already linked to Costing.`,
        });
      }
      const vCheck = await client.query(
        `SELECT id FROM job_card_vouchers WHERE flow_run_id = $1 AND shop_id = $2 LIMIT 1`,
        [j.id, shopId]
      ).catch(() => ({ rowCount: 0 }));
      if (vCheck.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Cannot delete Vr #${voucher.vr_no}: Job #${j.job_no} already has floor Issue/Return vouchers.`,
        });
      }
    }

    for (const j of childRes.rows || []) {
      if (j.order_item_id && Number(j.job_pcs || 0) > 0) {
        await client.query(
          `UPDATE production_order_items SET assigned_pcs = GREATEST(0, COALESCE(assigned_pcs, 0) - $1)
           WHERE id = $2 AND shop_id = $3`,
          [Number(j.job_pcs || 0), j.order_item_id, shopId]
        );
      }
    }

    await client.query(`DELETE FROM production_jobs WHERE voucher_id = $1 AND shop_id = $2`, [voucher.id, shopId]);
    await client.query(`DELETE FROM production_job_vouchers WHERE id = $1 AND shop_id = $2`, [voucher.id, shopId]);
    await client.query('COMMIT');
    res.json({ success: true, message: `Job Definition Vr #${voucher.vr_no} deleted.` });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[deleteJobDefinitionVoucher Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete Job Definition Voucher', error: err.message });
  } finally {
    client.release();
  }
};
