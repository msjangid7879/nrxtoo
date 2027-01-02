import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Briefcase, Eye, EyeOff, Lock, Phone } from 'lucide-react';
import {
  getOutsourceToken,
  loginOutsourcePartner,
  saveOutsourceSession,
} from './outsourceApi.js';

export const OutsourceLoginPage = () => {
  const navigate = useNavigate();
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Outsource Partner Login — NRXTOO';
    if (getOutsourceToken()) {
      navigate('/outsource/dashboard', { replace: true });
    }
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!contact.trim() || !password) {
      setError('Please enter your Mobile / Email and Password.');
      return;
    }
    setLoading(true);
    try {
      const res = await loginOutsourcePartner({
        contact: contact.trim(),
        password,
      });
      if (res.success && res.token) {
        saveOutsourceSession(res.token, res.partner);
        navigate('/outsource/dashboard', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link
            to="/"
            className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-neutral-900 text-white"
          >
            <Briefcase className="w-5 h-5 text-amber-400" />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 font-serif">
            Outsource Partner Portal
          </h1>
          <p className="text-xs text-neutral-500">
            Sign in as a Karigar, Workshop, or Outsource Partner to view &amp; manage jobs.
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
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Mobile Number or Email
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => {
                    setContact(e.target.value);
                    if (error) setError('');
                  }}
                  required
                  autoComplete="username"
                  placeholder="9876543210 or partner@example.com"
                  className="w-full pl-9 pr-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-900 focus:outline-none focus:border-amber-700"
                />
                <Phone className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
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
                    if (error) setError('');
                  }}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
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

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In to Partner Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-neutral-100 text-center">
            <Link
              to="/outsource/register"
              className="text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              New Karigar / Outsource Partner? Register Here &rarr;
            </Link>
          </div>
        </div>

        <div className="text-center flex flex-col items-center gap-2 text-xs text-neutral-500">
          <Link to="/login" className="hover:text-neutral-800 transition-colors">
            Company ERP Staff Login &rarr;
          </Link>
          <Link to="/" className="text-neutral-400 hover:text-neutral-700 transition-colors">
            &larr; Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
};
