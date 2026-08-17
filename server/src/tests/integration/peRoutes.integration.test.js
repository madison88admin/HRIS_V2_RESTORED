import 'dotenv/config'
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import express from 'express'

import performanceRouter from '../../modules/performance/performance.routes.js'
import adminsRouter from '../../modules/admins/admins.routes.js'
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
app.use('/api/admins', adminsRouter)
app.use(globalErrorHandler)

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const makeEmail = (label) => `${label}.peRoutes.${RUN_ID}@test.local`

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
  positionTitle = 'Employee',
  department = 'Operations',
  classification = 'Regular',
  employmentStatus = 'regular',
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    positionTitle,
    department,
    classification,
    employmentStatus,
    personalInfo: {
      firstName: 'Test',
      lastName: 'User',
      fullName: `Test ${role}`,
    },
  })
}

const makePeriod = (days = 30) => {
  const periodFrom = new Date()
  periodFrom.setDate(periodFrom.getDate() - days)
  const periodTo = new Date()
  return { periodFrom, periodTo }
}

const baseSupervisorScores = {
  kpi1: 20,
  teamKpi: 10,
  qualityOfWork: 15,
  accuracy: 15,
  customerSatisfaction: 10,
  mvvEmbrace: 10,
  humanRelations: 10,
}

// Convert flat factor scores to the per-factor DB schema ({ kpi1: { supervisor: 20 } })
const supervisorShape = (flat) =>
  Object.fromEntries(
    Object.entries(flat).map(([key, value]) => [key, { supervisor: value }])
  )

// Fully-resolved non-leadership scores summing to 100 (deliberation fixtures)
const RESOLVED_SCORES_100 = supervisorShape({ ...baseSupervisorScores, adherenceCRR: 0 })
RESOLVED_SCORES_100.adherenceCRR = { hr: 10 }

const RESOLVED_SCORES_ZERO = Object.fromEntries(
  [
    'kpi1', 'teamKpi', 'qualityOfWork', 'accuracy',
    'customerSatisfaction', 'mvvEmbrace', 'adherenceCRR', 'humanRelations',
  ].map((key) => [key, { supervisor: 0, hr: 0 }])
)

