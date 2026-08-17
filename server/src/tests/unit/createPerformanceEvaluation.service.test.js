import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPerformanceEvaluation } from '../../modules/performance/performance.service.js'

/**
 * Unit tests for createPerformanceEvaluation service function (Task 8.1)
 * 
 * **Validates: Requirements 1.10, 1.11, 12.8, 12.9**
 * 
 * These tests verify that the createPerformanceEvaluation service validates:
 * - evaluator1Id is required (400 if absent)
 * - All provided evaluator IDs are distinct (400 if any two match)
 * - evaluatorCount matches count of non-null evaluator IDs
 */

// Mock dependencies
vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: {
    create: vi.fn(),
    findOne: vi.fn(() => ({ lean: vi.fn().mockResolvedValue(null) })),
  }
}))

vi.mock('../../modules/offboarding/offboarding.model.js', () => ({
  default: {
    findOne: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(null) }),
  },
}))

vi.mock('../../modules/auth/user.model.js', () => {
  const chainable = (resolvedValue) => ({
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(resolvedValue),
  })
  return {
    default: {
      findOne: vi.fn().mockImplementation(() => chainable(null)),
      find: vi.fn().mockImplementation(() => chainable([])),
    },
  }
})

vi.mock('../../utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue({}),
}))

vi.mock('../../modules/notifications/notification.service.js', () => ({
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

describe('createPerformanceEvaluation - Task 8.1 (POST /performance/)', () => {
  let mockEmployee
  let mockEvaluator1
  let mockEvaluator2
  let mockEvaluator3

  beforeEach(() => {
    vi.clearAllMocks()

    mockEmployee = {
      _id: '507f1f77bcf86cd799439001',
      email: 'employee@example.com',
      role: 'employee',
      personalInfo: { fullName: 'Employee User' },
      classification: 'Probationary',
      dateOfEmployment: new Date('2024-01-01'),
      isActive: true,
    }

    mockEvaluator1 = {
      _id: '507f1f77bcf86cd799439002',
      email: 'evaluator1@example.com',
      role: 'employee',
      personalInfo: { fullName: 'Evaluator 1 Supervisor' },
      positionTitle: 'Supervisor',
      isActive: true,
    }

    mockEvaluator2 = {
      _id: '507f1f77bcf86cd799439003',
      email: 'evaluator2@example.com',
      role: 'employee',
      personalInfo: { fullName: 'Evaluator 2 Manager' },
      positionTitle: 'Senior Manager',
      isActive: true,
    }

    mockEvaluator3 = {
      _id: '507f1f77bcf86cd799439004',
      email: 'evaluator3@example.com',
      role: 'employee',
      personalInfo: { fullName: 'Evaluator 3 Admin' },
      positionTitle: 'Department Admin',
      isActive: true,
    }

    // Setup mock returns (chainable queries so .select().lean() works)
    const employeeQuery = () => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(mockEmployee),
    })
    const evaluatorsQuery = () => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([mockEvaluator1, mockEvaluator2, mockEvaluator3]),
    })
    User.findOne.mockImplementation(employeeQuery)
    User.find.mockImplementation(evaluatorsQuery)
    PerformanceEvaluation.create.mockResolvedValue({
      _id: '507f1f77bcf86cd799439999',
      employeeId: mockEmployee._id,
      evaluator1Id: mockEvaluator1._id,
      evaluator2Id: mockEvaluator2._id,
      evaluator3Id: mockEvaluator3._id,
      evaluatorCount: 3,
      evaluationType: '1st-month',
      status: 'self-rating',
      save: vi.fn().mockResolvedValue(true),
    })
  })

  describe('Requirement 1.10 - evaluator1Id required', () => {
    it('should reject with 400 if evaluator1Id is absent', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          // evaluator1Id missing
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('evaluator1Id is required')
      }
    })

    it('should accept legacy evaluatorId field as fallback', async () => {
      User.findOne.mockImplementationOnce(() => ({
        select: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(mockEmployee),
      }))
      User.find.mockImplementationOnce(() => ({
        select: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue([mockEvaluator1]),
      }))

      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluatorId: mockEvaluator1._id, // Legacy field
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
      } catch (error) {
        // Expected - the function may fail later in validation, but the evaluatorId should be accepted
        if (error.status === 400 && error.message.includes('evaluator1Id is required')) {
          expect.fail('evaluatorId should have been accepted as evaluator1Id fallback')
        }
      }
    })
  })

  describe('Requirement 1.11 - distinct evaluator IDs', () => {
    it('should reject with 400 if evaluator1Id === evaluator2Id', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator1._id, // Same as evaluator1
          evaluatorCount: 2,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('distinct')
      }
    })

    it('should reject with 400 if evaluator1Id === evaluator3Id', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator2._id,
          evaluator3Id: mockEvaluator1._id, // Same as evaluator1
          evaluatorCount: 3,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('distinct')
      }
    })

    it('should reject with 400 if evaluator2Id === evaluator3Id', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator2._id,
          evaluator3Id: mockEvaluator2._id, // Same as evaluator2
          evaluatorCount: 3,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('distinct')
      }
    })
  })

  describe('evaluatorCount matching validation', () => {
    it('should reject if evaluatorCount does not match number of provided evaluators', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator2._id,
          evaluatorCount: 1, // Should be 2
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('evaluatorCount')
      }
    })
  })

  describe('evaluator ID validity guard', () => {
    it('should reject the literal string "null" as evaluator2Id', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: 'null', // Corrupted value that is truthy but not a valid ObjectId
          evaluatorCount: 2,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('evaluator2Id must be a valid evaluator ID')
        expect(error.message).toContain('"null"')
      }
    })

    it('should reject a non-ObjectId string as evaluator1Id', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: 'not-an-object-id',
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('evaluator1Id must be a valid evaluator ID')
      }
    })

    it('should reject the literal string "undefined" as evaluator3Id', async () => {
      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator2._id,
          evaluator3Id: 'undefined',
          evaluatorCount: 3,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('evaluator3Id must be a valid evaluator ID')
      }
    })
  })

  describe('Requirement validation summary', () => {
    it('validates all requirements pass for valid 1-evaluator PE', async () => {
      User.findOne.mockImplementationOnce(() => ({
        select: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(mockEmployee),
      }))
      User.find.mockImplementationOnce(() => ({
        select: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue([mockEvaluator1]),
      }))

      const mockPE = {
        _id: '507f1f77bcf86cd799439999',
        employeeId: mockEmployee._id,
        evaluator1Id: mockEvaluator1._id,
        evaluatorCount: 1,
        evaluationType: '1st-month',
        status: 'self-rating',
        save: vi.fn().mockResolvedValue(true),
      }
      PerformanceEvaluation.create.mockResolvedValueOnce(mockPE)

      const result = await createPerformanceEvaluation({
        employeeId: mockEmployee._id,
        evaluator1Id: mockEvaluator1._id,
        evaluatorCount: 1,
        evaluationType: '1st-month',
        periodFrom: new Date('2024-01-01'),
        periodTo: new Date('2024-01-31'),
        adminId: '507f1f77bcf86cd799439000',
      })

      expect(result).toBeDefined()
      expect(result.evaluator1Id.toString()).toBe(mockEvaluator1._id.toString())
      expect(result.evaluatorCount).toBe(1)
    })

    it('validates all requirements pass for valid 3-evaluator PE', async () => {
      User.findOne.mockImplementationOnce(() => ({
        select: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(mockEmployee),
      }))
      User.find.mockImplementationOnce(() => ({
        select: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue([mockEvaluator1, mockEvaluator2, mockEvaluator3]),
      }))

      const mockPE = {
        _id: '507f1f77bcf86cd799439999',
        employeeId: mockEmployee._id,
        evaluator1Id: mockEvaluator1._id,
        evaluator2Id: mockEvaluator2._id,
        evaluator3Id: mockEvaluator3._id,
        evaluatorCount: 3,
        evaluationType: '1st-month',
        status: 'self-rating',
        save: vi.fn().mockResolvedValue(true),
      }
      PerformanceEvaluation.create.mockResolvedValueOnce(mockPE)

      const result = await createPerformanceEvaluation({
        employeeId: mockEmployee._id,
        evaluator1Id: mockEvaluator1._id,
        evaluator2Id: mockEvaluator2._id,
        evaluator3Id: mockEvaluator3._id,
        evaluatorCount: 3,
        evaluationType: '1st-month',
        periodFrom: new Date('2024-01-01'),
        periodTo: new Date('2024-01-31'),
        adminId: '507f1f77bcf86cd799439000',
      })

      expect(result).toBeDefined()
      expect(result.evaluator1Id.toString()).toBe(mockEvaluator1._id.toString())
      expect(result.evaluator2Id.toString()).toBe(mockEvaluator2._id.toString())
      expect(result.evaluator3Id.toString()).toBe(mockEvaluator3._id.toString())
      expect(result.evaluatorCount).toBe(3)
    })
  })
})
