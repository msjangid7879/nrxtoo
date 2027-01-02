import crypto from 'node:crypto';
import { getClient, query } from '../../database/db.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { checkLocationScope, normalizeLocationToken, redactCostingAndValuation } from '../../config/modulePermissionsConfig.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { resolveHsnCode } from '../../utils/accountingCalculations.js';
import {
  buildDoubleEntryLedgerRows,
  computeWorkshopJobCosting,
  isStageCountedInHodWip,
  normalizeLabourMode,
  resolveStageAcceptTransition,
  resolveStageApprovalTransition,
  resolveStageAssignTransition,
  resolveStageCompleteTransition,
  resolveTransferBuckets,
  TRANSFER_ITEM_TYPES,
  TRANSFER_TYPES,
  validateProcessIssuePermission,
} from './workshopEngine.js';
import {
  ensureShopDefaultProcessLocations,
  ensureWorkshopSchema,
  queryPurityLocationBalances,
} from './workshopSchema.js';

const getTenantId = (req) => req.shopId;

const resolveValidUserId = async (dbExec, req) => {
  const uid = req.user?.userId ? String(req.user.userId).trim() : '';
  if (!uid) return null;
  const r = await dbExec(`SELECT id FROM users WHERE id = $1 AND shop_id = $2 LIMIT 1`, [uid, req.shopId]).catch(
    () => ({ rowCount: 0 })
  );
  return r.rowCount > 0 ? uid : null;
};

const allocateNextWorkshopJobNoTx = async (dbExec, tenantId) => {
  await dbExec(
    `INSERT INTO production_job_sequences (shop_id, job_number_start, last_job_number)
     VALUES ($1, 1, 0) ON CONFLICT (shop_id) DO NOTHING`,
    [tenantId]
  );
  const seqRes = await dbExec(
    `SELECT job_number_start, last_job_number FROM production_job_sequences WHERE shop_id = $1 FOR UPDATE`,
    [tenantId]
  );
  const start = Number(seqRes.rows[0]?.job_number_start || 1);
  const last = Number(seqRes.rows[0]?.last_job_number || 0);

  const [pjRes, jcRes] = await Promise.all([
    dbExec(`SELECT job_no FROM production_jobs WHERE shop_id = $1`, [tenantId]),
    dbExec(`SELECT job_no, job_card_no FROM job_cards WHERE tenant_id = $1 OR shop_id = $1`, [tenantId]),
  ]);

  const usedNumbers = new Set();
  const usedStrings = new Set();
  for (const row of [...(pjRes.rows || []), ...(jcRes.rows || [])]) {
    for (const raw of [row.job_no, row.job_card_no]) {
      const clean = String(raw ?? '').replace(/^JOB-/i, '').trim();
      if (!clean) continue;
      usedStrings.add(clean.toUpperCase());
      if (/^\d+$/.test(clean)) usedNumbers.add(parseInt(clean, 10));
    }
  }

  let candidate = Math.max(start, last + 1);
  while (usedNumbers.has(candidate) || usedStrings.has(String(candidate))) {
    candidate += 1;
  }

  await dbExec(
    `UPDATE production_job_sequences
     SET last_job_number = GREATEST(last_job_number, $1), updated_at = NOW()
     WHERE shop_id = $2`,
    [candidate, tenantId]
  );

  return { num: candidate, jobNo: String(candidate) };
};

const resolveTraceabilityForSkuTx = async (dbExec, tenantId, { sku_id = null, sku = '', npd_request_id = null } = {}) => {
  const cleanSkuId = sku_id ? String(sku_id).trim() : null;
  const cleanSku = String(sku || '').trim();
  let resolvedBom = null;

  if (cleanSkuId || cleanSku) {
    const bomRes = await dbExec(
      `SELECT id, sku, item_name, metal, fineness, color, size, gross_wt, net_wt,
              default_process_ids, images, npd_request_id, source_design_request_id
       FROM production_sku_boms
       WHERE shop_id = $1
         AND (
           ($2::varchar IS NOT NULL AND id = $2)
           OR ($3::text <> '' AND UPPER(TRIM(sku)) = UPPER(TRIM($3)))
         )
       ORDER BY CASE WHEN id = $2 THEN 0 ELSE 1 END
       LIMIT 1`,
      [tenantId, cleanSkuId, cleanSku]
    );
    resolvedBom = bomRes.rows[0] || null;
  }

  let resolvedNpdId = npd_request_id ? String(npd_request_id).trim() : resolvedBom?.npd_request_id || null;
  if (!resolvedNpdId && resolvedBom?.source_design_request_id) {
    const drRes = await dbExec(
      `SELECT npd_request_id FROM design_requests WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [resolvedBom.source_design_request_id, tenantId]
    ).catch(() => ({ rows: [] }));
    resolvedNpdId = drRes.rows[0]?.npd_request_id || null;
  }
  if (!resolvedNpdId && resolvedBom?.id) {
    const npdRes = await dbExec(
      `SELECT id FROM npd_requests WHERE linked_sku_id = $1 AND tenant_id = $2 LIMIT 1`,
      [resolvedBom.id, tenantId]
    ).catch(() => ({ rows: [] }));
    resolvedNpdId = npdRes.rows[0]?.id || null;
  }
  if (resolvedNpdId) {
    const chk = await dbExec(
      `SELECT id FROM npd_requests WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [resolvedNpdId, tenantId]
    ).catch(() => ({ rowCount: 0 }));
    if (chk.rowCount === 0) resolvedNpdId = null;
  }

  return {
    bom: resolvedBom,
    skuId: resolvedBom?.id || cleanSkuId || null,
    npdRequestId: resolvedNpdId,
  };
};

/**
 * Resolves ordered active production_processes rows for a new job card from:
 * explicit process_ids / process_codes, BOM default_process_ids, or shop defaults.
 */
const resolveOrderedProcessesTx = async (
  dbExec,
  tenantId,
  { processIds = [], processCodes = [], bom = null } = {}
) => {
  const allProcsRes = await dbExec(
    `SELECT * FROM production_processes
     WHERE (tenant_id = $1 OR shop_id = $1) AND COALESCE(is_active, TRUE) = TRUE
     ORDER BY COALESCE(seq_order, sequence_order, 1) ASC, code ASC`,
    [tenantId]
  );
  const allProcs = allProcsRes.rows || [];
  if (allProcs.length === 0) {
    throw Object.assign(new Error('No active Production Processes configured for this shop.'), { statusCode: 400 });
  }

  const byId = new Map(allProcs.map((p) => [p.id, p]));
  const byCode = new Map(allProcs.map((p) => [String(p.code || '').toUpperCase(), p]));

  const requestedIds = Array.isArray(processIds) ? processIds.filter(Boolean) : [];
  const requestedCodes = Array.isArray(processCodes) && processCodes.length > 0
    ? processCodes.filter(Boolean)
    : Array.isArray(bom?.default_process_ids)
      ? bom.default_process_ids.filter(Boolean)
      : [];

  let chosen = [];
  if (requestedIds.length > 0) {
    chosen = requestedIds.map((pid) => byId.get(pid) || byCode.get(String(pid).toUpperCase())).filter(Boolean);
  } else if (requestedCodes.length > 0) {
    chosen = requestedCodes.map((c) => byId.get(c) || byCode.get(String(c).toUpperCase())).filter(Boolean);
  }
  if (chosen.length === 0) {
    chosen = allProcs;
  }

  const seen = new Set();
  const deduped = [];
  for (const p of chosen) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    deduped.push(p);
  }
  return deduped;
};

/**
 * Reusable transactional helper that creates a Part B job_cards row + ordered job_card_stages
 * (Stage 1 starts as PENDING_ACCEPT — NOT counted in HOD WIP until accepted)
 * and ensures companion production_jobs row exists cleanly for legacy tabs.
 */
