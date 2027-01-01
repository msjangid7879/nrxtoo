-- NRXTOO Multi-Tenant Jewellery & Stones Suite
-- Database Schema for PostgreSQL

-- Enable UUID extension if available
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Platform Super Admins (Strictly isolated from shop users)
CREATE TABLE IF NOT EXISTS platform_users (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255),
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'PLATFORM_SUPER_ADMIN',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Shops / Multi-Tenant Entities
CREATE TABLE IF NOT EXISTS shops (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    tagline VARCHAR(255),
    logo_url TEXT,
    banner_url TEXT,
    address TEXT,
    phone VARCHAR(50),
    email VARCHAR(255),
    gstin VARCHAR(50),
    currency VARCHAR(10) DEFAULT 'INR',
    currency_symbol VARCHAR(10) DEFAULT '₹',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Enabled Modules per Shop
-- Modules: 'inventory', 'hr', 'accounting', 'ecommerce'
CREATE TABLE IF NOT EXISTS shop_modules (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    module_key VARCHAR(50) NOT NULL,
    module_name VARCHAR(100) NOT NULL,
    description TEXT,
    icon_name VARCHAR(50),
    is_enabled BOOLEAN DEFAULT TRUE,
    config JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_shop_module UNIQUE(shop_id, module_key)
);

-- 4. Shop Users with Unique user_id and Hierarchical Roles:
-- Roles: 'ADMIN', 'SENIOR_HR', 'JUNIOR_HR', 'STAFF'
-- hr_level: 'DIRECTOR', 'SENIOR', 'JUNIOR', 'NONE'
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    user_id VARCHAR(100) UNIQUE NOT NULL, -- Login identifier for everyone
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255),                  -- Collected during owner signup / staff profile
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,
    hr_level VARCHAR(50) DEFAULT 'STANDARD',
    permissions TEXT[] DEFAULT '{}',
    is_active BOOLEAN DEFAULT TRUE,
    phone VARCHAR(50),
    designation VARCHAR(100),
    last_login TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Inventory Items (Jewellery & Stones)
CREATE TABLE IF NOT EXISTS inventory_items (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    sku VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(50) NOT NULL, -- 'Jewellery' OR 'Stones'
    description TEXT,
    image_url TEXT,
    cost_price NUMERIC(14, 2) DEFAULT 0.00,
    selling_price NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    current_stock NUMERIC(10, 3) NOT NULL DEFAULT 0.000,
    minimum_stock NUMERIC(10, 3) DEFAULT 1.000,
    unit VARCHAR(20) DEFAULT 'pcs',
    status VARCHAR(50) DEFAULT 'IN_STOCK', -- 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'
    
    -- Dynamic Fields: Jewellery
    metal_type VARCHAR(100),       -- Gold, Silver, Platinum, Rose Gold
    purity VARCHAR(50),           -- 24K, 22K, 18K, 14K, 925, 950
    gross_weight NUMERIC(10, 3),   -- Grams
    net_weight NUMERIC(10, 3),     -- Grams
    stone_weight NUMERIC(10, 3),   -- Grams or Carats
    making_charges NUMERIC(12, 2), -- Flat fee or per gram
    huid_hallmark VARCHAR(100),    -- 6-character unique HUID alphanumeric code
    
    -- Dynamic Fields: Stones
    stone_type VARCHAR(100),       -- Diamond, Ruby, Blue Sapphire, Emerald, etc.
    shape_cut VARCHAR(100),        -- Round Brilliant, Princess, Cushion, Oval, etc.
    color VARCHAR(50),            -- D, E, F, G, H, or Fancy colors
    clarity VARCHAR(50),          -- FL, IF, VVS1, VVS2, VS1, VS2, SI1
    carat_weight NUMERIC(8, 3),    -- Weight in carats
    treatment_origin VARCHAR(255), -- Natural Unheated (Ceylon/Burma) or Lab Grown
    lab_certificate_no VARCHAR(100), -- GIA, IGI, SGL certificate number
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_shop_sku UNIQUE(shop_id, sku)
);

