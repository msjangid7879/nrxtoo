import {
  Gem,
  BookOpen,
  ArrowUpRight,
  ArrowDownLeft,
  QrCode,
  ArrowLeftRight,
  Coins,
  ClipboardList,
  Play,
  Layers,
  Settings,
  Users,
  UserCheck,
  MessageSquare,
  Receipt,
  Wallet,
  Truck,
  ShoppingBag,
  Clock,
  Calendar,
  FolderOpen,
  HardDrive,
  ShieldCheck,
  GitBranch,
  LayoutDashboard,
  Sparkles,
  Boxes,
  Wrench,
  Hammer,
  ListChecks,
  FileSpreadsheet,
  Activity,
  BadgeCheck,
  KeyRound,
  Database,
  BookUser,
  Image,
  PackageCheck,
  Calculator,
  Briefcase,
  PlusCircle,
  Store,
} from 'lucide-react';
import { checkTabPermission } from './modulePermissionsConfig.js';
import { hasProductionModuleAccess } from '../utils/moduleAccess.js';

export const STATIC_DASHBOARD_SHORTCUTS = [
  // Shop & Inventory
  { id: 'inventory:Jewellery', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'Jewellery', label: 'Jewellery', description: 'Hallmarked gold, diamond & couture stock', path: '/inventory?tab=Jewellery', icon: Gem, inventoryTypeKey: 'jewellery' },
  { id: 'inventory:Stones', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'Stones', label: 'Stones', description: 'Certified gemstones & melee stone parcels', path: '/inventory?tab=Stones', icon: Sparkles, inventoryTypeKey: 'stones' },
  { id: 'inventory:Metals & Components', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'Metals & Components', label: 'Metals & Components', description: 'Raw bullion, findings & alloys', path: '/inventory?tab=Metals%20%26%20Components', icon: Boxes, inventoryTypeKey: 'metals' },
  { id: 'inventory:Tools & Equipment', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'Tools & Equipment', label: 'Tools & Equipment', description: 'Workshop bench tools & custodian register', path: '/inventory?tab=Tools%20%26%20Equipment', icon: Wrench, inventoryTypeKey: 'tools' },
  { id: 'inventory:DESIGN_MASTER', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'DESIGN_MASTER', label: 'Design Master', description: 'SKU catalogue, photos & shareable links', path: '/inventory?tab=DESIGN_MASTER', icon: BookOpen, requiresJewellery: true },
  { id: 'inventory:SALES', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'SALES', label: 'Sales', description: 'Counter bills, GST invoices & returns', path: '/inventory?tab=SALES', icon: ArrowUpRight },
  { id: 'inventory:PURCHASES', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'PURCHASES', label: 'Purchase', description: 'Bullion & stone inward purchase bills', path: '/inventory?tab=PURCHASES', icon: ArrowDownLeft },
  { id: 'inventory:STOCK_AUDIT', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'STOCK_AUDIT', label: 'Stock Audit', description: 'Barcode / RFID reconciliation sessions', path: '/inventory?tab=STOCK_AUDIT', icon: QrCode },
  { id: 'inventory:VAULT_TRANSFERS', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'VAULT_TRANSFERS', label: 'Location Transfers', description: 'Move items out of current location to another destination', path: '/inventory?tab=VAULT_TRANSFERS', icon: ArrowLeftRight },
  { id: 'inventory:OLD_GOLD', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'OLD_GOLD', label: 'Old Gold', description: 'Customer gold exchange & refinery bucket', path: '/inventory?tab=OLD_GOLD', icon: Coins },
  { id: 'inventory:TOOLS_REG', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'TOOLS_REG', label: 'Tools Register', description: 'Department tool issue & return register', path: '/inventory?tab=TOOLS_REG', icon: Hammer, inventoryTypeKey: 'tools' },
  { id: 'inventory:STONE_REG', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'STONE_REG', label: 'Stone Register', description: 'Job card stone issue & return ledger', path: '/inventory?tab=STONE_REG', icon: ListChecks, requiresProduction: true },
  { id: 'inventory:METAL_REG', moduleKey: 'inventory', moduleLabel: 'Shop & Inventory', tabKey: 'METAL_REG', label: 'Metal & Comp Register', description: 'Job card metal issue & return ledger', path: '/inventory?tab=METAL_REG', icon: FileSpreadsheet, requiresProduction: true },

  // Production
  { id: 'production:floor', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'floor', label: 'Jewellery Production', description: 'Multi-job stage issue & return vouchers across processes', path: '/production?tab=floor', icon: Play, requiresProduction: true },
  { id: 'production:job_status', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'job_status', label: 'Job Status', description: 'Process issue/receipt matrix & stone balances', path: '/production?tab=job_status', icon: Activity, requiresProduction: true },
  { id: 'production:costing', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'costing', label: 'Ready Jewellery Costing', description: 'Costing vouchers, job valuation & automatic Inventory IN', path: '/production?tab=costing', icon: Calculator, requiresProduction: true },
  { id: 'production:registers', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'registers', label: 'Production Registers', description: 'Excel-style movement & loss history register', path: '/production?tab=registers', icon: FileSpreadsheet, requiresProduction: true },
  { id: 'production:jobs', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'jobs', label: 'Job Definition', description: 'Pending order items & numeric job card creation', path: '/production?tab=jobs', icon: Hammer, requiresProduction: true },
  { id: 'production:orders', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'orders', label: 'Production Orders', description: 'Client & stock orders queued for workshop', path: '/production?tab=orders', icon: ClipboardList, requiresProduction: true },
  { id: 'production:bom', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'bom', label: 'SKU BOM', description: 'Metal, stone & component recipes', path: '/production?tab=bom', icon: Boxes, requiresProduction: true },
  { id: 'production:processes', moduleKey: 'production', moduleLabel: 'Production', tabKey: 'processes', label: 'Process Master', description: 'Workflow stages, allowed loss & QC gates', path: '/production?tab=processes', icon: Settings, requiresProduction: true },

  // Client & Catalogue Portal
  { id: 'clients:clients', moduleKey: 'clients', moduleLabel: 'Client & Catalogue Portal', tabKey: 'clients', label: 'Client Directory', description: 'Unified buyer codes, portal logins & carts', path: '/clients?tab=clients', icon: Users },
  { id: 'clients:passport', moduleKey: 'clients', moduleLabel: 'Client & Catalogue Portal', tabKey: 'passport', label: 'Client Passport', description: '360° buyer history, WIP & private SKUs', path: '/clients?tab=passport', icon: UserCheck },
  { id: 'clients:orders', moduleKey: 'clients', moduleLabel: 'Client & Catalogue Portal', tabKey: 'orders', label: 'Client Orders', description: 'Jewellery manufacturing & boutique client orders', path: '/clients?tab=orders', icon: ClipboardList },
  { id: 'clients:catalogues', moduleKey: 'clients', moduleLabel: 'Client & Catalogue Portal', tabKey: 'catalogues', label: 'Private Catalogues', description: 'Time-limited shareable catalogue links', path: '/clients?tab=catalogues', icon: BookOpen },
  { id: 'clients:messages', moduleKey: 'clients', moduleLabel: 'Client & Catalogue Portal', tabKey: 'messages', label: 'Client Inquiries', description: 'Storefront queries & custom design replies', path: '/clients?tab=messages', icon: MessageSquare },

  // Accounting & Billing
  { id: 'accounting:vouchers', moduleKey: 'accounting', moduleLabel: 'Accounting & Billing', tabKey: 'vouchers', label: 'Invoices & Bills', description: 'Tax invoices, returns, edits & credit notes', path: '/accounting?tab=vouchers', icon: Receipt },
  { id: 'accounting:expenses', moduleKey: 'accounting', moduleLabel: 'Accounting & Billing', tabKey: 'expenses', label: 'Expenses / Payroll', description: 'Payroll disbursements & shop expenses', path: '/accounting?tab=expenses', icon: Wallet },
  { id: 'accounting:challans', moduleKey: 'accounting', moduleLabel: 'Accounting & Billing', tabKey: 'challans', label: 'Delivery Challans', description: 'Transit vouchers & e-way documents', path: '/accounting?tab=challans', icon: Truck },
  { id: 'accounting:ledgers', moduleKey: 'accounting', moduleLabel: 'Accounting & Billing', tabKey: 'ledgers', label: 'Party Ledgers', description: 'Client, vendor & karigar debit-credit ledgers', path: '/accounting?tab=ledgers', icon: BookOpen },
  { id: 'accounting:hsn', moduleKey: 'accounting', moduleLabel: 'Accounting & Billing', tabKey: 'hsn', label: 'Export HSN Schedule', description: 'HSN summary & GST export ledger', path: '/accounting?tab=hsn', icon: FileSpreadsheet },

  // Online Shop & E-Commerce
  { id: 'ecommerce:dashboard', moduleKey: 'ecommerce', moduleLabel: 'Online Shop & E-Commerce', tabKey: 'dashboard', label: 'Storefront Overview', description: 'Boutique URL, metrics & custom design queue', path: '/ecommerce?tab=dashboard', icon: ShoppingBag },
  { id: 'ecommerce:catalog', moduleKey: 'ecommerce', moduleLabel: 'Online Shop & E-Commerce', tabKey: 'catalog', label: 'Online Catalog', description: 'Storefront hero, banners & navigation layout', path: '/ecommerce?tab=catalog', icon: LayoutDashboard },
  { id: 'ecommerce:orders', moduleKey: 'ecommerce', moduleLabel: 'Online Shop & E-Commerce', tabKey: 'orders', label: 'Online Orders', description: 'Webstore orders & custom inquiries', path: '/ecommerce?tab=orders', icon: PackageCheck },

  // HR Management
  { id: 'hr:attendance', moduleKey: 'hr', moduleLabel: 'HR Management', tabKey: 'attendance', label: 'Attendance', description: 'Daily check-ins & monthly date register', path: '/hr?tab=attendance', icon: Clock },
  { id: 'hr:leave', moduleKey: 'hr', moduleLabel: 'HR Management', tabKey: 'leave', label: 'Leave Requests', description: 'Approve or review staff leave applications', path: '/hr?tab=leave', icon: Calendar },
  { id: 'hr:gatepass', moduleKey: 'hr', moduleLabel: 'HR Management', tabKey: 'gatepass', label: 'Gate Passes', description: 'Showroom parcel & karigar exit passes', path: '/hr?tab=gatepass', icon: BadgeCheck },
  { id: 'hr:salary', moduleKey: 'hr', moduleLabel: 'HR Management', tabKey: 'salary', label: 'Payroll Summary', description: 'Monthly salary, commissions & settlements', path: '/hr?tab=salary', icon: Wallet },
  { id: 'hr:directory', moduleKey: 'hr', moduleLabel: 'HR Management', tabKey: 'directory', label: 'Staff Directory', description: 'Showroom staff roster & /family PIN setup', path: '/hr?tab=directory', icon: Users },

  // Flow Chart Management
  { id: 'fms:runs', moduleKey: 'fms', moduleLabel: 'Flow Chart Management', tabKey: 'runs', label: 'Flow Runs', description: 'Execute QC inspections & approval branches', path: '/fms?tab=runs', icon: Play },
  { id: 'fms:builder', moduleKey: 'fms', moduleLabel: 'Flow Chart Management', tabKey: 'builder', label: 'Flow Builder', description: 'Design custom multi-step workflows', path: '/fms?tab=builder', icon: GitBranch },

  // Files & Media
  { id: 'files:all', moduleKey: 'files', moduleLabel: 'Files & Media', tabKey: 'all', label: 'Files', description: 'Browse & upload shop media assets', path: '/files?tab=all', icon: FolderOpen },
  { id: 'files:branding', moduleKey: 'files', moduleLabel: 'Files & Media', tabKey: 'branding', label: 'Branding & Banners', description: 'Logos, banners & public storefront graphics', path: '/files?tab=branding', icon: Image },
  { id: 'files:settings', moduleKey: 'files', moduleLabel: 'Files & Media', tabKey: 'settings', label: 'Storage Settings', description: 'Persistent volume, cloud bucket & quota', path: '/files?tab=settings', icon: HardDrive },

  // Chats
  { id: 'chats:threads', moduleKey: 'chats', moduleLabel: 'Chats', tabKey: 'threads', label: 'Team Threads', description: 'Internal staff direct messages & updates', path: '/chats?tab=threads', icon: MessageSquare },
  { id: 'chats:channels', moduleKey: 'chats', moduleLabel: 'Chats', tabKey: 'channels', label: 'Staff-Client Channels', description: 'Group channels & client escalation threads', path: '/chats?tab=channels', icon: Users },

  // Outsource
  { id: 'outsource:create_job', moduleKey: 'outsource', moduleLabel: 'Outsource', tabKey: 'create_job', label: 'Create Outsource Job', description: 'Post open or assigned karigar job requests', path: '/outsource?tab=create_job', icon: PlusCircle },
  { id: 'outsource:jobs', moduleKey: 'outsource', moduleLabel: 'Outsource', tabKey: 'jobs', label: 'Outsource Jobs Tracker', description: 'Filter & monitor outsourced job progress', path: '/outsource?tab=jobs', icon: Briefcase },
  { id: 'outsource:partners', moduleKey: 'outsource', moduleLabel: 'Outsource', tabKey: 'partners', label: 'Outsource Partners', description: 'Approve or block registered outsource karigars', path: '/outsource?tab=partners', icon: Users },

  // Vendor
  { id: 'vendor:post_requirement', moduleKey: 'vendor', moduleLabel: 'Vendor', tabKey: 'post_requirement', label: 'Post Material Requirement', description: 'Publish diamond, stone, or component sourcing requests', path: '/vendor?tab=post_requirement', icon: PlusCircle },
  { id: 'vendor:requirements', moduleKey: 'vendor', moduleLabel: 'Vendor', tabKey: 'requirements', label: 'Vendor Requirements', description: 'Track open, quoted, fulfilled & closed sourcing items', path: '/vendor?tab=requirements', icon: ClipboardList },
  { id: 'vendor:vendors', moduleKey: 'vendor', moduleLabel: 'Vendor', tabKey: 'vendors', label: 'Vendor Directory', description: 'Approve or block registered material suppliers', path: '/vendor?tab=vendors', icon: Store },

  // Admin Panel
  { id: 'admin:users', moduleKey: 'admin', moduleLabel: 'Admin Panel', tabKey: 'users', label: 'Users & Roles', description: 'Manage showroom staff logins & designations', path: '/admin?tab=users', icon: Users },
  { id: 'admin:permissions', moduleKey: 'admin', moduleLabel: 'Admin Panel', tabKey: 'permissions', label: 'Granular Permissions', description: 'Configure per-tab & master CRUD access', path: '/admin?tab=permissions', icon: KeyRound },
  { id: 'admin:masters', moduleKey: 'admin', moduleLabel: 'Admin Panel', tabKey: 'masters', label: 'Masters Registry', description: 'Centralized metals, purities, HSN & dept masters', path: '/admin?tab=masters', icon: Database },
  { id: 'admin:accounts', moduleKey: 'admin', moduleLabel: 'Admin Panel', tabKey: 'accounts', label: 'Account Master', description: 'Unified ledger master for clients, vendors, karigars, banks & openings', path: '/admin?tab=accounts', icon: BookUser },
  { id: 'admin:modules', moduleKey: 'admin', moduleLabel: 'Admin Panel', tabKey: 'modules', label: 'Module Visibility', description: 'Enable or turn off suite modules per shop', path: '/admin?tab=modules', icon: ShieldCheck },
];

