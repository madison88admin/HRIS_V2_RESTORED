import mongoose from 'mongoose'

const scoreSchema = new mongoose.Schema({
  self:       { type: Number, default: null },
  supervisor: { type: Number, default: null },
  hr:         { type: Number, default: null },
}, { _id: false })

const performanceEvaluationSchema = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  evaluatorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  evaluationType: {
    type: String,
    enum: ['1st-month', '2nd-month', '3rd-month', '4th-month', '5th-month', 'annual', '1st-half', '2nd-half'],
    required: true,
  },
  periodFrom: { type: Date, required: true },
  periodTo:   { type: Date, required: true },
  status: {
    type: String,
    enum: [
      'draft',
      'self-rating',
      'supervisor-rating',
      'under-review',
      'completed',
      'acknowledged',
    ],
    default: 'draft',
  },
  classification: {
    type: String,
    default: 'Rank & File',
  },
  scores: {
    kpi1:                  { ...scoreSchema.obj },
    kpi2:                  { ...scoreSchema.obj },
    kpi3:                  { ...scoreSchema.obj },
    teamKpi:               { ...scoreSchema.obj },
    qualityOfWork:         { ...scoreSchema.obj },
    accuracy:              { ...scoreSchema.obj },
    customerSatisfaction:  { ...scoreSchema.obj },
    mvvEmbrace:            { ...scoreSchema.obj },
    humanRelations:        { ...scoreSchema.obj },
    attendance:            { ...scoreSchema.obj },
    adherenceCRR:          { ...scoreSchema.obj },

  },
  totalScore:    { type: Number, default: null },
  overallRating: {
    type: String,
    enum: ['S', 'A+', 'A-', 'B+', 'B-', 'C', 'D', 'E', null],
    default: null,
  },
  meetsStandard: { type: Boolean, default: null },
  disposition: {
    type: String,
    enum: ['fail', 'next-pe', 'regularize', null],
    default: null,
  },
  strengths: { type: String, default: '' },
  progress: { type: String, default: '' },
  mistakes: { type: String, default: '' },
  corrections: { type: String, default: '' },
  overallComment: { type: String, default: '' },
  remarks: { type: String, default: '' },
  employeeComment: { type: String, default: '' },
  factorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
  },
  supervisorFactorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    attendance:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },

  },
  hrFactorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    attendance:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  developmentNotes: { type: String, default: '' },
  hrReviewedAt: { type: Date, default: null },
  hrReviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  underReviewAt: { type: Date, default: null },
  discussionScheduledAt: { type: Date, default: null },
  discussionScheduledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  discussionLocation: { type: String, default: '' },
  discussionNotes: { type: String, default: '' },
  discussionDoneAt: { type: Date, default: null },
  discussionDoneBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  scoresLockedAt: { type: Date, default: null },
  selfRatedAt: { type: Date, default: null },
  supervisorRatedAt: { type: Date, default: null },
  acknowledgedAt: { type: Date, default: null },
  acknowledgedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  lastReminderSentAt: { type: Date, default: null },
  lastReminderSentAtEmployee: { type: Date, default: null },
  lastReminderSentAtSupervisor: { type: Date, default: null },
  dueDate: { type: Date, default: null },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
}, { timestamps: true })

performanceEvaluationSchema.index({ employeeId: 1 })
performanceEvaluationSchema.index({ evaluatorId: 1 })
performanceEvaluationSchema.index({ status: 1 })
performanceEvaluationSchema.index({ createdAt: -1 })

// Optimistic concurrency: versionKey (__v) is used to detect
// concurrent modifications. findByIdAndUpdate callers must pass
// the current __v value and check for VersionError (code 409).
performanceEvaluationSchema.set('optimisticConcurrency', true);

export default mongoose.model(
  'PerformanceEvaluation',
  performanceEvaluationSchema
)
