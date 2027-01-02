import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { getClient, query } from '../../database/db.js';
import { ensureOutsourceSchema } from './outsourceSchema.js';
import {
  JOB_STATUSES,
  JOB_VISIBILITIES,
  OUTSOURCE_CATEGORIES,
  PARTNER_APPROVAL_STATUSES,
  PARTNER_TYPES,
  normalizeCategoriesList,
  normalizeCategory,
  normalizeContactIdentifier,
} from './outsourceConstants.js';

const createServiceError = (message, statusCode = 400, code = 'OUTSOURCE_ERROR') => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
};

const sanitizePartner = (row) => {
  if (!row) return null;
  const { password_hash: _ignored, ...rest } = row;
  return {
    ...rest,
    categories: Array.isArray(rest.categories) ? rest.categories : [],
  };
};

const signPartnerToken = (partner) =>
  jwt.sign(
    {
      type: 'outsource_partner',
      partnerId: partner.id,
      contactIdentifier: partner.contact_identifier,
      partnerType: partner.partner_type,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

export const getPartnerApprovalSummary = async (partnerId) => {
  await ensureOutsourceSchema();
  const res = await query(
    `SELECT ocp.company_id, ocp.status, ocp.approved_at, ocp.notes,
            s.name AS company_name, s.slug AS company_slug
     FROM outsource_company_partners ocp
     JOIN shops s ON s.id = ocp.company_id
     WHERE ocp.partner_id = $1
     ORDER BY ocp.updated_at DESC`,
    [partnerId]
  );
  const approvals = res.rows || [];
  const approvedCount = approvals.filter((a) => a.status === 'APPROVED').length;
  const blockedCount = approvals.filter((a) => a.status === 'BLOCKED').length;
  let effectiveStatus = 'PENDING';
  if (approvedCount > 0) effectiveStatus = 'APPROVED';
  else if (blockedCount > 0) effectiveStatus = 'BLOCKED';

  return {
    approvals,
    effective_status: effectiveStatus,
    approved_companies_count: approvedCount,
  };
};

export const registerOutsourcePartner = async (payload = {}) => {
  await ensureOutsourceSchema();
  const fullName = String(payload.full_name || '').trim();
  const rawContact = payload.contact || payload.mobile_or_email || payload.email || payload.mobile || '';
  const password = String(payload.password || '');
  const city = String(payload.city || '').trim();
  const rawType = String(payload.partner_type || 'INDIVIDUAL').trim().toUpperCase();
  const partnerType = PARTNER_TYPES.includes(rawType) ? rawType : 'INDIVIDUAL';
  const companyName = partnerType === 'COMPANY' ? String(payload.company_name || fullName).trim() : null;
  const categories = normalizeCategoriesList(payload.categories);

  if (!fullName) throw createServiceError('Full Name is required.');
  const contactMeta = normalizeContactIdentifier(rawContact);
  if (!contactMeta.identifier) throw createServiceError('Mobile number or Email is required.');
  if (password.length < 6) throw createServiceError('Password must be at least 6 characters.');
  if (!city) throw createServiceError('City is required.');
  if (categories.length === 0) {
    throw createServiceError('Please select at least one work category.');
  }

  const existing = await query(
    `SELECT id FROM outsource_partners WHERE LOWER(contact_identifier) = LOWER($1) LIMIT 1`,
    [contactMeta.identifier]
  );
  if (existing.rowCount > 0) {
    throw createServiceError('An Outsource Partner account already exists with this Mobile/Email.', 409, 'DUPLICATE_PARTNER');
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);
  const id = `op-${crypto.randomUUID()}`;

  const insertRes = await query(
    `INSERT INTO outsource_partners (
      id, full_name, contact_identifier, mobile, email, password_hash,
      city, partner_type, company_name, categories, status, is_active,
      created_by_id, created_by_name, updated_by_id, updated_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PENDING',TRUE,$1,$2,$1,$2)
    RETURNING *`,
    [
      id,
      fullName,
      contactMeta.identifier,
      contactMeta.mobile,
      contactMeta.email,
      passwordHash,
      city,
      partnerType,
      companyName,
      categories,
    ]
  );

  const partner = sanitizePartner(insertRes.rows[0]);
  const token = signPartnerToken(partner);
  const summary = await getPartnerApprovalSummary(partner.id);

  return {
    partner: {
      ...partner,
      effective_status: summary.effective_status,
    },
    company_approvals: summary.approvals,
    token,
  };
};

export const loginOutsourcePartner = async ({ contact, password }) => {
  await ensureOutsourceSchema();
  const contactMeta = normalizeContactIdentifier(contact);
  if (!contactMeta.identifier || !password) {
    throw createServiceError('Mobile/Email and Password are required.');
  }

  const res = await query(
    `SELECT * FROM outsource_partners
     WHERE LOWER(contact_identifier) = LOWER($1)
        OR (email IS NOT NULL AND LOWER(email) = LOWER($1))
        OR (mobile IS NOT NULL AND mobile = $1)
     LIMIT 1`,
    [contactMeta.identifier]
  );

  if (res.rowCount === 0) {
    throw createServiceError('Invalid credentials. No partner account found.', 401, 'INVALID_CREDENTIALS');
  }

  const record = res.rows[0];
  if (record.is_active === false) {
    throw createServiceError('Partner account is inactive.', 403, 'ACCOUNT_INACTIVE');
  }

  const match = await bcrypt.compare(String(password), record.password_hash);
  if (!match) {
    throw createServiceError('Invalid credentials. Incorrect password.', 401, 'INVALID_CREDENTIALS');
  }

  await query(`UPDATE outsource_partners SET last_login = NOW(), updated_at = NOW() WHERE id = $1`, [record.id]);

  const partner = sanitizePartner(record);
  const token = signPartnerToken(partner);
  const summary = await getPartnerApprovalSummary(partner.id);

  return {
    partner: {
      ...partner,
      effective_status: summary.effective_status,
    },
    company_approvals: summary.approvals,
    token,
  };
};

export const listCompanyPartners = async (companyId, filters = {}) => {
  await ensureOutsourceSchema();
  const params = [companyId];
  const where = ['p.is_active = TRUE'];

  if (filters.status && PARTNER_APPROVAL_STATUSES.includes(String(filters.status).toUpperCase())) {
    params.push(String(filters.status).toUpperCase());
    where.push(`COALESCE(ocp.status, 'PENDING') = $${params.length}`);
  }

  if (filters.category && String(filters.category).trim() && String(filters.category).toUpperCase() !== 'ALL') {
    params.push(normalizeCategory(filters.category));
    where.push(`$${params.length} = ANY(p.categories)`);
  }

  if (filters.search && String(filters.search).trim()) {
    params.push(`%${String(filters.search).trim()}%`);
    where.push(
      `(p.full_name ILIKE $${params.length} OR p.city ILIKE $${params.length} OR COALESCE(p.company_name,'') ILIKE $${params.length} OR p.contact_identifier ILIKE $${params.length})`
    );
  }

  const res = await query(
    `SELECT p.id, p.full_name, p.contact_identifier, p.mobile, p.email, p.city,
            p.partner_type, p.company_name, p.categories, p.created_at, p.last_login,
            COALESCE(ocp.status, 'PENDING') AS status,
            ocp.approved_at, ocp.approved_by_name, ocp.notes AS company_notes,
            (SELECT COUNT(*)::int FROM outsource_jobs j WHERE j.company_id = $1 AND j.accepted_by_partner_id = p.id) AS total_jobs_count,
            (SELECT COUNT(*)::int FROM outsource_jobs j WHERE j.company_id = $1 AND j.accepted_by_partner_id = p.id AND j.status = 'COMPLETED') AS completed_jobs_count
     FROM outsource_partners p
     LEFT JOIN outsource_company_partners ocp
       ON ocp.partner_id = p.id AND ocp.company_id = $1
     WHERE ${where.join(' AND ')}
     ORDER BY
       CASE COALESCE(ocp.status, 'PENDING') WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
       p.created_at DESC`,
    params
  );

  return res.rows;
};

export const updateCompanyPartnerStatus = async ({ companyId, partnerId, status, notes = '', actor = {} }) => {
  await ensureOutsourceSchema();
  const nextStatus = String(status || '').trim().toUpperCase();
  if (!PARTNER_APPROVAL_STATUSES.includes(nextStatus)) {
    throw createServiceError(`Invalid status '${status}'. Expected PENDING, APPROVED, or BLOCKED.`);
  }

  const partnerCheck = await query(`SELECT id, status FROM outsource_partners WHERE id = $1`, [partnerId]);
  if (partnerCheck.rowCount === 0) {
    throw createServiceError('Outsource partner not found.', 404, 'PARTNER_NOT_FOUND');
  }

  const id = `ocp-${crypto.randomUUID()}`;
  const res = await query(
    `INSERT INTO outsource_company_partners (
      id, company_id, partner_id, status, approved_by_id, approved_by_name, approved_at, notes,
      created_by_id, created_by_name, updated_by_id, updated_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $4 = 'APPROVED' THEN NOW() ELSE NULL END, $7,$5,$6,$5,$6)
    ON CONFLICT (company_id, partner_id) DO UPDATE SET
      status = EXCLUDED.status,
      approved_by_id = EXCLUDED.approved_by_id,
      approved_by_name = EXCLUDED.approved_by_name,
      approved_at = CASE WHEN EXCLUDED.status = 'APPROVED' THEN NOW() ELSE outsource_company_partners.approved_at END,
      notes = COALESCE(NULLIF(EXCLUDED.notes, ''), outsource_company_partners.notes),
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = NOW()
    RETURNING *`,
    [id, companyId, partnerId, nextStatus, actor.id || null, actor.name || 'Admin', String(notes || '').trim()]
  );

  if (nextStatus === 'APPROVED' && partnerCheck.rows[0].status === 'PENDING') {
    await query(`UPDATE outsource_partners SET status = 'APPROVED', updated_at = NOW() WHERE id = $1`, [partnerId]);
  }

  return res.rows[0];
};

const generateNextJobCode = async (client, companyId) => {
  const res = await client.query(
    `SELECT COALESCE(MAX(
      CASE WHEN job_code ~ '^OUT-\\d+$' THEN SUBSTRING(job_code FROM 5)::int ELSE 1000 END
     ), 1000) AS max_num
     FROM outsource_jobs
     WHERE company_id = $1`,
    [companyId]
  );
  const nextNum = Number(res.rows[0]?.max_num || 1000) + 1;
  return `OUT-${nextNum}`;
};

export const createOutsourceJob = async ({ companyId, data = {}, actor = {} }) => {
  await ensureOutsourceSchema();
  const title = String(data.title || '').trim();
  const category = normalizeCategory(data.category);
  const quantityWeight = String(data.quantity_weight || '').trim();
  const expectedDeliveryDate = data.expected_delivery_date ? String(data.expected_delivery_date).trim() : null;
  const notes = String(data.notes || '').trim();
  const attachmentUrl = data.attachment_url ? String(data.attachment_url).trim() : null;
  const attachmentName = data.attachment_name ? String(data.attachment_name).trim() : null;
  const attachmentFileId = data.attachment_file_id ? String(data.attachment_file_id).trim() : null;
  const rawVisibility = String(data.visibility || 'OPEN_TO_ALL').trim().toUpperCase();
  const visibility = JOB_VISIBILITIES.includes(rawVisibility) ? rawVisibility : 'OPEN_TO_ALL';
  const assignedPartnerId =
    visibility === 'SPECIFIC_PARTNER' && data.assigned_partner_id
      ? String(data.assigned_partner_id).trim()
      : null;

  if (!title) throw createServiceError('Job title is required.');
  if (!category || !OUTSOURCE_CATEGORIES.includes(category)) {
    throw createServiceError(`Valid category is required (${OUTSOURCE_CATEGORIES.join(', ')}).`);
  }
  if (!quantityWeight) throw createServiceError('Quantity / Weight is required.');

  if (visibility === 'SPECIFIC_PARTNER') {
    if (!assignedPartnerId) {
      throw createServiceError('Please select a specific approved partner/worker.');
    }
    const partnerApproval = await query(
      `SELECT ocp.status
       FROM outsource_company_partners ocp
       JOIN outsource_partners p ON p.id = ocp.partner_id
       WHERE ocp.company_id = $1 AND ocp.partner_id = $2 AND p.is_active = TRUE
       LIMIT 1`,
      [companyId, assignedPartnerId]
    );
    if (partnerApproval.rowCount === 0 || partnerApproval.rows[0].status !== 'APPROVED') {
      throw createServiceError('Selected partner must be Approved by your company before direct job assignment.');
    }
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const jobId = `oj-${crypto.randomUUID()}`;
    const jobCode = await generateNextJobCode(client, companyId);

    const insertRes = await client.query(
      `INSERT INTO outsource_jobs (
        id, company_id, job_code, title, category, quantity_weight,
        expected_delivery_date, notes, attachment_url, attachment_name, attachment_file_id,
        visibility, assigned_partner_id, status,
        created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'OPEN',$14,$15,$14,$15)
      RETURNING *`,
      [
        jobId,
        companyId,
        jobCode,
        title,
        category,
        quantityWeight,
        expectedDeliveryDate || null,
        notes || null,
        attachmentUrl,
        attachmentName,
        attachmentFileId,
        visibility,
        assignedPartnerId,
        actor.id || null,
        actor.name || 'Company Admin',
      ]
    );

    await client.query(
      `INSERT INTO outsource_job_activity (
        id, job_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
      ) VALUES ($1,$2,$3,'COMPANY_USER',$4,$5,'CREATED',NULL,'OPEN',$6)`,
      [
        `oja-${crypto.randomUUID()}`,
        jobId,
        companyId,
        actor.id || null,
        actor.name || 'Company Admin',
        visibility === 'SPECIFIC_PARTNER' ? 'Created and assigned to specific partner' : 'Created as Open to All',
      ]
    );

    await client.query('COMMIT');
    return insertRes.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const listCompanyJobs = async (companyId, filters = {}) => {
  await ensureOutsourceSchema();
  const params = [companyId];
  const where = ['j.company_id = $1'];

  if (filters.status && JOB_STATUSES.includes(String(filters.status).toUpperCase())) {
    params.push(String(filters.status).toUpperCase());
    where.push(`j.status = $${params.length}`);
  }

  if (filters.visibility && JOB_VISIBILITIES.includes(String(filters.visibility).toUpperCase())) {
    params.push(String(filters.visibility).toUpperCase());
    where.push(`j.visibility = $${params.length}`);
  }

  if (filters.category && String(filters.category).trim() && String(filters.category).toUpperCase() !== 'ALL') {
    params.push(normalizeCategory(filters.category));
    where.push(`j.category = $${params.length}`);
  }

  if (filters.search && String(filters.search).trim()) {
    params.push(`%${String(filters.search).trim()}%`);
    where.push(
      `(j.title ILIKE $${params.length} OR j.job_code ILIKE $${params.length} OR COALESCE(j.notes,'') ILIKE $${params.length})`
    );
  }

  const res = await query(
    `SELECT j.*,
            ap.full_name AS assigned_partner_name,
            ap.company_name AS assigned_partner_company,
            ap.contact_identifier AS assigned_partner_contact,
            ap.city AS assigned_partner_city,
            acp.full_name AS accepted_partner_name,
            acp.company_name AS accepted_partner_company,
            acp.contact_identifier AS accepted_partner_contact,
            acp.city AS accepted_partner_city
     FROM outsource_jobs j
     LEFT JOIN outsource_partners ap ON ap.id = j.assigned_partner_id
     LEFT JOIN outsource_partners acp ON acp.id = j.accepted_by_partner_id
     WHERE ${where.join(' AND ')}
     ORDER BY j.created_at DESC
     LIMIT 500`,
    params
  );

  return res.rows;
};

export const cancelCompanyJob = async ({ companyId, jobId, reason = '', actor = {} }) => {
  await ensureOutsourceSchema();
  const existing = await query(
    `SELECT * FROM outsource_jobs WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [jobId, companyId]
  );
  if (existing.rowCount === 0) {
    throw createServiceError('Outsource job not found for this company.', 404, 'JOB_NOT_FOUND');
  }
  const job = existing.rows[0];
  if (!['OPEN', 'ACCEPTED'].includes(job.status)) {
    throw createServiceError(`Cannot cancel a job that is already ${job.status}.`);
  }

  const res = await query(
    `UPDATE outsource_jobs
     SET status = 'CANCELLED',
         cancelled_at = NOW(),
         cancellation_reason = $1,
         updated_by_id = $2,
         updated_by_name = $3,
         updated_at = NOW()
     WHERE id = $4 AND company_id = $5
     RETURNING *`,
    [String(reason || '').trim() || null, actor.id || null, actor.name || 'Company Admin', jobId, companyId]
  );

  await query(
    `INSERT INTO outsource_job_activity (
      id, job_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
    ) VALUES ($1,$2,$3,'COMPANY_USER',$4,$5,'CANCELLED',$6,'CANCELLED',$7)`,
    [
      `oja-${crypto.randomUUID()}`,
      jobId,
      companyId,
      actor.id || null,
      actor.name || 'Company Admin',
      job.status,
      String(reason || '').trim() || null,
    ]
  );

  return res.rows[0];
};

export const listPartnerAvailableJobs = async (partner) => {
  await ensureOutsourceSchema();
  const partnerCategories = normalizeCategoriesList(partner?.categories || []);
  if (partnerCategories.length === 0) return [];

  const lowerCategories = partnerCategories.map((c) => c.toLowerCase());

  const res = await query(
    `SELECT j.*,
            s.name AS company_name,
            s.slug AS company_slug,
            s.phone AS company_phone
     FROM outsource_jobs j
     JOIN outsource_company_partners ocp
       ON ocp.company_id = j.company_id
      AND ocp.partner_id = $1
      AND ocp.status = 'APPROVED'
     JOIN shops s ON s.id = j.company_id AND s.is_active = TRUE
     WHERE j.status = 'OPEN'
       AND LOWER(j.category) = ANY($2)
       AND (
         j.visibility = 'OPEN_TO_ALL'
         OR (j.visibility = 'SPECIFIC_PARTNER' AND j.assigned_partner_id = $1)
       )
     ORDER BY
       CASE WHEN j.visibility = 'SPECIFIC_PARTNER' THEN 0 ELSE 1 END,
       j.created_at DESC
     LIMIT 200`,
    [partner.id, lowerCategories]
  );

  return res.rows;
};

export const listPartnerAcceptedJobs = async (partnerId) => {
  await ensureOutsourceSchema();
  const res = await query(
    `SELECT j.*,
            s.name AS company_name,
            s.slug AS company_slug,
            s.phone AS company_phone
     FROM outsource_jobs j
     JOIN shops s ON s.id = j.company_id
     WHERE j.accepted_by_partner_id = $1
     ORDER BY
       CASE j.status WHEN 'IN_PROGRESS' THEN 0 WHEN 'ACCEPTED' THEN 1 WHEN 'COMPLETED' THEN 2 ELSE 3 END,
       j.updated_at DESC
     LIMIT 200`,
    [partnerId]
  );
  return res.rows;
};

export const acceptPartnerJob = async ({ partner, jobId }) => {
  await ensureOutsourceSchema();
  const jobRes = await query(`SELECT * FROM outsource_jobs WHERE id = $1 LIMIT 1`, [jobId]);
  if (jobRes.rowCount === 0) {
    throw createServiceError('Job not found.', 404, 'JOB_NOT_FOUND');
  }
  const job = jobRes.rows[0];

  const approvalRes = await query(
    `SELECT status FROM outsource_company_partners WHERE company_id = $1 AND partner_id = $2 LIMIT 1`,
    [job.company_id, partner.id]
  );
  if (approvalRes.rowCount === 0 || approvalRes.rows[0].status !== 'APPROVED') {
    throw createServiceError('Your account is not approved by this company.', 403, 'NOT_APPROVED');
  }

  const partnerCats = normalizeCategoriesList(partner.categories || []).map((c) => c.toLowerCase());
  if (!partnerCats.includes(String(job.category || '').toLowerCase())) {
    throw createServiceError('This job category does not match your registered categories.', 403, 'CATEGORY_MISMATCH');
  }

  if (job.visibility === 'SPECIFIC_PARTNER' && job.assigned_partner_id !== partner.id) {
    throw createServiceError('This job is assigned to a different partner.', 403, 'ASSIGNED_TO_OTHER');
  }

  if (job.status !== 'OPEN') {
    throw createServiceError('This job has already been accepted or closed.', 409, 'JOB_NOT_OPEN');
  }

  const updated = await query(
    `UPDATE outsource_jobs
     SET status = 'ACCEPTED',
         accepted_by_partner_id = $1,
         accepted_at = NOW(),
         updated_by_id = $1,
         updated_by_name = $2,
         updated_at = NOW()
     WHERE id = $3 AND status = 'OPEN'
     RETURNING *`,
    [partner.id, partner.full_name, jobId]
  );

  if (updated.rowCount === 0) {
    throw createServiceError('This job was just accepted by another partner.', 409, 'JOB_ALREADY_TAKEN');
  }

  await query(
    `INSERT INTO outsource_job_activity (
      id, job_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
    ) VALUES ($1,$2,$3,'PARTNER',$4,$5,'ACCEPTED','OPEN','ACCEPTED','Job accepted by partner')`,
    [`oja-${crypto.randomUUID()}`, jobId, job.company_id, partner.id, partner.full_name]
  );

  return updated.rows[0];
};

export const updatePartnerJobStatus = async ({ partner, jobId, status, completion_remarks = '' }) => {
  await ensureOutsourceSchema();
  const nextStatus = String(status || '').trim().toUpperCase();
  if (!['IN_PROGRESS', 'COMPLETED'].includes(nextStatus)) {
    throw createServiceError('Partners can only update status to IN_PROGRESS or COMPLETED.');
  }

  const jobRes = await query(
    `SELECT * FROM outsource_jobs WHERE id = $1 AND accepted_by_partner_id = $2 LIMIT 1`,
    [jobId, partner.id]
  );
  if (jobRes.rowCount === 0) {
    throw createServiceError('Accepted job not found for your account.', 404, 'JOB_NOT_FOUND');
  }
  const job = jobRes.rows[0];

  if (job.status === 'CANCELLED') {
    throw createServiceError('Cancelled jobs cannot be updated.');
  }
  if (job.status === 'COMPLETED') {
    throw createServiceError('This job is already marked Completed.');
  }
  if (nextStatus === 'IN_PROGRESS' && job.status !== 'ACCEPTED') {
    throw createServiceError('Only Accepted jobs can be started as In Progress.');
  }

  const remarks = String(completion_remarks || '').trim();
  const updated = await query(
    `UPDATE outsource_jobs
     SET status = $1::varchar,
         started_at = CASE WHEN $1 = 'IN_PROGRESS' AND started_at IS NULL THEN NOW() ELSE started_at END,
         completed_at = CASE WHEN $1 = 'COMPLETED' THEN NOW() ELSE completed_at END,
         completion_remarks = CASE WHEN $2 <> '' THEN $2 ELSE completion_remarks END,
         updated_by_id = $3,
         updated_by_name = $4,
         updated_at = NOW()
     WHERE id = $5 AND accepted_by_partner_id = $3
     RETURNING *`,
    [nextStatus, remarks, partner.id, partner.full_name, jobId]
  );

  await query(
    `INSERT INTO outsource_job_activity (
      id, job_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
    ) VALUES ($1,$2,$3,'PARTNER',$4,$5,'STATUS_UPDATED',$6,$7,$8)`,
    [
      `oja-${crypto.randomUUID()}`,
      jobId,
      job.company_id,
      partner.id,
      partner.full_name,
      job.status,
      nextStatus,
      remarks || null,
    ]
  );

  return updated.rows[0];
};
