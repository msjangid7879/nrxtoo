export const errorHandler = (err, _req, res, _next) => {
  console.error('[Unhandled Error]:', err);

  const statusCode = err?.statusCode || 500;
  const isPgError = Boolean(
    err &&
      typeof err === 'object' &&
      (err.routine ||
        err.position !== undefined ||
        err.severity ||
        /^[0-9A-Z]{5}$/.test(String(err.code || '')))
  );
  const message = isPgError
    ? 'Database request failed. Please try again.'
    : statusCode >= 500
    ? 'Internal Server Error'
    : err?.message || 'Request failed';

  res.status(statusCode).json({
    success: false,
    message,
  });
};
