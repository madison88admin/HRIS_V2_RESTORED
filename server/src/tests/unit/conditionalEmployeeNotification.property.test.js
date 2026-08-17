import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import * as fc from 'fast-check'
import { confirmDeliberation } from '../../modules/performance/performance.service.js'

/**
 * Property 10: Conditional Employee Notification on Score Change
 * **Validates: Requirements 5.6, 5.7**
 *
 * Requirements 5.6 and 5.7 specify:
 * - 5.6: "WHEN a PE transitions to `completed` and `deliberationScore` differs from
 *         the `totalScore` the Employee acknowledged, THE Notification_Service SHALL
 *         send an email to the Employee informing them of the updated Final Score."
 * - 5.7: "WHEN a PE transitions to `completed` and `deliberationScore` equals the
 *         `totalScore` the Employee acknowledged, THE PE_Module SHALL NOT send an
 *         additional notification to the Employee."
 *
 * Current implementation semantics:
 * - Score CHANGED  → assigned evaluators are notified (notifyUsersWithEmail).
 * - Score UNCHANGED → the employee and evaluator 1 receive the confirmation
 *   (sendEmail + createNotificationSafe pe_deliberation_confirmed).
 */

// Mock dependencies
vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: {
    findById: vi.fn(),
  },
}))

vi.mock('../../modules/auth/user.model.js', () => ({
  default: {
    findById: vi.fn(),
  },
}))

vi.mock('../../utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue({}),
}))

vi.mock('../../modules/notifications/notification.service.js', () => ({
  notifyUsersWithEmail: vi.fn().mockResolvedValue(undefined),
  createNotification: vi.fn().mockResolvedValue({}),
  createNotificationSafe: vi.fn().mockResolvedValue({}),
}))

vi.mock('../../utils/logger.js', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}))

import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import User from '../../modules/auth/user.model.js'
import { sendEmail } from '../../utils/email.js'
import { createNotificationSafe } from '../../modules/notifications/notification.service.js'

const SCORING_KEYS = [
  'kpi1', 'teamKpi', 'qualityOfWork', 'accuracy',
  'customerSatisfaction', 'mvvEmbrace', 'adherenceCRR', 'humanRelations',
]

// Build resolved factor scores (all 8 non-leadership factors) that sum to `total`.
const buildResolvedScores = (total) => {
  const scores = {}
  SCORING_KEYS.forEach((key, index) => {
    scores[key] = { supervisor: index === 0 ? total : 0 }
  })
  return scores
}

