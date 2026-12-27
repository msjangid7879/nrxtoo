import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureFilesTables } from '../files/filesController.js';
import { ensureModulePricingTable } from '../platformAdmin/platformAdminController.js';
import {
  DEFAULT_TRIAL_DAYS,
  STORAGE_TIER_QUOTA_GB,
  USER_TIER_LIMITS,
  computeShopSubscriptionQuote,
  computeShopValidityState,
  createRazorpayOrderRemote,
  decryptSecret,
  encryptSecret,
  resolveAllowedUserLimit,
  verifyRazorpayPaymentSignature,
  verifyRazorpaySubscriptionSignature,
  verifyRazorpayWebhookSignature,
} from '../../utils/razorpayHelpers.js';
import { resolveHsnCode } from '../../utils/accountingCalculations.js';
import { ensureStorefrontCustomerTables } from '../storefront/storefrontCustomerController.js';

let paymentTablesEnsured = false;

export const ensurePaymentAndSubscriptionTables = async () => {
  if (paymentTablesEnsured) return;

  await ensureFilesTables();
  await ensureModulePricingTable();
  await ensureStorefrontCustomerTables();

  // Shop subscription & validity columns
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(80) DEFAULT 'free_trial'`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(30) DEFAULT 'monthly'`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS plan_status VARCHAR(30) DEFAULT 'TRIAL'`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMP`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMP`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMP`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS selected_bundle VARCHAR(60) DEFAULT 'all'`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS selected_user_tier VARCHAR(40) DEFAULT '1_user'`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS selected_storage_tier VARCHAR(40) DEFAULT 'storage_free'`);
  await query(`ALTER TABLE shops ADD COLUMN IF NOT EXISTS allowed_user_limit INTEGER`);

  // Safe backfill for legacy shops without trial_ends_at / plan_status
  await query(
    `UPDATE shops
     SET trial_ends_at = COALESCE(trial_ends_at, created_at + ($1::text || ' days')::interval),
         current_period_start = COALESCE(current_period_start, created_at),
         plan_status = COALESCE(NULLIF(TRIM(plan_status), ''), 'TRIAL'),
         subscription_plan = COALESCE(NULLIF(TRIM(subscription_plan), ''), 'free_trial')
     WHERE trial_ends_at IS NULL OR plan_status IS NULL OR current_period_start IS NULL`,
    [DEFAULT_TRIAL_DAYS]
  );

  // Platform billing ledger (Shop Owner -> NRXTOO)
  await query(`
    CREATE TABLE IF NOT EXISTS platform_payment_ledger (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      flow_type VARCHAR(30) DEFAULT 'PLATFORM_ORDER',
      razorpay_order_id VARCHAR(120),
      razorpay_subscription_id VARCHAR(120),
      razorpay_payment_id VARCHAR(120),
      razorpay_signature TEXT,
      plan_code VARCHAR(80),
      billing_cycle VARCHAR(30) DEFAULT 'monthly',
      user_tier VARCHAR(40),
      storage_tier VARCHAR(40),
      selected_modules_json JSONB DEFAULT '[]'::jsonb,
      subtotal_amount NUMERIC(12,2) DEFAULT 0,
      gst_amount NUMERIC(12,2) DEFAULT 0,
      amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
      amount_paise BIGINT NOT NULL DEFAULT 0,
      currency VARCHAR(10) DEFAULT 'INR',
      status VARCHAR(30) DEFAULT 'CREATED',
      webhook_event VARCHAR(80),
      raw_meta JSONB DEFAULT '{}'::jsonb,
      created_by VARCHAR(100),
      paid_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_plat_ledger_shop ON platform_payment_ledger (shop_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_plat_ledger_order ON platform_payment_ledger (razorpay_order_id)`);

  // Manual free-trial override audit log
  await query(`
    CREATE TABLE IF NOT EXISTS shop_trial_audit_logs (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      previous_trial_ends_at TIMESTAMP,
      new_trial_ends_at TIMESTAMP NOT NULL,
      extended_days INTEGER,
      reason TEXT,
      adjusted_by VARCHAR(120),
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_trial_audit_shop ON shop_trial_audit_logs (shop_id, created_at DESC)`);

  // Per-shop Razorpay credentials (Customer -> Shop Owner)
  await query(`
    CREATE TABLE IF NOT EXISTS shop_payment_settings (
      shop_id VARCHAR(36) PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
      gateway_provider VARCHAR(30) DEFAULT 'RAZORPAY',
      razorpay_key_id VARCHAR(120) DEFAULT '',
      razorpay_key_secret_encrypted TEXT DEFAULT '',
      is_enabled BOOLEAN DEFAULT FALSE,
      updated_by VARCHAR(100),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  // Storefront order payment columns & transaction ledger
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) DEFAULT 'PENDING'`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) DEFAULT 'REQUEST'`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(120)`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(120)`);
  await query(`ALTER TABLE storefront_orders ADD COLUMN IF NOT EXISTS accounting_invoice_no VARCHAR(100)`);

  await query(`
    CREATE TABLE IF NOT EXISTS storefront_payment_transactions (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      order_id INTEGER REFERENCES storefront_orders(id) ON DELETE SET NULL,
      customer_id INTEGER REFERENCES storefront_customers(id) ON DELETE SET NULL,
      razorpay_order_id VARCHAR(120),
      razorpay_payment_id VARCHAR(120),
      razorpay_signature TEXT,
      amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
      amount_paise BIGINT NOT NULL DEFAULT 0,
      currency VARCHAR(10) DEFAULT 'INR',
      status VARCHAR(30) DEFAULT 'CREATED',
      accounting_invoice_no VARCHAR(100),
      raw_meta JSONB DEFAULT '{}'::jsonb,
      paid_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_sf_pay_shop ON storefront_payment_transactions (shop_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_sf_pay_order ON storefront_payment_transactions (razorpay_order_id)`);

  paymentTablesEnsured = true;
};

/**
 * Auto-flags expired TRIAL or ACTIVE periods as EXPIRED cleanly without deleting any tenant data.
 */
export const syncExpiredShopStatuses = async (shopId = null) => {
  await ensurePaymentAndSubscriptionTables();
  const params = [];
  let whereExtra = '';
  if (shopId) {
    params.push(shopId);
    whereExtra = ` AND id = $1`;
  }
  await query(
    `UPDATE shops
     SET plan_status = 'EXPIRED', updated_at = NOW()
     WHERE (
       (plan_status = 'TRIAL' AND trial_ends_at IS NOT NULL AND trial_ends_at <= NOW())
       OR (plan_status = 'ACTIVE' AND current_period_end IS NOT NULL AND current_period_end <= NOW())
     )${whereExtra}`,
    params
  );
};

export const enrichShopsWithSubscriptionsAndUsage = async (rawShops = []) => {
  await ensurePaymentAndSubscriptionTables();
  await syncExpiredShopStatuses();

  const [userCountsRes, storageRes, pricingRes, paymentCountsRes] = await Promise.all([
    query(`SELECT shop_id, COUNT(*)::int AS created_users FROM users WHERE is_active = TRUE GROUP BY shop_id`),
    query(`SELECT shop_id, COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes FROM shop_files GROUP BY shop_id`),
    query(`SELECT * FROM module_pricing ORDER BY module_key ASC`),
    query(
      `SELECT shop_id, COUNT(*) FILTER (WHERE status = 'CAPTURED')::int AS paid_count,
              COALESCE(SUM(amount_inr) FILTER (WHERE status = 'CAPTURED'), 0)::numeric AS total_paid_inr,
              MAX(paid_at) AS last_paid_at
       FROM platform_payment_ledger
       GROUP BY shop_id`
    ),
  ]);

  const userCountMap = new Map((userCountsRes.rows || []).map((r) => [r.shop_id, Number(r.created_users || 0)]));
  const storageMap = new Map((storageRes.rows || []).map((r) => [r.shop_id, Number(r.used_bytes || 0)]));
  const payCountMap = new Map((paymentCountsRes.rows || []).map((r) => [r.shop_id, r]));
  const pricingRows = pricingRes.rows || [];

  return rawShops.map((shop) => {
    const validity = computeShopValidityState(shop);
    const createdUsers = userCountMap.get(shop.id) ?? Number(shop.user_count || 0);
    const allowedUserLimit = resolveAllowedUserLimit(shop);
    const usedBytes = storageMap.get(shop.id) || 0;
    const quotaGb = STORAGE_TIER_QUOTA_GB[shop.selected_storage_tier]?.gb || 5;
    const quotaBytes = quotaGb * 1024 * 1024 * 1024;
    const storagePercentUsed = Math.min(100, Number(((usedBytes / quotaBytes) * 100).toFixed(2)));
    const enabledKeys = Array.isArray(shop.modules)
      ? shop.modules.filter((m) => m.is_enabled).map((m) => m.module_key)
      : [];

    const quote = computeShopSubscriptionQuote({
      modulePricingRows: pricingRows,
      selectedKeys: enabledKeys,
      billingCycle: shop.billing_cycle || 'monthly',
      userTierId: shop.selected_user_tier || '1_user',
      storageTierId: shop.selected_storage_tier || 'storage_free',
    });

    const pInfo = payCountMap.get(shop.id) || { paid_count: 0, total_paid_inr: 0, last_paid_at: null };

    return {
      ...shop,
      plan_status: validity.plan_status,
      subscription_plan: validity.subscription_plan,
      billing_cycle: validity.billing_cycle,
      trial_ends_at: validity.trial_ends_at,
      current_period_start: validity.current_period_start,
      current_period_end: validity.current_period_end,
      effective_end_at: validity.effective_end_at,
      days_remaining: validity.days_remaining,
      is_expired: validity.is_expired,
      created_users: createdUsers,
      allowed_user_limit: allowedUserLimit,
      storage_used_bytes: usedBytes,
      storage_quota_gb: quotaGb,
      storage_quota_bytes: quotaBytes,
      storage_percent_used: storagePercentUsed,
      quote_total_inr: quote.total_inr,
      paid_transactions_count: Number(pInfo.paid_count || 0),
      total_paid_inr: Number(pInfo.total_paid_inr || 0),
      last_paid_at: pInfo.last_paid_at || null,
    };
  });
};

export const adminAdjustShopTrial = async ({
  shopId,
  extendDays = null,
  trialEndsAt = null,
  reason = '',
  allowedUserLimit = null,
  actor = 'super_admin',
}) => {
  await ensurePaymentAndSubscriptionTables();

  const shopRes = await query(`SELECT * FROM shops WHERE id = $1 LIMIT 1`, [shopId]);
  if (shopRes.rowCount === 0) {
    const err = new Error('Shop not found.');
    err.statusCode = 404;
    throw err;
  }
  const shop = shopRes.rows[0];
  const prevEnd = shop.trial_ends_at ? new Date(shop.trial_ends_at) : new Date();
  const now = new Date();

  let newEnd = null;
  let deltaDays = null;

  if (extendDays !== null && extendDays !== undefined && String(extendDays).trim() !== '') {
    const parsedDays = parseInt(extendDays, 10);
    if (Number.isNaN(parsedDays) || parsedDays < -365 || parsedDays > 3650) {
      const err = new Error('extend_days must be an integer between -365 and 3650.');
      err.statusCode = 400;
      throw err;
    }
    const baseMs = Math.max(now.getTime(), prevEnd.getTime());
    newEnd = new Date(baseMs + parsedDays * 86400000);
    deltaDays = parsedDays;
  } else if (trialEndsAt) {
    const parsedDate = new Date(trialEndsAt);
    if (Number.isNaN(parsedDate.getTime())) {
      const err = new Error('Valid trial_ends_at date is required.');
      err.statusCode = 400;
      throw err;
    }
    newEnd = parsedDate;
    deltaDays = Math.round((newEnd.getTime() - prevEnd.getTime()) / 86400000);
  } else {
    const err = new Error('Provide extend_days or trial_ends_at.');
    err.statusCode = 400;
    throw err;
  }

  const nextStatus =
    shop.plan_status === 'ACTIVE' && shop.current_period_end && new Date(shop.current_period_end) > now
      ? 'ACTIVE'
      : newEnd.getTime() > now.getTime()
      ? 'TRIAL'
      : 'EXPIRED';

  const parsedUserLimit =
    allowedUserLimit !== null && allowedUserLimit !== undefined && String(allowedUserLimit).trim() !== ''
      ? Math.max(1, parseInt(allowedUserLimit, 10))
      : null;

  const updatedRes = await query(
    `UPDATE shops
     SET trial_ends_at = $1,
         plan_status = $2,
         allowed_user_limit = COALESCE($3, allowed_user_limit),
         updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [newEnd, nextStatus, parsedUserLimit, shopId]
  );

  await query(
    `INSERT INTO shop_trial_audit_logs (
      id, shop_id, previous_trial_ends_at, new_trial_ends_at, extended_days, reason, adjusted_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [crypto.randomUUID(), shopId, prevEnd, newEnd, deltaDays, String(reason || '').trim(), String(actor)]
  );

  const enriched = await enrichShopsWithSubscriptionsAndUsage([updatedRes.rows[0]]);
  return enriched[0];
};

export const adminGetShopPaymentsAndTrials = async (shopId) => {
  await ensurePaymentAndSubscriptionTables();
  const [payRes, trialRes] = await Promise.all([
    query(
      `SELECT id, flow_type, razorpay_order_id, razorpay_subscription_id, razorpay_payment_id,
              plan_code, billing_cycle, user_tier, storage_tier, subtotal_amount, gst_amount,
              amount_inr, currency, status, webhook_event, created_by, paid_at, created_at
       FROM platform_payment_ledger
       WHERE shop_id = $1
       ORDER BY created_at DESC`,
      [shopId]
    ),
    query(
      `SELECT * FROM shop_trial_audit_logs WHERE shop_id = $1 ORDER BY created_at DESC`,
      [shopId]
    ),
  ]);
  return {
    payments: payRes.rows || [],
    trial_logs: trialRes.rows || [],
  };
};

// -------------------- FLOW A: SHOP OWNER -> NRXTOO PLATFORM BILLING --------------------

export const getPlatformBillingStatus = async (req, res) => {
  try {
    await ensurePaymentAndSubscriptionTables();
    await syncExpiredShopStatuses(req.shopId);

    const [shopRes, modsRes, pricingRes, usersCountRes, filesUsageRes, ledgerRes, trialRes] =
      await Promise.all([
        query(`SELECT * FROM shops WHERE id = $1 LIMIT 1`, [req.shopId]),
        query(`SELECT module_key, module_name, is_enabled FROM shop_modules WHERE shop_id = $1`, [req.shopId]),
        query(`SELECT * FROM module_pricing ORDER BY module_key ASC`),
        query(`SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND is_active = TRUE`, [req.shopId]),
        query(`SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes FROM shop_files WHERE shop_id = $1`, [req.shopId]),
        query(
          `SELECT id, flow_type, razorpay_order_id, razorpay_subscription_id, razorpay_payment_id,
                  plan_code, billing_cycle, user_tier, storage_tier, subtotal_amount, gst_amount,
                  amount_inr, currency, status, paid_at, created_at
           FROM platform_payment_ledger WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 30`,
          [req.shopId]
        ),
        query(`SELECT * FROM shop_trial_audit_logs WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 10`, [req.shopId]),
      ]);

    if (shopRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Shop not found.' });
    }

    const shop = shopRes.rows[0];
    const validity = computeShopValidityState(shop);
    const enabledKeys = (modsRes.rows || []).filter((m) => m.is_enabled).map((m) => m.module_key);
    const quote = computeShopSubscriptionQuote({
      modulePricingRows: pricingRes.rows || [],
      selectedKeys: enabledKeys,
      billingCycle: shop.billing_cycle || 'monthly',
      userTierId: shop.selected_user_tier || '1_user',
      storageTierId: shop.selected_storage_tier || 'storage_free',
    });

    const quotaGb = STORAGE_TIER_QUOTA_GB[shop.selected_storage_tier]?.gb || 5;
    const quotaBytes = quotaGb * 1024 * 1024 * 1024;
    const usedBytes = Number(filesUsageRes.rows[0]?.used_bytes || 0);
    const storagePercentUsed = Math.min(100, Number(((usedBytes / quotaBytes) * 100).toFixed(2)));
    const createdUsers = Number(usersCountRes.rows[0]?.cnt || 0);
    const allowedUserLimit = resolveAllowedUserLimit(shop);
    const platformKeyId = process.env.RAZORPAY_KEY_ID || '';
    const platformConfigured = Boolean(platformKeyId && process.env.RAZORPAY_KEY_SECRET);

    res.json({
      success: true,
      shop: {
        id: shop.id,
        billing_cycle: shop.billing_cycle || 'monthly',
        selected_bundle: shop.selected_bundle || 'all',
        selected_user_tier: shop.selected_user_tier || '1_user',
        selected_storage_tier: shop.selected_storage_tier || 'storage_free',
      },
      validity,
      quote,
      platform_razorpay_configured: platformConfigured,
      platform_razorpay_key_id: platformKeyId || null,
      usage: {
        created_users: createdUsers,
        allowed_user_limit: allowedUserLimit,
        storage_used_bytes: usedBytes,
        storage_quota_gb: quotaGb,
        storage_quota_bytes: quotaBytes,
        storage_percent_used: storagePercentUsed,
      },
      user_usage: {
        created_users: createdUsers,
        allowed_user_limit: allowedUserLimit,
        selected_user_tier: shop.selected_user_tier || '1_user',
      },
      storage_usage: {
        used_bytes: usedBytes,
        quota_gb: quotaGb,
        quota_bytes: quotaBytes,
        selected_storage_tier: shop.selected_storage_tier || 'storage_free',
      },
      ledger: ledgerRes.rows || [],
      payments: ledgerRes.rows || [],
      trial_logs: trialRes.rows || [],
    });
  } catch (err) {
    console.error('[getPlatformBillingStatus Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load subscription billing status', error: err.message });
  }
};

export const createPlatformBillingOrder = async (req, res) => {
  try {
    await ensurePaymentAndSubscriptionTables();
    const shopId = req.shopId;
    const {
      billing_cycle = 'monthly',
      selected_bundle = 'all',
      selected_module_keys,
      selected_modules,
      selected_user_tier = '1_user',
      selected_storage_tier = 'storage_free',
    } = req.body || {};

    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    if (!keyId || !keySecret) {
      return res.status(400).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Platform Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.',
      });
    }

    const [modsRes, pricingRes] = await Promise.all([
      query(`SELECT module_key, is_enabled FROM shop_modules WHERE shop_id = $1`, [shopId]),
      query(`SELECT * FROM module_pricing ORDER BY module_key ASC`),
    ]);

    const rawModsList = Array.isArray(selected_module_keys)
      ? selected_module_keys
      : Array.isArray(selected_modules)
      ? selected_modules
      : null;
    const enabledKeys =
      rawModsList && rawModsList.length > 0
        ? rawModsList
        : (modsRes.rows || []).filter((m) => m.is_enabled).map((m) => m.module_key);

    const quote = computeShopSubscriptionQuote({
      modulePricingRows: pricingRes.rows || [],
      selectedKeys: enabledKeys,
      billingCycle: billing_cycle,
      userTierId: selected_user_tier,
      storageTierId: selected_storage_tier,
    });

    if (quote.total_inr <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Calculated payable total is ₹0. Enable at least one paid module or tier to pay.',
      });
    }

    const ledgerId = crypto.randomUUID();
    const rzpOrder = await createRazorpayOrderRemote({
      keyId,
      keySecret,
      amountInr: quote.total_inr,
      currency: 'INR',
      receipt: `plat_${shopId.slice(-10)}_${Date.now().toString().slice(-8)}`,
      notes: {
        flow: 'PLATFORM',
        shop_id: shopId,
        ledger_id: ledgerId,
        billing_cycle: quote.billing_cycle,
        user_tier: selected_user_tier,
        storage_tier: selected_storage_tier,
      },
    });

    await query(
      `INSERT INTO platform_payment_ledger (
        id, shop_id, flow_type, razorpay_order_id, plan_code, billing_cycle, user_tier, storage_tier,
        selected_modules_json, subtotal_amount, gst_amount, amount_inr, amount_paise, currency, status, created_by
      ) VALUES ($1,$2,'PLATFORM_ORDER',$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,'INR','CREATED',$13)`,
      [
        ledgerId,
        shopId,
        rzpOrder.id,
        String(selected_bundle || 'all').slice(0, 60),
        quote.billing_cycle,
        selected_user_tier,
        selected_storage_tier,
        JSON.stringify(enabledKeys),
        quote.subtotal_amount,
        quote.gst_amount,
        quote.total_inr,
        rzpOrder.amount,
        req.user?.userId || 'admin',
      ]
    );

    res.status(201).json({
      success: true,
      order_id: rzpOrder.id,
      razorpay_order_id: rzpOrder.id,
      amount_paise: rzpOrder.amount,
      amount_inr: quote.total_inr,
      currency: 'INR',
      key_id: keyId,
      ledger_id: ledgerId,
      quote,
    });
  } catch (err) {
    console.error('[createPlatformBillingOrder Error]:', err);
    res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || 'PLATFORM_ORDER_ERROR',
      message: err.message || 'Failed to create Razorpay subscription order',
    });
  }
};

