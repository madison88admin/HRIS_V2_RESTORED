import { validSecondHalfException, cycleDateKey } from '../../../../shared/peCycleException.mjs'

export const CYCLE_EMPLOYEES = Object.freeze({
  'althea@madison88.com': 'Contractual', 'jasmine@madison88.com': 'Contractual',
  'jc@madison88.com': 'Contractual', 'martin@madison88.com': 'Fixed Term',
  'yna@madison88.com': 'Fixed Term', 'tina@madison88.com': 'Probationary',
})
export const CYCLE_COLLECTION = 'pe_cycle_exceptions'
export function publicCycleGrant(doc) {
  return { grantId: String(doc._id), employeeId: String(doc.employeeId), cycleYear: doc.cycleYear, evaluationType: doc.evaluationType, state: doc.state, validFrom: cycleDateKey(doc.validFrom), validTo: cycleDateKey(doc.validTo) }
}
const classification = u => u.classification ?? u.employmentInfo?.classification ?? 'Regular'
export async function getCreationCycleException(db, employee, evaluationType, periodFrom, periodTo) {
  if (evaluationType !== '2nd-half' || !Object.hasOwn(CYCLE_EMPLOYEES, employee.email)) return null
  if (classification(employee) !== CYCLE_EMPLOYEES[employee.email]) return null
  const from = cycleDateKey(periodFrom), to = cycleDateKey(periodTo)
  if (!from || !to || from < '2026-07-01' || to > '2026-12-31' || from >= to) return null
  if (!db) throw Object.assign(new Error('Cycle authorization store unavailable'), { status: 503 })
  const grant = await db.collection(CYCLE_COLLECTION).findOne({ _id: `MNL-H2-2026:${employee._id}`, employeeId: employee._id, email: employee.email, state: 'active', source: 'ssh-maintenance' })
  if (!grant || grant.originalClassification !== classification(employee) || !grant.approvalReference) return null
  const view = publicCycleGrant(grant)
  return validSecondHalfException(view, employee._id, periodFrom, periodTo) ? view : null
}
export async function attachEmployeeCycleExceptions(db, employees) {
  const candidates = employees.filter(u => Object.hasOwn(CYCLE_EMPLOYEES,u.email) && classification(u) === CYCLE_EMPLOYEES[u.email])
  if (!candidates.length) return employees
  if (!db) throw Object.assign(new Error('Cycle authorization store unavailable'), { status: 503 })
  const grants = await db.collection(CYCLE_COLLECTION).find({ employeeId: { $in: candidates.map(u=>u._id) }, state: 'active', source: 'ssh-maintenance', cycleYear: 2026, evaluationType: '2nd-half' }).toArray()
  return employees.map(u => ({ ...u, peCycleExceptions: grants.filter(g => String(g.employeeId) === String(u._id) && g.email === u.email && g._id === `MNL-H2-2026:${u._id}` && g.originalClassification === classification(u) && g.approvalReference).map(publicCycleGrant).filter(g=>validSecondHalfException(g,u._id,g.validFrom,g.validTo)) }))
}
