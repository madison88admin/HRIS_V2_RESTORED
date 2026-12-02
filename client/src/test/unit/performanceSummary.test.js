import { describe, expect, it } from 'vitest';
import {
  TERMINAL_PE_STATUSES,
  PASS_PE_DISPOSITIONS,
  classifyPerformanceSummary,
} from '../../utils/performanceSummary';

const pe = (status, disposition) => ({ _status: status, _disposition: disposition });

describe('classifyPerformanceSummary', () => {
  it('separately counts administrative closures without treating provisional decisions as outcomes or pending work', () => {
    const r = classifyPerformanceSummary([pe('administratively-closed', 'fail'), pe('administratively-closed', 'next-pe'), pe('under-review', '')]);
    expect(r.administrativelyClosedCount).toBe(2);
    expect(r.failCount).toBe(0);
    expect(r.passCount).toBe(0);
    expect(r.pendingCount).toBe(1);
  });
  describe('terminal-gated classification', () => {
    it('counts terminal PEs with a pass disposition as pass', () => {
      const pes = [
        pe('acknowledged', 'regularize'),
        pe('completed', 'next-pe'),
      ];
      const result = classifyPerformanceSummary(pes);
      expect(result.passCount).toBe(2);
      expect(result.failCount).toBe(0);
      expect(result.pendingCount).toBe(0);
    });

    it('counts terminal PEs with a fail disposition as fail', () => {
      const result = classifyPerformanceSummary([pe('completed', 'fail')]);
      expect(result.failCount).toBe(1);
      expect(result.passCount).toBe(0);
    });

    it('never double-counts a failed PE as both pass and fail', () => {
      // A failed PE reaches completed/acknowledged WITH disposition 'fail'.
      const pes = [
        pe('completed', 'fail'),
        pe('acknowledged', 'fail'),
      ];
      const result = classifyPerformanceSummary(pes);
      expect(result.failCount).toBe(2);
      expect(result.passCount).toBe(0);
      // pass + fail + pending must always equal the list length
      expect(result.passCount + result.failCount + result.pendingCount).toBe(pes.length);
    });

    it('leaves terminal PEs without a disposition as pending', () => {
      const result = classifyPerformanceSummary([pe('completed', '')]);
      expect(result.pendingCount).toBe(1);
      expect(result.passCount).toBe(0);
      expect(result.failCount).toBe(0);
    });
  });

  describe('in-flight PEs stay pending', () => {
    it.each(['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'deliberation'])(
      'keeps an in-flight %s PE pending even with a provisional next-pe disposition',
      (status) => {
        const result = classifyPerformanceSummary([pe(status, 'next-pe')]);
        expect(result.passCount).toBe(0);
        expect(result.failCount).toBe(0);
        expect(result.pendingCount).toBe(1);
      },
    );

    it('keeps in-flight PEs with no disposition pending', () => {
      const result = classifyPerformanceSummary([pe('supervisor-rating', '')]);
      expect(result.pendingCount).toBe(1);
      expect(result.passCount).toBe(0);
    });
  });

  describe('totals and percentages', () => {
    it('computes compliancePct from pass / total PEs', () => {
      // 1 pass, 1 fail, 2 pending of 4 → 25%
      const result = classifyPerformanceSummary([
        pe('acknowledged', 'regularize'),
        pe('completed', 'fail'),
        pe('under-review', 'next-pe'),
        pe('self-rating', ''),
      ]);
      expect(result.passCount).toBe(1);
      expect(result.failCount).toBe(1);
      expect(result.pendingCount).toBe(2);
      expect(result.compliancePct).toBe(25);
      expect(result.hasPEData).toBe(true);
    });

    it('returns safe zeros for an empty list', () => {
      const result = classifyPerformanceSummary([]);
      expect(result).toEqual({
        passCount: 0,
        failCount: 0,
        pendingCount: 0,
        hasPEData: false,
        perfTotal: 1,
        compliancePct: 0,
        administrativelyClosedCount: 0,
      });
    });

    it('tolerates non-array input', () => {
      expect(classifyPerformanceSummary(undefined).passCount).toBe(0);
      expect(classifyPerformanceSummary(null).pendingCount).toBe(0);
    });
  });

  describe('constants', () => {
    it('defines the terminal statuses and pass dispositions used by the dashboard', () => {
      expect(TERMINAL_PE_STATUSES).toEqual(['acknowledged', 'completed']);
      expect(PASS_PE_DISPOSITIONS).toEqual(['regularize', 'next-pe']);
    });
  });
});
