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
