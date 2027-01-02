import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApprovedDesignIndex,
  formatWeight,
  getDesignCatalogueCounts,
  getDesignMetalPurityLabel,
  isDesignApproved,
  isWeightVerified,
  parseFiniteNumber,
} from './designMasterHelpers.js';
import {
  computeDesignLifecycleStatus,
  ensureStoneCadStages,
  formatWeight as reexportedFormatWeight,
} from './designPipelineHelpers.js';

describe('parseFiniteNumber', () => {
  it('returns null for nullish, non-numeric, empty, boolean, and non-finite inputs', () => {
    for (const bad of [null, undefined, '', '   ', NaN, 'NaN', 'abc', Infinity, -Infinity, true, false, [], {}]) {
      assert.equal(parseFiniteNumber(bad), null, `Expected null for ${String(bad)}`);
    }
  });

  it('parses valid finite numbers and numeric strings', () => {
    assert.equal(parseFiniteNumber(0), 0);
    assert.equal(parseFiniteNumber('0.000'), 0);
    assert.equal(parseFiniteNumber(12.345), 12.345);
    assert.equal(parseFiniteNumber(' 42.5 '), 42.5);
  });
});

describe('formatWeight', () => {
  it('returns "—" for null, NaN, undefined, empty, negative, or non-numeric values', () => {
    for (const val of [null, undefined, NaN, 'NaN', '', '   ', 'invalid', Infinity, -Infinity, -0.5, [], {}, true]) {
      assert.equal(formatWeight(val), '—');
      assert.equal(formatWeight(val, { verified: true }), '—');
      assert.equal(formatWeight(val, true), '—');
    }
  });

  it('returns "—" for unpopulated zero values unless explicitly verified', () => {
    assert.equal(formatWeight(0), '—');
    assert.equal(formatWeight('0'), '—');
    assert.equal(formatWeight('0.00'), '—');
    assert.equal(formatWeight('0.000'), '—');
    assert.equal(formatWeight(0, { verified: false }), '—');
  });

  it('returns "0.00g" (or configured decimals) only when explicitly verified', () => {
    assert.equal(formatWeight(0, { verified: true }), '0.00g');
    assert.equal(formatWeight(0, true), '0.00g');
    assert.equal(formatWeight('0.000', { verified: true }), '0.00g');
    assert.equal(formatWeight(0, { verified: true, decimals: 3, spaceBeforeUnit: true }), '0.000 g');
  });

  it('formats positive weights cleanly', () => {
    assert.equal(formatWeight(12.5), '12.50g');
    assert.equal(formatWeight('54.126'), '54.13g');
    assert.equal(formatWeight(4.82, { decimals: 3, spaceBeforeUnit: true }), '4.820 g');
  });

  it('re-exports formatWeight from designPipelineHelpers.js', () => {
    assert.equal(reexportedFormatWeight, formatWeight);
  });
});

describe('isWeightVerified', () => {
  it('detects explicit weight verification flags', () => {
    assert.equal(isWeightVerified(null), false);
    assert.equal(isWeightVerified({ gross_wt: 0 }), false);
    assert.equal(isWeightVerified({ weight_verified: false }), false);
    assert.equal(isWeightVerified({ weight_verified: true }), true);
    assert.equal(isWeightVerified({ is_weight_verified: true }), true);
    assert.equal(isWeightVerified({ weights_verified: true }), true);
    assert.equal(isWeightVerified({ verified: true }), true);
    assert.equal(isWeightVerified({ gross_wt_verified: true }, 'gross_wt'), true);
    assert.equal(isWeightVerified({ gross_wt_verified: true }, 'net_wt'), false);
    assert.equal(isWeightVerified({ cost_breakdown_snapshot: { weight_verified: true } }), true);
  });
});

describe('getDesignMetalPurityLabel', () => {
  it('formats metal and purity without fabricating missing pieces', () => {
    assert.equal(getDesignMetalPurityLabel({ metal: 'Gold', fineness: '22K (916)' }), 'Gold • 22K (916)');
    assert.equal(getDesignMetalPurityLabel({ metal: 'Silver', fineness: '' }), 'Silver');
    assert.equal(getDesignMetalPurityLabel({ metal: '', fineness: '950 Platinum' }), '950 Platinum');
    assert.equal(getDesignMetalPurityLabel({ metal: '', fineness: '', category: 'Bangles' }), 'Bangles');
    assert.equal(getDesignMetalPurityLabel({}), 'Jewellery');
  });
});

