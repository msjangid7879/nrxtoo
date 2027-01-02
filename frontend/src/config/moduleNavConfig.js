import {
  LayoutDashboard,
  Play,
  Activity,
  FileSpreadsheet,
  Hammer,
  ClipboardList,
  Boxes,
  Settings,
  Gem,
  Sparkles,
  Wrench,
  Package,
  Receipt,
  Wallet,
  Truck,
  BookOpen,
  Clock,
  Calendar,
  BadgeCheck,
  Users,
  UserCheck,
  ShoppingBag,
  PackageCheck,
  MessageSquare,
  GitBranch,
  SlidersHorizontal,
  ShieldCheck,
  KeyRound,
  Database,
  BookUser,
  FolderOpen,
  Image,
  Factory,
  HardDrive,
  ArrowUpRight,
  ArrowDownLeft,
  QrCode,
  ArrowLeftRight,
  Coins,
  ListChecks,
  Calculator,
  Zap,
  BellRing,
  ArrowUpDown,
  Fingerprint,
  Briefcase,
  PlusCircle,
  Store,
} from 'lucide-react';

const resolveInventoryCategoryIcon = (typeObj) => {
  const key = String(typeObj?.key || '').toLowerCase();
  const label = String(typeObj?.label || '').toLowerCase();
  if (key.includes('jewel') || label.includes('jewel')) return Gem;
  if (key.includes('stone') || label.includes('stone')) return Sparkles;
  if (key.includes('metal') || label.includes('metal')) return Boxes;
  if (key.includes('tool') || label.includes('tool')) return Wrench;
  return Package;
};