export const createWorkshopJobCardTx = async ({
  dbExec,
  tenantId,
  actor = { id: null, name: null },
  orderId = null,
  orderItemId = null,
  productionJobId = null,
  orderNo = '',
  skuId = null,
  sku = '',
  itemName = '',
  npdRequestId = null,
  qtyPcs = 1,
  grossWt = 0,
  netWt = 0,
  metalType = 'Gold',
  purityTouch = '22K (916)',
  clientId = null,
  clientCode = null,
  clientName = 'Stock',
  delDate = null,
  prodDate = null,
  remarks = '',
  requestedJobNo = null,
  processIds = [],
  processCodes = [],
  locationVault = 'MAIN_VAULT',
} = {}) => {
  await ensureWorkshopSchema();

  const trace = await resolveTraceabilityForSkuTx(dbExec, tenantId, {
    sku_id: skuId,
    sku,
    npd_request_id: npdRequestId,
  });

  const resolvedSku = String(sku || trace.bom?.sku || '').toUpperCase().trim() || 'CUSTOM-SKU';
  const orderedProcs = await resolveOrderedProcessesTx(dbExec, tenantId, {
    processIds,
    processCodes,
    bom: trace.bom,
  });

  let finalJobNo = requestedJobNo ? String(requestedJobNo).replace(/^JOB-/i, '').trim() : '';
  if (!finalJobNo) {
    const alloc = await allocateNextWorkshopJobNoTx(dbExec, tenantId);
    finalJobNo = alloc.jobNo;
  } else {
    const dupCheck = await dbExec(
      `SELECT id FROM job_cards WHERE tenant_id = $1 AND job_no = $2 LIMIT 1`,
      [tenantId, finalJobNo]
    );
    if (dupCheck.rowCount > 0) {
      throw Object.assign(new Error(`Job No '${finalJobNo}' already exists in this tenant.`), { statusCode: 409 });
    }
  }

  const jobCardId = crypto.randomUUID();
  let linkedProdJobId = productionJobId;
  const resolvedQty = Math.max(1, Number(qtyPcs || 1));
  const resolvedGross = Number(grossWt || trace.bom?.gross_wt || 0) * (Number(grossWt || 0) > 0 ? 1 : resolvedQty);
  const resolvedNet = Number(netWt || trace.bom?.net_wt || 0) * (Number(netWt || 0) > 0 ? 1 : resolvedQty);
  const procSeqCodes = orderedProcs.map((p) => p.code);

  if (!linkedProdJobId) {
    linkedProdJobId = crypto.randomUUID();
    await dbExec(
      `INSERT INTO production_jobs (
         id, shop_id, tenant_id, job_no, order_id, order_item_id, order_no, order_date,
         client_id, client_code, client_name, sku, item_name, metal, color, size,
         ord_pcs, job_pcs, gross_wt, net_wt, is_repair, repair_flag, repair_cycle, costing_status,
         process_sequence, current_process_idx, prod_date, del_date, remarks, status,
         location_vault, snap_url, npd_request_id, created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES (
         $1,$2,$2,$3,$4,$5,$6,CURRENT_DATE,
         $7,$8,$9,$10,$11,$12,$13,$14,
         $15,$15,$16,$17,FALSE,FALSE,0,'PENDING',
         $18::jsonb,0,COALESCE($19, CURRENT_DATE),$20,$21,'PENDING_ACCEPT',
         $22,$23,$24,$25,$26,$25,$26
       )`,
      [
        linkedProdJobId,
        tenantId,
        finalJobNo,
        orderId,
        orderItemId,
        orderNo || '',
        clientId || null,
        clientCode || null,
        clientName || 'Stock',
        resolvedSku,
        itemName || trace.bom?.item_name || resolvedSku,
        metalType || trace.bom?.metal || 'Gold',
        trace.bom?.color || 'Yellow',
        trace.bom?.size || '',
        resolvedQty,
        Number(resolvedGross.toFixed(3)),
        Number(resolvedNet.toFixed(3)),
        JSON.stringify(procSeqCodes),
        prodDate || null,
        delDate || null,
        remarks || '',
        locationVault || 'MAIN_VAULT',
        (Array.isArray(trace.bom?.images) && trace.bom.images[0]) || '',
        trace.npdRequestId,
        actor.id,
        actor.name,
      ]
    );
  } else {
    await dbExec(
      `UPDATE production_jobs
       SET tenant_id = COALESCE(tenant_id, $1),
           npd_request_id = COALESCE(npd_request_id, $2)
       WHERE id = $3 AND shop_id = $1`,
      [tenantId, trace.npdRequestId, linkedProdJobId]
    ).catch(() => {});
  }

  const firstProc = orderedProcs[0];
  await dbExec(
    `INSERT INTO job_cards (
       id, shop_id, tenant_id, flow_run_id, production_job_id,
       job_card_no, job_no, order_id, order_item_id, order_no,
       sku_id, sku, npd_request_id, qty_pcs, target_pcs, gross_wt, net_wt,
       metal_type, purity_touch, status, current_stage_id, current_hod_user_id,
       due_date, created_by_id, created_by_name, updated_by_id, updated_by_name
     ) VALUES (
       $1,$2,$2,$3,$3,
       $4,$4,$5,$6,$7,
       $8,$9,$10,$11,$11,$12,$13,
       $14,$15,'PENDING_ACCEPT',NULL,$16,
       $17,$18,$19,$18,$19
     )`,
    [
      jobCardId,
      tenantId,
      linkedProdJobId,
      finalJobNo,
      orderId,
      orderItemId,
      orderNo || '',
      trace.skuId,
      resolvedSku,
      trace.npdRequestId,
      resolvedQty,
      Number(resolvedGross.toFixed(3)),
      Number(resolvedNet.toFixed(3)),
      metalType || trace.bom?.metal || 'Gold',
      purityTouch || trace.bom?.fineness || '22K (916)',
      firstProc?.hod_user_id || null,
      delDate || null,
      actor.id,
      actor.name,
    ]
  );

  const insertedStages = [];
  for (let i = 0; i < orderedProcs.length; i += 1) {
    const proc = orderedProcs[i];
    const stageId = crypto.randomUUID();
    const lMode = normalizeLabourMode(proc.labour_mode, proc.labour_per);
    const lRate = Number(proc.default_labour_rate || 0);
    const stRes = await dbExec(
      `INSERT INTO job_card_stages (
         id, tenant_id, job_card_id, process_id, seq_order, status,
         labour_mode, labour_rate, labour_basis_qty, labour_amount,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,'PENDING_ACCEPT',$6,$7,0,0,$8,$9,$8,$9)
       RETURNING *`,
      [stageId, tenantId, jobCardId, proc.id, i + 1, lMode, lRate, actor.id, actor.name]
    );
    insertedStages.push(stRes.rows[0]);
  }

  const firstStage = insertedStages[0] || null;
  if (firstStage) {
    await dbExec(
      `UPDATE job_cards
       SET current_stage_id = $1,
           current_hod_user_id = COALESCE(current_hod_user_id, $2),
           updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4`,
      [firstStage.id, firstProc?.hod_user_id || null, jobCardId, tenantId]
    );
  }

  const jcFinal = await dbExec(`SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2`, [jobCardId, tenantId]);
  return {
    jobCard: jcFinal.rows[0],
    stages: insertedStages,
    productionJobId: linkedProdJobId,
  };
};

/**
 * Bootstrap all Part B Workshop Control state (multi-tenant strictly isolated on tenant_id = req.shopId).
 */
