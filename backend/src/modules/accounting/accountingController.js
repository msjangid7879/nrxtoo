import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import {
  applyAccountingClientMask,
  buildAccountingDashboardMetrics,
  buildAccountingVouchers,
  buildHsnCsv,
  buildHsnSchedule,
  buildPartyLedgers,
  computeGstSplit,
  inferSupplyTypeFromGstins,
  normalizePartyKey,
  resolveHsnCode,
} from '../../utils/accountingCalculations.js';
import { isClientPiiAuthorized } from '../../utils/clientMasking.js';
import {
  checkTabPermission,
  getEffectiveSecurityControls,
  redactCostingAndValuation,
} from '../../config/modulePermissionsConfig.js';
import { enforceBackdateWindow } from '../../middleware/roleGuard.js';
import { ensureInventoryOpsTables } from '../inventory/inventoryOpsController.js';
import { ensureStorefrontCustomerTables } from '../storefront/storefrontCustomerController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let accountingTablesEnsured = false;

export const ensureAccountingTables = async () => {
  if (accountingTablesEnsured) return;

  await ensureStorefrontCustomerTables();
  await ensureInventoryOpsTables();

  // Transaction & Shop billing columns (backward-compatible)
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(5,2) DEFAULT 0`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT NULL`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS supply_type VARCHAR(20) DEFAULT 'INTRA'`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS party_gstin VARCHAR(30)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS returned_quantity NUMERIC(12,2) DEFAULT 0`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS return_reason TEXT`);

  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);

  await query(`ALTER TABLE old_gold_intake ADD COLUMN IF NOT EXISTS voucher_no VARCHAR(80)`);
  await query(`ALTER TABLE old_gold_intake ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE old_gold_intake ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT 0`);

  await query(`
    CREATE TABLE IF NOT EXISTS accounting_expenses (
      id SERIAL PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      expense_type VARCHAR(60) DEFAULT 'Operational',
      title VARCHAR(255) NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      period VARCHAR(40),
      payment_method VARCHAR(40) DEFAULT 'BANK_TRANSFER',
      status VARCHAR(20) DEFAULT 'paid',
      source_ref VARCHAR(80),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS category VARCHAR(80) DEFAULT 'Operational'`);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS voucher_no VARCHAR(80)`);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS vendor_name VARCHAR(255)`);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS approval_status VARCHAR(30) DEFAULT 'APPROVED'`);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS expense_date DATE DEFAULT CURRENT_DATE`);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS notes TEXT`);
  await query(`ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS created_by VARCHAR(100)`);

  await query(`
    CREATE TABLE IF NOT EXISTS accounting_voucher_payments (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      voucher_ref VARCHAR(120) NOT NULL,
      voucher_kind VARCHAR(40) NOT NULL,
      party_type VARCHAR(30) DEFAULT 'CLIENT',
      party_key VARCHAR(160),
      party_name VARCHAR(255),
      client_id INTEGER,
      amount NUMERIC(14,2) NOT NULL,
      payment_method VARCHAR(40) DEFAULT 'BANK_TRANSFER',
      reference_no VARCHAR(120),
      payment_date DATE DEFAULT CURRENT_DATE,
      notes TEXT,
      recorded_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_acc_payments_shop_ref ON accounting_voucher_payments (shop_id, voucher_ref)`
  );

  await query(`
    CREATE TABLE IF NOT EXISTS accounting_notes (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      note_no VARCHAR(80) NOT NULL,
      note_type VARCHAR(20) NOT NULL,
      linked_voucher_ref VARCHAR(120),
      party_type VARCHAR(30) DEFAULT 'CLIENT',
      client_id INTEGER,
      party_name VARCHAR(255) NOT NULL,
      party_contact VARCHAR(80),
      party_gstin VARCHAR(30),
      hsn_code VARCHAR(20) DEFAULT '7113',
      taxable_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
      gst_percent NUMERIC(5,2) NOT NULL DEFAULT 3,
      supply_type VARCHAR(20) DEFAULT 'INTRA',
      total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
      paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
      reason TEXT,
      status VARCHAR(30) DEFAULT 'ISSUED',
      issue_date DATE DEFAULT CURRENT_DATE,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE accounting_notes ADD COLUMN IF NOT EXISTS is_return_note BOOLEAN DEFAULT FALSE`);
  await query(`ALTER TABLE accounting_notes ADD COLUMN IF NOT EXISTS source_tx_id VARCHAR(80)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_acc_notes_shop ON accounting_notes (shop_id, created_at DESC)`);

  await query(`
    CREATE TABLE IF NOT EXISTS delivery_challans (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      challan_no VARCHAR(80) NOT NULL,
      challan_type VARCHAR(40) NOT NULL DEFAULT 'APPROVAL',
      challan_date DATE DEFAULT CURRENT_DATE,
      party_type VARCHAR(30) DEFAULT 'CLIENT',
      client_id INTEGER,
      party_name VARCHAR(255) NOT NULL,
      party_contact VARCHAR(80),
      party_gstin VARCHAR(30),
      items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      subtotal NUMERIC(14,2) DEFAULT 0,
      gst_percent NUMERIC(5,2) DEFAULT 3,
      supply_type VARCHAR(20) DEFAULT 'INTRA',
      eway_bill_no VARCHAR(80),
      eway_status VARCHAR(30) DEFAULT 'NOT_REQUIRED',
      vehicle_dispatch_ref VARCHAR(160),
      status VARCHAR(30) DEFAULT 'OPEN',
      converted_invoice_no VARCHAR(100),
      notes TEXT,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_challans_shop ON delivery_challans (shop_id, created_at DESC)`);

  await query(`
    CREATE TABLE IF NOT EXISTS accounting_party_openings (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      party_key VARCHAR(160) NOT NULL,
      party_type VARCHAR(30) DEFAULT 'CLIENT',
      client_id INTEGER,
      party_name VARCHAR(255) NOT NULL,
      opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
      updated_by VARCHAR(100),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(shop_id, party_key)
    )
  `);

  await ensureAuditColumnsForTables([
    'accounting_expenses',
    'accounting_voucher_payments',
    'accounting_notes',
    'delivery_challans',
    'accounting_party_openings',
    'stock_transactions',
    'inventory_items',
    'old_gold_intake',
  ]);

  accountingTablesEnsured = true;
};

