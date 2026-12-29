import crypto from 'node:crypto';
import { getClient, query } from '../../database/db.js';
import { ensureMastersTables, ensureShopMastersSeeded } from '../masters/mastersController.js';
import {
  allocateNextClientIntegerId,
  ensureCanonicalAccountsSchema,
  generateNextAccountSeqAndCode,
  generateNextClientCode,
} from '../accounts/accountsSchema.js';
import { ensureSkuBomTables } from '../inventory/skuBomController.js';
import { ensureInventoryOpsTables } from '../inventory/inventoryOpsController.js';
import { ensurePurchaseVoucherTables } from '../transactions/purchaseVoucherController.js';
import { ensureApprovalMemoTables } from '../inventory/approvalMemoController.js';
import { ensureProductionTables } from '../production/productionController.js';
import { ensureAccountingTables } from '../accounting/accountingController.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';
import { isClientPiiAuthorized, maskClientNameForRole } from '../../utils/clientMasking.js';
import { checkLocationScope, redactCostingAndValuation } from '../../config/modulePermissionsConfig.js';
import {
  buildCsvBuffer,
  buildXlsxBuffer,
  buildZipArchive,
  indexToColLetters,
  parseTabularFile,
} from '../../utils/spreadsheetEngine.js';
import {
  buildErrorRowsCsvText,
  DATA_MIGRATION_MODULES,
  getMigrationModuleSpec,
  validateMigrationDataset,
} from '../../utils/dataMigrationSpec.js';

let dataMigrationTablesEnsured = false;
let dataMigrationEnsurePromise = null;

export const ensureDataMigrationTables = async () => {
  if (dataMigrationTablesEnsured) return;
  if (!dataMigrationEnsurePromise) {
    dataMigrationEnsurePromise = (async () => {
      try {
        await Promise.all([
          ensureMastersTables(),
          ensureCanonicalAccountsSchema(),
          ensureSkuBomTables(),
          ensureInventoryOpsTables(),
          ensurePurchaseVoucherTables(),
          ensureApprovalMemoTables(),
          ensureProductionTables(),
          ensureAccountingTables(),
        ]);

        await query(`
          CREATE TABLE IF NOT EXISTS data_import_jobs (
            id VARCHAR(36) PRIMARY KEY,
            shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
            module_key VARCHAR(60) NOT NULL,
            file_name VARCHAR(255) NOT NULL,
            file_format VARCHAR(20) DEFAULT 'xlsx',
            duplicate_mode VARCHAR(20) NOT NULL DEFAULT 'SKIP',
            total_rows INTEGER DEFAULT 0,
            inserted_count INTEGER DEFAULT 0,
            updated_count INTEGER DEFAULT 0,
            skipped_count INTEGER DEFAULT 0,
            failed_count INTEGER DEFAULT 0,
            status VARCHAR(30) DEFAULT 'COMPLETED',
            error_summary JSONB DEFAULT '[]'::jsonb,
            created_by_id VARCHAR(60),
            created_by_name VARCHAR(180),
            updated_by_id VARCHAR(60),
            updated_by_name VARCHAR(180),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
          )
        `);
        await query(
          `CREATE INDEX IF NOT EXISTS idx_data_import_jobs_shop_date ON data_import_jobs (shop_id, created_at DESC)`
        );
        await ensureAuditColumnsForTables(['data_import_jobs']);
        dataMigrationTablesEnsured = true;
      } finally {
        dataMigrationEnsurePromise = null;
      }
    })();
  }
  await dataMigrationEnsurePromise;
};

const loadShopMasterSets = async (shopId, dbQuery = query) => {
  await ensureShopMastersSeeded(shopId);
  const res = await dbQuery(
    `SELECT module_key, master_type, code, label
     FROM shop_masters
     WHERE shop_id = $1 AND is_active = TRUE
     ORDER BY module_key ASC, master_type ASC, sort_order ASC, code ASC`,
    [shopId]
  );
  const sets = {};
  for (const r of res.rows || []) {
    const key = `${r.module_key}:${r.master_type}`;
    if (!sets[key]) sets[key] = [];
    sets[key].push({ code: r.code, label: r.label });
  }
  return sets;
};

const loadExistingKeysForModule = async (shopId, moduleKey, dbQuery = query) => {
  if (moduleKey === 'accounts') {
    const res = await dbQuery(
      `SELECT id, account_code, client_code, account_name, account_type
       FROM shop_accounts
       WHERE shop_id = $1`,
      [shopId]
    );
    const primarySet = new Set();
    const clientCodeSet = new Set();
    const accountComboSet = new Set();
    for (const r of res.rows || []) {
      if (r.account_code) primarySet.add(String(r.account_code).toUpperCase().trim());
      if (r.client_code) clientCodeSet.add(String(r.client_code).toUpperCase().trim());
      if (r.account_name && r.account_type) {
        accountComboSet.add(
          `${String(r.account_name).toUpperCase().trim()}|${String(r.account_type).toUpperCase().trim()}`
        );
      }
    }
    return { primarySet, clientCodeSet, accountComboSet };
  }

  if (moduleKey === 'sku_bom') {
    const [bomRes, accRes] = await Promise.all([
      dbQuery(`SELECT sku FROM production_sku_boms WHERE shop_id = $1`, [shopId]),
      dbQuery(
        `SELECT client_code FROM shop_accounts WHERE shop_id = $1 AND client_code IS NOT NULL`,
        [shopId]
      ),
    ]);
    return {
      primarySet: new Set((bomRes.rows || []).map((r) => String(r.sku).toUpperCase().trim())),
      clientCodeSet: new Set((accRes.rows || []).map((r) => String(r.client_code).toUpperCase().trim())),
    };
  }

  if (['stones', 'jewellery', 'metals', 'tools'].includes(moduleKey)) {
    const [invRes, accRes] = await Promise.all([
      dbQuery(`SELECT sku FROM inventory_items WHERE shop_id = $1`, [shopId]),
      dbQuery(
        `SELECT client_code FROM shop_accounts WHERE shop_id = $1 AND client_code IS NOT NULL`,
        [shopId]
      ),
    ]);
    return {
      primarySet: new Set((invRes.rows || []).map((r) => String(r.sku).toUpperCase().trim())),
      clientCodeSet: new Set((accRes.rows || []).map((r) => String(r.client_code).toUpperCase().trim())),
    };
  }

  return {};
};

const parseFileFromRequest = (req) => {
  if (req.file && req.file.buffer) {
    return {
      buffer: req.file.buffer,
      filename: req.file.originalname || 'upload.xlsx',
      mimeType: req.file.mimetype || '',
    };
  }
  const { filename = 'upload.xlsx', contentBase64 = '', mimeType = '' } = req.body || {};
  if (!contentBase64) {
    return null;
  }
  const cleanB64 = String(contentBase64).replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(cleanB64, 'base64');
  return { buffer, filename, mimeType };
};

const parsePurityFactorLocal = (purityStr = '') => {
  const s = String(purityStr || '');
  const paren = s.match(/\((\d{3})\)/);
  if (paren) return Number(paren[1]) / 1000;
  const kMatch = s.match(/(\d+(?:\.\d+)?)\s*K/i);
  if (kMatch) return Math.min(1, Number(kMatch[1]) / 24);
  const numMatch = s.match(/(\d{3})/);
  if (numMatch && Number(numMatch[1]) <= 999) return Number(numMatch[1]) / 1000;
  return 0.916;
};

