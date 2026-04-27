import mongoose from 'mongoose';

const complianceSubmissionSchema = new mongoose.Schema(
  {
    complianceDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ComplianceDocument',
      required: true,
      index: true,
    },
    complianceAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ComplianceAssignment',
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

complianceSubmissionSchema.index({ complianceAssignmentId: 1 }, { unique: true });

const ComplianceSubmission = mongoose.model('ComplianceSubmission', complianceSubmissionSchema);

export default ComplianceSubmission;
