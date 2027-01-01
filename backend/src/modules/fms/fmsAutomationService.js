import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureChatTables } from '../chats/chatsController.js';
import {
  FMS_ACTION_TYPES,
  FMS_ORIGIN_FILTERS,
  FMS_ROLE_OPTIONS,
  FMS_TRIGGER_EVENTS,
  canUserDecideApproval,
  getFmsEventMeta,
  matchesFmsRule,
  normalizeStringArray,
} from '../../utils/fmsAutomationRules.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let automationSchemaReady = false;
let automationSchemaPromise = null;

export const ensureFmsAutomationTables = async () => {
  if (automationSchemaReady) return;
  if (automationSchemaPromise) return automationSchemaPromise;

  automationSchemaPromise = (async () => {
    try {

  await query(`
    CREATE TABLE IF NOT EXISTS fms_automation_rules (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      event_type VARCHAR(80) NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      module_filter VARCHAR(60) DEFAULT 'ALL',
      category_filter VARCHAR(80) DEFAULT 'ALL',
      origin_filter VARCHAR(40) DEFAULT 'ALL',
      min_value NUMERIC(14,2) DEFAULT 0,
      min_weight NUMERIC(12,3) DEFAULT 0,
      actions JSONB NOT NULL DEFAULT '[]'::jsonb,
      notify_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      notify_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      chat_room_id VARCHAR(64) DEFAULT '',
      approver_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      approver_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      assign_owner_id VARCHAR(80) DEFAULT '',
      assign_owner_name VARCHAR(150) DEFAULT '',
      assign_role VARCHAR(80) DEFAULT '',
      sla_hours INTEGER DEFAULT 24,
      flow_id VARCHAR(64) DEFAULT '',
      created_by VARCHAR(80) DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS fms_automation_events (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      event_key VARCHAR(180) NOT NULL,
      event_type VARCHAR(80) NOT NULL,
      entity_type VARCHAR(60) DEFAULT '',
      entity_id VARCHAR(120) DEFAULT '',
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(shop_id, event_key)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS fms_notifications (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      rule_id VARCHAR(64) DEFAULT '',
      event_id VARCHAR(64) DEFAULT '',
      event_type VARCHAR(80) NOT NULL,
      title VARCHAR(255) NOT NULL,
      message TEXT NOT NULL,
      target_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      target_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      deep_link VARCHAR(255) DEFAULT '/fms',
      ref_tag VARCHAR(120) DEFAULT '',
      severity VARCHAR(30) DEFAULT 'INFO',
      read_by_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      chat_room_id VARCHAR(64) DEFAULT '',
      chat_message_id VARCHAR(64) DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS fms_approval_gates (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      rule_id VARCHAR(64) DEFAULT '',
      event_id VARCHAR(64) DEFAULT '',
      event_type VARCHAR(80) NOT NULL,
      entity_type VARCHAR(60) NOT NULL,
      entity_id VARCHAR(120) NOT NULL,
      entity_ref VARCHAR(150) DEFAULT '',
      title VARCHAR(255) NOT NULL,
      summary TEXT DEFAULT '',
      deep_link VARCHAR(255) DEFAULT '/fms',
      gate_type VARCHAR(30) NOT NULL DEFAULT 'APPROVAL',
      approver_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      approver_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      assigned_to_id VARCHAR(80) DEFAULT '',
      assigned_to_name VARCHAR(150) DEFAULT '',
      assigned_role VARCHAR(80) DEFAULT '',
      sla_due_at TIMESTAMP WITH TIME ZONE,
      pending_action_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
      decision_remarks TEXT DEFAULT '',
      decided_by_id VARCHAR(80) DEFAULT '',
      decided_by_name VARCHAR(150) DEFAULT '',
      decided_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS rule_id VARCHAR(64) DEFAULT ''`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS event_id VARCHAR(64) DEFAULT ''`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS target_roles JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS target_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS deep_link VARCHAR(255) DEFAULT '/fms'`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS ref_tag VARCHAR(120) DEFAULT ''`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS severity VARCHAR(30) DEFAULT 'INFO'`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS read_by_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS chat_room_id VARCHAR(64) DEFAULT ''`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS chat_message_id VARCHAR(64) DEFAULT ''`);
  await query(`ALTER TABLE fms_notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`);

  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS rule_id VARCHAR(64) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS event_id VARCHAR(64) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS entity_ref VARCHAR(150) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS summary TEXT DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS deep_link VARCHAR(255) DEFAULT '/fms'`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS gate_type VARCHAR(30) NOT NULL DEFAULT 'APPROVAL'`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS approver_roles JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS approver_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS assigned_to_id VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS assigned_to_name VARCHAR(150) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS assigned_role VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMP WITH TIME ZONE`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS pending_action_payload JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'PENDING'`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS decision_remarks TEXT DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS decided_by_id VARCHAR(80) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS decided_by_name VARCHAR(150) DEFAULT ''`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS decided_at TIMESTAMP WITH TIME ZONE`);
  await query(`ALTER TABLE fms_approval_gates ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`);

  await query(`CREATE INDEX IF NOT EXISTS idx_fms_rules_shop_ev ON fms_automation_rules (shop_id, event_type)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_fms_notif_shop_date ON fms_notifications (shop_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_fms_gate_shop_status ON fms_approval_gates (shop_id, status, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_fms_gate_shop_date ON fms_approval_gates (shop_id, created_at DESC)`);
  await query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_fms_gate_unique_pending
     ON fms_approval_gates (shop_id, event_type, entity_id, gate_type)
     WHERE status = 'PENDING'`
  ).catch(() => {});

  await ensureAuditColumnsForTables([
    'fms_automation_rules',
    'fms_notifications',
    'fms_approval_gates',
    'production_orders',
    'production_jobs',
    'production_wip_routes',
    'fms_runs',
    'fms_run_logs',
    'family_leaves',
    'family_gatepasses',
  ]);

  automationSchemaReady = true;
    } finally {
      automationSchemaPromise = null;
    }
  })();

  return automationSchemaPromise;
};

/**
 * Find active REQUIRE_APPROVAL rules matching a proposed transition before committing final state.
 */
export const findMatchingApprovalRules = async ({ shopId, payload, dbExec = query }) => {
  await ensureFmsAutomationTables();
  const res = await dbExec(
    `SELECT * FROM fms_automation_rules
     WHERE shop_id = $1 AND event_type = $2 AND is_active = TRUE`,
    [shopId, String(payload?.event_type || '')]
  );
  return (res.rows || []).filter((rule) => {
    const actions = Array.isArray(rule.actions) ? rule.actions : [];
    return actions.includes('REQUIRE_APPROVAL') && matchesFmsRule(rule, payload);
  });
};

const postSystemAlertToChatRoom = async ({ exec, shopId, roomId, body, refTag }) => {
  if (!roomId) return null;
  await ensureChatTables();
  const roomRes = await exec(
    `SELECT id FROM chat_rooms WHERE id = $1 AND shop_id = $2`,
    [roomId, shopId]
  );
  if (roomRes.rowCount === 0) return null;
  const msgId = crypto.randomUUID();
  await exec(
    `INSERT INTO chat_messages (
       id, room_id, shop_id, sender_type, sender_id, sender_name, sender_role, body, ref_tag
     ) VALUES ($1, $2, $3, 'system', 'fms-automation', 'FMS Automation', 'SYSTEM', $4, $5)`,
    [msgId, roomId, shopId, body, String(refTag || '').slice(0, 120)]
  );
  return msgId;
};

/**
 * Emit a domain event idempotently (`shop_id` + `event_key`), evaluating active FMS automation rules.
 * Never throws uncaught errors back to primary domain actions unless explicit caller checks return value.
 */
export const emitFmsDomainEvent = async ({
  shopId,
  eventKey,
  eventType,
  payload = {},
  actor = {},
  dbExec = null,
}) => {
  if (!shopId || !eventType) return { deduplicated: false, matchedRules: 0 };
  await ensureFmsAutomationTables();
  const exec = dbExec || query;
  const evMeta = getFmsEventMeta(eventType);

  const normalizedPayload = {
    ...payload,
    event_type: eventType,
    module_key: payload.module_key || evMeta.module,
    deep_link: payload.deep_link || evMeta.default_link,
  };

  const finalKey = String(eventKey || `${eventType}-${normalizedPayload.entity_id || Date.now()}`);
  const evInsert = await exec(
    `INSERT INTO fms_automation_events (id, shop_id, event_key, event_type, entity_type, entity_id, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     ON CONFLICT (shop_id, event_key) DO NOTHING
     RETURNING *`,
    [
      crypto.randomUUID(),
      shopId,
      finalKey,
      eventType,
      String(normalizedPayload.entity_type || ''),
      String(normalizedPayload.entity_id || ''),
      JSON.stringify(normalizedPayload),
    ]
  );

  if (evInsert.rowCount === 0) {
    return { deduplicated: true, matchedRules: 0 };
  }
  const eventId = evInsert.rows[0].id;

  const rulesRes = await exec(
    `SELECT * FROM fms_automation_rules
     WHERE shop_id = $1 AND event_type = $2 AND is_active = TRUE
     ORDER BY created_at ASC`,
    [shopId, eventType]
  );

  const matched = (rulesRes.rows || []).filter((rule) => matchesFmsRule(rule, normalizedPayload));
  let notificationsCreated = 0;
  let gatesCreated = 0;

  for (const rule of matched) {
    const actions = normalizeStringArray(rule.actions);
    const title = normalizedPayload.title || `${evMeta.label}: ${normalizedPayload.entity_ref || rule.name}`;
    const summary = normalizedPayload.summary || evMeta.description || '';
    const deepLink = normalizedPayload.deep_link || evMeta.default_link;
    const refTag = normalizedPayload.entity_ref || normalizedPayload.entity_id || evMeta.key;

    if (actions.includes('NOTIFY')) {
      const chatText = `[${evMeta.label}] ${title}\n${summary}${deepLink ? `\nOpen: ${deepLink}` : ''}`;
      const chatMsgId = await postSystemAlertToChatRoom({
        exec,
        shopId,
        roomId: rule.chat_room_id,
        body: chatText,
        refTag,
      });

      await exec(
        `INSERT INTO fms_notifications (
           id, shop_id, rule_id, event_id, event_type, title, message,
           target_roles, target_user_ids, deep_link, ref_tag, severity,
           chat_room_id, chat_message_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13,$14)`,
        [
          crypto.randomUUID(),
          shopId,
          rule.id,
          eventId,
          eventType,
          title,
          summary,
          JSON.stringify(normalizeStringArray(rule.notify_roles)),
          JSON.stringify(normalizeStringArray(rule.notify_user_ids)),
          deepLink,
          String(refTag || ''),
          'INFO',
          rule.chat_room_id || '',
          chatMsgId || '',
        ]
      );
      notificationsCreated += 1;
    }

    if (actions.includes('REQUIRE_APPROVAL')) {
      const slaHours = Math.max(1, parseInt(rule.sla_hours || 24, 10) || 24);
      const approverRoles = normalizeStringArray(rule.approver_roles);
      const approverUsers = normalizeStringArray(rule.approver_user_ids);
      const effectiveRoles = approverRoles.length > 0 ? approverRoles : ['ADMIN'];

      const gateRes = await exec(
        `INSERT INTO fms_approval_gates (
           id, shop_id, rule_id, event_id, event_type, entity_type, entity_id, entity_ref,
           title, summary, deep_link, gate_type, approver_roles, approver_user_ids,
           sla_due_at, pending_action_payload, status
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,
           $9,$10,$11,'APPROVAL',$12::jsonb,$13::jsonb,
           NOW() + ($14::int * INTERVAL '1 hour'), $15::jsonb, 'PENDING'
         )
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [
          crypto.randomUUID(),
          shopId,
          rule.id,
          eventId,
          eventType,
          String(normalizedPayload.entity_type || 'RECORD'),
          String(normalizedPayload.entity_id || eventId),
          String(refTag || ''),
          `Approval Required: ${title}`,
          summary || `Triggered by rule '${rule.name}' (${evMeta.label}).`,
          deepLink,
          JSON.stringify(effectiveRoles),
          JSON.stringify(approverUsers),
          slaHours,
          JSON.stringify(normalizedPayload.pending_action_payload || {}),
        ]
      );
      if (gateRes.rowCount > 0) {
        gatesCreated += 1;
        await exec(
          `INSERT INTO fms_notifications (
             id, shop_id, rule_id, event_id, event_type, title, message,
             target_roles, target_user_ids, deep_link, ref_tag, severity
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,'APPROVAL')`,
          [
            crypto.randomUUID(),
            shopId,
            rule.id,
            eventId,
            eventType,
            `Confirmation Needed: ${title}`,
            `${summary} (Rule: ${rule.name})`,
            JSON.stringify(effectiveRoles),
            JSON.stringify(approverUsers),
            deepLink,
            String(refTag || ''),
          ]
        );
        notificationsCreated += 1;
        try {
          const { insertSystemTasksForAssignment } = await import('../dashboard/myWorkController.js');
          await insertSystemTasksForAssignment({
            exec,
            shopId,
            systemRefType: 'FMS_GATE',
            systemRefId: assignRes.rows[0].id,
            title: `Assigned (${slaHours}h SLA): ${title}`,
            description: `${summary} (Rule: ${rule.name})`,
            deepLink,
            assignOwnerId: ownerId,
            assignRole,
            slaDueAt: assignRes.rows[0].sla_due_at,
            actor: { id: 'SYSTEM', name: 'NRXTOO System' },
          });
        } catch (mwErr) {
          console.warn('[MyWork ASSIGN_OWNER sync warning]:', mwErr.message);
        }
      }
    }

    if (actions.includes('ASSIGN_OWNER')) {
      const slaHours = Math.max(1, parseInt(rule.sla_hours || 24, 10) || 24);
      const ownerId = String(rule.assign_owner_id || '');
      const ownerName = String(rule.assign_owner_name || rule.assign_role || 'Assigned Owner');
      const assignRole = String(rule.assign_role || '');

      const assignRes = await exec(
        `INSERT INTO fms_approval_gates (
           id, shop_id, rule_id, event_id, event_type, entity_type, entity_id, entity_ref,
           title, summary, deep_link, gate_type, assigned_to_id, assigned_to_name, assigned_role,
           sla_due_at, pending_action_payload, status
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,
           $9,$10,$11,'ASSIGNMENT',$12,$13,$14,
           NOW() + ($15::int * INTERVAL '1 hour'), $16::jsonb, 'PENDING'
         )
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [
          crypto.randomUUID(),
          shopId,
          rule.id,
          eventId,
          eventType,
          String(normalizedPayload.entity_type || 'RECORD'),
          String(normalizedPayload.entity_id || eventId),
          String(refTag || ''),
          `Assigned (${slaHours}h SLA): ${title}`,
          `${summary} • Assigned to ${ownerName}`,
          deepLink,
          ownerId,
          ownerName,
          assignRole,
          slaHours,
          JSON.stringify({ requested_by: actor?.userId || '' }),
        ]
      );
      if (assignRes.rowCount > 0) {
        gatesCreated += 1;
        await exec(
          `INSERT INTO fms_notifications (
             id, shop_id, rule_id, event_id, event_type, title, message,
             target_roles, target_user_ids, deep_link, ref_tag, severity
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,'SLA')`,
          [
            crypto.randomUUID(),
            shopId,
            rule.id,
            eventId,
            eventType,
            `Task Assigned (${slaHours}h SLA): ${refTag}`,
            `${summary} • Owner: ${ownerName}`,
            JSON.stringify(assignRole ? [assignRole] : []),
            JSON.stringify(ownerId ? [ownerId] : []),
            deepLink,
            String(refTag || ''),
          ]
        );
        notificationsCreated += 1;
        try {
          const { insertSystemTasksForAssignment } = await import('../dashboard/myWorkController.js');
          await insertSystemTasksForAssignment({
            exec,
            shopId,
            systemRefType: 'FMS_GATE',
            systemRefId: assignRes.rows[0].id,
            title: `Assigned (${slaHours}h SLA): ${title}`,
            description: `${summary} (Rule: ${rule.name})`,
            deepLink,
            assignOwnerId: ownerId,
            assignRole,
            slaDueAt: assignRes.rows[0].sla_due_at,
            actor: { id: 'SYSTEM', name: 'NRXTOO System' },
          });
        } catch (mwErr) {
          console.warn('[MyWork ASSIGN_OWNER sync warning]:', mwErr.message);
        }
      }
    }
  }

  return {
    deduplicated: false,
    matchedRules: matched.length,
    notificationsCreated,
    gatesCreated,
  };
};

/**
 * Sync gate resolution when an action (such as HR Leave / Gatepass approval) happens directly in its home module.
 */
export const resolveGatesForEntity = async ({
  shopId,
  entityType,
  entityId,
  status = 'APPROVED',
  remarks = '',
  user = {},
}) => {
  await ensureFmsAutomationTables();
  await query(
    `UPDATE fms_approval_gates
     SET status = $1,
         decision_remarks = $2,
         decided_by_id = $3,
         decided_by_name = $4,
         decided_at = NOW()
     WHERE shop_id = $5
       AND entity_type = $6
       AND entity_id = $7
       AND status = 'PENDING'`,
    [
      status,
      String(remarks || ''),
      String(user.userId || user.user_id || ''),
      String(user.full_name || user.user_id || 'Approver'),
      shopId,
      String(entityType),
      String(entityId),
    ]
  );
};

// =========================================================================
// HTTP CONTROLLERS
// =========================================================================

export const getTriggersBootstrap = async (req, res) => {
  try {
    await ensureFmsAutomationTables();
    await ensureChatTables();
    const shopId = req.shopId;

    const [rulesRes, usersRes, roomsRes, flowsRes] = await Promise.all([
      query(`SELECT * FROM fms_automation_rules WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(
        `SELECT id, user_id, full_name, role, hr_level, designation
         FROM users WHERE shop_id = $1 AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY full_name ASC`,
        [shopId]
      ),
      query(
        `SELECT id, room_type, name FROM chat_rooms WHERE shop_id = $1 ORDER BY created_at DESC`,
        [shopId]
      ),
      query(`SELECT id, name, category FROM fms_flows WHERE shop_id = $1 ORDER BY name ASC`, [shopId]),
    ]);

    res.json({
      success: true,
      rules: rulesRes.rows || [],
      users: usersRes.rows || [],
      chat_rooms: roomsRes.rows || [],
      flows: flowsRes.rows || [],
      events_catalog: FMS_TRIGGER_EVENTS,
      action_types: FMS_ACTION_TYPES,
      role_options: FMS_ROLE_OPTIONS,
      origin_filters: FMS_ORIGIN_FILTERS,
    });
  } catch (err) {
    console.error('[getTriggersBootstrap Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load FMS trigger rules', error: err.message });
  }
};