const loadShopAccountingBundle = async (shopId, user) => {
  await ensureAccountingTables();
  const canSeeClientNames = isClientPiiAuthorized(user);

  const [shopRes, txnsRes, notesRes, oldGoldRes, paymentsRes, expensesRes, challansRes, openingsRes] =
    await Promise.all([
      query(`SELECT * FROM shops WHERE id = $1 LIMIT 1`, [shopId]),
      query(
        `SELECT t.*,
                i.name AS item_name,
                i.sku AS item_sku,
                i.category AS item_category,
                i.hsn_code AS item_hsn_code,
                sc.client_code
         FROM stock_transactions t
         JOIN inventory_items i ON i.id = t.item_id
         LEFT JOIN shop_accounts sc ON sc.client_id = t.client_id AND sc.shop_id = t.shop_id
         WHERE t.shop_id = $1
         ORDER BY t.transaction_date DESC`,
        [shopId]
      ),
      query(
        `SELECT n.*, sc.client_code
         FROM accounting_notes n
         LEFT JOIN shop_accounts sc ON sc.client_id = n.client_id AND sc.shop_id = n.shop_id
         WHERE n.shop_id = $1
         ORDER BY n.created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT og.*, sc.client_code
         FROM old_gold_intake og
         LEFT JOIN shop_accounts sc ON sc.client_id = og.client_id AND sc.shop_id = og.shop_id
         WHERE og.shop_id = $1
         ORDER BY og.created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT p.*, sc.client_code
         FROM accounting_voucher_payments p
         LEFT JOIN shop_accounts sc ON sc.client_id = p.client_id AND sc.shop_id = p.shop_id
         WHERE p.shop_id = $1
         ORDER BY p.created_at DESC`,
        [shopId]
      ),
      query(`SELECT * FROM accounting_expenses WHERE shop_id = $1 ORDER BY created_at DESC`, [shopId]),
      query(
        `SELECT c.*, sc.client_code
         FROM delivery_challans c
         LEFT JOIN shop_accounts sc ON sc.client_id = c.client_id AND sc.shop_id = c.shop_id
         WHERE c.shop_id = $1
         ORDER BY c.created_at DESC`,
        [shopId]
      ),
      query(
        `SELECT o.*, sc.client_code
         FROM accounting_party_openings o
         LEFT JOIN shop_accounts sc ON sc.client_id = o.client_id AND sc.shop_id = o.shop_id
         WHERE o.shop_id = $1`,
        [shopId]
      ),
    ]);

  const shop = shopRes.rows[0] || {};
  const stockTxns = (txnsRes.rows || []).map((t) => ({
    ...t,
    hsn_code: t.hsn_code || t.item_hsn_code || '',
  }));

  const vouchers = buildAccountingVouchers({
    stockTransactions: stockTxns,
    accountingNotes: notesRes.rows || [],
    oldGoldRows: oldGoldRes.rows || [],
    payments: paymentsRes.rows || [],
    shopGstin: shop.gstin || '',
    canSeeClientNames,
  });

  const challans = (challansRes.rows || []).map((ch) => {
    const masked = applyAccountingClientMask({
      partyType: ch.party_type || 'CLIENT',
      clientId: ch.client_id,
      clientCode: ch.client_code,
      partyName: ch.party_name,
      partyContact: ch.party_contact,
      canSeeClientNames,
    });
    return {
      ...ch,
      party_name: masked.party_name,
      party_contact: masked.party_contact,
      client_code: masked.client_code,
      is_masked: masked.is_masked,
    };
  });

  const payments = (paymentsRes.rows || []).map((p) => {
    const masked = applyAccountingClientMask({
      partyType: p.party_type || 'CLIENT',
      clientId: p.client_id,
      clientCode: p.client_code,
      partyName: p.party_name,
      partyContact: '',
      canSeeClientNames,
    });
    return {
      ...p,
      party_name: masked.party_name,
      client_code: masked.client_code,
    };
  });

  const ledgers = buildPartyLedgers({
    vouchers,
    payments,
    openings: openingsRes.rows || [],
    challans,
    canSeeClientNames,
  });

  const expenses = expensesRes.rows || [];
  const metrics = buildAccountingDashboardMetrics({ vouchers, expenses, challans });

  return {
    shop,
    canSeeClientNames,
    vouchers,
    expenses,
    challans,
    ledgers,
    payments,
    metrics,
  };
};

