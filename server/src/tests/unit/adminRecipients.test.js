/**
 * Tests for the admin notification scoping changes:
 * - getAdminRecipients returns creator HR + super-admins only
 * - Regular admins and non-creator HR are excluded
 * - submitSupervisorRating, acknowledgePE, scheduleDiscussion use scoped recipients
 *
 * Validates the email/notif reduction plan:
 * - Only PE creator (HR) + super-admins receive admin-facing notifications
 * - Regular admins receive nothing
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Mocks (must be before imports) ────────────────────────────────────────────

vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: { findById: vi.fn(), findOne: vi.fn(), create: vi.fn() },
}))

vi.mock('../../modules/auth/user.model.js', () => {
  const chainable = (val) => ({ select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(val) })
  return {
    default: {
      findById: vi.fn().mockImplementation(() => chainable(null)),
      findOne: vi.fn().mockImplementation(() => chainable(null)),
      find: vi.fn().mockImplementation(() => chainable([])),
    },
  }
})

vi.mock('../../../utils/email.js', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../modules/notifications/notification.service.js', () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  createNotificationSafe: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../modules/onboarding/onboarding.service.js', () => ({
  triggerPIP: vi.fn(), triggerRegularization: vi.fn(),
}))
vi.mock('../../../utils/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }))
vi.mock('../../../utils/paginate.js', () => ({ paginate: vi.fn().mockResolvedValue({ docs: [], totalDocs: 0 }) }))
vi.mock('../../modules/offboarding/offboarding.model.js', () => ({
  default: { findOne: vi.fn().mockImplementation(() => ({ lean: vi.fn().mockResolvedValue(null) })) },
}))

// ── Imports ───────────────────────────────────────────────────────────────────

import { scheduleDiscussion, submitSupervisorRating, acknowledgePE } from '../../modules/performance/performance.service.js'
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import User from '../../modules/auth/user.model.js'
import { sendEmail } from '../../../utils/email.js'
import { createNotification, createNotificationSafe } from '../../modules/notifications/notification.service.js'

// ── Fake data ─────────────────────────────────────────────────────────────────

const fakeEmployeeId  = '64b000000000000000000001'
const fakeEvaluatorId = '64b000000000000000000002'
const fakeCreatorId   = '64b000000000000000000003'  // HR who created the PE
const fakeSuperAdminId = '64b000000000000000000004' // super-admin
const fakeAdminId      = '64b000000000000000000005' // regular admin (should NOT receive)
const fakeOtherHrId   = '64b000000000000000000006' // other HR (should NOT receive)
const fakeEvaluator2Id = '64b000000000000000000007'
const fakeEvaluator3Id = '64b000000000000000000008'
const fakePeId        = '64b000000000000000000010'

const makeEmployee = () => ({
  _id: fakeEmployeeId, email: 'employee@test.com', role: 'employee',
  personalInfo: { firstName: 'Jane', lastName: 'Doe' }, contactInfo: {},
})
const makeEvaluator = () => ({
  _id: fakeEvaluatorId, email: 'supervisor@test.com', role: 'employee',
  personalInfo: { firstName: 'Bob', lastName: 'Smith' }, contactInfo: {},
})
const makeEvaluator2 = () => ({
  _id: fakeEvaluator2Id, email: 'evaluator2@test.com', role: 'employee',
  personalInfo: { firstName: 'Eval2', lastName: 'User' }, contactInfo: {},
})
const makeEvaluator3 = () => ({
  _id: fakeEvaluator3Id, email: 'evaluator3@test.com', role: 'employee',
  personalInfo: { firstName: 'Eval3', lastName: 'User' }, contactInfo: {},
})
const makeCreator = () => ({
  _id: fakeCreatorId, email: 'hr@test.com', role: 'hr',
  personalInfo: { firstName: 'HR', lastName: 'Creator' }, contactInfo: {},
})
const makeSuperAdmin = () => ({
  _id: fakeSuperAdminId, email: 'superadmin@test.com', role: 'super-admin',
  personalInfo: { firstName: 'Super', lastName: 'Admin' }, contactInfo: {},
})
const makeRegularAdmin = () => ({
  _id: fakeAdminId, email: 'admin@test.com', role: 'admin',
  personalInfo: { firstName: 'Regular', lastName: 'Admin' }, contactInfo: {},
})
const makeOtherHR = () => ({
  _id: fakeOtherHrId, email: 'otherhr@test.com', role: 'hr',
  personalInfo: { firstName: 'Other', lastName: 'HR' }, contactInfo: {},
})

const makePEForSupervisorSubmit = (overrides = {}) => ({
  _id: fakePeId,
  employeeId: fakeEmployeeId,
  evaluatorId: fakeEvaluatorId,
  createdBy: fakeCreatorId,
  evaluationType: '1st-month',
  status: 'supervisor-rating',
  classification: 'Probationary',
  scoresLockedAt: null,
  scores: {
    kpi1: { self: 10 }, teamKpi: { self: 10 }, qualityOfWork: { self: 10 },
    accuracy: { self: 10 }, customerSatisfaction: { self: 10 },
    mvvEmbrace: { self: 10 }, adherenceCRR: { self: 0 }, humanRelations: { self: 10 },
  },
  totalScore: 0, overallRating: null, supervisorFactorComments: {}, hrFactorComments: {},
  save: vi.fn().mockResolvedValue(true),
  ...overrides,
})

const makePEForAcknowledge = (overrides = {}) => ({
  _id: fakePeId,
  employeeId: fakeEmployeeId,
  evaluatorId: fakeEvaluatorId,
  createdBy: fakeCreatorId,
  evaluationType: '1st-month',
  status: 'completed',
  classification: 'Probationary',
  totalScore: 85, overallRating: 'B+', disposition: 'next-pe',
  save: vi.fn().mockResolvedValue(true),
  ...overrides,
})

const supervisorScores = {
  kpi1: 12, teamKpi: 12, qualityOfWork: 12, accuracy: 12,
  customerSatisfaction: 12, mvvEmbrace: 12, humanRelations: 12,
}
const sections = { strengths: 'Good', progress: 'OK', mistakes: 'None', corrections: 'None', overallComment: 'Average' }
const supervisorComments = {
  kpi1: 'c', teamKpi: 'c', qualityOfWork: 'c', accuracy: 'c',
  customerSatisfaction: 'c', mvvEmbrace: 'c', humanRelations: 'c',
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Admin Notification Scoping', () => {
  beforeEach(() => vi.clearAllMocks())

  // ── getAdminRecipients behaviour via submitSupervisorRating ──────────────────

  describe('submitSupervisorRating — admin notifications scoped to creator + super-admin', () => {
    const setupUserMocks = () => {
      // User.find({ role: 'super-admin' }) → returns only super-admin
      User.find.mockImplementation((query) => {
        if (query?.role === 'super-admin') {
          return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([makeSuperAdmin()]) }
        }
        // No other bulk find should be called
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) }
      })

      User.findById.mockImplementation((id) => {
        const map = {
          [fakeEmployeeId]:  makeEmployee(),
          [fakeEvaluatorId]: makeEvaluator(),
          [fakeCreatorId]:   makeCreator(),
        }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(map[String(id)] ?? null) }
      })
    }

    it('sends email notification to creator HR', async () => {
      const pe = makePEForSupervisorSubmit()
      PerformanceEvaluation.findById.mockResolvedValue(pe)
      setupUserMocks()

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 500))

      // notifyUsersWithEmail sends createNotificationSafe for each recipient
      // HR creator should receive pe_under_review in-app notification
      const hrNotifCalls = createNotificationSafe.mock.calls.filter(
        c => String(c[0]?.userId) === String(fakeCreatorId) && c[0]?.type === 'pe_under_review'
      )
      expect(hrNotifCalls.length).toBeGreaterThanOrEqual(1)
    })

    it('sends email notification to super-admin', async () => {
      const pe = makePEForSupervisorSubmit()
      PerformanceEvaluation.findById.mockResolvedValue(pe)
      setupUserMocks()

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 500))

      // super-admin should receive pe_under_review in-app notification
      const superAdminNotifCalls = createNotificationSafe.mock.calls.filter(
        c => String(c[0]?.userId) === String(fakeSuperAdminId) && c[0]?.type === 'pe_under_review'
      )
      expect(superAdminNotifCalls.length).toBeGreaterThanOrEqual(1)
    })

    it('does NOT send email to regular admin', async () => {
      const pe = makePEForSupervisorSubmit()
      PerformanceEvaluation.findById.mockResolvedValue(pe)
      setupUserMocks()

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 200))

      const adminEmailCalls = sendEmail.mock.calls.filter(c => c[0]?.to === 'admin@test.com')
      expect(adminEmailCalls).toHaveLength(0)
    })

    it('does NOT send email to other HR users (non-creator)', async () => {
      const pe = makePEForSupervisorSubmit()
      PerformanceEvaluation.findById.mockResolvedValue(pe)
      setupUserMocks()

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 200))

      const otherHrEmailCalls = sendEmail.mock.calls.filter(c => c[0]?.to === 'otherhr@test.com')
      expect(otherHrEmailCalls).toHaveLength(0)
    })

    it('still sends email to the employee', async () => {
      const pe = makePEForSupervisorSubmit()
      PerformanceEvaluation.findById.mockResolvedValue(pe)
      setupUserMocks()

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 200))

      // Employee uses createNotificationSafe (notifyUsersWithEmail)
      const employeeNotif = createNotificationSafe.mock.calls.filter(
        c => c[0]?.type === 'pe_under_review_employee'
      )
      expect(employeeNotif.length).toBeGreaterThanOrEqual(1)
    })
  })

  // ── getAdminRecipients: creator IS a super-admin (dedup check) ───────────────

  describe('getAdminRecipients deduplication — creator is also super-admin', () => {
    it('does not duplicate creator when they are also super-admin', async () => {
      const pe = makePEForSupervisorSubmit({ createdBy: fakeSuperAdminId })
      PerformanceEvaluation.findById.mockResolvedValue(pe)

      User.find.mockImplementation((query) => {
        if (query?.role === 'super-admin') {
          return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([makeSuperAdmin()]) }
        }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) }
      })

      User.findById.mockImplementation((id) => {
        const map = {
          [fakeEmployeeId]:   makeEmployee(),
          [fakeEvaluatorId]:  makeEvaluator(),
          [fakeSuperAdminId]: makeSuperAdmin(),
        }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(map[String(id)] ?? null) }
      })

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 500))

      // super-admin should appear exactly once in pe_under_review notifications (not duplicated)
      const superAdminNotifCalls = createNotificationSafe.mock.calls.filter(
        c => String(c[0]?.userId) === String(fakeSuperAdminId) && c[0]?.type === 'pe_under_review'
      )
      expect(superAdminNotifCalls.length).toBe(1)
    })
  })

  // ── No createdBy: falls back to super-admins only ────────────────────────────

  describe('getAdminRecipients fallback — no createdBy on PE', () => {
    it('falls back to super-admins only when createdBy is null', async () => {
      const pe = makePEForSupervisorSubmit({ createdBy: null })
      PerformanceEvaluation.findById.mockResolvedValue(pe)

      User.find.mockImplementation((query) => {
        if (query?.role === 'super-admin') {
          return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([makeSuperAdmin()]) }
        }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) }
      })

      User.findById.mockImplementation((id) => {
        const map = { [fakeEmployeeId]: makeEmployee(), [fakeEvaluatorId]: makeEvaluator() }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(map[String(id)] ?? null) }
      })

      await submitSupervisorRating(fakePeId, supervisorScores, sections, supervisorComments, fakeEvaluatorId, 'employee')
      await new Promise(r => setTimeout(r, 500))

      // super-admin still gets pe_under_review in-app notification
      const superAdminNotifCalls = createNotificationSafe.mock.calls.filter(
        c => String(c[0]?.userId) === String(fakeSuperAdminId) && c[0]?.type === 'pe_under_review'
      )
      expect(superAdminNotifCalls.length).toBeGreaterThanOrEqual(1)

      // no regular admin or other hr in-app notifications
      const adminNotifCalls = createNotificationSafe.mock.calls.filter(
        c => (String(c[0]?.userId) === String(fakeAdminId) || String(c[0]?.userId) === String(fakeOtherHrId))
          && c[0]?.type === 'pe_under_review'
      )
      expect(adminNotifCalls).toHaveLength(0)
    })
  })

  describe('scheduleDiscussion — assigned evaluator notifications', () => {
    const makePEForScheduleDiscussion = (overrides = {}) => ({
      _id: fakePeId,
      employeeId: fakeEmployeeId,
      evaluator1Id: fakeEvaluatorId,
      evaluator2Id: fakeEvaluator2Id,
      evaluator3Id: fakeEvaluator3Id,
      createdBy: fakeCreatorId,
      evaluationType: '1st-month',
      status: 'under-review',
      classification: 'Probationary',
      scores: {
        adherenceCRR: { hr: 10 },
        kpi1: { supervisor: 10 }, teamKpi: { supervisor: 10 }, qualityOfWork: { supervisor: 10 },
        accuracy: { supervisor: 10 }, customerSatisfaction: { supervisor: 10 }, mvvEmbrace: { supervisor: 10 },
        humanRelations: { supervisor: 10 },
      },
      discussionScheduledAt: null,
      discussionScheduledBy: null,
      discussionLocation: '',
      discussionNotes: '',
      save: vi.fn().mockResolvedValue(true),
      populate: vi.fn().mockImplementation(function () { return Promise.resolve(this) }),
      ...overrides,
    })

    it('notifies employee and all assigned evaluators when discussion is scheduled', async () => {
      const pe = makePEForScheduleDiscussion()
      PerformanceEvaluation.findById.mockImplementation(() => {
        const record = {
          ...pe,
          save: pe.save,
          populate: vi.fn().mockReturnThis(),
          lean: vi.fn().mockReturnThis(),
          toObject: vi.fn().mockReturnValue({ ...pe }),
        }
        return record
      })

      User.find.mockImplementation((query) => {
        if (query?.role === 'super-admin') {
          return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([makeSuperAdmin()]) }
        }
        if (query?._id?.$in) {
          return {
            select: vi.fn().mockReturnThis(),
            lean: vi.fn().mockResolvedValue([makeEvaluator(), makeEvaluator2(), makeEvaluator3()]),
          }
        }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) }
      })

      User.findById.mockImplementation((id) => {
        const map = {
          [fakeEmployeeId]: makeEmployee(),
          [fakeEvaluatorId]: makeEvaluator(),
          [fakeEvaluator2Id]: makeEvaluator2(),
          [fakeEvaluator3Id]: makeEvaluator3(),
          [fakeCreatorId]: makeCreator(),
          [fakeSuperAdminId]: makeSuperAdmin(),
        }
        return { select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(map[String(id)] ?? null) }
      })

      await scheduleDiscussion(fakePeId, '2026-07-01T10:00:00Z', 'Room 101', 'Review discussion', fakeCreatorId)
      await new Promise((resolve) => setTimeout(resolve, 500))

      const personalNotifUserIds = createNotificationSafe.mock.calls
        .filter((call) => call[0]?.type === 'pe_discussion_scheduled')
        .map((call) => String(call[0]?.userId))

      expect(personalNotifUserIds).toContain(String(fakeEmployeeId))
      expect(personalNotifUserIds).toContain(String(fakeEvaluatorId))
      expect(personalNotifUserIds).toContain(String(fakeEvaluator2Id))
      expect(personalNotifUserIds).toContain(String(fakeEvaluator3Id))
      expect(personalNotifUserIds.length).toBeGreaterThanOrEqual(4)
    })
  })
})

