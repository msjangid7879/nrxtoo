import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureMastersTables, ensureShopMastersSeeded } from '../masters/mastersController.js';
import { ensureAccountingTables } from '../accounting/accountingController.js';
import { ensureInventoryOpsTables } from '../inventory/inventoryOpsController.js';
import {
  allocateNextClientIntegerId,
  ensureCanonicalAccountsSchema,
  generateNextAccountSeqAndCode,
  generateNextClientCode,
} from './accountsSchema.js';
import { isClientPiiAuthorized } from '../../utils/clientMasking.js';
import { normalizePartyKey } from '../../utils/accountingCalculations.js';
import {
  computeOpeningIdempotencyHash,
  computeOpeningSummary,
  computePartyOpeningSignedBalance,
  maskAccountForRole,
} from '../../utils/accountMasterHelpers.js';
import {
  checkBackdateEditWindow,
  checkLocationScope,
  redactCostingAndValuation,
} from '../../config/modulePermissionsConfig.js';
import { getAuditActor } from '../../utils/auditTrail.js';
import {
  buildBulkAccountUsageMap,
  checkAccountMasterUsageBreakdown,
} from '../../utils/masterReferentialGuard.js';

let accountsInitPromise = null;

export const ensureAccountsTables = async () => {
  if (accountsInitPromise) return accountsInitPromise;
  accountsInitPromise = (async () => {
    await ensureMastersTables();
    await ensureInventoryOpsTables();
    await ensureCanonicalAccountsSchema();
  })();
  try {
    await accountsInitPromise;
  } finally {
    accountsInitPromise = null;
  }
};

const hashPortalPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
};

const canEditAccountCodePermission = (user) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  return Boolean(user.tab_permissions?.admin?.flags?.edit_account_code);
};

const loadMasterLookup = async (shopId, dbQuery = query) => {
  await ensureShopMastersSeeded(shopId);
  const res = await dbQuery(
    `SELECT module_key, master_type, code, label, meta
     FROM shop_masters
     WHERE shop_id = $1
       AND is_active = TRUE
       AND (
         (module_key = 'accounting' AND master_type IN ('account_group', 'account_type', 'currency', 'indian_state', 'price_type'))
         OR (module_key = 'hr' AND master_type = 'department')
         OR (module_key = 'inventory' AND master_type = 'vault_location')
       )`,
    [shopId]
  );
  const byType = new Map();
  for (const r of res.rows || []) {
    const k = `${r.module_key}::${r.master_type}`;
    if (!byType.has(k)) byType.set(k, []);
    byType.get(k).push(r);
  }
  return byType;
};

const resolveMasterOption = (byType, moduleKey, masterType, rawVal, { required = false, fieldLabel = masterType } = {}) => {
  const val = String(rawVal || '').trim();
  if (!val) {
    if (required) {
      throw new Error(`${fieldLabel} is required and must be chosen from dropdown masters.`);
    }
    return { code: '', label: '', meta: {} };
  }
  const list = byType.get(`${moduleKey}::${masterType}`) || [];
  const found = list.find(
    (m) =>
      String(m.code || '').toUpperCase() === val.toUpperCase() ||
      String(m.label || '').toLowerCase() === val.toLowerCase()
  );
  if (!found) {
    throw new Error(`Invalid ${fieldLabel} '${val}'. Please select an active option from the ${fieldLabel} master dropdown.`);
  }
  return { code: found.code, label: found.label, meta: found.meta || {} };
};

const sanitizeBankJson = (raw) => {
  if (!raw || typeof raw !== 'object') return {};
  return {
    bank_name: String(raw.bank_name || '').trim(),
    ac_name: String(raw.ac_name || '').trim(),
    ac_no: String(raw.ac_no || '').trim(),
    branch_address: String(raw.branch_address || '').trim(),
    ifsc: String(raw.ifsc || '').trim().toUpperCase(),
    swift: String(raw.swift || '').trim().toUpperCase(),
  };
};

const sanitizeShippingList = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((s) => ({
      acc_name: String(s?.acc_name || '').trim(),
      address_1: String(s?.address_1 || '').trim(),
      address_2: String(s?.address_2 || '').trim(),
      city: String(s?.city || '').trim(),
      pincode: String(s?.pincode || '').trim(),
      state: String(s?.state || '').trim(),
      state_code: String(s?.state_code || '').trim(),
      country: String(s?.country || 'India').trim() || 'India',
    }))
    .filter((s) => s.acc_name || s.address_1 || s.city || s.pincode);
};

const computeAccountPartyKey = (account) => {
  if (account.client_id) {
    return normalizePartyKey({
      partyType: 'CLIENT',
      clientId: account.client_id,
      partyName: account.account_name,
    });
  }
  if (String(account.account_type || '').toUpperCase() === 'VENDOR') {
    return normalizePartyKey({
      partyType: 'VENDOR',
      partyName: account.account_name,
    });
  }
  return `ACCOUNT:${account.id}`;
};

