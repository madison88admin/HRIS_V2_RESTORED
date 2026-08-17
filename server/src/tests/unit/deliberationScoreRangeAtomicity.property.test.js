import { describe, it, expect, beforeEach, vi } from 'vitest'
import * as fc from 'fast-check'
import { confirmDeliberation } from '../../modules/performance/performance.service.js'

/**
 * Property 9: Deliberation Score Range and Atomicity
 * **Validates: Requirements 5.3, 5.4**
 *
 * Requirements 5.3 and 5.4 specify:
 * - 5.3: "WHEN an HR_Admin or assigned evaluator enters a `deliberationScore` and
 *         confirms it via a two-step confirm action, THE PE_Module SHALL atomically
 *         store `deliberationScore`, `deliberationConfirmedAt`, and `deliberationConfirmedBy`,
 *         and transition the PE to `completed` status; if the operation fails,
 *         THE PE_Module SHALL roll back all changes and return an error."
 * - 5.4: "IF the entered `deliberationScore` is outside the valid range (0–100),
 *         THE PE_Module SHALL reject the input and display a validation error indicating
 *         the valid range."
 *
 * The current confirmDeliberation requires the deliberation total to equal the
 * completed per-factor ratings (with optional per-factor overrides). These tests
 * verify:
 * 1. Valid totals [0, 100]: all deliberation fields are set atomically
 * 2. Invalid totals (< 0 or > 100): HTTP 400 rejection, no fields modified
 * 3. Edge cases: boundary values (0 and 100) work correctly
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

const SCORING_KEYS = [
  'kpi1', 'teamKpi', 'qualityOfWork', 'accuracy',
  'customerSatisfaction', 'mvvEmbrace', 'adherenceCRR', 'humanRelations',
]

// Build a resolved scores object (all 8 non-leadership factors) that sums to `total`.
const buildResolvedScores = (total) => {
  const scores = {}
  SCORING_KEYS.forEach((key, index) => {
    scores[key] = { supervisor: index === 0 ? total : 0 }
  })
  return scores
}

describe('Property 9: Deliberation Score Range and Atomicity', () => {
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

  const callConfirm = (peId, score) =>
    confirmDeliberation(peId, mockUser._id, score, null, null, null, mockUser)

  /**
   * Valid totals [0, 100]: All deliberation fields must be set and the PE must
   * stay in deliberation (awaiting employee acknowledgment).
   */
  it('valid scores [0, 100] result in all deliberation fields being set atomically', async () => {
     await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (validScore) => {
          vi.clearAllMocks()

          mockPE.totalScore = validScore
          mockPE.scores = buildResolvedScores(validScore)
          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.status = 'deliberation'
          mockPE.save.mockClear()
          mockPE.save.mockResolvedValue(true)

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          const result = await callConfirm(mockPE._id, validScore)

          expect(result.deliberationScore).toBe(validScore)
          expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
          expect(result.deliberationConfirmedBy).toBe(mockUser._id)
          expect(result.status).toBe('deliberation')
          expect(mockPE.save).toHaveBeenCalled()
        }
      ),
      { numRuns: 100 }
    )
  })

  /**
   * Out-of-range scores (< 0): Must be rejected with HTTP 400 before any mutation.
   */
  it('scores below 0 are rejected with HTTP 400 and no fields are modified', async () => {
     await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -1000, max: -1 }),
        async (invalidScore) => {
          vi.clearAllMocks()

          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          let error
          try {
            await callConfirm(mockPE._id, invalidScore)
          } catch (e) {
            error = e
          }

          expect(error).toBeDefined()
          expect(error.status).toBe(400)

          expect(mockPE.deliberationScore).toBe(null)
          expect(mockPE.deliberationConfirmedAt).toBe(null)
          expect(mockPE.deliberationConfirmedBy).toBe(null)
          expect(mockPE.status).toBe('deliberation')
          expect(mockPE.save).not.toHaveBeenCalled()
        }
      ),
      { numRuns: 100 }
    )
  })

  /**
   * Out-of-range scores (> 100): Must be rejected with HTTP 400.
   */
  it('scores above 100 are rejected with HTTP 400 and no fields are modified', async () => {
     await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 101, max: 5000 }),
        async (invalidScore) => {
          vi.clearAllMocks()

          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          let error
          try {
            await callConfirm(mockPE._id, invalidScore)
          } catch (e) {
            error = e
          }

          expect(error).toBeDefined()
          expect(error.status).toBe(400)

          expect(mockPE.deliberationScore).toBe(null)
          expect(mockPE.deliberationConfirmedAt).toBe(null)
          expect(mockPE.deliberationConfirmedBy).toBe(null)
          expect(mockPE.status).toBe('deliberation')
          expect(mockPE.save).not.toHaveBeenCalled()
        }
      ),
      { numRuns: 100 }
    )
  })

  /**
   * Boundary condition: score = 0 (minimum valid)
   */
  it('boundary: score 0 (minimum) is accepted and all fields are set', async () => {
    vi.clearAllMocks()

    mockPE.totalScore = 0
    mockPE.scores = buildResolvedScores(0)
    mockPE.deliberationScore = null
    mockPE.deliberationConfirmedAt = null
    mockPE.deliberationConfirmedBy = null
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    const result = await callConfirm(mockPE._id, 0)

    expect(result.deliberationScore).toBe(0)
    expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
    expect(result.deliberationConfirmedBy).toBe(mockUser._id)
    expect(result.status).toBe('deliberation')
    expect(mockPE.save).toHaveBeenCalled()
  })

  /**
   * Boundary condition: score = 100 (maximum valid)
   */
  it('boundary: score 100 (maximum) is accepted and all fields are set', async () => {
    vi.clearAllMocks()

    mockPE.totalScore = 100
    mockPE.scores = buildResolvedScores(100)
    mockPE.deliberationScore = null
    mockPE.deliberationConfirmedAt = null
    mockPE.deliberationConfirmedBy = null
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    const result = await callConfirm(mockPE._id, 100)

    expect(result.deliberationScore).toBe(100)
    expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
    expect(result.deliberationConfirmedBy).toBe(mockUser._id)
    expect(result.status).toBe('deliberation')
    expect(mockPE.save).toHaveBeenCalled()
  })

  /**
   * Atomicity: all deliberation fields are set together in a single save.
   */
  it('atomicity: all deliberation fields are set together in a single save', async () => {
     await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (validScore) => {
          vi.clearAllMocks()

          mockPE.totalScore = validScore
          mockPE.scores = buildResolvedScores(validScore)
          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          const result = await callConfirm(mockPE._id, validScore)

          expect(result.deliberationScore).not.toBeNull()
          expect(result.deliberationConfirmedAt).not.toBeNull()
          expect(result.deliberationConfirmedBy).not.toBeNull()
          expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
          expect(mockPE.save).toHaveBeenCalledTimes(1)

          const now = Date.now()
          expect(now - result.deliberationConfirmedAt.getTime()).toBeLessThan(5000)
        }
      ),
      { numRuns: 100 }
    )
  })
})
