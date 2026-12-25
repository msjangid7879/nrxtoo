import {
  LayoutDashboard,
  Play,
  Layers,
  ClipboardList,
  Plus,
  Settings,
  Gem,
  Receipt,
  Wallet,
  Truck,
  FileText,
  Clock,
  Calendar,
  Users,
  BookOpen,
  ShoppingBag,
  MessageSquare,
  ShieldCheck,
  FolderOpen,
  HardDrive,
  ArrowUpRight,
  ArrowDownLeft,
  QrCode,
  ArrowLeftRight,
  Coins,
} from 'lucide-react';

export const getInventoryNavItems = ({ enabledTypes = [], items = [], hasProductionAccess = false } = {}) => {
  const hasToolsEnabled = enabledTypes.some((t) => String(t.label || '').toLowerCase().includes('tool'));
  return [
    { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
    ...enabledTypes.map((t) => ({
      id: t.label,
      label: t.label,
      icon: Gem,
      badge: items.filter((it) => String(it.category || '').toLowerCase() === t.label.toLowerCase()).length,
    })),
    { id: 'SALES', label: 'Sales', icon: ArrowUpRight },
    { id: 'PURCHASES', label: 'Purchase', icon: ArrowDownLeft },
    { id: 'STOCK_AUDIT', label: 'Stock Audit', icon: QrCode },
    { id: 'VAULT_TRANSFERS', label: 'Vault Transfers', icon: ArrowLeftRight },
    { id: 'OLD_GOLD', label: 'Old Gold', icon: Coins },
    ...(hasToolsEnabled ? [{ id: 'TOOLS_REG', label: 'Tools Register', icon: ClipboardList }] : []),
    ...(hasProductionAccess
      ? [
          { id: 'STONE_REG', label: 'Stone Register', icon: ClipboardList },
          { id: 'METAL_REG', label: 'Metal & Comp Register', icon: ClipboardList },
        ]
      : []),
  ];
};

export const MODULE_NAV_CONFIG = {
  production: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'floor', label: 'Floor Execution', icon: Play },
    { id: 'job_status', label: 'Job Status', icon: Layers },
    { id: 'registers', label: 'Registers', icon: ClipboardList },
    { id: 'jobs', label: 'Job Definition', icon: ClipboardList },
    { id: 'orders', label: 'Orders', icon: Plus },
    { id: 'bom', label: 'SKU BOM', icon: Layers },
    { id: 'processes', label: 'Process Master', icon: Settings },
  ],
  accounting: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'vouchers', label: 'Invoices & Bills', icon: Receipt },
    { id: 'expenses', label: 'Expenses / Payroll', icon: Wallet },
    { id: 'challans', label: 'Delivery Challans & E-Way', icon: Truck },
    { id: 'hsn', label: 'Export HSN Schedule', icon: FileText },
  ],
  hr: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'attendance', label: 'Attendance', icon: Clock },
    { id: 'leave', label: 'Leave Requests', icon: Calendar },
    { id: 'gatepass', label: 'Gate Passes', icon: FileText },
    { id: 'salary', label: 'Payroll Summary', icon: Wallet },
    { id: 'directory', label: 'Staff Directory', icon: Users },
  ],
  family: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'attendance', label: 'My Attendance', icon: Clock },
    { id: 'leaves', label: 'Leave Requests', icon: Calendar },
    { id: 'gatepasses', label: 'Gate Passes', icon: FileText },
    { id: 'chats', label: 'My Chats', icon: MessageSquare },
  ],
  clients: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'clients', label: 'Client Directory', icon: Users },
    { id: 'catalogues', label: 'Private Catalogues', icon: BookOpen },
    { id: 'messages', label: 'Client Inquiries', icon: MessageSquare },
  ],
  fms: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'runs', label: 'Flow Runs', icon: Play },
    { id: 'builder', label: 'Flow Builder', icon: Settings },
  ],
  ecommerce: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'catalog', label: 'Catalog', icon: ShoppingBag },
    { id: 'orders', label: 'Orders & Requests', icon: ClipboardList },
  ],
  chats: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'threads', label: 'Threads', icon: MessageSquare },
    { id: 'channels', label: 'Staff-Client Channels', icon: Users },
  ],
  admin: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'Users & Roles', icon: Users },
    { id: 'permissions', label: 'Granular Permissions', icon: Settings },
    { id: 'modules', label: 'Module Visibility', icon: ShieldCheck },
  ],
  files: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'all', label: 'All Files', icon: FolderOpen },
    { id: 'branding', label: 'Branding & Banners', icon: ShoppingBag },
    { id: 'skus_inventory', label: 'SKU & Inventory', icon: Gem },
    { id: 'production', label: 'QC & Production', icon: ClipboardList },
    { id: 'settings', label: 'Folder & Storage Settings', icon: HardDrive },
  ],
};
