/**
 * Send a consistent API error payload: { error: { code, message, fields? } }
 */
export const sendError = (res, status, code, message, fields = undefined) => {
  const error = { code, message };
  if (fields && Object.keys(fields).length > 0) {
    error.fields = fields;
  }
  return res.status(status).json({ error });
};

/**
 * Wrap Express 4 async route handlers so rejected promises forward to Express error middleware.
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
