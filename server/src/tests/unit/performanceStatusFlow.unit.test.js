/**
 * Unit tests for resolveNextStatus and assertValidTransition.
 *
 * Covers:
 * - 1-evaluator flow: every step transitions correctly
 * - 2-evaluator flow: evaluator2-review is included, evaluator3-review is absent
 * - 3-evaluator flow: evaluator2-review and evaluator3-review are both present
 * - Terminal status ('completed') returns null from resolveNextStatus
 * - Backward transitions throw 409
 * - Skip transitions throw 409
 * - Unknown / invalid statuses handled gracefully
 *
 * Requirements: 4.1, 4.2, 4.3
 */

import { describe, it, expect } from 'vitest'
import {
  resolveNextStatus,
  assertValidTransition,
} from '../../modules/performance/performance.service.js'

// ---------------------------------------------------------------------------
// resolveNextStatus
// ---------------------------------------------------------------------------

describe('resolveNextStatus', () => {
  // ── 1-evaluator flow ────────────────────────────────────────────────────
  describe('1-evaluator flow', () => {
    const flow1Expected = [
      ['draft', 'self-rating'],
      ['self-rating', 'supervisor-rating'],
      ['supervisor-rating', 'under-review'],
      ['under-review', 'deliberation'],
      ['deliberation', 'acknowledged'],
      ['acknowledged', 'completed'],
    ]

    it.each(flow1Expected)(
      'resolves %s → %s for evaluatorCount=1',
      (current, expected) => {
        expect(resolveNextStatus(current, 1)).toBe(expected)
      }
    )

    it('returns null for completed (terminal) in 1-evaluator flow', () => {
      expect(resolveNextStatus('completed', 1)).toBeNull()
    })

    it('walks the complete 1-evaluator flow without gaps', () => {
      const visited = []
      let status = 'draft'
      while (status) {
        const next = resolveNextStatus(status, 1)
        if (next) visited.push(next)
        status = next
      }
      expect(visited).toEqual([
        'self-rating',
        'supervisor-rating',
        'under-review',
        'deliberation',
        'acknowledged',
        'completed',
      ])
    })
  })

  // ── 2-evaluator flow ────────────────────────────────────────────────────
  describe('2-evaluator flow', () => {
    it('includes evaluator2-review after supervisor-rating', () => {
      expect(resolveNextStatus('supervisor-rating', 2)).toBe('evaluator2-review')
    })

    it('advances from evaluator2-review to under-review', () => {
      expect(resolveNextStatus('evaluator2-review', 2)).toBe('under-review')
    })

    it('does NOT include evaluator3-review in the 2-evaluator path', () => {
      const visited = []
      let status = 'draft'
      while (status) {
        const next = resolveNextStatus(status, 2)
        if (next) visited.push(next)
        status = next
      }
      expect(visited).toContain('evaluator2-review')
      expect(visited).not.toContain('evaluator3-review')
    })

    it('walks the complete 2-evaluator flow without gaps', () => {
      const visited = []
      let status = 'draft'
      while (status) {
        const next = resolveNextStatus(status, 2)
        if (next) visited.push(next)
        status = next
      }
      expect(visited).toEqual([
        'self-rating',
        'supervisor-rating',
        'evaluator2-review',
        'under-review',
        'deliberation',
        'acknowledged',
        'completed',
      ])
    })

    it('returns null for completed (terminal) in 2-evaluator flow', () => {
      expect(resolveNextStatus('completed', 2)).toBeNull()
    })
  })

  // ── 3-evaluator flow ────────────────────────────────────────────────────
  describe('3-evaluator flow', () => {
    it('includes evaluator2-review after supervisor-rating', () => {
      expect(resolveNextStatus('supervisor-rating', 3)).toBe('evaluator2-review')
    })

    it('includes evaluator3-review after evaluator2-review', () => {
      expect(resolveNextStatus('evaluator2-review', 3)).toBe('evaluator3-review')
    })

    it('advances from evaluator3-review to under-review', () => {
      expect(resolveNextStatus('evaluator3-review', 3)).toBe('under-review')
    })

    it('evaluator2-review appears before evaluator3-review in the 3-evaluator path', () => {
      const visited = []
      let status = 'draft'
      while (status) {
        const next = resolveNextStatus(status, 3)
        if (next) visited.push(next)
        status = next
      }
      expect(visited).toContain('evaluator2-review')
      expect(visited).toContain('evaluator3-review')
      expect(visited.indexOf('evaluator2-review')).toBeLessThan(
        visited.indexOf('evaluator3-review')
      )
    })

    it('walks the complete 3-evaluator flow without gaps', () => {
      const visited = []
      let status = 'draft'
      while (status) {
        const next = resolveNextStatus(status, 3)
        if (next) visited.push(next)
        status = next
      }
      expect(visited).toEqual([
        'self-rating',
        'supervisor-rating',
        'evaluator2-review',
        'evaluator3-review',
        'under-review',
        'deliberation',
        'acknowledged',
        'completed',
      ])
    })

    it('returns null for completed (terminal) in 3-evaluator flow', () => {
      expect(resolveNextStatus('completed', 3)).toBeNull()
    })
  })

  // ── Terminal status ──────────────────────────────────────────────────────
  describe('terminal status', () => {
    it.each([1, 2, 3])(
      'returns null for "completed" regardless of evaluatorCount=%i',
      (count) => {
        expect(resolveNextStatus('completed', count)).toBeNull()
      }
    )
  })

  // ── Invalid / unknown inputs ─────────────────────────────────────────────
  describe('invalid or unknown inputs', () => {
    it('returns null for an unknown status string', () => {
      expect(resolveNextStatus('unknown-status', 1)).toBeNull()
    })

    it('returns null for an empty string status', () => {
      expect(resolveNextStatus('', 1)).toBeNull()
    })

    it('returns null for evaluatorCount=0 (out of range)', () => {
      expect(resolveNextStatus('draft', 0)).toBeNull()
    })

    it('returns null for evaluatorCount=4 (out of range)', () => {
      expect(resolveNextStatus('draft', 4)).toBeNull()
    })

    it('returns null for evaluatorCount=null', () => {
      expect(resolveNextStatus('draft', null)).toBeNull()
    })

    it('returns null for evaluatorCount=undefined', () => {
      expect(resolveNextStatus('draft', undefined)).toBeNull()
    })

    it('returns null for a status that only exists in the 3-evaluator flow when evaluatorCount=1', () => {
      // evaluator3-review is not in flow1; indexOf returns -1 → null
      expect(resolveNextStatus('evaluator3-review', 1)).toBeNull()
    })
  })
})