export const getInventoryNavItems = ({ enabledTypes = [], items = [], hasProductionAccess = false } = {}) => {
  const hasToolsEnabled = enabledTypes.some((t) => String(t.label || '').toLowerCase().includes('tool'));
  const hasJewelleryEnabled = enabledTypes.some((t) => String(t.label || '').toLowerCase().includes('jewel'));
  return [
    { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
    ...enabledTypes.map((t) => ({
      id: t.label,
      label: t.label,
      icon: resolveInventoryCategoryIcon(t),
      badge: items.filter((it) => String(it.category || '').toLowerCase() === t.label.toLowerCase()).length,
    })),
    ...(hasJewelleryEnabled ? [{ id: 'DESIGN_MASTER', label: 'Design Master', icon: BookOpen }] : []),
    { id: 'SALES', label: 'Sales', icon: ArrowUpRight },
    { id: 'PURCHASES', label: 'Purchase', icon: ArrowDownLeft },
    { id: 'STOCK_AUDIT', label: 'Stock Audit', icon: QrCode },
    { id: 'VAULT_TRANSFERS', label: 'Location Transfers', icon: ArrowLeftRight },
    { id: 'OLD_GOLD', label: 'Old Gold', icon: Coins },
    ...(hasToolsEnabled ? [{ id: 'TOOLS_REG', label: 'Tools Register', icon: Hammer }] : []),
    ...(hasProductionAccess
      ? [
          { id: 'STONE_REG', label: 'Stone Register', icon: ListChecks },
          { id: 'METAL_REG', label: 'Metal & Comp Register', icon: FileSpreadsheet },
        ]
      : []),
  ];
};

export const MODULE_NAV_CONFIG = {
  production: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'floor', label: 'Jewellery Production', icon: Play },
    { id: 'handshake', label: 'Handshake & WIP', icon: UserCheck },
    { id: 'location_ledger', label: 'Location Ledger', icon: ArrowLeftRight },
    { id: 'job_status', label: 'Job Status', icon: Activity },
    { id: 'costing', label: 'Costing', icon: Calculator },
    { id: 'registers', label: 'Registers', icon: FileSpreadsheet },
    { id: 'jobs', label: 'Job Definition', icon: Hammer },
    { id: 'orders', label: 'Orders', icon: ClipboardList },
    { id: 'bom', label: 'SKU BOM', icon: Boxes },
    { id: 'processes', label: 'Process Master', icon: Settings },
  ],
  accounting: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'vouchers', label: 'Invoices & Bills', icon: Receipt },
    { id: 'expenses', label: 'Expenses / Payroll', icon: Wallet },
    { id: 'challans', label: 'Delivery Challans & E-Way', icon: Truck },
    { id: 'ledgers', label: 'Party Ledgers', icon: BookOpen },
    { id: 'hsn', label: 'Export HSN Schedule', icon: FileSpreadsheet },
  ],
  hr: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'attendance', label: 'Attendance', icon: Clock },
    { id: 'biometric', label: 'Biometric', icon: Fingerprint },
    { id: 'leave', label: 'Leave Requests', icon: Calendar },
    { id: 'gatepass', label: 'Gate Passes', icon: BadgeCheck },
    { id: 'salary', label: 'Payroll Summary', icon: Wallet },
    { id: 'directory', label: 'Staff Directory', icon: Users },
  ],
  family: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'attendance', label: 'My Attendance', icon: Clock },
    { id: 'leaves', label: 'Leave Requests', icon: Calendar },
    { id: 'gatepasses', label: 'Gate Passes', icon: BadgeCheck },
    { id: 'chats', label: 'My Chats', icon: MessageSquare },
  ],
  clients: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'clients', label: 'Client Directory', icon: Users },
    { id: 'passport', label: 'Client Passport', icon: UserCheck },
    { id: 'orders', label: 'Orders', icon: ClipboardList },
    { id: 'catalogues', label: 'Private Catalogues', icon: BookOpen },
    { id: 'messages', label: 'Client Inquiries', icon: MessageSquare },
  ],
  fms: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'runs', label: 'Flow Runs', icon: Play },
    { id: 'builder', label: 'Flow Builder', icon: GitBranch },
    { id: 'triggers', label: 'Triggers & Actions', icon: Zap },
    { id: 'approvals', label: 'Approvals & Alerts', icon: BellRing },
  ],
  ecommerce: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'catalog', label: 'Catalog', icon: ShoppingBag },
    { id: 'orders', label: 'Orders & Requests', icon: PackageCheck },
  ],
  chats: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'threads', label: 'Threads', icon: MessageSquare },
    { id: 'channels', label: 'Staff-Client Channels', icon: Users },
  ],
  admin: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'Users & Roles', icon: Users },
    { id: 'permissions', label: 'Granular Permissions', icon: KeyRound },
    { id: 'masters', label: 'Masters Registry', icon: Database },
    { id: 'accounts', label: 'Account Master', icon: BookUser },
    { id: 'data-migration', label: 'Data Import & Export', icon: ArrowUpDown },
    { id: 'npd_approval_matrix', label: 'NPD Approval Matrix', icon: GitBranch },
    { id: 'modules', label: 'Module Visibility', icon: ShieldCheck },
  ],
  files: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'all', label: 'All Files', icon: FolderOpen },
    { id: 'branding', label: 'Branding & Banners', icon: Image },
    { id: 'skus_inventory', label: 'SKU & Inventory', icon: Gem },
    { id: 'production', label: 'QC & Production', icon: Factory },
    { id: 'settings', label: 'Folder & Storage Settings', icon: HardDrive },
  ],
  outsource: [
    { id: 'create_job', label: 'Create Outsource Job', icon: PlusCircle },
    { id: 'jobs', label: 'Jobs List / Tracker', icon: ClipboardList },
    { id: 'partners', label: 'Partner Directory', icon: Users },
  ],
  vendor: [
    { id: 'post_requirement', label: 'Post Requirement', icon: PlusCircle },
    { id: 'requirements', label: 'Requirements List', icon: ClipboardList },
    { id: 'vendors', label: 'Vendor Directory', icon: Store },
  ],
  _utils: { SlidersHorizontal },
};
