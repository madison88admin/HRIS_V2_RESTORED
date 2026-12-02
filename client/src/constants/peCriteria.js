export const PE_CRITERIA = {
  kpi1: {
    label: 'Individual KPI 1',
    description: 'Job completed as per JD',
    max: 30,
    getMaxForRole: (isLeadershipRole) => isLeadershipRole ? 10 : 30,
    getOptionsForRole: (isLeadershipRole) => {
      if (isLeadershipRole) {
        return [
          { score: 10, grade: 'S',
            text: 'Work output is consistently beyond the requirements' },
          { score: 9, grade: 'A',
            text: 'Work output exceeds the requirements most of the time' },
          { score: 8, grade: 'B',
            text: 'Work output is consistently met' },
          { score: 7, grade: 'C',
            text: 'Work output is sometimes met' },
          { score: 6, grade: 'D',
            text: 'Work quantity is partially sufficient' },
          { score: 5, grade: 'E',
            text: 'Work output is often below what is expected' },
        ];
      }
      return [
        { score: 30, grade: 'S',
          text: 'Work output is consistently beyond the requirements' },
        { score: 27, grade: 'A',
          text: 'Work output exceeds the requirements most of the time' },
        { score: 24, grade: 'B',
          text: 'Work output is consistently met' },
        { score: 21, grade: 'C',
          text: 'Work output is sometimes met' },
        { score: 18, grade: 'D',
          text: 'Work quantity is partially sufficient' },
        { score: 15, grade: 'E',
          text: 'Work output is often below what is expected' },
      ];
    },
    group: 'Productivity',
    options: [
      { score: 30, grade: 'S',
        text: 'Work output is consistently beyond the requirements' },
      { score: 27, grade: 'A',
        text: 'Work output exceeds the requirements most of the time' },
      { score: 24, grade: 'B',
        text: 'Work output is consistently met' },
      { score: 21, grade: 'C',
        text: 'Work output is sometimes met' },
      { score: 18, grade: 'D',
        text: 'Work quantity is partially sufficient' },
      { score: 15, grade: 'E',
        text: 'Work output is often below what is expected' },
    ]
  },
  kpi2: {
    label: 'Individual KPI 2',
    description: 'Specify for next evaluation period',
    max: 10,
    group: 'Productivity',
    futureOnly: true,
    options: [
      { score: 10, grade: 'S',
        text: 'Work output is consistently beyond the requirements' },
      { score: 9, grade: 'A',
        text: 'Work output exceeds the requirements most of the time' },
      { score: 8, grade: 'B',
        text: 'Work output is consistently met' },
      { score: 7, grade: 'C',
        text: 'Work output is sometimes met' },
      { score: 6, grade: 'D',
        text: 'Work quantity is partially sufficient' },
      { score: 5, grade: 'E',
        text: 'Work output is often below what is expected' },
    ]
  },
  kpi3: {
    label: 'Individual KPI 3',
    description: 'Specify for next evaluation period',
    max: 10,
    group: 'Productivity',
    futureOnly: true,
    options: [
      { score: 10, grade: 'S',
        text: 'Work output is consistently beyond the requirements' },
      { score: 9, grade: 'A',
        text: 'Work output exceeds the requirements most of the time' },
      { score: 8, grade: 'B',
        text: 'Work output is consistently met' },
      { score: 7, grade: 'C',
        text: 'Work output is sometimes met' },
      { score: 6, grade: 'D',
        text: 'Work quantity is partially sufficient' },
      { score: 5, grade: 'E',
        text: 'Work output is often below what is expected' },
    ]
  },
  teamKpi: {
    label: 'Teamwork / Team KPI',
    description: 'Contribution to team KPI targets',
    max: 10,
    group: 'Productivity',
    options: [
      { score: 10, grade: 'S',
        text: 'Team KPI output is consistently beyond the requirements' },
      { score: 9, grade: 'A',
        text: 'Team KPI output exceeds the requirements most of the time' },
      { score: 8, grade: 'B',
        text: 'Team KPI output is consistently met' },
      { score: 7, grade: 'C',
        text: 'Team KPI output is sometimes met' },
      { score: 6, grade: 'D',
        text: 'Team KPI output is partially sufficient' },
      { score: 5, grade: 'E',
        text: 'Team KPI output is often below what is expected' },
    ]
  },
  leadership: {
    label: 'Leadership',
    description: 'Leadership and people management capabilities',
    max: 20,
    group: 'Productivity',
    options: [
      { score: 20, grade: 'S',
        text: 'Exceptional leadership; consistently inspires and develops team; strategic vision and execution' },
      { score: 18, grade: 'A',
        text: 'Strong leadership; effectively motivates and guides team; good decision-making' },
      { score: 16, grade: 'B',
        text: 'Competent leadership; adequately manages team responsibilities; meets expectations' },
      { score: 14, grade: 'C',
        text: 'Basic leadership; some areas need improvement in team management' },
      { score: 12, grade: 'D',
        text: 'Limited leadership; struggles with team management and guidance' },
      { score: 10, grade: 'E',
        text: 'Poor leadership; fails to provide adequate direction or support' },
    ]
  },
  qualityOfWork: {
    label: 'Quality of Work',
    description: 'Ability to produce work that meets or exceeds quality standards',
    max: 10,
    group: 'Quality',
    supervisorOnly: true,
    options: [
      { score: 10, grade: 'S',
        text: 'Work output consistently exceeds quality standards and expectations' },
      { score: 9, grade: 'A',
        text: 'Work quality exceeds requirements most of the time' },
      { score: 8, grade: 'B',
        text: 'Work quality is consistently satisfactory with minor issues' },
      { score: 7, grade: 'C',
        text: 'Work quality is frequently satisfactory but needs improvement' },
      { score: 6, grade: 'D',
        text: 'Work quality improves after coaching; some issues observed' },
      { score: 5, grade: 'E',
        text: 'Work quality is below expected standards despite coaching' },
    ]
  },
  accuracy: {
    label: 'Accuracy',
    description: 'Attention to detail and precision in completing tasks',
    max: 10,
    group: 'Quality',
    supervisorOnly: true,
    options: [
      { score: 10, grade: 'S',
        text: 'Work is accurate and error-free; consistently attention to detail' },
      { score: 9, grade: 'A',
        text: 'Accuracy is high with minimal errors; strong attention to detail' },
      { score: 8, grade: 'B',
        text: 'Accuracy is satisfactory with only occasional minor errors' },
      { score: 7, grade: 'C',
        text: 'Accuracy is acceptable but occasional errors need improvement' },
      { score: 6, grade: 'D',
        text: 'Accuracy improves after coaching; more errors than acceptable' },
      { score: 5, grade: 'E',
        text: 'Accuracy is below standards; frequent errors despite coaching' },
    ]
  },
  customerSatisfaction: {
    label: 'Customer Satisfaction',
    description: 'Ability to meet customer expectations and deliver value',
    max: 10,
    group: 'Quality',
    supervisorOnly: true,
    options: [
      { score: 10, grade: 'S',
        text: 'Consistently exceeds customer expectations; outstanding customer feedback' },
      { score: 9, grade: 'A',
        text: 'Meets and often exceeds customer expectations; positive feedback' },
      { score: 8, grade: 'B',
        text: 'Consistently meets customer expectations; satisfactory feedback' },
      { score: 7, grade: 'C',
        text: 'Generally meets customer expectations but improvement needed in some areas' },
      { score: 6, grade: 'D',
        text: 'Customer satisfaction improves after coaching; some concerns noted' },
      { score: 5, grade: 'E',
        text: 'Customer satisfaction is below expected standards despite coaching' },
    ]
  },
  mvvEmbrace: {
    label: 'Embrace of MVV (Mission, Vision, Values)',
    description: "Ability to live by the Company's Mission, Vision, Values",
    max: 10,
    group: 'Professional Behavior',
    options: [
      { score: 10, grade: 'S',
        text: "Lives by our MVV in the performance of duties all the time, not just knowing how to recite them" },
      { score: 9, grade: 'A',
        text: "Lives by our MVV in the performance of duties most the time, not just knowing how to recite them" },
      { score: 8, grade: 'B',
        text: "Lives by our MVV in the performance of duties some of the time, not just knowing how to recite them" },
      { score: 7, grade: 'C',
        text: "Can only recite the MVV and showing limited ability to live by the Company's MVV in the performance of his/her job or vice versa" },
      { score: 6, grade: 'D',
        text: "Can only recite the MVV without showing the ability to live by the Company's MVV in the performance of his/her job or vice versa" },
      { score: 5, grade: 'E',
        text: "Can neither live by the MVV in the performance of his/her job nor recite them" },
    ]
  },
  humanRelations: {
    label: 'Human Relations & General Conduct',
    description: 'Camaraderie and teamwork with co-employees',
    max: 10,
    group: 'Professional Behavior',
    options: [
      { score: 10, grade: 'S',
        text: 'Outstanding camaraderie. Well-liked by co-employees and superiors' },
      { score: 9, grade: 'A',
        text: 'Fits easily with the group. Liked by co-employees and superiors' },
      { score: 8, grade: 'B',
        text: 'Supports fellow employees & subordinates' },
      { score: 7, grade: 'C',
        text: 'Has difficulty in dealing with others. Sometimes arouses resentment' },
      { score: 6, grade: 'D',
        text: 'Does not get along with others. Quarrelsome' },
      { score: 5, grade: 'E',
        text: 'Has been reprimanded for insubordination and offense against persons' },
    ]
  },
  adherenceCRR: {
    label: 'Adherence to Employee Handbook / CR&R',
    description: 'Rules and regulations score from HR',
    max: 10,
    group: 'Professional Behavior',
    hrOnly: true,
    options: [
      { score: 10, grade: 'S',
        text: 'Follows company rules consistently. He/she influences peers to follow the CRR' },
      { score: 9, grade: 'A',
        text: 'Follows company rules. No Disciplinary Action' },
      { score: 7, grade: 'B',
        text: 'Follows company rules. Has committed only a verbal warning' },
      { score: 6, grade: 'C',
        text: 'Follows company rules. Has committed only a written reprimand' },
      { score: 4, grade: 'D',
        text: 'Has been suspended for breaking the CRR during the rating period (1 time)' },
      { score: 1, grade: 'E',
        text: 'Has been suspended for breaking the CRR during the rating period (2 or more times)' },
    ]
  },
}

