export const PE_CRITERIA = {
  kpi1: {
    label: 'Individual KPI 1',
    description: 'Job completed as per JD',
    max: 30,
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
  /* kpi4 removed per product decision - KPI 4 will no longer be part of the PE criteria */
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
  quality: {
    label: 'Quality',
    description: 'Overall quality (quality of work, accuracy, customer satisfaction)',
    max: 30,
    group: 'Quality',
    supervisorOnly: true,
    options: [
      { score: 30, grade: 'S',
        text: 'Outstanding performance. Consistently exceeds quality, accuracy, and customer satisfaction expectations' },
      { score: 27, grade: 'A',
        text: 'Quality of work exceeds requirements; strong accuracy and customer feedback' },
      { score: 24, grade: 'B',
        text: 'Quality of work is consistently satisfactory with minor issues' },
      { score: 21, grade: 'C',
        text: 'Quality of work is frequently satisfactory but needs improvement in some areas' },
      { score: 18, grade: 'D',
        text: 'Quality improves after coaching; accuracy or satisfaction issues observed' },
      { score: 15, grade: 'E',
        text: 'Quality is below expected standards despite coaching' },
    ]
  },
  mvvEmbrace: {
    label: 'Embrace of MVV (Mission, Vision, Values)',
    description: "Ability to live by the Company's Mission, Vision, Values",
    max: 10,
    group: 'Professional Behavior',
    options: [
      { score: 10, grade: 'S',
        text: "Shows the ability to live by the Company's MVV in the performance of his/her job all the time, not just knowing how to recite them" },
      { score: 9, grade: 'A',
        text: "Shows the ability to live by the Company's MVV in the performance of his/her job most of the time, not just knowing how to recite them" },
      { score: 8, grade: 'B',
        text: "Shows the ability to live by the Company's MVV in the performance of his/her job sometimes, not just knowing how to recite them" },
      { score: 5, grade: 'C',
        text: "Can only recite the MVV without showing the ability to live by the MVV in the performance of his/her job, or vice versa" },
      { score: 0, grade: 'E',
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

export const GRADE_COLORS = {
  S: { bg: '#f3e8ff', text: '#7c3aed', border: '#ddd6fe' },
  A: { bg: '#dcfce7', text: '#15803d', border: '#bbf7d0' },
  B: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  C: { bg: '#fef3c7', text: '#b45309', border: '#fde68a' },
  D: { bg: '#fed7aa', text: '#c2410c', border: '#fdba74' },
  E: { bg: '#fee2e2', text: '#b91c1c', border: '#fecaca' },
}