export const getWorkshopBootstrap = async (req, res, next) => {
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    await ensureShopDefaultProcessLocations(tenantId);

    const canSeeNames = isClientPiiAuthorized(req.user);

    const [
      procsRes,
      locsRes,
      usersRes,
      accountsRes,
      ordersRes,
      orderItemsRes,
      bomsRes,
      npdRes,
      jobCardsRes,
      stagesRes,
      transfersRes,
      invRes,
      ledgerBalances,
      recentLedgerRes,
      costHeadersRes,
      vaultsRes,
    ] = await Promise.all([
      query(
        `SELECT * FROM production_processes
         WHERE tenant_id = $1 OR shop_id = $1
         ORDER BY COALESCE(seq_order, sequence_order, 1) ASC, code ASC`,
        [tenantId]
      ),
      query(
        `SELECT pl.*, p.code AS process_code, p.name AS process_name, p.seq_order AS process_seq,
                u.full_name AS hod_name
         FROM process_locations pl
         JOIN production_processes p ON p.id = pl.process_id
         LEFT JOIN users u ON u.id = pl.hod_user_id
         WHERE pl.tenant_id = $1
         ORDER BY COALESCE(p.seq_order, p.sequence_order, 1) ASC, pl.name ASC`,
        [tenantId]
      ),
      query(
        `SELECT id, user_id, full_name, role, department
         FROM users
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY full_name ASC`,
        [tenantId]
      ),
      query(
        `SELECT id, account_name, account_code, account_type, account_group, department
         FROM shop_accounts
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY account_name ASC`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT * FROM production_orders
         WHERE shop_id = $1 AND UPPER(COALESCE(status, '')) NOT IN ('CANCELLED')
         ORDER BY created_at DESC LIMIT 200`,
        [tenantId]
      ),
      query(
        `SELECT * FROM production_order_items
         WHERE shop_id = $1
         ORDER BY line_no ASC, created_at ASC`,
        [tenantId]
      ),
      query(
        `SELECT id, sku, item_name, metal, fineness, color, size, gross_wt, net_wt,
                default_process_ids, images, npd_request_id, source_design_request_id
         FROM production_sku_boms
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY sku ASC`,
        [tenantId]
      ),
      query(
        `SELECT id, request_code, title, status, current_stage, linked_sku_id, linked_order_id
         FROM npd_requests
         WHERE tenant_id = $1
         ORDER BY created_at DESC`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT jc.*,
                o.order_no AS joined_order_no,
                o.client_code AS joined_client_code,
                o.client_name AS joined_client_name,
                b.item_name AS bom_item_name,
                b.images AS bom_images,
                b.gross_wt AS bom_gross_wt,
                b.net_wt AS bom_net_wt,
                nr.request_code AS npd_request_code,
                nr.title AS npd_request_title,
                u.full_name AS current_hod_name
         FROM job_cards jc
         LEFT JOIN production_orders o ON o.id = jc.order_id AND o.shop_id = jc.tenant_id
         LEFT JOIN production_sku_boms b ON (b.id = jc.sku_id OR UPPER(TRIM(b.sku)) = UPPER(TRIM(jc.sku))) AND b.shop_id = jc.tenant_id
         LEFT JOIN npd_requests nr ON nr.id = jc.npd_request_id AND nr.tenant_id = jc.tenant_id
         LEFT JOIN users u ON u.id = jc.current_hod_user_id
         WHERE jc.tenant_id = $1
         ORDER BY jc.created_at DESC`,
        [tenantId]
      ),
      query(
        `SELECT s.*,
                p.code AS process_code,
                p.name AS process_name,
                p.allow_metal_issue,
                p.allow_stone_issue,
                p.approval_required,
                p.hod_user_id AS process_hod_user_id,
                acc_u.full_name AS accepted_by_name,
                app_u.full_name AS approved_by_name
         FROM job_card_stages s
         JOIN production_processes p ON p.id = s.process_id
         LEFT JOIN users acc_u ON acc_u.id = s.accepted_by
         LEFT JOIN users app_u ON app_u.id = s.approved_by
         WHERE s.tenant_id = $1
         ORDER BY s.job_card_id, s.seq_order ASC`,
        [tenantId]
      ),
      query(
        `SELECT t.*,
                jc.job_no AS job_no,
                jc.sku AS job_sku,
                pl.name AS location_name,
                p.code AS location_process_code,
                req_u.full_name AS requested_by_name,
                acc_u.full_name AS accepted_by_name
         FROM material_transfers t
         LEFT JOIN job_cards jc ON jc.id = t.job_card_id AND jc.tenant_id = t.tenant_id
         LEFT JOIN process_locations pl ON pl.id = t.process_location_id AND pl.tenant_id = t.tenant_id
         LEFT JOIN production_processes p ON p.id = pl.process_id
         LEFT JOIN users req_u ON req_u.id = t.requested_by
         LEFT JOIN users acc_u ON acc_u.id = t.accepted_by
         WHERE t.tenant_id = $1
         ORDER BY CASE t.status WHEN 'PENDING_ACCEPT' THEN 0 ELSE 1 END, t.created_at DESC
         LIMIT 250`,
        [tenantId]
      ),
      query(
        `SELECT id, sku, name, category, vault_location, current_stock, approval_reserved_qty,
                metal_type, purity, gross_weight, net_weight, carat_weight, cost_price, selling_price, unit
         FROM inventory_items
         WHERE shop_id = $1 AND category IN ('Metals & Components', 'Stones', 'Jewellery')
         ORDER BY category ASC, name ASC`,
        [tenantId]
      ),
      queryPurityLocationBalances(query, tenantId, { onlyPositive: true }),
      query(
        `SELECT e.*, jc.job_no
         FROM stock_ledger_entries e
         LEFT JOIN job_cards jc ON jc.id = e.job_card_id AND jc.tenant_id = e.tenant_id
         WHERE e.tenant_id = $1
         ORDER BY e.created_at DESC
         LIMIT 150`,
        [tenantId]
      ),
      query(
        `SELECT * FROM job_costing_headers WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId]
      ),
      query(
        `SELECT id, code, label FROM shop_masters
         WHERE shop_id = $1 AND module_key = 'inventory' AND master_type = 'vault_location' AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY sort_order ASC`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
    ]);

    const processesById = new Map((procsRes.rows || []).map((p) => [p.id, p]));
    const workersList = [];
    const workerMap = new Map();
    for (const acc of accountsRes.rows || []) {
      const aType = String(acc.account_type || '').toUpperCase();
      const aGrp = String(acc.account_group || '').toUpperCase();
      if (['KARIGAR', 'JOB', 'WORKER', 'STAFF', 'VENDOR'].some((kw) => aType.includes(kw) || aGrp.includes(kw))) {
        workerMap.set(acc.id, {
          id: acc.id,
          name: acc.account_name,
          code: acc.account_code || '',
          source: 'ACCOUNT_MASTER',
          role: acc.account_type || 'KARIGAR',
        });
      }
    }
    for (const u of usersRes.rows || []) {
      if (!workerMap.has(u.id)) {
        workerMap.set(u.id, {
          id: u.id,
          name: u.full_name,
          code: u.user_id || '',
          source: 'STAFF',
          role: u.role || 'STAFF',
        });
      }
    }
    workersList.push(...workerMap.values());

    // Group stages and ledger rows per job card
    const stagesByJobCard = new Map();
    for (const st of stagesRes.rows || []) {
      if (!stagesByJobCard.has(st.job_card_id)) stagesByJobCard.set(st.job_card_id, []);
      const wInfo = st.assigned_worker_id ? workerMap.get(st.assigned_worker_id) : null;
      stagesByJobCard.get(st.job_card_id).push({
        ...st,
        assigned_worker_name: st.assigned_worker_name || wInfo?.name || '',
        is_counted_in_hod_wip: isStageCountedInHodWip(st.status),
      });
    }

    const ledgerByJobCard = new Map();
    for (const le of recentLedgerRes.rows || []) {
      if (le.job_card_id) {
        if (!ledgerByJobCard.has(le.job_card_id)) ledgerByJobCard.set(le.job_card_id, []);
        ledgerByJobCard.get(le.job_card_id).push(le);
      }
    }

    const costingHeaderMap = new Map((costHeadersRes.rows || []).map((c) => [c.job_card_id, c]));
    const npdById = new Map((npdRes.rows || []).map((n) => [n.id, n]));

    const enrichedJobCards = (jobCardsRes.rows || [])
      .map((jc) => {
        const stages = stagesByJobCard.get(jc.id) || [];
        // Show all Workshop Job Cards that have stages (plus pending/costing workshop cards); ignore un-staged legacy FMS rows in handshake
        const isWorkshopCard = stages.length > 0 || ['PENDING_ACCEPT', 'STAGE_APPROVAL_PENDING', 'COSTING_PENDING'].includes(jc.status);
        if (!isWorkshopCard) return null;

        const currentStage =
          stages.find((s) => s.id === jc.current_stage_id) ||
          stages.find((s) => s.status !== 'COMPLETED') ||
          null;
        const jcLedger = ledgerByJobCard.get(jc.id) || [];
        const npdRow = jc.npd_request_id ? npdById.get(jc.npd_request_id) : null;
        const costingHdr = costingHeaderMap.get(jc.id) || null;
        const costingPreview =
          jc.status === 'COSTING_PENDING' || costingHdr
            ? computeWorkshopJobCosting({
                jobCard: jc,
                stages,
                processesById,
                ledgerRows: jcLedger,
              })
            : null;

        return maskClientNameForRole(
          redactCostingAndValuation(
            {
              ...jc,
              order_no: jc.order_no || jc.joined_order_no || '',
              client_code: jc.joined_client_code || null,
              client_name: jc.joined_client_name || 'Stock',
              item_name: jc.bom_item_name || jc.sku,
              sku_images: Array.isArray(jc.bom_images) ? jc.bom_images : [],
              npd_request_code: jc.npd_request_code || npdRow?.request_code || null,
              npd_request_title: jc.npd_request_title || npdRow?.title || null,
              stages,
              current_stage: currentStage,
              is_hod_wip: Boolean(currentStage && isStageCountedInHodWip(currentStage.status)),
              costing_header: costingHdr,
              costing_preview: costingPreview,
            },
            req.user
          ),
          canSeeNames
        );
      })
      .filter(Boolean);

    // Build Order list with open unassigned items for "Open Order -> Workshop"
    const itemsByOrder = new Map();
    for (const oi of orderItemsRes.rows || []) {
      if (!itemsByOrder.has(oi.order_id)) itemsByOrder.set(oi.order_id, []);
      itemsByOrder.get(oi.order_id).push(oi);
    }
    const openableOrders = (ordersRes.rows || [])
      .map((ord) => {
        const lines = itemsByOrder.get(ord.id) || [];
        const pendingPcs = lines.reduce(
          (sum, it) => sum + Math.max(0, Number(it.pcs || 1) - Number(it.assigned_pcs || 0)),
          0
        );
        return maskClientNameForRole(
          {
            ...ord,
            items: lines,
            open_pending_pcs: pendingPcs,
          },
          canSeeNames
        );
      })
      .filter((ord) => ord.open_pending_pcs > 0);

    // Map enrichment lookups onto balances
    const invById = new Map((invRes.rows || []).map((it) => [it.id, it]));
    const locById = new Map((locsRes.rows || []).map((l) => [l.id, l]));
    const jcById = new Map((jobCardsRes.rows || []).map((j) => [j.id, j]));

    const enrichedBalances = (ledgerBalances || []).map((b) => {
      const inv = invById.get(b.item_id);
      const pl = locById.get(b.bucket_ref_id);
      const wk = workerMap.get(b.bucket_ref_id);
      const jc = jcById.get(b.bucket_ref_id);
      const bucketLabel =
        b.bucket_type === 'PROCESS_LOC'
          ? pl?.name || b.bucket_ref_id
          : b.bucket_type === 'WORKER_WIP'
            ? wk?.name || b.bucket_ref_id
            : b.bucket_type === 'JOB_CARD'
              ? jc
                ? `Job #${jc.job_no || jc.job_card_no}`
                : b.bucket_ref_id
              : b.bucket_ref_id || 'MAIN_VAULT';

      return redactCostingAndValuation(
        {
          ...b,
          item_sku: inv?.sku || b.item_id,
          item_name: inv?.name || b.item_id,
          bucket_label: bucketLabel,
          process_code: pl?.process_code || null,
          process_name: pl?.process_name || null,
        },
        req.user
      );
    });

    const mainInventoryByVaultPurity = (invRes.rows || [])
      .filter((it) => checkLocationScope({ user: req.user, location: it.vault_location || 'MAIN_VAULT' }))
      .map((it) =>
        redactCostingAndValuation(
          {
            id: it.id,
            sku: it.sku,
            name: it.name,
            category: it.category,
            item_type: it.category === 'Stones' ? 'STONE' : it.category === 'Jewellery' ? 'JEWELLERY' : 'METAL',
            vault_location: it.vault_location || 'MAIN_VAULT',
            metal_type: it.metal_type || '',
            purity: it.purity || (it.category === 'Stones' ? it.stone_type || 'Diamond' : '22K'),
            current_stock: Number(it.current_stock || 0),
            available_stock: Math.max(0, Number(it.current_stock || 0) - Number(it.approval_reserved_qty || 0)),
            unit: it.unit || (it.category === 'Stones' ? 'ct' : 'g'),
            cost_price: Number(it.cost_price || 0),
          },
          req.user
        )
      );

    // Explicitly do NOT count PENDING_ACCEPT stages in HOD active_wip_count!
    const pendingAcceptCards = enrichedJobCards.filter(
      (j) => j.status === 'PENDING_ACCEPT' || j.current_stage?.status === 'PENDING_ACCEPT'
    );
    const activeWipCards = enrichedJobCards.filter(
      (j) => j.current_stage && isStageCountedInHodWip(j.current_stage.status)
    );
    const approvalPendingCards = enrichedJobCards.filter(
      (j) => j.status === 'STAGE_APPROVAL_PENDING' || j.current_stage?.status === 'APPROVAL_PENDING'
    );
    const costingPendingCards = enrichedJobCards.filter((j) => j.status === 'COSTING_PENDING');
    const completedCards = enrichedJobCards.filter((j) => j.status === 'COMPLETED');

    const locationsList =
      (vaultsRes.rows || []).length > 0
        ? vaultsRes.rows
        : [{ id: 'MAIN_VAULT', code: 'MAIN_VAULT', label: 'Main Vault' }];

    res.json({
      success: true,
      can_view_names: canSeeNames,
      processes: procsRes.rows || [],
      process_locations: locsRes.rows || [],
      vault_locations: locationsList,
      workers: workersList,
      users: usersRes.rows || [],
      sku_boms: (bomsRes.rows || []).map((b) => maskClientNameForRole(b, canSeeNames)),
      npd_requests: npdRes.rows || [],
      openable_orders: openableOrders,
      job_cards: enrichedJobCards,
      pending_accept_cards: pendingAcceptCards,
      active_wip_cards: activeWipCards,
      approval_pending_cards: approvalPendingCards,
      costing_pending_cards: costingPendingCards,
      completed_cards: completedCards,
      stats: {
        pending_accept_count: pendingAcceptCards.length,
        active_wip_count: activeWipCards.length,
        approval_pending_count: approvalPendingCards.length,
        costing_pending_count: costingPendingCards.length,
        completed_count: completedCards.length,
        pending_transfers_count: (transfersRes.rows || []).filter((t) => t.status === 'PENDING_ACCEPT').length,
      },
      transfers: (transfersRes.rows || []).map((t) => redactCostingAndValuation(t, req.user)),
      main_inventory_items: mainInventoryByVaultPurity,
      purity_location_balances: enrichedBalances,
      recent_ledger_entries: (recentLedgerRes.rows || []).map((e) => redactCostingAndValuation(e, req.user)),
    });
  } catch (err) {
    console.error('[getWorkshopBootstrap Error]:', err);
    next(err);
  }
};

