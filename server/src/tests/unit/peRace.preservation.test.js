/**
 * Preservation Test — Bug 1: Single-user PE rating success
 *
 * Verifies that a single non-concurrent submitSelfRating call:
 * - Saves successfully (no VersionError)
 * - Returns the updated PE document
 * - Does not alter response payload shape
 *
 * PASSES on both unfixed and fixed code — baseline to preserve.
 * Validates: Requirements 3.1, 3.8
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

describe('Bug 1 — PE Race: Preservation Test (single-user path)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('PRESERVE: single submitSelfRating succeeds without VersionError', async () => {
    const pe = makePE();
    PerformanceEvaluation.findById.mockResolvedValue(pe);

    const result = await submitSelfRating('pe-001', validScores, 'Good overall performance', validComments, 'user-001');

    expect(pe.save).toHaveBeenCalledOnce();
    expect(result).toBeDefined();
    expect(result.status).toBe('supervisor-rating');
  });

  it('PRESERVE: response payload contains the PE document', async () => {
    const pe = makePE();
    PerformanceEvaluation.findById.mockResolvedValue(pe);

    const result = await submitSelfRating('pe-001', validScores, 'comment', validComments, 'user-001');

    expect(result._id).toBe('pe-001');
  });

  it('PRESERVE: save is called exactly once on a single request', async () => {
    const pe = makePE();
    PerformanceEvaluation.findById.mockResolvedValue(pe);

    await submitSelfRating('pe-001', validScores, 'Good overall performance', validComments, 'user-001');

    expect(pe.save).toHaveBeenCalledTimes(1);
  });

  it('PRESERVE: non-VersionError is still thrown to caller', async () => {
    const pe = makePE();
    pe.save.mockRejectedValue(Object.assign(new Error('DB timeout'), { status: 500 }));
    PerformanceEvaluation.findById.mockResolvedValue(pe);

    await expect(
      submitSelfRating('pe-001', validScores, 'Good overall performance', validComments, 'user-001')
    ).rejects.toThrow('DB timeout');
  });
});
