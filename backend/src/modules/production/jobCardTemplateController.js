import crypto from 'node:crypto';
import { getClient, query } from '../../database/db.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import {
  MAX_JOB_CARD_TEMPLATES_PER_SHOP,
  normalizeJobCardLayout,
  validateJobCardTemplatePayload,
} from '../../utils/jobCardTemplateUtils.js';

let jobCardTemplatesEnsured = false;
let jobCardTemplatesPromise = null;

export const ensureJobCardTemplateTables = async () => {
  if (jobCardTemplatesEnsured) return;
  if (jobCardTemplatesPromise) return jobCardTemplatesPromise;

  jobCardTemplatesPromise = (async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS job_card_templates (
        id VARCHAR(36) PRIMARY KEY,
        shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        name VARCHAR(120) NOT NULL,
        page_size VARCHAR(30) NOT NULL DEFAULT 'A4',
        orientation VARCHAR(20) NOT NULL DEFAULT 'PORTRAIT',
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        layout_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by VARCHAR(150),
        updated_by VARCHAR(150),
        created_by_id VARCHAR(80),
        created_by_name VARCHAR(180),
        updated_by_id VARCHAR(80),
        updated_by_name VARCHAR(180),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await query(`ALTER TABLE job_card_templates ADD COLUMN IF NOT EXISTS created_by VARCHAR(150)`);
    await query(`ALTER TABLE job_card_templates ADD COLUMN IF NOT EXISTS updated_by VARCHAR(150)`);
    await query(
      `CREATE INDEX IF NOT EXISTS idx_job_card_templates_shop ON job_card_templates (shop_id, is_default DESC, updated_at DESC)`
    );
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_job_card_templates_shop_default ON job_card_templates (shop_id) WHERE is_default = TRUE`
    );
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_job_card_templates_shop_name ON job_card_templates (shop_id, LOWER(TRIM(name)))`
    );
    await ensureAuditColumnsForTables(['job_card_templates']);
    jobCardTemplatesEnsured = true;
  })();

  try {
    await jobCardTemplatesPromise;
  } catch (err) {
    jobCardTemplatesPromise = null;
    throw err;
  }
};

const hydrateTemplateRow = (row) => {
  if (!row) return null;
  return {
    ...row,
    is_default: Boolean(row.is_default),
    layout_json: normalizeJobCardLayout(row.layout_json, row.page_size),
  };
};

export const listJobCardTemplates = async (req, res) => {
  try {
    await ensureJobCardTemplateTables();
    const shopId = req.shopId;
    const rowsRes = await query(
      `SELECT * FROM job_card_templates
       WHERE shop_id = $1
       ORDER BY is_default DESC, updated_at DESC, created_at ASC`,
      [shopId]
    );
    const templates = (rowsRes.rows || []).map(hydrateTemplateRow);
    res.json({
      success: true,
      limit: MAX_JOB_CARD_TEMPLATES_PER_SHOP,
      count: templates.length,
      templates,
    });
  } catch (err) {
    console.error('[listJobCardTemplates Error]:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to load Job Card formats.',
      error: err.message,
    });
  }
};

