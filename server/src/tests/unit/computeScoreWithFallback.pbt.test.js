import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { computeScoreWithFallback } from '../../modules/performance/performance.service.js'

// Feature: performance-evaluation-module, Property 7: Score Fallback Computation Correctness
// **Validates: Requirements 3.3**
//
// The fallback chain per scoring key is:
//   evaluatorN value  (null means "not set" — use next level)
//   → evaluator2 flat value
//   → evaluator1 supervisor sub-value (scores[key].supervisor)
//   → 0  (hard floor when all sources absent)
//
// These tests generate random partial score objects where each factor is either
// a number in [0, 15] or null, then manually compute the expected sum using
// the identical fallback logic and assert it matches the function's output.

const SCORING_KEYS = [
  'kpi1',
  'teamKpi',
  'qualityOfWork',
  'accuracy',
  'customerSatisfaction',
  'mvvEmbrace',
  'adherenceCRR',
  'humanRelations',
]

// Arbitrary: each SCORING_KEY is either null or a number in [0, 15]
const nullOrScore = fc.option(fc.integer({ min: 0, max: 15 }), { nil: null })

/**
 * Build an arbitrary "flat" evaluator score object (shape used by evaluator2/evaluator3).
 * Each factor is independently null-or-number.
 */
const flatScoresArb = fc.record(
  Object.fromEntries(SCORING_KEYS.map((k) => [k, nullOrScore]))
)

/**
 * Build an arbitrary evaluator1 scores object.
 * evaluator1 stores scores in the nested { supervisor, hr, self } sub-document;
 * we only care about the `supervisor` sub-field for the fallback chain.
 * Each factor independently may be absent (null/undefined) or present as { supervisor: number }.
 */
const e1ScoresArb = fc.record(
  Object.fromEntries(
    SCORING_KEYS.map((k) => [
      k,
      fc.option(
        fc.record({ supervisor: fc.integer({ min: 0, max: 15 }) }),
        { nil: undefined }
      ),
    ])
  )
)

/**
 * Reference implementation of the fallback chain.
 * Must stay in sync with the production code in performance.service.js.
 */
function expectedFallbackSum(evaluatorNScores, evaluator1Scores, evaluator2Scores) {
  return SCORING_KEYS.reduce((sum, key) => {
    const val =
      evaluatorNScores?.[key] ??
      evaluator2Scores?.[key] ??
      evaluator1Scores?.[key]?.supervisor ??
      0
    return sum + Number(val)
  }, 0)
}

describe('Property 7: Score Fallback Computation Correctness', () => {
  /**
   * 2-evaluator scenario: evaluatorN scores (partial) + evaluator1 supervisor scores.
   * evaluator2Scores is null (not involved).
   * Validates that computeScoreWithFallback matches manual fallback calculation.
   */
  it('2-evaluator: fallback sum matches manual calculation for arbitrary partial evaluatorN scores', () => {
    fc.assert(
      fc.property(flatScoresArb, e1ScoresArb, (evaluatorNScores, e1Scores) => {
        const expected = expectedFallbackSum(evaluatorNScores, e1Scores, null)
        const actual = computeScoreWithFallback(evaluatorNScores, e1Scores, null)
        expect(actual).toBe(expected)
      }),
      { numRuns: 200 }
    )
  })

  /**
   * 3-evaluator scenario: all three layers are partial.
   * For each key the fallback chain is: evaluatorN → evaluator2 → evaluator1.supervisor → 0
   */
  it('3-evaluator: fallback sum matches manual calculation for arbitrary partial e2/e3 score objects', () => {
    fc.assert(
      fc.property(flatScoresArb, e1ScoresArb, flatScoresArb, (evaluatorNScores, e1Scores, e2Scores) => {
        const expected = expectedFallbackSum(evaluatorNScores, e1Scores, e2Scores)
        const actual = computeScoreWithFallback(evaluatorNScores, e1Scores, e2Scores)
        expect(actual).toBe(expected)
      }),
      { numRuns: 200 }
    )
  })

  /**
   * When evaluatorNScores is null (evaluator did not submit any overrides),
   * the function should fall back fully to evaluator2 (or evaluator1) values.
   */
  it('null evaluatorNScores falls back entirely to e2/e1 chain', () => {
    fc.assert(
      fc.property(e1ScoresArb, flatScoresArb, (e1Scores, e2Scores) => {
        const expected = expectedFallbackSum(null, e1Scores, e2Scores)
        const actual = computeScoreWithFallback(null, e1Scores, e2Scores)
        expect(actual).toBe(expected)
      }),
      { numRuns: 200 }
    )
  })

  /**
   * When all sources are null for every key, result must be 0.
   * This is the hard floor guaranteed by the production fallback.
   */
  it('all-null sources produce a total of 0', () => {
    const allNullFlat = Object.fromEntries(SCORING_KEYS.map((k) => [k, null]))
    const allNullE1 = Object.fromEntries(SCORING_KEYS.map((k) => [k, undefined]))

    const actual = computeScoreWithFallback(allNullFlat, allNullE1, allNullFlat)
    expect(actual).toBe(0)
  })

  /**
   * Result must always be a finite non-negative number for any combination of
   * partial inputs in the valid range [0, 15] per factor.
   */
  it('result is always a finite non-negative number', () => {
    fc.assert(
      fc.property(flatScoresArb, e1ScoresArb, flatScoresArb, (evaluatorNScores, e1Scores, e2Scores) => {
        const actual = computeScoreWithFallback(evaluatorNScores, e1Scores, e2Scores)
        expect(typeof actual).toBe('number')
        expect(Number.isFinite(actual)).toBe(true)
        expect(actual).toBeGreaterThanOrEqual(0)
      }),
      { numRuns: 200 }
    )
  })
})
