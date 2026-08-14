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

// vi.mock factories are hoisted above all imports, so any value the factory
// needs must live in vi.hoisted() — referencing an outer const throws a TDZ
// ReferenceError before the suite even collects.
const userMocks = vi.hoisted(() => ({
  leanUser: {
    personalInfo: { firstName: 'Test', lastName: 'User' },
    email: 'test@example.com',
  },
}));

vi.mock('../../modules/auth/user.model.js', () => ({
  default: {
    findById: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(userMocks.leanUser),
      }),
    }),
    find: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([]),
      }),
    }),
  },
}));

vi.mock('../../modules/notifications/notification.service.js', () => ({
  createNotification: vi.fn(),
  createNotificationSafe: vi.fn(),
}));

describe('acknowledgePE — Employee Acknowledgment (non-Regular branch)', () => {
  let mockPE;

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();

    // Setup a typical PE in under-review status (Probationary → acknowledge before deliberation)
    mockPE = {
      _id: 'pe-test-id',
      employeeId: 'employee-123',
      evaluator1Id: 'evaluator-456',
      classification: 'Probationary',
      isLeadershipRole: false,
      status: 'under-review',
      acknowledgedAt: null,
      acknowledgedBy: null,
      deliberationStartedAt: null,
      totalScore: 85,
      overallRating: 'B+',
      scores: {
        kpi1: { supervisor: 10 },
        teamKpi: { supervisor: 8 },
        qualityOfWork: { supervisor: 9 },
        accuracy: { supervisor: 9 },
        customerSatisfaction: { supervisor: 8 },
        mvvEmbrace: { supervisor: 8 },
        adherenceCRR: { hr: 10 },
        humanRelations: { supervisor: 8 },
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

  it('should transition an already-acknowledged PE to completed', async () => {
    mockPE.status = 'acknowledged';
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    await acknowledgePE('pe-test-id', 'employee-123');

    expect(mockPE.status).toBe('completed');
    expect(mockPE.completedAt).toBeInstanceOf(Date);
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
    expect(mockPE.status).toBe('acknowledged');
  });

  it('should allow acknowledge when discussion was requested and completed', async () => {
    mockPE.discussionRequestedAt = new Date('2024-01-01');
    mockPE.discussionDoneAt = new Date('2024-01-02');
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    await acknowledgePE('pe-test-id', 'employee-123');

    expect(mockPE.acknowledgedAt).toBeInstanceOf(Date);
    expect(mockPE.status).toBe('acknowledged');
  });

  it('should set acknowledgedAt and acknowledgedBy and atomically advance to acknowledged', async () => {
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

    // Verify status auto-advanced to acknowledged (non-Regular flow)
    expect(mockPE.status).toBe('acknowledged');

    // Verify save was called (may be called multiple times due to threshold enforcement, but at least once for the atomic acknowledgement)
    expect(mockPE.save).toHaveBeenCalled();
  });

  it('should return the updated PE with acknowledged status', async () => {
    PerformanceEvaluation.findById.mockResolvedValue(mockPE);

    const result = await acknowledgePE('pe-test-id', 'employee-123');

    expect(result.status).toBe('acknowledged');
    expect(result.acknowledgedAt).toBeInstanceOf(Date);
    expect(result.acknowledgedBy).toBe('employee-123');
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