const parseCompactStoneBomRefs = (raw) => {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const arr = JSON.parse(str);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }
  return str
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((seg) => {
      const [stone_sku = '', shape = '', pcsRaw = '0', ctRaw = '0', rateRaw = '0', settingType = ''] = seg
        .split('|')
        .map((p) => p.trim());
      const pcs = Number(pcsRaw) || 0;
      const total_ct = Number(ctRaw) || 0;
      const setting_rate = Number(rateRaw) || 0;
      return {
        stone_sku,
        stone_name: stone_sku,
        shape,
        pcs,
        wt_per_pcs: pcs > 0 ? Number((total_ct / pcs).toFixed(4)) : 0,
        total_ct,
        setting_type: settingType || 'Prong',
        setting_rate,
      };
    });
};

const parseCompactComponentBomRefs = (raw) => {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const arr = JSON.parse(str);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }
  return str
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((seg) => {
      const [component_name = '', metal = 'Gold', qtyRaw = '1', wtRaw = '0', rateRaw = '0'] = seg
        .split('|')
        .map((p) => p.trim());
      return {
        component_name,
        metal,
        qty: Number(qtyRaw) || 1,
        weight_g: Number(wtRaw) || 0,
        rate: Number(rateRaw) || 0,
      };
    });
};

const CATEGORY_MAP = {
  stones: 'Stones',
  jewellery: 'Jewellery',
  metals: 'Metals & Components',
  tools: 'Tools & Equipment',
};

const DEFAULT_HSN_MAP = {
  stones: '7102',
  jewellery: '7113',
  metals: '7108',
  tools: '8205',
};

const DEFAULT_UNIT_MAP = {
  stones: 'ct',
  jewellery: 'pcs',
  metals: 'g',
  tools: 'pcs',
};

const computeStockStatusLocal = (stock, minStock) => {
  const s = Number(stock || 0);
  const m = Number(minStock || 1);
  if (s <= 0) return 'OUT_OF_STOCK';
  if (s <= m) return 'LOW_STOCK';
  return 'IN_STOCK';
};

// =========================================================================
// 1. OVERVIEW & HISTORY
// =========================================================================

export const getMigrationOverview = async (req, res) => {
  try {
    await ensureDataMigrationTables();
    const shopId = req.shopId;

    const [
      accountsCnt,
      bomCnt,
      invCountsRes,
      salesCnt,
      purchaseCnt,
      jobsCnt,
      memoCnt,
      historyRes,
    ] = await Promise.all([
      query(`SELECT COUNT(*)::int AS cnt FROM shop_accounts WHERE shop_id = $1`, [shopId]),
      query(`SELECT COUNT(*)::int AS cnt FROM production_sku_boms WHERE shop_id = $1`, [shopId]),
      query(
        `SELECT category, COUNT(*)::int AS cnt FROM inventory_items WHERE shop_id = $1 GROUP BY category`,
        [shopId]
      ),
      query(
        `SELECT COUNT(*)::int AS cnt FROM stock_transactions WHERE shop_id = $1 AND transaction_type = 'SALE'`,
        [shopId]
      ),
      query(`SELECT COUNT(*)::int AS cnt FROM purchase_vouchers WHERE shop_id = $1`, [shopId]),
      query(`SELECT COUNT(*)::int AS cnt FROM production_jobs WHERE shop_id = $1`, [shopId]),
      query(`SELECT COUNT(*)::int AS cnt FROM approval_memos WHERE shop_id = $1`, [shopId]),
      query(
        `SELECT * FROM data_import_jobs WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 40`,
        [shopId]
      ),
    ]);

    const invMap = {};
    for (const r of invCountsRes.rows || []) {
      invMap[String(r.category || '')] = Number(r.cnt || 0);
    }

    const counts = {
      accounts: Number(accountsCnt.rows[0]?.cnt || 0),
      sku_bom: Number(bomCnt.rows[0]?.cnt || 0),
      stones: Number(invMap['Stones'] || 0),
      jewellery: Number(invMap['Jewellery'] || 0),
      metals: Number(invMap['Metals & Components'] || 0),
      tools: Number(invMap['Tools & Equipment'] || 0),
      sales: Number(salesCnt.rows[0]?.cnt || 0),
      purchases: Number(purchaseCnt.rows[0]?.cnt || 0),
      production_jobs: Number(jobsCnt.rows[0]?.cnt || 0),
      approval_memos: Number(memoCnt.rows[0]?.cnt || 0),
    };

    const masterSets = await loadShopMasterSets(shopId);

    res.json({
      success: true,
      modules: DATA_MIGRATION_MODULES.map((m) => ({
        ...m,
        record_count: counts[m.key] || 0,
      })),
      master_counts: Object.fromEntries(Object.entries(masterSets).map(([k, v]) => [k, v.length])),
      history: historyRes.rows || [],
    });
  } catch (err) {
    console.error('[getMigrationOverview Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load data migration center', error: err.message });
  }
};

// =========================================================================
// 2. SAMPLE TEMPLATE DOWNLOAD (.xlsx multi-sheet & .csv)
// =========================================================================

const buildMasterSheetAndValidations = (spec, masterSets) => {
  const masterColumns = [];
  const masterRowsByCol = [];
  const validations = [];
  let maxMasterRows = 0;

  spec.columns.forEach((col, templateColIdx) => {
    if (!col.masterRef) return;
    const mKey = `${col.masterRef.moduleKey}:${col.masterRef.masterType}`;
    const entries = masterSets[mKey] || [];
    const mColIdx = masterColumns.length;
    masterColumns.push({
      key: `m_${mColIdx}`,
      header: `${col.header} (${col.masterRef.masterType})`,
      width: 28,
    });
    const codes = entries.map((e) => String(e.code || '').trim()).filter(Boolean);
    masterRowsByCol.push(codes);
    if (codes.length > maxMasterRows) maxMasterRows = codes.length;

    if (codes.length > 0) {
      const tLetter = indexToColLetters(templateColIdx);
      const mLetter = indexToColLetters(mColIdx);
      validations.push({
        sqref: `${tLetter}2:${tLetter}500`,
        formula1: `'Master Values'!$${mLetter}$2:$${mLetter}$${codes.length + 1}`,
        errorTitle: `Invalid ${col.header}`,
        errorPrompt: `Please select a valid value from Master Values (${col.masterRef.masterType}).`,
      });
    }
  });

  const masterRows = [];
  for (let r = 0; r < maxMasterRows; r += 1) {
    masterRows.push(masterRowsByCol.map((arr) => arr[r] || ''));
  }

  return { masterColumns, masterRows, validations };
};

