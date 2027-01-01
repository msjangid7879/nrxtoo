import crypto from 'crypto';
import { query } from '../../database/db.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import {
  computeDesignPipelineStages,
  DESIGN_STAGE_META,
  getNextDesignStage,
  MAX_REFERENCE_IMAGES,
} from '../../utils/designPipeline.js';
import { ensureChatTables } from '../chats/chatsController.js';
import { emitFmsDomainEvent, ensureFmsAutomationTables } from '../fms/fmsAutomationService.js';
import { ensureStorefrontCustomerTables } from '../storefront/storefrontCustomerController.js';
import { ensureSkuBomTables } from './skuBomController.js';
import { ensureNpdSchema } from '../manufacturing/npdSchema.js';
import { routeClientPortalDesignToNpdAndPipeline } from '../manufacturing/npdClientIntake.js';

let designRequestsEnsured = false;
let designRequestsEnsurePromise = null;

const isPgDatabaseError = (err) =>
  Boolean(
    err &&
      typeof err === 'object' &&
      (err.routine ||
        err.position !== undefined ||
        err.severity ||
        /^[0-9A-Z]{5}$/.test(String(err.code || '')))
  );

const sendDesignPipelineError = (res, err, logTag, fallbackMessage) => {
  console.error(`[${logTag} Error]:`, err);
  const pgCode = String(err?.code || '');
  if (pgCode === '23505') {
    return res.status(409).json({
      success: false,
      message: 'A design request with that identifier already exists. Please retry.',
      code: 'DESIGN_REQUEST_CONFLICT',
    });
  }
  if (pgCode === '23503' || pgCode === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Invalid or missing reference on design request.',
      code: 'DESIGN_REQUEST_INVALID_REFERENCE',
    });
  }
  const status = Number(err?.statusCode || 500);
  const safeMessage =
    isPgDatabaseError(err) || status >= 500
      ? fallbackMessage
      : String(err?.message || fallbackMessage);
  return res.status(status).json({
    success: false,
    message: safeMessage,
    code: 'DESIGN_PIPELINE_ERROR',
  });
};