describe('isDesignApproved and getDesignCatalogueCounts', () => {
  it('identifies approved designs from direct flags and linked design requests', () => {
    const requests = [
      { id: 'req-1', current_stage: 'APPROVED', status: 'APPROVED', resulting_sku: 'JWL-101' },
      { id: 'req-2', current_stage: 'CAD_DEPT', status: 'IN_PROGRESS', resulting_sku: 'JWL-102' },
    ];
    const { approvedRequestIds, approvedSkus } = buildApprovedDesignIndex(requests);

    assert.equal(isDesignApproved({ is_approved: true }, approvedRequestIds, approvedSkus), true);
    assert.equal(isDesignApproved({ approval_status: 'approved' }, approvedRequestIds, approvedSkus), true);
    assert.equal(isDesignApproved({ approved_at: '2026-01-01T00:00:00Z' }, approvedRequestIds, approvedSkus), true);
    assert.equal(isDesignApproved({ source_design_request_id: 'req-1' }, approvedRequestIds, approvedSkus), true);
    assert.equal(isDesignApproved({ sku: 'jwl-101' }, approvedRequestIds, approvedSkus), true);
    assert.equal(isDesignApproved({ source_design_request_id: 'req-2', sku: 'JWL-102' }, approvedRequestIds, approvedSkus), false);
  });

  it('computes showing, filtered, and approved counts accurately', () => {
    const designs = [
      { id: 'd1', sku: 'JWL-1', is_active: true, is_public: true, is_approved: true },
      { id: 'd2', sku: 'JWL-2', is_active: true, is_public: true, source_design_request_id: 'req-app' },
      { id: 'd3', sku: 'JWL-3', is_active: true, is_public: false },
      { id: 'd4', sku: 'JWL-4', is_active: false, is_public: true, is_approved: true },
    ];
    const designRequests = [{ id: 'req-app', current_stage: 'APPROVED', status: 'APPROVED' }];

    const filteredDesigns = designs.filter((d) => d.is_active && d.id !== 'd1');
    const shareTargetDesigns = filteredDesigns.filter((d) => d.is_public !== false);

    const counts = getDesignCatalogueCounts({
      designs,
      filteredDesigns,
      shareTargetDesigns,
      selectedIds: ['d2', 'd1'],
      designRequests,
    });

    assert.equal(counts.totalCount, 3);
    assert.equal(counts.showingCount, 2);
    assert.equal(counts.filteredCount, 2);
    assert.equal(counts.shareableCount, 1);
    assert.equal(counts.selectedCount, 1);
    assert.equal(counts.approvedCount, 1);
    assert.equal(counts.totalApprovedCount, 2);
  });
});

describe('Design Pipeline Lifecycle & Stone <-> CAD Loop Helpers', () => {
  it('computes auto lifecycle statuses SKU_BOM_PENDING -> ORDER_PENDING -> DONE', () => {
    assert.equal(computeDesignLifecycleStatus({ current_stage: 'CAD_DEPT', status: 'IN_PROGRESS' }), 'IN_PROGRESS');
    assert.equal(computeDesignLifecycleStatus({ current_stage: 'CAD_DEPT', status: 'REWORK' }), 'REWORK');
    assert.equal(computeDesignLifecycleStatus({ current_stage: 'APPROVED', status: 'APPROVED' }), 'SKU_BOM_PENDING');
    assert.equal(
      computeDesignLifecycleStatus({ current_stage: 'APPROVED', status: 'APPROVED', resulting_sku: 'JWL-REQ-001' }),
      'ORDER_PENDING'
    );
    assert.equal(
      computeDesignLifecycleStatus({
        current_stage: 'APPROVED',
        status: 'APPROVED',
        resulting_sku: 'JWL-REQ-001',
        linked_order_id: 'ord-1',
        linked_order_no: 105,
      }),
      'DONE'
    );
  });

  it('inserts STONE_DEPT cleanly before CAD_DEPT for Stone <-> CAD two-way loop', () => {
    assert.deepEqual(ensureStoneCadStages(['CAD_DEPT', 'APPROVAL'], true), [
      'STONE_DEPT',
      'CAD_DEPT',
      'APPROVAL',
    ]);
    assert.deepEqual(ensureStoneCadStages(['DESIGNER', 'STONE_DEPT', 'CAD_DEPT', 'APPROVAL'], true), [
      'DESIGNER',
      'STONE_DEPT',
      'CAD_DEPT',
      'APPROVAL',
    ]);
  });
});
