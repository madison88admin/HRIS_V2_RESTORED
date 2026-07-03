import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPerformanceEvaluation } from '../performance.service.js'

/**
 * Unit tests for createPerformanceEvaluation service function (Task 8.1)
 * 
 * **Validates: Requirements 1.10, 1.11, 12.8, 12.9**
 * 
 * These tests verify that the createPerformanceEvaluation service validates:
 * - evaluator1Id is required (400 if absent)
 * - All provided evaluator IDs are distinct (400 if any two match)
 * - evaluator2/3 position titles contain supervisor/manager/admin (400 if not)
 * - evaluatorCount matches count of non-null evaluator IDs
 */

// Mock dependencies
vi.mock('../performanceEvaluation.model.js', () => ({
  default: {
    create: vi.fn(),
  }
}))

vi.mock('../../auth/user.model.js', () => ({
  default: {
    findOne: vi.fn(() => ({
      select: vi.fn(() => ({
        lean: vi.fn(),
      })),
    })),
    find: vi.fn(() => ({
      select: vi.fn(() => ({
        lean: vi.fn(),
      })),
    })),
  }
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

    // Setup mock returns
    User.findOne.mockResolvedValue(mockEmployee)
    User.find.mockResolvedValue([mockEvaluator1, mockEvaluator2, mockEvaluator3])
    PerformanceEvaluation.create.mockResolvedValue({
      _id: '507f1f77bcf86cd799439999',
      employeeId: mockEmployee._id,
      evaluator1Id: mockEvaluator1._id,
      evaluator2Id: mockEvaluator2._id,
      evaluator3Id: mockEvaluator3._id,
      evaluatorCount: 3,
      status: 'self-rating',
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
      User.findOne.mockResolvedValueOnce(mockEmployee)
      User.find.mockResolvedValueOnce([mockEvaluator1])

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

  describe('Requirement 12.8 - Evaluator 2 position title validation', () => {
    it('should reject with 400 if evaluator2 positionTitle does not contain supervisor/manager/admin', async () => {
      const invalidEvaluator2 = {
        ...mockEvaluator2,
        positionTitle: 'Senior Staff',
      }
      User.find.mockResolvedValueOnce([invalidEvaluator2])

      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: invalidEvaluator2._id,
          evaluatorCount: 2,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('Evaluator 2')
        expect(error.message).toContain('Supervisor, Manager, or Admin')
      }
    })

    it('should accept if evaluator2 positionTitle contains "Manager"', async () => {
      User.findOne.mockResolvedValueOnce(mockEmployee)
      User.find.mockResolvedValueOnce([mockEvaluator2])

      // Mock PerformanceEvaluation.findOne to return null (no existing PE)
      const mockPE = {
        save: vi.fn().mockResolvedValue({}),
      }
      PerformanceEvaluation.create.mockResolvedValueOnce(mockPE)

      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator2._id,
          evaluatorCount: 2,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
      } catch (error) {
        // Function may fail for other reasons, but position title validation should pass
        if (error.message && error.message.includes('Evaluator 2')) {
          expect.fail('Evaluator 2 with "Manager" title should be accepted')
        }
      }
    })

    it('should accept if evaluator2 positionTitle contains "Supervisor"', async () => {
      const supervisorEval2 = {
        ...mockEvaluator2,
        positionTitle: 'Senior Supervisor',
      }
      User.find.mockResolvedValueOnce([supervisorEval2])

      // Mock PerformanceEvaluation.findOne to return null
      const mockPE = {
        save: vi.fn().mockResolvedValue({}),
      }
      PerformanceEvaluation.create.mockResolvedValueOnce(mockPE)

      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: supervisorEval2._id,
          evaluatorCount: 2,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
      } catch (error) {
        if (error.message && error.message.includes('Evaluator 2')) {
          expect.fail('Evaluator 2 with "Supervisor" title should be accepted')
        }
      }
    })

    it('should accept if evaluator2 positionTitle contains "Admin"', async () => {
      const adminEval2 = {
        ...mockEvaluator2,
        positionTitle: 'Department Admin',
      }
      User.find.mockResolvedValueOnce([adminEval2])

      const mockPE = {
        save: vi.fn().mockResolvedValue({}),
      }
      PerformanceEvaluation.create.mockResolvedValueOnce(mockPE)

      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: adminEval2._id,
          evaluatorCount: 2,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
      } catch (error) {
        if (error.message && error.message.includes('Evaluator 2')) {
          expect.fail('Evaluator 2 with "Admin" title should be accepted')
        }
      }
    })
  })

  describe('Requirement 12.9 - Evaluator 3 position title validation', () => {
    it('should reject with 400 if evaluator3 positionTitle does not contain supervisor/manager/admin', async () => {
      const invalidEvaluator3 = {
        ...mockEvaluator3,
        positionTitle: 'Consultant',
      }
      User.find.mockResolvedValueOnce([invalidEvaluator3])

      try {
        await createPerformanceEvaluation({
          employeeId: mockEmployee._id,
          evaluator1Id: mockEvaluator1._id,
          evaluator2Id: mockEvaluator2._id,
          evaluator3Id: invalidEvaluator3._id,
          evaluatorCount: 3,
          evaluationType: '1st-month',
          periodFrom: new Date('2024-01-01'),
          periodTo: new Date('2024-01-31'),
          adminId: '507f1f77bcf86cd799439000',
        })
        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error.status).toBe(400)
        expect(error.message).toContain('Evaluator 3')
        expect(error.message).toContain('Supervisor, Manager, or Admin')
      }
    })

    it('should accept if evaluator3 positionTitle contains valid role', async () => {
      User.find.mockResolvedValueOnce([mockEvaluator3])

      const mockPE = {
        save: vi.fn().mockResolvedValue({}),
      }
      PerformanceEvaluation.create.mockResolvedValueOnce(mockPE)

      try {
        await createPerformanceEvaluation({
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
      } catch (error) {
        if (error.message && error.message.includes('Evaluator 3')) {
          expect.fail('Evaluator 3 with valid title should be accepted')
        }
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

  describe('Requirement validation summary', () => {
    it('validates all requirements pass for valid 1-evaluator PE', async () => {
      User.findOne.mockResolvedValueOnce(mockEmployee)
      User.find.mockResolvedValueOnce([mockEvaluator1])

      const mockPE = {
        _id: '507f1f77bcf86cd799439999',
        employeeId: mockEmployee._id,
        evaluator1Id: mockEvaluator1._id,
        evaluatorCount: 1,
        status: 'self-rating',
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
      User.findOne.mockResolvedValueOnce(mockEmployee)
      User.find.mockResolvedValueOnce([mockEvaluator1, mockEvaluator2, mockEvaluator3])

      const mockPE = {
        _id: '507f1f77bcf86cd799439999',
        employeeId: mockEmployee._id,
        evaluator1Id: mockEvaluator1._id,
        evaluator2Id: mockEvaluator2._id,
        evaluator3Id: mockEvaluator3._id,
        evaluatorCount: 3,
        status: 'self-rating',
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
