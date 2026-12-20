import crypto from 'crypto';
import { query } from '../../database/db.js';

let productionTablesEnsured = false;

const DEFAULT_PROCESSES = [
  { code: 'BG', name: 'Bagging / Issue', sequence_order: 1, allowed_loss_pct: 0.5, requires_qc: false, default_labour_rate: 0 },
  { code: 'CAD', name: 'CAD Design', sequence_order: 2, allowed_loss_pct: 0, requires_qc: true, default_labour_rate: 250 },
  { code: 'CPX', name: 'CAM / Wax', sequence_order: 3, allowed_loss_pct: 0.5, requires_qc: false, default_labour_rate: 150 },
  { code: 'CA', name: 'Casting', sequence_order: 4, allowed_loss_pct: 2.0, requires_qc: false, default_labour_rate: 300 },
  { code: 'FL', name: 'Filing & Pre-Polish', sequence_order: 5, allowed_loss_pct: 2.5, requires_qc: false, default_labour_rate: 350 },
  { code: 'GH', name: 'Ghat / Assembly', sequence_order: 6, allowed_loss_pct: 1.5, requires_qc: false, default_labour_rate: 400 },
  { code: 'ST', name: 'Stone Setting', sequence_order: 7, allowed_loss_pct: 0.5, requires_qc: true, default_labour_rate: 500 },
  { code: 'FP', name: 'Final Polish', sequence_order: 8, allowed_loss_pct: 1.0, requires_qc: false, default_labour_rate: 200 },
  { code: 'RH', name: 'Rhodium / Plating', sequence_order: 9, allowed_loss_pct: 0, requires_qc: false, default_labour_rate: 150 },
  { code: 'QC', name: 'Final QC Gate', sequence_order: 10, allowed_loss_pct: 0, requires_qc: true, default_labour_rate: 0 },
];

