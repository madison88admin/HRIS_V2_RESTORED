export const PE_EXCEPTION_YEAR = 2026;
export function cycleDateKey(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:T.*)?$/);
  if (!match) return null;
  const parsed = new Date(`${match[1]}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== match[1] ? null : match[1];
}
export function validSecondHalfException(grant, employeeId, from, to) {
  const start = cycleDateKey(from), end = cycleDateKey(to);
  const minimum = cycleDateKey(grant?.validFrom), maximum = cycleDateKey(grant?.validTo);
  return Boolean(grant && grant.state === 'active' && grant.cycleYear === 2026 && grant.evaluationType === '2nd-half'
    && grant.grantId && String(grant.employeeId) === String(employeeId)
    && minimum && minimum >= '2026-07-01' && minimum < '2026-12-31' && maximum === '2026-12-31'
    && start && end && start >= minimum && end <= maximum && start < end);
}
export function getSecondHalfExceptionWindow(employee, year = new Date().getFullYear()) {
  if (year !== 2026) return null;
  const id = employee?._id ?? employee?.id;
  if (!id || !Array.isArray(employee?.peCycleExceptions)) return null;
  const grant = employee.peCycleExceptions.find(g => validSecondHalfException(g, id, g.validFrom, g.validTo));
  return grant ? { periodFrom: cycleDateKey(grant.validFrom), periodTo: cycleDateKey(grant.validTo), grantId: grant.grantId } : null;
}
