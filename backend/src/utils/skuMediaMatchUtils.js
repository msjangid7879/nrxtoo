export const STANDARD_MEDIA_SUBFOLDERS = [
  'inventory/jewellery-sku',
  'inventory/stones',
  'inventory/metals-components',
  'inventory/tools-equipment',
  'designs/npd-cad',
  'production/qc-inspection',
  'employees/photos',
  'employees/documents',
  'accounts/kyc-documents',
  'branding/banners-logos',
];

export const SKU_MATCH_CATEGORY_FOLDERS = [
  'inventory/jewellery-sku',
  'inventory/stones',
  'inventory/metals-components',
  'inventory/tools-equipment',
];

export const MATCHABLE_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);

export const extractGoogleDriveFolderId = (rawInput = '') => {
  const s = String(rawInput || '').trim();
  if (!s) return '';
  // Match .../folders/<id>
  const folderMatch = s.match(/\/folders\/([a-zA-Z0-9_-]{8,})/);
  if (folderMatch && folderMatch[1]) return folderMatch[1];
  // Match ?id=<id> or &id=<id>
  const idMatch = s.match(/[?&]id=([a-zA-Z0-9_-]{8,})/);
  if (idMatch && idMatch[1]) return idMatch[1];
  // Bare folder ID
  if (/^[a-zA-Z0-9_-]{8,120}$/.test(s) && !s.includes('http')) {
    return s;
  }
  return '';
};

/**
 * Extract SKU and multi-image sequence order from filename:
 * - <SKU>.<ext>     -> primary (sortOrder: 0)
 * - <SKU>_1.<ext>   -> sortOrder: 1
 * - <SKU>_2.<ext>   -> sortOrder: 2
 * Returns primary parse plus fallback full-stem candidate if a SKU legitimately ends with _digits.
 */
export const parseSkuFilenameParts = (rawFilename = '') => {
  const baseName = String(rawFilename || '').split(/[\\/]/).pop().trim();
  if (!baseName) {
    return { valid: false, reason: 'Empty filename', ext: '', baseSku: '', sortOrder: 0, candidates: [] };
  }
  const lastDot = baseName.lastIndexOf('.');
  const rawExt = lastDot > 0 ? baseName.slice(lastDot + 1).toLowerCase() : '';
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  let stem = lastDot > 0 ? baseName.slice(0, lastDot).trim() : baseName.trim();

  // Strip NRXTOO stored_name timestamp-hex prefix when present (e.g. 1700000000000-ab12cd34-BGP-1120_1)
  stem = stem.replace(/^\d{13}-[a-f0-9]{8}-/i, '');

  if (!ext || !MATCHABLE_IMAGE_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      reason: `Non-image file type (.${ext || 'unknown'})`,
      ext,
      baseSku: '',
      sortOrder: 0,
      candidates: [],
    };
  }

  if (!stem) {
    return {
      valid: false,
      reason: 'Could not extract SKU from filename',
      ext,
      baseSku: '',
      sortOrder: 0,
      candidates: [],
    };
  }

  const candidates = [];
  const suffixMatch = stem.match(/^(.+)_([1-9]\d{0,3}|0)$/);
  if (suffixMatch && suffixMatch[1]) {
    const skuPart = suffixMatch[1].trim();
    const orderNum = parseInt(suffixMatch[2], 10);
    if (skuPart) {
      candidates.push({
        baseSku: skuPart,
        normalizedKey: skuPart.toUpperCase(),
        sortOrder: Number.isFinite(orderNum) ? orderNum : 0,
      });
    }
  }

  candidates.push({
    baseSku: stem,
    normalizedKey: stem.toUpperCase(),
    sortOrder: 0,
  });

  return {
    valid: true,
    reason: null,
    ext,
    baseSku: candidates[0].baseSku,
    sortOrder: candidates[0].sortOrder,
    candidates,
  };
};

export const matchFilenameToSkuMap = (filename = '', skuSetUpper = new Set()) => {
  const parsed = parseSkuFilenameParts(filename);
  if (!parsed.valid) {
    return { matched: false, reason: parsed.reason, ext: parsed.ext, sku: null, sortOrder: 0 };
  }
  for (const cand of parsed.candidates) {
    if (skuSetUpper.has(cand.normalizedKey)) {
      return {
        matched: true,
        reason: null,
        ext: parsed.ext,
        sku: cand.normalizedKey,
        sortOrder: cand.sortOrder,
      };
    }
  }
  return {
    matched: false,
    reason: `No matching SKU found for "${parsed.baseSku}" in shop SKU BOM or Inventory`,
    ext: parsed.ext,
    sku: null,
    sortOrder: parsed.sortOrder,
    parsedCandidate: parsed.baseSku,
  };
};

export const sortAndDedupeMatchedUrls = (matchedFiles = [], existingImages = []) => {
  const sorted = [...matchedFiles].sort((a, b) => {
    const oa = Number(a.sortOrder ?? 0);
    const ob = Number(b.sortOrder ?? 0);
    if (oa !== ob) return oa - ob;
    return String(a.originalName || '').localeCompare(String(b.originalName || ''));
  });

  const seen = new Set();
  const ordered = [];
  for (const item of sorted) {
    const u = String(item.publicUrl || '').trim();
    if (u && !seen.has(u)) {
      seen.add(u);
      ordered.push(u);
    }
  }
  for (const extra of existingImages || []) {
    const u = String(extra || '').trim();
    if (u && !seen.has(u)) {
      seen.add(u);
      ordered.push(u);
    }
  }
  return {
    primaryImage: ordered[0] || null,
    images: ordered,
    matchedCount: sorted.length,
  };
};
