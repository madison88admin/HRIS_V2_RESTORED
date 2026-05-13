import mongoose from 'mongoose';

const logSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    userEmail: { type: String, default: 'system' },
    userRole: { type: String, default: 'system' },
    action: {
      type: String,
      required: true,
      enum: [
        'CREATE', 'UPDATE', 'DELETE', 'VIEW',
        'LOGIN', 'LOGOUT',
        'STAGE_CHANGE', 'HIRE', 'TERMINATE', 'DEACTIVATE', 'ACTIVATE', 'STATUS_CHANGE',
        'NOTE_ADDED', 'UPLOAD',
        'EXPORT', 'GENERATE',
      ],
    },
    resource: { type: String, required: true },
    resourceId: { type: String, default: null },
    details: { type: String, default: '' },
    ip: { type: String, default: '' },
  },
  { timestamps: true }
);

logSchema.index({ createdAt: -1 });
logSchema.index({ resource: 1 });
logSchema.index({ userId: 1 });

export default mongoose.model('Log', logSchema);
