/**
 * Helper function to build the steps array for StepperProgress component
 * Dynamically includes evaluator2-review and evaluator3-review steps based on evaluatorCount
 * Maps each step's status to completed/current/upcoming based on current PE status
 * 
 * @param {Object} pe - Performance Evaluation object with status and evaluatorCount fields
 * @returns {Array} Steps array for StepperProgress component
 * 
 * Requirements: 14.5
 */
export function buildPESteps(pe) {
  if (!pe) return [];

  const { status: currentStatus, evaluatorCount = 1 } = pe;

  // Define all possible steps with their labels
  const allStepsDefinition = [
    { key: 'self-rating', label: 'Self Rating' },
    { key: 'supervisor-rating', label: 'Supervisor Rating' },
    { key: 'evaluator2-review', label: 'Evaluator 2 Review' },
    { key: 'evaluator3-review', label: 'Evaluator 3 Review' },
    { key: 'under-review', label: 'Under Review' },
    { key: 'acknowledged', label: 'Acknowledged' },
    { key: 'deliberation', label: 'Deliberation' },
    { key: 'completed', label: 'Completed' },
  ];

  // Define the status flow based on evaluatorCount
  const statusFlows = {
    1: ['self-rating', 'supervisor-rating', 'under-review', 'acknowledged', 'deliberation', 'completed'],
    2: ['self-rating', 'supervisor-rating', 'evaluator2-review', 'under-review', 'acknowledged', 'deliberation', 'completed'],
    3: ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'acknowledged', 'deliberation', 'completed'],
  };

  const flow = statusFlows[evaluatorCount] || statusFlows[1];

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

  // Build the steps array with only the steps relevant to this evaluatorCount
  const steps = allStepsDefinition
    .filter(stepDef => flow.includes(stepDef.key))
    .map(stepDef => ({
      key: stepDef.key,
      label: stepDef.label,
      status: getStepStatus(currentStatus, stepDef.key),
    }));

  return steps;
}
