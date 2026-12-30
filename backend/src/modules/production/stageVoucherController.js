import crypto from 'node:crypto';
import { getClient, query } from '../../database/db.js';
import { ensureProductionTables, ensureShopDefaultProcesses } from './productionController.js';
import { ensureJobCardTables } from '../fms/jobCardController.js';
import { ensureMastersTables, ensureShopMastersSeeded } from '../masters/mastersController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { checkLocationScope, normalizeLocationToken } from '../../config/modulePermissionsConfig.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { deriveTargetReadyDate, formatDateIso, normalizeStageSchedule } from '../../utils/productionScheduleUtils.js';
import {
  computeStageVoucherTotals,
  normalizeStageVoucherRow,
  validateStageVoucherPayload,
} from '../../utils/productionStageVoucherUtils.js';

let stageVoucherTablesEnsured = false;
let stageVoucherEnsurePromise = null;
let hasProductionJobsCompletedAt = false;

const buildLocationAliases = (locValue, shopLocs = []) => {
  const raw = String(locValue || 'MAIN_VAULT').trim() || 'MAIN_VAULT';
  const token = normalizeLocationToken(raw);
  const matched = (shopLocs || []).find(
    (l) =>
      String(l.id) === raw ||
      normalizeLocationToken(l.code) === token ||
      normalizeLocationToken(l.label) === token
  );
  return matched ? [raw, matched.id, matched.code, matched.label] : [raw, token];
};

const resolveStockPerformedBy = async (dbExec, req) => {
  const uid = req.user?.userId ? String(req.user.userId).trim() : '';
  if (
    !uid ||
    uid.length > 36 ||
    uid.startsWith('fam-') ||
    uid.startsWith('plat-') ||
    req.user?.type === 'family' ||
    req.user?.role === 'PLATFORM_SUPER_ADMIN'
  ) {
    return null;
  }
  const uRes = await dbExec(`SELECT id FROM users WHERE id = $1 LIMIT 1`, [uid]).catch(() => ({ rowCount: 0 }));
  return uRes.rowCount > 0 ? uid : null;
};

export const ensureStageVoucherTables = async () => {
  if (stageVoucherTablesEnsured) return;
  if (stageVoucherEnsurePromise) return stageVoucherEnsurePromise;

  stageVoucherEnsurePromise = (async () => {
    await ensureProductionTables();
    await ensureJobCardTables();
    await ensureMastersTables();

    await query(`
      CREATE TABLE IF NOT EXISTS production_stage_vouchers (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        vr_seq INTEGER NOT NULL DEFAULT 1,
        vr_no VARCHAR(40) NOT NULL,
        voucher_type VARCHAR(20) NOT NULL DEFAULT 'ISSUE',
        vr_date DATE NOT NULL DEFAULT CURRENT_DATE,
        process_code VARCHAR(40) NOT NULL,
        process_name VARCHAR(120) DEFAULT '',
        worker_account_id VARCHAR(60),
        worker_name VARCHAR(150) NOT NULL,
        location_vault VARCHAR(80) DEFAULT 'MAIN_VAULT',
        remarks TEXT DEFAULT '',
        total_jobs INTEGER DEFAULT 0,
        total_pcs INTEGER DEFAULT 0,
        total_gross_wt NUMERIC(12,3) DEFAULT 0,
        total_net_wt NUMERIC(12,3) DEFAULT 0,
        total_loss_wt NUMERIC(12,3) DEFAULT 0,
        total_labour_amt NUMERIC(12,2) DEFAULT 0,
        created_by_id VARCHAR(60),
        created_by_name VARCHAR(150),
        created_at TIMESTAMP DEFAULT NOW(),
        updated_by_id VARCHAR(60),
        updated_by_name VARCHAR(150),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS production_stage_voucher_jobs (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        voucher_id VARCHAR(36) NOT NULL REFERENCES production_stage_vouchers(id) ON DELETE CASCADE,
        line_no INTEGER DEFAULT 1,
        job_id VARCHAR(36) NOT NULL,
        job_no VARCHAR(40) NOT NULL,
        order_no VARCHAR(60) DEFAULT '',
        sku VARCHAR(80) DEFAULT '',
        item_name VARCHAR(180) DEFAULT '',
        client_code VARCHAR(60),
        pcs INTEGER DEFAULT 1,
        gross_wt NUMERIC(12,3) DEFAULT 0,
        net_wt NUMERIC(12,3) DEFAULT 0,
        scrap_wt NUMERIC(12,3) DEFAULT 0,
        dust_wt NUMERIC(12,3) DEFAULT 0,
        loss_wt NUMERIC(12,3) DEFAULT 0,
        loss_pct NUMERIC(6,2) DEFAULT 0,
        allow_loss_pct NUMERIC(6,2) DEFAULT 0,
        labour_rate NUMERIC(12,2) DEFAULT 0,
        labour_amt NUMERIC(12,2) DEFAULT 0,
        p_date DATE,
        mark_stage_completed BOOLEAN DEFAULT FALSE,
        remarks TEXT DEFAULT '',
        legacy_job_card_voucher_id VARCHAR(36),
        created_by_id VARCHAR(60),
        created_by_name VARCHAR(150),
        created_at TIMESTAMP DEFAULT NOW(),
        updated_by_id VARCHAR(60),
        updated_by_name VARCHAR(150),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS stage_voucher_id VARCHAR(36)`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS stage_voucher_job_id VARCHAR(36)`);
    await query(`ALTER TABLE job_card_materials ADD COLUMN IF NOT EXISTS return_to_inventory BOOLEAN DEFAULT FALSE`);
    await query(`ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP`).catch(() => {});

    const colCheck = await query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = ANY (current_schemas(false))
         AND table_name = 'production_jobs'
         AND column_name = 'completed_at'
       LIMIT 1`
    ).catch(() => ({ rowCount: 0 }));
    hasProductionJobsCompletedAt = colCheck.rowCount > 0;

    await query(`CREATE INDEX IF NOT EXISTS idx_psv_shop_type ON production_stage_vouchers (shop_id, voucher_type, vr_date DESC)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_psvj_voucher ON production_stage_voucher_jobs (shop_id, voucher_id, line_no)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_jcm_stage_vr ON job_card_materials (shop_id, stage_voucher_id, stage_voucher_job_id)`);

    await ensureAuditColumnsForTables([
      'production_stage_vouchers',
      'production_stage_voucher_jobs',
      'production_wip_routes',
      'job_card_vouchers',
      'job_card_materials',
    ]);

    stageVoucherTablesEnsured = true;
  })();

  try {
    await stageVoucherEnsurePromise;
  } catch (err) {
    stageVoucherEnsurePromise = null;
    throw err;
  }
};

