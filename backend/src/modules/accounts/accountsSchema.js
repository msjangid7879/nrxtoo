import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureAuditColumnsForTables } from '../../utils/auditTrail.js';

let canonicalPromise = null;
let canonicalReady = false;

export const generateNextClientCode = async (shopId, dbQuery = query) => {
  const res = await dbQuery(
    `SELECT client_code FROM shop_accounts WHERE shop_id = $1 AND client_code IS NOT NULL`,
    [shopId]
  );
  const used = new Set((res.rows || []).map((r) => String(r.client_code || '').toUpperCase().trim()));
  let seq = 1001;
  for (const code of used) {
    const m = code.match(/^CL-(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= seq) seq = n + 1;
    }
  }
  while (used.has(`CL-${seq}`)) {
    seq += 1;
  }
  return `CL-${seq}`;
};

export const generateNextAccountSeqAndCode = async (shopId, dbQuery = query) => {
  const res = await dbQuery(
    `SELECT account_seq, account_code FROM shop_accounts WHERE shop_id = $1`,
    [shopId]
  );
  const rows = res.rows || [];
  let maxSeq = 0;
  const usedCodes = new Set();
  for (const r of rows) {
    const seq = Number(r.account_seq || 0);
    if (seq > maxSeq) maxSeq = seq;
    if (r.account_code) usedCodes.add(String(r.account_code).toUpperCase().trim());
  }
  const nextSeq = maxSeq + 1;
  let num = nextSeq;
  let candidate = `ACC-${String(num).padStart(4, '0')}`;
  while (usedCodes.has(candidate.toUpperCase())) {
    num += 1;
    candidate = `ACC-${String(num).padStart(4, '0')}`;
  }
  return { nextSeq, nextCode: candidate };
};

export const allocateNextClientIntegerId = async (dbQuery = query) => {
  const res = await dbQuery(`SELECT nextval('shop_accounts_client_id_seq')::int AS cid`);
  return Number(res.rows[0]?.cid || 1);
};

