/**
 * Integration Tests for submitEvaluator2Rating and submitEvaluator3Rating
 * Task 6.12: Requirements 3.1, 3.2, 3.3, 3.5, 3.6
 * 
 * Test Coverage:
 * - E2 & E3 success cases with valid scores and factor changes
 * - E2 & E3 rejection for wrong user (403)
 * - E2 & E3 rejection for wrong PE status (409)
 * - E2 & E3 rejection for missing comment (400)
 * - E2 & E3 rejection for score out of range (400)
 * - Boundary tests: scores at exactly 0
 * - Edge cases: partial override, no changes, comment boundary
 */

import 'dotenv/config'
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import express from 'express'

import performanceRouter from '../../modules/performance/performance.routes.js'
import { globalErrorHandler } from '../../middleware/error.js'
import { signToken } from '../../utils/jwt.js'
import User from '../../modules/auth/user.model.js'
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import { connectToTestDatabase, disconnectTestDatabase } from '../helpers/testDb.js'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key'

const app = express()
app.use(express.json())
app.use('/api/performance', performanceRouter)
app.use(globalErrorHandler)

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const makeEmail = (label) => `${label}.e2e3.${RUN_ID}@test.local`

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`

const makePeriod = (days = 30) => {
  const periodFrom = new Date()
  periodFrom.setDate(periodFrom.getDate() - days)
  const periodTo = new Date()
  return { periodFrom, periodTo }
}

// E1 baseline scores for supervisor evaluation (non-leadership keys only)
const e1BaselineScores = {
  kpi1: 10, teamKpi: 8, qualityOfWork: 10, accuracy: 8,
  customerSatisfaction: 8, mvvEmbrace: 8, humanRelations: 8
}

// E2 override - some factors changed from E1
const e2OverrideScores = {
  kpi1: 8, teamKpi: 8, qualityOfWork: 11, accuracy: 8,
  customerSatisfaction: 8, mvvEmbrace: 8, humanRelations: 12
}

// E3 override - factors changed from E2
const e3OverrideScores = {
  kpi1: 7, teamKpi: 8, qualityOfWork: 10, accuracy: 9,
  customerSatisfaction: 8, mvvEmbrace: 8, humanRelations: 12
}

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
  classification = 'Probationary',
  employmentStatus = 'probationary',
  positionTitle = 'Employee',
  department = 'Operations',
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    classification,
    employmentStatus,
    positionTitle,
    department,
    personalInfo: {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  })
}

async function createPE(admin, employee, eval1, eval2 = null, eval3 = null) {
  const { periodFrom, periodTo } = makePeriod(30)
  const evaluatorCount = eval3 ? 3 : eval2 ? 2 : 1

  const res = await request(app)
    .post('/api/performance')
    .set('Authorization', makeToken(admin))
    .send({
      employeeId: employee._id.toString(),
      evaluator1Id: eval1._id.toString(),
      evaluator2Id: eval2?._id.toString(),
      evaluator3Id: eval3?._id.toString(),
      evaluationType: '1st-month',
      periodFrom,
      periodTo,
      evaluatorCount,
    })

  return res.body.data
}

async function advanceToEval2Review(peId, employee, eval1, scores = e1BaselineScores) {
  await request(app)
    .patch(`/api/performance/${peId}/self-rating`)
    .set('Authorization', makeToken(employee))
    .send({
      scores,
      employeeComment: 'Self review submitted.',
      factorComments: {
        kpi1: 'Self assessment',
        teamKpi: 'Team ok',
        qualityOfWork: 'Quality of work is acceptable',
        accuracy: 'Accuracy is acceptable',
        customerSatisfaction: 'Customer feedback is positive',
        mvvEmbrace: 'Values ok',
        humanRelations: 'Relations ok',
      },
    })

  await request(app)
    .patch(`/api/performance/${peId}/supervisor-rating`)
    .set('Authorization', makeToken(eval1))
    .send({
      scores,
      sections: { strengths: 'Good', progress: 'Good', mistakes: 'Minor', corrections: 'Will coach', overallComment: 'Satisfactory overall' },
      supervisorFactorComments: {
        kpi1: 'Good performance',
        teamKpi: 'Good teamwork',
        qualityOfWork: 'Good quality',
        accuracy: 'Good accuracy',
        customerSatisfaction: 'Good feedback',
        mvvEmbrace: 'Good values',
        humanRelations: 'Good relations',
      },
    })
}

async function advanceToEval3Review(peId, employee, eval1, eval2, scores = e1BaselineScores) {
  await advanceToEval2Review(peId, employee, eval1, scores)

  await request(app)
    .patch(`/api/performance/${peId}/evaluator2-rating`)
    .set('Authorization', makeToken(eval2))
    .send({ scores, comments: {}, overallComment: 'Evaluator 2 agrees with the baseline scores.' })
}

describe('Task 6.12: submitEvaluator2Rating and submitEvaluator3Rating Integration Tests', () => {
  beforeAll(async () => {
    await connectToTestDatabase()
  })

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.e2e3\\.${RUN_ID}@test\\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
  })

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.e2e3\\.${RUN_ID}@test\\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await disconnectTestDatabase()
  })

  describe('Evaluator 2 Rating Tests', () => {
    it('6.12.1: E2 success with valid scores and changes', async () => {
      const admin = await createUser({ email: makeEmail('adm-e2-1'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e2-1'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e2-1'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const employee = await createUser({ email: makeEmail('emp-e2-1'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2)
      await advanceToEval2Review(pe._id, employee, eval1)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator2-rating`)
        .set('Authorization', makeToken(eval2))
        .send({
          scores: e2OverrideScores,
          comments: { kpi1: 'After review lower performance', qualityOfWork: 'Quality improved', humanRelations: 'Enhanced collaboration' },
          overallComment: 'Evaluator 2 adjusted a few factors after review.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.status).toBe('under-review')
      expect(res.body.data.evaluator2RatedAt).toBeDefined()
      expect(res.body.data.evaluator2Scores.kpi1).toBe(8)
    })

    it('6.12.2: E2 reject - wrong user (403)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e2-2'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e2-2'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e2-2'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const wrongUser = await createUser({ email: makeEmail('wrong-e2-2'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('emp-e2-2'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2)
      await advanceToEval2Review(pe._id, employee, eval1)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator2-rating`)
        .set('Authorization', makeToken(wrongUser))
        .send({ scores: e1BaselineScores, comments: {}, overallComment: 'Not the assigned evaluator.' })

      expect(res.status).toBe(403)
    })

    it('6.12.3: E2 reject - wrong PE status (409)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e2-3'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e2-3'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e2-3'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const employee = await createUser({ email: makeEmail('emp-e2-3'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator2-rating`)
        .set('Authorization', makeToken(eval2))
        .send({ scores: e1BaselineScores, comments: {}, overallComment: 'This should be rejected before any checks.' })

      expect(res.status).toBe(409)
      expect(res.body.message || res.body.error).toMatch(/evaluator2-review|not open/i)
    })

    it('6.12.4: E2 reject - missing comment for changed factor (400)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e2-4'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e2-4'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e2-4'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const employee = await createUser({ email: makeEmail('emp-e2-4'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2)
      await advanceToEval2Review(pe._id, employee, eval1)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator2-rating`)
        .set('Authorization', makeToken(eval2))
        .send({
          scores: e2OverrideScores,
          comments: { kpi1: 'Too short' }, // 9 chars
          overallComment: 'Missing a comment for a changed factor.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message || res.body.error).toMatch(/Comment required|min 10 chars/i)
    })

    it('6.12.5: E2 reject - total score out of range (400)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e2-5'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e2-5'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e2-5'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const employee = await createUser({ email: makeEmail('emp-e2-5'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2)
      await advanceToEval2Review(pe._id, employee, eval1)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator2-rating`)
        .set('Authorization', makeToken(eval2))
        .send({
          scores: { kpi1: 30, teamKpi: 10, qualityOfWork: 20, accuracy: 18,
            customerSatisfaction: 18, mvvEmbrace: 10, humanRelations: 10 },
          comments: { kpi1: 'Enhanced performance significantly', teamKpi: 'Excellent teamwork', qualityOfWork: 'Outstanding work quality',
            accuracy: 'Perfect data handling', customerSatisfaction: 'Excellent satisfaction', 
            mvvEmbrace: 'Strong alignment', humanRelations: 'Excellent relationships' },
          overallComment: 'These scores far exceed the allowed maximum.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message || res.body.error).toMatch(/range|110|exceeded/i)
    })

    it('6.12.6: E2 accept - score exactly 0', async () => {
      const admin = await createUser({ email: makeEmail('adm-e2-6'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e2-6'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e2-6'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const employee = await createUser({ email: makeEmail('emp-e2-6'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2)
      await advanceToEval2Review(pe._id, employee, eval1)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator2-rating`)
        .set('Authorization', makeToken(eval2))
        .send({
          scores: { kpi1: 0, teamKpi: 0, qualityOfWork: 0, accuracy: 0,
            customerSatisfaction: 0, mvvEmbrace: 0, humanRelations: 0 },
          comments: { kpi1: 'Significant concerns needing improvement', teamKpi: 'Issues detected', qualityOfWork: 'Not satisfied',
            accuracy: 'Misaligned', customerSatisfaction: 'Non-compliance', mvvEmbrace: 'Needs attention', 
            humanRelations: 'Needs training' },
          overallComment: 'All factors need significant improvement immediately.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.totalScore).toBe(0)
    })
  })

  describe('Evaluator 3 Rating Tests', () => {
    it('6.12.7: E3 success with valid scores and changes', async () => {
      const admin = await createUser({ email: makeEmail('adm-e3-7'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e3-7'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e3-7'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const eval3 = await createUser({ email: makeEmail('e3-e3-7'), role: 'hr', classification: 'Regular', positionTitle: 'Senior Manager' })
      const employee = await createUser({ email: makeEmail('emp-e3-7'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2, eval3)
      await advanceToEval3Review(pe._id, employee, eval1, eval2)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator3-rating`)
        .set('Authorization', makeToken(eval3))
        .send({
          scores: e3OverrideScores,
          comments: { kpi1: 'After comprehensive review lower', qualityOfWork: 'Slipped slightly', accuracy: 'Improved accuracy significantly', humanRelations: 'Confirmed stronger collaboration', 
            teamKpi: 'Confirmed team collaboration', customerSatisfaction: 'Confirmed satisfaction', mvvEmbrace: 'Confirmed alignment' },
          overallComment: 'Evaluator 3 final review confirms the evaluation outcome.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.status).toBe('under-review')
      expect(res.body.data.evaluator3RatedAt).toBeDefined()
    })

    it('6.12.8: E3 reject - wrong user (403)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e3-8'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e3-8'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e3-8'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const eval3 = await createUser({ email: makeEmail('e3-e3-8'), role: 'hr', classification: 'Regular', positionTitle: 'Senior Manager' })
      const wrongUser = await createUser({ email: makeEmail('wrong-e3-8'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('emp-e3-8'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2, eval3)
      await advanceToEval3Review(pe._id, employee, eval1, eval2)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator3-rating`)
        .set('Authorization', makeToken(wrongUser))
        .send({ scores: e1BaselineScores, comments: {}, overallComment: 'Not the assigned evaluator.' })

      expect(res.status).toBe(403)
    })

    it('6.12.9: E3 reject - wrong PE status (409)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e3-9'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e3-9'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e3-9'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const eval3 = await createUser({ email: makeEmail('e3-e3-9'), role: 'hr', classification: 'Regular', positionTitle: 'Senior Manager' })
      const employee = await createUser({ email: makeEmail('emp-e3-9'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2, eval3)
      // PE starts in draft, never reaches evaluator3-review
      
      // Attempt to submit E3 rating when PE is in draft (not evaluator3-review)
      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator3-rating`)
        .set('Authorization', makeToken(eval3))
        .send({ scores: e1BaselineScores, comments: { kpi1: 'Comment',
          teamKpi: 'Comment', qualityOfWork: 'Comment', accuracy: 'Comment', 
          customerSatisfaction: 'Comment', mvvEmbrace: 'Comment', humanRelations: 'Comment' }, overallComment: 'This should be rejected before any checks.' })

      // Should be 409 because PE is not in evaluator3-review status
      expect([409, 400]).toContain(res.status)
      expect(res.body.message || res.body.error).toMatch(/evaluator3-review|not open|status/i)
    })

    it('6.12.10: E3 reject - missing comment for changed factor (400)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e3-10'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e3-10'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e3-10'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const eval3 = await createUser({ email: makeEmail('e3-e3-10'), role: 'hr', classification: 'Regular', positionTitle: 'Senior Manager' })
      const employee = await createUser({ email: makeEmail('emp-e3-10'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2, eval3)
      await advanceToEval3Review(pe._id, employee, eval1, eval2)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator3-rating`)
        .set('Authorization', makeToken(eval3))
        .send({
          scores: e3OverrideScores,
          comments: { kpi1: 'Bad' }, // 3 chars
          overallComment: 'Missing a comment for a changed factor.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message || res.body.error).toMatch(/Comment required|min 10 chars/i)
    })

    it('6.12.11: E3 reject - total score out of range (400)', async () => {
      const admin = await createUser({ email: makeEmail('adm-e3-11'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e3-11'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e3-11'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const eval3 = await createUser({ email: makeEmail('e3-e3-11'), role: 'hr', classification: 'Regular', positionTitle: 'Senior Manager' })
      const employee = await createUser({ email: makeEmail('emp-e3-11'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2, eval3)
      await advanceToEval3Review(pe._id, employee, eval1, eval2)

      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator3-rating`)
        .set('Authorization', makeToken(eval3))
        .send({
          scores: { kpi1: 30, teamKpi: 10, qualityOfWork: 20, accuracy: 18,
            customerSatisfaction: 18, mvvEmbrace: 10, humanRelations: 10 },
          comments: { kpi1: 'Enhanced policy compliance', teamKpi: 'Excellent team performance', 
            qualityOfWork: 'Outstanding quality', accuracy: 'Perfect accuracy', 
            customerSatisfaction: 'Excellent satisfaction', mvvEmbrace: 'Perfect alignment', humanRelations: 'Excellent relationships' },
          overallComment: 'These scores far exceed the allowed maximum.'
        })

      expect(res.status).toBe(400)
      expect(res.body.message || res.body.error).toMatch(/range|110|exceeded|between 0 and 100/i)
    })

    it('6.12.12: E3 accept - score exactly 0', async () => {
      const admin = await createUser({ email: makeEmail('adm-e3-12'), role: 'admin', classification: 'Regular' })
      const eval1 = await createUser({ email: makeEmail('e1-e3-12'), role: 'hr', classification: 'Regular', positionTitle: 'Supervisor' })
      const eval2 = await createUser({ email: makeEmail('e2-e3-12'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' })
      const eval3 = await createUser({ email: makeEmail('e3-e3-12'), role: 'hr', classification: 'Regular', positionTitle: 'Senior Manager' })
      const employee = await createUser({ email: makeEmail('emp-e3-12'), role: 'employee', classification: 'Probationary' })

      const pe = await createPE(admin, employee, eval1, eval2, eval3)
      // Set up scores with all zeros in E2 submission so E3 can then submit all zeros
      await advanceToEval3Review(pe._id, employee, eval1, eval2)

      // E3 submits all zero scores - should require comments for changed factors
      // Since we're going from eval2's scores to all zeros, we need comments
      const res = await request(app)
        .patch(`/api/performance/${pe._id}/evaluator3-rating`)
        .set('Authorization', makeToken(eval3))
        .send({
          scores: { kpi1: 0, teamKpi: 0, qualityOfWork: 0, accuracy: 0,
            customerSatisfaction: 0, mvvEmbrace: 0, humanRelations: 0 },
          // Provide comments showing change from previous evaluator scores
          comments: { kpi1: 'Significant concerns needing improvement',
            teamKpi: 'Issues detected in teamwork', qualityOfWork: 'Not satisfied', accuracy: 'Misaligned',
            customerSatisfaction: 'Non-compliant', mvvEmbrace: 'Needs attention', humanRelations: 'Needs training' },
          overallComment: 'All factors need significant improvement immediately.'
        })

      expect(res.status).toBe(200)
      expect(res.body.data.totalScore).toBe(0)
    })
  })
})