export const downloadModuleTemplate = async (req, res) => {
  try {
    await ensureDataMigrationTables();
    const { moduleKey } = req.params;
    const format = String(req.query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const spec = getMigrationModuleSpec(moduleKey);

    if (!spec || !spec.supportsTemplate) {
      return res.status(400).json({
        success: false,
        message: `Sample template is not applicable for module '${moduleKey}'.`,
      });
    }

    const masterSets = await loadShopMasterSets(req.shopId);

    if (format === 'csv') {
      const headers = spec.columns.map((c) => (c.required ? `${c.header}*` : c.header));
      const csvBuf = buildCsvBuffer(headers, [], { includeBom: true });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="nrxtoo-${spec.key}-template.csv"`);
      return res.send(csvBuf);
    }

    const { masterColumns, masterRows, validations } = buildMasterSheetAndValidations(spec, masterSets);

    // Zero dummy data persisted in DB or Template data sheet; guide & dropdowns aid migration!
    const fieldGuideCols = [
      { key: 'header', header: 'Column Header', width: 26 },
      { key: 'required', header: 'Required?', width: 12 },
      { key: 'type', header: 'Data Type', width: 14 },
      { key: 'example', header: 'Sample Format (Reference Only)', width: 28 },
      { key: 'notes', header: 'Validation Rules & Shop Master Reference', width: 52 },
    ];
    const fieldGuideRows = spec.columns.map((c) => [
      c.required ? `${c.header}*` : c.header,
      c.required ? 'REQUIRED' : 'Optional',
      c.type || 'string',
      c.exampleValue || '',
      c.formatHint || '',
    ]);

    const sheets = [
      {
        name: 'Template',
        columns: spec.columns,
        rows: [],
        freezeTopRow: true,
        validations,
      },
      {
        name: 'Field Guide',
        columns: fieldGuideCols,
        rows: fieldGuideRows,
        freezeTopRow: true,
      },
    ];

    if (masterColumns.length > 0) {
      sheets.push({
        name: 'Master Values',
        columns: masterColumns,
        rows: masterRows,
        freezeTopRow: true,
      });
    }

    const xlsxBuf = buildXlsxBuffer(sheets);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="nrxtoo-${spec.key}-template.xlsx"`);
    return res.send(xlsxBuf);
  } catch (err) {
    console.error('[downloadModuleTemplate Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to generate template', error: err.message });
  }
};

// =========================================================================
// 3. DRY-RUN VALIDATION (NO DB MUTATION)
// =========================================================================

export const validateImportUpload = async (req, res) => {
  try {
    await ensureDataMigrationTables();
    const { moduleKey } = req.params;
    const spec = getMigrationModuleSpec(moduleKey);
    if (!spec || !spec.supportsImport) {
      return res.status(400).json({
        success: false,
        message: `Import is not supported for '${moduleKey}'.`,
      });
    }

    const fileInput = parseFileFromRequest(req);
    if (!fileInput || !fileInput.buffer || fileInput.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No .xlsx or .csv file provided for validation.',
      });
    }

    const parsed = parseTabularFile({
      buffer: fileInput.buffer,
      filename: fileInput.filename,
      mimeType: fileInput.mimeType,
      preferredSheetName: 'Template',
    });

    if (!parsed.headers || parsed.headers.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Uploaded file appears empty or missing column headers in Row 1.',
      });
    }

    const [masterSets, existingKeys] = await Promise.all([
      loadShopMasterSets(req.shopId),
      loadExistingKeysForModule(req.shopId, spec.key),
    ]);

    const validation = validateMigrationDataset({
      moduleKey: spec.key,
      headers: parsed.headers,
      rows: parsed.rows,
      masterSets,
      existingKeys,
    });

    // Enforce user's assigned vault scope on rows that specify a vault/location
    const locCol = spec.columns.find((c) => c.key === 'vault_location' || c.key === 'location');
    if (locCol) {
      const checkRowScope = (entry, isDuplicate) => {
        const loc = entry?.normalized?.[locCol.key];
        if (loc && !checkLocationScope({ user: req.user, location: loc })) {
          return `Location '${loc}' is outside your assigned vault scope.`;
        }
        return null;
      };
      const scopedValid = [];
      for (const r of validation.valid_rows) {
        const msg = checkRowScope(r, false);
        if (msg) {
          validation.error_rows.push({ rowNumber: r.rowNumber, keyValue: r.keyValue, errors: [msg], rawRecord: r.rawRecord });
        } else {
          scopedValid.push(r);
        }
      }
      const scopedDup = [];
      for (const r of validation.duplicate_rows) {
        const msg = checkRowScope(r, true);
        if (msg) {
          validation.error_rows.push({ rowNumber: r.rowNumber, keyValue: r.keyValue, errors: [msg], rawRecord: r.rawRecord });
        } else {
          scopedDup.push(r);
        }
      }
      validation.valid_rows = scopedValid;
      validation.duplicate_rows = scopedDup;
      validation.summary.valid_new_count = scopedValid.length;
      validation.summary.duplicate_count = scopedDup.length;
      validation.summary.error_count = validation.error_rows.length;
      validation.summary.ready_to_import_count = scopedValid.length;
      validation.ok = validation.error_rows.length === 0;
    }

    const errorCsvText =
      validation.error_rows.length > 0 ? buildErrorRowsCsvText(spec.key, validation.error_rows) : '';

    res.json({
      success: true,
      module_key: spec.key,
      file_name: fileInput.filename,
      format: parsed.format,
      sheet_name: parsed.selectedSheet,
      ...validation,
      error_csv_text: errorCsvText,
    });
  } catch (err) {
    console.error('[validateImportUpload Error]:', err);
    res.status(400).json({
      success: false,
      message: err.message || 'Failed to parse or validate spreadsheet.',
    });
  }
};

// =========================================================================
// 4. TRANSACTIONAL COMMIT IMPORT (SKIP / UPDATE DUPLICATES)
// =========================================================================

