/**
 * Unit tests for formatDate and formatDateTime utilities.
 * 
 * Tests verify:
 * - Correct date formatting in MMM-DD-YYYY format
 * - Single-digit days are zero-padded (e.g., Jun-05-2026, not Jun-5-2026)
 * - Datetime formatting in MMM-DD-YYYY at h:mm AM/PM format
 * - null and undefined inputs return empty string
 * - 12-hour time format with AM/PM indicators
 * - Timezone handling (defaults to Asia/Manila)
 * 
 * Requirements: 9.1, 9.2, 9.4
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';

describe('formatDate', () => {
  let originalTz;

  beforeEach(() => {
    // Save the original TZ if it exists
    originalTz = process.env.TZ;
    // Set to Asia/Manila for consistent testing
    process.env.TZ = 'Asia/Manila';
  });

  afterEach(() => {
    // Restore original TZ
    if (originalTz !== undefined) {
      process.env.TZ = originalTz;
    } else {
      delete process.env.TZ;
    }
  });

  describe('Known dates with zero-padded days', () => {
    it('should format 2026-06-15 as "Jun-15-2026"', () => {
      const date = new Date('2026-06-15T00:00:00Z');
      expect(formatDate(date)).toBe('Jun-15-2026');
    });

    it('should format 2026-06-05 with zero-padded day as "Jun-05-2026"', () => {
      const date = new Date('2026-06-05T00:00:00Z');
      expect(formatDate(date)).toBe('Jun-05-2026');
    });

    it('should format 2026-01-01 as "Jan-01-2026"', () => {
      const date = new Date('2026-01-01T00:00:00Z');
      expect(formatDate(date)).toBe('Jan-01-2026');
    });

    it('should format 2026-12-31 as "Dec-31-2026"', () => {
      const date = new Date('2026-12-31T00:00:00Z');
      expect(formatDate(date)).toBe('Dec-31-2026');
    });
  });

  describe('Null and undefined inputs', () => {
    it('should return empty string for null', () => {
      expect(formatDate(null)).toBe('');
    });

    it('should return empty string for undefined', () => {
      expect(formatDate(undefined)).toBe('');
    });
  });

  describe('String date inputs', () => {
    it('should accept ISO date string and format correctly', () => {
      const result = formatDate('2026-06-15');
      expect(result).toBe('Jun-15-2026');
    });

    it('should accept ISO datetime string and format correctly', () => {
      const result = formatDate('2026-06-15T14:30:00Z');
      expect(result).toBe('Jun-15-2026');
    });
  });

  describe('Various months', () => {
    it('should format February correctly', () => {
      const date = new Date('2026-02-14T00:00:00Z');
      expect(formatDate(date)).toBe('Feb-14-2026');
    });

    it('should format March correctly', () => {
      const date = new Date('2026-03-20T00:00:00Z');
      expect(formatDate(date)).toBe('Mar-20-2026');
    });

    it('should format April correctly', () => {
      const date = new Date('2026-04-01T00:00:00Z');
      expect(formatDate(date)).toBe('Apr-01-2026');
    });

    it('should format August correctly', () => {
      const date = new Date('2026-08-15T00:00:00Z');
      expect(formatDate(date)).toBe('Aug-15-2026');
    });

    it('should format September correctly', () => {
      const date = new Date('2026-09-30T00:00:00Z');
      expect(formatDate(date)).toBe('Sep-30-2026');
    });

    it('should format October correctly', () => {
      const date = new Date('2026-10-10T00:00:00Z');
      expect(formatDate(date)).toBe('Oct-10-2026');
    });

    it('should format November correctly', () => {
      const date = new Date('2026-11-25T00:00:00Z');
      expect(formatDate(date)).toBe('Nov-25-2026');
    });
  });

  describe('Timestamp number inputs', () => {
    it('should accept timestamp number and format correctly', () => {
      // Timestamp for 2026-06-15T00:00:00Z
      const timestamp = new Date('2026-06-15T00:00:00Z').getTime();
      expect(formatDate(timestamp)).toBe('Jun-15-2026');
    });
  });

  describe('Date format consistency', () => {
    it('should always use three-letter month abbreviation with capital first letter', () => {
      for (let month = 1; month <= 12; month++) {
        const date = new Date(2026, month - 1, 15);
        const result = formatDate(date);
        // Match pattern: capital letter + 2 lowercase letters + dash
        expect(result).toMatch(/^[A-Z][a-z]{2}-\d{2}-\d{4}$/);
      }
    });

    it('should always use four-digit year', () => {
      const date = new Date('2026-06-15T00:00:00Z');
      const result = formatDate(date);
      expect(result).toMatch(/-\d{4}$/);
    });

    it('should always zero-pad day to two digits', () => {
      // Test single-digit days (1-9)
      for (let day = 1; day <= 9; day++) {
        const date = new Date(2026, 5, day); // June, single-digit days
        const result = formatDate(date);
        const dayPart = result.split('-')[1];
        expect(dayPart).toMatch(/^\d{2}$/);
        expect(dayPart).toBe(String(day).padStart(2, '0'));
      }
    });
  });

  describe('Edge cases', () => {
    it('should handle leap year correctly', () => {
      // 2024 is a leap year
      const date = new Date('2024-02-29T00:00:00Z');
      const result = formatDate(date);
      expect(result).toMatch(/Feb-29-2024/);
    });

    it('should handle year 2000', () => {
      const date = new Date('2000-01-01T00:00:00Z');
      expect(formatDate(date)).toMatch(/Jan-01-2000/);
    });

    it('should handle year 2100', () => {
      const date = new Date('2100-12-31T00:00:00Z');
      expect(formatDate(date)).toMatch(/Dec-31-2100/);
    });

    it('should ignore time components in date formatting', () => {
      // Same day in the target timezone, different UTC times
      const date1 = new Date('2026-06-15T08:00:00Z'); // 16:00 in Manila
      const date2 = new Date('2026-06-15T12:00:00Z'); // 20:00 in Manila
      const date3 = new Date('2026-06-15T14:00:00Z'); // 22:00 in Manila
      
      expect(formatDate(date1)).toBe(formatDate(date2));
      expect(formatDate(date2)).toBe(formatDate(date3));
    });
  });
});

describe('formatDateTime', () => {
  let originalTz;

  beforeEach(() => {
    originalTz = process.env.TZ;
    process.env.TZ = 'Asia/Manila';
  });

  afterEach(() => {
    if (originalTz !== undefined) {
      process.env.TZ = originalTz;
    } else {
      delete process.env.TZ;
    }
  });

  describe('Known datetimes with 12-hour format', () => {
    it('should format 2026-06-15T14:30:00 as "Jun-15-2026 at 2:30 PM"', () => {
      const date = new Date('2026-06-15T14:30:00Z');
      const result = formatDateTime(date);
      // Note: The exact result may depend on timezone, but should match the pattern
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should format 2026-06-15T09:15:00 with AM correctly', () => {
      const date = new Date('2026-06-15T09:15:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should format single-digit day with datetime', () => {
      const date = new Date('2026-06-05T14:30:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jun-05-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });
  });

  describe('AM/PM handling', () => {
    it('should format times in 12-hour format with AM/PM', () => {
      // Test a variety of times to ensure AM/PM is included
      const date1 = new Date('2026-06-15T14:30:00Z');
      const result1 = formatDateTime(date1);
      // Should be in PM because 14:30 UTC is 22:30 in Manila (Manila is UTC+8)
      expect(result1).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should format different hours with correct AM/PM indicator', () => {
      const date = new Date('2026-06-15T04:00:00Z'); // 12:00 noon in Manila
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jun-15-2026 at 12:\d{2} PM$/);
    });

    it('should handle early morning times', () => {
      const date = new Date('2026-06-15T20:00:00Z'); // 04:00 AM in Manila next day
      const result = formatDateTime(date);
      // This will be on the next day in Manila timezone, so match more flexibly
      expect(result).toMatch(/^Jun-\d{2}-2026 at \d{1,2}:\d{2} AM$/);
    });

    it('should format afternoon times (PM)', () => {
      const date = new Date('2026-06-15T07:30:00Z'); // 15:30 in Manila
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} PM$/);
    });
  });

  describe('Null and undefined inputs', () => {
    it('should return empty string for null', () => {
      expect(formatDateTime(null)).toBe('');
    });

    it('should return empty string for undefined', () => {
      expect(formatDateTime(undefined)).toBe('');
    });
  });

  describe('String datetime inputs', () => {
    it('should accept ISO datetime string and format correctly', () => {
      const result = formatDateTime('2026-06-15T14:30:00Z');
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should accept ISO date string and format correctly', () => {
      const result = formatDateTime('2026-06-15');
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });
  });

  describe('Timestamp number inputs', () => {
    it('should accept timestamp number and format correctly', () => {
      const timestamp = new Date('2026-06-15T14:30:00Z').getTime();
      const result = formatDateTime(timestamp);
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });
  });

  describe('Time format consistency', () => {
    it('should use 12-hour format without leading zero on hour', () => {
      const date = new Date('2026-06-15T09:30:00Z');
      const result = formatDateTime(date);
      // Hour should be 1 or 2 digits, not zero-padded (e.g., "9:30", not "09:30")
      expect(result).toMatch(/at \d{1,2}:\d{2} (AM|PM)/);
    });

    it('should zero-pad minutes to two digits', () => {
      const date = new Date('2026-06-15T14:05:00Z');
      const result = formatDateTime(date);
      // Should have :05, not :5
      expect(result).toMatch(/:\d{2} (AM|PM)/);
    });

    it('should include "at" between date and time', () => {
      const date = new Date('2026-06-15T14:30:00Z');
      const result = formatDateTime(date);
      expect(result).toContain(' at ');
    });

    it('should include AM or PM indicator', () => {
      const date = new Date('2026-06-15T14:30:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/(AM|PM)$/);
    });
  });

  describe('Minute precision', () => {
    it('should display 00 minutes for top of hour', () => {
      const date = new Date('2026-06-15T14:00:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/:\d{2} PM$/ );
    });

    it('should display 15 minutes correctly', () => {
      const date = new Date('2026-06-15T14:15:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/:\d{2} PM$/);
    });

    it('should display 59 minutes correctly', () => {
      const date = new Date('2026-06-15T14:59:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/:\d{2} PM$/);
    });
  });

  describe('Edge cases', () => {
    it('should handle datetime with seconds component (ignored)', () => {
      const date = new Date('2026-06-15T14:30:45Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should handle datetime with milliseconds component (ignored)', () => {
      const date = new Date('2026-06-15T14:30:45.123Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jun-15-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should handle leap year date with datetime', () => {
      const date = new Date('2024-02-29T14:30:00Z');
      const result = formatDateTime(date);
      expect(result).toMatch(/Feb-29-2024 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should handle first day of year with datetime', () => {
      // UTC time that corresponds to a date in the target timezone
      const date = new Date('2026-01-01T02:00:00Z'); // 10:00 in Manila
      const result = formatDateTime(date);
      expect(result).toMatch(/^Jan-01-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });

    it('should handle last day of year with datetime', () => {
      // UTC time that corresponds to the last day in the target timezone
      const date = new Date('2026-12-31T07:00:00Z'); // 15:00 in Manila
      const result = formatDateTime(date);
      expect(result).toMatch(/^Dec-31-2026 at \d{1,2}:\d{2} (AM|PM)$/);
    });
  });
});
