export const normalizeHeaderToken = (str) =>
  String(str || '')
    .replace(/\*+$/g, '')
    .replace(/\([^)]*\)/g, (m) => m) // keep parentheses if any, strip punctuation below
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

export const DATA_MIGRATION_MODULES = [
  {
    key: 'accounts',
    label: 'Account Master / Clients / Vendors / Karigars',
    shortLabel: 'Account Master',
    category: 'MASTER_LEDGER',
    supportsImport: true,
    supportsExport: true,
    supportsTemplate: true,
    rbModuleKey: 'admin',
    rbTabKey: 'accounts',
    domainWriteModule: 'accounting',
    uniqueKey: 'account_code',
    description:
      'Unified ledgers across Clients, Vendors, Karigars, Banks, Expenses, Income, Assets & Refineries with client_code, GSTIN, and opening Dr/Cr balances.',
    columns: [
      {
        key: 'account_code',
        header: 'Account Code',
        aliases: ['code', 'acc_code', 'ledger_code'],
        type: 'string',
        required: false,
        width: 16,
        formatHint: 'Optional uppercase code (e.g. ACC-0042). Auto-generated if blank.',
        exampleValue: 'ACC-1001',
      },
      {
        key: 'account_name',
        header: 'Account Name',
        aliases: ['name', 'party_name', 'client_name', 'vendor_name', 'ledger_name'],
        type: 'string',
        required: true,
        width: 28,
        formatHint: 'Legal or trade ledger name (max 255 chars).',
        exampleValue: 'Mehta Jewellers Pvt Ltd',
      },
      {
        key: 'account_group',
        header: 'Account Group',
        aliases: ['under_group', 'group'],
        type: 'string',
        required: true,
        width: 22,
        masterRef: { moduleKey: 'accounting', masterType: 'account_group' },
        formatHint: 'Active Account Group code/label from Accounting Masters (e.g. SUNDRY_DEBTORS).',
        exampleValue: 'SUNDRY_DEBTORS',
      },
      {
        key: 'account_type',
        header: 'Account Type',
        aliases: ['type', 'party_type'],
        type: 'string',
        required: true,
        width: 18,
        masterRef: { moduleKey: 'accounting', masterType: 'account_type' },
        formatHint: 'Active Account Type (CLIENT, VENDOR, KARIGAR, BANK_CASH, EXPENSE, REFINERY, etc.).',
        exampleValue: 'CLIENT',
      },
      {
        key: 'client_code',
        header: 'Client Code',
        aliases: ['customer_code', 'cl_code'],
        type: 'string',
        required: false,
        width: 15,
        formatHint: 'Unique client privacy code (e.g. CL-1005). Auto-generated for CLIENT if blank.',
        exampleValue: 'CL-1005',
      },
      {
        key: 'mobile',
        header: 'Mobile',
        aliases: ['phone', 'contact', 'party_contact'],
        type: 'string',
        required: false,
        width: 16,
        formatHint: '10-15 digit phone/WhatsApp number.',
        exampleValue: '9829012345',
      },
      {
        key: 'email',
        header: 'Email',
        aliases: ['email_id', 'mail'],
        type: 'email',
        required: false,
        width: 24,
        formatHint: 'Valid email address (optional).',
        exampleValue: 'accounts@example.com',
      },
      {
        key: 'gstin',
        header: 'GSTIN',
        aliases: ['gst_no', 'gstin_no'],
        type: 'gstin',
        required: false,
        width: 18,
        formatHint: '15-character Indian GSTIN (optional).',
        exampleValue: '08AAACM1234A1Z5',
      },
      {
        key: 'pan',
        header: 'PAN',
        aliases: ['pan_no'],
        type: 'string',
        required: false,
        width: 14,
        formatHint: '10-character PAN (optional).',
        exampleValue: 'AAACM1234A',
      },
      {
        key: 'currency',
        header: 'Currency',
        aliases: ['curr'],
        type: 'string',
        required: false,
        width: 12,
        masterRef: { moduleKey: 'accounting', masterType: 'currency' },
        formatHint: 'Active currency code (default INR).',
        exampleValue: 'INR',
      },
      {
        key: 'credit_days',
        header: 'Credit Days',
        aliases: ['due_days'],
        type: 'integer',
        min: 0,
        required: false,
        width: 13,
        formatHint: 'Whole number >= 0 (default 0).',
        exampleValue: '15',
      },
      {
        key: 'location',
        header: 'Vault / Location',
        aliases: ['vault', 'vault_location', 'branch'],
        type: 'string',
        required: false,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'vault_location' },
        formatHint: 'Active shop vault/location code (default MAIN_VAULT).',
        exampleValue: 'MAIN_VAULT',
      },
      {
        key: 'opening_amount',
        header: 'Opening Balance',
        aliases: ['opening_amt', 'op_balance', 'opening_balance'],
        type: 'number',
        min: 0,
        required: false,
        width: 16,
        formatHint: 'Non-negative decimal opening amount (default 0).',
        exampleValue: '25000',
      },
      {
        key: 'opening_drcr',
        header: 'Opening Dr/Cr',
        aliases: ['drcr', 'opening_dr_cr', 'balance_type'],
        type: 'enum',
        enumValues: ['Dr', 'Cr'],
        required: false,
        width: 14,
        formatHint: 'Dr or Cr (default Dr for assets/clients, Cr for vendors).',
        exampleValue: 'Dr',
      },
      {
        key: 'maintain_bill_wise',
        header: 'Bill-Wise',
        aliases: ['bill_wise'],
        type: 'boolean',
        required: false,
        width: 12,
        formatHint: 'TRUE or FALSE (default TRUE).',
        exampleValue: 'TRUE',
      },
      {
        key: 'address_1',
        header: 'Address',
        aliases: ['billing_address', 'street'],
        type: 'string',
        required: false,
        width: 28,
        formatHint: 'Primary street/showroom address.',
        exampleValue: '14 Johari Bazar',
      },
      {
        key: 'city',
        header: 'City',
        aliases: ['town'],
        type: 'string',
        required: false,
        width: 16,
        formatHint: 'City name.',
        exampleValue: 'Jaipur',
      },
      {
        key: 'pincode',
        header: 'Pincode',
        aliases: ['zip', 'pin'],
        type: 'string',
        required: false,
        width: 12,
        formatHint: 'Postal code.',
        exampleValue: '302003',
      },
      {
        key: 'state',
        header: 'State',
        aliases: ['indian_state', 'gst_state'],
        type: 'string',
        required: false,
        width: 18,
        masterRef: { moduleKey: 'accounting', masterType: 'indian_state' },
        formatHint: 'Active Indian State code/name from Masters (optional).',
        exampleValue: 'Rajasthan',
      },
      {
        key: 'is_active',
        header: 'Active Status',
        aliases: ['active', 'enabled'],
        type: 'boolean',
        required: false,
        width: 13,
        formatHint: 'TRUE or FALSE (default TRUE).',
        exampleValue: 'TRUE',
      },
    ],
  },
  {
    key: 'sku_bom',
    label: 'Design Master / SKU & BOM',
    shortLabel: 'SKU & BOM',
    category: 'MASTER_DESIGN',
    supportsImport: true,
    supportsExport: true,
    supportsTemplate: true,
    rbModuleKey: 'production',
    rbTabKey: 'bom',
    domainWriteModule: 'production',
    uniqueKey: 'sku',
    description:
      'Shared SKU & Bill of Materials master linking Design No, metal purity, weights, labour/wastage rates, stone & component BOM refs.',
    columns: [
      {
        key: 'sku',
        header: 'SKU',
        aliases: ['sku_code', 'item_sku', 'style_code'],
        type: 'string',
        required: true,
        width: 18,
        formatHint: 'Unique uppercase SKU identifier (e.g. BGP-1120).',
        exampleValue: 'BGP-1120',
      },
      {
        key: 'item_name',
        header: 'Item Name',
        aliases: ['name', 'title', 'design_name'],
        type: 'string',
        required: true,
        width: 26,
        formatHint: 'Jewellery style / design title.',
        exampleValue: 'Royal Kundan Pendant',
      },
      {
        key: 'design_no',
        header: 'Design No',
        aliases: ['design_code', 'cad_no'],
        type: 'string',
        required: false,
        width: 16,
        formatHint: 'Optional internal design / mould number.',
        exampleValue: 'DN-1120',
      },
      {
        key: 'category',
        header: 'Jewellery Type',
        aliases: ['item_category', 'sub_category', 'subcategory'],
        type: 'string',
        required: false,
        width: 18,
        masterRef: { moduleKey: 'inventory', masterType: 'jewellery_subcategory' },
        formatHint: 'Active Jewellery Sub-Category (Ring, Pendant, Necklace, etc.).',
        exampleValue: 'Pendant',
      },
      {
        key: 'collection',
        header: 'Collection',
        aliases: ['line', 'series'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'Collection or range name.',
        exampleValue: 'Bridal Heritage',
      },
      {
        key: 'metal',
        header: 'Metal',
        aliases: ['metal_type'],
        type: 'string',
        required: true,
        width: 15,
        masterRef: { moduleKey: 'inventory', masterType: 'metal_type' },
        formatHint: 'Active Metal Type from Inventory Masters (Gold, Silver, Platinum...).',
        exampleValue: 'Gold',
      },
      {
        key: 'fineness',
        header: 'Purity / Fineness',
        aliases: ['purity', 'karat', 'touch'],
        type: 'string',
        required: true,
        width: 18,
        masterRef: { moduleKey: 'inventory', masterType: 'purity' },
        formatHint: 'Active Purity grade (e.g. 22K (916), 18K (750)).',
        exampleValue: '22K (916)',
      },
      {
        key: 'color',
        header: 'Metal Color',
        aliases: ['metal_color', 'tone'],
        type: 'string',
        required: false,
        width: 14,
        masterRef: { moduleKey: 'inventory', masterType: 'metal_color' },
        formatHint: 'Active Metal Color (Yellow, White, Rose...).',
        exampleValue: 'Yellow',
      },
      {
        key: 'size',
        header: 'Size',
        aliases: ['item_size', 'ring_size'],
        type: 'string',
        required: false,
        width: 12,
        formatHint: 'Size specification (e.g. 16 / 22 MM / Adjustable).',
        exampleValue: '22 MM',
      },
      {
        key: 'gross_wt',
        header: 'Gross Wt (g)',
        aliases: ['gross_weight'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Decimal grams >= 0.',
        exampleValue: '12.500',
      },
      {
        key: 'net_wt',
        header: 'Net Wt (g)',
        aliases: ['net_weight'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Decimal grams >= 0.',
        exampleValue: '10.800',
      },
      {
        key: 'comp_wt',
        header: 'Comp Wt (g)',
        aliases: ['component_wt'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Non-gold component weight in grams >= 0.',
        exampleValue: '0.250',
      },
      {
        key: 'fine_wt',
        header: 'Fine Wt (g)',
        aliases: ['fine_weight'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Fine gold weight in grams >= 0.',
        exampleValue: '9.893',
      },
      {
        key: 'wastage_pct',
        header: 'Wastage %',
        aliases: ['loss_pct', 'wastage'],
        type: 'number',
        min: 0,
        required: false,
        width: 12,
        formatHint: 'Wastage percentage >= 0.',
        exampleValue: '4.5',
      },
      {
        key: 'labour_rate',
        header: 'Labour Rate',
        aliases: ['making_rate'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Labour / making charge >= 0.',
        exampleValue: '1200',
      },
      {
        key: 'metal_rate_per_g',
        header: 'Metal Rate / g',
        aliases: ['metal_rate'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Base metal rate per gram >= 0.',
        exampleValue: '7200',
      },
      {
        key: 'selling_price',
        header: 'Selling Price',
        aliases: ['mrp', 'price'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Estimated selling price >= 0.',
        exampleValue: '98500',
      },
      {
        key: 'assigned_client_code',
        header: 'Assigned Client Code',
        aliases: ['client_code'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'Optional active client_code (e.g. CL-1001) for exclusive SKUs.',
        exampleValue: '',
      },
      {
        key: 'is_public',
        header: 'Public Visibility',
        aliases: ['public'],
        type: 'boolean',
        required: false,
        width: 15,
        formatHint: 'TRUE (catalogue) or FALSE (private). Default TRUE.',
        exampleValue: 'TRUE',
      },
      {
        key: 'stone_bom_refs',
        header: 'Stone BOM Refs',
        aliases: ['stone_bom'],
        type: 'string',
        required: false,
        width: 34,
        formatHint: 'Semicolon list SKU|Shape|Pcs|CtWt|Rate or JSON array (e.g. Diamond|Round Brilliant|8|0.40|45000).',
        exampleValue: 'Diamond|Round Brilliant|8|0.40|45000',
      },
      {
        key: 'component_bom_refs',
        header: 'Metal/Comp BOM Refs',
        aliases: ['component_bom', 'metal_bom_refs'],
        type: 'string',
        required: false,
        width: 32,
        formatHint: 'Semicolon list Name|Metal|Qty|Wt(g)|Rate or JSON array (e.g. Clasp|Gold|1|0.25|7200).',
        exampleValue: 'Clasp|Gold|1|0.25|7200',
      },
    ],
  },
  {
    key: 'stones',
    label: 'Stone / Diamond Inventory',
    shortLabel: 'Stones & Diamonds',
    category: 'INVENTORY',
    supportsImport: true,
    supportsExport: true,
    supportsTemplate: true,
    rbModuleKey: 'inventory',
    rbTabKey: 'Stones',
    domainWriteModule: 'inventory',
    uniqueKey: 'sku',
    description:
      'Loose diamonds, melee parcels, and certified gemstones with lot code, shape, color, clarity, pcs, carat balance, and vault.',
    columns: [
      {
        key: 'sku',
        header: 'Stone SKU',
        aliases: ['sku_code', 'stone_code'],
        type: 'string',
        required: true,
        width: 18,
        formatHint: 'Unique uppercase Stone SKU (e.g. STN-DIA-001).',
        exampleValue: 'STN-DIA-001',
      },
      {
        key: 'name',
        header: 'Stone Name',
        aliases: ['item_name', 'description_title'],
        type: 'string',
        required: true,
        width: 26,
        formatHint: 'Display name of diamond or gemstone.',
        exampleValue: 'Round Brilliant VVS1 Parcel',
      },
      {
        key: 'lot_code',
        header: 'Lot / Parcel Code',
        aliases: ['lot_no', 'parcel_code'],
        type: 'string',
        required: false,
        width: 16,
        formatHint: 'Optional parcel / packet reference.',
        exampleValue: 'LOT-D14',
      },
      {
        key: 'stone_type',
        header: 'Stone Type',
        aliases: ['gem_type', 'variety'],
        type: 'string',
        required: true,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_type' },
        formatHint: 'Active Stone Type from Inventory Masters (Diamond, Emerald, Ruby...).',
        exampleValue: 'Diamond',
      },
      {
        key: 'stone_group',
        header: 'Stone Group',
        aliases: ['group'],
        type: 'string',
        required: false,
        width: 18,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_group' },
        formatHint: 'Active Stone Group (Natural Diamond, Precious Gemstone...).',
        exampleValue: 'Natural Diamond',
      },
      {
        key: 'shape_cut',
        header: 'Shape / Cut',
        aliases: ['shape', 'cut'],
        type: 'string',
        required: false,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_shape' },
        formatHint: 'Active Shape from Masters (Round Brilliant, Oval...).',
        exampleValue: 'Round Brilliant',
      },
      {
        key: 'color',
        header: 'Color',
        aliases: ['stone_color'],
        type: 'string',
        required: false,
        width: 15,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_color' },
        formatHint: 'Active Stone Color from Masters (D, E, F, Vivid Green...).',
        exampleValue: 'F',
      },
      {
        key: 'clarity',
        header: 'Quality / Clarity',
        aliases: ['quality'],
        type: 'string',
        required: false,
        width: 15,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_clarity' },
        formatHint: 'Active Clarity grade from Masters (IF, VVS1, VVS2, VS1...).',
        exampleValue: 'VVS1',
      },
      {
        key: 'treatment_origin',
        header: 'Treatment / Origin',
        aliases: ['treatment', 'origin'],
        type: 'string',
        required: false,
        width: 18,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_treatment' },
        formatHint: 'Active Stone Treatment from Masters (Untreated, Heated, Oiled...).',
        exampleValue: 'Untreated',
      },
      {
        key: 'lab_certificate_no',
        header: 'Certificate No',
        aliases: ['cert_no', 'gia_no', 'igi_no'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'Lab report number if certified.',
        exampleValue: 'GIA-21958473',
      },
      {
        key: 'is_parcel',
        header: 'Is Loose Parcel',
        aliases: ['parcel'],
        type: 'boolean',
        required: false,
        width: 14,
        formatHint: 'TRUE for melee/parcel lots, FALSE for single certified stone.',
        exampleValue: 'TRUE',
      },
      {
        key: 'pcs_balance',
        header: 'Pcs',
        aliases: ['pcs', 'pieces'],
        type: 'number',
        min: 0,
        required: false,
        width: 12,
        formatHint: 'Piece count >= 0.',
        exampleValue: '50',
      },
      {
        key: 'carat_weight',
        header: 'Carat Wt (ct)',
        aliases: ['carat_balance', 'cts', 'weight_cts'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Weight in carats >= 0.',
        exampleValue: '12.500',
      },
      {
        key: 'current_stock',
        header: 'Stock Qty',
        aliases: ['qty', 'stock', 'quantity'],
        type: 'number',
        min: 0,
        required: true,
        width: 13,
        formatHint: 'Current on-hand stock quantity >= 0.',
        exampleValue: '12.500',
      },
      {
        key: 'minimum_stock',
        header: 'Min Stock Alert',
        aliases: ['min_stock'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Reorder threshold >= 0 (default 1).',
        exampleValue: '2',
      },
      {
        key: 'unit',
        header: 'Unit',
        aliases: ['uom'],
        type: 'string',
        required: false,
        width: 10,
        masterRef: { moduleKey: 'inventory', masterType: 'measurement_unit' },
        formatHint: 'Active unit (ct or pcs). Default ct.',
        exampleValue: 'ct',
      },
      {
        key: 'cost_price',
        header: 'Cost Price / Rate',
        aliases: ['cost_rate', 'avg_rate_per_ct'],
        type: 'number',
        min: 0,
        required: false,
        width: 15,
        formatHint: 'Unit cost price >= 0.',
        exampleValue: '42000',
      },
      {
        key: 'selling_price',
        header: 'Selling Price',
        aliases: ['price', 'sale_rate'],
        type: 'number',
        min: 0,
        required: true,
        width: 15,
        formatHint: 'Selling price / valuation rate >= 0.',
        exampleValue: '55000',
      },
      {
        key: 'vault_location',
        header: 'Vault / Location',
        aliases: ['location', 'vault'],
        type: 'string',
        required: true,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'vault_location' },
        formatHint: 'Active Vault/Location code (MAIN_VAULT, SHOWROOM, SAFE, EXHIBITION).',
        exampleValue: 'MAIN_VAULT',
      },
      {
        key: 'hsn_code',
        header: 'HSN Code',
        aliases: ['hsn'],
        type: 'string',
        required: false,
        width: 12,
        masterRef: { moduleKey: 'accounting', masterType: 'hsn_code' },
        formatHint: 'Active HSN Code (e.g. 7102, 7103).',
        exampleValue: '7102',
      },
      {
        key: 'description',
        header: 'Remarks / Notes',
        aliases: ['notes', 'remarks'],
        type: 'string',
        required: false,
        width: 24,
        formatHint: 'Optional internal notes.',
        exampleValue: 'Sieve +11/-12 quality parcel',
      },
    ],
  },
  {
    key: 'jewellery',
    label: 'Jewellery Inventory',
    shortLabel: 'Jewellery Stock',
    category: 'INVENTORY',
    supportsImport: true,
    supportsExport: true,
    supportsTemplate: true,
    rbModuleKey: 'inventory',
    rbTabKey: 'Jewellery',
    domainWriteModule: 'inventory',
    uniqueKey: 'sku',
    description:
      'Finished jewellery pieces with metal purity, gross/net/stone weights, HUID hallmark, barcode/RFID tags, vault, and pricing.',
    columns: [
      {
        key: 'sku',
        header: 'SKU',
        aliases: ['sku_code', 'item_code'],
        type: 'string',
        required: true,
        width: 18,
        formatHint: 'Unique uppercase item SKU (e.g. JWL-GLD-101).',
        exampleValue: 'JWL-GLD-101',
      },
      {
        key: 'name',
        header: 'Item Name',
        aliases: ['item_name', 'title'],
        type: 'string',
        required: true,
        width: 28,
        formatHint: 'Product display title.',
        exampleValue: '22K Kundan Choker Necklace',
      },
      {
        key: 'metal_type',
        header: 'Metal',
        aliases: ['metal'],
        type: 'string',
        required: true,
        width: 14,
        masterRef: { moduleKey: 'inventory', masterType: 'metal_type' },
        formatHint: 'Active Metal Type from Inventory Masters (Gold, Silver, Platinum...).',
        exampleValue: 'Gold',
      },
      {
        key: 'purity',
        header: 'Purity / Hallmark',
        aliases: ['fineness', 'karat'],
        type: 'string',
        required: true,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'purity' },
        formatHint: 'Active Purity from Masters (22K (916), 18K (750)...).',
        exampleValue: '22K (916)',
      },
      {
        key: 'metal_color',
        header: 'Metal Color',
        aliases: ['color'],
        type: 'string',
        required: false,
        width: 14,
        masterRef: { moduleKey: 'inventory', masterType: 'metal_color' },
        formatHint: 'Active Metal Color (Yellow, White, Rose...).',
        exampleValue: 'Yellow',
      },
      {
        key: 'gross_weight',
        header: 'Gross Wt (g)',
        aliases: ['gross_wt'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Gross weight in grams >= 0.',
        exampleValue: '34.800',
      },
      {
        key: 'net_weight',
        header: 'Net Wt (g)',
        aliases: ['net_wt'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Net metal weight in grams >= 0.',
        exampleValue: '31.200',
      },
      {
        key: 'stone_weight',
        header: 'Stone Wt (g)',
        aliases: ['stone_wt'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Stone weight in grams >= 0.',
        exampleValue: '3.600',
      },
      {
        key: 'making_charges',
        header: 'Making Charges',
        aliases: ['labour_amt'],
        type: 'number',
        min: 0,
        required: false,
        width: 15,
        formatHint: 'Total making charges >= 0.',
        exampleValue: '18500',
      },
      {
        key: 'huid_hallmark',
        header: 'HUID / Hallmark',
        aliases: ['huid'],
        type: 'string',
        required: false,
        width: 16,
        formatHint: '6-char BIS HUID code (optional).',
        exampleValue: 'AB12CD',
      },
      {
        key: 'current_stock',
        header: 'Stock Qty',
        aliases: ['qty', 'stock'],
        type: 'number',
        min: 0,
        required: true,
        width: 12,
        formatHint: 'Stock piece count >= 0.',
        exampleValue: '1',
      },
      {
        key: 'minimum_stock',
        header: 'Min Stock',
        aliases: ['min_stock'],
        type: 'number',
        min: 0,
        required: false,
        width: 12,
        formatHint: 'Reorder threshold >= 0 (default 1).',
        exampleValue: '1',
      },
      {
        key: 'unit',
        header: 'Unit',
        aliases: ['uom'],
        type: 'string',
        required: false,
        width: 10,
        masterRef: { moduleKey: 'inventory', masterType: 'measurement_unit' },
        formatHint: 'Active unit (default pcs).',
        exampleValue: 'pcs',
      },
      {
        key: 'cost_price',
        header: 'Cost Price',
        aliases: ['cost'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Internal cost price >= 0.',
        exampleValue: '245000',
      },
      {
        key: 'selling_price',
        header: 'Selling Price',
        aliases: ['price', 'mrp'],
        type: 'number',
        min: 0,
        required: true,
        width: 15,
        formatHint: 'Retail / catalogue price >= 0.',
        exampleValue: '289000',
      },
      {
        key: 'vault_location',
        header: 'Vault / Location',
        aliases: ['location', 'vault'],
        type: 'string',
        required: true,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'vault_location' },
        formatHint: 'Active Vault/Location code.',
        exampleValue: 'SHOWROOM',
      },
      {
        key: 'tag_type',
        header: 'Tag Type',
        aliases: ['label_type'],
        type: 'enum',
        enumValues: ['NONE', 'BARCODE', 'RFID', 'HUID'],
        required: false,
        width: 13,
        formatHint: 'NONE, BARCODE, RFID, or HUID.',
        exampleValue: 'BARCODE',
      },
      {
        key: 'barcode_value',
        header: 'Barcode',
        aliases: ['barcode'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'Barcode label value.',
        exampleValue: '8901234000101',
      },
      {
        key: 'rfid_tag_id',
        header: 'RFID Tag ID',
        aliases: ['rfid'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'RFID EPC/tag identifier.',
        exampleValue: '',
      },
      {
        key: 'hsn_code',
        header: 'HSN Code',
        aliases: ['hsn'],
        type: 'string',
        required: false,
        width: 12,
        masterRef: { moduleKey: 'accounting', masterType: 'hsn_code' },
        formatHint: 'Active HSN Code (default 7113).',
        exampleValue: '7113',
      },
      {
        key: 'assigned_client_code',
        header: 'Assigned Client Code',
        aliases: ['client_code'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'Optional client_code for exclusive private designs.',
        exampleValue: '',
      },
      {
        key: 'is_public',
        header: 'Public Visibility',
        aliases: ['public'],
        type: 'boolean',
        required: false,
        width: 14,
        formatHint: 'TRUE or FALSE (default TRUE).',
        exampleValue: 'TRUE',
      },
      {
        key: 'description',
        header: 'Description',
        aliases: ['notes', 'remarks'],
        type: 'string',
        required: false,
        width: 24,
        formatHint: 'Optional item notes.',
        exampleValue: 'Showroom display piece',
      },
    ],
  },
  {
    key: 'metals',
    label: 'Metals & Components',
    shortLabel: 'Metals & Components',
    category: 'INVENTORY',
    supportsImport: true,
    supportsExport: true,
    supportsTemplate: true,
    rbModuleKey: 'inventory',
    rbTabKey: 'Metals & Components',
    domainWriteModule: 'inventory',
    uniqueKey: 'sku',
    description:
      'Bullion bars, casting grain, alloys, chains, clasps, and findings with metal type, purity, form, weights, and vault.',
    columns: [
      {
        key: 'sku',
        header: 'SKU',
        aliases: ['sku_code', 'metal_sku'],
        type: 'string',
        required: true,
        width: 18,
        formatHint: 'Unique uppercase Metal/Component SKU (e.g. MTL-24K-BAR).',
        exampleValue: 'MTL-24K-BAR',
      },
      {
        key: 'name',
        header: 'Material / Component Name',
        aliases: ['item_name', 'name'],
        type: 'string',
        required: true,
        width: 28,
        formatHint: 'Display name of bullion, grain, or finding.',
        exampleValue: '24K Pure Gold Casting Grain',
      },
      {
        key: 'metal_type',
        header: 'Metal Type',
        aliases: ['metal'],
        type: 'string',
        required: true,
        width: 14,
        masterRef: { moduleKey: 'inventory', masterType: 'metal_type' },
        formatHint: 'Active Metal Type from Inventory Masters.',
        exampleValue: 'Gold',
      },
      {
        key: 'purity',
        header: 'Purity / Fineness',
        aliases: ['fineness'],
        type: 'string',
        required: false,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'purity' },
        formatHint: 'Active Purity from Masters (e.g. 24K (999), 22K (916)).',
        exampleValue: '24K (999)',
      },
      {
        key: 'metal_color',
        header: 'Metal Color',
        aliases: ['color'],
        type: 'string',
        required: false,
        width: 14,
        masterRef: { moduleKey: 'inventory', masterType: 'metal_color' },
        formatHint: 'Active Metal Color.',
        exampleValue: 'Yellow',
      },
      {
        key: 'shape_cut',
        header: 'Form / Spec',
        aliases: ['form', 'shape'],
        type: 'string',
        required: false,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'stone_shape' },
        formatHint: 'Active Form/Shape (Bar/Bullion, Grain/Casting, Wire, Finding/Clasp...).',
        exampleValue: 'Grain/Casting',
      },
      {
        key: 'gross_weight',
        header: 'Gross Wt (g)',
        aliases: ['gross_wt'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Decimal grams >= 0.',
        exampleValue: '100.000',
      },
      {
        key: 'net_weight',
        header: 'Fine / Net Wt (g)',
        aliases: ['fine_wt', 'net_wt'],
        type: 'number',
        min: 0,
        required: false,
        width: 15,
        formatHint: 'Decimal fine weight in grams >= 0.',
        exampleValue: '99.900',
      },
      {
        key: 'current_stock',
        header: 'Stock Qty',
        aliases: ['qty', 'stock'],
        type: 'number',
        min: 0,
        required: true,
        width: 13,
        formatHint: 'Current balance quantity >= 0.',
        exampleValue: '100',
      },
      {
        key: 'minimum_stock',
        header: 'Min Stock',
        aliases: ['min_stock'],
        type: 'number',
        min: 0,
        required: false,
        width: 12,
        formatHint: 'Reorder level >= 0.',
        exampleValue: '20',
      },
      {
        key: 'unit',
        header: 'Unit',
        aliases: ['uom'],
        type: 'string',
        required: false,
        width: 10,
        masterRef: { moduleKey: 'inventory', masterType: 'measurement_unit' },
        formatHint: 'Active unit (g, pcs, kg). Default g.',
        exampleValue: 'g',
      },
      {
        key: 'cost_price',
        header: 'Cost Price',
        aliases: ['cost'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Unit cost >= 0.',
        exampleValue: '7500',
      },
      {
        key: 'selling_price',
        header: 'Selling / Issue Price',
        aliases: ['price'],
        type: 'number',
        min: 0,
        required: true,
        width: 16,
        formatHint: 'Valuation / issue price >= 0.',
        exampleValue: '7650',
      },
      {
        key: 'vault_location',
        header: 'Vault / Location',
        aliases: ['location', 'vault'],
        type: 'string',
        required: true,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'vault_location' },
        formatHint: 'Active Vault/Location code.',
        exampleValue: 'MAIN_VAULT',
      },
      {
        key: 'hsn_code',
        header: 'HSN Code',
        aliases: ['hsn'],
        type: 'string',
        required: false,
        width: 12,
        masterRef: { moduleKey: 'accounting', masterType: 'hsn_code' },
        formatHint: 'Active HSN Code (default 7108).',
        exampleValue: '7108',
      },
      {
        key: 'description',
        header: 'Notes',
        aliases: ['remarks'],
        type: 'string',
        required: false,
        width: 24,
        formatHint: 'Optional specification remarks.',
        exampleValue: '999.9 bullion grain batch',
      },
    ],
  },
  {
    key: 'tools',
    label: 'Tools & Equipment',
    shortLabel: 'Tools & Equipment',
    category: 'INVENTORY',
    supportsImport: true,
    supportsExport: true,
    supportsTemplate: true,
    rbModuleKey: 'inventory',
    rbTabKey: 'Tools & Equipment',
    domainWriteModule: 'inventory',
    uniqueKey: 'sku',
    description:
      'Workshop machinery, gem microscopes, weighing scales, torches, and bench tools with tool type, brand, serial, and custodian.',
    columns: [
      {
        key: 'sku',
        header: 'Tool SKU',
        aliases: ['sku_code', 'asset_code'],
        type: 'string',
        required: true,
        width: 18,
        formatHint: 'Unique uppercase Tool SKU (e.g. TL-MIC-01).',
        exampleValue: 'TL-MIC-01',
      },
      {
        key: 'name',
        header: 'Tool / Equipment Name',
        aliases: ['item_name', 'name'],
        type: 'string',
        required: true,
        width: 28,
        formatHint: 'Display name of tool or instrument.',
        exampleValue: 'Leica Trinocular Gem Microscope',
      },
      {
        key: 'tool_type',
        header: 'Tool Type',
        aliases: ['category_type'],
        type: 'string',
        required: true,
        width: 18,
        masterRef: { moduleKey: 'inventory', masterType: 'tool_type' },
        formatHint: 'Active Tool Type from Inventory Masters (Weighing Scale, Microscope, Torch...).',
        exampleValue: 'Microscope',
      },
      {
        key: 'brand_model',
        header: 'Brand / Model',
        aliases: ['brand', 'model'],
        type: 'string',
        required: false,
        width: 20,
        formatHint: 'Manufacturer and model number.',
        exampleValue: 'Leica A60F',
      },
      {
        key: 'serial_code',
        header: 'Serial / Asset No',
        aliases: ['serial_no', 'asset_no'],
        type: 'string',
        required: false,
        width: 18,
        formatHint: 'Equipment serial number or asset tag.',
        exampleValue: 'SN-88412-IND',
      },
      {
        key: 'department_custodian',
        header: 'Department / Custodian',
        aliases: ['department', 'custodian'],
        type: 'string',
        required: false,
        width: 20,
        masterRef: { moduleKey: 'hr', masterType: 'department' },
        formatHint: 'Active Department from HR Masters (Production, QC, Sales...).',
        exampleValue: 'QC',
      },
      {
        key: 'current_stock',
        header: 'Stock Qty',
        aliases: ['qty', 'stock'],
        type: 'number',
        min: 0,
        required: true,
        width: 12,
        formatHint: 'Quantity >= 0.',
        exampleValue: '2',
      },
      {
        key: 'minimum_stock',
        header: 'Min Stock',
        aliases: ['min_stock'],
        type: 'number',
        min: 0,
        required: false,
        width: 12,
        formatHint: 'Reorder level >= 0.',
        exampleValue: '1',
      },
      {
        key: 'unit',
        header: 'Unit',
        aliases: ['uom'],
        type: 'string',
        required: false,
        width: 10,
        masterRef: { moduleKey: 'inventory', masterType: 'measurement_unit' },
        formatHint: 'Active unit (default pcs).',
        exampleValue: 'pcs',
      },
      {
        key: 'cost_price',
        header: 'Cost Price',
        aliases: ['cost'],
        type: 'number',
        min: 0,
        required: false,
        width: 14,
        formatHint: 'Purchase price >= 0.',
        exampleValue: '68000',
      },
      {
        key: 'selling_price',
        header: 'Valuation / Book Price',
        aliases: ['price', 'selling_price'],
        type: 'number',
        min: 0,
        required: true,
        width: 16,
        formatHint: 'Asset valuation price >= 0.',
        exampleValue: '75000',
      },
      {
        key: 'vault_location',
        header: 'Vault / Location',
        aliases: ['location', 'vault'],
        type: 'string',
        required: true,
        width: 16,
        masterRef: { moduleKey: 'inventory', masterType: 'vault_location' },
        formatHint: 'Active Vault/Location code.',
        exampleValue: 'MAIN_VAULT',
      },
      {
        key: 'hsn_code',
        header: 'HSN Code',
        aliases: ['hsn'],
        type: 'string',
        required: false,
        width: 12,
        masterRef: { moduleKey: 'accounting', masterType: 'hsn_code' },
        formatHint: 'Active HSN Code (default 8205).',
        exampleValue: '8205',
      },
      {
        key: 'description',
        header: 'Notes',
        aliases: ['remarks'],
        type: 'string',
        required: false,
        width: 24,
        formatHint: 'Warranty / calibration notes.',
        exampleValue: 'Annual calibration valid Dec 2027',
      },
    ],
  },
  // Export-Only Ledgers & Operational Registers
  {
    key: 'sales',
    label: 'Sales Register & Invoices',
    shortLabel: 'Sales',
    category: 'TRANSACTIONS_EXPORT',
    supportsImport: false,
    supportsExport: true,
    supportsTemplate: false,
    rbModuleKey: 'inventory',
    rbTabKey: 'SALES',
    description:
      'Export recorded sales invoices with client code (staff-masked when restricted), item SKU, quantity, GST %, and payment status.',
    columns: [
      { key: 'invoice_no', header: 'Invoice No', width: 18 },
      { key: 'transaction_date', header: 'Sale Date', width: 20 },
      { key: 'sku', header: 'SKU', width: 18 },
      { key: 'item_name', header: 'Item Name', width: 26 },
      { key: 'item_category', header: 'Category', width: 16 },
      { key: 'quantity', header: 'Qty', width: 10 },
      { key: 'unit_price', header: 'Unit Rate', width: 14 },
      { key: 'gst_percent', header: 'GST %', width: 10 },
      { key: 'total_amount', header: 'Total Amount', width: 16 },
      { key: 'paid_amount', header: 'Paid Amount', width: 16 },
      { key: 'payment_method', header: 'Payment Method', width: 15 },
      { key: 'client_code', header: 'Client Code', width: 14 },
      { key: 'party_name', header: 'Party / Client', width: 24 },
      { key: 'hsn_code', header: 'HSN Code', width: 12 },
      { key: 'notes', header: 'Notes', width: 24 },
      { key: 'created_by_name', header: 'Created By', width: 18 },
    ],
  },
  {
    key: 'purchases',
    label: 'Purchase Vouchers & Bills',
    shortLabel: 'Purchases',
    category: 'TRANSACTIONS_EXPORT',
    supportsImport: false,
    supportsExport: true,
    supportsTemplate: false,
    rbModuleKey: 'inventory',
    rbTabKey: 'PURCHASES',
    description:
      'Export Stone, Metal, and Tool purchase vouchers with vendor/supplier details, quantities/weights, tax, and settlement status.',
    columns: [
      { key: 'vr_no', header: 'Voucher No', width: 16 },
      { key: 'vr_date', header: 'Voucher Date', width: 20 },
      { key: 'purchase_mode', header: 'Purchase Mode', width: 14 },
      { key: 'supplier_name', header: 'Supplier / Vendor', width: 26 },
      { key: 'party_gstin', header: 'Supplier GSTIN', width: 18 },
      { key: 'ref_no', header: 'Supplier Ref No', width: 16 },
      { key: 'location_vault', header: 'Vault / Location', width: 16 },
      { key: 'total_pcs', header: 'Total Pcs', width: 12 },
      { key: 'total_weight', header: 'Total Weight', width: 14 },
      { key: 'total_fine_wt', header: 'Total Fine Wt', width: 14 },
      { key: 'subtotal', header: 'Subtotal', width: 14 },
      { key: 'gst_percent', header: 'GST %', width: 10 },
      { key: 'total_amount', header: 'Total Amount', width: 16 },
      { key: 'paid_amount', header: 'Paid Amount', width: 14 },
      { key: 'settlement_mode', header: 'Settlement', width: 14 },
      { key: 'approval_memo_no', header: 'Linked Memo No', width: 16 },
      { key: 'status', header: 'Status', width: 12 },
      { key: 'created_by_name', header: 'Created By', width: 18 },
    ],
  },
  {
    key: 'production_jobs',
    label: 'Production Jobs & WIP',
    shortLabel: 'Production Jobs',
    category: 'OPERATIONS_EXPORT',
    supportsImport: false,
    supportsExport: true,
    supportsTemplate: false,
    rbModuleKey: 'production',
    rbTabKey: 'job_def',
    description:
      'Export numeric shop-floor Job Cards with linked Order No, SKU, Metal/Color/Size, weights, current process stage, and QC status.',
    columns: [
      { key: 'job_no', header: 'Job No', width: 12 },
      { key: 'order_no', header: 'Order No', width: 12 },
      { key: 'client_name', header: 'Client', width: 20 },
      { key: 'sku', header: 'SKU', width: 18 },
      { key: 'item_name', header: 'Item Name', width: 26 },
      { key: 'metal', header: 'Metal', width: 14 },
      { key: 'color', header: 'Color', width: 12 },
      { key: 'size', header: 'Size', width: 12 },
      { key: 'ord_pcs', header: 'Ord Pcs', width: 10 },
      { key: 'job_pcs', header: 'Job Pcs', width: 10 },
      { key: 'gross_wt', header: 'Gross Wt (g)', width: 13 },
      { key: 'net_wt', header: 'Net Wt (g)', width: 13 },
      { key: 'current_process_code', header: 'Current Process', width: 16 },
      { key: 'status', header: 'Job Status', width: 14 },
      { key: 'qc_status', header: 'QC Status', width: 12 },
      { key: 'prod_date', header: 'Prod Date', width: 14 },
      { key: 'del_date', header: 'Delivery Date', width: 14 },
      { key: 'created_by_name', header: 'Created By', width: 18 },
    ],
  },
  {
    key: 'approval_memos',
    label: 'Approval / Jangad Memos',
    shortLabel: 'Approval Memos',
    category: 'OPERATIONS_EXPORT',
    supportsImport: false,
    supportsExport: true,
    supportsTemplate: false,
    rbModuleKey: 'inventory',
    rbTabKey: 'APPROVALS',
    description:
      'Export Outward & Inward Approval / Memo challans across Jewellery, Stones, and Metals with pending balances and conversion status.',
    columns: [
      { key: 'memo_no', header: 'Memo No', width: 16 },
      { key: 'direction', header: 'Direction', width: 12 },
      { key: 'memo_date', header: 'Memo Date', width: 14 },
      { key: 'due_date', header: 'Due Date', width: 14 },
      { key: 'party_type', header: 'Party Type', width: 12 },
      { key: 'client_code', header: 'Client Code', width: 14 },
      { key: 'party_name', header: 'Party Name', width: 24 },
      { key: 'status', header: 'Status', width: 18 },
      { key: 'total_qty', header: 'Total Qty', width: 12 },
      { key: 'pending_qty', header: 'Pending Qty', width: 12 },
      { key: 'total_value', header: 'Total Value', width: 15 },
      { key: 'pending_value', header: 'Pending Value', width: 15 },
      { key: 'converted_ref', header: 'Converted Ref', width: 18 },
      { key: 'created_by_name', header: 'Created By', width: 18 },
    ],
  },
];

export const getMigrationModuleSpec = (moduleKey) =>
  DATA_MIGRATION_MODULES.find((m) => m.key === String(moduleKey || '').toLowerCase().trim()) || null;

const parseBooleanToken = (raw) => {
  if (typeof raw === 'boolean') return { valid: true, value: raw };
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return { valid: true, value: undefined };
  if (['true', '1', 'yes', 'y'].includes(s)) return { valid: true, value: true };
  if (['false', '0', 'no', 'n'].includes(s)) return { valid: true, value: false };
  return { valid: false, value: null };
};

/**
 * Pure validation engine shared between backend dry-run / commit and frontend preview tests.
 * Zero DB calls, deterministic output.
 */
export const validateMigrationDataset = ({
  moduleKey,
  headers = [],
  rows = [],
  masterSets = {}, // { 'accounting:account_group': [{ code, label }] }
  existingKeys = {}, // { primarySet: Set, clientCodeSet: Set, accountComboSet: Set }
}) => {
  const spec = getMigrationModuleSpec(moduleKey);
  if (!spec || !spec.supportsImport) {
    return {
      ok: false,
      message: `Module '${moduleKey}' does not support spreadsheet import.`,
      summary: { total_rows: 0, valid_new_count: 0, duplicate_count: 0, error_count: 0, ready_to_import_count: 0 },
      valid_rows: [],
      duplicate_rows: [],
      error_rows: [],
      preview_rows: [],
      missing_headers: [],
    };
  }

  // Build header -> column mapping
  const colIndexByKey = new Map();
  const tokenToCol = new Map();
  for (const col of spec.columns) {
    const tokens = [col.key, col.header, ...(col.aliases || [])].map(normalizeHeaderToken);
    for (const tk of tokens) {
      if (tk && !tokenToCol.has(tk)) {
        tokenToCol.set(tk, col);
      }
    }
  }

  headers.forEach((rawHeader, idx) => {
    const tk = normalizeHeaderToken(rawHeader);
    const col = tokenToCol.get(tk);
    if (col && !colIndexByKey.has(col.key)) {
      colIndexByKey.set(col.key, idx);
    }
  });

  const missingHeaders = spec.columns
    .filter((c) => c.required && !colIndexByKey.has(c.key))
    .map((c) => c.header);

  if (missingHeaders.length > 0) {
    return {
      ok: false,
      message: `Missing required template column(s): ${missingHeaders.join(', ')}. Download the latest Sample Template first.`,
      missing_headers: missingHeaders,
      summary: {
        total_rows: rows.length,
        valid_new_count: 0,
        duplicate_count: 0,
        error_count: rows.length || 1,
        ready_to_import_count: 0,
      },
      valid_rows: [],
      duplicate_rows: [],
      error_rows: [
        {
          rowNumber: 1,
          keyValue: 'HEADER',
          errors: [`Missing required columns: ${missingHeaders.join(', ')}`],
          rawRecord: {},
        },
      ],
      preview_rows: [],
    };
  }

  // Build fast lookup maps for active shop masters
  const resolvedMasterMaps = new Map();
  for (const [mKey, entries] of Object.entries(masterSets || {})) {
    const lookup = new Map();
    for (const entry of entries || []) {
      const code = String(entry?.code || '').trim();
      const label = String(entry?.label || '').trim();
      if (code) lookup.set(code.toLowerCase(), code);
      if (label) lookup.set(label.toLowerCase(), code || label);
    }
    resolvedMasterMaps.set(mKey, lookup);
  }

  const primaryExistingSet = new Set(
    Array.from(existingKeys?.primarySet || []).map((v) => String(v || '').toUpperCase().trim())
  );
  const clientExistingSet = new Set(
    Array.from(existingKeys?.clientCodeSet || []).map((v) => String(v || '').toUpperCase().trim())
  );
  const comboExistingSet = new Set(
    Array.from(existingKeys?.accountComboSet || []).map((v) => String(v || '').toUpperCase().trim())
  );

  const seenFilePrimary = new Set();
  const seenFileClientCodes = new Set();
  const seenFileAccountCombos = new Set();

  const validRows = [];
  const duplicateRows = [];
  const errorRows = [];
  const previewRows = [];

  for (let i = 0; i < rows.length; i += 1) {
    const rowObj = rows[i] || {};
    const rowNumber = Number(rowObj.rowNumber || i + 2);
    const cells = Array.isArray(rowObj.cells)
      ? rowObj.cells
      : spec.columns.map((c) => rowObj[c.key] ?? rowObj[c.header] ?? '');

    // Ignore completely empty rows
    if (!cells.some((c) => String(c ?? '').trim() !== '')) {
      continue;
    }

    const rawRecord = {};
    const normalized = {};
    const rowErrors = [];

    for (const col of spec.columns) {
      const colIdx = colIndexByKey.get(col.key);
      const rawVal = colIdx !== undefined ? String(cells[colIdx] ?? '').trim() : '';
      rawRecord[col.key] = rawVal;

      if (col.required && !rawVal) {
        rowErrors.push(`Missing required field '${col.header}'.`);
        continue;
      }

      if (!rawVal) {
        normalized[col.key] = null;
        continue;
      }

      // Type check
      if (col.type === 'number') {
        const cleaned = rawVal.replace(/,/g, '');
        const num = Number(cleaned);
        if (!Number.isFinite(num)) {
          rowErrors.push(`'${col.header}' must be a valid number (got '${rawVal}').`);
          continue;
        }
        if (col.min !== undefined && num < col.min) {
          rowErrors.push(`'${col.header}' must be >= ${col.min} (got ${num}).`);
          continue;
        }
        normalized[col.key] = num;
      } else if (col.type === 'integer') {
        const num = Number(rawVal);
        if (!Number.isInteger(num)) {
          rowErrors.push(`'${col.header}' must be a whole number (got '${rawVal}').`);
          continue;
        }
        if (col.min !== undefined && num < col.min) {
          rowErrors.push(`'${col.header}' must be >= ${col.min} (got ${num}).`);
          continue;
        }
        normalized[col.key] = num;
      } else if (col.type === 'boolean') {
        const parsedBool = parseBooleanToken(rawVal);
        if (!parsedBool.valid) {
          rowErrors.push(`'${col.header}' must be TRUE/FALSE or YES/NO (got '${rawVal}').`);
          continue;
        }
        normalized[col.key] = parsedBool.value;
      } else if (col.type === 'enum') {
        const matchedEnum = (col.enumValues || []).find(
          (v) => v.toLowerCase() === rawVal.toLowerCase()
        );
        if (!matchedEnum) {
          rowErrors.push(`'${col.header}' must be one of [${(col.enumValues || []).join(', ')}] (got '${rawVal}').`);
          continue;
        }
        normalized[col.key] = matchedEnum;
      } else if (col.type === 'email') {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawVal)) {
          rowErrors.push(`'${col.header}' is not a valid email ('${rawVal}').`);
          continue;
        }
        normalized[col.key] = rawVal.toLowerCase();
      } else if (col.type === 'gstin') {
        const up = rawVal.toUpperCase();
        if (!/^[0-9A-Z]{15}$/.test(up)) {
          rowErrors.push(`'${col.header}' must be a 15-character alphanumeric GSTIN (got '${rawVal}').`);
          continue;
        }
        normalized[col.key] = up;
      } else {
        normalized[col.key] = rawVal;
      }

      // Master value validation scoped to active shop's shop_masters
      if (col.masterRef && normalized[col.key] !== null && normalized[col.key] !== '') {
        const mKey = `${col.masterRef.moduleKey}:${col.masterRef.masterType}`;
        const mLookup = resolvedMasterMaps.get(mKey);
        if (mLookup && mLookup.size > 0) {
          const canonical = mLookup.get(String(normalized[col.key]).toLowerCase());
          if (!canonical) {
            rowErrors.push(
              `Invalid master '${normalized[col.key]}' in '${col.header}'. Must match an active '${col.masterRef.masterType}' master.`
            );
          } else {
            normalized[col.key] = canonical;
          }
        }
      }
    }

    // Optional cross-field client_code check for sku_bom & jewellery
    if (
      (spec.key === 'sku_bom' || spec.key === 'jewellery') &&
      normalized.assigned_client_code &&
      clientExistingSet.size > 0
    ) {
      const upClient = String(normalized.assigned_client_code).toUpperCase().trim();
      if (!clientExistingSet.has(upClient)) {
        rowErrors.push(`Assigned Client Code '${upClient}' was not found in active shop Client accounts.`);
      } else {
        normalized.assigned_client_code = upClient;
      }
    }

    // Key normalization & duplicate checks
    let keyValue = '';
    let isDbDuplicate = false;

    if (spec.key === 'accounts') {
      const accCode = normalized.account_code ? String(normalized.account_code).toUpperCase().trim() : '';
      const clCode = normalized.client_code ? String(normalized.client_code).toUpperCase().trim() : '';
      const accName = String(normalized.account_name || '').toUpperCase().trim();
      const accType = String(normalized.account_type || '').toUpperCase().trim();
      const comboKey = accName && accType ? `${accName}|${accType}` : '';

      if (accCode) normalized.account_code = accCode;
      if (clCode) normalized.client_code = clCode;
      keyValue = accCode || clCode || accName || `Row ${rowNumber}`;

      if (accCode) {
        if (seenFilePrimary.has(accCode)) {
          rowErrors.push(`Duplicate Account Code '${accCode}' inside uploaded file.`);
        } else {
          seenFilePrimary.add(accCode);
        }
        if (primaryExistingSet.has(accCode)) {
          isDbDuplicate = true;
        }
      }

      if (clCode) {
        if (seenFileClientCodes.has(clCode)) {
          rowErrors.push(`Duplicate Client Code '${clCode}' inside uploaded file.`);
        } else {
          seenFileClientCodes.add(clCode);
        }
        if (clientExistingSet.has(clCode)) {
          isDbDuplicate = true;
        }
      }

      if (!accCode && comboKey) {
        if (seenFileAccountCombos.has(comboKey)) {
          rowErrors.push(`Duplicate Account '${normalized.account_name}' (${accType}) inside uploaded file.`);
        } else {
          seenFileAccountCombos.add(comboKey);
        }
        if (comboExistingSet.has(comboKey)) {
          isDbDuplicate = true;
        }
      }
    } else {
      const upSku = normalized.sku ? String(normalized.sku).toUpperCase().trim() : '';
      if (upSku) normalized.sku = upSku;
      keyValue = upSku || `Row ${rowNumber}`;
      if (upSku) {
        if (seenFilePrimary.has(upSku)) {
          rowErrors.push(`Duplicate ${spec.uniqueKey.toUpperCase()} '${upSku}' inside uploaded file.`);
        } else {
          seenFilePrimary.add(upSku);
        }
        if (primaryExistingSet.has(upSku)) {
          isDbDuplicate = true;
        }
      }
    }

    if (rowErrors.length > 0) {
      const errEntry = {
        rowNumber,
        keyValue,
        errors: rowErrors,
        rawRecord,
      };
      errorRows.push(errEntry);
      if (previewRows.length < 100) {
        previewRows.push({
          rowNumber,
          keyValue,
          status: 'ERROR',
          errorMessages: rowErrors,
          record: rawRecord,
        });
      }
    } else if (isDbDuplicate) {
      const dupEntry = {
        rowNumber,
        keyValue,
        normalized,
        rawRecord,
      };
      duplicateRows.push(dupEntry);
      if (previewRows.length < 100) {
        previewRows.push({
          rowNumber,
          keyValue,
          status: 'DUPLICATE',
          errorMessages: ['Record already exists in this shop (choose Skip or Update on Commit).'],
          record: rawRecord,
        });
      }
    } else {
      const okEntry = {
        rowNumber,
        keyValue,
        normalized,
        rawRecord,
      };
      validRows.push(okEntry);
      if (previewRows.length < 100) {
        previewRows.push({
          rowNumber,
          keyValue,
          status: 'NEW',
          errorMessages: [],
          record: rawRecord,
        });
      }
    }
  }

  return {
    ok: errorRows.length === 0,
    message:
      errorRows.length === 0
        ? 'Validation passed cleanly.'
        : `${errorRows.length} row(s) have validation issues. Download error CSV or fix before committing.`,
    missing_headers: [],
    summary: {
      total_rows: validRows.length + duplicateRows.length + errorRows.length,
      valid_new_count: validRows.length,
      duplicate_count: duplicateRows.length,
      error_count: errorRows.length,
      ready_to_import_count: validRows.length,
    },
    valid_rows: validRows,
    duplicate_rows: duplicateRows,
    error_rows: errorRows,
    preview_rows: previewRows,
  };
};

export const buildErrorRowsCsvText = (moduleKey, errorRows = []) => {
  const spec = getMigrationModuleSpec(moduleKey);
  const cols = spec?.columns || [];
  const csvEsc = (v) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = ['Row Number', 'Key', 'Validation Errors', ...cols.map((c) => c.header)];
  const lines = [headers.map(csvEsc).join(',')];
  for (const er of errorRows) {
    const row = [
      er.rowNumber,
      er.keyValue,
      (er.errors || []).join(' | '),
      ...cols.map((c) => er.rawRecord?.[c.key] ?? ''),
    ];
    lines.push(row.map(csvEsc).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
};
