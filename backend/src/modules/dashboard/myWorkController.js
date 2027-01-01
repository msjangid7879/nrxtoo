import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureFmsAutomationTables } from '../fms/fmsAutomationService.js';
import { canUserDecideApproval } from '../../utils/fmsAutomationRules.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { ensureFilesTables } from '../files/filesController.js';
import {
  expandTaskAssignees,
  normalizePriority,
  normalizeProofImages,
  resolveInitialTaskStatus,
  validateTaskTransition,
} from '../../utils/myWorkUtils.js';

let myWorkTablesEnsured = false;

export const ensureMyWorkTables = async () => {
  if (myWorkTablesEnsured) return;

  await query(`
    CREATE TABLE IF NOT EXISTS my_work_tasks (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      parent_group_id VARCHAR(64) DEFAULT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT DEFAULT '',
      priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
      due_date DATE DEFAULT NULL,
      task_source VARCHAR(30) NOT NULL DEFAULT 'USER',
      system_ref_type VARCHAR(60) DEFAULT '',
      system_ref_id VARCHAR(80) DEFAULT '',
      deep_link VARCHAR(255) DEFAULT '',
      assigned_by_id VARCHAR(36) NOT NULL,
      assigned_by_name VARCHAR(150) NOT NULL DEFAULT '',
      assigned_to_id VARCHAR(36) NOT NULL,
      assigned_to_name VARCHAR(150) NOT NULL DEFAULT '',
      original_assigned_to_id VARCHAR(36) DEFAULT '',
      requires_photo BOOLEAN NOT NULL DEFAULT FALSE,
      is_multi_user BOOLEAN NOT NULL DEFAULT FALSE,
      status VARCHAR(30) NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
      accepted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
      accepted_by_id VARCHAR(36) DEFAULT NULL,
      accepted_by_name VARCHAR(150) DEFAULT '',
      completed_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
      completed_by_id VARCHAR(36) DEFAULT NULL,
      completed_by_name VARCHAR(150) DEFAULT '',
      completion_remarks TEXT DEFAULT '',
      proof_images JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_by_id VARCHAR(36) DEFAULT NULL,
      created_by_name VARCHAR(150) DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_by_id VARCHAR(36) DEFAULT NULL,
      updated_by_name VARCHAR(150) DEFAULT '',
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS my_work_audit_logs (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      task_id VARCHAR(64) NOT NULL REFERENCES my_work_tasks(id) ON DELETE CASCADE,
      action VARCHAR(40) NOT NULL,
      from_status VARCHAR(30) DEFAULT '',
      to_status VARCHAR(30) DEFAULT '',
      remarks TEXT DEFAULT '',
      attachment_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      actor_id VARCHAR(36) NOT NULL DEFAULT '',
      actor_name VARCHAR(150) NOT NULL DEFAULT '',
      created_by_id VARCHAR(36) DEFAULT NULL,
      created_by_name VARCHAR(150) DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_by_id VARCHAR(36) DEFAULT NULL,
      updated_by_name VARCHAR(150) DEFAULT '',
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  await query(`CREATE INDEX IF NOT EXISTS idx_my_work_shop_assignee ON my_work_tasks (shop_id, assigned_to_id, status, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_my_work_shop_delegator ON my_work_tasks (shop_id, assigned_by_id, status, created_at DESC)`);
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_my_work_system_idempotent
    ON my_work_tasks (shop_id, system_ref_type, system_ref_id, assigned_to_id)
    WHERE COALESCE(system_ref_id, '') <> ''
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_my_work_audit_task ON my_work_audit_logs (shop_id, task_id, created_at ASC)`);

  await ensureAuditColumnsForTables(['my_work_tasks', 'my_work_audit_logs']);
  myWorkTablesEnsured = true;
};

const getActorInfo = (req) => {
  const actor = getAuditActor(req);
  const id = String(actor.id || req.user?.userId || req.user?.user_id || req.user?.id || '').trim();
  const name = String(actor.name || req.user?.full_name || req.user?.user_id || 'Staff').trim();
  return { id, name };
};

const isShopAdmin = (req) => String(req.user?.role || '').trim().toUpperCase() === 'ADMIN';

const appendTaskAuditLog = async ({
  exec = query,
  shopId,
  taskId,
  action,
  fromStatus = '',
  toStatus = '',
  remarks = '',
  attachmentRefs = [],
  metadata = {},
  actor = { id: '', name: '' },
}) => {
  const actorId = String(actor?.id || 'SYSTEM');
  const actorName = String(actor?.name || 'System');
  const res = await exec(
    `INSERT INTO my_work_audit_logs (
       id, shop_id, task_id, action, from_status, to_status, remarks,
       attachment_refs, metadata, actor_id, actor_name,
       created_by_id, created_by_name, updated_by_id, updated_by_name
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$10,$11,$10,$11)
     RETURNING *`,
    [
      `mwl-${crypto.randomUUID()}`,
      shopId,
      taskId,
      action,
      String(fromStatus || ''),
      String(toStatus || ''),
      String(remarks || ''),
      JSON.stringify(Array.isArray(attachmentRefs) ? attachmentRefs : []),
      JSON.stringify(metadata && typeof metadata === 'object' ? metadata : {}),
      actorId,
      actorName,
    ]
  );
  return res.rows[0];
};

/**
 * Called by FMS automation when an ASSIGN_OWNER gate triggers so it surfaces
 * inside My Work -> My To-Do in PENDING_ACCEPTANCE state.
 */
export const insertSystemTasksForAssignment = async ({
  exec = query,
  shopId,
  systemRefType = 'FMS_GATE',
  systemRefId = '',
  title,
  description = '',
  deepLink = '',
  assignOwnerId = '',
  assignRole = '',
  slaDueAt = null,
  actor = { id: 'SYSTEM', name: 'NRXTOO System' },
}) => {
  await ensureMyWorkTables();
  const cleanShop = String(shopId || '').trim();
  const cleanRefId = String(systemRefId || '').trim();
  if (!cleanShop || !title) return [];

  let targets = [];
  const cleanOwnerId = String(assignOwnerId || '').trim();
  const cleanRole = String(assignRole || '').trim().toUpperCase();

  if (cleanOwnerId) {
    const uRes = await exec(
      `SELECT id, full_name FROM users WHERE shop_id = $1 AND id = $2 AND is_active = TRUE LIMIT 1`,
      [cleanShop, cleanOwnerId]
    );
    targets = uRes.rows || [];
  } else if (cleanRole) {
    const uRes = await exec(
      `SELECT id, full_name
       FROM users
       WHERE shop_id = $1
         AND is_active = TRUE
         AND (
           UPPER(COALESCE(role, '')) = $2
           OR UPPER(COALESCE(hr_level, '')) = $2
           OR UPPER(COALESCE(user_group, '')) = $2
         )
       LIMIT 10`,
      [cleanShop, cleanRole]
    );
    targets = uRes.rows || [];
  }

  if (targets.length === 0) return [];

  const created = [];
  const dueDate = slaDueAt ? new Date(slaDueAt).toISOString().slice(0, 10) : null;

  for (const target of targets) {
    const taskId = `mw-${crypto.randomUUID()}`;
    const insertRes = await exec(
      `INSERT INTO my_work_tasks (
         id, shop_id, title, description, priority, due_date,
         task_source, system_ref_type, system_ref_id, deep_link,
         assigned_by_id, assigned_by_name, assigned_to_id, assigned_to_name,
         requires_photo, is_multi_user, status,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES (
         $1,$2,$3,$4,'HIGH',$5,
         'SYSTEM',$6,$7,$8,
         $9,$10,$11,$12,
         FALSE,FALSE,'PENDING_ACCEPTANCE',
         $9,$10,$9,$10
       )
       ON CONFLICT (shop_id, system_ref_type, system_ref_id, assigned_to_id)
       WHERE COALESCE(system_ref_id, '') <> ''
       DO NOTHING
       RETURNING *`,
      [
        taskId,
        cleanShop,
        String(title).slice(0, 250),
        String(description || ''),
        dueDate,
        String(systemRefType || 'FMS_GATE').slice(0, 60),
        cleanRefId,
        String(deepLink || ''),
        String(actor?.id || 'SYSTEM'),
        String(actor?.name || 'NRXTOO System'),
        target.id,
        target.full_name || 'Assigned User',
      ]
    );

    if (insertRes.rowCount > 0) {
      const row = insertRes.rows[0];
      await appendTaskAuditLog({
        exec,
        shopId: cleanShop,
        taskId: row.id,
        action: 'CREATED',
        fromStatus: '',
        toStatus: 'PENDING_ACCEPTANCE',
        remarks: `System task assigned via ${systemRefType}`,
        actor: { id: actor?.id || 'SYSTEM', name: actor?.name || 'NRXTOO System' },
      });
      created.push(row);
    }
  }

  return created;
};

const verifyShopProofImages = async ({ exec = query, shopId, rawImages = [] }) => {
  const normalized = normalizeProofImages(rawImages);
  if (normalized.length === 0) return { ok: true, images: [] };

  await ensureFilesTables();
  const verified = [];
  for (const img of normalized) {
    let fileRow = null;
    if (img.id) {
      const byId = await exec(
        `SELECT id, public_url, original_name, mime_type, created_at
         FROM shop_files
         WHERE id = $1 AND shop_id = $2
         LIMIT 1`,
        [img.id, shopId]
      );
      fileRow = byId.rows[0] || null;
    }
    if (!fileRow && img.url) {
      const byUrl = await exec(
        `SELECT id, public_url, original_name, mime_type, created_at
         FROM shop_files
         WHERE shop_id = $1 AND public_url = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [shopId, img.url]
      );
      fileRow = byUrl.rows[0] || null;
    }
    if (!fileRow) {
      return {
        ok: false,
        message: 'Proof images must be uploaded through shop storage before attaching.',
      };
    }
    if (fileRow.mime_type && !String(fileRow.mime_type).toLowerCase().startsWith('image/')) {
      return {
        ok: false,
        message: `File "${fileRow.original_name}" is not a valid image file.`,
      };
    }
    verified.push({
      id: fileRow.id,
      url: fileRow.public_url,
      file_name: fileRow.original_name,
      uploaded_at: img.uploaded_at || fileRow.created_at || new Date().toISOString(),
    });
  }

  return { ok: true, images: normalizeProofImages(verified) };
};

export const getMyWorkBootstrap = async (req, res) => {
  try {
    await Promise.all([ensureMyWorkTables(), ensureFmsAutomationTables()]);
    const shopId = req.shopId;
    const { id: currentUserId } = getActorInfo(req);
    if (!shopId || !currentUserId) {
      return res.status(401).json({ success: false, message: 'Authenticated shop user required.' });
    }

    // Backfill any pre-existing pending FMS ASSIGNMENT gates into My To-Do idempotently
    try {
      const pendingAssignGates = await query(
        `SELECT id, title, summary, deep_link, assigned_to_id, assigned_role, sla_due_at
         FROM fms_approval_gates
         WHERE shop_id = $1 AND UPPER(gate_type) = 'ASSIGNMENT' AND UPPER(status) = 'PENDING'
         LIMIT 50`,
        [shopId]
      );
      for (const ag of pendingAssignGates.rows || []) {
        await insertSystemTasksForAssignment({
          shopId,
          systemRefType: 'FMS_GATE',
          systemRefId: ag.id,
          title: ag.title,
          description: ag.summary || '',
          deepLink: ag.deep_link || '',
          assignOwnerId: ag.assigned_to_id || '',
          assignRole: ag.assigned_role || '',
          slaDueAt: ag.sla_due_at || null,
          actor: { id: 'SYSTEM', name: 'NRXTOO System' },
        });
      }
    } catch (_syncErr) {
      // non-fatal sync guard
    }

    const [todosRes, delegationsRes, gatesRes, usersRes] = await Promise.all([
      query(
        `SELECT *
         FROM my_work_tasks
         WHERE shop_id = $1 AND assigned_to_id = $2
         ORDER BY
           CASE status
             WHEN 'PENDING_ACCEPTANCE' THEN 0
             WHEN 'ACCEPTED' THEN 1
             ELSE 2
           END,
           due_date ASC NULLS LAST,
           created_at DESC
         LIMIT 200`,
        [shopId, currentUserId]
      ),
      query(
        `SELECT *
         FROM my_work_tasks
         WHERE shop_id = $1
           AND assigned_by_id = $2
           AND (
             assigned_to_id <> $2
             OR COALESCE(original_assigned_to_id, '') <> ''
             OR is_multi_user = TRUE
           )
         ORDER BY
           CASE status
             WHEN 'PENDING_ACCEPTANCE' THEN 0
             WHEN 'ACCEPTED' THEN 1
             ELSE 2
           END,
           created_at DESC
         LIMIT 200`,
        [shopId, currentUserId]
      ),
      query(
        `SELECT *
         FROM fms_approval_gates
         WHERE shop_id = $1
           AND UPPER(status) = 'PENDING'
           AND UPPER(gate_type) = 'APPROVAL'
         ORDER BY created_at DESC
         LIMIT 100`,
        [shopId]
      ),
      query(
        `SELECT id, user_id, full_name, role, user_group, department, designation
         FROM users
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY full_name ASC`,
        [shopId]
      ),
    ]);

    const taskIds = Array.from(
      new Set([
        ...(todosRes.rows || []).map((r) => r.id),
        ...(delegationsRes.rows || []).map((r) => r.id),
      ])
    );

    const logsByTask = new Map();
    if (taskIds.length > 0) {
      const logsRes = await query(
        `SELECT *
         FROM my_work_audit_logs
         WHERE shop_id = $1 AND task_id = ANY($2::varchar[])
         ORDER BY created_at ASC`,
        [shopId, taskIds]
      );
      for (const log of logsRes.rows || []) {
        if (!logsByTask.has(log.task_id)) logsByTask.set(log.task_id, []);
        logsByTask.get(log.task_id).push(log);
      }
    }

    const hydrateTask = (row) => ({
      ...row,
      proof_images: normalizeProofImages(row.proof_images),
      audit_logs: logsByTask.get(row.id) || [],
    });

    const myTodos = (todosRes.rows || []).map(hydrateTask);
    const myDelegations = (delegationsRes.rows || []).map(hydrateTask);

    const approvals = (gatesRes.rows || [])
      .filter((g) => canUserDecideApproval({ user: req.user, approval: g }))
      .map((g) => ({
        ...g,
        can_decide: true,
      }));

    res.json({
      success: true,
      my_todos: myTodos,
      my_delegations: myDelegations,
      approvals,
      team_users: usersRes.rows || [],
      summary: {
        pending_acceptance_count: myTodos.filter((t) => t.status === 'PENDING_ACCEPTANCE').length,
        accepted_todo_count: myTodos.filter((t) => t.status === 'ACCEPTED').length,
        done_todo_count: myTodos.filter((t) => t.status === 'DONE').length,
        open_delegation_count: myDelegations.filter((t) => t.status !== 'DONE').length,
        done_delegation_count: myDelegations.filter((t) => t.status === 'DONE').length,
        pending_approvals_count: approvals.length,
      },
    });
  } catch (err) {
    console.error('[getMyWorkBootstrap Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load My Work workspace', error: err.message });
  }
};

export const createMyWorkTask = async (req, res) => {
  const client = await getClient();
  try {
    await ensureMyWorkTables();
    const shopId = req.shopId;
    const actor = getActorInfo(req);
    if (!shopId || !actor.id) {
      return res.status(401).json({ success: false, message: 'Authenticated shop user required.' });
    }

    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title) {
      return res.status(400).json({ success: false, message: 'Task title is required.' });
    }

    const description = String(body.description || '').trim();
    const priority = normalizePriority(body.priority);
    const dueDate = body.due_date ? String(body.due_date).slice(0, 10) : null;
    const mode = String(body.mode || 'TODO').trim().toUpperCase();
    const isMultiUser = Boolean(body.is_multi_user);
    const requiresPhoto = Boolean(body.requires_photo);

    const expansion = expandTaskAssignees({
      isMultiUser,
      assigneeId: body.assignee_id,
      assigneeIds: body.assignee_ids,
      mode,
      actorId: actor.id,
    });
    if (!expansion.ok) {
      return res.status(400).json({ success: false, message: expansion.message });
    }

    const targetRes = await client.query(
      `SELECT id, full_name, user_id
       FROM users
       WHERE shop_id = $1 AND id = ANY($2::varchar[]) AND is_active = TRUE`,
      [shopId, expansion.assigneeIds]
    );
    const userMap = new Map((targetRes.rows || []).map((u) => [u.id, u]));
    const missing = expansion.assigneeIds.filter((id) => !userMap.has(id));
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'One or more selected teammates are inactive or do not belong to this shop.',
      });
    }

    let initialProofImages = [];
    if (Array.isArray(body.proof_images) && body.proof_images.length > 0) {
      const verified = await verifyShopProofImages({ exec: (s, p) => client.query(s, p), shopId, rawImages: body.proof_images });
      if (!verified.ok) {
        return res.status(400).json({ success: false, message: verified.message });
      }
      initialProofImages = verified.images;
    }

    await client.query('BEGIN');

    const parentGroupId = isMultiUser || expansion.assigneeIds.length > 1 ? `mwg-${crypto.randomUUID()}` : null;
    const createdTasks = [];

    for (const targetId of expansion.assigneeIds) {
      const targetUser = userMap.get(targetId);
      const isSelf = targetId === actor.id;
      const taskSource = mode === 'DELEGATE' || !isSelf ? 'DELEGATED' : 'SELF';
      const initialStatus = resolveInitialTaskStatus({
        taskSource,
        assignedById: actor.id,
        assignedToId: targetId,
      });
      const taskId = `mw-${crypto.randomUUID()}`;

      const insRes = await client.query(
        `INSERT INTO my_work_tasks (
           id, shop_id, parent_group_id, title, description, priority, due_date,
           task_source, assigned_by_id, assigned_by_name, assigned_to_id, assigned_to_name,
           requires_photo, is_multi_user, status,
           accepted_at, accepted_by_id, accepted_by_name,
           proof_images,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,
           $8,$9,$10,$11,$12,
           $13,$14,$15,
           $16,$17,$18,
           $19::jsonb,
           $9,$10,$9,$10
         )
         RETURNING *`,
        [
          taskId,
          shopId,
          parentGroupId,
          title.slice(0, 250),
          description,
          priority,
          dueDate,
          taskSource,
          actor.id,
          actor.name,
          targetUser.id,
          targetUser.full_name || targetUser.user_id || 'Staff',
          requiresPhoto,
          Boolean(isMultiUser || expansion.assigneeIds.length > 1),
          initialStatus,
          initialStatus === 'ACCEPTED' ? new Date().toISOString() : null,
          initialStatus === 'ACCEPTED' ? actor.id : null,
          initialStatus === 'ACCEPTED' ? actor.name : '',
          JSON.stringify(initialProofImages),
        ]
      );

      const createdRow = insRes.rows[0];
      const auditRow = await appendTaskAuditLog({
        exec: (s, p) => client.query(s, p),
        shopId,
        taskId: createdRow.id,
        action: 'CREATED',
        fromStatus: '',
        toStatus: initialStatus,
        remarks:
          taskSource === 'SELF'
            ? `Personal To-Do created${requiresPhoto ? ' (Picture Required)' : ''}`
            : `Delegated to ${createdRow.assigned_to_name}${parentGroupId ? ' (Multi-User)' : ''}`,
        attachmentRefs: initialProofImages,
        metadata: {
          mode,
          is_multi_user: Boolean(isMultiUser || expansion.assigneeIds.length > 1),
          requires_photo: requiresPhoto,
          assigned_to_id: createdRow.assigned_to_id,
          assigned_to_name: createdRow.assigned_to_name,
        },
        actor,
      });

      createdTasks.push({
        ...createdRow,
        proof_images: initialProofImages,
        audit_logs: [auditRow],
      });
    }

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      message:
        createdTasks.length > 1
          ? `Created ${createdTasks.length} teammate tasks cleanly.`
          : 'Task saved cleanly.',
      created_count: createdTasks.length,
      tasks: createdTasks,
      task: createdTasks[0],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[createMyWorkTask Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create task', error: err.message });
  } finally {
    client.release();
  }
};

export const acceptMyWorkTask = async (req, res) => {
  const client = await getClient();
  try {
    await ensureMyWorkTables();
    const shopId = req.shopId;
    const actor = getActorInfo(req);
    const taskId = String(req.params.id || '').trim();

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM my_work_tasks WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [taskId, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Task not found for this shop.' });
    }

    const task = existingRes.rows[0];
    const check = validateTaskTransition({
      currentStatus: task.status,
      action: 'ACCEPT',
      assignedToId: task.assigned_to_id,
      assignedById: task.assigned_by_id,
      actorId: actor.id,
      isAdmin: false,
    });
    if (!check.ok) {
      await client.query('ROLLBACK');
      return res.status(check.statusCode).json({ success: false, code: check.code, message: check.message });
    }

    const updRes = await client.query(
      `UPDATE my_work_tasks
       SET status = 'ACCEPTED',
           accepted_at = NOW(),
           accepted_by_id = $3,
           accepted_by_name = $4,
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $1 AND shop_id = $2
       RETURNING *`,
      [taskId, shopId, actor.id, actor.name]
    );

    const auditRow = await appendTaskAuditLog({
      exec: (s, p) => client.query(s, p),
      shopId,
      taskId,
      action: 'ACCEPTED',
      fromStatus: task.status,
      toStatus: 'ACCEPTED',
      remarks: String(req.body?.remarks || 'Task accepted by assignee'),
      actor,
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      message: 'Task accepted.',
      task: { ...updRes.rows[0], proof_images: normalizeProofImages(updRes.rows[0].proof_images), audit_logs: [auditRow] },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[acceptMyWorkTask Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to accept task', error: err.message });
  } finally {
    client.release();
  }
};

export const transferMyWorkTask = async (req, res) => {
  const client = await getClient();
  try {
    await ensureMyWorkTables();
    const shopId = req.shopId;
    const actor = getActorInfo(req);
    const taskId = String(req.params.id || '').trim();
    const targetAssigneeId = String(req.body?.target_assignee_id || req.body?.assignee_id || '').trim();
    const remarks = String(req.body?.remarks || '').trim();

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM my_work_tasks WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [taskId, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Task not found for this shop.' });
    }

    const task = existingRes.rows[0];
    const check = validateTaskTransition({
      currentStatus: task.status,
      action: 'TRANSFER',
      assignedToId: task.assigned_to_id,
      assignedById: task.assigned_by_id,
      actorId: actor.id,
      isAdmin: isShopAdmin(req),
      targetAssigneeId,
    });
    if (!check.ok) {
      await client.query('ROLLBACK');
      return res.status(check.statusCode).json({ success: false, code: check.code, message: check.message });
    }

    const targetRes = await client.query(
      `SELECT id, full_name, user_id
       FROM users
       WHERE id = $1 AND shop_id = $2 AND is_active = TRUE
       LIMIT 1`,
      [targetAssigneeId, shopId]
    );
    if (targetRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Target teammate must be an active user in this shop.' });
    }
    const targetUser = targetRes.rows[0];
    const targetName = targetUser.full_name || targetUser.user_id || 'Teammate';

    const updRes = await client.query(
      `UPDATE my_work_tasks
       SET original_assigned_to_id = CASE
             WHEN COALESCE(original_assigned_to_id, '') = '' THEN assigned_to_id
             ELSE original_assigned_to_id
           END,
           assigned_to_id = $3,
           assigned_to_name = $4,
           task_source = CASE WHEN task_source = 'SYSTEM' THEN 'SYSTEM' ELSE 'DELEGATED' END,
           status = 'PENDING_ACCEPTANCE',
           accepted_at = NULL,
           accepted_by_id = NULL,
           accepted_by_name = '',
           updated_by_id = $5,
           updated_by_name = $6,
           updated_at = NOW()
       WHERE id = $1 AND shop_id = $2
       RETURNING *`,
      [taskId, shopId, targetUser.id, targetName, actor.id, actor.name]
    );

    const auditRow = await appendTaskAuditLog({
      exec: (s, p) => client.query(s, p),
      shopId,
      taskId,
      action: 'TRANSFERRED',
      fromStatus: task.status,
      toStatus: 'PENDING_ACCEPTANCE',
      remarks: remarks || `Transferred from ${task.assigned_to_name} to ${targetName}`,
      metadata: {
        from_assignee_id: task.assigned_to_id,
        from_assignee_name: task.assigned_to_name,
        to_assignee_id: targetUser.id,
        to_assignee_name: targetName,
      },
      actor,
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Transferred to ${targetName} (pending acceptance).`,
      task: { ...updRes.rows[0], proof_images: normalizeProofImages(updRes.rows[0].proof_images), audit_logs: [auditRow] },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[transferMyWorkTask Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to transfer task', error: err.message });
  } finally {
    client.release();
  }
};

export const attachTaskProof = async (req, res) => {
  const client = await getClient();
  try {
    await ensureMyWorkTables();
    const shopId = req.shopId;
    const actor = getActorInfo(req);
    const taskId = String(req.params.id || '').trim();
    const incomingRaw = req.body?.images || req.body?.proof_images || [];

    if (!Array.isArray(incomingRaw) || incomingRaw.length === 0) {
      return res.status(400).json({ success: false, message: 'Provide at least one uploaded proof image.' });
    }

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM my_work_tasks WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [taskId, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Task not found for this shop.' });
    }

    const task = existingRes.rows[0];
    if (task.status === 'DONE') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'Completed tasks cannot accept new attachments.' });
    }
    if (!isShopAdmin(req) && actor.id !== task.assigned_to_id && actor.id !== task.assigned_by_id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Only the assignee, delegator, or Admin can upload proof photos.' });
    }

    const verified = await verifyShopProofImages({
      exec: (s, p) => client.query(s, p),
      shopId,
      rawImages: incomingRaw,
    });
    if (!verified.ok) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: verified.message });
    }

    const merged = normalizeProofImages([...(Array.isArray(task.proof_images) ? task.proof_images : []), ...verified.images]);
    const updRes = await client.query(
      `UPDATE my_work_tasks
       SET proof_images = $3::jsonb,
           updated_by_id = $4,
           updated_by_name = $5,
           updated_at = NOW()
       WHERE id = $1 AND shop_id = $2
       RETURNING *`,
      [taskId, shopId, JSON.stringify(merged), actor.id, actor.name]
    );

    const auditRow = await appendTaskAuditLog({
      exec: (s, p) => client.query(s, p),
      shopId,
      taskId,
      action: 'PHOTO_UPLOADED',
      fromStatus: task.status,
      toStatus: task.status,
      remarks: `Uploaded ${verified.images.length} proof photo(s)`,
      attachmentRefs: verified.images,
      actor,
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      message: 'Proof photo attached.',
      proof_images: merged,
      task: { ...updRes.rows[0], proof_images: merged, audit_logs: [auditRow] },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[attachTaskProof Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to attach proof photo', error: err.message });
  } finally {
    client.release();
  }
};

export const completeMyWorkTask = async (req, res) => {
  const client = await getClient();
  try {
    await ensureMyWorkTables();
    const shopId = req.shopId;
    const actor = getActorInfo(req);
    const taskId = String(req.params.id || '').trim();
    const remarks = String(req.body?.remarks || '').trim();
    const extraRawImages = Array.isArray(req.body?.proof_images) ? req.body.proof_images : [];

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM my_work_tasks WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [taskId, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Task not found for this shop.' });
    }

    const task = existingRes.rows[0];
    let mergedProof = normalizeProofImages(task.proof_images);
    if (extraRawImages.length > 0) {
      const verified = await verifyShopProofImages({
        exec: (s, p) => client.query(s, p),
        shopId,
        rawImages: extraRawImages,
      });
      if (!verified.ok) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: verified.message });
      }
      mergedProof = normalizeProofImages([...mergedProof, ...verified.images]);
    }

    const check = validateTaskTransition({
      currentStatus: task.status,
      action: 'COMPLETE',
      assignedToId: task.assigned_to_id,
      assignedById: task.assigned_by_id,
      actorId: actor.id,
      isAdmin: false,
      requiresPhoto: task.requires_photo,
      proofImages: mergedProof,
      remarks,
    });
    if (!check.ok) {
      await client.query('ROLLBACK');
      return res.status(check.statusCode).json({ success: false, code: check.code, message: check.message });
    }

    const updRes = await client.query(
      `UPDATE my_work_tasks
       SET status = 'DONE',
           completed_at = NOW(),
           completed_by_id = $3,
           completed_by_name = $4,
           completion_remarks = $5,
           proof_images = $6::jsonb,
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $1 AND shop_id = $2
       RETURNING *`,
      [taskId, shopId, actor.id, actor.name, check.remarks, JSON.stringify(mergedProof)]
    );

    const auditRow = await appendTaskAuditLog({
      exec: (s, p) => client.query(s, p),
      shopId,
      taskId,
      action: 'COMPLETED',
      fromStatus: task.status,
      toStatus: 'DONE',
      remarks: check.remarks,
      attachmentRefs: mergedProof,
      actor,
    });

    if (task.system_ref_type === 'FMS_GATE' && task.system_ref_id) {
      await client.query(
        `UPDATE fms_approval_gates
         SET status = 'APPROVED',
             decision_remarks = $1,
             decided_by_id = $2,
             decided_by_name = $3,
             decided_at = NOW(),
             updated_by_id = $2,
             updated_by_name = $3,
             updated_at = NOW()
         WHERE id = $4 AND shop_id = $5 AND UPPER(gate_type) = 'ASSIGNMENT' AND UPPER(status) = 'PENDING'`,
        [check.remarks, actor.id, actor.name, task.system_ref_id, shopId]
      );
    }

    await client.query('COMMIT');
    res.json({
      success: true,
      message: 'Task marked as Done.',
      task: { ...updRes.rows[0], proof_images: mergedProof, audit_logs: [auditRow] },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[completeMyWorkTask Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to mark task done', error: err.message });
  } finally {
    client.release();
  }
};
