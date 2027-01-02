export { formatWeight } from './designMasterHelpers.js';

export const MAX_REFERENCE_IMAGES = 3;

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

export const normalizeShareVisibilityMode = (mode) => {
  const clean = String(mode || 'FULL').trim().toUpperCase();
  if (clean === 'IMAGES_ONLY') return 'IMAGES_ONLY';
  if (clean === 'IMAGES_WEIGHTS_STONES' || clean === 'WEIGHTS_STONES') return 'IMAGES_WEIGHTS_STONES';
  if (clean === 'FULL' || clean === 'WITH_PRICING') return 'FULL';
  return 'FULL';
};

export const isCataloguePricingAllowed = (visibilityMode = 'FULL', item = null) => {
  if (normalizeShareVisibilityMode(visibilityMode) !== 'FULL') return false;
  if (!item) return true;
  return Number(item.selling_price || 0) > 0;
};

export const DESIGN_LIFECYCLE_STATUSES = [
  'IN_PROGRESS',
  'REWORK',
  'HOLD',
  'CANCELLED',
  'REJECTED',
  'SKU_BOM_PENDING',
  'ORDER_PENDING',
  'DONE',
];

export const DESIGN_LIFECYCLE_META = {
  IN_PROGRESS: { key: 'IN_PROGRESS', label: 'In Pipeline' },
  REWORK: { key: 'REWORK', label: 'Re-work / Changes' },
  HOLD: { key: 'HOLD', label: 'On Hold' },
  CANCELLED: { key: 'CANCELLED', label: 'Cancelled' },
  REJECTED: { key: 'REJECTED', label: 'Rejected' },
  SKU_BOM_PENDING: { key: 'SKU_BOM_PENDING', label: 'SKU_BOM_PENDING' },
  ORDER_PENDING: { key: 'ORDER_PENDING', label: 'ORDER_PENDING' },
  DONE: { key: 'DONE', label: 'DONE' },
};

export const computeDesignLifecycleStatus = (row = {}) => {
  if (!row || typeof row !== 'object') return 'IN_PROGRESS';
  const curStage = String(row.current_stage || '').trim().toUpperCase();
  const status = String(row.status || '').trim().toUpperCase();
  const npdStatus = String(row.npd_status || '').trim().toUpperCase();

  if (status === 'CANCELLED' || npdStatus === 'CANCELLED') {
    return 'CANCELLED';
  }
  if (status === 'HOLD' || npdStatus === 'HOLD') {
    return 'HOLD';
  }
  if (status === 'REJECTED' || npdStatus === 'REJECTED') {
    return 'REJECTED';
  }
  if (curStage === 'APPROVED' || status === 'APPROVED' || npdStatus === 'APPROVED') {
    const hasOrder = Boolean(row.linked_order_id || row.linked_order_no);
    if (hasOrder) return 'DONE';
    const hasSku = Boolean(row.resulting_sku_id || row.resulting_sku);
    if (hasSku) return 'ORDER_PENDING';
    return 'SKU_BOM_PENDING';
  }
  if (status === 'REWORK' || npdStatus === 'CHANGES_REQUESTED') {
    return 'REWORK';
  }
  return 'IN_PROGRESS';
};

export const ensureStoneCadStages = (stages = [], includeStone = true) => {
  const base = Array.isArray(stages) && stages.length > 0 ? [...stages] : ['CAD_DEPT', 'APPROVAL'];
  if (!includeStone || base.includes('STONE_DEPT')) return base;
  const cadIdx = base.indexOf('CAD_DEPT');
  if (cadIdx === -1) return ['STONE_DEPT', ...base];
  const next = [...base];
  next.splice(cadIdx, 0, 'STONE_DEPT');
  return next;
};

export const computeDesignPipelineStages = ({ request_type = 'NEW_INTERNAL', is_stone_based = false } = {}) => {
  const isVariation = String(request_type || '').toUpperCase() === 'VARIATION';
  const isStone = Boolean(is_stone_based);
  if (isVariation && isStone) return ['DESIGNER', 'STONE_DEPT', 'CAD_DEPT', 'APPROVAL'];
  if (isVariation && !isStone) return ['DESIGNER', 'CAD_DEPT', 'APPROVAL'];
  if (!isVariation && isStone) return ['STONE_DEPT', 'CAD_DEPT', 'APPROVAL'];
  return ['CAD_DEPT', 'APPROVAL'];
};

export const getNextDesignStage = (stages = [], currentStage = '') => {
  const list = Array.isArray(stages) && stages.length > 0 ? stages : ['CAD_DEPT', 'APPROVAL'];
  const idx = list.indexOf(String(currentStage || '').toUpperCase());
  if (idx === -1) return list[0];
  if (idx + 1 < list.length) return list[idx + 1];
  return null;
};

export const buildBomDraftFromDesignRequest = (req = {}) => {
  const baseCode = String(req.request_no || 'DES').replace(/[^a-zA-Z0-9-]/g, '').toUpperCase();
  const suggestedSku = req.resulting_sku
    ? req.resulting_sku
    : req.base_sku
    ? `${req.base_sku}-${baseCode}`
    : `JWL-${baseCode}`;

  const renderList = Array.isArray(req.render_images) ? req.render_images.filter(Boolean) : [];
  const refList = (Array.isArray(req.reference_images) ? req.reference_images.filter(Boolean) : []).slice(
    0,
    MAX_REFERENCE_IMAGES
  );
  const mergedImages = Array.from(new Set([...renderList, ...refList]));

  const stoneBom = (Array.isArray(req.stone_specs) ? req.stone_specs : []).map((st) => {
    const pcs = Number(st.pcs || 0);
    const wtPer = Number(st.wt_per_pcs || 0);
    const totalCt =
      st.total_ct !== undefined && st.total_ct !== null && st.total_ct !== ''
        ? Number(st.total_ct)
        : Math.round((pcs * wtPer + Number.EPSILON) * 1000) / 1000;
    return {
      stone_sku: st.stone_sku || st.stone_type || 'Diamond',
      stone_type: st.stone_type || 'Diamond',
      shape: st.shape || '',
      quality: st.quality || '',
      color: st.color || '',
      size: st.size || '',
      pcs: pcs || 0,
      wt_per_pcs: wtPer || 0,
      total_ct: totalCt || 0,
      setting_type: st.setting_type || '',
      setting_rate: 0,
      remarks: st.notes || '',
    };
  });

  const isClientReq = req.request_type === 'NEW_CLIENT' || Boolean(req.client_id || req.client_code);

  return {
    sku: suggestedSku,
    item_name: req.title || suggestedSku,
    design_no: req.request_no || '',
    category: req.category || 'Jewellery',
    metal: req.metal || 'Gold',
    fineness: req.fineness || '22K (916)',
    color: req.color || 'Yellow',
    size: req.size || '',
    gross_wt: req.target_gross_wt ? String(req.target_gross_wt) : '',
    net_wt: req.target_net_wt ? String(req.target_net_wt) : '',
    images: mergedImages,
    cad_files: Array.isArray(req.cad_files) ? req.cad_files : [],
    stone_bom: stoneBom,
    is_public: isClientReq ? false : true,
    assigned_client_id: req.client_id ? String(req.client_id) : '',
    assigned_client_code: req.client_code || '',
    assigned_client_name: req.client_name || '',
    source_design_request_id: req.id || null,
  };
};
