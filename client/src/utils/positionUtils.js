/**
 * Position-related utility functions for performance evaluation
 */

/**
 * Position titles containing any of these keywords are treated as
 * managerial/supervisory roles (Leadership KPI eligible).
 */
const LEADERSHIP_KEYWORDS = [
  'supervisor',
  'manager',
  'vice president',
  'director',
  'chief',
  'president',
  'head',
  'lead',
  'executive',
];

/**
 * Check if a position title indicates a leadership role
 * @param {string} positionTitle - The employee's position title
 * @returns {boolean} - True if the position is a leadership role
 */
export const isLeadershipRole = (positionTitle) => {
  if (!positionTitle || typeof positionTitle !== 'string') return false;

  const normalized = positionTitle.toLowerCase();
  return LEADERSHIP_KEYWORDS.some(keyword => normalized.includes(keyword));
};

/**
 * Get the word indicator for a position title: Managerial (supervisor,
 * manager, director, etc.) or Rank & File (individual contributor roles).
 * @param {string} positionTitle - The employee's position title
 * @returns {'Managerial' | 'Rank & File'}
 */
export const getPositionLevel = (positionTitle) => {
  return isLeadershipRole(positionTitle) ? 'Managerial' : 'Rank & File';
};

/**
 * Get the Managerial / Rank & File word for an employee: the Leadership KPI
 * pin decides (No -> Rank & File, Yes -> Managerial); when auto, fall back to
 * position-title keywords.
 * @param {{ isLeadershipRole?: boolean|null }} employee
 * @param {string} positionTitle - fallback source when the pin is auto
 * @returns {'Managerial' | 'Rank & File'}
 */
export const getPositionLevelForEmployee = (employee, positionTitle = '') => {
  if (employee?.isLeadershipRole != null) {
    return employee.isLeadershipRole ? 'Managerial' : 'Rank & File';
  }
  return isLeadershipRole(positionTitle) ? 'Managerial' : 'Rank & File';
};

/**
 * Resolve whether an employee's PE gets the Leadership KPI, mirroring the
 * server's resolveLeadershipRole: an explicit isLeadershipRole pin wins;
 * otherwise evaluator-pool membership implies leadership.
 * @param {{ isLeadershipRole?: boolean|null, isEvaluator?: boolean }} employee
 * @returns {boolean}
 */
export const resolveLeadershipKPI = (employee) => {
  if (employee?.isLeadershipRole != null) {
    return employee.isLeadershipRole === true;
  }
  return employee?.isEvaluator === true;
};

/**
 * Get the appropriate max points for kpi1 based on role
 * @param {boolean} isLeadershipRole - Whether the employee is in a leadership role
 * @returns {number} - Max points for kpi1 (10 for leadership, 30 for regular)
 */
export const getKpi1MaxForRole = (isLeadershipRole) => {
  return isLeadershipRole ? 10 : 30;
};
