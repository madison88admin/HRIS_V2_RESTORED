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
 * Migration: set explicit isLeadershipRole: false overrides for evaluators who
 * are NOT leaders (rank & file). Without the override, PE creation derives
 * isLeadershipRole from isEvaluator, which would wrongly grant these users the
 * Leadership KPI on their own PE. The override keeps their evaluator
 * assignments intact while pinning their own PEs to standard 8-factor scoring.
 *
 * Confirmed non-leader evaluators (audited against leadership title keywords):
 *   - april@madison88.com — Supply Chain Coordinator (Purchasing), evaluates meann@
 *   - diane@madison88.com — HR and Admin Specialist, in the evaluator pool
 *
 * Run with: node server/src/migrations/setLeadershipOverridesForNonLeaderEvaluators.js
 */

const TARGET_EMAILS = [
  'april@madison88.com',
  'diane@madison88.com',
];

async function setLeadershipOverrides() {
  try {
    logger.info('Starting leadership overrides for non-leader evaluators...');

    if (mongoose.connection.readyState === 0) {
      const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI or MONGO_URI environment variable not set');
      }
      await mongoose.connect(mongoUri);
      logger.info('Connected to MongoDB');
    }

    for (const email of TARGET_EMAILS) {
      const user = await User.findOne({ email: { $regex: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } });
      if (!user) {
        logger.warn(`User not found for email: ${email}`);
        continue;
      }

      if (user.isLeadershipRole === false) {
        logger.info(`${email}: override already false — nothing to do`);
      } else {
        await User.updateOne({ _id: user._id }, { $set: { isLeadershipRole: false } });
        logger.info(`${email}: set isLeadershipRole: false on user record`);
      }
      logger.info(`  isEvaluator stays: ${user.isEvaluator === true} (kept — assigned evaluator)`);

      // Ensure their in-flight PEs (if any) also stay non-leadership
      const pes = await PerformanceEvaluation.find({ employeeId: user._id }).select('_id status isLeadershipRole');
      let corrected = 0;
      for (const pe of pes) {
        if (pe.isLeadershipRole !== false) {
          await PerformanceEvaluation.updateOne({ _id: pe._id }, { $set: { isLeadershipRole: false } });
          corrected += 1;
          logger.info(`  PE ${pe._id} (${pe.status}): isLeadershipRole -> false`);
        }
      }
      logger.info(`  PEs checked: ${pes.length}, corrected: ${corrected}`);
    }

    logger.info('Migration complete');

  } catch (error) {
    logger.error(`Migration failed: ${error.message}`);
    process.exit(1);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      logger.info('Disconnected from MongoDB');
    }
  }
}

// Run the migration
setLeadershipOverrides().then(() => {
  logger.info('Migration script completed');
  process.exit(0);
}).catch((err) => {
  logger.error(`Migration script failed: ${err.message}`);
  process.exit(1);
});