export const ensureDesignRequestTables = async () => {
  if (designRequestsEnsured) return;
  if (designRequestsEnsurePromise) return designRequestsEnsurePromise;

  designRequestsEnsurePromise = (async () => {
    await ensureSkuBomTables();
    await ensureStorefrontCustomerTables();
    await ensureFmsAutomationTables();
    await ensureChatTables();
    await ensureNpdSchema();

    await query(`
      CREATE TABLE IF NOT EXISTS design_requests (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        request_no VARCHAR(40) NOT NULL,
        title VARCHAR(200) NOT NULL,
        request_type VARCHAR(40) NOT NULL DEFAULT 'NEW_INTERNAL',
        base_sku_id VARCHAR(36),
        base_sku VARCHAR(80),
        client_id INTEGER,
        client_code VARCHAR(40),
        client_name VARCHAR(180),
        source_inquiry_id VARCHAR(64),
        is_stone_based BOOLEAN DEFAULT FALSE,
        workflow_stages JSONB NOT NULL DEFAULT '["CAD_DEPT","APPROVAL"]'::jsonb,
        current_stage VARCHAR(40) NOT NULL DEFAULT 'CAD_DEPT',
        status VARCHAR(40) NOT NULL DEFAULT 'IN_PROGRESS',
        category VARCHAR(80) DEFAULT 'Jewellery',
        metal VARCHAR(60) DEFAULT 'Gold',
        fineness VARCHAR(40) DEFAULT '22K (916)',
        color VARCHAR(40) DEFAULT 'Yellow',
        size VARCHAR(40) DEFAULT '',
        target_gross_wt NUMERIC(12,3) DEFAULT 0,
        target_net_wt NUMERIC(12,3) DEFAULT 0,
        design_brief TEXT DEFAULT '',
        reference_images JSONB DEFAULT '[]'::jsonb,
        stone_specs JSONB DEFAULT '[]'::jsonb,
        cad_assigned_by_id VARCHAR(80),
        cad_assigned_by_name VARCHAR(180),
        cad_assignee_id VARCHAR(80),
        cad_assignee_name VARCHAR(180),
        cad_assignment_mode VARCHAR(30),
        cad_target_at TIMESTAMP WITH TIME ZONE,
        cad_assigned_at TIMESTAMP WITH TIME ZONE,
        cad_files JSONB DEFAULT '[]'::jsonb,
        render_images JSONB DEFAULT '[]'::jsonb,
        cad_notes TEXT DEFAULT '',
        rework_count INTEGER NOT NULL DEFAULT 0,
        last_rejection_remarks TEXT DEFAULT '',
        approved_by_id VARCHAR(80),
        approved_by_name VARCHAR(180),
        approved_at TIMESTAMP WITH TIME ZONE,
        resulting_sku_id VARCHAR(36),
        resulting_sku VARCHAR(80),
        created_by_id VARCHAR(80),
        created_by_name VARCHAR(180),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_by_id VARCHAR(80),
        updated_by_name VARCHAR(180),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(shop_id, request_no)
      )
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS design_request_history (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        request_id VARCHAR(36) NOT NULL REFERENCES design_requests(id) ON DELETE CASCADE,
        action_type VARCHAR(50) NOT NULL,
        from_stage VARCHAR(40),
        to_stage VARCHAR(40),
        assignee_id VARCHAR(80),
        assignee_name VARCHAR(180),
        target_at TIMESTAMP WITH TIME ZONE,
        rework_cycle INTEGER NOT NULL DEFAULT 0,
        remarks TEXT DEFAULT '',
        attachments_json JSONB DEFAULT '[]'::jsonb,
        created_by_id VARCHAR(80),
        created_by_name VARCHAR(180),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_by_id VARCHAR(80),
        updated_by_name VARCHAR(180),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Ensure source_channel + npd_request linkage columns exist on design_requests
    await query(`ALTER TABLE design_requests ADD COLUMN IF NOT EXISTS source_channel VARCHAR(40) DEFAULT 'INTERNAL'`);
    await query(`ALTER TABLE design_requests ADD COLUMN IF NOT EXISTS npd_request_id VARCHAR(36)`);
    await query(`ALTER TABLE design_requests ADD COLUMN IF NOT EXISTS npd_request_code VARCHAR(40)`);

    // Idempotent column + null-backfill migration BEFORE creating indexes on audit columns
    for (const tbl of ['design_requests', 'design_request_history']) {
      await query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS created_by_id VARCHAR(80)`);
      await query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(180)`);
      await query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()`);
      await query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS updated_by_id VARCHAR(80)`);
      await query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS updated_by_name VARCHAR(180)`);
      await query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()`);
      await query(`UPDATE ${tbl} SET created_at = NOW() WHERE created_at IS NULL`);
      await query(`UPDATE ${tbl} SET updated_at = COALESCE(updated_at, created_at, NOW()) WHERE updated_at IS NULL`);
      await query(`ALTER TABLE ${tbl} ALTER COLUMN created_at SET DEFAULT NOW()`);
      await query(`ALTER TABLE ${tbl} ALTER COLUMN updated_at SET DEFAULT NOW()`);
      await query(`ALTER TABLE ${tbl} ALTER COLUMN created_at SET NOT NULL`);
      await query(`ALTER TABLE ${tbl} ALTER COLUMN updated_at SET NOT NULL`);
    }

    // Ensure users table has optional team assignment columns used by GET /design-requests/team
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS department VARCHAR(80) DEFAULT ''`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS designation VARCHAR(100)`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS hr_level VARCHAR(50) DEFAULT 'STANDARD'`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()`);
    await query(`UPDATE users SET created_at = NOW() WHERE created_at IS NULL`);
    await query(`UPDATE users SET updated_at = COALESCE(updated_at, created_at, NOW()) WHERE updated_at IS NULL`);

    await query(
      `CREATE INDEX IF NOT EXISTS idx_design_req_shop_stage ON design_requests (shop_id, current_stage, status, created_at DESC)`
    );
    await query(
      `CREATE INDEX IF NOT EXISTS idx_design_req_hist_req ON design_request_history (shop_id, request_id, created_at ASC)`
    );

    await ensureAuditColumnsForTables(['design_requests', 'design_request_history', 'users']);
    designRequestsEnsured = true;
  })();

  try {
    await designRequestsEnsurePromise;
  } catch (err) {
    designRequestsEnsurePromise = null;
    throw err;
  }
};

const getNextDesignRequestNo = async (shopId) => {
  const res = await query(
    `SELECT request_no FROM design_requests WHERE shop_id = $1`,
    [shopId]
  );
  let maxNum = 1000;
  for (const r of res.rows || []) {
    const m = String(r.request_no || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `DR-${maxNum + 1}`;
};

const normalizeFileEntries = (arr = []) =>
  (Array.isArray(arr) ? arr : [])
    .map((item) => {
      if (typeof item === 'string') {
        const cleanUrl = item.trim();
        if (!cleanUrl) return null;
        const namePart = cleanUrl.split('/').pop()?.split('?')[0] || 'asset';
        const ext = namePart.includes('.') ? namePart.split('.').pop().toLowerCase() : '';
        return { url: cleanUrl, file_name: namePart, file_ext: ext };
      }
      if (item && typeof item === 'object' && item.url) {
        const cleanUrl = String(item.url).trim();
        const fileName = String(item.file_name || item.original_name || cleanUrl.split('/').pop() || 'file').trim();
        const ext = String(item.file_ext || (fileName.includes('.') ? fileName.split('.').pop() : '')).toLowerCase();
        return {
          id: item.id || null,
          url: cleanUrl,
          file_name: fileName,
          file_ext: ext,
          size_bytes: Number(item.size_bytes || 0),
          uploaded_by_name: item.uploaded_by_name || null,
          uploaded_at: item.uploaded_at || null,
        };
      }
      return null;
    })
    .filter(Boolean);

const normalizeUrlList = (arr = []) =>
  Array.from(
    new Set(
      (Array.isArray(arr) ? arr : [])
        .map((x) => (typeof x === 'string' ? x.trim() : String(x?.url || '').trim()))
        .filter(Boolean)
    )
  );

const normalizeStoneSpecs = (arr = []) =>
  (Array.isArray(arr) ? arr : [])
    .filter((s) => s && (s.stone_type || s.stone_sku || s.shape || s.pcs || s.total_ct))
    .map((s) => {
      const pcs = Number(s.pcs || 0);
      const wtPer = Number(s.wt_per_pcs || 0);
      const totalCt =
        s.total_ct !== undefined && s.total_ct !== '' && s.total_ct !== null
          ? Number(s.total_ct)
          : Math.round((pcs * wtPer + Number.EPSILON) * 1000) / 1000;
      return {
        stone_sku: String(s.stone_sku || '').trim(),
        stone_type: String(s.stone_type || 'Diamond').trim(),
        shape: String(s.shape || '').trim(),
        quality: String(s.quality || '').trim(),
        color: String(s.color || '').trim(),
        size: String(s.size || '').trim(),
        pcs: Number.isFinite(pcs) ? pcs : 0,
        wt_per_pcs: Number.isFinite(wtPer) ? wtPer : 0,
        total_ct: Number.isFinite(totalCt) ? totalCt : 0,
        setting_type: String(s.setting_type || '').trim(),
        notes: String(s.notes || '').trim(),
      };
    });

const recordHistory = async ({
  shopId,
  requestId,
  actionType,
  fromStage = null,
  toStage = null,
  assigneeId = null,
  assigneeName = null,
  targetAt = null,
  reworkCycle = 0,
  remarks = '',
  attachments = [],
  actor = { id: null, name: null },
}) => {
  await query(
    `INSERT INTO design_request_history (
       id, shop_id, request_id, action_type, from_stage, to_stage,
       assignee_id, assignee_name, target_at, rework_cycle, remarks, attachments_json,
       created_by_id, created_by_name, updated_by_id, updated_by_name
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$13,$14)`,
    [
      crypto.randomUUID(),
      shopId,
      requestId,
      actionType,
      fromStage,
      toStage,
      assigneeId,
      assigneeName,
      targetAt,
      Number(reworkCycle || 0),
      String(remarks || '').trim(),
      JSON.stringify(attachments || []),
      actor.id,
      actor.name,
    ]
  );
};

const ensureDesignPipelineChatRoom = async (shopId) => {
  const existing = await query(
    `SELECT id FROM chat_rooms WHERE shop_id = $1 AND LOWER(COALESCE(name, '')) = 'design pipeline' LIMIT 1`,
    [shopId]
  );
  if (existing.rowCount > 0) return existing.rows[0].id;
  const roomId = crypto.randomUUID();
  await query(
    `INSERT INTO chat_rooms (id, shop_id, room_type, name, description, announcement_only, created_by_id, created_by_role)
     VALUES ($1, $2, 'group', 'Design Pipeline', 'Automated stage handoffs, CAD SLA assignments, approvals & re-work alerts', FALSE, 'system', 'SYSTEM')`,
    [roomId, shopId]
  );
  return roomId;
};

/**
 * Emit idempotent FMS Notification + Chats alert for Design Pipeline transitions.
 */
const dispatchDesignPipelineAlert = async ({
  shopId,
  eventKey,
  eventType,
  title,
  summary,
  severity = 'INFO',
  targetUserIds = [],
  requestRow,
  actor = { id: null, name: null },
}) => {
  try {
    const fmsRes = await emitFmsDomainEvent({
      shopId,
      eventKey,
      eventType,
      payload: {
        module_key: 'inventory',
        entity_type: 'DESIGN_REQUEST',
        entity_id: requestRow.id,
        entity_ref: requestRow.request_no,
        category: requestRow.request_type,
        origin_type: 'DESIGN_PIPELINE',
        title,
        summary,
        deep_link: `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&req=${encodeURIComponent(requestRow.id)}`,
      },
      actor: { userId: actor.id, full_name: actor.name },
    });

    if (fmsRes?.deduplicated) return { deduplicated: true };

    const deepLink = `/inventory?tab=DESIGN_MASTER&subtab=PIPELINE&req=${encodeURIComponent(requestRow.id)}`;
    const cleanTargets = Array.from(new Set((targetUserIds || []).map((x) => String(x || '').trim()).filter(Boolean)));

    if (!fmsRes?.notificationsCreated) {
      await query(
        `INSERT INTO fms_notifications (
           id, shop_id, rule_id, event_id, event_type, title, message,
           target_roles, target_user_ids, deep_link, ref_tag, severity
         ) VALUES ($1,$2,'','',$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10)`,
        [
          crypto.randomUUID(),
          shopId,
          eventType,
          title,
          summary,
          JSON.stringify(['ADMIN']),
          JSON.stringify(cleanTargets),
          deepLink,
          requestRow.request_no,
          severity,
        ]
      );
    }

    const roomId = await ensureDesignPipelineChatRoom(shopId);
    const existingMsg = await query(
      `SELECT id FROM chat_messages WHERE shop_id = $1 AND room_id = $2 AND ref_tag = $3 LIMIT 1`,
      [shopId, roomId, String(eventKey).slice(0, 120)]
    );
    if (existingMsg.rowCount === 0) {
      await query(
        `INSERT INTO chat_messages (
           id, room_id, shop_id, sender_type, sender_id, sender_name, sender_role, body, ref_tag
         ) VALUES ($1,$2,$3,'system','design-pipeline','Design Pipeline','SYSTEM',$4,$5)`,
        [
          crypto.randomUUID(),
          roomId,
          shopId,
          `[${requestRow.request_no}] ${title}\n${summary}`,
          String(eventKey).slice(0, 120),
        ]
      );
    }
    return { deduplicated: false };
  } catch (err) {
    console.error('[dispatchDesignPipelineAlert Error]:', err);
    return { error: err.message };
  }
};

const formatRequestForResponse = (row, includeNames = true) =>
  maskClientNameForRole(
    {
      ...row,
      client_name: row.client_name || '',
      target_gross_wt: Number(row.target_gross_wt || 0),
      target_net_wt: Number(row.target_net_wt || 0),
      rework_count: Number(row.rework_count || 0),
      workflow_stages: Array.isArray(row.workflow_stages) ? row.workflow_stages : [],
      reference_images: Array.isArray(row.reference_images) ? row.reference_images : [],
      stone_specs: Array.isArray(row.stone_specs) ? row.stone_specs : [],
      cad_files: Array.isArray(row.cad_files) ? row.cad_files : [],
      render_images: Array.isArray(row.render_images) ? row.render_images : [],
    },
    includeNames
  );

export const listDesignRequests = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const { stage = 'ALL', request_type = 'ALL', q = '' } = req.query || {};

    const rowsRes = await query(
      `SELECT dr.*,
              sc.client_code AS joined_client_code,
              sc.account_name AS joined_client_name,
              npd.request_code AS joined_npd_code,
              npd.status AS npd_status,
              npd.current_stage AS npd_stage,
              npd.source_type AS npd_source_type
       FROM design_requests dr
       LEFT JOIN shop_accounts sc
         ON sc.client_id = dr.client_id AND sc.shop_id = dr.shop_id
       LEFT JOIN npd_requests npd
         ON npd.id = dr.npd_request_id AND npd.tenant_id = dr.shop_id
       WHERE dr.shop_id = $1
       ORDER BY COALESCE(dr.updated_at, dr.created_at) DESC, dr.created_at DESC`,
      [req.shopId]
    );

    const unlinkedNpdRes = await query(
      `SELECT n.*,
              sc.client_id AS joined_client_id,
              sc.client_code AS joined_client_code,
              sc.account_name AS joined_client_name,
              COALESCE(
                (SELECT jsonb_agg(rm.file_url ORDER BY rm.version_no ASC)
                 FROM npd_request_media rm
                 WHERE rm.request_id = n.id AND rm.kind = 'REFERENCE'),
                '[]'::jsonb
              ) AS ref_urls,
              COALESCE(
                (SELECT jsonb_agg(rm.file_url ORDER BY rm.version_no ASC)
                 FROM npd_request_media rm
                 WHERE rm.request_id = n.id AND rm.kind = 'RENDER'),
                '[]'::jsonb
              ) AS render_urls
       FROM npd_requests n
       LEFT JOIN shop_accounts sc
         ON sc.shop_id = n.tenant_id
        AND n.client_code <> ''
        AND UPPER(COALESCE(sc.client_code, '')) = UPPER(n.client_code)
       WHERE n.tenant_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM design_requests dr
           WHERE dr.shop_id = n.tenant_id AND dr.npd_request_id = n.id
         )
       ORDER BY n.created_at DESC`,
      [req.shopId]
    ).catch(() => ({ rows: [] }));

    const search = String(q || '').trim().toLowerCase();
    const fromDesignRequests = (rowsRes.rows || []).map((r) =>
      formatRequestForResponse(
        {
          ...r,
          client_code: r.joined_client_code || r.client_code || null,
          client_name: r.joined_client_name || r.client_name || null,
          npd_request_code: r.joined_npd_code || r.npd_request_code || null,
          source_channel:
            r.source_channel ||
            (r.npd_source_type === 'CLIENT' || r.source_inquiry_id ? 'CLIENT_PORTAL' : 'INTERNAL'),
        },
        canSeeNames
      )
    );

    const fromUnlinkedNpd = (unlinkedNpdRes.rows || []).map((n) => {
      const stageMapped =
        n.current_stage === 'COMPLETED' || n.status === 'APPROVED'
          ? 'APPROVED'
          : n.current_stage === 'CAD'
            ? n.status === 'PENDING_CAD'
              ? 'APPROVAL'
              : 'CAD_DEPT'
            : n.current_stage === 'STONE'
              ? 'STONE_DEPT'
              : 'DESIGNER';
      return formatRequestForResponse(
        {
          id: n.id,
          shop_id: n.tenant_id,
          request_no: n.request_code,
          npd_request_id: n.id,
          npd_request_code: n.request_code,
          npd_status: n.status,
          npd_stage: n.current_stage,
          npd_source_type: n.source_type,
          source_channel: n.source_type === 'CLIENT' ? 'CLIENT_PORTAL' : 'INTERNAL',
          title: n.title,
          request_type: n.source_type === 'CLIENT' ? 'NEW_CLIENT' : 'NEW_INTERNAL',
          base_sku_id: n.linked_sku_id || null,
          base_sku: null,
          client_id: n.joined_client_id || null,
          client_code: n.joined_client_code || n.client_code || null,
          client_name: n.joined_client_name || n.created_by_name || n.client_code || null,
          is_stone_based: n.cad_flow_mode === 'STONE_FIRST',
          workflow_stages:
            n.cad_flow_mode === 'STONE_FIRST'
              ? ['DESIGNER', 'STONE_DEPT', 'CAD_DEPT', 'APPROVAL']
              : ['DESIGNER', 'CAD_DEPT', 'APPROVAL'],
          current_stage: stageMapped,
          status: n.status === 'CHANGES_REQUESTED' ? 'REWORK' : n.status,
          category: n.category || 'Jewellery',
          metal: n.metal_type || 'Gold',
          fineness: n.purity || '22K (916)',
          color: 'Yellow',
          size: '',
          target_gross_wt: 0,
          target_net_wt: 0,
          design_brief: n.description || n.design_notes || '',
          reference_images: Array.isArray(n.ref_urls) ? n.ref_urls : [],
          render_images: Array.isArray(n.render_urls) ? n.render_urls : [],
          stone_specs: [],
          cad_files: [],
          rework_count: 0,
          created_by_id: n.created_by_id,
          created_by_name: n.created_by_name,
          created_at: n.created_at,
          updated_by_id: n.updated_by_id,
          updated_by_name: n.updated_by_name,
          updated_at: n.updated_at,
        },
        canSeeNames
      );
    });

    const requests = [...fromDesignRequests, ...fromUnlinkedNpd]
      .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at))
      .filter((r) => {
        if (stage && stage !== 'ALL') {
          if (stage === 'REWORK') {
            if (r.status !== 'REWORK') return false;
          } else if (r.current_stage !== stage) {
            return false;
          }
        }
        if (request_type && request_type !== 'ALL' && r.request_type !== request_type) {
          return false;
        }
        if (search) {
          const hay = [
            r.request_no,
            r.npd_request_code,
            r.title,
            r.base_sku,
            r.resulting_sku,
            r.client_code,
            canSeeNames ? r.client_name : '',
            r.cad_assignee_name,
            r.metal,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

    res.json({ success: true, requests, can_view_names: canSeeNames });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'listDesignRequests',
      'Unable to load design requests right now. Please try again.'
    );
  }
};

export const getDesignRequestTeam = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const usersRes = await query(
      `SELECT id,
              user_id,
              full_name,
              role,
              COALESCE(hr_level, 'STANDARD') AS hr_level,
              COALESCE(designation, '') AS designation,
              COALESCE(department, '') AS department
       FROM users
       WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
       ORDER BY full_name ASC`,
      [req.shopId]
    );
    res.json({ success: true, team: usersRes.rows || [] });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'getDesignRequestTeam',
      'Unable to load design team members right now.'
    );
  }
};

export const getDesignRequestDetail = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const { id } = req.params;

    const reqRes = await query(
      `SELECT dr.*, sc.client_code AS joined_client_code, sc.account_name AS joined_client_name,
              npd.request_code AS joined_npd_code, npd.status AS npd_status, npd.current_stage AS npd_stage, npd.source_type AS npd_source_type
       FROM design_requests dr
       LEFT JOIN shop_accounts sc ON sc.client_id = dr.client_id AND sc.shop_id = dr.shop_id
       LEFT JOIN npd_requests npd ON npd.id = dr.npd_request_id AND npd.tenant_id = dr.shop_id
       WHERE dr.id = $1 AND dr.shop_id = $2
       LIMIT 1`,
      [id, req.shopId]
    );
    if (reqRes.rowCount === 0) {
      // Fallback: allow opening an unlinked npd_requests row directly inside Design Pipeline
      const npdRes = await query(
        `SELECT n.*, sc.client_id AS joined_client_id, sc.client_code AS joined_client_code, sc.account_name AS joined_client_name
         FROM npd_requests n
         LEFT JOIN shop_accounts sc ON sc.shop_id = n.tenant_id AND n.client_code <> '' AND UPPER(COALESCE(sc.client_code, '')) = UPPER(n.client_code)
         WHERE n.id = $1 AND n.tenant_id = $2
         LIMIT 1`,
        [id, req.shopId]
      );
      if (npdRes.rowCount === 0) {
        return res.status(404).json({ success: false, message: 'Design request not found.' });
      }
      const n = npdRes.rows[0];
      const medRes = await query(
        `SELECT * FROM npd_request_media WHERE request_id = $1 AND tenant_id = $2 ORDER BY version_no ASC`,
        [n.id, req.shopId]
      );
      const refUrls = (medRes.rows || []).filter((m) => m.kind === 'REFERENCE').map((m) => m.file_url);
      const renderUrls = (medRes.rows || []).filter((m) => m.kind === 'RENDER').map((m) => m.file_url);
      const cadFiles = (medRes.rows || [])
        .filter((m) => m.kind === 'CAD_3D' || m.kind === 'COREL_SOURCE')
        .map((m) => ({ id: m.id, url: m.file_url, file_name: m.file_name || m.kind }));

      return res.json({
        success: true,
        request: formatRequestForResponse(
          {
            id: n.id,
            shop_id: n.tenant_id,
            request_no: n.request_code,
            npd_request_id: n.id,
            npd_request_code: n.request_code,
            npd_status: n.status,
            npd_stage: n.current_stage,
            npd_source_type: n.source_type,
            source_channel: n.source_type === 'CLIENT' ? 'CLIENT_PORTAL' : 'INTERNAL',
            title: n.title,
            request_type: n.source_type === 'CLIENT' ? 'NEW_CLIENT' : 'NEW_INTERNAL',
            client_id: n.joined_client_id || null,
            client_code: n.joined_client_code || n.client_code || null,
            client_name: n.joined_client_name || n.created_by_name || n.client_code || null,
            is_stone_based: n.cad_flow_mode === 'STONE_FIRST',
            workflow_stages:
              n.cad_flow_mode === 'STONE_FIRST'
                ? ['DESIGNER', 'STONE_DEPT', 'CAD_DEPT', 'APPROVAL']
                : ['DESIGNER', 'CAD_DEPT', 'APPROVAL'],
            current_stage: n.current_stage === 'COMPLETED' ? 'APPROVED' : 'DESIGNER',
            status: n.status,
            category: n.category || 'Jewellery',
            metal: n.metal_type || 'Gold',
            fineness: n.purity || '22K (916)',
            design_brief: n.description || n.design_notes || '',
            reference_images: refUrls,
            render_images: renderUrls,
            cad_files: cadFiles,
            stone_specs: [],
            rework_count: 0,
            created_by_id: n.created_by_id,
            created_by_name: n.created_by_name,
            created_at: n.created_at,
            updated_by_id: n.updated_by_id,
            updated_by_name: n.updated_by_name,
            updated_at: n.updated_at,
          },
          canSeeNames
        ),
        history: [],
        can_view_names: canSeeNames,
      });
    }

    const histRes = await query(
      `SELECT * FROM design_request_history
       WHERE request_id = $1 AND shop_id = $2
       ORDER BY created_at ASC`,
      [id, req.shopId]
    );

    const row = reqRes.rows[0];
    res.json({
      success: true,
      request: formatRequestForResponse(
        {
          ...row,
          client_code: row.joined_client_code || row.client_code || null,
          client_name: row.joined_client_name || row.client_name || null,
          npd_request_code: row.joined_npd_code || row.npd_request_code || null,
          source_channel:
            row.source_channel ||
            (row.npd_source_type === 'CLIENT' || row.source_inquiry_id ? 'CLIENT_PORTAL' : 'INTERNAL'),
        },
        canSeeNames
      ),
      history: histRes.rows || [],
      can_view_names: canSeeNames,
    });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'getDesignRequestDetail',
      'Unable to load design request details right now.'
    );
  }
};

export const createDesignRequest = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const actor = getAuditActor(req);
    const b = req.body || {};

    const cleanTitle = String(b.title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({ success: false, message: 'Design title / brief subject is required.' });
    }

    const validTypes = new Set(['NEW_INTERNAL', 'NEW_CLIENT', 'VARIATION']);
    const requestType = validTypes.has(String(b.request_type || '').toUpperCase())
      ? String(b.request_type).toUpperCase()
      : 'NEW_INTERNAL';
    const isStoneBased = Boolean(b.is_stone_based);

    let baseBom = null;
    if (requestType === 'VARIATION') {
      const lookupId = String(b.base_sku_id || '').trim();
      const lookupSku = String(b.base_sku || '').trim().toUpperCase();
      if (!lookupId && !lookupSku) {
        return res.status(400).json({
          success: false,
          message: 'Base SKU is required for a Variation on Existing Design request.',
        });
      }
      const bomRes = await query(
        `SELECT * FROM production_sku_boms
         WHERE shop_id = $1 AND (id = $2 OR ($3 <> '' AND UPPER(TRIM(sku)) = $3))
         LIMIT 1`,
        [req.shopId, lookupId || '__none__', lookupSku]
      );
      if (bomRes.rowCount === 0) {
        return res.status(404).json({ success: false, message: 'Selected base SKU not found in this shop.' });
      }
      baseBom = bomRes.rows[0];
    }

    let clientId = b.client_id ? Number(b.client_id) : null;
    let clientCode = b.client_code ? String(b.client_code).toUpperCase().trim() : null;
    let clientName = null;
    if (clientId || clientCode) {
      const custRes = await query(
        `SELECT client_id AS id, client_code, account_name AS full_name FROM shop_accounts
         WHERE shop_id = $1 AND (client_id = $2 OR ($3 <> '' AND UPPER(COALESCE(client_code, '')) = UPPER($3)))
         LIMIT 1`,
        [req.shopId, clientId || 0, clientCode || '']
      );
      if (custRes.rowCount > 0) {
        clientId = custRes.rows[0].id;
        clientCode = custRes.rows[0].client_code || clientCode;
        clientName = custRes.rows[0].full_name || null;
      }
    }

    const stages = computeDesignPipelineStages({ request_type: requestType, is_stone_based: isStoneBased });
    const initialStage = stages[0];
    const reqNo = await getNextDesignRequestNo(req.shopId);
    const id = crypto.randomUUID();

    const hasExplicitRefs = b.reference_images !== undefined && b.reference_images !== null;
    const rawRefs = hasExplicitRefs
      ? normalizeUrlList(Array.isArray(b.reference_images) ? b.reference_images : [b.reference_images])
      : normalizeUrlList(baseBom?.images || []).slice(0, MAX_REFERENCE_IMAGES);
    if (hasExplicitRefs && rawRefs.length > MAX_REFERENCE_IMAGES) {
      return res.status(400).json({
        success: false,
        message: `You can attach up to ${MAX_REFERENCE_IMAGES} reference images per design request.`,
      });
    }
    const refImages = rawRefs.slice(0, MAX_REFERENCE_IMAGES);
    const stoneSpecs = normalizeStoneSpecs(
      Array.isArray(b.stone_specs) && b.stone_specs.length > 0
        ? b.stone_specs
        : baseBom?.stone_bom || []
    );

    const sourceChannel =
      String(b.source_channel || '').trim().toUpperCase() ||
      (b.source_inquiry_id || requestType === 'NEW_CLIENT' ? 'CLIENT_PORTAL' : 'INTERNAL');

    const ins = await query(
      `INSERT INTO design_requests (
         id, shop_id, request_no, title, request_type, base_sku_id, base_sku,
         client_id, client_code, client_name, source_inquiry_id, source_channel,
         is_stone_based, workflow_stages, current_stage, status,
         category, metal, fineness, color, size, target_gross_wt, target_net_wt,
         design_brief, reference_images, stone_specs,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,
         $8,$9,$10,$11,$12,
         $13,$14::jsonb,$15,'IN_PROGRESS',
         $16,$17,$18,$19,$20,$21,$22,
         $23,$24::jsonb,$25::jsonb,
         $26,$27,$26,$27
       )
       RETURNING *`,
      [
        id,
        req.shopId,
        reqNo,
        cleanTitle.slice(0, 200),
        requestType,
        baseBom?.id || null,
        baseBom?.sku || null,
        clientId,
        clientCode,
        clientName,
        b.source_inquiry_id ? String(b.source_inquiry_id).trim() : null,
        sourceChannel,
        isStoneBased,
        JSON.stringify(stages),
        initialStage,
        String(b.category || baseBom?.category || 'Jewellery').trim(),
        String(b.metal || baseBom?.metal || 'Gold').trim(),
        String(b.fineness || baseBom?.fineness || '22K (916)').trim(),
        String(b.color || baseBom?.color || 'Yellow').trim(),
        String(b.size || baseBom?.size || '').trim(),
        Number(b.target_gross_wt ?? baseBom?.gross_wt ?? 0),
        Number(b.target_net_wt ?? baseBom?.net_wt ?? 0),
        String(b.design_brief || '').trim(),
        JSON.stringify(refImages),
        JSON.stringify(stoneSpecs),
        actor.id,
        actor.name,
      ]
    );

    let createdRow = ins.rows[0];
    if (requestType === 'NEW_CLIENT' || sourceChannel === 'CLIENT_PORTAL' || clientId || clientCode) {
      try {
        const syncedNpd = await routeClientPortalDesignToNpdAndPipeline({
          shopId: req.shopId,
          customer: clientId ? { id: clientId, client_code: clientCode, full_name: clientName } : null,
          clientName: clientName || clientCode || actor.name || 'Client',
          clientCode: clientCode || '',
          title: cleanTitle,
          brief: String(b.design_brief || '').trim(),
          referenceImages: refImages,
          baseBom,
          inquiryId: b.source_inquiry_id || null,
          category: createdRow.category,
          metal: createdRow.metal,
          fineness: createdRow.fineness,
          color: createdRow.color,
          size: createdRow.size,
          isStoneBased,
          sourceChannel,
          createDesignPipelineRow: false,
          existingDesignRequestId: createdRow.id,
          actor,
        });
        if (syncedNpd?.npd_request) {
          createdRow = {
            ...createdRow,
            npd_request_id: syncedNpd.npd_request.id,
            npd_request_code: syncedNpd.npd_request.request_code,
          };
        }
      } catch (npdSyncErr) {
        console.warn('[createDesignRequest NPD sync warning]:', npdSyncErr.message);
      }
    }
    const stageLabel = DESIGN_STAGE_META[initialStage]?.label || initialStage;

    await recordHistory({
      shopId: req.shopId,
      requestId: createdRow.id,
      actionType: 'CREATED',
      fromStage: null,
      toStage: initialStage,
      remarks: `${requestType}${baseBom ? ` from ${baseBom.sku}` : ''} routed to ${stageLabel}`,
      actor,
    });

    await dispatchDesignPipelineAlert({
      shopId: req.shopId,
      eventKey: `design-req-created-${createdRow.id}`,
      eventType: 'DESIGN_STAGE_HANDOFF',
      title: `New Design Request: ${createdRow.title}`,
      summary: `Type: ${requestType} • Routed to ${stageLabel}${clientCode ? ` • Client: ${clientCode}` : ''}`,
      requestRow: createdRow,
      actor,
    });

    res.status(201).json({
      success: true,
      request: formatRequestForResponse(createdRow, canSeeNames),
    });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'createDesignRequest',
      'Unable to create design request right now. Please try again.'
    );
  }
};

export const assignCadRequest = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const actor = getAuditActor(req);
    const { id } = req.params;
    const { mode = 'SELF', assignee_user_id = '', cad_target_at = '' } = req.body || {};

    const curRes = await query(
      `SELECT * FROM design_requests WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [id, req.shopId]
    );
    if (curRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Design request not found.' });
    }
    const existing = curRes.rows[0];

    const targetDate = cad_target_at ? new Date(cad_target_at) : null;
    if (!targetDate || Number.isNaN(targetDate.getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Valid CAD Target Date/Time (SLA) is required.',
      });
    }

    const cleanMode = String(mode || 'SELF').toUpperCase() === 'TEAM' ? 'TEAM' : 'SELF';
    let assigneeId = actor.id;
    let assigneeName = actor.name || 'CAD Artist';
    let assignMode = 'SELF_TAKEN';

    if (cleanMode === 'TEAM') {
      const lookup = String(assignee_user_id || '').trim();
      if (!lookup) {
        return res.status(400).json({
          success: false,
          message: 'Please select a CAD team member to assign.',
        });
      }
      const userRes = await query(
        `SELECT id, user_id, full_name FROM users
         WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
           AND (id::text = $2 OR user_id = $2)
         LIMIT 1`,
        [req.shopId, lookup]
      );
      if (userRes.rowCount === 0) {
        return res.status(404).json({ success: false, message: 'Selected team member not found in shop.' });
      }
      assigneeId = String(userRes.rows[0].user_id || userRes.rows[0].id);
      assigneeName = String(userRes.rows[0].full_name || assigneeId);
      assignMode = 'HOD_ASSIGNED';
    }

    const upd = await query(
      `UPDATE design_requests
       SET cad_assigned_by_id = $1,
           cad_assigned_by_name = $2,
           cad_assignee_id = $3,
           cad_assignee_name = $4,
           cad_assignment_mode = $5,
           cad_target_at = $6,
           cad_assigned_at = NOW(),
           updated_by_id = $1,
           updated_by_name = $2,
           updated_at = NOW()
       WHERE id = $7 AND shop_id = $8
       RETURNING *`,
      [
        actor.id,
        actor.name,
        assigneeId,
        assigneeName,
        assignMode,
        targetDate.toISOString(),
        id,
        req.shopId,
      ]
    );
    const updatedRow = upd.rows[0];

    await recordHistory({
      shopId: req.shopId,
      requestId: updatedRow.id,
      actionType: assignMode === 'SELF_TAKEN' ? 'CAD_SELF_TAKEN' : 'CAD_HOD_ASSIGNED',
      fromStage: existing.current_stage,
      toStage: existing.current_stage,
      assigneeId,
      assigneeName,
      targetAt: targetDate.toISOString(),
      reworkCycle: updatedRow.rework_count,
      remarks:
        assignMode === 'SELF_TAKEN'
          ? `CAD self-assigned by ${assigneeName} (SLA: ${targetDate.toISOString()})`
          : `CAD HOD assigned to ${assigneeName} (SLA: ${targetDate.toISOString()})`,
      actor,
    });

    await dispatchDesignPipelineAlert({
      shopId: req.shopId,
      eventKey: `design-cad-assign-${updatedRow.id}-${assigneeId}-${targetDate.getTime()}`,
      eventType: 'DESIGN_CAD_ASSIGNED',
      title: `CAD ${assignMode === 'SELF_TAKEN' ? 'Self-Assigned' : 'Assigned'}: ${updatedRow.title}`,
      summary: `Owner: ${assigneeName} • SLA Target: ${targetDate.toLocaleString('en-IN')}`,
      targetUserIds: [assigneeId],
      requestRow: updatedRow,
      actor,
    });

    res.json({ success: true, request: formatRequestForResponse(updatedRow, canSeeNames) });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'assignCadRequest',
      'Unable to assign CAD request right now.'
    );
  }
};