export const ensureProductionTables = async () => {
  if (productionTablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS production_processes (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      code VARCHAR(20) NOT NULL,
      name VARCHAR(120) NOT NULL,
      sequence_order INTEGER DEFAULT 1,
      allowed_loss_pct NUMERIC(5,2) DEFAULT 1.0,
      requires_qc BOOLEAN DEFAULT FALSE,
      default_labour_rate NUMERIC(12,2) DEFAULT 0,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, code)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_sku_boms (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      inventory_item_id VARCHAR(36),
      sku VARCHAR(80) NOT NULL,
      item_name VARCHAR(180),
      design_no VARCHAR(80),
      collection VARCHAR(120),
      metal VARCHAR(60) DEFAULT 'Gold',
      fineness VARCHAR(40) DEFAULT '22K (916)',
      color VARCHAR(40) DEFAULT 'Yellow',
      size VARCHAR(40),
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      comp_wt NUMERIC(12,3) DEFAULT 0,
      fine_wt NUMERIC(12,3) DEFAULT 0,
      wastage_pct NUMERIC(5,2) DEFAULT 0,
      labour_rate NUMERIC(12,2) DEFAULT 0,
      category VARCHAR(80),
      default_process_ids JSONB DEFAULT '[]'::jsonb,
      stone_bom JSONB DEFAULT '[]'::jsonb,
      component_bom JSONB DEFAULT '[]'::jsonb,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, sku)
    )
  `);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS fine_wt NUMERIC(12,3) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS wastage_pct NUMERIC(5,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS labour_rate NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS category VARCHAR(80)`);
  await query(`ALTER TABLE production_sku_boms ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb`);
  await query(`
    CREATE TABLE IF NOT EXISTS production_orders (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      order_no VARCHAR(40) NOT NULL,
      order_date DATE DEFAULT CURRENT_DATE,
      order_type VARCHAR(40) DEFAULT 'Client Order',
      client_name VARCHAR(150),
      ref_no VARCHAR(80),
      del_date DATE,
      prod_date DATE,
      remarks TEXT,
      status VARCHAR(40) DEFAULT 'PENDING',
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_order_items (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      order_id VARCHAR(36) NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
      sku VARCHAR(80) NOT NULL,
      item_name VARCHAR(180),
      metal VARCHAR(60),
      fineness VARCHAR(40),
      color VARCHAR(40),
      size VARCHAR(40),
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      pcs INTEGER DEFAULT 1,
      assigned_pcs INTEGER DEFAULT 0,
      order_remarks TEXT,
      stone_bom JSONB DEFAULT '[]'::jsonb,
      component_bom JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS production_jobs (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      job_no VARCHAR(40) NOT NULL,
      order_id VARCHAR(36) REFERENCES production_orders(id) ON DELETE SET NULL,
      order_item_id VARCHAR(36) REFERENCES production_order_items(id) ON DELETE SET NULL,
      order_no VARCHAR(40),
      order_date DATE,
      client_name VARCHAR(150),
      ref_no VARCHAR(80),
      sku VARCHAR(80),
      item_name VARCHAR(180),
      metal VARCHAR(60),
      color VARCHAR(40),
      size VARCHAR(40),
      ord_pcs INTEGER DEFAULT 1,
      job_pcs INTEGER DEFAULT 1,
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      is_repair BOOLEAN DEFAULT FALSE,
      process_sequence JSONB DEFAULT '[]'::jsonb,
      current_process_idx INTEGER DEFAULT 0,
      prod_date DATE DEFAULT CURRENT_DATE,
      del_date DATE,
      jlot_no VARCHAR(60),
      remarks TEXT,
      status VARCHAR(40) DEFAULT 'IN_PROGRESS',
      qc_status VARCHAR(30) DEFAULT 'PENDING',
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  productionTablesEnsured = true;
};

const ensureShopDefaultProcesses = async (shopId) => {
  await ensureProductionTables();
  const existing = await query(`SELECT id FROM production_processes WHERE shop_id = $1 LIMIT 1`, [shopId]);
  if (existing.rowCount === 0) {
    for (const p of DEFAULT_PROCESSES) {
      await query(
        `INSERT INTO production_processes (id, shop_id, code, name, sequence_order, allowed_loss_pct, requires_qc, default_labour_rate)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (shop_id, code) DO NOTHING`,
        [crypto.randomUUID(), shopId, p.code, p.name, p.sequence_order, p.allowed_loss_pct, p.requires_qc, p.default_labour_rate]
      );
    }
  }
};

export const getProductionOverview = async (req, res) => {
  try {
    await ensureShopDefaultProcesses(req.shopId);
    const shopId = req.shopId;

    const [procRes, bomRes, ordRes, ordItemsRes, jobsRes] = await Promise.all([
      query(`SELECT * FROM production_processes WHERE shop_id = $1 ORDER BY sequence_order ASC, code ASC`, [shopId]),
      query(`SELECT * FROM production_sku_boms WHERE shop_id = $1 ORDER BY updated_at DESC`, [shopId]),
      query(`SELECT * FROM production_orders WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM production_order_items WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(`SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
    ]);

    res.json({
      success: true,
      processes: procRes.rows || [],
      boms: bomRes.rows || [],
      orders: ordRes.rows || [],
      order_items: ordItemsRes.rows || [],
      jobs: jobsRes.rows || [],
    });
  } catch (err) {
    console.error('[getProductionOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load production overview', error: err.message });
  }
};

export const upsertProcess = async (req, res) => {
  try {
    await ensureProductionTables();
    const { id, code, name, sequence_order = 1, allowed_loss_pct = 1.0, requires_qc = false, default_labour_rate = 0, is_active = true } = req.body || {};
    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Process code and name are required.' });
    }
    const cleanCode = String(code).trim().toUpperCase();
    const rowId = id || crypto.randomUUID();
    const saved = await query(
      `INSERT INTO production_processes (id, shop_id, code, name, sequence_order, allowed_loss_pct, requires_qc, default_labour_rate, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (shop_id, code)
       DO UPDATE SET name = EXCLUDED.name, sequence_order = EXCLUDED.sequence_order, allowed_loss_pct = EXCLUDED.allowed_loss_pct,
                     requires_qc = EXCLUDED.requires_qc, default_labour_rate = EXCLUDED.default_labour_rate, is_active = EXCLUDED.is_active
       RETURNING *`,
      [rowId, req.shopId, cleanCode, String(name).trim(), Number(sequence_order), Number(allowed_loss_pct), Boolean(requires_qc), Number(default_labour_rate), Boolean(is_active)]
    );
    res.json({ success: true, process: saved.rows[0] });
  } catch (err) {
    console.error('[upsertProcess Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save process', error: err.message });
  }
};

export const upsertSkuBom = async (req, res) => {
  try {
    await ensureProductionTables();
    const {
      sku, item_name = '', design_no = '', collection = '', category = '', metal = 'Gold', fineness = '22K (916)',
      color = 'Yellow', size = '', gross_wt = 0, net_wt = 0, comp_wt = 0, fine_wt = 0, wastage_pct = 0, labour_rate = 0,
      default_process_ids = [], stone_bom = [], component_bom = [], images = [],
    } = req.body || {};
    if (!sku) return res.status(400).json({ success: false, message: 'SKU is required.' });

    const saved = await query(
      `INSERT INTO production_sku_boms (
         id, shop_id, sku, item_name, design_no, collection, category, metal, fineness, color, size,
         gross_wt, net_wt, comp_wt, fine_wt, wastage_pct, labour_rate, default_process_ids, stone_bom, component_bom, images, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb, $19::jsonb, $20::jsonb, $21::jsonb, NOW())
       ON CONFLICT (shop_id, sku)
       DO UPDATE SET item_name = EXCLUDED.item_name, design_no = EXCLUDED.design_no, collection = EXCLUDED.collection,
                     category = EXCLUDED.category, metal = EXCLUDED.metal, fineness = EXCLUDED.fineness, color = EXCLUDED.color, size = EXCLUDED.size,
                     gross_wt = EXCLUDED.gross_wt, net_wt = EXCLUDED.net_wt, comp_wt = EXCLUDED.comp_wt,
                     fine_wt = EXCLUDED.fine_wt, wastage_pct = EXCLUDED.wastage_pct, labour_rate = EXCLUDED.labour_rate,
                     default_process_ids = EXCLUDED.default_process_ids, stone_bom = EXCLUDED.stone_bom,
                     component_bom = EXCLUDED.component_bom, images = EXCLUDED.images, updated_at = NOW()
       RETURNING *`,
      [
        crypto.randomUUID(), req.shopId, String(sku).trim(), item_name, design_no, collection, category,
        metal, fineness, color, size, Number(gross_wt || 0), Number(net_wt || 0), Number(comp_wt || 0),
        Number(fine_wt || 0), Number(wastage_pct || 0), Number(labour_rate || 0),
        JSON.stringify(default_process_ids), JSON.stringify(stone_bom), JSON.stringify(component_bom), JSON.stringify(images),
      ]
    );
    res.json({ success: true, bom: saved.rows[0] });
  } catch (err) {
    console.error('[upsertSkuBom Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save SKU BOM', error: err.message });
  }
};

export const createProductionOrder = async (req, res) => {
  try {
    await ensureProductionTables();
    const {
      order_no, order_type = 'Client Order', client_name = '', ref_no = '',
      del_date = null, prod_date = null, remarks = '', items = [],
    } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one SKU item to the order.' });
    }
    const orderId = crypto.randomUUID();
    const ordNo = order_no || `ORD-${Date.now().toString().slice(-5)}`;

    const ordRes = await query(
      `INSERT INTO production_orders (id, shop_id, order_no, order_type, client_name, ref_no, del_date, prod_date, remarks)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [orderId, req.shopId, ordNo, order_type, client_name, ref_no, del_date || null, prod_date || null, remarks]
    );

    const createdItems = [];
    for (const it of items) {
      const itemRes = await query(
        `INSERT INTO production_order_items (
           id, shop_id, order_id, sku, item_name, metal, fineness, color, size,
           gross_wt, net_wt, pcs, order_remarks, stone_bom, component_bom
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb)
         RETURNING *`,
        [
          crypto.randomUUID(), req.shopId, orderId, it.sku, it.item_name || '', it.metal || 'Gold',
          it.fineness || '22K', it.color || 'Yellow', it.size || '',
          Number(it.gross_wt || 0), Number(it.net_wt || 0), Number(it.pcs || 1),
          it.order_remarks || '', JSON.stringify(it.stone_bom || []), JSON.stringify(it.component_bom || []),
        ]
      );
      createdItems.push(itemRes.rows[0]);
    }

    res.status(201).json({ success: true, order: ordRes.rows[0], items: createdItems });
  } catch (err) {
    console.error('[createProductionOrder Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create order', error: err.message });
  }
};

