/**
 * Shared constants, rule-matching filters, and approval-gate authorization helpers for FMS Automation.
 */

export const FMS_TRIGGER_EVENTS = [
  {
    key: 'INVENTORY_STOCK_IN',
    label: 'Inventory Stock IN',
    module: 'inventory',
    description: 'Fires when new stock or purchase quantity enters a shop vault (Purchase, Opening, or Production IN).',
    default_link: '/inventory',
  },
  {
    key: 'SALE_RECORDED',
    label: 'Sale Recorded',
    module: 'inventory',
    description: 'Fires when a retail or B2B sale transaction is recorded from Inventory.',
    default_link: '/inventory?tab=SALES',
  },
  {
    key: 'ORDER_CREATED',
    label: 'New Order Created',
    module: 'orders',
    description: 'Fires when a new Jewellery Order or attributed Catalogue Order is created in Production, Clients, or Storefront.',
    default_link: '/production?tab=orders',
  },
  {
    key: 'CATALOGUE_QUOTE_REQUESTED',
    label: 'Catalogue Quote / Inquiry Requested',
    module: 'clients',
    description: 'Fires when a client submits a quote request or inquiry from a Shared / Private Catalogue.',
    default_link: '/clients?tab=messages',
  },
  {
    key: 'ORDER_CONFIRMATION_REQUESTED',
    label: 'Order Confirmation Requested',
    module: 'orders',
    description: 'Fires when an order transitions to Confirmation Requested / Confirmed (supports approval pause).',
    default_link: '/production?tab=orders',
  },
  {
    key: 'COSTING_POSTED',
    label: 'Costing Posted',
    module: 'production',
    description: 'Fires when Ready Jewellery Costing is posted atomically into Inventory.',
    default_link: '/production?tab=costing',
  },
  {
    key: 'PROCESS_STAGE_COMPLETED',
    label: 'Process Stage Completed',
    module: 'production',
    description: 'Fires when a Production Job or FMS stage completes/advances (supports stage approval pause).',
    default_link: '/production?tab=floor',
  },
  {
    key: 'LEAVE_GATEPASS_REQUESTED',
    label: 'Leave / Gate-Pass Requested',
    module: 'hr',
    description: 'Fires when an employee submits a Leave or Gate-Pass request from Family or HR.',
    default_link: '/hr?tab=leave',
  },
  {
    key: 'DESIGN_STAGE_HANDOFF',
    label: 'Design Stage Handoff',
    module: 'inventory',
    description: 'Fires when a Design Request moves between Designer, Stone Dept, CAD Dept, and Approval.',
    default_link: '/inventory?tab=DESIGN_MASTER&subtab=PIPELINE',
  },
  {
    key: 'DESIGN_CAD_ASSIGNED',
    label: 'CAD HOD Assignment / Self-Take',
    module: 'inventory',
    description: 'Fires when CAD HOD assigns a CAD request to a designer or takes it with an SLA target.',
    default_link: '/inventory?tab=DESIGN_MASTER&subtab=PIPELINE',
  },
  {
    key: 'DESIGN_REWORK_REQUESTED',
    label: 'Design Returned for CAD Re-work',
    module: 'inventory',
    description: 'Fires when Approval rejects and routes a design request back to CAD Dept with rework remarks.',
    default_link: '/inventory?tab=DESIGN_MASTER&subtab=PIPELINE',
  },
  {
    key: 'DESIGN_APPROVED',
    label: 'Design Approved (BOM Ready)',
    module: 'inventory',
    description: 'Fires when a Design Request is approved and ready for 1-click SKU & BOM creation.',
    default_link: '/inventory?tab=DESIGN_MASTER&subtab=PIPELINE',
  },
];