export const activateShopSubscriptionFromLedger = async (dbQuery, ledgerRow, paymentId, signature, webhookEvent = null) => {
  const cycleDays = ledgerRow.billing_cycle === 'yearly' ? 365 : 30;
  const periodStart = new Date();
  const periodEnd = new Date(periodStart.getTime() + cycleDays * 86400000);
  const tierSeats = USER_TIER_LIMITS[ledgerRow.user_tier]?.seats || null;

  await dbQuery(
    `UPDATE platform_payment_ledger
     SET razorpay_payment_id = COALESCE($1, razorpay_payment_id),
         razorpay_signature = COALESCE($2, razorpay_signature),
         status = 'CAPTURED',
         webhook_event = COALESCE($3, webhook_event),
         paid_at = COALESCE(paid_at, NOW())
     WHERE id = $4`,
    [paymentId || null, signature || null, webhookEvent, ledgerRow.id]
  );

  await dbQuery(
    `UPDATE shops
     SET subscription_plan = $1,
         selected_bundle = $1,
         billing_cycle = $2,
         selected_user_tier = COALESCE($3, selected_user_tier),
         selected_storage_tier = COALESCE($4, selected_storage_tier),
         allowed_user_limit = COALESCE($5, allowed_user_limit),
         plan_status = 'ACTIVE',
         current_period_start = $6,
         current_period_end = $7,
         updated_at = NOW()
     WHERE id = $8`,
    [
      ledgerRow.plan_code || 'paid_suite',
      ledgerRow.billing_cycle || 'monthly',
      ledgerRow.user_tier || null,
      ledgerRow.storage_tier || null,
      tierSeats,
      periodStart,
      periodEnd,
      ledgerRow.shop_id,
    ]
  );

  if (Array.isArray(ledgerRow.selected_modules_json) && ledgerRow.selected_modules_json.length > 0) {
    for (const modKey of ledgerRow.selected_modules_json) {
      await dbQuery(
        `UPDATE shop_modules SET is_enabled = TRUE WHERE shop_id = $1 AND module_key = $2`,
        [ledgerRow.shop_id, modKey]
      );
    }
  }
};