export const updateCadAssets = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const actor = getAuditActor(req);
    const { id } = req.params;
    const b = req.body || {};

    const curRes = await query(
      `SELECT * FROM design_requests WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [id, req.shopId]
    );
    if (curRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Design request not found.' });
    }
    const prev = curRes.rows[0];

    const nextCadFiles = b.cad_files !== undefined ? normalizeFileEntries(b.cad_files) : prev.cad_files || [];
    const nextRenders = b.render_images !== undefined ? normalizeUrlList(b.render_images) : prev.render_images || [];
    let nextRefs = normalizeUrlList(prev.reference_images || []).slice(0, MAX_REFERENCE_IMAGES);
    if (b.reference_images !== undefined) {
      const candidateRefs = normalizeUrlList(Array.isArray(b.reference_images) ? b.reference_images : []);
      if (candidateRefs.length > MAX_REFERENCE_IMAGES) {
        return res.status(400).json({
          success: false,
          message: `You can attach up to ${MAX_REFERENCE_IMAGES} reference images per design request.`,
        });
      }
      nextRefs = candidateRefs.slice(0, MAX_REFERENCE_IMAGES);
    }
    const nextStones = b.stone_specs !== undefined ? normalizeStoneSpecs(b.stone_specs) : prev.stone_specs || [];

    const upd = await query(
      `UPDATE design_requests
       SET cad_files = $1::jsonb,
           render_images = $2::jsonb,
           reference_images = $3::jsonb,
           stone_specs = $4::jsonb,
           cad_notes = $5,
           metal = $6,
           fineness = $7,
           color = $8,
           size = $9,
           target_gross_wt = $10,
           target_net_wt = $11,
           design_brief = $12,
           updated_by_id = $13,
           updated_by_name = $14,
           updated_at = NOW()
       WHERE id = $15 AND shop_id = $16
       RETURNING *`,
      [
        JSON.stringify(nextCadFiles),
        JSON.stringify(nextRenders),
        JSON.stringify(nextRefs),
        JSON.stringify(nextStones),
        b.cad_notes !== undefined ? String(b.cad_notes || '').trim() : prev.cad_notes || '',
        b.metal !== undefined ? String(b.metal || 'Gold').trim() : prev.metal,
        b.fineness !== undefined ? String(b.fineness || '22K (916)').trim() : prev.fineness,
        b.color !== undefined ? String(b.color || 'Yellow').trim() : prev.color,
        b.size !== undefined ? String(b.size || '').trim() : prev.size,
        b.target_gross_wt !== undefined ? Number(b.target_gross_wt || 0) : Number(prev.target_gross_wt || 0),
        b.target_net_wt !== undefined ? Number(b.target_net_wt || 0) : Number(prev.target_net_wt || 0),
        b.design_brief !== undefined ? String(b.design_brief || '').trim() : prev.design_brief || '',
        actor.id,
        actor.name,
        id,
        req.shopId,
      ]
    );
    const updatedRow = upd.rows[0];

    await recordHistory({
      shopId: req.shopId,
      requestId: updatedRow.id,
      actionType: b.cad_files !== undefined || b.render_images !== undefined ? 'CAD_FILES_UPDATED' : 'SPECS_UPDATED',
      fromStage: prev.current_stage,
      toStage: updatedRow.current_stage,
      reworkCycle: updatedRow.rework_count,
      remarks: String(b.update_remarks || 'Updated design specs / CAD & render assets').trim(),
      attachments: nextCadFiles,
      actor,
    });

    res.json({ success: true, request: formatRequestForResponse(updatedRow, canSeeNames) });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'updateCadAssets',
      'Unable to save design specs or CAD assets right now.'
    );
  }
};

export const advanceDesignStage = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const actor = getAuditActor(req);
    const { id } = req.params;
    const b = req.body || {};

    const curRes = await query(
      `SELECT * FROM design_requests WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [id, req.shopId]
    );
    if (curRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Design request not found.' });
    }
    const prev = curRes.rows[0];
    const stages = Array.isArray(prev.workflow_stages)
      ? prev.workflow_stages
      : computeDesignPipelineStages({ request_type: prev.request_type, is_stone_based: prev.is_stone_based });

    if (prev.current_stage === 'APPROVAL' || prev.current_stage === 'APPROVED') {
      return res.status(400).json({
        success: false,
        message: 'Design request is already at Approval / Approved. Use Approve or Re-work action.',
      });
    }

    const nextStage = getNextDesignStage(stages, prev.current_stage);
    if (!nextStage) {
      return res.status(400).json({ success: false, message: 'No further pipeline stage available.' });
    }

    const nextCadFiles = b.cad_files !== undefined ? normalizeFileEntries(b.cad_files) : prev.cad_files || [];
    const nextRenders = b.render_images !== undefined ? normalizeUrlList(b.render_images) : prev.render_images || [];
    let nextRefs = normalizeUrlList(prev.reference_images || []).slice(0, MAX_REFERENCE_IMAGES);
    if (b.reference_images !== undefined) {
      const candidateRefs = normalizeUrlList(Array.isArray(b.reference_images) ? b.reference_images : []);
      if (candidateRefs.length > MAX_REFERENCE_IMAGES) {
        return res.status(400).json({
          success: false,
          message: `You can attach up to ${MAX_REFERENCE_IMAGES} reference images per design request.`,
        });
      }
      nextRefs = candidateRefs.slice(0, MAX_REFERENCE_IMAGES);
    }
    const nextStones = b.stone_specs !== undefined ? normalizeStoneSpecs(b.stone_specs) : prev.stone_specs || [];

    if (prev.current_stage === 'CAD_DEPT' && nextStage === 'APPROVAL') {
      if ((nextCadFiles || []).length === 0 && (nextRenders || []).length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Attach at least one CAD file (.3dm/.stl/.obj/.pdf) or render image before submitting for Approval.',
        });
      }
    }

    const nextStatus = nextStage === 'APPROVAL' ? 'PENDING_APPROVAL' : 'IN_PROGRESS';
    const upd = await query(
      `UPDATE design_requests
       SET current_stage = $1,
           status = $2,
           stone_specs = $3::jsonb,
           cad_files = $4::jsonb,
           render_images = $5::jsonb,
           reference_images = $6::jsonb,
           cad_notes = $7,
           design_brief = $8,
           updated_by_id = $9,
           updated_by_name = $10,
           updated_at = NOW()
       WHERE id = $11 AND shop_id = $12
       RETURNING *`,
      [
        nextStage,
        nextStatus,
        JSON.stringify(nextStones),
        JSON.stringify(nextCadFiles),
        JSON.stringify(nextRenders),
        JSON.stringify(nextRefs),
        b.cad_notes !== undefined ? String(b.cad_notes || '').trim() : prev.cad_notes || '',
        b.design_brief !== undefined ? String(b.design_brief || '').trim() : prev.design_brief || '',
        actor.id,
        actor.name,
        id,
        req.shopId,
      ]
    );
    const updatedRow = upd.rows[0];
    const fromLabel = DESIGN_STAGE_META[prev.current_stage]?.label || prev.current_stage;
    const toLabel = DESIGN_STAGE_META[nextStage]?.label || nextStage;

    await recordHistory({
      shopId: req.shopId,
      requestId: updatedRow.id,
      actionType: nextStage === 'APPROVAL' ? 'SUBMITTED_FOR_APPROVAL' : 'STAGE_ADVANCE',
      fromStage: prev.current_stage,
      toStage: nextStage,
      assigneeId: updatedRow.cad_assignee_id,
      assigneeName: updatedRow.cad_assignee_name,
      reworkCycle: updatedRow.rework_count,
      remarks: String(b.remarks || `Handed off from ${fromLabel} to ${toLabel}`).trim(),
      attachments: nextStage === 'APPROVAL' ? nextCadFiles : [],
      actor,
    });

    await dispatchDesignPipelineAlert({
      shopId: req.shopId,
      eventKey: `design-handoff-${updatedRow.id}-${prev.current_stage}-${nextStage}-rw${updatedRow.rework_count}-${Date.now()}`,
      eventType: 'DESIGN_STAGE_HANDOFF',
      title: `Handoff (${fromLabel} -> ${toLabel}): ${updatedRow.title}`,
      summary: `Routed by ${actor.name || 'Staff'} to ${toLabel}`,
      requestRow: updatedRow,
      actor,
    });

    res.json({ success: true, request: formatRequestForResponse(updatedRow, canSeeNames) });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'advanceDesignStage',
      'Unable to advance design request stage right now.'
    );
  }
};

