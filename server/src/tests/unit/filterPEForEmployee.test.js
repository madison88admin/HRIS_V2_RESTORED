import { describe, it, expect } from 'vitest'
import { filterPEForEmployee } from '../../modules/performance/performance.service.js'

describe('filterPEForEmployee', () => {
  it('keeps the original deliberation visibility restrictions after administrative closure', () => {
    const pe = { status: 'administratively-closed', administrativeCloseout: { previousStatus: 'deliberation' }, totalScore: 80, deliberationScore: 80, deliberationConfirmedBy: 'hidden' }
    const r = filterPEForEmployee(pe, 'employee')
    expect(r.status).toBe('administratively-closed')
    expect(r.deliberationScore).toBeUndefined()
    expect(r.deliberationConfirmedBy).toBeUndefined()
    expect(pe.deliberationConfirmedBy).toBe('hidden')
  })
  it('should return PE unmodified when role is not employee', () => {
    const pe = {
      _id: '123',
      status: 'deliberation',
      deliberationScore: 85,
      evaluator2Scores: { kpi1: 8 },
      evaluator2FactorComments: { kpi1: 'comment' },
    }

    const result = filterPEForEmployee(pe, 'admin')
    expect(result).toEqual(pe)
    expect(result.deliberationScore).toBe(85)
    expect(result.evaluator2Scores).toBeDefined()
  })

  it('should hide deliberation metadata but keep deliberationScore when role is employee and status is deliberation (override case)', () => {
    const pe = {
      _id: '123',
      status: 'deliberation',
      totalScore: 80,
      deliberationScore: 85,
      deliberationConfirmedAt: new Date(),
      deliberationConfirmedBy: 'userId123',
      evaluator1Scores: { kpi1: 8 },
      evaluator2Scores: { kpi1: 9 },
      evaluator2FactorComments: { kpi1: 'comment' },
      evaluator3Scores: { kpi1: 10 },
      evaluator3FactorComments: { kpi1: 'comment3' },
    }

    const result = filterPEForEmployee(pe, 'employee')
    
    // Deliberation metadata (who confirmed, when) is always hidden
    expect(result.deliberationConfirmedAt).toBeUndefined()
    expect(result.deliberationConfirmedBy).toBeUndefined()

    // Override case (score differs from original and not yet acknowledged):
    // deliberationScore is kept so the employee can acknowledge the change
    expect(result.deliberationScore).toBe(85)

    // Evaluator 2 & 3 scores/comments are kept for resolved-score display
    expect(result.evaluator2Scores).toBeDefined()
    expect(result.evaluator2FactorComments).toBeDefined()
    expect(result.evaluator3Scores).toBeDefined()
    expect(result.evaluator3FactorComments).toBeDefined()
    
    // Should have other fields
    expect(result._id).toBe('123')
    expect(result.status).toBe('deliberation')
    expect(result.totalScore).toBe(80)
  })

  it('should hide deliberationScore when it matches totalScore (agree case)', () => {
    const pe = {
      _id: '123',
      status: 'deliberation',
      totalScore: 85,
      deliberationScore: 85,
      deliberationConfirmedAt: new Date(),
      deliberationConfirmedBy: 'userId123',
    }

    const result = filterPEForEmployee(pe, 'employee')

    // No override to acknowledge → deliberationScore is hidden
    expect(result.deliberationScore).toBeUndefined()
    expect(result.deliberationConfirmedAt).toBeUndefined()
    expect(result.deliberationConfirmedBy).toBeUndefined()
  })

  it('should include deliberationScore when role is employee and status is completed', () => {
    const pe = {
      _id: '123',
      status: 'completed',
      totalScore: 80,
      deliberationScore: 85,
      deliberationConfirmedAt: new Date(),
      deliberationConfirmedBy: 'userId123',
      evaluator2Scores: { kpi1: 9 },
      evaluator2FactorComments: { kpi1: 'comment' },
    }

    const result = filterPEForEmployee(pe, 'employee')
    
    // Should have deliberationScore included in completed status
    expect(result.deliberationScore).toBe(85)
    expect(result.deliberationConfirmedAt).toBeDefined()
    expect(result.deliberationConfirmedBy).toBe('userId123')
    
    // But evaluator override data should be included as well
    expect(result.evaluator2Scores).toBeDefined()
    expect(result.evaluator2FactorComments).toBeDefined()
  })

  it('should return unfiltered PE for employee in other statuses', () => {
    const pe = {
      _id: '123',
      status: 'under-review',
      totalScore: 80,
      deliberationScore: null,
    }

    const result = filterPEForEmployee(pe, 'employee')
    
    // Should return as-is
    expect(result).toEqual(pe)
  })

  it('should handle null or undefined PE gracefully', () => {
    expect(filterPEForEmployee(null, 'employee')).toBeNull()
    expect(filterPEForEmployee(undefined, 'employee')).toBeUndefined()
  })
})
