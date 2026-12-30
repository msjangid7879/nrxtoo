import React, { useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Gem,
  ShieldCheck,
  Users,
  BookOpen,
  Receipt,
  ShoppingBag,
  GitBranch,
  ArrowUpRight,
  FolderOpen,
  LayoutDashboard,
  Factory,
  MessageSquare,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export const ALL_MODULE_DEFS = [
  {
    key: 'inventory',
    title: 'Shop & Inventory',
    description: 'Jewellery, stones, hallmarking, purchases & counter sales',
    path: '/inventory',
    isCore: true,
  },
  {
    key: 'admin',
    title: 'Admin Panel',
    description: 'Users, roles, granular permissions & module visibility',
    path: '/admin',
    allowedRoles: ['ADMIN'],
    requiredPermission: 'admin:manage',
    isCore: true,
  },
  {
    key: 'hr',
    title: 'HR Management',
    description: 'Senior/Junior HR levels, attendance, salary, leave & gatepass',
    path: '/hr',
    allowedRoles: ['ADMIN', 'SENIOR_HR', 'JUNIOR_HR'],
    requiredPermission: 'hr:view',
  },
  {
    key: 'clients',
    title: 'Client & Catalogue Portal',
    description: 'Offline VIP clients, private catalogue links & inquiries',
    path: '/clients',
  },
  {
    key: 'accounting',
    title: 'Accounting & Billing',
    description: 'GST bills, invoices, delivery challans & e-way bills',
    path: '/accounting',
  },
  {
    key: 'ecommerce',
    title: 'Online Shop & E-Commerce',
    description: 'Public boutique storefront, custom orders & tracking',
    path: '/ecommerce',
  },
  {
    key: 'fms',
    title: 'Flow Chart Management',
    description: 'Custom process flows, QC inspection & branching runs',
    path: '/fms',
  },
  {
    key: 'family',
    title: 'Family',
    description: 'Employee self-service for attendance, leaves & gatepasses',
    path: '/family',
  },
  {
    key: 'chats',
    title: 'Chats',
    description: 'Team channels, direct messages & client escalations',
    path: '/chats',
  },
  {
    key: 'production',
    title: 'Production',
    description: 'Manufacturing orders, job cards & jewellery production',
    path: '/production',
  },
  {
    key: 'files',
    title: 'Files & Media',
    description: 'Persistent media vault for logos, SKUs & QC assets',
    path: '/files',
  },
];

export const renderModuleIcon = (key, className = 'w-5 h-5') => {
  switch (key) {
    case 'inventory':
      return <Gem className={className} />;
    case 'admin':
      return <ShieldCheck className={className} />;
    case 'hr':
      return <Users className={className} />;
    case 'clients':
      return <BookOpen className={className} />;
    case 'accounting':
      return <Receipt className={className} />;
    case 'ecommerce':
      return <ShoppingBag className={className} />;
    case 'fms':
      return <GitBranch className={className} />;
    case 'family':
      return <UserCheck className={className} />;
    case 'chats':
      return <MessageSquare className={className} />;
    case 'production':
      return <Factory className={className} />;
    case 'files':
      return <FolderOpen className={className} />;
    default:
      return <Gem className={className} />;
  }
};

const SHORT_LABELS = {
  inventory: 'Inventory',
  admin: 'Admin',
  hr: 'HR',
  clients: 'Clients',
  accounting: 'Billing',
  ecommerce: 'Store',
  fms: 'FMS',
  family: 'Family',
  chats: 'Chats',
  production: 'Production',
  files: 'Files',
};

export const AppLauncherModal = ({ isOpen, onClose }) => {
  const { enabledModules, activeShop, hasRole, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const availableModules = ALL_MODULE_DEFS.filter((m) => {
    if (!enabledModules.includes(m.key)) return false;
    if (m.allowedRoles) {
      const roleOk = hasRole(m.allowedRoles);
      const permOk = m.requiredPermission ? hasPermission(m.requiredPermission) : false;
      return roleOk || permOk;
    }
    return true;
  });

  return (
    <div
      ref={dropdownRef}
      className="absolute right-0 top-11 w-[276px] bg-white rounded-2xl border border-neutral-200 shadow-lg p-3 z-50"
    >
      <div className="flex items-center justify-between px-1.5 pb-2 border-b border-neutral-100">
        <span className="text-xs font-medium text-neutral-700 truncate">
          {activeShop?.name || 'Apps'}
        </span>

        <button
          onClick={() => {
            navigate('/dashboard');
            onClose();
          }}
          className="text-[11px] font-medium text-amber-700 hover:text-amber-800 flex items-center gap-1 cursor-pointer flex-shrink-0"
        >
          <LayoutDashboard className="w-3 h-3" />
          <span>Dashboard</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5 pt-2.5">
        {availableModules.map((mod) => {
          const isActive = location.pathname.startsWith(mod.path);
          return (
            <button
              key={mod.key}
              onClick={() => {
                navigate(mod.path);
                onClose();
              }}
              className={`group flex flex-col items-center justify-center text-center py-2.5 px-1.5 rounded-xl transition-colors cursor-pointer ${
                isActive
                  ? 'bg-amber-50 text-amber-900'
                  : 'hover:bg-neutral-100 text-neutral-800'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 transition-colors ${
                  isActive
                    ? 'bg-amber-700 text-white'
                    : 'bg-neutral-100 text-neutral-700 group-hover:bg-white'
                }`}
              >
                {renderModuleIcon(mod.key, 'w-4 h-4')}
              </div>

              <span className="text-[11px] font-medium leading-tight truncate w-full">
                {SHORT_LABELS[mod.key] || mod.title}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 pt-2 border-t border-neutral-100">
        <button
          onClick={() => {
            navigate('/launcher');
            onClose();
          }}
          className="w-full py-1.5 px-2.5 rounded-xl bg-neutral-50 hover:bg-amber-50 text-xs font-medium text-neutral-700 hover:text-amber-800 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <span>All Apps / Launcher</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
