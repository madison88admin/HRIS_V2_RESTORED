import mongoose from 'mongoose';

/**
 * Public inquiry submitted from contact channels.
 */
const inquirySchema = new mongoose.Schema(
  {
    /**
     * Sender full name.
     * Sensitivity: Low
     */
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    /**
     * Sender email address for reply.
     * Sensitivity: Medium (PII)
     */
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    /**
     * Inquiry subject/title.
     * Sensitivity: Low
     */
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    /**
     * Inquiry message body.
     * Sensitivity: Medium (user-provided content)
     */
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    /**
     * Processing status of inquiry.
     * Sensitivity: Internal
     */
    status: {
      type: String,
      enum: ['unread', 'read', 'archived'],
      default: 'unread',
      index: true,
    },
    /**
     * Creation timestamp.
     * Sensitivity: Internal metadata
     */
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

export default mongoose.model('Inquiry', inquirySchema);
