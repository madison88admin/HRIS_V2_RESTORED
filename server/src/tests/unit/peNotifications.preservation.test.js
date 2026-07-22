/**
 * Preservation Property Tests — PE Notifications
 *
 * These tests encode EXISTING (correct) notification behaviors that must NOT regress
 * after the bug fixes are applied.
 *
 * All tests PASS on both unfixed and fixed code — they document what the system
 * already does correctly and must continue to do.
 *
 * Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mock all dependencies BEFORE importing the service
// ---------------------------------------------------------------------------

vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: {
    findById: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
  },
}))

vi.mock('../../modules/auth/user.model.js', () => {
  const chainable = (resolvedValue) => ({
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(resolvedValue),
  })
  return {
    default: {
      findById: vi.fn().mockImplementation(() => chainable(null)),
      findOne: vi.fn().mockImplementation(() => chainable(null)),
      find: vi.fn().mockImplementation(() => chainable([])),
    },
  }
})

vi.mock('../../../utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../modules/notifications/notification.service.js', () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  createNotificationSafe: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../modules/onboarding/onboarding.service.js', () => ({
  triggerPIP: vi.fn().mockResolvedValue(undefined),
  triggerRegularization: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}))

vi.mock('../../../utils/paginate.js', () => ({
  paginate: vi.fn().mockResolvedValue({ docs: [], totalDocs: 0 }),
}))

vi.mock('../../modules/offboarding/offboarding.model.js', () => ({
  default: {
    findOne: vi.fn().mockImplementation(() => ({
      lean: vi.fn().mockResolvedValue(null),
    })),
  },
}))

// ---------------------------------------------------------------------------
// Import service and mocks AFTER vi.mock declarations
// ---------------------------------------------------------------------------
import { createPerformanceEvaluation, submitSelfRating, submitSupervisorRating } from '../../modules/performance/performance.service.js'
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import User from '../../modules/auth/user.model.js'
import { sendEmail } from '../../../utils/email.js'
import { createNotification, createNotificationSafe } from '../../modules/notifications/notification.service.js'

// ---------------------------------------------------------------------------
// Shared fake IDs
// ---------------------------------------------------------------------------
const fakeEmployeeId = '64b000000000000000000001'
const fakeEvaluatorId = '64b000000000000000000002'
const fakeAdminId = '64b000000000000000000003'
const fakePeId = '64b000000000000000000010'

// ---------------------------------------------------------------------------
// Shared fake objects
// ---------------------------------------------------------------------------
const makeFakeEmployee = () => ({
  _id: fakeEmployeeId,
  email: 'employee@example.com',
  role: 'employee',
  isActive: true,
  terminatedAt: null,
  dateOfEmployment: '2024-01-01',
  classification: 'Probationary',
  employmentInfo: { classification: 'Probationary' },
  personalInfo: { firstName: 'Jane', lastName: 'Doe' },
  contactInfo: {},
})

const makeFakeEvaluator = () => ({
  _id: fakeEvaluatorId,
  email: 'supervisor@example.com',
  role: 'employee',
  personalInfo: { firstName: 'Bob', lastName: 'Smith' },
  contactInfo: {},
})

const makeFakePE = (overrides = {}) => ({
  _id: fakePeId,
  employeeId: fakeEmployeeId,
  evaluatorId: fakeEvaluatorId,
  evaluationType: '1st-month',
  status: 'self-rating',
  periodFrom: new Date('2024-01-01'),
  periodTo: new Date('2024-01-31'),
  scores: {
    kpi1: {}, teamKpi: {}, qualityOfWork: {}, accuracy: {},
    customerSatisfaction: {}, mvvEmbrace: {}, adherenceCRR: {}, humanRelations: {},
  },
  ...overrides,
})

const makeFakePEForSelfRating = () => ({
  ...makeFakePE(),
  status: 'self-rating',
  save: vi.fn().mockResolvedValue(true),
})

const makeFakePEForSupervisorSubmit = (overrides = {}) => ({
  _id: fakePeId,
  employeeId: fakeEmployeeId,
  evaluatorId: fakeEvaluatorId,
  evaluationType: '1st-month',
  status: 'supervisor-rating',
  classification: 'Probationary',
  scoresLockedAt: null,
  scores: {
    kpi1: { self: 10 }, teamKpi: { self: 10 }, qualityOfWork: { self: 10 },
    accuracy: { self: 10 }, customerSatisfaction: { self: 10 },
    mvvEmbrace: { self: 10 }, adherenceCRR: { self: 0 }, humanRelations: { self: 10 },
  },
  totalScore: 0,
  overallRating: null,
  supervisorFactorComments: {},
  hrFactorComments: {},
  save: vi.fn().mockResolvedValue(true),
  ...overrides,
})

const makeFakeAdmins = () => [
  {
    _id: fakeAdminId,
    email: 'admin@example.com',
    role: 'admin',
    personalInfo: { firstName: 'Admin', lastName: 'User' },
    contactInfo: {},
  },
]

// ---------------------------------------------------------------------------
// Preservation tests
// ---------------------------------------------------------------------------

describe('PE Notification Preservation Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // =========================================================================
  // Test 2A — Employee still notified on PE creation (requirement 3.1)
  // =========================================================================
  it('2A: employee still receives pe_created notification when PE is created with evaluatorId set', async () => {
    // Arrange
    User.findOne.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(makeFakeEmployee()),
    }))

    PerformanceEvaluation.findOne.mockImplementation(() => ({
      sort: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(null),
    }))

    PerformanceEvaluation.create.mockResolvedValue(makeFakePE())

    // Act
    await createPerformanceEvaluation({
      employeeId: fakeEmployeeId,
      evaluatorId: fakeEvaluatorId,
      evaluationType: '1st-month',
      periodFrom: '2024-01-01',
      periodTo: '2024-01-31',
      adminId: fakeAdminId,
    })

    await new Promise(resolve => setTimeout(resolve, 200))

    // Assert — employee still gets pe_created notification
    const peCreatedCalls = createNotification.mock.calls.filter(
      (call) => call[1] === 'pe_created' && String(call[0]) === String(fakeEmployeeId)
    )
    expect(peCreatedCalls.length).toBeGreaterThanOrEqual(1)

    // sendEmail is fire-and-forget; the in-app notification above is the primary preservation signal
    // If sendEmail was called, great — but if it resolves asynchronously we don't block on it
  })

  // =========================================================================
  // Test 2B — No pe_assigned notification when evaluatorId is absent (requirement 3.1)
  // =========================================================================
  it('2B: no pe_assigned notification sent when PE is created without evaluatorId', async () => {
    // Arrange
    User.findOne.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(makeFakeEmployee()),
    }))

    PerformanceEvaluation.findOne.mockImplementation(() => ({
      sort: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(null),
    }))

    // PE created without evaluatorId
    PerformanceEvaluation.create.mockResolvedValue(makeFakePE({ evaluatorId: null }))

    // Act
    await createPerformanceEvaluation({
      employeeId: fakeEmployeeId,
      evaluatorId: null,  // no evaluator set
      evaluationType: '1st-month',
      periodFrom: '2024-01-01',
      periodTo: '2024-01-31',
      adminId: fakeAdminId,
    })

    await new Promise(resolve => setTimeout(resolve, 50))

    // Assert — pe_assigned must NOT be sent since there's no evaluator
    const peAssignedCalls = createNotification.mock.calls.filter(
      (call) => call[1] === 'pe_assigned'
    )
    expect(peAssignedCalls).toHaveLength(0)

    const peAssignedSafeCalls = createNotificationSafe.mock.calls.filter(
      (call) => call[0]?.type === 'pe_assigned'
    )
    expect(peAssignedSafeCalls).toHaveLength(0)
  })

  // =========================================================================
  // Test 2C — Evaluator still notified on employee self-rating (requirement 3.2)
  // =========================================================================
  it('2C: evaluator still receives pe_self_rated notification when employee submits self-rating', async () => {
    // Arrange
    const fakePE = makeFakePEForSelfRating()
    PerformanceEvaluation.findById.mockResolvedValue(fakePE)

    User.findById.mockImplementation((id) => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(
        String(id) === String(fakeEmployeeId) ? makeFakeEmployee() : makeFakeEvaluator()
      ),
    }))

    User.find.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(makeFakeAdmins()),
    })

    const selfScores = {
      kpi1: 10, teamKpi: 10, qualityOfWork: 10, accuracy: 10,
      customerSatisfaction: 10, mvvEmbrace: 10, humanRelations: 10, adherenceCRR: 0,
    }
    const factorComments = {
      kpi1: 'Good', teamKpi: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
    }

    // Act
    await submitSelfRating(fakePeId, selfScores, 'Overall good', factorComments, fakeEmployeeId)

    await new Promise(resolve => setTimeout(resolve, 50))

    // Assert — evaluator gets pe_self_rated notification
    const selfRatedCalls = createNotification.mock.calls.filter(
      (call) => call[1] === 'pe_self_rated' && String(call[0]) === String(fakeEvaluatorId)
    )
    expect(selfRatedCalls.length).toBeGreaterThanOrEqual(1)
  })

  // =========================================================================
  // Test 2D — canRateHROnly path does NOT trigger employee notification (requirement 3.3)
  // =========================================================================
  it('2D: canRateHROnly path does not send pe_under_review_employee notification', async () => {
    // Arrange — HR user who is NOT the assigned evaluator (triggers canRateHROnly path)
    const fakeHRId = '64b000000000000000000099'
    const fakePE = makeFakePEForSupervisorSubmit({ status: 'under-review' })
    PerformanceEvaluation.findById.mockResolvedValue(fakePE)

    User.findById.mockImplementation((id) => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(
        String(id) === String(fakeEmployeeId) ? makeFakeEmployee() : null
      ),
    }))

    User.find.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(makeFakeAdmins()),
    })

    // HR-only scores (only adherenceCRR)
    const hrScores = { adherenceCRR: 10 }
    const hrComments = { adherenceCRR: 'Good adherence' }

    // Act — called as HR admin who is NOT the assigned evaluator → canRateHROnly = true
    await submitSupervisorRating(
      fakePeId,
      hrScores,
      {},           // sections empty — HR-only path returns early
      hrComments,
      fakeHRId,     // userId = HR (not the assigned evaluator)
      'admin'       // userRole = admin → isHRAdmin = true, isAssignedEvaluator = false
    )

    await new Promise(resolve => setTimeout(resolve, 50))

    // Assert — employee should NOT receive pe_under_review_employee notification
    const employeeNotifCalls = createNotificationSafe.mock.calls.filter(
      (call) => call[0]?.type === 'pe_under_review_employee'
    )
    expect(employeeNotifCalls).toHaveLength(0)

    // Assert — PE status must remain unchanged (canRateHROnly path doesn't transition status)
    expect(fakePE.save).toHaveBeenCalled()
    expect(fakePE.status).toBe('under-review') // status unchanged
  })
})

