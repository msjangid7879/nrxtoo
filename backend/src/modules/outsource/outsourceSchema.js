import { query } from '../../database/db.js';
import { ensureAuditColumnsForTables } from '../../utils/auditTrail.js';

let outsourceSchemaEnsured = false;
let outsourceSchemaPromise = null;

export const ensureOutsourceSchema = async () => {
  if (outsourceSchemaEnsured) return;
  if (!outsourceSchemaPromise) {
    outsourceSchemaPromise = (async () => {
      try {
        await query(`
          CREATE TABLE IF NOT EXISTS outsource_partners (
            id VARCHAR(36) PRIMARY KEY,
            full_name VARCHAR(255) NOT NULL,
            contact_identifier VARCHAR(255) UNIQUE NOT NULL,
            mobile VARCHAR(40),
            email VARCHAR(255),
            password_hash TEXT NOT NULL,
            city VARCHAR(120) NOT NULL,
            partner_type VARCHAR(30) NOT NULL DEFAULT 'INDIVIDUAL',
            company_name VARCHAR(255),
            categories TEXT[] NOT NULL DEFAULT '{}',
            status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            last_login TIMESTAMP WITH TIME ZONE,
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await query(`CREATE INDEX IF NOT EXISTS idx_outsource_partners_status ON outsource_partners (status);`);
        await query(`CREATE INDEX IF NOT EXISTS idx_outsource_partners_categories ON outsource_partners USING GIN (categories);`);

        await query(`
          CREATE TABLE IF NOT EXISTS outsource_company_partners (
            id VARCHAR(36) PRIMARY KEY,
            company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            partner_id VARCHAR(36) NOT NULL REFERENCES outsource_partners(id) ON DELETE CASCADE,
            status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
            approved_by_id VARCHAR(36),
            approved_by_name VARCHAR(255),
            approved_at TIMESTAMP WITH TIME ZONE,
            notes TEXT,
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_outsource_company_partner UNIQUE (company_id, partner_id)
          );
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_outsource_company_partners_lookup
          ON outsource_company_partners (company_id, status, partner_id);
        `);

        await query(`
          CREATE TABLE IF NOT EXISTS outsource_jobs (
            id VARCHAR(36) PRIMARY KEY,
            company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            job_code VARCHAR(40) NOT NULL,
            title VARCHAR(255) NOT NULL,
            category VARCHAR(80) NOT NULL,
            quantity_weight VARCHAR(120) NOT NULL,
            expected_delivery_date DATE,
            notes TEXT,
            attachment_url TEXT,
            attachment_name VARCHAR(255),
            attachment_file_id VARCHAR(36),
            visibility VARCHAR(30) NOT NULL DEFAULT 'OPEN_TO_ALL',
            assigned_partner_id VARCHAR(36) REFERENCES outsource_partners(id) ON DELETE SET NULL,
            accepted_by_partner_id VARCHAR(36) REFERENCES outsource_partners(id) ON DELETE SET NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
            accepted_at TIMESTAMP WITH TIME ZONE,
            started_at TIMESTAMP WITH TIME ZONE,
            completed_at TIMESTAMP WITH TIME ZONE,
            completion_remarks TEXT,
            cancelled_at TIMESTAMP WITH TIME ZONE,
            cancellation_reason TEXT,
            quantity_num NUMERIC(12, 3),
            issued_weight_g NUMERIC(12, 3),
            returned_weight_g NUMERIC(12, 3),
            wastage_weight_g NUMERIC(12, 3),
            agreed_rate NUMERIC(12, 2),
            total_amount NUMERIC(14, 2),
            currency VARCHAR(10) DEFAULT 'INR',
            billing_status VARCHAR(40) DEFAULT 'UNBILLED',
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_by_id VARCHAR(36),
            created_by_name VARCHAR(255),
            updated_by_id VARCHAR(36),
            updated_by_name VARCHAR(255),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_outsource_company_job_code UNIQUE (company_id, job_code)
          );
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_outsource_jobs_company_status
          ON outsource_jobs (company_id, status, category, created_at DESC);
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_outsource_jobs_partner_assigned
          ON outsource_jobs (assigned_partner_id, status);
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_outsource_jobs_partner_accepted
          ON outsource_jobs (accepted_by_partner_id, status);
        `);

        await query(`
          CREATE TABLE IF NOT EXISTS outsource_job_activity (
            id VARCHAR(36) PRIMARY KEY,
            job_id VARCHAR(36) NOT NULL REFERENCES outsource_jobs(id) ON DELETE CASCADE,
            company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            actor_type VARCHAR(30) NOT NULL,
            actor_id VARCHAR(36),
            actor_name VARCHAR(255),
            action VARCHAR(50) NOT NULL,
            from_status VARCHAR(30),
            to_status VARCHAR(30),
            remarks TEXT,
            payload JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_outsource_job_activity_job
          ON outsource_job_activity (job_id, created_at DESC);
        `);

        await ensureAuditColumnsForTables([
          'outsource_partners',
          'outsource_company_partners',
          'outsource_jobs',
        ]);
        outsourceSchemaEnsured = true;
      } finally {
        outsourceSchemaPromise = null;
      }
    })();
  }
  await outsourceSchemaPromise;
};
