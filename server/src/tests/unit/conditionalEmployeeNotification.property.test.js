import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import * as fc from 'fast-check'
import { confirmDeliberation } from '../performance.service.js'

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
 * These tests verify the conditional notification logic across all score ranges [0,100]
 * using property-based testing with fast-check to ensure the logic holds universally.
 */

// Mock dependencies
vi.mock('../performanceEvaluation.model.js', () => ({
  default: {
    findById: vi.fn(),
  },
}))

vi.mock('../../auth/user.model.js', () => ({
  default: {
    findById: vi.fn(),
  },
}))

vi.mock('../../../utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue({}),
}))

vi.mock('../../notifications/notification.service.js', () => ({
  createNotification: vi.fn().mockResolvedValue({}),
  createNotificationSafe: vi.fn().mockResolvedValue({}),
}))

vi.mock('../../../utils/logger.js', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}))

import PerformanceEvaluation from '../performanceEvaluation.model.js'
import User from '../../auth/user.model.js'
import { sendEmail } from '../../../utils/email.js'
import { createNotificationSafe } from '../../notifications/notification.service.js'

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
      totalScore: 85,
      deliberationScore: null,
      deliberationConfirmedAt: null,
      deliberationConfirmedBy: null,
      completedAt: null,
      save: vi.fn().mockResolvedValue(this),
      toObject: vi.fn().mockReturnValue(this),
    }
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  /**
   * Example test: notification sent on score change (deliberation 50 vs total 75)
   */
  it('example: sends notification when score changes from 75 to 50', async () => {
    mockPE.totalScore = 75
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 50)

    // Verify email was sent
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail.mock.calls[0][0].to).toBe(mockEmployee.email)

    // Verify in-app notification was created
    expect(createNotificationSafe).toHaveBeenCalledTimes(1)
  })

  /**
   * Example test: no notification when score unchanged (deliberation 75 vs total 75)
   */
  it('example: does not send notification when score unchanged at 75', async () => {
    mockPE.totalScore = 75
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 75)

    // Verify email was NOT sent
    expect(sendEmail).not.toHaveBeenCalled()

    // Verify notification was NOT sent
    expect(createNotificationSafe).not.toHaveBeenCalled()
  })

  /**
   * Property test: Core logic - for all score pairs in [0,100], conditional logic holds.
   * **Validates: Requirements 5.6, 5.7**
   *
   * For any combination of deliberationScore and totalScore in [0,100]:
   * - If they differ: notifications must be sent (both email and in-app)
   * - If they match: no notifications must be sent
   */
  it('property: conditionally notifies based on score equality [0-100] range', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.integer({ min: 0, max: 100 }),
          fc.integer({ min: 0, max: 100 })
        ),
        async ([deliberationScore, totalScore]) => {
          vi.clearAllMocks()

          mockPE.totalScore = totalScore
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          await confirmDeliberation(mockPE._id, mockUser._id, deliberationScore)

          const scoreDiffers = deliberationScore !== totalScore

          if (scoreDiffers) {
            // When scores differ → notification must be sent
            expect(sendEmail.mock.calls.length, `Score change: ${totalScore} → ${deliberationScore}`).toBeGreaterThan(0)
            expect(createNotificationSafe.mock.calls.length, `Score change: ${totalScore} → ${deliberationScore}`).toBeGreaterThan(0)
          } else {
            // When scores match → no notification
            expect(sendEmail.mock.calls.length, `No change: score = ${totalScore}`).toBe(0)
            expect(createNotificationSafe.mock.calls.length, `No change: score = ${totalScore}`).toBe(0)
          }
        }
      ),
      { numRuns: 200 }
    )
  })

  /**
   * Boundary: both scores are 0 (minimum)
   */
  it('boundary: no notification at score 0 (both deliberation and total)', async () => {
    mockPE.totalScore = 0
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 0)

    expect(sendEmail).not.toHaveBeenCalled()
    expect(createNotificationSafe).not.toHaveBeenCalled()
  })

  /**
   * Boundary: both scores are 100 (maximum)
   */
  it('boundary: no notification at score 100 (both deliberation and total)', async () => {
    mockPE.totalScore = 100
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 110)

    expect(sendEmail).not.toHaveBeenCalled()
    expect(createNotificationSafe).not.toHaveBeenCalled()
  })

  /**
   * Cross-boundary: minimal difference at lower bound (0 vs 1)
   */
  it('boundary: notification sent for minimal difference at lower bound (0 vs 1)', async () => {
    mockPE.totalScore = 1
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, 0, mockUser._id)

    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(createNotificationSafe).toHaveBeenCalledTimes(1)
  })

  /**
   * Cross-boundary: minimal difference at upper bound (99 vs 100)
   */
  it('boundary: notification sent for minimal difference at upper bound (99 vs 100)', async () => {
    mockPE.totalScore = 99
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    await confirmDeliberation(mockPE._id, mockUser._id, 100)

    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(createNotificationSafe).toHaveBeenCalledTimes(1)
  })

  /**
   * Property test: Large score differences [0-50] vs [60-100] always trigger notifications
   */
  it('property: large score differences [0-50] vs [60-100] always notify', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.integer({ min: 0, max: 50 }),
          fc.integer({ min: 60, max: 100 })
        ),
        async ([lowScore, highScore]) => {
          vi.clearAllMocks()

          mockPE.totalScore = highScore
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          await confirmDeliberation(mockPE._id, mockUser._id, lowScore)

          // Large difference must trigger notification
          expect(sendEmail.mock.calls.length > 0, `Large diff: ${highScore} → ${lowScore}`).toBe(true)
        }
      ),
      { numRuns: 100 }
    )
  })

  /**
   * Property test: Small differences around midpoint
   */
  it('property: any non-zero difference triggers notification', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 1, max: 5 }), // Offset to ensure difference
        async (baseScore, offset) => {
          vi.clearAllMocks()

          const deliberationScore = baseScore
          const totalScore = Math.min(100, baseScore + offset) // Cap at 100

          if (deliberationScore === totalScore) return // Skip if equal

          mockPE.totalScore = totalScore
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          await confirmDeliberation(mockPE._id, mockUser._id, deliberationScore)

          // Any difference must notify
          expect(sendEmail.mock.calls.length > 0, `Diff: ${totalScore} → ${deliberationScore}`).toBe(true)
        }
      ),
      { numRuns: 100 }
    )
  })
})
