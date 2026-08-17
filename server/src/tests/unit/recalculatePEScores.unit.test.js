/**
 * Unit tests for recalculatePEScores
 *
 * Tests verify:
 * - 1-evaluator: only evaluator1 supervisor values are used
 * - 2-evaluator: evaluator2 values override evaluator1 for set factors, fallback for unset
 * - 3-evaluator: evaluator3 values take priority, then evaluator2, then evaluator1 supervisor
 * - Grade label boundaries: correct grade at key score thresholds (max 100)
 *
 * Requirements: 3.3
 */

import { describe, it, expect } from 'vitest'
import { recalculatePEScores } from '../../modules/performance/performance.service.js'

// SCORING_KEYS as defined in the service
const SCORING_KEYS = [
  'kpi1', 'teamKpi',
  'qualityOfWork', 'accuracy', 'customerSatisfaction',
  'mvvEmbrace', 'adherenceCRR', 'humanRelations',
]

/**
 * Build a minimal e1 scores object where every SCORING_KEY has a supervisor value.
 * Other keys are purposely omitted to keep tests focused.
 */
function makeE1Scores(supervisorValues) {
  const scores = {}
  for (const key of SCORING_KEYS) {
    // Only set the supervisor sub-field. The service resolves `hr ?? supervisor`,
    // so an explicit hr: 0 here would shadow every supervisor value.
    scores[key] = {
      supervisor: supervisorValues[key] ?? 0,
    }
  }
  return scores
}

/**
 * Build a flat evaluator score object (evaluator2 / evaluator3 shape).
 * Keys not present in `values` are left absent (undefined → null fallback).
 */
function makeFlatScores(values) {
  const scores = {}
  for (const key of SCORING_KEYS) {
    if (key in values) scores[key] = values[key]
  }
  return scores
}

// ---------------------------------------------------------------------------
// 1-Evaluator cases
// ---------------------------------------------------------------------------
describe('recalculatePEScores — 1-evaluator', () => {
  it('uses only evaluator1 supervisor values and sums them correctly', () => {
    const pe = {
      evaluatorCount: 1,
      scores: makeE1Scores({
        kpi1: 10, teamKpi: 15, qualityOfWork: 12, accuracy: 11,
        customerSatisfaction: 13, mvvEmbrace: 12, adherenceCRR: 14, humanRelations: 11,
      }),
      evaluator2Scores: null,
      evaluator3Scores: null,
    }

    recalculatePEScores(pe)

    expect(pe.totalScore).toBe(98)          // 10+15+12+11+13+12+14+11
    expect(pe.overallRating).toBe('A+')     // 95-99 → A+
  })

  it('ignores evaluator2Scores even if they are present when evaluatorCount is 1', () => {
    // e1 supervisor sums to 80; e2 would push it to 98 — but should be ignored
    const pe = {
      evaluatorCount: 1,
      scores: makeE1Scores({
        kpi1: 10, teamKpi: 10, qualityOfWork: 10, accuracy: 10,
        customerSatisfaction: 10, mvvEmbrace: 10, adherenceCRR: 10, humanRelations: 10,
      }),
      evaluator2Scores: makeFlatScores({
        kpi1: 15, teamKpi: 15, qualityOfWork: 15, accuracy: 15,
        customerSatisfaction: 15, mvvEmbrace: 15, adherenceCRR: 15, humanRelations: 13,
      }),
      evaluator3Scores: null,
    }

    recalculatePEScores(pe)

    expect(pe.totalScore).toBe(80)          // e1 supervisor only
    expect(pe.overallRating).toBe('B-')     // 80–84 → B-
  })

  it('treats missing supervisor scores as 0 for each factor', () => {
    const pe = {
      evaluatorCount: 1,
      scores: {},                           // no supervisor values set
      evaluator2Scores: null,
      evaluator3Scores: null,
    }

    recalculatePEScores(pe)

    expect(pe.totalScore).toBe(0)
    expect(pe.overallRating).toBe('E')      // < 70 → E
  })

  it('returns the mutated pe object', () => {
    const pe = {
      evaluatorCount: 1,
      scores: makeE1Scores({ kpi1: 5 }),
      evaluator2Scores: null,
      evaluator3Scores: null,
    }

    const result = recalculatePEScores(pe)

    expect(result).toBe(pe)
  })
})