export const upsertProcessLocation = async (req, res, next) => {
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const paramId = req.params?.id || req.body?.id || null;
    const actor = getAuditActor(req);
    const { process_id, name, code = '', hod_user_id = null, is_active = true } = req.body || {};

    if (!process_id || !String(name || '').trim()) {
      return res.status(400).json({ success: false, message: 'process_id and location name are required.' });
    }

    const procChk = await query(
      `SELECT id FROM production_processes WHERE id = $1 AND (tenant_id = $2 OR shop_id = $2) LIMIT 1`,
      [process_id, tenantId]
    );
    if (procChk.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Process not found for this shop.' });
    }

    let validHod = null;
    if (hod_user_id) {
      const uChk = await query(`SELECT id FROM users WHERE id = $1 AND shop_id = $2 LIMIT 1`, [hod_user_id, tenantId]);
      if (uChk.rowCount === 0) {
        return res.status(400).json({ success: false, message: 'Selected HOD user does not belong to this shop.' });
      }
      validHod = uChk.rows[0].id;
    }

    const rowId = paramId || crypto.randomUUID();
    const saved = paramId
      ? await query(
          `UPDATE process_locations
           SET process_id = $1, name = $2, code = $3, hod_user_id = $4, is_active = $5,
               updated_by_id = $6, updated_by_name = $7, updated_at = NOW()
           WHERE id = $8 AND tenant_id = $9
           RETURNING *`,
          [
            process_id,
            String(name).trim(),
            String(code || '').trim(),
            validHod,
            Boolean(is_active),
            actor.id,
            actor.name,
            rowId,
            tenantId,
          ]
        )
      : await query(
          `INSERT INTO process_locations (
             id, tenant_id, process_id, name, code, hod_user_id, is_active,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8,$9)
           ON CONFLICT (tenant_id, process_id, name) DO UPDATE SET
             code = COALESCE(NULLIF(EXCLUDED.code, ''), process_locations.code),
             hod_user_id = COALESCE(EXCLUDED.hod_user_id, process_locations.hod_user_id),
             is_active = EXCLUDED.is_active,
             updated_by_id = EXCLUDED.updated_by_id,
             updated_by_name = EXCLUDED.updated_by_name,
             updated_at = NOW()
           RETURNING *`,
          [
            rowId,
            tenantId,
            process_id,
            String(name).trim(),
            String(code || '').trim(),
            validHod,
            Boolean(is_active),
            actor.id,
            actor.name,
          ]
        );

    if (saved.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Process location not found.' });
    }

    res.status(paramId ? 200 : 201).json({ success: true, location: saved.rows[0] });
  } catch (err) {
    next(err);
  }
};

export const openOrderToWorkshop = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const orderId = req.params?.orderId || req.params?.id || req.body?.order_id;
    const { order_item_id = null, process_ids = [], process_sequence = [], job_no = null } = req.body || {};

    if (!orderId) {
      return res.status(400).json({ success: false, message: 'order_id is required.' });
    }

    const actor = getAuditActor(req);
    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const ordRes = await dbExec(
      `SELECT * FROM production_orders WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [orderId, tenantId]
    );
    if (ordRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Order not found for this tenant.' });
    }
    const order = ordRes.rows[0];

    const itemsRes = await dbExec(
      `SELECT * FROM production_order_items
       WHERE shop_id = $1 AND order_id = $2
         ${order_item_id ? 'AND id = $3' : ''}
       ORDER BY line_no ASC, created_at ASC FOR UPDATE`,
      order_item_id ? [tenantId, orderId, order_item_id] : [tenantId, orderId]
    );
    const openItems = (itemsRes.rows || []).filter(
      (it) => Number(it.pcs || 1) - Number(it.assigned_pcs || 0) > 0
    );
    if (openItems.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Order #${order.order_no} has no pending pieces left to open in Workshop.`,
      });
    }

    const createdCards = [];
    for (let i = 0; i < openItems.length; i += 1) {
      const oi = openItems[i];
      const remPcs = Math.max(1, Number(oi.pcs || 1) - Number(oi.assigned_pcs || 0));
      const { jobCard, stages } = await createWorkshopJobCardTx({
        dbExec,
        tenantId,
        actor,
        orderId: order.id,
        orderItemId: oi.id,
        orderNo: order.order_no,
        sku: oi.sku,
        itemName: oi.item_name,
        npdRequestId: oi.npd_request_id || null,
        qtyPcs: remPcs,
        grossWt: Number(oi.gross_wt || 0),
        netWt: Number(oi.net_wt || 0),
        metalType: oi.metal || 'Gold',
        purityTouch: oi.fineness || '22K (916)',
        clientId: order.client_id || null,
        clientCode: order.client_code || null,
        clientName: order.client_name || 'Stock',
        delDate: oi.del_date || order.del_date || null,
        prodDate: order.prod_date || null,
        remarks: oi.order_remarks || order.remarks || '',
        requestedJobNo: i === 0 && job_no ? job_no : null,
        processIds: process_ids,
        processCodes: process_sequence,
        locationVault: order.location_vault || 'MAIN_VAULT',
      });

      await dbExec(
        `UPDATE production_order_items SET assigned_pcs = COALESCE(assigned_pcs, 0) + $1 WHERE id = $2 AND shop_id = $3`,
        [remPcs, oi.id, tenantId]
      );

      if (jobCard.npd_request_id) {
        await dbExec(
          `UPDATE npd_requests
           SET linked_order_id = COALESCE(linked_order_id, $1), updated_at = NOW()
           WHERE id = $2 AND tenant_id = $3`,
          [order.id, jobCard.npd_request_id, tenantId]
        ).catch(() => {});
      }

      createdCards.push({ ...jobCard, stages });
    }

    await dbExec(
      `UPDATE production_orders SET status = 'IN_PRODUCTION', updated_at = NOW() WHERE id = $1 AND shop_id = $2`,
      [order.id, tenantId]
    );

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      message: `Opened Order #${order.order_no} -> created ${createdCards.length} Job Card(s) starting at PENDING_ACCEPT.`,
      job_cards: createdCards,
      job_card: createdCards[0] || null,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

export const createWorkshopJobCard = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const actor = getAuditActor(req);
    const {
      order_id = null,
      sku_id = null,
      sku = '',
      npd_request_id = null,
      qty_pcs = 1,
      gross_wt = 0,
      net_wt = 0,
      metal_type = 'Gold',
      purity_touch = '22K (916)',
      job_no = null,
      process_ids = [],
      process_sequence = [],
      remarks = '',
    } = req.body || {};

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    let orderNo = '';
    if (order_id) {
      const ordChk = await dbExec(
        `SELECT id, order_no FROM production_orders WHERE id = $1 AND shop_id = $2 LIMIT 1`,
        [order_id, tenantId]
      );
      if (ordChk.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Order not found for this tenant.' });
      }
      orderNo = ordChk.rows[0].order_no || '';
    }

    const result = await createWorkshopJobCardTx({
      dbExec,
      tenantId,
      actor,
      orderId: order_id,
      orderNo,
      skuId: sku_id,
      sku,
      npdRequestId: npd_request_id,
      qtyPcs: qty_pcs,
      grossWt: gross_wt,
      netWt: net_wt,
      metalType: metal_type,
      purityTouch: purity_touch,
      requestedJobNo: job_no,
      processIds: process_ids,
      processCodes: process_sequence,
      remarks,
    });

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      job_card: { ...result.jobCard, stages: result.stages },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

export const acceptJobStage = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { stageId } = req.params;
    const actor = getAuditActor(req);
    const validUserId = await resolveValidUserId((sql, params) => client.query(sql, params), req);
    const actorRef = validUserId || actor.id || req.user?.userId || null;

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const stRes = await dbExec(
      `SELECT * FROM job_card_stages WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [stageId, tenantId]
    );
    if (stRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job stage not found.' });
    }
    const stage = stRes.rows[0];

    const jcRes = await dbExec(
      `SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [stage.job_card_id, tenantId]
    );
    if (jcRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job card not found.' });
    }
    const jobCard = jcRes.rows[0];

    const transition = resolveStageAcceptTransition({ jobCard, stage, actorId: actorRef });

    const updStage = await dbExec(
      `UPDATE job_card_stages
       SET status = $1,
           accepted_by = $2,
           accepted_at = NOW(),
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6
       RETURNING *`,
      [transition.nextStageStatus, transition.acceptedBy, actor.id, actor.name, stage.id, tenantId]
    );

    const updJobCard = await dbExec(
      `UPDATE job_cards
       SET status = $1,
           current_hod_user_id = COALESCE($2, current_hod_user_id),
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6
       RETURNING *`,
      [transition.nextJobStatus, validUserId, actor.id, actor.name, jobCard.id, tenantId]
    );

    if (jobCard.production_job_id) {
      await dbExec(
        `UPDATE production_jobs
         SET status = 'IN_PROGRESS', current_process_idx = $1, stage_updated_at = NOW(), updated_at = NOW()
         WHERE id = $2 AND shop_id = $3`,
        [Math.max(0, Number(stage.seq_order || 1) - 1), jobCard.production_job_id, tenantId]
      ).catch(() => {});
    }

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Stage #${stage.seq_order} accepted by HOD (${updStage.rows[0].status}).`,
      stage: updStage.rows[0],
      job_card: updJobCard.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

export const assignJobStageWorker = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { stageId } = req.params;
    const { worker_id } = req.body || {};
    const actor = getAuditActor(req);

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const stRes = await dbExec(
      `SELECT * FROM job_card_stages WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [stageId, tenantId]
    );
    if (stRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job stage not found.' });
    }
    const stage = stRes.rows[0];
    const transition = resolveStageAssignTransition({ stage, workerId: worker_id });

    // Validate worker belongs to this tenant (users or shop_accounts)
    let workerName = '';
    const uRes = await dbExec(`SELECT id, full_name FROM users WHERE id = $1 AND shop_id = $2 LIMIT 1`, [
      transition.assignedWorkerId,
      tenantId,
    ]);
    if (uRes.rowCount > 0) {
      workerName = uRes.rows[0].full_name || '';
    } else {
      const aRes = await dbExec(
        `SELECT id, account_name FROM shop_accounts WHERE id = $1 AND shop_id = $2 LIMIT 1`,
        [transition.assignedWorkerId, tenantId]
      );
      if (aRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Selected worker not found in this tenant.' });
      }
      workerName = aRes.rows[0].account_name || '';
    }

    const upd = await dbExec(
      `UPDATE job_card_stages
       SET status = $1,
           assigned_worker_id = $2,
           assigned_worker_name = $3,
           updated_by_id = $4,
           updated_by_name = $5,
           updated_at = NOW()
       WHERE id = $6 AND tenant_id = $7
       RETURNING *`,
      [transition.nextStageStatus, transition.assignedWorkerId, workerName, actor.id, actor.name, stage.id, tenantId]
    );

    const jcRes = await dbExec(`SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2`, [stage.job_card_id, tenantId]);
    if (jcRes.rows[0]?.production_job_id && workerName) {
      await dbExec(
        `UPDATE production_jobs SET current_karigar = $1, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
        [workerName, jcRes.rows[0].production_job_id, tenantId]
      ).catch(() => {});
    }

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Assigned worker '${workerName || transition.assignedWorkerId}' to stage #${stage.seq_order}.`,
      stage: upd.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

