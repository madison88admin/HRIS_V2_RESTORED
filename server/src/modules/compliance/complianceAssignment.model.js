import mongoose from 'mongoose';

const complianceAssignmentSchema = new mongoose.Schema(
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
    dueDate: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'compliant', 'rejected'],
      default: 'pending',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

complianceAssignmentSchema.index({ complianceDocumentId: 1, employeeId: 1 }, { unique: true });

const ComplianceAssignment = mongoose.model('ComplianceAssignment', complianceAssignmentSchema);

export default ComplianceAssignment;