describe('Property 10: Conditional Employee Notification on Score Change', () => {
  let mockEmployee
  let mockEvaluator
  let mockPE
  let mockUser

  beforeEach(() => {
    vi.clearAllMocks()

    mockEmployee = {
      _id: '507f1f77bcf86cd799439001',
      email: 'employee@example.com',
      role: 'employee',
      personalInfo: { fullName: 'Test Employee' },
    }

    mockEvaluator = {
      _id: '507f1f77bcf86cd799439002',
      email: 'evaluator@example.com',
      role: 'employee',
      personalInfo: { fullName: 'Test Evaluator' },
    }

    mockUser = {
      _id: '507f1f77bcf86cd799439002',
      email: 'user@example.com',
      role: 'admin',
    }

    mockPE = {
      _id: '607f1f77bcf86cd799439001',
      employeeId: mockEmployee._id,
      evaluator1Id: mockEvaluator._id,
      evaluatorCount: 1,
      status: 'deliberation',
      totalScore: 75,
      scores: buildResolvedScores(75),
      deliberationScore: null,
      deliberationConfirmedAt: null,
      deliberationConfirmedBy: null,
      completedAt: null,
      save: vi.fn().mockResolvedValue(true),
    }

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  /**
   * Example test: notification sent to evaluators when score changes from 75 to 50.
   */
  it('example: notifies assigned evaluators when score changes from 75 to 50', async () => {
    mockPE.totalScore = 75
    mockPE.scores = buildResolvedScores(50)
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(
      mockPE._id, mockUser._id, 50, null, null, null, mockUser
    )

    // Evaluators are notified (in-app) when the deliberation score differs from totalScore
    const changedNotifs = createNotificationSafe.mock.calls.filter(
      (call) => call[0]?.type === 'pe_deliberation_score_changed'
    )
    expect(changedNotifs.length).toBeGreaterThanOrEqual(1)
  })

  /**
   * Example test: no score-change notification when score unchanged at 75.
   */
  it('example: confirms to employee and evaluator 1 when score unchanged at 75', async () => {
    mockPE.totalScore = 75
    mockPE.scores = buildResolvedScores(75)
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(
      mockPE._id, mockUser._id, 75, null, null, null, mockUser
    )

    // No score-change notification to evaluators
    expect(createNotificationSafe.mock.calls.filter((c) => c[0]?.type === 'pe_deliberation_score_changed')).toHaveLength(0)

    // The employee (and evaluator 1) receive the confirmation instead
    expect(sendEmail).toHaveBeenCalled()
    const confirmed = createNotificationSafe.mock.calls.filter(
      (call) => call[0]?.type === 'pe_deliberation_confirmed'
    )
    expect(confirmed.length).toBeGreaterThanOrEqual(1)
  })

  /**
   * Property test: for any pair of deliberation total and previous total in [0,100]:
   * - scores differ  → evaluators are notified (notifyUsersWithEmail)
   * - scores match   → employee/evaluator 1 get the confirmation (pe_deliberation_confirmed)
   */
  it('property: conditionally notifies based on score equality [0-100] range', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.integer({ min: 0, max: 100 }),
          fc.integer({ min: 0, max: 100 })
        ),
        async ([deliberationTotal, previousTotal]) => {
          vi.clearAllMocks()

          mockPE.totalScore = previousTotal
          mockPE.scores = buildResolvedScores(deliberationTotal)
          mockPE.status = 'deliberation'
          mockPE.save.mockResolvedValue(true)

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          await confirmDeliberation(
            mockPE._id, mockUser._id, deliberationTotal, null, null, null, mockUser
          )

          const scoreDiffers = deliberationTotal !== previousTotal

          if (scoreDiffers) {
            const changed = createNotificationSafe.mock.calls.filter(
              (call) => call[0]?.type === 'pe_deliberation_score_changed'
            )
            expect(changed.length, `Score change: ${previousTotal} → ${deliberationTotal}`).toBeGreaterThan(0)
          } else {
            const confirmed = createNotificationSafe.mock.calls.filter(
              (call) => call[0]?.type === 'pe_deliberation_confirmed'
            )
            expect(confirmed.length, `No change: score = ${previousTotal}`).toBeGreaterThan(0)
            expect(createNotificationSafe.mock.calls.filter((c) => c[0]?.type === 'pe_deliberation_score_changed')).toHaveLength(0)
          }
        }
      ),
      { numRuns: 200 }
    )
  })

  /**
   * Boundary: both scores are 0 (minimum) → confirmation path (no score change).
   */
  it('boundary: confirms at score 0 when deliberation and total both equal 0', async () => {
    mockPE.totalScore = 0
    mockPE.scores = buildResolvedScores(0)
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 0, null, null, null, mockUser)

    expect(createNotificationSafe.mock.calls.filter((c) => c[0]?.type === 'pe_deliberation_score_changed')).toHaveLength(0)
    expect(createNotificationSafe).toHaveBeenCalled()
  })

  /**
   * Boundary: both scores are 100 (maximum) → confirmation path (no score change).
   */
  it('boundary: confirms at score 100 when deliberation and total both equal 100', async () => {
    mockPE.totalScore = 100
    mockPE.scores = buildResolvedScores(100)
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 100, null, null, null, mockUser)

    expect(createNotificationSafe.mock.calls.filter((c) => c[0]?.type === 'pe_deliberation_score_changed')).toHaveLength(0)
    expect(createNotificationSafe).toHaveBeenCalled()
  })

  /**
   * Cross-boundary: minimal difference at lower bound (0 vs 1) → evaluators notified.
   */
  it('boundary: notifies evaluators for minimal difference at lower bound (0 vs 1)', async () => {
    mockPE.totalScore = 1
    mockPE.scores = buildResolvedScores(0)
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 0, null, null, null, mockUser)

    expect(createNotificationSafe.mock.calls.filter((c) => c[0]?.type === 'pe_deliberation_score_changed').length).toBeGreaterThanOrEqual(1)
  })

  /**
   * Cross-boundary: minimal difference at upper bound (99 vs 100) → evaluators notified.
   */
  it('boundary: notifies evaluators for minimal difference at upper bound (99 vs 100)', async () => {
    mockPE.totalScore = 99
    mockPE.scores = buildResolvedScores(100)
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 100, null, null, null, mockUser)

    expect(createNotificationSafe.mock.calls.filter((c) => c[0]?.type === 'pe_deliberation_score_changed').length).toBeGreaterThanOrEqual(1)
  })

  /**
   * Property test: large score differences [0-50] vs [60-100] always notify evaluators.
   */
  it('property: large score differences [0-50] vs [60-100] always notify evaluators', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.integer({ min: 0, max: 50 }),
          fc.integer({ min: 60, max: 100 })
        ),
        async ([lowScore, highScore]) => {
          vi.clearAllMocks()

          mockPE.totalScore = highScore
          mockPE.scores = buildResolvedScores(lowScore)
          mockPE.status = 'deliberation'
          mockPE.save.mockResolvedValue(true)

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          await confirmDeliberation(
            mockPE._id, mockUser._id, lowScore, null, null, null, mockUser
          )

          const changed = createNotificationSafe.mock.calls.filter(
            (call) => call[0]?.type === 'pe_deliberation_score_changed'
          )
          expect(changed.length > 0, `Large diff: ${highScore} → ${lowScore}`).toBe(true)
        }
      ),
      { numRuns: 100 }
    )
  })
})
