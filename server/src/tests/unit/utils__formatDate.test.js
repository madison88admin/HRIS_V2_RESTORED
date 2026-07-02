/**
 * Property-based tests for the formatDate utility function.
 *
 * Validates: Requirements 9.1, 9.2, 9.4
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { formatDate } from '../../../utils/formatDate.js';

describe('formatDate', () => {
  it('Property 13: Date Format Output', () => {
    // **Validates: Requirements 9.1, 9.2, 9.4**
    //
    // Use `fc.date` to generate random dates (2000–2099); assert output matches
    // `/^[A-Z][a-z]{2}-\d{2}-\d{4}$/`; assert day portion is zero-padded.

    const property = fc.property(
      fc.date({
        min: new Date('2000-01-01'),
        max: new Date('2099-12-31'),
      }),
      (date) => {
        const result = formatDate(date);

        // Assert output matches the required regex:
        // ^[A-Z][a-z]{2}-\d{2}-\d{4}$
        // - Capital letter followed by 2 lowercase letters (month)
        // - Hyphen
        // - 2 digits (day)
        // - Hyphen
        // - 4 digits (year)
        const formatRegex = /^[A-Z][a-z]{2}-\d{2}-\d{4}$/;
        expect(result).toMatch(formatRegex);

        // Assert that the day portion (the \d{2} part) is exactly 2 digits (zero-padded)
        const parts = result.split('-');
        expect(parts).toHaveLength(3);
        const dayPortion = parts[1];
        expect(dayPortion).toHaveLength(2);
        expect(/^\d{2}$/.test(dayPortion)).toBe(true);

        // Verify the day is zero-padded by checking that it is always 2 digits
        // even for single-digit days (e.g., day 5 should be '05', not '5')
        const dayNumber = parseInt(dayPortion, 10);
        expect(dayNumber).toBeGreaterThanOrEqual(1);
        expect(dayNumber).toBeLessThanOrEqual(31);
        expect(dayPortion).toStrictEqual(String(dayNumber).padStart(2, '0'));
      }
    );

    // Run 200 examples to ensure robustness across the input space
    fc.assert(property, { numRuns: 200 });
  });
});
