import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getNpdFieldPolicy,
  hasExplicitNpdCostingRbac,
  normalizeNpdRole,
  redactNpdCostingFields,
} from './npdFieldPolicy.js';

describe('normalizeNpdRole', () => {
  it('resolves department, user_group, and role strings to canonical NPD department roles', () => {
    assert.equal(normalizeNpdRole('DESIGNER'), 'DESIGNER');
    assert.equal(normalizeNpdRole('MERCHANDISING'), 'MERCHANDISING');
    assert.equal(normalizeNpdRole('PRODUCTION_MANAGER'), 'PRODUCTION_MANAGER');
    assert.equal(normalizeNpdRole({ role: 'STAFF', department: 'Designing' }), 'DESIGNER');
    assert.equal(normalizeNpdRole({ role: 'STAFF', department: 'Merchandising' }), 'MERCHANDISING');
    assert.equal(normalizeNpdRole({ role: 'SENIOR_HR', department: 'Production Manager' }), 'PRODUCTION_MANAGER');
    assert.equal(normalizeNpdRole({ role: 'STAFF', department: 'CAD Dept' }), 'CAD_DESIGNER');
    assert.equal(normalizeNpdRole({ role: 'ADMIN' }), 'ADMIN');
  });
});

describe('getNpdFieldPolicy(role, stage, status)', () => {
  it('grants Designer creation, Reference/Corel media uploads, and status view while blocking stage approval & costing', () => {
    const draftPolicy = getNpdFieldPolicy('DESIGNER', 'DESIGN', 'DRAFT');
    assert.equal(draftPolicy.actions.canCreateRequest, true);
    assert.equal(draftPolicy.actions.canEditRequest, true);
    assert.equal(draftPolicy.actions.canSubmitDesignReview, true);
    assert.equal(draftPolicy.actions.canUploadMedia, true);
    assert.deepEqual(draftPolicy.editable.mediaUploadKinds, ['REFERENCE', 'COREL_SOURCE']);
    assert.equal(draftPolicy.visible.statusTimeline, true);
    assert.equal(draftPolicy.actions.canApproveStage, false);
    assert.equal(draftPolicy.editable.feasibility_notes, false);
    assert.equal(draftPolicy.visible.rawCosting, false);
    assert.equal(draftPolicy.visible.marginControls, false);

    const pendingPolicy = getNpdFieldPolicy('DESIGNER', 'DESIGN', 'PENDING_DESIGN');
    assert.equal(pendingPolicy.actions.canEditRequest, false);
    assert.equal(pendingPolicy.visible.statusTimeline, true);
    assert.equal(pendingPolicy.actions.canApproveStage, false);
  });

  it('grants Merchandising creation & REFERENCE uploads only (no COREL/CAD, no approvals, no costing)', () => {
    const merchPolicy = getNpdFieldPolicy('MERCHANDISING', 'DESIGN', 'DRAFT');
    assert.equal(merchPolicy.actions.canCreateRequest, true);
    assert.equal(merchPolicy.actions.canEditRequest, true);
    assert.deepEqual(merchPolicy.editable.mediaUploadKinds, ['REFERENCE']);
    assert.equal(merchPolicy.actions.canApproveStage, false);
    assert.equal(merchPolicy.editable.feasibility_notes, false);
    assert.equal(merchPolicy.visible.rawCosting, false);
    assert.equal(merchPolicy.visible.marginControls, false);
  });

  it('restricts Production Manager / Approvers strictly to assigned stage review & feasibility notes', () => {
    // Production Manager viewing DESIGN stage (not assigned)
    const pmDesign = getNpdFieldPolicy('PRODUCTION_MANAGER', 'DESIGN', 'PENDING_DESIGN');
    assert.equal(pmDesign.actions.canCreateRequest, false);
    assert.equal(pmDesign.actions.canEditRequest, false);
    assert.equal(pmDesign.actions.canUploadMedia, false);
    assert.deepEqual(pmDesign.editable.mediaUploadKinds, []);
    assert.equal(pmDesign.actions.canApproveStage, false);
    assert.equal(pmDesign.editable.feasibility_notes, false);
    assert.equal(pmDesign.visible.rawCosting, false);

    // Production Manager viewing CAD stage (assigned stage)
    const pmCad = getNpdFieldPolicy('PRODUCTION_MANAGER', 'CAD', 'PENDING_CAD');
    assert.equal(pmCad.actions.canCreateRequest, false);
    assert.equal(pmCad.actions.canEditRequest, false);
    assert.equal(pmCad.actions.canUploadMedia, false);
    assert.equal(pmCad.editable.title, false);
    assert.equal(pmCad.editable.cad_flow_mode, false);
    assert.equal(pmCad.actions.canApproveStage, true);
    assert.equal(pmCad.actions.canRejectStage, true);
    assert.equal(pmCad.actions.canRequestChanges, true);
    assert.equal(pmCad.editable.feasibility_notes, true);
    assert.equal(pmCad.visible.rawCosting, false);
    assert.equal(pmCad.visible.marginControls, false);

    // Generic Approver when explicitly NOT assigned to current step
    const unassignedApprover = getNpdFieldPolicy('APPROVER', 'CAD', 'PENDING_CAD', {
      isAssignedApprover: false,
    });
    assert.equal(unassignedApprover.actions.canApproveStage, false);
    assert.equal(unassignedApprover.editable.feasibility_notes, false);
  });

  it('restricts CAD Designer uploads to CAD modeling phase and blocks during STONE_FIRST pending stone', () => {
    const stonePending = getNpdFieldPolicy('CAD_DESIGNER', 'STONE', 'PENDING_STONE');
    assert.equal(stonePending.actions.canUploadMedia, false);
    assert.equal(stonePending.actions.canSubmitCadReview, false);

    const cadWip = getNpdFieldPolicy('CAD_DESIGNER', 'CAD', 'CAD_IN_PROGRESS');
    assert.equal(cadWip.actions.canUploadMedia, true);
    assert.deepEqual(cadWip.editable.mediaUploadKinds, ['CAD_3D', 'RENDER', 'REFERENCE']);
    assert.equal(cadWip.actions.canSubmitCadReview, true);
    assert.equal(cadWip.actions.canCreateRequest, false);
    assert.equal(cadWip.visible.rawCosting, false);
  });

  it('hides raw costing/margin unless explicitly permitted by tenant RBAC', () => {
    const standardDesigner = {
      role: 'STAFF',
      department: 'Designing',
      hide_costing: false,
      tab_permissions: { production: { flags: { npd_view_raw_costing: false } } },
    };
    assert.equal(hasExplicitNpdCostingRbac(standardDesigner), false);
    const p1 = getNpdFieldPolicy(standardDesigner, 'DESIGN', 'DRAFT');
    assert.equal(p1.visible.rawCosting, false);
    assert.equal(p1.visible.marginControls, false);

    const costingEnabledDesigner = {
      role: 'STAFF',
      department: 'Designing',
      hide_costing: false,
      hide_valuation: false,
      tab_permissions: { production: { flags: { npd_view_raw_costing: true } } },
    };
    assert.equal(hasExplicitNpdCostingRbac(costingEnabledDesigner), true);
    const p2 = getNpdFieldPolicy(costingEnabledDesigner, 'DESIGN', 'DRAFT');
    assert.equal(p2.visible.rawCosting, true);
    assert.equal(p2.visible.marginControls, true);

    const redacted = redactNpdCostingFields({ raw_cost_estimate: 1000, target_margin_pct: 25 }, standardDesigner);
    assert.equal(redacted.raw_cost_estimate, null);
    assert.equal(redacted.target_margin_pct, null);
  });

  it('treats NEW client intake queue status consistently with DRAFT for Designer/Merchandising intake', () => {
    const designerNew = getNpdFieldPolicy('DESIGNER', 'DESIGN', 'NEW');
    assert.equal(designerNew.actions.canEditRequest, true);
    assert.equal(designerNew.actions.canSubmitDesignReview, true);
    assert.equal(designerNew.actions.canUploadMedia, true);

    const pmNew = getNpdFieldPolicy('PRODUCTION_MANAGER', 'DESIGN', 'NEW');
    assert.equal(pmNew.actions.canEditRequest, false);
    assert.equal(pmNew.actions.canApproveStage, false);
  });
});
