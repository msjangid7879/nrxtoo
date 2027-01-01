import React, { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Factory,
  FolderOpen,
  Gem,
  GitBranch,
  MessageSquare,
  QrCode,
  Receipt,
  Scale,
  ShoppingBag,
  Users,
} from 'lucide-react';

const SWITCHER_APPS = [
  { key: 'inventory', label: 'Inventory', route: '/inventory', tag: 'Vaults & SKU BOM', icon: Gem },
  { key: 'production', label: 'Production', route: '/production', tag: 'Jobs & Costing', icon: Factory },
  { key: 'accounting', label: 'Billing', route: '/accounting', tag: 'GST & E-Way', icon: Receipt },
  { key: 'clients', label: 'Clients', route: '/clients', tag: 'Client Passport', icon: BookOpen },
  { key: 'hr', label: 'HR', route: '/hr', tag: 'Muster & Payroll', icon: Users },
  { key: 'fms', label: 'FMS', route: '/fms', tag: 'QC & SLA Flows', icon: GitBranch },
  { key: 'ecommerce', label: 'Store', route: '/ecommerce', tag: 'Online Shop', icon: ShoppingBag },
  { key: 'chats', label: 'Chats', route: '/chats', tag: 'Team & Client', icon: MessageSquare },
  { key: 'files', label: 'Files', route: '/files', tag: 'Quota Media Vault', icon: FolderOpen },
];

const VAULT_BUCKETS = [
  { id: 'MAIN_VAULT', label: 'MAIN_VAULT', count: '142 pcs', state: 'Primary' },
  { id: 'SHOWROOM', label: 'SHOWROOM', count: '38 pcs', state: 'Display' },
  { id: 'SAFE', label: 'SAFE', count: '19 pcs', state: 'High Value' },
  { id: 'EXHIBITION', label: 'EXHIBITION', count: '12 pcs', state: 'Transit' },
];

const NineDotsGlyph = () => (
  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
    <circle cx="3" cy="3" r="1.4" />
    <circle cx="8" cy="3" r="1.4" />
    <circle cx="13" cy="3" r="1.4" />
    <circle cx="3" cy="8" r="1.4" />
    <circle cx="8" cy="8" r="1.4" />
    <circle cx="13" cy="8" r="1.4" />
    <circle cx="3" cy="13" r="1.4" />
    <circle cx="8" cy="13" r="1.4" />
    <circle cx="13" cy="13" r="1.4" />
  </svg>
);

