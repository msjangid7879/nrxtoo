import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { getAuditActor } from '../../utils/auditTrail.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import {
  NPD_APPROVAL_STAGES,
  NPD_APPROVER_ROLE_OPTIONS,
  NPD_CAD_FLOW_MODES,
  NPD_MEDIA_KINDS,
  NPD_SOURCE_TYPES,
  getNpdFieldPolicy,
  hasExplicitNpdCostingRbac,
  normalizeNpdRole,
  redactNpdCostingFields,
} from '../../utils/npdFieldPolicy.js';
import {
  canUserDecideMatrixStep,
  evaluateNpdApprovalTransition,
  resolveSubmitCadState,
  resolveSubmitDesignState,
  sortActiveStageRules,
} from './npdApprovalEngine.js';
import { allocateNextNpdRequestCode, ensureNpdSchema } from './npdSchema.js';
import { ensureFilesTables, getShopDriverConfig } from '../files/filesController.js';
import { saveFileToStorage } from '../files/storageDriver.js';

const getTenantId = (req) => req.shopId || req.user?.shopId;

const buildRuleLookup = (rules = []) => {
  const byStageStep = new Map();
  for (const r of rules) {
    const key = `${String(r.stage || '').toUpperCase()}:${Number(r.step_order)}`;
    byStageStep.set(key, r);
  }
  return byStageStep;
};

const computePolicyForRequest = (user, reqRow, rules = []) => {
  const stage = String(reqRow?.current_stage || 'DESIGN').toUpperCase();
  const status = String(reqRow?.status || 'DRAFT').toUpperCase();
  const stepOrder = reqRow?.current_step_order;
  const activeStageRules = sortActiveStageRules(rules, stage);
  const currentRule =
    stepOrder !== null && stepOrder !== undefined
      ? activeStageRules.find((r) => Number(r.step_order) === Number(stepOrder)) || null
      : null;

  const isPendingReview = status === 'PENDING_DESIGN' || status === 'PENDING_CAD';
  const isDirectlyAssigned =
    isPendingReview && currentRule ? canUserDecideMatrixStep(user, currentRule, { allowAdminOverride: false }) : false;
  const canDecideWithAdminOverride =
    isPendingReview && currentRule ? canUserDecideMatrixStep(user, currentRule, { allowAdminOverride: true }) : false;

  const canViewCosting = hasExplicitNpdCostingRbac(user);
  const canEditCosting =
    canViewCosting &&
    (user?.role === 'ADMIN' ||
      user?.role === 'PLATFORM_SUPER_ADMIN' ||
      Boolean(
        user?.tab_permissions?.production?.tabs?.costing?.update ||
          user?.tab_permissions?.production?.tabs?.costing?.create
      ));
  const policy = getNpdFieldPolicy(user, stage, status, {
    isAssignedApprover: canDecideWithAdminOverride,
    canViewCosting,
    canEditCosting,
    cadFlowMode: reqRow?.cad_flow_mode,
    currentStepRequired: currentRule ? currentRule.required !== false : true,
  });

  return {
    policy,
    currentRule,
    isDirectlyAssigned,
    canDecideWithAdminOverride,
  };
};

