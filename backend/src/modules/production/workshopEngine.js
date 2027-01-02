/**
 * Pure domain state-machine, double-entry stock ledger builder,
 * issue permission guard, and per-stage labour/costing engine
 * for NRXTOO Workshop Control (Part B).
 */

export const JOB_CARD_STATUSES = [
  'PENDING_ACCEPT',
  'IN_PROGRESS',
  'STAGE_APPROVAL_PENDING',
  'COSTING_PENDING',
  'COMPLETED',
];

export const JOB_STAGE_STATUSES = [
  'PENDING_ACCEPT',
  'ACCEPTED_WIP',
  'ASSIGNED',
  'APPROVAL_PENDING',
  'COMPLETED',
];

export const TRANSFER_TYPES = [
  'DIRECT_TO_JOB',
  'ISSUE_TO_LOCATION',
  'SUB_ISSUE_TO_WORKER',
  'WORKER_RETURN',
  'LOCATION_TO_JOB',
  'LOCATION_RETURN_MAIN',
];

export const LEDGER_BUCKET_TYPES = [
  'MAIN_INV',
  'PROCESS_LOC',
  'WORKER_WIP',
  'JOB_CARD',
  'FINISHED_FG',
];

export const TRANSFER_ITEM_TYPES = ['METAL', 'COMPONENT', 'STONE'];

export const LABOUR_MODES = ['PER_PIECE', 'GROSS_WT', 'NET_WT'];

export function normalizeLabourMode(rawMode, legacyLabourPer = null) {
  const m = String(rawMode || '').trim().toUpperCase();
  if (LABOUR_MODES.includes(m)) return m;
  const legacy = String(legacyLabourPer || '').trim().toUpperCase();
  if (legacy === 'GROSS_WT' || legacy === 'GWT') return 'GROSS_WT';
  if (legacy === 'NET_WT' || legacy === 'MWT') return 'NET_WT';
  return 'PER_PIECE';
}

export function isStageCountedInHodWip(stageStatus) {
  const s = String(stageStatus || '').toUpperCase();
  return s === 'ACCEPTED_WIP' || s === 'ASSIGNED' || s === 'APPROVAL_PENDING';
}

export function resolveStageAcceptTransition({ jobCard, stage, actorId }) {
  if (!jobCard || !stage) {
    const err = new Error('Job card and stage are required.');
    err.statusCode = 400;
    throw err;
  }
  if (jobCard.current_stage_id && stage.id !== jobCard.current_stage_id) {
    const err = new Error('Only the active current stage can be accepted for this job card.');
    err.statusCode = 409;
    throw err;
  }
  if (String(stage.status || '').toUpperCase() !== 'PENDING_ACCEPT') {
    const err = new Error(`Stage cannot be accepted from status '${stage.status}'. Must be PENDING_ACCEPT.`);
    err.statusCode = 409;
    throw err;
  }
  return {
    nextStageStatus: 'ACCEPTED_WIP',
    nextJobStatus: 'IN_PROGRESS',
    acceptedBy: actorId || null,
  };
}

export function resolveStageAssignTransition({ stage, workerId }) {
  if (!stage) {
    const err = new Error('Stage not found.');
    err.statusCode = 404;
    throw err;
  }
  const cur = String(stage.status || '').toUpperCase();
  if (cur !== 'ACCEPTED_WIP' && cur !== 'ASSIGNED') {
    const err = new Error(
      `HOD must accept this stage first before assigning a worker (current status: '${cur}').`
    );
    err.statusCode = 409;
    throw err;
  }
  if (!workerId || !String(workerId).trim()) {
    const err = new Error('Worker ID is required to assign a stage.');
    err.statusCode = 400;
    throw err;
  }
  return {
    nextStageStatus: 'ASSIGNED',
    assignedWorkerId: String(workerId).trim(),
  };
}

