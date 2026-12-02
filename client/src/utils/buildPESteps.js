/**
 * Helper function to build the steps array for StepperProgress component
 * Dynamically includes evaluator2-review and evaluator3-review steps based on evaluatorCount
 * Branches on classification: Regular employees include deliberation, non-Regular skip it
 * Maps each step's status to completed/current/upcoming based on current PE status
 *
 * @param {Object} pe - Performance Evaluation object with status, evaluatorCount, and classification fields
 * @returns {Array} Steps array for StepperProgress component
 *
 * Requirements: 14.5
 */
export function buildPESteps(pe) {
  if (!pe) return [];

  const { status: currentStatus, evaluatorCount = 1, classification = 'Regular' } = pe;
  if (currentStatus === 'administratively-closed') {
    return [{ key: 'administratively-closed', label: 'Administratively Closed (not acknowledged)', status: 'current' }];
  }

  // Treat 'Rank & File' as equivalent to 'Regular' for deliberation flow
  const isRegular = classification === 'Regular' || classification === 'Rank & File';

  // Build the flow array based on evaluatorCount and classification
  let flow = [];

  // Base steps for all employees
  flow.push('self-rating', 'supervisor-rating');

  // Add evaluator steps based on count
  if (evaluatorCount >= 2) flow.push('evaluator2-review');
  if (evaluatorCount >= 3) flow.push('evaluator3-review');

  // Add under-review for all
  flow.push('under-review');

  // Add deliberation only for Regular/Rank & File
  if (isRegular) flow.push('deliberation');

  // Add acknowledged for all
  flow.push('acknowledged');

  // Add completed for all
  flow.push('completed');

  // Step labels
  const labels = {
    'self-rating': 'Self Rating',
    'supervisor-rating': 'Supervisor Rating',
    'evaluator2-review': 'Evaluator 2 Review',
    'evaluator3-review': 'Evaluator 3 Review',
    'under-review': 'Under Review',
    'deliberation': 'Management Deliberation',
    'acknowledged': 'Acknowledged',
    'completed': 'Completed',
  };

  // Helper function to determine if a step is completed, current, or upcoming
  const getStepStatus = (currentStatus, stepKey) => {
    const currentIdx = flow.indexOf(currentStatus);
    const stepIdx = flow.indexOf(stepKey);

    if (stepIdx === -1) return 'upcoming'; // Step not in flow

    // Special case: 'completed' status should always show as 'completed' (checked)
    if (currentStatus === 'completed' && stepKey === 'completed') return 'completed';

    if (stepIdx === currentIdx) return 'current';
    if (stepIdx < currentIdx) return 'completed';
    return 'upcoming';
  };

  // Build the steps array
  const steps = flow.map(stepKey => ({
    key: stepKey,
    label: labels[stepKey] || stepKey,
    status: getStepStatus(currentStatus, stepKey),
  }));

  return steps;
}