export const createAutomationRule = async (req, res) => {
  try {
    await ensureFmsAutomationTables();
    const {
      name,
      event_type,
      is_active = true,
      module_filter = 'ALL',
      category_filter = 'ALL',
      origin_filter = 'ALL',
      min_value = 0,
      min_weight = 0,
      actions = [],
      notify_roles = [],
      notify_user_ids = [],
      chat_room_id = '',
      approver_roles = [],
      approver_user_ids = [],
      assign_owner_id = '',
      assign_owner_name = '',
      assign_role = '',
      sla_hours = 24,
      flow_id = '',
    } = req.body || {};

    if (!name || !String(name).trim() || !event_type) {
      return res.status(400).json({ success: false, message: 'Rule name and trigger event are required.' });
    }
    const cleanActions = normalizeStringArray(actions);
    if (cleanActions.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one action for this rule.' });
    }

    const actor = getAuditActor(req);
    const ruleId = `fms-rule-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const inserted = await query(
      `INSERT INTO fms_automation_rules (
         id, shop_id, name, event_type, is_active,
         module_filter, category_filter, origin_filter, min_value, min_weight,
         actions, notify_roles, notify_user_ids, chat_room_id,
         approver_roles, approver_user_ids, assign_owner_id, assign_owner_name, assign_role, sla_hours, flow_id,
         created_by, created_by_id, created_by_name
       ) VALUES (
         $1,$2,$3,$4,$5,
         $6,$7,$8,$9,$10,
         $11::jsonb,$12::jsonb,$13::jsonb,$14,
         $15::jsonb,$16::jsonb,$17,$18,$19,$20,$21,$22,$23,$24
       ) RETURNING *`,
      [
        ruleId,
        req.shopId,
        String(name).trim(),
        String(event_type).trim(),
        Boolean(is_active),
        String(module_filter || 'ALL'),
        String(category_filter || 'ALL'),
        String(origin_filter || 'ALL'),
        Math.max(0, Number(min_value || 0)),
        Math.max(0, Number(min_weight || 0)),
        JSON.stringify(cleanActions),
        JSON.stringify(normalizeStringArray(notify_roles)),
        JSON.stringify(normalizeStringArray(notify_user_ids)),
        String(chat_room_id || ''),
        JSON.stringify(normalizeStringArray(approver_roles)),
        JSON.stringify(normalizeStringArray(approver_user_ids)),
        String(assign_owner_id || ''),
        String(assign_owner_name || ''),
        String(assign_role || ''),
        Math.max(1, parseInt(sla_hours || 24, 10) || 24),
        String(flow_id || ''),
        String(actor.name || actor.id || ''),
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({ success: true, rule: inserted.rows[0], message: 'Automation rule created.' });
  } catch (err) {
    console.error('[createAutomationRule Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create rule', error: err.message });
  }
};

export const updateAutomationRule = async (req, res) => {
  try {
    await ensureFmsAutomationTables();
    const { id } = req.params;
    const existRes = await query(
      `SELECT * FROM fms_automation_rules WHERE id = $1 AND shop_id = $2`,
      [id, req.shopId]
    );
    if (existRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Automation rule not found.' });
    }
    const prev = existRes.rows[0];
    const b = req.body || {};
    const nextActions = b.actions !== undefined ? normalizeStringArray(b.actions) : normalizeStringArray(prev.actions);
    if (nextActions.length === 0) {
      return res.status(400).json({ success: false, message: 'Rule must retain at least one action.' });
    }

    const updActor = getAuditActor(req);
    const updated = await query(
      `UPDATE fms_automation_rules
       SET name = $1, event_type = $2, is_active = $3,
           module_filter = $4, category_filter = $5, origin_filter = $6, min_value = $7, min_weight = $8,
           actions = $9::jsonb, notify_roles = $10::jsonb, notify_user_ids = $11::jsonb, chat_room_id = $12,
           approver_roles = $13::jsonb, approver_user_ids = $14::jsonb,
           assign_owner_id = $15, assign_owner_name = $16, assign_role = $17, sla_hours = $18, flow_id = $19,
           updated_by_id = $22, updated_by_name = $23, updated_at = NOW()
       WHERE id = $20 AND shop_id = $21
       RETURNING *`,
      [
        String(b.name ?? prev.name).trim(),
        String(b.event_type ?? prev.event_type).trim(),
        b.is_active !== undefined ? Boolean(b.is_active) : prev.is_active,
        String(b.module_filter ?? prev.module_filter),
        String(b.category_filter ?? prev.category_filter),
        String(b.origin_filter ?? prev.origin_filter),
        b.min_value !== undefined ? Math.max(0, Number(b.min_value || 0)) : Number(prev.min_value || 0),
        b.min_weight !== undefined ? Math.max(0, Number(b.min_weight || 0)) : Number(prev.min_weight || 0),
        JSON.stringify(nextActions),
        JSON.stringify(b.notify_roles !== undefined ? normalizeStringArray(b.notify_roles) : normalizeStringArray(prev.notify_roles)),
        JSON.stringify(b.notify_user_ids !== undefined ? normalizeStringArray(b.notify_user_ids) : normalizeStringArray(prev.notify_user_ids)),
        String(b.chat_room_id ?? prev.chat_room_id ?? ''),
        JSON.stringify(b.approver_roles !== undefined ? normalizeStringArray(b.approver_roles) : normalizeStringArray(prev.approver_roles)),
        JSON.stringify(b.approver_user_ids !== undefined ? normalizeStringArray(b.approver_user_ids) : normalizeStringArray(prev.approver_user_ids)),
        String(b.assign_owner_id ?? prev.assign_owner_id ?? ''),
        String(b.assign_owner_name ?? prev.assign_owner_name ?? ''),
        String(b.assign_role ?? prev.assign_role ?? ''),
        b.sla_hours !== undefined ? Math.max(1, parseInt(b.sla_hours || 24, 10) || 24) : Number(prev.sla_hours || 24),
        String(b.flow_id ?? prev.flow_id ?? ''),
        id,
        req.shopId,
        updActor.id,
        updActor.name,
      ]
    );

    res.json({ success: true, rule: updated.rows[0], message: 'Automation rule updated.' });
  } catch (err) {
    console.error('[updateAutomationRule Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update rule', error: err.message });
  }
};

export const deleteAutomationRule = async (req, res) => {
  try {
    await ensureFmsAutomationTables();
    const del = await query(
      `DELETE FROM fms_automation_rules WHERE id = $1 AND shop_id = $2 RETURNING id`,
      [req.params.id, req.shopId]
    );
    if (del.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Rule not found.' });
    }
    res.json({ success: true, message: 'Automation rule deleted.' });
  } catch (err) {
    console.error('[deleteAutomationRule Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete rule', error: err.message });
  }
};

export const getWorkspaceAlerts = async (req, res) => {
  try {
    const shopId = req.shopId || req.user?.shopId || null;
    if (!shopId) {
      return res.json({
        success: true,
        notifications: [],
        approvals: [],
        unread_count: 0,
        pending_approvals_count: 0,
        pending_assignments_count: 0,
      });
    }

    await ensureFmsAutomationTables();
    const user = req.user || {};
    const userId = String(user.userId || user.user_id || user.id || '');
    const userRole = String(user.role || '').toUpperCase();
    const userHrLevel = String(user.hr_level || '').toUpperCase();
    const isAdminOrDirector =
      userRole === 'ADMIN' || userRole === 'PLATFORM_SUPER_ADMIN' || userHrLevel === 'DIRECTOR';

    const [notifRes, gatesRes] = await Promise.all([
      query(
        `SELECT * FROM fms_notifications
         WHERE shop_id = $1
         ORDER BY created_at DESC
         LIMIT 60`,
        [shopId]
      ).catch((err) => {
        console.warn('[getWorkspaceAlerts fms_notifications fallback]:', err.message);
        return { rows: [] };
      }),
      query(
        `SELECT * FROM fms_approval_gates
         WHERE shop_id = $1
         ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 80`,
        [shopId]
      ).catch((err) => {
        console.warn('[getWorkspaceAlerts fms_approval_gates fallback]:', err.message);
        return { rows: [] };
      }),
    ]);

    const notifications = (notifRes.rows || [])
      .filter((n) => {
        if (!n) return false;
        if (isAdminOrDirector) return true;
        const tRoles = normalizeStringArray(n.target_roles).map((r) => r.toUpperCase());
        const tUsers = normalizeStringArray(n.target_user_ids);
        if (tRoles.length === 0 && tUsers.length === 0) return true;
        return (
          (userId && tUsers.includes(userId)) ||
          (userRole && tRoles.includes(userRole)) ||
          (userHrLevel && tRoles.includes(userHrLevel))
        );
      })
      .map((n) => {
        const readBy = normalizeStringArray(n.read_by_user_ids);
        return {
          ...n,
          is_read: Boolean(userId && readBy.includes(userId)),
        };
      });

    const approvals = (gatesRes.rows || [])
      .filter(Boolean)
      .map((g) => ({
        ...g,
        can_decide: g.status === 'PENDING' && canUserDecideApproval({ user, approval: g }),
      }));

    const unread_count = notifications.filter((n) => !n.is_read).length;
    const pending_approvals_count = approvals.filter((g) => g.status === 'PENDING' && g.gate_type === 'APPROVAL').length;
    const pending_assignments_count = approvals.filter((g) => g.status === 'PENDING' && g.gate_type === 'ASSIGNMENT').length;

    res.json({
      success: true,
      notifications,
      approvals,
      unread_count,
      pending_approvals_count,
      pending_assignments_count,
    });
  } catch (err) {
    console.error('[getWorkspaceAlerts Error]:', err);
    res.status(500).json({
      success: false,
      error: err.message || 'Failed to load alerts & approvals',
      details: err.code || null,
      message: 'Failed to load alerts & approvals',
    });
  }
};

export const markNotificationRead = async (req, res) => {
  try {
    await ensureFmsAutomationTables();
    const userId = String(req.user?.userId || req.user?.user_id || req.user?.id || '');
    if (!userId) return res.json({ success: true });
    await query(
      `UPDATE fms_notifications
       SET read_by_user_ids = CASE
         WHEN NOT (COALESCE(read_by_user_ids, '[]'::jsonb) ? $1)
         THEN COALESCE(read_by_user_ids, '[]'::jsonb) || to_jsonb($1::text)
         ELSE read_by_user_ids
       END
       WHERE id = $2 AND shop_id = $3`,
      [userId, req.params.id, req.shopId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('[markNotificationRead Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update notification', error: err.message });
  }
};

export const markAllNotificationsRead = async (req, res) => {
  try {
    await ensureFmsAutomationTables();
    const userId = String(req.user?.userId || req.user?.user_id || req.user?.id || '');
    if (!userId) return res.json({ success: true });
    await query(
      `UPDATE fms_notifications
       SET read_by_user_ids = COALESCE(read_by_user_ids, '[]'::jsonb) || to_jsonb($1::text)
       WHERE shop_id = $2 AND NOT (COALESCE(read_by_user_ids, '[]'::jsonb) ? $1)`,
      [userId, req.shopId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('[markAllNotificationsRead Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to mark notifications read', error: err.message });
  }
};

export const decideApprovalGate = async (req, res) => {
  const client = await getClient();
  try {
    await ensureFmsAutomationTables();
    const shopId = req.shopId;
    const { id } = req.params;
    const decision = String(req.body?.decision || '').trim().toUpperCase();
    const remarks = String(req.body?.remarks || '').trim();

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({ success: false, message: "Decision must be 'APPROVED' or 'REJECTED'." });
    }

    await client.query('BEGIN');
    const gateRes = await client.query(
      `SELECT * FROM fms_approval_gates WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (gateRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Approval / assignment item not found.' });
    }

    const gate = gateRes.rows[0];
    if (gate.status !== 'PENDING') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: `Already resolved (${gate.status}).` });
    }

    if (gate.gate_type === 'APPROVAL' && !canUserDecideApproval({ user: req.user, approval: gate })) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Forbidden: you are not authorized to approve or reject this gate.' });
    }

    const actor = getAuditActor(req);
    const actorId = actor.id || String(req.user?.userId || req.user?.user_id || req.user?.id || '');
    const actorName = actor.name || String(req.user?.full_name || req.user?.user_id || 'Approver');

    const updGate = await client.query(
      `UPDATE fms_approval_gates
       SET status = $1,
           decision_remarks = $2,
           decided_by_id = $3,
           decided_by_name = $4,
           decided_at = NOW(),
           updated_by_id = $3,
           updated_by_name = $4,
           updated_at = NOW()
       WHERE id = $5 AND shop_id = $6
       RETURNING *`,
      [decision, remarks, actorId, actorName, id, shopId]
    );

    const payload = gate.pending_action_payload || {};
    const isApproved = decision === 'APPROVED';

    // Apply downstream paused workflow transitions cleanly
    if (gate.gate_type === 'APPROVAL') {
      if (gate.entity_type === 'ORDER') {
        await client.query(
          `UPDATE production_orders
           SET status = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW()
           WHERE id = $2 AND shop_id = $3`,
          [isApproved ? (payload.target_status || 'CONFIRMED') : 'CONFIRMATION_REJECTED', gate.entity_id, shopId, actorId, actorName]
        );
      } else if (gate.entity_type === 'PRODUCTION_JOB') {
        if (payload.mode === 'WIP_ROUTE') {
          if (isApproved) {
            await client.query(
              `UPDATE production_wip_routes
               SET status = 'COMPLETED', completed_at = NOW(), updated_by_id = $4, updated_by_name = $5, updated_at = NOW(),
                   notes = COALESCE(notes, '') || $1
               WHERE id = $2 AND shop_id = $3`,
              [remarks ? ` | Approved: ${remarks}` : '', payload.wip_id || '', shopId, actorId, actorName]
            );
            await client.query(
              `UPDATE production_jobs
               SET status = $1, qc_status = 'PASSED', stage_updated_at = NOW(), updated_by_id = $4, updated_by_name = $5, updated_at = NOW()
               WHERE id = $2 AND shop_id = $3`,
              [payload.next_job_status || 'COMPLETED', gate.entity_id, shopId, actorId, actorName]
            );
          } else {
            await client.query(
              `UPDATE production_jobs SET status = 'QC_HOLD', qc_status = 'HOLD', updated_by_id = $3, updated_by_name = $4, updated_at = NOW() WHERE id = $1 AND shop_id = $2`,
              [gate.entity_id, shopId, actorId, actorName]
            );
          }
        } else if (isApproved) {
          await client.query(
            `UPDATE production_jobs
             SET current_process_idx = $1,
                 status = $2,
                 stage_updated_at = NOW(),
                 updated_by_id = $5,
                 updated_by_name = $6,
                 updated_at = NOW()
             WHERE id = $3 AND shop_id = $4`,
            [
              Number(payload.next_idx ?? 0),
              String(payload.next_status || 'COMPLETED'),
              gate.entity_id,
              shopId,
              actorId,
              actorName,
            ]
          );
        } else {
          await client.query(
            `UPDATE production_jobs
             SET status = 'QC_HOLD', qc_status = 'HOLD', updated_by_id = $3, updated_by_name = $4, updated_at = NOW()
             WHERE id = $1 AND shop_id = $2`,
            [gate.entity_id, shopId, actorId, actorName]
          );
        }
      } else if (gate.entity_type === 'FMS_RUN') {
        const nextRunStatus = isApproved ? (payload.next_status || 'IN_PROGRESS') : 'REWORK';
        const nextStepId = isApproved ? (payload.next_step_id || null) : payload.from_step_id || null;
        await client.query(
          `UPDATE fms_runs
           SET current_step_id = $1,
               status = $2,
               completed_at = CASE WHEN $2 = 'COMPLETED' THEN NOW() ELSE NULL END,
               updated_by_id = $5,
               updated_by_name = $6,
               updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [nextRunStatus === 'COMPLETED' ? null : nextStepId, nextRunStatus, gate.entity_id, shopId, actorId, actorName]
        );
        await client.query(
          `INSERT INTO fms_run_logs (
             id, run_id, from_step_id, from_step_title, to_step_id, to_step_title,
             outcome_label, outcome_type, notes, defects_count, performed_by_name, created_by_id, created_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            gate.entity_id,
            payload.from_step_id || null,
            payload.from_step_title || 'Approval Gate',
            nextRunStatus === 'COMPLETED' ? null : nextStepId,
            nextRunStatus === 'COMPLETED' ? 'Completed' : (payload.to_step_title || 'Approved Next Stage'),
            isApproved ? `Gate Approved (${payload.outcome_label || 'Proceed'})` : 'Gate Rejected',
            isApproved ? (payload.outcome_type || 'PROCEED') : 'REWORK',
            remarks || `Gate ${decision.toLowerCase()} by ${actorName}`,
            Number(payload.defects_count || 0),
            actorName,
            actorId,
            actorName,
          ]
        );
      } else if (gate.entity_type === 'LEAVE') {
        await client.query(
          `UPDATE family_leaves
           SET status = $1, hr_remarks = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [isApproved ? 'Approved' : 'Rejected', remarks, Number(gate.entity_id), shopId, actorId, actorName]
        );
      } else if (gate.entity_type === 'GATEPASS') {
        await client.query(
          `UPDATE family_gatepasses
           SET status = $1, hr_remarks = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW()
           WHERE id = $3 AND shop_id = $4`,
          [isApproved ? 'Approved' : 'Rejected', remarks, Number(gate.entity_id), shopId, actorId, actorName]
        );
      }
    }

    // Create resolution notification
    await client.query(
      `INSERT INTO fms_notifications (
         id, shop_id, rule_id, event_id, event_type, title, message,
         target_roles, target_user_ids, deep_link, ref_tag, severity
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'[]'::jsonb,'[]'::jsonb,$8,$9,$10)`,
      [
        crypto.randomUUID(),
        shopId,
        gate.rule_id || '',
        gate.event_id || '',
        gate.event_type,
        `${decision === 'APPROVED' ? 'Approved' : 'Rejected'}: ${gate.entity_ref || gate.title}`,
        `By ${actorName}${remarks ? ` — "${remarks}"` : ''}`,
        gate.deep_link || '/fms',
        gate.entity_ref || gate.entity_id,
        isApproved ? 'INFO' : 'WARN',
      ]
    );

    if (gate.rule_id) {
      const rInfo = await client.query(
        `SELECT chat_room_id FROM fms_automation_rules WHERE id = $1 AND shop_id = $2`,
        [gate.rule_id, shopId]
      );
      const roomId = rInfo.rows[0]?.chat_room_id;
      if (roomId) {
        await postSystemAlertToChatRoom({
          exec: (s, p) => client.query(s, p),
          shopId,
          roomId,
          body: `[Gate ${decision}] ${gate.entity_ref || gate.title} by ${actorName}${remarks ? `\nRemarks: ${remarks}` : ''}\nOpen: ${gate.deep_link || '/fms'}`,
          refTag: gate.entity_ref || '',
        });
      }
    }

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} cleanly.`,
      gate: updGate.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[decideApprovalGate Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to process decision', error: err.message });
  } finally {
    client.release();
  }
};
