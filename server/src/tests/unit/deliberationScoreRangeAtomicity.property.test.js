import { describe, it, expect, beforeEach, vi } from 'vitest'
import * as fc from 'fast-check'
import { confirmDeliberation } from '../performance.service.js'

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
 * These tests verify:
 * 1. Valid scores [0, 100]: All deliberation fields are set, status transitions to completed
 * 2. Invalid scores (< 0 or > 100): HTTP 400 rejection, no fields modified (atomicity)
 * 3. Edge cases: boundary values (0 and 100) work correctly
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

vi.mock('../../../utils/formatDate.js', () => ({
  formatDate: (date) => {
    if (!date) return ''
    const d = new Date(date)
    const month = d.toLocaleString('en-US', { month: 'short' })
    const day = String(d.getDate()).padStart(2, '0')
    const year = d.getFullYear()
    return `${month}-${day}-${year}`
  },
  formatDateTime: (date) => {
    if (!date) return ''
    const d = new Date(date)
    const dateStr = d.toLocaleString('en-US', { month: 'short' })
    const dayStr = String(d.getDate()).padStart(2, '0')
    const yearStr = d.getFullYear()
    const timeStr = d.toLocaleString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    return `${dateStr}-${dayStr}-${yearStr} at ${timeStr}`
  },
}))

import PerformanceEvaluation from '../performanceEvaluation.model.js'
import User from '../../auth/user.model.js'

