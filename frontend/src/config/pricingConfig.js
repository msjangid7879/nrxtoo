export const FREE_TRIAL_DAYS = Number(import.meta.env?.VITE_FREE_TRIAL_DAYS || 14);
export const GST_RATE = 0.18;
export const ALL_BUNDLE_DISCOUNT_PCT = 15;
export const ANNUAL_DISCOUNT_PCT = 20;
export const STARTER_STACK_KEYS = ['inventory', 'accounting'];

export const DEFAULT_USER_TIERS = [
  { id: '1_user', label: '1 User', seats: 1, monthly_price: 0, yearly_price: 0, description: 'Owner / Single Operator' },
  { id: '10_users', label: '10 Users', seats: 10, monthly_price: 299, yearly_price: 2870, description: 'Showroom & Sales Team' },
  { id: '50_users', label: '50 Users', seats: 50, monthly_price: 899, yearly_price: 8630, description: 'Multi-Counter & Workshop' },
  { id: '100_plus_users', label: '100+ Users', seats: 100, monthly_price: 1699, yearly_price: 16310, description: 'Enterprise & Factory Scale' },
];

export const DEFAULT_STORAGE_TIERS = [
  { id: 'storage_free', label: '5 GB Starter', capacity_gb: 5, monthly_price: 0, yearly_price: 0, is_free_baseline: true, description: 'Included baseline media storage' },
  { id: 'storage_25', label: '25 GB Vault', capacity_gb: 25, monthly_price: 99, yearly_price: 950, is_free_baseline: false, description: 'Logos, banners & 500+ SKU photos' },
  { id: 'storage_100', label: '100 GB Studio', capacity_gb: 100, monthly_price: 242, yearly_price: 2323, is_free_baseline: false, description: 'High-res multi-view SKUs & QC archives' },
  { id: 'storage_500', label: '500 GB Enterprise', capacity_gb: 500, monthly_price: 748, yearly_price: 7181, is_free_baseline: false, description: 'Full factory & multi-branch archive' },
];

export const calculatePricingBreakdown = ({
  modules = [],
  selectedKeys = [],
  billingCycle = 'monthly',
  userTier = null,
  storageTier = null,
} = {}) => {
  const activeSet = new Set(selectedKeys);
  const selectedModules = modules.filter((m) => activeSet.has(m.module_key));

  const monthlyListTotal = selectedModules.reduce(
    (sum, m) => sum + Number(m.monthly_price || 0),
    0
  );

  const rawPeriodSubtotal = selectedModules.reduce((sum, m) => {
    const monthly = Number(m.monthly_price || 0);
    if (billingCycle === 'yearly') {
      const explicitYearly = Number(m.yearly_price || 0);
      if (explicitYearly > 0 && explicitYearly < monthly * 12) {
        return sum + explicitYearly;
      }
      return sum + Math.round(monthly * 12 * (1 - ANNUAL_DISCOUNT_PCT / 100));
    }
    return sum + monthly;
  }, 0);

  const allKeys = modules.map((m) => m.module_key);
  const isAllBundle =
    allKeys.length > 0 && allKeys.every((k) => activeSet.has(k));

  const bundleDiscount = isAllBundle
    ? Math.round(rawPeriodSubtotal * (ALL_BUNDLE_DISCOUNT_PCT / 100))
    : 0;

  const userTierCost = userTier
    ? Number(billingCycle === 'yearly' ? userTier.yearly_price || 0 : userTier.monthly_price || 0)
    : 0;

  const storageTierCost = storageTier
    ? Number(billingCycle === 'yearly' ? storageTier.yearly_price || 0 : storageTier.monthly_price || 0)
    : 0;

  const modulesAfterDiscount = Math.max(0, rawPeriodSubtotal - bundleDiscount);
  const afterDiscount = modulesAfterDiscount + userTierCost + storageTierCost;
  const gstAmount = Math.round(afterDiscount * GST_RATE);
  const grandTotal = afterDiscount + gstAmount;
  const monthlyEquivalent =
    billingCycle === 'yearly' ? Math.round(afterDiscount / 12) : afterDiscount;
  const monthlyEquivalentWithGst =
    billingCycle === 'yearly' ? Math.round(grandTotal / 12) : grandTotal;

  const annualSavings =
    billingCycle === 'yearly'
      ? Math.max(
          0,
          (monthlyListTotal + Number(userTier?.monthly_price || 0) + Number(storageTier?.monthly_price || 0)) * 12 -
            afterDiscount
        )
      : 0;

  return {
    selectedCount: selectedModules.length,
    totalModuleCount: modules.length,
    isAllBundle,
    monthlyListTotal,
    rawPeriodSubtotal,
    bundleDiscount,
    userTierCost,
    storageTierCost,
    afterDiscount,
    gstAmount,
    grandTotal,
    monthlyEquivalent,
    monthlyEquivalentWithGst,
    annualSavings,
  };
};

export const getTrialDaysRemaining = (trialEndsAt) => {
  if (!trialEndsAt) return null;
  const endMs = new Date(trialEndsAt).getTime();
  if (Number.isNaN(endMs)) return null;
  const diffDays = Math.ceil((endMs - Date.now()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
};
