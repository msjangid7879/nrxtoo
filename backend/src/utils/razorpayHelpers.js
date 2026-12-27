import crypto from 'crypto';

export const DEFAULT_TRIAL_DAYS = Math.max(1, parseInt(process.env.FREE_TRIAL_DAYS || '14', 10) || 14);
export const GST_RATE = 0.18;
export const ALL_BUNDLE_DISCOUNT_PCT = 15;
export const ANNUAL_DISCOUNT_PCT = 20;

export const USER_TIER_LIMITS = {
  '1_user': { seats: 1, monthly_price: 0, yearly_price: 0 },
  '10_users': { seats: 10, monthly_price: 299, yearly_price: 2870 },
  '50_users': { seats: 50, monthly_price: 899, yearly_price: 8630 },
  '100_plus_users': { seats: 100, monthly_price: 1699, yearly_price: 16310 },
};

export const STORAGE_TIER_QUOTA_GB = {
  storage_free: { gb: 5, monthly_price: 0, yearly_price: 0 },
  storage_25: { gb: 25, monthly_price: 99, yearly_price: 950 },
  storage_100: { gb: 100, monthly_price: 242, yearly_price: 2323 },
  storage_500: { gb: 500, monthly_price: 748, yearly_price: 7181 },
};

const getEncryptionKey = () => {
  const raw =
    process.env.RAZORPAY_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'nrxtoo-default-storefront-encryption-key-2026';
  return crypto.createHash('sha256').update(String(raw)).digest();
};

