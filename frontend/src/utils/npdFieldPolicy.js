export const NPD_SOURCE_TYPES = ['CLIENT', 'IN_HOUSE'];
export const NPD_CAD_FLOW_MODES = ['STONE_FIRST', 'CAD_FIRST'];
export const NPD_MEDIA_KINDS = ['REFERENCE', 'COREL_SOURCE', 'CAD_3D', 'RENDER'];
export const NPD_APPROVAL_STAGES = ['DESIGN', 'CAD'];
export const NPD_APPROVAL_DECISIONS = ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'];

export const NPD_STATUSES = [
  'DRAFT',
  'NEW',
  'PENDING_DESIGN',
  'CHANGES_REQUESTED',
  'DESIGN_APPROVED',
  'PENDING_STONE',
  'CAD_IN_PROGRESS',
  'PENDING_CAD',
  'APPROVED',
  'REJECTED',
];

export const NPD_CANONICAL_ROLES = [
  'ADMIN',
  'DESIGNER',
  'MERCHANDISING',
  'CAD_DESIGNER',
  'STONE_DEPT',
  'PRODUCTION_MANAGER',
  'APPROVER',
  'VIEWER',
];

export const NPD_APPROVER_ROLE_OPTIONS = [
  { value: 'ADMIN', label: 'Shop Admin / Owner' },
  { value: 'DESIGNER', label: 'Design Lead / Designer' },
  { value: 'MERCHANDISING', label: 'Merchandising' },
  { value: 'CAD_DESIGNER', label: 'CAD Lead / CAD Dept' },
  { value: 'STONE_DEPT', label: 'Stone Dept' },
  { value: 'PRODUCTION_MANAGER', label: 'Production Manager' },
  { value: 'APPROVER', label: 'General Stage Approver' },
  { value: 'SENIOR_HR', label: 'Manager (Senior HR)' },
];

export const normalizeNpdRole = (roleOrUser) => {
  if (!roleOrUser) return 'VIEWER';

  if (typeof roleOrUser === 'object') {
    const rawRole = String(roleOrUser.role || '').trim().toUpperCase();
    if (rawRole === 'ADMIN' || rawRole === 'PLATFORM_SUPER_ADMIN') return 'ADMIN';

    const explicitNpdRole = String(
      roleOrUser.npd_role || roleOrUser.tab_permissions?._security?.npd_role || ''
    )
      .trim()
      .toUpperCase();
    if (explicitNpdRole) {
      return normalizeNpdRole(explicitNpdRole);
    }

    const dept = String(
      roleOrUser.department || roleOrUser.tab_permissions?._security?.department || ''
    )
      .trim()
      .toLowerCase();
    const group = String(
      roleOrUser.user_group || roleOrUser.tab_permissions?._security?.user_group || ''
    )
      .trim()
      .toLowerCase();
    const desig = String(roleOrUser.designation || '').trim().toLowerCase();
    const combined = `${dept} ${group} ${desig}`;

    if (combined.includes('production manager') || combined.includes('prod manager') || dept === 'production manager') {
      return 'PRODUCTION_MANAGER';
    }
    if (combined.includes('merchandis')) {
      return 'MERCHANDISING';
    }
    if (combined.includes('cad')) {
      return 'CAD_DESIGNER';
    }
    if (combined.includes('stone')) {
      return 'STONE_DEPT';
    }
    if (combined.includes('design')) {
      return 'DESIGNER';
    }
    if (combined.includes('approver')) {
      return 'APPROVER';
    }
    if (dept === 'production' || group === 'manager' || rawRole === 'SENIOR_HR') {
      return 'PRODUCTION_MANAGER';
    }
    return normalizeNpdRole(rawRole);
  }

  const clean = String(roleOrUser).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (clean === 'ADMIN' || clean === 'PLATFORM_SUPER_ADMIN' || clean === 'SHOP_ADMIN' || clean === 'OWNER') {
    return 'ADMIN';
  }
  if (clean === 'DESIGNER' || clean === 'DESIGN' || clean === 'DESIGN_LEAD' || clean === 'DESIGNING') {
    return 'DESIGNER';
  }
  if (clean === 'MERCHANDISING' || clean === 'MERCHANDISER' || clean === 'SHOWROOM_SALES') {
    return 'MERCHANDISING';
  }
  if (clean === 'CAD_DESIGNER' || clean === 'CAD' || clean === 'CAD_DEPT' || clean === 'CAD_QC' || clean === 'CAD_LEAD') {
    return 'CAD_DESIGNER';
  }
  if (clean === 'STONE_DEPT' || clean === 'STONE_MANAGER' || clean === 'STONE') {
    return 'STONE_DEPT';
  }
  if (clean === 'PRODUCTION_MANAGER' || clean === 'PROD_MANAGER' || clean === 'MANAGER' || clean === 'SENIOR_HR') {
    return 'PRODUCTION_MANAGER';
  }
  if (clean === 'APPROVER' || clean === 'DESIGN_APPROVER' || clean === 'CAD_APPROVER') {
    return 'APPROVER';
  }
  return 'VIEWER';
};

