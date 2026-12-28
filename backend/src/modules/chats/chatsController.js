import crypto from 'crypto';
import { query } from '../../database/db.js';

let chatTablesEnsured = false;

export const ensureChatTables = async () => {
  if (chatTablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS chat_permissions (
      shop_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
      allow_employee_to_client_dm BOOLEAN DEFAULT FALSE,
      allow_employee_to_employee_dm BOOLEAN DEFAULT TRUE,
      allow_client_to_manager BOOLEAN DEFAULT TRUE,
      allow_client_to_admin BOOLEAN DEFAULT TRUE,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS chat_rooms (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      room_type VARCHAR(20) NOT NULL DEFAULT 'direct',
      name VARCHAR(150),
      description TEXT,
      announcement_only BOOLEAN DEFAULT FALSE,
      created_by_id VARCHAR(60),
      created_by_role VARCHAR(60),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS chat_participants (
      id VARCHAR(36) PRIMARY KEY,
      room_id VARCHAR(36) NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      participant_type VARCHAR(20) NOT NULL DEFAULT 'staff',
      participant_id VARCHAR(60) NOT NULL,
      display_name VARCHAR(150) NOT NULL,
      role_label VARCHAR(80),
      last_read_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id VARCHAR(36) PRIMARY KEY,
      room_id VARCHAR(36) NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      sender_type VARCHAR(20) NOT NULL DEFAULT 'staff',
      sender_id VARCHAR(60) NOT NULL,
      sender_name VARCHAR(150) NOT NULL,
      sender_role VARCHAR(80),
      body TEXT NOT NULL,
      ref_tag VARCHAR(120),
      is_flagged BOOLEAN DEFAULT FALSE,
      flagged_reason TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS ref_tag VARCHAR(120)`);
  chatTablesEnsured = true;
};

const getOrCreatePermissions = async (shopId) => {
  await ensureChatTables();
  const res = await query(`SELECT * FROM chat_permissions WHERE shop_id = $1`, [shopId]);
  if (res.rowCount > 0) return res.rows[0];
  const inserted = await query(
    `INSERT INTO chat_permissions (shop_id) VALUES ($1) RETURNING *`,
    [shopId]
  );
  return inserted.rows[0];
};

const normalizeRoleCategory = (role = '') => {
  const r = String(role).toUpperCase();
  if (r === 'ADMIN' || r === 'PLATFORM_SUPER_ADMIN') return 'ADMIN';
  if (r.includes('MANAGER') || r.includes('HOD') || r.includes('LEADER')) return 'MANAGER';
  if (r.includes('HR')) return 'HR';
  if (r === 'CLIENT') return 'CLIENT';
  return 'EMPLOYEE';
};

export const getChatOverview = async (req, res) => {
  try {
    await ensureChatTables();
    const shopId = req.shopId;
    const permissions = await getOrCreatePermissions(shopId);

    const roomsRes = await query(
      `SELECT r.*,
              (SELECT body FROM chat_messages m WHERE m.room_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
              (SELECT created_at FROM chat_messages m WHERE m.room_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_at,
              (SELECT COUNT(*)::int FROM chat_messages m WHERE m.room_id = r.id AND m.is_flagged = TRUE) AS flagged_count
       FROM chat_rooms r
       WHERE r.shop_id = $1
       ORDER BY COALESCE((SELECT created_at FROM chat_messages m WHERE m.room_id = r.id ORDER BY m.created_at DESC LIMIT 1), r.created_at) DESC`,
      [shopId]
    );

    const partsRes = await query(
      `SELECT * FROM chat_participants WHERE shop_id = $1`,
      [shopId]
    );

    const partsByRoom = {};
    (partsRes.rows || []).forEach((p) => {
      if (!partsByRoom[p.room_id]) partsByRoom[p.room_id] = [];
      partsByRoom[p.room_id].push(p);
    });

    const rooms = (roomsRes.rows || []).map((r) => ({
      ...r,
      participants: partsByRoom[r.id] || [],
    }));

    // Load directory of staff & online clients for new chat creation
    const staffRes = await query(
      `SELECT id, full_name, role, designation FROM users WHERE shop_id = $1 AND is_active = TRUE ORDER BY full_name ASC`,
      [shopId]
    );
    let clients = [];
    try {
      const custRes = await query(
        `SELECT COALESCE(client_id::text, id) AS id, client_id, account_name AS full_name, email, mobile AS phone FROM shop_accounts WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL) ORDER BY account_name ASC`,
        [shopId]
      );
      clients = custRes.rows || [];
    } catch {
      clients = [];
    }

    res.json({
      success: true,
      permissions,
      rooms,
      directory: {
        staff: staffRes.rows || [],
        clients,
      },
    });
  } catch (err) {
    console.error('[getChatOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load chats', error: err.message });
  }
};

export const updateChatPermissions = async (req, res) => {
  try {
    await ensureChatTables();
    const shopId = req.shopId;
    const {
      allow_employee_to_client_dm,
      allow_employee_to_employee_dm,
      allow_client_to_manager,
      allow_client_to_admin,
    } = req.body || {};

    await getOrCreatePermissions(shopId);

    const updated = await query(
      `UPDATE chat_permissions
       SET allow_employee_to_client_dm = COALESCE($1, allow_employee_to_client_dm),
           allow_employee_to_employee_dm = COALESCE($2, allow_employee_to_employee_dm),
           allow_client_to_manager = COALESCE($3, allow_client_to_manager),
           allow_client_to_admin = COALESCE($4, allow_client_to_admin),
           updated_at = NOW()
       WHERE shop_id = $5
       RETURNING *`,
      [
        allow_employee_to_client_dm !== undefined ? Boolean(allow_employee_to_client_dm) : null,
        allow_employee_to_employee_dm !== undefined ? Boolean(allow_employee_to_employee_dm) : null,
        allow_client_to_manager !== undefined ? Boolean(allow_client_to_manager) : null,
        allow_client_to_admin !== undefined ? Boolean(allow_client_to_admin) : null,
        shopId,
      ]
    );

    res.json({ success: true, permissions: updated.rows[0] });
  } catch (err) {
    console.error('[updateChatPermissions Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update chat permissions', error: err.message });
  }
};

export const createChatRoom = async (req, res) => {
  try {
    await ensureChatTables();
    const shopId = req.shopId;
    const user = req.user || {};
    const senderCat = normalizeRoleCategory(user.role);
    const permissions = await getOrCreatePermissions(shopId);

    const { room_type = 'direct', name = '', description = '', announcement_only = false, participants = [] } = req.body || {};

    if (!Array.isArray(participants) || participants.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one participant.' });
    }

    // Enforce direct message permissions
    if (room_type === 'direct') {
      const target = participants[0];
      const targetCat = target.participant_type === 'client' ? 'CLIENT' : normalizeRoleCategory(target.role_label);

      if (senderCat === 'EMPLOYEE' && targetCat === 'CLIENT' && !permissions.allow_employee_to_client_dm) {
        return res.status(403).json({
          success: false,
          message: 'Direct messages from Employees to Clients are restricted by shop policy.',
        });
      }
      if (senderCat === 'EMPLOYEE' && targetCat === 'EMPLOYEE' && !permissions.allow_employee_to_employee_dm) {
        return res.status(403).json({
          success: false,
          message: 'Employee-to-Employee direct messages are disabled by shop policy.',
        });
      }
    }

    const roomId = crypto.randomUUID();
    const roomName =
      room_type === 'group'
        ? String(name || 'Team Group').trim()
        : participants.map((p) => p.display_name).join(', ');

    const roomRes = await query(
      `INSERT INTO chat_rooms (id, shop_id, room_type, name, description, announcement_only, created_by_id, created_by_role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        roomId,
        shopId,
        room_type,
        roomName,
        String(description || '').trim(),
        Boolean(announcement_only),
        user.userId || user.user_id || '',
        user.role || 'STAFF',
      ]
    );

    const allParticipants = [
      {
        participant_type: 'staff',
        participant_id: String(user.userId || user.user_id || 'self'),
        display_name: user.full_name || user.user_id || 'Me',
        role_label: user.role || 'STAFF',
      },
      ...participants,
    ];

    const savedParts = [];
    for (const p of allParticipants) {
      const pId = crypto.randomUUID();
      const pRes = await query(
        `INSERT INTO chat_participants (id, room_id, shop_id, participant_type, participant_id, display_name, role_label)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          pId,
          roomId,
          shopId,
          p.participant_type || 'staff',
          String(p.participant_id),
          String(p.display_name || 'User'),
          String(p.role_label || ''),
        ]
      );
      savedParts.push(pRes.rows[0]);
    }

    res.status(201).json({
      success: true,
      room: { ...roomRes.rows[0], participants: savedParts },
    });
  } catch (err) {
    console.error('[createChatRoom Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create chat', error: err.message });
  }
};

export const getRoomMessages = async (req, res) => {
  try {
    await ensureChatTables();
    const { roomId } = req.params;
    const msgsRes = await query(
      `SELECT * FROM chat_messages WHERE room_id = $1 AND shop_id = $2 ORDER BY created_at ASC`,
      [roomId, req.shopId]
    );
    res.json({ success: true, messages: msgsRes.rows || [] });
  } catch (err) {
    console.error('[getRoomMessages Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load messages', error: err.message });
  }
};

export const sendChatMessage = async (req, res) => {
  try {
    await ensureChatTables();
    const shopId = req.shopId;
    const user = req.user || {};
    const { room_id, body, ref_tag = '' } = req.body || {};

    if (!room_id || !body || !String(body).trim()) {
      return res.status(400).json({ success: false, message: 'Room ID and message body are required.' });
    }

    const roomRes = await query(`SELECT * FROM chat_rooms WHERE id = $1 AND shop_id = $2`, [room_id, shopId]);
    if (roomRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Chat room not found.' });
    }

    const room = roomRes.rows[0];
    const senderCat = normalizeRoleCategory(user.role);
    if (room.announcement_only && senderCat !== 'ADMIN' && senderCat !== 'MANAGER') {
      return res.status(403).json({
        success: false,
        message: 'Only Admins and Managers can post in this announcement group.',
      });
    }

    const msgId = crypto.randomUUID();
    const insertRes = await query(
      `INSERT INTO chat_messages (id, room_id, shop_id, sender_type, sender_id, sender_name, sender_role, body, ref_tag)
       VALUES ($1, $2, $3, 'staff', $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        msgId,
        room_id,
        shopId,
        String(user.userId || user.user_id || 'staff'),
        user.full_name || user.user_id || 'Staff',
        user.role || 'STAFF',
        String(body).trim(),
        String(ref_tag || '').trim(),
      ]
    );

    res.status(201).json({ success: true, message: insertRes.rows[0] });
  } catch (err) {
    console.error('[sendChatMessage Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to send message', error: err.message });
  }
};

export const flagChatMessage = async (req, res) => {
  try {
    await ensureChatTables();
    const { id } = req.params;
    const { reason = 'Flagged for Admin review' } = req.body || {};
    const updated = await query(
      `UPDATE chat_messages
       SET is_flagged = TRUE, flagged_reason = $1
       WHERE id = $2 AND shop_id = $3
       RETURNING *`,
      [String(reason).trim(), id, req.shopId]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }
    res.json({ success: true, message: updated.rows[0] });
  } catch (err) {
    console.error('[flagChatMessage Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to flag message', error: err.message });
  }
};
