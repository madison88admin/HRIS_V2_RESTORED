import dotenv from 'dotenv';
import mongoose from 'mongoose';
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js';
import { logger } from '../utils/logger.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from server directory
dotenv.config({ path: path.join(__dirname, '../../.env') });

/**
 * Migration: Recalculate SLA due dates skipping weekends
 * 
 * This script updates all existing PEs to skip weekends
 * while preserving the original time (e.g., 9:50 AM).
 * 
 * Run with: node server/src/migrations/recalculateSLADueDates.js
 */

const SLA_HOURS = {
  SELF_RATING: 24,
  SUPERVISOR_RATING: 72,
  EVALUATOR2: 48,
  EVALUATOR3: 48
};

const isWeekend = (date) => {
  const dayOfWeek = date.getDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
};

const calculateSLADueDate = (startDate, slaHours) => {
  if (!startDate) return null;
  
  const fullDays = Math.floor(slaHours / 24);
  const remainingHours = slaHours % 24;
  
  let current = new Date(startDate);
  const originalHour = startDate.getHours();
  const originalMinute = startDate.getMinutes();

  // If start date is on weekend, move to next business day first
  if (isWeekend(current)) {
    while (isWeekend(current)) {
      current = new Date(current);
      current.setDate(current.getDate() + 1);
      current.setHours(originalHour, originalMinute, 0, 0);
    }
  }

  // Count business days for full days
  let businessDaysCounted = 0;
  while (businessDaysCounted < fullDays) {
    current = new Date(current);
    current.setDate(current.getDate() + 1);
    current.setHours(originalHour, originalMinute, 0, 0);

    if (!isWeekend(current)) {
      businessDaysCounted++;
    }
  }

  // Add remaining hours to the last business day
  if (remainingHours > 0) {
    current = new Date(current.getTime() + remainingHours * 60 * 60 * 1000);
  }

  return current;
};

async function recalculateSLADueDates() {
  try {
    logger.info('Starting SLA due date recalculation migration...');

    // Connect to database if not already connected
    if (mongoose.connection.readyState === 0) {
      const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI or MONGO_URI environment variable not set');
      }
      await mongoose.connect(mongoUri);
      logger.info('Connected to MongoDB');
    }

    // Find all PEs that have SLA start dates
    const pes = await PerformanceEvaluation.find({
      $or: [
        { slaStartSelfRating: { $exists: true, $ne: null } },
        { slaStartSupervisorRating: { $exists: true, $ne: null } },
        { slaStartEvaluator2: { $exists: true, $ne: null } },
        { slaStartEvaluator3: { $exists: true, $ne: null } }
      ]
    });

    logger.info(`Found ${pes.length} PEs with SLA data to recalculate`);

    let updatedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const pe of pes) {
      try {
        let needsUpdate = false;

        // Recalculate self-rating SLA
        if (pe.slaStartSelfRating) {
          const newDueDate = calculateSLADueDate(pe.slaStartSelfRating, SLA_HOURS.SELF_RATING);
          if (newDueDate && pe.slaDueSelfRating?.getTime() !== newDueDate.getTime()) {
            pe.slaDueSelfRating = newDueDate;
            needsUpdate = true;
          }
        }

        // Recalculate supervisor-rating SLA
        if (pe.slaStartSupervisorRating) {
          const newDueDate = calculateSLADueDate(pe.slaStartSupervisorRating, SLA_HOURS.SUPERVISOR_RATING);
          if (newDueDate && pe.slaDueSupervisorRating?.getTime() !== newDueDate.getTime()) {
            pe.slaDueSupervisorRating = newDueDate;
            needsUpdate = true;
          }
        }

        // Recalculate evaluator2 SLA
        if (pe.slaStartEvaluator2) {
          const newDueDate = calculateSLADueDate(pe.slaStartEvaluator2, SLA_HOURS.EVALUATOR2);
          if (newDueDate && pe.slaDueEvaluator2?.getTime() !== newDueDate.getTime()) {
            pe.slaDueEvaluator2 = newDueDate;
            needsUpdate = true;
          }
        }

        // Recalculate evaluator3 SLA
        if (pe.slaStartEvaluator3) {
          const newDueDate = calculateSLADueDate(pe.slaStartEvaluator3, SLA_HOURS.EVALUATOR3);
          if (newDueDate && pe.slaDueEvaluator3?.getTime() !== newDueDate.getTime()) {
            pe.slaDueEvaluator3 = newDueDate;
            needsUpdate = true;
          }
        }

        if (needsUpdate) {
          await pe.save();
          updatedCount++;
          logger.info(`Updated PE ${pe._id} - ${pe.evaluationType} for employee ${pe.employeeId}`);
        } else {
          skippedCount++;
        }
      } catch (err) {
        errorCount++;
        logger.error(`Failed to update PE ${pe._id}: ${err.message}`);
      }
    }

    logger.info(`Migration complete:`);
    logger.info(`  - Updated: ${updatedCount} PEs`);
    logger.info(`  - Skipped: ${skippedCount} PEs (no change needed)`);
    logger.info(`  - Errors: ${errorCount} PEs`);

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
recalculateSLADueDates().then(() => {
  logger.info('Migration script completed');
  process.exit(0);
}).catch((err) => {
  logger.error(`Migration script failed: ${err.message}`);
  process.exit(1);
});