const computeNextStageVoucherNumbers = async (shopId) => {
  const [issRes, retRes] = await Promise.all([
    query(
      `SELECT COALESCE(MAX(vr_seq), 0) AS max_seq FROM production_stage_vouchers WHERE shop_id = $1 AND voucher_type = 'ISSUE'`,
      [shopId]
    ),
    query(
      `SELECT COALESCE(MAX(vr_seq), 0) AS max_seq FROM production_stage_vouchers WHERE shop_id = $1 AND voucher_type = 'RETURN'`,
      [shopId]
    ),
  ]);
  return {
    ISSUE: { seq: Number(issRes.rows[0]?.max_seq || 0) + 1, vr_no: String(Number(issRes.rows[0]?.max_seq || 0) + 1) },
    RETURN: { seq: Number(retRes.rows[0]?.max_seq || 0) + 1, vr_no: String(Number(retRes.rows[0]?.max_seq || 0) + 1) },
  };
};

export const getStageVoucherBootstrap = async (req, res) => {
  try {
    await ensureStageVoucherTables();
    const shopId = req.shopId;
    await Promise.all([ensureShopMastersSeeded(shopId), ensureShopDefaultProcesses(shopId)]);
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [
      nextVrNumbers,
      procsRes,
      jobsRes,
      stagesRes,
      bomsRes,
      ordersRes,
      accountsRes,
      usersRes,
      vaultsRes,
      invRes,
      jcVouchersRes,
      jcMaterialsRes,
      stageVouchersRes,
      stageVoucherJobsRes,
    ] = await Promise.all([
      computeNextStageVoucherNumbers(shopId),
      query(
        `SELECT id, code, name, process_group, sequence_order,
                COALESCE(allowed_loss_pct, 1.0) AS allowed_loss_pct,
                COALESCE(allowed_loss_pct, 1.0) AS default_loss_pct,
                COALESCE(dust_ratio, 0) AS dust_ratio,
                requires_qc, default_labour_rate,
                COALESCE(labour_per, 'PCS') AS labour_per,
                labour_exp_account, metal_loss_rules, worker_rate_cards, checklist_items, is_active
         FROM production_processes
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY sequence_order ASC, code ASC`,
        [shopId]
      ),
      query(`SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(
        `SELECT job_id, stage_order, process_code, stage_due_date, p_date, process_remark, stage_status
         FROM production_job_stages
         WHERE shop_id = $1
         ORDER BY stage_order ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, sku, item_name, metal, fineness, color, size, gross_wt, net_wt, wastage_pct, labour_rate, images, stone_bom, component_bom
         FROM production_sku_boms
         WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT order_no, order_date, del_date FROM production_orders WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, account_name, account_code, account_type, account_group, department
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
      query(
        `SELECT id, code, label FROM shop_masters
         WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY sort_order ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, sku, name, category, vault_location, current_stock, purity, metal_type, metal_color,
                gross_weight, net_weight, carat_weight, cost_price, unit
         FROM inventory_items
         WHERE shop_id = $1 AND category IN ('Stones', 'Metals & Components', 'Jewellery')
         ORDER BY name ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, flow_run_id, voucher_type, stage_name, worker_name, labour_amt, created_at
         FROM job_card_vouchers
         WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT * FROM job_card_materials WHERE shop_id = $1 ORDER BY created_at ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT * FROM production_stage_vouchers WHERE shop_id = $1 ORDER BY vr_date DESC, created_at DESC LIMIT 60`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_stage_voucher_jobs WHERE shop_id = $1 ORDER BY line_no ASC`,
        [shopId]
      ),
    ]);

    const stagesByJob = new Map();
    for (const s of stagesRes.rows || []) {
      if (!stagesByJob.has(s.job_id)) stagesByJob.set(s.job_id, []);
      const stageIso = formatDateIso(s.p_date || s.stage_due_date) || null;
      stagesByJob.get(s.job_id).push({
        stage_order: Number(s.stage_order || 1),
        process_code: s.process_code,
        p_date: stageIso,
        stage_due_date: stageIso,
        process_remark: s.process_remark || '',
        stage_status: s.stage_status || 'PENDING',
      });
    }

    const bomMap = new Map();
    for (const b of bomsRes.rows || []) {
      if (b.sku) bomMap.set(String(b.sku).trim().toLowerCase(), b);
    }

    const orderMap = new Map();
    for (const o of ordersRes.rows || []) {
      if (o.order_no) orderMap.set(String(o.order_no).trim().toUpperCase(), o);
    }

    // Build per-(job_id, stage_name) balance map so Issue/Return shows real open balances
    const jcVoucherMap = new Map();
    for (const v of jcVouchersRes.rows || []) {
      jcVoucherMap.set(v.id, v);
    }
    const stageBalancesByJob = new Map();
    for (const m of jcMaterialsRes.rows || []) {
      const parentV = jcVoucherMap.get(m.voucher_id);
      const jobId = m.flow_run_id || parentV?.flow_run_id;
      const stageCode = String(parentV?.stage_name || m.stage_id || '').trim().toUpperCase();
      if (!jobId || !stageCode) continue;
      if (!stageBalancesByJob.has(jobId)) stageBalancesByJob.set(jobId, {});
      const jMap = stageBalancesByJob.get(jobId);
      if (!jMap[stageCode]) {
        jMap[stageCode] = { issued_wt: 0, returned_wt: 0, scrap_wt: 0, dust_wt: 0, open_wt: 0, issued_pcs: 0, returned_pcs: 0 };
      }
      const entry = jMap[stageCode];
      const act = String(m.action || '').toUpperCase();
      if (act === 'RETURN') {
        entry.returned_wt += Number(m.gross_wt || 0);
        entry.scrap_wt += Number(m.scrap_wt || 0);
        entry.dust_wt += Number(m.dust_wt || 0);
        entry.returned_pcs += Number(m.pcs || 0);
      } else {
        entry.issued_wt += Number(m.gross_wt || 0);
        entry.issued_pcs += Number(m.pcs || 0);
      }
      entry.open_wt = Number(Math.max(0, entry.issued_wt - (entry.returned_wt + entry.scrap_wt + entry.dust_wt)).toFixed(3));
    }

    const hydratedJobs = (jobsRes.rows || []).map((job) => {
      const normSched = normalizeStageSchedule({
        process_sequence: job.process_sequence || [],
        process_due_dates: job.process_due_dates || {},
        stage_schedule: stagesByJob.get(job.id) || job.stage_schedule || [],
      });
      const bomMeta = bomMap.get(String(job.sku || '').trim().toLowerCase()) || null;
      const orderMeta = orderMap.get(String(job.order_no || '').trim().toUpperCase()) || null;
      const seq = normSched.processSequence;
      const curIdx = Math.min(Math.max(0, Number(job.current_process_idx || 0)), Math.max(0, seq.length - 1));
      const targetReady =
        formatDateIso(job.target_ready_date) ||
        deriveTargetReadyDate({
          stage_schedule: normSched.stageSchedule,
          process_due_dates: normSched.processDueDates,
          del_date: job.del_date,
        }) ||
        null;

      return maskClientNameForRole(
        {
          ...job,
          ord_date: formatDateIso(orderMeta?.order_date || job.ord_date) || null,
          del_date: formatDateIso(job.del_date || orderMeta?.del_date) || null,
          target_ready_date: targetReady,
          process_sequence: seq,
          process_due_dates: normSched.processDueDates,
          stage_schedule: normSched.stageSchedule,
          current_process_code: seq[curIdx] || '',
          sku_images:
            Array.isArray(bomMeta?.images) && bomMeta.images.length > 0
              ? bomMeta.images
              : job.snap_url
              ? [job.snap_url]
              : [],
          bom_gross_wt: Number(bomMeta?.gross_wt || 0),
          bom_net_wt: Number(bomMeta?.net_wt || 0),
          default_wastage_pct: Number(bomMeta?.wastage_pct || 0),
          stone_bom: Array.isArray(bomMeta?.stone_bom) ? bomMeta.stone_bom : [],
          component_bom: Array.isArray(bomMeta?.component_bom) ? bomMeta.component_bom : [],
          stage_balances: stageBalancesByJob.get(job.id) || {},
        },
        canSeeNames
      );
    });

    // Deduplicated karigar / worker master options from shop_accounts, worker_rate_cards & active staff
    const workerMap = new Map();
    const rateCardsByWorkerName = new Map();
    for (const pr of procsRes.rows || []) {
      const cards = Array.isArray(pr.worker_rate_cards) ? pr.worker_rate_cards : [];
      for (const rc of cards) {
        const wKey = String(rc.worker_name || '').trim().toLowerCase();
        if (!wKey) continue;
        if (!rateCardsByWorkerName.has(wKey)) rateCardsByWorkerName.set(wKey, []);
        rateCardsByWorkerName.get(wKey).push({
          process_code: pr.code,
          item_category: rc.item_category || 'ALL',
          wt_up_to: Number(rc.wt_up_to || 0),
          rate: Number(rc.rate || 0),
          rate_per: rc.rate_per || 'PCS',
          ap_qty: Boolean(rc.ap_qty),
        });
      }
    }

    const expenseAccounts = [];
    for (const acc of accountsRes.rows || []) {
      const aType = String(acc.account_type || '').toUpperCase();
      const aGroup = String(acc.account_group || '').toUpperCase();
      const nameLower = String(acc.account_name || '').trim().toLowerCase();

      if (
        aType.includes('EXPENSE') ||
        aGroup.includes('EXPENSE') ||
        aGroup.includes('FACTORY') ||
        aGroup.includes('DIRECT') ||
        aGroup.includes('INDIRECT')
      ) {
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
        aGroup.includes('WORKER') ||
        rateCardsByWorkerName.has(nameLower)
      ) {
        if (nameLower && !workerMap.has(nameLower)) {
          workerMap.set(nameLower, {
            id: acc.id,
            name: acc.account_name,
            code: acc.account_code || '',
            source: 'ACCOUNT_MASTER',
            role: acc.account_type || 'KARIGAR',
            rate_cards: rateCardsByWorkerName.get(nameLower) || [],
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
          rate_cards: rateCardsByWorkerName.get(key) || [],
        });
      }
    }

    // Group stage voucher job lines & materials by stage_voucher_id
    const jobLinesByVoucher = new Map();
    const jobRowMaterialsMap = new Map();
    for (const m of jcMaterialsRes.rows || []) {
      if (!m.stage_voucher_job_id) continue;
      if (!jobRowMaterialsMap.has(m.stage_voucher_job_id)) {
        jobRowMaterialsMap.set(m.stage_voucher_job_id, []);
      }
      jobRowMaterialsMap.get(m.stage_voucher_job_id).push(m);
    }

    for (const jr of stageVoucherJobsRes.rows || []) {
      if (!jobLinesByVoucher.has(jr.voucher_id)) jobLinesByVoucher.set(jr.voucher_id, []);
      const mats = jobRowMaterialsMap.get(jr.id) || [];
      const metals = mats.filter((m) => String(m.material_type || '').toUpperCase() === 'METAL');
      const stones = mats.filter((m) => String(m.material_type || '').toUpperCase() === 'STONE');
      const components = mats.filter((m) => !['METAL', 'STONE'].includes(String(m.material_type || '').toUpperCase()));
      jobLinesByVoucher.get(jr.voucher_id).push(
        maskClientNameForRole(
          {
            ...jr,
            p_date: formatDateIso(jr.p_date) || '',
            metals,
            stones,
            components,
          },
          canSeeNames
        )
      );
    }

    const rawLocations =
      (vaultsRes.rows || []).length > 0
        ? vaultsRes.rows
        : [{ id: 'MAIN_VAULT', code: 'MAIN_VAULT', label: 'Main Vault' }];

    const scopedJobs = hydratedJobs.filter((j) =>
      checkLocationScope({
        user: req.user,
        location: j.location_vault || 'MAIN_VAULT',
        locationAliases: buildLocationAliases(j.location_vault || 'MAIN_VAULT', rawLocations),
      })
    );
    const scopedInv = (invRes.rows || []).filter((it) =>
      checkLocationScope({
        user: req.user,
        location: it.vault_location || 'MAIN_VAULT',
        locationAliases: buildLocationAliases(it.vault_location || 'MAIN_VAULT', rawLocations),
      })
    );
    const scopedVouchers = (stageVouchersRes.rows || [])
      .filter((v) =>
        checkLocationScope({
          user: req.user,
          location: v.location_vault || 'MAIN_VAULT',
          locationAliases: buildLocationAliases(v.location_vault || 'MAIN_VAULT', rawLocations),
        })
      )
      .map((v) => ({
        ...v,
        vr_date: formatDateIso(v.vr_date) || '',
        rows: jobLinesByVoucher.get(v.id) || [],
      }));

    const locations = rawLocations.filter((loc) =>
      checkLocationScope({
        user: req.user,
        location: loc.code,
        locationAliases: [loc.id, loc.code, loc.label],
      })
    );

    res.json({
      success: true,
      next_vr_numbers: nextVrNumbers,
      processes: procsRes.rows || [],
      workers: Array.from(workerMap.values()),
      expense_accounts: expenseAccounts,
      locations,
      inventory_materials: scopedInv,
      jobs: scopedJobs,
      vouchers: scopedVouchers,
      can_view_names: canSeeNames,
    });
  } catch (err) {
    console.error('[getStageVoucherBootstrap Error]:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to load Jewellery Production workspace.',
      error: err.message,
    });
  }
};

const reverseStageVoucherStockAndLinksTx = async (client, shopId, voucherId, actor, reason, performedByUserId = null) => {
  const matsRes = await client.query(
    `SELECT * FROM job_card_materials WHERE shop_id = $1 AND stage_voucher_id = $2`,
    [shopId, voucherId]
  );

  for (let i = 0; i < (matsRes.rows || []).length; i += 1) {
    const m = matsRes.rows[i];
    if (!m.inventory_item_id) continue;
    const matType = String(m.material_type || '').toUpperCase();
    const qtyDelta = matType === 'STONE'
      ? Number(m.stone_wt_ct || m.gross_wt || m.pcs || 0)
      : Number(m.gross_wt || m.pcs || 0);
    if (qtyDelta <= 0) continue;

    const act = String(m.action || '').toUpperCase();
    // Reverse prior stock deduction (ISSUE) or credit (RETURN with return_to_inventory)
    if (act === 'ISSUE') {
      await client.query(
        `UPDATE inventory_items
         SET current_stock = COALESCE(current_stock, 0) + $1,
             updated_by_id = $4,
             updated_by_name = $5,
             updated_at = NOW()
         WHERE id = $2 AND shop_id = $3`,
        [qtyDelta, m.inventory_item_id, shopId, actor.id, actor.name]
      );
      await client.query(
        `INSERT INTO stock_transactions (id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount, party_name, invoice_no, notes, performed_by, created_by_id, created_by_name, updated_by_id, updated_by_name)
         VALUES ($1::varchar, $2::varchar, $3::varchar, 'PURCHASE', $4::numeric, 0, 0, 'Workshop Reversal', $5::varchar, $6::text, $7::varchar, $8::varchar, $9::varchar, $8::varchar, $9::varchar)`,
        [
          crypto.randomUUID(),
          shopId,
          m.inventory_item_id,
          qtyDelta,
          reason,
          `Reversed issue on ${reason}`,
          performedByUserId,
          actor.id,
          actor.name,
        ]
      );
    } else if (act === 'RETURN' && m.return_to_inventory) {
      await client.query(
        `UPDATE inventory_items
         SET current_stock = GREATEST(0, COALESCE(current_stock, 0) - $1),
             updated_by_id = $4,
             updated_by_name = $5,
             updated_at = NOW()
         WHERE id = $2 AND shop_id = $3`,
        [qtyDelta, m.inventory_item_id, shopId, actor.id, actor.name]
      );
    }
  }

  const oldJobsRes = await client.query(
    `SELECT legacy_job_card_voucher_id FROM production_stage_voucher_jobs WHERE shop_id = $1 AND voucher_id = $2`,
    [shopId, voucherId]
  );
  const legacyIds = (oldJobsRes.rows || [])
    .map((r) => r.legacy_job_card_voucher_id)
    .filter(Boolean);

  await client.query(`DELETE FROM job_card_materials WHERE shop_id = $1 AND stage_voucher_id = $2`, [shopId, voucherId]);
  if (legacyIds.length > 0) {
    await client.query(
      `DELETE FROM job_card_vouchers WHERE shop_id = $1 AND id = ANY($2::varchar[])`,
      [shopId, legacyIds]
    );
  }
  await client.query(`DELETE FROM production_stage_voucher_jobs WHERE shop_id = $1 AND voucher_id = $2`, [shopId, voucherId]);
};

export const saveStageVoucher = async (req, res) => {
  const client = await getClient();
  try {
    await ensureStageVoucherTables();
    const shopId = req.shopId;
    const voucherIdParam = req.params.id || req.body?.id || null;
    const payload = req.body || {};

    const validation = validateStageVoucherPayload(payload);
    if (!validation.valid) {
      return res.status(400).json({ success: false, message: validation.message });
    }

    const voucherType = String(payload.voucher_type || 'ISSUE').toUpperCase() === 'RETURN' ? 'RETURN' : 'ISSUE';
    const processCode = String(payload.process_code || '').trim().toUpperCase();
    const requestedLocation = String(payload.location_vault || 'MAIN_VAULT').trim();
    const workerName = String(payload.worker_name || '').trim();
    const workerAccountId = payload.worker_account_id ? String(payload.worker_account_id) : null;
    const vrDate = String(payload.vr_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const remarks = String(payload.remarks || '');

    // Resolve canonical location within the active shop_id and enforce normalized RBAC location scope
    const locMasterRes = await query(
      `SELECT id, code, label FROM shop_masters
       WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND COALESCE(is_active, TRUE) = TRUE`,
      [shopId]
    ).catch(() => ({ rows: [] }));
    const shopLocs = locMasterRes.rows || [];
    const reqToken = normalizeLocationToken(requestedLocation);
    const matchedLoc = shopLocs.find(
      (l) =>
        String(l.id) === requestedLocation ||
        normalizeLocationToken(l.code) === reqToken ||
        normalizeLocationToken(l.label) === reqToken
    );
    if (shopLocs.length > 0 && !matchedLoc) {
      return res.status(400).json({
        success: false,
        message: `Location "${requestedLocation}" does not belong to active shop masters.`,
      });
    }
    const locationVault = matchedLoc ? matchedLoc.code : reqToken || 'MAIN_VAULT';
    const locationAliases = matchedLoc ? [matchedLoc.id, matchedLoc.code, matchedLoc.label] : [requestedLocation, locationVault];

    if (!checkLocationScope({ user: req.user, location: locationVault, locationAliases })) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: You do not have access to location "${matchedLoc?.label || locationVault}" (${locationVault}).`,
      });
    }

    await client.query('BEGIN');
    const actor = getAuditActor(req);
    const performedByUserId = await resolveStockPerformedBy((sql, params) => client.query(sql, params), req);

    // Fetch Process Master info & allowed loss %
    const procRes = await client.query(
      `SELECT code, name,
              COALESCE(allowed_loss_pct, 1.0) AS allowed_loss_pct,
              COALESCE(allowed_loss_pct, 1.0) AS default_loss_pct,
              requires_qc, default_labour_rate
       FROM production_processes
       WHERE shop_id = $1 AND UPPER(code) = $2`,
      [shopId, processCode]
    );
    const procMeta = procRes.rows[0] || {
      code: processCode,
      name: processCode,
      allowed_loss_pct: 2.5,
      default_loss_pct: 2.5,
      default_labour_rate: 0,
    };
    const defaultAllowLossPct = Number(procMeta.allowed_loss_pct ?? procMeta.default_loss_pct ?? 0);

    let voucherId = voucherIdParam;
    let vrSeq = 1;
    let vrNo = String(payload.vr_no || '').trim();

    if (voucherId) {
      const existingRes = await client.query(
        `SELECT * FROM production_stage_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [voucherId, shopId]
      );
      if (existingRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Stage voucher not found for this shop.' });
      }
      const existing = existingRes.rows[0];
      const existingLoc = existing.location_vault || 'MAIN_VAULT';
      if (
        !checkLocationScope({
          user: req.user,
          location: existingLoc,
          locationAliases: buildLocationAliases(existingLoc, shopLocs),
        })
      ) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          message: `Forbidden: Existing voucher belongs to location "${existingLoc}", which is outside your assigned location scope.`,
        });
      }
      vrSeq = Number(existing.vr_seq || 1);
      vrNo = vrNo || existing.vr_no;
      await reverseStageVoucherStockAndLinksTx(client, shopId, voucherId, actor, `${voucherType}-${vrNo}`, performedByUserId);
    } else {
      voucherId = crypto.randomUUID();
      const seqRes = await client.query(
        `SELECT COALESCE(MAX(vr_seq), 0) AS max_seq
         FROM production_stage_vouchers
         WHERE shop_id = $1 AND voucher_type = $2`,
        [shopId, voucherType]
      );
      vrSeq = Number(seqRes.rows[0]?.max_seq || 0) + 1;
      vrNo = vrNo || String(vrSeq);
    }

    // Verify all referenced jobs belong to shop_id and user's location scope
    const jobIds = [...new Set((payload.rows || []).map((r) => String(r.job_id || '')))].filter(Boolean);
    const jobsRes = await client.query(
      `SELECT * FROM production_jobs WHERE shop_id = $1 AND id = ANY($2::varchar[]) FOR UPDATE`,
      [shopId, jobIds]
    );
    const jobsById = new Map((jobsRes.rows || []).map((j) => [j.id, j]));
    for (const jId of jobIds) {
      const dbJobCheck = jobsById.get(jId);
      if (!dbJobCheck) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Job Card ${jId} not found in active shop.`,
        });
      }
      const jobVault = dbJobCheck.location_vault || 'MAIN_VAULT';
      if (
        !checkLocationScope({
          user: req.user,
          location: jobVault,
          locationAliases: buildLocationAliases(jobVault, shopLocs),
        })
      ) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          message: `Forbidden: Job #${dbJobCheck.job_no} belongs to location "${jobVault}", outside your location scope.`,
        });
      }
    }

    const normalizedRows = (payload.rows || []).map((raw) =>
      normalizeStageVoucherRow(raw, voucherType, defaultAllowLossPct)
    );
    const totals = computeStageVoucherTotals(normalizedRows, voucherType, defaultAllowLossPct);

    if (voucherIdParam) {
      await client.query(
        `UPDATE production_stage_vouchers
         SET vr_no = $1,
             voucher_type = $2,
             vr_date = $3,
             process_code = $4,
             process_name = $5,
             worker_account_id = $6,
             worker_name = $7,
             location_vault = $8,
             remarks = $9,
             total_jobs = $10,
             total_pcs = $11,
             total_gross_wt = $12,
             total_net_wt = $13,
             total_loss_wt = $14,
             total_labour_amt = $15,
             updated_by_id = $16,
             updated_by_name = $17,
             updated_at = NOW()
         WHERE id = $18 AND shop_id = $19`,
        [
          vrNo,
          voucherType,
          vrDate,
          processCode,
          procMeta.name || processCode,
          workerAccountId,
          workerName,
          locationVault,
          remarks,
          totals.totalJobs,
          totals.totalPcs,
          totals.totalGrossWt,
          totals.totalNetWt,
          totals.totalLossWt,
          totals.totalLabourAmt,
          actor.id,
          actor.name,
          voucherId,
          shopId,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO production_stage_vouchers (
          id, shop_id, vr_seq, vr_no, voucher_type, vr_date, process_code, process_name,
          worker_account_id, worker_name, location_vault, remarks,
          total_jobs, total_pcs, total_gross_wt, total_net_wt, total_loss_wt, total_labour_amt,
          created_by_id, created_by_name, updated_by_id, updated_by_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::varchar,$20::varchar,$19::varchar,$20::varchar)`,
        [
          voucherId,
          shopId,
          vrSeq,
          vrNo,
          voucherType,
          vrDate,
          processCode,
          procMeta.name || processCode,
          workerAccountId,
          workerName,
          locationVault,
          remarks,
          totals.totalJobs,
          totals.totalPcs,
          totals.totalGrossWt,
          totals.totalNetWt,
          totals.totalLossWt,
          totals.totalLabourAmt,
          actor.id,
          actor.name,
        ]
      );
    }

    // Persist each job row + synchronized job_card_vouchers + subgrid job_card_materials + WIP state
    for (let idx = 0; idx < normalizedRows.length; idx += 1) {
      const r = normalizedRows[idx];
      const dbJob = jobsById.get(r.job_id);
      const stageJobRowId = crypto.randomUUID();
      const jcVoucherId = crypto.randomUUID();
      const jcVoucherNo = `${voucherType === 'RETURN' ? 'RET' : 'ISS'}-${vrNo}-${idx + 1}`.slice(0, 40);
      const stagePDate = formatDateIso(r.p_date || dbJob?.process_due_dates?.[processCode]) || null;

      await client.query(
        `INSERT INTO job_cards (id, shop_id, flow_run_id, job_card_no, order_no, sku, created_by_id, created_by_name, updated_by_id, updated_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7::varchar, $8::varchar, $7::varchar, $8::varchar)
         ON CONFLICT (shop_id, flow_run_id) DO NOTHING`,
        [
          crypto.randomUUID(),
          shopId,
          dbJob.id,
          String(dbJob.job_no),
          dbJob.order_no || '',
          dbJob.sku || '',
          actor.id,
          actor.name,
        ]
      );

      await client.query(
        `INSERT INTO job_card_vouchers (
          id, shop_id, voucher_no, voucher_type, flow_run_id, stage_id, stage_name,
          worker_name, location, labour_rate, labour_amt, created_by, created_by_id, created_by_name, updated_by_id, updated_by_name, remarks
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::varchar,$14::varchar,$13::varchar,$14::varchar,$15)`,
        [
          jcVoucherId,
          shopId,
          jcVoucherNo,
          voucherType,
          dbJob.id,
          processCode,
          processCode,
          workerName,
          locationVault,
          r.labour_rate,
          r.labour_amt,
          actor.name || 'Staff',
          actor.id,
          actor.name,
          r.remarks || remarks,
        ]
      );

      await client.query(
        `INSERT INTO production_stage_voucher_jobs (
          id, shop_id, voucher_id, line_no, job_id, job_no, order_no, sku, item_name, client_code,
          pcs, gross_wt, net_wt, scrap_wt, dust_wt, loss_wt, loss_pct, allow_loss_pct,
          labour_rate, labour_amt, p_date, mark_stage_completed, remarks, legacy_job_card_voucher_id,
          created_by_id, created_by_name, updated_by_id, updated_by_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25::varchar,$26::varchar,$25::varchar,$26::varchar)`,
        [
          stageJobRowId,
          shopId,
          voucherId,
          idx + 1,
          dbJob.id,
          String(dbJob.job_no),
          dbJob.order_no || r.order_no || '',
          dbJob.sku || r.sku || '',
          dbJob.item_name || r.item_name || '',
          dbJob.client_code || r.client_code || null,
          r.pcs,
          r.gross_wt,
          r.net_wt,
          r.scrap_wt,
          r.dust_wt,
          r.loss_wt,
          r.loss_pct,
          r.allow_loss_pct,
          r.labour_rate,
          r.labour_amt,
          stagePDate,
          Boolean(r.mark_stage_completed),
          r.remarks || '',
          jcVoucherId,
          actor.id,
          actor.name,
        ]
      );

      // Process sub-grid material rows: Metals, Stones, Components
      const subLines = [
        ...(Array.isArray(r.metals) ? r.metals.map((m) => ({ ...m, material_type: 'METAL' })) : []),
        ...(Array.isArray(r.stones) ? r.stones.map((m) => ({ ...m, material_type: 'STONE' })) : []),
        ...(Array.isArray(r.components) ? r.components.map((m) => ({ ...m, material_type: 'COMPONENT' })) : []),
      ];

      if (subLines.length === 0 && (r.gross_wt > 0 || r.scrap_wt > 0 || r.dust_wt > 0)) {
        // Record summary piece/metal ledger entry so Job Status & PND Register totals always stay accurate
        await client.query(
          `INSERT INTO job_card_materials (
            id, shop_id, voucher_id, stage_voucher_id, stage_voucher_job_id, flow_run_id, stage_id,
            item_name, material_type, action, pcs, gross_wt, net_wt, scrap_wt, dust_wt,
            created_by_id, created_by_name, updated_by_id, updated_by_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'METAL',$9,$10,$11,$12,$13,$14,$15::varchar,$16::varchar,$15::varchar,$16::varchar)`,
          [
            crypto.randomUUID(),
            shopId,
            jcVoucherId,
            voucherId,
            stageJobRowId,
            dbJob.id,
            processCode,
            `${dbJob.metal || 'Metal'} (${dbJob.sku || dbJob.job_no})`.slice(0, 180),
            voucherType,
            r.pcs,
            r.gross_wt,
            r.net_wt,
            r.scrap_wt,
            r.dust_wt,
            actor.id,
            actor.name,
          ]
        );
      } else {
        for (let mIdx = 0; mIdx < subLines.length; mIdx += 1) {
          const line = subLines[mIdx];
          const matType = String(line.material_type || 'METAL').toUpperCase();
          const invId = line.inventory_item_id || null;
          const linePcs = Number(line.pcs || 0);
          const lineGrossWt = Number(line.gross_wt || 0);
          const lineNetWt = Number(line.net_wt ?? lineGrossWt);
          const lineStoneCt = Number(line.stone_wt_ct ?? line.carat_wt ?? 0);
          const stockDelta = matType === 'STONE'
            ? (lineStoneCt > 0 ? lineStoneCt : lineGrossWt > 0 ? lineGrossWt : linePcs)
            : (lineGrossWt > 0 ? lineGrossWt : linePcs);

          if (invId && stockDelta > 0) {
            const invRes = await client.query(
              `SELECT id, name, current_stock, vault_location FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
              [invId, shopId]
            );
            if (invRes.rowCount > 0) {
              const invRow = invRes.rows[0];
              const invVault = invRow.vault_location || 'MAIN_VAULT';
              if (
                !checkLocationScope({
                  user: req.user,
                  location: invVault,
                  locationAliases: buildLocationAliases(invVault, shopLocs),
                })
              ) {
                await client.query('ROLLBACK');
                return res.status(403).json({
                  success: false,
                  message: `Forbidden: Inventory lot "${invRow.name}" is in vault "${invVault}", outside your location scope.`,
                });
              }
              const curStock = Number(invRow.current_stock || 0);
              if (voucherType === 'ISSUE') {
                if (curStock < stockDelta) {
                  await client.query('ROLLBACK');
                  return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for ${invRow.name}: Available ${curStock.toFixed(3)}, requested ${stockDelta.toFixed(3)}.`,
                  });
                }
                await client.query(
                  `UPDATE inventory_items
                   SET current_stock = current_stock - $1,
                       updated_by_id = $4,
                       updated_by_name = $5,
                       updated_at = NOW()
                   WHERE id = $2 AND shop_id = $3`,
                  [stockDelta, invId, shopId, actor.id, actor.name]
                );
                await client.query(
                  `INSERT INTO stock_transactions (id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount, party_name, invoice_no, notes, performed_by, created_by_id, created_by_name, updated_by_id, updated_by_name)
                   VALUES ($1,$2,$3,'SALE',$4,0,0,$5,$6,$7,$8,$9::varchar,$10::varchar,$9::varchar,$10::varchar)`,
                  [
                    crypto.randomUUID(),
                    shopId,
                    invId,
                    stockDelta,
                    workerName,
                    `Job #${dbJob.job_no} / ${jcVoucherNo}`,
                    `Stage Issue ${processCode}`,
                    performedByUserId,
                    actor.id,
                    actor.name,
                  ]
                );
              } else if (voucherType === 'RETURN' && line.return_to_inventory) {
                await client.query(
                  `UPDATE inventory_items
                   SET current_stock = COALESCE(current_stock, 0) + $1,
                       updated_by_id = $4,
                       updated_by_name = $5,
                       updated_at = NOW()
                   WHERE id = $2 AND shop_id = $3`,
                  [stockDelta, invId, shopId, actor.id, actor.name]
                );
                await client.query(
                  `INSERT INTO stock_transactions (id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount, party_name, invoice_no, notes, performed_by, created_by_id, created_by_name, updated_by_id, updated_by_name)
                   VALUES ($1,$2,$3,'PURCHASE',$4,0,0,$5,$6,$7,$8,$9::varchar,$10::varchar,$9::varchar,$10::varchar)`,
                  [
                    crypto.randomUUID(),
                    shopId,
                    invId,
                    stockDelta,
                    workerName,
                    `Job #${dbJob.job_no} / ${jcVoucherNo}`,
                    `Unused Material Return (${processCode})`,
                    performedByUserId,
                    actor.id,
                    actor.name,
                  ]
                );
              }
            }
          }

          await client.query(
            `INSERT INTO job_card_materials (
              id, shop_id, voucher_id, stage_voucher_id, stage_voucher_job_id, flow_run_id, stage_id,
              inventory_item_id, item_name, material_type, action,
              pcs, gross_wt, net_wt, fine_wt, stone_wt_ct, scrap_wt, dust_wt, rate, amount, return_to_inventory,
              created_by_id, created_by_name, updated_by_id, updated_by_name
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::varchar,$23::varchar,$22::varchar,$23::varchar)`,
            [
              crypto.randomUUID(),
              shopId,
              jcVoucherId,
              voucherId,
              stageJobRowId,
              dbJob.id,
              processCode,
              invId,
              String(line.item_name || matType).slice(0, 180),
              matType,
              voucherType,
              linePcs,
              lineGrossWt,
              lineNetWt,
              Number(line.fine_wt || 0),
              lineStoneCt,
              Number(line.scrap_wt || 0),
              Number(line.dust_wt || 0),
              Number(line.rate || 0),
              Number(line.amount || 0),
              Boolean(line.return_to_inventory),
              actor.id,
              actor.name,
            ]
          );
        }
      }

      // Sync WIP Stage & Job Status progression
      const seq = Array.isArray(dbJob.process_sequence) ? dbJob.process_sequence : [];
      const matchedStageIdx = seq.findIndex((c) => String(c).toUpperCase() === processCode);
      let nextIdx = Number(dbJob.current_process_idx || 0);
      let nextJobStatus = dbJob.status || 'IN_PROGRESS';

      if (voucherType === 'ISSUE') {
        if (matchedStageIdx >= 0) nextIdx = matchedStageIdx;
        nextJobStatus = 'IN_PROGRESS';
        await client.query(
          `UPDATE production_job_stages
           SET stage_status = 'WIP', updated_by_id = $3, updated_by_name = $4, updated_at = NOW()
           WHERE shop_id = $1 AND job_id = $2 AND UPPER(process_code) = $5`,
          [shopId, dbJob.id, actor.id, actor.name, processCode]
        );
        await client.query(
          `INSERT INTO production_wip_routes (
            id, shop_id, job_id, job_no, stage_code, karigar_name, department, issued_wt, returned_wt, pending_wt, pending_pcs, status, notes,
            created_by_id, created_by_name, updated_by_id, updated_by_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::numeric,0,$8::numeric,$9,'IN_PROGRESS',$10,$11::varchar,$12::varchar,$11::varchar,$12::varchar)`,
          [
            crypto.randomUUID(),
            shopId,
            dbJob.id,
            String(dbJob.job_no),
            processCode,
            workerName,
            locationVault,
            r.gross_wt,
            r.pcs,
            `Issue Vr #${vrNo}`,
            actor.id,
            actor.name,
          ]
        );
      } else {
        // RETURN
        if (matchedStageIdx >= 0) {
          if (r.mark_stage_completed) {
            await client.query(
              `UPDATE production_job_stages
               SET stage_status = 'COMPLETED', updated_by_id = $3, updated_by_name = $4, updated_at = NOW()
               WHERE shop_id = $1 AND job_id = $2 AND UPPER(process_code) = $5`,
              [shopId, dbJob.id, actor.id, actor.name, processCode]
            );
            if (matchedStageIdx + 1 >= seq.length) {
              nextIdx = Math.max(0, seq.length - 1);
              nextJobStatus = 'COMPLETED';
            } else {
              nextIdx = matchedStageIdx + 1;
              nextJobStatus = 'IN_PROGRESS';
            }
          } else {
            await client.query(
              `UPDATE production_job_stages
               SET stage_status = 'WIP', updated_by_id = $3, updated_by_name = $4, updated_at = NOW()
               WHERE shop_id = $1 AND job_id = $2 AND UPPER(process_code) = $5`,
              [shopId, dbJob.id, actor.id, actor.name, processCode]
            );
            nextIdx = matchedStageIdx;
            nextJobStatus = 'IN_PROGRESS';
          }
        }
        await client.query(
          `INSERT INTO production_wip_routes (
            id, shop_id, job_id, job_no, stage_code, karigar_name, department, issued_wt, returned_wt, pending_wt, pending_pcs, status, completed_at, notes,
            created_by_id, created_by_name, updated_by_id, updated_by_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::varchar,$16::varchar,$15::varchar,$16::varchar)`,
          [
            crypto.randomUUID(),
            shopId,
            dbJob.id,
            String(dbJob.job_no),
            processCode,
            workerName,
            locationVault,
            r.issued_base_wt || r.gross_wt,
            r.gross_wt,
            Math.max(0, Number(r.issued_base_wt || 0) - (r.gross_wt + r.scrap_wt + r.dust_wt)),
            r.mark_stage_completed ? 0 : r.pcs,
            r.mark_stage_completed ? 'COMPLETED' : 'RETURNED',
            r.mark_stage_completed ? new Date() : null,
            `Return Vr #${vrNo} (Loss ${r.loss_wt}g / ${r.loss_pct}%)`,
            actor.id,
            actor.name,
          ]
        );
      }

      const isJobCompleted = String(nextJobStatus || '').toUpperCase() === 'COMPLETED';
      const completedAtClause = hasProductionJobsCompletedAt
        ? `completed_at = CASE WHEN $8::boolean THEN COALESCE(completed_at, NOW()) ELSE NULL END,`
        : '';
      const jobUpdateParams = [
        workerName,
        nextIdx,
        String(nextJobStatus || 'IN_PROGRESS'),
        actor.id,
        actor.name,
        dbJob.id,
        shopId,
      ];
      if (hasProductionJobsCompletedAt) {
        jobUpdateParams.push(isJobCompleted);
      }

      await client.query(
        `UPDATE production_jobs
         SET current_karigar = $1::varchar,
             current_process_idx = $2::integer,
             status = $3::varchar,
             stage_updated_at = NOW(),
             ${completedAtClause}
             updated_by_id = $4::varchar,
             updated_by_name = $5::varchar,
             updated_at = NOW()
         WHERE id = $6::varchar AND shop_id = $7::varchar`,
        jobUpdateParams
      );
    }

    await client.query('COMMIT');

    res.status(voucherIdParam ? 200 : 201).json({
      success: true,
      message: `${voucherType === 'RETURN' ? 'Return' : 'Issue'} Voucher #${vrNo} saved for ${normalizedRows.length} job(s).`,
      voucher: {
        id: voucherId,
        vr_no: vrNo,
        voucher_type: voucherType,
        vr_date: vrDate,
        process_code: processCode,
        worker_name: workerName,
        location_vault: locationVault,
        ...totals,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[saveStageVoucher Error]:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to save Jewellery Production voucher.',
      error: err.message,
    });
  } finally {
    client.release();
  }
};

