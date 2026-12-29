export const DEFAULT_TRANSFER_LOCATIONS = [
  { id: 'MAIN_VAULT', label: 'Main Vault' },
  { id: 'SHOWROOM', label: 'Showroom' },
  { id: 'SAFE', label: 'Safe' },
  { id: 'EXHIBITION', label: 'Exhibition' },
];

export const normalizeLocationCode = (val) => {
  const clean = String(val ?? '').toUpperCase().trim();
  return clean || 'MAIN_VAULT';
};

export const getLocationLabel = (code, locationOptions = DEFAULT_TRANSFER_LOCATIONS) => {
  const clean = normalizeLocationCode(code);
  const found = (locationOptions || []).find(
    (loc) => String(loc?.id || loc?.code || '').toUpperCase().trim() === clean
  );
  if (found?.label) return found.label;
  return clean
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

export const getItemTransferState = (item) => {
  if (!item || typeof item !== 'object') {
    return {
      fromLocation: '',
      totalStock: 0,
      reservedQty: 0,
      availableBalance: 0,
    };
  }
  const fromLocation = normalizeLocationCode(item.vault_location || 'MAIN_VAULT');
  const totalStock = Number(item.current_stock || 0);
  const reservedQty = Math.max(0, Number(item.approval_reserved_qty || 0));
  const availableBalance = Math.max(0, Number((totalStock - reservedQty).toFixed(3)));
  return {
    fromLocation,
    totalStock,
    reservedQty,
    availableBalance,
  };
};

export const validateLocationTransferRequest = ({
  item,
  requestedFromLocation = null,
  toLocation = '',
  qty = 0,
  validLocationCodes = null,
}) => {
  if (!item || typeof item !== 'object') {
    return {
      ok: false,
      statusCode: 404,
      code: 'ITEM_NOT_FOUND',
      message: 'Item not found for this shop.',
    };
  }

  const { fromLocation: actualFrom, totalStock, reservedQty, availableBalance } = getItemTransferState(item);
  const reqFrom =
    requestedFromLocation !== undefined &&
    requestedFromLocation !== null &&
    String(requestedFromLocation).trim() !== ''
      ? String(requestedFromLocation).toUpperCase().trim()
      : null;
  const cleanTo = String(toLocation || '').toUpperCase().trim();

  if (validLocationCodes instanceof Set) {
    if (!validLocationCodes.has(actualFrom)) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_SOURCE_LOCATION',
        message: `Item source location '${actualFrom}' is not an active shop location.`,
      };
    }
    if (reqFrom && !validLocationCodes.has(reqFrom)) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_SOURCE_LOCATION',
        message: `Invalid source location '${reqFrom}'.`,
      };
    }
    if (!cleanTo || !validLocationCodes.has(cleanTo)) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_DESTINATION_LOCATION',
        message: 'Valid destination location (To) is required.',
      };
    }
  } else if (!cleanTo) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_DESTINATION_LOCATION',
      message: 'Destination location (To) is required.',
    };
  }

  if (reqFrom && reqFrom !== actualFrom) {
    return {
      ok: false,
      statusCode: 409,
      code: 'SOURCE_LOCATION_MISMATCH',
      message: `Source location mismatch: '${item.name || item.sku}' is currently at '${actualFrom}', not '${reqFrom}'. Items can only transfer out of their current location.`,
    };
  }

  if (cleanTo === actualFrom) {
    return {
      ok: false,
      statusCode: 400,
      code: 'SAME_LOCATION_TRANSFER',
      message: `Destination location ('${cleanTo}') cannot be the same as current location ('${actualFrom}').`,
    };
  }

  const numQty = Number(qty);
  if (!Number.isFinite(numQty) || numQty <= 0) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_QUANTITY',
      message: 'Transfer quantity must be greater than zero.',
    };
  }

  if (availableBalance <= 0) {
    return {
      ok: false,
      statusCode: 409,
      code: 'INSUFFICIENT_LOCATION_BALANCE',
      message: `No transferable stock available at '${actualFrom}' (on hand: ${totalStock}${reservedQty > 0 ? `, reserved on approval: ${reservedQty}` : ''}).`,
    };
  }

  if (numQty > availableBalance + 0.0001) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INSUFFICIENT_LOCATION_BALANCE',
      message: `Transfer qty (${numQty}) exceeds available balance (${availableBalance}) at '${actualFrom}'.`,
    };
  }

  return {
    ok: true,
    actualFrom,
    toLocation: cleanTo,
    qty: Number(numQty.toFixed(3)),
    availableBalance,
  };
};
