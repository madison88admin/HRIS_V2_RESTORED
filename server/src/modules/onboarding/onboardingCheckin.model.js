import mongoose from 'mongoose';

const onboardingCheckinSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    week: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
    },
    notes: {
      type: String,
      default: '',
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

onboardingCheckinSchema.index({ employeeId: 1, week: 1 }, { unique: true });

export default mongoose.model('OnboardingCheckin', onboardingCheckinSchema);
