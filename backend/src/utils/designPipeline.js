/**
 * Shared Pure Helpers for NRXTOO Design Master Pipeline & Catalogue Visibility
 */

export const DESIGN_REQUEST_TYPES = [
  { key: 'NEW_INTERNAL', label: 'New Design (Internal)' },
  { key: 'NEW_CLIENT', label: 'New Design (Client Request)' },
  { key: 'VARIATION', label: 'Variation on Existing Design' },
];

export const DESIGN_STAGE_META = {
  DESIGNER: { key: 'DESIGNER', label: 'Designer', short: 'Designer' },
  STONE_DEPT: { key: 'STONE_DEPT', label: 'Stone Dept', short: 'Stone Dept' },
  CAD_DEPT: { key: 'CAD_DEPT', label: 'CAD Dept', short: 'CAD Dept' },
  APPROVAL: { key: 'APPROVAL', label: 'Approval', short: 'Approval' },
  APPROVED: { key: 'APPROVED', label: 'Approved (BOM Ready)', short: 'Approved' },
};

export const SHARE_VISIBILITY_MODES = [
  {
    key: 'IMAGES_ONLY',
    label: 'Images Only',
    description: 'Show product photos only — hide weights, stone specs, and pricing.',
  },
  {
    key: 'IMAGES_WEIGHTS_STONES',
    label: 'Images + Weights & Stone Details',
    description: 'Show Gross/Net Wt, Metal/Purity & Stone/Diamond cts/pcs — hide pricing.',
  },
  {
    key: 'FULL',
    label: 'Images + Weights + Pricing',
    description: 'Show full public specs, stone breakdown, and selling price.',
  },
];

export const VALID_SHARE_VISIBILITY_SET = new Set(SHARE_VISIBILITY_MODES.map((m) => m.key));

const SHARE_VISIBILITY_ALIASES = {
  IMAGES_ONLY: 'IMAGES_ONLY',
  IMAGES_WEIGHTS_STONES: 'IMAGES_WEIGHTS_STONES',
  WEIGHTS_STONES: 'IMAGES_WEIGHTS_STONES',
  FULL: 'FULL',
  WITH_PRICING: 'FULL',
};

export const normalizeShareVisibilityMode = (mode) => {
  const clean = String(mode || 'FULL').trim().toUpperCase();
  if (SHARE_VISIBILITY_ALIASES[clean]) return SHARE_VISIBILITY_ALIASES[clean];
  return VALID_SHARE_VISIBILITY_SET.has(clean) ? clean : 'FULL';
};

export const CAD_FILE_EXTENSIONS = new Set(['3dm', 'stl', 'obj', 'pdf']);
export const MAX_REFERENCE_IMAGES = 3;

/**
 * Compute exact stage sequence for a Design Request:
 * - Variation + Stone-Based:       DESIGNER -> STONE_DEPT -> CAD_DEPT -> APPROVAL
 * - Variation (Non-Stone):         DESIGNER -> CAD_DEPT -> APPROVAL
 * - Non-Variation + Stone-Based:   STONE_DEPT -> CAD_DEPT -> APPROVAL
 * - Non-Variation (Non-Stone):     CAD_DEPT -> APPROVAL
 */
export const computeDesignPipelineStages = ({ request_type = 'NEW_INTERNAL', is_stone_based = false } = {}) => {
  const isVariation = String(request_type || '').toUpperCase() === 'VARIATION';
  const isStone = Boolean(is_stone_based);

  if (isVariation && isStone) {
    return ['DESIGNER', 'STONE_DEPT', 'CAD_DEPT', 'APPROVAL'];
  }
  if (isVariation && !isStone) {
    return ['DESIGNER', 'CAD_DEPT', 'APPROVAL'];
  }
  if (!isVariation && isStone) {
    return ['STONE_DEPT', 'CAD_DEPT', 'APPROVAL'];
  }
  return ['CAD_DEPT', 'APPROVAL'];
};

export const getNextDesignStage = (stages = [], currentStage = '') => {
  const list = Array.isArray(stages) && stages.length > 0 ? stages : ['CAD_DEPT', 'APPROVAL'];
  const idx = list.indexOf(String(currentStage || '').toUpperCase());
  if (idx === -1) return list[0];
  if (idx + 1 < list.length) return list[idx + 1];
  return null;
};

