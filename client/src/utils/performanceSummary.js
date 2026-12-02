/**
 * Performance Summary pass/fail classification.
 *
 * Classifies Performance Evaluations for the admin dashboard's Performance
 * Summary donut. Only PEs that reached a TERMINAL status are classified:
 * pass/fail comes from the disposition stamped at decision time, so an
 * in-flight PE (self-rating → deliberation) stays pending even if a
 * provisional disposition ('next-pe') was already written to the record.
 * Terminal PEs without a disposition remain unclassified (pending).
 */

export const TERMINAL_PE_STATUSES = ['acknowledged', 'completed'];
export const PASS_PE_DISPOSITIONS = ['regularize', 'next-pe'];

/**
 * @param {Array<{_status?: string, _disposition?: string}>} pes - normalized PEs
 * @returns {{ passCount: number, failCount: number, pendingCount: number,
 *   hasPEData: boolean, perfTotal: number, compliancePct: number }}
 */
export function classifyPerformanceSummary(pes = []) {
  // Administrative closures are neither pending work nor pass/fail decisions.
  const all = Array.isArray(pes) ? pes : [];
  const administrativelyClosedCount = all.filter(p => p._status === 'administratively-closed').length;
  const list = all.filter(p => p._status !== 'administratively-closed');

  const terminalPerf = list.filter((p) => TERMINAL_PE_STATUSES.includes(p._status));
  const passCount = terminalPerf.filter((p) => PASS_PE_DISPOSITIONS.includes(p._disposition)).length;
  const failCount = terminalPerf.filter((p) => p._disposition === 'fail').length;
  const pendingCount = Math.max(0, list.length - passCount - failCount);
  const hasPEData = list.length > 0;
  const perfTotal = Math.max(1, passCount + failCount + pendingCount);
  const compliancePct = list.length > 0 ? Math.round((passCount / list.length) * 100) : 0;

  return { passCount, failCount, pendingCount, hasPEData, perfTotal, compliancePct, administrativelyClosedCount };
}
