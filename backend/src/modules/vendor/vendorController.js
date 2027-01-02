import { getAuditActor } from '../../utils/auditTrail.js';
import { VENDOR_CATEGORIES } from './vendorConstants.js';
import {
  createVendorRequirement,
  getVendorApprovalSummary,
  listCompanyRequirements,
  listCompanyVendors,
  listVendorOpenRequirements,
  listVendorResponses,
  loginVendor,
  registerVendor,
  respondToRequirement,
  updateCompanyRequirementStatus,
  updateCompanyVendorStatus,
  updateVendorResponseStatus,
} from './vendorService.js';

const handleError = (res, err, fallbackMsg) => {
  const status = Number(err?.statusCode) || 500;
  if (status >= 500) {
    console.error(`[Vendor Error] ${fallbackMsg}:`, err);
  }
  return res.status(status).json({
    success: false,
    code: err?.code || undefined,
    message: err?.message || fallbackMsg,
  });
};

// ============================================================
// 1. PUBLIC & VENDOR PORTAL ENDPOINTS (/api/vendor/portal/*)
// ============================================================

export const getVendorMeta = (_req, res) => {
  res.json({
    success: true,
    categories: VENDOR_CATEGORIES,
  });
};

export const vendorRegisterHandler = async (req, res) => {
  try {
    const result = await registerVendor(req.body || {});
    res.status(201).json({
      success: true,
      message: 'Registration submitted. Your account is Pending Approval by company admins.',
      ...result,
    });
  } catch (err) {
    handleError(res, err, 'Vendor registration failed.');
  }
};

export const vendorLoginHandler = async (req, res) => {
  try {
    const result = await loginVendor(req.body || {});
    res.json({
      success: true,
      message: 'Signed in to Vendor Portal.',
      ...result,
    });
  } catch (err) {
    handleError(res, err, 'Vendor login failed.');
  }
};

export const vendorMeHandler = async (req, res) => {
  try {
    const vendor = req.vendor;
    const summary = await getVendorApprovalSummary(vendor.id);
    res.json({
      success: true,
      vendor: {
        ...vendor,
        effective_status: summary.effective_status,
      },
      company_approvals: summary.approvals,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load vendor profile.');
  }
};

export const vendorDashboardHandler = async (req, res) => {
  try {
    const vendor = req.vendor;
    const [summary, openRequirements, myResponses] = await Promise.all([
      getVendorApprovalSummary(vendor.id),
      listVendorOpenRequirements(vendor),
      listVendorResponses(vendor.id),
    ]);
    res.json({
      success: true,
      vendor: {
        ...vendor,
        effective_status: summary.effective_status,
      },
      company_approvals: summary.approvals,
      open_requirements: openRequirements,
      my_responses: myResponses,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load vendor dashboard.');
  }
};

export const vendorRespondRequirementHandler = async (req, res) => {
  try {
    const result = await respondToRequirement({
      vendor: req.vendor,
      requirementId: req.params.id,
      payload: req.body || {},
    });
    res.json({
      success: true,
      message: 'Response submitted and requirement accepted.',
      ...result,
    });
  } catch (err) {
    handleError(res, err, 'Unable to submit response.');
  }
};

export const vendorUpdateResponseStatusHandler = async (req, res) => {
  try {
    const response = await updateVendorResponseStatus({
      vendor: req.vendor,
      responseId: req.params.id,
      status: req.body?.status,
      vendor_remarks: req.body?.vendor_remarks,
    });
    res.json({
      success: true,
      message: `Order status updated to ${response.status}.`,
      response,
    });
  } catch (err) {
    handleError(res, err, 'Failed to update order status.');
  }
};

// ============================================================
// 2. COMPANY ADMIN ERP ENDPOINTS (/api/vendor/admin/*)
// ============================================================

export const adminListVendorsHandler = async (req, res) => {
  try {
    const vendors = await listCompanyVendors(req.shopId, req.query || {});
    res.json({
      success: true,
      vendors,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load vendors.');
  }
};

export const adminUpdateVendorStatusHandler = async (req, res) => {
  try {
    const approval = await updateCompanyVendorStatus({
      companyId: req.shopId,
      vendorId: req.params.vendorId,
      status: req.body?.status,
      notes: req.body?.notes,
      actor: getAuditActor(req),
    });
    res.json({
      success: true,
      message: `Vendor status updated to ${approval.status}.`,
      approval,
    });
  } catch (err) {
    handleError(res, err, 'Failed to update vendor status.');
  }
};

export const adminListRequirementsHandler = async (req, res) => {
  try {
    const requirements = await listCompanyRequirements(req.shopId, req.query || {});
    res.json({
      success: true,
      requirements,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load requirements.');
  }
};

export const adminCreateRequirementHandler = async (req, res) => {
  try {
    const requirement = await createVendorRequirement({
      companyId: req.shopId,
      data: req.body || {},
      actor: getAuditActor(req),
    });
    res.status(201).json({
      success: true,
      message: `Requirement ${requirement.req_code} posted.`,
      requirement,
    });
  } catch (err) {
    handleError(res, err, 'Failed to post requirement.');
  }
};

export const adminUpdateRequirementStatusHandler = async (req, res) => {
  try {
    const requirement = await updateCompanyRequirementStatus({
      companyId: req.shopId,
      requirementId: req.params.id,
      status: req.body?.status,
      reason: req.body?.reason,
      actor: getAuditActor(req),
    });
    res.json({
      success: true,
      message: `Requirement ${requirement.req_code} updated to ${requirement.status}.`,
      requirement,
    });
  } catch (err) {
    handleError(res, err, 'Failed to update requirement status.');
  }
};
