import crypto from 'crypto';
import { query } from '../../database/db.js';

let helpTicketsEnsured = false;

export const ensureHelpTicketsTable = async () => {
  if (helpTicketsEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS help_tickets (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36),
      user_id VARCHAR(100),
      submitted_by_name VARCHAR(255),
      submitted_by_role VARCHAR(100),
      category VARCHAR(60),
      module_name VARCHAR(80),
      priority VARCHAR(30) DEFAULT 'Normal',
      subject VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      page_url TEXT,
      status VARCHAR(40) DEFAULT 'Open',
      admin_reply TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  helpTicketsEnsured = true;
};

export const createHelpTicket = async (req, res) => {
  try {
    await ensureHelpTicketsTable();
    const {
      category = 'General Help',
      module_name = '',
      priority = 'Normal',
      subject,
      description,
      page_url = '',
    } = req.body || {};

    if (!subject || !String(subject).trim() || !description || !String(description).trim()) {
      return res.status(400).json({ success: false, message: 'Subject and description are required.' });
    }

    const id = crypto.randomUUID();
    const user = req.user || {};
    const insertRes = await query(
      `INSERT INTO help_tickets (
        id, shop_id, user_id, submitted_by_name, submitted_by_role,
        category, module_name, priority, subject, description, page_url, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Open')
      RETURNING *`,
      [
        id,
        req.shopId || user.shopId || null,
        user.userId || user.user_id || null,
        user.full_name || user.user_id || 'User',
        user.role || 'STAFF',
        String(category).trim(),
        String(module_name || '').trim(),
        String(priority).trim(),
        String(subject).trim(),
        String(description).trim(),
        String(page_url || '').trim(),
      ]
    );

    res.status(201).json({ success: true, ticket: insertRes.rows[0] });
  } catch (err) {
    console.error('[createHelpTicket Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to submit help ticket', error: err.message });
  }
};

export const getMyHelpTickets = async (req, res) => {
  try {
    await ensureHelpTicketsTable();
    const shopId = req.shopId || req.user?.shopId;
    const userId = req.user?.userId || req.user?.user_id;

    const rowsRes = await query(
      `SELECT * FROM help_tickets
       WHERE shop_id = $1 AND ($2::text IS NULL OR user_id = $2)
       ORDER BY created_at DESC`,
      [shopId, userId || null]
    );
    res.json({ success: true, tickets: rowsRes.rows || [] });
  } catch (err) {
    console.error('[getMyHelpTickets Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load tickets', error: err.message });
  }
};

export const getAllHelpTicketsAdmin = async (_req, res) => {
  try {
    await ensureHelpTicketsTable();
    const rowsRes = await query(`
      SELECT t.*, s.name AS shop_name
      FROM help_tickets t
      LEFT JOIN shops s ON s.id = t.shop_id
      ORDER BY t.created_at DESC
    `);
    res.json({ success: true, tickets: rowsRes.rows || [] });
  } catch (err) {
    console.error('[getAllHelpTicketsAdmin Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load all tickets', error: err.message });
  }
};

export const updateHelpTicketAdmin = async (req, res) => {
  try {
    await ensureHelpTicketsTable();
    const { id } = req.params;
    const { status, admin_reply } = req.body || {};

    const updated = await query(
      `UPDATE help_tickets
       SET status = COALESCE($1, status),
           admin_reply = COALESCE($2, admin_reply),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status || null, admin_reply !== undefined ? String(admin_reply) : null, id]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }
    res.json({ success: true, ticket: updated.rows[0] });
  } catch (err) {
    console.error('[updateHelpTicketAdmin Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update ticket', error: err.message });
  }
};
