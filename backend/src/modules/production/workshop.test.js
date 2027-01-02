import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDoubleEntryLedgerRows,
  computeWorkshopJobCosting,
  isStageCountedInHodWip,
  normalizeLabourMode,
  resolveStageAcceptTransition,
  resolveStageApprovalTransition,
  resolveStageAssignTransition,
  resolveStageCompleteTransition,
  resolveTransferBuckets,
  validateProcessIssuePermission,
} from './workshopEngine.js';
import { checkTabPermission, normalizeMatrixWithRegistry } from '../../config/modulePermissionsConfig.js';

test('Workshop Engine: Stage 1 PENDING_ACCEPT is excluded from HOD WIP until accepted', () => {
  assert.equal(isStageCountedInHodWip('PENDING_ACCEPT'), false);
  assert.equal(isStageCountedInHodWip('COMPLETED'), false);
  assert.equal(isStageCountedInHodWip('ACCEPTED_WIP'), true);
  assert.equal(isStageCountedInHodWip('ASSIGNED'), true);
  assert.equal(isStageCountedInHodWip('APPROVAL_PENDING'), true);

  const stage1 = { id: 'st-1', status: 'PENDING_ACCEPT', seq_order: 1 };
  const jobCard = { id: 'jc-1', current_stage_id: 'st-1', status: 'PENDING_ACCEPT' };

  assert.throws(
    () => resolveStageAssignTransition({ stage: stage1, workerId: 'wk-1' }),
    (err) => err.statusCode === 409
  );

  const accepted = resolveStageAcceptTransition({ jobCard, stage: stage1, actorId: 'hod-1' });
  assert.equal(accepted.nextStageStatus, 'ACCEPTED_WIP');
  assert.equal(accepted.nextJobStatus, 'IN_PROGRESS');

  const assigned = resolveStageAssignTransition({
    stage: { ...stage1, status: accepted.nextStageStatus },
    workerId: 'wk-1',
  });
  assert.equal(assigned.nextStageStatus, 'ASSIGNED');
  assert.equal(assigned.assignedWorkerId, 'wk-1');
});

test('Workshop Engine: approval_required gates stage completion through APPROVAL_PENDING before next stage or COSTING_PENDING', () => {
  const stage1 = { id: 'st-1', seq_order: 1, process_id: 'p-1', status: 'ASSIGNED', assigned_worker_id: 'wk-1' };
  const stage2 = { id: 'st-2', seq_order: 2, process_id: 'p-2', status: 'PENDING_ACCEPT' };
  const jc = { id: 'jc-1', current_stage_id: 'st-1', status: 'IN_PROGRESS' };

  // Process with approval_required = true stops at APPROVAL_PENDING
  const gated = resolveStageCompleteTransition({
    jobCard: jc,
    stages: [stage1, stage2],
    currentStage: stage1,
    processMeta: { approval_required: true },
  });
  assert.equal(gated.requiresApproval, true);
  assert.equal(gated.nextCurrentStageStatus, 'APPROVAL_PENDING');
  assert.equal(gated.nextJobStatus, 'STAGE_APPROVAL_PENDING');

  // Reject sends back to ASSIGNED / ACCEPTED_WIP
  const rejected = resolveStageApprovalTransition({
    jobCard: { ...jc, status: 'STAGE_APPROVAL_PENDING' },
    stages: [stage1, stage2],
    currentStage: { ...stage1, status: 'APPROVAL_PENDING' },
    decision: 'REJECTED',
  });
  assert.equal(rejected.nextCurrentStageStatus, 'ASSIGNED');
  assert.equal(rejected.nextJobStatus, 'IN_PROGRESS');

  // Approve advances Stage 2 into PENDING_ACCEPT
  const approved = resolveStageApprovalTransition({
    jobCard: { ...jc, status: 'STAGE_APPROVAL_PENDING' },
    stages: [stage1, stage2],
    currentStage: { ...stage1, status: 'APPROVAL_PENDING' },
    decision: 'APPROVED',
  });
  assert.equal(approved.nextCurrentStageStatus, 'COMPLETED');
  assert.equal(approved.nextStageId, 'st-2');
  assert.equal(approved.nextJobStatus, 'PENDING_ACCEPT');

  // Completing final stage moves job card to COSTING_PENDING
  const finalDone = resolveStageCompleteTransition({
    jobCard: { id: 'jc-1', current_stage_id: 'st-2', status: 'IN_PROGRESS' },
    stages: [{ ...stage1, status: 'COMPLETED' }, { ...stage2, status: 'ACCEPTED_WIP' }],
    currentStage: { ...stage2, status: 'ACCEPTED_WIP' },
    processMeta: { approval_required: false },
  });
  assert.equal(finalDone.isFinalStage, true);
  assert.equal(finalDone.nextJobStatus, 'COSTING_PENDING');
});

