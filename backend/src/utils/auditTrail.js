import { query } from '../database/db.js';

export const AUDIT_STRIP_KEYS = [
  'created_by_id',
  'created_by_name',
  'created_at',
  'updated_by_id',
  'updated_by_name',
  'updated_at',
];

export const ALL_AUDIT_DOMAIN_TABLES = [
  // Inventory & Ops
  'inventory_items',
  'stock_audit_sessions',
  'vault_transfer_ledger',
  'old_gold_intake',
  'department_tool_movements',
  'design_catalogue_shares',
  'design_requests',
  'design_request_history',
  // Sales & Purchases
  'stock_transactions',
  'purchase_vouchers',
  'purchase_voucher_items',
  'purchase_voucher_accounts',
  'purchase_voucher_bills',
  // Approval Memos
  'approval_memos',
  'approval_memo_items',
  'approval_memo_actions',
  // Production, SKU BOM, Orders & Costing
  'production_processes',
  'production_sku_boms',
  'production_orders',
  'production_order_items',
  'production_job_vouchers',
  'production_jobs',
  'production_job_stages',
  'production_repair_logs',
  'production_wip_routes',
  'production_stage_vouchers',
  'production_stage_voucher_jobs',
  'production_loss_refinery_batches',
  'production_job_sequences',
  'job_cards',
  'job_card_templates',
  'job_card_vouchers',
  'job_card_materials',
  'ready_jewellery_costings',
  'ready_jewellery_costing_vouchers',
  // Manufacturing & NPD
  'npd_requests',
  'npd_request_media',
  'npd_approval_matrix_rules',
  'npd_approval_actions',
  // HR, Attendance & Payroll
  'family_employees',
  'family_attendance',
  'family_leaves',
  'family_gatepasses',
  'hr_shift_configs',
  'hr_attendance_entries',
  'hr_payroll_settings',
  'hr_staff_salary_structures',
  'hr_payroll',
  'biometric_devices',
  'hr_biometric_settings',
  'biometric_punch_logs',
  // Accounting & Vouchers
  'accounting_expenses',
  'accounting_voucher_payments',
  'accounting_notes',
  'delivery_challans',
  'accounting_party_openings',
  // Clients & Storefront
  'storefront_inquiries',
  'storefront_orders',
  // Masters Registry & Unified Account / Client Master
  'shop_masters',
  'shop_accounts',
  'shop_account_opening_entries',
  'stock_opening_ledger',
  'data_import_jobs',
  // FMS
  'fms_flows',
  'fms_steps',
  'fms_runs',
  'fms_run_logs',
  'fms_automation_rules',
  'fms_approval_gates',
  // Files
  'shop_files',
  'shop_storage_configs',
  'platform_storage_configs',
  // Admin & Users
  'users',
  'shop_role_permission_templates',
  'shop_permission_audit_logs',

  // Dashboard My Work
  'my_work_tasks',
  'my_work_audit_logs',
];

const ensuredAuditTables = new Set();

/**
 * Resolve verified actor `{ id, name }` strictly from authenticated server session objects.
 * Never trusts client-supplied `req.body` creator or modifier attributes.
 */
export const resolveSessionActor = (actorOrReq) => {
  if (!actorOrReq) return { id: null, name: null };

  // Support passing either Express `req` or a resolved user/actor object
  const isReqLike =
    typeof actorOrReq === 'object' &&
    ('headers' in actorOrReq || 'user' in actorOrReq || 'familyActor' in actorOrReq || 'platformUser' in actorOrReq || 'customer' in actorOrReq);

  const isCustomerOnly =
    isReqLike && !actorOrReq.user && !actorOrReq.familyActor && !actorOrReq.platformUser && Boolean(actorOrReq.customer);

  const user = isReqLike
    ? actorOrReq.user || actorOrReq.familyActor || actorOrReq.platformUser || actorOrReq.customer || null
    : actorOrReq;

  if (!user || typeof user !== 'object') {
    if (isReqLike && actorOrReq.familyEmployeeId) {
      return {
        id: `fam-${actorOrReq.familyEmployeeId}`,
        name: String(actorOrReq.familyEmployeeName || 'Family Staff').trim() || null,
      };
    }
    return { id: null, name: null };
  }

  const rawId = isCustomerOnly && user.id !== undefined && user.id !== null
    ? `cust-${user.id}`
    : user.userId || user.id || user.user_id || user.familyEmployeeId || null;
  const rawName = user.full_name || user.fullName || user.name || user.user_id || user.client_code || null;

  return {
    id: rawId !== null && rawId !== undefined && String(rawId).trim() !== '' ? String(rawId).trim().slice(0, 80) : null,
    name: rawName !== null && rawName !== undefined && String(rawName).trim() !== '' ? String(rawName).trim().slice(0, 180) : null,
  };
};

