/**
 * Property-based tests for the formatDate utility function.
 *
 * **Validates: Requirements 9.1, 9.2, 9.4**
 *
 * These tests use fast-check to generate random dates and verify that:
 * 1. Output always matches the format MMM-DD-YYYY (e.g., Jun-15-2026)
 * 2. The day portion is always zero-padded to 2 digits
 * 3. The function consistently formats dates in the specified range (2000–2099)
 */

import { describe, it } from 'vitest';
import fc from 'fast-check';
import { formatDate } from '../../../utils/formatDate.js';

describe('formatDate — Property 13 (Date Format Output)', () => {
  it('should produce output matching /^[A-Z][a-z]{2}-\\d{2}-\\d{4}$/ for dates 2000–2099', () => {
    const dateArbitrary = fc.date({
      min: new Date(2000, 0, 1),
      max: new Date(2099, 11, 31),
    });

    fc.assert(
      fc.property(dateArbitrary, (date) => {
        const result = formatDate(date);

        // Pattern breakdown:
        // ^[A-Z] — first character is uppercase (e.g., J, F, M, A, etc.)
        // [a-z]{2} — next 2 chars are lowercase (e.g., un, eb, ar)
        // - — literal hyphen
        // \d{2} — exactly 2 digits for day (zero-padded, e.g., 05, 15)
        // - — literal hyphen
        // \d{4}$ — exactly 4 digits for year
        const formatPattern = /^[A-Z][a-z]{2}-\d{2}-\d{4}$/;
        return formatPattern.test(result);
      }),
      { numRuns: 200 }
    );
  });

  it('should always zero-pad the day portion to 2 digits', () => {
    const dateArbitrary = fc.date({
      min: new Date(2000, 0, 1),
      max: new Date(2099, 11, 31),
    });

    fc.assert(
      fc.property(dateArbitrary, (date) => {
        const result = formatDate(date);

        // Extract day portion (middle part between hyphens)
        const parts = result.split('-');
        const dayPart = parts[1];

        // Day must be exactly 2 digits (0–31)
        // Check: must be numeric and have length 2
        return /^\d{2}$/.test(dayPart) && parseInt(dayPart, 10) >= 1 && parseInt(dayPart, 10) <= 31;
      }),
      { numRuns: 200 }
    );
  });

  it('should have a month abbreviation starting with uppercase and followed by lowercase', () => {
    const dateArbitrary = fc.date({
      min: new Date(2000, 0, 1),
      max: new Date(2099, 11, 31),
    });

    fc.assert(
      fc.property(dateArbitrary, (date) => {
        const result = formatDate(date);

        // Extract month portion (first part before first hyphen)
        const monthPart = result.split('-')[0];

        // Month must be 3 letters: first uppercase, next 2 lowercase
        return /^[A-Z][a-z]{2}$/.test(monthPart);
      }),
      { numRuns: 200 }
    );
  });

  it('should format the year as exactly 4 digits', () => {
    const dateArbitrary = fc.date({
      min: new Date(2000, 0, 1),
      max: new Date(2099, 11, 31),
    });

    fc.assert(
      fc.property(dateArbitrary, (date) => {
        const result = formatDate(date);

        // Extract year portion (last part after second hyphen)
        const yearPart = result.split('-')[2];

        // Year must be 4 digits and between 2000 and 2099
        const year = parseInt(yearPart, 10);
        return /^\d{4}$/.test(yearPart) && year >= 2000 && year <= 2099;
      }),
      { numRuns: 200 }
    );
  });
});
