import React, { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  Gem,
  Lock,
  Mail,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { DEFAULT_STORAGE_TIERS, DEFAULT_USER_TIERS, FREE_TRIAL_DAYS } from '../../config/pricingConfig.js';

export const SignupPage = () => {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialBundle = searchParams.get('bundle') || 'all';
  const initialCycle = searchParams.get('cycle') === 'yearly' ? 'yearly' : 'monthly';
  const initialModulesParam = searchParams.get('modules') || '';
  const initialUserTier = searchParams.get('users') || '1_user';
  const initialStorageTier = searchParams.get('storage') || 'storage_free';

  const [selectedBundle, setSelectedBundle] = useState(initialBundle);
  const [billingCycle, setBillingCycle] = useState(initialCycle);
  const [selectedUserTier, setSelectedUserTier] = useState(initialUserTier);
  const [selectedStorageTier, setSelectedStorageTier] = useState(initialStorageTier);

  const [formData, setFormData] = useState({
    shop_name: '',
    slug: '',
    tagline: 'Certified Hallmark Jewellery & Fine Gemstones',
    address: '',
    phone: '',
    gstin: '',
    currency: 'INR',
    currency_symbol: '₹',
    full_name: '',
    email: '',
    user_id: '',
    password: '',
    confirm_password: '',
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'shop_name' && !prev.slug_manually_edited) {
        next.slug = value
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '');
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (formData.password !== formData.confirm_password) {
      setError('Passwords do not match. Please verify.');
      return;
    }

    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);

    try {
      await signup({
        ...formData,
        trial_days: FREE_TRIAL_DAYS,
        selected_bundle: selectedBundle,
        billing_cycle: billingCycle,
        selected_user_tier: selectedUserTier,
        selected_storage_tier: selectedStorageTier,
        selected_modules: initialModulesParam ? initialModulesParam.split(',').filter(Boolean) : undefined,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed. Please check your information.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center items-center p-4 py-12">
      <div className="w-full max-w-2xl space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-neutral-900 text-white">
            <Gem className="w-5 h-5 text-amber-400" />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 font-serif">
            Register New Jewellery Boutique
          </h1>
          <p className="text-xs text-neutral-500">
            Shop Owner / Admin registration only. Staff accounts are managed from inside your Admin Panel.
          </p>
        </div>

        {/* Form Card */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-6">
          {/* Trial & Bundle Summary Banner */}
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                <span>{FREE_TRIAL_DAYS}-Day Full-Access Free Trial • ₹0 Due Today</span>
              </div>
              <p className="text-[11px] text-amber-800/80">
                Selected stack:{' '}
                <strong className="font-semibold">
                  {selectedBundle === 'starter'
                    ? 'Starter Stack (Inventory + Billing)'
                    : selectedBundle === 'custom'
                    ? 'Custom Module Stack'
                    : 'All Modules Bundle'}
                </strong>{' '}
                ({billingCycle}) •{' '}
                {(DEFAULT_USER_TIERS.find((u) => u.id === selectedUserTier) || DEFAULT_USER_TIERS[0]).label} •{' '}
                {(DEFAULT_STORAGE_TIERS.find((s) => s.id === selectedStorageTier) || DEFAULT_STORAGE_TIERS[0]).label}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSelectedBundle('all')}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                  selectedBundle === 'all'
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-white text-neutral-700 border-neutral-200'
                }`}
              >
                All Modules
              </button>
              <button
                type="button"
                onClick={() => setSelectedBundle('starter')}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                  selectedBundle === 'starter'
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-white text-neutral-700 border-neutral-200'
                }`}
              >
                Starter
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Section 1: Shop Information */}
            <div className="space-y-3.5">
              <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider pb-2 border-b border-neutral-100">
                1. Shop & Showroom Details
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Shop Name *
                  </label>
                  <input
                    type="text"
                    name="shop_name"
                    value={formData.shop_name}
                    onChange={handleInputChange}
                    required
                    placeholder="e.g. Royal Gems & Heritage Jewellers"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Boutique Code *
                  </label>
                  <input
                    type="text"
                    name="slug"
                    value={formData.slug}
                    onChange={(e) => {
                      setFormData({ ...formData, slug: e.target.value.toLowerCase(), slug_manually_edited: true });
                    }}
                    required
                    placeholder="e.g. royal-gems"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-mono text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Tagline
                </label>
                <input
                  type="text"
                  name="tagline"
                  value={formData.tagline}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Showroom Address
                  </label>
                  <input
                    type="text"
                    name="address"
                    value={formData.address}
                    onChange={handleInputChange}
                    placeholder="Suite 401, Gold Souk, Jaipur"
                    className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    placeholder="+91 98290 12345"
                    className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    GSTIN / Tax Registration ID
                  </label>
                  <input
                    type="text"
                    name="gstin"
                    value={formData.gstin}
                    onChange={handleInputChange}
                    placeholder="08AABCN1234F1Z5"
                    className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-mono uppercase text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Currency Symbol
                  </label>
                  <input
                    type="text"
                    name="currency_symbol"
                    value={formData.currency_symbol}
                    onChange={handleInputChange}
                    className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Owner Credentials */}
            <div className="space-y-3.5 pt-2">
              <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider pb-2 border-b border-neutral-100">
                2. Shop Owner Account
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Owner Full Name *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      name="full_name"
                      value={formData.full_name}
                      onChange={handleInputChange}
                      required
                      placeholder="e.g. Rajesh Verma"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                    <User className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Owner Email * (Shop records only)
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleInputChange}
                      required
                      placeholder="owner@yourjewellers.com"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Unique User ID * (Used to sign in instead of email)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="user_id"
                    value={formData.user_id}
                    onChange={handleInputChange}
                    required
                    placeholder="e.g. rajesh_admin"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-mono text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                  <User className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      value={formData.password}
                      onChange={handleInputChange}
                      required
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="confirm_password"
                      value={formData.confirm_password}
                      onChange={handleInputChange}
                      required
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                    />
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Create Boutique & Continue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-neutral-100 text-center space-y-2 text-xs">
            <p className="text-neutral-500">
              Already have a User ID?{' '}
              <Link to="/login" className="font-medium text-amber-700 hover:text-amber-800">
                Sign in &rarr;
              </Link>
            </p>
            <p className="text-[11px] text-neutral-400">
              By registering, you agree to NRXTOO&rsquo;s{' '}
              <Link to="/terms-of-service" className="text-amber-700 hover:underline">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link to="/privacy-policy" className="text-amber-700 hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
            <div>
              <Link to="/" className="text-neutral-400 hover:text-neutral-700 transition-colors">
                &larr; Back to Home
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
