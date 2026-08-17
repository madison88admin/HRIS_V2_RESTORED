import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  calculateSLAStatus,
  calculateSLADueDate,
  getRemainingHours,
  getOverdueHours,
  getSLAHoursForStage
} from '../../utils/sla.js';

/**
 * SLA utils add SLA hours to a start date while skipping weekends and
 * enforcing a minimum 9:00 AM due time (see addHoursSkipWeekends in sla.js).
 *
 * These tests pin "now" to a fixed weekday (Wednesday 2024-01-03 12:00 local)
 * so the status calculations are deterministic regardless of when they run.
 */

// Fixed "now": Wednesday 2024-01-03 12:00:00 local time
const NOW = new Date(2024, 0, 3, 12, 0, 0);
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 60 * 60 * 1000);

describe('SLA Utils', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('calculateSLADueDate', () => {
    it('should calculate due date correctly for 24 hours', () => {
      // Monday 2024-01-01 00:00 local + 24h → Tuesday 00:00, floored to 9:00 AM
      const startDate = new Date(2024, 0, 1, 0, 0);
      const dueDate = calculateSLADueDate(startDate, 24);
      const expected = new Date(2024, 0, 2, 9, 0);
      expect(dueDate.getTime()).toBe(expected.getTime());
    });

    it('should calculate due date correctly for 72 hours', () => {
      // Monday 2024-01-01 00:00 local + 72h = 3 business days → Thursday, floored to 9:00 AM
      const startDate = new Date(2024, 0, 1, 0, 0);
      const dueDate = calculateSLADueDate(startDate, 72);
      const expected = new Date(2024, 0, 4, 9, 0);
      expect(dueDate.getTime()).toBe(expected.getTime());
    });

    it('should skip weekends when counting business days', () => {
      // Friday 2024-01-05 00:00 local + 24h → next business day is Monday 2024-01-08
      const startDate = new Date(2024, 0, 5, 0, 0);
      const dueDate = calculateSLADueDate(startDate, 24);
      const expected = new Date(2024, 0, 8, 9, 0);
      expect(dueDate.getTime()).toBe(expected.getTime());
    });

    it('should return null if startDate is null', () => {
      const dueDate = calculateSLADueDate(null, 24);
      expect(dueDate).toBeNull();
    });
  });

  describe('calculateSLAStatus', () => {
    it('should return completed if completedDate is provided', () => {
      const startDate = hoursAgo(2);
      const completedDate = hoursAgo(1);
      const status = calculateSLAStatus(startDate, 24, completedDate);
      expect(status).toBe('completed');
    });

    it('should return pending if startDate is null', () => {
      const status = calculateSLAStatus(null, 24, null);
      expect(status).toBe('pending');
    });

    it('should return on-track when within 75% of SLA', () => {
      const startDate = new Date(); // now
      const status = calculateSLAStatus(startDate, 24, null);
      expect(status).toBe('on-track');
    });

    it('should return warning when past 75% but before due date', () => {
      // 20h ago: warning threshold (18h) passed, 24h due date still ahead
      const startDate = hoursAgo(20);
      const status = calculateSLAStatus(startDate, 24, null);
      expect(status).toBe('warning');
    });

    it('should return breached when past due date', () => {
      // 30h ago: 24h due date passed (floored to 9:00 AM the same day)
      const startDate = hoursAgo(30);
      const status = calculateSLAStatus(startDate, 24, null);
      expect(status).toBe('breached');
    });
  });

  describe('getRemainingHours', () => {
    it('should return remaining hours correctly', () => {
      const dueDate = new Date(Date.now() + 5 * 60 * 60 * 1000); // 5 hours from now
      const remaining = getRemainingHours(dueDate);
      expect(remaining).toBeCloseTo(5, 0);
    });

    it('should return 0 if due date has passed', () => {
      const dueDate = new Date(Date.now() - 5 * 60 * 60 * 1000); // 5 hours ago
      const remaining = getRemainingHours(dueDate);
      expect(remaining).toBe(0);
    });

    it('should return null if dueDate is null', () => {
      const remaining = getRemainingHours(null);
      expect(remaining).toBeNull();
    });
  });

  describe('getOverdueHours', () => {
    it('should return overdue hours correctly', () => {
      const dueDate = new Date(Date.now() - 5 * 60 * 60 * 1000); // 5 hours ago
      const overdue = getOverdueHours(dueDate);
      expect(overdue).toBeCloseTo(5, 0);
    });

    it('should return null if not overdue', () => {
      const dueDate = new Date(Date.now() + 5 * 60 * 60 * 1000); // 5 hours from now
      const overdue = getOverdueHours(dueDate);
      expect(overdue).toBeNull();
    });

    it('should return null if dueDate is null', () => {
      const overdue = getOverdueHours(null);
      expect(overdue).toBeNull();
    });
  });

  describe('getSLAHoursForStage', () => {
    it('should return 24 hours for self-rating', () => {
      const hours = getSLAHoursForStage('self-rating');
      expect(hours).toBe(24);
    });

    it('should return 72 hours for supervisor-rating', () => {
      const hours = getSLAHoursForStage('supervisor-rating');
      expect(hours).toBe(72);
    });

    it('should return 48 hours for evaluator2', () => {
      const hours = getSLAHoursForStage('evaluator2');
      expect(hours).toBe(48);
    });

    it('should return 48 hours for evaluator3', () => {
      const hours = getSLAHoursForStage('evaluator3');
      expect(hours).toBe(48);
    });

    it('should return 24 hours for unknown stage (default)', () => {
      const hours = getSLAHoursForStage('unknown');
      expect(hours).toBe(24);
    });
  });
});
