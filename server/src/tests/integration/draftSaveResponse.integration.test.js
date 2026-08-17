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
    // [formType, status, PE overrides, caller]
    ['self-rating', 'self-rating', {}, (pe) => pe.employeeId.toString()],
    ['evaluator2-rating', 'evaluator2-review', { evaluator2Id: new mongoose.Types.ObjectId() }, (pe) => pe.evaluator2Id.toString()],
    ['evaluator3-rating', 'evaluator3-review', { evaluator3Id: new mongoose.Types.ObjectId() }, (pe) => pe.evaluator3Id.toString()],
    ['deliberation', 'deliberation', {}, (pe) => pe.evaluator1Id.toString()],
  ])('acknowledges normalized persisted data for %s', async (formType, status, overrides, caller) => {
    const pe = await createEvaluation({ status, ...overrides })

    const result = await saveDraft(pe._id, formType, {
      scores: { kpi1: '24', leadership: '' },
      comments: { kpi1: `${formType} comment` },
      overallComment: `${formType} overall comment`,
    }, caller(pe))

    expect(result.success).toBe(true)
    expect(result.data.savedAt).toBeInstanceOf(Date)
    expect(result.data.scores.kpi1).toBe(24)
    expect(result.data.scores.leadership).toBeNull()
    expect(result.data.comments.kpi1).toBe(`${formType} comment`)
    expect(result.data.overallComment).toBe(`${formType} overall comment`)
  })
})

