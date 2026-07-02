import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { requireAnyAssignedEvaluator, hasAdminOrHrRole } from '../performance.middleware.js'
import PerformanceEvaluation from '../performanceEvaluation.model.js'

// Mock the PerformanceEvaluation model
vi.mock('../performanceEvaluation.model.js')

describe('requireAnyAssignedEvaluator Middleware', () => {
  let req, res, next
  let mockPE

  beforeEach(() => {
    // Setup mock request/response
    req = {
      params: { id: 'pe-123' },
      user: {
        _id: 'user-456',
        role: 'employee',
      },
      pe: null,
    }

    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    }

    next = vi.fn()

    // Setup mock PE document
    mockPE = {
      _id: 'pe-123',
      evaluator1Id: 'eval1-789',
      evaluator2Id: 'eval2-890',
      evaluator3Id: 'eval3-901',
      status: 'deliberation',
    }

    // Mock the findById().lean() chain
    PerformanceEvaluation.findById = vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(mockPE),
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('Access Control - HR Admin', () => {
    it('should allow HR Admin to access even if not an evaluator', async () => {
      req.user.role = 'hr'
      req.user._id = 'non-evaluator-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })

    it('should allow super-admin to access', async () => {
      req.user.role = 'super-admin'
      req.user._id = 'non-evaluator-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })

    it('should allow admin to access', async () => {
      req.user.role = 'admin'
      req.user._id = 'non-evaluator-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })
  })

  describe('Access Control - Assigned Evaluators', () => {
    it('should allow Evaluator 1 to access', async () => {
      req.user._id = 'eval1-789'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })

    it('should allow Evaluator 2 to access', async () => {
      req.user._id = 'eval2-890'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })

    it('should allow Evaluator 3 to access', async () => {
      req.user._id = 'eval3-901'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })

    it('should allow Evaluator 1 to access with req.user.id as fallback', async () => {
      req.user._id = undefined
      req.user.id = 'eval1-789'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
      expect(res.status).not.toHaveBeenCalled()
    })
  })

  describe('Access Control - Denial Cases', () => {
    it('should reject user who is neither HR Admin nor assigned evaluator with 403', async () => {
      req.user._id = 'random-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.status).toHaveBeenCalledWith(403)
      expect(res.json).toHaveBeenCalledWith({
        message: 'Access restricted to HR Admin or assigned evaluators',
      })
      expect(next).not.toHaveBeenCalled()
    })

    it('should reject employee who is not an evaluator with 403', async () => {
      req.user.role = 'employee'
      req.user._id = 'employee-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.status).toHaveBeenCalledWith(403)
      expect(res.json).toHaveBeenCalledWith({
        message: 'Access restricted to HR Admin or assigned evaluators',
      })
      expect(next).not.toHaveBeenCalled()
    })
  })

  describe('PE Loading and Caching', () => {
    it('should load PE from database when req.pe is not set', async () => {
      req.user._id = 'eval1-789'
      req.pe = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(PerformanceEvaluation.findById).toHaveBeenCalledWith('pe-123')
      expect(req.pe).toBe(mockPE)
      expect(next).toHaveBeenCalledOnce()
    })

    it('should use pre-loaded req.pe without querying database', async () => {
      req.user._id = 'eval1-789'
      req.pe = mockPE

      await requireAnyAssignedEvaluator(req, res, next)

      expect(PerformanceEvaluation.findById).not.toHaveBeenCalled()
      expect(next).toHaveBeenCalledOnce()
    })

    it('should return 404 when PE is not found in database', async () => {
      req.user._id = 'eval1-789'
      req.pe = null
      PerformanceEvaluation.findById = vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(null),
      })

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.status).toHaveBeenCalledWith(404)
      expect(res.json).toHaveBeenCalledWith({ message: 'PE not found' })
      expect(next).not.toHaveBeenCalled()
    })

    it('should attach PE to req.pe after loading from database', async () => {
      req.user._id = 'eval1-789'
      req.pe = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(req.pe).toBe(mockPE)
    })
  })

  describe('Edge Cases - Optional Evaluators', () => {
    it('should allow access when evaluator2Id is null', async () => {
      req.user._id = 'eval1-789'
      mockPE.evaluator2Id = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })

    it('should allow access when evaluator3Id is null', async () => {
      req.user._id = 'eval1-789'
      mockPE.evaluator3Id = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })

    it('should allow access when only evaluator1Id is set', async () => {
      req.user._id = 'eval1-789'
      mockPE.evaluator2Id = null
      mockPE.evaluator3Id = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })

    it('should reject access to null evaluator slots', async () => {
      req.user._id = 'eval2-890'
      mockPE.evaluator2Id = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.status).toHaveBeenCalledWith(403)
    })
  })

  describe('Error Handling', () => {
    it('should pass database errors to next middleware', async () => {
      const dbError = new Error('Database connection failed')
      PerformanceEvaluation.findById = vi.fn().mockReturnValue({
        lean: vi.fn().mockRejectedValue(dbError),
      })
      req.user._id = 'eval1-789'
      req.pe = null

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledWith(dbError)
    })

    it('should handle missing user ID gracefully', async () => {
      req.user._id = undefined
      req.user.id = undefined

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.status).toHaveBeenCalledWith(403)
    })
  })

  describe('User ID Conversion', () => {
    it('should convert ObjectId to string for comparison', async () => {
      req.user._id = { toString: () => 'eval1-789' }

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })

    it('should handle numeric evaluator IDs', async () => {
      mockPE.evaluator1Id = 123
      req.user._id = '123'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })
  })

  describe('Requirements Compliance', () => {
    it('should satisfy Requirement 13.3: allow HR Admin', async () => {
      req.user.role = 'hr'
      req.user._id = 'non-evaluator'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })

    it('should satisfy Requirement 13.3: allow assigned evaluators', async () => {
      req.user._id = 'eval2-890'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(next).toHaveBeenCalledOnce()
    })

    it('should satisfy Requirement 13.3: return 403 for unauthorized users', async () => {
      req.user._id = 'unauthorized-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.status).toHaveBeenCalledWith(403)
    })

    it('should satisfy Requirement 13.8: return descriptive 403 message', async () => {
      req.user._id = 'unauthorized-user'

      await requireAnyAssignedEvaluator(req, res, next)

      expect(res.json).toHaveBeenCalledWith({
        message: 'Access restricted to HR Admin or assigned evaluators',
      })
    })
  })
})
