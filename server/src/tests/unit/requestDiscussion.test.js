import { describe, it, expect, beforeEach, vi } from 'vitest'
import { requestDiscussion } from '../../modules/performance/performance.service.js'

/**
 * Unit tests for requestDiscussion function
 * 
 * **Validates: Requirements 6.1, 13.7**
 * 
 * These tests verify that:
 * - The function allows the employee assigned to a PE to request a discussion
 * - The request records a discussionRequestedAt timestamp
 * - The request does NOT alter the PE status
 * - The function rejects if the user is not the assigned employee (403)
 * - The function rejects if the PE status is acknowledged/deliberation/completed (409)
 * - The function sets discussionRequestedAt idempotently (no-op if already set)
 */

// Mock PerformanceEvaluation model
vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: {
    findById: vi.fn()
  }
}))

vi.mock('../../modules/notifications/notification.service.js', () => ({
  notifyUsersWithEmail: vi.fn().mockResolvedValue(undefined),
  createNotification: vi.fn().mockResolvedValue(undefined),
  createNotificationSafe: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../modules/auth/user.model.js', () => ({
  default: { findById: vi.fn(), findOne: vi.fn(), find: vi.fn() },
}))

vi.mock('../../utils/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}))

vi.mock('../../modules/onboarding/onboarding.service.js', () => ({
  triggerPIP: vi.fn(),
  triggerRegularization: vi.fn(),
}))

// Import after mocking
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'

// findById() now returns a query that supports .populate() chains and
// resolves to the supplied PE document when awaited. The resolved value
// must NOT carry the thenable itself or Promise adoption loops forever.
const mockFindById = (pe) => {
  const resolved = pe === null ? null : { populate: vi.fn().mockReturnThis(), ...pe }
  const query = {
    populate: vi.fn().mockReturnThis(),
    then: (resolve) => {
      resolve(resolved)
      return Promise.resolve()
    },
  }
  PerformanceEvaluation.findById.mockReturnValue(query)
  return pe
}

describe('requestDiscussion', () => {
  let mockPE
  let userId
  let employeeId
  let evaluator1Id

  beforeEach(() => {
    vi.clearAllMocks()
    
    userId = '507f1f77bcf86cd799439000'
    employeeId = '507f1f77bcf86cd799439001'
    evaluator1Id = '507f1f77bcf86cd799439002'

    // Create mock PE object
    mockPE = {
      _id: '507f1f77bcf86cd799439999',
      employeeId: employeeId,
      evaluator1Id: evaluator1Id,
      evaluatorCount: 1,
      evaluationType: '1st-month',
      periodFrom: new Date('2024-01-01'),
      periodTo: new Date('2024-02-01'),
      status: 'under-review',
      totalScore: 73,
      overallRating: 'B+',
      discussionRequestedAt: null,
      discussionNotes: '',
      save: vi.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439999',
        employeeId: employeeId,
        evaluator1Id: evaluator1Id,
        evaluatorCount: 1,
        evaluationType: '1st-month',
        periodFrom: new Date('2024-01-01'),
        periodTo: new Date('2024-02-01'),
        status: 'under-review',
        totalScore: 73,
        overallRating: 'B+',
        discussionRequestedAt: new Date(),
        discussionNotes: '',
      })
    }
  })

  describe('Success cases', () => {
    it('should set discussionRequestedAt when employee requests discussion in under-review status', async () => {
      mockFindById(mockPE)

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.discussionRequestedAt).not.toBeUndefined()
      expect(updated.discussionRequestedAt).toBeInstanceOf(Date)
      expect(mockPE.save).toHaveBeenCalled()
    })

    it('should allow employee when employeeId is populated', async () => {
      const populatedPE = {
        ...mockPE,
        employeeId: { _id: employeeId, personalInfo: { firstName: 'Test' } },
        evaluator1Id: { _id: evaluator1Id, personalInfo: { firstName: 'Eval' } },
      }
      mockFindById(populatedPE)

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.discussionRequestedAt).not.toBeUndefined()
      expect(populatedPE.save).toHaveBeenCalled()
    })

    it('should NOT change PE status when discussion is requested', async () => {
      mockFindById(mockPE)
      const originalStatus = mockPE.status

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.status).toBe(originalStatus)
      expect(updated.status).toBe('under-review')
    })

    it('should allow discussion request in self-rating status', async () => {
      const peSelfRating = {
        ...mockPE,
        status: 'self-rating',
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          status: 'self-rating',
          discussionRequestedAt: new Date()
        })
      }
      mockFindById(peSelfRating)

      const updated = await requestDiscussion(peSelfRating._id, employeeId)

      expect(updated.discussionRequestedAt).not.toBeUndefined()
      expect(updated.status).toBe('self-rating')
    })

    it('should allow discussion request in supervisor-rating status', async () => {
      const peSupervisorRating = {
        ...mockPE,
        status: 'supervisor-rating',
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          status: 'supervisor-rating',
          discussionRequestedAt: new Date()
        })
      }
      mockFindById(peSupervisorRating)

      const updated = await requestDiscussion(peSupervisorRating._id, employeeId)

      expect(updated.discussionRequestedAt).not.toBeUndefined()
      expect(updated.status).toBe('supervisor-rating')
    })

    it('should be idempotent - calling twice should not change timestamp', async () => {
      const timestamp1 = new Date()
      const peWithTimestamp = {
        ...mockPE,
        discussionRequestedAt: timestamp1,
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          discussionRequestedAt: timestamp1
        })
      }
      mockFindById(peWithTimestamp)

      const updated1 = await requestDiscussion(peWithTimestamp._id, employeeId)
      const updated2 = await requestDiscussion(peWithTimestamp._id, employeeId)

      expect(updated1.discussionRequestedAt.getTime()).toBe(updated2.discussionRequestedAt.getTime())
    })

    it('should preserve discussionNotes parameter if provided', async () => {
      const reason = 'I have concerns about my evaluation score'
      const peWithNotes = {
        ...mockPE,
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          discussionRequestedAt: new Date(),
          discussionNotes: reason
        })
      }
      mockFindById(peWithNotes)

      const updated = await requestDiscussion(peWithNotes._id, employeeId, reason)

      expect(updated.discussionNotes).toBe(reason)
    })

    it('should trim whitespace from reason parameter', async () => {
      const reason = '  Some reason with spaces  '
      const peWithNotes = {
        ...mockPE,
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          discussionRequestedAt: new Date(),
          discussionNotes: 'Some reason with spaces'
        })
      }
      mockFindById(peWithNotes)

      const updated = await requestDiscussion(peWithNotes._id, employeeId, reason)

      expect(updated.discussionNotes).toBe('Some reason with spaces')
    })
  })

  describe('Permission errors (403)', () => {
    it('should reject with 403 when non-employee user requests discussion', async () => {
      mockFindById(mockPE)

      try {
        await requestDiscussion(mockPE._id.toString(), userId)
        expect.fail('Should have thrown 403 error')
      } catch (error) {
        expect(error.status).toBe(403)
        expect(error.message).toContain('Only the assigned employee')
      }
    })

    it('should reject with 403 when evaluator1 requests discussion', async () => {
      mockFindById(mockPE)

      try {
        await requestDiscussion(mockPE._id.toString(), evaluator1Id)
        expect.fail('Should have thrown 403 error')
      } catch (error) {
        expect(error.status).toBe(403)
      }
    })
  })

  describe('Status validation errors (409)', () => {
    it('should reject with 409 when PE status is acknowledged', async () => {
      const peAcknowledged = {
        ...mockPE,
        status: 'acknowledged'
      }
      mockFindById(peAcknowledged)

      try {
        await requestDiscussion(peAcknowledged._id, employeeId)
        expect.fail('Should have thrown 409 error')
      } catch (error) {
        expect(error.status).toBe(409)
        expect(error.message).toContain('already been acknowledged')
      }
    })

    it('should reject with 409 when PE status is deliberation', async () => {
      const peDeliberation = {
        ...mockPE,
        status: 'deliberation'
      }
      mockFindById(peDeliberation)

      try {
        await requestDiscussion(peDeliberation._id, employeeId)
        expect.fail('Should have thrown 409 error')
      } catch (error) {
        expect(error.status).toBe(409)
        expect(error.message).toContain('already been acknowledged')
      }
    })

    it('should reject with 409 when PE status is completed', async () => {
      const peCompleted = {
        ...mockPE,
        status: 'completed'
      }
      mockFindById(peCompleted)

      try {
        await requestDiscussion(peCompleted._id, employeeId)
        expect.fail('Should have thrown 409 error')
      } catch (error) {
        expect(error.status).toBe(409)
        expect(error.message).toContain('already been acknowledged')
      }
    })
  })

  describe('Resource not found errors (404)', () => {
    it('should reject with 404 when PE does not exist', async () => {
      mockFindById(null)

      try {
        await requestDiscussion('507f1f77bcf86cd799439999', employeeId)
        expect.fail('Should have thrown 404 error')
      } catch (error) {
        expect(error.status).toBe(404)
        expect(error.message).toContain('not found')
      }
    })
  })

  describe('Requirement validation', () => {
    it('validates Requirement 6.1 - Employee can request discussion before acknowledgment', async () => {
      mockFindById(mockPE)

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.discussionRequestedAt).not.toBeUndefined()
    })

    it('validates Requirement 6.1 - Discussion request does NOT block acknowledgment flow', async () => {
      mockFindById(mockPE)

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.status).toBe('under-review')
    })

    it('validates Requirement 13.7 - Reject if user is not assigned employee (403)', async () => {
      mockFindById(mockPE)

      try {
        await requestDiscussion(mockPE._id.toString(), userId)
        expect.fail('Should reject with 403')
      } catch (error) {
        expect(error.status).toBe(403)
      }
    })

    it('validates Requirement 13.7 - Reject if status is acknowledged (409)', async () => {
      const peAck = {
        ...mockPE,
        status: 'acknowledged'
      }
      mockFindById(peAck)

      try {
        await requestDiscussion(peAck._id, employeeId)
        expect.fail('Should reject with 409')
      } catch (error) {
        expect(error.status).toBe(409)
      }
    })

    it('validates Requirement 13.7 - Set discussionRequestedAt idempotently', async () => {
      const timestamp1 = new Date()
      const peWithTimestamp = {
        ...mockPE,
        discussionRequestedAt: timestamp1,
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          discussionRequestedAt: timestamp1
        })
      }
      mockFindById(peWithTimestamp)

      const result1 = await requestDiscussion(peWithTimestamp._id, employeeId)
      const result2 = await requestDiscussion(peWithTimestamp._id, employeeId)

      expect(result1.discussionRequestedAt.getTime()).toBe(result2.discussionRequestedAt.getTime())
    })

    it('validates Requirement 13.7 - Do NOT change PE status', async () => {
      mockFindById(mockPE)
      const originalStatus = mockPE.status

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.status).toBe(originalStatus)
    })
  })

  describe('Edge cases', () => {
    it('should handle empty reason string gracefully', async () => {
      const peWithEmptyReason = {
        ...mockPE,
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          discussionRequestedAt: new Date(),
          discussionNotes: ''
        })
      }
      mockFindById(peWithEmptyReason)

      const updated = await requestDiscussion(peWithEmptyReason._id, employeeId, '')

      expect(updated.discussionNotes).toBe('')
    })

    it('should handle null/undefined reason gracefully', async () => {
      const peWithNullReason = {
        ...mockPE,
        save: vi.fn().mockResolvedValue({
          ...mockPE,
          discussionRequestedAt: new Date(),
          discussionNotes: ''
        })
      }
      mockFindById(peWithNullReason)

      const updated = await requestDiscussion(peWithNullReason._id, employeeId, null)

      expect(typeof updated.discussionNotes).toBe('string')
    })

    it('should preserve other PE fields when setting discussionRequestedAt', async () => {
      mockFindById(mockPE)

      const updated = await requestDiscussion(mockPE._id.toString(), employeeId)

      expect(updated.totalScore).toBe(mockPE.totalScore)
      expect(updated.status).toBe(mockPE.status)
      expect(updated.employeeId.toString()).toBe(employeeId)
    })
  })
})
