import { describe, it, expect } from 'vitest';
import {
  calculateSLAStatus,
  calculateSLADueDate,
  getRemainingHours,
  getOverdueHours,
  getSLAHoursForStage
} from '../../utils/sla.js';

describe('SLA Utils', () => {
  describe('calculateSLADueDate', () => {
    it('should calculate due date correctly for 24 hours', () => {
      const startDate = new Date('2024-01-01T00:00:00Z');
      const dueDate = calculateSLADueDate(startDate, 24);
      const expected = new Date('2024-01-02T00:00:00Z');
      expect(dueDate.getTime()).toBe(expected.getTime());
    });

    it('should calculate due date correctly for 72 hours', () => {
      const startDate = new Date('2024-01-01T00:00:00Z');
      const dueDate = calculateSLADueDate(startDate, 72);
      const expected = new Date('2024-01-04T00:00:00Z');
      expect(dueDate.getTime()).toBe(expected.getTime());
    });

    it('should return null if startDate is null', () => {
      const dueDate = calculateSLADueDate(null, 24);
      expect(dueDate).toBeNull();
    });
  });

  describe('calculateSLAStatus', () => {
    it('should return completed if completedDate is provided', () => {
      const startDate = new Date('2024-01-01T00:00:00Z');
      const completedDate = new Date('2024-01-01T12:00:00Z');
      const status = calculateSLAStatus(startDate, 24, completedDate);
      expect(status).toBe('completed');
    });

    it('should return pending if startDate is null', () => {
      const status = calculateSLAStatus(null, 24, null);
      expect(status).toBe('pending');
    });

    it('should return on-track when within 75% of SLA', () => {
      const startDate = new Date();
      const status = calculateSLAStatus(startDate, 24, null);
      expect(status).toBe('on-track');
    });

    it('should return warning when past 75% but before due date', () => {
      const startDate = new Date(Date.now() - 19 * 60 * 60 * 1000); // 19 hours ago
      const status = calculateSLAStatus(startDate, 24, null);
      expect(status).toBe('warning');
    });

    it('should return breached when past due date', () => {
      const startDate = new Date(Date.now() - 25 * 60 * 60 * 1000); // 25 hours ago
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