export const decideDesignApproval = async (req, res) => {
  try {
    await ensureDesignRequestTables();
    const canSeeNames = isClientPiiAuthorized(req.user);
    const actor = getAuditActor(req);
    const { id } = req.params;
    const { decision = '', remarks = '' } = req.body || {};

    const cleanDecision = String(decision || '').trim().toUpperCase();
    if (!['APPROVE', 'REWORK'].includes(cleanDecision)) {
      return res.status(400).json({ success: false, message: "Decision must be 'APPROVE' or 'REWORK'." });
    }

    const curRes = await query(
      `SELECT * FROM design_requests WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [id, req.shopId]
    );
    if (curRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Design request not found.' });
    }
    const prev = curRes.rows[0];
    if (prev.current_stage !== 'APPROVAL') {
      return res.status(400).json({
        success: false,
        message: 'Design request must be in Approval stage before approving or sending for re-work.',
      });
    }

    const cleanRemarks = String(remarks || '').trim();
    if (cleanDecision === 'REWORK') {
      if (!cleanRemarks) {
        return res.status(400).json({
          success: false,
          message: 'Rejection / Re-work remarks are required before sending back to CAD Dept.',
        });
      }

      const nextRework = Number(prev.rework_count || 0) + 1;
      const upd = await query(
        `UPDATE design_requests
         SET current_stage = 'CAD_DEPT',
             status = 'REWORK',
             rework_count = $1,
             last_rejection_remarks = $2,
             updated_by_id = $3,
             updated_by_name = $4,
             updated_at = NOW()
         WHERE id = $5 AND shop_id = $6
         RETURNING *`,
        [nextRework, cleanRemarks, actor.id, actor.name, id, req.shopId]
      );
      const updatedRow = upd.rows[0];

      await recordHistory({
        shopId: req.shopId,
        requestId: updatedRow.id,
        actionType: 'REJECTED_REWORK',
        fromStage: 'APPROVAL',
        toStage: 'CAD_DEPT',
        assigneeId: updatedRow.cad_assignee_id,
        assigneeName: updatedRow.cad_assignee_name,
        reworkCycle: nextRework,
        remarks: cleanRemarks,
        actor,
      });

      await dispatchDesignPipelineAlert({
        shopId: req.shopId,
        eventKey: `design-rework-${updatedRow.id}-rw${nextRework}`,
        eventType: 'DESIGN_REWORK_REQUESTED',
        title: `CAD Re-work #${nextRework}: ${updatedRow.title}`,
        summary: `Returned to CAD Dept by ${actor.name || 'Approver'} — Remarks: ${cleanRemarks}`,
        severity: 'WARNING',
        targetUserIds: updatedRow.cad_assignee_id ? [updatedRow.cad_assignee_id] : [],
        requestRow: updatedRow,
        actor,
      });

      return res.json({ success: true, request: formatRequestForResponse(updatedRow, canSeeNames) });
    }

    // APPROVE
    const upd = await query(
      `UPDATE design_requests
       SET current_stage = 'APPROVED',
           status = 'APPROVED',
           approved_by_id = $1,
           approved_by_name = $2,
           approved_at = NOW(),
           updated_by_id = $1,
           updated_by_name = $2,
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [actor.id, actor.name, id, req.shopId]
    );
    const updatedRow = upd.rows[0];

    await recordHistory({
      shopId: req.shopId,
      requestId: updatedRow.id,
      actionType: 'APPROVED',
      fromStage: 'APPROVAL',
      toStage: 'APPROVED',
      reworkCycle: updatedRow.rework_count,
      remarks: cleanRemarks || 'Design approved and unlocked for SKU & BOM creation',
      actor,
    });

    await dispatchDesignPipelineAlert({
      shopId: req.shopId,
      eventKey: `design-approved-${updatedRow.id}`,
      eventType: 'DESIGN_APPROVED',
      title: `Design Approved: ${updatedRow.title}`,
      summary: `Approved by ${actor.name || 'Approver'} • Ready for 1-click SKU & BOM creation`,
      targetUserIds: [updatedRow.created_by_id, updatedRow.cad_assignee_id].filter(Boolean),
      requestRow: updatedRow,
      actor,
    });

    res.json({ success: true, request: formatRequestForResponse(updatedRow, canSeeNames) });
  } catch (err) {
    return sendDesignPipelineError(
      res,
      err,
      'decideDesignApproval',
      'Unable to save design approval decision right now.'
    );
  }
};
