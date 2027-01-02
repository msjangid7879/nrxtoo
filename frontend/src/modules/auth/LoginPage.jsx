import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {
  Gem,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export const LoginPage = () => {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    const trimmedUserId = String(userId || '').trim();
    if (!trimmedUserId || !password) {
      setError('Please enter both your User ID and password.');
      return;
    }
    setLoading(true);

    try {
      await login(trimmedUserId, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || 'Login failed. Please verify your User ID and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-neutral-900 text-white">
            <Gem className="w-5 h-5 text-amber-400" />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 font-serif">
            Sign In to Your Boutique
          </h1>
          <p className="text-xs text-neutral-500">
            Enter your unique User ID and password. No email required.
          </p>
        </div>

        {/* Minimalist Form Card */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-5">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                User ID
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => {
                    setUserId(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                  autoComplete="username"
                  placeholder="Enter your User ID"
                  className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-mono text-neutral-900 focus:outline-none focus:border-amber-700"
                />
                <User className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                  autoComplete="current-password"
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

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-neutral-100 text-center">
            <Link
              to="/signup"
              className="text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              New Shop Owner? Register Boutique & Account &rarr;
            </Link>
          </div>
        </div>

        {/* Footer Links */}
        <div className="text-center flex flex-col items-center gap-2 text-xs text-neutral-500">
          <Link to="/outsource/login" className="text-amber-700 hover:text-amber-800 font-medium transition-colors">
            Outsource Partner / Karigar Portal &rarr;
          </Link>
          <Link to="/vendor/login" className="text-amber-700 hover:text-amber-800 font-medium transition-colors">
            Material Vendor / Supplier Portal &rarr;
          </Link>
          <Link to="/platform-admin/login" className="hover:text-neutral-800 transition-colors">
            Network Super Admin Portal &rarr;
          </Link>
          <Link to="/" className="text-neutral-400 hover:text-neutral-700 transition-colors">
            &larr; Back to Home
          </Link>
          <div className="flex items-center gap-3 pt-1 text-[11px] text-neutral-400">
            <Link to="/privacy-policy" className="hover:text-amber-700 transition-colors">
              Privacy Policy
            </Link>
            <span>•</span>
            <Link to="/terms-of-service" className="hover:text-amber-700 transition-colors">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
