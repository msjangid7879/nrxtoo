export const CRUD_ACTIONS = ['read', 'create', 'update', 'delete'];
export const MASTER_CRUD_ACTIONS = ['master_read', 'master_create', 'master_update', 'master_delete'];

export const MASTER_TYPES_REGISTRY = {
  inventory: [
    {
      key: 'metal_type',
      label: 'Metal Types',
      description: 'Gold, Silver, Platinum, Alloys used across Jewellery, Metals & BOMs',
      defaults: [
        { code: 'Gold', label: 'Yellow Gold', sort_order: 1 },
        { code: 'Rose Gold', label: 'Rose Gold', sort_order: 2 },
        { code: 'White Gold', label: 'White Gold', sort_order: 3 },
        { code: 'Silver', label: 'Silver', sort_order: 4 },
        { code: 'Platinum', label: 'Platinum', sort_order: 5 },
        { code: 'Kundan Polki', label: 'Kundan Polki', sort_order: 6 },
        { code: 'Brass', label: 'Brass', sort_order: 7 },
        { code: 'Alloy', label: 'Alloy', sort_order: 8 },
      ],
    },
    {
      key: 'purity',
      label: 'Purities / Fineness',
      description: 'Hallmark karat and touch purity grades',
      defaults: [
        { code: '24K (999)', label: '24K (999) Pure', sort_order: 1 },
        { code: '22K (916)', label: '22K (916) Hallmark', sort_order: 2 },
        { code: '18K (750)', label: '18K (750) Hallmark', sort_order: 3 },
        { code: '14K (585)', label: '14K (585)', sort_order: 4 },
        { code: '925 Sterling', label: '925 Sterling Silver', sort_order: 5 },
        { code: '950 Platinum', label: '950 Pure Platinum', sort_order: 6 },
      ],
    },
    {
      key: 'vault_location',
      label: 'Vault & Locations',
      description: 'Showroom, safe, exhibition and vault storage buckets',
      defaults: [
        { code: 'MAIN_VAULT', label: 'Main Vault', sort_order: 1 },
        { code: 'SHOWROOM', label: 'Showroom', sort_order: 2 },
        { code: 'SAFE', label: 'Safe', sort_order: 3 },
        { code: 'EXHIBITION', label: 'Exhibition', sort_order: 4 },
      ],
    },
    {
      key: 'measurement_unit',
      label: 'Measurement Units',
      description: 'Units of stock & component measurement',
      defaults: [
        { code: 'pcs', label: 'Pieces (pcs)', sort_order: 1 },
        { code: 'g', label: 'Grams (g)', sort_order: 2 },
        { code: 'kg', label: 'Kilograms (kg)', sort_order: 3 },
        { code: 'ct', label: 'Carats (ct)', sort_order: 4 },
      ],
    },
    {
      key: 'stone_type',
      label: 'Stone Types',
      description: 'Diamond, Sapphire, Emerald, Ruby and gemstone varieties',
      defaults: [
        { code: 'Diamond', label: 'Natural Diamond', sort_order: 1 },
        { code: 'Blue Sapphire', label: 'Blue Sapphire (Neelam)', sort_order: 2 },
        { code: 'Yellow Sapphire', label: 'Yellow Sapphire (Pukhraj)', sort_order: 3 },
        { code: 'Emerald', label: 'Emerald (Panna)', sort_order: 4 },
        { code: 'Ruby', label: 'Ruby (Manik)', sort_order: 5 },
        { code: 'Pearl', label: 'Pearl (Moti)', sort_order: 6 },
        { code: 'Coral', label: 'Red Coral (Moonga)', sort_order: 7 },
        { code: 'Hessonite', label: 'Hessonite (Gomed)', sort_order: 8 },
        { code: 'Cats Eye', label: "Cat's Eye (Lehsunia)", sort_order: 9 },
      ],
    },
    {
      key: 'stone_shape',
      label: 'Shapes / Component Forms',
      description: 'Gem cuts and raw metal/finding shapes',
      defaults: [
        { code: 'Round Brilliant', label: 'Round Brilliant', sort_order: 1 },
        { code: 'Oval', label: 'Oval', sort_order: 2 },
        { code: 'Cushion', label: 'Cushion', sort_order: 3 },
        { code: 'Emerald Cut', label: 'Emerald Cut', sort_order: 4 },
        { code: 'Princess', label: 'Princess', sort_order: 5 },
        { code: 'Pear', label: 'Pear', sort_order: 6 },
        { code: 'Bar/Bullion', label: 'Bar / Bullion', sort_order: 7 },
        { code: 'Grain/Casting', label: 'Grain / Casting', sort_order: 8 },
        { code: 'Wire', label: 'Wire', sort_order: 9 },
        { code: 'Sheet', label: 'Sheet', sort_order: 10 },
        { code: 'Finding/Clasp', label: 'Finding / Clasp', sort_order: 11 },
        { code: 'Chain', label: 'Chain', sort_order: 12 },
        { code: 'Solder', label: 'Solder', sort_order: 13 },
      ],
    },
    {
      key: 'stone_clarity',
      label: 'Stone Clarity Grades',
      description: 'GIA/IGI clarity classifications',
      defaults: [
        { code: 'FL', label: 'FL (Flawless)', sort_order: 1 },
        { code: 'IF', label: 'IF (Internally Flawless)', sort_order: 2 },
        { code: 'VVS1', label: 'VVS1', sort_order: 3 },
        { code: 'VVS2', label: 'VVS2', sort_order: 4 },
        { code: 'VS1', label: 'VS1', sort_order: 5 },
        { code: 'VS2', label: 'VS2', sort_order: 6 },
        { code: 'SI1', label: 'SI1', sort_order: 7 },
        { code: 'SI2', label: 'SI2', sort_order: 8 },
      ],
    },
    {
      key: 'tool_type',
      label: 'Tool & Equipment Types',
      description: 'Workshop instruments and equipment categories',
      defaults: [
        { code: 'Weighing Scale', label: 'Weighing Scale', sort_order: 1 },
        { code: 'Microscope', label: 'Gem Microscope', sort_order: 2 },
        { code: 'Torch', label: 'Soldering Torch', sort_order: 3 },
        { code: 'Laser Welder', label: 'Laser Welder', sort_order: 4 },
        { code: 'Polish Motor', label: 'Polishing Motor', sort_order: 5 },
        { code: 'Ultrasonic Cleaner', label: 'Ultrasonic Cleaner', sort_order: 6 },
      ],
    },
    {
      key: 'jewellery_subcategory',
      label: 'Jewellery Sub-Categories',
      description: 'Item types for SKUs and Jewellery designs',
      defaults: [
        { code: 'Ring', label: 'Ring', sort_order: 1 },
        { code: 'Necklace', label: 'Necklace', sort_order: 2 },
        { code: 'Pendant', label: 'Pendant', sort_order: 3 },
        { code: 'Bangle', label: 'Bangle', sort_order: 4 },
        { code: 'Earring', label: 'Earring', sort_order: 5 },
        { code: 'Bracelet', label: 'Bracelet', sort_order: 6 },
        { code: 'Chain', label: 'Chain', sort_order: 7 },
        { code: 'Mangalsutra', label: 'Mangalsutra', sort_order: 8 },
      ],
    },
  ],
  production: [
    {
      key: 'process_code',
      label: 'Workshop Process Codes',
      description: 'Standard manufacturing stage codes',
      defaults: [
        { code: 'BG', label: 'BG — Bagging / Issue', sort_order: 1 },
        { code: 'CAD', label: 'CAD — CAD Design', sort_order: 2 },
        { code: 'CPX', label: 'CPX — CAM / Wax', sort_order: 3 },
        { code: 'CA', label: 'CA — Casting', sort_order: 4 },
        { code: 'FL', label: 'FL — Filing & Pre-Polish', sort_order: 5 },
        { code: 'GH', label: 'GH — Ghat / Assembly', sort_order: 6 },
        { code: 'ST', label: 'ST — Stone Setting', sort_order: 7 },
        { code: 'FP', label: 'FP — Final Polish', sort_order: 8 },
        { code: 'RH', label: 'RH — Rhodium Plating', sort_order: 9 },
        { code: 'QC', label: 'QC — Quality Control', sort_order: 10 },
      ],
    },
    {
      key: 'wip_stage',
      label: 'WIP Floor Stages',
      description: 'Floor tracking & karigar routing stages',
      defaults: [
        { code: 'CAD/WAX', label: 'CAD / WAX', sort_order: 1 },
        { code: 'CASTING', label: 'Casting', sort_order: 2 },
        { code: 'FILING', label: 'Filing', sort_order: 3 },
        { code: 'SETTING', label: 'Setting', sort_order: 4 },
        { code: 'POLISHING', label: 'Polishing', sort_order: 5 },
        { code: 'QC', label: 'QC Inspection', sort_order: 6 },
        { code: 'HALLMARKING', label: 'Hallmarking', sort_order: 7 },
      ],
    },
    {
      key: 'setting_type',
      label: 'Stone Setting Styles',
      description: 'Setting methods inside SKU BOM lines',
      defaults: [
        { code: 'Prong', label: 'Prong Setting', sort_order: 1 },
        { code: 'Bezel', label: 'Bezel Setting', sort_order: 2 },
        { code: 'Pave', label: 'Pave Setting', sort_order: 3 },
        { code: 'Channel', label: 'Channel Setting', sort_order: 4 },
        { code: 'Micro-Pave', label: 'Micro-Pave', sort_order: 5 },
        { code: 'Kundan', label: 'Kundan Jadau', sort_order: 6 },
      ],
    },
  ],
  clients: [
    {
      key: 'client_preference',
      label: 'Client Jewellery Preferences',
      description: 'Buyer collection interests for Client Passport & CRM',
      defaults: [
        { code: '22K Kundan Bridal', label: '22K Kundan Bridal', sort_order: 1 },
        { code: 'Solitaire Diamonds', label: 'Solitaire Diamonds', sort_order: 2 },
        { code: 'Temple Gold Jewellery', label: 'Temple Gold Jewellery', sort_order: 3 },
        { code: 'Unheated Gemstones', label: 'Unheated Gemstones', sort_order: 4 },
        { code: 'Lightweight Daily Wear', label: 'Lightweight Daily Wear', sort_order: 5 },
        { code: 'Sterling Silver', label: 'Sterling Silver', sort_order: 6 },
      ],
    },
    {
      key: 'client_city',
      label: 'Client Cities',
      description: 'Standardized buyer city / market tags',
      defaults: [
        { code: 'Jaipur', label: 'Jaipur', sort_order: 1 },
        { code: 'Mumbai', label: 'Mumbai', sort_order: 2 },
        { code: 'Delhi NCR', label: 'Delhi NCR', sort_order: 3 },
        { code: 'Surat', label: 'Surat', sort_order: 4 },
        { code: 'Ahmedabad', label: 'Ahmedabad', sort_order: 5 },
        { code: 'Hyderabad', label: 'Hyderabad', sort_order: 6 },
        { code: 'Bengaluru', label: 'Bengaluru', sort_order: 7 },
      ],
    },
  ],
  hr: [
    {
      key: 'department',
      label: 'Departments',
      description: 'Shop teams used across HR Directory, Tools Issue & Production WIP',
      defaults: [
        { code: 'Production', label: 'Production', sort_order: 1 },
        { code: 'QC', label: 'QC', sort_order: 2 },
        { code: 'Sales', label: 'Sales', sort_order: 3 },
        { code: 'Accounts', label: 'Accounts', sort_order: 4 },
        { code: 'Back Office', label: 'Back Office', sort_order: 5 },
      ],
    },
    {
      key: 'shift',
      label: 'Shift Templates',
      description: 'Standard work hours and grace rules',
      defaults: [
        { code: 'GENERAL', label: 'General Showroom (10:00–20:00)', meta: { shift_start: '10:00', shift_end: '20:00', grace_minutes: 15, half_day_hours: 4.5 }, sort_order: 1 },
        { code: 'WORKSHOP', label: 'Workshop Shift (09:00–18:00)', meta: { shift_start: '09:00', shift_end: '18:00', grace_minutes: 15, half_day_hours: 4.5 }, sort_order: 2 },
        { code: 'EVENING', label: 'Evening Counter (12:00–21:00)', meta: { shift_start: '12:00', shift_end: '21:00', grace_minutes: 10, half_day_hours: 4.0 }, sort_order: 3 },
      ],
    },
    {
      key: 'leave_type',
      label: 'Leave Types',
      description: 'Used across HR Leaves, Attendance & Family Self-Service',
      defaults: [
        { code: 'Casual Leave', label: 'Casual Leave', sort_order: 1 },
        { code: 'Sick Leave', label: 'Sick Leave', sort_order: 2 },
        { code: 'Earned Leave', label: 'Earned Leave', sort_order: 3 },
        { code: 'Half Day', label: 'Half Day', sort_order: 4 },
        { code: 'Compensatory Off', label: 'Compensatory Off', sort_order: 5 },
      ],
    },
    {
      key: 'designation',
      label: 'Staff Designations',
      description: 'Standard employee job titles',
      defaults: [
        { code: 'Director', label: 'Director', sort_order: 1 },
        { code: 'Senior HR', label: 'Senior HR', sort_order: 2 },
        { code: 'Showroom Sales', label: 'Showroom Sales', sort_order: 3 },
        { code: 'Karigar', label: 'Karigar', sort_order: 4 },
        { code: 'QC Inspector', label: 'QC Inspector', sort_order: 5 },
        { code: 'Accountant', label: 'Accountant', sort_order: 6 },
        { code: 'Back Office', label: 'Back Office', sort_order: 7 },
        { code: 'Staff', label: 'Staff', sort_order: 8 },
      ],
    },
  ],
  accounting: [
    {
      key: 'hsn_code',
      label: 'HSN / SAC Codes',
      description: 'Indian GST HSN/SAC codes for invoices, notes, and exports',
      defaults: [
        { code: '7113', label: '7113 — Gold & Precious Jewellery (3%)', meta: { gst_rate: 3 }, sort_order: 1 },
        { code: '7102', label: '7102 — Cut & Polished Diamonds (1.5%)', meta: { gst_rate: 1.5 }, sort_order: 2 },
        { code: '7103', label: '7103 — Precious Gemstones (0.25% / 3%)', meta: { gst_rate: 3 }, sort_order: 3 },
        { code: '7108', label: '7108 — Gold Bullion & Old Gold (3%)', meta: { gst_rate: 3 }, sort_order: 4 },
        { code: '8205', label: '8205 — Jewellery Bench Tools (18%)', meta: { gst_rate: 18 }, sort_order: 5 },
        { code: '9988', label: '9988 — Job Work / Making SAC (5%)', meta: { gst_rate: 5 }, sort_order: 6 },
      ],
    },
    {
      key: 'payment_mode',
      label: 'Payment Modes',
      description: 'Settlement channels for sales, purchases, expenses & receipts',
      defaults: [
        { code: 'UPI', label: 'UPI', sort_order: 1 },
        { code: 'CASH', label: 'Cash', sort_order: 2 },
        { code: 'BANK_TRANSFER', label: 'Bank Transfer / NEFT', sort_order: 3 },
        { code: 'RTGS', label: 'RTGS Immediate', sort_order: 4 },
        { code: 'CARD', label: 'Card', sort_order: 5 },
        { code: 'CHEQUE', label: 'Bank Cheque', sort_order: 6 },
        { code: 'CREDIT', label: 'Credit / On Account', sort_order: 7 },
      ],
    },
    {
      key: 'expense_category',
      label: 'Expense Categories',
      description: 'Ledger expense & statutory voucher classifications',
      defaults: [
        { code: 'Operational', label: 'Operational Expense', sort_order: 1 },
        { code: 'EPF / ESI / PT', label: 'Statutory (EPF / ESI / PT)', sort_order: 2 },
        { code: 'Salary Expense', label: 'Salary / Bonus Voucher', sort_order: 3 },
        { code: 'Certification / Hallmark', label: 'Hallmark / Lab Certification', sort_order: 4 },
        { code: 'Karigar Labour', label: 'Karigar / Job Work Charges', sort_order: 5 },
        { code: 'Rent & Showroom', label: 'Showroom Rent & Utilities', sort_order: 6 },
        { code: 'Security & Packaging', label: 'Security & Packaging', sort_order: 7 },
      ],
    },
    {
      key: 'challan_type',
      label: 'Delivery Challan Types',
      description: 'Jangad approval, dispatch and transfer document types',
      defaults: [
        { code: 'APPROVAL', label: 'Client Approval (Jangad)', sort_order: 1 },
        { code: 'JOB_DISPATCH', label: 'Karigar Job Dispatch', sort_order: 2 },
        { code: 'EXHIBITION', label: 'Exhibition Movement', sort_order: 3 },
        { code: 'BRANCH_TRANSFER', label: 'Showroom / Branch Transfer', sort_order: 4 },
      ],
    },
  ],
  files: [
    {
      key: 'file_folder',
      label: 'Media Folders',
      description: 'Structured storage buckets inside Files & Media',
      defaults: [
        { code: 'branding', label: 'Branding & Banners', sort_order: 1 },
        { code: 'sku', label: 'SKU Masters', sort_order: 2 },
        { code: 'inventory', label: 'Inventory Photos', sort_order: 3 },
        { code: 'production', label: 'QC & Production', sort_order: 4 },
        { code: 'hr', label: 'HR Documents', sort_order: 5 },
        { code: 'invoices', label: 'Invoices & Bills', sort_order: 6 },
        { code: 'general', label: 'General Assets', sort_order: 7 },
      ],
    },
  ],
  fms: [
    {
      key: 'fms_category',
      label: 'Workflow Categories',
      description: 'Process template classifications in Flow Chart Management',
      defaults: [
        { code: 'QC Inspection', label: 'QC Inspection', sort_order: 1 },
        { code: 'Custom Client Process', label: 'Custom Client Process', sort_order: 2 },
        { code: 'Dispatch Approval', label: 'Dispatch Approval', sort_order: 3 },
        { code: 'Vendor Onboarding', label: 'Vendor Onboarding', sort_order: 4 },
      ],
    },
    {
      key: 'fms_stage_type',
      label: 'Stage Process Types',
      description: 'Step types for FMS Flow Builder nodes',
      defaults: [
        { code: 'CAD', label: 'CAD Design', sort_order: 1 },
        { code: 'Casting', label: 'Casting', sort_order: 2 },
        { code: 'Filing', label: 'Filing & Finishing', sort_order: 3 },
        { code: 'Setting', label: 'Stone Setting', sort_order: 4 },
        { code: 'Polishing', label: 'Polishing', sort_order: 5 },
        { code: 'QC', label: 'Quality Control Gate', sort_order: 6 },
        { code: 'Approval', label: 'Manager Approval', sort_order: 7 },
      ],
    },
  ],
  chats: [
    {
      key: 'chat_ref_tag',
      label: 'Message Reference Tags',
      description: 'Quick structured tags attached to Chats threads',
      defaults: [
        { code: 'SKU Inquiry', label: 'SKU Inquiry', sort_order: 1 },
        { code: 'Invoice Follow-up', label: 'Invoice Follow-up', sort_order: 2 },
        { code: 'Job Card Update', label: 'Job Card Update', sort_order: 3 },
        { code: 'Gate Pass', label: 'Gate Pass', sort_order: 4 },
        { code: 'Urgent Escalation', label: 'Urgent Escalation', sort_order: 5 },
      ],
    },
  ],
  family: [
    {
      key: 'gatepass_purpose',
      label: 'Gate Pass Purposes',
      description: 'Employee exit purposes shown inside /family Portal',
      defaults: [
        { code: 'Parcel / Dispatch', label: 'Parcel / Dispatch', sort_order: 1 },
        { code: 'Bank / Hallmarking', label: 'Bank / Hallmarking', sort_order: 2 },
        { code: 'Client Visit', label: 'Client Visit', sort_order: 3 },
        { code: 'Karigar Delivery', label: 'Karigar Delivery', sort_order: 4 },
        { code: 'Personal', label: 'Personal', sort_order: 5 },
      ],
    },
  ],
};

