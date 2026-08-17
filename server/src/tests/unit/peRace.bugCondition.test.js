/**
 * Bug Condition Exploration Test — Bug 1: PE Read-Modify-Write Race
 *
 * Demonstrates that WITHOUT optimistic locking, two concurrent writes
 * to the same PE document both succeed (no conflict detected).
 *
 * After the fix (withOptimisticRetry + optimisticConcurrency):
 * - A VersionError is thrown on the losing write
 * - withOptimisticRetry re-fetches and retries
 * - If retries exhausted, VersionError propagates → controller returns 409
 *
 * Validates: Requirements 1.1, 1.2, 2.1, 2.2
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: {
    findById: vi.fn(),
  },
}));
vi.mock('../../modules/auth/user.model.js', () => {
  const chainable = (resolvedValue) => ({
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(resolvedValue),
  });
  return {
    default: {
      findById: vi.fn().mockImplementation(() => chainable(null)),
    },
  };
});
vi.mock('../../utils/email.js', () => ({ sendEmail: vi.fn().mockResolvedValue({}) }));
vi.mock('../../modules/notifications/notification.service.js', () => ({
  createNotification: vi.fn().mockResolvedValue(null),
  createNotificationSafe: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../modules/onboarding/onboarding.service.js', () => ({
  triggerPIP: vi.fn(),
  triggerRegularization: vi.fn(),
}));
vi.mock('../../utils/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import { submitSelfRating } from '../../modules/performance/performance.service.js';
import { withOptimisticRetry } from '../../utils/db.js';

const makePE = (overrides = {}) => ({
  _id: 'pe-001',
  employeeId: { toString: () => 'user-001' },
  evaluatorId: 'eval-001',
  status: 'self-rating',
  evaluationType: '1st-month',
  scores: {
    kpi1: {}, kpi2: {}, kpi3: {}, teamKpi: {},
    qualityOfWork: {}, accuracy: {}, customerSatisfaction: {},
    mvvEmbrace: {}, humanRelations: {}, adherenceCRR: {},
  },
  save: vi.fn().mockResolvedValue(undefined),
  ...overrides,
});

const validScores = {
  kpi1: 27, teamKpi: 8, mvvEmbrace: 8, humanRelations: 8,
  qualityOfWork: 8, accuracy: 8, customerSatisfaction: 8,
};
const validComments = {
  kpi1: 'Good', teamKpi: 'Solid', mvvEmbrace: 'Great', humanRelations: 'Fine',
  qualityOfWork: 'Good', accuracy: 'Good', customerSatisfaction: 'Good',
};

describe('Bug 1 — PE Race: Bug Condition & Fix Verification', () => {
  beforeEach(() => vi.clearAllMocks());

  /**
   * FIXED behavior: when save() throws VersionError, withOptimisticRetry
   * catches it, re-fetches, and retries. After max retries, VersionError propagates.
   * The controller converts this to HTTP 409.
   */
  it('FIX: VersionError from save() causes withOptimisticRetry to retry then throw', async () => {
    const versionError = new Error('No matching document found for id "pe-001"');
    versionError.name = 'VersionError';

    // Return a fresh PE on each findById call so status check passes on each retry
    PerformanceEvaluation.findById.mockImplementation(() =>
      Promise.resolve(makePE({ save: vi.fn().mockRejectedValue(versionError) }))
    );

    await expect(
      submitSelfRating('pe-001', validScores, 'Good overall performance', validComments, 'user-001')
    ).rejects.toThrow();

    // findById called 3 times (once per retry attempt)
    expect(PerformanceEvaluation.findById).toHaveBeenCalledTimes(3);
  });

  it('FIX: withOptimisticRetry succeeds on second attempt after first VersionError', async () => {
    const versionError = new Error('No matching document found for id "pe-001"');
    versionError.name = 'VersionError';

    let callCount = 0;
    PerformanceEvaluation.findById.mockImplementation(() => {
      callCount++;
      return Promise.resolve(makePE({
        save: vi.fn().mockImplementation(() =>
          callCount === 1
            ? Promise.reject(versionError)  // first attempt fails
            : Promise.resolve(undefined)     // second attempt succeeds
        ),
      }));
    });

    const result = await submitSelfRating('pe-001', validScores, 'Good overall performance', validComments, 'user-001');

    expect(result).toBeDefined();
    expect(PerformanceEvaluation.findById).toHaveBeenCalledTimes(2);
  });

  it('FIX: withOptimisticRetry does NOT retry on non-VersionError', async () => {
    const dbError = new Error('Connection lost');

    const pe = makePE({ save: vi.fn().mockRejectedValue(dbError) });
    PerformanceEvaluation.findById.mockResolvedValue(pe);

    await expect(
      submitSelfRating('pe-001', validScores, 'Good overall performance', validComments, 'user-001')
    ).rejects.toThrow('Connection lost');

    // Only 1 attempt — non-VersionError is not retried
    expect(PerformanceEvaluation.findById).toHaveBeenCalledTimes(1);
  });

  it('FIX: withOptimisticRetry utility retries up to maxAttempts on VersionError', async () => {
    const versionError = new Error('Version conflict');
    versionError.name = 'VersionError';

    let calls = 0;
    const fn = vi.fn(async () => {
      calls++;
      if (calls < 3) throw versionError;
      return 'success';
    });

    const result = await withOptimisticRetry(fn, 3);
    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(3);
  });
});