const applyStageAdvancementTx = async ({
  dbExec,
  tenantId,
  jobCard,
  currentStage,
  advancement,
  actor,
  extraStagePatch = {},
}) => {
  const completedAt = advancement.nextCurrentStageStatus === 'COMPLETED' ? new Date() : null;
  const stageUpd = await dbExec(
    `UPDATE job_card_stages
     SET status = $1,
         completed_at = COALESCE($2, completed_at),
         approved_by = COALESCE($3, approved_by),
         approved_at = COALESCE($4, approved_at),
         labour_basis_qty = COALESCE($5, labour_basis_qty),
         labour_rate = COALESCE($6, labour_rate),
         labour_amount = COALESCE($7, labour_amount),
         notes = CASE WHEN $8 <> '' THEN $8 ELSE notes END,
         updated_by_id = $9,
         updated_by_name = $10,
         updated_at = NOW()
     WHERE id = $11 AND tenant_id = $12
     RETURNING *`,
    [
      advancement.nextCurrentStageStatus,
      completedAt,
      extraStagePatch.approved_by || null,
      extraStagePatch.approved_at || null,
      extraStagePatch.labour_basis_qty ?? null,
      extraStagePatch.labour_rate ?? null,
      extraStagePatch.labour_amount ?? null,
      String(extraStagePatch.notes || '').trim(),
      actor.id,
      actor.name,
      currentStage.id,
      tenantId,
    ]
  );

  let nextHodUserId = null;
  if (advancement.nextProcessId) {
    const npRes = await dbExec(
      `SELECT hod_user_id FROM production_processes WHERE id = $1 AND (tenant_id = $2 OR shop_id = $2)`,
      [advancement.nextProcessId, tenantId]
    );
    nextHodUserId = npRes.rows[0]?.hod_user_id || null;
  }

  const updJc = await dbExec(
    `UPDATE job_cards
     SET status = $1,
         current_stage_id = $2,
         current_hod_user_id = CASE
           WHEN $1 = 'PENDING_ACCEPT' THEN $3
           WHEN $1 = 'COSTING_PENDING' THEN NULL
           ELSE current_hod_user_id
         END,
         updated_by_id = $4,
         updated_by_name = $5,
         updated_at = NOW()
     WHERE id = $6 AND tenant_id = $7
     RETURNING *`,
    [advancement.nextJobStatus, advancement.nextStageId, nextHodUserId, actor.id, actor.name, jobCard.id, tenantId]
  );

  if (advancement.nextJobStatus === 'COSTING_PENDING') {
    await dbExec(
      `INSERT INTO job_costing_headers (
         id, tenant_id, job_card_id, status, created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,'PENDING',$4,$5,$4,$5)
       ON CONFLICT (tenant_id, job_card_id) DO NOTHING`,
      [crypto.randomUUID(), tenantId, jobCard.id, actor.id, actor.name]
    );
  }

  if (jobCard.production_job_id) {
    const pjStatus =
      advancement.nextJobStatus === 'STAGE_APPROVAL_PENDING'
        ? 'PENDING_APPROVAL'
        : advancement.nextJobStatus === 'COSTING_PENDING'
          ? 'COMPLETED'
          : 'IN_PROGRESS';
    await dbExec(
      `UPDATE production_jobs
       SET status = $1,
           current_process_idx = CASE WHEN $2::boolean THEN current_process_idx ELSE current_process_idx + 1 END,
           stage_updated_at = NOW(),
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4`,
      [pjStatus, advancement.requiresApproval || advancement.decision === 'REJECTED', jobCard.production_job_id, tenantId]
    ).catch(() => {});
  }

  return {
    stage: stageUpd.rows[0],
    jobCard: updJc.rows[0],
  };
};