function advanceAfterStageCompletion({ stages = [], currentStage }) {
  const sorted = [...stages].sort((a, b) => Number(a.seq_order || 0) - Number(b.seq_order || 0));
  const curSeq = Number(currentStage.seq_order || 0);
  const nextStage = sorted.find(
    (s) => s.id !== currentStage.id && Number(s.seq_order || 0) > curSeq && String(s.status || '').toUpperCase() !== 'COMPLETED'
  ) || null;

  if (nextStage) {
    return {
      isFinalStage: false,
      nextStageId: nextStage.id,
      nextStageStatus: 'PENDING_ACCEPT',
      nextJobStatus: 'PENDING_ACCEPT',
      nextProcessId: nextStage.process_id || null,
    };
  }
  return {
    isFinalStage: true,
    nextStageId: null,
    nextStageStatus: null,
    nextJobStatus: 'COSTING_PENDING',
    nextProcessId: null,
  };
}

export function resolveStageCompleteTransition({
  jobCard,
  stages = [],
  currentStage,
  processMeta = {},
}) {
  if (!jobCard || !currentStage) {
    const err = new Error('Job card and active stage are required.');
    err.statusCode = 400;
    throw err;
  }
  const cur = String(currentStage.status || '').toUpperCase();
  if (cur !== 'ACCEPTED_WIP' && cur !== 'ASSIGNED') {
    const err = new Error(
      `Stage must be ACCEPTED_WIP or ASSIGNED before completion (current status: '${cur}').`
    );
    err.statusCode = 409;
    throw err;
  }

  if (jobCard.current_stage_id && currentStage.id !== jobCard.current_stage_id) {
    const err = new Error('Stage is not the active stage on this job card.');
    err.statusCode = 409;
    throw err;
  }

  const requiresApproval = Boolean(processMeta?.approval_required);
  if (requiresApproval) {
    return {
      requiresApproval: true,
      nextCurrentStageStatus: 'APPROVAL_PENDING',
      nextJobStatus: 'STAGE_APPROVAL_PENDING',
      nextStageId: currentStage.id,
      isFinalStage: false,
      nextProcessId: currentStage.process_id || null,
    };
  }

  const advancement = advanceAfterStageCompletion({ stages, currentStage });
  return {
    requiresApproval: false,
    nextCurrentStageStatus: 'COMPLETED',
    ...advancement,
  };
}

export function resolveStageApprovalTransition({
  jobCard,
  stages = [],
  currentStage,
  decision = 'APPROVED',
}) {
  if (!jobCard || !currentStage) {
    const err = new Error('Job card and stage are required.');
    err.statusCode = 400;
    throw err;
  }
  const cur = String(currentStage.status || '').toUpperCase();
  if (cur !== 'APPROVAL_PENDING') {
    const err = new Error(`Stage is not awaiting approval (current status: '${cur}').`);
    err.statusCode = 409;
    throw err;
  }

  const cleanDecision = String(decision || '').trim().toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(cleanDecision)) {
    const err = new Error("Approval decision must be 'APPROVED' or 'REJECTED'.");
    err.statusCode = 400;
    throw err;
  }

  if (cleanDecision === 'REJECTED') {
    const backStatus = currentStage.assigned_worker_id ? 'ASSIGNED' : 'ACCEPTED_WIP';
    return {
      decision: 'REJECTED',
      nextCurrentStageStatus: backStatus,
      nextStageId: currentStage.id,
      nextJobStatus: 'IN_PROGRESS',
      isFinalStage: false,
      nextProcessId: currentStage.process_id || null,
    };
  }

  const advancement = advanceAfterStageCompletion({ stages, currentStage });
  return {
    decision: 'APPROVED',
    nextCurrentStageStatus: 'COMPLETED',
    ...advancement,
  };
}

/**
 * Validates item issuance against Process Master checkboxes:
 * - allow_metal_issue governs METAL & COMPONENT
 * - allow_stone_issue governs STONE
 */
