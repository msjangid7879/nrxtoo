-- NRXTOO Manufacturing & NPD (Part A1)
-- Multi-Tenant Schema Migration: NPD Requests, Media, Approval Matrix Rules & Actions

-- Tenant-safe sequential counter for REQ-001, REQ-002... per tenant
CREATE TABLE IF NOT EXISTS npd_tenant_sequences (
    tenant_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
    last_seq INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Core New Product Development (NPD) Requests scoped per tenant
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

CREATE INDEX IF NOT EXISTS idx_npd_requests_tenant_status
    ON npd_requests (tenant_id, status, current_stage, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_npd_requests_tenant_sku
    ON npd_requests (tenant_id, linked_sku_id)
    WHERE linked_sku_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_npd_requests_tenant_order
    ON npd_requests (tenant_id, linked_order_id)
    WHERE linked_order_id IS NOT NULL;

-- Versioned NPD Request Media (Reference, Corel Source, CAD 3D, Render)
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

CREATE INDEX IF NOT EXISTS idx_npd_media_req_kind
    ON npd_request_media (tenant_id, request_id, kind, version_no DESC);

-- Tenant-Configurable Approval Matrix Rules for DESIGN and CAD stages (no hardcoded chain)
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

CREATE INDEX IF NOT EXISTS idx_npd_matrix_tenant_stage
    ON npd_approval_matrix_rules (tenant_id, stage, step_order ASC);

-- Immutable Approval Action Audit History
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

CREATE INDEX IF NOT EXISTS idx_npd_actions_req
    ON npd_approval_actions (tenant_id, request_id, created_at ASC);