export const getModuleMasterTypes = (moduleKey) => MASTER_TYPES_REGISTRY[moduleKey] || [];


export const MODULE_NAME_TO_KEY = {
  'Shop & Inventory': 'inventory',
  Production: 'production',
  'Client & Catalogue Portal': 'clients',
  'Files & Media': 'files',
  'Accounting & Billing': 'accounting',
  'Online Shop & E-Commerce': 'ecommerce',
  'HR Management': 'hr',
  'Flow Chart Management': 'fms',
  Family: 'family',
  Chats: 'chats',
  'Admin Panel': 'admin',
};

export const MODULE_PERMISSIONS_REGISTRY = [
  {
    key: 'inventory',
    label: 'Shop & Inventory',
    tabs: [
      { key: 'DASHBOARD', label: 'Dashboard' },
      { key: 'Jewellery', label: 'Jewellery' },
      { key: 'Stones', label: 'Stones' },
      { key: 'Tools & Equipment', label: 'Tools & Equipment' },
      { key: 'Metals & Components', label: 'Metals & Components' },
      { key: 'DESIGN_MASTER', label: 'Design Master' },
      { key: 'SALES', label: 'Sales' },
      { key: 'PURCHASES', label: 'Purchase' },
      { key: 'STOCK_AUDIT', label: 'Stock Audit' },
      { key: 'VAULT_TRANSFERS', label: 'Vault Transfers' },
      { key: 'OLD_GOLD', label: 'Old Gold' },
      { key: 'TOOLS_REG', label: 'Tools Register' },
      { key: 'STONE_REG', label: 'Stone Register' },
      { key: 'METAL_REG', label: 'Metal & Comp Register' },
    ],
  },
  {
    key: 'production',
    label: 'Production',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'floor', label: 'Floor Execution' },
      { key: 'job_status', label: 'Job Status' },
      { key: 'costing', label: 'Costing' },
      { key: 'registers', label: 'Registers' },
      { key: 'jobs', label: 'Job Definition' },
      { key: 'orders', label: 'Orders' },
      { key: 'bom', label: 'SKU BOM' },
      { key: 'processes', label: 'Process Master' },
    ],
  },
  {
    key: 'clients',
    label: 'Client & Catalogue Portal',
    specialFlags: [
      {
        key: 'reveal_real_client_name',
        label: 'Can Reveal Real Client Name',
        description:
          'When OFF (default for non-admin staff), users see only anonymized client_code across Clients, Passport, SKU/BOM, Inventory, and Production.',
        defaultValue: false,
      },
    ],
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'clients', label: 'Client Directory' },
      { key: 'passport', label: 'Client Passport' },
      { key: 'orders', label: 'Orders' },
      { key: 'catalogues', label: 'Private Catalogues' },
      { key: 'messages', label: 'Client Inquiries' },
    ],
  },
  {
    key: 'files',
    label: 'Files & Media',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'all', label: 'All Files' },
      { key: 'branding', label: 'Branding & Banners' },
      { key: 'skus_inventory', label: 'SKU & Inventory' },
      { key: 'production', label: 'QC & Production' },
      { key: 'settings', label: 'Folder & Storage Settings' },
    ],
  },
  {
    key: 'accounting',
    label: 'Accounting & Billing',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'vouchers', label: 'Invoices & Bills' },
      { key: 'expenses', label: 'Expenses / Payroll' },
      { key: 'challans', label: 'Delivery Challans & E-Way' },
      { key: 'ledgers', label: 'Party Ledgers' },
      { key: 'hsn', label: 'Export HSN Schedule' },
    ],
  },
  {
    key: 'ecommerce',
    label: 'Online Shop & E-Commerce',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'catalog', label: 'Catalog' },
      { key: 'orders', label: 'Orders & Requests' },
    ],
  },
  {
    key: 'hr',
    label: 'HR Management',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'attendance', label: 'Attendance' },
      { key: 'leave', label: 'Leave Requests' },
      { key: 'gatepass', label: 'Gate Passes' },
      { key: 'salary', label: 'Payroll Summary' },
      { key: 'directory', label: 'Staff Directory' },
    ],
  },
  {
    key: 'fms',
    label: 'Flow Chart Management',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'runs', label: 'Flow Runs' },
      { key: 'builder', label: 'Flow Builder' },
      { key: 'triggers', label: 'Triggers & Actions' },
      { key: 'approvals', label: 'Approvals & Alerts' },
    ],
  },
  {
    key: 'family',
    label: 'Family',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'attendance', label: 'My Attendance' },
      { key: 'leaves', label: 'Leave Requests' },
      { key: 'gatepasses', label: 'Gate Passes' },
      { key: 'chats', label: 'My Chats' },
    ],
  },
  {
    key: 'chats',
    label: 'Chats',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'threads', label: 'Threads' },
      { key: 'channels', label: 'Staff-Client Channels' },
    ],
  },
  {
    key: 'admin',
    label: 'Admin Panel',
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'users', label: 'Users & Roles' },
      { key: 'permissions', label: 'Granular Permissions' },
      { key: 'masters', label: 'Masters Registry' },
      { key: 'modules', label: 'Module Visibility' },
    ],
  },
];

