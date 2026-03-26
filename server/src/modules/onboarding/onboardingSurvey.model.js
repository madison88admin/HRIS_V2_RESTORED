import mongoose from 'mongoose';

const onboardingSurveySchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    surveyType: {
      type: String,
      enum: ['pre-joining', 'week-1', '30-day', '90-day', '120-day'],
      required: true,
      index: true,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    rating: {
      type: Number,
      min: 1,
      max: 5,
    },
    responses: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

onboardingSurveySchema.index({ employeeId: 1, surveyType: 1 }, { unique: true });

export default mongoose.model('OnboardingSurvey', onboardingSurveySchema);
