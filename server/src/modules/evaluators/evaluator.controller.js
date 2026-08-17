import {
  getEvaluators,
  getEmployeeEvaluatorAssignment,
  addEvaluator,
  removeEvaluator,
  updateEvaluatorAssignment,
  updateEvaluatorLeadership,
} from './evaluator.service.js'

export const getEvaluatorsController = async (req, res, next) => {
  try {
    const evaluators = await getEvaluators()
    res.json(evaluators)
  } catch (error) {
    next(error)
  }
}

export const getEmployeeEvaluatorAssignmentController = async (req, res, next) => {
  try {
    const { employeeId } = req.params
    const assignment = await getEmployeeEvaluatorAssignment(employeeId)
    res.json(assignment)
  } catch (error) {
    next(error)
  }
}

export const addEvaluatorController = async (req, res, next) => {
  try {
    const { userId } = req.body
    const user = await addEvaluator(userId)
    res.json(user)
  } catch (error) {
    next(error)
  }
}

export const removeEvaluatorController = async (req, res, next) => {
  try {
    const { userId } = req.params
    const user = await removeEvaluator(userId)
    res.json(user)
  } catch (error) {
    next(error)
  }
}

export const updateEvaluatorLeadershipController = async (req, res, next) => {
  try {
    const { userId } = req.params
    const { isLeadershipRole } = req.body
    const user = await updateEvaluatorLeadership(userId, isLeadershipRole)
    res.json(user)
  } catch (error) {
    next(error)
  }
}

export const updateEvaluatorAssignmentController = async (req, res, next) => {
  try {
    const { userId: employeeId } = req.params
    const { slot, evaluatorId } = req.body
    const employee = await updateEvaluatorAssignment(employeeId, slot, evaluatorId)
    res.json(employee)
  } catch (error) {
    next(error)
  }
}
