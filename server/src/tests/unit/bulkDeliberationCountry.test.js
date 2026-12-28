import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  evaluationFind: vi.fn(),
  userDistinct: vi.fn(),
  startSession: vi.fn(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, default: { ...actual.default, startSession: mocks.startSession } }
})

vi.mock('../../modules/performance/performanceEvaluation.model.js', () => ({
  default: { find: mocks.evaluationFind },
}))

vi.mock('../../modules/auth/user.model.js', () => ({
  default: { distinct: mocks.userDistinct },
  EMPLOYMENT_COUNTRY_VALUES: ['Philippines', 'USA', 'Indonesia', 'China', 'Taiwan'],
}))

import { bulkStartDeliberation, countEligibleForBulkDeliberation } from '../../modules/performance/performance.service.js'

describe('bulk deliberation country scope', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.userDistinct.mockResolvedValue(['employee-in-country'])
    const query = Promise.resolve([])
    query.session = vi.fn().mockReturnValue(query)
    mocks.evaluationFind.mockReturnValue(query)
    mocks.startSession.mockResolvedValue({
      withTransaction: vi.fn(async (callback) => callback()),
      endSession: vi.fn(),
    })
  })

  it('rejects a missing or unsupported country before reading users or evaluations', async () => {
    await expect(countEligibleForBulkDeliberation()).rejects.toMatchObject({ status: 400 })
    await expect(bulkStartDeliberation('hr-user', 'Everywhere')).rejects.toMatchObject({ status: 400 })
    expect(mocks.userDistinct).not.toHaveBeenCalled()
    expect(mocks.evaluationFind).not.toHaveBeenCalled()
  })

  it('limits the eligibility count to employee IDs mapped to the selected country', async () => {
    const result = await countEligibleForBulkDeliberation('Philippines')

    expect(result).toMatchObject({ count: 0, countryOfEmployment: 'Philippines', blocked: false })
    expect(mocks.userDistinct).toHaveBeenCalledWith('_id', {
      countryOfEmployment: 'Philippines',
      isArchived: { $ne: true },
    })
    expect(mocks.evaluationFind).toHaveBeenCalledWith(expect.objectContaining({
      employeeId: { $in: ['employee-in-country'] },
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    }))
  })

  it('normalizes harmless casing and surrounding whitespace to a canonical country', async () => {
    const result = await countEligibleForBulkDeliberation('  pHiLiPpInEs  ')

    expect(result).toMatchObject({ countryOfEmployment: 'Philippines' })
    expect(mocks.userDistinct).toHaveBeenCalledWith('_id', {
      countryOfEmployment: 'Philippines',
      isArchived: { $ne: true },
    })
  })

  it('applies the same country scope to the start operation', async () => {
    const result = await bulkStartDeliberation('hr-user', '  tAiWaN  ')

    expect(result).toMatchObject({ count: 0, updatedIds: [], countryOfEmployment: 'Taiwan' })
    expect(mocks.userDistinct).toHaveBeenCalledWith('_id', {
      countryOfEmployment: 'Taiwan',
      isArchived: { $ne: true },
    })
    expect(mocks.evaluationFind).toHaveBeenCalledWith(expect.objectContaining({
      employeeId: { $in: ['employee-in-country'] },
    }))
    expect(mocks.startSession).toHaveBeenCalledOnce()
  })

  it('blocks preview and bulk start on the same incomplete ratings', async () => {
    const evaluation = {
      status: 'under-review',
      classification: 'Regular',
      evaluationType: '1st-half',
      evaluatorCount: 1,
      supervisorRatedAt: new Date(),
      scores: { adherenceCRR: { hr: 8 } },
      hrReviewedAt: new Date(),
      isLeadershipRole: false,
      evaluator2Scores: {},
      evaluator3Scores: {},
    }
    const query = Promise.resolve([evaluation])
    query.session = vi.fn().mockReturnValue(query)
    mocks.evaluationFind.mockReturnValue(query)

    await expect(countEligibleForBulkDeliberation('Taiwan')).resolves.toMatchObject({ count: 0, blocked: true, notReadyCount: 1 })
    await expect(bulkStartDeliberation('hr-user', 'Taiwan')).rejects.toMatchObject({ status: 400 })
  })

  it('returns a concise list of evaluations that are not yet under review', async () => {
    const evaluation = {
      _id: 'pe-123',
      employeeId: { personalInfo: { firstName: 'Test', lastName: 'Employee' } },
      status: 'supervisor-rating',
      classification: 'Regular',
      evaluationType: '1st-half',
      periodFrom: new Date('2026-01-01T00:00:00.000Z'),
      periodTo: new Date('2026-06-30T00:00:00.000Z'),
      evaluatorCount: 1,
    }
    const query = Promise.resolve([evaluation])
    query.session = vi.fn().mockReturnValue(query)
    mocks.evaluationFind.mockReturnValue(query)

    const result = await countEligibleForBulkDeliberation('Taiwan')

    expect(result).toMatchObject({
      blocked: true,
      blockerType: 'not-under-review',
      blockingEvaluations: [{
        id: 'pe-123',
        employeeName: 'Test Employee',
        evaluationType: '1st-half',
        status: 'supervisor-rating',
        reason: 'Complete the current evaluation step before deliberation.',
      }],
    })
    expect(result.blockingEvaluations[0].periodFrom).toEqual(evaluation.periodFrom)
    expect(result.blockingEvaluations[0].periodTo).toEqual(evaluation.periodTo)
  })
})