export function validateProcessIssuePermission({ transferType, itemType, processMeta }) {
  const tType = String(transferType || '').toUpperCase();
  const iType = String(itemType || '').toUpperCase();
  if (!TRANSFER_TYPES.includes(tType)) {
    const err = new Error(`Unsupported transfer_type '${transferType}'.`);
    err.statusCode = 400;
    throw err;
  }
  if (!TRANSFER_ITEM_TYPES.includes(iType)) {
    const err = new Error(`Unsupported item_type '${itemType}'. Must be METAL, COMPONENT, or STONE.`);
    err.statusCode = 400;
    throw err;
  }

  const isIssueToWorkshop = ['DIRECT_TO_JOB', 'ISSUE_TO_LOCATION', 'LOCATION_TO_JOB'].includes(tType);
  if (!isIssueToWorkshop || !processMeta) return true;

  if ((iType === 'METAL' || iType === 'COMPONENT') && processMeta.allow_metal_issue === false) {
    const err = new Error(
      `Process '${processMeta.code || processMeta.name || 'Stage'}' does not allow Metal & Component issue.`
    );
    err.statusCode = 403;
    throw err;
  }
  if (iType === 'STONE' && processMeta.allow_stone_issue === false) {
    const err = new Error(
      `Process '${processMeta.code || processMeta.name || 'Stage'}' does not allow Stone / Diamond issue.`
    );
    err.statusCode = 403;
    throw err;
  }
  return true;
}

export function resolveTransferBuckets({
  transferType,
  fromRefId = '',
  toRefId = '',
  jobCardId = null,
  processLocationId = null,
  workerId = null,
  toBucketOverride = null,
}) {
  const t = String(transferType || '').toUpperCase();
  const mainRef = String(fromRefId || 'MAIN_VAULT').trim() || 'MAIN_VAULT';
  const locRef = String(processLocationId || toRefId || fromRefId || '').trim();
  const jobRef = String(jobCardId || toRefId || '').trim();
  const workRef = String(workerId || toRefId || fromRefId || '').trim();

  switch (t) {
    case 'DIRECT_TO_JOB':
      if (!jobRef) throw Object.assign(new Error('job_card_id is required for DIRECT_TO_JOB.'), { statusCode: 400 });
      return { from_bucket: 'MAIN_INV', from_ref_id: mainRef, to_bucket: 'JOB_CARD', to_ref_id: jobRef };

    case 'ISSUE_TO_LOCATION':
      if (!locRef) throw Object.assign(new Error('process_location_id is required for ISSUE_TO_LOCATION.'), { statusCode: 400 });
      return { from_bucket: 'MAIN_INV', from_ref_id: mainRef, to_bucket: 'PROCESS_LOC', to_ref_id: locRef };

    case 'SUB_ISSUE_TO_WORKER':
      if (!locRef || !workRef) {
        throw Object.assign(
          new Error('process_location_id and worker_id are required for SUB_ISSUE_TO_WORKER.'),
          { statusCode: 400 }
        );
      }
      return { from_bucket: 'PROCESS_LOC', from_ref_id: locRef, to_bucket: 'WORKER_WIP', to_ref_id: workRef };

    case 'WORKER_RETURN': {
      if (!workRef) throw Object.assign(new Error('worker_id is required for WORKER_RETURN.'), { statusCode: 400 });
      const targetBucket =
        String(toBucketOverride || '').toUpperCase() === 'JOB_CARD' && jobRef ? 'JOB_CARD' : 'PROCESS_LOC';
      const targetRef = targetBucket === 'JOB_CARD' ? jobRef : locRef;
      if (!targetRef) {
        throw Object.assign(
          new Error('process_location_id (or job_card_id for JOB_CARD return) is required for WORKER_RETURN.'),
          { statusCode: 400 }
        );
      }
      return { from_bucket: 'WORKER_WIP', from_ref_id: workRef, to_bucket: targetBucket, to_ref_id: targetRef };
    }

    case 'LOCATION_TO_JOB':
      if (!locRef || !jobRef) {
        throw Object.assign(
          new Error('process_location_id and job_card_id are required for LOCATION_TO_JOB.'),
          { statusCode: 400 }
        );
      }
      return { from_bucket: 'PROCESS_LOC', from_ref_id: locRef, to_bucket: 'JOB_CARD', to_ref_id: jobRef };

    case 'LOCATION_RETURN_MAIN':
      if (!locRef) {
        throw Object.assign(new Error('process_location_id is required for LOCATION_RETURN_MAIN.'), { statusCode: 400 });
      }
      return {
        from_bucket: 'PROCESS_LOC',
        from_ref_id: locRef,
        to_bucket: 'MAIN_INV',
        to_ref_id: String(toRefId || 'MAIN_VAULT').trim() || 'MAIN_VAULT',
      };

    default:
      throw Object.assign(new Error(`Invalid transfer_type '${transferType}'.`), { statusCode: 400 });
  }
}