test('Workshop Engine: Process Master issue permission checkboxes enforce metal/component vs stone isolation', () => {
  assert.throws(
    () =>
      validateProcessIssuePermission({
        transferType: 'DIRECT_TO_JOB',
        itemType: 'STONE',
        processMeta: { code: 'CA', allow_metal_issue: true, allow_stone_issue: false },
      }),
    (err) => err.statusCode === 403
  );

  assert.throws(
    () =>
      validateProcessIssuePermission({
        transferType: 'LOCATION_TO_JOB',
        itemType: 'METAL',
        processMeta: { code: 'QC', allow_metal_issue: false, allow_stone_issue: true },
      }),
    (err) => err.statusCode === 403
  );

  assert.equal(
    validateProcessIssuePermission({
      transferType: 'LOCATION_TO_JOB',
      itemType: 'STONE',
      processMeta: { code: 'ST', allow_metal_issue: false, allow_stone_issue: true },
    }),
    true
  );
});

test('Workshop Engine: All 6 material transfer types resolve buckets & emit balanced OUT/IN double-entry rows', () => {
  const b1 = resolveTransferBuckets({ transferType: 'DIRECT_TO_JOB', fromRefId: 'VAULT-1', jobCardId: 'jc-1' });
  assert.deepEqual(b1, { from_bucket: 'MAIN_INV', from_ref_id: 'VAULT-1', to_bucket: 'JOB_CARD', to_ref_id: 'jc-1' });

  const b2 = resolveTransferBuckets({ transferType: 'ISSUE_TO_LOCATION', processLocationId: 'loc-1' });
  assert.deepEqual(b2, { from_bucket: 'MAIN_INV', from_ref_id: 'MAIN_VAULT', to_bucket: 'PROCESS_LOC', to_ref_id: 'loc-1' });

  const b3 = resolveTransferBuckets({ transferType: 'SUB_ISSUE_TO_WORKER', processLocationId: 'loc-1', workerId: 'wk-1' });
  assert.deepEqual(b3, { from_bucket: 'PROCESS_LOC', from_ref_id: 'loc-1', to_bucket: 'WORKER_WIP', to_ref_id: 'wk-1' });

  const b4 = resolveTransferBuckets({ transferType: 'WORKER_RETURN', processLocationId: 'loc-1', workerId: 'wk-1' });
  assert.deepEqual(b4, { from_bucket: 'WORKER_WIP', from_ref_id: 'wk-1', to_bucket: 'PROCESS_LOC', to_ref_id: 'loc-1' });

  const b5 = resolveTransferBuckets({ transferType: 'LOCATION_TO_JOB', processLocationId: 'loc-1', jobCardId: 'jc-1' });
  assert.deepEqual(b5, { from_bucket: 'PROCESS_LOC', from_ref_id: 'loc-1', to_bucket: 'JOB_CARD', to_ref_id: 'jc-1' });

  const b6 = resolveTransferBuckets({ transferType: 'LOCATION_RETURN_MAIN', processLocationId: 'loc-1', toRefId: 'VAULT-1' });
  assert.deepEqual(b6, { from_bucket: 'PROCESS_LOC', from_ref_id: 'loc-1', to_bucket: 'MAIN_INV', to_ref_id: 'VAULT-1' });

  const { outRow, inRow } = buildDoubleEntryLedgerRows({
    transfer: {
      id: 'tr-1',
      tenant_id: 'shop-1',
      ...b5,
      job_card_id: 'jc-1',
      item_type: 'METAL',
      item_id: 'inv-22k',
      purity: '22K',
      qty: 12.5,
      unit: 'g',
      unit_value: 7000,
    },
  });
  assert.equal(outRow.direction, 'OUT');
  assert.equal(inRow.direction, 'IN');
  assert.equal(outRow.bucket_type, 'PROCESS_LOC');
  assert.equal(inRow.bucket_type, 'JOB_CARD');
  assert.equal(outRow.qty, 12.5);
  assert.equal(inRow.qty, 12.5);
  assert.equal(outRow.value_amount, 87500);
  assert.equal(inRow.value_amount, 87500);
});

