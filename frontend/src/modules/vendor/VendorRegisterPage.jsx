import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  FileBadge2,
  Lock,
  MapPin,
  Phone,
  Store,
  User,
} from 'lucide-react';
import { VENDOR_CATEGORIES } from './vendorConstants.js';
import {
  getVendorToken,
  registerVendorAccount,
  saveVendorSession,
} from './vendorApi.js';

export const VendorRegisterPage = () => {
  const navigate = useNavigate();
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [gstNumber, setGstNumber] = useState('');
  const [city, setCity] = useState('');
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Vendor Registration — NRXTOO';
    if (getVendorToken()) {
      navigate('/vendor/dashboard', { replace: true });
    }
  }, [navigate]);

  const toggleCategory = (cat) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!businessName.trim() || !contactPerson.trim() || !contact.trim() || !password || !city.trim()) {
      setError('Please fill in Business Name, Contact Person, Mobile/Email, Password, and City.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (selectedCategories.length === 0) {
      setError('Please select at least one material category.');
      return;
    }

    setLoading(true);
    try {
      const res = await registerVendorAccount({
        business_name: businessName.trim(),
        contact_person: contactPerson.trim(),
        contact: contact.trim(),
        password,
        gst_number: gstNumber.trim() || null,
        city: city.trim(),
        categories: selectedCategories,
      });

      if (res.success && res.token) {
        saveVendorSession(res.token, res.vendor);
        navigate('/vendor/dashboard', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-2">
          <Link
            to="/"
            className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-neutral-900 text-white"
          >
            <Store className="w-5 h-5 text-amber-400" />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 font-serif">
            Register as Material Vendor
          </h1>
          <p className="text-xs text-neutral-500">
            Create your supplier profile. Accounts start as{' '}
            <span className="font-medium text-amber-800">Pending Approval</span> until approved by a company admin.
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-5">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Business / Vendor Name *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    required
                    placeholder="e.g. Surat Diamond Exports"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                  <Building2 className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Contact Person *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    required
                    placeholder="e.g. Kunal Shah"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                  <User className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Mobile or Email *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    required
                    placeholder="9876543210 or email"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                  <Phone className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Password *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Min. 6 characters"
                    className="w-full pl-9 pr-10 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                  <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  City *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                    placeholder="e.g. Mumbai / Surat / Jaipur"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                  />
                  <MapPin className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  GST Number <span className="text-neutral-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. 24ABCDE1234F1Z5"
                    maxLength={20}
                    className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 uppercase focus:outline-none focus:border-amber-700"
                  />
                  <FileBadge2 className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                </div>
              </div>
            </div>

            {/* Multi-Category Selection */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-medium text-neutral-700">
                  Supplied Categories (Select one or more) *
                </label>
                <span className="text-[11px] text-neutral-400">
                  {selectedCategories.length} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {VENDOR_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-700 text-white border-amber-700'
                          : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer mt-2"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Submit Vendor Registration</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-neutral-100 text-center">
            <Link
              to="/vendor/login"
              className="text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              Already registered? Sign In &rarr;
            </Link>
          </div>
        </div>

        <div className="text-center text-xs text-neutral-400">
          <Link to="/" className="hover:text-neutral-700 transition-colors">
            &larr; Back to nrxtoo.com
          </Link>
        </div>
      </div>
    </div>
  );
};
