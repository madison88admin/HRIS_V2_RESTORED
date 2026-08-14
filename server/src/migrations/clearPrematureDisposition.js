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
 * Migration: Clear premature disposition values
 * 
 * This script clears disposition values that were set too early
 * during rating phases (supervisor-rating, evaluator2-review, evaluator3-review).
 * Disposition should only be set at the final stage:
 * - Regular employees: after deliberation confirmation
 * - Non-Regular employees: after acknowledgment
 * 
 * Run with: node server/src/migrations/clearPrematureDisposition.js
 */

async function clearPrematureDisposition() {
  try {
    logger.info('Starting premature disposition cleanup migration...');

    // Connect to database if not already connected
    if (mongoose.connection.readyState === 0) {
      const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI or MONGO_URI environment variable not set');
      }
      await mongoose.connect(mongoUri);
      logger.info('Connected to MongoDB');
    }

    // Find PEs with disposition set but NOT in final statuses
    // These are the PEs with premature disposition values
    const prematurePEs = await PerformanceEvaluation.find({
      disposition: { $in: ['pass', 'fail', 'next-pe', 'regularize'] },
      status: { $nin: ['acknowledged', 'completed', 'deliberation'] }
    });

    logger.info(`Found ${prematurePEs.length} PEs with premature disposition values`);

    if (prematurePEs.length === 0) {
      logger.info('No PEs with premature disposition found. Migration complete.');
      return;
    }

    // Log the PEs that will be updated for audit trail
    logger.info('PEs to be updated:');
    for (const pe of prematurePEs) {
      logger.info(`  - PE ID: ${pe._id}, Status: ${pe.status}, Disposition: ${pe.disposition}, Employee: ${pe.employeeId}`);
    }

    // Clear disposition for these PEs
    const result = await PerformanceEvaluation.updateMany(
      {
        disposition: { $in: ['pass', 'fail', 'next-pe', 'regularize'] },
        status: { $nin: ['acknowledged', 'completed', 'deliberation'] }
      },
      { $unset: { disposition: "" } }
    );

    logger.info(`Migration complete:`);
    logger.info(`  - Cleared disposition from ${result.modifiedCount} PEs`);
    logger.info(`  - Statuses affected: draft, self-rating, supervisor-rating, evaluator2-review, evaluator3-review, under-review`);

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
clearPrematureDisposition().then(() => {
  logger.info('Migration script completed');
  process.exit(0);
}).catch((err) => {
  logger.error(`Migration script failed: ${err.message}`);
  process.exit(1);
});
