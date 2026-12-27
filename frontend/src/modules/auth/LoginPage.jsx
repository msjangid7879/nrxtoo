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
  const [userId, setUserId] = useState('admin_royal');
  const [password, setPassword] = useState('Admin123!');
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
    setLoading(true);

    try {
      await login(userId, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || 'Login failed. Please verify your User ID and password.');
    } finally {
      setLoading(false);
    }
  };

  const setQuickAccount = (uid, pass) => {
    setUserId(uid);
    setPassword(pass);
    setError(null);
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
                  onChange={(e) => setUserId(e.target.value)}
                  required
                  placeholder="e.g. admin_royal, senior_hr, staff_kavita"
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
                  onChange={(e) => setPassword(e.target.value)}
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

          {/* Quick Role Selection */}
          <div className="pt-5 border-t border-neutral-100">
            <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider block mb-2.5">
              Quick Staff Role Access
            </span>

            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Admin', uid: 'admin_royal', pass: 'Admin123!' },
                { label: 'Senior HR', uid: 'senior_hr', pass: 'HrSenior123!' },
                { label: 'Junior HR', uid: 'junior_hr', pass: 'HrJunior123!' },
                { label: 'Staff', uid: 'staff_kavita', pass: 'Staff123!' },
              ].map((acc) => (
                <button
                  key={acc.uid}
                  type="button"
                  onClick={() => setQuickAccount(acc.uid, acc.pass)}
                  className={`text-left p-2.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                    userId === acc.uid
                      ? 'border-amber-700/50 bg-amber-50/50 text-neutral-900'
                      : 'border-neutral-200 hover:bg-neutral-50 text-neutral-700'
                  }`}
                >
                  <div className="font-medium">{acc.label}</div>
                  <div className="text-[11px] text-neutral-500 font-mono">{acc.uid}</div>
                </button>
              ))}
            </div>
          </div>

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
          <Link to="/platform-admin/login" className="hover:text-neutral-800 transition-colors">
            Network Super Admin Portal &rarr;
          </Link>
          <Link to="/" className="text-neutral-400 hover:text-neutral-700 transition-colors">
            &larr; Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
};