const validateLinkedReferencesForTenant = async (dbExec, tenantId, { linked_sku_id, linked_order_id }) => {
  if (linked_sku_id) {
    const cleanSkuId = String(linked_sku_id).trim();
    const skuRes = await dbExec(
      `SELECT id FROM production_sku_boms WHERE id = $1 AND shop_id = $2
       UNION ALL
       SELECT id FROM inventory_items WHERE id = $1 AND shop_id = $2
       LIMIT 1`,
      [cleanSkuId, tenantId]
    );
    if (skuRes.rowCount === 0) {
      const err = new Error('Linked SKU does not exist for this tenant.');
      err.statusCode = 400;
      throw err;
    }
  }
  if (linked_order_id) {
    const cleanOrderId = String(linked_order_id).trim();
    const ordRes = await dbExec(
      `SELECT id FROM production_orders WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [cleanOrderId, tenantId]
    );
    if (ordRes.rowCount === 0) {
      const err = new Error('Linked Order does not exist for this tenant.');
      err.statusCode = 400;
      throw err;
    }
  }
};

const fetchTenantRules = async (dbExec, tenantId) => {
  const res = await dbExec(
    `SELECT * FROM npd_approval_matrix_rules
     WHERE tenant_id = $1
     ORDER BY CASE stage WHEN 'DESIGN' THEN 1 WHEN 'CAD' THEN 2 ELSE 3 END, step_order ASC`,
    [tenantId]
  );
  return res.rows || [];
};

export const getApprovalMatrix = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const [rules, usersRes] = await Promise.all([
      fetchTenantRules(query, tenantId),
      query(
        `SELECT id, user_id, full_name, role, department, user_group, designation, is_active
         FROM users
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY CASE role WHEN 'ADMIN' THEN 1 WHEN 'SENIOR_HR' THEN 2 ELSE 3 END, full_name ASC`,
        [tenantId]
      ),
    ]);

    const designRules = rules.filter((r) => r.stage === 'DESIGN');
    const cadRules = rules.filter((r) => r.stage === 'CAD');

    res.json({
      success: true,
      rules,
      design_rules: designRules,
      cad_rules: cadRules,
      approver_role_options: NPD_APPROVER_ROLE_OPTIONS,
      users: usersRes.rows || [],
    });
  } catch (err) {
    next(err);
  }
};

export const saveApprovalMatrix = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const actor = getAuditActor(req);

    const rawDesign = Array.isArray(req.body?.design_rules) ? req.body.design_rules : null;
    const rawCad = Array.isArray(req.body?.cad_rules) ? req.body.cad_rules : null;
    const rawUnified = Array.isArray(req.body?.rules) ? req.body.rules : null;

    let combined = [];
    if (rawDesign !== null || rawCad !== null) {
      combined = [
        ...(rawDesign || []).map((r) => ({ ...r, stage: 'DESIGN' })),
        ...(rawCad || []).map((r) => ({ ...r, stage: 'CAD' })),
      ];
    } else if (rawUnified !== null) {
      combined = rawUnified;
    } else {
      return res.status(400).json({
        success: false,
        message: 'Provide design_rules / cad_rules or rules array.',
      });
    }

    const byStage = { DESIGN: [], CAD: [] };
    for (const item of combined) {
      const stage = String(item?.stage || '').trim().toUpperCase();
      if (!NPD_APPROVAL_STAGES.includes(stage)) {
        return res.status(400).json({
          success: false,
          message: `Invalid approval stage '${item?.stage}'. Must be DESIGN or CAD.`,
        });
      }
      const approverTarget = String(item?.approver_role_or_user || '').trim();
      if (!approverTarget) {
        return res.status(400).json({
          success: false,
          message: `Each rule in ${stage} stage must specify an approver_role_or_user.`,
        });
      }
      byStage[stage].push({
        id: item.id && String(item.id).trim() ? String(item.id).trim().slice(0, 36) : crypto.randomUUID(),
        stage,
        raw_step_order: Number(item.step_order || byStage[stage].length + 1),
        step_name: String(item.step_name || '').trim().slice(0, 150),
        step_type: String(item.step_type || 'APPROVAL').trim().toUpperCase().slice(0, 40) || 'APPROVAL',
        approver_role_or_user: approverTarget.slice(0, 120),
        required: item.required !== undefined ? Boolean(item.required) : true,
        is_active: item.is_active !== undefined ? Boolean(item.is_active) : true,
      });
    }

    // Normalize step_order cleanly 1..N per stage preserving requested order
    const normalizedRules = [];
    for (const stage of NPD_APPROVAL_STAGES) {
      const sorted = byStage[stage].sort((a, b) => a.raw_step_order - b.raw_step_order);
      sorted.forEach((rule, idx) => {
        normalizedRules.push({
          ...rule,
          step_order: idx + 1,
          step_name:
            rule.step_name ||
            (rule.step_type === 'FEASIBILITY_CHECK'
              ? 'Production Manager Feasibility Check'
              : `${stage === 'DESIGN' ? 'Design' : 'CAD'} Approval Step ${idx + 1}`),
        });
      });
    }

    const client = await getClient();
    let savedRows = [];
    try {
      await client.query('BEGIN');
      await client.query(`DELETE FROM npd_approval_matrix_rules WHERE tenant_id = $1`, [tenantId]);

      for (const r of normalizedRules) {
        const ins = await client.query(
          `INSERT INTO npd_approval_matrix_rules (
             id, tenant_id, stage, step_order, step_name, step_type,
             approver_role_or_user, required, is_active,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$10,$11)
           RETURNING *`,
          [
            r.id,
            tenantId,
            r.stage,
            r.step_order,
            r.step_name,
            r.step_type,
            r.approver_role_or_user,
            r.required,
            r.is_active,
            actor.id,
            actor.name,
          ]
        );
        savedRows.push(ins.rows[0]);
      }

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    res.json({
      success: true,
      message: `Saved ${savedRows.length} approval matrix rule(s) for tenant.`,
      rules: savedRows,
      design_rules: savedRows.filter((r) => r.stage === 'DESIGN'),
      cad_rules: savedRows.filter((r) => r.stage === 'CAD'),
    });
  } catch (err) {
    next(err);
  }
};

export const getNpdBootstrap = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const canSeeNames = isClientPiiAuthorized(req.user);

    const [rules, skuRes, ordRes, usersRes] = await Promise.all([
      fetchTenantRules(query, tenantId),
      query(
        `SELECT id, sku, item_name, category, metal, fineness, 'SKU_BOM' AS source_table
         FROM production_sku_boms
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY sku ASC
         LIMIT 300`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, order_no, order_type, client_code, client_name, status, del_date
         FROM production_orders
         WHERE shop_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, user_id, full_name, role, department, user_group, designation
         FROM users
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY full_name ASC`,
        [tenantId]
      ),
    ]);

    const orders = (ordRes.rows || []).map((o) => maskClientNameForRole(o, canSeeNames));
    const canViewCosting = hasExplicitNpdCostingRbac(req.user);
    const basePolicy = getNpdFieldPolicy(req.user, 'DESIGN', 'DRAFT', {
      canViewCosting,
      canEditCosting: canViewCosting && req.user?.role === 'ADMIN',
    });

    res.json({
      success: true,
      effective_npd_role: normalizeNpdRole(req.user),
      base_policy: basePolicy,
      rules,
      design_rules: rules.filter((r) => r.stage === 'DESIGN'),
      cad_rules: rules.filter((r) => r.stage === 'CAD'),
      skus: skuRes.rows || [],
      orders,
      users: usersRes.rows || [],
    });
  } catch (err) {
    next(err);
  }
};

