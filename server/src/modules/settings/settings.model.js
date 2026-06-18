import mongoose from 'mongoose';

/**
 * Global application settings (singleton).
 */
const settingsSchema = new mongoose.Schema(
  {
    /**
     * Singleton lock key to guarantee one document only.
     */
    singletonKey: {
      type: String,
      default: 'app_settings_singleton',
      unique: true,
      immutable: true,
      index: true,
    },

    /**
     * Display name of the site/system.
     */
    siteName: {
      type: String,
      trim: true,
      default: 'Madison 88 HRIS',
    },

    /**
     * Public contact email shown in settings.
     */
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: 'info@madison88.com',
    },

    /**
     * Office address text.
     */
    officeAddress: {
      type: String,
      trim: true,
      default: '',
    },

    /**
     * Office hours text.
     */
    officeHours: {
      type: String,
      trim: true,
      default: 'Monday to Friday, 9:00 AM to 6:00 PM',
    },

    /**
     * Toggle public account registration.
     */
    allowRegistration: {
      type: Boolean,
      default: true,
    },

    /**
     * Max upload file size in MB.
     */
    maxUploadSizeMB: {
      type: Number,
      min: 1,
      max: 100,
      default: 10,
    },

    /**
     * Performance reminder interval in hours for evaluator review phases.
     */
    performanceReminderIntervalHours: {
      type: Number,
      min: 1,
      max: 168,
      default: 48,
    },

    /**
     * Notification channel preferences.
     */
    notificationPreferences: {
      type: mongoose.Schema.Types.Mixed,
      default: {
        email: true,
        inApp: true,
        sms: false,
      },
    },

    /**
     * User who last updated settings.
     */
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    /**
     * Last settings update timestamp.
     */
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
    timestamps: false,
  }
);

export default mongoose.model('Setting', settingsSchema);
