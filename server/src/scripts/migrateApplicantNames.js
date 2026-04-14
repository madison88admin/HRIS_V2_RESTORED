import mongoose from 'mongoose';
import Applicant from '../modules/applications/applicant.model.js';
import { logger } from '../utils/logger.js';

/**
 * Migration: Fix applicant fullNames that are email addresses
 * Extracts a readable name from the email or user profile
 */

const migrateApplicantNames = async () => {
  try {
    // Connect to MongoDB
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hris';
    await mongoose.connect(mongoUri);
    logger.info('Connected to MongoDB');

    // Find applicants with email as fullName or empty fullName
    const applicants = await Applicant.find();
    
    let updatedCount = 0;

    for (const applicant of applicants) {
      // Check if fullName is an email or empty
      const isEmailAsName = applicant.fullName && applicant.fullName.includes('@');
      const isEmpty = !applicant.fullName || applicant.fullName.trim() === '';

      if (isEmailAsName || isEmpty) {
        // Extract better name from email
        const emailParts = applicant.email.split('@')[0];
        const betterName = emailParts
          .split(/[._-]/)
          .map(part => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');

        // Update the applicant
        await Applicant.findByIdAndUpdate(
          applicant._id,
          { fullName: betterName },
          { new: true }
        );

        logger.info(`Updated applicant ${applicant._id}: "${applicant.fullName || '(empty)'}" → "${betterName}"`);
        updatedCount++;
      }
    }

    logger.info(`Migration complete: Updated ${updatedCount} applicant(s)`);
    process.exit(0);
  } catch (error) {
    logger.error(`Migration failed: ${error.message}`);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
};

migrateApplicantNames();