export const getModuleRegistryEntry = (moduleKey) =>
  MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === moduleKey) || null;

const emptyTabFlags = () => ({ read: false, create: false, update: false, delete: false });
const fullTabFlags = () => ({ read: true, create: true, update: true, delete: true });

const emptyMasterFlags = () => ({
  master_read: false,
  master_create: false,
  master_update: false,
  master_delete: false,
});
const readOnlyMasterFlags = () => ({
  master_read: true,
  master_create: false,
  master_update: false,
  master_delete: false,
});
const fullMasterFlags = () => ({
  master_read: true,
  master_create: true,
  master_update: true,
  master_delete: true,
});

const buildModuleMastersMap = (moduleKey, builderFn) => {
  const out = {};
  for (const mt of getModuleMasterTypes(moduleKey)) {
    out[mt.key] = builderFn(mt);
  }
  return out;
};

export const buildEmptyMatrix = () => {
  const out = {};
  for (const mod of MODULE_PERMISSIONS_REGISTRY) {
    const flags = {};
    (mod.specialFlags || []).forEach((f) => {
      flags[f.key] = Boolean(f.defaultValue);
    });
    const tabs = {};
    mod.tabs.forEach((t) => {
      tabs[t.key] = emptyTabFlags();
    });
    out[mod.key] = {
      flags,
      tabs,
      masters: buildModuleMastersMap(mod.key, emptyMasterFlags),
    };
  }
  return out;
};

