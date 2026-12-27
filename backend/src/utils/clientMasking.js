import { checkClientNameReveal } from '../config/modulePermissionsConfig.js';

export const isClientPiiAuthorized = (user) => checkClientNameReveal({ user });

export const maskClientNameForRole = (row, canSeeNames) => {
  if (!row) return row;
  if (canSeeNames) return row;
  const codeFallback =
    row.client_code ||
    row.assigned_client_code ||
    (row.order_type === 'Stock' ? 'Stock' : 'Client Order');
  return {
    ...row,
    ...(Object.prototype.hasOwnProperty.call(row, 'client_name')
      ? { client_name: codeFallback }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(row, 'assigned_client_name')
      ? { assigned_client_name: row.assigned_client_code ? row.assigned_client_code : null }
      : {}),
  };
};
