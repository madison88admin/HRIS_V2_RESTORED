import mongoose from 'mongoose';

const jobSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    department: {
      type: String,
      required: true,
    },
    slots: {
      type: Number,
      default: 1,
    },
    slotsFilled: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['draft', 'active', 'paused', 'closed'],
      default: 'draft',
    },
    description: String,
    requirements: [String],
    country: {
      type: String,
      default: 'PH',
    },
    closingDate: {
      type: Date,
      default: null,
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    closedAt: Date,
  },
  { timestamps: true }
);

export default mongoose.model('Job', jobSchema);