export const buildFullAccessMatrix = ({ revealClientNames = true } = {}) => {
  const out = {};
  for (const mod of MODULE_PERMISSIONS_REGISTRY) {
    const flags = {};
    (mod.specialFlags || []).forEach((f) => {
      flags[f.key] = f.key === 'reveal_real_client_name' ? Boolean(revealClientNames) : true;
    });
    const tabs = {};
    mod.tabs.forEach((t) => {
      tabs[t.key] = fullTabFlags();
    });
    out[mod.key] = {
      flags,
      tabs,
      masters: buildModuleMastersMap(mod.key, fullMasterFlags),
    };
  }
  return out;
};

export const setModuleReadAll = (matrix, moduleKey) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {} };
  const nextTabs = {};
  for (const t of mod.tabs) {
    const existing = curMod.tabs?.[t.key] || emptyTabFlags();
    nextTabs[t.key] = { ...existing, read: true };
  }
  next[moduleKey] = { flags: { ...(curMod.flags || {}) }, tabs: nextTabs };
  return next;
};

export const setModuleFullAccess = (matrix, moduleKey) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {} };
  const nextTabs = {};
  for (const t of mod.tabs) {
    nextTabs[t.key] = fullTabFlags();
  }
  next[moduleKey] = { flags: { ...(curMod.flags || {}) }, tabs: nextTabs };
  return next;
};