export const completeJobStage = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { stageId } = req.params;
    const { labour_basis_qty = null, labour_rate = null, gross_wt = null, net_wt = null, notes = '' } = req.body || {};
    const actor = getAuditActor(req);

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const stRes = await dbExec(
      `SELECT * FROM job_card_stages WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [stageId, tenantId]
    );
    if (stRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job stage not found.' });
    }
    const currentStage = stRes.rows[0];

    const jcRes = await dbExec(
      `SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [currentStage.job_card_id, tenantId]
    );
    if (jcRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job card not found.' });
    }
    const jobCard = jcRes.rows[0];

    if (gross_wt !== null && gross_wt !== '' && Number.isFinite(Number(gross_wt))) {
      await dbExec(`UPDATE job_cards SET gross_wt = $1 WHERE id = $2 AND tenant_id = $3`, [
        Number(gross_wt),
        jobCard.id,
        tenantId,
      ]);
      jobCard.gross_wt = Number(gross_wt);
    }
    if (net_wt !== null && net_wt !== '' && Number.isFinite(Number(net_wt))) {
      await dbExec(`UPDATE job_cards SET net_wt = $1 WHERE id = $2 AND tenant_id = $3`, [
        Number(net_wt),
        jobCard.id,
        tenantId,
      ]);
      jobCard.net_wt = Number(net_wt);
    }

    const [stagesRes, procRes] = await Promise.all([
      dbExec(
        `SELECT * FROM job_card_stages WHERE job_card_id = $1 AND tenant_id = $2 ORDER BY seq_order ASC FOR UPDATE`,
        [jobCard.id, tenantId]
      ),
      dbExec(
        `SELECT * FROM production_processes WHERE id = $1 AND (tenant_id = $2 OR shop_id = $2) LIMIT 1`,
        [currentStage.process_id, tenantId]
      ),
    ]);

    const procMeta = procRes.rows[0] || {};
    const advancement = resolveStageCompleteTransition({
      jobCard,
      stages: stagesRes.rows || [],
      currentStage,
      processMeta,
    });

    const effRate = labour_rate !== null && labour_rate !== '' ? Number(labour_rate) : Number(currentStage.labour_rate || procMeta.default_labour_rate || 0);
    const lMode = normalizeLabourMode(currentStage.labour_mode || procMeta.labour_mode, procMeta.labour_per);
    const effBasisQty =
      labour_basis_qty !== null && labour_basis_qty !== ''
        ? Number(labour_basis_qty)
        : lMode === 'GROSS_WT'
          ? Number(jobCard.gross_wt || 0)
          : lMode === 'NET_WT'
            ? Number(jobCard.net_wt || 0)
            : Number(jobCard.qty_pcs || 1);
    const effLabourAmt = Number((Math.max(0, effBasisQty) * Math.max(0, effRate)).toFixed(2));

    const updated = await applyStageAdvancementTx({
      dbExec,
      tenantId,
      jobCard,
      currentStage,
      advancement,
      actor,
      extraStagePatch: {
        labour_basis_qty: effBasisQty,
        labour_rate: effRate,
        labour_amount: effLabourAmt,
        notes,
      },
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      approval_required: advancement.requiresApproval,
      message: advancement.requiresApproval
        ? `Stage #${currentStage.seq_order} moved to APPROVAL_PENDING (Approval Required gate).`
        : advancement.isFinalStage
          ? `All stages completed. Job #${jobCard.job_no} moved to COSTING_PENDING.`
          : `Stage #${currentStage.seq_order} completed. Next stage is PENDING_ACCEPT.`,
      stage: updated.stage,
      job_card: updated.jobCard,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

export const approveJobStage = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { stageId } = req.params;
    const { decision = 'APPROVED', notes = '' } = req.body || {};
    const actor = getAuditActor(req);
    const validUserId = await resolveValidUserId((sql, params) => client.query(sql, params), req);

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const stRes = await dbExec(
      `SELECT * FROM job_card_stages WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [stageId, tenantId]
    );
    if (stRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job stage not found.' });
    }
    const currentStage = stRes.rows[0];

    const jcRes = await dbExec(
      `SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [currentStage.job_card_id, tenantId]
    );
    const jobCard = jcRes.rows[0];

    const stagesRes = await dbExec(
      `SELECT * FROM job_card_stages WHERE job_card_id = $1 AND tenant_id = $2 ORDER BY seq_order ASC FOR UPDATE`,
      [jobCard.id, tenantId]
    );

    const advancement = resolveStageApprovalTransition({
      jobCard,
      stages: stagesRes.rows || [],
      currentStage,
      decision,
    });

    const updated = await applyStageAdvancementTx({
      dbExec,
      tenantId,
      jobCard,
      currentStage,
      advancement,
      actor,
      extraStagePatch: {
        approved_by: validUserId || actor.id || req.user?.userId || null,
        approved_at: new Date(),
        notes,
      },
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      message:
        advancement.decision === 'REJECTED'
          ? `Stage #${currentStage.seq_order} returned for rework.`
          : advancement.isFinalStage
            ? `Stage approved & final stage completed. Job #${jobCard.job_no} is now COSTING_PENDING.`
            : `Stage #${currentStage.seq_order} approved -> next stage is PENDING_ACCEPT.`,
      stage: updated.stage,
      job_card: updated.jobCard,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

/**
 * Create a Material Transfer (ALWAYS starts in PENDING_ACCEPT — ledger is NOT posted until HOD Accept).
 */
export const createMaterialTransfer = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const actor = getAuditActor(req);
    const validUserId = await resolveValidUserId((sql, params) => client.query(sql, params), req);
    const b = req.body || {};

    const transferType = String(b.transfer_type || '').trim().toUpperCase();
    const itemType = String(b.item_type || '').trim().toUpperCase();
    const qty = Number(b.qty || 0);
    if (!TRANSFER_TYPES.includes(transferType)) {
      return res.status(400).json({ success: false, message: `Invalid transfer_type '${b.transfer_type}'.` });
    }
    if (!TRANSFER_ITEM_TYPES.includes(itemType)) {
      return res.status(400).json({ success: false, message: `Invalid item_type '${b.item_type}'.` });
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ success: false, message: 'Transfer quantity must be greater than zero.' });
    }
    if (!b.item_id || !String(b.item_id).trim()) {
      return res.status(400).json({ success: false, message: 'item_id is required.' });
    }

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    // Resolve and tenant-check optional job_card_id, process_location_id, inventory item & worker
    let jobCard = null;
    if (b.job_card_id) {
      const jcRes = await dbExec(
        `SELECT jc.*, s.process_id AS active_process_id
         FROM job_cards jc
         LEFT JOIN job_card_stages s ON s.id = jc.current_stage_id
         WHERE jc.id = $1 AND jc.tenant_id = $2
         LIMIT 1`,
        [b.job_card_id, tenantId]
      );
      if (jcRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Job Card not found for this tenant.' });
      }
      jobCard = jcRes.rows[0];
    }

    let procLocation = null;
    if (b.process_location_id) {
      const plRes = await dbExec(
        `SELECT pl.*, p.code AS process_code, p.name AS process_name,
                p.allow_metal_issue, p.allow_stone_issue
         FROM process_locations pl
         JOIN production_processes p ON p.id = pl.process_id
         WHERE pl.id = $1 AND pl.tenant_id = $2 AND pl.is_active = TRUE
         LIMIT 1`,
        [b.process_location_id, tenantId]
      );
      if (plRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Active process location not found for this tenant.' });
      }
      procLocation = plRes.rows[0];
    }

    let processMeta = null;
    if (b.process_id) {
      const pRes = await dbExec(
        `SELECT * FROM production_processes WHERE id = $1 AND (tenant_id = $2 OR shop_id = $2) LIMIT 1`,
        [b.process_id, tenantId]
      );
      processMeta = pRes.rows[0] || null;
    } else if (procLocation) {
      processMeta = procLocation;
    } else if (jobCard?.active_process_id) {
      const pRes = await dbExec(
        `SELECT * FROM production_processes WHERE id = $1 AND (tenant_id = $2 OR shop_id = $2) LIMIT 1`,
        [jobCard.active_process_id, tenantId]
      );
      processMeta = pRes.rows[0] || null;
    }

    // Enforce Process Master Checkboxes (Allow Metal & Component Issue / Allow Stone / Diamond Issue)
    validateProcessIssuePermission({ transferType, itemType, processMeta });

    let workerName = String(b.worker_name || '').trim();
    if (b.worker_id) {
      const uRes = await dbExec(`SELECT id, full_name FROM users WHERE id = $1 AND shop_id = $2 LIMIT 1`, [
        b.worker_id,
        tenantId,
      ]);
      if (uRes.rowCount > 0) {
        workerName = uRes.rows[0].full_name || workerName;
      } else {
        const aRes = await dbExec(
          `SELECT id, account_name FROM shop_accounts WHERE id = $1 AND shop_id = $2 LIMIT 1`,
          [b.worker_id, tenantId]
        );
        if (aRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ success: false, message: 'Worker not found in this tenant.' });
        }
        workerName = aRes.rows[0].account_name || workerName;
      }
    }

    const invRes = await dbExec(
      `SELECT id, name, sku, purity, unit, cost_price, vault_location
       FROM inventory_items
       WHERE id = $1 AND shop_id = $2
       LIMIT 1`,
      [String(b.item_id).trim(), tenantId]
    );
    const invRow = invRes.rows[0] || null;

    const cleanPurity = String(b.purity || invRow?.purity || jobCard?.purity_touch || '').trim();
    const cleanUnit = String(b.unit || invRow?.unit || (itemType === 'STONE' ? 'ct' : itemType === 'COMPONENT' ? 'pcs' : 'g')).trim();
    const cleanItemName = String(b.item_name || invRow?.name || invRow?.sku || b.item_id).trim().slice(0, 180);
    const unitValue = Number(b.unit_value ?? invRow?.cost_price ?? 0);

    const resolvedBuckets = resolveTransferBuckets({
      transferType,
      fromRefId: b.from_ref_id || invRow?.vault_location || 'MAIN_VAULT',
      toRefId: b.to_ref_id || (transferType === 'LOCATION_RETURN_MAIN' ? invRow?.vault_location || 'MAIN_VAULT' : ''),
      jobCardId: jobCard?.id || b.job_card_id || null,
      processLocationId: procLocation?.id || b.process_location_id || null,
      workerId: b.worker_id || null,
      toBucketOverride: b.to_bucket || null,
    });

    if (
      resolvedBuckets.from_bucket === 'MAIN_INV' &&
      !checkLocationScope({ user: req.user, location: resolvedBuckets.from_ref_id || 'MAIN_VAULT' })
    ) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Main Inventory vault '${resolvedBuckets.from_ref_id}' is outside your location scope.`,
      });
    }

    const transferId = crypto.randomUUID();
    const ins = await dbExec(
      `INSERT INTO material_transfers (
         id, tenant_id, transfer_type, from_bucket, from_ref_id, to_bucket, to_ref_id,
         job_card_id, process_location_id, worker_id, worker_name,
         item_type, item_id, item_name, purity, qty, unit, unit_value,
         status, requested_by, notes, created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,
         $8,$9,$10,$11,
         $12,$13,$14,$15,$16,$17,$18,
         'PENDING_ACCEPT',$19,$20,$21,$22,$21,$22
       ) RETURNING *`,
      [
        transferId,
        tenantId,
        transferType,
        resolvedBuckets.from_bucket,
        resolvedBuckets.from_ref_id,
        resolvedBuckets.to_bucket,
        resolvedBuckets.to_ref_id,
        jobCard?.id || null,
        procLocation?.id || null,
        b.worker_id || null,
        workerName,
        itemType,
        String(b.item_id).trim(),
        cleanItemName,
        cleanPurity,
        qty,
        cleanUnit,
        Number.isFinite(unitValue) ? unitValue : 0,
        validUserId || actor.id || null,
        String(b.notes || '').trim(),
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      message: `Transfer ${transferType} (${qty} ${cleanUnit}) created in PENDING_ACCEPT. Accept to post double-entry ledger.`,
      transfer: redactCostingAndValuation(ins.rows[0], req.user),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

/**
 * Atomic HOD Acceptance of Material Transfer:
 * Validates source balance, updates inventory_items if MAIN_INV is involved,
 * and posts paired OUT + IN balanced rows into stock_ledger_entries inside 1 transaction.
 */
export const acceptMaterialTransfer = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const actor = getAuditActor(req);
    const validUserId = await resolveValidUserId((sql, params) => client.query(sql, params), req);

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const tRes = await dbExec(
      `SELECT * FROM material_transfers WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [id, tenantId]
    );
    if (tRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Material transfer not found for this tenant.' });
    }
    const transfer = tRes.rows[0];
    if (transfer.status !== 'PENDING_ACCEPT') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Transfer is already '${transfer.status}' and cannot be accepted again.`,
      });
    }

    const qty = Number(transfer.qty || 0);
    let resolvedUnitValue = Number(transfer.unit_value || 0);

    // Concurrency-safe source balance verification & MAIN_INV physical stock sync
    const checkSourceLedgerBalance = async (bucketType, bucketRefId) => {
      await dbExec(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `${tenantId}:${bucketType}:${bucketRefId}:${transfer.item_type}:${transfer.item_id}:${transfer.purity}`,
      ]);
      if (bucketType === 'PROCESS_LOC' && bucketRefId) {
        await dbExec(
          `SELECT id FROM process_locations WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [bucketRefId, tenantId]
        );
      }
      const balRes = await dbExec(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'IN' THEN qty ELSE -qty END), 0)::NUMERIC(14,3) AS bal
         FROM stock_ledger_entries
         WHERE tenant_id = $1
           AND bucket_type = $2
           AND COALESCE(bucket_ref_id, '') = $3
           AND item_type = $4
           AND COALESCE(item_id, '') = $5
           AND UPPER(COALESCE(purity, '')) = UPPER($6)`,
        [
          tenantId,
          bucketType,
          String(bucketRefId || ''),
          transfer.item_type,
          String(transfer.item_id || ''),
          String(transfer.purity || ''),
        ]
      );
      return Number(balRes.rows[0]?.bal || 0);
    };

    if (transfer.from_bucket === 'MAIN_INV') {
      if (!checkLocationScope({ user: req.user, location: transfer.from_ref_id || 'MAIN_VAULT' })) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_LOCATION_SCOPE',
          message: `Vault '${transfer.from_ref_id}' is outside your assigned location scope.`,
        });
      }
      const invRes = await dbExec(
        `SELECT id, name, current_stock, minimum_stock, approval_reserved_qty, cost_price, vault_location
         FROM inventory_items
         WHERE id = $1 AND shop_id = $2
         FOR UPDATE`,
        [transfer.item_id, tenantId]
      );
      if (invRes.rowCount > 0) {
        const inv = invRes.rows[0];
        const available = Math.max(0, Number(inv.current_stock || 0) - Number(inv.approval_reserved_qty || 0));
        if (qty > available + 0.0001) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            success: false,
            message: `Insufficient Main Inventory stock for '${inv.name}': Available ${available.toFixed(3)} ${transfer.unit}, requested ${qty.toFixed(3)}.`,
          });
        }
        if (resolvedUnitValue <= 0 && Number(inv.cost_price || 0) > 0) {
          resolvedUnitValue = Number(inv.cost_price);
        }
        const nextStock = Math.max(0, Number((Number(inv.current_stock || 0) - qty).toFixed(3)));
        const minStock = Number(inv.minimum_stock || 1);
        const nextStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= minStock ? 'LOW_STOCK' : 'IN_STOCK';
        await dbExec(
          `UPDATE inventory_items
           SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [nextStock, nextStatus, inv.id, tenantId, actor.id, actor.name]
        );
        await dbExec(
          `INSERT INTO stock_transactions (
             id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
             party_name, invoice_no, origin_type, origin_ref, notes, performed_by,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,'ADJUSTMENT',$4,$5,$6,$7,$8,'PRODUCTION',$9,$10,$11,$12,$13,$12,$13)`,
          [
            crypto.randomUUID(),
            tenantId,
            inv.id,
            qty,
            resolvedUnitValue,
            Number((qty * resolvedUnitValue).toFixed(2)),
            transfer.worker_name || 'Workshop HOD',
            `TRF-${transfer.id.slice(0, 8)}`,
            transfer.transfer_type,
            `Workshop ${transfer.transfer_type}: Issued ${qty} ${transfer.unit} -> ${transfer.to_bucket}`,
            validUserId,
            actor.id,
            actor.name,
          ]
        );
      } else {
        // Pure ledger fallback when non-inventory item ID was used directly
        const bal = await checkSourceLedgerBalance('MAIN_INV', transfer.from_ref_id);
        if (qty > bal + 0.0001) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            success: false,
            message: `Insufficient MAIN_INV ledger balance for ${transfer.item_id}: Available ${bal.toFixed(3)}, requested ${qty.toFixed(3)}.`,
          });
        }
      }
    } else if (transfer.from_bucket === 'PROCESS_LOC' || transfer.from_bucket === 'WORKER_WIP') {
      const bal = await checkSourceLedgerBalance(transfer.from_bucket, transfer.from_ref_id);
      if (qty > bal + 0.0001) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Insufficient balance in ${transfer.from_bucket} (${transfer.purity || 'Any'}): Available ${bal.toFixed(3)} ${transfer.unit}, requested ${qty.toFixed(3)}.`,
        });
      }
    }

    // Credit Main Inventory physical stock if returning to MAIN_INV (LOCATION_RETURN_MAIN)
    if (transfer.to_bucket === 'MAIN_INV') {
      const invRes = await dbExec(
        `SELECT id, current_stock, minimum_stock, cost_price FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [transfer.item_id, tenantId]
      );
      if (invRes.rowCount > 0) {
        const inv = invRes.rows[0];
        if (resolvedUnitValue <= 0 && Number(inv.cost_price || 0) > 0) {
          resolvedUnitValue = Number(inv.cost_price);
        }
        const nextStock = Number((Number(inv.current_stock || 0) + qty).toFixed(3));
        const minStock = Number(inv.minimum_stock || 1);
        const nextStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= minStock ? 'LOW_STOCK' : 'IN_STOCK';
        await dbExec(
          `UPDATE inventory_items
           SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [nextStock, nextStatus, inv.id, tenantId, actor.id, actor.name]
        );
        await dbExec(
          `INSERT INTO stock_transactions (
             id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
             party_name, invoice_no, origin_type, origin_ref, notes, performed_by,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,'ADJUSTMENT',$4,$5,$6,'Workshop Location', $7,'PRODUCTION',$8,$9,$10,$11,$12,$11,$12)`,
          [
            crypto.randomUUID(),
            tenantId,
            inv.id,
            qty,
            resolvedUnitValue,
            Number((qty * resolvedUnitValue).toFixed(2)),
            `RET-${transfer.id.slice(0, 8)}`,
            transfer.transfer_type,
            `Returned ${qty} ${transfer.unit} from Workshop Process Location to ${transfer.to_ref_id}`,
            validUserId,
            actor.id,
            actor.name,
          ]
        );
      }
    }

    // Build & insert balanced double-entry rows into stock_ledger_entries
    const { outRow, inRow } = buildDoubleEntryLedgerRows({
      transfer,
      unitValue: resolvedUnitValue,
    });

    const ledgerEntries = [];
    for (const row of [outRow, inRow]) {
      const lRes = await dbExec(
        `INSERT INTO stock_ledger_entries (
           id, tenant_id, transfer_id, bucket_type, bucket_ref_id, job_card_id,
           item_type, item_id, purity, direction, qty, unit, value_amount
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING *`,
        [
          crypto.randomUUID(),
          row.tenant_id,
          row.transfer_id,
          row.bucket_type,
          row.bucket_ref_id,
          row.job_card_id,
          row.item_type,
          row.item_id,
          row.purity,
          row.direction,
          row.qty,
          row.unit,
          row.value_amount,
        ]
      );
      ledgerEntries.push(lRes.rows[0]);
    }

    const updTransfer = await dbExec(
      `UPDATE material_transfers
       SET status = 'ACCEPTED',
           unit_value = $1,
           accepted_by = $2,
           accepted_at = NOW(),
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6
       RETURNING *`,
      [resolvedUnitValue, validUserId || actor.id || null, actor.id, actor.name, transfer.id, tenantId]
    );

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Transfer accepted: posted balanced OUT (${outRow.bucket_type}) & IN (${inRow.bucket_type}) entries.`,
      transfer: redactCostingAndValuation(updTransfer.rows[0], req.user),
      ledger_entries: ledgerEntries.map((e) => redactCostingAndValuation(e, req.user)),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};

export const rejectMaterialTransfer = async (req, res, next) => {
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const { notes = '' } = req.body || {};
    const actor = getAuditActor(req);

    const upd = await query(
      `UPDATE material_transfers
       SET status = 'REJECTED',
           accepted_by = $1,
           accepted_at = NOW(),
           notes = CASE WHEN $2 <> '' THEN CONCAT(COALESCE(notes, ''), CASE WHEN COALESCE(notes, '') <> '' THEN ' | ' ELSE '' END, 'Rejected: ', $2) ELSE notes END,
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6 AND status = 'PENDING_ACCEPT'
       RETURNING *`,
      [actor.id, String(notes || '').trim(), actor.id, actor.name, id, tenantId]
    );

    if (upd.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'Transfer not found or is no longer in PENDING_ACCEPT status.',
      });
    }

    res.json({
      success: true,
      message: 'Transfer rejected cleanly (no ledger entries posted).',
      transfer: upd.rows[0],
    });
  } catch (err) {
    next(err);
  }
};