/**
 * Extract safe, cost-free public stone summary from raw stone_bom rows.
 * Never exposes internal setting_rate or cost pricing.
 */
export const formatPublicStoneSummary = (stoneBom = []) => {
  const rows = Array.isArray(stoneBom) ? stoneBom : [];
  let totalStonePcs = 0;
  let totalDiamondCt = 0;
  let totalGemstoneCt = 0;

  const stoneDetails = rows
    .filter((st) => st && (st.stone_sku || st.stone_type || st.stone_name || st.shape || st.pcs || st.total_ct))
    .map((st) => {
      const pcs = Number(st.pcs || 0);
      const totalCt = Number(
        st.total_ct !== undefined && st.total_ct !== '' && st.total_ct !== null
          ? st.total_ct
          : pcs * Number(st.wt_per_pcs || 0)
      );
      const nameStr = String(st.stone_type || st.stone_sku || st.stone_name || 'Stone').trim();
      const isDiamond = /diam|dia\b/i.test(nameStr);
      totalStonePcs += Number.isFinite(pcs) ? pcs : 0;
      if (isDiamond) {
        totalDiamondCt += Number.isFinite(totalCt) ? totalCt : 0;
      } else {
        totalGemstoneCt += Number.isFinite(totalCt) ? totalCt : 0;
      }
      return {
        stone_type: nameStr,
        shape: String(st.shape || '').trim(),
        quality: String(st.quality || '').trim(),
        color: String(st.color || '').trim(),
        size: String(st.size || '').trim(),
        pcs: Number.isFinite(pcs) ? pcs : 0,
        total_ct: Math.round(((Number.isFinite(totalCt) ? totalCt : 0) + Number.EPSILON) * 1000) / 1000,
      };
    });

  return {
    stone_details: stoneDetails,
    total_stone_pcs: Math.round(totalStonePcs),
    total_diamond_ct: Math.round((totalDiamondCt + Number.EPSILON) * 1000) / 1000,
    total_gemstone_ct: Math.round((totalGemstoneCt + Number.EPSILON) * 1000) / 1000,
  };
};

/**
 * Strictly sanitize a public shared catalogue item according to `visibilityMode`.
 * Enforced server-side so hidden weights, stone specs, or prices are omitted from API payloads.
 */
export const sanitizeSharedCatalogueItem = (item = {}, visibilityMode = 'FULL') => {
  const mode = normalizeShareVisibilityMode(visibilityMode);
  const stoneSummary =
    Array.isArray(item.stone_details)
      ? {
          stone_details: item.stone_details,
          total_stone_pcs: Number(item.total_stone_pcs || 0),
          total_diamond_ct: Number(item.total_diamond_ct || 0),
          total_gemstone_ct: Number(item.total_gemstone_ct || 0),
        }
      : formatPublicStoneSummary(item.stone_bom || []);

  const base = {
    id: item.id,
    sku: item.sku,
    design_no: item.design_no || '',
    item_name: item.item_name || item.sku,
    category: item.category || 'Jewellery',
    collection: item.collection || '',
    stock_status: item.stock_status || 'MADE_TO_ORDER',
    in_stock: Number(item.current_stock || 0) > 0 || Boolean(item.in_stock),
    images: Array.isArray(item.images) ? item.images.filter(Boolean) : [],
  };

  if (mode === 'IMAGES_ONLY') {
    return base;
  }

  const withSpecs = {
    ...base,
    metal: item.metal || '',
    fineness: item.fineness || '',
    color: item.color || '',
    size: item.size || '',
    gross_wt: Number(item.gross_wt || 0),
    net_wt: Number(item.net_wt || 0),
    stone_details: stoneSummary.stone_details,
    total_stone_pcs: stoneSummary.total_stone_pcs,
    total_diamond_ct: stoneSummary.total_diamond_ct,
    total_gemstone_ct: stoneSummary.total_gemstone_ct,
  };

  if (mode === 'IMAGES_WEIGHTS_STONES') {
    return withSpecs;
  }

  return {
    ...withSpecs,
    selling_price: Number(item.selling_price || 0),
  };
};
