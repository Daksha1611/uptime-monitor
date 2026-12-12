import mongoose from 'mongoose';
import { HttpError } from '../utils/httpError.js';

/**
 * Validates req[source] against a zod schema and replaces it with the parsed
 * (trimmed, coerced, unknown-keys-stripped) value.
 */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({
      field: i.path.join('.') || source,
      message: i.message,
    }));
    return next(new HttpError(400, 'Validation failed', details));
  }
  if (source === 'query') {
    // req.query is a getter in Express 5, so store parsed values separately.
    req.validatedQuery = result.data;
  } else {
    req[source] = result.data;
  }
  return next();
};

/** Rejects malformed :id params with 400 instead of letting Mongoose throw. */
export function validateObjectId(param = 'id') {
  return (req, _res, next) => {
    if (!mongoose.isValidObjectId(req.params[param])) {
      return next(new HttpError(400, `Invalid ${param}`));
    }
    return next();
  };
}