export const WorkspacePreviewShowcase = () => {
  const [activeAppKey, setActiveAppKey] = useState('inventory');
  const [activeVaultId, setActiveVaultId] = useState('MAIN_VAULT');

  const activeApp = SWITCHER_APPS.find((a) => a.key === activeAppKey) || SWITCHER_APPS[0];
  const activeVault = VAULT_BUCKETS.find((v) => v.id === activeVaultId) || VAULT_BUCKETS[0];

  return (
    <div
      className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch text-left"
      aria-label="NRXTOO workspace architecture preview"
    >
      {/* Left Slot: 9-Dots App Switcher Preview */}
      <div className="lg:col-span-5 rounded-2xl border border-neutral-200 bg-neutral-50/80 p-5 flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-700 text-white flex items-center justify-center shrink-0">
              <NineDotsGlyph />
            </div>
            <span className="text-xs font-semibold text-neutral-900 truncate">
              9-Dots App Switcher
            </span>
          </div>
          <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-white border border-neutral-200 text-[11px] font-medium text-neutral-600 shrink-0">
            11 Modules
          </span>
        </div>

        {/* Mini Bento Popover Frame */}
        <div className="rounded-xl border border-neutral-200 bg-white p-3 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="text-[11px] font-medium text-neutral-700 truncate">
                NRXTOO Royal • shop_id
              </span>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-mono font-medium text-amber-800 shrink-0">
              {activeApp.route}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {SWITCHER_APPS.map((app) => {
              const Icon = app.icon;
              const isActive = app.key === activeAppKey;
              return (
                <button
                  key={app.key}
                  type="button"
                  onClick={() => setActiveAppKey(app.key)}
                  className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border text-center transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-amber-50/90 border-amber-300 text-amber-900'
                      : 'bg-white border-transparent hover:bg-neutral-50 hover:border-neutral-200 text-neutral-700'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center mb-1 transition-colors ${
                      isActive
                        ? 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[11px] font-medium leading-tight truncate w-full">
                    {app.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-0.5">
          <span className="font-medium text-neutral-700">{activeApp.tag}</span>
          <span className="font-mono text-neutral-400">RBAC Isolated</span>
        </div>
      </div>

      {/* Right Slot: Multi-Vault & Weighing-Scale Flow Diagram */}
      <div className="lg:col-span-7 rounded-2xl border border-neutral-200 bg-neutral-50/80 p-5 flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white border border-neutral-200 text-amber-700 flex items-center justify-center shrink-0">
              <Scale className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-semibold text-neutral-900 truncate">
              Multi-Vault &amp; Weighing-Scale Flow
            </span>
          </div>
          <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800 shrink-0">
            0.001g Precision
          </span>
        </div>

        {/* 3-Node Architectural Flow Diagram */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1.2fr_auto_1fr] gap-2 items-stretch flex-1">
          {/* Node 1: Weighing Scale Bridge */}
          <div className="rounded-xl border border-neutral-200 bg-white p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <Scale className="w-3.5 h-3.5" />
              </span>
              <span className="text-[10px] font-mono font-semibold text-neutral-400">01</span>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-900">Scale Bridge</div>
              <div className="space-y-1 font-mono text-[10px]">
                <div className="flex items-center justify-between px-2 py-1 rounded-md bg-neutral-50 border border-neutral-100">
                  <span className="text-neutral-500">Gross</span>
                  <span className="font-semibold text-neutral-900">48.200g</span>
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded-md bg-neutral-50 border border-neutral-100">
                  <span className="text-neutral-500">Stone</span>
                  <span className="font-semibold text-neutral-900">5.600g</span>
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded-md bg-amber-50 border border-amber-200">
                  <span className="text-amber-800">Net</span>
                  <span className="font-semibold text-amber-950">42.600g</span>
                </div>
              </div>
            </div>
            <span className="text-[10px] font-mono text-neutral-400">Web Serial / Manual</span>
          </div>

          {/* Connector 1 */}
          <div className="hidden sm:flex items-center justify-center px-0.5 text-neutral-300">
            <ArrowRight className="w-4 h-4 text-amber-700/70" />
          </div>

          {/* Node 2: 4-Vault Location Routing */}
          <div className="rounded-xl border border-neutral-200 bg-white p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="w-7 h-7 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-800 flex items-center justify-center shrink-0">
                <QrCode className="w-3.5 h-3.5 text-amber-700" />
              </span>
              <span className="text-[10px] font-mono font-semibold text-neutral-400">02</span>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-900">4-Vault Buckets</div>
              <div className="grid grid-cols-2 gap-1.5">
                {VAULT_BUCKETS.map((v) => {
                  const selected = v.id === activeVaultId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setActiveVaultId(v.id)}
                      className={`p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-amber-50 border-amber-300 text-amber-950'
                          : 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                      }`}
                    >
                      <div className="text-[9px] font-mono font-semibold truncate">{v.label}</div>
                      <div className="text-[10px] text-neutral-500 mt-0.5">{v.count}</div>
                    </button>
                  );
                })}
              </div>
            </div>
            <span className="text-[10px] font-mono text-neutral-400">TRANSFER_OUT → IN</span>
          </div>

          {/* Connector 2 */}
          <div className="hidden sm:flex items-center justify-center px-0.5 text-neutral-300">
            <ArrowRight className="w-4 h-4 text-amber-700/70" />
          </div>

          {/* Node 3: Verified Ledger */}
          <div className="rounded-xl border border-neutral-200 bg-white p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <BadgeCheck className="w-3.5 h-3.5" />
              </span>
              <span className="text-[10px] font-mono font-semibold text-neutral-400">03</span>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-900">Verified Stock</div>
              <div className="space-y-1 text-[10px]">
                <div className="px-2 py-1 rounded-md bg-neutral-50 border border-neutral-100 text-neutral-700 truncate">
                  RFID Audit
                </div>
                <div className="px-2 py-1 rounded-md bg-neutral-50 border border-neutral-100 text-neutral-700 truncate">
                  Old Gold Bucket
                </div>
                <div className="px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium truncate">
                  Atomic IN
                </div>
              </div>
            </div>
            <span className="text-[10px] font-mono text-neutral-400">HUID Tagged</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 pt-0.5">
          <span className="font-mono text-neutral-700">
            Active Vault: <strong className="font-semibold text-neutral-900">{activeVault.label}</strong> ({activeVault.state})
          </span>
          <span className="font-mono text-neutral-400">Zero-drift stock &amp; weight sync</span>
        </div>
      </div>
    </div>
  );
};
