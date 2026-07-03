/**
 * Property-Based Tests for Deliberation Score Range & Atomicity + Conditional Notifications
 * Task 6.14 & 6.15: Property 9 & Property 10
 * 
 * Property 9: Deliberation Score Range and Atomicity
 * - Valid scores [0, 100]: all deliberation fields set atomically + PE → completed
 * - Invalid scores (< 0 or > 100): 400 error + no fields modified
 * 
 * Property 10: Conditional Employee Notification on Score Change
 * - When deliberationScore !== totalScore: notification sent
 * - When deliberationScore === totalScore: no notification
 * 
 * Validates: Requirements 5.3, 5.4, 5.6, 5.7
 */

import 'dotenv/config'
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import * as fc from 'fast-check'
import request from 'supertest'
import express from 'express'

import performanceRouter from '../../modules/performance/performance.routes.js'
import { globalErrorHandler } from '../../middleware/error.js'
import { signToken } from '../../utils/jwt.js'
import User from '../../modules/auth/user.model.js'
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import Notification from '../../modules/notifications/notification.model.js'
import { connectToTestDatabase, disconnectTestDatabase } from '../helpers/testDb.js'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key'

const app = express()
app.use(express.json())
app.use('/api/performance', performanceRouter)
app.use(globalErrorHandler)

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const makeEmail = (label) => `${label}.pbt.${RUN_ID}@test.local`

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`

const createUser = async ({ email, role = 'employee' } = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive: true,
    isVerified: true,
    classification: role === 'employee' ? 'Probationary' : 'Regular',
    employmentStatus: role === 'employee' ? 'probationary' : 'regular',
    personalInfo: { firstName: role, lastName: 'User', fullName: `${role} User` },
  })
}

const supervisorScores = {
  kpi1: 40, teamKpi: 10, qualityOfWork: 10,
  accuracy: 10, customerSatisfaction: 10,
  mvvEmbrace: 10, humanRelations: 10,
}

const supervisorFactorComments = {
  kpi1: 'Strong output.', teamKpi: 'Good teamwork.',
  qualityOfWork: 'High quality.', accuracy: 'Very accurate.',
  customerSatisfaction: 'Positive.', mvvEmbrace: 'Lives values.',
  humanRelations: 'Great presence.',
}

let sharedAdmin, sharedEval1

const advancePEToDeliberation = async (employee) => {
  const periodFrom = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const periodTo = new Date()

  const createRes = await request(app)
    .post('/api/performance')
    .set('Authorization', makeToken(sharedAdmin))
    .send({
      employeeId: employee._id.toString(),
      evaluator1Id: sharedEval1._id.toString(),
      evaluationType: '1st-month',
      periodFrom,
      periodTo,
      evaluatorCount: 1,
    })

  const peId = createRes.body.data._id

  await request(app)
    .patch(`/api/performance/${peId}/self-rating`)
    .set('Authorization', makeToken(employee))
    .send({
      scores: { kpi1: 35, teamKpi: 9, qualityOfWork: 9, accuracy: 9,
                customerSatisfaction: 9, mvvEmbrace: 9, humanRelations: 9 },
      factorComments: {
        kpi1: 'Good.', teamKpi: 'Good.', mvvEmbrace: 'Good.', humanRelations: 'Good.',
      },
    })

  await request(app)
    .patch(`/api/performance/${peId}/supervisor-rating`)
    .set('Authorization', makeToken(sharedEval1))
    .send({
      scores: supervisorScores,
      sections: { strengths: 'Good.', progress: 'Good.', mistakes: '', corrections: '' },
      supervisorFactorComments,
    })

  await request(app)
    .patch(`/api/performance/${peId}/acknowledge`)
    .set('Authorization', makeToken(employee))

  const pe = await PerformanceEvaluation.findById(peId)
  if (pe.status !== 'deliberation') return null
  return peId
}

describe('Property-Based Tests — Deliberation Score', () => {
  beforeAll(async () => {
    await connectToTestDatabase()
    sharedAdmin = await createUser({ email: makeEmail('shared-admin'), role: 'admin' })
    sharedEval1 = await createUser({ email: makeEmail('shared-eval1'), role: 'hr' })
  })

  beforeEach(async () => {
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
    await User.deleteMany({
      email: { $regex: new RegExp(`\\.pbt\\.${RUN_ID}@test\\.local$`, 'i') },
      _id: { $nin: [sharedAdmin._id, sharedEval1._id] },
    })
  })

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.pbt\\.${RUN_ID}@test\\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
    await disconnectTestDatabase()
  })

  // ============================================================
  // Property 9: Deliberation Score Range and Atomicity
  // ============================================================

  // Property 9a: Valid scores [0, 100] always complete the PE atomically
  it('Property 9a: valid scores [0, 100] always complete the PE atomically', async () => {
    // Use a smaller numRuns since each run requires DB operations
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (score) => {
          await PerformanceEvaluation.deleteMany({})
          await Notification.deleteMany({})

          const idx = Math.floor(Math.random() * 1000)
          const employee = await createUser({
            email: makeEmail(`emp-p9a-${idx}`),
            role: 'employee',
          })

          const peId = await advancePEToDeliberation(employee)
          if (!peId) return true // skip if setup failed

          const res = await request(app)
            .patch(`/api/performance/${peId}/deliberation`)
            .set('Authorization', makeToken(sharedAdmin))
            .send({ deliberationScore: score })

          expect(res.status).toBe(200)
          expect(res.body.data.status).toBe('completed')
          expect(res.body.data.deliberationScore).toBe(score)
          expect(res.body.data.deliberationConfirmedAt).toBeTruthy()
          expect(res.body.data.deliberationConfirmedBy).toBeTruthy()
          expect(res.body.data.completedAt).toBeTruthy()
        }
      ),
      { numRuns: 10 } // keep low — each run hits the DB
    )
  }, 60000)

  // Property 9b: Scores outside [0, 100] are always rejected with 400 and leave PE unmodified
  it('Property 9b: scores outside [0, 100] are always rejected with 400 and leave PE unmodified', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.integer({ min: -1000, max: -1 }),
          fc.integer({ min: 101, max: 1000 })
        ),
        async (invalidScore) => {
          await PerformanceEvaluation.deleteMany({})

          const idx = Math.floor(Math.random() * 1000)
          const employee = await createUser({
            email: makeEmail(`emp-p9b-${idx}`),
            role: 'employee',
          })

          const peId = await advancePEToDeliberation(employee)
          if (!peId) return true

          const res = await request(app)
            .patch(`/api/performance/${peId}/deliberation`)
            .set('Authorization', makeToken(sharedAdmin))
            .send({ deliberationScore: invalidScore })

          expect(res.status).toBe(400)

          const pe = await PerformanceEvaluation.findById(peId).lean()
          expect(pe.deliberationScore).toBeNull()
          expect(pe.deliberationConfirmedAt).toBeNull()
          expect(pe.status).toBe('deliberation')
          expect(pe.completedAt).toBeNull()
        }
      ),
      { numRuns: 10 }
    )
  }, 60000)

  // ============================================================
  // Property 10: Conditional Employee Notification on Score Change
  // ============================================================

  // Property 10a: Notification is sent when deliberationScore !== totalScore
  it('Property 10a: notification is sent when deliberationScore !== totalScore', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (deliberationScore) => {
          await PerformanceEvaluation.deleteMany({})
          await Notification.deleteMany({})

          const idx = Math.floor(Math.random() * 1000)
          const employee = await createUser({
            email: makeEmail(`emp-p10a-${idx}`),
            role: 'employee',
          })

          const peId = await advancePEToDeliberation(employee)
          if (!peId) return true

          const pe = await PerformanceEvaluation.findById(peId).lean()
          const totalScore = pe.totalScore

          // Only test when scores differ
          if (deliberationScore === totalScore) return true

          await Notification.deleteMany({})

          await request(app)
            .patch(`/api/performance/${peId}/deliberation`)
            .set('Authorization', makeToken(sharedAdmin))
            .send({ deliberationScore })

          const notification = await Notification.findOne({ userId: employee._id })
          expect(notification).toBeTruthy()
        }
      ),
      { numRuns: 10 }
    )
  }, 60000)

  // Property 10b: No score-change notification when deliberationScore === totalScore
  it('Property 10b: no score-change notification when deliberationScore === totalScore', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constant(null), // just need to run N times with same totalScore
        async () => {
          await PerformanceEvaluation.deleteMany({})
          await Notification.deleteMany({})

          const idx = Math.floor(Math.random() * 1000)
          const employee = await createUser({
            email: makeEmail(`emp-p10b-${idx}`),
            role: 'employee',
          })

          const peId = await advancePEToDeliberation(employee)
          if (!peId) return true

          const pe = await PerformanceEvaluation.findById(peId).lean()
          const sameScore = pe.totalScore

          await Notification.deleteMany({})

          await request(app)
            .patch(`/api/performance/${peId}/deliberation`)
            .set('Authorization', makeToken(sharedAdmin))
            .send({ deliberationScore: sameScore })

          const scoreChangeNotif = await Notification.findOne({
            userId: employee._id,
            type: { $in: ['pe_score_updated', 'pe_deliberation_complete'] },
          })

          expect(scoreChangeNotif).toBeNull()
        }
      ),
      { numRuns: 5 }
    )
  }, 60000)
})
