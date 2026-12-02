import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        // ATS / hire
        'application_received', 'stage_update', 'stage_changed', 'hire_complete',
        // Pre-employment
        'preemployment_approved', 'preemployment_reviewed', 'preemployment_item_rejected',
        // Onboarding
        'onboarding_step_complete', 'onboarding_phase_advanced', 'survey_submitted', 'interview_scheduled',
        // Performance
        'pe_created', 'pe_submitted', 'pe_rated', 'pe_acknowledged', 'pe_rejected',
        'pe_triggered', 'pe_due_soon', 'pe_acknowledgement_reminder', 'pe_self_rated', 'pe_completed', 'pe_failed',
        'pe_under_review', 'pe_under_review_employee', 'pe_assigned', 'pe_evaluator2_assigned', 'pe_evaluator3_assigned',
        'pe_evaluator3_review', 'pe_hr_review_complete',
        'pe_discussion_scheduled', 'pe_discussion_done', 'pe_disposition',
        'pe_evaluator_override', 'pe_deliberation_override', 'pe_evaluator2_completed', 'pe_evaluator2_completed_evaluator1',
        'pe_discussion_requested', 'pe_deliberation_discussion_requested',
        'pe_deliberation_started', 'pe_deliberation_score_changed',
        'pe_deliberation_confirmed', 'pe_deliberation_discussion_done',
        'pe_evaluator3_completed', 'pe_pip_triggered', 'pe_regularization_triggered',
        'supervisor_rating_reminder', 'evaluator2_rating_reminder', 'evaluator3_rating_reminder',
        // SLA notifications
        'pe_sla_warning_self_rating', 'pe_sla_warning_supervisor_rating',
        'pe_sla_warning_evaluator2', 'pe_sla_warning_evaluator3',
        'pe_sla_warning_acknowledgment', 'pe_sla_warning_discussion',
        'pe_sla_breach_self_rating', 'pe_sla_breach_supervisor_rating',
        'pe_sla_breach_evaluator2', 'pe_sla_breach_evaluator3',
        'pe_sla_breach_acknowledgment', 'pe_sla_breach_discussion',
        // Onboarding survey reminders
        'survey_due_soon',
        // PIP / regularization
        'pip_triggered', 'pip_resolved', 'employee_regularized',
        // Training
        'training_assigned', 'training_expiry_warning',
        // Offboarding
        'offboarding_initiated', 'offboarding_completed',
        // Requests / inquiries
        'request_approved', 'request_denied', 'request_submitted', 'request_updated',
        'inquiry_received', 'new_inquiry',
        // Compliance
        'compliance_assigned', 'compliance_submission', 'compliance_reminder', 'compliance_next_cycle', 'compliance_review',
        // Announcements
        'announcement_posted',
        // Generic fallback
        'general',
      ],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    eventKey: { type: String, default: null, index: true },
  },
  { timestamps: true }
);

// Compound index for userId + isRead queries
notificationSchema.index({ userId: 1, isRead: 1 });

// TTL index - auto delete after 90 days
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 90 * 24 * 60 * 60 }
);

// Unique index for dedupe (only when eventKey is an actual string value)
notificationSchema.index(
  { userId: 1, eventKey: 1 },
  {
    unique: true,
    partialFilterExpression: { eventKey: { $type: 'string' } },
  }
);

export default mongoose.model('Notification', notificationSchema);