export const getAccountingOverview = async (req, res) => {
  try {
    const bundle = await loadShopAccountingBundle(req.shopId, req.user);
    const hsnScope = String(req.query.hsn_scope || 'ALL').toUpperCase();

    const canDashboard = checkTabPermission({ user: req.user, moduleKey: 'accounting', tabKey: 'dashboard', action: 'read' });
    const canVouchers = checkTabPermission({ user: req.user, moduleKey: 'accounting', tabKey: 'vouchers', action: 'read' });
    const canExpenses = checkTabPermission({ user: req.user, moduleKey: 'accounting', tabKey: 'expenses', action: 'read' });
    const canChallans = checkTabPermission({ user: req.user, moduleKey: 'accounting', tabKey: 'challans', action: 'read' });
    const canLedgers = checkTabPermission({ user: req.user, moduleKey: 'accounting', tabKey: 'ledgers', action: 'read' });
    const canHsn = checkTabPermission({ user: req.user, moduleKey: 'accounting', tabKey: 'hsn', action: 'read' });

    const hsnSchedule = canHsn || canDashboard
      ? buildHsnSchedule({ vouchers: bundle.vouchers, scope: hsnScope })
      : [];

    const secControls = getEffectiveSecurityControls(req.user);
    const maybeMask = (row) => (secControls.hide_valuation || secControls.hide_costing ? redactCostingAndValuation(row, req.user) : row);
    const rawMetrics = canDashboard
      ? bundle.metrics
      : {
          ...bundle.metrics,
          unpaid_invoices: canVouchers ? bundle.metrics.unpaid_invoices : [],
          pending_challans: canChallans ? bundle.metrics.pending_challans : [],
        };

    res.json({
      success: true,
      can_view_client_names: bundle.canSeeClientNames,
      valuation_hidden: Boolean(secControls.hide_valuation),
      costing_hidden: Boolean(secControls.hide_costing),
      metrics: secControls.hide_valuation
        ? {
            ...redactCostingAndValuation(rawMetrics, req.user),
            unpaid_invoices: (rawMetrics.unpaid_invoices || []).map(maybeMask),
            pending_challans: (rawMetrics.pending_challans || []).map(maybeMask),
          }
        : rawMetrics,
      vouchers: (canVouchers || canDashboard || canLedgers ? bundle.vouchers : []).map(maybeMask),
      expenses: (canExpenses || canDashboard ? bundle.expenses : []).map(maybeMask),
      challans: (canChallans || canDashboard ? bundle.challans : []).map(maybeMask),
      ledgers: (canLedgers ? bundle.ledgers : []).map(maybeMask),
      payments: (canVouchers || canLedgers ? bundle.payments : []).map(maybeMask),
      hsn_schedule: hsnSchedule.map(maybeMask),
    });
  } catch (err) {
    console.error('[getAccountingOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load accounting overview', error: err.message });
  }
};

