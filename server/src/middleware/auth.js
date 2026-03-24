import jwt from 'jsonwebtoken';
import TokenBlacklist from '../modules/auth/tokenBlacklist.model.js';
import { logger } from '../utils/logger.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

// Verify JWT token from Authorization header.
export const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return next(createError(401, 'No token provided'));
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Backward compatibility: old tokens may not have jti.
    if (decoded?.jti) {
      try {
        const revoked = await TokenBlacklist.findOne({ jti: decoded.jti })
          .select('_id')
          .lean();

        if (revoked) {
          return next(createError(401, 'Session expired. Please log in again.'));
        }
      } catch (blacklistQueryError) {
        // Fail open to avoid auth outages due to transient DB issues.
        logger.error(`Token blacklist check failed: ${blacklistQueryError.message}`);
      }
    }

    req.user = decoded; // { id, role, email }
    next();
  } catch (err) {
    next(createError(403, 'Invalid or expired token'));
  }
};

// Role-based access control (use after verifyToken).
// Can be called as: requireRole('admin', 'super-admin') or requireRole(['admin', 'super-admin']).
export const requireRole = (...rolesArg) => (req, res, next) => {
  let roles = rolesArg;
  if (Array.isArray(rolesArg[0])) {
    roles = rolesArg[0];
  }

  if (!req.user || !roles.includes(req.user.role)) {
    return next(createError(403, 'Forbidden: insufficient role'));
  }
  next();
};

// Optional token verification (doesn't fail if no token, but parses it if present)
export const optionalToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = decoded;
    } catch (err) {
      // Token invalid but we don't fail, just continue as unauthenticated
    }
  }
  next();
};
