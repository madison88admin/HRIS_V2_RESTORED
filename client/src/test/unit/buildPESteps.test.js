import { describe, it, expect } from 'vitest';
import { buildPESteps } from '../../utils/buildPESteps';

it('does not imply employee acknowledgment or completed review stages after an administrative closeout', () => {
  expect(buildPESteps({ status: 'administratively-closed' })).toEqual([
    { key: 'administratively-closed', label: 'Administratively Closed (not acknowledged)', status: 'current' },
  ]);
});

describe('buildPESteps', () => {
  describe('Regular employee flow (includes deliberation)', () => {
    describe('Single evaluator (evaluatorCount = 1)', () => {
      it('should generate correct steps for 1-evaluator flow', () => {
        const pe = { status: 'draft', evaluatorCount: 1, classification: 'Regular' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(6);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'under-review',
          'deliberation',
          'acknowledged',
          'completed',
        ]);
      });

      it('should treat Rank & File as Regular', () => {
        const pe = { status: 'draft', evaluatorCount: 1, classification: 'Rank & File' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(6);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'under-review',
          'deliberation',
          'acknowledged',
          'completed',
        ]);
      });

      it('should exclude evaluator2-review and evaluator3-review steps', () => {
        const pe = { status: 'self-rating', evaluatorCount: 1, classification: 'Regular' };
        const steps = buildPESteps(pe);
        const keys = steps.map(s => s.key);

        expect(keys).not.toContain('evaluator2-review');
        expect(keys).not.toContain('evaluator3-review');
      });

      it('should correctly map status to completed/current/upcoming', () => {
        const pe = { status: 'supervisor-rating', evaluatorCount: 1, classification: 'Regular' };
        const steps = buildPESteps(pe);

        const stepMap = Object.fromEntries(steps.map(s => [s.key, s.status]));
        expect(stepMap['self-rating']).toBe('completed');
        expect(stepMap['supervisor-rating']).toBe('current');
        expect(stepMap['under-review']).toBe('upcoming');
        expect(stepMap['deliberation']).toBe('upcoming');
      });
    });

    describe('Two evaluators (evaluatorCount = 2)', () => {
      it('should generate correct steps for 2-evaluator flow', () => {
        const pe = { status: 'draft', evaluatorCount: 2, classification: 'Regular' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(7);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'evaluator2-review',
          'under-review',
          'deliberation',
          'acknowledged',
          'completed',
        ]);
      });

      it('should exclude evaluator3-review step', () => {
        const pe = { status: 'self-rating', evaluatorCount: 2, classification: 'Regular' };
        const steps = buildPESteps(pe);
        const keys = steps.map(s => s.key);

        expect(keys).toContain('evaluator2-review');
        expect(keys).not.toContain('evaluator3-review');
      });

      it('should correctly map status during evaluator2-review phase', () => {
        const pe = { status: 'evaluator2-review', evaluatorCount: 2, classification: 'Regular' };
        const steps = buildPESteps(pe);

        const stepMap = Object.fromEntries(steps.map(s => [s.key, s.status]));
        expect(stepMap['supervisor-rating']).toBe('completed');
        expect(stepMap['evaluator2-review']).toBe('current');
        expect(stepMap['under-review']).toBe('upcoming');
      });
    });

    describe('Three evaluators (evaluatorCount = 3)', () => {
      it('should generate correct steps for 3-evaluator flow', () => {
        const pe = { status: 'draft', evaluatorCount: 3, classification: 'Regular' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(8);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'evaluator2-review',
          'evaluator3-review',
          'under-review',
          'deliberation',
          'acknowledged',
          'completed',
        ]);
      });

      it('should include both evaluator2-review and evaluator3-review steps', () => {
        const pe = { status: 'self-rating', evaluatorCount: 3, classification: 'Regular' };
        const steps = buildPESteps(pe);
        const keys = steps.map(s => s.key);

        expect(keys).toContain('evaluator2-review');
        expect(keys).toContain('evaluator3-review');
      });

      it('should correctly map status during evaluator3-review phase', () => {
        const pe = { status: 'evaluator3-review', evaluatorCount: 3, classification: 'Regular' };
        const steps = buildPESteps(pe);

        const stepMap = Object.fromEntries(steps.map(s => [s.key, s.status]));
        expect(stepMap['evaluator2-review']).toBe('completed');
        expect(stepMap['evaluator3-review']).toBe('current');
        expect(stepMap['under-review']).toBe('upcoming');
        expect(stepMap['deliberation']).toBe('upcoming');
      });
    });
  });

  describe('Non-Regular employee flow (skips deliberation)', () => {
    describe('Single evaluator (evaluatorCount = 1)', () => {
      it('should generate correct steps for 1-evaluator flow', () => {
        const pe = { status: 'draft', evaluatorCount: 1, classification: 'Probationary' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(5);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'under-review',
          'acknowledged',
          'completed',
        ]);
      });

      it('should exclude deliberation step', () => {
        const pe = { status: 'self-rating', evaluatorCount: 1, classification: 'Probationary' };
        const steps = buildPESteps(pe);
        const keys = steps.map(s => s.key);

        expect(keys).not.toContain('deliberation');
      });
    });

    describe('Two evaluators (evaluatorCount = 2)', () => {
      it('should generate correct steps for 2-evaluator flow', () => {
        const pe = { status: 'draft', evaluatorCount: 2, classification: 'Contractual' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(6);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'evaluator2-review',
          'under-review',
          'acknowledged',
          'completed',
        ]);
      });

      it('should exclude deliberation step', () => {
        const pe = { status: 'self-rating', evaluatorCount: 2, classification: 'Contractual' };
        const steps = buildPESteps(pe);
        const keys = steps.map(s => s.key);

        expect(keys).not.toContain('deliberation');
      });
    });

    describe('Three evaluators (evaluatorCount = 3)', () => {
      it('should generate correct steps for 3-evaluator flow', () => {
        const pe = { status: 'draft', evaluatorCount: 3, classification: 'Fixed Term' };
        const steps = buildPESteps(pe);

        expect(steps).toHaveLength(7);
        expect(steps.map(s => s.key)).toEqual([
          'self-rating',
          'supervisor-rating',
          'evaluator2-review',
          'evaluator3-review',
          'under-review',
          'acknowledged',
          'completed',
        ]);
      });

      it('should exclude deliberation step', () => {
        const pe = { status: 'self-rating', evaluatorCount: 3, classification: 'Fixed Term' };
        const steps = buildPESteps(pe);
        const keys = steps.map(s => s.key);

        expect(keys).not.toContain('deliberation');
      });
    });
  });

  describe('Status progression', () => {
    it('should mark all previous steps as completed when in acknowledged status', () => {
      const pe = { status: 'acknowledged', evaluatorCount: 1 };
      const steps = buildPESteps(pe);

      const stepMap = Object.fromEntries(steps.map(s => [s.key, s.status]));
      expect(stepMap['self-rating']).toBe('completed');
      expect(stepMap['supervisor-rating']).toBe('completed');
      expect(stepMap['under-review']).toBe('completed');
      expect(stepMap['acknowledged']).toBe('current');
      expect(stepMap['deliberation']).toBe('completed');
    });

    it('should mark all steps as completed when in final status', () => {
      const pe = { status: 'completed', evaluatorCount: 1 };
      const steps = buildPESteps(pe);

      const stepMap = Object.fromEntries(steps.map(s => [s.key, s.status]));
      expect(stepMap['self-rating']).toBe('completed');
      expect(stepMap['supervisor-rating']).toBe('completed');
      expect(stepMap['under-review']).toBe('completed');
      expect(stepMap['acknowledged']).toBe('completed');
      expect(stepMap['deliberation']).toBe('completed');
      // The 'completed' step itself renders as checked (the documented special
      // case in buildPESteps) rather than as the active 'current' step.
      expect(stepMap['completed']).toBe('completed');
    });
  });

  describe('Edge cases', () => {
    it('should handle null pe object', () => {
      const steps = buildPESteps(null);
      expect(steps).toEqual([]);
    });

    it('should handle undefined pe object', () => {
      const steps = buildPESteps(undefined);
      expect(steps).toEqual([]);
    });

    it('should default to evaluatorCount 1 if not provided', () => {
      const pe = { status: 'self-rating' };
      const steps = buildPESteps(pe);

      const keys = steps.map(s => s.key);
      expect(keys).not.toContain('evaluator2-review');
      expect(keys).not.toContain('evaluator3-review');
    });

    it('should add evaluator2-review but not evaluator3-review for evaluatorCount 2', () => {
      const pe = { status: 'self-rating', evaluatorCount: 2 };
      const steps = buildPESteps(pe);

      const keys = steps.map(s => s.key);
      expect(keys).toContain('evaluator2-review');
      expect(keys).not.toContain('evaluator3-review');
    });

    it('should have descriptive labels for each step', () => {
      const pe = { status: 'draft', evaluatorCount: 3 };
      const steps = buildPESteps(pe);

      const labelMap = Object.fromEntries(steps.map(s => [s.key, s.label]));
      expect(labelMap['self-rating']).toBe('Self Rating');
      expect(labelMap['supervisor-rating']).toBe('Supervisor Rating');
      expect(labelMap['evaluator2-review']).toBe('Evaluator 2 Review');
      expect(labelMap['evaluator3-review']).toBe('Evaluator 3 Review');
      expect(labelMap['under-review']).toBe('Under Review');
      expect(labelMap['acknowledged']).toBe('Acknowledged');
      expect(labelMap['deliberation']).toBe('Management Deliberation');
      expect(labelMap['completed']).toBe('Completed');
    });
  });

  describe('Requirement 14.5 - Correct step emission for different evaluatorCounts', () => {
    it('should emit 6 steps for evaluatorCount 1', () => {
      const pe = { status: 'draft', evaluatorCount: 1 };
      const steps = buildPESteps(pe);
      expect(steps.length).toBe(6);
    });

    it('should emit 7 steps for evaluatorCount 2', () => {
      const pe = { status: 'draft', evaluatorCount: 2 };
      const steps = buildPESteps(pe);
      expect(steps.length).toBe(7);
    });

    it('should emit 8 steps for evaluatorCount 3', () => {
      const pe = { status: 'draft', evaluatorCount: 3 };
      const steps = buildPESteps(pe);
      expect(steps.length).toBe(8);
    });

    it('should correctly map current/completed/upcoming status for 2-evaluator flow at various phases', () => {
      const testCases = [
        {
          status: 'self-rating',
          expects: {
            'self-rating': 'current',
            'supervisor-rating': 'upcoming',
            'evaluator2-review': 'upcoming',
          },
        },
        {
          status: 'supervisor-rating',
          expects: {
            'self-rating': 'completed',
            'supervisor-rating': 'current',
            'evaluator2-review': 'upcoming',
          },
        },
        {
          status: 'evaluator2-review',
          expects: {
            'supervisor-rating': 'completed',
            'evaluator2-review': 'current',
            'under-review': 'upcoming',
          },
        },
      ];

      testCases.forEach(({ status, expects }) => {
        const pe = { status, evaluatorCount: 2 };
        const steps = buildPESteps(pe);
        const stepMap = Object.fromEntries(steps.map(s => [s.key, s.status]));

        Object.entries(expects).forEach(([stepKey, expectedStatus]) => {
          expect(stepMap[stepKey]).toBe(
            expectedStatus,
            `At status '${status}', step '${stepKey}' should be '${expectedStatus}'`
          );
        });
      });
    });
  });
});
