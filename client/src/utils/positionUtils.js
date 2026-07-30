/**
 * Position-related utility functions for performance evaluation
 */

/**
 * Check if a position title indicates a leadership role
 * @param {string} positionTitle - The employee's position title
 * @returns {boolean} - True if the position is a leadership role
 */
export const isLeadershipRole = (positionTitle) => {
  if (!positionTitle || typeof positionTitle !== 'string') return false;
  
  const normalized = positionTitle.toLowerCase();
  const leadershipKeywords = [
    'supervisor',
    'manager',
    'vice president',
    'systems administrator',
    'director'
  ];
  
  return leadershipKeywords.some(keyword => normalized.includes(keyword));
};

/**
 * Get the appropriate max points for kpi1 based on role
 * @param {boolean} isLeadershipRole - Whether the employee is in a leadership role
 * @returns {number} - Max points for kpi1 (10 for leadership, 30 for regular)
 */
export const getKpi1MaxForRole = (isLeadershipRole) => {
  return isLeadershipRole ? 10 : 30;
};
