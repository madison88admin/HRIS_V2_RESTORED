import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'

import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js'
import { saveDraft } from '../../modules/performance/performance.service.js'
import { connectToTestDatabase, disconnectTestDatabase } from '../helpers/testDb.js'

const createEvaluation = (overrides = {}) => PerformanceEvaluation.create({
  employeeId: new mongoose.Types.ObjectId(),
  evaluator1Id: new mongoose.Types.ObjectId(),
  evaluatorCount: 1,
  evaluationType: '1st-month',
  periodFrom: new Date('2026-07-01T00:00:00.000Z'),
  periodTo: new Date('2026-07-31T00:00:00.000Z'),
  status: 'supervisor-rating',
  ...overrides,
})

describe('draft save acknowledgement response', () => {
  beforeAll(connectToTestDatabase)
  beforeEach(() => PerformanceEvaluation.deleteMany({}))
  afterAll(disconnectTestDatabase)

  it('returns persisted leadership and A2 Quality values from a supervisor draft', async () => {
    const pe = await createEvaluation({ isLeadershipRole: true, classification: 'Regular' })

    const result = await saveDraft(pe._id, 'supervisor-rating', {
      scores: {
        kpi1: 8,
        leadership: 16,
        qualityOfWork: 9,
        accuracy: 8,
        customerSatisfaction: 7,
      },
      factorComments: {
        kpi1: 'Work output is consistently met',
        leadership: 'Leads the team consistently',
        qualityOfWork: 'Produces quality work',
        accuracy: 'Checks details carefully',
        customerSatisfaction: 'Supports customers effectively',
      },
      sections: { overallComment: 'Leadership evaluation draft' },
    }, pe.evaluator1Id.toString())

    expect(result.success).toBe(true)
    expect(result.data.savedAt).toBeInstanceOf(Date)
    expect(result.data.scores.leadership).toBe(16)
    expect(result.data.factorComments.leadership).toBe('Leads the team consistently')
    expect(result.data.scores.qualityOfWork).toBe(9)
    expect(result.data.scores.accuracy).toBe(8)
    expect(result.data.scores.customerSatisfaction).toBe(7)
    expect(result.data.factorComments.qualityOfWork).toBe('Produces quality work')
    expect(result.data.factorComments.accuracy).toBe('Checks details carefully')
    expect(result.data.factorComments.customerSatisfaction).toBe('Supports customers effectively')
    expect(result.data.sections.overallComment).toBe('Leadership evaluation draft')
  })

  it('returns every persisted A2 Quality value from a self-rating draft', async () => {
    const pe = await createEvaluation({ status: 'self-rating', isLeadershipRole: false })

    const result = await saveDraft(pe._id, 'self-rating', {
      scores: { qualityOfWork: 9, accuracy: 8, customerSatisfaction: 7 },
      comments: {
        qualityOfWork: 'Produces quality work',
        accuracy: 'Checks details carefully',
        customerSatisfaction: 'Supports customers effectively',
      },
      overallComment: 'A2 self-rating draft',
    }, pe.employeeId.toString())

    expect(result.success).toBe(true)
    expect(result.data.scores.qualityOfWork).toBe(9)
    expect(result.data.scores.accuracy).toBe(8)
    expect(result.data.scores.customerSatisfaction).toBe(7)
    expect(result.data.comments.qualityOfWork).toBe('Produces quality work')
    expect(result.data.comments.accuracy).toBe('Checks details carefully')
    expect(result.data.comments.customerSatisfaction).toBe('Supports customers effectively')
  })

  it('keeps the non-regular non-leadership draft independent of leadership', async () => {
    const pe = await createEvaluation({ isLeadershipRole: false, classification: 'Probationary' })

    const result = await saveDraft(pe._id, 'supervisor-rating', {
      scores: { kpi1: 24, teamKpi: 8, leadership: '' },
      factorComments: { kpi1: 'Consistently completes assigned work' },
      sections: { overallComment: 'Probationary evaluation draft' },
    }, pe.evaluator1Id.toString())

    expect(result.success).toBe(true)
    expect(result.data.scores.kpi1).toBe(24)
    expect(result.data.scores.teamKpi).toBe(8)
    expect(result.data.scores.leadership).toBeNull()
    expect(result.data.sections.overallComment).toBe('Probationary evaluation draft')
  })

  it.each([
    ['self-rating', 'self-rating'],
    ['evaluator2-rating', 'evaluator2-review'],
    ['evaluator3-rating', 'evaluator3-review'],
    ['deliberation', 'deliberation'],
  ])('acknowledges normalized persisted data for %s', async (formType, status) => {
    const pe = await createEvaluation({ status })

    const result = await saveDraft(pe._id, formType, {
      scores: { kpi1: '24', leadership: '' },
      comments: { kpi1: `${formType} comment` },
      overallComment: `${formType} overall comment`,
    }, pe.evaluator1Id.toString())

    expect(result.success).toBe(true)
    expect(result.data.savedAt).toBeInstanceOf(Date)
    expect(result.data.scores.kpi1).toBe(24)
    expect(result.data.scores.leadership).toBeNull()
    expect(result.data.comments.kpi1).toBe(`${formType} comment`)
    expect(result.data.overallComment).toBe(`${formType} overall comment`)
  })
})
