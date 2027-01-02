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
      key: 'stone_group',
      label: 'Stone Groups',
      description: 'Classifications for Diamond & Gemstone Purchase',
      defaults: [
        { code: 'Natural Diamond', label: 'Natural Diamond', sort_order: 1 },
        { code: 'Lab Grown Diamond', label: 'Lab Grown Diamond', sort_order: 2 },
        { code: 'Precious Gemstone', label: 'Precious Gemstone', sort_order: 3 },
        { code: 'Semi-Precious', label: 'Semi-Precious Stone', sort_order: 4 },
        { code: 'Melee / Parcel', label: 'Melee / Loose Parcel', sort_order: 5 },
        { code: 'Pearl', label: 'Pearl & Beads', sort_order: 6 },
      ],
    },
    {
      key: 'stone_color',
      label: 'Stone Colors',
      description: 'GIA diamond color grades and gemstone hues',
      defaults: [
        { code: 'D', label: 'D (Colorless)', sort_order: 1 },
        { code: 'E', label: 'E (Colorless)', sort_order: 2 },
        { code: 'F', label: 'F (Colorless)', sort_order: 3 },
        { code: 'G', label: 'G (Near Colorless)', sort_order: 4 },
        { code: 'H', label: 'H (Near Colorless)', sort_order: 5 },
        { code: 'I-J', label: 'I-J (Tinted)', sort_order: 6 },
        { code: 'K-M', label: 'K-M (Faint)', sort_order: 7 },
        { code: 'Vivid Green', label: 'Vivid Green', sort_order: 8 },
        { code: 'Royal Blue', label: 'Royal Blue', sort_order: 9 },
        { code: 'Pigeon Blood', label: 'Pigeon Blood Red', sort_order: 10 },
        { code: 'White', label: 'White / Natural', sort_order: 11 },
      ],
    },
    {
      key: 'stone_treatment',
      label: 'Stone Treatments',
      description: 'Enhancement and treatment statuses',
      defaults: [
        { code: 'Untreated', label: 'Untreated / Natural', sort_order: 1 },
        { code: 'Heated', label: 'Heated (Thermal)', sort_order: 2 },
        { code: 'Oiled', label: 'Minor Oil / Cedarwood', sort_order: 3 },
        { code: 'Fracture Filled', label: 'Fracture Filled', sort_order: 4 },
        { code: 'CVD', label: 'CVD Grown', sort_order: 5 },
        { code: 'HPHT', label: 'HPHT Grown', sort_order: 6 },
      ],
    },
    {
      key: 'metal_color',
      label: 'Metal Colors',
      description: 'Surface and alloy tones for metals & jewellery',
      defaults: [
        { code: 'Yellow', label: 'Yellow Gold Tone', sort_order: 1 },
        { code: 'White', label: 'White / Rhodium', sort_order: 2 },
        { code: 'Rose', label: 'Rose / Pink Tone', sort_order: 3 },
        { code: 'Two-Tone', label: 'Two-Tone', sort_order: 4 },
        { code: 'Natural', label: 'Natural Silver / Platinum', sort_order: 5 },
      ],
    },
    {
      key: 'metal_purchase_type',
      label: 'Metal Purchase Types',
      description: 'Bullion, Grain, Casting Alloy and Component categories',
      defaults: [
        { code: 'Raw / Bullion', label: 'Raw / Bullion Bar', sort_order: 1 },
        { code: 'Grain / Casting', label: 'Grain / Casting Gold', sort_order: 2 },
        { code: 'Alloy', label: 'Master Alloy', sort_order: 3 },
        { code: 'Finding / Component', label: 'Findings & Components', sort_order: 4 },
        { code: 'Old Metal', label: 'Melted / Old Metal', sort_order: 5 },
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
    {
      key: 'stone_master',
      label: 'Stone / Diamond Master',
      description: 'Standard diamond and gemstone varieties / SKU presets for SKU BOMs',
      defaults: [
        {
          code: 'DIA-RD-I1I2-GH',
          label: 'Diamond Round I1-I2 G-H',
          meta: { stone_type: 'Diamond', shape: 'Round Brilliant', color: 'G-H', quality: 'I1-I2', wt_per_pcs: 0.01, setting_rate: 16000 },
          sort_order: 1,
        },
        {
          code: 'DIA-RD-VVS-EF',
          label: 'Diamond Round VVS1 E-F',
          meta: { stone_type: 'Diamond', shape: 'Round Brilliant', color: 'E', quality: 'VVS1', wt_per_pcs: 0.02, setting_rate: 38000 },
          sort_order: 2,
        },
        {
          code: 'DIA-PR-VS-GH',
          label: 'Diamond Princess VS1 G',
          meta: { stone_type: 'Diamond', shape: 'Princess', color: 'G', quality: 'VS1', wt_per_pcs: 0.03, setting_rate: 28000 },
          sort_order: 3,
        },
        {
          code: 'EMR-OV-NAT',
          label: 'Natural Emerald Oval',
          meta: { stone_type: 'Emerald', shape: 'Oval', color: 'Vivid Green', quality: 'IF', wt_per_pcs: 0.35, setting_rate: 12000 },
          sort_order: 4,
        },
        {
          code: 'RBY-OV-NAT',
          label: 'Natural Ruby Oval',
          meta: { stone_type: 'Ruby', shape: 'Oval', color: 'Pigeon Blood', quality: 'IF', wt_per_pcs: 0.3, setting_rate: 14000 },
          sort_order: 5,
        },
        {
          code: 'SAP-BL-CS',
          label: 'Blue Sapphire Cushion',
          meta: { stone_type: 'Blue Sapphire', shape: 'Cushion', color: 'Royal Blue', quality: 'VVS1', wt_per_pcs: 0.4, setting_rate: 15000 },
          sort_order: 6,
        },
        {
          code: 'PRL-FW-RD',
          label: 'Freshwater Pearl Round',
          meta: { stone_type: 'Pearl', shape: 'Round Brilliant', color: 'White', quality: 'FL', wt_per_pcs: 0.5, setting_rate: 1200 },
          sort_order: 7,
        },
      ],
    },
    {
      key: 'component_master',
      label: 'Component Master',
      description: 'Standard findings, locks, clasps, chains, bails and metallic parts for SKU BOMs',
      defaults: [
        { code: 'CLASP-LOB-18K', label: 'Lobster Clasp 18K Gold', meta: { metal: 'Gold', purity: '18K (750)', weight: 0.45, rate_in: 'WEIGHT_G', rate: 3200 }, sort_order: 1 },
        { code: 'LOCK-BOX-22K', label: 'Box Lock Assembly 22K', meta: { metal: 'Gold', purity: '22K (916)', weight: 0.85, rate_in: 'WEIGHT_G', rate: 6200 }, sort_order: 2 },
        { code: 'BAIL-PND-18K', label: 'Pendant Bail / Loop 18K', meta: { metal: 'Gold', purity: '18K (750)', weight: 0.35, rate_in: 'WEIGHT_G', rate: 2500 }, sort_order: 3 },
        { code: 'POST-SCR-ERG', label: 'Screw Post & Back Pair 18K', meta: { metal: 'Gold', purity: '18K (750)', weight: 0.52, rate_in: 'WEIGHT_G', rate: 3800 }, sort_order: 4 },
        { code: 'CHAIN-LNK-22K', label: 'Side Link Chain Extension 22K', meta: { metal: 'Gold', purity: '22K (916)', weight: 1.2, rate_in: 'WEIGHT_G', rate: 8900 }, sort_order: 5 },
      ],
    },
  ],
  production: [
    {
      key: 'process_code',
      label: 'Process Sequence',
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
      label: 'Setting Type Master',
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
    {
      key: 'die_mould',
      label: 'Die / Mould Master',
      description: 'Rubber moulds, wax dies, CAM cavities and alloy presets for Jewellery SKUs',
      defaults: [
        { code: 'MLD-RNG-101', label: 'MLD-RNG-101 (Solitaire Ring Die)', meta: { metal: 'Gold', wax_wt: 0.42, pcs: 1, notes: 'Standard 4-prong basket cavity' }, sort_order: 1 },
        { code: 'MLD-PND-204', label: 'MLD-PND-204 (Halo Pendant Die)', meta: { metal: 'Gold', wax_wt: 0.58, pcs: 1, notes: 'Bail + Halo base mould' }, sort_order: 2 },
        { code: 'MLD-ERG-305', label: 'MLD-ERG-305 (Stud Pair Cavity)', meta: { metal: 'Gold', wax_wt: 0.65, pcs: 2, notes: 'Matched left/right stud cavity pair' }, sort_order: 3 },
        { code: 'MLD-BNG-410', label: 'MLD-BNG-410 (Oval Kundan Bangle Die)', meta: { metal: 'Gold', wax_wt: 2.15, pcs: 1, notes: 'Hinged screw-lock assembly die' }, sort_order: 4 },
      ],
    },
    {
      key: 'labour_type',
      label: 'Labour Type Master',
      description: 'Standard making, setting, rhodium, CAM & wastage labour rates for SKU BOM & Costing',
      defaults: [
        { code: 'MAKING_STD', label: 'Making Charges (Standard)', meta: { basis: 'NET_WT', default_rate: 650 }, sort_order: 1 },
        { code: 'MAKING_HAND', label: 'Handcrafted / Jadau Making', meta: { basis: 'NET_WT', default_rate: 1200 }, sort_order: 2 },
        { code: 'SETTING_MICRO', label: 'Micro-Pave Setting Labour', meta: { basis: 'PCS', default_rate: 25 }, sort_order: 3 },
        { code: 'RHODIUM_PLATING', label: 'Rhodium / Micron Plating', meta: { basis: 'PCS', default_rate: 180 }, sort_order: 4 },
        { code: 'WAX_CAM_CHG', label: 'CAD / CAM Design Charge', meta: { basis: 'FIXED', default_rate: 500 }, sort_order: 5 },
        { code: 'GOLD_WASTAGE', label: 'Gold Wastage / Ghat Charge', meta: { basis: 'PCT', default_rate: 12 }, sort_order: 6 },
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
    {
      key: 'account_group',
      label: 'Account Groups',
      description: 'Hierarchical ledger groups (Sundry Debtors/Creditors, Bank, Expenses, Capital, Gold/Diamonds)',
      defaults: [
        { code: 'SUNDRY_DEBTORS', label: 'Sundry Debtors (Clients)', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 1 },
        { code: 'SUNDRY_CREDITORS', label: 'Sundry Creditors (Suppliers)', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 2 },
        { code: 'AP_EXPORT_VENDOR', label: 'A/P Export Vendor', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 3 },
        { code: 'AP_IMPORT_VENDOR', label: 'A/P Import Vendor', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 4 },
        { code: 'LOCAL_VENDOR', label: 'Local Vendor', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 5 },
        { code: 'BANK_ACCOUNTS', label: 'Bank Accounts', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 6 },
        { code: 'BANK_OVERDRAFT', label: 'Bank OverDraft', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 7 },
        { code: 'CASH_IN_HAND', label: 'Cash-in-Hand', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 8 },
        { code: 'CAPITAL_SHARE_HOLDERS', label: 'Capital & Share Holders', meta: { nature: 'CAPITAL', default_drcr: 'Cr' }, sort_order: 9 },
        { code: 'CURRENT_ASSETS', label: 'Current Assets', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 10 },
        { code: 'CURRENT_LIABILITIES', label: 'Current Liabilities', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 11 },
        { code: 'DEPOSIT_ASSETS', label: 'Deposit Assets', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 12 },
        { code: 'DIRECT_EXPENSES', label: 'Direct Expenses', meta: { nature: 'EXPENSE', default_drcr: 'Dr' }, sort_order: 13 },
        { code: 'INDIRECT_EXPENSES', label: 'Indirect Expenses', meta: { nature: 'EXPENSE', default_drcr: 'Dr' }, sort_order: 14 },
        { code: 'FACTORY_EXPENSES', label: 'Factory / Karigar Expenses', meta: { nature: 'EXPENSE', default_drcr: 'Dr' }, sort_order: 15 },
        { code: 'DIRECT_INCOME', label: 'Direct Income', meta: { nature: 'INCOME', default_drcr: 'Cr' }, sort_order: 16 },
        { code: 'INDIRECT_INCOME', label: 'Indirect Income', meta: { nature: 'INCOME', default_drcr: 'Cr' }, sort_order: 17 },
        { code: 'DUTIES_TAXES', label: 'Duties & Taxes (GST / TDS / TCS)', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 18 },
        { code: 'FIXED_ASSETS', label: 'Fixed Assets', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 19 },
        { code: 'GOLD_SILVER', label: 'Gold & Silver Bullion', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 20 },
        { code: 'STONE_DIAMONDS', label: 'Stone & Diamonds', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 21 },
        { code: 'REFINERY_ACCOUNTS', label: 'Refinery & Melting Accounts', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 22 },
        { code: 'LOANS_ADVANCE', label: 'Loans & Advance', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 23 },
        { code: 'SECURED_LOANS', label: 'Secured Loans', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 24 },
        { code: 'UNSECURED_LOANS', label: 'Unsecured Loans', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 25 },
        { code: 'PURCHASE_ACCOUNTS', label: 'Purchase Accounts', meta: { nature: 'EXPENSE', default_drcr: 'Dr' }, sort_order: 26 },
        { code: 'SALES_ACCOUNTS', label: 'Sales Accounts', meta: { nature: 'INCOME', default_drcr: 'Cr' }, sort_order: 27 },
        { code: 'SALES_LOCAL', label: 'Sales Local', meta: { nature: 'INCOME', default_drcr: 'Cr' }, sort_order: 28 },
        { code: 'SALES_EXPORT', label: 'Sales Export', meta: { nature: 'INCOME', default_drcr: 'Cr' }, sort_order: 29 },
        { code: 'PROFIT_LOSS_AC', label: 'Profit & Loss A/c', meta: { nature: 'CAPITAL', default_drcr: 'Cr' }, sort_order: 30 },
        { code: 'SUSPENSE_ACCOUNTS', label: 'Suspense Accounts', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 31 },
        { code: 'TRADING_PAYABLE', label: 'Trading A/c Payable', meta: { nature: 'LIABILITY', default_drcr: 'Cr' }, sort_order: 32 },
        { code: 'TRADING_RECEIVABLE', label: 'Trading A/c Rec & Other', meta: { nature: 'ASSET', default_drcr: 'Dr' }, sort_order: 33 },
      ],
    },
    {
      key: 'account_type',
      label: 'Account Types',
      description: 'Classification of ledgers across Clients, Vendors, Karigars, Banks, Expenses & Refineries',
      defaults: [
        { code: 'CLIENT', label: 'Client / Customer', sort_order: 1 },
        { code: 'VENDOR', label: 'Vendor / Supplier', sort_order: 2 },
        { code: 'KARIGAR', label: 'Karigar / Job-Work', sort_order: 3 },
        { code: 'BANK_CASH', label: 'Bank / Cash', sort_order: 4 },
        { code: 'EXPENSE', label: 'Expense', sort_order: 5 },
        { code: 'INCOME', label: 'Income', sort_order: 6 },
        { code: 'ASSET', label: 'Asset', sort_order: 7 },
        { code: 'LIABILITY', label: 'Liability', sort_order: 8 },
        { code: 'CAPITAL', label: 'Capital', sort_order: 9 },
        { code: 'LOAN', label: 'Loan', sort_order: 10 },
        { code: 'REFINERY', label: 'Refinery', sort_order: 11 },
        { code: 'DESIGNER', label: 'Designer', sort_order: 12 },
        { code: 'SALESMAN', label: 'Salesman / Associate', sort_order: 13 },
        { code: 'FREIGHT', label: 'Freight / Logistics', sort_order: 14 },
      ],
    },
    {
      key: 'currency',
      label: 'Currencies',
      description: 'Billing and opening balance currencies with default exchange rates',
      defaults: [
        { code: 'INR', label: 'INR (₹ Indian Rupees)', meta: { symbol: '₹', exchange_rate: 1 }, sort_order: 1 },
        { code: 'USD', label: 'USD ($ US Dollar)', meta: { symbol: '$', exchange_rate: 84 }, sort_order: 2 },
        { code: 'AED', label: 'AED (UAE Dirham)', meta: { symbol: 'AED', exchange_rate: 23 }, sort_order: 3 },
        { code: 'EUR', label: 'EUR (€ Euro)', meta: { symbol: '€', exchange_rate: 91 }, sort_order: 4 },
        { code: 'GBP', label: 'GBP (£ British Pound)', meta: { symbol: '£', exchange_rate: 106 }, sort_order: 5 },
        { code: 'HKD', label: 'HKD (HK$ Hong Kong Dollar)', meta: { symbol: 'HK$', exchange_rate: 11 }, sort_order: 6 },
      ],
    },
    {
      key: 'indian_state',
      label: 'States & GST State Codes',
      description: 'Indian states & union territories with 2-digit GST codes',
      defaults: [
        { code: 'Maharashtra', label: 'Maharashtra (27)', meta: { state_code: '27' }, sort_order: 1 },
        { code: 'Rajasthan', label: 'Rajasthan (08)', meta: { state_code: '08' }, sort_order: 2 },
        { code: 'Gujarat', label: 'Gujarat (24)', meta: { state_code: '24' }, sort_order: 3 },
        { code: 'Delhi', label: 'Delhi (07)', meta: { state_code: '07' }, sort_order: 4 },
        { code: 'Karnataka', label: 'Karnataka (29)', meta: { state_code: '29' }, sort_order: 5 },
        { code: 'Tamil Nadu', label: 'Tamil Nadu (33)', meta: { state_code: '33' }, sort_order: 6 },
        { code: 'Telangana', label: 'Telangana (36)', meta: { state_code: '36' }, sort_order: 7 },
        { code: 'Madhya Pradesh', label: 'Madhya Pradesh (23)', meta: { state_code: '23' }, sort_order: 8 },
        { code: 'Uttar Pradesh', label: 'Uttar Pradesh (09)', meta: { state_code: '09' }, sort_order: 9 },
        { code: 'West Bengal', label: 'West Bengal (19)', meta: { state_code: '19' }, sort_order: 10 },
        { code: 'Haryana', label: 'Haryana (06)', meta: { state_code: '06' }, sort_order: 11 },
        { code: 'Punjab', label: 'Punjab (03)', meta: { state_code: '03' }, sort_order: 12 },
        { code: 'Kerala', label: 'Kerala (32)', meta: { state_code: '32' }, sort_order: 13 },
        { code: 'Other / Export', label: 'Other Territory / Export (96)', meta: { state_code: '96' }, sort_order: 14 },
      ],
    },
    {
      key: 'price_type',
      label: 'Commercial Price Types',
      description: 'Default pricing tiers assigned to Client & Vendor accounts',
      defaults: [
        { code: 'RETAIL', label: 'Retail Rate', sort_order: 1 },
        { code: 'WHOLESALE', label: 'Wholesale Rate', sort_order: 2 },
        { code: 'EXPORT', label: 'Export Rate', sort_order: 3 },
        { code: 'JOB_WORK', label: 'Karigar / Job-Work Rate', sort_order: 4 },
        { code: 'NET_PRICE', label: 'Net / Cost Price', sort_order: 5 },
        { code: 'TAG_PRICE', label: 'Tag Price', sort_order: 6 },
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
  Outsource: 'outsource',
  Vendor: 'vendor',
  'Admin Panel': 'admin',
};

export const MODULE_PERMISSIONS_REGISTRY = [
  {
    key: 'inventory',
    label: 'Shop & Inventory',
    specialFlags: [
      {
        key: 'npd_view_raw_costing',
        label: 'Can View & Edit Design Master Raw Costing / Margin Controls',
        description:
          'When OFF (default), raw costing and margin controls inside Design Master -> Pipeline are hidden across UI and APIs unless explicitly enabled for this account.',
        defaultValue: false,
      },
    ],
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
      { key: 'VAULT_TRANSFERS', label: 'Location Transfers' },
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
      { key: 'floor', label: 'Jewellery Production' },
      { key: 'handshake', label: 'Handshake & WIP' },
      { key: 'location_ledger', label: 'Location Ledger' },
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
      { key: 'biometric', label: 'Biometric' },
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
    specialFlags: [
      {
        key: 'edit_account_code',
        label: 'Can Edit Auto-Generated Account Code',
        description:
          'When OFF (default), staff see auto-generated Account Codes as read-only; turn ON to allow manual code edits in Account Master.',
        defaultValue: false,
      },
    ],
    tabs: [
      { key: 'dashboard', label: 'Dashboard' },
      { key: 'users', label: 'Users & Roles' },
      { key: 'permissions', label: 'Granular Permissions' },
      { key: 'masters', label: 'Masters Registry' },
      { key: 'accounts', label: 'Account Master' },
      { key: 'data-migration', label: 'Data Import & Export' },
      { key: 'npd_approval_matrix', label: 'NPD Approval Matrix' },
      { key: 'modules', label: 'Module Visibility' },
    ],
  },
  {
    key: 'outsource',
    label: 'Outsource',
    tabs: [
      { key: 'create_job', label: 'Create Outsource Job' },
      { key: 'jobs', label: 'Jobs List / Tracker' },
      { key: 'partners', label: 'Partner Directory' },
    ],
  },
  {
    key: 'vendor',
    label: 'Vendor',
    tabs: [
      { key: 'post_requirement', label: 'Post Requirement' },
      { key: 'requirements', label: 'Requirements List' },
      { key: 'vendors', label: 'Vendor Directory' },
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
  next[moduleKey] = {
    flags: { ...(curMod.flags || {}) },
    tabs: nextTabs,
    ...(curMod.masters ? { masters: curMod.masters } : {}),
    ...(curMod.prints ? { prints: { ...curMod.prints } } : {}),
  };
  return next;
};

export const setModuleFullAccess = (matrix, moduleKey) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {} };
  const nextTabs = {};
  const nextPrints = { ...(curMod.prints || {}) };
  for (const t of mod.tabs) {
    nextTabs[t.key] = fullTabFlags();
    nextPrints[t.key] = true;
  }
  next[moduleKey] = {
    flags: { ...(curMod.flags || {}) },
    tabs: nextTabs,
    ...(curMod.masters ? { masters: curMod.masters } : {}),
    prints: nextPrints,
  };
  return next;
};

export const clearModuleAccess = (matrix, moduleKey) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || {};
  const nextFlags = {};
  (mod.specialFlags || []).forEach((f) => {
    nextFlags[f.key] = false;
  });
  const nextTabs = {};
  const nextPrints = {};
  for (const t of mod.tabs) {
    nextTabs[t.key] = emptyTabFlags();
    nextPrints[t.key] = false;
  }
  next[moduleKey] = {
    flags: nextFlags,
    tabs: nextTabs,
    ...(curMod?.masters ? { masters: curMod.masters } : {}),
    prints: nextPrints,
  };
  return next;
};

export const applyTabFlagWithCoupling = (matrix, moduleKey, tabKey, action, value) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {} };
  const curTab = { ...emptyTabFlags(), ...(curMod.tabs?.[tabKey] || {}) };
  const nextPrints = curMod.prints ? { ...curMod.prints } : undefined;

  let updatedTab;
  if (action === 'read' && !value) {
    updatedTab = { read: false, create: false, update: false, delete: false };
    if (nextPrints) nextPrints[tabKey] = false;
  } else if (action !== 'read' && value) {
    updatedTab = { ...curTab, [action]: true, read: true };
  } else {
    updatedTab = { ...curTab, [action]: Boolean(value) };
  }

  next[moduleKey] = {
    flags: { ...(curMod.flags || {}) },
    tabs: { ...(curMod.tabs || {}), [tabKey]: updatedTab },
    masters: { ...(curMod.masters || {}) },
    ...(nextPrints ? { prints: nextPrints } : {}),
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
  matrix.hr.tabs.biometric = { read: hrView, create: hrManage, update: hrManage, delete: hrManage };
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
      if (!srcTab) {
        if (
          mod.key === 'production' &&
          (t.key === 'handshake' || t.key === 'location_ledger') &&
          srcMod.tabs?.floor
        ) {
          base[mod.key].tabs[t.key] = {
            read: Boolean(srcMod.tabs.floor.read),
            create: Boolean(srcMod.tabs.floor.create),
            update: Boolean(srcMod.tabs.floor.update),
            delete: Boolean(srcMod.tabs.floor.delete),
          };
        }
        if (
          mod.key === 'production' &&
          t.key === 'npd' &&
          srcMod.tabs &&
          Object.values(srcMod.tabs).some((entry) => entry && entry.read)
        ) {
          base[mod.key].tabs[t.key] = { read: true, create: false, update: false, delete: false };
        }
        if (mod.key === 'hr' && t.key === 'biometric' && srcMod.tabs?.attendance?.read) {
          base[mod.key].tabs[t.key] = {
            read: Boolean(srcMod.tabs.attendance.read),
            create: Boolean(srcMod.tabs.attendance.update),
            update: Boolean(srcMod.tabs.attendance.update),
            delete: Boolean(srcMod.tabs.attendance.update),
          };
        }
        continue;
      }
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

    if (srcMod.prints && typeof srcMod.prints === 'object') {
      const nextPrints = {};
      for (const t of mod.tabs) {
        const tabRead = Boolean(base[mod.key].tabs[t.key]?.read);
        nextPrints[t.key] = tabRead && Boolean(srcMod.prints[t.key]);
      }
      base[mod.key].prints = nextPrints;
    }
  }

  // Normalize orthogonal sections (_reports, _vouchers, _departments, _security) when present
  if (rawMatrix._reports && typeof rawMatrix._reports === 'object') {
    base._reports = {};
    for (const rpt of REPORT_PERMISSIONS_REGISTRY) {
      const src = rawMatrix._reports[rpt.key];
      if (!src) continue;
      const read = Boolean(src.read || src.print || src.export);
      base._reports[rpt.key] = {
        read,
        print: read && Boolean(src.print),
        export: read && Boolean(src.export),
      };
    }
  }

  if (rawMatrix._vouchers && typeof rawMatrix._vouchers === 'object') {
    base._vouchers = {};
    for (const v of VOUCHER_PERMISSIONS_REGISTRY) {
      const src = rawMatrix._vouchers[v.key];
      if (!src) continue;
      const read = Boolean(src.read || src.create || src.update || src.delete || src.print || src.approve);
      base._vouchers[v.key] = {
        read,
        create: read && Boolean(src.create),
        update: read && Boolean(src.update),
        delete: read && Boolean(src.delete),
        print: read && Boolean(src.print),
        approve: read && Boolean(src.approve),
      };
    }
  }

  if (rawMatrix._departments && typeof rawMatrix._departments === 'object') {
    base._departments = {};
    for (const [deptKey, src] of Object.entries(rawMatrix._departments)) {
      if (!src || typeof src !== 'object') continue;
      const read = Boolean(src.read || src.create || src.update || src.approve);
      base._departments[deptKey] = {
        read,
        create: read && Boolean(src.create),
        update: read && Boolean(src.update),
        approve: read && Boolean(src.approve),
      };
    }
  }

  if (rawMatrix._security && typeof rawMatrix._security === 'object') {
    const s = rawMatrix._security;
    base._security = {
      user_group: String(s.user_group || '').trim(),
      department: String(s.department || '').trim(),
      assigned_locations: Array.isArray(s.assigned_locations)
        ? s.assigned_locations.map((x) => String(x || '').toUpperCase().trim()).filter(Boolean)
        : [],
      allow_edit_days:
        s.allow_edit_days === null || s.allow_edit_days === '' || s.allow_edit_days === undefined
          ? null
          : Math.max(0, Number(s.allow_edit_days)),
      allow_data_export: s.allow_data_export !== undefined ? Boolean(s.allow_data_export) : true,
      allow_data_import: Boolean(s.allow_data_import),
      hide_costing: Boolean(s.hide_costing),
      hide_valuation: Boolean(s.hide_valuation),
    };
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

  const tabEntry =
    matrix?.[moduleKey]?.tabs?.[tabKey] ??
    (moduleKey === 'production' && (tabKey === 'handshake' || tabKey === 'location_ledger')
      ? matrix?.production?.tabs?.floor
      : null);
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

// ────────────────────────────────────────────────────────────────────────────
// User Master Granular Sub-Permissions: Reports, Vouchers, Departments, Print,
// Quick User Group Presets & Operational Security Policies
// ────────────────────────────────────────────────────────────────────────────

export const REPORT_PERMISSIONS_REGISTRY = [
  { key: 'inventory_stock_report', label: 'Inventory Valuation & Stock Summary', moduleKey: 'inventory' },
  { key: 'sales_register', label: 'Sales Register & Tax Invoices', moduleKey: 'inventory' },
  { key: 'purchase_register', label: 'Purchase & Vendor Bills Register', moduleKey: 'inventory' },
  { key: 'stock_audit_report', label: 'Stock Audit & Variance Report', moduleKey: 'inventory' },
  { key: 'stone_register_report', label: 'Job Card / NPD Stone Register', moduleKey: 'inventory' },
  { key: 'metal_register_report', label: 'Job Card Metal & Component Register', moduleKey: 'inventory' },
  { key: 'tools_register_report', label: 'Department Tools Custody Register', moduleKey: 'inventory' },
  { key: 'production_register_report', label: 'Production Job Status & Process Register', moduleKey: 'production' },
  { key: 'costing_register_report', label: 'Ready Jewellery Costing & Loss Report', moduleKey: 'production' },
  { key: 'gst_hsn_report', label: 'GST & HSN Summary Schedule', moduleKey: 'accounting' },
  { key: 'party_ledger_report', label: 'Accounting Party Ledger & Balances', moduleKey: 'accounting' },
  { key: 'payroll_muster_report', label: 'HR Attendance Muster & Statutory Payroll', moduleKey: 'hr' },
  { key: 'approval_memo_report', label: 'Outward & Inward Approval Memo Register', moduleKey: 'inventory' },
];

export const VOUCHER_PERMISSIONS_REGISTRY = [
  { key: 'SALE_INVOICE', label: 'Sales Invoice / Retail Bill', moduleKey: 'inventory' },
  { key: 'PURCHASE_BILL', label: 'Purchase Bill / Vendor Inward', moduleKey: 'inventory' },
  { key: 'CREDIT_DEBIT_NOTE', label: 'Credit & Debit Notes', moduleKey: 'accounting' },
  { key: 'OLD_GOLD_VOUCHER', label: 'Old Gold Exchange Voucher', moduleKey: 'inventory' },
  { key: 'DELIVERY_CHALLAN', label: 'Delivery Challan & E-Way', moduleKey: 'accounting' },
  { key: 'PAYMENT_VOUCHER', label: 'Payment Receipt / Supplier Payout / Opening', moduleKey: 'accounting' },
  { key: 'EXPENSE_PAYROLL_VOUCHER', label: 'Operational Expense & Payroll Voucher', moduleKey: 'accounting' },
  { key: 'APPROVAL_MEMO_OUT', label: 'Outward Client Approval Memo', moduleKey: 'inventory' },
  { key: 'APPROVAL_MEMO_IN', label: 'Inward Vendor Approval Memo', moduleKey: 'inventory' },
  { key: 'STOCK_AUDIT_SESSION', label: 'Stock Audit Session', moduleKey: 'inventory' },
  { key: 'VAULT_TRANSFER', label: 'Location Stock Transfer Voucher', moduleKey: 'inventory' },
  { key: 'PRODUCTION_ORDER', label: 'Jewellery Sales / Production Order', moduleKey: 'production' },
  { key: 'JOB_CARD_ISSUE', label: 'Job Card / NPD Stone & Metal Issue/Return', moduleKey: 'production' },
  { key: 'READY_JEWELLERY_COSTING', label: 'Ready Jewellery Costing Voucher', moduleKey: 'production' },
  { key: 'ACCOUNT_MASTER', label: 'Account Master Opening Ledger', moduleKey: 'admin' },
];

export const DEPARTMENT_PERMISSIONS_REGISTRY = [
  { key: 'Designing', label: 'Designing / Sketching' },
  { key: 'Merchandising', label: 'Merchandising' },
  { key: 'Stone Dept', label: 'Stone Sorting & Issue' },
  { key: 'CAD Dept', label: 'CAD / 3D Modelling' },
  { key: 'Production Manager', label: 'Production Manager' },
  { key: 'CAM / Wax', label: 'CAM / Wax Printing' },
  { key: 'Casting', label: 'Gold / Platinum Casting' },
  { key: 'Filing & Ghat', label: 'Filing & Assembly (Ghat)' },
  { key: 'Setting', label: 'Diamond & Gemstone Setting' },
  { key: 'Polishing', label: 'Pre-Polish & Final Polish' },
  { key: 'Quality Control', label: 'Quality Control (QC)' },
  { key: 'Hallmarking', label: 'BIS HUID / Hallmarking' },
  { key: 'Showroom Sales', label: 'Showroom & Client Advisory' },
  { key: 'Accounts', label: 'Accounts, GST & Billing' },
  { key: 'HR & Admin', label: 'HR, Payroll & Admin' },
];

export const USER_MASTER_MODULE_TREE = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    tabs: [
      { moduleKey: 'inventory', tabKey: 'DASHBOARD', label: 'Inventory Dashboard' },
      { moduleKey: 'production', tabKey: 'dashboard', label: 'Production Dashboard' },
      { moduleKey: 'accounting', tabKey: 'dashboard', label: 'Accounting Dashboard' },
      { moduleKey: 'clients', tabKey: 'dashboard', label: 'Clients Dashboard' },
      { moduleKey: 'hr', tabKey: 'dashboard', label: 'HR Dashboard' },
      { moduleKey: 'fms', tabKey: 'dashboard', label: 'FMS Dashboard' },
      { moduleKey: 'files', tabKey: 'dashboard', label: 'Files Dashboard' },
      { moduleKey: 'ecommerce', tabKey: 'dashboard', label: 'Storefront Dashboard' },
      { moduleKey: 'chats', tabKey: 'dashboard', label: 'Chats Dashboard' },
      { moduleKey: 'admin', tabKey: 'dashboard', label: 'Admin Dashboard' },
    ],
  },
  {
    key: 'inventory',
    label: 'Inventory',
    moduleKey: 'inventory',
    tabs: [
      { moduleKey: 'inventory', tabKey: 'Jewellery', label: 'Jewellery Vault' },
      { moduleKey: 'inventory', tabKey: 'Stones', label: 'Stones & Parcels' },
      { moduleKey: 'inventory', tabKey: 'Tools & Equipment', label: 'Tools & Equipment' },
      { moduleKey: 'inventory', tabKey: 'Metals & Components', label: 'Metals & Components' },
      { moduleKey: 'inventory', tabKey: 'STOCK_AUDIT', label: 'Stock Audit' },
      { moduleKey: 'inventory', tabKey: 'VAULT_TRANSFERS', label: 'Location Transfers' },
      { moduleKey: 'inventory', tabKey: 'OLD_GOLD', label: 'Old Gold Bucket' },
      { moduleKey: 'inventory', tabKey: 'TOOLS_REG', label: 'Tools Register' },
      { moduleKey: 'inventory', tabKey: 'STONE_REG', label: 'Stone Register' },
      { moduleKey: 'inventory', tabKey: 'METAL_REG', label: 'Metal & Comp Register' },
    ],
  },
  {
    key: 'design_master',
    label: 'Design Master',
    moduleKey: 'inventory',
    tabs: [{ moduleKey: 'inventory', tabKey: 'DESIGN_MASTER', label: 'Design Master & Pipeline' }],
  },
  {
    key: 'production',
    label: 'Production',
    moduleKey: 'production',
    tabs: [
      { moduleKey: 'production', tabKey: 'floor', label: 'Jewellery Production' },
      { moduleKey: 'production', tabKey: 'job_status', label: 'Job Status Matrix' },
      { moduleKey: 'production', tabKey: 'registers', label: 'Production Registers' },
      { moduleKey: 'production', tabKey: 'jobs', label: 'Job Definition' },
      { moduleKey: 'production', tabKey: 'bom', label: 'SKU BOM' },
      { moduleKey: 'production', tabKey: 'processes', label: 'Process Master' },
    ],
  },
  {
    key: 'costing',
    label: 'Costing',
    moduleKey: 'production',
    tabs: [{ moduleKey: 'production', tabKey: 'costing', label: 'Ready Jewellery Costing' }],
  },
  {
    key: 'orders',
    label: 'Orders',
    tabs: [
      { moduleKey: 'production', tabKey: 'orders', label: 'Manufacturing Orders' },
      { moduleKey: 'clients', tabKey: 'orders', label: 'Client Orders' },
      { moduleKey: 'ecommerce', tabKey: 'orders', label: 'Online Store Orders' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    moduleKey: 'inventory',
    tabs: [{ moduleKey: 'inventory', tabKey: 'SALES', label: 'Sales & Billing Invoices' }],
  },
  {
    key: 'purchase',
    label: 'Purchase',
    moduleKey: 'inventory',
    tabs: [{ moduleKey: 'inventory', tabKey: 'PURCHASES', label: 'Purchases & Vendor Bills' }],
  },
  {
    key: 'approvals',
    label: 'Approvals',
    moduleKey: 'fms',
    tabs: [{ moduleKey: 'fms', tabKey: 'approvals', label: 'Approval Gates & Confirmations' }],
  },
  {
    key: 'accounting',
    label: 'Accounting',
    moduleKey: 'accounting',
    tabs: [
      { moduleKey: 'accounting', tabKey: 'vouchers', label: 'Invoices & Bills' },
      { moduleKey: 'accounting', tabKey: 'expenses', label: 'Expenses / Payroll' },
      { moduleKey: 'accounting', tabKey: 'challans', label: 'Delivery Challans & E-Way' },
      { moduleKey: 'accounting', tabKey: 'ledgers', label: 'Party Ledgers' },
      { moduleKey: 'accounting', tabKey: 'hsn', label: 'GST / HSN Schedule' },
    ],
  },
  {
    key: 'hr',
    label: 'HR & Payroll',
    moduleKey: 'hr',
    tabs: [
      { moduleKey: 'hr', tabKey: 'attendance', label: 'Daily Attendance & Muster' },
      { moduleKey: 'hr', tabKey: 'biometric', label: 'Biometric Devices & Sync' },
      { moduleKey: 'hr', tabKey: 'leave', label: 'Leave Requests' },
      { moduleKey: 'hr', tabKey: 'gatepass', label: 'Gate Passes' },
      { moduleKey: 'hr', tabKey: 'salary', label: 'Salary & Statutory Payroll' },
      { moduleKey: 'hr', tabKey: 'directory', label: 'Staff Directory' },
      { moduleKey: 'family', tabKey: 'attendance', label: 'Family Self-Service Portal' },
    ],
  },
  {
    key: 'fms',
    label: 'FMS',
    moduleKey: 'fms',
    tabs: [
      { moduleKey: 'fms', tabKey: 'runs', label: 'Flow Runs & Job Cards' },
      { moduleKey: 'fms', tabKey: 'builder', label: 'Flow Builder' },
      { moduleKey: 'fms', tabKey: 'triggers', label: 'Triggers & Automation Rules' },
    ],
  },
  {
    key: 'clients',
    label: 'Clients & Storefront',
    moduleKey: 'clients',
    tabs: [
      { moduleKey: 'clients', tabKey: 'clients', label: 'Unified Client Directory' },
      { moduleKey: 'clients', tabKey: 'passport', label: 'Client Passport' },
      { moduleKey: 'clients', tabKey: 'catalogues', label: 'Private Catalogues' },
      { moduleKey: 'clients', tabKey: 'messages', label: 'Client Inquiries' },
      { moduleKey: 'ecommerce', tabKey: 'catalog', label: 'Online Storefront Catalog' },
    ],
  },
  {
    key: 'chats',
    label: 'Chats',
    moduleKey: 'chats',
    tabs: [
      { moduleKey: 'chats', tabKey: 'threads', label: 'Staff Threads' },
      { moduleKey: 'chats', tabKey: 'channels', label: 'Staff-Client Channels' },
    ],
  },
  {
    key: 'files',
    label: 'Files & Media',
    moduleKey: 'files',
    tabs: [
      { moduleKey: 'files', tabKey: 'all', label: 'All Files' },
      { moduleKey: 'files', tabKey: 'branding', label: 'Branding & Banners' },
      { moduleKey: 'files', tabKey: 'skus_inventory', label: 'SKU & Inventory Media' },
      { moduleKey: 'files', tabKey: 'production', label: 'QC & Production Media' },
      { moduleKey: 'files', tabKey: 'settings', label: 'Folder & Storage Settings' },
    ],
  },
  {
    key: 'admin',
    label: 'Admin & Masters',
    moduleKey: 'admin',
    tabs: [
      { moduleKey: 'admin', tabKey: 'users', label: 'User Master' },
      { moduleKey: 'admin', tabKey: 'permissions', label: 'Granular Permissions' },
      { moduleKey: 'admin', tabKey: 'masters', label: 'Masters Registry' },
      { moduleKey: 'admin', tabKey: 'accounts', label: 'Account Master' },
      { moduleKey: 'admin', tabKey: 'data-migration', label: 'Data Import & Export' },
      { moduleKey: 'admin', tabKey: 'npd_approval_matrix', label: 'NPD Approval Matrix' },
      { moduleKey: 'admin', tabKey: 'modules', label: 'Module Visibility & Billing' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    isReportsNode: true,
    tabs: [],
  },
];

export const USER_GROUP_PRESETS = [
  { key: 'ADMIN', label: 'Admin', baseRole: 'ADMIN', badgeCls: 'bg-neutral-900 text-white' },
  { key: 'MANAGER', label: 'Manager', baseRole: 'SENIOR_HR', badgeCls: 'bg-amber-100 text-amber-900' },
  { key: 'DESIGNER', label: 'Designer', baseRole: 'STAFF', badgeCls: 'bg-pink-100 text-pink-900' },
  { key: 'MERCHANDISING', label: 'Merchandising', baseRole: 'STAFF', badgeCls: 'bg-violet-100 text-violet-900' },
  { key: 'PROD_MANAGER', label: 'Production Manager', baseRole: 'SENIOR_HR', badgeCls: 'bg-teal-100 text-teal-900' },
  { key: 'ACCOUNTANT', label: 'Accountant', baseRole: 'STAFF', badgeCls: 'bg-emerald-100 text-emerald-900' },
  { key: 'CAD_QC', label: 'CAD/QC', baseRole: 'STAFF', badgeCls: 'bg-sky-100 text-sky-900' },
  { key: 'STORE_STAFF', label: 'Store Staff', baseRole: 'STAFF', badgeCls: 'bg-purple-100 text-purple-900' },
  { key: 'READ_ONLY', label: 'Read-Only', baseRole: 'STAFF', badgeCls: 'bg-neutral-100 text-neutral-700' },
];

export const applyTabPrintFlagWithCoupling = (matrix, moduleKey, tabKey, value) => {
  const mod = getModuleRegistryEntry(moduleKey);
  if (!mod) return matrix;
  const next = { ...matrix };
  const curMod = next[moduleKey] || { flags: {}, tabs: {} };
  const curTab = { ...emptyTabFlags(), ...(curMod.tabs?.[tabKey] || {}) };
  const curPrints = { ...(curMod.prints || {}) };

  const enable = Boolean(value);
  curPrints[tabKey] = enable;
  next[moduleKey] = {
    ...curMod,
    tabs: {
      ...(curMod.tabs || {}),
      [tabKey]: enable ? { ...curTab, read: true } : curTab,
    },
    prints: curPrints,
  };
  return next;
};

export const applyReportFlagWithCoupling = (matrix, reportKey, action, value) => {
  const next = { ...matrix };
  const curReports = { ...(next._reports || {}) };
  const cur = { read: false, print: false, export: false, ...(curReports[reportKey] || {}) };
  let updated;
  if (action === 'read' && !value) {
    updated = { read: false, print: false, export: false };
  } else if (action !== 'read' && value) {
    updated = { ...cur, [action]: true, read: true };
  } else {
    updated = { ...cur, [action]: Boolean(value) };
  }
  curReports[reportKey] = updated;
  next._reports = curReports;
  return next;
};

export const applyVoucherFlagWithCoupling = (matrix, voucherKey, action, value) => {
  const next = { ...matrix };
  const curVouchers = { ...(next._vouchers || {}) };
  const cur = {
    read: false,
    create: false,
    update: false,
    delete: false,
    print: false,
    approve: false,
    ...(curVouchers[voucherKey] || {}),
  };
  let updated;
  if (action === 'read' && !value) {
    updated = { read: false, create: false, update: false, delete: false, print: false, approve: false };
  } else if (action !== 'read' && value) {
    updated = { ...cur, [action]: true, read: true };
  } else {
    updated = { ...cur, [action]: Boolean(value) };
  }
  curVouchers[voucherKey] = updated;
  next._vouchers = curVouchers;
  return next;
};

export const applyDepartmentFlagWithCoupling = (matrix, deptKey, action, value) => {
  const next = { ...matrix };
  const curDepts = { ...(next._departments || {}) };
  const cur = { read: false, create: false, update: false, approve: false, ...(curDepts[deptKey] || {}) };
  let updated;
  if (action === 'read' && !value) {
    updated = { read: false, create: false, update: false, approve: false };
  } else if (action !== 'read' && value) {
    updated = { ...cur, [action]: true, read: true };
  } else {
    updated = { ...cur, [action]: Boolean(value) };
  }
  curDepts[deptKey] = updated;
  next._departments = curDepts;
  return next;
};

export const buildNamedPresetMatrix = (presetKey = 'STORE_STAFF') => {
  const key = String(presetKey || 'STORE_STAFF').toUpperCase();
  if (key === 'ADMIN') {
    const full = buildFullAccessMatrix({ revealClientNames: true });
    for (const mod of MODULE_PERMISSIONS_REGISTRY) {
      full[mod.key].prints = Object.fromEntries(mod.tabs.map((t) => [t.key, true]));
    }
    full._reports = Object.fromEntries(
      REPORT_PERMISSIONS_REGISTRY.map((r) => [r.key, { read: true, print: true, export: true }])
    );
    full._vouchers = Object.fromEntries(
      VOUCHER_PERMISSIONS_REGISTRY.map((v) => [
        v.key,
        { read: true, create: true, update: true, delete: true, print: true, approve: true },
      ])
    );
    full._departments = Object.fromEntries(
      DEPARTMENT_PERMISSIONS_REGISTRY.map((d) => [d.key, { read: true, create: true, update: true, approve: true }])
    );
    full._security = {
      user_group: 'Admin',
      department: 'HR & Admin',
      assigned_locations: [],
      allow_edit_days: null,
      allow_data_export: true,
      allow_data_import: true,
      hide_costing: false,
      hide_valuation: false,
    };
    return full;
  }

  let m = buildEmptyMatrix();
  Object.keys(MASTER_TYPES_REGISTRY).forEach((mk) => {
    m[mk].masters = buildModuleMastersMap(mk, readOnlyMasterFlags);
  });
  m._reports = {};
  m._vouchers = {};
  m._departments = {};

  const grantTab = (modKey, tabKey, opts = {}) => {
    const read = opts.read !== false;
    m[modKey].tabs[tabKey] = {
      read,
      create: read && Boolean(opts.create),
      update: read && Boolean(opts.update),
      delete: read && Boolean(opts.delete),
    };
    m[modKey].prints = m[modKey].prints || {};
    m[modKey].prints[tabKey] = read && Boolean(opts.print);
  };

  if (key === 'MANAGER') {
    for (const mod of MODULE_PERMISSIONS_REGISTRY) {
      if (mod.key === 'admin') {
        grantTab('admin', 'dashboard', { read: true });
        grantTab('admin', 'masters', { read: true, create: true, update: true });
        grantTab('admin', 'accounts', { read: true, create: true, update: true, print: true });
        continue;
      }
      for (const t of mod.tabs) {
        grantTab(mod.key, t.key, { read: true, create: true, update: true, delete: false, print: true });
      }
    }
    REPORT_PERMISSIONS_REGISTRY.forEach((r) => {
      m._reports[r.key] = { read: true, print: true, export: true };
    });
    VOUCHER_PERMISSIONS_REGISTRY.forEach((v) => {
      m._vouchers[v.key] = {
        read: true,
        create: true,
        update: true,
        delete: false,
        print: true,
        approve: true,
      };
    });
    DEPARTMENT_PERMISSIONS_REGISTRY.forEach((d) => {
      m._departments[d.key] = { read: true, create: true, update: true, approve: true };
    });
    m._security = {
      user_group: 'Manager',
      department: 'Showroom Sales',
      assigned_locations: [],
      allow_edit_days: 30,
      allow_data_export: true,
      allow_data_import: false,
      hide_costing: false,
      hide_valuation: false,
    };
    return m;
  }

  if (key === 'ACCOUNTANT') {
    ['dashboard', 'vouchers', 'expenses', 'challans', 'ledgers', 'hsn'].forEach((tk) => {
      grantTab('accounting', tk, { read: true, create: true, update: true, delete: false, print: true });
    });
    ['DASHBOARD', 'SALES', 'PURCHASES', 'OLD_GOLD'].forEach((tk) => {
      grantTab('inventory', tk, { read: true, create: tk !== 'DASHBOARD', update: tk !== 'DASHBOARD', print: true });
    });
    grantTab('clients', 'clients', { read: true, print: true });
    grantTab('clients', 'passport', { read: true, print: true });
    grantTab('production', 'costing', { read: true, print: true });
    grantTab('hr', 'salary', { read: true, create: true, update: true, print: true });
    grantTab('admin', 'accounts', { read: true, create: true, update: true, print: true });
    grantTab('files', 'all', { read: true });
    REPORT_PERMISSIONS_REGISTRY.forEach((r) => {
      const acc = ['accounting', 'inventory'].includes(r.moduleKey) || r.key === 'payroll_muster_report' || r.key === 'costing_register_report';
      m._reports[r.key] = { read: acc, print: acc, export: acc };
    });
    ['SALE_INVOICE', 'PURCHASE_BILL', 'CREDIT_DEBIT_NOTE', 'OLD_GOLD_VOUCHER', 'DELIVERY_CHALLAN', 'PAYMENT_VOUCHER', 'EXPENSE_PAYROLL_VOUCHER', 'ACCOUNT_MASTER'].forEach((vk) => {
      m._vouchers[vk] = { read: true, create: true, update: true, delete: false, print: true, approve: vk !== 'ACCOUNT_MASTER' };
    });
    m._departments.Accounts = { read: true, create: true, update: true, approve: true };
    m._security = {
      user_group: 'Accountant',
      department: 'Accounts',
      assigned_locations: [],
      allow_edit_days: 15,
      allow_data_export: true,
      allow_data_import: false,
      hide_costing: false,
      hide_valuation: false,
    };
    return m;
  }

  if (key === 'DESIGNER' || key === 'MERCHANDISING') {
    const isDesigner = key === 'DESIGNER';
    grantTab('production', 'dashboard', { read: true });
    grantTab('production', 'npd', { read: true, create: true, update: true, delete: false, print: true });
    grantTab('inventory', 'DESIGN_MASTER', { read: true, create: isDesigner, update: isDesigner, print: true });
    grantTab('inventory', 'Jewellery', { read: true });
    grantTab('files', 'all', { read: true, create: true });
    grantTab('files', 'skus_inventory', { read: true, create: true, update: true });
    grantTab('chats', 'threads', { read: true, create: true, update: true });
    m._departments[isDesigner ? 'Designing' : 'Merchandising'] = {
      read: true,
      create: true,
      update: true,
      approve: false,
    };
    m._security = {
      user_group: isDesigner ? 'Designer' : 'Merchandising',
      department: isDesigner ? 'Designing' : 'Merchandising',
      assigned_locations: [],
      allow_edit_days: 7,
      allow_data_export: false,
      allow_data_import: false,
      hide_costing: true,
      hide_valuation: true,
    };
    return m;
  }

  if (key === 'PROD_MANAGER') {
    ['dashboard', 'npd', 'floor', 'job_status', 'registers', 'jobs', 'orders', 'bom', 'processes'].forEach((tk) => {
      grantTab('production', tk, { read: true, create: tk !== 'npd', update: true, print: true });
    });
    grantTab('fms', 'approvals', { read: true, update: true });
    grantTab('files', 'production', { read: true });
    grantTab('chats', 'threads', { read: true, create: true, update: true });
    m._departments['Production Manager'] = { read: true, create: true, update: true, approve: true };
    m._security = {
      user_group: 'Production Manager',
      department: 'Production Manager',
      assigned_locations: [],
      allow_edit_days: 7,
      allow_data_export: false,
      allow_data_import: false,
      hide_costing: true,
      hide_valuation: true,
    };
    return m;
  }

  if (key === 'CAD_QC') {
    ['DASHBOARD', 'Stones', 'Metals & Components', 'DESIGN_MASTER', 'STONE_REG', 'METAL_REG'].forEach((tk) => {
      grantTab('inventory', tk, { read: true, create: tk === 'DESIGN_MASTER', update: tk === 'DESIGN_MASTER', print: true });
    });
    ['dashboard', 'npd', 'floor', 'job_status', 'registers', 'jobs', 'bom', 'processes'].forEach((tk) => {
      grantTab('production', tk, { read: true, create: ['floor', 'bom'].includes(tk), update: ['npd', 'floor', 'job_status', 'bom'].includes(tk), print: true });
    });
    ['dashboard', 'runs', 'approvals'].forEach((tk) => {
      grantTab('fms', tk, { read: true, create: tk === 'runs', update: true });
    });
    ['dashboard', 'skus_inventory', 'production'].forEach((tk) => {
      grantTab('files', tk, { read: true, create: tk !== 'dashboard', update: tk !== 'dashboard' });
    });
    ['threads'].forEach((tk) => grantTab('chats', tk, { read: true, create: true, update: true }));
    ['stone_register_report', 'metal_register_report', 'production_register_report'].forEach((rk) => {
      m._reports[rk] = { read: true, print: true, export: false };
    });
    ['JOB_CARD_ISSUE', 'PRODUCTION_ORDER'].forEach((vk) => {
      m._vouchers[vk] = { read: true, create: true, update: true, delete: false, print: true, approve: vk === 'JOB_CARD_ISSUE' };
    });
    ['Designing', 'Stone Dept', 'CAD Dept', 'CAM / Wax', 'Quality Control', 'Hallmarking'].forEach((dk) => {
      m._departments[dk] = { read: true, create: true, update: true, approve: dk === 'Quality Control' };
    });
    m._security = {
      user_group: 'CAD/QC',
      department: 'CAD Dept',
      assigned_locations: [],
      allow_edit_days: 3,
      allow_data_export: false,
      allow_data_import: false,
      hide_costing: true,
      hide_valuation: true,
    };
    return m;
  }

  if (key === 'READ_ONLY') {
    for (const mod of MODULE_PERMISSIONS_REGISTRY) {
      if (mod.key === 'admin') continue;
      for (const t of mod.tabs) {
        if (t.key === 'costing' || t.key === 'salary' || t.key === 'settings') continue;
        grantTab(mod.key, t.key, { read: true, print: false });
      }
    }
    REPORT_PERMISSIONS_REGISTRY.forEach((r) => {
      if (r.key === 'costing_register_report') return;
      m._reports[r.key] = { read: true, print: false, export: false };
    });
    VOUCHER_PERMISSIONS_REGISTRY.forEach((v) => {
      if (v.key === 'READY_JEWELLERY_COSTING' || v.key === 'ACCOUNT_MASTER') return;
      m._vouchers[v.key] = { read: true, create: false, update: false, delete: false, print: false, approve: false };
    });
    m._security = {
      user_group: 'Read-Only',
      department: '',
      assigned_locations: [],
      allow_edit_days: 0,
      allow_data_export: false,
      allow_data_import: false,
      hide_costing: true,
      hide_valuation: true,
    };
    return m;
  }

  // Default: STORE_STAFF
  ['DASHBOARD', 'Jewellery', 'Stones', 'Tools & Equipment', 'SALES', 'STOCK_AUDIT', 'VAULT_TRANSFERS', 'OLD_GOLD', 'TOOLS_REG'].forEach((tk) => {
    grantTab('inventory', tk, {
      read: true,
      create: ['SALES', 'VAULT_TRANSFERS', 'STOCK_AUDIT', 'TOOLS_REG'].includes(tk),
      update: ['SALES', 'TOOLS_REG'].includes(tk),
      print: ['SALES', 'Jewellery', 'Stones'].includes(tk),
    });
  });
  ['dashboard', 'clients', 'passport', 'orders', 'catalogues', 'messages'].forEach((tk) => {
    grantTab('clients', tk, { read: true, create: ['clients', 'orders'].includes(tk), update: tk === 'messages', print: tk === 'orders' });
  });
  ['dashboard', 'runs'].forEach((tk) => grantTab('fms', tk, { read: true, create: true, update: true }));
  ['dashboard', 'all', 'skus_inventory'].forEach((tk) => grantTab('files', tk, { read: true, create: tk !== 'dashboard' }));
  ['dashboard', 'threads', 'channels'].forEach((tk) => grantTab('chats', tk, { read: true, create: true, update: true }));
  ['sales_register', 'approval_memo_report', 'tools_register_report'].forEach((rk) => {
    m._reports[rk] = { read: true, print: true, export: false };
  });
  ['SALE_INVOICE', 'APPROVAL_MEMO_OUT', 'VAULT_TRANSFER', 'STOCK_AUDIT_SESSION', 'PRODUCTION_ORDER'].forEach((vk) => {
    m._vouchers[vk] = { read: true, create: true, update: false, delete: false, print: true, approve: false };
  });
  m._departments['Showroom Sales'] = { read: true, create: true, update: true, approve: false };
  m._security = {
    user_group: 'Store Staff',
    department: 'Showroom Sales',
    assigned_locations: [],
    allow_edit_days: 1,
    allow_data_export: false,
    allow_data_import: false,
    hide_costing: true,
    hide_valuation: true,
  };
  return m;
};

export const getEffectiveSecurityControls = (user) => {
  if (!user) {
    return {
      user_group: '',
      department: '',
      assigned_locations: [],
      allow_edit_days: 0,
      allow_data_export: false,
      allow_data_import: false,
      hide_costing: true,
      hide_valuation: true,
      reveal_real_client_name: false,
    };
  }
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') {
    return {
      user_group: user.user_group || 'Admin',
      department: user.department || '',
      assigned_locations: [],
      allow_edit_days: null,
      allow_data_export: true,
      allow_data_import: true,
      hide_costing: false,
      hide_valuation: false,
      reveal_real_client_name: true,
    };
  }

  const sec = user.tab_permissions?._security || {};
  const rawLocs =
    Array.isArray(user.assigned_locations) && user.assigned_locations.length > 0
      ? user.assigned_locations
      : Array.isArray(sec.assigned_locations)
        ? sec.assigned_locations
        : [];
  const rawEditDays =
    user.allow_edit_days !== undefined && user.allow_edit_days !== null
      ? Number(user.allow_edit_days)
      : sec.allow_edit_days !== undefined && sec.allow_edit_days !== null && sec.allow_edit_days !== ''
        ? Number(sec.allow_edit_days)
        : null;

  return {
    user_group: user.user_group || sec.user_group || '',
    department: user.department || sec.department || '',
    assigned_locations: rawLocs.map((v) => String(v || '').toUpperCase().trim()).filter(Boolean),
    allow_edit_days: rawEditDays !== null && !Number.isNaN(rawEditDays) && rawEditDays >= 0 ? rawEditDays : null,
    allow_data_export:
      user.allow_data_export !== undefined && user.allow_data_export !== null
        ? Boolean(user.allow_data_export)
        : sec.allow_data_export !== undefined
          ? Boolean(sec.allow_data_export)
          : true,
    allow_data_import:
      user.allow_data_import !== undefined && user.allow_data_import !== null
        ? Boolean(user.allow_data_import)
        : Boolean(sec.allow_data_import),
    hide_costing:
      user.hide_costing !== undefined && user.hide_costing !== null
        ? Boolean(user.hide_costing)
        : Boolean(sec.hide_costing),
    hide_valuation:
      user.hide_valuation !== undefined && user.hide_valuation !== null
        ? Boolean(user.hide_valuation)
        : Boolean(sec.hide_valuation),
    reveal_real_client_name: checkClientNameReveal({ user }),
  };
};

export const checkTabPrintPermission = ({ user, moduleKey, tabKey }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  if (!checkTabPermission({ user, moduleKey, tabKey, action: 'read' })) return false;
  const modPrints = user.tab_permissions?.[moduleKey]?.prints;
  if (modPrints && typeof modPrints === 'object' && tabKey in modPrints) {
    return Boolean(modPrints[tabKey]);
  }
  return true;
};

export const checkReportPermission = ({ user, reportKey, action = 'read' }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const controls = getEffectiveSecurityControls(user);
  if (action === 'export' && !controls.allow_data_export) return false;
  if (reportKey === 'costing_register_report' && controls.hide_costing) return false;
  if (reportKey === 'inventory_stock_report' && controls.hide_valuation && action === 'export') return false;

  const reportsMap = user.tab_permissions?._reports;
  if (!reportsMap || typeof reportsMap !== 'object' || !(reportKey in reportsMap)) {
    const def = REPORT_PERMISSIONS_REGISTRY.find((r) => r.key === reportKey);
    if (!def) return action === 'export' ? controls.allow_data_export : true;
    const modRead = checkModuleAnyRead({ user, moduleKey: def.moduleKey });
    if (action === 'export') return modRead && controls.allow_data_export;
    return modRead;
  }
  return Boolean(reportsMap[reportKey]?.[action]);
};

export const checkExportPermission = ({ user, reportKey = null }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const controls = getEffectiveSecurityControls(user);
  if (!controls.allow_data_export) return false;
  if (reportKey) {
    return checkReportPermission({ user, reportKey, action: 'export' });
  }
  return true;
};

export const checkImportPermission = ({ user }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const controls = getEffectiveSecurityControls(user);
  if (!controls.allow_data_import) return false;
  return checkTabPermission({ user, moduleKey: 'admin', tabKey: 'data-migration', action: 'create' });
};

export const checkVoucherPermission = ({ user, voucherKey, action = 'read' }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const controls = getEffectiveSecurityControls(user);
  if (voucherKey === 'READY_JEWELLERY_COSTING' && controls.hide_costing) return false;

  const vMap = user.tab_permissions?._vouchers;
  if (!vMap || typeof vMap !== 'object' || Object.keys(vMap).length === 0) {
    return true; // Preserve tab-level enforcement for legacy matrices without _vouchers
  }
  if (!(voucherKey in vMap)) {
    return false;
  }
  return Boolean(vMap[voucherKey]?.[action]);
};

export const checkDepartmentPermission = ({ user, deptKey, action = 'read' }) => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return true;
  const dMap = user.tab_permissions?._departments;
  if (!dMap || typeof dMap !== 'object' || Object.keys(dMap).length === 0) {
    return true;
  }
  if (!(deptKey in dMap)) {
    const clean = String(deptKey || '').trim().toLowerCase();
    const matchedKey = Object.keys(dMap).find((k) => k.toLowerCase() === clean);
    if (!matchedKey) return false;
    return Boolean(dMap[matchedKey]?.[action]);
  }
  return Boolean(dMap[deptKey]?.[action]);
};

export const normalizeLocationToken = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_*]/g, '');

export const checkLocationScope = ({ user, location, locationAliases = [] } = {}) => {
  if (!user) return false;
  const roleUpper = String(user.role || '').trim().toUpperCase();
  if (['ADMIN', 'SHOP_ADMIN', 'OWNER', 'PLATFORM_SUPER_ADMIN', 'SUPER_ADMIN'].includes(roleUpper)) {
    return true;
  }
  const controls = getEffectiveSecurityControls(user);
  const rawAllowed = Array.isArray(controls.assigned_locations) ? controls.assigned_locations : [];
  const allowed = rawAllowed.map(normalizeLocationToken).filter(Boolean);
  if (allowed.length === 0 || allowed.includes('*') || allowed.includes('ALL') || allowed.includes('ALL_LOCATIONS')) {
    return true;
  }
  const candidates = [location, ...(Array.isArray(locationAliases) ? locationAliases : [])]
    .map(normalizeLocationToken)
    .filter(Boolean);
  if (candidates.length === 0) return true;
  return candidates.some((c) => allowed.includes(c));
};

export const checkBackdateEditWindow = ({ user, recordDate, referenceNow = null }) => {
  if (!user) return { allowed: false, reason: 'Unauthenticated' };
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return { allowed: true };
  const controls = getEffectiveSecurityControls(user);
  if (controls.allow_edit_days === null || controls.allow_edit_days === undefined) {
    return { allowed: true };
  }
  if (!recordDate) return { allowed: true };
  const recMs = new Date(recordDate).getTime();
  if (Number.isNaN(recMs)) return { allowed: true };

  const now = referenceNow ? new Date(referenceNow) : new Date();
  const recDay = new Date(recMs);
  recDay.setHours(0, 0, 0, 0);
  const todayDay = new Date(now);
  todayDay.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((todayDay.getTime() - recDay.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays > controls.allow_edit_days) {
    return {
      allowed: false,
      allow_edit_days: controls.allow_edit_days,
      age_days: diffDays,
      reason: `Backdated modification blocked: your role allows editing records within ${controls.allow_edit_days} day(s) (record is ${diffDays} day(s) old).`,
    };
  }
  return { allowed: true, allow_edit_days: controls.allow_edit_days, age_days: diffDays };
};

const COSTING_SENSITIVE_FIELDS = [
  'cost_price',
  'total_cost_valuation',
  'cost_breakdown_snapshot',
  'making_charges',
  'metal_cost_amt',
  'metal_base_amount',
  'metalBaseAmount',
  'metalAmount',
  'metal_wastage_amount',
  'metalWastageAmount',
  'component_base_amount',
  'componentBaseAmount',
  'component_wastage_amount',
  'componentWastageAmount',
  'wastage_amount',
  'wastageAmount',
  'metal_crate',
  'metal_amt',
  'stone_amt',
  'stoneSettingAmount',
  'stone_setting_amount',
  'setting_amt',
  'comp_amt',
  'componentAmount',
  'labour_amt',
  'labour_rate',
  'labour_bom',
  'labourAmount',
  'labour_cost_rate',
  'total_labour_cost',
  'total_cost',
  'totalCost',
  'unit_cost',
  'cost_rate',
  'comp_labour_cost_amt',
  'wastage_pct',
  'markup_pct',
  'hallmarking_charges',
  'plating_charges',
  'other_charges',
  'avg_rate_per_ct',
  'margin_percent',
  'marginPercent',
  'margin_amount',
  'marginAmount',
  'comm1_percent',
  'comm2_percent',
  'total_cost_amt',
];

const VALUATION_SENSITIVE_FIELDS = [
  'total_valuation',
  'total_cost_valuation',
  'selling_price',
  'catalogue_price',
  'cataloguePrice',
  'bom_selling_price',
  'inv_selling_price',
  'total_amount',
  'unit_price',
  'lifetime_value',
  'opening_amount',
  'opening_base_amount',
  'credit_limit',
  'target_amount',
  'base_amount',
  'gross_revenue',
  'receivables',
  'payables',
];

export const redactCostingAndValuation = (record, user) => {
  if (!record || typeof record !== 'object' || !user) return record;
  if (user.role === 'ADMIN' || user.role === 'PLATFORM_SUPER_ADMIN') return record;
  const controls = getEffectiveSecurityControls(user);
  if (!controls.hide_costing && !controls.hide_valuation) return record;

  const out = Array.isArray(record) ? [...record] : { ...record };
  if (Array.isArray(out)) {
    return out.map((item) => redactCostingAndValuation(item, user));
  }
  if (controls.hide_costing) {
    for (const k of COSTING_SENSITIVE_FIELDS) {
      if (k in out) out[k] = null;
    }
    out.costing_hidden = true;
  }
  if (controls.hide_valuation) {
    for (const k of VALUATION_SENSITIVE_FIELDS) {
      if (k in out) out[k] = null;
    }
    out.valuation_hidden = true;
  }
  return out;
};
