import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from '../../database/db.js';
import { ensureAuditColumnsForTables } from '../../utils/auditTrail.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let npdSchemaReady = false;
let npdSchemaPromise = null;

export const NPD_TABLES = [
  'npd_tenant_sequences',
  'npd_requests',
  'npd_request_media',
  'npd_approval_matrix_rules',
  'npd_approval_actions',
];

export const formatNpdRequestCode = (seq) => {
  const n = Math.max(1, Number.parseInt(seq, 10) || 1);
  return `REQ-${String(n).padStart(3, '0')}`;
};

export const ensureNpdSchema = async () => {
  if (npdSchemaReady) return;
  if (npdSchemaPromise) return npdSchemaPromise;

  npdSchemaPromise = (async () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../database/migrations/001_manufacturing_npd_schema.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf-8');
    await query(sql);
    await ensureAuditColumnsForTables([
      'npd_requests',
      'npd_request_media',
      'npd_approval_matrix_rules',
      'npd_approval_actions',
    ]);
    npdSchemaReady = true;
  })();

  try {
    await npdSchemaPromise;
  } catch (err) {
    npdSchemaPromise = null;
    throw err;
  }
};

/**
 * Atomically allocates the next tenant-scoped request code (`REQ-001`, `REQ-002`, ...)
 * inside an active PostgreSQL transaction (`dbClient`).
 * Uses a per-tenant sequence row lock (`INSERT ... ON CONFLICT DO UPDATE`) reconciled
 * against existing `npd_requests` rows so concurrent transactions can never collide.
 */
export const allocateNextNpdRequestCode = async (dbClient, tenantId) => {
  if (!tenantId) {
    throw new Error('tenantId is required to allocate an NPD request code.');
  }

  const exec = typeof dbClient === 'function' ? dbClient : dbClient.query.bind(dbClient);

  const seqRes = await exec(
    `INSERT INTO npd_tenant_sequences (tenant_id, last_seq, updated_at)
     VALUES (
       $1,
       COALESCE(
         (
           SELECT MAX(
             CASE
               WHEN request_code ~ '^REQ-[0-9]+$' THEN SUBSTRING(request_code FROM 5)::int
               ELSE 0
             END
           )
           FROM npd_requests
           WHERE tenant_id = $1
         ),
         0
       ) + 1,
       NOW()
     )
     ON CONFLICT (tenant_id) DO UPDATE
     SET last_seq = GREATEST(
       npd_tenant_sequences.last_seq + 1,
       COALESCE(
         (
           SELECT MAX(
             CASE
               WHEN request_code ~ '^REQ-[0-9]+$' THEN SUBSTRING(request_code FROM 5)::int
               ELSE 0
             END
           )
           FROM npd_requests
           WHERE tenant_id = $1
         ),
         0
       ) + 1
     ),
     updated_at = NOW()
     RETURNING last_seq`,
    [tenantId]
  );

  const seq = Number(seqRes.rows[0]?.last_seq || 1);
  return {
    seq,
    requestCode: formatNpdRequestCode(seq),
  };
};