const dropForeignKeysToLegacyTable = async (dbExec, targetTableName) => {
  const fkRes = await dbExec(
    `SELECT c.conname, c.conrelid::regclass::text AS table_name
     FROM pg_constraint c
     JOIN pg_class cl ON cl.oid = c.confrelid
     JOIN pg_namespace n ON n.oid = cl.relnamespace
     WHERE c.contype = 'f' AND n.nspname = 'public' AND cl.relname = $1`,
    [targetTableName]
  );
  for (const row of fkRes.rows || []) {
    const safeName = String(row.conname || '').replace(/"/g, '');
    if (!safeName || !row.table_name) continue;
    await dbExec(`ALTER TABLE ${row.table_name} DROP CONSTRAINT IF EXISTS "${safeName}"`);
  }
};

const consolidateLegacyClientsToAccounts = async (dbExec) => {
  const tblCheck = await dbExec(
    `SELECT table_type FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'storefront_customers'
     LIMIT 1`
  );

  if (tblCheck.rowCount > 0 && tblCheck.rows[0].table_type === 'BASE TABLE') {
    await dropForeignKeysToLegacyTable(dbExec, 'storefront_customers');

    const legacyRes = await dbExec(
      `SELECT * FROM storefront_customers ORDER BY shop_id ASC, id ASC`
    );

    const shopMetaMap = new Map();
    const existingAccsRes = await dbExec(
      `SELECT id, shop_id, account_seq, account_code, account_type, account_name, client_id, client_code
       FROM shop_accounts`
    );
    for (const r of existingAccsRes.rows || []) {
      if (!shopMetaMap.has(r.shop_id)) {
        shopMetaMap.set(r.shop_id, {
          maxSeq: 0,
          usedAccCodes: new Set(),
          usedClientCodes: new Set(),
          clientMaxNum: 1000,
        });
      }
      const meta = shopMetaMap.get(r.shop_id);
      meta.maxSeq = Math.max(meta.maxSeq, Number(r.account_seq || 0));
      if (r.account_code) meta.usedAccCodes.add(String(r.account_code).toUpperCase().trim());
      if (r.client_code) {
        const cc = String(r.client_code).toUpperCase().trim();
        meta.usedClientCodes.add(cc);
        const m = cc.match(/^CL-(\d+)$/);
        if (m) meta.clientMaxNum = Math.max(meta.clientMaxNum, parseInt(m[1], 10));
      }
    }

    const ensureShopMeta = (shopId) => {
      if (!shopMetaMap.has(shopId)) {
        shopMetaMap.set(shopId, {
          maxSeq: 0,
          usedAccCodes: new Set(),
          usedClientCodes: new Set(),
          clientMaxNum: 1000,
        });
      }
      return shopMetaMap.get(shopId);
    };

    const allocNextAcc = (shopId) => {
      const m = ensureShopMeta(shopId);
      m.maxSeq += 1;
      let num = m.maxSeq;
      let code = `ACC-${String(num).padStart(4, '0')}`;
      while (m.usedAccCodes.has(code)) {
        num += 1;
        code = `ACC-${String(num).padStart(4, '0')}`;
      }
      m.usedAccCodes.add(code);
      return { seq: m.maxSeq, code };
    };

    const allocClientCode = (shopId, preferred = '') => {
      const m = ensureShopMeta(shopId);
      const cleanPref = String(preferred || '').toUpperCase().trim();
      if (cleanPref && !m.usedClientCodes.has(cleanPref)) {
        m.usedClientCodes.add(cleanPref);
        return cleanPref;
      }
      let seq = m.clientMaxNum + 1;
      while (m.usedClientCodes.has(`CL-${seq}`)) seq += 1;
      m.clientMaxNum = seq;
      const code = `CL-${seq}`;
      m.usedClientCodes.add(code);
      return code;
    };

    for (const sc of legacyRes.rows || []) {
      const cleanCode = sc.client_code ? String(sc.client_code).toUpperCase().trim() : '';
      const cleanLogin = String(sc.user_id || sc.email || '').trim() || null;

      // Match existing shop_accounts row by client_id, client_code, or client name
      const matchRes = await dbExec(
        `SELECT * FROM shop_accounts
         WHERE shop_id = $1
           AND (
             client_id = $2
             OR ($3 <> '' AND UPPER(COALESCE(client_code, '')) = UPPER($3))
             OR (UPPER(account_type) = 'CLIENT' AND $4 <> '' AND LOWER(TRIM(account_name)) = LOWER(TRIM($4)) AND client_id IS NULL)
           )
         ORDER BY CASE WHEN client_id = $2 THEN 0 ELSE 1 END
         LIMIT 1`,
        [sc.shop_id, sc.id, cleanCode, sc.full_name || '']
      );

      if (matchRes.rowCount > 0) {
        const existing = matchRes.rows[0];
        const mergedCode = existing.client_code || allocClientCode(sc.shop_id, cleanCode);
        await dbExec(
          `UPDATE shop_accounts SET
             client_id = COALESCE(client_id, $1),
             client_code = COALESCE(NULLIF(TRIM(client_code), ''), $2),
             login_id = COALESCE(NULLIF(TRIM(login_id), ''), $3),
             password_hash = COALESCE(password_hash, $4),
             email = COALESCE(NULLIF(TRIM(email), ''), $5),
             mobile = COALESCE(NULLIF(TRIM(mobile), ''), $6),
             billing_city = COALESCE(NULLIF(TRIM(billing_city), ''), $7),
             preference = COALESCE(NULLIF(TRIM(preference), ''), $8),
             client_source = COALESCE(NULLIF(TRIM(client_source), ''), $9),
             offer_note = COALESCE(offer_note, $10),
             offer_updated_at = COALESCE(offer_updated_at, $11),
             created_by_id = COALESCE(created_by_id, $12),
             created_by_name = COALESCE(created_by_name, $13),
             updated_by_id = COALESCE(updated_by_id, $14),
             updated_by_name = COALESCE(updated_by_name, $15)
           WHERE id = $16`,
          [
            sc.id,
            mergedCode,
            cleanLogin,
            sc.password_hash || null,
            sc.email || null,
            sc.phone || null,
            sc.city || null,
            sc.preference || null,
            sc.client_source || 'OFFLINE',
            sc.offer_note || null,
            sc.offer_updated_at || null,
            sc.created_by_id || null,
            sc.created_by_name || null,
            sc.updated_by_id || null,
            sc.updated_by_name || null,
            existing.id,
          ]
        );
      } else {
        const { seq, code: accCode } = allocNextAcc(sc.shop_id);
        const finalClientCode = allocClientCode(sc.shop_id, cleanCode || `CL-${1000 + Number(sc.id)}`);
        await dbExec(
          `INSERT INTO shop_accounts (
            id, shop_id, account_seq, account_code, account_name, account_group, account_type,
            currency, location, as_of_date, is_active,
            client_id, client_code, login_id, password_hash,
            billing_acc_name, billing_city, mobile, email,
            preference, client_source, offer_note, offer_updated_at,
            created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,'SUNDRY_DEBTORS','CLIENT',
            'INR','MAIN_VAULT',COALESCE($6::date, CURRENT_DATE),TRUE,
            $7,$8,$9,$10,
            $5,$11,$12,$13,
            $14,$15,$16,$17,
            $18,$19,COALESCE($20, NOW()),$21,$22,COALESCE($23, $20, NOW())
          )`,
          [
            crypto.randomUUID(),
            sc.shop_id,
            seq,
            accCode,
            sc.full_name || finalClientCode,
            sc.created_at || null,
            sc.id,
            finalClientCode,
            cleanLogin,
            sc.password_hash || null,
            sc.city || null,
            sc.phone || null,
            sc.email || null,
            sc.preference || null,
            sc.client_source || 'OFFLINE',
            sc.offer_note || null,
            sc.offer_updated_at || null,
            sc.created_by_id || null,
            sc.created_by_name || 'Legacy Backfill',
            sc.created_at || null,
            sc.updated_by_id || null,
            sc.updated_by_name || null,
            sc.updated_at || null,
          ]
        );
      }
    }

    await dbExec(`DROP TABLE IF EXISTS storefront_customers`);
  }

  // Advance sequence strictly above max(client_id)
  const maxRes = await dbExec(`SELECT COALESCE(MAX(client_id), 0)::int AS max_cid FROM shop_accounts`);
  const maxCid = Number(maxRes.rows[0]?.max_cid || 0);
  await dbExec(
    `SELECT setval('shop_accounts_client_id_seq', $1, $2)`,
    [Math.max(1, maxCid), maxCid > 0]
  );

  // Backfill any CLIENT rows missing client_id or client_code
  const missingClients = await dbExec(
    `SELECT id, shop_id, client_id, client_code FROM shop_accounts
     WHERE UPPER(account_type) = 'CLIENT' AND (client_id IS NULL OR COALESCE(TRIM(client_code), '') = '')
     ORDER BY shop_id ASC, account_seq ASC`
  );
  for (const row of missingClients.rows || []) {
    const cid = row.client_id || (await allocateNextClientIntegerId(dbExec));
    const code = row.client_code || (await generateNextClientCode(row.shop_id, dbExec));
    await dbExec(
      `UPDATE shop_accounts SET client_id = $1, client_code = $2 WHERE id = $3`,
      [cid, code, row.id]
    );
  }
};

export const ensureCanonicalAccountsSchema = async () => {
  if (canonicalReady) return;
  if (canonicalPromise) return canonicalPromise;

  canonicalPromise = (async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const dbExec = (sql, params) => client.query(sql, params);

      await dbExec(`CREATE SEQUENCE IF NOT EXISTS shop_accounts_client_id_seq START 1`);

      await dbExec(`
        CREATE TABLE IF NOT EXISTS shop_accounts (
          id VARCHAR(36) PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          account_seq INTEGER NOT NULL DEFAULT 1,
          account_code VARCHAR(60) NOT NULL,
          account_name VARCHAR(255) NOT NULL,
          account_group VARCHAR(120) NOT NULL,
          account_type VARCHAR(80) NOT NULL,
          department VARCHAR(120),
          currency VARCHAR(40) DEFAULT 'INR',
          location VARCHAR(80) DEFAULT 'MAIN_VAULT',
          stamp VARCHAR(120),
          as_of_date DATE DEFAULT CURRENT_DATE,
          close_date DATE,
          is_active BOOLEAN DEFAULT TRUE,
          dp_qty_enabled BOOLEAN DEFAULT FALSE,
          client_id INTEGER NULL,
          client_code VARCHAR(40),
          employee_id VARCHAR(60),
          more_employee_details BOOLEAN DEFAULT FALSE,
          login_id VARCHAR(120),
          password_hash TEXT,
          preference TEXT,
          client_source VARCHAR(30) DEFAULT 'OFFLINE',
          offer_note TEXT,
          offer_updated_at TIMESTAMP WITH TIME ZONE,
          opening_amount NUMERIC(16, 2) DEFAULT 0,
          opening_exchange_rate NUMERIC(12, 4) DEFAULT 1,
          opening_base_amount NUMERIC(16, 2) DEFAULT 0,
          opening_drcr VARCHAR(4) DEFAULT 'Dr',
          maintain_bill_wise BOOLEAN DEFAULT FALSE,
          opening_posted_hash VARCHAR(64),
          opening_posted_at TIMESTAMP WITH TIME ZONE,
          billing_acc_name VARCHAR(255),
          billing_address_1 TEXT,
          billing_address_2 TEXT,
          billing_city VARCHAR(120),
          billing_pincode VARCHAR(30),
          billing_state VARCHAR(120),
          billing_state_code VARCHAR(10),
          billing_country VARCHAR(100) DEFAULT 'India',
          mobile VARCHAR(40),
          contact_no VARCHAR(40),
          fax VARCHAR(40),
          email VARCHAR(180),
          web VARCHAR(255),
          same_as_billing BOOLEAN DEFAULT TRUE,
          shipping_addresses JSONB DEFAULT '[]'::jsonb,
          contact_person VARCHAR(180),
          gstin VARCHAR(30),
          pan_no VARCHAR(30),
          iec_code VARCHAR(50),
          uid_no VARCHAR(50),
          other_1 VARCHAR(120),
          other_2 VARCHAR(120),
          other_3 VARCHAR(120),
          remarks TEXT,
          price_type VARCHAR(80),
          tds_applicable BOOLEAN DEFAULT FALSE,
          tds_percent NUMERIC(6, 2) DEFAULT 0,
          tcs_applicable BOOLEAN DEFAULT FALSE,
          tcs_percent NUMERIC(6, 2) DEFAULT 0,
          discount_percent NUMERIC(6, 2) DEFAULT 0,
          credit_days INTEGER DEFAULT 0,
          no_of_inst INTEGER DEFAULT 0,
          credit_limit NUMERIC(16, 2) DEFAULT 0,
          dob DATE,
          target_amount NUMERIC(16, 2) DEFAULT 0,
          tax_percent NUMERIC(6, 2) DEFAULT 0,
          rate_preference VARCHAR(40) DEFAULT 'PRICE_ON_SALE',
          margin_percent NUMERIC(6, 2) DEFAULT 0,
          salesman_name VARCHAR(180),
          comm1_percent NUMERIC(6, 2) DEFAULT 0,
          comm2_percent NUMERIC(6, 2) DEFAULT 0,
          bank_primary JSONB DEFAULT '{}'::jsonb,
          bank_secondary JSONB DEFAULT '{}'::jsonb,
          attachment_url TEXT,
          attachment_file_id VARCHAR(36),
          attachment_driver VARCHAR(30),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )
      `);

      await dbExec(`ALTER TABLE shop_accounts ADD COLUMN IF NOT EXISTS password_hash TEXT`);
      await dbExec(`ALTER TABLE shop_accounts ADD COLUMN IF NOT EXISTS preference TEXT`);
      await dbExec(`ALTER TABLE shop_accounts ADD COLUMN IF NOT EXISTS client_source VARCHAR(30) DEFAULT 'OFFLINE'`);
      await dbExec(`ALTER TABLE shop_accounts ADD COLUMN IF NOT EXISTS offer_note TEXT`);
      await dbExec(`ALTER TABLE shop_accounts ADD COLUMN IF NOT EXISTS offer_updated_at TIMESTAMP WITH TIME ZONE`);

      // Child tables without legacy storefront_customers FK constraints
      await dbExec(`
        CREATE TABLE IF NOT EXISTS storefront_customer_carts (
          id SERIAL PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          customer_id INTEGER NOT NULL,
          item_id VARCHAR(36) NOT NULL,
          sku_bom_id VARCHAR(36),
          sku VARCHAR(80),
          item_name VARCHAR(200),
          image_url TEXT,
          unit_price NUMERIC(12,2) DEFAULT 0,
          catalogue_id VARCHAR(36),
          source_catalogue_token VARCHAR(80),
          catalogue_title VARCHAR(200),
          quantity INTEGER NOT NULL DEFAULT 1,
          selected_variant VARCHAR(120) DEFAULT '',
          updated_at TIMESTAMP DEFAULT NOW(),
          UNIQUE(customer_id, item_id, selected_variant)
        )
      `);
      await dbExec(`ALTER TABLE storefront_customer_carts DROP CONSTRAINT IF EXISTS storefront_customer_carts_item_id_fkey`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS sku_bom_id VARCHAR(36)`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS sku VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS item_name VARCHAR(200)`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS image_url TEXT`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12,2) DEFAULT 0`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS catalogue_id VARCHAR(36)`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS source_catalogue_token VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_customer_carts ADD COLUMN IF NOT EXISTS catalogue_title VARCHAR(200)`);

      await dbExec(`
        CREATE TABLE IF NOT EXISTS storefront_inquiries (
          id SERIAL PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          customer_id INTEGER NULL,
          customer_name VARCHAR(150) NOT NULL,
          email VARCHAR(180),
          phone VARCHAR(40) NOT NULL,
          item_id VARCHAR(36) NULL,
          sku_bom_id VARCHAR(36),
          sku VARCHAR(80),
          catalogue_id VARCHAR(36),
          source_catalogue_token VARCHAR(80),
          catalogue_title VARCHAR(200),
          subject VARCHAR(255),
          message TEXT NOT NULL,
          status VARCHAR(40) DEFAULT 'NEW',
          owner_reply TEXT,
          reference_image TEXT,
          created_at TIMESTAMP DEFAULT NOW()
        )
      `);
      await dbExec(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS reference_image TEXT`);
      await dbExec(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS sku_bom_id VARCHAR(36)`);
      await dbExec(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS sku VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS catalogue_id VARCHAR(36)`);
      await dbExec(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS source_catalogue_token VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_inquiries ADD COLUMN IF NOT EXISTS catalogue_title VARCHAR(200)`);

      await dbExec(`
        CREATE TABLE IF NOT EXISTS storefront_orders (
          id SERIAL PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          customer_id INTEGER NULL,
          customer_name VARCHAR(150),
          customer_phone VARCHAR(40),
          items JSONB NOT NULL,
          total_amount NUMERIC(12,2) DEFAULT 0,
          offer_note TEXT,
          status VARCHAR(40) DEFAULT 'CONFIRMED',
          payment_method VARCHAR(40) DEFAULT 'INQUIRY',
          payment_status VARCHAR(40) DEFAULT 'PENDING',
          razorpay_order_id VARCHAR(120),
          razorpay_payment_id VARCHAR(120),
          accounting_invoice_no VARCHAR(80),
          catalogue_id VARCHAR(36),
          source_catalogue_token VARCHAR(80),
          catalogue_title VARCHAR(200),
          created_at TIMESTAMP DEFAULT NOW()
        )
      `);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) DEFAULT 'INQUIRY'`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(40) DEFAULT 'PENDING'`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(120)`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(120)`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS accounting_invoice_no VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS catalogue_id VARCHAR(36)`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS source_catalogue_token VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS catalogue_title VARCHAR(200)`);

      await dbExec(`
        CREATE TABLE IF NOT EXISTS storefront_payment_transactions (
          id VARCHAR(36) PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          customer_id INTEGER NOT NULL,
          storefront_order_id INTEGER NULL REFERENCES storefront_orders(id) ON DELETE SET NULL,
          razorpay_order_id VARCHAR(120) NOT NULL,
          razorpay_payment_id VARCHAR(120),
          razorpay_signature TEXT,
          amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
          amount_paise BIGINT NOT NULL DEFAULT 0,
          currency VARCHAR(10) DEFAULT 'INR',
          items_json JSONB DEFAULT '[]'::jsonb,
          notes TEXT,
          catalogue_id VARCHAR(36),
          source_catalogue_token VARCHAR(80),
          catalogue_title VARCHAR(200),
          status VARCHAR(30) DEFAULT 'CREATED',
          paid_at TIMESTAMP,
          created_at TIMESTAMP DEFAULT NOW()
        )
      `);
      await dbExec(`ALTER TABLE storefront_payment_transactions ADD COLUMN IF NOT EXISTS catalogue_id VARCHAR(36)`);
      await dbExec(`ALTER TABLE storefront_payment_transactions ADD COLUMN IF NOT EXISTS source_catalogue_token VARCHAR(80)`);
      await dbExec(`ALTER TABLE storefront_payment_transactions ADD COLUMN IF NOT EXISTS catalogue_title VARCHAR(200)`);
      await dbExec(`CREATE INDEX IF NOT EXISTS idx_sf_carts_cat ON storefront_customer_carts(shop_id, catalogue_id) WHERE catalogue_id IS NOT NULL`);
      await dbExec(`CREATE INDEX IF NOT EXISTS idx_sf_orders_cat ON storefront_orders(shop_id, catalogue_id) WHERE catalogue_id IS NOT NULL`);
      await dbExec(`CREATE INDEX IF NOT EXISTS idx_sf_inquiries_cat ON storefront_inquiries(shop_id, catalogue_id) WHERE catalogue_id IS NOT NULL`);
      await dbExec(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS client_id INTEGER`);

      // Idempotently consolidate & migrate legacy storefront_customers into shop_accounts
      await consolidateLegacyClientsToAccounts(dbExec);

      await dbExec(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_accounts_code ON shop_accounts (shop_id, UPPER(account_code))`
      );
      await dbExec(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_accounts_seq ON shop_accounts (shop_id, account_seq)`
      );
      await dbExec(
        `CREATE INDEX IF NOT EXISTS idx_shop_accounts_shop_type ON shop_accounts (shop_id, account_type, is_active)`
      );
      await dbExec(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_accounts_client_id ON shop_accounts (client_id) WHERE client_id IS NOT NULL`
      );
      await dbExec(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_accounts_shop_client_code ON shop_accounts (shop_id, UPPER(client_code)) WHERE client_code IS NOT NULL AND client_code <> ''`
      );
      await dbExec(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_accounts_shop_client_login ON shop_accounts (shop_id, LOWER(login_id)) WHERE login_id IS NOT NULL AND login_id <> '' AND UPPER(account_type) = 'CLIENT'`
      );
      await dbExec(
        `CREATE INDEX IF NOT EXISTS idx_stock_txns_shop_client ON stock_transactions (shop_id, client_id)`
      );

      await dbExec(`
        CREATE TABLE IF NOT EXISTS shop_account_opening_entries (
          id VARCHAR(36) PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          account_id VARCHAR(36) NOT NULL REFERENCES shop_accounts(id) ON DELETE CASCADE,
          row_order INTEGER DEFAULT 1,
          entry_type VARCHAR(30) DEFAULT 'NEW_REF',
          bill_no VARCHAR(80),
          ref_no VARCHAR(100),
          entry_date DATE,
          currency VARCHAR(30) DEFAULT 'INR',
          exchange_rate NUMERIC(12, 4) DEFAULT 1,
          amount NUMERIC(16, 2) DEFAULT 0,
          base_amount NUMERIC(16, 2) DEFAULT 0,
          drcr VARCHAR(4) DEFAULT 'Dr',
          weight_value NUMERIC(12, 3) DEFAULT 0,
          weight_unit VARCHAR(12) DEFAULT 'g',
          pcs INTEGER DEFAULT 0,
          linked_item_id VARCHAR(36),
          remarks TEXT,
          posted_ledger_ref VARCHAR(120),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )
      `);
      await dbExec(
        `CREATE INDEX IF NOT EXISTS idx_acc_opening_entries_acc ON shop_account_opening_entries (shop_id, account_id, row_order)`
      );

      await dbExec(`
        CREATE TABLE IF NOT EXISTS stock_opening_ledger (
          id VARCHAR(36) PRIMARY KEY,
          shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          source_type VARCHAR(40) NOT NULL DEFAULT 'ACCOUNT_MASTER',
          source_id VARCHAR(36) NOT NULL,
          source_entry_id VARCHAR(36) NOT NULL,
          account_id VARCHAR(36) REFERENCES shop_accounts(id) ON DELETE CASCADE,
          account_code VARCHAR(60),
          party_name VARCHAR(255),
          item_id VARCHAR(36) NULL,
          ref_no VARCHAR(100),
          entry_date DATE DEFAULT CURRENT_DATE,
          drcr VARCHAR(4) DEFAULT 'Dr',
          weight_value NUMERIC(12, 3) DEFAULT 0,
          weight_unit VARCHAR(12) DEFAULT 'g',
          pcs INTEGER DEFAULT 0,
          amount NUMERIC(16, 2) DEFAULT 0,
          currency VARCHAR(30) DEFAULT 'INR',
          exchange_rate NUMERIC(12, 4) DEFAULT 1,
          base_amount NUMERIC(16, 2) DEFAULT 0,
          remarks TEXT,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          UNIQUE (shop_id, source_type, source_entry_id)
        )
      `);
      await dbExec(
        `CREATE INDEX IF NOT EXISTS idx_stock_opening_ledger_shop ON stock_opening_ledger (shop_id, created_at DESC)`
      );

      await ensureAuditColumnsForTables(
        [
          'shop_accounts',
          'shop_account_opening_entries',
          'stock_opening_ledger',
          'storefront_inquiries',
          'storefront_orders',
        ],
        dbExec
      );

      await client.query('COMMIT');
      canonicalReady = true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      canonicalPromise = null;
      client.release();
    }
  })();

  return canonicalPromise;
};
