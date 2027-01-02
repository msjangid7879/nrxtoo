import { query } from '../../database/db.js';
import { ensureAuditColumnsForTables } from '../../utils/auditTrail.js';

let vendorSchemaEnsured = false;
let vendorSchemaPromise = null;

export const ensureVendorSchema = async () => {
  if (vendorSchemaEnsured) return;
  if (!vendorSchemaPromise) {
    vendorSchemaPromise = (async () => {
      try {
        await query(`
          CREATE TABLE IF NOT EXISTS vendors (
            id VARCHAR(36) PRIMARY KEY,
            business_name VARCHAR(255) NOT NULL,
            contact_person VARCHAR(255) NOT NULL,
            contact_identifier VARCHAR(255) UNIQUE NOT NULL,
            mobile VARCHAR(40),
            email VARCHAR(255),
            password_hash TEXT NOT NULL,
            gst_number VARCHAR(30),
            city VARCHAR(120) NOT NULL,
            categories TEXT[] NOT NULL DEFAULT '{}',
            status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            last_login TIMESTAMP WITH TIME ZONE,
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await query(`CREATE INDEX IF NOT EXISTS idx_vendors_status ON vendors (status);`);
        await query(`CREATE INDEX IF NOT EXISTS idx_vendors_categories ON vendors USING GIN (categories);`);

        await query(`
          CREATE TABLE IF NOT EXISTS vendor_company_vendors (
            id VARCHAR(36) PRIMARY KEY,
            company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            vendor_id VARCHAR(36) NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
            status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
            approved_by_id VARCHAR(36),
            approved_by_name VARCHAR(255),
            approved_at TIMESTAMP WITH TIME ZONE,
            notes TEXT,
            ledger_account_id VARCHAR(36),
            credit_limit NUMERIC(14, 2),
            payment_terms VARCHAR(120),
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_vendor_company_vendor UNIQUE (company_id, vendor_id)
          );
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_vendor_company_vendors_lookup
          ON vendor_company_vendors (company_id, status, vendor_id);
        `);

        await query(`
          CREATE TABLE IF NOT EXISTS vendor_requirements (
            id VARCHAR(36) PRIMARY KEY,
            company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            req_code VARCHAR(40) NOT NULL,
            title VARCHAR(255) NOT NULL,
            category VARCHAR(80) NOT NULL,
            specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
            spec_summary TEXT,
            required_quantity VARCHAR(120) NOT NULL,
            required_by_date DATE,
            reference_image_url TEXT,
            reference_image_name VARCHAR(255),
            reference_image_file_id VARCHAR(36),
            visibility VARCHAR(30) NOT NULL DEFAULT 'OPEN_TO_ALL',
            target_vendor_id VARCHAR(36) REFERENCES vendors(id) ON DELETE SET NULL,
            accepted_by_vendor_id VARCHAR(36) REFERENCES vendors(id) ON DELETE SET NULL,
            selected_response_id VARCHAR(36),
            status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
            accepted_at TIMESTAMP WITH TIME ZONE,
            fulfilled_at TIMESTAMP WITH TIME ZONE,
            closed_at TIMESTAMP WITH TIME ZONE,
            closure_reason TEXT,
            quantity_num NUMERIC(12, 3),
            unit VARCHAR(30),
            target_rate NUMERIC(12, 2),
            awarded_rate NUMERIC(12, 2),
            total_po_amount NUMERIC(14, 2),
            currency VARCHAR(10) DEFAULT 'INR',
            po_number VARCHAR(60),
            po_generated_at TIMESTAMP WITH TIME ZONE,
            ledger_entry_id VARCHAR(36),
            billing_status VARCHAR(40) DEFAULT 'UNBILLED',
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_by_id VARCHAR(36),
            created_by_name VARCHAR(255),
            updated_by_id VARCHAR(36),
            updated_by_name VARCHAR(255),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_vendor_company_req_code UNIQUE (company_id, req_code)
          );
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_vendor_requirements_company_status
          ON vendor_requirements (company_id, status, category, created_at DESC);
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_vendor_requirements_target_vendor
          ON vendor_requirements (target_vendor_id, status);
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_vendor_requirements_accepted_vendor
          ON vendor_requirements (accepted_by_vendor_id, status);
        `);

        await query(`
          CREATE TABLE IF NOT EXISTS vendor_requirement_responses (
            id VARCHAR(36) PRIMARY KEY,
            requirement_id VARCHAR(36) NOT NULL REFERENCES vendor_requirements(id) ON DELETE CASCADE,
            company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            vendor_id VARCHAR(36) NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
            availability_note TEXT NOT NULL,
            estimated_price NUMERIC(14, 2),
            estimated_price_text VARCHAR(120),
            expected_delivery_date DATE,
            status VARCHAR(30) NOT NULL DEFAULT 'ACCEPTED',
            vendor_remarks TEXT,
            is_selected BOOLEAN NOT NULL DEFAULT FALSE,
            po_reference VARCHAR(60),
            responded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            dispatched_at TIMESTAMP WITH TIME ZONE,
            fulfilled_at TIMESTAMP WITH TIME ZONE,
            meta JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_by_id VARCHAR(36),
            created_by_name VARCHAR(255),
            updated_by_id VARCHAR(36),
            updated_by_name VARCHAR(255),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_vendor_req_response UNIQUE (requirement_id, vendor_id)
          );
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_vendor_req_responses_req
          ON vendor_requirement_responses (requirement_id, created_at DESC);
        `);
        await query(`
          CREATE INDEX IF NOT EXISTS idx_vendor_req_responses_vendor
          ON vendor_requirement_responses (vendor_id, status, updated_at DESC);
        `);

        await query(`
          CREATE TABLE IF NOT EXISTS vendor_requirement_activity (
            id VARCHAR(36) PRIMARY KEY,
            requirement_id VARCHAR(36) NOT NULL REFERENCES vendor_requirements(id) ON DELETE CASCADE,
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
          CREATE INDEX IF NOT EXISTS idx_vendor_req_activity_req
          ON vendor_requirement_activity (requirement_id, created_at DESC);
        `);

        await ensureAuditColumnsForTables([
          'vendors',
          'vendor_company_vendors',
          'vendor_requirements',
          'vendor_requirement_responses',
        ]);
        vendorSchemaEnsured = true;
      } finally {
        vendorSchemaPromise = null;
      }
    })();
  }
  await vendorSchemaPromise;
};