export const createProductionJob = async (req, res) => {
  try {
    await ensureProductionTables();
    const {
      order_item_id, job_no, is_repair = false, job_pcs = 1, jlot_no = '',
      prod_date = null, del_date = null, remarks = '', process_sequence = [],
    } = req.body || {};

    if (!order_item_id) return res.status(400).json({ success: false, message: 'Order item is required.' });
    const oiRes = await query(
      `SELECT oi.*, o.order_no, o.order_date, o.client_name, o.ref_no
       FROM production_order_items oi
       JOIN production_orders o ON o.id = oi.order_id
       WHERE oi.id = $1 AND oi.shop_id = $2`,
      [order_item_id, req.shopId]
    );
    if (oiRes.rowCount === 0) return res.status(404).json({ success: false, message: 'Order item not found.' });
    const oi = oiRes.rows[0];

    const jobNo = job_no || `JOB-${Date.now().toString().slice(-5)}`;
    const jobRes = await query(
      `INSERT INTO production_jobs (
         id, shop_id, job_no, order_id, order_item_id, order_no, order_date, client_name, ref_no,
         sku, item_name, metal, color, size, ord_pcs, job_pcs, gross_wt, net_wt,
         is_repair, process_sequence, prod_date, del_date, jlot_no, remarks
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21,$22,$23,$24)
       RETURNING *`,
      [
        crypto.randomUUID(), req.shopId, jobNo, oi.order_id, oi.id, oi.order_no, oi.order_date,
        oi.client_name, oi.ref_no, oi.sku, oi.item_name, oi.metal, oi.color, oi.size,
        oi.pcs, Number(job_pcs || 1), oi.gross_wt, oi.net_wt, Boolean(is_repair),
        JSON.stringify(process_sequence), prod_date || null, del_date || null, jlot_no, remarks,
      ]
    );

    await query(
      `UPDATE production_order_items SET assigned_pcs = assigned_pcs + $1 WHERE id = $2 AND shop_id = $3`,
      [Number(job_pcs || 1), oi.id, req.shopId]
    );

    res.status(201).json({ success: true, job: jobRes.rows[0] });
  } catch (err) {
    console.error('[createProductionJob Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to assign job', error: err.message });
  }
};