export const recordVoucherPayment = async (req, res) => {
  try {
    await ensureAccountingTables();
    const shopId = req.shopId;
    const {
      voucher_ref,
      voucher_kind = 'SALE_INVOICE',
      party_type = 'CLIENT',
      party_key = '',
      party_name = '',
      client_id = null,
      amount,
      payment_method = 'BANK_TRANSFER',
      reference_no = '',
      payment_date = null,
      notes = '',
    } = req.body || {};

    const numAmt = parseFloat(amount);
    if (!voucher_ref || isNaN(numAmt) || numAmt <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Voucher reference and a positive payment amount are required.',
      });
    }

    const id = crypto.randomUUID();
    const actor = getAuditActor(req);
    const recordedBy = actor.name || actor.id || null;
    const canonicalPartyKey =
      party_key ||
      normalizePartyKey({
        partyType: party_type,
        clientId: client_id,
        partyName: party_name,
      });

    const result = await query(
      `INSERT INTO accounting_voucher_payments (
        id, shop_id, voucher_ref, voucher_kind, party_type, party_key, party_name,
        client_id, amount, payment_method, reference_no, payment_date, notes, recorded_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::date, CURRENT_DATE),$13,$14,$15,$16)
      RETURNING *`,
      [
        id,
        shopId,
        String(voucher_ref).trim(),
        String(voucher_kind).toUpperCase(),
        String(party_type).toUpperCase(),
        canonicalPartyKey,
        String(party_name || 'Party').trim(),
        client_id ? Number(client_id) : null,
        numAmt,
        String(payment_method || 'BANK_TRANSFER').trim(),
        String(reference_no || '').trim(),
        payment_date || null,
        String(notes || '').trim(),
        recordedBy,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Payment recorded successfully.',
      payment: result.rows[0],
    });
  } catch (err) {
    console.error('[recordVoucherPayment Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record payment', error: err.message });
  }
};