const syncAccountOpeningsIdempotently = async ({
  db,
  shopId,
  account,
  summary,
  actor,
  maintainBillWise,
}) => {
  const newHash = computeOpeningIdempotencyHash({
    accountCode: account.account_code,
    effectiveBaseAmount: summary.opening_base_amount,
    effectiveDrCr: summary.opening_drcr,
    maintainBillWise,
    rows: summary.rows,
  });

  if (account.opening_posted_hash && account.opening_posted_hash === newHash) {
    return { openingPostedHash: newHash, skipped: true };
  }

  // 1. Accounting Party Opening Balance (idempotent upsert via UNIQUE(shop_id, party_key))
  const partyKey = computeAccountPartyKey(account);
  const signedOpeningBalance = computePartyOpeningSignedBalance({
    accountType: account.account_type,
    effectiveBaseAmount: summary.opening_base_amount,
    effectiveDrCr: summary.opening_drcr,
  });
  const accLedgerType = String(account.account_type || 'CLIENT').toUpperCase();
  const actorLabel = actor.name || actor.id || null;

  await db.query(
    `INSERT INTO accounting_party_openings (
      id, shop_id, party_key, party_type, client_id, party_name, opening_balance,
      updated_by, created_by_id, created_by_name, updated_by_id, updated_by_name, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$9,$10,NOW())
    ON CONFLICT (shop_id, party_key)
    DO UPDATE SET
      party_type = EXCLUDED.party_type,
      client_id = COALESCE(EXCLUDED.client_id, accounting_party_openings.client_id),
      party_name = EXCLUDED.party_name,
      opening_balance = EXCLUDED.opening_balance,
      updated_by = EXCLUDED.updated_by,
      updated_by_id = EXCLUDED.updated_by_id,
      updated_by_name = EXCLUDED.updated_by_name,
      updated_at = NOW()`,
    [
      crypto.randomUUID(),
      shopId,
      partyKey,
      accLedgerType,
      account.client_id || null,
      account.account_name,
      signedOpeningBalance,
      actorLabel,
      actor.id,
      actor.name,
    ]
  );

  // 2. Reconcile any prior linked-item stock opening txns before replacing rows
  const prevEntriesRes = await db.query(
    `SELECT id, linked_item_id, weight_value, pcs FROM shop_account_opening_entries WHERE shop_id = $1 AND account_id = $2`,
    [shopId, account.id]
  );
  const prevEntryMap = new Map((prevEntriesRes.rows || []).map((r) => [r.id, r]));

  for (const prev of prevEntriesRes.rows || []) {
    const txnId = `open-acc-${prev.id}`;
    const prevTxnRes = await db.query(
      `SELECT id, item_id, quantity FROM stock_transactions WHERE id = $1 AND shop_id = $2 LIMIT 1`,
      [txnId, shopId]
    );
    if (prevTxnRes.rowCount > 0) {
      const oldTxn = prevTxnRes.rows[0];
      const revertQty = Number(oldTxn.quantity || 0);
      await db.query(
        `UPDATE inventory_items
         SET current_stock = GREATEST(0, current_stock - $1), updated_at = NOW()
         WHERE id = $2 AND shop_id = $3`,
        [revertQty, oldTxn.item_id, shopId]
      );
      await db.query(`DELETE FROM stock_transactions WHERE id = $1 AND shop_id = $2`, [txnId, shopId]);
    }
  }

  await db.query(`DELETE FROM shop_account_opening_entries WHERE shop_id = $1 AND account_id = $2`, [
    shopId,
    account.id,
  ]);
  await db.query(
    `DELETE FROM stock_opening_ledger WHERE shop_id = $1 AND source_type = 'ACCOUNT_MASTER' AND source_id = $2`,
    [shopId, account.id]
  );

  for (let i = 0; i < (summary.rows || []).length; i++) {
    const row = summary.rows[i];
    const rowId = row.id && prevEntryMap.has(row.id) ? row.id : crypto.randomUUID();
    const postedRef = `ACC-OPEN-${account.account_code}`;

    // Verify optional linked inventory item belongs strictly to this shop_id
    let verifiedItemId = null;
    if (row.linked_item_id) {
      const itemRes = await db.query(
        `SELECT id, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [row.linked_item_id, shopId]
      );
      if (itemRes.rowCount === 0) {
        throw new Error(`Linked inventory item '${row.linked_item_id}' does not belong to this shop.`);
      }
      verifiedItemId = row.linked_item_id;
    }

    await db.query(
      `INSERT INTO shop_account_opening_entries (
        id, shop_id, account_id, row_order, entry_type, bill_no, ref_no, entry_date,
        currency, exchange_rate, amount, base_amount, drcr, weight_value, weight_unit,
        pcs, linked_item_id, remarks, posted_ledger_ref,
        created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$20,$21)`,
      [
        rowId,
        shopId,
        account.id,
        i + 1,
        row.entry_type,
        row.bill_no,
        row.ref_no,
        row.entry_date || null,
        row.currency,
        row.exchange_rate,
        row.amount,
        row.base_amount,
        row.drcr,
        row.weight_value,
        row.weight_unit,
        row.pcs,
        verifiedItemId,
        row.remarks,
        postedRef,
        actor.id,
        actor.name,
      ]
    );

    const hasStockComponent = row.weight_value > 0 || row.pcs > 0 || row.entry_type === 'STOCK_OPENING';
    if (hasStockComponent) {
      await db.query(
        `INSERT INTO stock_opening_ledger (
          id, shop_id, source_type, source_id, source_entry_id, account_id, account_code,
          party_name, item_id, ref_no, entry_date, drcr, weight_value, weight_unit, pcs,
          amount, currency, exchange_rate, base_amount, remarks,
          created_by_id, created_by_name, updated_by_id, updated_by_name
        ) VALUES ($1,$2,'ACCOUNT_MASTER',$3,$4,$3,$5,$6,$7,$8,COALESCE($9::date, CURRENT_DATE),$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$19,$20)
        ON CONFLICT (shop_id, source_type, source_entry_id) DO UPDATE SET
          account_code = EXCLUDED.account_code,
          party_name = EXCLUDED.party_name,
          item_id = EXCLUDED.item_id,
          ref_no = EXCLUDED.ref_no,
          entry_date = EXCLUDED.entry_date,
          drcr = EXCLUDED.drcr,
          weight_value = EXCLUDED.weight_value,
          weight_unit = EXCLUDED.weight_unit,
          pcs = EXCLUDED.pcs,
          amount = EXCLUDED.amount,
          currency = EXCLUDED.currency,
          exchange_rate = EXCLUDED.exchange_rate,
          base_amount = EXCLUDED.base_amount,
          remarks = EXCLUDED.remarks,
          updated_by_id = EXCLUDED.updated_by_id,
          updated_by_name = EXCLUDED.updated_by_name,
          updated_at = NOW()`,
        [
          crypto.randomUUID(),
          shopId,
          account.id,
          rowId,
          account.account_code,
          account.account_name,
          verifiedItemId,
          row.ref_no || row.bill_no || postedRef,
          row.entry_date || null,
          row.drcr,
          row.weight_value,
          row.weight_unit,
          row.pcs,
          row.amount,
          row.currency,
          row.exchange_rate,
          row.base_amount,
          row.remarks || `Account Master opening (${account.account_code})`,
          actor.id,
          actor.name,
        ]
      );
    }

    if (verifiedItemId && (row.weight_value > 0 || row.pcs > 0)) {
      const qtyDelta = row.weight_value > 0 ? row.weight_value : row.pcs;
      const txnId = `open-acc-${rowId}`;
      const unitPrice = qtyDelta > 0 ? Number((row.base_amount / qtyDelta).toFixed(2)) : 0;

      const updatedItem = await db.query(
        `UPDATE inventory_items
         SET current_stock = current_stock + $1,
             status = CASE
               WHEN (current_stock + $1) <= 0 THEN 'OUT_OF_STOCK'
               WHEN (current_stock + $1) <= COALESCE(minimum_stock, 0) THEN 'LOW_STOCK'
               ELSE 'IN_STOCK'
             END,
             updated_by_id = $4,
             updated_by_name = $5,
             updated_at = NOW()
         WHERE id = $2 AND shop_id = $3`,
        [qtyDelta, verifiedItemId, shopId, actor.id, actor.name]
      );
      if (updatedItem.rowCount > 0) {
        await db.query(
          `INSERT INTO stock_transactions (
            id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
            party_name, client_id, invoice_no, payment_method, origin_type, origin_ref,
            notes, created_by_id, created_by_name, updated_by_id, updated_by_name
          ) VALUES ($1,$2,$3,'ADJUSTMENT',$4,$5,$6,$7,$8,$9,'OPENING','OPENING',$10,$11,$12,$13,$12,$13)
          ON CONFLICT (id) DO UPDATE SET
            quantity = EXCLUDED.quantity,
            unit_price = EXCLUDED.unit_price,
            total_amount = EXCLUDED.total_amount,
            party_name = EXCLUDED.party_name,
            notes = EXCLUDED.notes,
            updated_by_id = EXCLUDED.updated_by_id,
            updated_by_name = EXCLUDED.updated_by_name`,
          [
            txnId,
            shopId,
            verifiedItemId,
            qtyDelta,
            unitPrice,
            row.base_amount,
            account.account_name,
            account.client_id || null,
            row.ref_no || row.bill_no || postedRef,
            account.account_code,
            row.remarks || `Account Master stock opening (${account.account_code})`,
            actor.id,
            actor.name,
          ]
        );
      }
    }
  }

  await db.query(
    `UPDATE shop_accounts SET opening_posted_hash = $1, opening_posted_at = NOW() WHERE id = $2 AND shop_id = $3`,
    [newHash, account.id, shopId]
  );

  return { openingPostedHash: newHash, skipped: false };
};

const buildFormOptionsPayload = async (shopId, user) => {
  const canSeeClientNames = isClientPiiAuthorized(user);

  const [{ nextSeq, nextCode }, suggestedClientCode, clientsRes, staffUsersRes, familyRes, itemsRes] =
    await Promise.all([
      generateNextAccountSeqAndCode(shopId),
      generateNextClientCode(shopId),
      query(
        `SELECT id, client_id, client_code, account_name, mobile, email, billing_city
         FROM shop_accounts
         WHERE shop_id = $1 AND (UPPER(account_type) = 'CLIENT' OR client_id IS NOT NULL)
         ORDER BY client_code ASC NULLS LAST, account_seq ASC`,
        [shopId]
      ),
      query(
        `SELECT id, user_id, full_name, designation, role, phone
         FROM users
         WHERE shop_id = $1 AND is_active = TRUE
         ORDER BY full_name ASC`,
        [shopId]
      ),
      query(
        `SELECT id, full_name, designation, department, phone
         FROM family_employees
         WHERE shop_id = $1
         ORDER BY full_name ASC`,
        [shopId]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT id, sku, name, category, unit, current_stock
         FROM inventory_items
         WHERE shop_id = $1
         ORDER BY name ASC
         LIMIT 500`,
        [shopId]
      ),
    ]);

  const clients = (clientsRes.rows || [])
    .filter((c) => c.client_id !== null && c.client_id !== undefined)
    .map((c) => ({
      id: c.client_id,
      account_id: c.id,
      client_code: c.client_code || `CL-${1000 + Number(c.client_id)}`,
      display_name: canSeeClientNames ? `${c.client_code} — ${c.account_name}` : c.client_code,
      full_name: canSeeClientNames ? c.account_name : c.client_code,
      city: c.billing_city || '',
      phone: canSeeClientNames ? c.mobile || '' : '',
      email: canSeeClientNames ? c.email || '' : '',
      is_masked: !canSeeClientNames,
    }));

  const employees = [];
  const seenNames = new Set();
  for (const u of staffUsersRes.rows || []) {
    const key = String(u.full_name || '').toLowerCase();
    seenNames.add(key);
    employees.push({
      id: u.id,
      full_name: u.full_name,
      user_id: u.user_id,
      designation: u.designation || u.role,
      phone: u.phone || '',
    });
  }
  for (const f of familyRes.rows || []) {
    const key = String(f.full_name || '').toLowerCase();
    if (seenNames.has(key)) continue;
    employees.push({
      id: `fam-${f.id}`,
      full_name: f.full_name,
      designation: f.designation || f.department || 'Staff',
      phone: f.phone || '',
    });
  }

  return {
    next_seq: nextSeq,
    next_account_code: nextCode,
    suggested_next_client_code: suggestedClientCode,
    can_view_client_names: canSeeClientNames,
    can_edit_account_code: canEditAccountCodePermission(user),
    clients,
    employees,
    inventory_items: itemsRes.rows || [],
  };
};