export const clearModuleAccess = (matrix, moduleKey) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const nextFlags = {};
  (mod.specialFlags || []).forEach((f) => {
    nextFlags[f.key] = false;
  });
  const nextTabs = {};
  for (const t of mod.tabs) {
    nextTabs[t.key] = emptyTabFlags();
  }
  next[moduleKey] = { flags: nextFlags, tabs: nextTabs };
  return next;
};

export const applyTabFlagWithCoupling = (matrix, moduleKey, tabKey, action, value) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {} };
  const curTab = { ...emptyTabFlags(), ...(curMod.tabs?.[tabKey] || {}) };

  let updatedTab;
  if (action === 'read' && !value) {
    updatedTab = { read: false, create: false, update: false, delete: false };
  } else if (action !== 'read' && value) {
    updatedTab = { ...curTab, [action]: true, read: true };
  } else {
    updatedTab = { ...curTab, [action]: Boolean(value) };
  }

  next[moduleKey] = {
    flags: { ...(curMod.flags || {}) },
    tabs: { ...(curMod.tabs || {}), [tabKey]: updatedTab },
    masters: { ...(curMod.masters || {}) },
  };
  return next;
};

export const applyMasterFlagWithCoupling = (matrix, moduleKey, masterType, action, value) => {
  const types = getModuleMasterTypes(moduleKey);
  if (!types.some((t) => t.key === masterType)) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {}, masters: {} };
  const curMaster = { ...emptyMasterFlags(), ...(curMod.masters?.[masterType] || {}) };

  let updated;
  if (action === 'master_read' && !value) {
    updated = emptyMasterFlags();
  } else if (action !== 'master_read' && value) {
    updated = { ...curMaster, [action]: true, master_read: true };
  } else {
    updated = { ...curMaster, [action]: Boolean(value) };
  }

  next[moduleKey] = {
    flags: { ...(curMod.flags || {}) },
    tabs: { ...(curMod.tabs || {}) },
    masters: { ...(curMod.masters || {}), [masterType]: updated },
  };
  return next;
};