// ---------------------------------------------------------------------------
// 2-Evaluator cases
// ---------------------------------------------------------------------------
describe('recalculatePEScores — 2-evaluator', () => {
  it('uses evaluator2 values for overridden factors', () => {
    // e1 supervisor: all 10 each = 80; e2 overrides all to 15 each → 8 × 15 = 120, capped logic is in service
    const pe = {
      evaluatorCount: 2,
      scores: makeE1Scores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
      ),
      evaluator2Scores: makeFlatScores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 15]))
      ),
      evaluator3Scores: null,
    }

    recalculatePEScores(pe)

    expect(pe.totalScore).toBe(120)         // 8 × 15
  })

  it('falls back to evaluator1 supervisor for factors not set in evaluator2Scores', () => {
    // e2 overrides only kpi1 (to 15); all other factors fall back to e1 supervisor (10)
    const e1Values = Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
    const pe = {
      evaluatorCount: 2,
      scores: makeE1Scores(e1Values),
      evaluator2Scores: makeFlatScores({ kpi1: 15 }),   // only kpi1 set
      evaluator3Scores: null,
    }

    recalculatePEScores(pe)

    // kpi1=15, remaining 7 keys × 10 = 70 → total = 85
    expect(pe.totalScore).toBe(85)
    expect(pe.overallRating).toBe('B+')     // 85–89 → B+
  })

  it('falls back to evaluator1 supervisor when evaluator2Scores factor is null', () => {
    const pe = {
      evaluatorCount: 2,
      scores: makeE1Scores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
      ),
      evaluator2Scores: makeFlatScores({ kpi1: null }), // explicitly null → should fall back
      evaluator3Scores: null,
    }

    recalculatePEScores(pe)

    // All e1 supervisor = 10 (because e2 kpi1 is null → fall back)
    expect(pe.totalScore).toBe(80)
  })

  it('ignores evaluator3Scores when evaluatorCount is 2', () => {
    const pe = {
      evaluatorCount: 2,
      scores: makeE1Scores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
      ),
      evaluator2Scores: makeFlatScores({ kpi1: 15 }),
      evaluator3Scores: makeFlatScores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 15]))
      ),
    }

    recalculatePEScores(pe)

    // evaluator3 ignored; kpi1=15 from e2, rest 7×10=70 → 85
    expect(pe.totalScore).toBe(85)
  })
})

// ---------------------------------------------------------------------------
// 3-Evaluator cases
// ---------------------------------------------------------------------------
describe('recalculatePEScores — 3-evaluator', () => {
  it('uses evaluator3 values with priority over evaluator2 and evaluator1', () => {
    const pe = {
      evaluatorCount: 3,
      scores: makeE1Scores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 5]))
      ),
      evaluator2Scores: makeFlatScores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
      ),
      evaluator3Scores: makeFlatScores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 15]))
      ),
    }

    recalculatePEScores(pe)

    // e3 wins for all factors: 8 × 15 = 120
    expect(pe.totalScore).toBe(120)
  })

  it('falls back to evaluator2 when evaluator3 factor is not set', () => {
    // e3 only overrides kpi1 (15); all other factors should fall back to e2 (10)
    const pe = {
      evaluatorCount: 3,
      scores: makeE1Scores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 5]))
      ),
      evaluator2Scores: makeFlatScores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
      ),
      evaluator3Scores: makeFlatScores({ kpi1: 15 }),   // only kpi1 from e3
    }

    recalculatePEScores(pe)

    // kpi1=15 (e3), remaining 7 × 10 (e2) = 70 → total = 85
    expect(pe.totalScore).toBe(85)
    expect(pe.overallRating).toBe('B+')
  })

  it('falls back to evaluator1 supervisor when both evaluator3 and evaluator2 factors are absent', () => {
    // e3 and e2 only set kpi1; humanRelations falls all the way to e1 supervisor
    const pe = {
      evaluatorCount: 3,
      scores: makeE1Scores({
        ...Object.fromEntries(SCORING_KEYS.map((k) => [k, 0])),
        humanRelations: 10,
      }),
      evaluator2Scores: makeFlatScores({ kpi1: 10 }),   // humanRelations absent in e2
      evaluator3Scores: makeFlatScores({ kpi1: 10 }),   // humanRelations absent in e3
    }

    recalculatePEScores(pe)

    // kpi1=10 (e3), humanRelations=10 (e1 fallback), rest=0 → total = 20
    expect(pe.totalScore).toBe(20)
  })

  it('falls back to evaluator1 when evaluator3 factor is null and evaluator2 factor is also null', () => {
    const pe = {
      evaluatorCount: 3,
      scores: makeE1Scores(
        Object.fromEntries(SCORING_KEYS.map((k) => [k, 10]))
      ),
      evaluator2Scores: makeFlatScores({ kpi1: null }),  // null in e2
      evaluator3Scores: makeFlatScores({ kpi1: null }),  // null in e3 → fall back to e1
    }

    recalculatePEScores(pe)

    // All fall back to e1 supervisor = 10; 8 × 10 = 80
    expect(pe.totalScore).toBe(80)
  })
})