export const listAccounts = async (req, res, next) => {
  try {
    await ensureAccountsTables();
    const shopId = req.shopId;
    const canSeeClientNames = isClientPiiAuthorized(req.user);
    const { account_type, account_group, status, search, with_options } = req.query;

    const params = [shopId];
    const where = ['a.shop_id = $1'];

    if (account_type && account_type !== 'ALL') {
      params.push(String(account_type).toUpperCase());
      where.push(`UPPER(a.account_type) = $${params.length}`);
    }
    if (account_group && account_group !== 'ALL') {
      params.push(String(account_group).toUpperCase());
      where.push(`UPPER(a.account_group) = $${params.length}`);
    }
    if (status === 'ACTIVE') {
      where.push(`a.is_active = TRUE`);
    } else if (status === 'INACTIVE') {
      where.push(`a.is_active = FALSE`);
    }

    const [accRes, entriesRes, stockLedgerRes] = await Promise.all([
      query(
        `SELECT a.*
         FROM shop_accounts a
         WHERE ${where.join(' AND ')}
         ORDER BY a.account_seq DESC, a.created_at DESC`,
        params
      ),
      query(
        `SELECT * FROM shop_account_opening_entries WHERE shop_id = $1 ORDER BY row_order ASC`,
        [shopId]
      ),
      query(
        `SELECT l.*,
                a.account_type,
                a.client_id,
                a.client_code,
                i.sku AS item_sku,
                i.name AS item_name
         FROM stock_opening_ledger l
         LEFT JOIN shop_accounts a ON a.id = l.account_id AND a.shop_id = l.shop_id
         LEFT JOIN inventory_items i ON i.id = l.item_id AND i.shop_id = l.shop_id
         WHERE l.shop_id = $1
         ORDER BY l.created_at DESC
         LIMIT 200`,
        [shopId]
      ),
    ]);

    const entriesByAccount = new Map();
    for (const e of entriesRes.rows || []) {
      if (!entriesByAccount.has(e.account_id)) entriesByAccount.set(e.account_id, []);
      entriesByAccount.get(e.account_id).push(e);
    }

    const accUsageMap = await buildBulkAccountUsageMap(shopId, accRes.rows || []);

    let accounts = (accRes.rows || []).map((row) => {
      const usage = accUsageMap.get(String(row.id || '').trim());
      return maskAccountForRole(
        {
          ...row,
          opening_entries: entriesByAccount.get(row.id) || [],
          usage_count: usage ? usage.totalCount : 0,
          usage_breakdown: usage ? usage.breakdown : [],
          usage_summary: usage ? usage.summary : '',
        },
        canSeeClientNames
      );
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      accounts = accounts.filter((a) =>
        [
          a.account_code,
          a.account_name,
          a.client_code,
          a.account_group,
          a.account_type,
          a.gstin,
          a.mobile,
          a.billing_city,
          String(a.account_seq || ''),
        ]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(q))
      );
    }

    const stats = accounts.reduce(
      (acc, a) => {
        acc.total += 1;
        if (a.is_active !== false) acc.active += 1;
        const baseAmt = Number(a.opening_base_amount || 0);
        if (a.opening_drcr === 'Cr') acc.total_cr += baseAmt;
        else acc.total_dr += baseAmt;
        return acc;
      },
      { total: 0, active: 0, total_dr: 0, total_cr: 0 }
    );

    const stockOpeningLedger = (stockLedgerRes.rows || []).map((l) => {
      const isClientAcc = String(l.account_type || '').toUpperCase() === 'CLIENT' || Boolean(l.client_id);
      if (!canSeeClientNames && isClientAcc) {
        return {
          ...l,
          party_name: l.client_code || l.account_code || 'Protected Client',
        };
      }
      return l;
    });

    const form_options =
      with_options === '1' || with_options === 'true'
        ? await buildFormOptionsPayload(shopId, req.user)
        : undefined;

    res.json({
      success: true,
      can_view_client_names: canSeeClientNames,
      can_edit_account_code: canEditAccountCodePermission(req.user),
      stats,
      accounts: accounts.map((a) => redactCostingAndValuation(a, req.user)),
      stock_opening_ledger: stockOpeningLedger.map((l) => redactCostingAndValuation(l, req.user)),
      ...(form_options ? { form_options } : {}),
    });
  } catch (err) {
    next(err);
  }
};

