import { renderPerformanceEvaluationPdf } from './performance.controller.js'

export async function generateBlankPeTemplate({ isLeadership = false } = {}) {
  const blankPe = {
    employeeId: null,
    evaluator1Id: null,
    evaluator2Id: null,
    evaluator3Id: null,
    evaluatorCount: 1,
    evaluationType: null,
    periodFrom: null,
    periodTo: null,
    classification: null,
    isLeadershipRole: isLeadership,
    scores: {},
    status: null,
    disposition: null,
  }

  const { buffer } = await renderPerformanceEvaluationPdf(blankPe, {
    blankTemplate: true,
  })
  return buffer
}