export const verifyPlatformBillingPayment = async (req, res) => {
  const client = await getClient();
  try {
    await ensurePaymentAndSubscriptionTables();
    const { razorpay_order_id, razorpay_subscription_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';

    if (!keySecret) {
      return res.status(400).json({ success: false, message: 'Platform Razorpay secret not configured.' });
    }
    if (!razorpay_payment_id || !razorpay_signature || (!razorpay_order_id && !razorpay_subscription_id)) {
      return res.status(400).json({ success: false, message: 'Payment verification parameters are incomplete.' });
    }

    const validSig = razorpay_subscription_id
      ? verifyRazorpaySubscriptionSignature({
          subscriptionId: razorpay_subscription_id,
          paymentId: razorpay_payment_id,
          signature: razorpay_signature,
          keySecret,
        })
      : verifyRazorpayPaymentSignature({
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          signature: razorpay_signature,
          keySecret,
        });

    if (!validSig) {
      return res.status(400).json({ success: false, message: 'Invalid Razorpay payment signature.' });
    }

    await client.query('BEGIN');
    const ledgerRes = await client.query(
      `SELECT * FROM platform_payment_ledger
       WHERE shop_id = $1 AND (razorpay_order_id = $2 OR razorpay_subscription_id = $3)
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [req.shopId, razorpay_order_id || '', razorpay_subscription_id || '']
    );
    if (ledgerRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Matching platform order not found for this shop.' });
    }

    await activateShopSubscriptionFromLedger(
      (sql, params) => client.query(sql, params),
      ledgerRes.rows[0],
      razorpay_payment_id,
      razorpay_signature
    );

    const shopRes = await client.query(`SELECT * FROM shops WHERE id = $1`, [req.shopId]);
    await client.query('COMMIT');

    res.json({
      success: true,
      message: 'Subscription payment verified and shop plan activated.',
      shop: shopRes.rows[0],
      validity: computeShopValidityState(shopRes.rows[0]),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[verifyPlatformBillingPayment Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to verify payment', error: err.message });
  } finally {
    client.release();
  }
};

export const handleRazorpayWebhook = async (req, res) => {
  const client = await getClient();
  try {
    await ensurePaymentAndSubscriptionTables();
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || '';

    if (!webhookSecret || !verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret })) {
      return res.status(400).json({ success: false, message: 'Invalid webhook signature.' });
    }

    const event = req.body?.event;
    if (event !== 'payment.captured' && event !== 'subscription.charged') {
      return res.json({ success: true, ignored: true, event });
    }

    const payEntity = req.body?.payload?.payment?.entity || {};
    const subEntity = req.body?.payload?.subscription?.entity || {};
    const orderId = payEntity.order_id || '';
    const subId = subEntity.id || '';
    const paymentId = payEntity.id || '';

    await client.query('BEGIN');
    const ledgerRes = await client.query(
      `SELECT * FROM platform_payment_ledger
       WHERE ($1 <> '' AND razorpay_order_id = $1) OR ($2 <> '' AND razorpay_subscription_id = $2)
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [orderId, subId]
    );

    if (ledgerRes.rowCount > 0) {
      await activateShopSubscriptionFromLedger(
        (sql, params) => client.query(sql, params),
        ledgerRes.rows[0],
        paymentId,
        signature,
        event
      );
    } else if (subId && subEntity.notes?.shop_id) {
      // Recurring subscription renewal charge not initiated via local order row
      const ledgerId = crypto.randomUUID();
      const amountPaise = Number(payEntity.amount || 0);
      const cycle = subEntity.notes.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
      const ins = await client.query(
        `INSERT INTO platform_payment_ledger (
          id, shop_id, flow_type, razorpay_subscription_id, razorpay_payment_id, razorpay_signature,
          plan_code, billing_cycle, user_tier, storage_tier, amount_inr, amount_paise, status, webhook_event, paid_at
        ) VALUES ($1,$2,'WEBHOOK',$3,$4,$5,$6,$7,$8,$9,$10,$11,'CAPTURED',$12,NOW())
        RETURNING *`,
        [
          ledgerId,
          subEntity.notes.shop_id,
          subId,
          paymentId,
          signature,
          subEntity.notes.plan_code || 'subscription',
          cycle,
          subEntity.notes.user_tier || null,
          subEntity.notes.storage_tier || null,
          amountPaise / 100,
          amountPaise,
          event,
        ]
      );
      await activateShopSubscriptionFromLedger(
        (sql, params) => client.query(sql, params),
        ins.rows[0],
        paymentId,
        signature,
        event
      );
    }

    await client.query('COMMIT');
    res.json({ success: true, event, processed: true });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[handleRazorpayWebhook Error]:', err);
    res.status(500).json({ success: false, message: 'Webhook processing failed', error: err.message });
  } finally {
    client.release();
  }
};

// -------------------- FLOW B: CUSTOMER -> SHOP OWNER STOREFRONT RAZORPAY --------------------

export const getShopPublicPaymentConfig = async (shopId) => {
  await ensurePaymentAndSubscriptionTables();
  const r = await query(
    `SELECT razorpay_key_id, razorpay_key_secret_encrypted, is_enabled
     FROM shop_payment_settings WHERE shop_id = $1 LIMIT 1`,
    [shopId]
  );
  const row = r.rows[0];
  const ready = Boolean(row?.is_enabled && row?.razorpay_key_id && row?.razorpay_key_secret_encrypted);
  return {
    online_payment_enabled: ready,
    razorpay_key_id: ready ? row.razorpay_key_id : '',
  };
};

export const getStorefrontPaymentSettings = async (req, res) => {
  try {
    await ensurePaymentAndSubscriptionTables();
    const r = await query(
      `SELECT gateway_provider, razorpay_key_id,
              (COALESCE(razorpay_key_secret_encrypted, '') <> '') AS has_key_secret,
              is_enabled, updated_at
       FROM shop_payment_settings
       WHERE shop_id = $1 LIMIT 1`,
      [req.shopId]
    );
    const row = r.rows[0] || {
      gateway_provider: 'RAZORPAY',
      razorpay_key_id: '',
      has_key_secret: false,
      is_enabled: false,
    };
    res.json({
      success: true,
      settings: {
        gateway_provider: row.gateway_provider || 'RAZORPAY',
        key_id: row.razorpay_key_id || '',
        has_key_secret: Boolean(row.has_key_secret),
        is_enabled: Boolean(row.is_enabled),
        updated_at: row.updated_at || null,
      },
    });
  } catch (err) {
    console.error('[getStorefrontPaymentSettings Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load payment settings', error: err.message });
  }
};