export const setModuleMastersReadAll = (matrix, moduleKey) => {
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {}, masters: {} };
  const nextMasters = {};
  for (const mt of getModuleMasterTypes(moduleKey)) {
    const existing = curMod.masters?.[mt.key] || emptyMasterFlags();
    nextMasters[mt.key] = { ...existing, master_read: true };
  }
  next[moduleKey] = { ...curMod, masters: nextMasters };
  return next;
};

export const setModuleMastersFullAccess = (matrix, moduleKey) => {
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {}, masters: {} };
  next[moduleKey] = {
    ...curMod,
    masters: buildModuleMastersMap(moduleKey, fullMasterFlags),
  };
  return next;
};

export const clearModuleMastersAccess = (matrix, moduleKey) => {
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {}, masters: {} };
  next[moduleKey] = {
    ...curMod,
    masters: buildModuleMastersMap(moduleKey, emptyMasterFlags),
  };
  return next;
};

export const toggleModuleSpecialFlag = (matrix, moduleKey, flagKey, value) => {
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {}, masters: {} };
  next[moduleKey] = {
    ...curMod,
    flags: { ...(curMod.flags || {}), [flagKey]: Boolean(value) },
  };
  return next;
};

const toInventoryTypeKey = (tabKey) =>
  String(tabKey || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');

export const buildRolePresetMatrix = (role = 'STAFF', legacyPermissions = []) => {
  if (role === 'ADMIN' || role === 'PLATFORM_SUPER_ADMIN') {
    return buildFullAccessMatrix({ revealClientNames: true });
  }

  const perms = Array.isArray(legacyPermissions) ? legacyPermissions : [];
  const hasExplicit = (k) => perms.includes(k);
  const hasAnyTypeRestriction = perms.some((p) => String(p).startsWith('inventory:type:'));

  const matrix = buildEmptyMatrix();

  const isSeniorHr = role === 'SENIOR_HR';
  const isJuniorHr = role === 'JUNIOR_HR';

  // Inventory
  const invView = perms.length === 0 || hasExplicit('inventory:view');
  const invCreate = hasExplicit('inventory:create');
  const invEdit = hasExplicit('inventory:edit');
  const invDelete = hasExplicit('inventory:delete');
  const invPurchase = hasExplicit('inventory:purchase');
  const invSale = hasExplicit('inventory:sale') || role === 'STAFF';

  const catTabs = ['Jewellery', 'Stones', 'Tools & Equipment', 'Metals & Components'];
  matrix.inventory.tabs.DASHBOARD = { read: invView, create: false, update: false, delete: false };
  catTabs.forEach((cat) => {
    const typeKey = toInventoryTypeKey(cat);
    const canV = hasAnyTypeRestriction ? hasExplicit(`inventory:type:${typeKey}:view`) : invView;
    const canW = hasAnyTypeRestriction ? hasExplicit(`inventory:type:${typeKey}:write`) : (invCreate || invEdit);
    const canS = hasAnyTypeRestriction ? hasExplicit(`inventory:type:${typeKey}:stock`) : invDelete;
    matrix.inventory.tabs[cat] = {
      read: canV || canW || canS,
      create: hasAnyTypeRestriction ? canW : invCreate,
      update: hasAnyTypeRestriction ? canW : invEdit,
      delete: hasAnyTypeRestriction ? canS : invDelete,
    };
  });
  matrix.inventory.tabs.DESIGN_MASTER = {
    read: matrix.inventory.tabs.Jewellery.read,
    create: invCreate,
    update: invEdit,
    delete: invDelete,
  };
  matrix.inventory.tabs.SALES = {
    read: invView || invSale,
    create: invSale,
    update: invEdit,
    delete: invDelete,
  };
  matrix.inventory.tabs.PURCHASES = {
    read: invView || invPurchase,
    create: invPurchase,
    update: invEdit,
    delete: invDelete,
  };
  ['STOCK_AUDIT', 'VAULT_TRANSFERS', 'OLD_GOLD', 'TOOLS_REG'].forEach((k) => {
    matrix.inventory.tabs[k] = {
      read: invView,
      create: invCreate || invEdit,
      update: invEdit,
      delete: invDelete,
    };
  });
  ['STONE_REG', 'METAL_REG'].forEach((k) => {
    matrix.inventory.tabs[k] = {
      read: invView,
      create: invCreate || invEdit,
      update: invEdit,
      delete: false,
    };
  });

  // Production
  const hasProdRestriction = perms.some((p) => String(p).startsWith('production:'));
  const prodAllowed = hasProdRestriction ? hasExplicit('production:view') : true;
  MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === 'production').tabs.forEach((t) => {
    matrix.production.tabs[t.key] = {
      read: prodAllowed,
      create: prodAllowed && (isSeniorHr || role === 'STAFF'),
      update: prodAllowed && (isSeniorHr || role === 'STAFF'),
      delete: false,
    };
  });

  // Clients (real names hidden by default for non-admins!)
  const clientsView = perms.length === 0 || hasExplicit('clients:view');
  const clientsManage = hasExplicit('clients:manage');
  matrix.clients.flags.reveal_real_client_name = false;
  MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === 'clients').tabs.forEach((t) => {
    matrix.clients.tabs[t.key] = {
      read: clientsView,
      create: clientsManage || (t.key === 'clients' && isSeniorHr),
      update: clientsManage || (t.key === 'messages' && clientsView),
      delete: false,
    };
  });

  // HR
  const hrView = isSeniorHr || isJuniorHr || hasExplicit('hr:view');
  const hrManage = isSeniorHr || hasExplicit('hr:manage');
  const hrSalary = isSeniorHr || hasExplicit('hr:salary');
  matrix.hr.tabs.dashboard = { read: hrView, create: false, update: false, delete: false };
  matrix.hr.tabs.attendance = { read: hrView, create: hrManage, update: hrManage, delete: false };
  matrix.hr.tabs.leave = { read: hrView, create: hrManage, update: hrManage, delete: false };
  matrix.hr.tabs.gatepass = { read: hrView, create: hrManage, update: hrManage, delete: false };
  matrix.hr.tabs.salary = { read: hrSalary, create: hrSalary, update: hrSalary, delete: false };
  matrix.hr.tabs.directory = { read: hrView, create: hrManage, update: hrManage, delete: false };

  // Accounting
  const accView = hasExplicit('accounting:view');
  MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === 'accounting').tabs.forEach((t) => {
    matrix.accounting.tabs[t.key] = {
      read: accView,
      create: accView && t.key === 'vouchers',
      update: accView && t.key === 'vouchers',
      delete: false,
    };
  });

  // E-commerce
  const ecomView = hasExplicit('ecommerce:view');
  MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === 'ecommerce').tabs.forEach((t) => {
    matrix.ecommerce.tabs[t.key] = {
      read: ecomView,
      create: ecomView,
      update: ecomView,
      delete: false,
    };
  });

  // FMS
  const fmsView = perms.length === 0 || hasExplicit('fms:view');
  const fmsManage = isSeniorHr || hasExplicit('fms:manage');
  matrix.fms.tabs.dashboard = { read: fmsView, create: false, update: false, delete: false };
  matrix.fms.tabs.runs = { read: fmsView, create: fmsView, update: fmsView, delete: false };
  matrix.fms.tabs.builder = { read: fmsView, create: fmsManage, update: fmsManage, delete: fmsManage };
  matrix.fms.tabs.triggers = { read: fmsView, create: fmsManage, update: fmsManage, delete: fmsManage };
  matrix.fms.tabs.approvals = { read: fmsView, create: false, update: fmsManage, delete: false };

  // Files, Family, Chats
  ['files', 'family', 'chats'].forEach((mk) => {
    const modDef = MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === mk);
    modDef.tabs.forEach((t) => {
      const isSettings = mk === 'files' && t.key === 'settings';
      matrix[mk].tabs[t.key] = {
        read: !isSettings,
        create: !isSettings,
        update: !isSettings,
        delete: false,
      };
    });
  });

  // Admin stays false for non-admins unless explicitly enabled by an owner
  MODULE_PERMISSIONS_REGISTRY.find((m) => m.key === 'admin').tabs.forEach((t) => {
    matrix.admin.tabs[t.key] = emptyTabFlags();
  });

  // Non-admin master defaults: read-only searchable dropdowns across domain modules (no master write unless explicitly granted)
  Object.keys(MASTER_TYPES_REGISTRY).forEach((mk) => {
    matrix[mk].masters = buildModuleMastersMap(mk, readOnlyMasterFlags);
  });

  return matrix;
};