export const FACTOR_KEYS = Object.keys(PE_CRITERIA)
export const SCORING_FACTOR_KEYS = FACTOR_KEYS.filter((key) => !PE_CRITERIA[key]?.futureOnly)
export const EMPLOYEE_RATEABLE_KEYS = SCORING_FACTOR_KEYS.filter((key) => !PE_CRITERIA[key]?.hrOnly && !PE_CRITERIA[key]?.supervisorOnly)
export const EVALUATOR_RATEABLE_KEYS = SCORING_FACTOR_KEYS.filter((key) => !PE_CRITERIA[key]?.hrOnly)
export const HR_RATEABLE_KEYS = SCORING_FACTOR_KEYS.filter((key) => PE_CRITERIA[key]?.hrOnly)

// Self-rating uses the same factor set as an evaluator. `supervisorOnly` is a
// presentation flag for factors that the supervisor also rates; it must not
// remove the A2 Quality factors from employee draft initialization/restoration.
export const getSelfRateableKeys = (isLeadershipRole = false) =>
  EVALUATOR_RATEABLE_KEYS.filter((key) => isLeadershipRole || key !== 'leadership')

export const GRADE_COLORS = {
  'S': { bg: '#eef2ff', text: '#1a3a5c', border: '#c7d2fe' },
  'A': { bg: '#d1fae5', text: '#065f46', border: '#6ee7b7' },
  'B': { bg: '#dcfce7', text: '#14532d', border: '#86efac' },
  'C': { bg: '#fef9c3', text: '#713f12', border: '#fde047' },
  'D': { bg: '#ffedd5', text: '#ea580c', border: '#fdba74' },
  'E': { bg: '#fee2e2', text: '#dc2626', border: '#fca5a5' },
}