/**
 * Alias helper returning `{ id, name }` from `req` or `req.user`.
 */
export const getAuditActor = resolveSessionActor;

/**
 * Recursively strips any spoofable audit fields from incoming JSON payloads before controller handlers read them.
 */
export const stripClientAuditFields = (payload, seen = new WeakSet()) => {
  if (!payload || typeof payload !== 'object') return payload;
  if (seen.has(payload)) return payload;
  seen.add(payload);

  if (Array.isArray(payload)) {
    for (const item of payload) {
      stripClientAuditFields(item, seen);
    }
    return payload;
  }

  for (const key of AUDIT_STRIP_KEYS) {
    if (key in payload) {
      delete payload[key];
    }
  }
  for (const val of Object.values(payload)) {
    if (val && typeof val === 'object') {
      stripClientAuditFields(val, seen);
    }
  }
  return payload;
};

/**
 * Express middleware that strips client-sent audit fields from `req.body`
 * and attaches `req.getAuditActor()` reading the server-authenticated session user.
 */
export const sanitizeAuditPayloadMiddleware = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    stripClientAuditFields(req.body);
  }
  req.getAuditActor = () => resolveSessionActor(req);
  req.auditActor = resolveSessionActor(req);
  next();
};

/**
 * Idempotently ensures the 6 standard audit columns exist on the provided PostgreSQL table list.
 */
export const ensureAuditColumnsForTables = async (tables = [], dbExec = query) => {
  const exec = typeof dbExec === 'function' ? dbExec : dbExec?.query?.bind(dbExec);
  if (!exec) return;

  const candidateTables = [];
  for (const rawTable of tables) {
    const table = String(rawTable || '').trim();
    if (!table || ensuredAuditTables.has(table)) continue;
    if (!/^[a-zA-Z0-9_]+$/.test(table)) continue;
    candidateTables.push(table);
  }
  if (candidateTables.length === 0) return;

  let existingTables = null;
  try {
    const existsRes = await exec(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = ANY (current_schemas(false))
         AND table_name = ANY ($1::text[])`,
      [candidateTables]
    );
    existingTables = new Set((existsRes.rows || []).map((r) => String(r.table_name)));
  } catch {
    existingTables = null;
  }

  for (const table of candidateTables) {
    if (existingTables && !existingTables.has(table)) {
      continue;
    }
    if (!existingTables) {
      const regRes = await exec(`SELECT to_regclass($1) AS reg`, [table]).catch(() => null);
      if (!regRes?.rows?.[0]?.reg) continue;
    }

    try {
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS created_by_id VARCHAR(80)`);
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(180)`);
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()`);
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS updated_by_id VARCHAR(80)`);
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS updated_by_name VARCHAR(180)`);
      await exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()`);
      ensuredAuditTables.add(table);
    } catch {
      // Table may have been altered concurrently or skipped cleanly
    }
  }
};

export const ensureAllDomainAuditColumns = async () => {
  await ensureAuditColumnsForTables(ALL_AUDIT_DOMAIN_TABLES);
};

/**
 * Stamping helper for CREATE or UPDATE operations when SQL doesn't inline the audit columns directly.
 * Strictly locks `created_by_*` and `created_at` when mode === 'UPDATE'.
 */
export const stampAuditRecord = async ({
  db = query,
  table,
  id,
  idColumn = 'id',
  shopId = null,
  actorOrReq,
  mode = 'UPDATE',
} = {}) => {
  if (!table || id === undefined || id === null || !/^[a-zA-Z0-9_]+$/.test(table) || !/^[a-zA-Z0-9_]+$/.test(idColumn)) {
    return null;
  }
  await ensureAuditColumnsForTables([table], db);
  const actor = resolveSessionActor(actorOrReq);
  if (!actor.id && !actor.name) return null;

  const params = [actor.id, actor.name, id];
  let whereSql = `${idColumn} = $3`;
  if (shopId) {
    params.push(shopId);
    whereSql += ` AND shop_id = $4`;
  }

  if (mode === 'CREATE') {
    const res = await db(
      `UPDATE ${table}
       SET created_by_id = COALESCE(created_by_id, $1),
           created_by_name = COALESCE(created_by_name, $2),
           created_at = COALESCE(created_at, NOW())
       WHERE ${whereSql}
       RETURNING *`,
      params
    );
    return res.rows?.[0] || null;
  }

  const res = await db(
    `UPDATE ${table}
     SET updated_by_id = $1,
         updated_by_name = $2,
         updated_at = NOW()
     WHERE ${whereSql}
     RETURNING *`,
    params
  );
  return res.rows?.[0] || null;
};