export const normalizeMatrixWithRegistry = (rawMatrix, fallbackRole = 'STAFF', fallbackLegacyPerms = []) => {
  const base =
    rawMatrix && typeof rawMatrix === 'object' && Object.keys(rawMatrix).length > 0
      ? buildEmptyMatrix()
      : buildRolePresetMatrix(fallbackRole, fallbackLegacyPerms);

  if (!rawMatrix || typeof rawMatrix !== 'object') return base;

  for (const mod of MODULE_PERMISSIONS_REGISTRY) {
    const srcMod = rawMatrix[mod.key];
    if (!srcMod || typeof srcMod !== 'object') {
      if (fallbackRole !== 'ADMIN' && fallbackRole !== 'PLATFORM_SUPER_ADMIN') {
        base[mod.key].masters = buildModuleMastersMap(mod.key, readOnlyMasterFlags);
      }
      continue;
    }
    (mod.specialFlags || []).forEach((f) => {
      if (srcMod.flags && f.key in srcMod.flags) {
        base[mod.key].flags[f.key] = Boolean(srcMod.flags[f.key]);
      }
    });
    for (const t of mod.tabs) {
      const srcTab = srcMod.tabs?.[t.key];
      if (!srcTab) continue;
      const read = Boolean(srcTab.read || srcTab.create || srcTab.update || srcTab.delete);
      base[mod.key].tabs[t.key] = {
        read,
        create: read && Boolean(srcTab.create),
        update: read && Boolean(srcTab.update),
        delete: read && Boolean(srcTab.delete),
      };
    }

    const masterDefs = getModuleMasterTypes(mod.key);
    for (const mt of masterDefs) {
      const srcMaster = srcMod.masters?.[mt.key];
      if (!srcMaster) {
        base[mod.key].masters[mt.key] =
          fallbackRole === 'ADMIN' || fallbackRole === 'PLATFORM_SUPER_ADMIN'
            ? fullMasterFlags()
            : readOnlyMasterFlags();
        continue;
      }
      const mRead = Boolean(
        srcMaster.master_read ||
          srcMaster.master_create ||
          srcMaster.master_update ||
          srcMaster.master_delete
      );
      base[mod.key].masters[mt.key] = {
        master_read: mRead,
        master_create: mRead && Boolean(srcMaster.master_create),
        master_update: mRead && Boolean(srcMaster.master_update),
        master_delete: mRead && Boolean(srcMaster.master_delete),
      };
    }
  }
  return base;
};