/**
 * Produces strictly balanced double-entry stock_ledger_entries rows (1 OUT, 1 IN)
 * when a material_transfers row is accepted.
 */
export function buildDoubleEntryLedgerRows({ transfer, unitValue = null }) {
  const qty = Number(transfer?.qty || 0);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw Object.assign(new Error('Transfer qty must be greater than zero.'), { statusCode: 400 });
  }
  const effectiveUnitVal =
    unitValue !== null && unitValue !== undefined && Number.isFinite(Number(unitValue))
      ? Number(unitValue)
      : Number(transfer?.unit_value || 0);
  const valueAmount = Number((qty * Math.max(0, effectiveUnitVal)).toFixed(2));
  const commonJobId = transfer?.job_card_id || null;

  const outRow = {
    tenant_id: transfer.tenant_id,
    transfer_id: transfer.id,
    bucket_type: transfer.from_bucket,
    bucket_ref_id: String(transfer.from_ref_id || ''),
    job_card_id: transfer.from_bucket === 'JOB_CARD' ? commonJobId || transfer.from_ref_id : commonJobId,
    item_type: transfer.item_type,
    item_id: String(transfer.item_id || ''),
    purity: String(transfer.purity || ''),
    direction: 'OUT',
    qty,
    unit: transfer.unit || 'g',
    value_amount: valueAmount,
  };

  const inRow = {
    tenant_id: transfer.tenant_id,
    transfer_id: transfer.id,
    bucket_type: transfer.to_bucket,
    bucket_ref_id: String(transfer.to_ref_id || ''),
    job_card_id: transfer.to_bucket === 'JOB_CARD' ? commonJobId || transfer.to_ref_id : commonJobId,
    item_type: transfer.item_type,
    item_id: String(transfer.item_id || ''),
    purity: String(transfer.purity || ''),
    direction: 'IN',
    qty,
    unit: transfer.unit || 'g',
    value_amount: valueAmount,
  };

  return { outRow, inRow, valueAmount };
}

/**
 * Computes job card costing:
 * - Material costs from JOB_CARD net ledger balances (IN - OUT) per item_type (with optional pre-lock adjustments)
 * - Per-stage labour strictly by labour_mode:
 *     PER_PIECE -> qty_pcs
 *     GROSS_WT  -> gross wt
 *     NET_WT    -> net metal wt
 */
