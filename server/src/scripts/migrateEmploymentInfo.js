// migrateEmploymentInfo.js
// Script to migrate legacy employment fields into canonical employmentInfo

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from '../modules/auth/user.model.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function migrateEmploymentInfo() {
  if (!MONGO_URI) {
    console.error('Missing MONGO_URI in environment');
    process.exit(1);
  }
  await mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });

  const users = await User.find({
    role: { $in: ['employee', 'hr'] },
    $or: [
      { 'employmentInfo.department': { $exists: false } },
      { 'employmentInfo.department': { $in: [null, ''] } },
      { 'employmentInfo.position': { $exists: false } },
      { 'employmentInfo.position': { $in: [null, ''] } },
      { 'employmentInfo.classification': { $exists: false } },
      { 'employmentInfo.classification': { $in: [null, ''] } },
      { 'employmentInfo.hireDate': { $exists: false } },
      { 'employmentInfo.hireDate': null },
    ],
  });

  let updated = 0;
  for (const user of users) {
    user.employmentInfo = user.employmentInfo || {};
    if (user.department && !user.employmentInfo.department) {
      user.employmentInfo.department = user.department;
    }
    if (user.positionTitle && !user.employmentInfo.position) {
      user.employmentInfo.position = user.positionTitle;
    }
    if (user.classification && !user.employmentInfo.classification) {
      user.employmentInfo.classification = user.classification;
    }
    if (user.dateOfEmployment && !user.employmentInfo.hireDate) {
      user.employmentInfo.hireDate = user.dateOfEmployment;
    }
    await user.save();
    updated++;
  }

  console.log(`Migrated ${updated} users to employmentInfo.`);
  await mongoose.disconnect();
}

migrateEmploymentInfo().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