export const getAccountFormOptions = async (req, res, next) => {
  try {
    await ensureAccountsTables();
    const payload = await buildFormOptionsPayload(req.shopId, req.user);
    res.json({ success: true, ...payload });
  } catch (err) {
    next(err);
  }
};

const fetchSingleAccountPayload = async (shopId, identifier, user, { clientOnly = false } = {}) => {
  const canSeeClientNames = isClientPiiAuthorized(user);
  const cleanId = String(identifier || '').trim();
  const isNumeric = /^\d+$/.test(cleanId);

  const accRes = await query(
    `SELECT a.*
     FROM shop_accounts a
     WHERE a.shop_id = $1
       AND (a.id = $2 ${isNumeric ? 'OR a.client_id = $3' : ''})
       ${clientOnly ? "AND (UPPER(a.account_type) = 'CLIENT' OR a.client_id IS NOT NULL)" : ''}
     LIMIT 1`,
    isNumeric ? [shopId, cleanId, Number(cleanId)] : [shopId, cleanId]
  );

  if (accRes.rowCount === 0) return null;
  const row = accRes.rows[0];

  const [entriesRes, stockLedgerRes] = await Promise.all([
    query(
      `SELECT * FROM shop_account_opening_entries WHERE shop_id = $1 AND account_id = $2 ORDER BY row_order ASC`,
      [shopId, row.id]
    ),
    query(
      `SELECT * FROM stock_opening_ledger WHERE shop_id = $1 AND account_id = $2 ORDER BY created_at DESC`,
      [shopId, row.id]
    ),
  ]);

  const account = maskAccountForRole(
    {
      ...row,
      opening_entries: entriesRes.rows || [],
    },
    canSeeClientNames
  );

  return {
    account,
    stock_opening_ledger: stockLedgerRes.rows || [],
  };
};

export const getAccountById = async (req, res, next) => {
  try {
    await ensureAccountsTables();
    const payload = await fetchSingleAccountPayload(req.shopId, req.params.id, req.user, {
      clientOnly: false,
    });
    if (!payload) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    res.json({ success: true, ...payload });
  } catch (err) {
    next(err);
  }
};

export const getClientAccountById = async (req, res, next) => {
  try {
    await ensureAccountsTables();
    const payload = await fetchSingleAccountPayload(req.shopId, req.params.id, req.user, {
      clientOnly: true,
    });
    if (!payload) {
      return res.status(404).json({ success: false, message: 'Client account not found in this shop.' });
    }
    res.json({ success: true, ...payload });
  } catch (err) {
    next(err);
  }
};

