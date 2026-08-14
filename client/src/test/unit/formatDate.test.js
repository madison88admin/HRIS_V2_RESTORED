/**
 * Unit tests for client/src/utils/formatDate.js
 *
 * Requirements: 9.1, 9.2, 9.4
 *
 * Note: These tests rely on Intl.DateTimeFormat being available in the jsdom
 * environment with the 'Asia/Manila' timezone (UTC+8).  All test dates use
 * explicit UTC offsets so the expected output is deterministic regardless of
 * the CI host's local timezone.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module-level setup: ensure import.meta.env.VITE_TIMEZONE is set to
// 'Asia/Manila' so the module reads the expected timezone on import.
// We do this by resetting modules and re-importing with the env value in
// place — vitest's importOriginal / vi.stubEnv pattern is the idiomatic way.
// ---------------------------------------------------------------------------

// Stub VITE_TIMEZONE before importing the module under test.
// vi.stubEnv sets import.meta.env.<KEY> for the duration of the test run.
vi.stubEnv('VITE_TIMEZONE', 'Asia/Manila');

// Import after stubbing so the module-level constant picks up the stubbed value.
const { formatDate, formatDateTime } = await import('../../utils/formatDate');

// ---------------------------------------------------------------------------
// formatDate
// ---------------------------------------------------------------------------

describe('formatDate', () => {
  // -------------------------------------------------------------------------
  // Null / undefined guard
  // -------------------------------------------------------------------------
  it('returns empty string for null', () => {
    expect(formatDate(null)).toBe('');
  });

  it('returns empty string for undefined', () => {
    expect(formatDate(undefined)).toBe('');
  });

  // -------------------------------------------------------------------------
  // Known date — mid-month (no zero-padding needed)
  // -------------------------------------------------------------------------
  it('formats Jun-15-2026 correctly', () => {
    // Use an explicit UTC time so the date lands on 15 June in Asia/Manila (UTC+8)
    const date = new Date('2026-06-15T08:00:00.000Z'); // noon Manila time
    expect(formatDate(date)).toBe('Jun-15-2026');
  });

  // -------------------------------------------------------------------------
  // Single-digit day — must be zero-padded
  // -------------------------------------------------------------------------
  it('zero-pads single-digit day: Jun-05-2026', () => {
    const date = new Date('2026-06-05T08:00:00.000Z');
    expect(formatDate(date)).toBe('Jun-05-2026');
  });

  it('zero-pads day 1: Jan-01-2026', () => {
    const date = new Date('2026-01-01T08:00:00.000Z');
    expect(formatDate(date)).toBe('Jan-01-2026');
  });

  // -------------------------------------------------------------------------
  // Month abbreviation format — 3-letter, first letter capitalised
  // -------------------------------------------------------------------------
  it('uses 3-letter month abbreviation with first letter capitalised: Dec', () => {
    const date = new Date('2026-12-25T08:00:00.000Z');
    expect(formatDate(date)).toBe('Dec-25-2026');
  });

  it('formats a February date correctly', () => {
    const date = new Date('2026-02-14T08:00:00.000Z');
    expect(formatDate(date)).toBe('Feb-14-2026');
  });

  // -------------------------------------------------------------------------
  // Output format: MMM-DD-YYYY
  // -------------------------------------------------------------------------
  it('output matches the MMM-DD-YYYY pattern', () => {
    const date = new Date('2026-03-09T08:00:00.000Z');
    expect(formatDate(date)).toMatch(/^[A-Z][a-z]{2}-\d{2}-\d{4}$/);
  });

  // -------------------------------------------------------------------------
  // String input — also accepted
  // -------------------------------------------------------------------------
  it('accepts an ISO date string as input', () => {
    expect(formatDate('2026-11-03T08:00:00.000Z')).toBe('Nov-03-2026');
  });

  // -------------------------------------------------------------------------
  // Invalid date
  // -------------------------------------------------------------------------
  it('returns empty string for an invalid date string', () => {
    expect(formatDate('not-a-date')).toBe('');
  });
});

// ---------------------------------------------------------------------------
// formatDateTime
// ---------------------------------------------------------------------------

describe('formatDateTime', () => {
  // -------------------------------------------------------------------------
  // Null / undefined guard
  // -------------------------------------------------------------------------
  it('returns empty string for null', () => {
    expect(formatDateTime(null)).toBe('');
  });

  it('returns empty string for undefined', () => {
    expect(formatDateTime(undefined)).toBe('');
  });

  // -------------------------------------------------------------------------
  // Known datetime — 2:30 PM Manila
  // -------------------------------------------------------------------------
  it('formats Jun-15-2026 at 2:30 PM correctly', () => {
    // 2026-06-15 14:30 Manila = 2026-06-15 06:30 UTC
    const date = new Date('2026-06-15T06:30:00.000Z');
    expect(formatDateTime(date)).toBe('Jun-15-2026 at 2:30 PM');
  });

  // -------------------------------------------------------------------------
  // Midnight — 12:00 AM
  // -------------------------------------------------------------------------
  it('formats midnight as 12:00 AM', () => {
    // 2026-06-15 00:00 Manila = 2026-06-14 16:00 UTC
    const date = new Date('2026-06-14T16:00:00.000Z');
    expect(formatDateTime(date)).toBe('Jun-15-2026 at 12:00 AM');
  });

  // -------------------------------------------------------------------------
  // Noon — 12:00 PM
  // -------------------------------------------------------------------------
  it('formats noon as 12:00 PM', () => {
    // 2026-06-15 12:00 Manila = 2026-06-15 04:00 UTC
    const date = new Date('2026-06-15T04:00:00.000Z');
    expect(formatDateTime(date)).toBe('Jun-15-2026 at 12:00 PM');
  });

  // -------------------------------------------------------------------------
  // No leading zero on hour (e.g. 9:05 AM not 09:05 AM)
  // -------------------------------------------------------------------------
  it('does not zero-pad single-digit hours: 9:05 AM', () => {
    // 2026-06-15 09:05 Manila = 2026-06-15 01:05 UTC
    const date = new Date('2026-06-15T01:05:00.000Z');
    expect(formatDateTime(date)).toBe('Jun-15-2026 at 9:05 AM');
  });

  // -------------------------------------------------------------------------
  // Zero-padded minutes (e.g. 3:07 PM not 3:7 PM)
  // -------------------------------------------------------------------------
  it('zero-pads single-digit minutes: 3:07 PM', () => {
    // 2026-06-15 15:07 Manila = 2026-06-15 07:07 UTC
    const date = new Date('2026-06-15T07:07:00.000Z');
    expect(formatDateTime(date)).toBe('Jun-15-2026 at 3:07 PM');
  });

  // -------------------------------------------------------------------------
  // Output format: MMM-DD-YYYY at h:mm AM/PM
  // -------------------------------------------------------------------------
  it('output matches the MMM-DD-YYYY at h:mm AM/PM pattern', () => {
    const date = new Date('2026-06-15T06:30:00.000Z');
    expect(formatDateTime(date)).toMatch(
      /^[A-Z][a-z]{2}-\d{2}-\d{4} at \d{1,2}:\d{2} (AM|PM)$/,
    );
  });

  // -------------------------------------------------------------------------
  // Single-digit day still zero-padded in datetime
  // -------------------------------------------------------------------------
  it('zero-pads single-digit day in datetime: Jun-05-2026', () => {
    // 2026-06-05 14:30 Manila = 2026-06-05 06:30 UTC
    const date = new Date('2026-06-05T06:30:00.000Z');
    expect(formatDateTime(date)).toBe('Jun-05-2026 at 2:30 PM');
  });

  // -------------------------------------------------------------------------
  // String input
  // -------------------------------------------------------------------------
  it('accepts an ISO datetime string as input', () => {
    expect(formatDateTime('2026-06-15T06:30:00.000Z')).toBe('Jun-15-2026 at 2:30 PM');
  });

  // -------------------------------------------------------------------------
  // Invalid date
  // -------------------------------------------------------------------------
  it('returns empty string for an invalid date string', () => {
    expect(formatDateTime('not-a-date')).toBe('');
  });
});