export const FMS_ACTION_TYPES = [
  {
    key: 'NOTIFY',
    label: 'Notify Users / Roles',
    description: 'Send an in-app Notification Center alert and optional Chats message with deep link.',
  },
  {
    key: 'REQUIRE_APPROVAL',
    label: 'Require Confirmation / Approval',
    description: 'Pause final confirmation or stage completion until an authorized approver approves or rejects with remarks.',
  },
  {
    key: 'ASSIGN_OWNER',
    label: 'Assign Next Owner / SLA',
    description: 'Assign responsibility and SLA due time to a designated user/role.',
  },
];

export const FMS_ROLE_OPTIONS = [
  { code: 'ADMIN', label: 'Admin' },
  { code: 'SENIOR_HR', label: 'Senior HR' },
  { code: 'JUNIOR_HR', label: 'Junior HR' },
  { code: 'STAFF', label: 'Staff' },
];

export const FMS_ORIGIN_FILTERS = ['ALL', 'PRODUCTION', 'PURCHASE', 'EXCHANGE', 'OPENING'];

export const getFmsEventMeta = (eventKey) =>
  FMS_TRIGGER_EVENTS.find((e) => e.key === eventKey) || {
    key: eventKey,
    label: eventKey || 'Domain Event',
    module: 'fms',
    default_link: '/fms',
  };

export const normalizeStringArray = (val) => {
  if (!Array.isArray(val)) return [];
  return Array.from(new Set(val.map((v) => String(v || '').trim()).filter(Boolean)));
};

/**
 * Check if an active automation rule matches an emitted domain event payload.
 */
export const matchesFmsRule = (rule, payload = {}) => {
  if (!rule || rule.is_active === false) return false;
  if (String(rule.event_type || '') !== String(payload.event_type || '')) return false;

  const modFilter = String(rule.module_filter || 'ALL').trim().toUpperCase();
  if (modFilter && modFilter !== 'ALL') {
    const evMod = String(payload.module_key || '').trim().toUpperCase();
    if (evMod && evMod !== modFilter) return false;
  }

  const catFilter = String(rule.category_filter || 'ALL').trim().toUpperCase();
  if (catFilter && catFilter !== 'ALL') {
    const evCat = String(payload.category || '').trim().toUpperCase();
    if (!evCat || evCat !== catFilter) return false;
  }

  const origFilter = String(rule.origin_filter || 'ALL').trim().toUpperCase();
  if (origFilter && origFilter !== 'ALL') {
    const evOrigin = String(payload.origin_type || '').trim().toUpperCase();
    if (!evOrigin || evOrigin !== origFilter) return false;
  }

  const minValue = Number(rule.min_value || 0);
  if (minValue > 0 && Number(payload.value_amount || 0) < minValue) {
    return false;
  }

  const minWeight = Number(rule.min_weight || 0);
  if (minWeight > 0 && Number(payload.weight_g || 0) < minWeight) {
    return false;
  }

  return true;
};

/**
 * Verify whether an authenticated shop user is authorized to approve or reject a gate.
 */
export const canUserDecideApproval = ({ user, approval }) => {
  if (!user || !approval) return false;
  const role = String(user.role || '').toUpperCase();
  const hrLevel = String(user.hr_level || '').toUpperCase();
  if (role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN' || hrLevel === 'DIRECTOR') {
    return true;
  }

  const userId = String(user.userId || user.user_id || user.id || '');
  const approverIds = normalizeStringArray(approval.approver_user_ids);
  if (approverIds.length > 0 && approverIds.includes(userId)) {
    return true;
  }

  const approverRoles = normalizeStringArray(approval.approver_roles).map((r) => r.toUpperCase());
  if (approverRoles.length > 0) {
    if (approverRoles.includes(role) || (hrLevel && approverRoles.includes(hrLevel))) {
      return true;
    }
    return false;
  }

  // Fallback to FMS approvals tab update permission if no narrow approver filter was set
  const fmsApprovalsUpdate = Boolean(user.tab_permissions?.fms?.tabs?.approvals?.update);
  return fmsApprovalsUpdate;
};