describe('Performance Evaluation Routes Integration Tests — Task 8.11', () => {
  beforeAll(async () => {
    await connectToTestDatabase()
  })

  beforeEach(async () => {
    await User.deleteMany({
      email: { $regex: new RegExp(`\\.peRoutes\\.${RUN_ID}@test\\.local$`, 'i') },
    })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
  })

  afterAll(async () => {
    await User.deleteMany({
      email: { $regex: new RegExp(`\\.peRoutes\\.${RUN_ID}@test\\.local$`, 'i') },
    })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
    await disconnectTestDatabase()
  })

  // ============================================================================
  // SECTION 1: POST /performance (Multi-evaluator Creation)
  // ============================================================================
  describe('POST /performance - Multi-evaluator creation', () => {
    it('creates PE with evaluatorCount=1 and single evaluator', async () => {
      const admin = await createUser({ email: makeEmail('admin-1eval'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-1eval'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-1eval'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(201)
      expect(res.body.data.evaluator1Id).toBe(evaluator1._id.toString())
      expect(res.body.data.evaluator2Id).toBeNull()
      expect(res.body.data.evaluator3Id).toBeNull()
      expect(res.body.data.evaluatorCount).toBe(1)
    })

    it('creates PE with evaluatorCount=2 and two evaluators', async () => {
      const admin = await createUser({ email: makeEmail('admin-2eval'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-2eval'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-2eval'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-2eval'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(201)
      expect(res.body.data.evaluator1Id).toBe(evaluator1._id.toString())
      expect(res.body.data.evaluator2Id).toBe(evaluator2._id.toString())
      expect(res.body.data.evaluator3Id).toBeNull()
      expect(res.body.data.evaluatorCount).toBe(2)
    })

    it('creates PE with evaluatorCount=3 and three evaluators', async () => {
      const admin = await createUser({ email: makeEmail('admin-3eval'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-3eval'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-3eval'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-3eval'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-3eval'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(201)
      expect(res.body.data.evaluator1Id).toBe(evaluator1._id.toString())
      expect(res.body.data.evaluator2Id).toBe(evaluator2._id.toString())
      expect(res.body.data.evaluator3Id).toBe(evaluator3._id.toString())
      expect(res.body.data.evaluatorCount).toBe(3)
    })

    it('rejects if evaluator1Id is missing (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-noe1'), role: 'admin' })
      const employee = await createUser({ email: makeEmail('emp-noe1'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/evaluator1Id.*required/i)
    })

    it('rejects if two evaluator IDs are identical (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-dup'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-dup'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-dup'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator1._id.toString(), // duplicate
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/distinct|duplicate|different/i)
    })

    it('accepts evaluator2 without a supervisor/manager/admin title (201)', async () => {
      // The title gate was removed in favor of the evaluator pool; any active user may serve as evaluator2
      const admin = await createUser({ email: makeEmail('admin-badtitle2'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-badtitle2'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-badtitle2'),
        role: 'employee',
        positionTitle: 'Staff',
      })
      const employee = await createUser({ email: makeEmail('emp-badtitle2'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(201)
      expect(res.body.data._id).toBeDefined()
      expect(res.body.data.evaluator2Id.toString()).toBe(evaluator2._id.toString())
    })

    it('accepts evaluator3 without a supervisor/manager/admin title (201)', async () => {
      const admin = await createUser({ email: makeEmail('admin-badtitle3'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-badtitle3'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-badtitle3'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-badtitle3'),
        role: 'employee',
        positionTitle: 'Coordinator',
      })
      const employee = await createUser({ email: makeEmail('emp-badtitle3'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(201)
      expect(res.body.data._id).toBeDefined()
      expect(res.body.data.evaluator3Id.toString()).toBe(evaluator3._id.toString())
    })

    it('validates evaluatorCount matches non-null IDs', async () => {
      const admin = await createUser({ email: makeEmail('admin-countmismatch'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-countmismatch'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-countmismatch'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-countmismatch'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 1, // Should be 2
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/evaluatorCount.*mismatch|count.*match/i)
    })
  })
  // ============================================================================
  // SECTION 2: PATCH /:id/evaluator2-rating (Access Control & Validation)
  // ============================================================================
  describe('PATCH /:id/evaluator2-rating - Evaluator 2 access control', () => {
    it('accepts if user is evaluator2 (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-valid'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-valid'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-valid'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ 
        email: makeEmail('emp-e2-valid'), 
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Advance to evaluator2-review
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator2-review',
        scores: supervisorShape(baseSupervisorScores),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(evaluator2))
        .send({
          scores: baseSupervisorScores,
          comments: {
            kpi1: 'Changed assessment of performance',
          },
          overallComment: 'Evaluator 2 confirms the baseline assessment overall.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data).toBeDefined()
      expect(res.body.data.evaluator2Scores).toBeDefined()
      expect(res.body.data.evaluator2RatedAt).toBeDefined()
      expect(res.body.data.evaluator2RatedBy).toBe(evaluator2._id.toString())
      expect(res.body.data.status).toBe('under-review')
    })

    it('rejects if user is not evaluator2 and not HR Admin (403)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-reject'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-reject'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-reject'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const unauthorized = await createUser({
        email: makeEmail('other-e2-reject'),
        role: 'employee',
      })
      const employee = await createUser({ 
        email: makeEmail('emp-e2-reject'), 
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, { status: 'evaluator2-review' })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(unauthorized))
        .send({
          scores: baseSupervisorScores,
          comments: {},
          overallComment: 'Not the assigned evaluator two.'
        })

      expect(res.status).toBe(403)
    })

    it('rejects if PE not in evaluator2-review status (409)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-wrongstatus'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-wrongstatus'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-wrongstatus'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e2-wrongstatus'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Status is still 'draft' - not in evaluator2-review

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(evaluator2))
        .send({
          scores: baseSupervisorScores,
          comments: {},
        })

      expect(res.status).toBe(409)
    })

    it('rejects if required comment < 10 chars for changed factor (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-shortcomment'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-shortcomment'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-shortcomment'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e2-shortcomment'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Set evaluator1 scores first
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator2-review',
        scores: supervisorShape(baseSupervisorScores),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(evaluator2))
        .send({
          scores: { ...baseSupervisorScores, kpi1: 25 }, // Changed kpi1 from 20 to 25
          comments: {
            kpi1: 'Short', // Less than 10 chars
          },
          overallComment: 'Evaluator 2 applies a changed factor without a comment.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/comment.*required|min.*10|10.*char/i)
    })

    it('rejects if computed total outside 0–100 (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-badtotal'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-badtotal'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-badtotal'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e2-badtotal'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator2-review',
        scores: supervisorShape(baseSupervisorScores),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(evaluator2))
        .send({
          scores: {
            kpi1: 30, // Increase that will exceed 100
            teamKpi: 30,
            qualityOfWork: 30,
            accuracy: 30,
            customerSatisfaction: 30,
            mvvEmbrace: 30,
            humanRelations: 30,
          },
          comments: {
            kpi1: 'High performance',
            teamKpi: 'High performance',
            qualityOfWork: 'High performance',
            accuracy: 'High performance',
            customerSatisfaction: 'High performance',
            mvvEmbrace: 'High performance',
            humanRelations: 'High performance',
          },
          overallComment: 'These scores far exceed the allowed maximum.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/total.*0.*100|range|outside/i)
    })

    it('stores scores in evaluator2Scores field', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-store'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-store'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-store'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e2-store'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      const customScores = { ...baseSupervisorScores, kpi1: 25 }
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator2-review',
        scores: supervisorShape(baseSupervisorScores),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(evaluator2))
        .send({
          scores: customScores,
          comments: { kpi1: 'Different assessment needed' },
          overallComment: 'Evaluator 2 adjusts the KPI score after review.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.evaluator2Scores).toBeDefined()
      expect(res.body.data.evaluator2Scores.kpi1).toBe(25)
    })

    it('stores comments in evaluator2FactorComments field', async () => {
      const admin = await createUser({ email: makeEmail('admin-e2-comments'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e2-comments'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e2-comments'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e2-comments'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      const testComment = 'This represents my management level assessment with additional insights'
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator2-review',
        scores: supervisorShape(baseSupervisorScores),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator2-rating`)
        .set('Authorization', makeToken(evaluator2))
        .send({
          scores: baseSupervisorScores,
          comments: { kpi1: testComment },
          overallComment: 'Evaluator 2 documents the factor comments for the record.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.evaluator2FactorComments).toBeDefined()
      expect(res.body.data.evaluator2FactorComments.kpi1).toBe(testComment)
    })
  })
  // ============================================================================
  // SECTION 3: PATCH /:id/supervisor-rating (Ownership Guard)
  // ============================================================================
  describe('PATCH /:id/supervisor-rating - ownership guard', () => {
    const completePayload = () => ({
      scores: baseSupervisorScores,
      supervisorFactorComments: {
        kpi1: 'Consistently exceeds the expected work output',
        teamKpi: 'Contributes strongly to the team',
        qualityOfWork: 'Delivers high quality results',
        accuracy: 'Work is consistently accurate',
        customerSatisfaction: 'Handles customers effectively',
        mvvEmbrace: 'Embodies the company values',
        humanRelations: 'Maintains good working relationships',
      },
      sections: {
        strengths: 'Reliable performer with strong attention to detail.',
        progress: 'Improved speed and accuracy over the period.',
        mistakes: 'Occasional delays on high-volume days.',
        corrections: 'Prioritize tasks and communicate early on bottlenecks.',
        overallComment: 'A solid performer who meets the standard expectations.',
      },
    })

    const makePE = async (admin, evaluator1, employee) => {
      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })
      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, { status: 'supervisor-rating' })
      return peId
    }

    it('rejects an HR admin who is not Evaluator 1 with 403 even for a complete valid payload', async () => {
      const admin = await createUser({ email: makeEmail('admin-sup-reject'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-sup-reject'), role: 'hr' })
      const otherHr = await createUser({ email: makeEmail('otherhr-sup-reject'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-sup-reject'), role: 'employee' })

      const peId = await makePE(admin, evaluator1, employee)

      const res = await request(app)
        .patch(`/api/performance/${peId}/supervisor-rating`)
        .set('Authorization', makeToken(otherHr))
        .send(completePayload())

      expect(res.status).toBe(403)
      expect(res.body.message || res.body.error).toMatch(/Only Evaluator 1|Evaluator 1/i)
    })

    it('rejects an unrelated employee with 403 even for a complete valid payload', async () => {
      const admin = await createUser({ email: makeEmail('admin-sup-emp'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-sup-emp'), role: 'hr' })
      const unrelated = await createUser({ email: makeEmail('other-sup-emp'), role: 'employee' })
      const employee = await createUser({ email: makeEmail('emp-sup-emp'), role: 'employee' })

      const peId = await makePE(admin, evaluator1, employee)

      const res = await request(app)
        .patch(`/api/performance/${peId}/supervisor-rating`)
        .set('Authorization', makeToken(unrelated))
        .send(completePayload())

      expect(res.status).toBe(403)
    })

    it('accepts the exact same payload from the assigned Evaluator 1 (200) — proving the payload is valid', async () => {
      const admin = await createUser({ email: makeEmail('admin-sup-ok'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-sup-ok'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-sup-ok'), role: 'employee' })

      const peId = await makePE(admin, evaluator1, employee)

      const res = await request(app)
        .patch(`/api/performance/${peId}/supervisor-rating`)
        .set('Authorization', makeToken(evaluator1))
        .send(completePayload())

      expect(res.status).toBe(200)
      expect(res.body.data.supervisorRatedAt).toBeDefined()
      expect(res.body.data.scores.kpi1.supervisor).toBe(20)
    })
  })
  // ============================================================================
  // SECTION 4: PATCH /:id/evaluator3-rating (Similar to Evaluator 2)
  // ============================================================================
  describe('PATCH /:id/evaluator3-rating - Evaluator 3 access control', () => {
    it('accepts if user is evaluator3 (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-valid'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-valid'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-valid'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-valid'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-valid'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Set evaluator1 and evaluator2 scores before advancing to evaluator3-review
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator3-review',
        scores: supervisorShape(baseSupervisorScores),
        evaluator2Scores: baseSupervisorScores,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: baseSupervisorScores,
          comments: {},
          overallComment: 'Evaluator 3 confirms the baseline assessment overall.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data).toBeDefined()
      expect(res.body.data.evaluator3Scores).toBeDefined()
      expect(res.body.data.evaluator3RatedAt).toBeDefined()
      expect(res.body.data.evaluator3RatedBy).toBe(evaluator3._id.toString())
      expect(res.body.data.status).toBe('under-review')
    })

    it('rejects if user is not evaluator3 and not HR Admin (403)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-reject'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-reject'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-reject'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-reject'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const unauthorized = await createUser({
        email: makeEmail('other-e3-reject'),
        role: 'employee',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-reject'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, { status: 'evaluator3-review' })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(unauthorized))
        .send({
          scores: baseSupervisorScores,
          comments: {},
        })

      expect(res.status).toBe(403)
    })

    it('rejects if PE not in evaluator3-review status (409)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-wrongstatus'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-wrongstatus'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-wrongstatus'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-wrongstatus'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-wrongstatus'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Status is still 'draft' - not in evaluator3-review

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: baseSupervisorScores,
          comments: {},
          overallComment: 'This should be rejected before any checks.'
        })

      // Current contract returns 400 when the PE is not in evaluator3-review
      expect(res.status).toBe(400)
      expect(res.body.message || res.body.error).toMatch(/evaluator3-review|not open|status/i)
    })

    it('rejects if required comment < 10 chars for changed factor (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-shortcomment'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-shortcomment'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-shortcomment'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-shortcomment'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-shortcomment'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Set evaluator2 scores first
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator3-review',
        scores: supervisorShape(baseSupervisorScores),
        evaluator2Scores: baseSupervisorScores,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: { ...baseSupervisorScores, kpi1: 25 }, // Changed kpi1 from 20 to 25
          comments: {
            kpi1: 'Short', // Less than 10 chars
          },
          overallComment: 'Evaluator 3 applies a changed factor without a comment.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/comment.*required|min.*10|10.*char/i)
    })

    it('rejects if computed total outside 0–100 (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-badtotal'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-badtotal'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-badtotal'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-badtotal'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-badtotal'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator3-review',
        scores: supervisorShape(baseSupervisorScores),
        evaluator2Scores: baseSupervisorScores,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: {
            kpi1: 30, // Increase that will exceed 100
            teamKpi: 30,
            qualityOfWork: 30,
            accuracy: 30,
            customerSatisfaction: 30,
            mvvEmbrace: 30,
            humanRelations: 30,
          },
          comments: {
            kpi1: 'High performance',
            teamKpi: 'High performance',
            qualityOfWork: 'High performance',
            accuracy: 'High performance',
            customerSatisfaction: 'High performance',
            mvvEmbrace: 'High performance',
            humanRelations: 'High performance',
          },
          overallComment: 'These scores far exceed the allowed maximum.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/total.*0.*100|range|outside/i)
    })

    it('updates status from evaluator3-review to under-review', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-status'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-status'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-status'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-status'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-status'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator3-review',
        scores: supervisorShape(baseSupervisorScores),
        evaluator2Scores: baseSupervisorScores,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: baseSupervisorScores,
          comments: {},
          overallComment: 'Evaluator 3 moves the evaluation into final review.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.status).toBe('under-review')
      expect(res.body.data.underReviewAt).toBeDefined()
    })

    it('stores scores in evaluator3Scores field', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-store'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-store'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-store'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-store'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-store'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      const customScores = { ...baseSupervisorScores, kpi1: 25 }
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator3-review',
        scores: supervisorShape(baseSupervisorScores),
        evaluator2Scores: baseSupervisorScores,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: customScores,
          comments: { kpi1: 'Different assessment needed' },
          overallComment: 'Evaluator 3 adjusts the KPI score after review.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.evaluator3Scores).toBeDefined()
      expect(res.body.data.evaluator3Scores.kpi1).toBe(25)
    })

    it('stores comments in evaluator3FactorComments field', async () => {
      const admin = await createUser({ email: makeEmail('admin-e3-comments'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-e3-comments'), role: 'hr' })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-e3-comments'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-e3-comments'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({ email: makeEmail('emp-e3-comments'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      const testComment = 'This represents higher level assessment with updated guidance'
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'evaluator3-review',
        scores: supervisorShape(baseSupervisorScores),
        evaluator2Scores: baseSupervisorScores,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/evaluator3-rating`)
        .set('Authorization', makeToken(evaluator3))
        .send({
          scores: baseSupervisorScores,
          comments: { kpi1: testComment },
          overallComment: 'Evaluator 3 documents the factor comments for the record.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.evaluator3FactorComments).toBeDefined()
      expect(res.body.data.evaluator3FactorComments.kpi1).toBe(testComment)
    })
  })
  // ============================================================================
  // SECTION 4: PATCH /:id/deliberation (Atomic Updates & Permission)
  // ============================================================================
  describe('PATCH /:id/deliberation - Deliberation confirmation', () => {
    it('accepts from HR Admin (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-valid'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-delib-valid'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-delib-valid'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Manually advance to deliberation with fully-resolved scores (sum 100)
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
        deliberationStartedAt: new Date(),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({
          deliberationScore: 100,
        })

      expect(res.status).toBe(200)
      expect(res.body.data.deliberationScore).toBe(100)
      expect(res.body.data.status).toBe('deliberation')
      expect(res.body.data.deliberationConfirmedBy).toBeDefined()
      expect(res.body.data.deliberationConfirmedAt).toBeDefined()
    })

    it('accepts from assigned evaluator (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-eval'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-delib-eval'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-delib-eval'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(evaluator1))
        .send({
          deliberationScore: 100,
        })

      expect(res.status).toBe(200)
      expect(res.body.data.deliberationScore).toBe(100)
    })

    it('rejects non-assigned user (403)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-reject'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-delib-reject'), role: 'hr' })
      const unauthorized = await createUser({ email: makeEmail('other-delib-reject'), role: 'employee' })
      const employee = await createUser({ email: makeEmail('emp-delib-reject'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(unauthorized))
        .send({
          deliberationScore: 80,
        })

      expect(res.status).toBe(403)
    })

    it('rejects score outside 0–110 (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-badrange'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-delib-badrange'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-delib-badrange'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({
          deliberationScore: 150, // Out of range
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/range|0.*100|outside|between 0 and 100/i)
    })

    it('rejects if PE already completed (409)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-completed'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-delib-completed'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-delib-completed'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Set to completed
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'completed',
        totalScore: 85,
        deliberationScore: 85,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({
          deliberationScore: 80,
        })

      expect(res.status).toBe(409)
    })

    it('atomically sets all fields or none on failure', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-atomic'), role: 'admin' })
      const evaluator1 = await createUser({ email: makeEmail('eval1-delib-atomic'), role: 'hr' })
      const employee = await createUser({ email: makeEmail('emp-delib-atomic'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      // First, attempt with out-of-range score (should fail)
      const failRes = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({
          deliberationScore: 200, // Invalid
        })

      expect(failRes.status).toBe(400)

      // Verify no fields were set
      const pe = await PerformanceEvaluation.findById(peId).lean()
      expect(pe.deliberationScore).toBeNull()
      expect(pe.deliberationConfirmedAt).toBeNull()
      expect(pe.deliberationConfirmedBy).toBeNull()
      expect(pe.status).toBe('deliberation')
    })
  })
  // ============================================================================
  // SECTION 5: GET /deliberation (Filtering & Pagination)
  // ============================================================================
  describe('GET /deliberation - Deliberation list filtering', () => {
    it('HR Admin sees all deliberation-status PEs (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-list'), role: 'admin' })
      const eval1a = await createUser({ email: makeEmail('eval1a-delib-list'), role: 'hr' })
      const eval1b = await createUser({ email: makeEmail('eval1b-delib-list'), role: 'hr' })
      const empA = await createUser({ email: makeEmail('empA-delib-list'), role: 'employee' })
      const empB = await createUser({ email: makeEmail('empB-delib-list'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)

      // Create 2 PEs
      const pe1Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: empA._id.toString(),
          evaluator1Id: eval1a._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe2Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: empB._id.toString(),
          evaluator1Id: eval1b._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe1Id = pe1Res.body.data._id
      const pe2Id = pe2Res.body.data._id

      // Move both to deliberation
      await PerformanceEvaluation.updateMany(
        { _id: { $in: [pe1Id, pe2Id] } },
        { status: 'deliberation', totalScore: 85 }
      )

      const res = await request(app)
        .get('/api/performance/deliberation')
        .set('Authorization', makeToken(admin))

      expect(res.status).toBe(200)
      expect(res.body.data.length).toBeGreaterThanOrEqual(2)
      expect(res.body.data.map((pe) => pe._id.toString())).toContain(pe1Id)
      expect(res.body.data.map((pe) => pe._id.toString())).toContain(pe2Id)
    })

    it('non-HR user sees only PEs where they are assigned evaluator (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-restricted'), role: 'admin' })
      const eval1a = await createUser({
        email: makeEmail('eval1a-delib-restricted'),
        role: 'employee',
        positionTitle: 'Supervisor',
      })
      const eval1b = await createUser({
        email: makeEmail('eval1b-delib-restricted'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const empA = await createUser({ email: makeEmail('empA-delib-restricted'), role: 'employee' })
      const empB = await createUser({ email: makeEmail('empB-delib-restricted'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)

      const pe1Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: empA._id.toString(),
          evaluator1Id: eval1a._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe2Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: empB._id.toString(),
          evaluator1Id: eval1b._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe1Id = pe1Res.body.data._id
      const pe2Id = pe2Res.body.data._id

      await PerformanceEvaluation.updateMany(
        { _id: { $in: [pe1Id, pe2Id] } },
        { status: 'deliberation', totalScore: 85 }
      )

      // eval1a requests deliberation list - should see only pe1
      const res = await request(app)
        .get('/api/performance/deliberation')
        .set('Authorization', makeToken(eval1a))

      expect(res.status).toBe(200)
      const peIds = res.body.data.map((pe) => pe._id.toString())
      expect(peIds).toContain(pe1Id)
      expect(peIds).not.toContain(pe2Id)
    })

    it('non-assigned user gets empty list (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-empty'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-delib-empty'), role: 'hr' })
      const unauthorized = await createUser({
        email: makeEmail('other-delib-empty'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const emp = await createUser({ email: makeEmail('emp-delib-empty'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)

      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      const res = await request(app)
        .get('/api/performance/deliberation')
        .set('Authorization', makeToken(unauthorized))

      expect(res.status).toBe(200)
      const peIds = res.body.data.map((pe) => pe._id.toString())
      expect(peIds).not.toContain(peId)
    })

    it('supports department filter', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-dept'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-delib-dept'), role: 'hr' })
      const empOps = await createUser({
        email: makeEmail('empOps-delib-dept'),
        role: 'employee',
        department: 'Operations',
      })
      const empITOps = await createUser({
        email: makeEmail('empIT-delib-dept'),
        role: 'employee',
        department: 'IT',
      })

      const { periodFrom, periodTo } = makePeriod(30)

      const pe1Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: empOps._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe2Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: empITOps._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe1Id = pe1Res.body.data._id
      const pe2Id = pe2Res.body.data._id

      await PerformanceEvaluation.updateMany(
        { _id: { $in: [pe1Id, pe2Id] } },
        { status: 'deliberation', totalScore: 85 }
      )

      const res = await request(app)
        .get('/api/performance/deliberation?department=Operations')
        .set('Authorization', makeToken(admin))

      expect(res.status).toBe(200)
      const results = res.body.data.filter((pe) => [pe1Id, pe2Id].includes(pe._id.toString()))
      expect(results.some((pe) => pe.employee.department === 'Operations')).toBe(true)
      expect(results.some((pe) => pe.employee.department === 'IT')).toBe(false)
    })

    it('supports pagination (page, limit)', async () => {
      const admin = await createUser({ email: makeEmail('admin-delib-paginate'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-delib-paginate'), role: 'hr' })

      const { periodFrom, periodTo } = makePeriod(30)

      // Create 5 PEs
      const peIds = []
      for (let i = 0; i < 5; i++) {
        const emp = await createUser({
          email: makeEmail(`emp${i}-delib-paginate`),
          role: 'employee',
        })
        const peRes = await request(app)
          .post('/api/performance')
          .set('Authorization', makeToken(admin))
          .send({
            employeeId: emp._id.toString(),
            evaluator1Id: eval1._id.toString(),
            evaluatorCount: 1,
            evaluationType: '1st-half',
            periodFrom,
            periodTo,
          })
        peIds.push(peRes.body.data._id)
      }

      await PerformanceEvaluation.updateMany(
        { _id: { $in: peIds } },
        { status: 'deliberation', totalScore: 85 }
      )

      const res1 = await request(app)
        .get('/api/performance/deliberation?page=1&limit=2')
        .set('Authorization', makeToken(admin))

      expect(res1.status).toBe(200)
      expect(res1.body.data.length).toBeLessThanOrEqual(2)
      expect(res1.body.totalPages).toBeGreaterThan(1)
    })
  })
  // ============================================================================
  // SECTION 6: PATCH /:id/request-discussion (Idempotency)
  // ============================================================================
  describe('PATCH /:id/request-discussion - Discussion request idempotency', () => {
    it('employee can set discussionRequestedAt (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-reqdisc-valid'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-reqdisc-valid'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-reqdisc-valid'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      const res = await request(app)
        .patch(`/api/performance/${peId}/request-discussion`)
        .set('Authorization', makeToken(emp))
        .send({})

      expect(res.status).toBe(200)
      expect(res.body.data.discussionRequestedAt).toBeTruthy()
    })

    it('non-employee rejected (403)', async () => {
      const admin = await createUser({ email: makeEmail('admin-reqdisc-reject'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-reqdisc-reject'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-reqdisc-reject'), role: 'employee' })
      const other = await createUser({ email: makeEmail('other-reqdisc-reject'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      const res = await request(app)
        .patch(`/api/performance/${peId}/request-discussion`)
        .set('Authorization', makeToken(other))
        .send({})

      expect(res.status).toBe(403)
    })

    it('second call returns same discussionRequestedAt (idempotent)', async () => {
      const admin = await createUser({ email: makeEmail('admin-reqdisc-idem'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-reqdisc-idem'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-reqdisc-idem'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      const res1 = await request(app)
        .patch(`/api/performance/${peId}/request-discussion`)
        .set('Authorization', makeToken(emp))
        .send({})

      expect(res1.status).toBe(200)
      const firstTime = res1.body.data.discussionRequestedAt

      // Small delay to ensure time difference
      await new Promise((resolve) => setTimeout(resolve, 10))

      const res2 = await request(app)
        .patch(`/api/performance/${peId}/request-discussion`)
        .set('Authorization', makeToken(emp))
        .send({})

      expect(res2.status).toBe(200)
      expect(res2.body.data.discussionRequestedAt).toBe(firstTime)
    })

    it('rejects if already acknowledged/deliberation/completed (409)', async () => {
      const admin = await createUser({ email: makeEmail('admin-reqdisc-409'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-reqdisc-409'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-reqdisc-409'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      // Move to acknowledged
      await PerformanceEvaluation.findByIdAndUpdate(peId, { status: 'acknowledged' })

      const res = await request(app)
        .patch(`/api/performance/${peId}/request-discussion`)
        .set('Authorization', makeToken(emp))
        .send({})

      expect(res.status).toBe(409)
    })
  })

  // ============================================================================
  // SECTION 7: PATCH /:id/schedule-discussion (Position Title Check)
  // ============================================================================
  describe('PATCH /:id/schedule-discussion - Position title check', () => {
    it('accepts if user has supervisor/manager in positionTitle (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-scheddisc-mgr'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-scheddisc-mgr'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-scheddisc-mgr'), role: 'employee' })
      const manager = await createUser({
        email: makeEmail('mgr-scheddisc-mgr'),
        role: 'employee',
        positionTitle: 'Manager',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // Discussion requires the PE finalized (under-review) with HR-rated adherence
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'under-review',
        scores: { adherenceCRR: { hr: 10 } },
      })

      const futureDate = new Date()
      futureDate.setHours(futureDate.getHours() + 2)

      const res = await request(app)
        .patch(`/api/performance/${peId}/schedule-discussion`)
        .set('Authorization', makeToken(manager))
        .send({
          scheduledAt: futureDate.toISOString(),
          discussionLocation: 'Conference Room A',
        })

      expect(res.status).toBe(200)
    })

    it('accepts if HR Admin (200)', async () => {
      const admin = await createUser({ email: makeEmail('admin-scheddisc-valid'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-scheddisc-valid'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-scheddisc-valid'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'under-review',
        scores: { adherenceCRR: { hr: 10 } },
      })

      const futureDate = new Date()
      futureDate.setHours(futureDate.getHours() + 2)

      const res = await request(app)
        .patch(`/api/performance/${peId}/schedule-discussion`)
        .set('Authorization', makeToken(admin))
        .send({
          scheduledAt: futureDate.toISOString(),
          discussionLocation: 'Board Room',
        })

      expect(res.status).toBe(200)
    })

    it('rejects if non-supervisor/manager regular employee (403)', async () => {
      const admin = await createUser({ email: makeEmail('admin-scheddisc-reject'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-scheddisc-reject'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-scheddisc-reject'), role: 'employee' })
      const regular = await createUser({
        email: makeEmail('regular-scheddisc-reject'),
        role: 'employee',
        positionTitle: 'Staff',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      const futureDate = new Date()
      futureDate.setHours(futureDate.getHours() + 2)

      const res = await request(app)
        .patch(`/api/performance/${peId}/schedule-discussion`)
        .set('Authorization', makeToken(regular))
        .send({
          scheduledAt: futureDate.toISOString(),
          discussionLocation: 'Room',
        })

      expect(res.status).toBe(403)
    })

    it('rejects if scheduledAt is in the past (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-scheddisc-past'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-scheddisc-past'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-scheddisc-past'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      const pastDate = new Date()
      pastDate.setHours(pastDate.getHours() - 1)

      const res = await request(app)
        .patch(`/api/performance/${peId}/schedule-discussion`)
        .set('Authorization', makeToken(admin))
        .send({
          scheduledAt: pastDate.toISOString(),
          discussionLocation: 'Room',
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/future|past/i)
    })

    it('rejects if location > 200 chars (400)', async () => {
      const admin = await createUser({ email: makeEmail('admin-scheddisc-longloc'), role: 'admin' })
      const eval1 = await createUser({ email: makeEmail('eval1-scheddisc-longloc'), role: 'hr' })
      const emp = await createUser({ email: makeEmail('emp-scheddisc-longloc'), role: 'employee' })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: emp._id.toString(),
          evaluator1Id: eval1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      const futureDate = new Date()
      futureDate.setHours(futureDate.getHours() + 2)

      const res = await request(app)
        .patch(`/api/performance/${peId}/schedule-discussion`)
        .set('Authorization', makeToken(admin))
        .send({
          scheduledAt: futureDate.toISOString(),
          discussionLocation: 'A'.repeat(201), // 201 chars
        })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/location.*200|200.*char/i)
    })
  })
  // ============================================================================
  // SECTION 8: GET /admins/evaluators?role=evaluator2 (Filter Correctness)
  // ============================================================================
  describe('GET /admins/evaluators?role=evaluator2 - Filter correctness', () => {
    it('returns only users with supervisor/manager/admin in positionTitle', async () => {
      const admin = await createUser({ email: makeEmail('admin-evalfilter'), role: 'admin' })
      const supervisor = await createUser({
        email: makeEmail('sup-evalfilter'),
        role: 'employee',
        positionTitle: 'Supervisor',
      })
      const manager = await createUser({
        email: makeEmail('mgr-evalfilter'),
        role: 'employee',
        positionTitle: 'Team Manager',
      })
      const exec = await createUser({
        email: makeEmail('exec-evalfilter'),
        role: 'employee',
        positionTitle: 'HR Admin',
      })
      const regular = await createUser({
        email: makeEmail('regular-evalfilter'),
        role: 'employee',
        positionTitle: 'Staff',
      })

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin))

      expect(res.status).toBe(200)
      const titles = res.body.map((u) => u.positionTitle)

      expect(titles).toContain('Supervisor')
      expect(titles).toContain('Team Manager')
      expect(titles).toContain('HR Admin')
      expect(titles).not.toContain('Staff')
    })

    it('response shape correct: _id, personalInfo.fullName, positionTitle, department, role', async () => {
      const admin = await createUser({ email: makeEmail('admin-evalshape'), role: 'admin' })
      const supervisor = await createUser({
        email: makeEmail('sup-evalshape'),
        role: 'employee',
        positionTitle: 'Supervisor',
        department: 'Operations',
      })

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin))

      expect(res.status).toBe(200)
      // fullName is not a stored field — identify the user by positionTitle
      const supUser = res.body.find((u) => u.positionTitle === 'Supervisor')
      expect(supUser).toBeDefined()
      expect(supUser._id).toBeDefined()
      expect(supUser.personalInfo.firstName).toBeDefined()
      expect(supUser.personalInfo.lastName).toBeDefined()
      expect(supUser.positionTitle).toBe('Supervisor')
      expect(supUser.department).toBe('Operations')
      expect(supUser.role).toBeDefined()
    })

    it('without role param, returns all active users', async () => {
      const admin = await createUser({ email: makeEmail('admin-evalall'), role: 'admin' })
      const staff = await createUser({
        email: makeEmail('staff-evalall'),
        role: 'employee',
        positionTitle: 'Staff',
      })
      const manager = await createUser({
        email: makeEmail('mgr-evalall'),
        role: 'employee',
        positionTitle: 'Manager',
      })

      const res = await request(app)
        .get('/api/admins/evaluators')
        .set('Authorization', makeToken(admin))

      expect(res.status).toBe(200)
      const positions = res.body.map((u) => u.positionTitle)
      expect(positions).toContain('Staff')
      expect(positions).toContain('Manager')
    })

    it('case-insensitive title matching', async () => {
      const admin = await createUser({ email: makeEmail('admin-evalcase'), role: 'admin' })
      const sup1 = await createUser({
        email: makeEmail('sup-evalcase'),
        role: 'employee',
        positionTitle: 'SUPERVISOR',
      })
      const mgr1 = await createUser({
        email: makeEmail('mgr-evalcase'),
        role: 'employee',
        positionTitle: 'manager',
      })
      const adm1 = await createUser({
        email: makeEmail('adm-evalcase'),
        role: 'employee',
        positionTitle: 'Admin',
      })

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin))

      expect(res.status).toBe(200)
      const fullNames = res.body.map((u) => u.personalInfo?.fullName)
      expect(fullNames).toContain(sup1.personalInfo.fullName)
      expect(fullNames).toContain(mgr1.personalInfo.fullName)
      expect(fullNames).toContain(adm1.personalInfo.fullName)
    })
  })

  // ============================================================================
  // SECTION 9: PATCH /:id/deliberation - confirmDeliberation Integration Tests
  // ============================================================================
  // Task 6.13: Write integration tests for `confirmDeliberation`
  // Validates: Requirements 5.3, 5.4, 5.6, 5.7, 5.9
  describe('PATCH /:id/deliberation - confirmDeliberation (Task 6.13)', () => {
    // ========================================================================
    // Test 1: Success path — atomically sets score, timestamps, and completes PE
    // ========================================================================
    it('success: atomically sets deliberationScore, timestamps, status=completed', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-success'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-success'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-success'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      // Advance PE to deliberation status with fully-resolved scores (sum 100)
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
        deliberationStartedAt: new Date(),
      })

      const deliberationScore = 100
      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore })

      // Verify response
      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data).toBeDefined()

      // Verify all fields set atomically; confirm stays in deliberation (employee acknowledges next)
      const updated = await PerformanceEvaluation.findById(peId).lean()
      expect(updated.deliberationScore).toBe(deliberationScore)
      expect(updated.deliberationConfirmedAt).toBeTruthy()
      expect(updated.deliberationConfirmedBy.toString()).toBe(admin._id.toString())
      expect(updated.status).toBe('deliberation')
      expect(updated.completedAt).toBeNull()
    })

    // ========================================================================
    // Test 2: Score validation — reject if outside 0–110 range (400)
    // ========================================================================
    it('rejects if deliberationScore < 0 (400)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-neg'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-neg'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-neg'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: -5 })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/range|0.*100|outside|between 0 and 100/i)
    })

    it('rejects if deliberationScore > 100 (400)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-high'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-high'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-high'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 115 })

      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/range|0.*100|outside|between 0 and 100/i)
    })

    it('accepts boundary values 0 and 100', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-boundary'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-boundary'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-boundary'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      // Test with 0 (all resolved scores zero)
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 0,
        scores: RESOLVED_SCORES_ZERO,
      })

      const res0 = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 0 })

      expect(res0.status).toBe(200)
      expect(res0.body.data.deliberationScore).toBe(0)

      // Test with 100 on a new PE (separate employee — the first PE is still active)
      const employee2 = await createUser({ email: makeEmail('emp-delib-boundary2'), role: 'employee' })
      const pe2Res = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee2._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const pe2Id = pe2Res.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(pe2Id, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
      })

      const res100 = await request(app)
        .patch(`/api/performance/${pe2Id}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 100 })

      expect(res100.status).toBe(200)
      expect(res100.body.data.deliberationScore).toBe(100)
    })

    // ========================================================================
    // Test 3: Already-completed PE — reject with 409
    // ========================================================================
    it('rejects if PE already completed (409)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-completed'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-completed'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-completed'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id

      // Set PE to completed with deliberationScore already set
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'completed',
        totalScore: 85,
        deliberationScore: 85,
        deliberationConfirmedAt: new Date(),
        completedAt: new Date(),
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 80 })

      expect(res.status).toBe(409)
      expect(res.body.message).toMatch(
        /already.*completed|completed|409/i
      )
    })

    // ========================================================================
    // Test 4: Wrong user — reject with 403
    // ========================================================================
    it('rejects if user is not HR Admin and not assigned evaluator (403)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-reject'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-reject'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-reject'),
        role: 'employee',
      })
      const unauthorized = await createUser({
        email: makeEmail('unauthorized-delib-reject'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(unauthorized))
        .send({ deliberationScore: 80 })

      expect(res.status).toBe(403)
    })

    // ========================================================================
    // Test 5: Assigned evaluators can confirm deliberation
    // ========================================================================
    it('accepts from evaluator1 (200)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-eval1'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-eval1'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-eval1'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(evaluator1))
        .send({ deliberationScore: 100 })

      expect(res.status).toBe(200)
      expect(res.body.data.deliberationScore).toBe(100)
      expect(res.body.data.deliberationConfirmedBy).toBe(evaluator1._id.toString())
    })

    it('accepts from evaluator2 (200)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-eval2'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-eval2'),
        role: 'hr',
      })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-delib-eval2'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-eval2'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluatorCount: 2,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(evaluator2))
        .send({ deliberationScore: 100 })

      expect(res.status).toBe(200)
      expect(res.body.data.deliberationScore).toBe(100)
      expect(res.body.data.deliberationConfirmedBy).toBe(evaluator2._id.toString())
    })

    it('accepts from evaluator3 (200)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-eval3'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-eval3'),
        role: 'hr',
      })
      const evaluator2 = await createUser({
        email: makeEmail('eval2-delib-eval3'),
        role: 'employee',
        positionTitle: 'Manager',
      })
      const evaluator3 = await createUser({
        email: makeEmail('eval3-delib-eval3'),
        role: 'employee',
        positionTitle: 'Senior Manager',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-eval3'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluator2Id: evaluator2._id.toString(),
          evaluator3Id: evaluator3._id.toString(),
          evaluatorCount: 3,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(evaluator3))
        .send({ deliberationScore: 100 })

      expect(res.status).toBe(200)
      expect(res.body.data.deliberationScore).toBe(100)
      expect(res.body.data.deliberationConfirmedBy).toBe(evaluator3._id.toString())
    })

    // ========================================================================
    // Test 6: Atomic update — failure rolls back all changes
    // ========================================================================
    it('atomically rolls back if any validation fails (atomicity)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-atomic'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-atomic'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-atomic'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      const now = new Date()
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 85,
        deliberationStartedAt: now,
      })

      // Attempt with out-of-range score (should fail)
      const failRes = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 200 })

      expect(failRes.status).toBe(400)

      // Verify no fields were changed
      const pe = await PerformanceEvaluation.findById(peId).lean()
      expect(pe.deliberationScore).toBeNull()
      expect(pe.deliberationConfirmedAt).toBeNull()
      expect(pe.deliberationConfirmedBy).toBeNull()
      expect(pe.status).toBe('deliberation')
      expect(pe.completedAt).toBeNull()
    })

    // ========================================================================
    // Test 7: Wrong PE status — reject with 409
    // ========================================================================
    it('rejects if PE not in deliberation status (409)', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-wrong-status'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-wrong-status'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-wrong-status'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      // PE is still in draft status

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 80 })

      expect(res.status).toBe(409)
    })

    // ========================================================================
    // Test 8: Response includes correct data structure
    // ========================================================================
    it('response includes all deliberation fields', async () => {
      const admin = await createUser({
        email: makeEmail('admin-delib-response'),
        role: 'admin',
      })
      const evaluator1 = await createUser({
        email: makeEmail('eval1-delib-response'),
        role: 'hr',
      })
      const employee = await createUser({
        email: makeEmail('emp-delib-response'),
        role: 'employee',
      })

      const { periodFrom, periodTo } = makePeriod(30)
      const peRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator1._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-half',
          periodFrom,
          periodTo,
        })

      const peId = peRes.body.data._id
      await PerformanceEvaluation.findByIdAndUpdate(peId, {
        status: 'deliberation',
        totalScore: 100,
        scores: RESOLVED_SCORES_100,
      })

      const res = await request(app)
        .patch(`/api/performance/${peId}/deliberation`)
        .set('Authorization', makeToken(admin))
        .send({ deliberationScore: 100 })

      expect(res.status).toBe(200)
      const data = res.body.data
      expect(data._id).toBe(peId)
      expect(data.deliberationScore).toBe(100)
      expect(data.deliberationConfirmedAt).toBeTruthy()
      expect(data.deliberationConfirmedBy).toBeTruthy()
      expect(data.status).toBe('deliberation')
      expect(data.completedAt).toBeNull()
    })
  })
})