const saveAccountInternal = async (req, res, next, { forceClientScope = false } = {}) => {
  const client = await getClient();
  try {
    await ensureAccountsTables();
    await ensureAccountingTables();
    const shopId = req.shopId;
    const editingIdentifier = req.params.id ? String(req.params.id).trim() : null;
    const actor = getAuditActor(req);
    const body = req.body || {};

    if (forceClientScope && body.account_type && String(body.account_type).toUpperCase() !== 'CLIENT') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Client Directory endpoint only permits Client / Customer accounts.',
      });
    }

    await client.query('BEGIN');

    let existing = null;
    if (editingIdentifier) {
      const isNumeric = /^\d+$/.test(editingIdentifier);
      const exRes = await client.query(
        `SELECT * FROM shop_accounts
         WHERE shop_id = $1
           AND (id = $2 ${isNumeric ? 'OR client_id = $3' : ''})
         FOR UPDATE`,
        isNumeric ? [shopId, editingIdentifier, Number(editingIdentifier)] : [shopId, editingIdentifier]
      );
      if (exRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Account not found for this shop.' });
      }
      existing = exRes.rows[0];
      if (forceClientScope && String(existing.account_type || '').toUpperCase() !== 'CLIENT' && !existing.client_id) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Non-client ledger accounts must be edited inside Admin Panel Account Master.',
        });
      }
      const bdChk = checkBackdateEditWindow({
        user: req.user,
        recordDate: existing.as_of_date || existing.created_at,
      });
      if (!bdChk.allowed) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_EDIT_WINDOW',
          message: bdChk.reason,
        });
      }
      const targetLoc = body.location || existing.location;
      if (targetLoc && !checkLocationScope({ user: req.user, location: targetLoc })) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN_LOCATION_SCOPE',
          message: `Forbidden: Location '${targetLoc}' is outside your assigned location scope.`,
        });
      }
    }

    const accountName = String(body.account_name || body.full_name || '').trim();
    if (!accountName) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Account Name is required.' });
    }

    const masterMap = await loadMasterLookup(shopId, client.query.bind(client));

    let accountGroupResolved;
    let accountTypeResolved;
    let currencyResolved;
    let deptResolved;
    let locResolved;
    let priceTypeResolved;
    let stateResolved;

    try {
      accountGroupResolved = resolveMasterOption(
        masterMap,
        'accounting',
        'account_group',
        body.account_group || (forceClientScope ? 'SUNDRY_DEBTORS' : existing?.account_group),
        { required: true, fieldLabel: 'Account Group' }
      );
      accountTypeResolved = resolveMasterOption(
        masterMap,
        'accounting',
        'account_type',
        forceClientScope ? 'CLIENT' : (body.account_type || existing?.account_type),
        { required: true, fieldLabel: 'Account Type' }
      );
      currencyResolved = resolveMasterOption(
        masterMap,
        'accounting',
        'currency',
        body.currency || existing?.currency || 'INR',
        { required: true, fieldLabel: 'Currency' }
      );
      deptResolved = resolveMasterOption(masterMap, 'hr', 'department', body.department, {
        required: false,
        fieldLabel: 'Department',
      });
      locResolved = resolveMasterOption(
        masterMap,
        'inventory',
        'vault_location',
        body.location || existing?.location || 'MAIN_VAULT',
        { required: false, fieldLabel: 'Location' }
      );
      priceTypeResolved = resolveMasterOption(masterMap, 'accounting', 'price_type', body.price_type, {
        required: false,
        fieldLabel: 'Price Type',
      });
      stateResolved = resolveMasterOption(masterMap, 'accounting', 'indian_state', body.billing_state, {
        required: false,
        fieldLabel: 'Billing State',
      });
    } catch (masterErr) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: masterErr.message });
    }

    const canEditCode = canEditAccountCodePermission(req.user);
    const { nextSeq, nextCode } = await generateNextAccountSeqAndCode(shopId, client.query.bind(client));
    const requestedCode = String(body.account_code || '').trim().toUpperCase();

    let finalAccountCode;
    let finalAccountSeq;
    if (existing) {
      finalAccountSeq = existing.account_seq;
      if (requestedCode && requestedCode !== String(existing.account_code).toUpperCase()) {
        if (!canEditCode) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            message: 'Forbidden: Missing permission to modify auto-generated Account Code.',
          });
        }
        const dupCode = await client.query(
          `SELECT id FROM shop_accounts WHERE shop_id = $1 AND UPPER(account_code) = UPPER($2) AND id <> $3`,
          [shopId, requestedCode, existing.id]
        );
        if (dupCode.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Account Code '${requestedCode}' already exists in this shop.`,
          });
        }
        finalAccountCode = requestedCode;
      } else {
        finalAccountCode = existing.account_code;
      }
    } else {
      finalAccountSeq = nextSeq;
      if (requestedCode && requestedCode !== nextCode.toUpperCase()) {
        if (!canEditCode) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            message: 'Forbidden: Missing permission to override auto-generated Account Code.',
          });
        }
        const dupCode = await client.query(
          `SELECT id FROM shop_accounts WHERE shop_id = $1 AND UPPER(account_code) = UPPER($2)`,
          [shopId, requestedCode]
        );
        if (dupCode.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Account Code '${requestedCode}' already exists in this shop.`,
          });
        }
        finalAccountCode = requestedCode;
      } else {
        finalAccountCode = nextCode;
      }
    }

    const isClientAccount = accountTypeResolved.code === 'CLIENT';
    let resolvedClientId = existing?.client_id
      ? Number(existing.client_id)
      : body.client_id
        ? Number(body.client_id)
        : null;
    let resolvedClientCode = String(body.client_code || existing?.client_code || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '-');

    if (isClientAccount) {
      if (resolvedClientCode) {
        const dupClientCode = await client.query(
          `SELECT id FROM shop_accounts
           WHERE shop_id = $1 AND UPPER(COALESCE(client_code, '')) = UPPER($2)
             ${existing ? 'AND id <> $3' : ''}`,
          existing ? [shopId, resolvedClientCode, existing.id] : [shopId, resolvedClientCode]
        );
        if (dupClientCode.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: `Client Code '${resolvedClientCode}' is already assigned to another client in this shop.`,
          });
        }
      } else {
        resolvedClientCode = await generateNextClientCode(shopId, client.query.bind(client));
      }
      if (!resolvedClientId) {
        resolvedClientId = await allocateNextClientIntegerId(client.query.bind(client));
      }
    } else if (resolvedClientId) {
      const custRes = await client.query(
        `SELECT id, client_code FROM shop_accounts WHERE client_id = $1 AND shop_id = $2 LIMIT 1`,
        [resolvedClientId, shopId]
      );
      if (custRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Selected client link does not belong to this shop.' });
      }
      resolvedClientCode = custRes.rows[0].client_code || resolvedClientCode;
    } else if (resolvedClientCode) {
      const byCodeRes = await client.query(
        `SELECT client_id, client_code FROM shop_accounts
         WHERE shop_id = $1 AND UPPER(COALESCE(client_code, '')) = UPPER($2) AND client_id IS NOT NULL
         LIMIT 1`,
        [shopId, resolvedClientCode]
      );
      if (byCodeRes.rowCount > 0) {
        resolvedClientId = byCodeRes.rows[0].client_id;
        resolvedClientCode = byCodeRes.rows[0].client_code;
      }
    }

    const cleanLoginId = String(body.login_id ?? body.user_id ?? existing?.login_id ?? '').trim() || null;
    if (isClientAccount && cleanLoginId) {
      const dupLogin = await client.query(
        `SELECT id FROM shop_accounts
         WHERE shop_id = $1
           AND UPPER(account_type) = 'CLIENT'
           AND (LOWER(COALESCE(login_id, '')) = LOWER($2) OR LOWER(COALESCE(email, '')) = LOWER($2))
           ${existing ? 'AND id <> $3' : ''}`,
        existing ? [shopId, cleanLoginId, existing.id] : [shopId, cleanLoginId]
      );
      if (dupLogin.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          message: `Client Portal Login '${cleanLoginId}' is already assigned to another client in this shop.`,
        });
      }
    }

    const rawPortalPassword = String(body.portal_password ?? body.password ?? '').trim();
    let nextPasswordHash = existing?.password_hash || null;
    if (body.clear_portal_password) {
      nextPasswordHash = null;
    } else if (rawPortalPassword) {
      if (rawPortalPassword.length < 4) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Client Portal Password must be at least 4 characters.',
        });
      }
      nextPasswordHash = hashPortalPassword(rawPortalPassword);
    }

    const resolvedPreference = String(body.preference ?? existing?.preference ?? '').trim() || null;
    const resolvedClientSource =
      String(body.client_source || existing?.client_source || (forceClientScope ? 'OFFLINE' : 'ACCOUNT_MASTER'))
        .trim()
        .toUpperCase();
    const resolvedEmail = String(body.email || '').trim().toLowerCase();
    const resolvedMobile = String(body.mobile || body.phone || '').trim();
    const resolvedCity = String(body.billing_city ?? body.city ?? '').trim();

    const maintainBillWise = Boolean(body.maintain_bill_wise);
    const summary = computeOpeningSummary({
      openingAmount: body.opening_amount,
      exchangeRate: body.opening_exchange_rate ?? currencyResolved.meta?.exchange_rate ?? 1,
      openingDrCr: body.opening_drcr || 'Dr',
      maintainBillWise,
      openingEntries: body.opening_entries || [],
      currency: currencyResolved.code,
    });

    const billingStateCode =
      String(body.billing_state_code || stateResolved.meta?.state_code || '').trim();

    const bankPrimary = sanitizeBankJson(body.bank_primary);
    const bankSecondary = sanitizeBankJson(body.bank_secondary);
    const sameAsBilling = body.same_as_billing !== undefined ? Boolean(body.same_as_billing) : true;
    const shippingList = sameAsBilling ? [] : sanitizeShippingList(body.shipping_addresses);

    const recordId = existing ? existing.id : crypto.randomUUID();
    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : true;

    let savedRow;
    if (existing) {
      const upd = await client.query(
        `UPDATE shop_accounts SET
          account_code = $1,
          account_name = $2,
          account_group = $3,
          account_type = $4,
          department = $5,
          currency = $6,
          location = $7,
          stamp = $8,
          as_of_date = COALESCE($9::date, as_of_date),
          close_date = $10::date,
          is_active = $11,
          dp_qty_enabled = $12,
          client_id = $13,
          client_code = $14,
          employee_id = $15,
          more_employee_details = $16,
          login_id = $17,
          password_hash = $73,
          preference = $74,
          client_source = $75,
          opening_amount = $18,
          opening_exchange_rate = $19,
          opening_base_amount = $20,
          opening_drcr = $21,
          maintain_bill_wise = $22,
          billing_acc_name = $23,
          billing_address_1 = $24,
          billing_address_2 = $25,
          billing_city = $26,
          billing_pincode = $27,
          billing_state = $28,
          billing_state_code = $29,
          billing_country = $30,
          mobile = $31,
          contact_no = $32,
          fax = $33,
          email = $34,
          web = $35,
          same_as_billing = $36,
          shipping_addresses = $37::jsonb,
          contact_person = $38,
          gstin = $39,
          pan_no = $40,
          iec_code = $41,
          uid_no = $42,
          other_1 = $43,
          other_2 = $44,
          other_3 = $45,
          remarks = $46,
          price_type = $47,
          tds_applicable = $48,
          tds_percent = $49,
          tcs_applicable = $50,
          tcs_percent = $51,
          discount_percent = $52,
          credit_days = $53,
          no_of_inst = $54,
          credit_limit = $55,
          dob = $56::date,
          target_amount = $57,
          tax_percent = $58,
          rate_preference = $59,
          margin_percent = $60,
          salesman_name = $61,
          comm1_percent = $62,
          comm2_percent = $63,
          bank_primary = $64::jsonb,
          bank_secondary = $65::jsonb,
          attachment_url = $66,
          attachment_file_id = $67,
          attachment_driver = $68,
          updated_by_id = $69,
          updated_by_name = $70,
          updated_at = NOW()
        WHERE id = $71 AND shop_id = $72
        RETURNING *`,
        [
          finalAccountCode,
          accountName,
          accountGroupResolved.code,
          accountTypeResolved.code,
          deptResolved.code || null,
          currencyResolved.code,
          locResolved.code || 'MAIN_VAULT',
          String(body.stamp || '').trim(),
          body.as_of_date || null,
          body.close_date || null,
          isActive,
          Boolean(body.dp_qty_enabled),
          resolvedClientId,
          resolvedClientCode || null,
          String(body.employee_id || '').trim() || null,
          Boolean(body.more_employee_details),
          cleanLoginId,
          summary.opening_amount,
          summary.opening_exchange_rate,
          summary.opening_base_amount,
          summary.opening_drcr,
          maintainBillWise,
          String(body.billing_acc_name || accountName).trim(),
          String(body.billing_address_1 || '').trim(),
          String(body.billing_address_2 || '').trim(),
          resolvedCity,
          String(body.billing_pincode || '').trim(),
          stateResolved.code || String(body.billing_state || '').trim(),
          billingStateCode,
          String(body.billing_country || 'India').trim(),
          resolvedMobile,
          String(body.contact_no || '').trim(),
          String(body.fax || '').trim(),
          resolvedEmail,
          String(body.web || '').trim(),
          sameAsBilling,
          JSON.stringify(shippingList),
          String(body.contact_person || '').trim(),
          String(body.gstin || '').trim().toUpperCase(),
          String(body.pan_no || '').trim().toUpperCase(),
          String(body.iec_code || '').trim().toUpperCase(),
          String(body.uid_no || '').trim(),
          String(body.other_1 || '').trim(),
          String(body.other_2 || '').trim(),
          String(body.other_3 || '').trim(),
          String(body.remarks || '').trim(),
          priceTypeResolved.code || null,
          Boolean(body.tds_applicable),
          Number(body.tds_percent || 0),
          Boolean(body.tcs_applicable),
          Number(body.tcs_percent || 0),
          Number(body.discount_percent || 0),
          Math.max(0, Math.round(Number(body.credit_days || 0))),
          Math.max(0, Math.round(Number(body.no_of_inst || 0))),
          Number(body.credit_limit || 0),
          body.dob || null,
          Number(body.target_amount || 0),
          Number(body.tax_percent || 0),
          String(body.rate_preference || 'PRICE_ON_SALE').toUpperCase(),
          Number(body.margin_percent || 0),
          String(body.salesman_name || '').trim(),
          Number(body.comm1_percent || 0),
          Number(body.comm2_percent || 0),
          JSON.stringify(bankPrimary),
          JSON.stringify(bankSecondary),
          String(body.attachment_url || '').trim() || null,
          String(body.attachment_file_id || '').trim() || null,
          String(body.attachment_driver || '').trim() || null,
          actor.id,
          actor.name,
          existing.id,
          shopId,
          nextPasswordHash,
          resolvedPreference,
          resolvedClientSource,
        ]
      );
      savedRow = upd.rows[0];
    } else {
      const ins = await client.query(
        `INSERT INTO shop_accounts (
          id, shop_id, account_seq, account_code, account_name, account_group, account_type,
          department, currency, location, stamp, as_of_date, close_date, is_active, dp_qty_enabled,
          client_id, client_code, employee_id, more_employee_details, login_id,
          opening_amount, opening_exchange_rate, opening_base_amount, opening_drcr, maintain_bill_wise,
          billing_acc_name, billing_address_1, billing_address_2, billing_city, billing_pincode,
          billing_state, billing_state_code, billing_country, mobile, contact_no, fax, email, web,
          same_as_billing, shipping_addresses, contact_person, gstin, pan_no, iec_code, uid_no,
          other_1, other_2, other_3, remarks, price_type,
          tds_applicable, tds_percent, tcs_applicable, tcs_percent,
          discount_percent, credit_days, no_of_inst, credit_limit, dob, target_amount, tax_percent,
          rate_preference, margin_percent, salesman_name, comm1_percent, comm2_percent,
          bank_primary, bank_secondary, attachment_url, attachment_file_id, attachment_driver,
          created_by_id, created_by_name, updated_by_id, updated_by_name,
          password_hash, preference, client_source
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,
          $8,$9,$10,$11,COALESCE($12::date, CURRENT_DATE),$13::date,$14,$15,
          $16,$17,$18,$19,$20,
          $21,$22,$23,$24,$25,
          $26,$27,$28,$29,$30,
          $31,$32,$33,$34,$35,$36,$37,$38,
          $39,$40::jsonb,$41,$42,$43,$44,$45,
          $46,$47,$48,$49,$50,
          $51,$52,$53,$54,
          $55,$56,$57,$58,$59::date,$60,$61,
          $62,$63,$64,$65,$66,
          $67::jsonb,$68::jsonb,$69,$70,$71,
          $72,$73,$72,$73,
          $74,$75,$76
        )
        RETURNING *`,
        [
          recordId,
          shopId,
          finalAccountSeq,
          finalAccountCode,
          accountName,
          accountGroupResolved.code,
          accountTypeResolved.code,
          deptResolved.code || null,
          currencyResolved.code,
          locResolved.code || 'MAIN_VAULT',
          String(body.stamp || '').trim(),
          body.as_of_date || null,
          body.close_date || null,
          isActive,
          Boolean(body.dp_qty_enabled),
          resolvedClientId,
          resolvedClientCode || null,
          String(body.employee_id || '').trim() || null,
          Boolean(body.more_employee_details),
          cleanLoginId,
          summary.opening_amount,
          summary.opening_exchange_rate,
          summary.opening_base_amount,
          summary.opening_drcr,
          maintainBillWise,
          String(body.billing_acc_name || accountName).trim(),
          String(body.billing_address_1 || '').trim(),
          String(body.billing_address_2 || '').trim(),
          resolvedCity,
          String(body.billing_pincode || '').trim(),
          stateResolved.code || String(body.billing_state || '').trim(),
          billingStateCode,
          String(body.billing_country || 'India').trim(),
          resolvedMobile,
          String(body.contact_no || '').trim(),
          String(body.fax || '').trim(),
          resolvedEmail,
          String(body.web || '').trim(),
          sameAsBilling,
          JSON.stringify(shippingList),
          String(body.contact_person || '').trim(),
          String(body.gstin || '').trim().toUpperCase(),
          String(body.pan_no || '').trim().toUpperCase(),
          String(body.iec_code || '').trim().toUpperCase(),
          String(body.uid_no || '').trim(),
          String(body.other_1 || '').trim(),
          String(body.other_2 || '').trim(),
          String(body.other_3 || '').trim(),
          String(body.remarks || '').trim(),
          priceTypeResolved.code || null,
          Boolean(body.tds_applicable),
          Number(body.tds_percent || 0),
          Boolean(body.tcs_applicable),
          Number(body.tcs_percent || 0),
          Number(body.discount_percent || 0),
          Math.max(0, Math.round(Number(body.credit_days || 0))),
          Math.max(0, Math.round(Number(body.no_of_inst || 0))),
          Number(body.credit_limit || 0),
          body.dob || null,
          Number(body.target_amount || 0),
          Number(body.tax_percent || 0),
          String(body.rate_preference || 'PRICE_ON_SALE').toUpperCase(),
          Number(body.margin_percent || 0),
          String(body.salesman_name || '').trim(),
          Number(body.comm1_percent || 0),
          Number(body.comm2_percent || 0),
          JSON.stringify(bankPrimary),
          JSON.stringify(bankSecondary),
          String(body.attachment_url || '').trim() || null,
          String(body.attachment_file_id || '').trim() || null,
          String(body.attachment_driver || '').trim() || null,
          actor.id,
          actor.name,
          nextPasswordHash,
          resolvedPreference,
          resolvedClientSource,
        ]
      );
      savedRow = ins.rows[0];
    }

    if (isClientAccount && resolvedClientId) {
      await client
        .query(
          `UPDATE production_sku_boms SET assigned_client_code = $1, assigned_client_name = $2
           WHERE shop_id = $3 AND assigned_client_id = $4`,
          [resolvedClientCode, accountName, shopId, resolvedClientId]
        )
        .catch(() => {});
      await client
        .query(
          `UPDATE inventory_items SET assigned_client_code = $1, assigned_client_name = $2
           WHERE shop_id = $3 AND assigned_client_id = $4`,
          [resolvedClientCode, accountName, shopId, resolvedClientId]
        )
        .catch(() => {});
      await client
        .query(
          `UPDATE production_orders SET client_code = $1, client_name = $2
           WHERE shop_id = $3 AND client_id = $4`,
          [resolvedClientCode, accountName, shopId, resolvedClientId]
        )
        .catch(() => {});
      await client
        .query(
          `UPDATE production_jobs SET client_code = $1, client_name = $2
           WHERE shop_id = $3 AND client_id = $4`,
          [resolvedClientCode, accountName, shopId, resolvedClientId]
        )
        .catch(() => {});
    }

    const postingResult = await syncAccountOpeningsIdempotently({
      db: client,
      shopId,
      account: savedRow,
      summary,
      actor,
      maintainBillWise,
    });

    const entriesRes = await client.query(
      `SELECT * FROM shop_account_opening_entries WHERE shop_id = $1 AND account_id = $2 ORDER BY row_order ASC`,
      [shopId, savedRow.id]
    );

    await client.query('COMMIT');

    const canSeeClientNames = isClientPiiAuthorized(req.user);
    const maskedOut = maskAccountForRole(
      {
        ...savedRow,
        opening_posted_hash: postingResult.openingPostedHash,
        opening_entries: entriesRes.rows || [],
      },
      canSeeClientNames
    );

    res.status(existing ? 200 : 201).json({
      success: true,
      message: existing
        ? `Account '${savedRow.account_code}' updated.`
        : `Account '${savedRow.account_code}' created.`,
      idempotent_skipped: postingResult.skipped,
      account: maskedOut,
    });
  } catch (err) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