const upsertAccountRowInTx = async ({ client, shopId, norm, isDuplicate, actor }) => {
  const accType = String(norm.account_type || 'CLIENT').toUpperCase().trim();
  const isClient = accType === 'CLIENT';
  const currency = norm.currency ? String(norm.currency).toUpperCase().trim() : 'INR';
  const creditDays = norm.credit_days !== null && norm.credit_days !== undefined ? Number(norm.credit_days) : 0;
  const location = norm.location ? String(norm.location).toUpperCase().trim() : 'MAIN_VAULT';
  const openAmt = Number(norm.opening_amount || 0);
  const openDrCr =
    norm.opening_drcr ||
    (['VENDOR', 'KARIGAR', 'LIABILITY', 'CAPITAL', 'LOAN', 'INCOME'].includes(accType) ? 'Cr' : 'Dr');
  const billWise = norm.maintain_bill_wise !== undefined && norm.maintain_bill_wise !== null ? Boolean(norm.maintain_bill_wise) : true;
  const isActive = norm.is_active !== undefined && norm.is_active !== null ? Boolean(norm.is_active) : true;
  const signedOpening = openDrCr === 'Cr' ? -openAmt : openAmt;

  if (isDuplicate) {
    let findRes = { rowCount: 0, rows: [] };
    if (norm.account_code) {
      findRes = await client.query(
        `SELECT * FROM shop_accounts WHERE shop_id = $1 AND UPPER(account_code) = UPPER($2) LIMIT 1 FOR UPDATE`,
        [shopId, norm.account_code]
      );
    }
    if (findRes.rowCount === 0 && norm.client_code) {
      findRes = await client.query(
        `SELECT * FROM shop_accounts WHERE shop_id = $1 AND UPPER(client_code) = UPPER($2) LIMIT 1 FOR UPDATE`,
        [shopId, norm.client_code]
      );
    }
    if (findRes.rowCount === 0 && norm.account_name) {
      findRes = await client.query(
        `SELECT * FROM shop_accounts WHERE shop_id = $1 AND UPPER(account_name) = UPPER($2) AND UPPER(account_type) = UPPER($3) LIMIT 1 FOR UPDATE`,
        [shopId, norm.account_name, accType]
      );
    }

    if (findRes.rowCount > 0) {
      const existing = findRes.rows[0];
      const nextClientId =
        isClient && !existing.client_id ? await allocateNextClientIntegerId(client.query.bind(client)) : existing.client_id;
      const nextClientCode =
        isClient
          ? existing.client_code || norm.client_code || (await generateNextClientCode(shopId, client.query.bind(client)))
          : existing.client_code;

      await client.query(
        `UPDATE shop_accounts
         SET account_name = $1,
             account_group = $2,
             account_type = $3,
             client_id = $4,
             client_code = $5,
             mobile = COALESCE(NULLIF($6, ''), mobile),
             email = COALESCE(NULLIF($7, ''), email),
             gstin = COALESCE(NULLIF($8, ''), gstin),
             pan = COALESCE(NULLIF($9, ''), pan),
             currency = $10,
             credit_days = $11,
             location = $12,
             opening_amount = COALESCE($13, opening_amount),
             opening_base_amount = COALESCE($13, opening_base_amount),
             opening_drcr = $14,
             maintain_bill_wise = $15,
             address_1 = COALESCE(NULLIF($16, ''), address_1),
             city = COALESCE(NULLIF($17, ''), city),
             pincode = COALESCE(NULLIF($18, ''), pincode),
             state = COALESCE(NULLIF($19, ''), state),
             is_active = $20,
             updated_by_id = $21,
             updated_by_name = $22,
             updated_at = NOW()
         WHERE id = $23 AND shop_id = $24`,
        [
          norm.account_name,
          norm.account_group,
          accType,
          nextClientId,
          nextClientCode,
          norm.mobile || '',
          norm.email || '',
          norm.gstin || '',
          norm.pan || '',
          currency,
          creditDays,
          location,
          norm.opening_amount !== null && norm.opening_amount !== undefined ? openAmt : null,
          openDrCr,
          billWise,
          norm.address_1 || '',
          norm.city || '',
          norm.pincode || '',
          norm.state || '',
          isActive,
          actor.id,
          actor.name,
          existing.id,
          shopId,
        ]
      );

      if (norm.opening_amount !== null && norm.opening_amount !== undefined) {
        const partyKey = nextClientId ? `CLIENT:${nextClientId}` : `ACCOUNT:${existing.id}`;
        await client.query(
          `INSERT INTO accounting_party_openings (
             id, shop_id, party_key, party_type, client_id, party_name, opening_balance,
             updated_by, created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$9,$10)
           ON CONFLICT (shop_id, party_key)
           DO UPDATE SET party_name = EXCLUDED.party_name, opening_balance = EXCLUDED.opening_balance,
                         updated_by = EXCLUDED.updated_by, updated_by_id = EXCLUDED.updated_by_id,
                         updated_by_name = EXCLUDED.updated_by_name, updated_at = NOW()`,
          [
            crypto.randomUUID(),
            shopId,
            partyKey,
            accType,
            nextClientId || null,
            norm.account_name,
            signedOpening,
            actor.name || actor.id,
            actor.id,
            actor.name,
          ]
        );
      }
      return 'UPDATED';
    }
  }

  // Insert new account
  const { nextSeq, nextCode } = await generateNextAccountSeqAndCode(shopId, client.query.bind(client));
  const finalCode = norm.account_code ? String(norm.account_code).toUpperCase().trim() : nextCode;
  const clientId = isClient ? await allocateNextClientIntegerId(client.query.bind(client)) : null;
  const finalClientCode = isClient
    ? norm.client_code
      ? String(norm.client_code).toUpperCase().trim()
      : await generateNextClientCode(shopId, client.query.bind(client))
    : norm.client_code || null;
  const accId = `acc-${crypto.randomUUID()}`;

  await client.query(
    `INSERT INTO shop_accounts (
       id, shop_id, account_seq, account_code, account_name, account_group, account_type,
       client_id, client_code, mobile, email, gstin, pan, currency, credit_days, location,
       opening_amount, opening_base_amount, opening_drcr, maintain_bill_wise,
       address_1, city, pincode, state, is_active,
       created_by_id, created_by_name, updated_by_id, updated_by_name
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$25,$26
     )`,
    [
      accId,
      shopId,
      nextSeq,
      finalCode,
      norm.account_name,
      norm.account_group,
      accType,
      clientId,
      finalClientCode,
      norm.mobile || '',
      norm.email || '',
      norm.gstin || '',
      norm.pan || '',
      currency,
      creditDays,
      location,
      openAmt,
      openDrCr,
      billWise,
      norm.address_1 || '',
      norm.city || '',
      norm.pincode || '',
      norm.state || '',
      isActive,
      actor.id,
      actor.name,
    ]
  );

  if (openAmt > 0) {
    const partyKey = clientId ? `CLIENT:${clientId}` : `ACCOUNT:${accId}`;
    await client.query(
      `INSERT INTO accounting_party_openings (
         id, shop_id, party_key, party_type, client_id, party_name, opening_balance,
         updated_by, created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$9,$10)
       ON CONFLICT (shop_id, party_key)
       DO UPDATE SET opening_balance = EXCLUDED.opening_balance,
                     updated_by_id = EXCLUDED.updated_by_id, updated_by_name = EXCLUDED.updated_by_name, updated_at = NOW()`,
      [
        crypto.randomUUID(),
        shopId,
        partyKey,
        accType,
        clientId,
        norm.account_name,
        signedOpening,
        actor.name || actor.id,
        actor.id,
        actor.name,
      ]
    );
  }
  return 'INSERTED';
};

