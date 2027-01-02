-- NRXTOO Manufacturing & Workshop Control (Part B)
-- Multi-Tenant Schema Migration: Process Permissions, Job Card Handshake Stages,
-- Process Locations, Double-Entry Material Transfers, Stock Ledger Entries, Costing Headers,
-- and v_purity_location_balances view + end-to-end npd_request_id traceability.

-- Ensure base parent tables exist if run directly from clean init-db before app boot
CREATE TABLE IF NOT EXISTS production_processes (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(120) NOT NULL,
    process_group VARCHAR(80) DEFAULT 'PRODUCTION',
    sequence_order INTEGER DEFAULT 1,
    seq_order INTEGER DEFAULT 1,
    allowed_loss_pct NUMERIC(6,2) DEFAULT 1.0,
    dust_ratio NUMERIC(6,2) DEFAULT 0,
    requires_qc BOOLEAN DEFAULT FALSE,
    allow_metal_issue BOOLEAN NOT NULL DEFAULT TRUE,
    allow_stone_issue BOOLEAN NOT NULL DEFAULT FALSE,
    approval_required BOOLEAN NOT NULL DEFAULT FALSE,
    labour_mode VARCHAR(20) NOT NULL DEFAULT 'PER_PIECE',
    default_labour_rate NUMERIC(12,2) DEFAULT 0,
    labour_per VARCHAR(30) DEFAULT 'PCS',
    labour_exp_account VARCHAR(150) DEFAULT '',
    hod_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    effective_from DATE,
    effective_to DATE,
    metal_loss_rules JSONB DEFAULT '[]'::jsonb,
    worker_rate_cards JSONB DEFAULT '[]'::jsonb,
    checklist_items JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (shop_id, code)
);

CREATE TABLE IF NOT EXISTS production_sku_boms (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE,
    inventory_item_id VARCHAR(36),
    sku VARCHAR(80) NOT NULL,
    item_name VARCHAR(180),
    design_no VARCHAR(80),
    collection VARCHAR(120),
    metal VARCHAR(60) DEFAULT 'Gold',
    fineness VARCHAR(40) DEFAULT '22K (916)',
    color VARCHAR(40) DEFAULT 'Yellow',
    size VARCHAR(40),
    gross_wt NUMERIC(12,3) DEFAULT 0,
    net_wt NUMERIC(12,3) DEFAULT 0,
    comp_wt NUMERIC(12,3) DEFAULT 0,
    fine_wt NUMERIC(12,3) DEFAULT 0,
    wastage_pct NUMERIC(5,2) DEFAULT 0,
    labour_rate NUMERIC(12,2) DEFAULT 0,
    category VARCHAR(80),
    default_process_ids JSONB DEFAULT '[]'::jsonb,
    stone_bom JSONB DEFAULT '[]'::jsonb,
    component_bom JSONB DEFAULT '[]'::jsonb,
    source_design_request_id VARCHAR(36),
    npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (shop_id, sku)
);

