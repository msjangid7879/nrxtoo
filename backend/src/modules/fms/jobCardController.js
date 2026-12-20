import crypto from 'crypto';
import { query, getClient } from '../../database/db.js';

let jobCardTablesEnsured = false;

export const ensureJobCardTables = async () => {
  if (jobCardTablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS job_cards (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      flow_run_id VARCHAR(36) NOT NULL,
      job_card_no VARCHAR(40) NOT NULL,
      order_no VARCHAR(60),
      sku VARCHAR(80),
      design_no VARCHAR(80),
      priority VARCHAR(30) DEFAULT 'Normal',
      due_date DATE,
      target_pcs INTEGER DEFAULT 1,
      metal_type VARCHAR(60) DEFAULT 'Gold',
      purity_touch VARCHAR(60) DEFAULT '22K (916)',
      allowed_loss_pct NUMERIC(5,2) DEFAULT 2.50,
      qc_status VARCHAR(30) DEFAULT 'PENDING',
      qc_by VARCHAR(120),
      qc_remarks TEXT,
      qc_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, flow_run_id)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS job_card_vouchers (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      voucher_no VARCHAR(40) NOT NULL,
      voucher_type VARCHAR(20) NOT NULL,
      flow_run_id VARCHAR(36) NOT NULL,
      stage_id VARCHAR(80),
      stage_name VARCHAR(120),
      worker_name VARCHAR(150),
      location VARCHAR(120),
      labour_rate NUMERIC(12,2) DEFAULT 0,
      labour_amt NUMERIC(12,2) DEFAULT 0,
      created_by VARCHAR(120),
      remarks TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS job_card_materials (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      voucher_id VARCHAR(36) NOT NULL REFERENCES job_card_vouchers(id) ON DELETE CASCADE,
      flow_run_id VARCHAR(36) NOT NULL,
      stage_id VARCHAR(80),
      inventory_item_id VARCHAR(36),
      item_name VARCHAR(180),
      material_type VARCHAR(30) NOT NULL DEFAULT 'METAL',
      action VARCHAR(20) NOT NULL DEFAULT 'ISSUE',
      pcs INTEGER DEFAULT 0,
      gross_wt NUMERIC(12,3) DEFAULT 0,
      net_wt NUMERIC(12,3) DEFAULT 0,
      fine_wt NUMERIC(12,3) DEFAULT 0,
      stone_wt_ct NUMERIC(12,3) DEFAULT 0,
      scrap_wt NUMERIC(12,3) DEFAULT 0,
      dust_wt NUMERIC(12,3) DEFAULT 0,
      rej_pcs INTEGER DEFAULT 0,
      rej_wt NUMERIC(12,3) DEFAULT 0,
      rate NUMERIC(12,2) DEFAULT 0,
      amount NUMERIC(12,2) DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  jobCardTablesEnsured = true;
};

export const getJobCardByRun = async (req, res) => {
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;

    let jcRes = await query(
      `SELECT * FROM job_cards WHERE shop_id = $1 AND flow_run_id = $2`,
      [shopId, runId]
    );
    if (jcRes.rowCount === 0) {
      const jcNo = `JC-${Date.now().toString().slice(-5)}`;
      jcRes = await query(
        `INSERT INTO job_cards (id, shop_id, flow_run_id, job_card_no)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [crypto.randomUUID(), shopId, runId, jcNo]
      );
    }

    const vouchersRes = await query(
      `SELECT * FROM job_card_vouchers WHERE shop_id = $1 AND flow_run_id = $2 ORDER BY created_at DESC`,
      [shopId, runId]
    );
    const materialsRes = await query(
      `SELECT * FROM job_card_materials WHERE shop_id = $1 AND flow_run_id = $2 ORDER BY created_at ASC`,
      [shopId, runId]
    );

    const materials = materialsRes.rows || [];
    const vouchers = vouchersRes.rows || [];

    const issuedWt = materials
      .filter((m) => m.action === 'ISSUE')
      .reduce((s, m) => s + Number(m.gross_wt || 0), 0);
    const returnedWt = materials
      .filter((m) => m.action === 'RETURN')
      .reduce((s, m) => s + Number(m.gross_wt || 0), 0);
    const scrapDustWt = materials
      .reduce((s, m) => s + Number(m.scrap_wt || 0) + Number(m.dust_wt || 0), 0);
    const netLossWt = Math.max(0, issuedWt - (returnedWt + scrapDustWt));
    const netLossPct = issuedWt > 0 ? Number(((netLossWt / issuedWt) * 100).toFixed(2)) : 0;
    const labourAmt = vouchers.reduce((s, v) => s + Number(v.labour_amt || 0), 0);

    res.json({
      success: true,
      job_card: jcRes.rows[0],
      vouchers,
      materials,
      summary: {
        issued_wt: Number(issuedWt.toFixed(3)),
        returned_wt: Number(returnedWt.toFixed(3)),
        scrap_dust_wt: Number(scrapDustWt.toFixed(3)),
        net_loss_wt: Number(netLossWt.toFixed(3)),
        net_loss_pct: netLossPct,
        labour_amt: Number(labourAmt.toFixed(2)),
      },
    });
  } catch (err) {
    console.error('[getJobCardByRun Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load job card', error: err.message });
  }
};

export const updateJobCardMeta = async (req, res) => {
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;
    const { order_no, sku, design_no, priority, due_date, target_pcs, metal_type, purity_touch, allowed_loss_pct } = req.body || {};

    const updated = await query(
      `UPDATE job_cards
       SET order_no = COALESCE($1, order_no),
           sku = COALESCE($2, sku),
           design_no = COALESCE($3, design_no),
           priority = COALESCE($4, priority),
           due_date = COALESCE($5, due_date),
           target_pcs = COALESCE($6, target_pcs),
           metal_type = COALESCE($7, metal_type),
           purity_touch = COALESCE($8, purity_touch),
           allowed_loss_pct = COALESCE($9, allowed_loss_pct)
       WHERE shop_id = $10 AND flow_run_id = $11
       RETURNING *`,
      [
        order_no ?? null,
        sku ?? null,
        design_no ?? null,
        priority ?? null,
        due_date || null,
        target_pcs ? Number(target_pcs) : null,
        metal_type ?? null,
        purity_touch ?? null,
        allowed_loss_pct !== undefined ? Number(allowed_loss_pct) : null,
        shopId,
        runId,
      ]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Job card not found' });
    }
    res.json({ success: true, job_card: updated.rows[0] });
  } catch (err) {
    console.error('[updateJobCardMeta Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update job card', error: err.message });
  }
};

export const issueJobCardMaterial = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;
    const {
      stage_id = '',
      stage_name = '',
      worker_name = '',
      location = 'Workshop',
      remarks = '',
      items = [],
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one material to issue.' });
    }

    await client.query('BEGIN');
    const voucherId = crypto.randomUUID();
    const voucherNo = `VR-ISS-${Date.now().toString().slice(-5)}`;

    const jcRes = await client.query(`SELECT job_card_no FROM job_cards WHERE shop_id = $1 AND flow_run_id = $2`, [shopId, runId]);
    const jcNo = jcRes.rows[0]?.job_card_no || runId;

    await client.query(
      `INSERT INTO job_card_vouchers (id, shop_id, voucher_no, voucher_type, flow_run_id, stage_id, stage_name, worker_name, location, created_by, remarks)
       VALUES ($1, $2, $3, 'ISSUE', $4, $5, $6, $7, $8, $9, $10)`,
      [voucherId, shopId, voucherNo, runId, stage_id, stage_name, worker_name, location, req.user?.full_name || 'Staff', remarks]
    );

    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const invId = it.inventory_item_id || null;
      const qtyToDeduct = Number(it.gross_wt || it.pcs || 0);

      if (invId && qtyToDeduct > 0) {
        const invRes = await client.query(
          `SELECT id, name, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [invId, shopId]
        );
        if (invRes.rowCount > 0) {
          const cur = Number(invRes.rows[0].current_stock || 0);
          const next = Math.max(0, cur - qtyToDeduct);
          await client.query(
            `UPDATE inventory_items SET current_stock = $1, updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
            [next, invId, shopId]
          );
          await client.query(
            `INSERT INTO stock_transactions (id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount, party_name, invoice_no, notes, performed_by)
             VALUES ($1, $2, $3, 'SALE', $4, 0, 0, $5, $6, $7, $8)`,
            [
              `txn-jc-iss-${Date.now()}-${idx}`,
              shopId,
              invId,
              qtyToDeduct,
              worker_name || 'Karigar',
              `${jcNo} / ${voucherNo}`,
              `Issued to ${stage_name || 'Stage'}`,
              req.user?.userId || null,
            ]
          );
        }
      }

      await client.query(
        `INSERT INTO job_card_materials (
          id, shop_id, voucher_id, flow_run_id, stage_id, inventory_item_id, item_name, material_type, action,
          pcs, gross_wt, net_wt, fine_wt, stone_wt_ct, rate, amount
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ISSUE', $9, $10, $11, $12, $13, $14, $15)`,
        [
          crypto.randomUUID(),
          shopId,
          voucherId,
          runId,
          stage_id,
          invId,
          it.item_name || 'Material',
          it.material_type || 'METAL',
          Number(it.pcs || 0),
          Number(it.gross_wt || 0),
          Number(it.net_wt || it.gross_wt || 0),
          Number(it.fine_wt || 0),
          Number(it.stone_wt_ct || 0),
          Number(it.rate || 0),
          Number(it.amount || 0),
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, voucher_no: voucherNo });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[issueJobCardMaterial Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to issue material', error: err.message });
  } finally {
    client.release();
  }
};

export const returnJobCardMaterial = async (req, res) => {
  const client = await getClient();
  try {
    await ensureJobCardTables();
    const shopId = req.shopId;
    const { runId } = req.params;
    const {
      stage_id = '',
      stage_name = '',
      worker_name = '',
      labour_rate = 0,
      labour_amt = 0,
      remarks = '',
      pcs = 0,
      gross_wt = 0,
      net_wt = 0,
      scrap_wt = 0,
      dust_wt = 0,
      rej_pcs = 0,
      rej_wt = 0,
      stone_wt_ct = 0,
      material_type = 'METAL',
      inventory_item_id = null,
      item_name = 'Returned Piece',
    } = req.body || {};

    await client.query('BEGIN');
    const voucherId = crypto.randomUUID();
    const voucherNo = `VR-RET-${Date.now().toString().slice(-5)}`;

    await client.query(
      `INSERT INTO job_card_vouchers (id, shop_id, voucher_no, voucher_type, flow_run_id, stage_id, stage_name, worker_name, labour_rate, labour_amt, created_by, remarks)
       VALUES ($1, $2, $3, 'RETURN', $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        voucherId,
        shopId,
        voucherNo,
        runId,
        stage_id,
        stage_name,
        worker_name,
        Number(labour_rate || 0),
        Number(labour_amt || 0),
        req.user?.full_name || 'Staff',
        remarks,
      ]
    );

    await client.query(
      `INSERT INTO job_card_materials (
        id, shop_id, voucher_id, flow_run_id, stage_id, inventory_item_id, item_name, material_type, action,
        pcs, gross_wt, net_wt, stone_wt_ct, scrap_wt, dust_wt, rej_pcs, rej_wt
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'RETURN', $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        crypto.randomUUID(),
        shopId,
        voucherId,
        runId,
        stage_id,
        inventory_item_id,
        item_name,
        material_type,
        Number(pcs || 0),
        Number(gross_wt || 0),
        Number(net_wt || gross_wt || 0),
        Number(stone_wt_ct || 0),
        Number(scrap_wt || 0),
        Number(dust_wt || 0),
        Number(rej_pcs || 0),
        Number(rej_wt || 0),
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({ success: true, voucher_no: voucherNo });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[returnJobCardMaterial Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record return', error: err.message });
  } finally {
    client.release();
  }
};

export const recordJobCardQc = async (req, res) => {
  try {
    await ensureJobCardTables();
    const { runId } = req.params;
    const { qc_status = 'PASS', qc_remarks = '' } = req.body || {};
    const updated = await query(
      `UPDATE job_cards
       SET qc_status = $1, qc_by = $2, qc_remarks = $3, qc_at = NOW()
       WHERE shop_id = $4 AND flow_run_id = $5
       RETURNING *`,
      [String(qc_status), req.user?.full_name || 'QC Staff', String(qc_remarks), req.shopId, runId]
    );
    res.json({ success: true, job_card: updated.rows[0] });
  } catch (err) {
    console.error('[recordJobCardQc Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record QC', error: err.message });
  }
};