const upsertSkuBomRowInTx = async ({ client, shopId, norm, isDuplicate, actor }) => {
  const cleanSku = String(norm.sku).toUpperCase().trim();
  const stoneBom = parseCompactStoneBomRefs(norm.stone_bom_refs);
  const compBom = parseCompactComponentBomRefs(norm.component_bom_refs);
  const grossWt = Number(norm.gross_wt || 0);
  const compWt =
    norm.comp_wt !== null && norm.comp_wt !== undefined
      ? Number(norm.comp_wt)
      : compBom.reduce((s, c) => s + Number(c.weight_g || 0), 0);
  const netWt =
    norm.net_wt !== null && norm.net_wt !== undefined
      ? Number(norm.net_wt)
      : Math.max(0, Number((grossWt - compWt).toFixed(3)));
  const fineWt =
    norm.fine_wt !== null && norm.fine_wt !== undefined
      ? Number(norm.fine_wt)
      : Number((netWt * parsePurityFactorLocal(norm.fineness || '22K (916)')).toFixed(3));
  const isPublic = norm.is_public !== undefined && norm.is_public !== null ? Boolean(norm.is_public) : true;

  let assignedClientId = null;
  let assignedClientCode = norm.assigned_client_code ? String(norm.assigned_client_code).toUpperCase().trim() : null;
  let assignedClientName = null;
  if (assignedClientCode) {
    const cRes = await client.query(
      `SELECT client_id, account_name FROM shop_accounts WHERE shop_id = $1 AND UPPER(client_code) = UPPER($2) LIMIT 1`,
      [shopId, assignedClientCode]
    );
    if (cRes.rowCount > 0) {
      assignedClientId = cRes.rows[0].client_id;
      assignedClientName = cRes.rows[0].account_name;
    }
  }

  const metalAmt = Number(netWt) * Number(norm.metal_rate_per_g || 0);
  const snapshot = {
    source: 'IMPORT',
    metal_wt: netWt,
    metal_rate_per_g: Number(norm.metal_rate_per_g || 0),
    metal_cost: Number(metalAmt.toFixed(2)),
    labour_rate: Number(norm.labour_rate || 0),
    wastage_pct: Number(norm.wastage_pct || 0),
    stone_count: stoneBom.length,
    component_count: compBom.length,
  };

  if (isDuplicate) {
    const updRes = await client.query(
      `UPDATE production_sku_boms
       SET item_name = $1,
           design_no = COALESCE($2, design_no),
           category = COALESCE($3, category),
           collection = COALESCE($4, collection),
           metal = $5,
           fineness = $6,
           color = COALESCE($7, color),
           size = COALESCE($8, size),
           gross_wt = $9,
           net_wt = $10,
           comp_wt = $11,
           fine_wt = $12,
           wastage_pct = $13,
           labour_rate = $14,
           metal_rate_per_g = $15,
           selling_price = $16,
           stone_bom = CASE WHEN jsonb_array_length($17::jsonb) > 0 THEN $17::jsonb ELSE stone_bom END,
           component_bom = CASE WHEN jsonb_array_length($18::jsonb) > 0 THEN $18::jsonb ELSE component_bom END,
           cost_breakdown_snapshot = $19::jsonb,
           is_public = $20,
           assigned_client_id = COALESCE($21, assigned_client_id),
           assigned_client_code = COALESCE($22, assigned_client_code),
           assigned_client_name = COALESCE($23, assigned_client_name),
           updated_by_id = $24,
           updated_by_name = $25,
           updated_at = NOW()
       WHERE shop_id = $26 AND UPPER(sku) = UPPER($27)`,
      [
        norm.item_name,
        norm.design_no || null,
        norm.category || null,
        norm.collection || null,
        norm.metal,
        norm.fineness,
        norm.color || null,
        norm.size || null,
        grossWt,
        netWt,
        compWt,
        fineWt,
        Number(norm.wastage_pct || 0),
        Number(norm.labour_rate || 0),
        Number(norm.metal_rate_per_g || 0),
        Number(norm.selling_price || 0),
        JSON.stringify(stoneBom),
        JSON.stringify(compBom),
        JSON.stringify(snapshot),
        isPublic,
        assignedClientId,
        assignedClientCode,
        assignedClientName,
        actor.id,
        actor.name,
        shopId,
        cleanSku,
      ]
    );
    if (updRes.rowCount > 0) return 'UPDATED';
  }

  await client.query(
    `INSERT INTO production_sku_boms (
       id, shop_id, sku, item_name, design_no, category, collection, metal, fineness, color, size,
       gross_wt, net_wt, comp_wt, fine_wt, wastage_pct, labour_rate, metal_rate_per_g, selling_price,
       stone_bom, component_bom, cost_breakdown_snapshot, is_active, is_public,
       assigned_client_id, assigned_client_code, assigned_client_name,
       created_by_id, created_by_name, updated_by_id, updated_by_name
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21::jsonb,$22::jsonb,TRUE,$23,$24,$25,$26,$27,$28,$27,$28
     )`,
    [
      `bom-${crypto.randomUUID()}`,
      shopId,
      cleanSku,
      norm.item_name,
      norm.design_no || null,
      norm.category || 'Jewellery',
      norm.collection || null,
      norm.metal,
      norm.fineness,
      norm.color || 'Yellow',
      norm.size || null,
      grossWt,
      netWt,
      compWt,
      fineWt,
      Number(norm.wastage_pct || 0),
      Number(norm.labour_rate || 0),
      Number(norm.metal_rate_per_g || 0),
      Number(norm.selling_price || 0),
      JSON.stringify(stoneBom),
      JSON.stringify(compBom),
      JSON.stringify(snapshot),
      isPublic,
      assignedClientId,
      assignedClientCode,
      assignedClientName,
      actor.id,
      actor.name,
    ]
  );
  return 'INSERTED';
};