export const advanceProductionJob = async (req, res) => {
  try {
    await ensureProductionTables();
    const { id } = req.params;
    const jobRes = await query(`SELECT * FROM production_jobs WHERE id = $1 AND shop_id = $2`, [id, req.shopId]);
    if (jobRes.rowCount === 0) return res.status(404).json({ success: false, message: 'Job not found.' });
    const job = jobRes.rows[0];
    const seq = Array.isArray(job.process_sequence) ? job.process_sequence : [];
    const nextIdx = job.current_process_idx + 1;
    const nextStatus = nextIdx >= seq.length ? 'COMPLETED' : 'IN_PROGRESS';

    const updated = await query(
      `UPDATE production_jobs SET current_process_idx = $1, status = $2 WHERE id = $3 AND shop_id = $4 RETURNING *`,
      [Math.min(nextIdx, Math.max(0, seq.length - 1)), nextStatus, id, req.shopId]
    );
    res.json({ success: true, job: updated.rows[0] });
  } catch (err) {
    console.error('[advanceProductionJob Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to advance job', error: err.message });
  }
};

export const getProductionRegister = async (req, res) => {
  try {
    await ensureProductionTables();
    const shopId = req.shopId;

    const jobsRes = await query(
      `SELECT * FROM production_jobs WHERE shop_id = $1 ORDER BY created_at DESC`,
      [shopId]
    );
    let vouchers = [];
    let materials = [];
    try {
      const vRes = await query(`SELECT * FROM job_card_vouchers WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]);
      const mRes = await query(`SELECT * FROM job_card_materials WHERE shop_id = $1`, [shopId]);
      vouchers = vRes.rows || [];
      materials = mRes.rows || [];
    } catch {
      // tables may not be initialized yet if no job card opened
    }

    const rows = [];
    (jobsRes.rows || []).forEach((job) => {
      const seq = Array.isArray(job.process_sequence) && job.process_sequence.length > 0 ? job.process_sequence : ['STAGE'];
      seq.forEach((procCode, idx) => {
        const issV = vouchers.find((v) => v.flow_run_id === job.id && v.voucher_type === 'ISSUE' && v.stage_name === procCode);
        const retV = vouchers.find((v) => v.flow_run_id === job.id && v.voucher_type === 'RETURN' && v.stage_name === procCode);
        const issMats = materials.filter((m) => m.voucher_id === issV?.id);
        const retMats = materials.filter((m) => m.voucher_id === retV?.id);

        const issGross = issMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
        const retGross = retMats.reduce((s, m) => s + Number(m.gross_wt || 0), 0);
        const scrap = retMats.reduce((s, m) => s + Number(m.scrap_wt || 0), 0);
        const dust = retMats.reduce((s, m) => s + Number(m.dust_wt || 0), 0);
        const lossWt = Math.max(0, issGross - (retGross + scrap + dust));
        const lossPct = issGross > 0 ? Number(((lossWt / issGross) * 100).toFixed(2)) : 0;

        let stageStatus = 'PENDING';
        if (job.status === 'COMPLETED' || idx < job.current_process_idx) stageStatus = 'COMPLETED';
        else if (idx === job.current_process_idx) stageStatus = 'WIP';

        rows.push({
          row_id: `${job.id}-${procCode}-${idx}`,
          job_id: job.id,
          job_no: job.job_no,
          order_no: job.order_no || '',
          client_name: job.client_name || 'Stock',
          sku: job.sku || '',
          item_name: job.item_name || '',
          metal: job.metal || '',
          process_code: procCode,
          stage_status: stageStatus,
          worker_name: retV?.worker_name || issV?.worker_name || '—',
          issue_voucher: issV?.voucher_no || '—',
          return_voucher: retV?.voucher_no || '—',
          iss_gross_wt: Number(issGross.toFixed(3)),
          ret_gross_wt: Number(retGross.toFixed(3)),
          scrap_wt: Number(scrap.toFixed(3)),
          dust_wt: Number(dust.toFixed(3)),
          loss_wt: Number(lossWt.toFixed(3)),
          loss_pct: lossPct,
          qc_status: job.qc_status || 'PENDING',
          created_at: job.created_at,
        });
      });
    });

    res.json({ success: true, rows });
  } catch (err) {
    console.error('[getProductionRegister Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load production register', error: err.message });
  }
};
