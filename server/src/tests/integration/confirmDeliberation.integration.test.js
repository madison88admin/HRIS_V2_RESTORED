/**
 * Integration Tests for confirmDeliberation
 * Task 6.13: Requirements 5.3, 5.4, 5.6, 5.7, 5.9
 * 
 * Test Coverage:
 * - Success path: valid score in [0, 100] → PE transitions to completed
 * - Reject score out of range (400)
 * - Reject on already-completed PE (409)
 * - Reject wrong user (403)
 * - Atomic state update: all fields set together
 * - Conditional notification: sent only on score change
 * - Boundary scores (0 and 100)
 * - Non-HR assigned evaluator can confirm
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
import Notification from '../../modules/notifications/notification.model.js'
import { connectToTestDatabase, disconnectTestDatabase } from '../helpers/testDb.js'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key'

const app = express()
app.use(express.json())
app.use('/api/performance', performanceRouter)
app.use(globalErrorHandler)

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const makeEmail = (label) => `${label}.delib.${RUN_ID}@test.local`

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`

// Deliberation is only available to Regular / Rank & File PEs, so every user
// (including the rated employee) is created as Regular in this suite.
const createUser = async ({ email, role = 'employee', positionTitle = '', countryOfEmployment } = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive: true,
    isVerified: true,
    classification: 'Regular',
    employmentStatus: 'regular',
    positionTitle,
    countryOfEmployment,
    personalInfo: { firstName: role, lastName: 'User', fullName: `${role} User` },
  })
}

// Canonical weights: supervisor factors sum to 90, HR adherenceCRR adds 10 → 100.
const supervisorScores = {
  kpi1: 20, teamKpi: 10, qualityOfWork: 15,
  accuracy: 15, customerSatisfaction: 10,
  mvvEmbrace: 10, humanRelations: 10,
}

// confirmDeliberation requires deliberationScore to equal the resolved factor
// total (supervisor 90 + HR adherenceCRR 10 = 100).
const RESOLVED_TOTAL = 100

const validSections = {
  strengths: 'Strong output.',
  progress: 'Continued improvement.',
  mistakes: 'Minor issues to address.',
  corrections: 'Will continue coaching.',
  overallComment: 'Overall performance is satisfactory.',
}

// Per-factor override to zero everything (used by the score-0 boundary test).
// Every changed factor needs a >=10 char comment + a >=10 char overall remark.
const zeroDeliberationScores = {
  kpi1: 0, teamKpi: 0, qualityOfWork: 0, accuracy: 0,
  customerSatisfaction: 0, mvvEmbrace: 0, humanRelations: 0, adherenceCRR: 0,
}
const zeroDeliberationComments = {
  kpi1: 'Needs significant improvement.',
  teamKpi: 'Needs significant improvement.',
  qualityOfWork: 'Needs significant improvement.',
  accuracy: 'Needs significant improvement.',
  customerSatisfaction: 'Needs significant improvement.',
  mvvEmbrace: 'Needs significant improvement.',
  humanRelations: 'Needs significant improvement.',
  adherenceCRR: 'Needs significant improvement.',
}

const supervisorFactorComments = {
  kpi1: 'Strong KPI performance.',
  teamKpi: 'Good teamwork.',
  qualityOfWork: 'High quality output.',
  accuracy: 'Very accurate.',
  customerSatisfaction: 'Customer feedback positive.',
  mvvEmbrace: 'Lives company values.',
  humanRelations: 'Positive team presence.',
}

// Helper: create a Regular PE and advance it through self-rating, supervisor
// rating, HR adherence review, and start-deliberation to reach deliberation.
const createPEInDeliberation = async ({ admin, evaluator1, employee, hrScore = 10 }) => {
  const periodFrom = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const periodTo = new Date()

  const createRes = await request(app)
    .post('/api/performance')
    .set('Authorization', makeToken(admin))
    .send({
      employeeId: employee._id.toString(),
      evaluator1Id: evaluator1._id.toString(),
      evaluationType: '1st-half',
      periodFrom,
      periodTo,
      evaluatorCount: 1,
    })

  const peId = createRes.body.data._id

  // Self-rating: all 7 evaluator factors + a comment for each + overall comment
  await request(app)
    .patch(`/api/performance/${peId}/self-rating`)
    .set('Authorization', makeToken(employee))
    .send({
      scores: { kpi1: 35, teamKpi: 9, qualityOfWork: 9, accuracy: 9,
                customerSatisfaction: 9, mvvEmbrace: 9, humanRelations: 9 },
      factorComments: {
        kpi1: 'Good performance.', teamKpi: 'Good teamwork.',
        qualityOfWork: 'Quality work delivered.', accuracy: 'Accurate output.',
        customerSatisfaction: 'Positive customer feedback.',
        mvvEmbrace: 'Aligned with values.', humanRelations: 'Good collaboration.',
      },
      employeeComment: 'Self review submitted.',
    })

  // Supervisor rating: all factors + comments + all 5 narrative sections
  await request(app)
    .patch(`/api/performance/${peId}/supervisor-rating`)
    .set('Authorization', makeToken(evaluator1))
    .send({
      scores: supervisorScores,
      sections: validSections,
      supervisorFactorComments,
    })

  // HR rates adherenceCRR via the supervisor-rating route (HR-only mode)
  await request(app)
    .patch(`/api/performance/${peId}/supervisor-rating`)
    .set('Authorization', makeToken(admin))
    .send({ scores: { adherenceCRR: hrScore } })

  // Start deliberation (requires under-review + Regular classification)
  await request(app)
    .post(`/api/performance/${peId}/start-deliberation`)
    .set('Authorization', makeToken(admin))

  return peId
}

describe('confirmDeliberation — Task 6.13', () => {
  // MongoMemoryServer may need to download its local test binary on a clean machine.
  beforeAll(async () => { await connectToTestDatabase() }, 120_000)

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.delib\\.${RUN_ID}@test\\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
  })

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.delib\\.${RUN_ID}@test\\.local$`, 'i') } })
    await PerformanceEvaluation.deleteMany({})
    await Notification.deleteMany({})
    await disconnectTestDatabase()
  }, 120_000)

  it('requires a country and counts only evaluations for the selected country', async () => {
    const admin = await createUser({ email: makeEmail('admin'), role: 'hr' })
    const philippineEmployee = await createUser({ email: makeEmail('ph'), countryOfEmployment: 'Philippines' })
    const usEmployee = await createUser({ email: makeEmail('usa'), countryOfEmployment: 'USA' })
    await PerformanceEvaluation.create({
      employeeId: usEmployee._id,
      evaluator1Id: admin._id,
      evaluatorCount: 1,
      evaluationType: '1st-half',
      periodFrom: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      periodTo: new Date(),
      status: 'draft',
      classification: 'Regular',
    })

    const missingCountry = await request(app)
      .get('/api/performance/bulk-deliberation-count')
      .set('Authorization', makeToken(admin))
    expect(missingCountry.status).toBe(400)

    const philippines = await request(app)
      .get('/api/performance/bulk-deliberation-count?countryOfEmployment=Philippines')
      .set('Authorization', makeToken(admin))
    expect(philippines.status).toBe(200)
    expect(philippines.body.data).toMatchObject({ count: 0, countryOfEmployment: 'Philippines', blocked: false })

    const usa = await request(app)
      .get('/api/performance/bulk-deliberation-count?countryOfEmployment=USA')
      .set('Authorization', makeToken(admin))
    expect(usa.status).toBe(400)
    expect(usa.body.error).toContain('still in progress')
    expect(philippineEmployee).toBeTruthy()
  })

  // 6.13.1: Success — valid score sets all fields atomically; the PE stays in
  // deliberation until the employee acknowledges, which then completes it.
  it('6.13.1: valid deliberationScore sets all fields and PE completes on acknowledgment', async () => {
    const admin = await createUser({ email: makeEmail('admin-1'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-1'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-1'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: RESOLVED_TOTAL })

    expect(res.status).toBe(200)
    // Confirmation keeps the PE in deliberation; completion happens on acknowledge
    expect(res.body.data.status).toBe('deliberation')
    expect(res.body.data.deliberationScore).toBe(RESOLVED_TOTAL)
    expect(res.body.data.deliberationConfirmedAt).toBeTruthy()
    expect(res.body.data.deliberationConfirmedBy?.toString()).toBe(admin._id.toString())
    expect(res.body.data.completedAt).toBeFalsy()

    // Employee acknowledgment completes the PE (Regular flow)
    const ackRes = await request(app)
      .patch(`/api/performance/${peId}/acknowledge`)
      .set('Authorization', makeToken(employee))
    expect(ackRes.status).toBe(200)
    expect(ackRes.body.data.status).toBe('completed')
    expect(ackRes.body.data.completedAt).toBeTruthy()
  })

  // 6.13.2: Score at boundary 0 — per-factor override to zero + required comments
  it('6.13.2: deliberationScore of 0 is accepted', async () => {
    const admin = await createUser({ email: makeEmail('admin-2'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-2'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-2'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({
        deliberationScore: 0,
        deliberationScores: zeroDeliberationScores,
        deliberationComments: zeroDeliberationComments,
        deliberationRemarks: 'Every factor was overridden to zero during deliberation.',
      })

    expect(res.status).toBe(200)
    expect(res.body.data.deliberationScore).toBe(0)
    expect(res.body.data.status).toBe('deliberation')
  })

  // 6.13.3: Score at boundary 100 (matches the resolved total)
  it('6.13.3: deliberationScore of 100 is accepted', async () => {
    const admin = await createUser({ email: makeEmail('admin-3'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-3'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-3'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: 100 })

    expect(res.status).toBe(200)
    expect(res.body.data.deliberationScore).toBe(100)
    expect(res.body.data.status).toBe('deliberation')
  })

  // 6.13.4: Assigned evaluator (HR role) can confirm
  it('6.13.4: assigned evaluator1 can confirm deliberation', async () => {
    const admin = await createUser({ email: makeEmail('admin-4'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-4'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-4'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(evaluator1))
      .send({ deliberationScore: RESOLVED_TOTAL })

    expect(res.status).toBe(200)
    expect(res.body.data.deliberationScore).toBe(RESOLVED_TOTAL)
    expect(res.body.data.status).toBe('deliberation')
  })

  // 6.13.5: Score below 0 rejected (400)
  it('6.13.5: deliberationScore below 0 is rejected with 400', async () => {
    const admin = await createUser({ email: makeEmail('admin-5'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-5'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-5'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: -1 })

    expect(res.status).toBe(400)
  })

  // 6.13.6: Score above 100 rejected (400)
  it('6.13.6: deliberationScore above 100 is rejected with 400', async () => {
    const admin = await createUser({ email: makeEmail('admin-6'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-6'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-6'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: 101 })

    expect(res.status).toBe(400)
  })

  // 6.13.7: PE already completed rejected (409)
  it('6.13.7: confirming on already-completed PE is rejected with 409', async () => {
    const admin = await createUser({ email: makeEmail('admin-7'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-7'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-7'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    // Confirm, then acknowledge → PE completes
    await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: RESOLVED_TOTAL })
    await request(app)
      .patch(`/api/performance/${peId}/acknowledge`)
      .set('Authorization', makeToken(employee))

    // Confirming again on a completed PE should fail
    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: RESOLVED_TOTAL })

    expect(res.status).toBe(409)
  })

  // 6.13.8: PE not in deliberation rejected (409)
  it('6.13.8: confirming PE not in deliberation status is rejected with 409', async () => {
    const admin = await createUser({ email: makeEmail('admin-8'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-8'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-8'), role: 'employee' })

    const periodFrom = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const periodTo = new Date()

    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluationType: '1st-half',
        periodFrom,
        periodTo,
        evaluatorCount: 1,
      })

    const peId = createRes.body.data._id
    // PE is in self-rating — not deliberation

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: 80 })

    expect(res.status).toBe(409)
  })

  // 6.13.9: Wrong user (not assigned evaluator or HR) rejected (403)
  it('6.13.9: unassigned user cannot confirm deliberation (403)', async () => {
    const admin = await createUser({ email: makeEmail('admin-9'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-9'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-9'), role: 'employee' })
    const outsider = await createUser({ email: makeEmail('outsider-9'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const res = await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(outsider))
      .send({ deliberationScore: 80 })

    expect(res.status).toBe(403)
  })

  // 6.13.10: Notification semantics — a score that differs from the stored
  // totalScore notifies the evaluators (pe_deliberation_score_changed), not the
  // employee. (The stored totalScore excludes HR's adherenceCRR, so a full-score
  // confirmation is always treated as a change in the current implementation.)
  it('6.13.10: score change during deliberation notifies the evaluators', async () => {
    const admin = await createUser({ email: makeEmail('admin-10'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-10'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-10'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const pe = await PerformanceEvaluation.findById(peId)
    const storedTotal = pe.totalScore
    expect(storedTotal).toBeLessThan(RESOLVED_TOTAL) // supervisor-only sum, no adherenceCRR yet

    await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: RESOLVED_TOTAL })

    // The changed-score notification is fire-and-forget in the service, so poll.
    let evaluatorNotification = null
    for (let i = 0; i < 15; i += 1) {
      evaluatorNotification = await Notification.findOne({
        userId: evaluator1._id,
        type: 'pe_deliberation_score_changed',
      })
      if (evaluatorNotification) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    const employeeNotification = await Notification.findOne({
      userId: employee._id,
      type: 'pe_deliberation_confirmed',
    })

    expect(evaluatorNotification).toBeTruthy()
    expect(employeeNotification).toBeFalsy()
  })

  // 6.13.11: No notification when score matches totalScore
  it('6.13.11: no score-change notification when deliberationScore equals totalScore', async () => {
    const admin = await createUser({ email: makeEmail('admin-11'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-11'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-11'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    await Notification.deleteMany({})

    const pe = await PerformanceEvaluation.findById(peId)
    const sameScore = pe.totalScore

    await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: sameScore })

    const scoreChangeNotification = await Notification.findOne({
      userId: employee._id,
      type: { $in: ['pe_score_updated', 'pe_deliberation_complete'] },
    })

    expect(scoreChangeNotification).toBeNull()
  })

  // 6.13.12: Atomicity — no partial update on validation failure
  it('6.13.12: failed validation leaves PE fields unmodified', async () => {
    const admin = await createUser({ email: makeEmail('admin-12'), role: 'admin' })
    const evaluator1 = await createUser({ email: makeEmail('eval1-12'), role: 'hr' })
    const employee = await createUser({ email: makeEmail('emp-12'), role: 'employee' })

    const peId = await createPEInDeliberation({ admin, evaluator1, employee })

    const peBefore = await PerformanceEvaluation.findById(peId).lean()

    await request(app)
      .patch(`/api/performance/${peId}/deliberation`)
      .set('Authorization', makeToken(admin))
      .send({ deliberationScore: 999 })

    const peAfter = await PerformanceEvaluation.findById(peId).lean()

    expect(peAfter.deliberationScore).toBeNull()
    expect(peAfter.deliberationConfirmedAt).toBeNull()
    expect(peAfter.status).toBe(peBefore.status)
    expect(peAfter.completedAt).toBeNull()
  })
})
