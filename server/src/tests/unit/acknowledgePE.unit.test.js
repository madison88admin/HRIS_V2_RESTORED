/**
 * Unit tests for acknowledgePE service function.
 * 
 * Tests the core business logic:
 * - Employee-only access enforcement (403)
 * - Status must be 'under-review' (409)
 * - Rejects if already in terminal acknowledgement states (409)
 * - Atomically sets acknowledgedAt, acknowledgedBy, transitions to deliberation, sets deliberationStartedAt
 * 
 * **Validates: Requirements 11.1, 11.3, 11.4, 11.8, 4.4**
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { acknowledgePE } from '../../modules/performance/performance.service.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';

// Mock PerformanceEvaluation model
vi.mock('../../modules/performance/performanceEvaluation.model.js');

// Mock other imported services
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('../onboarding/onboarding.service.js', () => ({
  triggerPIP: vi.fn(),
  triggerRegularization: vi.fn(),
}));

vi.mock('../../modules/auth/user.model.js', () => ({
  default: {
    findById: vi.fn(),
    find: vi.fn(),
  },
}));

vi.mock('../../modules/notifications/notification.service.js', () => ({
  createNotification: vi.fn(),
  createNotificationSafe: vi.fn(),
}));

describe('acknowledgePE — Employee Acknowledgment with Auto-Transition to Deliberation', () => {
  let mockPE;

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();

    // Setup a typical PE in under-review status
    mockPE = {
      _id: 'pe-test-id',
      employeeId: 'employee-123',
      evaluator1Id: 'evaluator-456',
      status: 'under-review',
      acknowledgedAt: null,
      acknowledgedBy: null,
      deliberationStartedAt: null,
      totalScore: 85,
      overallRating: 'B+',
      scores: {
        kpi1: { supervisor: 10, hr: null, self: 9 },
        teamKpi: { supervisor: 8 },
      },
      save: vi.fn().mockResolvedValue(null),
      toString: () => 'pe-test-id',
    };
  });

  it('should reject non-employee with 403', async () => {
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    const nonEmployeeUserId = 'different-user-id';

    try {
      await acknowledgePE('pe-test-id', nonEmployeeUserId);
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(403);
      expect(error.message).toContain('Only the assigned employee');
    }
  });

  it('should reject if already acknowledged with 409', async () => {
    mockPE.status = 'acknowledged';
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    try {
      await acknowledgePE('pe-test-id', 'employee-123');
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(409);
      expect(error.message).toContain('already been acknowledged');
    }
  });

  it('should reject if already in deliberation with 409', async () => {
    mockPE.status = 'deliberation';
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    try {
      await acknowledgePE('pe-test-id', 'employee-123');
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(409);
      expect(error.message).toContain('already been acknowledged');
    }
  });

  it('should reject if already completed with 409', async () => {
    mockPE.status = 'completed';
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    try {
      await acknowledgePE('pe-test-id', 'employee-123');
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(409);
      expect(error.message).toContain('already been acknowledged');
    }
  });

  it('should reject if status ≠ under-review with 409', async () => {
    mockPE.status = 'supervisor-rating';
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    try {
      await acknowledgePE('pe-test-id', 'employee-123');
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(409);
      expect(error.message).toContain('must be in under-review status');
    }
  });

  it('should reject if discussion was requested but not completed with 409', async () => {
    mockPE.discussionRequestedAt = new Date();
    mockPE.discussionDoneAt = null;
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    try {
      await acknowledgePE('pe-test-id', 'employee-123');
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(409);
      expect(error.message).toContain('Discussion must be completed');
    }
  });

  it('should allow acknowledge when no discussion was requested', async () => {
    mockPE.discussionRequestedAt = null;
    mockPE.discussionDoneAt = null;
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    await acknowledgePE('pe-test-id', 'employee-123');

    expect(mockPE.acknowledgedAt).toBeInstanceOf(Date);
    expect(mockPE.status).toBe('deliberation');
  });

  it('should allow acknowledge when discussion was requested and completed', async () => {
    mockPE.discussionRequestedAt = new Date('2024-01-01');
    mockPE.discussionDoneAt = new Date('2024-01-02');
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    await acknowledgePE('pe-test-id', 'employee-123');

    expect(mockPE.acknowledgedAt).toBeInstanceOf(Date);
    expect(mockPE.status).toBe('deliberation');
  });

  it('should set acknowledgedAt and acknowledgedBy and atomically advance to deliberation', async () => {
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    const beforeTime = new Date();
    await acknowledgePE('pe-test-id', 'employee-123');
    const afterTime = new Date();

    // Verify acknowledgedAt is a Date within the test window
    expect(mockPE.acknowledgedAt).toBeInstanceOf(Date);
    expect(mockPE.acknowledgedAt.getTime()).toBeGreaterThanOrEqual(beforeTime.getTime());
    expect(mockPE.acknowledgedAt.getTime()).toBeLessThanOrEqual(afterTime.getTime());

    // Verify acknowledgedBy is set to the employee's user ID
    expect(mockPE.acknowledgedBy).toBe('employee-123');

    // Verify status auto-advanced to deliberation
    expect(mockPE.status).toBe('deliberation');

    // Verify deliberationStartedAt is set
    expect(mockPE.deliberationStartedAt).toBeInstanceOf(Date);
    expect(mockPE.deliberationStartedAt.getTime()).toBeGreaterThanOrEqual(beforeTime.getTime());
    expect(mockPE.deliberationStartedAt.getTime()).toBeLessThanOrEqual(afterTime.getTime());

    // Verify save was called (may be called multiple times due to threshold enforcement, but at least once for the atomic acknowledgement)
    expect(mockPE.save).toHaveBeenCalled();
  });

  it('should return the updated PE with deliberation status', async () => {
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    const result = await acknowledgePE('pe-test-id', 'employee-123');

    expect(result.status).toBe('deliberation');
    expect(result.acknowledgedAt).toBeInstanceOf(Date);
    expect(result.acknowledgedBy).toBe('employee-123');
    expect(result.deliberationStartedAt).toBeInstanceOf(Date);
  });

  it('should throw 404 if PE not found', async () => {
    PerformanceEvaluation.findById.mockResolvedValue(null);

    try {
      await acknowledgePE('nonexistent-id', 'employee-123');
      expect.fail('Should have thrown an error');
    } catch (error) {
      expect(error.status).toBe(404);
      expect(error.message).toContain('PE not found');
    }
  });
});
