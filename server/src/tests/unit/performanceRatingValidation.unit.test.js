import { describe, expect, it } from 'vitest'
import {
  assertCompleteFlatScores,
  assertSubmittedScoresAreSupported,
  getEvaluatorScoringKeysForRole,
  getScoringKeysForRole,
  getSelfScoringKeysForRole,
  resolveLeadershipRole,
} from '../../modules/performance/performance.service.js'

const completeNonLeadershipEvaluatorScores = {
  kpi1: 24,
  teamKpi: 8,
  qualityOfWork: 8,
  accuracy: 8,
  customerSatisfaction: 8,
  mvvEmbrace: 8,
  humanRelations: 8,
}

describe('resolveLeadershipRole', () => {
  it('honors an explicit true override', () => {
    expect(resolveLeadershipRole({ isLeadershipRole: true, isEvaluator: false })).toBe(true)
  })

  it('honors an explicit false override even for an evaluator (april case)', () => {
    expect(resolveLeadershipRole({ isLeadershipRole: false, isEvaluator: true })).toBe(false)
  })

  it('falls back to evaluator pool membership when the override is null', () => {
    expect(resolveLeadershipRole({ isLeadershipRole: null, isEvaluator: true })).toBe(true)
    expect(resolveLeadershipRole({ isLeadershipRole: null, isEvaluator: false })).toBe(false)
  })

  it('falls back to evaluator pool membership when the override is absent', () => {
    expect(resolveLeadershipRole({ isEvaluator: true })).toBe(true)
    expect(resolveLeadershipRole({ isEvaluator: false })).toBe(false)
    expect(resolveLeadershipRole({})).toBe(false)
  })
})

describe('role-aware PE rating validation', () => {
  it('requires Leadership for a leadership supervisor evaluation', () => {
    const keys = getEvaluatorScoringKeysForRole(true)

    expect(() => assertCompleteFlatScores(
      completeNonLeadershipEvaluatorScores,
      keys,
      'Supervisor rating'
    )).toThrow(/Missing rating score: leadership/)
  })

  it('does not require Leadership for a non-leadership evaluation', () => {
    const keys = getEvaluatorScoringKeysForRole(false)

    expect(keys).not.toContain('leadership')
    expect(() => assertCompleteFlatScores(
      completeNonLeadershipEvaluatorScores,
      keys,
      'Supervisor rating'
    )).not.toThrow()
  })

  it('keeps Leadership applicability independent from employment classification', () => {
    // Classification (Regular, Probationary, Contractual, Fixed Term) is not an
    // input to factor selection. Only the persisted role flag controls Leadership.
    expect(getScoringKeysForRole(false)).not.toContain('leadership')
    expect(getScoringKeysForRole(true)).toContain('leadership')
  })

  it('self-rating covers all evaluator factors including Quality, Leadership only for leadership roles', () => {
    expect(getSelfScoringKeysForRole(true)).toEqual([
      'kpi1', 'teamKpi', 'leadership',
      'qualityOfWork', 'accuracy', 'customerSatisfaction',
      'mvvEmbrace', 'humanRelations',
    ])
    expect(getSelfScoringKeysForRole(false)).toEqual([
      'kpi1', 'teamKpi',
      'qualityOfWork', 'accuracy', 'customerSatisfaction',
      'mvvEmbrace', 'humanRelations',
    ])
  })

  it('accepts Quality factors in self-rating', () => {
    expect(() => assertSubmittedScoresAreSupported(
      { qualityOfWork: 8, accuracy: 8, customerSatisfaction: 8 },
      getSelfScoringKeysForRole(false),
      'Self-rating'
    )).not.toThrow()
  })

  it('rejects a Leadership score sent for a non-leadership evaluation', () => {
    expect(() => assertSubmittedScoresAreSupported(
      { leadership: 16 },
      getEvaluatorScoringKeysForRole(false),
      'Supervisor rating'
    )).toThrow(/do not apply: leadership/)
  })

  it('rejects non-numeric submitted scores', () => {
    expect(() => assertSubmittedScoresAreSupported(
      { kpi1: 'not-a-number' },
      getEvaluatorScoringKeysForRole(false),
      'Supervisor rating'
    )).toThrow(/invalid rating scores: kpi1/)
  })
})
