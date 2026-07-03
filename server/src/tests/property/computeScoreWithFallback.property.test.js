import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { computeScoreWithFallback } from '../../modules/performance/performance.service.js'

/**
 * Property 7: Score Fallback Computation Correctness
 * **Validates: Requirements 3.3**
 *
 * The fallback chain per scoring key is:
 *   evaluatorN value  (null means "not set" — use next level)
 *   → evaluator2 flat value (only for 3-evaluator case)
 *   → evaluator1 supervisor sub-value (scores[key].supervisor)
 *   → 0  (hard floor when all sources absent)
 *
 * These tests generate random partial score objects where each factor is either
 * a number in [0, 15] or null, then manually compute the expected sum using
 * the identical fallback logic and assert it matches the function's output.
 */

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
 * only the `supervisor` sub-field matters for the fallback chain.
 * Each factor independently may be absent (undefined) or present as { supervisor: number }.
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
 * Mirrors the production code in performance.service.js exactly.
 * When evaluatorNScores[key] is set        → use it (case 1)
 * When null/undefined and e2Scores[key] set → use e2 (case 2, 3-evaluator only)
 * When both null/undefined                  → fall back to e1Scores[key].supervisor (case 3)
 * When all absent                           → 0 (hard floor)
 */
function manualFallbackSum(evaluatorNScores, evaluator1Scores, evaluator2Scores) {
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
   * Case 1: evaluatorNScores[key] is set → it is always used, overriding everything below.
   * Verified implicitly by all multi-layer tests; explicitly checked here.
   */
  it('evaluatorN value is used when set, regardless of e2/e1 values', () => {
    fc.assert(
      fc.property(
        flatScoresArb,
        e1ScoresArb,
        flatScoresArb,
        (evaluatorNScores, e1Scores, e2Scores) => {
          // For every key where evaluatorN has a non-null value, the contribution
          // to the sum must equal that value (not the e2/e1 value)
          for (const key of SCORING_KEYS) {
            const enVal = evaluatorNScores[key]
            if (enVal !== null && enVal !== undefined) {
              // Build isolated single-key objects to verify the key in isolation
              const singleEN = Object.fromEntries(SCORING_KEYS.map((k) => [k, k === key ? enVal : null]))
              const singleE1 = Object.fromEntries(SCORING_KEYS.map((k) => [k, k === key ? { supervisor: 99 } : undefined]))
              const singleE2 = Object.fromEntries(SCORING_KEYS.map((k) => [k, k === key ? 99 : null]))

              const result = computeScoreWithFallback(singleEN, singleE1, singleE2)
              // Only this key contributes, all others are null → result equals enVal
              expect(result).toBe(Number(enVal))
            }
          }
        }
      ),
      { numRuns: 200 }
    )
  })

  /**
   * Case 2: evaluatorNScores[key] is null/undefined and e2Scores[key] is set → e2 value is used.
   * This is the 3-evaluator fallback path.
   */
  it('falls back to e2 value when evaluatorN key is null and e2 key is set', () => {
    fc.assert(
      fc.property(
        e1ScoresArb,
        fc.integer({ min: 0, max: 15 }),
        fc.constantFrom(...SCORING_KEYS),
        (e1Scores, e2Val, targetKey) => {
          // evaluatorN has all nulls; e2 has a value only for targetKey
          const evaluatorNScores = Object.fromEntries(SCORING_KEYS.map((k) => [k, null]))
          const e2Scores = Object.fromEntries(SCORING_KEYS.map((k) => [k, k === targetKey ? e2Val : null]))

          const result = computeScoreWithFallback(evaluatorNScores, e1Scores, e2Scores)
          const expected = manualFallbackSum(evaluatorNScores, e1Scores, e2Scores)
          expect(result).toBe(expected)
        }
      ),
      { numRuns: 200 }
    )
  })

  /**
   * Case 3: Both evaluatorNScores[key] and e2Scores[key] are null/undefined → e1 supervisor value is used.
   */
  it('falls back to e1 supervisor value when both evaluatorN and e2 keys are null', () => {
    fc.assert(
      fc.property(
        e1ScoresArb,
        fc.constantFrom(...SCORING_KEYS),
        (e1Scores, targetKey) => {
          const evaluatorNScores = Object.fromEntries(SCORING_KEYS.map((k) => [k, null]))
          const e2Scores = Object.fromEntries(SCORING_KEYS.map((k) => [k, null]))

          const result = computeScoreWithFallback(evaluatorNScores, e1Scores, e2Scores)
          const expected = manualFallbackSum(evaluatorNScores, e1Scores, e2Scores)
          expect(result).toBe(expected)
        }
      ),
      { numRuns: 200 }
    )
  })

  /**
   * Case 4: The sum of individual fallback values equals the function's return value.
   * 2-evaluator scenario: e2Scores is null (not involved in fallback).
   */
  it('2-evaluator: fallback sum matches manual calculation for arbitrary partial evaluatorN scores', () => {
    fc.assert(
      fc.property(flatScoresArb, e1ScoresArb, (evaluatorNScores, e1Scores) => {
        const expected = manualFallbackSum(evaluatorNScores, e1Scores, null)
        const actual = computeScoreWithFallback(evaluatorNScores, e1Scores, null)
        expect(actual).toBe(expected)
      }),
      { numRuns: 200 }
    )
  })

  /**
   * Case 4 (continued): 3-evaluator scenario — all three layers are partial.
   * The sum of fallback values for each key equals the function's return value.
   */
  it('3-evaluator: fallback sum matches manual calculation for arbitrary partial e2/e3 score objects', () => {
    fc.assert(
      fc.property(
        flatScoresArb,
        e1ScoresArb,
        flatScoresArb,
        (evaluatorNScores, e1Scores, e2Scores) => {
          const expected = manualFallbackSum(evaluatorNScores, e1Scores, e2Scores)
          const actual = computeScoreWithFallback(evaluatorNScores, e1Scores, e2Scores)
          expect(actual).toBe(expected)
        }
      ),
      { numRuns: 200 }
    )
  })

  /**
   * When all sources are null/undefined for every key, result must be 0 (hard floor).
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
  it('result is always a finite non-negative number across all input combinations', () => {
    fc.assert(
      fc.property(
        flatScoresArb,
        e1ScoresArb,
        flatScoresArb,
        (evaluatorNScores, e1Scores, e2Scores) => {
          const actual = computeScoreWithFallback(evaluatorNScores, e1Scores, e2Scores)
          expect(typeof actual).toBe('number')
          expect(Number.isFinite(actual)).toBe(true)
          expect(actual).toBeGreaterThanOrEqual(0)
        }
      ),
      { numRuns: 200 }
    )
  })
})