export const createAccountingNote = async (req, res) => {
  try {
    await ensureAccountingTables();
    const shopId = req.shopId;
    const {
      note_type = 'CREDIT_NOTE',
      note_no,
      linked_voucher_ref = '',
      party_type = 'CLIENT',
      client_id = null,
      party_name = '',
      party_contact = '',
      party_gstin = '',
      hsn_code = '7113',
      taxable_amount = 0,
      gst_percent = 3,
      supply_type = 'INTRA',
      paid_amount = 0,
      reason = '',
      issue_date = null,
    } = req.body || {};

    const cleanType = String(note_type).toUpperCase() === 'DEBIT_NOTE' ? 'DEBIT_NOTE' : 'CREDIT_NOTE';
    let resolvedName = String(party_name || '').trim();
    let resolvedPhone = String(party_contact || '').trim();

    if (client_id) {
      const custRes = await query(
        `SELECT account_name AS full_name, mobile AS phone FROM shop_accounts WHERE client_id = $1 AND shop_id = $2 LIMIT 1`,
        [Number(client_id), shopId]
      );
      if (custRes.rowCount > 0) {
        resolvedName = custRes.rows[0].full_name || resolvedName;
        resolvedPhone = custRes.rows[0].phone || resolvedPhone;
      }
    }

    if (!resolvedName) {
      return res.status(400).json({ success: false, message: 'Party name or client selection is required.' });
    }

    const shopRes = await query(`SELECT gstin FROM shops WHERE id = $1 LIMIT 1`, [shopId]);
    const shopGstin = shopRes.rows[0]?.gstin || '';
    const resolvedSupply = inferSupplyTypeFromGstins(shopGstin, party_gstin, supply_type);
    const gstSplit = computeGstSplit({
      taxableAmount: Number(taxable_amount || 0),
      gstPercent: Number(gst_percent || 0),
      supplyType: resolvedSupply,
    });

    const ref =
      String(note_no || '').trim() ||
      `${cleanType === 'CREDIT_NOTE' ? 'CN' : 'DN'}-${Date.now().toString().slice(-6)}`;
    const id = crypto.randomUUID();
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;

    const inserted = await query(
      `INSERT INTO accounting_notes (
        id, shop_id, note_no, note_type, linked_voucher_ref, party_type, client_id,
        party_name, party_contact, party_gstin, hsn_code, taxable_amount, gst_percent,
        supply_type, total_amount, paid_amount, reason, status, issue_date, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,COALESCE($19::date, CURRENT_DATE),$20,$21,$22)
      RETURNING *`,
      [
        id,
        shopId,
        ref,
        cleanType,
        String(linked_voucher_ref || '').trim(),
        String(party_type || (cleanType === 'CREDIT_NOTE' ? 'CLIENT' : 'VENDOR')).toUpperCase(),
        client_id ? Number(client_id) : null,
        resolvedName,
        resolvedPhone,
        String(party_gstin || '').trim(),
        String(hsn_code || '7113').trim(),
        gstSplit.taxable,
        gstSplit.gst_percent,
        resolvedSupply,
        gstSplit.total,
        Math.max(0, Number(paid_amount || 0)),
        String(reason || '').trim(),
        gstSplit.total <= 0 ? 'UNVALUED_DRAFT' : 'ISSUED',
        issue_date || null,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({ success: true, note: inserted.rows[0] });
  } catch (err) {
    console.error('[createAccountingNote Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create credit/debit note', error: err.message });
  }
};

export const createExpense = async (req, res) => {
  try {
    await ensureAccountingTables();
    const shopId = req.shopId;
    const {
      expense_type = 'Operational',
      category = 'Operational',
      title,
      amount,
      period = new Date().toISOString().slice(0, 7),
      payment_method = 'BANK_TRANSFER',
      status = 'paid',
      approval_status = 'APPROVED',
      vendor_name = '',
      voucher_no = '',
      expense_date = null,
      notes = '',
    } = req.body || {};

    const numAmt = parseFloat(amount);
    if (!title || isNaN(numAmt) || numAmt < 0) {
      return res.status(400).json({ success: false, message: 'Expense title and non-negative amount are required.' });
    }

    const vNo = String(voucher_no || '').trim() || `EXP-${Date.now().toString().slice(-6)}`;
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;
    const cleanStatus = String(status || 'paid').toLowerCase() === 'pending' ? 'pending' : 'paid';
    const cleanApproval = ['PENDING', 'APPROVED', 'REJECTED'].includes(String(approval_status || '').toUpperCase())
      ? String(approval_status).toUpperCase()
      : 'APPROVED';

    const inserted = await query(
      `INSERT INTO accounting_expenses (
        shop_id, expense_type, category, title, amount, period, payment_method, status,
        approval_status, vendor_name, voucher_no, expense_date, notes, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::date, CURRENT_DATE),$13,$14,$15,$16)
      RETURNING *`,
      [
        shopId,
        String(expense_type || category || 'Operational').trim(),
        String(category || expense_type || 'Operational').trim(),
        String(title).trim(),
        numAmt,
        String(period || '').trim(),
        String(payment_method || 'BANK_TRANSFER').trim(),
        cleanStatus,
        cleanApproval,
        String(vendor_name || '').trim(),
        vNo,
        expense_date || null,
        String(notes || '').trim(),
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({ success: true, expense: inserted.rows[0] });
  } catch (err) {
    console.error('[createExpense Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create expense voucher', error: err.message });
  }
};

export const updateExpenseStatus = async (req, res) => {
  try {
    await ensureAccountingTables();
    const { id } = req.params;
    const { status, approval_status, payment_method } = req.body || {};

    const curExp = await query(`SELECT created_at FROM accounting_expenses WHERE id = $1 AND shop_id = $2`, [
      Number(id),
      req.shopId,
    ]);
    if (curExp.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Expense voucher not found.' });
    }
    if (!enforceBackdateWindow(req.user, curExp.rows[0].created_at, res)) {
      return;
    }

    const cleanStatus =
      status !== undefined ? (String(status).toLowerCase() === 'paid' ? 'paid' : 'pending') : null;
    const cleanApproval =
      approval_status !== undefined && ['PENDING', 'APPROVED', 'REJECTED'].includes(String(approval_status).toUpperCase())
        ? String(approval_status).toUpperCase()
        : null;

    const actor = getAuditActor(req);
    const updated = await query(
      `UPDATE accounting_expenses
       SET status = COALESCE($1, status),
           approval_status = COALESCE($2, approval_status),
           payment_method = COALESCE($3, payment_method),
           updated_by_id = $6,
           updated_by_name = $7,
           updated_at = NOW()
       WHERE id = $4 AND shop_id = $5
       RETURNING *`,
      [cleanStatus, cleanApproval, payment_method || null, Number(id), req.shopId, actor.id, actor.name]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Expense voucher not found.' });
    }
    res.json({ success: true, expense: updated.rows[0] });
  } catch (err) {
    console.error('[updateExpenseStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update expense voucher', error: err.message });
  }
};

export const deleteExpense = async (req, res) => {
  try {
    await ensureAccountingTables();
    const { id } = req.params;
    const existing = await query(`SELECT source_ref, created_at FROM accounting_expenses WHERE id = $1 AND shop_id = $2`, [
      Number(id),
      req.shopId,
    ]);
    if (existing.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Expense voucher not found.' });
    }
    if (!enforceBackdateWindow(req.user, existing.rows[0].created_at, res)) {
      return;
    }
    if (existing.rows[0].source_ref && String(existing.rows[0].source_ref).startsWith('payroll:')) {
      return res.status(400).json({
        success: false,
        message: 'HR-synced payroll expenses must be reverted inside HR Payroll Summary.',
      });
    }
    await query(`DELETE FROM accounting_expenses WHERE id = $1 AND shop_id = $2`, [Number(id), req.shopId]);
    res.json({ success: true, message: 'Expense deleted.' });
  } catch (err) {
    console.error('[deleteExpense Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete expense', error: err.message });
  }
};

