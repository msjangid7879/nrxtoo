import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserDecideMatrixStep,
  evaluateNpdApprovalTransition,
  matchesApproverRule,
  resolvePostDesignState,
  resolveSubmitCadState,
  resolveSubmitDesignState,
} from './npdApprovalEngine.js';
import { allocateNextNpdRequestCode, formatNpdRequestCode } from './npdSchema.js';
import { getNpdFieldPolicy, redactNpdCostingFields } from '../../utils/npdFieldPolicy.js';
import { isCustomDesignInquiryPayload, resolveClientIntakeNpdState } from './npdClientIntake.js';

describe('NPD Request Code Formatting & Tenant-Safe Sequence Allocation', () => {
  it('formats sequential numbers cleanly as REQ-001, REQ-002, REQ-1000', () => {
    assert.equal(formatNpdRequestCode(1), 'REQ-001');
    assert.equal(formatNpdRequestCode(9), 'REQ-009');
    assert.equal(formatNpdRequestCode(42), 'REQ-042');
    assert.equal(formatNpdRequestCode(1000), 'REQ-1000');
  });

  it('allocates sequential codes strictly scoped by tenant_id inside transaction', async () => {
    const tenantSeqs = new Map();
    const mockDbClient = {
      async query(sql, params) {
        assert.match(sql, /INSERT INTO npd_tenant_sequences/i);
        const tenantId = params[0];
        const next = (tenantSeqs.get(tenantId) || 0) + 1;
        tenantSeqs.set(tenantId, next);
        return { rows: [{ last_seq: next }] };
      },
    };

    const a1 = await allocateNextNpdRequestCode(mockDbClient, 'shop-a');
    const b1 = await allocateNextNpdRequestCode(mockDbClient, 'shop-b');
    const a2 = await allocateNextNpdRequestCode(mockDbClient, 'shop-a');

    assert.equal(a1.requestCode, 'REQ-001');
    assert.equal(b1.requestCode, 'REQ-001');
    assert.equal(a2.requestCode, 'REQ-002');
  });
});

