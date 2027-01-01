import { normalizeNpdRole } from '../../utils/npdFieldPolicy.js';

export const sortActiveStageRules = (rules = [], stage = 'DESIGN') => {
  const targetStage = String(stage || '').toUpperCase();
  return (Array.isArray(rules) ? rules : [])
    .filter((r) => r && String(r.stage || '').toUpperCase() === targetStage && r.is_active !== false)
    .sort((a, b) => Number(a.step_order || 0) - Number(b.step_order || 0));
};

/**
 * Checks whether `user` satisfies a matrix rule's `approver_role_or_user` target.
 * Supports:
 *  - `USER:<users.id>` or `USER:<users.user_id>`
 *  - `ROLE:<role_token>` or direct role/department string (`PRODUCTION_MANAGER`, `DESIGNER`, `ADMIN`, etc.)
 */
export const matchesApproverRule = (user, rule) => {
  if (!user || !rule || rule.is_active === false) return false;
  const targetRaw = String(rule.approver_role_or_user || '').trim();
  if (!targetRaw) return false;

  const userId = String(user.userId || user.id || '').trim();
  const userLogin = String(user.user_id || '').trim().toLowerCase();

  if (targetRaw.toUpperCase().startsWith('USER:')) {
    const targetUser = targetRaw.slice(5).trim();
    if (!targetUser) return false;
    return targetUser === userId || targetUser.toLowerCase() === userLogin;
  }

  const targetToken = targetRaw.toUpperCase().startsWith('ROLE:')
    ? targetRaw.slice(5).trim().toUpperCase()
    : targetRaw.toUpperCase();

  const normTargetToken = targetToken.replace(/[\s-]+/g, '_');
  const rawUserRole = String(user.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const resolvedNpdRole = normalizeNpdRole(user);
  const deptToken = String(user.department || user.tab_permissions?._security?.department || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  const groupToken = String(user.user_group || user.tab_permissions?._security?.user_group || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

  if (normTargetToken === rawUserRole) return true;
  if (normTargetToken === resolvedNpdRole) return true;
  if (normTargetToken === deptToken || normTargetToken === groupToken) return true;
  if (normTargetToken === normalizeNpdRole(targetToken) && resolvedNpdRole !== 'VIEWER') {
    return resolvedNpdRole === normalizeNpdRole(targetToken);
  }
  return false;
};

export const canUserDecideMatrixStep = (user, rule, { allowAdminOverride = false } = {}) => {
  if (!user || !rule) return false;
  if (matchesApproverRule(user, rule)) return true;
  if (allowAdminOverride && (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN')) {
    return true;
  }
  return false;
};

/**
 * Post-DESIGN transition respecting `cad_flow_mode` (`STONE_FIRST` | `CAD_FIRST`).
 */
export const resolvePostDesignState = (cadFlowMode = 'CAD_FIRST') => {
  const mode = String(cadFlowMode || 'CAD_FIRST').toUpperCase();
  if (mode === 'STONE_FIRST') {
    return {
      current_stage: 'STONE',
      current_step_order: null,
      status: 'PENDING_STONE',
    };
  }
  return {
    current_stage: 'CAD',
    current_step_order: null,
    status: 'CAD_IN_PROGRESS',
  };
};

/**
 * Computes transition when submitting a request into the configurable `DESIGN` stage.
 * Zero hardcoded chains: executes only active rules configured for the tenant.
 */
export const resolveSubmitDesignState = (allTenantRules = [], cadFlowMode = 'CAD_FIRST') => {
  const designRules = sortActiveStageRules(allTenantRules, 'DESIGN');
  if (designRules.length > 0) {
    return {
      current_stage: 'DESIGN',
      current_step_order: Number(designRules[0].step_order),
      status: 'PENDING_DESIGN',
    };
  }
  return resolvePostDesignState(cadFlowMode);
};

/**
 * Computes transition when submitting CAD work into the configurable `CAD` stage.
 * Zero hardcoded chains: if tenant configured 0 active CAD rules, completes immediately.
 */
export const resolveSubmitCadState = (allTenantRules = []) => {
  const cadRules = sortActiveStageRules(allTenantRules, 'CAD');
  if (cadRules.length > 0) {
    return {
      current_stage: 'CAD',
      current_step_order: Number(cadRules[0].step_order),
      status: 'PENDING_CAD',
    };
  }
  return {
    current_stage: 'COMPLETED',
    current_step_order: null,
    status: 'APPROVED',
  };
};

/**
 * Evaluates a stage approval decision (`APPROVED` | `REJECTED` | `CHANGES_REQUESTED`)
 * or skipping an optional (`required = false`) step against the tenant's dynamic rules.
 */
export const evaluateNpdApprovalTransition = ({
  request,
  allTenantRules = [],
  decision,
  skipOptional = false,
} = {}) => {
  if (!request) {
    throw new Error('Request record is required.');
  }

  const currentStage = String(request.current_stage || '').toUpperCase();
  const currentStatus = String(request.status || '').toUpperCase();

  if (
    !['DESIGN', 'CAD'].includes(currentStage) ||
    !['PENDING_DESIGN', 'PENDING_CAD'].includes(currentStatus)
  ) {
    const err = new Error(`Request is not awaiting stage approval (status: ${currentStatus}).`);
    err.statusCode = 400;
    throw err;
  }

  const stageRules = sortActiveStageRules(allTenantRules, currentStage);
  const currentStepOrder = Number(request.current_step_order);
  const activeRule = stageRules.find((r) => Number(r.step_order) === currentStepOrder) || null;

  if (!activeRule) {
    const err = new Error(
      `Active approval rule not found for ${currentStage} step ${currentStepOrder || 'N/A'}.`
    );
    err.statusCode = 409;
    throw err;
  }

  const cleanDecision = String(decision || '').trim().toUpperCase();
  if (!skipOptional && !['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'].includes(cleanDecision)) {
    const err = new Error('Decision must be APPROVED, REJECTED, or CHANGES_REQUESTED.');
    err.statusCode = 400;
    throw err;
  }

  if (skipOptional && activeRule.required !== false) {
    const err = new Error('Cannot skip a required approval step.');
    err.statusCode = 400;
    throw err;
  }

  if (!skipOptional && cleanDecision === 'REJECTED') {
    return {
      activeRule,
      recordedDecision: 'REJECTED',
      next_stage: 'REJECTED',
      next_step_order: null,
      next_status: 'REJECTED',
    };
  }

  if (!skipOptional && cleanDecision === 'CHANGES_REQUESTED') {
    return {
      activeRule,
      recordedDecision: 'CHANGES_REQUESTED',
      next_stage: currentStage,
      next_step_order: null,
      next_status: 'CHANGES_REQUESTED',
    };
  }

  // APPROVED or skipped optional step -> advance to next active step in same stage or next stage
  const nextRule = stageRules.find((r) => Number(r.step_order) > currentStepOrder) || null;
  if (nextRule) {
    return {
      activeRule,
      recordedDecision: skipOptional ? null : 'APPROVED',
      next_stage: currentStage,
      next_step_order: Number(nextRule.step_order),
      next_status: currentStatus,
    };
  }

  if (currentStage === 'DESIGN') {
    const postDesign = resolvePostDesignState(request.cad_flow_mode);
    return {
      activeRule,
      recordedDecision: skipOptional ? null : 'APPROVED',
      next_stage: postDesign.current_stage,
      next_step_order: postDesign.current_step_order,
      next_status: postDesign.status,
    };
  }

  return {
    activeRule,
    recordedDecision: skipOptional ? null : 'APPROVED',
    next_stage: 'COMPLETED',
    next_step_order: null,
    next_status: 'APPROVED',
  };
};