// 8-grade colors for overall performance scoring (0-100 total score)
export const GRADE_COLORS_8 = {
  'S':  { bg: '#eef2ff', text: '#1a3a5c', border: '#c7d2fe' },
  'A+': { bg: '#d1fae5', text: '#065f46', border: '#6ee7b7' },
  'A-': { bg: '#dcfce7', text: '#14532d', border: '#86efac' },
  'B+': { bg: '#ecfccb', text: '#3f6212', border: '#bef264' },
  'B-': { bg: '#fef9c3', text: '#713f12', border: '#fde047' },
  'C':  { bg: '#ffedd5', text: '#7c2d12', border: '#fdba74' },
  'D':  { bg: '#fed7aa', text: '#ea580c', border: '#fdba74' },
  'E':  { bg: '#fee2e2', text: '#dc2626', border: '#fca5a5' },
}

// Grade descriptions for overall performance scoring
export const GRADE_DESCRIPTIONS = {
  'S': 'Excellent (Exceeds Role Requirements)',
  'A+': 'Very Strong Performance',
  'A-': 'Strong Performance',
  'B+': 'Fully Meets Expectations',
  'B-': 'Developing (Partially Meets Expectations)',
  'C': 'Below Expectations (PIP Recommended)',
  'D': 'Needs Improvement (PIP Required)',
  'E': 'Unsatisfactory (For Employment Review)',
}

