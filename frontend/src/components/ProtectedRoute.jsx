import React from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Lock, AlertTriangle } from 'lucide-react';

export const ProtectedRoute = ({
  children,
  requiredModule,
  allowedRoles,
  requiredPermission,
}) => {
  const { token, isLoading, isModuleEnabled, hasRole, hasPermission, activeShop } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-700 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-neutral-500 tracking-wide">
            Loading workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredModule && !isModuleEnabled(requiredModule)) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-8 border border-neutral-200 text-center">
          <div className="w-11 h-11 bg-neutral-100 text-neutral-700 rounded-xl flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-neutral-900">Module Unavailable</h2>
          <p className="text-sm text-neutral-500 mt-2">
            This module is currently turned off for{' '}
            <span className="font-medium text-neutral-800">{activeShop?.name || 'this shop'}</span>.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <Link
              to="/dashboard"
              className="w-full py-2.5 px-4 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-xl text-xs transition-colors"
            >
              Return to Master Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const roleAllowed = allowedRoles ? hasRole(allowedRoles) : true;
  const permAllowed = requiredPermission ? hasPermission(requiredPermission) : false;

  if (allowedRoles && !roleAllowed && !permAllowed) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-8 border border-neutral-200 text-center">
          <div className="w-11 h-11 bg-neutral-100 text-neutral-700 rounded-xl flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-neutral-900">Access Restricted</h2>
          <p className="text-sm text-neutral-500 mt-2">
            Your current role does not have access to this module. Contact your store administrator if you need access.
          </p>
          <div className="mt-6">
            <Link
              to="/dashboard"
              className="inline-block py-2.5 px-6 bg-neutral-900 hover:bg-neutral-800 text-white font-medium rounded-xl text-xs transition-colors"
            >
              Back to Master Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
};