CREATE TABLE IF NOT EXISTS production_orders (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE,
    order_no VARCHAR(40) NOT NULL,
    order_date DATE DEFAULT CURRENT_DATE,
    order_type VARCHAR(40) DEFAULT 'Client Order',
    client_name VARCHAR(150),
    ref_no VARCHAR(80),
    del_date DATE,
    prod_date DATE,
    remarks TEXT,
    status VARCHAR(40) DEFAULT 'PENDING',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS production_order_items (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    order_id VARCHAR(36) NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    sku VARCHAR(80) NOT NULL,
    item_name VARCHAR(180),
    metal VARCHAR(60),
    fineness VARCHAR(40),
    color VARCHAR(40),
    size VARCHAR(40),
    gross_wt NUMERIC(12,3) DEFAULT 0,
    net_wt NUMERIC(12,3) DEFAULT 0,
    pcs INTEGER DEFAULT 1,
    assigned_pcs INTEGER DEFAULT 0,
    order_remarks TEXT,
    stone_bom JSONB DEFAULT '[]'::jsonb,
    component_bom JSONB DEFAULT '[]'::jsonb,
    npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS production_jobs (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE,
    job_no VARCHAR(40) NOT NULL,
    order_id VARCHAR(36) REFERENCES production_orders(id) ON DELETE SET NULL,
    order_item_id VARCHAR(36),
    order_no VARCHAR(40),
    order_date DATE,
    client_name VARCHAR(150),
    ref_no VARCHAR(80),
    sku VARCHAR(80),
    item_name VARCHAR(180),
    metal VARCHAR(60),
    color VARCHAR(40),
    size VARCHAR(40),
    ord_pcs INTEGER DEFAULT 1,
    job_pcs INTEGER DEFAULT 1,
    gross_wt NUMERIC(12,3) DEFAULT 0,
    net_wt NUMERIC(12,3) DEFAULT 0,
    is_repair BOOLEAN DEFAULT FALSE,
    process_sequence JSONB DEFAULT '[]'::jsonb,
    current_process_idx INTEGER DEFAULT 0,
    prod_date DATE DEFAULT CURRENT_DATE,
    del_date DATE,
    jlot_no VARCHAR(60),
    remarks TEXT,
    status VARCHAR(40) DEFAULT 'IN_PROGRESS',
    qc_status VARCHAR(30) DEFAULT 'PENDING',
    npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 1. Upgrade production_processes with tenant_id, seq_order, issue/approval flags, and labour_mode
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS seq_order INTEGER DEFAULT 1;
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS allow_metal_issue BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS allow_stone_issue BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS approval_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS labour_mode VARCHAR(20) NOT NULL DEFAULT 'PER_PIECE';
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS hod_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE production_processes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

DO $$
BEGIN
  UPDATE production_processes
  SET tenant_id = shop_id
  WHERE tenant_id IS NULL AND shop_id IS NOT NULL;

  UPDATE production_processes
  SET seq_order = COALESCE(sequence_order, 1)
  WHERE seq_order IS NULL OR seq_order <> COALESCE(sequence_order, 1);

  UPDATE production_processes
  SET approval_required = COALESCE(requires_qc, FALSE)
  WHERE approval_required = FALSE AND requires_qc = TRUE;

  UPDATE production_processes
  SET allow_stone_issue = TRUE
  WHERE UPPER(COALESCE(code, '')) IN ('ST', 'SET', 'SETTING', 'BG', 'QC')
    AND allow_stone_issue = FALSE;

  UPDATE production_processes
  SET labour_mode = CASE
    WHEN UPPER(COALESCE(labour_per, '')) IN ('GROSS_WT', 'GWT') THEN 'GROSS_WT'
    WHEN UPPER(COALESCE(labour_per, '')) IN ('NET_WT', 'MWT') THEN 'NET_WT'
    ELSE 'PER_PIECE'
  END
  WHERE labour_mode IS NULL OR labour_mode NOT IN ('PER_PIECE', 'GROSS_WT', 'NET_WT');
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_prod_processes_labour_mode') THEN
    ALTER TABLE production_processes
      ADD CONSTRAINT chk_prod_processes_labour_mode
      CHECK (labour_mode IN ('PER_PIECE', 'GROSS_WT', 'NET_WT'));
  END IF;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

ALTER TABLE production_processes ALTER COLUMN tenant_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_prod_processes_tenant_seq ON production_processes (tenant_id, seq_order ASC, code ASC);

-- Keep tenant_id <-> shop_id & seq_order <-> sequence_order synced across legacy and new writers
CREATE OR REPLACE FUNCTION sync_production_process_aliases()
RETURNS TRIGGER AS $$
BEGIN
  NEW.tenant_id := COALESCE(NULLIF(NEW.tenant_id, ''), NEW.shop_id);
  NEW.shop_id := COALESCE(NULLIF(NEW.shop_id, ''), NEW.tenant_id);
  NEW.seq_order := COALESCE(NEW.seq_order, NEW.sequence_order, 1);
  NEW.sequence_order := COALESCE(NEW.sequence_order, NEW.seq_order, 1);
  NEW.labour_mode := CASE
    WHEN UPPER(COALESCE(NEW.labour_mode, '')) IN ('PER_PIECE', 'GROSS_WT', 'NET_WT') THEN UPPER(NEW.labour_mode)
    WHEN UPPER(COALESCE(NEW.labour_per, '')) IN ('GROSS_WT', 'GWT') THEN 'GROSS_WT'
    WHEN UPPER(COALESCE(NEW.labour_per, '')) IN ('NET_WT', 'MWT') THEN 'NET_WT'
    ELSE 'PER_PIECE'
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_production_process_aliases ON production_processes;
CREATE TRIGGER trg_sync_production_process_aliases
BEFORE INSERT OR UPDATE ON production_processes
FOR EACH ROW EXECUTE FUNCTION sync_production_process_aliases();

-- 2. End-to-End npd_request_id Traceability on SKU/BOM, Orders, Production Jobs & Job Cards
ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL;
UPDATE production_sku_boms SET tenant_id = shop_id WHERE tenant_id IS NULL AND shop_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sku_boms_tenant_npd ON production_sku_boms (tenant_id, npd_request_id) WHERE npd_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION sync_sku_bom_tenant_id()
RETURNS TRIGGER AS $$
BEGIN
  NEW.tenant_id := COALESCE(NULLIF(NEW.tenant_id, ''), NEW.shop_id);
  NEW.shop_id := COALESCE(NULLIF(NEW.shop_id, ''), NEW.tenant_id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_sku_bom_tenant_id ON production_sku_boms;
CREATE TRIGGER trg_sync_sku_bom_tenant_id
BEFORE INSERT OR UPDATE ON production_sku_boms
FOR EACH ROW EXECUTE FUNCTION sync_sku_bom_tenant_id();

ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE;
UPDATE production_orders SET tenant_id = shop_id WHERE tenant_id IS NULL AND shop_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_prod_orders_tenant ON production_orders (tenant_id, created_at DESC);

ALTER TABLE production_order_items ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL;

ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE production_jobs ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL;
UPDATE production_jobs SET tenant_id = shop_id WHERE tenant_id IS NULL AND shop_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_prod_jobs_tenant_npd ON production_jobs (tenant_id, npd_request_id) WHERE npd_request_id IS NOT NULL;

DO $$
BEGIN
  IF to_regclass('design_requests') IS NOT NULL THEN
    UPDATE production_sku_boms b
    SET npd_request_id = dr.npd_request_id
    FROM design_requests dr
    WHERE b.source_design_request_id = dr.id
      AND b.shop_id = dr.shop_id
      AND dr.npd_request_id IS NOT NULL
      AND b.npd_request_id IS NULL;
  END IF;

  UPDATE production_sku_boms b
  SET npd_request_id = nr.id
  FROM npd_requests nr
  WHERE nr.linked_sku_id = b.id
    AND nr.tenant_id = COALESCE(b.tenant_id, b.shop_id)
    AND b.npd_request_id IS NULL;
END $$;

-- 3. Job Cards Table (Upgrading existing job_cards compatibly with FMS + Stage Vouchers)
CREATE TABLE IF NOT EXISTS job_cards (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE,
    flow_run_id VARCHAR(80),
    job_card_no VARCHAR(40) NOT NULL,
    job_no VARCHAR(40),
    order_id VARCHAR(36) REFERENCES production_orders(id) ON DELETE SET NULL,
    order_item_id VARCHAR(36),
    production_job_id VARCHAR(36),
    order_no VARCHAR(60),
    sku_id VARCHAR(36),
    sku VARCHAR(80),
    design_no VARCHAR(80),
    npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL,
    qty_pcs INTEGER NOT NULL DEFAULT 1,
    target_pcs INTEGER DEFAULT 1,
    gross_wt NUMERIC(12,3) DEFAULT 0,
    net_wt NUMERIC(12,3) DEFAULT 0,
    metal_type VARCHAR(60) DEFAULT 'Gold',
    purity_touch VARCHAR(60) DEFAULT '22K (916)',
    allowed_loss_pct NUMERIC(5,2) DEFAULT 2.50,
    status VARCHAR(40) NOT NULL DEFAULT 'PENDING_ACCEPT',
    current_stage_id VARCHAR(36),
    current_hod_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    qc_status VARCHAR(30) DEFAULT 'PENDING',
    qc_by VARCHAR(120),
    qc_remarks TEXT,
    qc_photo_url TEXT,
    qc_at TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE job_cards ALTER COLUMN flow_run_id DROP NOT NULL;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(36) REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS job_no VARCHAR(40);
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS order_id VARCHAR(36) REFERENCES production_orders(id) ON DELETE SET NULL;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS order_item_id VARCHAR(36);
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS production_job_id VARCHAR(36);
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS sku_id VARCHAR(36);
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36) REFERENCES npd_requests(id) ON DELETE SET NULL;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS qty_pcs INTEGER NOT NULL DEFAULT 1;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS gross_wt NUMERIC(12,3) DEFAULT 0;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS net_wt NUMERIC(12,3) DEFAULT 0;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS status VARCHAR(40) NOT NULL DEFAULT 'PENDING_ACCEPT';
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS current_stage_id VARCHAR(36);
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS current_hod_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE job_cards ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

DO $$
DECLARE
  rec RECORD;
BEGIN
  UPDATE job_cards SET tenant_id = shop_id WHERE tenant_id IS NULL AND shop_id IS NOT NULL;
  UPDATE job_cards SET qty_pcs = GREATEST(1, COALESCE(target_pcs, 1)) WHERE qty_pcs IS NULL OR qty_pcs < 1;

  -- Backfill job_no from job_card_no while guaranteeing uniqueness per tenant
  UPDATE job_cards
  SET job_no = COALESCE(NULLIF(TRIM(job_no), ''), NULLIF(TRIM(job_card_no), ''), LEFT(id, 12))
  WHERE job_no IS NULL OR TRIM(job_no) = '';

  FOR rec IN (
    SELECT id, tenant_id, job_no,
           ROW_NUMBER() OVER (PARTITION BY tenant_id, job_no ORDER BY created_at ASC, id ASC) AS rn
    FROM job_cards
  ) LOOP
    IF rec.rn > 1 THEN
      UPDATE job_cards
      SET job_no = LEFT(rec.job_no || '-' || LEFT(rec.id, 4), 40)
      WHERE id = rec.id;
    END IF;
  END LOOP;

  -- Normalize legacy FMS/stage-voucher rows without workshop stages out of PENDING_ACCEPT
  UPDATE job_cards
  SET status = CASE WHEN UPPER(COALESCE(qc_status, '')) = 'PASS' THEN 'COMPLETED' ELSE 'IN_PROGRESS' END
  WHERE current_stage_id IS NULL
    AND status = 'PENDING_ACCEPT'
    AND flow_run_id IS NOT NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_job_cards_tenant_job_no')
     AND NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_job_cards_tenant_job_no') THEN
    ALTER TABLE job_cards
      ADD CONSTRAINT uq_job_cards_tenant_job_no UNIQUE (tenant_id, job_no);
  END IF;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_job_cards_status') THEN
    ALTER TABLE job_cards
      ADD CONSTRAINT chk_job_cards_status
      CHECK (status IN ('PENDING_ACCEPT', 'IN_PROGRESS', 'STAGE_APPROVAL_PENDING', 'COSTING_PENDING', 'COMPLETED'));
  END IF;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

ALTER TABLE job_cards ALTER COLUMN tenant_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_job_cards_tenant_status ON job_cards (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_cards_tenant_hod ON job_cards (tenant_id, current_hod_user_id) WHERE current_hod_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_job_cards_tenant_npd ON job_cards (tenant_id, npd_request_id) WHERE npd_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_job_cards_tenant_order ON job_cards (tenant_id, order_id) WHERE order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION sync_job_cards_aliases()
RETURNS TRIGGER AS $$
BEGIN
  NEW.tenant_id := COALESCE(NULLIF(NEW.tenant_id, ''), NEW.shop_id);
  NEW.shop_id := COALESCE(NULLIF(NEW.shop_id, ''), NEW.tenant_id);
  NEW.job_no := COALESCE(NULLIF(TRIM(NEW.job_no), ''), NULLIF(TRIM(NEW.job_card_no), ''), LEFT(NEW.id, 12));
  NEW.job_card_no := COALESCE(NULLIF(TRIM(NEW.job_card_no), ''), NEW.job_no);
  NEW.qty_pcs := COALESCE(NEW.qty_pcs, NEW.target_pcs, 1);
  NEW.target_pcs := COALESCE(NEW.target_pcs, NEW.qty_pcs, 1);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_job_cards_aliases ON job_cards;
CREATE TRIGGER trg_sync_job_cards_aliases
BEFORE INSERT OR UPDATE ON job_cards
FOR EACH ROW EXECUTE FUNCTION sync_job_cards_aliases();

-- 4. Job Card Stages (Handshake & WIP + Stage Approval + Labour Calc)
CREATE TABLE IF NOT EXISTS job_card_stages (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    job_card_id VARCHAR(36) NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
    process_id VARCHAR(36) NOT NULL REFERENCES production_processes(id) ON DELETE RESTRICT,
    seq_order INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_ACCEPT'
        CHECK (status IN ('PENDING_ACCEPT', 'ACCEPTED_WIP', 'ASSIGNED', 'APPROVAL_PENDING', 'COMPLETED')),
    accepted_by VARCHAR(60),
    accepted_at TIMESTAMP WITH TIME ZONE,
    assigned_worker_id VARCHAR(60),
    assigned_worker_name VARCHAR(180) DEFAULT '',
    labour_mode VARCHAR(20) NOT NULL DEFAULT 'PER_PIECE'
        CHECK (labour_mode IN ('PER_PIECE', 'GROSS_WT', 'NET_WT')),
    labour_rate NUMERIC(12,2) NOT NULL DEFAULT 0,
    labour_basis_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
    labour_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    approved_by VARCHAR(60),
    approved_at TIMESTAMP WITH TIME ZONE,
    notes TEXT DEFAULT '',
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_job_card_stages_seq UNIQUE (job_card_id, seq_order)
);

CREATE INDEX IF NOT EXISTS idx_jc_stages_tenant_status ON job_card_stages (tenant_id, status, job_card_id);
CREATE INDEX IF NOT EXISTS idx_jc_stages_tenant_process ON job_card_stages (tenant_id, process_id);
CREATE INDEX IF NOT EXISTS idx_jc_stages_worker ON job_card_stages (tenant_id, assigned_worker_id) WHERE assigned_worker_id IS NOT NULL;

-- 5. Process Locations (HOD Floor Locations per Process)
CREATE TABLE IF NOT EXISTS process_locations (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    process_id VARCHAR(36) NOT NULL REFERENCES production_processes(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    code VARCHAR(40) DEFAULT '',
    hod_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_process_locations_tenant_proc_name UNIQUE (tenant_id, process_id, name)
);

CREATE INDEX IF NOT EXISTS idx_proc_locations_tenant ON process_locations (tenant_id, process_id, is_active);

-- 6. Material Transfers (Handshake Gate Before Ledger Posting)
CREATE TABLE IF NOT EXISTS material_transfers (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    transfer_type VARCHAR(40) NOT NULL CHECK (transfer_type IN (
        'DIRECT_TO_JOB',
        'ISSUE_TO_LOCATION',
        'SUB_ISSUE_TO_WORKER',
        'WORKER_RETURN',
        'LOCATION_TO_JOB',
        'LOCATION_RETURN_MAIN'
    )),
    from_bucket VARCHAR(30) NOT NULL CHECK (from_bucket IN (
        'MAIN_INV', 'PROCESS_LOC', 'WORKER_WIP', 'JOB_CARD', 'FINISHED_FG'
    )),
    from_ref_id VARCHAR(80) NOT NULL DEFAULT '',
    to_bucket VARCHAR(30) NOT NULL CHECK (to_bucket IN (
        'MAIN_INV', 'PROCESS_LOC', 'WORKER_WIP', 'JOB_CARD', 'FINISHED_FG'
    )),
    to_ref_id VARCHAR(80) NOT NULL DEFAULT '',
    job_card_id VARCHAR(36) REFERENCES job_cards(id) ON DELETE SET NULL,
    process_location_id VARCHAR(36) REFERENCES process_locations(id) ON DELETE SET NULL,
    worker_id VARCHAR(60),
    worker_name VARCHAR(180) DEFAULT '',
    item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('METAL', 'COMPONENT', 'STONE')),
    item_id VARCHAR(80) NOT NULL,
    item_name VARCHAR(180) DEFAULT '',
    purity VARCHAR(60) NOT NULL DEFAULT '',
    qty NUMERIC(14,3) NOT NULL CHECK (qty > 0),
    unit VARCHAR(20) NOT NULL DEFAULT 'g',
    unit_value NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING_ACCEPT'
        CHECK (status IN ('PENDING_ACCEPT', 'ACCEPTED', 'REJECTED')),
    requested_by VARCHAR(60),
    accepted_by VARCHAR(60),
    accepted_at TIMESTAMP WITH TIME ZONE,
    notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mat_transfers_tenant_status ON material_transfers (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mat_transfers_tenant_job ON material_transfers (tenant_id, job_card_id) WHERE job_card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mat_transfers_tenant_loc ON material_transfers (tenant_id, process_location_id) WHERE process_location_id IS NOT NULL;

-- 7. Balanced Double-Entry Stock Ledger Entries
CREATE TABLE IF NOT EXISTS stock_ledger_entries (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    transfer_id VARCHAR(36) REFERENCES material_transfers(id) ON DELETE SET NULL,
    bucket_type VARCHAR(20) NOT NULL CHECK (bucket_type IN (
        'MAIN_INV', 'PROCESS_LOC', 'WORKER_WIP', 'JOB_CARD', 'FINISHED_FG'
    )),
    bucket_ref_id VARCHAR(80) NOT NULL DEFAULT '',
    job_card_id VARCHAR(36) REFERENCES job_cards(id) ON DELETE SET NULL,
    item_type VARCHAR(30) NOT NULL,
    item_id VARCHAR(80) NOT NULL DEFAULT '',
    purity VARCHAR(60) NOT NULL DEFAULT '',
    direction VARCHAR(10) NOT NULL CHECK (direction IN ('IN', 'OUT')),
    qty NUMERIC(14,3) NOT NULL CHECK (qty >= 0),
    unit VARCHAR(20) NOT NULL DEFAULT 'g',
    value_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_balance_key
    ON stock_ledger_entries (tenant_id, bucket_type, bucket_ref_id, item_type, item_id, purity);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_tenant_job
    ON stock_ledger_entries (tenant_id, job_card_id) WHERE job_card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stock_ledger_transfer
    ON stock_ledger_entries (tenant_id, transfer_id) WHERE transfer_id IS NOT NULL;

-- 8. Job Costing Headers (Costing Lock & Finished Inventory Posting)
CREATE TABLE IF NOT EXISTS job_costing_headers (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    job_card_id VARCHAR(36) NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
    metal_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    stone_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    component_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    labour_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    selling_price NUMERIC(14,2) NOT NULL DEFAULT 0,
    vault_location VARCHAR(40) NOT NULL DEFAULT 'MAIN_VAULT',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'POSTED')),
    stage_labour_breakdown JSONB DEFAULT '[]'::jsonb,
    notes TEXT DEFAULT '',
    posted_at TIMESTAMP WITH TIME ZONE,
    posted_by VARCHAR(60),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_job_costing_headers_tenant_job UNIQUE (tenant_id, job_card_id)
);

CREATE INDEX IF NOT EXISTS idx_job_costing_headers_tenant_status ON job_costing_headers (tenant_id, status);

-- 9. Live Purity & Location Balance View
CREATE OR REPLACE VIEW v_purity_location_balances AS
SELECT
    tenant_id,
    bucket_type,
    COALESCE(bucket_ref_id, '') AS bucket_ref_id,
    item_type,
    COALESCE(item_id, '') AS item_id,
    COALESCE(purity, '') AS purity,
    COALESCE(MAX(unit), '') AS unit,
    SUM(CASE WHEN direction = 'IN' THEN qty ELSE -qty END)::NUMERIC(14,3) AS balance_qty,
    SUM(CASE WHEN direction = 'IN' THEN value_amount ELSE -value_amount END)::NUMERIC(14,2) AS balance_value
FROM stock_ledger_entries
GROUP BY
    tenant_id,
    bucket_type,
    COALESCE(bucket_ref_id, ''),
    item_type,
    COALESCE(item_id, ''),
    COALESCE(purity, '');