const upsertInventoryCategoryRowInTx = async ({ client, shopId, moduleKey, jobId, norm, isDuplicate, actor }) => {
  const category = CATEGORY_MAP[moduleKey];
  const cleanSku = String(norm.sku).toUpperCase().trim();
  const unit = norm.unit || DEFAULT_UNIT_MAP[moduleKey] || 'pcs';
  const vault = norm.vault_location ? String(norm.vault_location).toUpperCase().trim() : 'MAIN_VAULT';
  const hsnCode = norm.hsn_code || DEFAULT_HSN_MAP[moduleKey] || null;
  const stockNum = Number(norm.current_stock || 0);
  const minStockNum = norm.minimum_stock !== null && norm.minimum_stock !== undefined ? Number(norm.minimum_stock) : 1;
  const status = computeStockStatusLocal(stockNum, minStockNum);
  const costPrice = Number(norm.cost_price || 0);
  const sellingPrice = Number(norm.selling_price || 0);

  let skuBomId = null;
  let assignedClientId = null;
  let assignedClientCode = norm.assigned_client_code ? String(norm.assigned_client_code).toUpperCase().trim() : null;
  let assignedClientName = null;

  if (moduleKey === 'jewellery') {
    const bomMatch = await client.query(
      `SELECT id FROM production_sku_boms WHERE shop_id = $1 AND UPPER(sku) = UPPER($2) LIMIT 1`,
      [shopId, cleanSku]
    );
    if (bomMatch.rowCount > 0) skuBomId = bomMatch.rows[0].id;
    if (assignedClientCode) {
      const cRes = await client.query(
        `SELECT client_id, account_name FROM shop_accounts WHERE shop_id = $1 AND UPPER(client_code) = UPPER($2) LIMIT 1`,
        [shopId, assignedClientCode]
      );
      if (cRes.rowCount > 0) {
        assignedClientId = cRes.rows[0].client_id;
        assignedClientName = cRes.rows[0].account_name;
      }
    }
  }

  if (isDuplicate) {
    const existingRes = await client.query(
      `SELECT id, category FROM inventory_items WHERE shop_id = $1 AND UPPER(sku) = UPPER($2) LIMIT 1 FOR UPDATE`,
      [shopId, cleanSku]
    );
    if (existingRes.rowCount > 0) {
      const existing = existingRes.rows[0];
      if (existing.category !== category) {
        throw new Error(
          `SKU '${cleanSku}' already belongs to category '${existing.category}', cannot overwrite as '${category}'.`
        );
      }

      await client.query(
        `UPDATE inventory_items
         SET name = $1,
             description = COALESCE($2, description),
             cost_price = COALESCE($3, cost_price),
             selling_price = $4,
             current_stock = $5,
             minimum_stock = $6,
             unit = $7,
             status = $8,
             vault_location = $9,
             hsn_code = COALESCE($10, hsn_code),
             metal_type = COALESCE($11, metal_type),
             purity = COALESCE($12, purity),
             metal_color = COALESCE($13, metal_color),
             gross_weight = COALESCE($14, gross_weight),
             net_weight = COALESCE($15, net_weight),
             stone_weight = COALESCE($16, stone_weight),
             making_charges = COALESCE($17, making_charges),
             huid_hallmark = COALESCE($18, huid_hallmark),
             barcode_value = COALESCE($19, barcode_value),
             rfid_tag_id = COALESCE($20, rfid_tag_id),
             tag_type = COALESCE($21, tag_type),
             stone_type = COALESCE($22, stone_type),
             stone_group = COALESCE($23, stone_group),
             shape_cut = COALESCE($24, shape_cut),
             color = COALESCE($25, color),
             clarity = COALESCE($26, clarity),
             carat_weight = COALESCE($27, carat_weight),
             treatment_origin = COALESCE($28, treatment_origin),
             lab_certificate_no = COALESCE($29, lab_certificate_no),
             lot_code = COALESCE($30, lot_code),
             is_parcel = COALESCE($31, is_parcel),
             pcs_balance = COALESCE($32, pcs_balance),
             carat_balance = COALESCE($33, carat_balance),
             tool_type = COALESCE($34, tool_type),
             brand_model = COALESCE($35, brand_model),
             serial_code = COALESCE($36, serial_code),
             department_custodian = COALESCE($37, department_custodian),
             sku_bom_id = COALESCE($38, sku_bom_id),
             is_public = COALESCE($39, is_public),
             assigned_client_id = COALESCE($40, assigned_client_id),
             assigned_client_code = COALESCE($41, assigned_client_code),
             assigned_client_name = COALESCE($42, assigned_client_name),
             updated_by_id = $43,
             updated_by_name = $44,
             updated_at = NOW()
         WHERE id = $45 AND shop_id = $46`,
        [
          norm.name,
          norm.description || null,
          norm.cost_price !== null && norm.cost_price !== undefined ? costPrice : null,
          sellingPrice,
          stockNum,
          minStockNum,
          unit,
          status,
          vault,
          hsnCode,
          norm.metal_type || null,
          norm.purity || null,
          norm.metal_color || null,
          norm.gross_weight !== null && norm.gross_weight !== undefined ? Number(norm.gross_weight) : null,
          norm.net_weight !== null && norm.net_weight !== undefined ? Number(norm.net_weight) : null,
          norm.stone_weight !== null && norm.stone_weight !== undefined ? Number(norm.stone_weight) : null,
          norm.making_charges !== null && norm.making_charges !== undefined ? Number(norm.making_charges) : null,
          norm.huid_hallmark ? String(norm.huid_hallmark).toUpperCase().trim() : null,
          norm.barcode_value || null,
          norm.rfid_tag_id || null,
          norm.tag_type || null,
          norm.stone_type || null,
          norm.stone_group || null,
          norm.shape_cut || null,
          norm.color || null,
          norm.clarity || null,
          norm.carat_weight !== null && norm.carat_weight !== undefined ? Number(norm.carat_weight) : null,
          norm.treatment_origin || null,
          norm.lab_certificate_no ? String(norm.lab_certificate_no).toUpperCase().trim() : null,
          norm.lot_code ? String(norm.lot_code).toUpperCase().trim() : null,
          norm.is_parcel !== null && norm.is_parcel !== undefined ? Boolean(norm.is_parcel) : null,
          norm.pcs_balance !== null && norm.pcs_balance !== undefined ? Number(norm.pcs_balance) : null,
          norm.carat_weight !== null && norm.carat_weight !== undefined ? Number(norm.carat_weight) : null,
          norm.tool_type || null,
          norm.brand_model || null,
          norm.serial_code || null,
          norm.department_custodian || null,
          skuBomId,
          norm.is_public !== null && norm.is_public !== undefined ? Boolean(norm.is_public) : null,
          assignedClientId,
          assignedClientCode,
          assignedClientName,
          actor.id,
          actor.name,
          existing.id,
          shopId,
        ]
      );
      return 'UPDATED';
    }
  }

  const itemId = `item-${crypto.randomUUID()}`;
  const isPublic = norm.is_public !== undefined && norm.is_public !== null ? Boolean(norm.is_public) : true;
  await client.query(
    `INSERT INTO inventory_items (
       id, shop_id, sku, name, category, description,
       cost_price, selling_price, current_stock, minimum_stock, unit, status,
       vault_location, hsn_code,
       metal_type, purity, metal_color, gross_weight, net_weight, stone_weight, making_charges, huid_hallmark,
       barcode_value, rfid_tag_id, tag_type,
       stone_type, stone_group, shape_cut, color, clarity, carat_weight, treatment_origin, lab_certificate_no,
       lot_code, is_parcel, pcs_balance, carat_balance, avg_rate_per_ct,
       tool_type, brand_model, serial_code, department_custodian,
       sku_bom_id, is_public, assigned_client_id, assigned_client_code, assigned_client_name,
       origin_type, origin_ref, created_by_id, created_by_name, updated_by_id, updated_by_name
     ) VALUES (
       $1,$2,$3,$4,$5,$6,
       $7,$8,$9,$10,$11,$12,
       $13,$14,
       $15,$16,$17,$18,$19,$20,$21,$22,
       $23,$24,$25,
       $26,$27,$28,$29,$30,$31,$32,$33,
       $34,$35,$36,$37,$38,
       $39,$40,$41,$42,
       $43,$44,$45,$46,$47,
       'OPENING',$48,$49,$50,$49,$50
     )`,
    [
      itemId,
      shopId,
      cleanSku,
      norm.name,
      category,
      norm.description || null,
      costPrice,
      sellingPrice,
      stockNum,
      minStockNum,
      unit,
      status,
      vault,
      hsnCode,
      norm.metal_type || null,
      norm.purity || null,
      norm.metal_color || null,
      norm.gross_weight !== null && norm.gross_weight !== undefined ? Number(norm.gross_weight) : null,
      norm.net_weight !== null && norm.net_weight !== undefined ? Number(norm.net_weight) : null,
      norm.stone_weight !== null && norm.stone_weight !== undefined ? Number(norm.stone_weight) : null,
      norm.making_charges !== null && norm.making_charges !== undefined ? Number(norm.making_charges) : null,
      norm.huid_hallmark ? String(norm.huid_hallmark).toUpperCase().trim() : null,
      norm.barcode_value || null,
      norm.rfid_tag_id || null,
      norm.tag_type || 'NONE',
      norm.stone_type || null,
      norm.stone_group || null,
      norm.shape_cut || null,
      norm.color || null,
      norm.clarity || null,
      norm.carat_weight !== null && norm.carat_weight !== undefined ? Number(norm.carat_weight) : null,
      norm.treatment_origin || null,
      norm.lab_certificate_no ? String(norm.lab_certificate_no).toUpperCase().trim() : null,
      norm.lot_code ? String(norm.lot_code).toUpperCase().trim() : null,
      Boolean(norm.is_parcel),
      Number(norm.pcs_balance || 0),
      Number(norm.carat_weight || 0),
      moduleKey === 'stones' ? costPrice : 0,
      norm.tool_type || null,
      norm.brand_model || null,
      norm.serial_code || null,
      norm.department_custodian || null,
      skuBomId,
      isPublic,
      assignedClientId,
      assignedClientCode,
      assignedClientName,
      `IMPORT:${jobId}`,
      actor.id,
      actor.name,
    ]
  );

  if (skuBomId && moduleKey === 'jewellery') {
    await client.query(
      `UPDATE production_sku_boms SET inventory_item_id = COALESCE(inventory_item_id, $1) WHERE id = $2 AND shop_id = $3`,
      [itemId, skuBomId, shopId]
    );
  }
  return 'INSERTED';
};

