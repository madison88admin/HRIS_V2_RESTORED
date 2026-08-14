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
 * Migration: Fix leadership role for the five confirmed legit leaders
 *
 * Confirmed via the isEvaluator audit (all five have isEvaluator: true and hold
 * real leadership positions that the old title-based detection missed):
 *   - chris@madison88.com  — Chief Financial Officer
 *   - polly@madison88.com  — President
 *   - byron@madison88.com  — Head of Product Development
 *   - rowena@madison88.com — Lead Sr. Quality Inspector
 *   - anita@madison88.com  — Lead Sr. Merchandiser
 *
 * Sets isLeadershipRole: true on ALL of their PE records so the Leadership KPI
 * applies to the current in-flight evaluations, not just future ones.
 * Deliberately excludes the three users still under validation
 * (april@, owen@, jpaloma@madison88.com).
 *
 * Run with: node server/src/migrations/fixLeadershipRoleForTheFive.js
 */

const TARGET_EMAILS = [
  'chris@madison88.com',
  'polly@madison88.com',
  'byron@madison88.com',
  'rowena@madison88.com',
  'anita@madison88.com',
];

async function fixLeadershipRoleForTheFive() {
  const results = [];
  try {
    logger.info('Starting leadership role fix for the five confirmed leaders...');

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
        results.push({ email, status: 'NOT FOUND' });
        continue;
      }

      // Ensure the evaluator flag is set (idempotent; all five already have it)
      if (user.isEvaluator !== true) {
        await User.updateOne({ _id: user._id }, { $set: { isEvaluator: true } });
        logger.info(`Set isEvaluator: true for ${email}`);
      }

      // Fix ALL PEs for this user
      const pes = await PerformanceEvaluation.find({ employeeId: user._id }).select('_id status isLeadershipRole totalScore');
      let updated = 0;
      let skipped = 0;
      for (const pe of pes) {
        if (pe.isLeadershipRole === true) {
          skipped += 1;
          continue;
        }
        await PerformanceEvaluation.updateOne(
          { _id: pe._id },
          { $set: { isLeadershipRole: true } }
        );
        updated += 1;
        logger.info(`  PE ${pe._id} (${pe.status}): isLeadershipRole false -> true`);
      }

      results.push({ email, pes: pes.length, updated, skipped, status: 'OK' });
      logger.info(`User ${email}: ${pes.length} PE(s), ${updated} updated, ${skipped} already correct`);
    }

    logger.info('=== Summary ===');
    for (const r of results) {
      logger.info(`  ${r.email}: ${r.status}${r.pes !== undefined ? ` | PEs: ${r.pes} | updated: ${r.updated} | already-correct: ${r.skipped}` : ''}`);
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
fixLeadershipRoleForTheFive().then(() => {
  logger.info('Migration script completed');
  process.exit(0);
}).catch((err) => {
  logger.error(`Migration script failed: ${err.message}`);
  process.exit(1);
});
