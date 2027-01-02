import { query } from '../database/db.js';

export const DEFAULT_SHOP_MODULES = [
  {
    key: 'inventory',
    name: 'Shop & Inventory',
    description: 'Jewellery & Stones vault, Hallmark HUID, Purchases & Sales',
    icon: 'Gem',
    defaultEnabled: true,
  },
  {
    key: 'admin',
    name: 'Admin Panel',
    description: 'Users, roles, granular permissions & module visibility settings',
    icon: 'ShieldCheck',
    defaultEnabled: true,
  },
  {
    key: 'hr',
    name: 'HR Management',
    description: 'Senior/Junior HR levels, attendance, salary, leave & gatepass',
    icon: 'Users',
    defaultEnabled: true,
  },
  {
    key: 'clients',
    name: 'Client & Catalogue Portal',
    description: 'VIP client directory, private catalogue links & inquiries',
    icon: 'BookOpen',
    defaultEnabled: true,
  },
  {
    key: 'accounting',
    name: 'Accounting & Billing',
    description: 'GST invoices, delivery challans, e-way bills & general ledger',
    icon: 'Receipt',
    defaultEnabled: true,
  },
  {
    key: 'ecommerce',
    name: 'Online Shop & E-Commerce',
    description: 'Public boutique storefront, custom orders & parcel tracking',
    icon: 'ShoppingBag',
    defaultEnabled: true,
  },
  {
    key: 'fms',
    name: 'Flow Chart Management',
    description: 'Custom process flows, QC inspection stages & branching runs',
    icon: 'GitBranch',
    defaultEnabled: true,
  },
  {
    key: 'family',
    name: 'Family',
    description: 'Employee self-service for attendance, leaves & gatepasses',
    icon: 'UserCheck',
    defaultEnabled: true,
  },
  {
    key: 'chats',
    name: 'Chats',
    description: 'Role-based team messaging, groups & client escalations',
    icon: 'MessageSquare',
    defaultEnabled: true,
  },
  {
    key: 'production',
    name: 'Production',
    description: 'Manufacturing orders, job cards, BOM & jewellery production',
    icon: 'Factory',
    defaultEnabled: true,
  },
  {
    key: 'outsource',
    name: 'Outsource',
    description: 'Outsourced karigar jobs, partner directory & job tracking',
    icon: 'Briefcase',
    defaultEnabled: true,
  },
  {
    key: 'vendor',
    name: 'Vendor',
    description: 'Material sourcing requirements, supplier directory & quote responses',
    icon: 'Store',
    defaultEnabled: true,
  },
  {
    key: 'files',
    name: 'Files & Media',
    description: 'Persistent media storage for logos, banners, SKUs & QC assets',
    icon: 'FolderOpen',
    defaultEnabled: true,
  },
];

export const ALL_USER_PERMISSIONS = [
  'inventory:view',
  'inventory:create',
  'inventory:edit',
  'inventory:delete',
  'inventory:purchase',
  'inventory:sale',
  'shop:manage',
  'admin:manage',
  'hr:view',
  'hr:manage',
  'hr:salary',
  'clients:view',
  'clients:manage',
  'accounting:view',
  'ecommerce:view',
  'fms:view',
  'fms:manage',
];

export const MODULE_ORDER_SQL = `
  CASE module_key 
    WHEN 'inventory' THEN 1 
    WHEN 'admin' THEN 2 
    WHEN 'hr' THEN 3 
    WHEN 'clients' THEN 4 
    WHEN 'accounting' THEN 5 
    WHEN 'ecommerce' THEN 6 
    WHEN 'fms' THEN 7 
    WHEN 'family' THEN 8 
    WHEN 'chats' THEN 9 
    WHEN 'files' THEN 10
    WHEN 'outsource' THEN 11
    WHEN 'vendor' THEN 12
    ELSE 13 
  END
`;

/**
 * Ensures all 6 core modules exist for a shop (backfills newly split modules like 'admin' and 'clients'
 * for already-seeded shops without overriding existing toggle states).
 */
export async function ensureShopModules(shopId) {
  const existing = await query(
    `SELECT module_key, is_enabled FROM shop_modules WHERE shop_id = $1`,
    [shopId]
  );

  const existingMap = new Map(existing.rows.map((r) => [r.module_key, r.is_enabled]));

  for (const mod of DEFAULT_SHOP_MODULES) {
    if (!existingMap.has(mod.key)) {
      // If 'clients' is missing on an older shop where 'hr' was explicitly disabled, match 'hr'; otherwise defaultEnabled
      const initialEnabled =
        mod.key === 'clients' && existingMap.has('hr')
          ? existingMap.get('hr')
          : mod.defaultEnabled;

      await query(
        `INSERT INTO shop_modules (id, shop_id, module_key, module_name, description, icon_name, is_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (shop_id, module_key) DO NOTHING`,
        [`mod-${shopId}-${mod.key}`, shopId, mod.key, mod.name, mod.description, mod.icon, initialEnabled]
      );
    } else if (mod.key === 'hr') {
      // Keep existing enablement, just update old combined label if present
      await query(
        `UPDATE shop_modules
         SET module_name = $1, description = $2
         WHERE shop_id = $3 AND module_key = 'hr' AND module_name = 'Admin, HR & Clients'`,
        [mod.name, mod.description, shopId]
      );
    }
  }
}