export const commitImportUpload = async (req, res) => {
  await ensureDataMigrationTables();
  const { moduleKey } = req.params;
  const spec = getMigrationModuleSpec(moduleKey);
  if (!spec || !spec.supportsImport) {
    return res.status(400).json({ success: false, message: `Import is not supported for '${moduleKey}'.` });
  }

  const fileInput = parseFileFromRequest(req);
  if (!fileInput || !fileInput.buffer || fileInput.buffer.length === 0) {
    return res.status(400).json({ success: false, message: 'Uploaded file required to commit import.' });
  }

  const duplicateMode =
    String(req.body?.duplicate_mode || 'SKIP').toUpperCase() === 'UPDATE' ? 'UPDATE' : 'SKIP';
  const skipErrorRows = req.body?.skip_error_rows === true || String(req.body?.skip_error_rows) === 'true';

  let parsed;
  try {
    parsed = parseTabularFile({
      buffer: fileInput.buffer,
      filename: fileInput.filename,
      mimeType: fileInput.mimeType,
      preferredSheetName: 'Template',
    });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message || 'Invalid file format.' });
  }

  const shopId = req.shopId;
  const actor = getAuditActor(req);
  const jobId = `imp-${crypto.randomUUID()}`;
  const client = await getClient();

  try {
    await client.query('BEGIN');

    const dbQ = client.query.bind(client);
    const [masterSets, existingKeys] = await Promise.all([
      loadShopMasterSets(shopId, dbQ),
      loadExistingKeysForModule(shopId, spec.key, dbQ),
    ]);

    const validation = validateMigrationDataset({
      moduleKey: spec.key,
      headers: parsed.headers,
      rows: parsed.rows,
      masterSets,
      existingKeys,
    });

    const locCol = spec.columns.find((c) => c.key === 'vault_location' || c.key === 'location');
    if (locCol) {
      for (const r of [...validation.valid_rows, ...validation.duplicate_rows]) {
        const loc = r?.normalized?.[locCol.key];
        if (loc && !checkLocationScope({ user: req.user, location: loc })) {
          throw Object.assign(
            new Error(`Row ${r.rowNumber}: vault '${loc}' is outside your assigned location scope.`),
            { statusCode: 403 }
          );
        }
      }
    }

    if (validation.error_rows.length > 0 && !skipErrorRows) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Cannot commit: ${validation.error_rows.length} row(s) have validation errors. Fix errors or download error CSV.`,
        error_count: validation.error_rows.length,
        error_rows: validation.error_rows.slice(0, 50),
      });
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = duplicateMode === 'SKIP' ? validation.duplicate_rows.length : 0;
    const failedCount = validation.error_rows.length;

    const rowsToProcess = [
      ...validation.valid_rows.map((r) => ({ ...r, isDup: false })),
      ...(duplicateMode === 'UPDATE'
        ? validation.duplicate_rows.map((r) => ({ ...r, isDup: true }))
        : []),
    ];

    if (rowsToProcess.length === 0 && skippedCount === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'No valid rows found to import in the uploaded sheet.',
      });
    }

    for (const row of rowsToProcess) {
      let outcome = 'INSERTED';
      if (spec.key === 'accounts') {
        outcome = await upsertAccountRowInTx({
          client,
          shopId,
          norm: row.normalized,
          isDuplicate: row.isDup,
          actor,
        });
      } else if (spec.key === 'sku_bom') {
        outcome = await upsertSkuBomRowInTx({
          client,
          shopId,
          norm: row.normalized,
          isDuplicate: row.isDup,
          actor,
        });
      } else {
        outcome = await upsertInventoryCategoryRowInTx({
          client,
          shopId,
          moduleKey: spec.key,
          jobId,
          norm: row.normalized,
          isDuplicate: row.isDup,
          actor,
        });
      }
      if (outcome === 'UPDATED') updatedCount += 1;
      else insertedCount += 1;
    }

    const jobRes = await client.query(
      `INSERT INTO data_import_jobs (
         id, shop_id, module_key, file_name, file_format, duplicate_mode,
         total_rows, inserted_count, updated_count, skipped_count, failed_count,
         status, error_summary, created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$14,$15)
       RETURNING *`,
      [
        jobId,
        shopId,
        spec.key,
        fileInput.filename,
        parsed.format,
        duplicateMode,
        validation.summary.total_rows,
        insertedCount,
        updatedCount,
        skippedCount,
        failedCount,
        failedCount > 0 ? 'COMPLETED_WITH_SKIPS' : 'COMPLETED',
        JSON.stringify(validation.error_rows.slice(0, 30)),
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: `Import complete: ${insertedCount} inserted, ${updatedCount} updated, ${skippedCount} duplicate(s) skipped${failedCount ? `, ${failedCount} error row(s) excluded` : ''}.`,
      job: jobRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[commitImportUpload Error]:', err);
    res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Transaction rolled back during import commit.',
    });
  } finally {
    client.release();
  }
};

// =========================================================================
// 5. LIVE DATA EXPORT (CSV / XLSX / ADMIN FULL ZIP BACKUP)
// =========================================================================

const formatStoneBomForExport = (arr) => {
  if (!Array.isArray(arr) || arr.length === 0) return '';
  return arr
    .map((s) => `${s.stone_sku || s.stone_name || ''}|${s.shape || ''}|${s.pcs || 0}|${s.total_ct || 0}|${s.setting_rate || 0}`)
    .join(';');
};

const formatCompBomForExport = (arr) => {
  if (!Array.isArray(arr) || arr.length === 0) return '';
  return arr
    .map((c) => `${c.component_name || c.name || ''}|${c.metal || ''}|${c.qty || 0}|${c.weight_g || c.wt || 0}|${c.rate || 0}`)
    .join(';');
};

const fetchModuleExportRows = async ({ shopId, moduleKey, user }) => {
  const canSeeNames = isClientPiiAuthorized(user);

  if (moduleKey === 'accounts') {
    const res = await query(
      `SELECT * FROM shop_accounts WHERE shop_id = $1 ORDER BY account_seq ASC, created_at ASC`,
      [shopId]
    );
    return (res.rows || [])
      .filter((r) => checkLocationScope({ user, location: r.location || 'MAIN_VAULT' }))
      .map((r) => {
        let out = { ...r };
        if (String(out.account_type || '').toUpperCase() === 'CLIENT' && !canSeeNames) {
          out.account_name = out.client_code || out.account_code;
          out.mobile = '';
          out.email = '';
          out.address_1 = '';
          out.gstin = '';
        }
        return redactCostingAndValuation(out, user);
      });
  }

  if (moduleKey === 'sku_bom') {
    const res = await query(
      `SELECT * FROM production_sku_boms WHERE shop_id = $1 ORDER BY sku ASC`,
      [shopId]
    );
    return (res.rows || []).map((r) => {
      const redacted = redactCostingAndValuation(
        {
          ...r,
          stone_bom_refs: formatStoneBomForExport(r.stone_bom),
          component_bom_refs: formatCompBomForExport(r.component_bom),
        },
        user
      );
      return redacted;
    });
  }

  if (['stones', 'jewellery', 'metals', 'tools'].includes(moduleKey)) {
    const category = CATEGORY_MAP[moduleKey];
    const res = await query(
      `SELECT * FROM inventory_items WHERE shop_id = $1 AND category = $2 ORDER BY sku ASC`,
      [shopId, category]
    );
    return (res.rows || [])
      .filter((r) => checkLocationScope({ user, location: r.vault_location || 'MAIN_VAULT' }))
      .map((r) => redactCostingAndValuation(maskClientNameForRole(r, canSeeNames), user));
  }

  if (moduleKey === 'sales') {
    const res = await query(
      `SELECT t.*, i.sku, i.name AS item_name, i.category AS item_category, i.hsn_code AS item_hsn,
              sc.client_code
       FROM stock_transactions t
       JOIN inventory_items i ON i.id = t.item_id
       LEFT JOIN shop_accounts sc ON sc.client_id = t.client_id AND sc.shop_id = t.shop_id
       WHERE t.shop_id = $1 AND t.transaction_type = 'SALE'
       ORDER BY t.transaction_date DESC`,
      [shopId]
    );
    return (res.rows || []).map((r) => {
      const masked = !canSeeNames
        ? { ...r, party_name: r.client_code || 'Client Sale' }
        : r;
      return redactCostingAndValuation(
        { ...masked, hsn_code: masked.hsn_code || masked.item_hsn || '' },
        user
      );
    });
  }

  if (moduleKey === 'purchases') {
    const res = await query(
      `SELECT * FROM purchase_vouchers WHERE shop_id = $1 ORDER BY vr_date DESC, created_at DESC`,
      [shopId]
    );
    return (res.rows || [])
      .filter((r) => checkLocationScope({ user, location: r.location_vault || 'MAIN_VAULT' }))
      .map((r) => redactCostingAndValuation(r, user));
  }

  if (moduleKey === 'production_jobs') {
    const res = await query(
      `SELECT j.* FROM production_jobs j WHERE j.shop_id = $1 ORDER BY j.created_at DESC`,
      [shopId]
    );
    return (res.rows || []).map((r) => {
      const seq = Array.isArray(r.process_sequence) ? r.process_sequence : [];
      const curIdx = Number(r.current_process_idx || 0);
      const curProc = seq[curIdx] || {};
      const masked = maskClientNameForRole(
        {
          ...r,
          current_process_code: curProc.code || curProc.name || '',
        },
        canSeeNames
      );
      return redactCostingAndValuation(masked, user);
    });
  }

  if (moduleKey === 'approval_memos') {
    const res = await query(
      `SELECT * FROM approval_memos WHERE shop_id = $1 ORDER BY memo_date DESC, created_at DESC`,
      [shopId]
    );
    return (res.rows || []).map((r) => {
      const isOutward = String(r.direction || '').toUpperCase() === 'OUTWARD';
      const masked =
        isOutward && !canSeeNames ? { ...r, party_name: r.client_code || 'Client Memo' } : r;
      return redactCostingAndValuation(masked, user);
    });
  }

  return [];
};

const rowsToSheetArray = (spec, records) =>
  records.map((rec) =>
    spec.columns.map((c) => {
      const v = rec?.[c.key];
      if (v === null || v === undefined) return '';
      if (v instanceof Date) return v.toISOString();
      if (typeof v === 'object') return JSON.stringify(v);
      return v;
    })
  );

export const exportModuleData = async (req, res) => {
  try {
    await ensureDataMigrationTables();
    const { moduleKey } = req.params;
    const format = String(req.query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const spec = getMigrationModuleSpec(moduleKey);

    if (!spec || !spec.supportsExport) {
      return res.status(400).json({ success: false, message: `Export not supported for '${moduleKey}'.` });
    }

    const records = await fetchModuleExportRows({
      shopId: req.shopId,
      moduleKey: spec.key,
      user: req.user,
    });
    const matrixRows = rowsToSheetArray(spec, records);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const csvBuf = buildCsvBuffer(
        spec.columns.map((c) => c.header),
        matrixRows,
        { includeBom: true }
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="nrxtoo-${spec.key}-${stamp}.csv"`);
      return res.send(csvBuf);
    }

    const xlsxBuf = buildXlsxBuffer([
      {
        name: spec.shortLabel || spec.key,
        columns: spec.columns.map((c) => ({ ...c, required: false })),
        rows: matrixRows,
        freezeTopRow: true,
      },
    ]);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="nrxtoo-${spec.key}-${stamp}.xlsx"`);
    return res.send(xlsxBuf);
  } catch (err) {
    console.error('[exportModuleData Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to export module data', error: err.message });
  }
};

export const exportAllShopBackupZip = async (req, res) => {
  try {
    await ensureDataMigrationTables();
    const shopId = req.shopId;
    const stamp = new Date().toISOString().slice(0, 10);
    const zipEntries = [];
    const manifestCounts = {};

    for (const spec of DATA_MIGRATION_MODULES) {
      const records = await fetchModuleExportRows({
        shopId,
        moduleKey: spec.key,
        user: req.user,
      });
      manifestCounts[spec.key] = records.length;
      const matrixRows = rowsToSheetArray(spec, records);

      zipEntries.push({
        name: `csv/${spec.key}.csv`,
        data: buildCsvBuffer(
          spec.columns.map((c) => c.header),
          matrixRows,
          { includeBom: true }
        ),
      });
      zipEntries.push({
        name: `xlsx/${spec.key}.xlsx`,
        data: buildXlsxBuffer([
          {
            name: spec.shortLabel || spec.key,
            columns: spec.columns.map((c) => ({ ...c, required: false })),
            rows: matrixRows,
            freezeTopRow: true,
          },
        ]),
      });
    }

    // Include active Shop Masters reference table in the full backup
    const mastersRes = await query(
      `SELECT module_key, master_type, code, label, sort_order, is_active, meta, created_by_name, created_at
       FROM shop_masters
       WHERE shop_id = $1
       ORDER BY module_key ASC, master_type ASC, sort_order ASC`,
      [shopId]
    );
    const masterRows = (mastersRes.rows || []).map((r) => [
      r.module_key,
      r.master_type,
      r.code,
      r.label,
      r.sort_order ?? 0,
      r.is_active ? 'TRUE' : 'FALSE',
      r.meta ? JSON.stringify(r.meta) : '',
      r.created_by_name || '',
      r.created_at ? new Date(r.created_at).toISOString() : '',
    ]);
    const masterCols = [
      { key: 'module_key', header: 'Module', width: 16 },
      { key: 'master_type', header: 'Master Type', width: 22 },
      { key: 'code', header: 'Code', width: 20 },
      { key: 'label', header: 'Label', width: 28 },
      { key: 'sort_order', header: 'Sort Order', width: 12 },
      { key: 'is_active', header: 'Active', width: 10 },
      { key: 'meta', header: 'Metadata JSON', width: 28 },
      { key: 'created_by_name', header: 'Created By', width: 18 },
      { key: 'created_at', header: 'Created At', width: 22 },
    ];
    manifestCounts.shop_masters = masterRows.length;

    zipEntries.push({
      name: 'csv/shop_masters.csv',
      data: buildCsvBuffer(
        masterCols.map((c) => c.header),
        masterRows,
        { includeBom: true }
      ),
    });
    zipEntries.push({
      name: 'xlsx/shop_masters.xlsx',
      data: buildXlsxBuffer([
        {
          name: 'Shop Masters',
          columns: masterCols,
          rows: masterRows,
          freezeTopRow: true,
        },
      ]),
    });

    zipEntries.push({
      name: 'manifest.json',
      data: JSON.stringify(
        {
          shop_id: shopId,
          exported_at: new Date().toISOString(),
          exported_by: req.user?.full_name || req.user?.user_id || 'Admin',
          module_record_counts: manifestCounts,
        },
        null,
        2
      ),
    });

    const zipBuf = buildZipArchive(zipEntries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="nrxtoo-shop-backup-${stamp}.zip"`);
    return res.send(zipBuf);
  } catch (err) {
    console.error('[exportAllShopBackupZip Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to generate shop ZIP backup', error: err.message });
  }
};