export const deleteStageVoucher = async (req, res) => {
  const client = await getClient();
  try {
    await ensureStageVoucherTables();
    const shopId = req.shopId;
    const { id } = req.params;

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT id, vr_no, voucher_type, location_vault FROM production_stage_vouchers WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Stage voucher not found.' });
    }
    const existing = existingRes.rows[0];
    const existingLoc = existing.location_vault || 'MAIN_VAULT';
    const locMasterRes = await client.query(
      `SELECT id, code, label FROM shop_masters
       WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND COALESCE(is_active, TRUE) = TRUE`,
      [shopId]
    ).catch(() => ({ rows: [] }));
    if (
      !checkLocationScope({
        user: req.user,
        location: existingLoc,
        locationAliases: buildLocationAliases(existingLoc, locMasterRes.rows || []),
      })
    ) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        message: `Forbidden: Voucher belongs to location "${existingLoc}", outside your assigned location scope.`,
      });
    }

    const actor = getAuditActor(req);
    const performedByUserId = await resolveStockPerformedBy((sql, params) => client.query(sql, params), req);

    await reverseStageVoucherStockAndLinksTx(
      client,
      shopId,
      id,
      actor,
      `DELETE-${existing.voucher_type}-${existing.vr_no}`,
      performedByUserId
    );
    await client.query(`DELETE FROM production_stage_vouchers WHERE id = $1 AND shop_id = $2`, [id, shopId]);

    await client.query('COMMIT');
    res.json({ success: true, message: `Deleted ${existing.voucher_type} Voucher #${existing.vr_no}.` });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[deleteStageVoucher Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete stage voucher.', error: err.message });
  } finally {
    client.release();
  }
};