describe('NPD Configurable Approval Engine (Zero Hardcoded Chain)', () => {
  it('auto-advances past DESIGN stage respecting cad_flow_mode when tenant has 0 active DESIGN rules', () => {
    const stoneFirst = resolveSubmitDesignState([], 'STONE_FIRST');
    assert.deepEqual(stoneFirst, {
      current_stage: 'STONE',
      current_step_order: null,
      status: 'PENDING_STONE',
    });

    const cadFirst = resolveSubmitDesignState([], 'CAD_FIRST');
    assert.deepEqual(cadFirst, {
      current_stage: 'CAD',
      current_step_order: null,
      status: 'CAD_IN_PROGRESS',
    });
  });

  it('auto-completes CAD approval when tenant configured 0 active CAD rules', () => {
    const res = resolveSubmitCadState([
      { stage: 'CAD', step_order: 1, approver_role_or_user: 'PRODUCTION_MANAGER', is_active: false },
    ]);
    assert.deepEqual(res, {
      current_stage: 'COMPLETED',
      current_step_order: null,
      status: 'APPROVED',
    });
  });

  it('walks custom multi-step DESIGN -> STONE_FIRST -> CAD chain including Production Manager Feasibility Check', () => {
    const rules = [
      { stage: 'DESIGN', step_order: 1, step_name: 'Merch Check', approver_role_or_user: 'MERCHANDISING', required: true, is_active: true },
      { stage: 'DESIGN', step_order: 2, step_name: 'Design Head', approver_role_or_user: 'DESIGNER', required: true, is_active: true },
      { stage: 'CAD', step_order: 1, step_name: 'CAD Lead Review', approver_role_or_user: 'CAD_DESIGNER', required: true, is_active: true },
      {
        stage: 'CAD',
        step_order: 2,
        step_name: 'Production Manager Feasibility Check',
        step_type: 'FEASIBILITY_CHECK',
        approver_role_or_user: 'PRODUCTION_MANAGER',
        required: true,
        is_active: true,
      },
    ];

    // 1. Submit to DESIGN
    let state = resolveSubmitDesignState(rules, 'STONE_FIRST');
    assert.equal(state.status, 'PENDING_DESIGN');
    assert.equal(state.current_step_order, 1);

    // 2. Step 1 approves -> DESIGN step 2
    let tx1 = evaluateNpdApprovalTransition({
      request: { ...state, cad_flow_mode: 'STONE_FIRST' },
      allTenantRules: rules,
      decision: 'APPROVED',
    });
    assert.equal(tx1.next_stage, 'DESIGN');
    assert.equal(tx1.next_step_order, 2);
    assert.equal(tx1.next_status, 'PENDING_DESIGN');

    // 3. Step 2 approves -> transitions to STONE stage because cad_flow_mode === STONE_FIRST
    let tx2 = evaluateNpdApprovalTransition({
      request: { current_stage: tx1.next_stage, current_step_order: tx1.next_step_order, status: tx1.next_status, cad_flow_mode: 'STONE_FIRST' },
      allTenantRules: rules,
      decision: 'APPROVED',
    });
    assert.equal(tx2.next_stage, 'STONE');
    assert.equal(tx2.next_status, 'PENDING_STONE');

    // 4. Submit CAD -> CAD step 1
    let cadState = resolveSubmitCadState(rules);
    assert.equal(cadState.status, 'PENDING_CAD');
    assert.equal(cadState.current_step_order, 1);

    // 5. CAD step 1 approves -> CAD step 2 (Production Manager Feasibility Check)
    let tx3 = evaluateNpdApprovalTransition({
      request: { ...cadState, cad_flow_mode: 'STONE_FIRST' },
      allTenantRules: rules,
      decision: 'APPROVED',
    });
    assert.equal(tx3.next_stage, 'CAD');
    assert.equal(tx3.next_step_order, 2);

    // 6. Production Manager approves step 2 -> APPROVED
    let tx4 = evaluateNpdApprovalTransition({
      request: { current_stage: tx3.next_stage, current_step_order: tx3.next_step_order, status: tx3.next_status, cad_flow_mode: 'STONE_FIRST' },
      allTenantRules: rules,
      decision: 'APPROVED',
    });
    assert.equal(tx4.next_stage, 'COMPLETED');
    assert.equal(tx4.next_status, 'APPROVED');
  });

  it('handles CHANGES_REQUESTED, REJECTED, and optional step skipping rules properly', () => {
    const rules = [
      { stage: 'CAD', step_order: 1, approver_role_or_user: 'PRODUCTION_MANAGER', required: false, is_active: true },
      { stage: 'CAD', step_order: 2, approver_role_or_user: 'ADMIN', required: true, is_active: true },
    ];

    const changes = evaluateNpdApprovalTransition({
      request: { current_stage: 'CAD', current_step_order: 1, status: 'PENDING_CAD', cad_flow_mode: 'CAD_FIRST' },
      allTenantRules: rules,
      decision: 'CHANGES_REQUESTED',
    });
    assert.equal(changes.next_status, 'CHANGES_REQUESTED');
    assert.equal(changes.next_stage, 'CAD');
    assert.equal(changes.next_step_order, null);

    const skipped = evaluateNpdApprovalTransition({
      request: { current_stage: 'CAD', current_step_order: 1, status: 'PENDING_CAD', cad_flow_mode: 'CAD_FIRST' },
      allTenantRules: rules,
      skipOptional: true,
    });
    assert.equal(skipped.recordedDecision, null);
    assert.equal(skipped.next_step_order, 2);

    assert.throws(
      () =>
        evaluateNpdApprovalTransition({
          request: { current_stage: 'CAD', current_step_order: 2, status: 'PENDING_CAD', cad_flow_mode: 'CAD_FIRST' },
          allTenantRules: rules,
          skipOptional: true,
        }),
      /Cannot skip a required approval step/
    );

    const rejected = evaluateNpdApprovalTransition({
      request: { current_stage: 'CAD', current_step_order: 2, status: 'PENDING_CAD', cad_flow_mode: 'CAD_FIRST' },
      allTenantRules: rules,
      decision: 'REJECTED',
    });
    assert.equal(rejected.next_status, 'REJECTED');
    assert.equal(rejected.next_stage, 'REJECTED');
  });

  it('matches approver rules strictly for role and USER:<id> targets', () => {
    const pmUser = { id: 'u-pm', user_id: 'pm_raj', role: 'SENIOR_HR', department: 'Production Manager' };
    const designerUser = { id: 'u-des', user_id: 'des_anita', role: 'STAFF', department: 'Designing' };

    const pmRule = { approver_role_or_user: 'PRODUCTION_MANAGER', is_active: true };
    const userRule = { approver_role_or_user: 'USER:u-des', is_active: true };

    assert.equal(matchesApproverRule(pmUser, pmRule), true);
    assert.equal(matchesApproverRule(designerUser, pmRule), false);
    assert.equal(matchesApproverRule(designerUser, userRule), true);
    assert.equal(matchesApproverRule(pmUser, userRule), false);

    assert.equal(canUserDecideMatrixStep(designerUser, pmRule, { allowAdminOverride: true }), false);
  });

  it('redacts raw costing & margin fields unless explicitly permitted by RBAC', () => {
    const record = {
      id: 'npd-1',
      request_code: 'REQ-001',
      raw_cost_estimate: 42500,
      target_margin_pct: 28,
    };

    const pmPolicy = getNpdFieldPolicy('PRODUCTION_MANAGER', 'CAD', 'PENDING_CAD');
    const redacted = redactNpdCostingFields(record, pmPolicy);
    assert.equal(redacted.raw_cost_estimate, null);
    assert.equal(redacted.target_margin_pct, null);
    assert.equal(redacted.costing_hidden, true);

    const permittedPolicy = getNpdFieldPolicy('PRODUCTION_MANAGER', 'CAD', 'PENDING_CAD', { canViewCosting: true });
    const visible = redactNpdCostingFields(record, permittedPolicy);
    assert.equal(visible.raw_cost_estimate, 42500);
    assert.equal(visible.target_margin_pct, 28);
  });

  it('resolves CAD_FIRST vs STONE_FIRST post-design states cleanly', () => {
    assert.equal(resolvePostDesignState('CAD_FIRST').status, 'CAD_IN_PROGRESS');
    assert.equal(resolvePostDesignState('STONE_FIRST').status, 'PENDING_STONE');
  });
});

