import { logger } from '../utils/logger.js';

/**
 * Global error handler middleware — maps Mongoose and JWT errors to safe client messages
 * Place this as the LAST app.use() in server.js, after all routes and 404 handler
 *
 * Handles:
 * - MongoDB duplicate key (code 11000): 409 Conflict
 * - Mongoose CastError (invalid ObjectId): 400 Bad Request
 * - Mongoose ValidationError (required fields): 400 Bad Request
 * - JWT errors (JsonWebTokenError, TokenExpiredError): 401 Unauthorized
 * - Generic unhandled errors: 500 Internal Server Error
 */
export const globalErrorHandler = (err, req, res, next) => {
  // Log full error internally (never expose to client)
  logger.error(`[${err.name}] ${err.message}`, {
    stack: err.stack,
    path: req.path,
    method: req.method,
    userId: req.user?.id,
  });

  let status = 500;
  let clientMessage = 'An unexpected error occurred. Please try again.';

  // 1. MongoDB Duplicate Key (code 11000)
  if (err.code === 11000) {
    status = 409;
    clientMessage = 'A record with this value already exists';
  }

  // 2. Mongoose CastError (invalid ObjectId)
  else if (err.name === 'CastError') {
    status = 400;
    clientMessage = 'Invalid ID format';
  }

  // 3. Mongoose ValidationError (required fields missing or invalid)
  else if (err.name === 'ValidationError') {
    status = 400;
    clientMessage = err.message || 'Required fields are missing or invalid';
  }

  // 4. JWT Errors
  else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    status = 401;
    clientMessage = 'Session expired. Please log in again.';
  }

  // 5. Custom error with explicit status code
  else if (err.statusCode || err.status) {
    status = err.statusCode || err.status;
    clientMessage = err.message || clientMessage;
  }

  // Send safe response to client (never expose stack, field names, or internal details)
  res.status(status).json({ message: clientMessage });
};
