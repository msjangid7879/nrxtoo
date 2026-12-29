import { query } from '../../database/db.js';
import { ensureProductionTables } from './productionController.js';
import { ensureExtendedOrderTables } from '../orders/ordersController.js';
import { ensureCostingTables } from './costingController.js';
import { ensureJobDefinitionTables } from './jobDefinitionController.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { checkLocationScope, redactCostingAndValuation } from '../../config/modulePermissionsConfig.js';
import { formatDateIso } from '../../utils/productionScheduleUtils.js';
import { computePmsAggregates, enrichPmsJobRow } from '../../utils/pmsDashboardUtils.js';

export const getProductionDashboardAnalytics = async (req, res) => {
  try {
    await ensureProductionTables();
    await ensureExtendedOrderTables();
    await ensureCostingTables();
    await ensureJobDefinitionTables();

    const shopId = req.shopId;
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [
      procsRes,
      bomsRes,
      ordsRes,
      ordItemsRes,
      jobsRes,
      jobStagesRes,
      vouchersRes,
      materialsRes,
      lossRes,
      costingsRes,
    ] = await Promise.all([
      query(
        `SELECT code, name, sequence_order, is_active
         FROM production_processes
         WHERE shop_id = $1
         ORDER BY sequence_order ASC, code ASC`,
        [shopId]
      ),
      query(
        `SELECT id, sku, item_name, design_no, collection, category, metal, fineness,
                gross_wt, net_wt, images, stone_bom, component_bom
         FROM production_sku_boms
         WHERE shop_id = $1`,
        [shopId]
      ),
      query(
        `SELECT id, order_no, order_date, order_type, del_date, location_vault, status
         FROM production_orders
         WHERE shop_id = $1`,
        [shopId]
      ),
      query(
        `SELECT id, order_id, sku, design_no, fineness, gross_wt, net_wt, pcs, del_date, stone_bom, component_bom
         FROM production_order_items
         WHERE shop_id = $1`,
        [shopId]
      ),
      query(
        `SELECT * FROM production_jobs
         WHERE shop_id = $1
         ORDER BY created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT job_id, stage_order, process_code, stage_due_date, p_date, process_remark, stage_status
         FROM production_job_stages
         WHERE shop_id = $1
         ORDER BY stage_order ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, flow_run_id, job_card_id, voucher_type, stage_name, worker_name, created_at
         FROM job_card_vouchers
         WHERE shop_id = $1
         ORDER BY created_at DESC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT voucher_id, flow_run_id, job_card_id, material_type, action, pcs, gross_wt, net_wt,
                stone_wt_ct, scrap_wt, dust_wt, created_at
         FROM job_card_materials
         WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT job_id, melting_loss_wt, ghat_wastage_wt, breakage_wt
         FROM production_loss_refinery_batches
         WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, job_id, job_no, inventory_posted, status, posted_at, updated_at
         FROM ready_jewellery_costings
         WHERE shop_id = $1`,
        [shopId]
      ).catch(() => ({ rows: [] })),
    ]);

    const bomBySku = new Map();
    for (const b of bomsRes.rows || []) {
      bomBySku.set(String(b.sku || '').toUpperCase().trim(), b);
    }
    const ordMap = new Map((ordsRes.rows || []).map((o) => [o.id, o]));
    const oiMap = new Map((ordItemsRes.rows || []).map((oi) => [oi.id, oi]));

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

    const vouchersByJob = new Map();
    for (const v of vouchersRes.rows || []) {
      const keys = [v.flow_run_id, v.job_card_id].filter(Boolean);
      for (const k of keys) {
        if (!vouchersByJob.has(k)) vouchersByJob.set(k, []);
        vouchersByJob.get(k).push(v);
      }
    }

    const matsByJob = new Map();
    for (const m of materialsRes.rows || []) {
      const keys = [m.flow_run_id, m.job_card_id].filter(Boolean);
      for (const k of keys) {
        if (!matsByJob.has(k)) matsByJob.set(k, []);
        matsByJob.get(k).push(m);
      }
    }

    const lossByJob = new Map();
    for (const l of lossRes.rows || []) {
      if (!l.job_id) continue;
      if (!lossByJob.has(l.job_id)) lossByJob.set(l.job_id, []);
      lossByJob.get(l.job_id).push(l);
    }

    const costingByJob = new Map();
    for (const c of costingsRes.rows || []) {
      if (c.job_id) costingByJob.set(c.job_id, c);
      if (c.job_no) costingByJob.set(`NO:${String(c.job_no).replace(/^JOB-/i, '').trim()}`, c);
    }

    const scopedJobs = (jobsRes.rows || []).filter((j) =>
      checkLocationScope({ user: req.user, location: j.location_vault || 'MAIN_VAULT' })
    );

    const pmsJobs = scopedJobs.map((j) => {
      const bom = bomBySku.get(String(j.sku || '').toUpperCase().trim()) || null;
      const oi = oiMap.get(j.order_item_id) || null;
      const ord = ordMap.get(j.order_id) || null;
      const costing = costingByJob.get(j.id) || costingByJob.get(`NO:${String(j.job_no || '').replace(/^JOB-/i, '').trim()}`) || null;

      const rawEnriched = enrichPmsJobRow({
        job: j,
        bom,
        orderItem: oi,
        orderRow: ord,
        stageRows: stagesByJobId.get(j.id) || [],
        vouchers: vouchersByJob.get(j.id) || [],
        materials: matsByJob.get(j.id) || [],
        lossBatches: lossByJob.get(j.id) || [],
        costingRow: costing,
      });

      const masked = maskClientNameForRole(redactCostingAndValuation(rawEnriched, req.user), canSeeNames);
      const clientDisplay =
        canSeeNames && masked.client_name && masked.client_code && masked.client_name !== masked.client_code
          ? `${masked.client_code} (${masked.client_name})`
          : masked.client_code || (masked.order_type === 'Stock' ? 'Stock' : canSeeNames ? masked.client_name || 'Stock' : 'Client');

      return {
        ...masked,
        client_display: clientDisplay,
      };
    });

    const configuredProcesses = (procsRes.rows || []).filter((p) => p.is_active !== false);
    const summary = computePmsAggregates(pmsJobs, configuredProcesses, pmsJobs);

    res.json({
      success: true,
      generated_at: new Date().toISOString(),
      can_view_names: canSeeNames,
      processes: configuredProcesses,
      jobs: pmsJobs,
      summary,
    });
  } catch (err) {
    console.error('[getProductionDashboardAnalytics Error]:', err);
    res.status(500).json({
      success: false,
      message: `Failed to load Production Dashboard analytics: ${err.message}`,
      error: err.message,
    });
  }
};
