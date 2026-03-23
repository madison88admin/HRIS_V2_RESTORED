import Setting from './settings.model.js';

const SINGLETON_KEY = 'app_settings_singleton';

const DEFAULT_SETTINGS = {
  singletonKey: SINGLETON_KEY,
  siteName: 'Madison 88 HRIS',
  contactEmail: 'info@madison88.com',
  officeAddress: '',
  officeHours: 'Monday to Friday, 9:00 AM to 6:00 PM',
  allowRegistration: true,
  maxUploadSizeMB: 10,
  notificationPreferences: {
    email: true,
    inApp: true,
    sms: false,
  },
};

/**
 * Fetch settings singleton document.
 * Creates defaults if missing.
 */
export const getSettings = async () => {
  let settings = await Setting.findOne({ singletonKey: SINGLETON_KEY }).lean();

  if (!settings) {
    settings = await Setting.create(DEFAULT_SETTINGS);
    return settings.toObject();
  }

  return settings;
};

/**
 * Update settings singleton and stamp updater.
 */
export const updateSettings = async (data, userId) => {
  const allowedFields = [
    'siteName',
    'contactEmail',
    'officeAddress',
    'officeHours',
    'allowRegistration',
    'maxUploadSizeMB',
    'notificationPreferences',
  ];

  const payload = allowedFields.reduce((acc, field) => {
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      acc[field] = data[field];
    }
    return acc;
  }, {});

  payload.updatedBy = userId;
  payload.updatedAt = new Date();

  const updated = await Setting.findOneAndUpdate(
    { singletonKey: SINGLETON_KEY },
    { $set: payload },
    {
      new: true,
      upsert: false,
      runValidators: true,
    }
  );

  // If document doesn't exist, create with defaults
  if (!updated) {
    const created = await Setting.create({ ...DEFAULT_SETTINGS, ...payload });
    return created.toObject();
  }

  return updated.toObject();
};
