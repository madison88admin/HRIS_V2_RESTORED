/**
 * Shared database utility helpers.
 *
 * Centralises detection logic so duplicate-key error handling
 * is defined once and imported consistently everywhere it is needed.
 */

/**
 * Returns true if err is a MongoDB duplicate-key error (E11000).
 *
 * @param {unknown} err
 * @returns {boolean}
 */
export function isDuplicateKeyError(err) {
  return err?.code === 11000;
}

/**
 * Retries an async operation on Mongoose VersionError.
 * fn must re-fetch the document on each call so each retry picks
 * up the winning writer's version.
 *
 * @param {() => Promise<any>} fn - async operation to retry
 * @param {number} maxAttempts - maximum number of attempts (default 3)
 * @returns {Promise<any>}
 */
export async function withOptimisticRetry(fn, maxAttempts = 3) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (err.name === 'VersionError' && attempt < maxAttempts) continue;
      throw err;
    }
  }
}