export const listNpdRequests = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const {
      status = 'ALL',
      stage = 'ALL',
      source_type = 'ALL',
      cad_flow_mode = 'ALL',
      search = '',
      assigned_to_me = '',
    } = req.query || {};

    const where = ['r.tenant_id = $1'];
    const params = [tenantId];

    if (status && status !== 'ALL') {
      params.push(String(status).trim().toUpperCase());
      where.push(`UPPER(r.status) = $${params.length}`);
    }
    if (stage && stage !== 'ALL') {
      params.push(String(stage).trim().toUpperCase());
      where.push(`UPPER(r.current_stage) = $${params.length}`);
    }
    if (source_type && source_type !== 'ALL') {
      params.push(String(source_type).trim().toUpperCase());
      where.push(`UPPER(r.source_type) = $${params.length}`);
    }
    if (cad_flow_mode && cad_flow_mode !== 'ALL') {
      params.push(String(cad_flow_mode).trim().toUpperCase());
      where.push(`UPPER(r.cad_flow_mode) = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      where.push(
        `(r.request_code ILIKE $${params.length} OR r.title ILIKE $${params.length} OR r.client_code ILIKE $${params.length})`
      );
    }

    const [reqRes, rules] = await Promise.all([
      query(
        `SELECT r.*,
                COALESCE(m.media_count, 0)::int AS media_count,
                m.latest_render_url,
                COALESCE(s.sku, inv.sku) AS linked_sku_code,
                COALESCE(s.item_name, inv.name) AS linked_sku_name,
                o.order_no AS linked_order_no
         FROM npd_requests r
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS media_count,
                  (SELECT file_url FROM npd_request_media rm2
                   WHERE rm2.request_id = r.id AND rm2.kind IN ('RENDER', 'REFERENCE')
                   ORDER BY CASE rm2.kind WHEN 'RENDER' THEN 1 ELSE 2 END, rm2.version_no DESC
                   LIMIT 1) AS latest_render_url
           FROM npd_request_media rm
           WHERE rm.request_id = r.id
         ) m ON TRUE
         LEFT JOIN production_sku_boms s ON s.id = r.linked_sku_id AND s.shop_id = r.tenant_id
         LEFT JOIN inventory_items inv ON inv.id = r.linked_sku_id AND inv.shop_id = r.tenant_id
         LEFT JOIN production_orders o ON o.id = r.linked_order_id AND o.shop_id = r.tenant_id
         WHERE ${where.join(' AND ')}
         ORDER BY r.created_at DESC
         LIMIT 300`,
        params
      ),
      fetchTenantRules(query, tenantId),
    ]);

    const ruleLookup = buildRuleLookup(rules);
    let rows = (reqRes.rows || []).map((row) => {
      const { policy, currentRule, isDirectlyAssigned, canDecideWithAdminOverride } =
        computePolicyForRequest(req.user, row, rules);
      const fallbackRule =
        row.current_step_order !== null && row.current_step_order !== undefined
          ? ruleLookup.get(`${String(row.current_stage || '').toUpperCase()}:${Number(row.current_step_order)}`) || null
          : null;
      const activeRule = currentRule || fallbackRule;
      const redacted = redactNpdCostingFields(row, policy);
      return {
        ...redacted,
        current_step_name: activeRule?.step_name || '',
        current_step_type: activeRule?.step_type || '',
        current_approver_target: activeRule?.approver_role_or_user || '',
        current_step_required: activeRule ? Boolean(activeRule.required) : true,
        is_assigned_to_me: isDirectlyAssigned,
        can_act_on_current_step: canDecideWithAdminOverride,
        policy,
      };
    });

    if (String(assigned_to_me).toLowerCase() === 'true') {
      rows = rows.filter((r) => r.is_assigned_to_me || r.can_act_on_current_step);
    }

    const canViewCosting = hasExplicitNpdCostingRbac(req.user);
    const basePolicy = getNpdFieldPolicy(req.user, 'DESIGN', 'DRAFT', {
      canViewCosting,
      canEditCosting: canViewCosting && req.user?.role === 'ADMIN',
    });

    res.json({
      success: true,
      effective_npd_role: normalizeNpdRole(req.user),
      base_policy: basePolicy,
      requests: rows,
    });
  } catch (err) {
    next(err);
  }
};

export const getNpdRequestDetail = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const { id } = req.params;

    const reqRes = await query(
      `SELECT r.*,
              COALESCE(s.sku, inv.sku) AS linked_sku_code,
              COALESCE(s.item_name, inv.name) AS linked_sku_name,
              o.order_no AS linked_order_no
       FROM npd_requests r
       LEFT JOIN production_sku_boms s ON s.id = r.linked_sku_id AND s.shop_id = r.tenant_id
       LEFT JOIN inventory_items inv ON inv.id = r.linked_sku_id AND inv.shop_id = r.tenant_id
       LEFT JOIN production_orders o ON o.id = r.linked_order_id AND o.shop_id = r.tenant_id
       WHERE r.id = $1 AND r.tenant_id = $2
       LIMIT 1`,
      [id, tenantId]
    );
    if (reqRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'NPD request not found.' });
    }

    const reqRow = reqRes.rows[0];
    const [mediaRes, actionsRes, rules] = await Promise.all([
      query(
        `SELECT * FROM npd_request_media
         WHERE request_id = $1 AND tenant_id = $2
         ORDER BY kind ASC, version_no DESC`,
        [id, tenantId]
      ),
      query(
        `SELECT * FROM npd_approval_actions
         WHERE request_id = $1 AND tenant_id = $2
         ORDER BY created_at ASC`,
        [id, tenantId]
      ),
      fetchTenantRules(query, tenantId),
    ]);

    const { policy, currentRule, isDirectlyAssigned, canDecideWithAdminOverride } =
      computePolicyForRequest(req.user, reqRow, rules);

    const safeRequest = redactNpdCostingFields(reqRow, policy);

    res.json({
      success: true,
      request: {
        ...safeRequest,
        current_rule: currentRule,
        is_assigned_to_me: isDirectlyAssigned,
        can_act_on_current_step: canDecideWithAdminOverride,
      },
      media: mediaRes.rows || [],
      actions: actionsRes.rows || [],
      approval_matrix: {
        design_rules: rules.filter((r) => r.stage === 'DESIGN'),
        cad_rules: rules.filter((r) => r.stage === 'CAD'),
      },
      policy,
    });
  } catch (err) {
    next(err);
  }
};

export const createNpdRequest = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const actor = getAuditActor(req);

    const canViewCosting = hasExplicitNpdCostingRbac(req.user);
    const createPolicy = getNpdFieldPolicy(req.user, 'DESIGN', 'DRAFT', {
      canViewCosting,
      canEditCosting: canViewCosting && req.user?.role === 'ADMIN',
    });

    if (!createPolicy.actions.canCreateRequest) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_NPD_POLICY',
        message: `Department role '${createPolicy.effectiveRole}' is not permitted to create NPD requests.`,
      });
    }

    const {
      title,
      description = '',
      source_type = 'IN_HOUSE',
      cad_flow_mode = 'CAD_FIRST',
      linked_sku_id = null,
      linked_order_id = null,
      client_code = '',
      category = 'Jewellery',
      metal_type = '',
      purity = '',
      priority = 'NORMAL',
      target_due_date = null,
      design_notes = '',
      raw_cost_estimate = null,
      target_margin_pct = null,
      submit_for_review = false,
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({ success: false, message: 'Request title is required.' });
    }

    const cleanSourceType = String(source_type || 'IN_HOUSE').trim().toUpperCase();
    if (!NPD_SOURCE_TYPES.includes(cleanSourceType)) {
      return res.status(400).json({
        success: false,
        message: `source_type must be one of: ${NPD_SOURCE_TYPES.join(', ')}`,
      });
    }

    const cleanCadFlowMode = String(cad_flow_mode || 'CAD_FIRST').trim().toUpperCase();
    if (!NPD_CAD_FLOW_MODES.includes(cleanCadFlowMode)) {
      return res.status(400).json({
        success: false,
        message: `cad_flow_mode must be one of: ${NPD_CAD_FLOW_MODES.join(', ')}`,
      });
    }

    const hasCostInputs =
      (raw_cost_estimate !== null && raw_cost_estimate !== undefined && raw_cost_estimate !== '') ||
      (target_margin_pct !== null && target_margin_pct !== undefined && target_margin_pct !== '');

    if (hasCostInputs && !createPolicy.actions.canEditRawCosting) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_NPD_COSTING',
        message: 'Raw costing and margin controls require explicit tenant RBAC permission.',
      });
    }

    const client = await getClient();
    let createdRow;
    try {
      await client.query('BEGIN');
      const dbExec = (sql, params) => client.query(sql, params);

      await validateLinkedReferencesForTenant(dbExec, tenantId, {
        linked_sku_id,
        linked_order_id,
      });

      const { requestCode } = await allocateNextNpdRequestCode(client, tenantId);
      const rules = await fetchTenantRules(dbExec, tenantId);

      let initialStage = 'DESIGN';
      let initialStepOrder = null;
      let initialStatus = 'DRAFT';

      if (Boolean(submit_for_review)) {
        const nextState = resolveSubmitDesignState(rules, cleanCadFlowMode);
        initialStage = nextState.current_stage;
        initialStepOrder = nextState.current_step_order;
        initialStatus = nextState.status;
      }

      const id = crypto.randomUUID();
      const createdBy = String(req.user?.userId || req.user?.user_id || actor.id || 'system').slice(0, 80);

      const insRes = await client.query(
        `INSERT INTO npd_requests (
           id, tenant_id, request_code, title, description, source_type,
           status, current_stage, current_step_order, cad_flow_mode,
           linked_sku_id, linked_order_id, client_code, category, metal_type, purity,
           priority, target_due_date, design_notes, raw_cost_estimate, target_margin_pct,
           created_by, created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES (
           $1,$2,$3,$4,$5,$6,
           $7,$8,$9,$10,
           $11,$12,$13,$14,$15,$16,
           $17,$18,$19,$20,$21,
           $22,$23,$24,$23,$24
         )
         RETURNING *`,
        [
          id,
          tenantId,
          requestCode,
          cleanTitle,
          String(description || '').trim(),
          cleanSourceType,
          initialStatus,
          initialStage,
          initialStepOrder,
          cleanCadFlowMode,
          linked_sku_id ? String(linked_sku_id).trim() : null,
          linked_order_id ? String(linked_order_id).trim() : null,
          String(client_code || '').trim(),
          String(category || 'Jewellery').trim(),
          String(metal_type || '').trim(),
          String(purity || '').trim(),
          String(priority || 'NORMAL').trim().toUpperCase(),
          target_due_date || null,
          String(design_notes || '').trim(),
          createPolicy.actions.canEditRawCosting && raw_cost_estimate !== null && raw_cost_estimate !== ''
            ? Number(raw_cost_estimate)
            : null,
          createPolicy.actions.canEditRawCosting && target_margin_pct !== null && target_margin_pct !== ''
            ? Number(target_margin_pct)
            : null,
          createdBy,
          actor.id,
          actor.name,
        ]
      );

      createdRow = insRes.rows[0];
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    res.status(201).json({
      success: true,
      message: `Created NPD request ${createdRow.request_code}`,
      request: redactNpdCostingFields(createdRow, createPolicy),
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};

export const updateNpdRequest = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const actor = getAuditActor(req);

    const [reqRes, rules] = await Promise.all([
      query(`SELECT * FROM npd_requests WHERE id = $1 AND tenant_id = $2 LIMIT 1`, [id, tenantId]),
      fetchTenantRules(query, tenantId),
    ]);

    if (reqRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'NPD request not found.' });
    }

    const existing = reqRes.rows[0];
    const { policy } = computePolicyForRequest(req.user, existing, rules);

    const body = req.body || {};
    const fieldColumnMap = [
      { key: 'title', policyKey: 'title' },
      { key: 'description', policyKey: 'description' },
      { key: 'source_type', policyKey: 'source_type' },
      { key: 'cad_flow_mode', policyKey: 'cad_flow_mode' },
      { key: 'linked_sku_id', policyKey: 'linked_sku_id' },
      { key: 'linked_order_id', policyKey: 'linked_order_id' },
      { key: 'client_code', policyKey: 'client_code' },
      { key: 'category', policyKey: 'category' },
      { key: 'metal_type', policyKey: 'metal_type' },
      { key: 'purity', policyKey: 'purity' },
      { key: 'priority', policyKey: 'priority' },
      { key: 'target_due_date', policyKey: 'target_due_date' },
      { key: 'design_notes', policyKey: 'design_notes' },
      { key: 'stone_notes', policyKey: 'stone_notes' },
      { key: 'cad_notes', policyKey: 'cad_notes' },
      { key: 'feasibility_notes', policyKey: 'feasibility_notes' },
      { key: 'raw_cost_estimate', policyKey: 'rawCosting' },
      { key: 'target_margin_pct', policyKey: 'marginControls' },
    ];

    const forbiddenFields = [];
    const updates = [];
    const params = [];

    for (const f of fieldColumnMap) {
      if (!(f.key in body)) continue;
      if (!policy.editable[f.policyKey]) {
        forbiddenFields.push(f.key);
        continue;
      }
      let val = body[f.key];
      if (f.key === 'source_type') {
        val = String(val || '').trim().toUpperCase();
        if (!NPD_SOURCE_TYPES.includes(val)) {
          return res.status(400).json({ success: false, message: 'Invalid source_type.' });
        }
      } else if (f.key === 'cad_flow_mode') {
        val = String(val || '').trim().toUpperCase();
        if (!NPD_CAD_FLOW_MODES.includes(val)) {
          return res.status(400).json({ success: false, message: 'Invalid cad_flow_mode.' });
        }
      } else if (f.key === 'raw_cost_estimate' || f.key === 'target_margin_pct') {
        val = val === null || val === '' ? null : Number(val);
      } else if (f.key === 'linked_sku_id' || f.key === 'linked_order_id' || f.key === 'target_due_date') {
        val = val ? String(val).trim() : null;
      } else {
        val = String(val ?? '').trim();
      }
      params.push(val);
      updates.push(`${f.key} = $${params.length}`);
    }

    if (forbiddenFields.length > 0) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_NPD_FIELD_POLICY',
        forbidden_fields: forbiddenFields,
        message: `Role '${policy.effectiveRole}' cannot edit [${forbiddenFields.join(', ')}] in stage '${policy.stage}' (${policy.status}).`,
      });
    }

    if (updates.length === 0) {
      return res.json({
        success: true,
        request: redactNpdCostingFields(existing, policy),
        policy,
      });
    }

    await validateLinkedReferencesForTenant(query, tenantId, {
      linked_sku_id: 'linked_sku_id' in body ? body.linked_sku_id : null,
      linked_order_id: 'linked_order_id' in body ? body.linked_order_id : null,
    });

    params.push(actor.id, actor.name, id, tenantId);
    const updRes = await query(
      `UPDATE npd_requests
       SET ${updates.join(', ')},
           updated_by_id = $${params.length - 3},
           updated_by_name = $${params.length - 2},
           updated_at = NOW()
       WHERE id = $${params.length - 1} AND tenant_id = $${params.length}
       RETURNING *`,
      params
    );

    res.json({
      success: true,
      message: `Updated ${existing.request_code}`,
      request: redactNpdCostingFields(updRes.rows[0], policy),
      policy,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};

export const uploadNpdMedia = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    await ensureFilesTables();
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const actor = getAuditActor(req);

    const kind = String(req.body?.kind || req.query?.kind || 'REFERENCE').trim().toUpperCase();
    if (!NPD_MEDIA_KINDS.includes(kind)) {
      return res.status(400).json({
        success: false,
        message: `Media kind must be one of: ${NPD_MEDIA_KINDS.join(', ')}`,
      });
    }

    const [reqRes, rules] = await Promise.all([
      query(`SELECT * FROM npd_requests WHERE id = $1 AND tenant_id = $2 LIMIT 1`, [id, tenantId]),
      fetchTenantRules(query, tenantId),
    ]);
    if (reqRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'NPD request not found.' });
    }

    const existingReq = reqRes.rows[0];
    const { policy } = computePolicyForRequest(req.user, existingReq, rules);
    if (!policy.editable.mediaUploadKinds.includes(kind)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_NPD_MEDIA_UPLOAD',
        message: `Role '${policy.effectiveRole}' cannot upload '${kind}' media at stage '${policy.stage}' (${policy.status}).`,
      });
    }

    const uploadedFiles = [];
    if (req.file) uploadedFiles.push(req.file);
    if (Array.isArray(req.files?.file)) uploadedFiles.push(...req.files.file);
    if (Array.isArray(req.files?.files)) uploadedFiles.push(...req.files.files);

    let mediaPayloads = [];
    if (uploadedFiles.length > 0) {
      const driverConfig = await getShopDriverConfig(tenantId);
      for (const fileItem of uploadedFiles) {
        const stored = await saveFileToStorage({
          shopId: tenantId,
          module: 'designs',
          entityRef: `${existingReq.request_code}_${kind.toLowerCase()}`,
          originalName: fileItem.originalname,
          mimeType: fileItem.mimetype,
          buffer: fileItem.buffer,
          driverConfig,
        });

        await query(
          `INSERT INTO shop_files (
             id, shop_id, module, entity_ref, original_name, stored_name,
             relative_path, public_url, mime_type, file_ext, size_bytes,
             storage_driver, bucket_name, object_key,
             uploaded_by, created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,'designs',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$15,$16)`,
          [
            crypto.randomUUID(),
            tenantId,
            `${existingReq.request_code}_${kind.toLowerCase()}`,
            fileItem.originalname,
            stored.storedName,
            stored.relativePath,
            stored.publicUrl,
            fileItem.mimetype,
            stored.fileExt,
            stored.sizeBytes,
            stored.storageDriver,
            stored.bucketName || null,
            stored.objectKey || stored.relativePath,
            actor.name || actor.id || null,
            actor.id,
            actor.name,
          ]
        );

        mediaPayloads.push({
          storage_provider: stored.storageDriver,
          file_url: stored.publicUrl,
          drive_file_id: stored.storageDriver === 'GOOGLE_DRIVE' ? stored.objectKey : null,
          file_name: fileItem.originalname,
          mime_type: fileItem.mimetype,
          size_bytes: stored.sizeBytes,
          notes: String(req.body?.notes || '').trim(),
        });
      }
    } else if (req.body?.file_url) {
      mediaPayloads.push({
        storage_provider: String(req.body.storage_provider || 'EXTERNAL_URL').trim().toUpperCase(),
        file_url: String(req.body.file_url).trim(),
        drive_file_id: req.body.drive_file_id ? String(req.body.drive_file_id).trim() : null,
        file_name: String(req.body.file_name || String(req.body.file_url).split('/').pop() || 'asset').trim(),
        mime_type: String(req.body.mime_type || '').trim(),
        size_bytes: Number(req.body.size_bytes || 0),
        notes: String(req.body.notes || '').trim(),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: 'Provide a file upload or file_url.',
      });
    }

    const client = await getClient();
    const insertedMedia = [];
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT id FROM npd_requests WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, tenantId]
      );

      const maxVerRes = await client.query(
        `SELECT COALESCE(MAX(version_no), 0)::int AS max_ver
         FROM npd_request_media
         WHERE request_id = $1 AND kind = $2`,
        [id, kind]
      );
      let nextVer = Number(maxVerRes.rows[0]?.max_ver || 0) + 1;

      for (const item of mediaPayloads) {
        const ins = await client.query(
          `INSERT INTO npd_request_media (
             id, tenant_id, request_id, kind, storage_provider,
             file_url, drive_file_id, file_name, mime_type, size_bytes,
             version_no, notes, uploaded_by,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$14,$15)
           RETURNING *`,
          [
            crypto.randomUUID(),
            tenantId,
            id,
            kind,
            item.storage_provider,
            item.file_url,
            item.drive_file_id,
            item.file_name,
            item.mime_type,
            item.size_bytes,
            nextVer,
            item.notes,
            String(req.user?.userId || actor.id || '').slice(0, 80),
            actor.id,
            actor.name,
          ]
        );
        insertedMedia.push(ins.rows[0]);
        nextVer += 1;
      }

      await client.query(`UPDATE npd_requests SET updated_at = NOW() WHERE id = $1`, [id]);
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    res.status(201).json({
      success: true,
      message: `Uploaded ${insertedMedia.length} ${kind} asset(s).`,
      media: insertedMedia[0],
      items: insertedMedia,
    });
  } catch (err) {
    if (err.message && (err.message.includes('Invalid') || err.message.includes('Unsupported'))) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
};

export const submitNpdStage = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const actor = getAuditActor(req);

    const client = await getClient();
    let updated;
    try {
      await client.query('BEGIN');
      const dbExec = (sql, params) => client.query(sql, params);

      const reqRes = await dbExec(
        `SELECT * FROM npd_requests WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, tenantId]
      );
      if (reqRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'NPD request not found.' });
      }

      const current = reqRes.rows[0];
      const rules = await fetchTenantRules(dbExec, tenantId);
      const { policy } = computePolicyForRequest(req.user, current, rules);

      const curStage = String(current.current_stage || 'DESIGN').toUpperCase();
      const curStatus = String(current.status || 'DRAFT').toUpperCase();

      let nextState = null;

      if (
        curStatus === 'DRAFT' ||
        curStatus === 'NEW' ||
        (curStatus === 'CHANGES_REQUESTED' && curStage === 'DESIGN')
      ) {
        if (!policy.actions.canSubmitDesignReview) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN_NPD_SUBMIT',
            message: `Role '${policy.effectiveRole}' cannot submit this request for DESIGN review.`,
          });
        }
        nextState = resolveSubmitDesignState(rules, current.cad_flow_mode);
      } else if (curStage === 'STONE' && curStatus === 'PENDING_STONE') {
        if (!policy.actions.canCompleteStoneGate) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN_NPD_STONE_GATE',
            message: `Role '${policy.effectiveRole}' cannot complete the STONE_FIRST gate.`,
          });
        }
        nextState = {
          current_stage: 'CAD',
          current_step_order: null,
          status: 'CAD_IN_PROGRESS',
        };
      } else if (
        curStage === 'CAD' &&
        ['CAD_IN_PROGRESS', 'DESIGN_APPROVED', 'CHANGES_REQUESTED'].includes(curStatus)
      ) {
        if (!policy.actions.canSubmitCadReview) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN_NPD_SUBMIT_CAD',
            message: `Role '${policy.effectiveRole}' cannot submit CAD work for approval.`,
          });
        }
        nextState = resolveSubmitCadState(rules);
      } else {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Cannot submit request from stage '${curStage}' with status '${curStatus}'.`,
        });
      }

      const stoneNotesUpdate =
        curStage === 'STONE' && req.body?.stone_notes !== undefined
          ? String(req.body.stone_notes || '').trim()
          : current.stone_notes;
      const cadNotesUpdate =
        curStage === 'CAD' && req.body?.cad_notes !== undefined
          ? String(req.body.cad_notes || '').trim()
          : current.cad_notes;

      const updRes = await dbExec(
        `UPDATE npd_requests
         SET current_stage = $1,
             current_step_order = $2,
             status = $3,
             stone_notes = $4,
             cad_notes = $5,
             updated_by_id = $6,
             updated_by_name = $7,
             updated_at = NOW()
         WHERE id = $8 AND tenant_id = $9
         RETURNING *`,
        [
          nextState.current_stage,
          nextState.current_step_order,
          nextState.status,
          stoneNotesUpdate,
          cadNotesUpdate,
          actor.id,
          actor.name,
          id,
          tenantId,
        ]
      );
      updated = updRes.rows[0];
      await client.query('COMMIT');

      const { policy: nextPolicy } = computePolicyForRequest(req.user, updated, rules);
      res.json({
        success: true,
        message: `Transitioned ${updated.request_code} to ${updated.status} (${updated.current_stage}).`,
        request: redactNpdCostingFields(updated, nextPolicy),
        policy: nextPolicy,
      });
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};

export const decideNpdApproval = async (req, res, next) => {
  try {
    await ensureNpdSchema();
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const actor = getAuditActor(req);
    const {
      decision = '',
      feasibility_notes = '',
      skip_optional = false,
      strict_assignee = false,
    } = req.body || {};

    const client = await getClient();
    try {
      await client.query('BEGIN');
      const dbExec = (sql, params) => client.query(sql, params);

      const reqRes = await dbExec(
        `SELECT * FROM npd_requests WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [id, tenantId]
      );
      if (reqRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'NPD request not found.' });
      }

      const current = reqRes.rows[0];
      const rules = await fetchTenantRules(dbExec, tenantId);

      const transition = evaluateNpdApprovalTransition({
        request: current,
        allTenantRules: rules,
        decision,
        skipOptional: Boolean(skip_optional),
      });

      const allowAdminOverride = !Boolean(strict_assignee) && req.user?.role === 'ADMIN';
      const authorized = canUserDecideMatrixStep(req.user, transition.activeRule, {
        allowAdminOverride,
      });

      if (!authorized) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_NPD_APPROVAL_STEP',
          message: `Only assigned approver (${transition.activeRule.approver_role_or_user}) can decide ${current.current_stage} step ${current.current_step_order}.`,
        });
      }

      const cleanNotes = String(feasibility_notes || '').trim();
      let insertedAction = null;

      if (transition.recordedDecision) {
        const actorId = String(req.user?.userId || req.user?.user_id || actor.id || 'unknown').slice(0, 80);
        const actorRole = normalizeNpdRole(req.user);
        const actRes = await dbExec(
          `INSERT INTO npd_approval_actions (
             id, tenant_id, request_id, stage, step_order,
             actor_id, actor_name, actor_role, decision, feasibility_notes,
             created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$11,$12)
           RETURNING *`,
          [
            crypto.randomUUID(),
            tenantId,
            id,
            current.current_stage,
            current.current_step_order,
            actorId,
            actor.name || '',
            actorRole,
            transition.recordedDecision,
            cleanNotes,
            actor.id,
            actor.name,
          ]
        );
        insertedAction = actRes.rows[0];
      }

      const updRes = await dbExec(
        `UPDATE npd_requests
         SET current_stage = $1,
             current_step_order = $2,
             status = $3,
             feasibility_notes = CASE WHEN $4 <> '' THEN $4 ELSE feasibility_notes END,
             updated_by_id = $5,
             updated_by_name = $6,
             updated_at = NOW()
         WHERE id = $7 AND tenant_id = $8
         RETURNING *`,
        [
          transition.next_stage,
          transition.next_step_order,
          transition.next_status,
          cleanNotes,
          actor.id,
          actor.name,
          id,
          tenantId,
        ]
      );

      const updated = updRes.rows[0];
      await client.query('COMMIT');

      const { policy: nextPolicy } = computePolicyForRequest(req.user, updated, rules);

      res.json({
        success: true,
        message: transition.recordedDecision
          ? `Recorded ${transition.recordedDecision} on ${updated.request_code}. Status is now ${updated.status}.`
          : `Skipped optional step on ${updated.request_code}. Status is now ${updated.status}.`,
        action: insertedAction,
        request: redactNpdCostingFields(updated, nextPolicy),
        policy: nextPolicy,
      });
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};