export const encryptSecret = (plainText) => {
  const clean = String(plainText || '').trim();
  if (!clean) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

export const decryptSecret = (cipherPayload) => {
  const raw = String(cipherPayload || '').trim();
  if (!raw) return '';
  const parts = raw.split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
};

const safeTimingEqualHex = (expectedHex, provided) => {
  const a = Buffer.from(String(expectedHex || '').trim().toLowerCase(), 'utf8');
  const b = Buffer.from(String(provided || '').trim().toLowerCase(), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

export const verifyRazorpayPaymentSignature = ({ orderId, paymentId, signature, keySecret }) => {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', String(keySecret))
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeTimingEqualHex(expected, signature);
};

export const verifyRazorpaySubscriptionSignature = ({ subscriptionId, paymentId, signature, keySecret }) => {
  if (!subscriptionId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', String(keySecret))
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');
  return safeTimingEqualHex(expected, signature);
};

export const verifyRazorpayWebhookSignature = ({ rawBody, signature, webhookSecret }) => {
  if (!rawBody || !signature || !webhookSecret) return false;
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto
    .createHmac('sha256', String(webhookSecret))
    .update(payload)
    .digest('hex');
  return safeTimingEqualHex(expected, signature);
};

export const createRazorpayOrderRemote = async ({
  keyId,
  keySecret,
  amountInr,
  currency = 'INR',
  receipt = '',
  notes = {},
  fetchImpl = fetch,
}) => {
  if (!keyId || !keySecret) {
    const err = new Error('Razorpay credentials are not configured.');
    err.code = 'RAZORPAY_NOT_CONFIGURED';
    err.statusCode = 400;
    throw err;
  }

  const amountPaise = Math.round(Number(amountInr || 0) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    const err = new Error('Order amount must be at least ₹1.00 (100 paise) for Razorpay checkout.');
    err.statusCode = 400;
    throw err;
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const response = await fetchImpl('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: String(currency || 'INR').toUpperCase(),
      receipt: String(receipt || `rcpt_${Date.now()}`).slice(0, 40),
      notes,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.id) {
    const msg = data?.error?.description || data?.message || 'Razorpay order creation failed.';
    const err = new Error(msg);
    err.statusCode = response.status >= 400 ? response.status : 502;
    throw err;
  }

  return data;
};

export const computeShopValidityState = (shop = {}, now = new Date()) => {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const rawStatus = String(shop.plan_status || 'TRIAL').toUpperCase();

  const trialEndsAt = shop.trial_ends_at
    ? new Date(shop.trial_ends_at)
    : shop.created_at
    ? new Date(new Date(shop.created_at).getTime() + DEFAULT_TRIAL_DAYS * 86400000)
    : new Date(nowMs + DEFAULT_TRIAL_DAYS * 86400000);

  const periodStart = shop.current_period_start
    ? new Date(shop.current_period_start)
    : shop.created_at
    ? new Date(shop.created_at)
    : new Date(nowMs);

  const periodEnd = shop.current_period_end ? new Date(shop.current_period_end) : null;

  let effectiveStatus = rawStatus;
  let effectiveEndDate = trialEndsAt;

  if (rawStatus === 'CANCELLED') {
    effectiveStatus = 'CANCELLED';
    effectiveEndDate = periodEnd || trialEndsAt;
  } else if (rawStatus === 'ACTIVE' && periodEnd) {
    effectiveEndDate = periodEnd;
    if (periodEnd.getTime() <= nowMs) {
      effectiveStatus = 'EXPIRED';
    }
  } else if (rawStatus === 'TRIAL' || rawStatus === 'EXPIRED') {
    const candidateEnd = periodEnd && periodEnd.getTime() > trialEndsAt.getTime() ? periodEnd : trialEndsAt;
    effectiveEndDate = candidateEnd;
    if (candidateEnd.getTime() <= nowMs) {
      effectiveStatus = 'EXPIRED';
    } else if (rawStatus === 'EXPIRED' && candidateEnd.getTime() > nowMs) {
      effectiveStatus = 'TRIAL';
    }
  }

  const endMs = effectiveEndDate && !Number.isNaN(effectiveEndDate.getTime()) ? effectiveEndDate.getTime() : nowMs;
  const daysRemaining = effectiveStatus === 'CANCELLED' ? 0 : Math.max(0, Math.ceil((endMs - nowMs) / 86400000));

  return {
    plan_status: effectiveStatus,
    subscription_plan: shop.subscription_plan || (effectiveStatus === 'ACTIVE' ? 'paid_suite' : 'free_trial'),
    billing_cycle: shop.billing_cycle || 'monthly',
    trial_ends_at: trialEndsAt.toISOString(),
    current_period_start: periodStart.toISOString(),
    current_period_end: periodEnd ? periodEnd.toISOString() : null,
    effective_end_at: effectiveEndDate ? effectiveEndDate.toISOString() : null,
    days_remaining: daysRemaining,
    is_expired: effectiveStatus === 'EXPIRED' || effectiveStatus === 'CANCELLED',
  };
};

export const resolveAllowedUserLimit = (shop = {}) => {
  const explicit = Number(shop.allowed_user_limit || 0);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
  const tier = USER_TIER_LIMITS[shop.selected_user_tier] || USER_TIER_LIMITS['1_user'];
  return tier.seats;
};

export const computeShopSubscriptionQuote = ({
  modulePricingRows = [],
  selectedKeys = [],
  billingCycle = 'monthly',
  userTierId = '1_user',
  storageTierId = 'storage_free',
} = {}) => {
  const cycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const activeSet = new Set(
    (selectedKeys || []).flatMap((k) => (k === 'accounting' ? ['accounting', 'billing'] : [k]))
  );
  const selectedModules = (modulePricingRows || []).filter((m) => activeSet.has(m.module_key));

  const rawModulesSubtotal = selectedModules.reduce((sum, m) => {
    const monthly = Number(m.monthly_price || 0);
    if (cycle === 'yearly') {
      const explicitYearly = Number(m.yearly_price || 0);
      if (explicitYearly > 0 && explicitYearly < monthly * 12) return sum + explicitYearly;
      return sum + Math.round(monthly * 12 * (1 - ANNUAL_DISCOUNT_PCT / 100));
    }
    return sum + monthly;
  }, 0);

  const allKeys = (modulePricingRows || []).map((m) => m.module_key);
  const isAllBundle = allKeys.length > 0 && allKeys.every((k) => activeSet.has(k));
  const bundleDiscount = isAllBundle ? Math.round(rawModulesSubtotal * (ALL_BUNDLE_DISCOUNT_PCT / 100)) : 0;

  const userTier = USER_TIER_LIMITS[userTierId] || USER_TIER_LIMITS['1_user'];
  const storageTier = STORAGE_TIER_QUOTA_GB[storageTierId] || STORAGE_TIER_QUOTA_GB.storage_free;
  const userTierCost = cycle === 'yearly' ? userTier.yearly_price : userTier.monthly_price;
  const storageTierCost = cycle === 'yearly' ? storageTier.yearly_price : storageTier.monthly_price;

  const subtotal = Math.max(0, rawModulesSubtotal - bundleDiscount) + userTierCost + storageTierCost;
  const gstAmount = Math.round(subtotal * GST_RATE);
  const totalInr = subtotal + gstAmount;

  return {
    billing_cycle: cycle,
    selected_count: selectedModules.length,
    is_all_bundle: isAllBundle,
    raw_modules_subtotal: rawModulesSubtotal,
    bundle_discount: bundleDiscount,
    user_tier_cost: userTierCost,
    storage_tier_cost: storageTierCost,
    subtotal_amount: subtotal,
    gst_amount: gstAmount,
    total_inr: totalInr,
  };
};