export const createChallan = async (req, res) => {
  try {
    await ensureAccountingTables();
    const shopId = req.shopId;
    const {
      challan_no,
      challan_type = 'APPROVAL',
      challan_date = null,
      party_type = 'CLIENT',
      client_id = null,
      party_name = '',
      party_contact = '',
      party_gstin = '',
      items = [],
      gst_percent = 3,
      supply_type = 'INTRA',
      eway_bill_no = '',
      eway_status = 'NOT_REQUIRED',
      vehicle_dispatch_ref = '',
      status = 'OPEN',
      notes = '',
    } = req.body || {};

    let resolvedName = String(party_name || '').trim();
    let resolvedPhone = String(party_contact || '').trim();
    if (client_id) {
      const custRes = await query(
        `SELECT account_name AS full_name, mobile AS phone FROM shop_accounts WHERE client_id = $1 AND shop_id = $2 LIMIT 1`,
        [Number(client_id), shopId]
      );
      if (custRes.rowCount > 0) {
        resolvedName = custRes.rows[0].full_name || resolvedName;
        resolvedPhone = custRes.rows[0].phone || resolvedPhone;
      }
    }
    if (!resolvedName) {
      return res.status(400).json({ success: false, message: 'Party / Consignee name is required.' });
    }

    const rawItems = Array.isArray(items) ? items : [];
    if (rawItems.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one challan item is required.' });
    }

    const itemIds = rawItems.map((i) => i.item_id).filter(Boolean);
    const invMap = new Map();
    if (itemIds.length > 0) {
      const invRes = await query(
        `SELECT id, name, sku, category, hsn_code, selling_price, gross_weight, net_weight
         FROM inventory_items WHERE shop_id = $1 AND id = ANY($2::text[])`,
        [shopId, itemIds]
      );
      invRes.rows.forEach((r) => invMap.set(r.id, r));
    }

    let subtotal = 0;
    const normalizedItems = rawItems.map((it) => {
      const inv = invMap.get(it.item_id);
      const qty = Math.max(0.001, Number(it.quantity || it.qty || 1));
      const rate = Number(it.unit_price ?? inv?.selling_price ?? 0);
      const amt = Math.round((qty * rate + Number.EPSILON) * 100) / 100;
      subtotal += amt;
      return {
        item_id: inv?.id || it.item_id || null,
        item_name: it.item_name || inv?.name || 'Custom Item',
        sku: it.sku || inv?.sku || '',
        hsn_code: it.hsn_code || resolveHsnCode(inv?.category, inv?.name, inv?.hsn_code),
        qty,
        gross_wt: Number(it.gross_wt ?? inv?.gross_weight ?? 0),
        net_wt: Number(it.net_wt ?? inv?.net_weight ?? 0),
        unit_price: rate,
        amount: amt,
      };
    });

    const shopRes = await query(`SELECT gstin FROM shops WHERE id = $1 LIMIT 1`, [shopId]);
    const resolvedSupply = inferSupplyTypeFromGstins(shopRes.rows[0]?.gstin || '', party_gstin, supply_type);
    const cNo = String(challan_no || '').trim() || `DC-${Date.now().toString().slice(-6)}`;
    const id = crypto.randomUUID();
    const actor = getAuditActor(req);
    const createdBy = actor.name || actor.id || null;

    const inserted = await query(
      `INSERT INTO delivery_challans (
        id, shop_id, challan_no, challan_type, challan_date, party_type, client_id,
        party_name, party_contact, party_gstin, items_json, subtotal, gst_percent,
        supply_type, eway_bill_no, eway_status, vehicle_dispatch_ref, status, notes, created_by, created_by_id, created_by_name
      ) VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
      RETURNING *`,
      [
        id,
        shopId,
        cNo,
        String(challan_type || 'APPROVAL').toUpperCase(),
        challan_date || null,
        String(party_type || 'CLIENT').toUpperCase(),
        client_id ? Number(client_id) : null,
        resolvedName,
        resolvedPhone,
        String(party_gstin || '').trim(),
        JSON.stringify(normalizedItems),
        subtotal,
        Number(gst_percent || 0),
        resolvedSupply,
        String(eway_bill_no || '').trim(),
        String(eway_status || (eway_bill_no ? 'GENERATED' : 'NOT_REQUIRED')).toUpperCase(),
        String(vehicle_dispatch_ref || '').trim(),
        String(status || 'OPEN').toUpperCase(),
        String(notes || '').trim(),
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    res.status(201).json({ success: true, challan: inserted.rows[0] });
  } catch (err) {
    console.error('[createChallan Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create delivery challan', error: err.message });
  }
};

export const updateChallan = async (req, res) => {
  try {
    await ensureAccountingTables();
    const { id } = req.params;
    const { eway_bill_no, eway_status, vehicle_dispatch_ref, status, notes } = req.body || {};

    const updChActor = getAuditActor(req);
    const updated = await query(
      `UPDATE delivery_challans
       SET eway_bill_no = COALESCE($1, eway_bill_no),
           eway_status = COALESCE($2, eway_status),
           vehicle_dispatch_ref = COALESCE($3, vehicle_dispatch_ref),
           status = COALESCE($4, status),
           notes = COALESCE($5, notes),
           updated_by_id = $8,
           updated_by_name = $9,
           updated_at = NOW()
       WHERE id = $6 AND shop_id = $7
       RETURNING *`,
      [
        eway_bill_no !== undefined ? String(eway_bill_no).trim() : null,
        eway_status !== undefined ? String(eway_status).toUpperCase() : null,
        vehicle_dispatch_ref !== undefined ? String(vehicle_dispatch_ref).trim() : null,
        status !== undefined ? String(status).toUpperCase() : null,
        notes !== undefined ? String(notes).trim() : null,
        id,
        req.shopId,
        updChActor.id,
        updChActor.name,
      ]
    );
    if (updated.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Delivery challan not found.' });
    }
    res.json({ success: true, challan: updated.rows[0] });
  } catch (err) {
    console.error('[updateChallan Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update challan', error: err.message });
  }
};

