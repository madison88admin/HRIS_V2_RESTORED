import mongoose from 'mongoose';

const assignedToValidator = (value) => {
  if (value === 'all') return true;
  if (!Array.isArray(value)) return false;
  return value.every((id) => mongoose.Types.ObjectId.isValid(id));
};

const complianceDocumentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    isRecurring: {
      type: Boolean,
      default: false,
    },
    recurrenceMonths: {
      type: Number,
      default: 0,
      min: 0,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: 'all',
      validate: {
        validator: assignedToValidator,
        message: 'assignedTo must be "all" or an array of employee IDs',
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

const complianceSubmissionSchema = new mongoose.Schema(
  {
    complianceDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ComplianceDocument',
      required: true,
      index: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fileUrl: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'compliant', 'rejected'],
      default: 'pending',
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    submittedAt: Date,
    reviewedAt: Date,
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    nextDueDate: Date,
  },
  { timestamps: true }
);

complianceSubmissionSchema.index({ complianceDocumentId: 1, employeeId: 1 }, { unique: true });

export const ComplianceDocument = mongoose.model('ComplianceDocument', complianceDocumentSchema);
export const ComplianceSubmission = mongoose.model('ComplianceSubmission', complianceSubmissionSchema);
