import { getAuditActor } from '../../utils/auditTrail.js';
import { OUTSOURCE_CATEGORIES } from './outsourceConstants.js';
import {
  acceptPartnerJob,
  cancelCompanyJob,
  createOutsourceJob,
  getPartnerApprovalSummary,
  listCompanyJobs,
  listCompanyPartners,
  listPartnerAcceptedJobs,
  listPartnerAvailableJobs,
  loginOutsourcePartner,
  registerOutsourcePartner,
  updateCompanyPartnerStatus,
  updatePartnerJobStatus,
} from './outsourceService.js';

const handleError = (res, err, fallbackMsg) => {
  const status = Number(err?.statusCode) || 500;
  if (status >= 500) {
    console.error(`[Outsource Error] ${fallbackMsg}:`, err);
  }
  return res.status(status).json({
    success: false,
    code: err?.code || undefined,
    message: err?.message || fallbackMsg,
  });
};

// ============================================================
// 1. PUBLIC & PARTNER PORTAL ENDPOINTS (/api/outsource/portal/*)
// ============================================================

export const getOutsourceMeta = (_req, res) => {
  res.json({
    success: true,
    categories: OUTSOURCE_CATEGORIES,
  });
};

export const partnerRegisterHandler = async (req, res) => {
  try {
    const result = await registerOutsourcePartner(req.body || {});
    res.status(201).json({
      success: true,
      message: 'Registration submitted. Your account is Pending Approval by company admins.',
      ...result,
    });
  } catch (err) {
    handleError(res, err, 'Partner registration failed.');
  }
};

export const partnerLoginHandler = async (req, res) => {
  try {
    const result = await loginOutsourcePartner(req.body || {});
    res.json({
      success: true,
      message: 'Signed in to Outsource Partner Portal.',
      ...result,
    });
  } catch (err) {
    handleError(res, err, 'Partner login failed.');
  }
};

export const partnerMeHandler = async (req, res) => {
  try {
    const partner = req.outsourcePartner;
    const summary = await getPartnerApprovalSummary(partner.id);
    res.json({
      success: true,
      partner: {
        ...partner,
        effective_status: summary.effective_status,
      },
      company_approvals: summary.approvals,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load partner profile.');
  }
};

export const partnerDashboardHandler = async (req, res) => {
  try {
    const partner = req.outsourcePartner;
    const [summary, availableJobs, acceptedJobs] = await Promise.all([
      getPartnerApprovalSummary(partner.id),
      listPartnerAvailableJobs(partner),
      listPartnerAcceptedJobs(partner.id),
    ]);
    res.json({
      success: true,
      partner: {
        ...partner,
        effective_status: summary.effective_status,
      },
      company_approvals: summary.approvals,
      available_jobs: availableJobs,
      accepted_jobs: acceptedJobs,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load partner dashboard.');
  }
};

export const partnerAcceptJobHandler = async (req, res) => {
  try {
    const job = await acceptPartnerJob({
      partner: req.outsourcePartner,
      jobId: req.params.id,
    });
    res.json({
      success: true,
      message: 'Job accepted successfully.',
      job,
    });
  } catch (err) {
    handleError(res, err, 'Unable to accept job.');
  }
};

export const partnerUpdateJobStatusHandler = async (req, res) => {
  try {
    const job = await updatePartnerJobStatus({
      partner: req.outsourcePartner,
      jobId: req.params.id,
      status: req.body?.status,
      completion_remarks: req.body?.completion_remarks,
    });
    res.json({
      success: true,
      message: `Job marked as ${job.status}.`,
      job,
    });
  } catch (err) {
    handleError(res, err, 'Failed to update job status.');
  }
};

// ============================================================
// 2. COMPANY ADMIN ERP ENDPOINTS (/api/outsource/admin/*)
// ============================================================

export const adminListPartnersHandler = async (req, res) => {
  try {
    const partners = await listCompanyPartners(req.shopId, req.query || {});
    res.json({
      success: true,
      partners,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load outsource partners.');
  }
};

export const adminUpdatePartnerStatusHandler = async (req, res) => {
  try {
    const approval = await updateCompanyPartnerStatus({
      companyId: req.shopId,
      partnerId: req.params.partnerId,
      status: req.body?.status,
      notes: req.body?.notes,
      actor: getAuditActor(req),
    });
    res.json({
      success: true,
      message: `Partner status updated to ${approval.status}.`,
      approval,
    });
  } catch (err) {
    handleError(res, err, 'Failed to update partner status.');
  }
};

export const adminListJobsHandler = async (req, res) => {
  try {
    const jobs = await listCompanyJobs(req.shopId, req.query || {});
    res.json({
      success: true,
      jobs,
    });
  } catch (err) {
    handleError(res, err, 'Failed to load outsource jobs.');
  }
};

export const adminCreateJobHandler = async (req, res) => {
  try {
    const job = await createOutsourceJob({
      companyId: req.shopId,
      data: req.body || {},
      actor: getAuditActor(req),
    });
    res.status(201).json({
      success: true,
      message: `Outsource job ${job.job_code} created.`,
      job,
    });
  } catch (err) {
    handleError(res, err, 'Failed to create outsource job.');
  }
};

export const adminCancelJobHandler = async (req, res) => {
  try {
    const job = await cancelCompanyJob({
      companyId: req.shopId,
      jobId: req.params.id,
      reason: req.body?.reason,
      actor: getAuditActor(req),
    });
    res.json({
      success: true,
      message: `Outsource job ${job.job_code} cancelled.`,
      job,
    });
  } catch (err) {
    handleError(res, err, 'Failed to cancel outsource job.');
  }
};