export const convertChallanToInvoice = async (req, res) => {
  const client = await getClient();
  try {
    await ensureAccountingTables();
    const shopId = req.shopId;
    const userId = req.user?.userId || null;
    const { id } = req.params;
    const {
      payment_method = 'CREDIT',
      paid_amount = 0,
      invoice_no = '',
      gst_percent,
      supply_type,
    } = req.body || {};

    await client.query('BEGIN');

    const chRes = await client.query(
      `SELECT * FROM delivery_challans WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [id, shopId]
    );
    if (chRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Delivery challan not found.' });
    }

    const challan = chRes.rows[0];
    if (challan.status === 'CONVERTED' || challan.converted_invoice_no) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Challan ${challan.challan_no} is already converted to ${challan.converted_invoice_no}.`,
      });
    }
    if (challan.status === 'CANCELLED') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Cancelled challans cannot be converted.' });
    }

    const items = Array.isArray(challan.items_json) ? challan.items_json : [];
    const stockLinked = items.filter((it) => Boolean(it.item_id));
    if (stockLinked.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'This challan has no linked Inventory items. Record a Tax Invoice directly from Invoices & Bills.',
      });
    }

    const finalInvoiceNo = String(invoice_no || '').trim() || `INV-${Date.now().toString().slice(-6)}`;
    const finalGstPct = gst_percent !== undefined ? Number(gst_percent) : Number(challan.gst_percent || 3);
    const finalSupply = supply_type || challan.supply_type || 'INTRA';

    // Compute invoice totals to proportionally allocate upfront paid_amount cleanly
    const grossLinesTotal = stockLinked.reduce((s, li) => {
      const sub = Number(li.qty || 1) * Number(li.unit_price || 0);
      return s + sub + (sub * finalGstPct) / 100;
    }, 0);
    const cleanPaid = Math.max(0, Math.min(grossLinesTotal, Number(paid_amount || 0)));

    for (let idx = 0; idx < stockLinked.length; idx++) {
      const li = stockLinked[idx];
      const itemRes = await client.query(
        `SELECT id, name, sku, category, hsn_code, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [li.item_id, shopId]
      );
      if (itemRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: `Inventory item '${li.item_name}' not found.` });
      }
      const itemRow = itemRes.rows[0];
      const curStock = Number(itemRow.current_stock || 0);
      const qty = Number(li.qty || 1);
      if (curStock < qty) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${itemRow.name}. Requested: ${qty}, Available: ${curStock}.`,
        });
      }
      const nextStock = curStock - qty;
      const minStock = Number(itemRow.minimum_stock || 0);
      const nextStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= minStock ? 'LOW_STOCK' : 'IN_STOCK';
      await client.query(
        `UPDATE inventory_items SET current_stock = $1, status = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
        [nextStock, nextStatus, li.item_id, shopId]
      );

      const unitPrice = Number(li.unit_price || 0);
      const taxableAmt = Math.round((qty * unitPrice + Number.EPSILON) * 100) / 100;
      const lineWithGst = taxableAmt + (taxableAmt * finalGstPct) / 100;
      const linePaid =
        grossLinesTotal > 0
          ? Math.round(((cleanPaid * (lineWithGst / grossLinesTotal)) + Number.EPSILON) * 100) / 100
          : 0;
      const hsnCode = li.hsn_code || resolveHsnCode(itemRow.category, itemRow.name, itemRow.hsn_code);
      const txnId = `txn-ch-${Date.now()}-${idx}`;

      await client.query(
        `INSERT INTO stock_transactions (
          id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
          party_name, party_contact, client_id, invoice_no, payment_method, gst_percent,
          supply_type, hsn_code, party_gstin, paid_amount, notes, performed_by
        ) VALUES ($1,$2,$3,'SALE',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          txnId,
          shopId,
          li.item_id,
          qty,
          unitPrice,
          taxableAmt,
          challan.party_name,
          challan.party_contact || '',
          challan.client_id || null,
          finalInvoiceNo,
          payment_method,
          finalGstPct,
          finalSupply,
          hsnCode,
          challan.party_gstin || '',
          linePaid,
          `Converted from Delivery Challan ${challan.challan_no}`,
          userId,
        ]
      );
    }

      const chConvActor = getAuditActor(req);
      await client.query(
        `UPDATE delivery_challans
         SET status = 'CONVERTED', converted_invoice_no = $1, updated_by_id = $4, updated_by_name = $5, updated_at = NOW()
         WHERE id = $2 AND shop_id = $3
         RETURNING *`,
        [finalInvoiceNo, id, shopId, chConvActor.id, chConvActor.name]
      );

    await client.query('COMMIT');
    res.json({
      success: true,
      message: `Converted ${challan.challan_no} to Tax Invoice ${finalInvoiceNo}.`,
      invoice_no: finalInvoiceNo,
      challan: updatedChallan.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[convertChallanToInvoice Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to convert challan to invoice', error: err.message });
  } finally {
    client.release();
  }
};

export const upsertPartyOpening = async (req, res) => {
  try {
    await ensureAccountingTables();
    const {
      party_key,
      party_type = 'CLIENT',
      client_id = null,
      party_name,
      opening_balance = 0,
    } = req.body || {};

    if (!party_name) {
      return res.status(400).json({ success: false, message: 'Party name is required.' });
    }
    const cleanKey =
      party_key ||
      normalizePartyKey({
        partyType: party_type,
        clientId: client_id,
        partyName: party_name,
      });

    const id = crypto.randomUUID();
    const opActor = getAuditActor(req);
    const updatedBy = opActor.name || opActor.id || null;
    const result = await query(
      `INSERT INTO accounting_party_openings (id, shop_id, party_key, party_type, client_id, party_name, opening_balance, updated_by, created_by_id, created_by_name, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
       ON CONFLICT (shop_id, party_key)
       DO UPDATE SET opening_balance = EXCLUDED.opening_balance, updated_by = EXCLUDED.updated_by, updated_by_id = EXCLUDED.created_by_id, updated_by_name = EXCLUDED.created_by_name, updated_at = NOW()
       RETURNING *`,
      [
        id,
        req.shopId,
        cleanKey,
        String(party_type || 'CLIENT').toUpperCase(),
        client_id ? Number(client_id) : null,
        String(party_name).trim(),
        Number(opening_balance || 0),
        updatedBy,
        opActor.id,
        opActor.name,
      ]
    );
    res.json({ success: true, opening: result.rows[0] });
  } catch (err) {
    console.error('[upsertPartyOpening Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update opening balance', error: err.message });
  }
};

export const exportHsnScheduleCsv = async (req, res) => {
  try {
    const bundle = await loadShopAccountingBundle(req.shopId, req.user);
    const scope = String(req.query.scope || 'ALL').toUpperCase();
    const hsnRows = buildHsnSchedule({ vouchers: bundle.vouchers, scope });
    const csv = buildHsnCsv(hsnRows);
    const filename = `hsn-schedule-${scope.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    console.error('[exportHsnScheduleCsv Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to export HSN CSV', error: err.message });
  }
};
