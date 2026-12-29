import { isCataloguePricingAllowed, normalizeShareVisibilityMode } from './designPipelineHelpers.js';

export const canOrderCatalogueItem = (visibilityMode = 'FULL', item = null) =>
  isCataloguePricingAllowed(visibilityMode, item);

export const getCatalogueModeBadgeLabel = (visibilityMode = 'FULL') => {
  const mode = normalizeShareVisibilityMode(visibilityMode);
  if (mode === 'IMAGES_ONLY') return 'Images Only';
  if (mode === 'IMAGES_WEIGHTS_STONES') return 'Weights & Stones';
  return 'With Pricing';
};

export const buildCatalogueCartEntry = (item = {}, catalogue = {}, quantity = 1) => ({
  item_id: item.inventory_item_id || item.id,
  sku_bom_id: item.id || null,
  sku: item.sku || '',
  name: item.item_name || item.sku || 'Jewellery Piece',
  quantity: Math.max(1, Number(quantity || 1)),
  selected_variant: catalogue?.title ? `Catalogue: ${catalogue.title}` : '',
  catalogue_id: catalogue?.id || null,
  source_catalogue_token: catalogue?.token || null,
  catalogue_title: catalogue?.title || null,
});

export const buildCatalogueQuotePayload = ({
  item = {},
  catalogue = {},
  customer = null,
  message = '',
  subject = '',
} = {}) => {
  const skuLabel = item?.sku ? ` (${item.sku})` : '';
  const itemName = item?.item_name || item?.sku || 'Curated Piece';
  const defaultMsg = `Requesting pricing / quote & customization details for ${itemName}${skuLabel} from "${catalogue?.title || 'Private Selection'}".`;
  return {
    customer_id: customer?.id || null,
    customer_name: customer?.full_name || '',
    email: customer?.email || '',
    phone: customer?.phone || customer?.client_code || 'Portal Client',
    item_id: item?.inventory_item_id || null,
    sku_bom_id: item?.id || null,
    sku: item?.sku || '',
    catalogue_id: catalogue?.id || null,
    source_catalogue_token: catalogue?.token || null,
    catalogue_title: catalogue?.title || null,
    subject: subject || `Quote Request: ${item?.sku || itemName}`,
    message: String(message || '').trim() || defaultMsg,
    reference_image: Array.isArray(item?.images) && item.images[0] ? item.images[0] : '',
  };
};

export const buildCatalogueDirectOrderPayload = ({
  item = {},
  catalogue = {},
  notes = '',
  quantity = 1,
} = {}) => ({
  direct_items: [
    {
      item_id: item?.inventory_item_id || item?.id,
      sku_bom_id: item?.id || null,
      sku: item?.sku || '',
      quantity: Math.max(1, Number(quantity || 1)),
      selected_variant: catalogue?.title ? `Catalogue: ${catalogue.title}` : '',
    },
  ],
  catalogue_id: catalogue?.id || null,
  source_catalogue_token: catalogue?.token || null,
  catalogue_token: catalogue?.token || null,
  notes: String(notes || '').trim(),
});
