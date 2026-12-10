import { sendError } from "../utils/errors.js";

const formatZodIssues = (issues) => {
  const fields = {};
  for (const issue of issues) {
    const path = issue.path?.length ? issue.path.join(".") : "_root";
    if (!fields[path]) {
      fields[path] = issue.message;
    }
  }
  return fields;
};

/**
 * Validate req.body, req.query, and/or req.params using Zod schemas.
 * Attaches parsed values to req.validated.{body,query,params} and updates req.body/params.
 */
export const validate = ({ body, query, params } = {}) => (req, res, next) => {
  req.validated = {};

  if (params) {
    const parsed = params.safeParse(req.params);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Invalid route parameters.",
        formatZodIssues(parsed.error.issues)
      );
    }
    req.validated.params = parsed.data;
    req.params = parsed.data;
  }

  if (query) {
    const parsed = query.safeParse(req.query);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Invalid query parameters.",
        formatZodIssues(parsed.error.issues)
      );
    }
    req.validated.query = parsed.data;
  }

  if (body) {
    const parsed = body.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Invalid request payload.",
        formatZodIssues(parsed.error.issues)
      );
    }
    req.validated.body = parsed.data;
    req.body = parsed.data;
  }

  return next();
};