export const updateStorefrontPaymentSettings = async (req, res) => {
  try {
    await ensurePaymentAndSubscriptionTables();
    const { key_id = '', key_secret = '', is_enabled = false } = req.body || {};

    const cleanKeyId = String(key_id || '').trim();
    const existingRes = await query(
      `SELECT razorpay_key_secret_encrypted FROM shop_payment_settings WHERE shop_id = $1 LIMIT 1`,
      [req.shopId]
    );
    const existingEncrypted = existingRes.rows[0]?.razorpay_key_secret_encrypted || '';
    const nextEncrypted = String(key_secret || '').trim()
      ? encryptSecret(key_secret)
      : existingEncrypted;

    if (Boolean(is_enabled) && (!cleanKeyId || !nextEncrypted)) {
      return res.status(400).json({
        success: false,
        message: 'Both Razorpay Key ID and Key Secret are required before enabling Storefront Checkout.',
      });
    }

    const updated = await query(
      `INSERT INTO shop_payment_settings (
        shop_id, gateway_provider, razorpay_key_id, razorpay_key_secret_encrypted, is_enabled, updated_by, updated_at
      ) VALUES ($1,'RAZORPAY',$2,$3,$4,$5,NOW())
      ON CONFLICT (shop_id)
      DO UPDATE SET
        razorpay_key_id = EXCLUDED.razorpay_key_id,
        razorpay_key_secret_encrypted = EXCLUDED.razorpay_key_secret_encrypted,
        is_enabled = EXCLUDED.is_enabled,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW()
      RETURNING gateway_provider, razorpay_key_id, (COALESCE(razorpay_key_secret_encrypted, '') <> '') AS has_key_secret, is_enabled, updated_at`,
      [req.shopId, cleanKeyId, nextEncrypted, Boolean(is_enabled), req.user?.userId || 'admin']
    );

    const row = updated.rows[0];
    res.json({
      success: true,
      message: 'Storefront Razorpay settings saved.',
      settings: {
        gateway_provider: row.gateway_provider,
        key_id: row.razorpay_key_id,
        has_key_secret: Boolean(row.has_key_secret),
        is_enabled: Boolean(row.is_enabled),
        updated_at: row.updated_at,
      },
    });
  } catch (err) {
    console.error('[updateStorefrontPaymentSettings Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to save payment settings', error: err.message });
  }
};