// ---------------------------------------------------------------------------
// Grade label boundaries (max score = 100)
// ---------------------------------------------------------------------------
describe('recalculatePEScores — grade label boundaries', () => {
  /**
   * Helper: build a 1-evaluator PE with a specific raw total distributed across keys.
   * This avoids fractional values by using integer distributions.
   */
  function peWithTotal(targetTotal) {
    // Spread the total evenly across the 8 SCORING_KEYS
    const base = Math.floor(targetTotal / SCORING_KEYS.length)
    const remainder = targetTotal - base * SCORING_KEYS.length
    const values = Object.fromEntries(SCORING_KEYS.map((k, i) => [k, base + (i < remainder ? 1 : 0)]))
    return {
      evaluatorCount: 1,
      scores: makeE1Scores(values),
      evaluator2Scores: null,
      evaluator3Scores: null,
    }
  }

  it('score 98 → grade A+', () => {
    const pe = peWithTotal(98)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(98)
    expect(pe.overallRating).toBe('A+')
  })

  it('score 100 (perfect) → grade S', () => {
    // Use evaluator2 to achieve 100: all factors = floor(100/8)=12 + 4 factors with +1
    const values = Object.fromEntries(SCORING_KEYS.map((k, i) => [k, i < 4 ? 13 : 12]))
    // 4×13 + 4×12 = 52 + 48 = 100
    const pe = {
      evaluatorCount: 1,
      scores: makeE1Scores(values),
      evaluator2Scores: null,
      evaluator3Scores: null,
    }
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(100)
    expect(pe.overallRating).toBe('S')
  })

  it('score 97 → grade A+', () => {
    const pe = peWithTotal(97)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(97)
    expect(pe.overallRating).toBe('A+')
  })

  it('score 95 → grade A+', () => {
    const pe = peWithTotal(95)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(95)
    expect(pe.overallRating).toBe('A+')
  })

  it('score 94 → grade A-', () => {
    const pe = peWithTotal(94)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(94)
    expect(pe.overallRating).toBe('A-')
  })

  it('score 90 → grade A-', () => {
    const pe = peWithTotal(90)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(90)
    expect(pe.overallRating).toBe('A-')
  })

  it('score 89 → grade B+', () => {
    const pe = peWithTotal(89)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(89)
    expect(pe.overallRating).toBe('B+')
  })

  it('score 85 → grade B+', () => {
    const pe = peWithTotal(85)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(85)
    expect(pe.overallRating).toBe('B+')
  })

  it('score 84 → grade B-', () => {
    const pe = peWithTotal(84)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(84)
    expect(pe.overallRating).toBe('B-')
  })

  it('score 80 → grade B-', () => {
    const pe = peWithTotal(80)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(80)
    expect(pe.overallRating).toBe('B-')
  })

  it('score 79 → grade C', () => {
    const pe = peWithTotal(79)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(79)
    expect(pe.overallRating).toBe('C')
  })

  it('score 75 → grade C', () => {
    const pe = peWithTotal(75)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(75)
    expect(pe.overallRating).toBe('C')
  })

  it('score 74 → grade D', () => {
    const pe = peWithTotal(74)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(74)
    expect(pe.overallRating).toBe('D')
  })

  it('score 70 → grade D', () => {
    const pe = peWithTotal(70)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(70)
    expect(pe.overallRating).toBe('D')
  })

  it('score 69 → grade E', () => {
    const pe = peWithTotal(69)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(69)
    expect(pe.overallRating).toBe('E')
  })

  it('score 0 → grade E', () => {
    const pe = peWithTotal(0)
    recalculatePEScores(pe)
    expect(pe.totalScore).toBe(0)
    expect(pe.overallRating).toBe('E')
  })
})
