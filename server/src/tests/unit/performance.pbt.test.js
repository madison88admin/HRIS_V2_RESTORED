import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { resolveNextStatus, assertValidTransition } from '../../modules/performance/performance.service.js'

// Feature: performance-evaluation-module, Property 5: Status Transition Guard
// **Validates: Requirements 4.1, 4.2, 4.3**

describe('Property 5: Status Transition Guard', () => {
  it('assertValidTransition accepts only the correct next status and rejects invalid transitions', () => {
    const statuses = [
      'draft',
      'self-rating',
      'supervisor-rating',
      'evaluator2-review',
      'evaluator3-review',
      'under-review',
      'acknowledged',
      'deliberation',
      'completed'
    ]

    fc.assert(
      fc.property(
        fc.constantFrom(1, 2, 3),
        fc.constantFrom(...statuses),
        fc.constantFrom(...statuses),
        (evaluatorCount, current, requested) => {
          const expected = resolveNextStatus(current, evaluatorCount)

          // If current status is terminal, expect no valid next status
          if (expected === null) {
            // assertValidTransition should throw 409 for terminal state
            expect(() => assertValidTransition(current, requested, evaluatorCount)).toThrow(
              expect.objectContaining({ status: 409 })
            )
            return
          }

          // If requested status matches expected next, should not throw
          if (requested === expected) {
            expect(() => assertValidTransition(current, requested, evaluatorCount)).not.toThrow()
          } else {
            // If requested status does not match expected next, should throw 409
            expect(() => assertValidTransition(current, requested, evaluatorCount)).toThrow(
              expect.objectContaining({ status: 409 })
            )
          }
        }
      ),
      { numRuns: 200 }
    )
  })
})