export const saveAccount = (req, res, next) => saveAccountInternal(req, res, next, { forceClientScope: false });
export const saveClientAccount = (req, res, next) => saveAccountInternal(req, res, next, { forceClientScope: true });

export const duplicateAccount = async (req, res, next) => {
  try {
    await ensureAccountsTables();
    const shopId = req.shopId;
    const { id } = req.params;
    const actor = getAuditActor(req);

    const srcRes = await query(`SELECT * FROM shop_accounts WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (srcRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Source account not found.' });
    }
    const src = srcRes.rows[0];
    const { nextSeq, nextCode } = await generateNextAccountSeqAndCode(shopId);
    const newId = crypto.randomUUID();
    const isClientSrc = String(src.account_type || '').toUpperCase() === 'CLIENT';
    const nextClientId = isClientSrc ? await allocateNextClientIntegerId() : null;
    const nextClientCode = isClientSrc ? await generateNextClientCode(shopId) : null;

    const dupName = `${src.account_name} (Copy)`;
    const ins = await query(
      `INSERT INTO shop_accounts (
        id, shop_id, account_seq, account_code, account_name, account_group, account_type,
        department, currency, location, stamp, as_of_date, is_active, dp_qty_enabled,
        client_id, client_code, employee_id, more_employee_details,
        opening_amount, opening_exchange_rate, opening_base_amount, opening_drcr, maintain_bill_wise,
        billing_acc_name, billing_address_1, billing_address_2, billing_city, billing_pincode,
        billing_state, billing_state_code, billing_country, mobile, contact_no, fax, email, web,
        same_as_billing, shipping_addresses, contact_person, gstin, pan_no, iec_code, uid_no,
        other_1, other_2, other_3, remarks, price_type,
        tds_applicable, tds_percent, tcs_applicable, tcs_percent,
        discount_percent, credit_days, no_of_inst, credit_limit, target_amount, tax_percent,
        rate_preference, margin_percent, salesman_name, comm1_percent, comm2_percent,
        bank_primary, bank_secondary, preference, client_source,
        created_by_id, created_by_name, updated_by_id, updated_by_name
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,
        $8,$9,$10,$11,CURRENT_DATE,TRUE,$12,
        $13,$14,$15,$16,
        0,$17,0,$18,FALSE,
        $19,$20,$21,$22,$23,
        $24,$25,$26,$27,$28,$29,$30,$31,
        $32,$33::jsonb,$34,$35,$36,$37,$38,
        $39,$40,$41,$42,$43,
        $44,$45,$46,$47,
        $48,$49,$50,$51,$52,$53,
        $54,$55,$56,$57,$58,
        $59::jsonb,$60::jsonb,$61,$62,
        $63,$64,$63,$64
      ) RETURNING *`,
      [
        newId,
        shopId,
        nextSeq,
        nextCode,
        dupName,
        src.account_group,
        src.account_type,
        src.department,
        src.currency || 'INR',
        src.location || 'MAIN_VAULT',
        src.stamp,
        Boolean(src.dp_qty_enabled),
        nextClientId,
        nextClientCode,
        src.employee_id,
        Boolean(src.more_employee_details),
        Number(src.opening_exchange_rate || 1),
        src.opening_drcr || 'Dr',
        dupName,
        src.billing_address_1,
        src.billing_address_2,
        src.billing_city,
        src.billing_pincode,
        src.billing_state,
        src.billing_state_code,
        src.billing_country || 'India',
        src.mobile,
        src.contact_no,
        src.fax,
        src.email,
        src.web,
        src.same_as_billing !== false,
        JSON.stringify(src.shipping_addresses || []),
        src.contact_person,
        src.gstin,
        src.pan_no,
        src.iec_code,
        src.uid_no,
        src.other_1,
        src.other_2,
        src.other_3,
        src.remarks,
        src.price_type,
        Boolean(src.tds_applicable),
        Number(src.tds_percent || 0),
        Boolean(src.tcs_applicable),
        Number(src.tcs_percent || 0),
        Number(src.discount_percent || 0),
        Number(src.credit_days || 0),
        Number(src.no_of_inst || 0),
        Number(src.credit_limit || 0),
        Number(src.target_amount || 0),
        Number(src.tax_percent || 0),
        src.rate_preference || 'PRICE_ON_SALE',
        Number(src.margin_percent || 0),
        src.salesman_name,
        Number(src.comm1_percent || 0),
        Number(src.comm2_percent || 0),
        JSON.stringify(src.bank_primary || {}),
        JSON.stringify(src.bank_secondary || {}),
        src.preference || null,
        src.client_source || 'OFFLINE',
        actor.id,
        actor.name,
      ]
    );

    const canSeeClientNames = isClientPiiAuthorized(req.user);
    res.status(201).json({
      success: true,
      message: `Duplicated account to '${nextCode}'.`,
      account: maskAccountForRole({ ...ins.rows[0], opening_entries: [] }, canSeeClientNames),
    });
  } catch (err) {
    next(err);
  }
};

const deleteAccountInternal = async (req, res, next, { clientOnly = false } = {}) => {
  let client = null;
  try {
    await ensureAccountsTables();
    const shopId = req.shopId;
    const rawId = String(req.params.id || '').trim();
    const isNumeric = /^\d+$/.test(rawId);

    const lookupRes = await query(
      `SELECT * FROM shop_accounts
       WHERE shop_id = $1
         AND (id = $2 ${isNumeric ? 'OR client_id = $3' : ''})
       LIMIT 1`,
      isNumeric ? [shopId, rawId, Number(rawId)] : [shopId, rawId]
    );
    if (lookupRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    const targetAcc = lookupRes.rows[0];
    if (clientOnly && String(targetAcc.account_type || '').toUpperCase() !== 'CLIENT' && !targetAcc.client_id) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only Client accounts may be removed from Client Directory.',
      });
    }
    const bdChkDel = checkBackdateEditWindow({
      user: req.user,
      recordDate: targetAcc.as_of_date || targetAcc.created_at,
    });
    if (!bdChkDel.allowed) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_EDIT_WINDOW',
        message: bdChkDel.reason,
      });
    }

    // Hard referential-integrity guard: NEVER allow deletion if referenced (even for ADMIN / SHOP_ADMIN; no force bypass)
    const usage = await checkAccountMasterUsageBreakdown({ shopId, account: targetAcc });
    if (usage.inUse) {
      return res.status(409).json({
        success: false,
        in_use: true,
        usage_count: usage.totalCount,
        usage_breakdown: usage.breakdown,
        usage_summary: usage.summary,
        message: usage.message,
      });
    }

    client = await getClient();
    await client.query('BEGIN');
    const accRes = await client.query(
      `SELECT * FROM shop_accounts WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [targetAcc.id, shopId]
    );
    if (accRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    const acc = accRes.rows[0];
    const id = acc.id;

    // Check if account is linked to stock opening txns or accounting activity
    const entriesRes = await client.query(
      `SELECT id FROM shop_account_opening_entries WHERE shop_id = $1 AND account_id = $2`,
      [shopId, id]
    );
    for (const row of entriesRes.rows || []) {
      const txnId = `open-acc-${row.id}`;
      const prevTxnRes = await client.query(
        `SELECT id, item_id, quantity FROM stock_transactions WHERE id = $1 AND shop_id = $2`,
        [txnId, shopId]
      );
      if (prevTxnRes.rowCount > 0) {
        const oldTxn = prevTxnRes.rows[0];
        await client.query(
          `UPDATE inventory_items SET current_stock = GREATEST(0, current_stock - $1), updated_at = NOW() WHERE id = $2 AND shop_id = $3`,
          [Number(oldTxn.quantity || 0), oldTxn.item_id, shopId]
        );
        await client.query(`DELETE FROM stock_transactions WHERE id = $1 AND shop_id = $2`, [txnId, shopId]);
      }
    }

    const partyKey = computeAccountPartyKey(acc);
    await client.query(`DELETE FROM stock_opening_ledger WHERE shop_id = $1 AND account_id = $2`, [shopId, id]);
    if (partyKey.startsWith('ACCOUNT:')) {
      await client.query(`DELETE FROM accounting_party_openings WHERE shop_id = $1 AND party_key = $2`, [
        shopId,
        partyKey,
      ]);
    } else {
      await client.query(
        `UPDATE accounting_party_openings SET opening_balance = 0, updated_at = NOW() WHERE shop_id = $1 AND party_key = $2`,
        [shopId, partyKey]
      );
    }
    await client.query(`DELETE FROM shop_accounts WHERE id = $1 AND shop_id = $2`, [id, shopId]);

    await client.query('COMMIT');
    res.json({ success: true, message: `Deleted account '${acc.account_code}'.` });
  } catch (err) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

export const deleteAccount = (req, res, next) => deleteAccountInternal(req, res, next, { clientOnly: false });
export const deleteClientAccount = (req, res, next) => deleteAccountInternal(req, res, next, { clientOnly: true });