export const createJobCardTemplate = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTemplateTables();
    const shopId = req.shopId;
    const validation = validateJobCardTemplatePayload(req.body || {});
    if (!validation.valid) {
      return res.status(400).json({ success: false, message: validation.message });
    }
    const { name, page_size, orientation, is_default, layout_json } = validation.data;

    await client.query('BEGIN');
    // Serialize template creation per shop so concurrent requests cannot exceed the 5-template limit
    await client.query(`SELECT id FROM shops WHERE id = $1 FOR UPDATE`, [shopId]);

    const countRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM job_card_templates WHERE shop_id = $1`,
      [shopId]
    );
    const existingCount = Number(countRes.rows[0]?.cnt || 0);
    if (existingCount >= MAX_JOB_CARD_TEMPLATES_PER_SHOP) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        code: 'TEMPLATE_LIMIT_REACHED',
        limit: MAX_JOB_CARD_TEMPLATES_PER_SHOP,
        count: existingCount,
        message: `Maximum limit of ${MAX_JOB_CARD_TEMPLATES_PER_SHOP} Job Card formats per shop reached. Edit or delete an existing format first.`,
      });
    }

    const dupRes = await client.query(
      `SELECT id FROM job_card_templates WHERE shop_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) LIMIT 1`,
      [shopId, name]
    );
    if (dupRes.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `A Job Card format named "${name}" already exists for this shop.`,
      });
    }

    const actor = getAuditActor(req);
    const actorLabel = actor.name || actor.id || 'Staff';
    const makeDefault = Boolean(is_default) || existingCount === 0;

    if (makeDefault) {
      await client.query(
        `UPDATE job_card_templates
         SET is_default = FALSE, updated_at = NOW()
         WHERE shop_id = $1 AND is_default = TRUE`,
        [shopId]
      );
    }

    const newId = crypto.randomUUID();
    const insRes = await client.query(
      `INSERT INTO job_card_templates (
         id, shop_id, name, page_size, orientation, is_default, layout_json,
         created_by, updated_by, created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::varchar,$8::varchar,$9::varchar,$10::varchar,$9::varchar,$10::varchar)
       RETURNING *`,
      [
        newId,
        shopId,
        name,
        page_size,
        orientation,
        makeDefault,
        JSON.stringify(layout_json),
        actorLabel,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      message: `Created Job Card format "${name}".`,
      template: hydrateTemplateRow(insRes.rows[0]),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[createJobCardTemplate Error]:', err);
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A Job Card format with that name or default conflict already exists.',
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to create Job Card format.',
      error: err.message,
    });
  } finally {
    client.release();
  }
};

export const updateJobCardTemplate = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTemplateTables();
    const shopId = req.shopId;
    const { id } = req.params;
    const validation = validateJobCardTemplatePayload(req.body || {});
    if (!validation.valid) {
      return res.status(400).json({ success: false, message: validation.message });
    }
    const { name, page_size, orientation, is_default, layout_json } = validation.data;

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM job_card_templates WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Job Card format not found for this shop.',
      });
    }
    const existing = existingRes.rows[0];

    const dupRes = await client.query(
      `SELECT id FROM job_card_templates WHERE shop_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) AND id <> $3 LIMIT 1`,
      [shopId, name, id]
    );
    if (dupRes.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Another Job Card format named "${name}" already exists in this shop.`,
      });
    }

    const actor = getAuditActor(req);
    const actorLabel = actor.name || actor.id || 'Staff';
    const nextDefault = Boolean(is_default);

    if (nextDefault) {
      await client.query(
        `UPDATE job_card_templates
         SET is_default = FALSE, updated_at = NOW()
         WHERE shop_id = $1 AND id <> $2 AND is_default = TRUE`,
        [shopId, id]
      );
    }

    const updRes = await client.query(
      `UPDATE job_card_templates
       SET name = $1,
           page_size = $2,
           orientation = $3,
           is_default = $4,
           layout_json = $5::jsonb,
           updated_by = $6,
           updated_by_id = $7,
           updated_by_name = $8,
           updated_at = NOW()
       WHERE id = $9 AND shop_id = $10
       RETURNING *`,
      [
        name,
        page_size,
        orientation,
        nextDefault || (existing.is_default && req.body?.is_default === undefined),
        JSON.stringify(layout_json),
        actorLabel,
        actor.id,
        actor.name,
        id,
        shopId,
      ]
    );

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Updated Job Card format "${name}".`,
      template: hydrateTemplateRow(updRes.rows[0]),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[updateJobCardTemplate Error]:', err);
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A Job Card format with that name already exists.',
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to update Job Card format.',
      error: err.message,
    });
  } finally {
    client.release();
  }
};

export const setDefaultJobCardTemplate = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTemplateTables();
    const shopId = req.shopId;
    const { id } = req.params;

    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM job_card_templates WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Job Card format not found for this shop.',
      });
    }

    const actor = getAuditActor(req);
    const actorLabel = actor.name || actor.id || 'Staff';

    await client.query(
      `UPDATE job_card_templates
       SET is_default = FALSE, updated_at = NOW()
       WHERE shop_id = $1 AND id <> $2 AND is_default = TRUE`,
      [shopId, id]
    );

    const updRes = await client.query(
      `UPDATE job_card_templates
       SET is_default = TRUE,
           updated_by = $1,
           updated_by_id = $2,
           updated_by_name = $3,
           updated_at = NOW()
       WHERE id = $4 AND shop_id = $5
       RETURNING *`,
      [actorLabel, actor.id, actor.name, id, shopId]
    );

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `"${updRes.rows[0].name}" is now the default Job Card print format.`,
      template: hydrateTemplateRow(updRes.rows[0]),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[setDefaultJobCardTemplate Error]:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to set default Job Card format.',
      error: err.message,
    });
  } finally {
    client.release();
  }
};

export const deleteJobCardTemplate = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTemplateTables();
    const shopId = req.shopId;
    const { id } = req.params;

    await client.query('BEGIN');
    const delRes = await client.query(
      `DELETE FROM job_card_templates WHERE id = $1 AND shop_id = $2 RETURNING *`,
      [id, shopId]
    );
    if (delRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Job Card format not found for this shop.',
      });
    }
    const deleted = delRes.rows[0];

    if (deleted.is_default) {
      const nextRes = await client.query(
        `SELECT id FROM job_card_templates WHERE shop_id = $1 ORDER BY updated_at DESC, created_at ASC LIMIT 1`,
        [shopId]
      );
      if (nextRes.rowCount > 0) {
        const actor = getAuditActor(req);
        await client.query(
          `UPDATE job_card_templates
           SET is_default = TRUE, updated_by = $1, updated_by_id = $2, updated_by_name = $3, updated_at = NOW()
           WHERE id = $4 AND shop_id = $5`,
          [actor.name || actor.id || 'Staff', actor.id, actor.name, nextRes.rows[0].id, shopId]
        );
      }
    }

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Deleted Job Card format "${deleted.name}".`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[deleteJobCardTemplate Error]:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to delete Job Card format.',
      error: err.message,
    });
  } finally {
    client.release();
  }
};
