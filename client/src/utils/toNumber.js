/**
 * Converts a value to a finite number, or returns null if not possible.
 * @param {*} value
 * @returns {number|null}
 */
export function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Returns the first finite number from an array of values, or null if none found.
 * @param {Array} values
 * @returns {number|null}
 */
export function firstNumeric(values) {
  if (!Array.isArray(values)) return null;
  for (const v of values) {
    const n = toNumber(v);
    if (n !== null) return n;
  }
  return null;
}