// ---------------------------------------------------------------------------
// assertValidTransition
// ---------------------------------------------------------------------------

describe('assertValidTransition', () => {
  // Helper: assert a call throws with status 409
  function expectConflict(current, requested, count) {
    expect(() => assertValidTransition(current, requested, count)).toThrow()
    try {
      assertValidTransition(current, requested, count)
    } catch (err) {
      expect(err.status).toBe(409)
    }
  }

  // ── Valid (happy-path) transitions ───────────────────────────────────────
  describe('valid transitions — do not throw', () => {
    it('allows draft → self-rating for 1-evaluator', () => {
      expect(() => assertValidTransition('draft', 'self-rating', 1)).not.toThrow()
    })

    it('allows self-rating → supervisor-rating for 1-evaluator', () => {
      expect(() => assertValidTransition('self-rating', 'supervisor-rating', 1)).not.toThrow()
    })

    it('allows supervisor-rating → under-review for 1-evaluator', () => {
      expect(() => assertValidTransition('supervisor-rating', 'under-review', 1)).not.toThrow()
    })

    it('allows under-review → deliberation for 1-evaluator', () => {
      expect(() => assertValidTransition('under-review', 'deliberation', 1)).not.toThrow()
    })

    it('allows deliberation → acknowledged for 1-evaluator', () => {
      expect(() => assertValidTransition('deliberation', 'acknowledged', 1)).not.toThrow()
    })

    it('allows acknowledged → completed for 1-evaluator', () => {
      expect(() => assertValidTransition('acknowledged', 'completed', 1)).not.toThrow()
    })

    it('allows supervisor-rating → evaluator2-review for 2-evaluator', () => {
      expect(() => assertValidTransition('supervisor-rating', 'evaluator2-review', 2)).not.toThrow()
    })

    it('allows evaluator2-review → under-review for 2-evaluator', () => {
      expect(() => assertValidTransition('evaluator2-review', 'under-review', 2)).not.toThrow()
    })

    it('allows supervisor-rating → evaluator2-review for 3-evaluator', () => {
      expect(() => assertValidTransition('supervisor-rating', 'evaluator2-review', 3)).not.toThrow()
    })

    it('allows evaluator2-review → evaluator3-review for 3-evaluator', () => {
      expect(() => assertValidTransition('evaluator2-review', 'evaluator3-review', 3)).not.toThrow()
    })

    it('allows evaluator3-review → under-review for 3-evaluator', () => {
      expect(() => assertValidTransition('evaluator3-review', 'under-review', 3)).not.toThrow()
    })
  })

  // ── Terminal status throws 409 ───────────────────────────────────────────
  describe('terminal status errors', () => {
    it('throws 409 when PE is already "completed" (1-evaluator)', () => {
      expectConflict('completed', 'draft', 1)
    })

    it('throws 409 when PE is already "completed" (2-evaluator)', () => {
      expectConflict('completed', 'self-rating', 2)
    })

    it('throws 409 when PE is already "completed" (3-evaluator)', () => {
      expectConflict('completed', 'acknowledged', 3)
    })

    it('error message contains "terminal status" for completed', () => {
      try {
        assertValidTransition('completed', 'acknowledged', 1)
        expect.fail('Should have thrown')
      } catch (err) {
        expect(err.message).toContain('terminal status')
      }
    })
  })

  // ── Backward transitions throw 409 ──────────────────────────────────────
  describe('backward transition errors', () => {
    it('throws 409 for supervisor-rating → self-rating (1-evaluator)', () => {
      expectConflict('supervisor-rating', 'self-rating', 1)
    })

    it('throws 409 for under-review → supervisor-rating (1-evaluator)', () => {
      expectConflict('under-review', 'supervisor-rating', 1)
    })

    it('throws 409 for acknowledged → under-review (1-evaluator)', () => {
      expectConflict('acknowledged', 'under-review', 1)
    })

    it('throws 409 for acknowledged → deliberation (1-evaluator)', () => {
      expectConflict('acknowledged', 'deliberation', 1)
    })

    it('throws 409 for evaluator2-review → supervisor-rating (2-evaluator)', () => {
      expectConflict('evaluator2-review', 'supervisor-rating', 2)
    })

    it('throws 409 for evaluator3-review → evaluator2-review (3-evaluator)', () => {
      expectConflict('evaluator3-review', 'evaluator2-review', 3)
    })

    it('error message mentions "Backward transition" for backward moves', () => {
      try {
        assertValidTransition('supervisor-rating', 'self-rating', 1)
        expect.fail('Should have thrown')
      } catch (err) {
        expect(err.message).toContain('Backward transition')
      }
    })
  })

  // ── Skip transitions throw 409 ───────────────────────────────────────────
  describe('skip transition errors', () => {
    it('throws 409 for draft → supervisor-rating (skips self-rating in 1-evaluator)', () => {
      expectConflict('draft', 'supervisor-rating', 1)
    })

    it('throws 409 for draft → completed (extreme skip in 1-evaluator)', () => {
      expectConflict('draft', 'completed', 1)
    })

    it('throws 409 when skipping evaluator2-review in 2-evaluator flow (supervisor-rating → under-review)', () => {
      expectConflict('supervisor-rating', 'under-review', 2)
    })

    it('throws 409 when skipping evaluator2-review in 3-evaluator flow (supervisor-rating → evaluator3-review)', () => {
      expectConflict('supervisor-rating', 'evaluator3-review', 3)
    })

    it('throws 409 when skipping evaluator3-review in 3-evaluator flow (evaluator2-review → under-review)', () => {
      expectConflict('evaluator2-review', 'under-review', 3)
    })

    it('throws 409 when attempting the 1-evaluator skip in a 2-evaluator scenario', () => {
      // In 2-evaluator flow supervisor-rating must go to evaluator2-review, not under-review
      expectConflict('supervisor-rating', 'under-review', 2)
    })

    it('error message contains "Invalid transition" and the expected next status for skip moves', () => {
      try {
        assertValidTransition('draft', 'under-review', 1)
        expect.fail('Should have thrown')
      } catch (err) {
        expect(err.message).toContain('Invalid transition')
        expect(err.message).toContain('Expected next')
        expect(err.message).toContain('draft')
        expect(err.message).toContain('self-rating') // expected next
      }
    })
  })

  // ── Unknown / invalid statuses ────────────────────────────────────────────
  describe('unknown or invalid status inputs', () => {
    it('throws 409 when currentStatus is unknown', () => {
      // Unknown current → resolveNextStatus returns null → treated as terminal
      expectConflict('bogus-status', 'self-rating', 1)
    })

    it('throws 409 when requestedStatus is not the expected next', () => {
      // Valid current, wrong requested
      expectConflict('draft', 'acknowledged', 1)
    })
  })
})
