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
import pdfParse from 'pdf-parse'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key'

const app = express()
app.use(express.json())
app.use('/api/performance', performanceRouter)
app.use(globalErrorHandler)

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const makeEmail = (label) => `${label}.performance-export.${RUN_ID}@test.local`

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

describe('Performance PDF export integration', () => {
  beforeAll(async () => {
    await connectToTestDatabase()
  })

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\.performance-export\.${RUN_ID}@test\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
  })

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\.performance-export\.${RUN_ID}@test\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
    await disconnectTestDatabase()
  })

  it('GET /:id/export returns PDF containing discussion labels and fallbacks', async () => {
    const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' })
    const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' })
    const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' })

    const periodFrom = new Date()
    const periodTo = new Date()
    periodFrom.setDate(periodFrom.getDate() - 30)

    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
      })

    expect(createRes.status).toBe(201)
    const peId = createRes.body.data._id

    const res = await request(app)
      .get(`/api/performance/${peId}/export`)
      .set('Authorization', makeToken(admin))

    // Expect a PDF response
    expect(res.status).toBe(200)
    const ctype = res.headers['content-type'] || ''
    expect(ctype.toLowerCase()).toContain('pdf')

    // body should be a Buffer; extract text from PDF and check for labels/fallback text
    expect(res.body).toBeTruthy()
    const data = await pdfParse(res.body)
    const txt = (data && data.text) ? data.text : ''

    expect(txt).not.toContain('Discussion Completed')
    expect(txt).toContain('Discussion not yet completed.')
  })

  it('GET /:id/export includes overall comments from evaluator 2 and evaluator 3', async () => {
    const admin = await createUser({ email: makeEmail('admin2'), role: 'admin', classification: 'Regular' })
    const evaluator = await createUser({ email: makeEmail('evaluator2'), role: 'hr', classification: 'Regular' })
    const employee = await createUser({ email: makeEmail('employee2'), role: 'employee', classification: 'Probationary' })

    const periodFrom = new Date()
    const periodTo = new Date()
    periodFrom.setDate(periodFrom.getDate() - 30)

    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
      })

    expect(createRes.status).toBe(201)
    const peId = createRes.body.data._id

    await PerformanceEvaluation.findByIdAndUpdate(peId, {
      overallComment: 'Manager overall comment for export',
      evaluator2OverallComment: 'Evaluator 2 overall comment for export',
      evaluator3OverallComment: 'Evaluator 3 overall comment for export',
    })

    const res = await request(app)
      .get(`/api/performance/${peId}/export`)
      .set('Authorization', makeToken(admin))

    expect(res.status).toBe(200)
    expect(res.body).toBeTruthy()
    const data = await pdfParse(res.body)
    const txt = (data && data.text) ? data.text.replace(/\s+/g, ' ') : ''

    expect(txt).toContain('Overall Comment')
    expect(txt).toMatch(/Manager\s*overall\s*comment\s*for\s*export/i)
    expect(txt).toContain('SECTION F — Evaluator 2 Overall Comment')
    expect(txt).toContain('SECTION G — Evaluator 3 Overall Comment')
    expect(txt).toContain('Evaluator 2 overall comment for export')
    expect(txt).toContain('Evaluator 3 overall comment for export')
  })
})
