import dotenv from 'dotenv';
import mongoose from 'mongoose';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';
import User from '../modules/auth/user.model.js';
import { logger } from '../utils/logger.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from server directory
dotenv.config({ path: path.join(__dirname, '../../.env') });

/**
 * Migration: Fix leadership role for Carmela Calingasan's PE
 * 
 * This script sets isLeadershipRole: true for Carmela's PE record
 * to ensure proper scoring and display for leadership roles.
 * 
 * Run with: node server/src/migrations/fixLeadershipRoleForCarmela.js
 */

async function fixLeadershipRoleForCarmela() {
  try {
    logger.info('Starting leadership role fix for Carmela Calingasan...');

    // Connect to database if not already connected
    if (mongoose.connection.readyState === 0) {
      const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI or MONGO_URI environment variable not set');
      }
      await mongoose.connect(mongoUri);
      logger.info('Connected to MongoDB');
    }

    // Find Carmela's user record
    const carmela = await User.findOne({
      $or: [
        { 'personalInfo.givenName': 'Carmela' },
        { 'personalInfo.firstName': 'Carmela' },
        { email: 'carmela@madison88.com' }
      ]
    });

    if (!carmela) {
      logger.error('Carmela Calingasan not found in database');
      process.exit(1);
    }

    logger.info(`Found Carmela: ${carmela.personalInfo.givenName} ${carmela.personalInfo.lastName} (${carmela._id})`);
    logger.info(`Position: ${carmela.employmentInfo?.position || carmela.positionTitle}`);
    logger.info(`isEvaluator: ${carmela.isEvaluator}`);

    // Find Carmela's most recent PE
    const pe = await PerformanceEvaluation.findOne({ employeeId: carmela._id })
      .sort({ createdAt: -1 });

    if (!pe) {
      logger.error('No PE found for Carmela Calingasan');
      process.exit(1);
    }

    logger.info(`Found PE: ${pe._id}`);
    logger.info(`Current isLeadershipRole: ${pe.isLeadershipRole}`);
    logger.info(`Current classification: ${pe.classification}`);
    logger.info(`Current status: ${pe.status}`);

    // Check if Carmela should be a leadership role based on position
    const position = String(carmela.employmentInfo?.position || carmela.positionTitle || '').toLowerCase();
    const isLeadershipPosition = /supervisor|manager|director|vice president/.test(position);
    
    logger.info(`Position indicates leadership role: ${isLeadershipPosition}`);

    // Update the PE to set isLeadershipRole: true
    const result = await PerformanceEvaluation.updateOne(
      { _id: pe._id },
      { $set: { isLeadershipRole: true } }
    );

    if (result.modifiedCount === 0) {
      logger.warn('PE was not modified (isLeadershipRole may already be true)');
    } else {
      logger.info(`Successfully updated PE ${pe._id}: isLeadershipRole set to true`);
    }

    // Also update Carmela's user record to set isEvaluator: true if needed
    if (!carmela.isEvaluator && isLeadershipPosition) {
      logger.info('Setting isEvaluator: true for Carmela to prevent future issues...');
      await User.updateOne(
        { _id: carmela._id },
        { $set: { isEvaluator: true } }
      );
      logger.info('Successfully updated Carmela: isEvaluator set to true');
    } else if (carmela.isEvaluator) {
      logger.info('Carmela already has isEvaluator: true');
    }

    logger.info('Migration complete');

  } catch (error) {
    logger.error(`Migration failed: ${error.message}`);
    process.exit(1);
  } finally {
    // Close connection if we opened it
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      logger.info('Disconnected from MongoDB');
    }
  }
}

// Run the migration
fixLeadershipRoleForCarmela().then(() => {
  logger.info('Migration script completed');
  process.exit(0);
}).catch((err) => {
  logger.error(`Migration script failed: ${err.message}`);
  process.exit(1);
});