export const linkPaidStorefrontOrderToAccounting = async ({
  dbQuery,
  shopId,
  order,
  customer,
  cartItems,
  razorpayPaymentId,
}) => {
  await dbQuery(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(5,2) DEFAULT 0`);
  await dbQuery(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await dbQuery(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT NULL`);
  await dbQuery(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);
  await dbQuery(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS supply_type VARCHAR(20) DEFAULT 'INTRA'`);

  const invoiceNo = `WEB-${order.id}`;

  for (let i = 0; i < (cartItems || []).length; i++) {
    const ci = cartItems[i];
    const itemRes = await dbQuery(
      `SELECT id, name, category, hsn_code, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [ci.item_id, shopId]
    );
    if (itemRes.rowCount === 0) continue;

    const inv = itemRes.rows[0];
    const qty = Math.max(1, Number(ci.quantity || 1));
    const curStock = Number(inv.current_stock || 0);
    const nextStock = Math.max(0, curStock - qty);
    const minStock = Number(inv.minimum_stock || 0);
    const nextStatus = nextStock <= 0 ? 'OUT_OF_STOCK' : nextStock <= minStock ? 'LOW_STOCK' : 'IN_STOCK';

    await dbQuery(
      `UPDATE inventory_items SET current_stock = $1, status = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
      [nextStock, nextStatus, ci.item_id, shopId]
    );

    const unitPrice = Number(ci.selling_price || 0);
    const lineTotal = Math.round((qty * unitPrice + Number.EPSILON) * 100) / 100;
    const hsnCode = resolveHsnCode(inv.category, inv.name, inv.hsn_code);
    const txnId = `txn-web-${order.id}-${i}`;

    await dbQuery(
      `INSERT INTO stock_transactions (
        id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
        party_name, party_contact, client_id, invoice_no, payment_method, gst_percent,
        supply_type, hsn_code, paid_amount, notes
      ) VALUES ($1,$2,$3,'SALE',$4,$5,$6,$7,$8,$9,$10,'RAZORPAY',0,'INTRA',$11,$12,$13)
      ON CONFLICT DO NOTHING`,
      [
        txnId,
        shopId,
        ci.item_id,
        qty,
        unitPrice,
        lineTotal,
        customer.full_name,
        customer.phone || '',
        customer.id,
        invoiceNo,
        hsnCode,
        lineTotal,
        `Online Storefront Order #${order.id} (Razorpay: ${razorpayPaymentId || ''})`,
      ]
    );
  }

  return invoiceNo;
};
