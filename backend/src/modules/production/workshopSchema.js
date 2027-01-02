import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '../../database/db.js';
import { ensureAuditColumnsForTables } from '../../utils/auditTrail.js';
import { ensureNpdSchema } from '../manufacturing/npdSchema.js';
import { ensureProductionTables, ensureShopDefaultProcesses } from './productionController.js';
import { ensureJobCardTables } from '../fms/jobCardController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let workshopSchemaReady = false;
let workshopSchemaPromise = null;

export const ensureWorkshopSchema = async () => {
  if (workshopSchemaReady) return;
  if (workshopSchemaPromise) return workshopSchemaPromise;

  workshopSchemaPromise = (async () => {
    await ensureNpdSchema();
    await ensureProductionTables();
    await ensureJobCardTables();

    const migrationPath = path.resolve(
      __dirname,
      '../../database/migrations/002_workshop_control_part_b.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf-8');
    await query(sql);

    await ensureAuditColumnsForTables([
      'job_card_stages',
      'process_locations',
      'material_transfers',
      'job_costing_headers',
    ]);

    workshopSchemaReady = true;
  })();

  try {
    await workshopSchemaPromise;
  } catch (err) {
    workshopSchemaPromise = null;
    throw err;
  }
};

/**
 * Ensures at least one default Workshop Process Location exists per active production_process
 * for the given tenant_id so Location Ledger dropdowns are ready immediately without dummy inventory.
 */
export const ensureShopDefaultProcessLocations = async (tenantId) => {
  if (!tenantId) return;
  await ensureWorkshopSchema();
  await ensureShopDefaultProcesses(tenantId);

  const procsRes = await query(
    `SELECT id, code, name FROM production_processes
     WHERE tenant_id = $1 AND COALESCE(is_active, TRUE) = TRUE
     ORDER BY COALESCE(seq_order, sequence_order, 1) ASC`,
    [tenantId]
  );

  const existingRes = await query(
    `SELECT DISTINCT process_id FROM process_locations WHERE tenant_id = $1`,
    [tenantId]
  );
  const existingSet = new Set((existingRes.rows || []).map((r) => r.process_id));

  for (const proc of procsRes.rows || []) {
    if (existingSet.has(proc.id)) continue;
    await query(
      `INSERT INTO process_locations (id, tenant_id, process_id, name, code, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (tenant_id, process_id, name) DO NOTHING`,
      [
        crypto.randomUUID(),
        tenantId,
        proc.id,
        `${proc.name} Dept Location`,
        `${String(proc.code || 'LOC').toUpperCase()}-LOC`,
      ]
    );
  }
};

/**
 * Query helper over v_purity_location_balances strictly scoped by tenant_id.
 */
export const queryPurityLocationBalances = async (
  dbExec,
  tenantId,
  {
    bucketType = null,
    bucketRefId = null,
    itemType = null,
    itemId = null,
    purity = null,
    onlyPositive = true,
  } = {}
) => {
  const exec = typeof dbExec === 'function' ? dbExec : dbExec?.query ? dbExec.query.bind(dbExec) : query;
  const where = ['tenant_id = $1'];
  const params = [tenantId];

  if (bucketType) {
    params.push(String(bucketType).toUpperCase());
    where.push(`bucket_type = $${params.length}`);
  }
  if (bucketRefId !== null && bucketRefId !== undefined && String(bucketRefId).trim() !== '') {
    params.push(String(bucketRefId).trim());
    where.push(`bucket_ref_id = $${params.length}`);
  }
  if (itemType) {
    params.push(String(itemType).toUpperCase());
    where.push(`item_type = $${params.length}`);
  }
  if (itemId) {
    params.push(String(itemId).trim());
    where.push(`item_id = $${params.length}`);
  }
  if (purity !== null && purity !== undefined) {
    params.push(String(purity).trim());
    where.push(`UPPER(purity) = UPPER($${params.length})`);
  }
  if (onlyPositive) {
    where.push(`balance_qty > 0`);
  }

  const res = await exec(
    `SELECT tenant_id, bucket_type, bucket_ref_id, item_type, item_id, purity, unit, balance_qty, balance_value
     FROM v_purity_location_balances
     WHERE ${where.join(' AND ')}
     ORDER BY bucket_type ASC, purity ASC, item_type ASC`,
    params
  );
  return res.rows || [];
};
