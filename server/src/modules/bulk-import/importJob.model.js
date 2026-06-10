import mongoose from 'mongoose';

const importJobSchema = new mongoose.Schema(
  {
    jobId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['starting', 'running', 'completed', 'failed'],
      default: 'starting',
    },
    progress: {
      type: Number,
      default: 0,
    },
    message: {
      type: String,
      default: '',
    },
    bucket: {
      type: String,
      default: '',
    },
    startTime: {
      type: Date,
      default: Date.now,
    },
    results: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

importJobSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model('ImportJob', importJobSchema);