export const normalizeNpdStage = (stage) => {
  const s = String(stage || 'DESIGN').trim().toUpperCase();
  if (['DESIGN', 'STONE', 'CAD', 'COMPLETED', 'REJECTED'].includes(s)) return s;
  return 'DESIGN';
};

export const normalizeNpdStatus = (status) => {
  const s = String(status || 'DRAFT').trim().toUpperCase();
  if (NPD_STATUSES.includes(s)) return s;
  return 'DRAFT';
};

/**
 * Raw costing & margin controls are strictly hidden unless explicitly permitted by tenant RBAC.
 */
export const hasExplicitNpdCostingRbac = (user) => {
  if (!user || typeof user !== 'object') return false;
  const rawRole = String(user.role || '').trim().toUpperCase();
  const hideCosting = Boolean(
    user.hide_costing ||
      user.hide_valuation ||
      user.tab_permissions?._security?.hide_costing ||
      user.tab_permissions?._security?.hide_valuation
  );
  if (rawRole === 'ADMIN' || rawRole === 'PLATFORM_SUPER_ADMIN') {
    return !Boolean(user.hide_costing);
  }
  if (hideCosting) return false;
  return Boolean(
    user.tab_permissions?.inventory?.flags?.npd_view_raw_costing ||
      user.tab_permissions?.production?.flags?.npd_view_raw_costing
  );
};

/**
 * Centralized Department-Scoped Visibility & Editability Policy for NPD.
 * Signature: getNpdFieldPolicy(role, stage, status, options)
 * - Designer / Merchandising: request creation, media uploads, status view.
 * - Approvers / Production Manager: only assigned stage review & feasibility notes.
 * - Hides unrelated raw costing / margin controls unless explicitly permitted by tenant RBAC.
 */