test('Workshop Engine: Costing computes per-stage labour by PER_PIECE, GROSS_WT, NET_WT + materials', () => {
  assert.equal(normalizeLabourMode(null, 'GWT'), 'GROSS_WT');
  assert.equal(normalizeLabourMode(null, 'MWT'), 'NET_WT');

  const procs = new Map([
    ['p1', { id: 'p1', code: 'CA', name: 'Casting', labour_mode: 'PER_PIECE', default_labour_rate: 200 }],
    ['p2', { id: 'p2', code: 'FL', name: 'Filing', labour_mode: 'NET_WT', default_labour_rate: 50 }],
    ['p3', { id: 'p3', code: 'FP', name: 'Polish', labour_mode: 'GROSS_WT', default_labour_rate: 25 }],
  ]);

  const costing = computeWorkshopJobCosting({
    jobCard: { id: 'jc-1', qty_pcs: 2, gross_wt: 15.0, net_wt: 10.0 },
    stages: [
      { id: 's1', process_id: 'p1', seq_order: 1 },
      { id: 's2', process_id: 'p2', seq_order: 2 },
      { id: 's3', process_id: 'p3', seq_order: 3 },
    ],
    processesById: procs,
    ledgerRows: [
      { bucket_type: 'JOB_CARD', item_type: 'METAL', direction: 'IN', qty: 10.0, value_amount: 70000 },
      { bucket_type: 'JOB_CARD', item_type: 'COMPONENT', direction: 'IN', qty: 2.0, value_amount: 14000 },
      { bucket_type: 'JOB_CARD', item_type: 'STONE', direction: 'IN', qty: 1.5, value_amount: 30000 },
    ],
  });

  // p1 PER_PIECE: 2 * 200 = 400
  // p2 NET_WT:    10 * 50 = 500
  // p3 GROSS_WT:  15 * 25 = 375
  // labour = 1275, metal = 70000, component = 14000, stone = 30000, total = 115275
  assert.equal(costing.labour_cost, 1275);
  assert.equal(costing.metal_cost, 70000);
  assert.equal(costing.component_cost, 14000);
  assert.equal(costing.stone_cost, 30000);
  assert.equal(costing.total_cost, 115275);
  assert.deepEqual(
    costing.stage_labour_breakdown.map((r) => ({ mode: r.labour_mode, basis: r.labour_basis_qty, amt: r.labour_amount })),
    [
      { mode: 'PER_PIECE', basis: 2, amt: 400 },
      { mode: 'NET_WT', basis: 10, amt: 500 },
      { mode: 'GROSS_WT', basis: 15, amt: 375 },
    ]
  );
});

test('RBAC Matrix: Legacy saved production.tabs.floor grants fallback access to handshake and location_ledger', () => {
  const legacyUser = {
    role: 'STAFF',
    tab_permissions: {
      production: {
        tabs: {
          floor: { read: true, create: true, update: true, delete: false },
        },
      },
    },
  };
  assert.equal(checkTabPermission({ user: legacyUser, moduleKey: 'production', tabKey: 'handshake', action: 'read' }), true);
  assert.equal(checkTabPermission({ user: legacyUser, moduleKey: 'production', tabKey: 'location_ledger', action: 'create' }), true);

  const normalized = normalizeMatrixWithRegistry(legacyUser.tab_permissions, 'STAFF');
  assert.equal(normalized.production.tabs.handshake.read, true);
  assert.equal(normalized.production.tabs.location_ledger.update, true);
});