describe('saveDraft ownership guards', () => {
  beforeAll(connectToTestDatabase)
  beforeEach(() => PerformanceEvaluation.deleteMany({}))
  afterAll(disconnectTestDatabase)

  const expectForbidden = async (fn) => {
    await expect(fn).rejects.toMatchObject({ status: 403 })
  }

  it('rejects a self-rating draft from someone other than the employee', async () => {
    const pe = await createEvaluation({ status: 'self-rating' })
    await expectForbidden(() => saveDraft(
      pe._id, 'self-rating', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      pe.evaluator1Id.toString(), 'employee'
    ))
  })

  it('allows the employee to save their own self-rating draft', async () => {
    const pe = await createEvaluation({ status: 'self-rating' })
    const result = await saveDraft(
      pe._id, 'self-rating', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      pe.employeeId.toString(), 'employee'
    )
    expect(result.success).toBe(true)
    expect(result.data.scores.kpi1).toBe(24)
  })

  it('rejects evaluator-factor supervisor drafts from a non-evaluator-1 employee', async () => {
    const pe = await createEvaluation({ status: 'supervisor-rating' })
    await expectForbidden(() => saveDraft(
      pe._id, 'supervisor-rating', {
        scores: { kpi1: 24 },
        factorComments: { kpi1: 'Some comment' },
        sections: { overallComment: 'x' },
      },
      pe.employeeId.toString(), 'employee'
    ))
  })

  it('rejects evaluator-factor supervisor drafts from an HR admin who is not Evaluator 1', async () => {
    const pe = await createEvaluation({ status: 'supervisor-rating' })
    await expectForbidden(() => saveDraft(
      pe._id, 'supervisor-rating', {
        scores: { kpi1: 24 },
        factorComments: { kpi1: 'Some comment' },
        sections: { overallComment: 'x' },
      },
      pe.employeeId.toString(), 'hr'
    ))
  })

  it('allows an HR admin to save an adherenceCRR-only draft even when not Evaluator 1', async () => {
    const pe = await createEvaluation({ status: 'self-rating' })
    const result = await saveDraft(
      pe._id, 'supervisor-rating', {
        scores: { adherenceCRR: 10 },
        factorComments: {},
        sections: {},
      },
      pe.employeeId.toString(), 'hr'
    )
    expect(result.success).toBe(true)
    expect(result.data.scores.adherenceCRR).toBe(10)
  })

  it('rejects evaluator2-rating drafts from anyone but the assigned Evaluator 2', async () => {
    const pe = await createEvaluation({ status: 'evaluator2-review', evaluator2Id: new mongoose.Types.ObjectId() })
    await expectForbidden(() => saveDraft(
      pe._id, 'evaluator2-rating', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      pe.evaluator1Id.toString(), 'employee'
    ))
    // Assigned Evaluator 2 succeeds
    const ok = await saveDraft(
      pe._id, 'evaluator2-rating', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      pe.evaluator2Id.toString(), 'employee'
    )
    expect(ok.success).toBe(true)
  })

  it('rejects evaluator3-rating drafts from anyone but the assigned Evaluator 3', async () => {
    const pe = await createEvaluation({ status: 'evaluator3-review', evaluator3Id: new mongoose.Types.ObjectId() })
    await expectForbidden(() => saveDraft(
      pe._id, 'evaluator3-rating', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      pe.evaluator1Id.toString(), 'employee'
    ))
  })

  it('rejects deliberation drafts from a non-HR user who is not an assigned evaluator', async () => {
    const pe = await createEvaluation({ status: 'deliberation' })
    await expectForbidden(() => saveDraft(
      pe._id, 'deliberation', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      new mongoose.Types.ObjectId().toString(), 'employee'
    ))
  })

  it('allows HR to save a deliberation draft', async () => {
    const pe = await createEvaluation({ status: 'deliberation' })
    const result = await saveDraft(
      pe._id, 'deliberation', { scores: { kpi1: 24 }, comments: {}, overallComment: '' },
      pe.evaluator1Id.toString(), 'hr'
    )
    expect(result.success).toBe(true)
  })

  it.each([
    ['self-rating', 'self-rating', {}],
    ['supervisor-rating', 'supervisor-rating', {}],
    ['evaluator2-rating', 'evaluator2-review', { evaluator2Id: new mongoose.Types.ObjectId() }],
    ['evaluator3-rating', 'evaluator3-review', { evaluator3Id: new mongoose.Types.ObjectId() }],
  ])('rejects a %s draft whose score value is a nested object (no nested evaluator keys can be stored)',
    async (formType, status, overrides) => {
      const pe = await createEvaluation({ status, ...overrides })
      const caller = formType === 'self-rating'
        ? pe.employeeId.toString()
        : formType === 'supervisor-rating'
          ? pe.evaluator1Id.toString()
          : formType === 'evaluator2-rating'
            ? pe.evaluator2Id.toString()
            : pe.evaluator3Id.toString()

      await expect(saveDraft(
        pe._id, formType,
        { scores: { kpi1: { evaluator2: 19 } }, comments: {}, overallComment: '' },
        caller, 'employee'
      )).rejects.toMatchObject({ status: 400 })
    }
  )

  it('persists drafts only into draft* fields — live scores never gain nested evaluator keys', async () => {
    // Supervisor draft (writes near the nested scores shape) and Evaluator 3 draft (top-level flat shape).
    const supPE = await createEvaluation({ status: 'supervisor-rating' })
    const e3PE = await createEvaluation({ status: 'evaluator3-review', evaluator3Id: new mongoose.Types.ObjectId() })

    await saveDraft(
      supPE._id, 'supervisor-rating',
      { scores: { kpi1: 21 }, factorComments: { kpi1: 'comment' }, sections: {} },
      supPE.evaluator1Id.toString(), 'employee'
    )
    await saveDraft(
      e3PE._id, 'evaluator3-rating',
      { scores: { kpi1: 27 }, comments: { kpi1: 'comment' }, overallComment: '' },
      e3PE.evaluator3Id.toString(), 'employee'
    )

    const sup = await PerformanceEvaluation.findById(supPE._id).lean()
    const e3 = await PerformanceEvaluation.findById(e3PE._id).lean()

    // Values landed in the draft fields only.
    expect(sup.draftSupervisorScores.kpi1).toBe(21)
    expect(sup.draftSupervisorFactorComments.kpi1).toBe('comment')
    expect(e3.draftEvaluator3Scores.kpi1).toBe(27)
    expect(e3.draftEvaluator3Comments.kpi1).toBe('comment')

    // The live nested scores may only ever carry self/supervisor/hr keys.
    const factorKeys = new Set(Object.values(sup.scores || {}).flatMap((o) => Object.keys(o || {})))
    expect([...factorKeys].sort()).toEqual(['hr', 'self', 'supervisor'])
    // Drafts never populate the top-level evaluator score objects.
    expect(sup.evaluator2Scores?.kpi1 ?? null).toBeNull()
    expect(sup.evaluator3Scores?.kpi1 ?? null).toBeNull()
    expect(e3.evaluator2Scores?.kpi1 ?? null).toBeNull()
    expect(e3.evaluator3Scores?.kpi1 ?? null).toBeNull()

    // Even a direct write of a nested evaluator key is stripped by the strict schema.
    const doc = await PerformanceEvaluation.findById(supPE._id)
    doc.scores.kpi1.evaluator2 = 19
    doc.scores.kpi1.evaluator3 = 27
    await doc.save()
    const again = await PerformanceEvaluation.findById(supPE._id).lean()
    expect(Object.keys(again.scores.kpi1)).not.toContain('evaluator2')
    expect(Object.keys(again.scores.kpi1)).not.toContain('evaluator3')
  })
})
