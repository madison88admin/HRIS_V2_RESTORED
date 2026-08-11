import mongoose from 'mongoose'

const ObjectId = mongoose.Schema.Types.ObjectId

const scoreSchema = new mongoose.Schema({
  self:       { type: Number, default: null },
  supervisor: { type: Number, default: null },
  hr:         { type: Number, default: null },
}, { _id: false })

// Flat score sub-document used by Evaluator 2 and Evaluator 3
const evaluatorScoreSchema = new mongoose.Schema({
  kpi1:                 { type: Number, default: null },
  kpi2:                 { type: Number, default: null },
  kpi3:                 { type: Number, default: null },
  teamKpi:              { type: Number, default: null },
  leadership:           { type: Number, default: null },
  qualityOfWork:        { type: Number, default: null },
  accuracy:             { type: Number, default: null },
  customerSatisfaction: { type: Number, default: null },
  mvvEmbrace:           { type: Number, default: null },
  humanRelations:       { type: Number, default: null },
  attendance:           { type: Number, default: null },
  adherenceCRR:         { type: Number, default: null },
}, { _id: false })

const performanceEvaluationSchema = new mongoose.Schema({
  employeeId: {
    type: ObjectId,
    ref: 'User',
    required: true,
  },

  // --- Multi-evaluator fields (replaces single evaluatorId) ---
  evaluator1Id: {
    type: ObjectId,
    ref: 'User',
    required: true,
  },
  evaluator2Id: {
    type: ObjectId,
    ref: 'User',
    default: null,
  },
  evaluator3Id: {
    type: ObjectId,
    ref: 'User',
    default: null,
  },
  evaluatorCount: {
    type: Number,
    min: 1,
    max: 3,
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
      'evaluator2-review',
      'evaluator3-review',
      'under-review',
      'acknowledged',
      'deliberation',
      'completed',
    ],
    default: 'draft',
  },
  classification: {
    type: String,
    default: 'Rank & File',
  },
  isLeadershipRole: {
    type: Boolean,
    default: false,
    index: true,
  },
  scores: {
    kpi1:                  { ...scoreSchema.obj },
    kpi2:                  { ...scoreSchema.obj },
    kpi3:                  { ...scoreSchema.obj },
    teamKpi:               { ...scoreSchema.obj },
    leadership:            { ...scoreSchema.obj },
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
  acknowledgmentComment: { type: String, default: '' },
  remarks: { type: String, default: '' },
  employeeComment: { type: String, default: '' },
  factorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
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
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    attendance:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },

  // --- Evaluator 2 scores & comments ---
  evaluator2Scores: { ...evaluatorScoreSchema.obj },
  evaluator2FactorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    attendance:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  evaluator2OverallComment: { type: String, default: '' },
  evaluator2AgreedWithEvaluator1: { type: Boolean, default: false },
  evaluator2AgreedAt: { type: Date, default: null },

  // --- Evaluator 3 scores & comments ---
  evaluator3Scores: { ...evaluatorScoreSchema.obj },
  evaluator3FactorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    attendance:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  evaluator3OverallComment: { type: String, default: '' },
  evaluator3AgreedWithEvaluator2: { type: Boolean, default: false },
  evaluator3AgreedAt: { type: Date, default: null },

  hrFactorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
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
    type: ObjectId,
    ref: 'User',
    default: null,
  },
  discussionScheduledAt: { type: Date, default: null },
  discussionScheduledBy: {
    type: ObjectId,
    ref: 'User',
    default: null,
  },
  discussionLocation: { type: String, default: '' },
  discussionNotes: { type: String, default: '' },
  discussionDoneAt: { type: Date, default: null },
  discussionDoneBy: {
    type: ObjectId,
    ref: 'User',
    default: null,
  },
  scoresLockedAt: { type: Date, default: null },
  selfRatedAt: { type: Date, default: null },
  supervisorRatedAt: { type: Date, default: null },
  acknowledgedAt: { type: Date, default: null },
  acknowledgedBy: {
    type: ObjectId,
    ref: 'User',
    default: null,
  },
  lastReminderSentAt: { type: Date, default: null },
  lastReminderSentAtEmployee: { type: Date, default: null },
  lastReminderSentAtSupervisor: { type: Date, default: null },

  // --- Evaluator 2 & 3 reminder timestamps ---
  lastReminderSentAtEvaluator2: { type: Date, default: null },
  lastReminderSentAtEvaluator3: { type: Date, default: null },

  dueDate: { type: Date, default: null },
  createdBy: {
    type: ObjectId,
    ref: 'User',
    default: null,
  },

  // --- Evaluator audit timestamps ---
  evaluator2RatedAt:  { type: Date,     default: null },
  evaluator2RatedBy:  { type: ObjectId, ref: 'User', default: null },
  evaluator3RatedAt:  { type: Date,     default: null },
  evaluator3RatedBy:  { type: ObjectId, ref: 'User', default: null },
  underReviewAt:      { type: Date,     default: null },
  completedAt:        { type: Date,     default: null },

  // --- Deliberation fields ---
  deliberationScore:           { type: Number,   default: null },
  deliberationScores:          { type: Object,   default: null }, // Per-factor scores from HR override
  deliberationComments:        { type: Object,   default: null }, // Per-factor comments from HR override
  deliberationConfirmedAt:     { type: Date,     default: null },
  deliberationConfirmedBy:     { type: ObjectId, ref: 'User', default: null },
  deliberationStartedAt:       { type: Date,     default: null },
  deliberationAcknowledgedAt:  { type: Date,     default: null }, // Employee acknowledgment of deliberation override
  deliberationRemarks:         { type: String,   default: '' },

  // --- Discussion request ---
  discussionRequestedAt: { type: Date, default: null },

  // --- Deliberation discussion request ---
  deliberationDiscussionRequestedAt: { type: Date, default: null },
  deliberationDiscussionDoneAt:     { type: Date, default: null },
  deliberationDiscussionDoneBy:     {
    type: ObjectId,
    ref: 'User',
    default: null,
  },

  // --- SLA tracking fields ---
  slaStartSelfRating: { type: Date, default: null },
  slaStartSupervisorRating: { type: Date, default: null },
  slaStartEvaluator2: { type: Date, default: null },
  slaStartEvaluator3: { type: Date, default: null },
  slaDueSelfRating: { type: Date, default: null },
  slaDueSupervisorRating: { type: Date, default: null },
  slaDueEvaluator2: { type: Date, default: null },
  slaDueEvaluator3: { type: Date, default: null },
  slaStatusSelfRating: {
    type: String,
    enum: ['pending', 'on-track', 'warning', 'breached', 'completed'],
    default: 'pending'
  },
  slaStatusSupervisorRating: {
    type: String,
    enum: ['pending', 'on-track', 'warning', 'breached', 'completed'],
    default: 'pending'
  },
  slaStatusEvaluator2: {
    type: String,
    enum: ['pending', 'on-track', 'warning', 'breached', 'completed'],
    default: 'pending'
  },
  slaStatusEvaluator3: {
    type: String,
    enum: ['pending', 'on-track', 'warning', 'breached', 'completed'],
    default: 'pending'
  },
  slaReminderSentSelfRating: { type: Boolean, default: false },
  slaReminderSentSupervisorRating: { type: Boolean, default: false },
  slaReminderSentEvaluator2: { type: Boolean, default: false },
  slaReminderSentEvaluator3: { type: Boolean, default: false },
  slaBreachNotifiedSelfRating: { type: Boolean, default: false },
  slaBreachNotifiedSupervisorRating: { type: Boolean, default: false },
  slaBreachNotifiedEvaluator2: { type: Boolean, default: false },
  slaBreachNotifiedEvaluator3: { type: Boolean, default: false },

  // --- Draft fields for auto-save functionality ---
  // Self Rating Draft Fields
  draftSelfScores: {
    kpi1:                  { type: Number, default: null },
    kpi2:                  { type: Number, default: null },
    kpi3:                  { type: Number, default: null },
    teamKpi:               { type: Number, default: null },
    leadership:            { type: Number, default: null },
    qualityOfWork:         { type: Number, default: null },
    accuracy:              { type: Number, default: null },
    customerSatisfaction:  { type: Number, default: null },
    mvvEmbrace:            { type: Number, default: null },
    humanRelations:        { type: Number, default: null },
    attendance:            { type: Number, default: null },
  },
  draftSelfComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
  },
  draftSelfOverallComment: { type: String, default: '' },
  draftSelfSavedAt: { type: Date, default: null },

  // Supervisor Rating Draft Fields
  draftSupervisorScores: {
    kpi1:                  { type: Number, default: null },
    kpi2:                  { type: Number, default: null },
    kpi3:                  { type: Number, default: null },
    teamKpi:               { type: Number, default: null },
    leadership:            { type: Number, default: null },
    qualityOfWork:         { type: Number, default: null },
    accuracy:              { type: Number, default: null },
    customerSatisfaction:  { type: Number, default: null },
    mvvEmbrace:            { type: Number, default: null },
    humanRelations:        { type: Number, default: null },
    attendance:            { type: Number, default: null },
    adherenceCRR:          { type: Number, default: null },
  },
  draftSupervisorFactorComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    attendance:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  draftSupervisorSections: {
    strengths:             { type: String, default: '' },
    progress:              { type: String, default: '' },
    mistakes:              { type: String, default: '' },
    corrections:           { type: String, default: '' },
    overallComment:        { type: String, default: '' },
  },
  draftSupervisorSavedAt: { type: Date, default: null },

  // Evaluator 2 Draft Fields
  draftEvaluator2Scores: {
    kpi1:                  { type: Number, default: null },
    kpi2:                  { type: Number, default: null },
    kpi3:                  { type: Number, default: null },
    teamKpi:               { type: Number, default: null },
    leadership:            { type: Number, default: null },
    qualityOfWork:         { type: Number, default: null },
    accuracy:              { type: Number, default: null },
    customerSatisfaction:  { type: Number, default: null },
    mvvEmbrace:            { type: Number, default: null },
    humanRelations:        { type: Number, default: null },
    attendance:            { type: Number, default: null },
    adherenceCRR:          { type: Number, default: null },
  },
  draftEvaluator2Comments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    attendance:            { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  draftEvaluator2OverallComment: { type: String, default: '' },
  draftEvaluator2SavedAt: { type: Date, default: null },

  // Evaluator 3 Draft Fields
  draftEvaluator3Scores: {
    kpi1:                  { type: Number, default: null },
    kpi2:                  { type: Number, default: null },
    kpi3:                  { type: Number, default: null },
    teamKpi:               { type: Number, default: null },
    leadership:            { type: Number, default: null },
    qualityOfWork:         { type: Number, default: null },
    accuracy:              { type: Number, default: null },
    customerSatisfaction:  { type: Number, default: null },
    mvvEmbrace:            { type: Number, default: null },
    humanRelations:        { type: Number, default: null },
    attendance:            { type: Number, default: null },
    adherenceCRR:          { type: Number, default: null },
  },
  draftEvaluator3Comments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    attendance:            { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  draftEvaluator3OverallComment: { type: String, default: '' },
  draftEvaluator3SavedAt: { type: Date, default: null },

  // Deliberation Draft Fields
  draftDeliberationScores: {
    kpi1:                  { type: Number, default: null },
    kpi2:                  { type: Number, default: null },
    kpi3:                  { type: Number, default: null },
    teamKpi:               { type: Number, default: null },
    leadership:            { type: Number, default: null },
    qualityOfWork:         { type: Number, default: null },
    accuracy:              { type: Number, default: null },
    customerSatisfaction:  { type: Number, default: null },
    mvvEmbrace:            { type: Number, default: null },
    humanRelations:        { type: Number, default: null },
    attendance:            { type: Number, default: null },
    adherenceCRR:          { type: Number, default: null },
  },
  draftDeliberationComments: {
    kpi1:                  { type: String, default: '' },
    kpi2:                  { type: String, default: '' },
    kpi3:                  { type: String, default: '' },
    teamKpi:               { type: String, default: '' },
    leadership:            { type: String, default: '' },
    qualityOfWork:         { type: String, default: '' },
    accuracy:              { type: String, default: '' },
    customerSatisfaction:  { type: String, default: '' },
    mvvEmbrace:            { type: String, default: '' },
    humanRelations:        { type: String, default: '' },
    attendance:            { type: String, default: '' },
    adherenceCRR:          { type: String, default: '' },
  },
  draftDeliberationOverallComment: { type: String, default: '' },
  draftDeliberationSavedAt: { type: Date, default: null },

}, { timestamps: true })

performanceEvaluationSchema.index({ employeeId: 1 })
performanceEvaluationSchema.index({ evaluator1Id: 1 })
performanceEvaluationSchema.index({ evaluator2Id: 1 })
performanceEvaluationSchema.index({ evaluator3Id: 1 })
performanceEvaluationSchema.index({ status: 1 })
performanceEvaluationSchema.index({ createdAt: -1 })
// SLA monitoring indexes for efficient queries
performanceEvaluationSchema.index({ status: 1, slaStartSelfRating: 1 })
performanceEvaluationSchema.index({ status: 1, slaStartSupervisorRating: 1 })
performanceEvaluationSchema.index({ status: 1, slaStartEvaluator2: 1 })
performanceEvaluationSchema.index({ status: 1, slaStartEvaluator3: 1 })

// Optimistic concurrency: versionKey (__v) is used to detect
// concurrent modifications. findByIdAndUpdate callers must pass
// the current __v value and check for VersionError (code 409).
performanceEvaluationSchema.set('optimisticConcurrency', true);

export default mongoose.model(
  'PerformanceEvaluation',
  performanceEvaluationSchema
)