export const DEFAULT_SHORTCUT_PRIORITY = [
  'inventory:Jewellery',
  'inventory:DESIGN_MASTER',
  'inventory:SALES',
  'production:floor',
  'production:job_status',
  'clients:passport',
  'accounting:vouchers',
  'files:all',
  'clients:clients',
  'hr:attendance',
  'inventory:Stones',
  'ecommerce:dashboard',
  'fms:runs',
  'chats:threads',
  'admin:users',
];

export const buildAllowedShortcuts = ({ user, activeShop, enabledModules = [], hasPermission }) => {
  if (!user) return [];
  const enabledSet = new Set(Array.isArray(enabledModules) ? enabledModules : []);
  const canShowProd = hasProductionModuleAccess({
    enabledModules,
    activeShop,
    user,
    hasPermission,
  });
  const invTypes = Array.isArray(activeShop?.inventory_types_config)
    ? activeShop.inventory_types_config.filter((t) => t && t.is_enabled !== false)
    : [
        { key: 'jewellery', label: 'Jewellery', is_enabled: true },
        { key: 'stones', label: 'Stones', is_enabled: true },
      ];

  const hasJewelleryEnabled = invTypes.some((t) => String(t.label || '').toLowerCase().includes('jewel'));

  // Build base static catalog filtered by shop module enablement + type config + read permission
  const baseList = STATIC_DASHBOARD_SHORTCUTS.filter((sc) => {
    if (!enabledSet.has(sc.moduleKey)) return false;
    if (sc.requiresProduction && !canShowProd) return false;
    if (sc.requiresJewellery && !hasJewelleryEnabled) return false;
    if (sc.inventoryTypeKey) {
      const matched = invTypes.some(
        (t) =>
          t.key === sc.inventoryTypeKey ||
          String(t.label || '').toLowerCase() === String(sc.tabKey).toLowerCase()
      );
      if (!matched) return false;
    }
    return checkTabPermission({ user, moduleKey: sc.moduleKey, tabKey: sc.tabKey, action: 'read' });
  });

  // Append any custom shop inventory types (e.g. Silverware)
  if (enabledSet.has('inventory')) {
    for (const t of invTypes) {
      const label = String(t.label || '').trim();
      if (!label) continue;
      const scId = `inventory:${label}`;
      if (baseList.some((x) => x.id === scId)) continue;
      if (checkTabPermission({ user, moduleKey: 'inventory', tabKey: label, action: 'read' })) {
        baseList.push({
          id: scId,
          moduleKey: 'inventory',
          moduleLabel: 'Shop & Inventory',
          tabKey: label,
          label,
          description: `Custom ${label} inventory items`,
          path: `/inventory?tab=${encodeURIComponent(label)}`,
          icon: Gem,
        });
      }
    }
  }

  return baseList;
};

export const getDefaultPinnedIds = (allowedShortcuts = [], maxCount = 8) => {
  const allowedIds = new Set(allowedShortcuts.map((s) => s.id));
  const picked = [];
  for (const id of DEFAULT_SHORTCUT_PRIORITY) {
    if (allowedIds.has(id) && !picked.includes(id)) {
      picked.push(id);
      if (picked.length >= maxCount) return picked;
    }
  }
  for (const sc of allowedShortcuts) {
    if (!picked.includes(sc.id)) {
      picked.push(sc.id);
      if (picked.length >= maxCount) return picked;
    }
  }
  return picked;
};

export { LayoutDashboard };