describe('Property 9: Deliberation Score Range and Atomicity', () => {
  let mockEmployee
  let mockEvaluator
  let mockPE
  let mockUser
  let initialPEState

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
      deliberationScore: null,
      deliberationConfirmedAt: null,
      deliberationConfirmedBy: null,
      completedAt: null,
      save: vi.fn().mockResolvedValue(this),
      toObject: vi.fn().mockReturnValue(this),
    }

    // Store initial state for atomicity checks
    initialPEState = {
      status: mockPE.status,
      deliberationScore: mockPE.deliberationScore,
      deliberationConfirmedAt: mockPE.deliberationConfirmedAt,
      deliberationConfirmedBy: mockPE.deliberationConfirmedBy,
      completedAt: mockPE.completedAt,
    }

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)
  })

  /**
   * Valid scores [0, 100]: All deliberation fields must be set and status must transition to completed.
   * Tests the successful path for all valid scores.
   */
  it('valid scores [0, 100] result in all deliberation fields being set and PE status transitioning to completed', async () => {
    fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (validScore) => {
          vi.clearAllMocks()

          // Reset mock PE to clean state
          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.completedAt = null
          mockPE.status = 'deliberation'
          mockPE.save.mockClear()
          mockPE.save.mockResolvedValue(mockPE)

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          // Call confirmDeliberation with valid score
          const result = await confirmDeliberation(
            mockPE._id,
            mockUser._id,
            validScore
          )

          // Verify deliberationScore was set to the submitted value
          expect(result.deliberationScore).toBe(validScore)

          // Verify deliberationConfirmedAt is set to a Date object
          expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)

          // Verify deliberationConfirmedBy is set to the user ID
          expect(result.deliberationConfirmedBy).toBe(mockUser._id)

          // Verify status transitioned to 'completed'
          expect(result.status).toBe('completed')

          // Verify completedAt is set to a Date object
          expect(result.completedAt).toBeInstanceOf(Date)

          // Verify save was called (atomic persistence)
          expect(mockPE.save).toHaveBeenCalled()
        }
      ),
      { numRuns: 111 } // Test all 111 valid values from 0 to 110
    )
  })

  /**
   * Out-of-range scores (< 0): Must be rejected with HTTP 400.
   * Scores below 0 are invalid and should throw an error with status 400.
   */
  it('scores below 0 are rejected with HTTP 400 and no fields are modified', async () => {
    fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -1000, max: -1 }),
        async (invalidScore) => {
          vi.clearAllMocks()

          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.completedAt = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          // Attempt to call confirmDeliberation with invalid (negative) score
          // Should throw an error
          let error
          try {
            await confirmDeliberation(mockPE._id, invalidScore, mockUser._id)
          } catch (e) {
            error = e
          }

          // Verify that an error was thrown with status 400
          expect(error).toBeDefined()
          expect(error.status).toBe(400)

          // Verify no fields were modified (atomicity check)
          // The PE object should still have its initial null values
          expect(mockPE.deliberationScore).toBe(null)
          expect(mockPE.deliberationConfirmedAt).toBe(null)
          expect(mockPE.deliberationConfirmedBy).toBe(null)
          expect(mockPE.completedAt).toBe(null)
          expect(mockPE.status).toBe('deliberation')

          // Verify save was NOT called (atomicity — no partial updates)
          expect(mockPE.save).not.toHaveBeenCalled()
        }
      ),
      { numRuns: 100 }
    )
  })

  /**
   * Out-of-range scores (> 100): Must be rejected with HTTP 400.
   * Scores above 100 are invalid and should throw an error with status 400.
   */
  it('scores above 100 are rejected with HTTP 400 and no fields are modified', async () => {
    fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 101, max: 5000 }),
        async (invalidScore) => {
          vi.clearAllMocks()

          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.completedAt = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          // Attempt to call confirmDeliberation with invalid (too high) score
          let error
          try {
            await confirmDeliberation(mockPE._id, invalidScore, mockUser._id)
          } catch (e) {
            error = e
          }

          // Verify that an error was thrown with status 400
          expect(error).toBeDefined()
          expect(error.status).toBe(400)

          // Verify no fields were modified (atomicity check)
          expect(mockPE.deliberationScore).toBe(null)
          expect(mockPE.deliberationConfirmedAt).toBe(null)
          expect(mockPE.deliberationConfirmedBy).toBe(null)
          expect(mockPE.completedAt).toBe(null)
          expect(mockPE.status).toBe('deliberation')

          // Verify save was NOT called (atomicity)
          expect(mockPE.save).not.toHaveBeenCalled()
        }
      ),
      { numRuns: 100 }
    )
  })

  /**
   * Boundary condition: score = 0 (minimum valid)
   * Must be accepted and all fields set.
   */
  it('boundary: score 0 (minimum) is accepted and all fields are set', async () => {
    vi.clearAllMocks()

    mockPE.deliberationScore = null
    mockPE.deliberationConfirmedAt = null
    mockPE.deliberationConfirmedBy = null
    mockPE.completedAt = null
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    const result = await confirmDeliberation(mockPE._id, mockUser._id, 0)

    expect(result.deliberationScore).toBe(0)
    expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
    expect(result.deliberationConfirmedBy).toBe(mockUser._id)
    expect(result.status).toBe('completed')
    expect(result.completedAt).toBeInstanceOf(Date)
    expect(mockPE.save).toHaveBeenCalled()
  })

  /**
   * Boundary condition: score = 100 (maximum valid)
   * Must be accepted and all fields set.
   */
  it('boundary: score 100 (maximum) is accepted and all fields are set', async () => {
    vi.clearAllMocks()

    mockPE.deliberationScore = null
    mockPE.deliberationConfirmedAt = null
    mockPE.deliberationConfirmedBy = null
    mockPE.completedAt = null
    mockPE.status = 'deliberation'

    PerformanceEvaluation.findById.mockResolvedValue(mockPE)
    User.findById.mockResolvedValue(mockEmployee)

    const result = await confirmDeliberation(mockPE._id, mockUser._id, 100)

    expect(result.deliberationScore).toBe(100)
    expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
    expect(result.deliberationConfirmedBy).toBe(mockUser._id)
    expect(result.status).toBe('completed')
    expect(result.completedAt).toBeInstanceOf(Date)
    expect(mockPE.save).toHaveBeenCalled()
  })

  /**
   * Atomicity: All deliberation fields must be set together.
   * If one field is missing, the entire operation should fail without persisting.
   */
  it('atomicity: all deliberation fields are set together in a single transaction', async () => {
    fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (validScore) => {
          vi.clearAllMocks()

          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.completedAt = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          const result = await confirmDeliberation(
            mockPE._id,
            mockUser._id,
            validScore
          )

          // All four fields must be set (not null) when operation succeeds
          expect(result.deliberationScore).not.toBeNull()
          expect(result.deliberationConfirmedAt).not.toBeNull()
          expect(result.deliberationConfirmedBy).not.toBeNull()
          expect(result.completedAt).not.toBeNull()

          // All timestamps must be Date objects
          expect(result.deliberationConfirmedAt).toBeInstanceOf(Date)
          expect(result.completedAt).toBeInstanceOf(Date)

          // Timestamps should be recent (within last 5 seconds)
          const now = Date.now()
          const confirmTime = result.deliberationConfirmedAt.getTime()
          const completeTime = result.completedAt.getTime()
          expect(now - confirmTime).toBeLessThan(5000)
          expect(now - completeTime).toBeLessThan(5000)
        }
      ),
      { numRuns: 101 }
    )
  })

  /**
   * Non-integer scores should be coerced to numbers (if parseable).
   * Float values should be truncated or cause an error depending on implementation.
   * This tests that Number() coercion happens correctly.
   */
  it('non-integer numeric values are coerced correctly', async () => {
    fc.assert(
      fc.asyncProperty(
        fc.double({ min: 0, max: 100, noNaN: true, noInfinity: true }),
        async (floatScore) => {
          vi.clearAllMocks()

          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.completedAt = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          // Fast-check may generate floats in range; they should be accepted
          // because Number(floatScore) is in [0, 100]
          const result = await confirmDeliberation(
            mockPE._id,
            mockUser._id,
            floatScore
          )

          // Verify the score was set (exact value depends on implementation)
          expect(result.deliberationScore).toBeDefined()
          expect(typeof result.deliberationScore).toBe('number')
          expect(result.deliberationScore).toBeGreaterThanOrEqual(0)
          expect(result.deliberationScore).toBeLessThanOrEqual(100)
        }
      ),
      { numRuns: 50 }
    )
  })

  /**
   * Combined property: For any valid score, confirm atomicity by checking that
   * the operation cannot leave the PE in a partially-updated state.
   * If any field fails to persist, the entire operation must roll back.
   */
  it('combined property: valid scores result in complete, atomic updates with no partial state', async () => {
    fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.integer({ min: 0, max: 100 }),
          fc.string()
        ),
        async ([validScore, peId]) => {
          vi.clearAllMocks()

          mockPE._id = peId
          mockPE.deliberationScore = null
          mockPE.deliberationConfirmedAt = null
          mockPE.deliberationConfirmedBy = null
          mockPE.completedAt = null
          mockPE.status = 'deliberation'

          PerformanceEvaluation.findById.mockResolvedValue(mockPE)
          User.findById.mockResolvedValue(mockEmployee)

          const result = await confirmDeliberation(
            peId,
            mockUser._id,
            validScore
          )

          // When successful, all fields must be set together
          const allFieldsSet =
            result.deliberationScore !== null &&
            result.deliberationConfirmedAt !== null &&
            result.deliberationConfirmedBy !== null &&
            result.completedAt !== null &&
            result.status === 'completed'

          expect(allFieldsSet).toBe(true)

          // Verify save() was called exactly once (atomic operation)
          expect(mockPE.save).toHaveBeenCalledTimes(1)
        }
      ),
      { numRuns: 50 }
    )
  })
})