-- 6. Stock Purchases, Sales & Movements
CREATE TABLE IF NOT EXISTS stock_transactions (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    item_id VARCHAR(36) NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    transaction_type VARCHAR(20) NOT NULL, -- 'PURCHASE', 'SALE', 'ADJUSTMENT'
    quantity NUMERIC(10, 3) NOT NULL,
    unit_price NUMERIC(14, 2) NOT NULL,
    total_amount NUMERIC(14, 2) NOT NULL,
    party_name VARCHAR(255),               -- Supplier name or Customer name
    party_contact VARCHAR(100),            -- Phone number or email
    invoice_no VARCHAR(100),               -- Invoice/Voucher reference
    payment_method VARCHAR(50) DEFAULT 'CASH', -- Cash, Card, Bank Transfer, UPI
    notes TEXT,
    performed_by VARCHAR(36) REFERENCES users(id),
    transaction_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for optimal performance
CREATE INDEX IF NOT EXISTS idx_users_shop_id ON users(shop_id);
CREATE INDEX IF NOT EXISTS idx_users_user_id ON users(user_id);
CREATE INDEX IF NOT EXISTS idx_inventory_shop_id ON inventory_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_inventory_category ON inventory_items(category);
CREATE INDEX IF NOT EXISTS idx_inventory_status ON inventory_items(status);
CREATE INDEX IF NOT EXISTS idx_transactions_shop_id ON stock_transactions(shop_id);
CREATE INDEX IF NOT EXISTS idx_transactions_item_id ON stock_transactions(item_id);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON stock_transactions(transaction_type);

-- 7. Flow Chart Management (FMS): Custom Flows, Steps with Branching, Runs & Logs
CREATE TABLE IF NOT EXISTS fms_flows (
    id VARCHAR(64) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) DEFAULT 'Custom',
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_by VARCHAR(36),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fms_steps (
    id VARCHAR(64) PRIMARY KEY,
    flow_id VARCHAR(64) NOT NULL REFERENCES fms_flows(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    owner_name VARCHAR(255),
    owner_role VARCHAR(100) DEFAULT 'STAFF',
    sla_hours INTEGER DEFAULT 24,
    step_type VARCHAR(50) DEFAULT 'STANDARD',
    branches JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fms_runs (
    id VARCHAR(64) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    flow_id VARCHAR(64) NOT NULL REFERENCES fms_flows(id) ON DELETE CASCADE,
    record_ref VARCHAR(150) NOT NULL,
    record_title VARCHAR(255) NOT NULL,
    client_or_party VARCHAR(255),
    current_step_id VARCHAR(64),
    status VARCHAR(50) NOT NULL DEFAULT 'IN_PROGRESS',
    started_by VARCHAR(36),
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fms_run_logs (
    id VARCHAR(64) PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL REFERENCES fms_runs(id) ON DELETE CASCADE,
    from_step_id VARCHAR(64),
    from_step_title VARCHAR(255),
    to_step_id VARCHAR(64),
    to_step_title VARCHAR(255),
    outcome_label VARCHAR(150) NOT NULL,
    outcome_type VARCHAR(50) DEFAULT 'PROCEED',
    notes TEXT,
    defects_count INTEGER DEFAULT 0,
    performed_by_name VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_fms_flows_shop_id ON fms_flows(shop_id);
CREATE INDEX IF NOT EXISTS idx_fms_steps_flow_id ON fms_steps(flow_id);
CREATE INDEX IF NOT EXISTS idx_fms_runs_shop_id ON fms_runs(shop_id);
CREATE INDEX IF NOT EXISTS idx_fms_runs_flow_id ON fms_runs(flow_id);
CREATE INDEX IF NOT EXISTS idx_fms_run_logs_run_id ON fms_run_logs(run_id);

-- 8. Manufacturing & NPD (Part A1): Multi-Tenant NPD Requests, Versioned Media & Approval Matrix
CREATE TABLE IF NOT EXISTS npd_tenant_sequences (
    tenant_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
    last_seq INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS npd_requests (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    request_code VARCHAR(40) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    source_type VARCHAR(20) NOT NULL DEFAULT 'IN_HOUSE' CHECK (source_type IN ('CLIENT', 'IN_HOUSE')),
    status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
    current_stage VARCHAR(30) NOT NULL DEFAULT 'DESIGN',
    current_step_order INTEGER,
    cad_flow_mode VARCHAR(20) NOT NULL DEFAULT 'CAD_FIRST' CHECK (cad_flow_mode IN ('STONE_FIRST', 'CAD_FIRST')),
    linked_sku_id VARCHAR(36),
    linked_order_id VARCHAR(36),
    client_code VARCHAR(60) DEFAULT '',
    category VARCHAR(80) DEFAULT 'Jewellery',
    metal_type VARCHAR(80) DEFAULT '',
    purity VARCHAR(50) DEFAULT '',
    priority VARCHAR(20) DEFAULT 'NORMAL',
    target_due_date DATE,
    design_notes TEXT DEFAULT '',
    stone_notes TEXT DEFAULT '',
    cad_notes TEXT DEFAULT '',
    feasibility_notes TEXT DEFAULT '',
    raw_cost_estimate NUMERIC(14, 2),
    target_margin_pct NUMERIC(6, 2),
    created_by VARCHAR(80) NOT NULL,
    created_by_id VARCHAR(80),
    created_by_name VARCHAR(180),
    updated_by_id VARCHAR(80),
    updated_by_name VARCHAR(180),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_npd_requests_tenant_code UNIQUE (tenant_id, request_code)
);

CREATE TABLE IF NOT EXISTS npd_request_media (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    request_id VARCHAR(36) NOT NULL REFERENCES npd_requests(id) ON DELETE CASCADE,
    kind VARCHAR(30) NOT NULL CHECK (kind IN ('REFERENCE', 'COREL_SOURCE', 'CAD_3D', 'RENDER')),
    storage_provider VARCHAR(40) NOT NULL DEFAULT 'LOCAL_DEV',
    file_url TEXT NOT NULL,
    drive_file_id VARCHAR(255),
    file_name VARCHAR(255) DEFAULT '',
    mime_type VARCHAR(120) DEFAULT '',
    size_bytes BIGINT DEFAULT 0,
    version_no INTEGER NOT NULL DEFAULT 1 CHECK (version_no >= 1),
    notes TEXT DEFAULT '',
    uploaded_by VARCHAR(80),
    created_by_id VARCHAR(80),
    created_by_name VARCHAR(180),
    updated_by_id VARCHAR(80),
    updated_by_name VARCHAR(180),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_npd_media_req_kind_ver UNIQUE (request_id, kind, version_no)
);

CREATE TABLE IF NOT EXISTS npd_approval_matrix_rules (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    stage VARCHAR(20) NOT NULL CHECK (stage IN ('DESIGN', 'CAD')),
    step_order INTEGER NOT NULL CHECK (step_order >= 1),
    step_name VARCHAR(150) NOT NULL DEFAULT '',
    step_type VARCHAR(40) NOT NULL DEFAULT 'APPROVAL',
    approver_role_or_user VARCHAR(120) NOT NULL,
    required BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_id VARCHAR(80),
    created_by_name VARCHAR(180),
    updated_by_id VARCHAR(80),
    updated_by_name VARCHAR(180),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_npd_matrix_tenant_stage_step UNIQUE (tenant_id, stage, step_order)
);

CREATE TABLE IF NOT EXISTS npd_approval_actions (
    id VARCHAR(36) PRIMARY KEY,
    tenant_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    request_id VARCHAR(36) NOT NULL REFERENCES npd_requests(id) ON DELETE CASCADE,
    stage VARCHAR(20) NOT NULL CHECK (stage IN ('DESIGN', 'CAD')),
    step_order INTEGER NOT NULL,
    actor_id VARCHAR(80) NOT NULL,
    actor_name VARCHAR(180) DEFAULT '',
    actor_role VARCHAR(80) DEFAULT '',
    decision VARCHAR(30) NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED', 'CHANGES_REQUESTED')),
    feasibility_notes TEXT DEFAULT '',
    created_by_id VARCHAR(80),
    created_by_name VARCHAR(180),
    updated_by_id VARCHAR(80),
    updated_by_name VARCHAR(180),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_npd_requests_tenant_status ON npd_requests(tenant_id, status, current_stage, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_npd_media_req_kind ON npd_request_media(tenant_id, request_id, kind, version_no DESC);
CREATE INDEX IF NOT EXISTS idx_npd_matrix_tenant_stage ON npd_approval_matrix_rules(tenant_id, stage, step_order ASC);
CREATE INDEX IF NOT EXISTS idx_npd_actions_req ON npd_approval_actions(tenant_id, request_id, created_at ASC);

-- 8. HR Biometric Devices, Matching Rules & Punch Stream (Multi-Company Isolated)
CREATE TABLE IF NOT EXISTS biometric_devices (
    id SERIAL PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    device_name VARCHAR(150) NOT NULL,
    brand VARCHAR(80) NOT NULL,
    model VARCHAR(120) DEFAULT '',
    ip_or_serial VARCHAR(150) NOT NULL,
    device_type VARCHAR(40) NOT NULL DEFAULT 'Fingerprint',
    status VARCHAR(40) NOT NULL DEFAULT 'Live Syncing',
    last_sync_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(company_id, ip_or_serial)
);

CREATE TABLE IF NOT EXISTS hr_biometric_settings (
    company_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
    auto_match_employee_id BOOLEAN NOT NULL DEFAULT TRUE,
    auto_sync_attendance_payroll BOOLEAN NOT NULL DEFAULT TRUE,
    send_whatsapp_app_notification BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS biometric_punch_logs (
    id SERIAL PRIMARY KEY,
    company_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    device_id INTEGER REFERENCES biometric_devices(id) ON DELETE SET NULL,
    device_serial VARCHAR(150) DEFAULT '',
    employee_biometric_id VARCHAR(100) NOT NULL,
    staff_key VARCHAR(80) DEFAULT NULL,
    staff_name VARCHAR(150) DEFAULT '',
    punch_time TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    punch_type VARCHAR(30) DEFAULT 'AUTO',
    matched BOOLEAN NOT NULL DEFAULT FALSE,
    match_note TEXT DEFAULT '',
    raw_payload JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_biometric_devices_company ON biometric_devices(company_id);
CREATE INDEX IF NOT EXISTS idx_biometric_punch_logs_company_time ON biometric_punch_logs(company_id, punch_time DESC);