export const getLocationBalances = async (req, res, next) => {
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { bucket_type, bucket_ref_id, item_type, item_id, purity } = req.query || {};

    const balances = await queryPurityLocationBalances(query, tenantId, {
      bucketType: bucket_type || null,
      bucketRefId: bucket_ref_id || null,
      itemType: item_type || null,
      itemId: item_id || null,
      purity: purity || null,
      onlyPositive: false,
    });

    res.json({
      success: true,
      balances: balances.map((b) => redactCostingAndValuation(b, req.user)),
    });
  } catch (err) {
    next(err);
  }
};

export const getJobCardCostingDetail = async (req, res, next) => {
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { jobCardId } = req.params;

    const jcRes = await query(`SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2 LIMIT 1`, [
      jobCardId,
      tenantId,
    ]);
    if (jcRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Job card not found for this tenant.' });
    }
    const jobCard = jcRes.rows[0];

    const [stagesRes, procsRes, ledgerRes, hdrRes] = await Promise.all([
      query(
        `SELECT s.*, p.code AS process_code, p.name AS process_name, p.labour_mode AS proc_labour_mode, p.default_labour_rate AS proc_default_rate
         FROM job_card_stages s
         JOIN production_processes p ON p.id = s.process_id
         WHERE s.job_card_id = $1 AND s.tenant_id = $2
         ORDER BY s.seq_order ASC`,
        [jobCard.id, tenantId]
      ),
      query(`SELECT * FROM production_processes WHERE tenant_id = $1 OR shop_id = $1`, [tenantId]),
      query(
        `SELECT * FROM stock_ledger_entries WHERE tenant_id = $1 AND job_card_id = $2 ORDER BY created_at ASC`,
        [tenantId, jobCard.id]
      ),
      query(`SELECT * FROM job_costing_headers WHERE tenant_id = $1 AND job_card_id = $2 LIMIT 1`, [
        tenantId,
        jobCard.id,
      ]),
    ]);

    const processesById = new Map((procsRes.rows || []).map((p) => [p.id, p]));
    const computed = computeWorkshopJobCosting({
      jobCard,
      stages: stagesRes.rows || [],
      processesById,
      ledgerRows: ledgerRes.rows || [],
    });

    res.json({
      success: true,
      job_card: jobCard,
      costing_header: hdrRes.rows[0] || null,
      computed,
      ledger_rows: ledgerRes.rows || [],
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Computes & locks job costing header, computes per-stage labour by labour_mode,
 * closes job_cards to COMPLETED, posts FINISHED_FG IN into stock_ledger_entries,
 * and adds ready jewellery into inventory_items + stock_transactions.
 */
export const postJobCardCosting = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureWorkshopSchema();
    const tenantId = getTenantId(req);
    const { jobCardId } = req.params;
    const actor = getAuditActor(req);
    const validUserId = await resolveValidUserId((sql, params) => client.query(sql, params), req);
    const body = req.body || {};
    const targetVault = String(body.vault_location || 'MAIN_VAULT').toUpperCase().trim() || 'MAIN_VAULT';

    if (!checkLocationScope({ user: req.user, location: targetVault })) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_LOCATION_SCOPE',
        message: `Destination vault '${targetVault}' is outside your location scope.`,
      });
    }

    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const jcRes = await dbExec(
      `SELECT * FROM job_cards WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [jobCardId, tenantId]
    );
    if (jcRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Job card not found for this tenant.' });
    }
    const jobCard = jcRes.rows[0];

    const hdrCheck = await dbExec(
      `SELECT * FROM job_costing_headers WHERE tenant_id = $1 AND job_card_id = $2 FOR UPDATE`,
      [tenantId, jobCard.id]
    );
    if (hdrCheck.rows[0]?.status === 'POSTED' || jobCard.status === 'COMPLETED') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Job #${jobCard.job_no} costing is already POSTED and locked.`,
      });
    }
    if (jobCard.status !== 'COSTING_PENDING') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Job #${jobCard.job_no} has status '${jobCard.status}' and must reach COSTING_PENDING before posting.`,
      });
    }

    const [stagesRes, procsRes, ledgerRes, bomRes] = await Promise.all([
      dbExec(
        `SELECT * FROM job_card_stages WHERE job_card_id = $1 AND tenant_id = $2 ORDER BY seq_order ASC FOR UPDATE`,
        [jobCard.id, tenantId]
      ),
      dbExec(`SELECT * FROM production_processes WHERE tenant_id = $1 OR shop_id = $1`, [tenantId]),
      dbExec(
        `SELECT * FROM stock_ledger_entries WHERE tenant_id = $1 AND job_card_id = $2`,
        [tenantId, jobCard.id]
      ),
      dbExec(
        `SELECT * FROM production_sku_boms
         WHERE shop_id = $1 AND (id = $2 OR UPPER(TRIM(sku)) = UPPER(TRIM($3)))
         ORDER BY CASE WHEN id = $2 THEN 0 ELSE 1 END
         LIMIT 1`,
        [tenantId, jobCard.sku_id || null, String(jobCard.sku || '')]
      ),
    ]);

    const processesById = new Map((procsRes.rows || []).map((p) => [p.id, p]));
    const calc = computeWorkshopJobCosting({
      jobCard,
      stages: stagesRes.rows || [],
      processesById,
      ledgerRows: ledgerRes.rows || [],
      overrides: body,
    });

    // Update each job_card_stages row with locked labour computation
    for (const stRow of calc.stage_labour_breakdown) {
      await dbExec(
        `UPDATE job_card_stages
         SET labour_mode = $1,
             labour_rate = $2,
             labour_basis_qty = $3,
             labour_amount = $4,
             updated_by_id = $5,
             updated_by_name = $6,
             updated_at = NOW()
         WHERE id = $7 AND tenant_id = $8`,
        [
          stRow.labour_mode,
          stRow.labour_rate,
          stRow.labour_basis_qty,
          stRow.labour_amount,
          actor.id,
          actor.name,
          stRow.stage_id,
          tenantId,
        ]
      );
    }

    const sellingPrice =
      body.selling_price !== undefined && body.selling_price !== '' && Number(body.selling_price) >= 0
        ? Number(body.selling_price)
        : Number(bomRes.rows[0]?.catalogue_price || bomRes.rows[0]?.selling_price || calc.total_cost);
    const postedBy = validUserId || actor.id || null;

    const costingHdrRes = await dbExec(
      `INSERT INTO job_costing_headers (
         id, tenant_id, job_card_id, metal_cost, stone_cost, component_cost, labour_cost, total_cost,
         selling_price, vault_location, status, stage_labour_breakdown, notes, posted_at, posted_by,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,
         $9,$10,'POSTED',$11::jsonb,$12,NOW(),$13,
         $14,$15,$14,$15
       )
       ON CONFLICT (tenant_id, job_card_id) DO UPDATE SET
         metal_cost = EXCLUDED.metal_cost,
         stone_cost = EXCLUDED.stone_cost,
         component_cost = EXCLUDED.component_cost,
         labour_cost = EXCLUDED.labour_cost,
         total_cost = EXCLUDED.total_cost,
         selling_price = EXCLUDED.selling_price,
         vault_location = EXCLUDED.vault_location,
         status = 'POSTED',
         stage_labour_breakdown = EXCLUDED.stage_labour_breakdown,
         notes = EXCLUDED.notes,
         posted_at = NOW(),
         posted_by = EXCLUDED.posted_by,
         updated_by_id = EXCLUDED.updated_by_id,
         updated_by_name = EXCLUDED.updated_by_name,
         updated_at = NOW()
       RETURNING *`,
      [
        crypto.randomUUID(),
        tenantId,
        jobCard.id,
        calc.metal_cost,
        calc.stone_cost,
        calc.component_cost,
        calc.labour_cost,
        calc.total_cost,
        sellingPrice,
        targetVault,
        JSON.stringify(calc.stage_labour_breakdown),
        String(body.notes || '').trim(),
        postedBy,
        actor.id,
        actor.name,
      ]
    );

    // Post finished goods inventory item into inventory_items + stock_transactions
    const bom = bomRes.rows[0] || null;
    const cleanSku = String(jobCard.sku || bom?.sku || `FG-${jobCard.job_no}`).toUpperCase().trim();
    const unitCost = Number((calc.total_cost / Math.max(1, calc.qty_pcs)).toFixed(2));
    const hsnCode = resolveHsnCode('Jewellery', bom?.item_name || cleanSku);
    const bomImgs = Array.isArray(bom?.images) ? bom.images : [];
    const snapshotJson = JSON.stringify({
      metal_cost: calc.metal_cost,
      stone_cost: calc.stone_cost,
      component_cost: calc.component_cost,
      labour_cost: calc.labour_cost,
      total_cost: calc.total_cost,
      stage_labour_breakdown: calc.stage_labour_breakdown,
      updated_at: new Date().toISOString(),
    });

    await dbExec(`ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check`);
    const existingInvRes = await dbExec(
      `SELECT * FROM inventory_items WHERE shop_id = $1 AND UPPER(TRIM(sku)) = UPPER(TRIM($2)) LIMIT 1 FOR UPDATE`,
      [tenantId, cleanSku]
    );

    let inventoryItemId;
    if (existingInvRes.rowCount > 0) {
      const inv = existingInvRes.rows[0];
      inventoryItemId = inv.id;
      const nextStock = Number(inv.current_stock || 0) + calc.qty_pcs;
      const nextStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= Number(inv.minimum_stock || 1) ? 'LOW_STOCK' : 'IN_STOCK';
      await dbExec(
        `UPDATE inventory_items
         SET category = 'Jewellery',
             cost_price = $1,
             selling_price = CASE WHEN $2 > 0 THEN $2 ELSE selling_price END,
             current_stock = $3,
             status = $4,
             gross_weight = CASE WHEN $5 > 0 THEN $5 ELSE gross_weight END,
             net_weight = CASE WHEN $6 > 0 THEN $6 ELSE net_weight END,
             making_charges = $7,
             vault_location = $8,
             sku_bom_id = COALESCE(sku_bom_id, $9),
             cost_breakdown_snapshot = $10::jsonb,
             origin_type = 'PRODUCTION',
             origin_ref = $11,
             origin_job_no = $12,
             updated_by_id = $15,
             updated_by_name = $16,
             updated_at = NOW()
         WHERE id = $13 AND shop_id = $14`,
        [
          unitCost,
          sellingPrice,
          nextStock,
          nextStatus,
          calc.gross_wt,
          calc.net_wt,
          calc.labour_cost,
          targetVault,
          bom?.id || jobCard.sku_id || null,
          snapshotJson,
          `JOB-${jobCard.job_no}`,
          String(jobCard.job_no),
          inventoryItemId,
          tenantId,
          actor.id,
          actor.name,
        ]
      );
    } else {
      inventoryItemId = `item-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      await dbExec(
        `INSERT INTO inventory_items (
           id, shop_id, sku, name, category, description, image_url, images,
           cost_price, selling_price, current_stock, minimum_stock, unit, status,
           metal_type, purity, gross_weight, net_weight, making_charges,
           vault_location, sku_bom_id, cost_breakdown_snapshot,
           origin_type, origin_ref, origin_job_no, hsn_code, created_by_id, created_by_name
         ) VALUES (
           $1,$2,$3,$4,'Jewellery',$5,$6,$7::jsonb,
           $8,$9,$10,1,'pcs','IN_STOCK',
           $11,$12,$13,$14,$15,
           $16,$17,$18::jsonb,
           'PRODUCTION',$19,$20,$21,$22,$23
         )`,
        [
          inventoryItemId,
          tenantId,
          cleanSku,
          bom?.item_name || cleanSku,
          `Workshop Finished Good from Job #${jobCard.job_no}`,
          bomImgs[0] || null,
          JSON.stringify(bomImgs),
          unitCost,
          sellingPrice > 0 ? sellingPrice : unitCost,
          calc.qty_pcs,
          jobCard.metal_type || bom?.metal || 'Gold',
          jobCard.purity_touch || bom?.fineness || '22K (916)',
          calc.gross_wt,
          calc.net_wt,
          calc.labour_cost,
          targetVault,
          bom?.id || jobCard.sku_id || null,
          snapshotJson,
          `JOB-${jobCard.job_no}`,
          String(jobCard.job_no),
          hsnCode,
          actor.id,
          actor.name,
        ]
      );
    }

    await dbExec(
      `INSERT INTO stock_transactions (
         id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
         party_name, invoice_no, payment_method, gst_percent, hsn_code,
         origin_type, origin_ref, origin_job_no, notes, performed_by, created_by_id, created_by_name
       ) VALUES ($1,$2,$3,'PRODUCTION_IN',$4,$5,$6,$7,$8,'INTERNAL',0,$9,'PRODUCTION',$8,$10,$11,$12,$13,$14)`,
      [
        `txn-wsc-${jobCard.id}`,
        tenantId,
        inventoryItemId,
        calc.qty_pcs,
        unitCost,
        calc.total_cost,
        `Workshop Job #${jobCard.job_no}`,
        `JOB-${jobCard.job_no}`,
        hsnCode,
        String(jobCard.job_no),
        `Workshop Costing Posted to Finished Inventory (${targetVault})`,
        validUserId,
        actor.id,
        actor.name,
      ]
    );

    // Relieve positive JOB_CARD WIP inputs cleanly (OUT) so JOB_CARD raw WIP closes to 0 on completion
    const wipCloseRes = await dbExec(
      `SELECT item_type, item_id, purity, unit, balance_qty, balance_value
       FROM v_purity_location_balances
       WHERE tenant_id = $1 AND bucket_type = 'JOB_CARD' AND bucket_ref_id = $2 AND balance_qty > 0`,
      [tenantId, jobCard.id]
    );
    for (const bal of wipCloseRes.rows || []) {
      await dbExec(
        `INSERT INTO stock_ledger_entries (
           id, tenant_id, transfer_id, bucket_type, bucket_ref_id, job_card_id,
           item_type, item_id, purity, direction, qty, unit, value_amount
         ) VALUES ($1,$2,NULL,'JOB_CARD',$3,$3,$4,$5,$6,'OUT',$7,$8,$9)`,
        [
          crypto.randomUUID(),
          tenantId,
          jobCard.id,
          bal.item_type,
          bal.item_id || '',
          bal.purity || '',
          Number(bal.balance_qty),
          bal.unit || 'g',
          Math.max(0, Number(bal.balance_value || 0)),
        ]
      );
    }

    // Post FINISHED_FG IN row into stock_ledger_entries
    const fgEntryRes = await dbExec(
      `INSERT INTO stock_ledger_entries (
         id, tenant_id, transfer_id, bucket_type, bucket_ref_id, job_card_id,
         item_type, item_id, purity, direction, qty, unit, value_amount
       ) VALUES ($1,$2,NULL,'FINISHED_FG',$3,$4,'JEWELLERY',$5,$6,'IN',$7,'pcs',$8)
       RETURNING *`,
      [
        crypto.randomUUID(),
        tenantId,
        targetVault,
        jobCard.id,
        inventoryItemId,
        jobCard.purity_touch || bom?.fineness || '22K',
        calc.qty_pcs,
        calc.total_cost,
      ]
    );

    const completedJcRes = await dbExec(
      `UPDATE job_cards
       SET status = 'COMPLETED',
           qc_status = 'PASSED',
           gross_wt = CASE WHEN $1 > 0 THEN $1 ELSE gross_wt END,
           net_wt = CASE WHEN $2 > 0 THEN $2 ELSE net_wt END,
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6
       RETURNING *`,
      [calc.gross_wt, calc.net_wt, actor.id, actor.name, jobCard.id, tenantId]
    );

    if (jobCard.production_job_id) {
      await dbExec(
        `UPDATE production_jobs
         SET status = 'COMPLETED',
             qc_status = 'PASSED',
             costing_status = 'POSTED',
             completed_at = COALESCE(completed_at, NOW()),
             updated_by_id = $1,
             updated_by_name = $2,
             updated_at = NOW()
         WHERE id = $3 AND shop_id = $4`,
        [actor.id, actor.name, jobCard.production_job_id, tenantId]
      ).catch(() => {});
    }

    await ensureAuditColumnsForTables(['job_costing_headers'], (s, p) => dbExec(s, p)).catch(() => {});

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Posted Costing & FINISHED_FG IN (${calc.qty_pcs} pcs) for Job #${jobCard.job_no}.`,
      costing_header: costingHdrRes.rows[0],
      finished_ledger_entry: fgEntryRes.rows[0],
      inventory_item_id: inventoryItemId,
      job_card: completedJcRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
};
