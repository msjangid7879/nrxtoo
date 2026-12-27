export const PRODUCTS_DATA = [
  {
    slug: 'shop-inventory',
    title: 'Shop & Inventory',
    subtitle: 'Hallmark Vault, Barcode/RFID Stock Audits & Multi-Vault Transfers',
    tagline: 'Barcode/RFID Stock Audit, Loose Stone Parcels, Multi-Vault Transfers, Old Gold Bucket & Scale Bridge',
    category: 'Vault & Showroom',
    iconName: 'Gem',
    stats: [
      { label: 'Tagging', value: 'Barcode / RFID / HUID' },
      { label: 'Vaults', value: '4 Location Buckets' },
      { label: 'Stone Parcels', value: 'Melee Lots + Certified' },
      { label: 'Old Gold', value: 'Isolated Intake Bucket' },
    ],
    overview:
      'Manage hallmarked 22K/18K jewellery, certified stones, loose melee parcel lots, metals, department tools, and old gold exchange intake in one isolated vault—complete with Barcode/RFID stock audits, multi-vault transfers, and Weighing Scale bridge input.',
    keyFeatures: [
      {
        title: 'Barcode / RFID & Stock Audits',
        description:
          'Assign barcode or RFID tags, filter by Main Vault, Showroom, Safe, or Exhibition, execute TRANSFER_OUT / TRANSFER_IN movements, and run expected vs scanned Stock Audits.',
        icon: 'Sparkles',
      },
      {
        title: 'Loose Stone Parcels & Old Gold Bucket',
        description:
          'Track melee diamond lots (lot code, pcs/carat balance, avg rate) and keep Old Gold exchange intake (tested touch, fine gold, refinery status) isolated from fresh jewellery.',
        icon: 'Award',
      },
      {
        title: 'Weighing Scale Bridge & Purchase/Sale',
        description:
          'Capture Gross, Stone, and Net weights directly from compatible digital scales (or manual fallback) alongside category-locked item creation and stock movements.',
        icon: 'ArrowDownLeft',
      },
      {
        title: 'Department Tool Issue / Return',
        description:
          'Issue tools and equipment directly to showroom/workshop departments and HODs with full return tracking and CSV registers.',
        icon: 'FileText',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Choose Jewellery or Stones',
        description: 'Select the category and enter only the relevant hallmark metal or gemstone grading fields.',
      },
      {
        step: '02',
        title: 'Save Vault Record',
        description: 'Assign a SKU, record weights to 3 decimal places, and link HUID or lab certificates.',
      },
      {
        step: '03',
        title: 'Record Purchase or Sale',
        description: 'Update stock balances cleanly with vendor invoices or retail customer billing.',
      },
      {
        step: '04',
        title: 'Track Custom Quotations',
        description: 'Share CAD renders and metal estimates with clients before workshop casting begins.',
      },
    ],
    specifications: [
      { spec: 'Supported Metals', detail: '24K, 22K (916), 18K (750), 14K Gold, 950 Platinum, 925 Silver' },
      { spec: 'Weight Precision', detail: '0.001 grams for bullion and 0.001 carats for gemstones' },
      { spec: 'Certifications', detail: 'BIS HUID, GIA, IGI, SGL, GRS' },
      { spec: 'Design Files', detail: 'CAD previews, sketches, and custom quotation tracking' },
    ],
  },
  {
    slug: 'admin-panel',
    title: 'Admin Panel',
    subtitle: 'Users, Roles, Granular Permissions & Module Settings',
    tagline: 'Boutique Staff Accounts, Custom Permission Flags, Role Control & Module Visibility',
    category: 'Store Administration',
    iconName: 'ShieldCheck',
    stats: [
      { label: 'Sign-In Mode', value: 'User ID + Password' },
      { label: 'Access Control', value: 'Granular Permissions' },
      { label: 'Module Control', value: 'Show / Hide Services' },
      { label: 'Data Privacy', value: 'Strict Shop Isolation' },
    ],
    overview:
      'A dedicated control center for store owners and administrators. Create staff User IDs, assign hierarchical roles (Admin, Senior HR, Junior HR, Staff), fine-tune individual permissions, and control which modules appear in your boutique workspace.',
    keyFeatures: [
      {
        title: 'User & Role Administration',
        description:
          'Issue unique staff User IDs, reset passwords, activate or deactivate accounts, and assign Admin, Senior HR, Junior HR, or Counter Staff roles.',
        icon: 'Users',
      },
      {
        title: 'Granular Permission Matrix',
        description:
          'Grant or restrict specific actions—such as viewing cost prices, deleting vault items, approving salaries, or issuing private catalogues—for each staff member.',
        icon: 'Sliders',
      },
      {
        title: 'Module Visibility Controls',
        description:
          'Enable or hide optional modules like HR Management, Client Portal, Accounting, or Online Storefront directly from store settings.',
        icon: 'ShieldCheck',
      },
      {
        title: 'Strict Shop Privacy',
        description:
          'All store records stay strictly isolated from other boutiques and separated from high-level network administration.',
        icon: 'Lock',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Register Your Boutique',
        description: 'The shop owner creates the boutique profile and owner Admin credentials.',
      },
      {
        step: '02',
        title: 'Create Staff User IDs',
        description: 'Add team members with simple User IDs without needing personal staff emails.',
      },
      {
        step: '03',
        title: 'Customize Permissions',
        description: 'Adjust granular checkboxes for inventory, HR salaries, billing, and clients.',
      },
      {
        step: '04',
        title: 'Configure Active Modules',
        description: 'Toggle which modules appear on your boutique app launcher.',
      },
    ],
    specifications: [
      { spec: 'Role Tiers', detail: 'Admin, Senior HR, Junior HR, Showroom Staff' },
      { spec: 'Permission Scope', detail: 'Inventory, HR Salary, Leave Approvals, Client Links, Billing' },
      { spec: 'Authentication', detail: 'Unique User ID and password sign-in' },
      { spec: 'Shop Settings', detail: 'Logo, banner, GSTIN, currency, and module toggles' },
    ],
  },
  {
    slug: 'hr-management',
    title: 'HR Management',
    subtitle: 'Standalone Workforce, Attendance, Payroll, Leave & Gatepass Module',
    tagline: 'Senior HR vs. Junior HR Access Levels, Attendance Logs, Salaries, Leave Approvals & Gatepasses',
    category: 'People & Operations',
    iconName: 'Users',
    stats: [
      { label: 'HR Hierarchy', value: 'Senior HR vs Junior HR' },
      { label: 'Attendance', value: 'Daily Shift Tracking' },
      { label: 'Salary & Payroll', value: 'Senior HR Restricted' },
      { label: 'Gatepasses', value: 'Digital Vault Transit' },
    ],
    overview:
      'A standalone HR workspace designed for fine jewellery showrooms. Supports distinct Senior HR and Junior HR access levels: Junior HR handles daily attendance, leave requests, and gatepass logging, while Senior HR oversees payroll, commissions, and final approvals.',
    keyFeatures: [
      {
        title: 'Senior HR vs. Junior HR Access Levels',
        description:
          'Clearly separates Senior HR (full payroll access, leave approval, gatepass sign-off) from Junior HR (attendance marking, leave submission, and gatepass requests).',
        icon: 'Shield',
      },
      {
        title: 'Daily Attendance Tracking',
        description:
          'Log daily showroom check-ins, check-outs, late arrivals, half-days, and leave statuses across all staff.',
        icon: 'Clock',
      },
      {
        title: 'Salary & Commission Payroll',
        description:
          'Manage monthly base pay, sales incentives, deductions, and payment status—strictly hidden from Junior HR and counter staff.',
        icon: 'TrendingUp',
      },
      {
        title: 'Leave & Digital Gatepass Workflows',
        description:
          'Submit and approve staff leave requests and issue tracked gatepasses when jewellery leaves the showroom for hallmarking or home trials.',
        icon: 'BadgeCheck',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Mark Daily Attendance',
        description: 'Junior HR or Senior HR updates staff check-in statuses each morning.',
      },
      {
        step: '02',
        title: 'Submit & Approve Leaves',
        description: 'Team requests are logged and approved or declined by Senior HR or Admin.',
      },
      {
        step: '03',
        title: 'Authorize Vault Gatepasses',
        description: 'Log items leaving the store and mark them returned upon completion.',
      },
      {
        step: '04',
        title: 'Settle Monthly Payroll',
        description: 'Senior HR reviews base salaries and commissions and marks payouts complete.',
      },
    ],
    specifications: [
      { spec: 'Access Tiers', detail: 'Admin / Director, Senior HR, Junior HR' },
      { spec: 'Payroll Privacy', detail: 'Accessible exclusively to Senior HR and Admin' },
      { spec: 'Gatepass Tracking', detail: 'Carrier, SKU reference, purpose, time out, return status' },
      { spec: 'Staff Roster', detail: 'Synced directly with boutique user directory' },
    ],
  },
  {
    slug: 'clients-portal',
    title: 'Client & Catalogue Portal',
    subtitle: 'Offline VIP Client CRM, Filtered Private Catalogues & Showroom Chats',
    tagline: 'Curated Private Links for Offline Customers, Client Preferences & Concierge Inquiries',
    category: 'Clients & Sales',
    iconName: 'BookOpen',
    stats: [
      { label: 'Client Profiles', value: 'VIP Preferences' },
      { label: 'Private Links', value: 'Time-Limited & Filtered' },
      { label: 'Price Control', value: 'Cost Price Hidden' },
      { label: 'Concierge', value: 'Direct Inquiries' },
    ],
    overview:
      'Serve walk-in and offline telephone VIP customers with discretion. Maintain client preferences, filter your live inventory by category or collection, and generate expiring private catalogue links without exposing internal purchase costs.',
    keyFeatures: [
      {
        title: 'VIP Client Directory',
        description:
          'Record customer contact details, city, visit history, and collection preferences such as 22K bridal gold or certified loose sapphires.',
        icon: 'Users',
      },
      {
        title: 'Filtered Private Catalogue Links',
        description:
          'Pick specific Jewellery or Stones items from your live vault, set an expiration window (24h, 48h, 72h), and generate a shareable link.',
        icon: 'Lock',
      },
      {
        title: 'Customer Preview Mode',
        description:
          'Preview exactly what your offline customer sees—clean product imagery, hallmark/certification specs, and retail pricing only.',
        icon: 'Sparkles',
      },
      {
        title: 'Showroom Client Inquiries',
        description:
          'Keep conversation threads organized alongside private links shared with each client.',
        icon: 'MessageSquare',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Select Client Profile',
        description: 'Pick an existing VIP customer or add a new walk-in client record.',
      },
      {
        step: '02',
        title: 'Filter Live Vault Items',
        description: 'Filter your store inventory between Jewellery and Stones and check items to include.',
      },
      {
        step: '03',
        title: 'Generate & Preview Link',
        description: 'Create a private expiring link and verify the clean customer view.',
      },
      {
        step: '04',
        title: 'Share & Follow Up',
        description: 'Copy the link to send via WhatsApp or message thread and record inquiries.',
      },
    ],
    specifications: [
      { spec: 'Inventory Sync', detail: 'Connected live to Shop & Inventory vault items' },
      { spec: 'Privacy Controls', detail: 'Expiring links with cost price hidden from customers' },
      { spec: 'Filters', detail: 'Category filter (Jewellery / Stones) and item selection' },
      { spec: 'Client Notes', detail: 'Preferences, city, phone, and inquiry thread' },
    ],
  },
  {
    slug: 'accounting-billing',
    title: 'Accounting & Billing',
    subtitle: 'Fiscal Compliance, GST Invoicing & Bullion Logistics',
    tagline: 'GST Splits, Retail Bills, Invoices, Delivery Challans, E-Way Bills & Export HSN Invoices',
    category: 'Finance & Compliance',
    iconName: 'Receipt',
    stats: [
      { label: 'GST Rules', value: '3% Bullion / 1.5% Gems' },
      { label: 'Transit Docs', value: 'Challans & E-Way Bills' },
      { label: 'Exports', value: 'HSN & Multi-Currency' },
      { label: 'Documents', value: 'Bill, Invoice, Challan' },
    ],
    overview:
      'Purpose-built financial billing for jewellery and gemstones. Handle intra-state and inter-state GST splits, retail cash memos, wholesale invoices, karigar job-work delivery challans, road E-Way bills, and international export invoices with Chapter 71 HSN codes.',
    keyFeatures: [
      {
        title: 'Jewellery & Diamond GST Engine',
        description:
          'Applies 3% GST on gold/platinum/silver, 1.5% on cut diamonds, and separates making charge service taxes cleanly.',
        icon: 'TrendingUp',
      },
      {
        title: 'Bills & Tax Invoices',
        description:
          'Generate clear retail bills and wholesale tax invoices showing HUID hallmarks, net weights, and payment modes.',
        icon: 'Receipt',
      },
      {
        title: 'Delivery Challans & E-Way Bills',
        description:
          'Issue Rule 55 Delivery Challans for artisan workshops or exhibitions and E-Way bills for insured inter-state transit.',
        icon: 'Truck',
      },
      {
        title: 'Export Invoices with HSN Codes',
        description:
          'Supports Chapter 71 HSN classifications (7113, 7102, 7103, 7108) and foreign currencies for global shipments.',
        icon: 'Globe',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Select Sold or Transit Items',
        description: 'Pull net weight, purity, and retail pricing directly from inventory.',
      },
      {
        step: '02',
        title: 'Apply GST & HSN Classification',
        description: 'Assign Chapter 71 HSN codes and compute bullion and labour tax splits.',
      },
      {
        step: '03',
        title: 'Issue Invoice, Challan or E-Way Bill',
        description: 'Choose the right voucher format for retail counters, karigars, or exports.',
      },
      {
        step: '04',
        title: 'Reconcile Ledger Totals',
        description: 'Keep revenue, purchases, and tax liabilities ready for filing.',
      },
    ],
    specifications: [
      { spec: 'HSN Chapters', detail: '7102 (Diamonds), 7103 (Gemstones), 7106 (Silver), 7108 (Gold), 7113 (Jewellery)' },
      { spec: 'Currencies', detail: 'INR, USD, EUR, GBP, AED, SGD' },
      { spec: 'Documents', detail: 'Retail Bill, Tax Invoice, Delivery Challan, E-Way Bill, Export Invoice' },
      { spec: 'Tax Filing', detail: 'GSTR-1 and GSTR-3B ready summaries' },
    ],
  },
  {
    slug: 'ecommerce',
    title: 'Online Shop & E-Commerce',
    subtitle: 'Branded Storefront, Custom Design Orders & Parcel Tracking',
    tagline: 'Public Boutique Storefront, Custom Design Requests, Crafting Status & Courier Tracking',
    category: 'Digital Storefront',
    iconName: 'ShoppingBag',
    stats: [
      { label: 'Storefront', value: 'Dedicated Shop URL' },
      { label: 'Custom Orders', value: 'Design Request Portal' },
      { label: 'Production', value: 'Live Crafting Stages' },
      { label: 'Delivery', value: 'Insured Parcel Tracking' },
    ],
    overview:
      'Extend your physical showroom online with a clean boutique storefront synced to your live vault. Accept standard orders and bespoke custom design commissions while sharing transparent crafting milestones and third-party insured parcel tracking.',
    keyFeatures: [
      {
        title: 'Dedicated Boutique URL',
        description:
          'Showcase your logo, banner, certified jewellery, and loose gemstones on a clean mobile-ready web storefront.',
        icon: 'Globe',
      },
      {
        title: 'Live Vault Synchronization',
        description:
          'Keep published stock accurate so unique single-piece gemstones are never oversold.',
        icon: 'ShoppingBag',
      },
      {
        title: 'Custom Design Commissioning',
        description:
          'Allow shoppers to submit design references, preferred gold purity, and stone choices for custom CAD crafting.',
        icon: 'Sparkles',
      },
      {
        title: 'Manufacturing & Courier Tracking',
        description:
          'Share step-by-step production milestones (CAD, Casting, Setting, Hallmarking) alongside BlueDart, Sequel, or FedEx tracking.',
        icon: 'Truck',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Publish Vault Pieces',
        description: 'Make selected jewellery and stones visible on your public storefront.',
      },
      {
        step: '02',
        title: 'Receive Orders & Custom Requests',
        description: 'Customers check out directly or submit custom design briefs.',
      },
      {
        step: '03',
        title: 'Update Crafting Milestones',
        description: 'Keep buyers informed as bespoke pieces progress through the workshop.',
      },
      {
        step: '04',
        title: 'Ship with Insured Tracking',
        description: 'Attach courier tracking numbers for transparent doorstep delivery.',
      },
    ],
    specifications: [
      { spec: 'Storefront URL', detail: 'Branded boutique web address with SSL security' },
      { spec: 'Courier Partners', detail: 'Sequel Secure, BlueDart Apex, Malca-Amit, FedEx' },
      { spec: 'Custom Briefs', detail: 'Reference images, metal purity, ring size, and budget' },
      { spec: 'Order Security', detail: 'Insured delivery verification and digital certificates' },
    ],
  },
  {
    slug: 'flow-chart-management',
    title: 'Flow Chart Management (FMS)',
    subtitle: 'Custom Process Flows, Branching Rules & QC Inspection Execution',
    tagline: 'Visual Flow Builder, SLA & Role Assignment, Conditional Branching & Live Run Tracking',
    category: 'Workflow & Quality Control',
    iconName: 'GitBranch',
    stats: [
      { label: 'Flow Templates', value: 'QC Inspection & Custom' },
      { label: 'Branching Logic', value: 'Pass / Rework / Hold' },
      { label: 'Step Tracking', value: 'Owner, Role & SLA' },
      { label: 'Audit Trail', value: 'Full Run History' },
    ],
    overview:
      'Design custom multi-stage workflows for jewellery QC inspection or any client-specific operational process. Configure steps with assigned owners, roles, and SLAs, define conditional branching paths such as Pass vs. Return for Correction, and execute live tracked runs.',
    keyFeatures: [
      {
        title: 'Flow Builder & QC Starter Template',
        description:
          'Start immediately with a 5-stage QC Inspection template (Intake -> Job Assignment -> Checkpoints/Defects -> Review/Approval -> Report/Dispatch) or create any custom flow.',
        icon: 'GitBranch',
      },
      {
        title: 'Conditional Branching Paths',
        description:
          'Attach multiple outcome branches per step—for example routing Passed batches forward while sending Failed items back for correction or holding major defects.',
        icon: 'Sliders',
      },
      {
        title: 'Role, Owner & SLA Assignment',
        description:
          'Reorder steps freely and assign clear stage ownership, target role, checklist notes, and SLA hours per stage.',
        icon: 'Clock',
      },
      {
        title: 'Live Run Execution & Audit Log',
        description:
          'Start runs on inventory SKUs or custom job references, record inspection notes and defect counts, and follow matching branch transitions.',
        icon: 'CheckCircle2',
      },
    ],
    howItWorks: [
      {
        step: '01',
        title: 'Build or Select a Flow',
        description: 'Use the QC Inspection starter template or create a custom multi-step process.',
      },
      {
        step: '02',
        title: 'Configure Steps & Branches',
        description: 'Set owners, SLAs, and branching rules for Pass, Rework, Hold, or Completion.',
      },
      {
        step: '03',
        title: 'Start a Tracked Run',
        description: 'Launch a run linked to an inventory SKU, QC batch, or client job reference.',
      },
      {
        step: '04',
        title: 'Record Outcomes & Advance',
        description: 'Log stage notes and defects, choose the matching outcome branch, and complete the run.',
      },
    ],
    specifications: [
      { spec: 'Starter Workflow', detail: 'Intake/Import -> Job/Assignment -> Checkpoints/Tests/Defects -> Review/Approval -> Report/Dispatch' },
      { spec: 'Branch Actions', detail: 'Proceed, Rework / Return to earlier step, Hold / Escalate, Complete Flow' },
      { spec: 'Step Controls', detail: 'Add, reorder, edit, delete steps with owner, role, and SLA hours' },
      { spec: 'Run Records', detail: 'Inventory SKU quick-fill or custom job references with full step audit logs' },
    ],
  },
  {
    slug: 'family',
    title: 'Family',
    name: 'Family (Employee Self-Service)',
    shortTitle: 'Family',
    category: 'Workforce Self-Service',
    subtitle: 'Mobile-number login for showroom & workshop staff to manage attendance, leaves, gatepasses, and internal chats.',
    tagline: 'Employee mobile login for attendance, leaves & gatepasses.',
    description:
      'Dedicated self-service portal (/family) where each shop’s staff members sign in with their mobile number and PIN to punch daily attendance, apply for leave, and request gatepasses synced live with HR Management.',
    iconName: 'UserCheck',
    icon: 'UserCheck',
    stats: [
      { label: 'Auth Method', value: 'Mobile + PIN' },
      { label: 'Isolation', value: 'Per-Shop' },
      { label: 'HR Sync', value: 'Real-Time' },
    ],
    highlights: [
      'Mobile number + PIN login with multi-shop selection',
      'Daily Check-In / Check-Out attendance log',
      'Leave applications & gatepass requests synced with HR',
    ],
    overview:
      'Family empowers showroom and workshop staff to manage their own attendance, leave requests, and gatepasses from any device without needing full ERP access.',
    keyFeatures: [
      { title: 'Mobile-Number Login', detail: 'Compulsory mobile number + PIN authentication isolated per shop.' },
      { title: 'Daily Attendance', detail: 'One-tap Check-In / Check-Out with 30-day personal attendance history.' },
      { title: 'Leave & Gatepass Sync', detail: 'Submit leave or gatepass requests and view live HR approval status.' },
    ],
    howItWorks: [
      { step: '01', title: 'HR Issues PIN', description: 'HR sets the employee’s mobile number and PIN in Staff Directory.' },
      { step: '02', title: 'Employee Signs In', description: 'Staff logs in at /family using their mobile number and PIN.' },
      { step: '03', title: 'Punch & Request', description: 'Check in/out daily or submit leave and gatepass requests.' },
      { step: '04', title: 'Live HR Sync', description: 'HR approves or rejects requests in /hr with instant status updates.' },
    ],
    specifications: [
      { spec: 'Portal Route', detail: '/family (standalone employee self-service)' },
      { spec: 'Auth Method', detail: 'Mobile Number + PIN / Password' },
      { spec: 'HR Sync', detail: 'Real-time sync with /hr Attendance, Leaves & Gatepasses' },
    ],
  },
  {
    slug: 'chats',
    title: 'Chats',
    name: 'Chats',
    shortTitle: 'Chats',
    category: 'Team & Client Messaging',
    subtitle: 'Role-based team messaging, group channels, and policy-controlled client escalations.',
    tagline: 'Role-based team messaging, groups & client escalations.',
    description:
      'Internal team channels, direct messages, and policy-controlled client escalations with SKU/Order reference tags and Admin permission controls.',
    iconName: 'MessageSquare',
    icon: 'MessageSquare',
    stats: [
      { label: 'Channels', value: 'DM & Groups' },
      { label: 'Permissions', value: 'Role-Based' },
      { label: 'Escalations', value: 'Flag to Admin' },
    ],
    highlights: [
      'Role-based DM rules (restrict Employee-to-Client DMs by default)',
      'Group channels & announcement-only broadcast rooms',
      'Client message flagging & Admin escalation review',
    ],
    overview:
      'Chats keeps showroom, workshop, HR, and management teams connected in one per-shop workspace with clear communication boundaries.',
    keyFeatures: [
      { title: 'Permission Controls', detail: 'Admins can toggle Employee-to-Client and Employee-to-Employee DM rules.' },
      { title: 'Reference Tagging', detail: 'Attach SKU, Invoice, or Gatepass IDs directly to chat messages.' },
      { title: 'Flag to Admin', detail: 'Clients and staff can flag messages for immediate Admin review.' },
    ],
    howItWorks: [
      { step: '01', title: 'Set Rules', description: 'Admin configures DM and escalation rules in Chat Permissions.' },
      { step: '02', title: 'Start Chat or Group', description: 'Create DMs or team groups from the shop directory.' },
      { step: '03', title: 'Tag & Collaborate', description: 'Reference SKUs or invoices right inside the conversation.' },
      { step: '04', title: 'Escalate if Needed', description: 'Flagged messages surface immediately for Admin action.' },
    ],
    specifications: [
      { spec: 'Portal Route', detail: '/chats & /family (My Chats)' },
      { spec: 'Isolation', detail: 'Strict per-shop room & message isolation' },
    ],
  },
  {
    slug: 'production',
    title: 'Production',
    name: 'Production',
    shortTitle: 'Production',
    category: 'Workshop & Manufacturing',
    subtitle: 'Job Card WIP Stages, Karigar Routing, BOM Costing & Refinery Recovery.',
    tagline: 'CAD/WAX to Hallmarking WIP Routing, BOM Cost Snapshots, Metal Loss & Refinery Recovery.',
    description:
      'Track custom and stock manufacturing end-to-end across CAD/WAX → Casting → Filing → Setting → Polishing → QC → Hallmarking with karigar routing, Weighing Scale input, BOM costing snapshots, and atomic refinery recovery.',
    iconName: 'Factory',
    icon: 'Factory',
    stats: [
      { label: 'WIP Stages', value: 'CAD/WAX → Hallmarking' },
      { label: 'BOM Costing', value: 'Read-Only SKU Snapshot' },
      { label: 'Loss & Refinery', value: 'Atomic Inventory Post' },
    ],
    overview:
      'Connect showroom orders to workshop benches across CAD/WAX, Casting, Filing, Setting, Polishing, QC, and Hallmarking with karigar routing, scale-assisted weights, BOM costing snapshots, and atomic fine-gold refinery recovery.',
    keyFeatures: [
      { title: 'WIP Stage & Karigar Routing', detail: 'Route job cards across CAD/WAX → Casting → Filing → Setting → Polishing → QC → Hallmarking with timestamps and pending weights.' },
      { title: 'BOM & Costing Breakdown', detail: 'Compute metal weight × rate, stone lot cost, component cost, and labour, then sync a read-only cost snapshot to the Inventory SKU.' },
      { title: 'Metal Loss & Refinery Recovery', detail: 'Record melting loss, karigar ghat, and fine gold recovery batches posted atomically back to Metals & Components or Old Gold.' },
    ],
    howItWorks: [
      { step: '01', title: 'Configure Process & BOM', description: 'Set WIP stages, metal/stone/component BOM lines, and costing rates.' },
      { step: '02', title: 'Route Karigars & Issue Stock', description: 'Assign karigars across stages and issue stones/metals from Inventory.' },
      { step: '03', title: 'Capture Scale Weights & QC', description: 'Use the Weighing Scale bridge on returns, ghat, and QC inspections.' },
      { step: '04', title: 'Refinery Recovery & Snapshot', description: 'Post recovered fine gold atomically to Inventory and sync SKU cost snapshots.' },
    ],
    specifications: [
      { spec: 'Portal Route', detail: '/production (strictly production-module gated)' },
      { spec: 'Inventory Sync', detail: 'Atomic fine-gold recovery & read-only SKU cost snapshot' },
    ],
  },
  {
    slug: 'files',
    title: 'Files & Media',
    name: 'Files & Media',
    shortTitle: 'Files',
    category: 'Media & Asset Vault',
    subtitle: 'Persistent media storage with shop-scoped quota tracking & 1-click attach.',
    tagline: 'Persistent Volume/Object Storage, Plan Quota Usage Bar & 1-Click Shop Asset Picker.',
    description:
      'Centralized per-shop media vault with live plan quota tracking, organized automatically across Branding, SKU BOMs, Inventory, and Production QC assets.',
    iconName: 'FolderOpen',
    icon: 'FolderOpen',
    stats: [
      { label: 'Organization', value: 'Shop & Module Scoped' },
      { label: 'Quota Bar', value: 'Used vs Plan Limit' },
      { label: 'Reuse', value: '1-Click Picker' },
    ],
    overview:
      'Keep showroom logos, storefront banners, multi-view SKU galleries, and QC images persistently stored with per-shop folder isolation and clear plan quota usage tracking.',
    keyFeatures: [
      { title: 'Plan Quota Usage Indicator', detail: 'Monitor used media storage against your shop plan limit directly inside Files Dashboard and Settings.' },
      { title: '1-Click Asset Picker', detail: 'Attach or upload assets straight from Shop Profile, Inventory items, and SKU BOM editors.' },
      { title: 'Export Manifest & Type Filters', detail: 'Filter JPG, PNG, WEBP, and PDF files cleanly or download a shop-scoped export manifest.' },
    ],
    howItWorks: [
      { step: '01', title: 'Upload Assets', description: 'Upload logos, banners, product photos, or PDFs into your shop vault.' },
      { step: '02', title: 'Track Plan Usage', description: 'See live used storage vs quota right in Files Dashboard and Settings.' },
      { step: '03', title: 'Attach Anywhere', description: 'Pick or copy URLs directly into storefront, inventory, or BOM forms.' },
    ],
    specifications: [
      { spec: 'Portal Route', detail: '/files' },
      { spec: 'Isolation', detail: 'Strict per-shop folder & quota scoping' },
    ],
  },
];