export const getNpdFieldPolicy = (role, stage = 'DESIGN', status = 'DRAFT', options = {}) => {
  const effectiveRole = normalizeNpdRole(role);
  const normStage = normalizeNpdStage(stage);
  const normStatus = normalizeNpdStatus(status);
  const opts = options && typeof options === 'object' ? options : {};

  const isTerminal = normStatus === 'APPROVED' || normStatus === 'REJECTED';
  const isPendingReview = normStatus === 'PENDING_DESIGN' || normStatus === 'PENDING_CAD';

  const explicitCostingFlag =
    typeof opts.canViewCosting === 'boolean'
      ? opts.canViewCosting
      : typeof role === 'object'
        ? hasExplicitNpdCostingRbac(role)
        : effectiveRole === 'ADMIN';

  const canViewCosting = Boolean(explicitCostingFlag);
  const canEditCosting =
    typeof opts.canEditCosting === 'boolean'
      ? opts.canEditCosting && canViewCosting
      : effectiveRole === 'ADMIN'
        ? canViewCosting && !isTerminal
        : canViewCosting && !isTerminal && ['DESIGNER', 'MERCHANDISING', 'PRODUCTION_MANAGER'].includes(effectiveRole);

  const isAdmin = effectiveRole === 'ADMIN';
  const isDesigner = effectiveRole === 'DESIGNER';
  const isMerchandising = effectiveRole === 'MERCHANDISING';
  const isDesignOrMerch = isDesigner || isMerchandising;
  const isCadDesigner = effectiveRole === 'CAD_DESIGNER';
  const isStoneDept = effectiveRole === 'STONE_DEPT';
  const isProdManager = effectiveRole === 'PRODUCTION_MANAGER';
  const isApprover = effectiveRole === 'APPROVER';

  const isDesignCreationEditable =
    !isTerminal &&
    (normStatus === 'DRAFT' ||
      normStatus === 'NEW' ||
      (normStatus === 'CHANGES_REQUESTED' && normStage === 'DESIGN'));

  // Determine whether this actor is allowed to review the current active stage
  let isAssignedForCurrentReview = false;
  if (isPendingReview) {
    if (typeof opts.isAssignedApprover === 'boolean') {
      isAssignedForCurrentReview = opts.isAssignedApprover;
    } else if (isAdmin) {
      isAssignedForCurrentReview = true;
    } else if (isProdManager) {
      isAssignedForCurrentReview = normStage === 'CAD' && normStatus === 'PENDING_CAD';
    } else if (isApprover) {
      isAssignedForCurrentReview =
        (normStage === 'DESIGN' && normStatus === 'PENDING_DESIGN') ||
        (normStage === 'CAD' && normStatus === 'PENDING_CAD');
    }
  }

  // Media upload permissions strictly scoped by department & active stage
  let mediaUploadKinds = [];
  if (!isTerminal) {
    if (isAdmin) {
      mediaUploadKinds = [...NPD_MEDIA_KINDS];
    } else if (isMerchandising) {
      mediaUploadKinds =
        normStatus === 'DRAFT' || normStatus === 'NEW' || normStatus === 'CHANGES_REQUESTED' || normStage === 'DESIGN'
          ? ['REFERENCE']
          : [];
    } else if (isDesigner) {
      mediaUploadKinds =
        normStatus === 'DRAFT' ||
        normStatus === 'NEW' ||
        normStatus === 'CHANGES_REQUESTED' ||
        normStage === 'DESIGN'
          ? ['REFERENCE', 'COREL_SOURCE']
          : [];
    } else if (isCadDesigner) {
      const cadEditable =
        normStage === 'CAD' &&
        ['CAD_IN_PROGRESS', 'CHANGES_REQUESTED', 'DESIGN_APPROVED'].includes(normStatus);
      mediaUploadKinds = cadEditable ? ['CAD_3D', 'RENDER', 'REFERENCE'] : [];
    }
  }

  const canCreateRequest = isAdmin || isDesignOrMerch;
  const canEditRequest =
    !isTerminal &&
    ((isAdmin && !isPendingReview) || (isDesignOrMerch && isDesignCreationEditable));

  const canSubmitDesignReview =
    (isAdmin || isDesignOrMerch) &&
    (normStatus === 'DRAFT' ||
      normStatus === 'NEW' ||
      (normStatus === 'CHANGES_REQUESTED' && normStage === 'DESIGN'));

  const canCompleteStoneGate =
    (isAdmin || isStoneDept) && normStage === 'STONE' && normStatus === 'PENDING_STONE';

  const canSubmitCadReview =
    (isAdmin || isCadDesigner) &&
    normStage === 'CAD' &&
    ['CAD_IN_PROGRESS', 'CHANGES_REQUESTED', 'DESIGN_APPROVED'].includes(normStatus);

  const canReviewCurrentStage = isAssignedForCurrentReview;
  const canEditFeasibilityNotes = canReviewCurrentStage;
  const canEditCadNotes =
    !isTerminal &&
    ((isAdmin && normStage === 'CAD') ||
      (isCadDesigner &&
        normStage === 'CAD' &&
        ['CAD_IN_PROGRESS', 'CHANGES_REQUESTED', 'DESIGN_APPROVED'].includes(normStatus)));
  const canEditStoneNotes =
    !isTerminal && ((isAdmin && normStage === 'STONE') || canCompleteStoneGate);

  const visible = {
    requestSummary: true,
    requestMetadata: true,
    designNotes: isAdmin || isDesignOrMerch || isCadDesigner || isStoneDept || isProdManager || isApprover,
    stoneNotes: normStage === 'STONE' || normStage === 'CAD' || normStage === 'COMPLETED' || opts.cadFlowMode === 'STONE_FIRST',
    cadNotes: normStage === 'CAD' || normStage === 'COMPLETED' || isCadDesigner || isAdmin,
    mediaGallery: true,
    mediaKinds: {
      REFERENCE: true,
      COREL_SOURCE: !isMerchandising || isAdmin || isDesigner || isCadDesigner || isProdManager || isApprover,
      CAD_3D: true,
      RENDER: true,
    },
    mediaUploadPanel: mediaUploadKinds.length > 0,
    statusTimeline: true,
    stageReviewPanel: isPendingReview || isProdManager || isApprover || isAdmin,
    feasibilityNotes:
      isAdmin || isProdManager || isApprover || normStatus === 'CHANGES_REQUESTED' || normStatus === 'REJECTED' || normStatus === 'APPROVED',
    rawCosting: canViewCosting,
    marginControls: canViewCosting,
  };

  const editable = {
    title: canEditRequest,
    description: canEditRequest,
    source_type: canEditRequest,
    cad_flow_mode: canEditRequest,
    linked_sku_id: canEditRequest,
    linked_order_id: canEditRequest,
    client_code: canEditRequest,
    category: canEditRequest,
    metal_type: canEditRequest,
    purity: canEditRequest,
    priority: canEditRequest,
    target_due_date: canEditRequest,
    design_notes: canEditRequest,
    stone_notes: canEditStoneNotes,
    cad_notes: canEditCadNotes,
    feasibility_notes: canEditFeasibilityNotes,
    mediaUploadKinds,
    rawCosting: canEditCosting,
    marginControls: canEditCosting,
    raw_cost_estimate: canEditCosting,
    target_margin_pct: canEditCosting,
  };

  const actions = {
    canCreateRequest,
    canEditRequest,
    canSubmitDesignReview,
    canCompleteStoneGate,
    canSubmitCadReview,
    canUploadMedia: mediaUploadKinds.length > 0,
    canApproveStage: canReviewCurrentStage,
    canRejectStage: canReviewCurrentStage,
    canRequestChanges: canReviewCurrentStage,
    canSkipOptionalStep: canReviewCurrentStage && opts.currentStepRequired === false,
    canResubmitRevision:
      (normStatus === 'CHANGES_REQUESTED' && normStage === 'DESIGN' && (isAdmin || isDesignOrMerch)) ||
      (normStatus === 'CHANGES_REQUESTED' && normStage === 'CAD' && (isAdmin || isCadDesigner)),
    canViewRawCosting: canViewCosting,
    canEditRawCosting: canEditCosting,
  };

  return {
    effectiveRole,
    stage: normStage,
    status: normStatus,
    visible,
    editable,
    actions,
    fields: {
      title: { visible: true, editable: editable.title },
      description: { visible: true, editable: editable.description },
      source_type: { visible: true, editable: editable.source_type },
      cad_flow_mode: { visible: true, editable: editable.cad_flow_mode },
      linked_sku_id: { visible: true, editable: editable.linked_sku_id },
      linked_order_id: { visible: true, editable: editable.linked_order_id },
      client_code: { visible: true, editable: editable.client_code },
      category: { visible: true, editable: editable.category },
      metal_type: { visible: true, editable: editable.metal_type },
      purity: { visible: true, editable: editable.purity },
      priority: { visible: true, editable: editable.priority },
      target_due_date: { visible: true, editable: editable.target_due_date },
      design_notes: { visible: visible.designNotes, editable: editable.design_notes },
      stone_notes: { visible: visible.stoneNotes, editable: editable.stone_notes },
      cad_notes: { visible: visible.cadNotes, editable: editable.cad_notes },
      feasibility_notes: { visible: visible.feasibilityNotes, editable: editable.feasibility_notes },
      raw_cost_estimate: { visible: visible.rawCosting, editable: editable.rawCosting },
      target_margin_pct: { visible: visible.marginControls, editable: editable.marginControls },
    },
  };
};

export const redactNpdCostingFields = (record, userOrPolicy) => {
  if (!record || typeof record !== 'object') return record;
  const canView =
    userOrPolicy && 'actions' in userOrPolicy
      ? Boolean(userOrPolicy.actions?.canViewRawCosting)
      : hasExplicitNpdCostingRbac(userOrPolicy);

  if (canView) return record;
  if (Array.isArray(record)) {
    return record.map((row) => redactNpdCostingFields(row, userOrPolicy));
  }
  const clone = { ...record };
  clone.raw_cost_estimate = null;
  clone.target_margin_pct = null;
  clone.costing_hidden = true;
  return clone;
};
