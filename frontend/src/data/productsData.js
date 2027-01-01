export const PRODUCTS_DATA = [
  {
    slug: 'shop-inventory',
    title: 'Shop & Inventory',
    subtitle: 'Hallmark Vault, Barcode/RFID Stock Audits & Multi-Vault Transfers',
    tagline: 'Barcode/RFID Stock Audit, Loose Stone Parcels, Multi-Vault Transfers, Old Gold Bucket & Scale Bridge',
    category: 'Vault & Showroom',
    iconName: 'Gem',
    routes: ['/inventory', '/inventory?tab=DESIGN_MASTER'],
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
        summary: '4-location vault transfers and expected-vs-scanned audits.',
        description:
          'Assign barcode or RFID tags, filter by Main Vault, Showroom, Safe, or Exhibition, execute TRANSFER_OUT / TRANSFER_IN movements, and run expected vs scanned Stock Audits.',
        icon: 'Sparkles',
      },
      {
        title: 'Loose Stone Parcels & Old Gold Bucket',
        summary: 'Track melee lots separately from fresh HUID stock.',
        description:
          'Track melee diamond lots (lot code, pcs/carat balance, avg rate) and keep Old Gold exchange intake (tested touch, fine gold, refinery status) isolated from fresh jewellery.',
        icon: 'Award',
      },
      {
        title: 'Weighing Scale Bridge & Purchase/Sale',
        summary: 'Read 0.001g digital scale weights directly into entries.',
        description:
          'Capture Gross, Stone, and Net weights directly from compatible digital scales (or manual fallback) alongside category-locked item creation and stock movements.',
        icon: 'ArrowDownLeft',
      },
      {
        title: 'Department Tool Issue / Return',
        summary: 'Log workshop tool balances by department with CSV export.',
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
    routes: ['/admin'],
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
        summary: 'Issue unique staff User IDs without requiring personal emails.',
        description:
          'Issue unique staff User IDs, reset passwords, activate or deactivate accounts, and assign Admin, Senior HR, Junior HR, or Counter Staff roles.',
        icon: 'Users',
      },
      {
        title: 'Granular Permission Matrix',
        summary: 'Toggle per-module Read, Create, Update, and Delete rights.',
        description:
          'Grant or restrict specific actions—such as viewing cost prices, deleting vault items, approving salaries, or issuing private catalogues—for each staff member.',
        icon: 'Sliders',
      },
      {
        title: 'Module Visibility Controls',
        summary: 'Enable or hide modules on your tenant App Launcher.',
        description:
          'Enable or hide optional modules like HR Management, Client Portal, Accounting, or Online Storefront directly from store settings.',
        icon: 'ShieldCheck',
      },
      {
        title: 'Strict Shop Privacy',
        summary: 'Keep every record and ledger bound strictly to shop_id.',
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
    routes: ['/hr'],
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
        summary: 'Separate daily attendance ops from restricted payroll approvals.',
        description:
          'Clearly separates Senior HR (full payroll access, leave approval, gatepass sign-off) from Junior HR (attendance marking, leave submission, and gatepass requests).',
        icon: 'Shield',
      },
      {
        title: 'Daily Attendance Tracking',
        summary: 'Log check-ins, shifts, grace thresholds, and overtime rules.',
        description:
          'Log daily showroom check-ins, check-outs, late arrivals, half-days, and leave statuses across all staff.',
        icon: 'Clock',
      },
      {
        title: 'Salary & Commission Payroll',
        summary: 'Calculate EPF/ESI/PT deductions and incentives privately.',
        description:
          'Manage monthly base pay, sales incentives, deductions, and payment status—strictly hidden from Junior HR and counter staff.',
        icon: 'TrendingUp',
      },
      {
        title: 'Leave & Digital Gatepass Workflows',
        summary: 'Approve leaves and track vault transit gatepasses live.',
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
    routes: ['/clients', '/catalogue/:token'],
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
        summary: 'Unify online and offline buyer profiles under one passport.',
        description:
          'Record customer contact details, city, visit history, and collection preferences such as 22K bridal gold or certified loose sapphires.',
        icon: 'Users',
      },
      {
        title: 'Filtered Private Catalogue Links',
        summary: 'Share expiring selections scoped to client_code or public.',
        description:
          'Pick specific Jewellery or Stones items from your live vault, set an expiration window (24h, 48h, 72h), and generate a shareable link.',
        icon: 'Lock',
      },
      {
        title: 'Customer Preview Mode',
        summary: 'Redact purchase costs while showing clean retail specs.',
        description:
          'Preview exactly what your offline customer sees—clean product imagery, hallmark/certification specs, and retail pricing only.',
        icon: 'Sparkles',
      },
      {
        title: 'Showroom Client Inquiries',
        summary: 'Track client quote requests and concierge replies inline.',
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
    routes: ['/accounting'],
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
        summary: 'Auto-split 3% bullion, 1.5% diamond, and labour taxes.',
        description:
          'Applies 3% GST on gold/platinum/silver, 1.5% on cut diamonds, and separates making charge service taxes cleanly.',
        icon: 'TrendingUp',
      },
      {
        title: 'Bills & Tax Invoices',
        summary: 'Print retail bills and wholesale invoices with HUID weights.',
        description:
          'Generate clear retail bills and wholesale tax invoices showing HUID hallmarks, net weights, and payment modes.',
        icon: 'Receipt',
      },
      {
        title: 'Delivery Challans & E-Way Bills',
        summary: 'Issue Rule 55 job-work challans and insured transit bills.',
        description:
          'Issue Rule 55 Delivery Challans for artisan workshops or exhibitions and E-Way bills for insured inter-state transit.',
        icon: 'Truck',
      },
      {
        title: 'Export Invoices with HSN Codes',
        summary: 'Generate Chapter 71 export schedules across currencies.',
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
    routes: ['/ecommerce', '/shop/:slug'],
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
        summary: 'Publish your brand on a clean fixed-theme web storefront.',
        description:
          'Showcase your logo, banner, certified jewellery, and loose gemstones on a clean mobile-ready web storefront.',
        icon: 'Globe',
      },
      {
        title: 'Live Vault Synchronization',
        summary: 'Prevent overselling with real-time vault stock availability.',
        description:
          'Keep published stock accurate so unique single-piece gemstones are never oversold.',
        icon: 'ShoppingBag',
      },
      {
        title: 'Custom Design Commissioning',
        summary: 'Accept client sketches, purity specs, and quote requests.',
        description:
          'Allow shoppers to submit design references, preferred gold purity, and stone choices for custom CAD crafting.',
        icon: 'Sparkles',
      },
      {
        title: 'Manufacturing & Courier Tracking',
        summary: 'Share live crafting milestones and insured parcel tracking.',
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
    routes: ['/fms'],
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
        summary: 'Launch 5-stage QC inspection or custom flows instantly.',
        description:
          'Start immediately with a 5-stage QC Inspection template (Intake -> Job Assignment -> Checkpoints/Defects -> Review/Approval -> Report/Dispatch) or create any custom flow.',
        icon: 'GitBranch',
      },
      {
        title: 'Conditional Branching Paths',
        summary: 'Route Pass, Rework, and Hold outcomes automatically.',
        description:
          'Attach multiple outcome branches per step—for example routing Passed batches forward while sending Failed items back for correction or holding major defects.',
        icon: 'Sliders',
      },
      {
        title: 'Role, Owner & SLA Assignment',
        summary: 'Assign owners, roles, checklists, and SLA breach timers.',
        description:
          'Reorder steps freely and assign clear stage ownership, target role, checklist notes, and SLA hours per stage.',
        icon: 'Clock',
      },
      {
        title: 'Live Run Execution & Audit Log',
        summary: 'Log defect counts and step history per SKU or job card.',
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
    routes: ['/family'],
    stats: [
      { label: 'Auth Method', value: 'Mobile + PIN' },
      { label: 'Isolation', value: 'Per-Shop' },
      { label: 'HR Sync', value: 'Real-Time' },
      { label: 'Self-Service', value: 'Attendance & Chats' },
    ],
    highlights: [
      'Mobile number + PIN login with multi-shop selection',
      'Daily Check-In / Check-Out attendance log',
      'Leave applications & gatepass requests synced with HR',
    ],
    overview:
      'Family empowers showroom and workshop staff to manage their own attendance, leave requests, and gatepasses from any device without needing full ERP access.',
    keyFeatures: [
      {
        title: 'Mobile-Number Login',
        summary: 'Sign in cleanly using mobile number and employee PIN.',
        description: 'Compulsory mobile number + PIN authentication isolated per shop.',
        icon: 'Lock',
      },
      {
        title: 'Daily Attendance',
        summary: 'One-tap check-in/out with 30-day shift log history.',
        description: 'One-tap Check-In / Check-Out with 30-day personal attendance history.',
        icon: 'Clock',
      },
      {
        title: 'Leave & Gatepass Sync',
        summary: 'Submit requests and view real-time HR approval states.',
        description: 'Submit leave or gatepass requests and view live HR approval status.',
        icon: 'BadgeCheck',
      },
      {
        title: 'Embedded My Chats',
        summary: 'Collaborate with shop teams directly inside the portal.',
        description: 'Access policy-controlled shop group channels and updates without full ERP access.',
        icon: 'MessageSquare',
      },
    ],
    howItWorks: [
      { step: '01', title: 'HR Issues PIN', description: 'HR sets the employee’s mobile number and PIN in Staff Directory.' },
      { step: '02', title: 'Employee Signs In', description: 'Staff logs in at /family using their mobile number and PIN.' },
      { step: '03', title: 'Punch & Request', description: 'Check in/out daily or submit leave and gatepass requests.' },
      { step: '04', title: 'Live HR Sync', description: 'HR approves or rejects requests in /hr with instant status updates.' },
    ],
    specifications: [
      { spec: 'Auth Method', detail: 'Mobile Number + PIN / Password' },
      { spec: 'HR Sync', detail: 'Real-time sync with /hr Attendance, Leaves & Gatepasses' },
      { spec: 'Multi-Shop', detail: 'Tenant-scoped shop selector for multi-branch staff' },
      { spec: 'Chat Access', detail: 'Embedded My Chats tab governed by shop DM policy' },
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
    routes: ['/chats', '/family'],
    stats: [
      { label: 'Channels', value: 'DM & Groups' },
      { label: 'Permissions', value: 'Role-Based' },
      { label: 'Escalations', value: 'Flag to Admin' },
      { label: 'Context Tags', value: 'SKU & Invoice' },
    ],
    highlights: [
      'Role-based DM rules (restrict Employee-to-Client DMs by default)',
      'Group channels & announcement-only broadcast rooms',
      'Client message flagging & Admin escalation review',
    ],
    overview:
      'Chats keeps showroom, workshop, HR, and management teams connected in one per-shop workspace with clear communication boundaries.',
    keyFeatures: [
      {
        title: 'Permission Controls',
        summary: 'Toggle employee-to-client and staff DM rules by role.',
        description: 'Admins can toggle Employee-to-Client and Employee-to-Employee DM rules.',
        icon: 'Sliders',
      },
      {
        title: 'Reference Tagging',
        summary: 'Link SKU codes, job cards, and invoices inline.',
        description: 'Attach SKU, Invoice, or Gatepass IDs directly to chat messages.',
        icon: 'FileText',
      },
      {
        title: 'Flag to Admin',
        summary: 'Escalate sensitive client messages straight to Admin review.',
        description: 'Clients and staff can flag messages for immediate Admin review.',
        icon: 'ShieldCheck',
      },
      {
        title: 'Broadcast & Team Rooms',
        summary: 'Run department group rooms and announcement channels.',
        description: 'Organize CAD, showroom, and management channels with strict shop isolation.',
        icon: 'Users',
      },
    ],
    howItWorks: [
      { step: '01', title: 'Set Rules', description: 'Admin configures DM and escalation rules in Chat Permissions.' },
      { step: '02', title: 'Start Chat or Group', description: 'Create DMs or team groups from the shop directory.' },
      { step: '03', title: 'Tag & Collaborate', description: 'Reference SKUs or invoices right inside the conversation.' },
      { step: '04', title: 'Escalate if Needed', description: 'Flagged messages surface immediately for Admin action.' },
    ],
    specifications: [
      { spec: 'Isolation', detail: 'Strict per-shop room & message isolation' },
      { spec: 'Channel Modes', detail: 'Direct Messages, Team Groups, Announcement-Only Rooms' },
      { spec: 'Moderation', detail: 'Admin escalation queue with flagged message audit' },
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
    routes: ['/production'],
    stats: [
      { label: 'WIP Stages', value: 'CAD/WAX → Hallmarking' },
      { label: 'BOM Costing', value: 'Multi-Job Ready' },
      { label: 'Loss & Refinery', value: 'Atomic Inventory Post' },
      { label: 'Weighing Scale', value: '0.001g Stage Sync' },
    ],
    overview:
      'Connect showroom orders to workshop benches across CAD/WAX, Casting, Filing, Setting, Polishing, QC, and Hallmarking with karigar routing, scale-assisted weights, BOM costing snapshots, and atomic fine-gold refinery recovery.',
    keyFeatures: [
      {
        title: 'WIP Stage & Karigar Routing',
        summary: 'Track CAD/WAX through Hallmarking with karigar balances.',
        description: 'Route job cards across CAD/WAX → Casting → Filing → Setting → Polishing → QC → Hallmarking with timestamps and pending weights.',
        icon: 'GitBranch',
      },
      {
        title: 'BOM & Ready Costing Breakdown',
        summary: 'Select completed jobs and compute locked metal, stone, and labour.',
        description: 'Compute metal weight × rate, stone lot cost, component cost, and labour, then sync a read-only cost snapshot to the Inventory SKU.',
        icon: 'TrendingUp',
      },
      {
        title: 'Metal Loss & Refinery Recovery',
        summary: 'Post recovered fine gold atomically into Inventory buckets.',
        description: 'Record melting loss, karigar ghat, and fine gold recovery batches posted atomically back to Metals & Components or Old Gold.',
        icon: 'Award',
      },
      {
        title: 'Scale-Assisted Stone & Metal Issue',
        summary: 'Issue/return stones and components with 0.001g scale reads.',
        description: 'Issue raw stones and findings from Inventory to job cards and verify return weights via the Weighing Scale bridge.',
        icon: 'ArrowDownLeft',
      },
    ],
    howItWorks: [
      { step: '01', title: 'Configure Process & BOM', description: 'Set WIP stages, metal/stone/component BOM lines, and costing rates.' },
      { step: '02', title: 'Route Karigars & Issue Stock', description: 'Assign karigars across stages and issue stones/metals from Inventory.' },
      { step: '03', title: 'Capture Scale Weights & QC', description: 'Use the Weighing Scale bridge on returns, ghat, and QC inspections.' },
      { step: '04', title: 'Refinery Recovery & Snapshot', description: 'Post recovered fine gold atomically to Inventory and sync SKU cost snapshots.' },
    ],
    specifications: [
      { spec: 'Access Gate', detail: 'Module-gated to shops with Production enabled' },
      { spec: 'Inventory Sync', detail: 'Atomic fine-gold recovery & read-only SKU cost snapshot' },
      { spec: 'Costing Picker', detail: 'Show Detail multi-job selector for completed jobs' },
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
    routes: ['/files'],
    stats: [
      { label: 'Organization', value: 'Shop & Module Scoped' },
      { label: 'Quota Bar', value: 'Used vs Plan Limit' },
      { label: 'Reuse', value: '1-Click Picker' },
      { label: 'Storage', value: 'Volume / GCS Ready' },
    ],
    overview:
      'Keep showroom logos, storefront banners, multi-view SKU galleries, and QC images persistently stored with per-shop folder isolation and clear plan quota usage tracking.',
    keyFeatures: [
      {
        title: 'Plan Quota Usage Indicator',
        summary: 'Monitor used storage against plan limits in real time.',
        description: 'Monitor used media storage against your shop plan limit directly inside Files Dashboard and Settings.',
        icon: 'TrendingUp',
      },
      {
        title: '1-Click Asset Picker',
        summary: 'Attach shop assets straight into BOMs, items, and profiles.',
        description: 'Attach or upload assets straight from Shop Profile, Inventory items, and SKU BOM editors.',
        icon: 'Sparkles',
      },
      {
        title: 'Export Manifest & Type Filters',
        summary: 'Filter JPG, PNG, WEBP, and PDF assets or export manifests.',
        description: 'Filter JPG, PNG, WEBP, and PDF files cleanly or download a shop-scoped export manifest.',
        icon: 'FileText',
      },
      {
        title: 'Shop-Scoped Storage Folders',
        summary: 'Isolate SKU, CAD, KYC, and branding files under shop_id.',
        description: 'Organize jewellery SKU galleries, NPD CAD files, and branding assets inside strict per-shop paths.',
        icon: 'Lock',
      },
    ],
    howItWorks: [
      { step: '01', title: 'Upload Assets', description: 'Upload logos, banners, product photos, or PDFs into your shop vault.' },
      { step: '02', title: 'Track Plan Usage', description: 'See live used storage vs quota right in Files Dashboard and Settings.' },
      { step: '03', title: 'Attach Anywhere', description: 'Pick or copy URLs directly into storefront, inventory, or BOM forms.' },
      { step: '04', title: 'Filter & Export Manifest', description: 'Filter assets by media type and export a shop-scoped manifest.' },
    ],
    specifications: [
      { spec: 'Isolation', detail: 'Strict per-shop folder & quota scoping' },
      { spec: 'Supported Formats', detail: 'JPG, PNG, WEBP, GIF, PDF, CAD (.3dm / .stl / .obj)' },
      { spec: 'Storage Drivers', detail: 'Persistent local volume & Google Cloud Storage (GCS)' },
    ],
  },
];