export function computeWorkshopJobCosting({
  jobCard,
  stages = [],
  processesById = new Map(),
  ledgerRows = [],
  overrides = {},
} = {}) {
  const qtyPcs = Math.max(1, Number(overrides.qty_pcs ?? jobCard?.qty_pcs ?? 1));

  // Summarize net JOB_CARD ledger quantities & values per item_type
  const ledgerNet = {
    METAL: { qty: 0, value: 0 },
    STONE: { qty: 0, value: 0 },
    COMPONENT: { qty: 0, value: 0 },
  };
  for (const row of ledgerRows || []) {
    if (String(row.bucket_type || '').toUpperCase() !== 'JOB_CARD') continue;
    const sign = String(row.direction || '').toUpperCase() === 'IN' ? 1 : -1;
    const iType = String(row.item_type || '').toUpperCase();
    if (!ledgerNet[iType]) continue;
    ledgerNet[iType].qty += sign * Number(row.qty || 0);
    ledgerNet[iType].value += sign * Number(row.value_amount || 0);
  }

  const netMetalWtFromLedger = Math.max(0, Number(ledgerNet.METAL.qty.toFixed(3)));
  const stoneCtFromLedger = Math.max(0, Number(ledgerNet.STONE.qty.toFixed(3)));
  const compWtFromLedger = Math.max(0, Number(ledgerNet.COMPONENT.qty.toFixed(3)));

  const jobNetWt = Number(overrides.net_wt ?? (netMetalWtFromLedger > 0 ? netMetalWtFromLedger : jobCard?.net_wt || 0));
  const derivedGross = Number(
    (jobNetWt + compWtFromLedger + stoneCtFromLedger / 5).toFixed(3)
  );
  const jobGrossWt = Number(
    overrides.gross_wt ?? (Number(jobCard?.gross_wt || 0) > 0 ? jobCard.gross_wt : derivedGross)
  );

  const stageOverridesMap = new Map(
    (Array.isArray(overrides.stage_overrides) ? overrides.stage_overrides : []).map((s) => [
      String(s.stage_id || s.id || ''),
      s,
    ])
  );

  const sortedStages = [...(stages || [])].sort((a, b) => Number(a.seq_order || 0) - Number(b.seq_order || 0));
  const stageBreakdown = [];
  let labourCost = 0;

  for (const st of sortedStages) {
    const proc = processesById.get(st.process_id) || {};
    const stOverride = stageOverridesMap.get(String(st.id)) || {};
    const mode = normalizeLabourMode(
      stOverride.labour_mode || st.labour_mode || proc.labour_mode,
      proc.labour_per
    );
    const rate = Number(
      stOverride.labour_rate ?? (st.labour_rate !== undefined && st.labour_rate !== null ? st.labour_rate : proc.default_labour_rate ?? 0)
    );

    let basisQty = qtyPcs;
    if (stOverride.labour_basis_qty !== undefined && stOverride.labour_basis_qty !== null && stOverride.labour_basis_qty !== '') {
      basisQty = Number(stOverride.labour_basis_qty || 0);
    } else if (Number(st.labour_basis_qty || 0) > 0) {
      basisQty = Number(st.labour_basis_qty);
    } else if (mode === 'GROSS_WT') {
      basisQty = jobGrossWt;
    } else if (mode === 'NET_WT') {
      basisQty = jobNetWt;
    } else {
      basisQty = qtyPcs;
    }

    basisQty = Number(Math.max(0, basisQty).toFixed(3));
    const amount = Number((basisQty * Math.max(0, rate)).toFixed(2));
    labourCost += amount;

    stageBreakdown.push({
      stage_id: st.id,
      process_id: st.process_id,
      process_code: proc.code || st.process_code || '',
      process_name: proc.name || st.process_name || '',
      seq_order: Number(st.seq_order || 1),
      labour_mode: mode,
      labour_rate: Number(rate.toFixed(2)),
      labour_basis_qty: basisQty,
      labour_amount: amount,
    });
  }

  const metalCost = Number(
    (overrides.metal_cost !== undefined && overrides.metal_cost !== null && overrides.metal_cost !== ''
      ? Number(overrides.metal_cost)
      : Math.max(0, ledgerNet.METAL.value)
    ).toFixed(2)
  );
  const stoneCost = Number(
    (overrides.stone_cost !== undefined && overrides.stone_cost !== null && overrides.stone_cost !== ''
      ? Number(overrides.stone_cost)
      : Math.max(0, ledgerNet.STONE.value)
    ).toFixed(2)
  );
  const componentCost = Number(
    (overrides.component_cost !== undefined && overrides.component_cost !== null && overrides.component_cost !== ''
      ? Number(overrides.component_cost)
      : Math.max(0, ledgerNet.COMPONENT.value)
    ).toFixed(2)
  );
  labourCost = Number(labourCost.toFixed(2));
  const totalCost = Number((metalCost + stoneCost + componentCost + labourCost).toFixed(2));

  return {
    qty_pcs: qtyPcs,
    gross_wt: Number(jobGrossWt.toFixed(3)),
    net_wt: Number(jobNetWt.toFixed(3)),
    ledger_net: {
      metal_qty: netMetalWtFromLedger,
      stone_qty: stoneCtFromLedger,
      component_qty: compWtFromLedger,
    },
    metal_cost: metalCost,
    stone_cost: stoneCost,
    component_cost: componentCost,
    labour_cost: labourCost,
    total_cost: totalCost,
    stage_labour_breakdown: stageBreakdown,
  };
}