describe('Client Portal Auto-Routing to NPD & Design Pipeline', () => {
  it('detects custom design inquiries from flag, subject, or reference images', () => {
    assert.equal(isCustomDesignInquiryPayload({ is_custom_design: true }), true);
    assert.equal(isCustomDesignInquiryPayload({ subject: 'Custom Design Request - Halo Ring' }), true);
    assert.equal(isCustomDesignInquiryPayload({ reference_image: 'data:image/png;base64,abc' }), true);
    assert.equal(isCustomDesignInquiryPayload({ reference_images: ['https://example.com/a.jpg'] }), true);
    assert.equal(isCustomDesignInquiryPayload({ subject: 'Store Hours', message: 'When are you open?' }), false);
  });

  it('routes Client Portal intake into PENDING_DESIGN when active DESIGN rules exist, else NEW queue', () => {
    const withRules = resolveClientIntakeNpdState([
      { stage: 'CAD', step_order: 1, is_active: true },
      { stage: 'DESIGN', step_order: 2, is_active: true },
      { stage: 'DESIGN', step_order: 1, is_active: true },
    ]);
    assert.deepEqual(withRules, {
      status: 'PENDING_DESIGN',
      current_stage: 'DESIGN',
      current_step_order: 1,
    });

    const withoutDesignRules = resolveClientIntakeNpdState([
      { stage: 'DESIGN', step_order: 1, is_active: false },
      { stage: 'CAD', step_order: 1, is_active: true },
    ]);
    assert.deepEqual(withoutDesignRules, {
      status: 'NEW',
      current_stage: 'DESIGN',
      current_step_order: null,
    });
  });
});