export const deriveLegacyPermissionsFromMatrix = (matrix) => {
  if (!matrix || typeof matrix !== 'object') return [];
  const perms = new Set();

  const invTabs = matrix.inventory?.tabs || {};
  const catTabs = ['Jewellery', 'Stones', 'Tools & Equipment', 'Metals & Components'];
  let anyInvRead = Boolean(invTabs.DASHBOARD?.read || invTabs.DESIGN_MASTER?.read);
  let anyInvCreate = Boolean(invTabs.DESIGN_MASTER?.create);
  let anyInvEdit = Boolean(invTabs.DESIGN_MASTER?.update);
  let anyInvDelete = Boolean(invTabs.DESIGN_MASTER?.delete);

  catTabs.forEach((cat) => {
    const t = invTabs[cat];
    if (!t) return;
    const typeKey = toInventoryTypeKey(cat);
    if (t.read) {
      anyInvRead = true;
      perms.add(`inventory:type:${typeKey}:view`);
    }
    if (t.create || t.update) {
      if (t.create) anyInvCreate = true;
      if (t.update) anyInvEdit = true;
      perms.add(`inventory:type:${typeKey}:write`);
    }
    if (t.delete) {
      anyInvDelete = true;
      perms.add(`inventory:type:${typeKey}:stock`);
    }
  });

  if (anyInvRead || invTabs.SALES?.read || invTabs.PURCHASES?.read) perms.add('inventory:view');
  if (anyInvCreate) perms.add('inventory:create');
  if (anyInvEdit) perms.add('inventory:edit');
  if (anyInvDelete) perms.add('inventory:delete');
  if (invTabs.PURCHASES?.create) perms.add('inventory:purchase');
  if (invTabs.SALES?.create) perms.add('inventory:sale');

  const prodTabs = Object.values(matrix.production?.tabs || {});
  if (prodTabs.some((t) => t?.read)) perms.add('production:view');
  else perms.add('production:none');

  const hrTabs = matrix.hr?.tabs || {};
  if (Object.values(hrTabs).some((t) => t?.read)) perms.add('hr:view');
  if (hrTabs.leave?.update || hrTabs.gatepass?.update || hrTabs.directory?.create || hrTabs.directory?.update) {
    perms.add('hr:manage');
  }
  if (hrTabs.salary?.read || hrTabs.salary?.update) perms.add('hr:salary');

  const cliTabs = matrix.clients?.tabs || {};
  if (Object.values(cliTabs).some((t) => t?.read)) perms.add('clients:view');
  if (cliTabs.catalogues?.create || cliTabs.clients?.create || cliTabs.clients?.update) perms.add('clients:manage');

  if (Object.values(matrix.accounting?.tabs || {}).some((t) => t?.read)) perms.add('accounting:view');
  if (Object.values(matrix.ecommerce?.tabs || {}).some((t) => t?.read)) perms.add('ecommerce:view');

  const fmsTabs = matrix.fms?.tabs || {};
  if (Object.values(fmsTabs).some((t) => t?.read)) perms.add('fms:view');
  if (fmsTabs.builder?.create || fmsTabs.builder?.update || fmsTabs.triggers?.create || fmsTabs.triggers?.update) {
    perms.add('fms:manage');
  }

  const admTabs = matrix.admin?.tabs || {};
  if (Object.values(admTabs).some((t) => t?.read)) perms.add('admin:manage');
  if (admTabs.modules?.update) perms.add('shop:manage');

  return Array.from(perms);
};

export const checkTabPermission = ({ user, moduleKey, tabKey, action = 'read' }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;

  const matrix =
    user.tab_permissions && typeof user.tab_permissions === 'object' && Object.keys(user.tab_permissions).length > 0
      ? user.tab_permissions
      : buildRolePresetMatrix(user.role, user.permissions || []);

  const tabEntry = matrix?.[moduleKey]?.tabs?.[tabKey];
  if (!tabEntry) return false;
  return Boolean(tabEntry[action]);
};

export const checkModuleAnyRead = ({ user, moduleKey }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return false;
  return mod.tabs.some((t) => checkTabPermission({ user, moduleKey, tabKey: t.key, action: 'read' }));
};

export const checkClientNameReveal = ({ user }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  if (user.tab_permissions && typeof user.tab_permissions === 'object' && user.tab_permissions.clients?.flags) {
    return Boolean(user.tab_permissions.clients.flags.reveal_real_client_name);
  }
  return false;
};

export const checkMasterPermission = ({ user, moduleKey, masterType, action = 'master_read' }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;

  const matrix =
    user.tab_permissions && typeof user.tab_permissions === 'object' && Object.keys(user.tab_permissions).length > 0
      ? user.tab_permissions
      : buildRolePresetMatrix(user.role, user.permissions || []);

  const modMasters = matrix?.[moduleKey]?.masters;
  if (!modMasters || typeof modMasters !== 'object' || !(masterType in modMasters)) {
    // Legacy user matrices without explicit masters config retain searchable read access only
    return action === 'master_read';
  }
  return Boolean(modMasters[masterType]?.[action]);
};

export const checkAnyMasterPermission = ({ user, moduleKey, action = 'master_read' }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const defs = getModuleMasterTypes(moduleKey);
  if (defs.length === 0) return false;
  return defs.some((mt) => checkMasterPermission({ user, moduleKey, masterType: mt.key, action }));
};
