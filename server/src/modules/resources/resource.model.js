import mongoose from 'mongoose';

/**
 * Resource Schema
 * Represents company resources (policies, forms, handbooks, memos, announcements) with access control
 */
const resourceSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: ['Policy', 'Form', 'Handbook', 'Memo', 'Announcement', 'Other'],
    },
    customCategory: {
      type: String,
      trim: true,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    fileUrl: {
      type: String,
      default: null,
    },
    fileName: {
      type: String,
      default: null,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lastUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    validUntil: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'expired', 'archived'],
      default: 'active',
      index: true,
    },
    visibleTo: {
      type: [String],
      enum: ['all', 'hr', 'admin', 'it', 'employee'],
      default: ['all'],
    },
  },
  { timestamps: true }
);

export const Resource = mongoose.model('Resource', resourceSchema);
export default Resource;