// Overall performance grades are calculated from the combined 100-point score.
// Keep the displayed ranges and grade calculation on this shared scale.
export const OVERALL_GRADE_SCALE = [
  { grade: 'S', min: 100, range: '100', description: GRADE_DESCRIPTIONS.S },
  { grade: 'A+', min: 95, range: '95–99', description: GRADE_DESCRIPTIONS['A+'] },
  { grade: 'A-', min: 90, range: '90–94', description: GRADE_DESCRIPTIONS['A-'] },
  { grade: 'B+', min: 85, range: '85–89', description: GRADE_DESCRIPTIONS['B+'] },
  { grade: 'B-', min: 80, range: '80–84', description: GRADE_DESCRIPTIONS['B-'] },
  { grade: 'C', min: 75, range: '75–79', description: GRADE_DESCRIPTIONS.C },
  { grade: 'D', min: 70, range: '70–74', description: GRADE_DESCRIPTIONS.D },
  { grade: 'E', min: Number.NEGATIVE_INFINITY, range: 'Below 70', description: GRADE_DESCRIPTIONS.E },
]

export const getOverallGrade = (total) => (
  OVERALL_GRADE_SCALE.find(({ min }) => total >= min)?.grade ?? 'E'
)

// Helper function to get grade with description
export const getGradeWithDescription = (grade) => {
  const description = GRADE_DESCRIPTIONS[grade];
  return description ? `(${grade}) ${description}` : grade;
}

export const EVALUATION_TYPES_BY_CLASSIFICATION = {
  Probationary: [
    { value: '1st-month', label: '1st Month' },
    { value: '3rd-month', label: '3rd Month' },
    { value: '5th-month', label: '5th Month' },
  ],
  Contractual: [
    { value: '1st-month', label: '1st Month' },
    { value: '2nd-month', label: '2nd Month' },
    { value: '3rd-month', label: '3rd Month' },
    { value: '4th-month', label: '4th Month' },
    { value: '5th-month', label: '5th Month' },
  ],
  'Fixed Term': [
    { value: '1st-month', label: '1st Month' },
    { value: '2nd-month', label: '2nd Month' },
    { value: '3rd-month', label: '3rd Month' },
    { value: '4th-month', label: '4th Month' },
    { value: '5th-month', label: '5th Month' },
  ],
  Regular: [
    { value: '1st-half', label: '1st Half (Jan. 1 - Jun. 30)' },
    { value: '2nd-half', label: '2nd Half (Jul. 1 - Dec. 31)' },
  ],
}

export const CLASSIFICATION_LABELS = {
  Probationary: 'PROBATIONARY / NEW HIRE',
  Contractual: 'CONTRACTUAL',
  'Fixed Term': 'FIXED TERM',
  Regular: 'REGULAR / FTE ',
}

export const TYPE_LABEL_MAP = {
  '1st-month': '1st Month',
  '2nd-month': '2nd Month',
  '3rd-month': '3rd Month',
  '4th-month': '4th Month',
  '5th-month': '5th Month',
  '1st-half':  '1st Half (Jan. 1 - Jun. 30)',
  '2nd-half':  '2nd Half (Jul. 1 - Dec. 31)',
  'annual':    'Annual',
}

export const SECTION_GROUPS = [
  {
    id: 'productivity',
    label: 'Productivity',
    factors: ['kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership'],
  },
  {
    id: 'quality',
    label: 'Quality',
    factors: ['qualityOfWork', 'accuracy', 'customerSatisfaction'],
  },
  {
    id: 'professional',
    label: 'Professional Behavior',
    factors: ['mvvEmbrace', 'humanRelations', 'adherenceCRR'],
  },
]

export const GROUP_PALETTE = {
  productivity: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', header: 'bg-blue-100' },
  quality: { bg: 'bg-green-50', border: 'border-green-200', text: 'text-green-700', header: 'bg-green-100' },
  professional: { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700', header: 'bg-purple-100' },
}

import { getSecondHalfExceptionWindow } from '@shared/peCycleException.mjs'

export const getAllowedEvaluationTypes = (employee) => {
  const classification =
    employee?.classification ??
    employee?.employmentInfo?.classification ??
    'Regular'
  const normal = (
    EVALUATION_TYPES_BY_CLASSIFICATION[classification] ??
    EVALUATION_TYPES_BY_CLASSIFICATION.Regular
  )
  return getSecondHalfExceptionWindow(employee) && !normal.some(option => option.value === '2nd-half')
    ? [...normal, { value: '2nd-half', label: '2nd Half (2026 cycle exception)' }]
    : normal
}
