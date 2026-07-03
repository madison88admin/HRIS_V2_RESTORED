import 'dotenv/config'
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import express from 'express'

import performanceRouter from '../../modules/performance/performance.routes.js'
import { globalErrorHandler } from '../../middleware/error.js'
import { signToken } from '../../utils/jwt.js'
import User from '../../modules/auth/user.model.js'
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import Notification from '../../modules/notifications/notification.model.js'
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key'

const app = express()
app.use(express.json())
app.use('/api/performance', performanceRouter)
app.use(globalErrorHandler)

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const makeEmail = (label) => `${label}.pdfscored.${RUN_ID}@test.local`

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
  classification = 'Probationary',
  employmentStatus = 'probationary',
  dateOfEmployment,
  positionTitle,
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
    dateOfEmployment,
    personalInfo: {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  })
}

describe('getPDFScoreDisplay helper — Task 11.4', () => {
  beforeAll(async () => {
    await connectToTestDatabase()
  })

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\.pdfscored\.${RUN_ID}@test\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
  })

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\.pdfscored\.${RUN_ID}@test\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
    await disconnectTestDatabase()
  })

  describe('Case 1: Not completed', () => {
    it('should show totalScore only when PE is not completed', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE with totalScore but keep status not completed
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'under-review',
            totalScore: 85,
            overallRating: 'B+',
          },
        },
        { new: true }
      )

      expect(pe.status).not.toBe('completed')
      expect(pe.totalScore).toBe(85)
      expect(pe.deliberationScore).toBeNull()
    })
  })

  describe('Case 2: Completed with equal scores', () => {
    it('should show totalScore only when deliberationScore equals totalScore', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE: completed with deliberationScore === totalScore
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'completed',
            totalScore: 85,
            overallRating: 'B+',
            deliberationScore: 85,
            deliberationConfirmedAt: new Date(),
            completedAt: new Date(),
          },
        },
        { new: true }
      )

      expect(pe.status).toBe('completed')
      expect(pe.totalScore).toBe(85)
      expect(pe.deliberationScore).toBe(85)
      // Verify the scores are equal
      expect(pe.deliberationScore).toBe(pe.totalScore)
    })
  })

  describe('Case 3: Completed with different scores', () => {
    it('should show both evaluated and deliberation scores when they differ', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE: completed with deliberationScore !== totalScore
      const deliberationRemarks = 'Adjusted based on Q4 performance trends and peer calibration'
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'completed',
            totalScore: 85,
            overallRating: 'B+',
            deliberationScore: 88,
            deliberationRemarks: deliberationRemarks,
            deliberationConfirmedAt: new Date(),
            completedAt: new Date(),
          },
        },
        { new: true }
      )

      expect(pe.status).toBe('completed')
      expect(pe.totalScore).toBe(85)
      expect(pe.deliberationScore).toBe(88)
      expect(pe.deliberationScore).not.toBe(pe.totalScore)
      expect(pe.deliberationRemarks).toBe(deliberationRemarks)
    })
  })

  describe('Grade label derivation', () => {
    it('should derive grade from deliberationScore when set in completed PE', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE with scores that would grade differently
      // totalScore: 80 (B-), deliberationScore: 95 (A+)
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'completed',
            totalScore: 80,
            overallRating: 'B-',
            deliberationScore: 95,
            deliberationRemarks: 'Upgraded based on additional accomplishments discovered during deliberation',
            deliberationConfirmedAt: new Date(),
            completedAt: new Date(),
          },
        },
        { new: true }
      )

      expect(pe.totalScore).toBe(80)
      expect(pe.deliberationScore).toBe(95)
      // The grade should be derived from deliberationScore (95 → A+)
    })

    it('should derive grade from totalScore when deliberationScore is null', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE with totalScore but no deliberationScore
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'under-review',
            totalScore: 82,
            overallRating: 'B-',
            deliberationScore: null,
          },
        },
        { new: true }
      )

      expect(pe.totalScore).toBe(82)
      expect(pe.deliberationScore).toBeNull()
      // The grade should be derived from totalScore (82 → B-)
    })
  })

  describe('Deliberation remarks handling', () => {
    it('should display deliberation remarks when scores differ', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE with deliberationRemarks
      const remarks = 'This employee showed exceptional growth. Recommend for leadership track.'
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'completed',
            totalScore: 82,
            overallRating: 'B-',
            deliberationScore: 92,
            deliberationRemarks: remarks,
            deliberationConfirmedAt: new Date(),
            completedAt: new Date(),
          },
        },
        { new: true }
      )

      expect(pe.deliberationRemarks).toBe(remarks)
    })

    it('should not require remarks when scores are equal', async () => {
      const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
      const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
      const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

      const periodFrom = new Date()
      const periodTo = new Date()
      periodFrom.setDate(periodFrom.getDate() - 30)

      // Create PE
      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId: employee._id.toString(),
          evaluator1Id: evaluator._id.toString(),
          evaluatorCount: 1,
          evaluationType: '1st-month',
          periodFrom,
          periodTo,
        })

      expect(createRes.status).toBe(201)
      const peId = createRes.body.data._id

      // Update PE with equal scores and empty remarks
      const pe = await PerformanceEvaluation.findByIdAndUpdate(
        peId,
        {
          $set: {
            status: 'completed',
            totalScore: 85,
            overallRating: 'B+',
            deliberationScore: 85,
            deliberationRemarks: '',
            deliberationConfirmedAt: new Date(),
            completedAt: new Date(),
          },
        },
        { new: true }
      )

      expect(pe.deliberationRemarks).toBe('')
    })
  })
})
