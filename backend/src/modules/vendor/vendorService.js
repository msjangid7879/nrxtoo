import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { getClient, query } from '../../database/db.js';
import { ensureVendorSchema } from './vendorSchema.js';
import {
  REQUIREMENT_STATUSES,
  REQUIREMENT_VISIBILITIES,
  RESPONSE_STATUSES,
  VENDOR_APPROVAL_STATUSES,
  VENDOR_CATEGORIES,
  formatSpecificationSummary,
  normalizeCategoriesList,
  normalizeCategory,
  normalizeContactIdentifier,
  normalizeGstNumber,
  normalizeSpecifications,
} from './vendorConstants.js';

const createServiceError = (message, statusCode = 400, code = 'VENDOR_ERROR') => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
};

const sanitizeVendor = (row) => {
  if (!row) return null;
  const { password_hash: _ignored, ...rest } = row;
  return {
    ...rest,
    categories: Array.isArray(rest.categories) ? rest.categories : [],
  };
};

const signVendorToken = (vendor) =>
  jwt.sign(
    {
      type: 'vendor',
      vendorId: vendor.id,
      contactIdentifier: vendor.contact_identifier,
      businessName: vendor.business_name,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

const parseEstimatedPrice = (rawPrice) => {
  const rawStr = String(rawPrice ?? '').trim();
  if (!rawStr) return { numeric: null, text: null };
  const cleaned = rawStr.replace(/[,₹$\s]/g, '');
  const match = cleaned.match(/^(\d+(?:\.\d+)?)$/);
  return {
    numeric: match ? Number(match[1]) : null,
    text: rawStr.slice(0, 120),
  };
};

export const getVendorApprovalSummary = async (vendorId) => {
  await ensureVendorSchema();
  const res = await query(
    `SELECT vcv.company_id, vcv.status, vcv.approved_at, vcv.notes,
            s.name AS company_name, s.slug AS company_slug
     FROM vendor_company_vendors vcv
     JOIN shops s ON s.id = vcv.company_id
     WHERE vcv.vendor_id = $1
     ORDER BY vcv.updated_at DESC`,
    [vendorId]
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

export const registerVendor = async (payload = {}) => {
  await ensureVendorSchema();
  const businessName = String(payload.business_name || '').trim();
  const contactPerson = String(payload.contact_person || '').trim();
  const rawContact = payload.contact || payload.mobile_or_email || payload.email || payload.mobile || '';
  const password = String(payload.password || '');
  const gstNumber = normalizeGstNumber(payload.gst_number);
  const city = String(payload.city || '').trim();
  const categories = normalizeCategoriesList(payload.categories);

  if (!businessName) throw createServiceError('Business / Vendor Name is required.');
  if (!contactPerson) throw createServiceError('Contact Person is required.');
  const contactMeta = normalizeContactIdentifier(rawContact);
  if (!contactMeta.identifier) throw createServiceError('Mobile number or Email is required.');
  if (password.length < 6) throw createServiceError('Password must be at least 6 characters.');
  if (!city) throw createServiceError('City is required.');
  if (gstNumber && gstNumber.length > 20) {
    throw createServiceError('GST Number cannot exceed 20 characters.');
  }
  if (categories.length === 0) {
    throw createServiceError('Please select at least one material category.');
  }

  const existing = await query(
    `SELECT id FROM vendors WHERE LOWER(contact_identifier) = LOWER($1) LIMIT 1`,
    [contactMeta.identifier]
  );
  if (existing.rowCount > 0) {
    throw createServiceError(
      'A Vendor account already exists with this Mobile or Email.',
      409,
      'DUPLICATE_VENDOR'
    );
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);
  const id = `vnd-${crypto.randomUUID()}`;

  const insertRes = await query(
    `INSERT INTO vendors (
      id, business_name, contact_person, contact_identifier, mobile, email,
      password_hash, gst_number, city, categories, status, is_active,
      created_by_id, created_by_name, updated_by_id, updated_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PENDING',TRUE,$1,$2,$1,$2)
    RETURNING *`,
    [
      id,
      businessName,
      contactPerson,
      contactMeta.identifier,
      contactMeta.mobile,
      contactMeta.email,
      passwordHash,
      gstNumber,
      city,
      categories,
    ]
  );

  const vendor = sanitizeVendor(insertRes.rows[0]);
  const token = signVendorToken(vendor);
  const summary = await getVendorApprovalSummary(vendor.id);

  return {
    vendor: {
      ...vendor,
      effective_status: summary.effective_status,
    },
    company_approvals: summary.approvals,
    token,
  };
};

export const loginVendor = async ({ contact, password }) => {
  await ensureVendorSchema();
  const contactMeta = normalizeContactIdentifier(contact);
  if (!contactMeta.identifier || !password) {
    throw createServiceError('Mobile/Email and Password are required.');
  }

  const res = await query(
    `SELECT * FROM vendors
     WHERE LOWER(contact_identifier) = LOWER($1)
        OR (email IS NOT NULL AND LOWER(email) = LOWER($1))
        OR (mobile IS NOT NULL AND mobile = $1)
     LIMIT 1`,
    [contactMeta.identifier]
  );

  if (res.rowCount === 0) {
    throw createServiceError('Invalid credentials. No vendor account found.', 401, 'INVALID_CREDENTIALS');
  }

  const record = res.rows[0];
  if (record.is_active === false) {
    throw createServiceError('Vendor account is inactive.', 403, 'ACCOUNT_INACTIVE');
  }

  const match = await bcrypt.compare(String(password), record.password_hash);
  if (!match) {
    throw createServiceError('Invalid credentials. Incorrect password.', 401, 'INVALID_CREDENTIALS');
  }

  await query(`UPDATE vendors SET last_login = NOW(), updated_at = NOW() WHERE id = $1`, [record.id]);

  const vendor = sanitizeVendor(record);
  const token = signVendorToken(vendor);
  const summary = await getVendorApprovalSummary(vendor.id);

  return {
    vendor: {
      ...vendor,
      effective_status: summary.effective_status,
    },
    company_approvals: summary.approvals,
    token,
  };
};

// ============================================================
// COMPANY ADMIN ERP OPERATIONS (Multi-company isolated)
// ============================================================

export const listCompanyVendors = async (companyId, filters = {}) => {
  await ensureVendorSchema();
  const params = [companyId];
  const where = ['v.is_active = TRUE'];

  if (filters.status && VENDOR_APPROVAL_STATUSES.includes(String(filters.status).toUpperCase())) {
    params.push(String(filters.status).toUpperCase());
    where.push(`COALESCE(vcv.status, 'PENDING') = $${params.length}`);
  }

  if (filters.category && String(filters.category).trim() && String(filters.category).toUpperCase() !== 'ALL') {
    params.push(normalizeCategory(filters.category));
    where.push(`$${params.length} = ANY(v.categories)`);
  }

  if (filters.search && String(filters.search).trim()) {
    params.push(`%${String(filters.search).trim()}%`);
    where.push(
      `(v.business_name ILIKE $${params.length}
        OR v.contact_person ILIKE $${params.length}
        OR v.city ILIKE $${params.length}
        OR COALESCE(v.gst_number,'') ILIKE $${params.length}
        OR v.contact_identifier ILIKE $${params.length})`
    );
  }

  const res = await query(
    `SELECT v.id, v.business_name, v.contact_person, v.contact_identifier, v.mobile, v.email,
            v.gst_number, v.city, v.categories, v.created_at, v.last_login,
            COALESCE(vcv.status, 'PENDING') AS status,
            vcv.approved_at, vcv.approved_by_name, vcv.notes AS company_notes,
            (SELECT COUNT(*)::int FROM vendor_requirement_responses r
             WHERE r.company_id = $1 AND r.vendor_id = v.id) AS total_responses_count,
            (SELECT COUNT(*)::int FROM vendor_requirement_responses r
             WHERE r.company_id = $1 AND r.vendor_id = v.id AND r.status = 'FULFILLED') AS fulfilled_orders_count
     FROM vendors v
     LEFT JOIN vendor_company_vendors vcv
       ON vcv.vendor_id = v.id AND vcv.company_id = $1
     WHERE ${where.join(' AND ')}
     ORDER BY
       CASE COALESCE(vcv.status, 'PENDING') WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
       v.created_at DESC`,
    params
  );

  return res.rows;
};

export const updateCompanyVendorStatus = async ({ companyId, vendorId, status, notes = '', actor = {} }) => {
  await ensureVendorSchema();
  const nextStatus = String(status || '').trim().toUpperCase();
  if (!VENDOR_APPROVAL_STATUSES.includes(nextStatus)) {
    throw createServiceError(`Invalid status '${status}'. Expected PENDING, APPROVED, or BLOCKED.`);
  }

  const vendorCheck = await query(`SELECT id, status FROM vendors WHERE id = $1`, [vendorId]);
  if (vendorCheck.rowCount === 0) {
    throw createServiceError('Vendor not found.', 404, 'VENDOR_NOT_FOUND');
  }

  const id = `vcv-${crypto.randomUUID()}`;
  const res = await query(
    `INSERT INTO vendor_company_vendors (
      id, company_id, vendor_id, status, approved_by_id, approved_by_name, approved_at, notes,
      created_by_id, created_by_name, updated_by_id, updated_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $4 = 'APPROVED' THEN NOW() ELSE NULL END, $7,$5,$6,$5,$6)
    ON CONFLICT (company_id, vendor_id) DO UPDATE SET
      status = EXCLUDED.status,
      approved_by_id = EXCLUDED.approved_by_id,
      approved_by_name = EXCLUDED.approved_by_name,
      approved_at = CASE WHEN EXCLUDED.status = 'APPROVED' THEN NOW() ELSE vendor_company_vendors.approved_at END,
      notes = COALESCE(NULLIF(EXCLUDED.notes, ''), vendor_company_vendors.notes),
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = NOW()
    RETURNING *`,
    [id, companyId, vendorId, nextStatus, actor.id || null, actor.name || 'Admin', String(notes || '').trim()]
  );

  if (nextStatus === 'APPROVED' && vendorCheck.rows[0].status === 'PENDING') {
    await query(`UPDATE vendors SET status = 'APPROVED', updated_at = NOW() WHERE id = $1`, [vendorId]);
  }

  return res.rows[0];
};

const generateNextReqCode = async (client, companyId) => {
  const res = await client.query(
    `SELECT COALESCE(MAX(
      CASE WHEN req_code ~ '^REQ-\\d+$' THEN SUBSTRING(req_code FROM 5)::int ELSE 1000 END
     ), 1000) AS max_num
     FROM vendor_requirements
     WHERE company_id = $1`,
    [companyId]
  );
  const nextNum = Number(res.rows[0]?.max_num || 1000) + 1;
  return `REQ-${nextNum}`;
};

export const createVendorRequirement = async ({ companyId, data = {}, actor = {} }) => {
  await ensureVendorSchema();
  const title = String(data.title || '').trim();
  const category = normalizeCategory(data.category);
  const specifications = normalizeSpecifications(data.specifications || {});
  const specSummary = String(data.spec_summary || formatSpecificationSummary(specifications)).trim();
  const requiredQuantity = String(data.required_quantity || '').trim();
  const requiredByDate = data.required_by_date ? String(data.required_by_date).trim() : null;
  const referenceImageUrl = data.reference_image_url ? String(data.reference_image_url).trim() : null;
  const referenceImageName = data.reference_image_name ? String(data.reference_image_name).trim() : null;
  const referenceImageFileId = data.reference_image_file_id ? String(data.reference_image_file_id).trim() : null;
  const rawVisibility = String(data.visibility || 'OPEN_TO_ALL').trim().toUpperCase();
  const visibility = REQUIREMENT_VISIBILITIES.includes(rawVisibility) ? rawVisibility : 'OPEN_TO_ALL';
  const targetVendorId =
    visibility === 'SPECIFIC_VENDOR' && data.target_vendor_id
      ? String(data.target_vendor_id).trim()
      : null;

  if (!title) throw createServiceError('Requirement title is required.');
  if (!category || !VENDOR_CATEGORIES.includes(category)) {
    throw createServiceError(`Valid category is required (${VENDOR_CATEGORIES.join(', ')}).`);
  }
  if (!requiredQuantity) throw createServiceError('Required Quantity / Carats / Weight is required.');

  if (visibility === 'SPECIFIC_VENDOR') {
    if (!targetVendorId) {
      throw createServiceError('Please select a specific approved vendor.');
    }
    const vendorApproval = await query(
      `SELECT vcv.status
       FROM vendor_company_vendors vcv
       JOIN vendors v ON v.id = vcv.vendor_id
       WHERE vcv.company_id = $1 AND vcv.vendor_id = $2 AND v.is_active = TRUE
       LIMIT 1`,
      [companyId, targetVendorId]
    );
    if (vendorApproval.rowCount === 0 || vendorApproval.rows[0].status !== 'APPROVED') {
      throw createServiceError('Selected vendor must be Approved by your company before direct assignment.');
    }
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const reqId = `vrq-${crypto.randomUUID()}`;
    const reqCode = await generateNextReqCode(client, companyId);

    const insertRes = await client.query(
      `INSERT INTO vendor_requirements (
        id, company_id, req_code, title, category, specifications, spec_summary,
        required_quantity, required_by_date,
        reference_image_url, reference_image_name, reference_image_file_id,
        visibility, target_vendor_id, status,
        created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,'OPEN',$15,$16,$15,$16)
      RETURNING *`,
      [
        reqId,
        companyId,
        reqCode,
        title,
        category,
        JSON.stringify(specifications),
        specSummary || null,
        requiredQuantity,
        requiredByDate || null,
        referenceImageUrl,
        referenceImageName,
        referenceImageFileId,
        visibility,
        targetVendorId,
        actor.id || null,
        actor.name || 'Company Admin',
      ]
    );

    await client.query(
      `INSERT INTO vendor_requirement_activity (
        id, requirement_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
      ) VALUES ($1,$2,$3,'COMPANY_USER',$4,$5,'CREATED',NULL,'OPEN',$6)`,
      [
        `vra-${crypto.randomUUID()}`,
        reqId,
        companyId,
        actor.id || null,
        actor.name || 'Company Admin',
        visibility === 'SPECIFIC_VENDOR' ? 'Posted for specific vendor' : 'Posted as Open to All',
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

export const listCompanyRequirements = async (companyId, filters = {}) => {
  await ensureVendorSchema();
  const params = [companyId];
  const where = ['r.company_id = $1'];

  if (filters.status && REQUIREMENT_STATUSES.includes(String(filters.status).toUpperCase())) {
    params.push(String(filters.status).toUpperCase());
    where.push(`r.status = $${params.length}`);
  }

  if (filters.visibility && REQUIREMENT_VISIBILITIES.includes(String(filters.visibility).toUpperCase())) {
    params.push(String(filters.visibility).toUpperCase());
    where.push(`r.visibility = $${params.length}`);
  }

  if (filters.category && String(filters.category).trim() && String(filters.category).toUpperCase() !== 'ALL') {
    params.push(normalizeCategory(filters.category));
    where.push(`r.category = $${params.length}`);
  }

  if (filters.search && String(filters.search).trim()) {
    params.push(`%${String(filters.search).trim()}%`);
    where.push(
      `(r.title ILIKE $${params.length} OR r.req_code ILIKE $${params.length} OR COALESCE(r.spec_summary,'') ILIKE $${params.length})`
    );
  }

  const res = await query(
    `SELECT r.*,
            tv.business_name AS target_vendor_name,
            tv.contact_person AS target_vendor_contact_person,
            tv.city AS target_vendor_city,
            av.business_name AS accepted_vendor_name,
            av.contact_person AS accepted_vendor_contact_person,
            av.city AS accepted_vendor_city,
            av.mobile AS accepted_vendor_mobile,
            av.email AS accepted_vendor_email,
            rr.id AS response_id,
            rr.availability_note AS response_availability_note,
            rr.estimated_price AS response_estimated_price,
            rr.estimated_price_text AS response_estimated_price_text,
            rr.expected_delivery_date AS response_expected_delivery_date,
            rr.status AS response_status,
            rr.vendor_remarks AS response_vendor_remarks,
            rr.responded_at AS response_responded_at
     FROM vendor_requirements r
     LEFT JOIN vendors tv ON tv.id = r.target_vendor_id
     LEFT JOIN vendors av ON av.id = r.accepted_by_vendor_id
     LEFT JOIN vendor_requirement_responses rr
       ON rr.requirement_id = r.id
      AND (rr.id = r.selected_response_id OR rr.vendor_id = r.accepted_by_vendor_id)
     WHERE ${where.join(' AND ')}
     ORDER BY r.created_at DESC
     LIMIT 500`,
    params
  );

  return res.rows;
};

export const updateCompanyRequirementStatus = async ({
  companyId,
  requirementId,
  status,
  reason = '',
  actor = {},
}) => {
  await ensureVendorSchema();
  const nextStatus = String(status || '').trim().toUpperCase();
  if (!REQUIREMENT_STATUSES.includes(nextStatus)) {
    throw createServiceError(
      `Invalid status '${status}'. Expected one of: ${REQUIREMENT_STATUSES.join(', ')}.`
    );
  }

  const existing = await query(
    `SELECT * FROM vendor_requirements WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [requirementId, companyId]
  );
  if (existing.rowCount === 0) {
    throw createServiceError('Requirement not found for this company.', 404, 'REQUIREMENT_NOT_FOUND');
  }
  const current = existing.rows[0];

  const cleanReason = String(reason || '').trim() || null;
  const res = await query(
    `UPDATE vendor_requirements
     SET status = $1::varchar,
         fulfilled_at = CASE WHEN $1 = 'FULFILLED' THEN COALESCE(fulfilled_at, NOW()) ELSE fulfilled_at END,
         closed_at = CASE WHEN $1 = 'CLOSED' THEN COALESCE(closed_at, NOW()) ELSE NULL END,
         closure_reason = CASE WHEN $1 = 'CLOSED' THEN COALESCE($2, closure_reason) ELSE closure_reason END,
         updated_by_id = $3,
         updated_by_name = $4,
         updated_at = NOW()
     WHERE id = $5 AND company_id = $6
     RETURNING *`,
    [nextStatus, cleanReason, actor.id || null, actor.name || 'Company Admin', requirementId, companyId]
  );

  if (nextStatus === 'FULFILLED' && current.selected_response_id) {
    await query(
      `UPDATE vendor_requirement_responses
       SET status = 'FULFILLED',
           fulfilled_at = COALESCE(fulfilled_at, NOW()),
           updated_by_id = $1,
           updated_by_name = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [actor.id || null, actor.name || 'Company Admin', current.selected_response_id]
    );
  }

  await query(
    `INSERT INTO vendor_requirement_activity (
      id, requirement_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
    ) VALUES ($1,$2,$3,'COMPANY_USER',$4,$5,'STATUS_UPDATED',$6,$7,$8)`,
    [
      `vra-${crypto.randomUUID()}`,
      requirementId,
      companyId,
      actor.id || null,
      actor.name || 'Company Admin',
      current.status,
      nextStatus,
      cleanReason,
    ]
  );

  return res.rows[0];
};

// ============================================================
// VENDOR PORTAL OPERATIONS (/api/vendor/portal/*)
// ============================================================

export const listVendorOpenRequirements = async (vendor) => {
  await ensureVendorSchema();
  const vendorCategories = normalizeCategoriesList(vendor?.categories || []);
  if (vendorCategories.length === 0) return [];

  const lowerCategories = vendorCategories.map((c) => c.toLowerCase());

  const res = await query(
    `SELECT r.*,
            s.name AS company_name,
            s.slug AS company_slug,
            s.phone AS company_phone
     FROM vendor_requirements r
     JOIN vendor_company_vendors vcv
       ON vcv.company_id = r.company_id
      AND vcv.vendor_id = $1
      AND vcv.status = 'APPROVED'
     JOIN shops s ON s.id = r.company_id AND s.is_active = TRUE
     WHERE r.status = 'OPEN'
       AND LOWER(r.category) = ANY($2)
       AND (
         r.visibility = 'OPEN_TO_ALL'
         OR (r.visibility = 'SPECIFIC_VENDOR' AND r.target_vendor_id = $1)
       )
       AND NOT EXISTS (
         SELECT 1 FROM vendor_requirement_responses rr
         WHERE rr.requirement_id = r.id AND rr.vendor_id = $1
       )
     ORDER BY
       CASE WHEN r.visibility = 'SPECIFIC_VENDOR' THEN 0 ELSE 1 END,
       r.created_at DESC
     LIMIT 200`,
    [vendor.id, lowerCategories]
  );

  return res.rows;
};

export const listVendorResponses = async (vendorId) => {
  await ensureVendorSchema();
  const res = await query(
    `SELECT rr.*,
            r.req_code,
            r.title,
            r.category,
            r.specifications,
            r.spec_summary,
            r.required_quantity,
            r.required_by_date,
            r.reference_image_url,
            r.reference_image_name,
            r.visibility,
            r.status AS requirement_status,
            s.name AS company_name,
            s.slug AS company_slug,
            s.phone AS company_phone
     FROM vendor_requirement_responses rr
     JOIN vendor_requirements r ON r.id = rr.requirement_id
     JOIN shops s ON s.id = rr.company_id
     WHERE rr.vendor_id = $1
     ORDER BY
       CASE rr.status WHEN 'ACCEPTED' THEN 0 WHEN 'DISPATCHED' THEN 1 ELSE 2 END,
       rr.updated_at DESC
     LIMIT 200`,
    [vendorId]
  );

  return res.rows;
};

export const respondToRequirement = async ({ vendor, requirementId, payload = {} }) => {
  await ensureVendorSchema();
  const availabilityNote = String(payload.availability_note || '').trim();
  const priceMeta = parseEstimatedPrice(payload.estimated_price);
  const expectedDeliveryDate = payload.expected_delivery_date
    ? String(payload.expected_delivery_date).trim()
    : null;

  if (!availabilityNote) {
    throw createServiceError('Please enter an availability note before submitting.');
  }

  const reqRes = await query(`SELECT * FROM vendor_requirements WHERE id = $1 LIMIT 1`, [requirementId]);
  if (reqRes.rowCount === 0) {
    throw createServiceError('Requirement not found.', 404, 'REQUIREMENT_NOT_FOUND');
  }
  const reqRow = reqRes.rows[0];

  const approvalRes = await query(
    `SELECT status FROM vendor_company_vendors WHERE company_id = $1 AND vendor_id = $2 LIMIT 1`,
    [reqRow.company_id, vendor.id]
  );
  if (approvalRes.rowCount === 0 || approvalRes.rows[0].status !== 'APPROVED') {
    throw createServiceError('Your vendor account is not approved by this company.', 403, 'NOT_APPROVED');
  }

  const vendorCats = normalizeCategoriesList(vendor.categories || []).map((c) => c.toLowerCase());
  if (!vendorCats.includes(String(reqRow.category || '').toLowerCase())) {
    throw createServiceError(
      'This requirement category does not match your registered categories.',
      403,
      'CATEGORY_MISMATCH'
    );
  }

  if (reqRow.visibility === 'SPECIFIC_VENDOR' && reqRow.target_vendor_id !== vendor.id) {
    throw createServiceError('This requirement is assigned to a specific vendor.', 403, 'ASSIGNED_TO_OTHER');
  }

  if (reqRow.status !== 'OPEN') {
    throw createServiceError(
      'This requirement has already received an accepted quote or been closed.',
      409,
      'REQUIREMENT_NOT_OPEN'
    );
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const responseId = `vrr-${crypto.randomUUID()}`;
    const updatedReq = await client.query(
      `UPDATE vendor_requirements
       SET status = 'QUOTE_ACCEPTED',
           accepted_by_vendor_id = $1,
           selected_response_id = $2,
           accepted_at = NOW(),
           awarded_rate = COALESCE($3, awarded_rate),
           updated_by_id = $1,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND status = 'OPEN'
       RETURNING *`,
      [vendor.id, responseId, priceMeta.numeric, vendor.business_name, requirementId]
    );

    if (updatedReq.rowCount === 0) {
      throw createServiceError(
        'This requirement was just accepted by another vendor.',
        409,
        'REQUIREMENT_ALREADY_ACCEPTED'
      );
    }

    const insertResp = await client.query(
      `INSERT INTO vendor_requirement_responses (
        id, requirement_id, company_id, vendor_id,
        availability_note, estimated_price, estimated_price_text, expected_delivery_date,
        status, is_selected, created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ACCEPTED',TRUE,$4,$9,$4,$9)
      RETURNING *`,
      [
        responseId,
        requirementId,
        reqRow.company_id,
        vendor.id,
        availabilityNote,
        priceMeta.numeric,
        priceMeta.text,
        expectedDeliveryDate || null,
        vendor.business_name,
      ]
    );

    await client.query(
      `INSERT INTO vendor_requirement_activity (
        id, requirement_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks, payload
      ) VALUES ($1,$2,$3,'VENDOR',$4,$5,'RESPONDED','OPEN','QUOTE_ACCEPTED',$6,$7::jsonb)`,
      [
        `vra-${crypto.randomUUID()}`,
        requirementId,
        reqRow.company_id,
        vendor.id,
        vendor.business_name,
        availabilityNote,
        JSON.stringify({
          estimated_price: priceMeta.numeric,
          estimated_price_text: priceMeta.text,
          expected_delivery_date: expectedDeliveryDate || null,
        }),
      ]
    );

    await client.query('COMMIT');
    return {
      requirement: updatedReq.rows[0],
      response: insertResp.rows[0],
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const updateVendorResponseStatus = async ({
  vendor,
  responseId,
  status,
  vendor_remarks = '',
}) => {
  await ensureVendorSchema();
  const nextStatus = String(status || '').trim().toUpperCase();
  if (!['DISPATCHED', 'FULFILLED'].includes(nextStatus)) {
    throw createServiceError('Vendors can only update response status to DISPATCHED or FULFILLED.');
  }

  const respRes = await query(
    `SELECT rr.*, r.status AS requirement_status
     FROM vendor_requirement_responses rr
     JOIN vendor_requirements r ON r.id = rr.requirement_id
     WHERE rr.id = $1 AND rr.vendor_id = $2
     LIMIT 1`,
    [responseId, vendor.id]
  );
  if (respRes.rowCount === 0) {
    throw createServiceError('Accepted response / order not found for your account.', 404, 'RESPONSE_NOT_FOUND');
  }
  const current = respRes.rows[0];

  if (current.requirement_status === 'CLOSED') {
    throw createServiceError('This requirement has been closed by the company.');
  }
  if (current.status === 'FULFILLED') {
    throw createServiceError('This order is already marked Fulfilled.');
  }
  if (nextStatus === 'DISPATCHED' && current.status !== 'ACCEPTED') {
    throw createServiceError('Only Accepted orders can be marked as Dispatched.');
  }

  const remarks = String(vendor_remarks || '').trim();
  const updated = await query(
    `UPDATE vendor_requirement_responses
     SET status = $1::varchar,
         dispatched_at = CASE WHEN $1 = 'DISPATCHED' AND dispatched_at IS NULL THEN NOW() ELSE dispatched_at END,
         fulfilled_at = CASE WHEN $1 = 'FULFILLED' THEN NOW() ELSE fulfilled_at END,
         vendor_remarks = CASE WHEN $2 <> '' THEN $2 ELSE vendor_remarks END,
         updated_by_id = $3,
         updated_by_name = $4,
         updated_at = NOW()
     WHERE id = $5 AND vendor_id = $3
     RETURNING *`,
    [nextStatus, remarks, vendor.id, vendor.business_name, responseId]
  );

  if (nextStatus === 'FULFILLED' && current.requirement_status !== 'CLOSED') {
    await query(
      `UPDATE vendor_requirements
       SET status = 'FULFILLED',
           fulfilled_at = COALESCE(fulfilled_at, NOW()),
           updated_by_id = $1,
           updated_by_name = $2,
           updated_at = NOW()
       WHERE id = $3 AND status <> 'CLOSED'`,
      [vendor.id, vendor.business_name, current.requirement_id]
    );
  }

  await query(
    `INSERT INTO vendor_requirement_activity (
      id, requirement_id, company_id, actor_type, actor_id, actor_name, action, from_status, to_status, remarks
    ) VALUES ($1,$2,$3,'VENDOR',$4,$5,'RESPONSE_STATUS_UPDATED',$6,$7,$8)`,
    [
      `vra-${crypto.randomUUID()}`,
      current.requirement_id,
      current.company_id,
      vendor.id,
      vendor.business_name,
      current.status,
      nextStatus,
      remarks || null,
    ]
  );

  return updated.rows[0];
};
