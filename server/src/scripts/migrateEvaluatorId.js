/**
 * migrateEvaluatorId.js
 * Madison 88 HRIS — Performance Evaluation Field Migration
 *
 * PURPOSE:
 *   Migrate legacy `evaluatorId` field to the multi-evaluator schema:
 *     - evaluatorId  →  evaluator1Id
 *     - evaluatorCount is set to 1
 *     - evaluatorId  is unset (removed)
 *
 * IDEMPOTENCY:
 *   The filter `{ evaluatorId: { $exists: true } }` means only records
 *   that still carry the old field are processed. Records already migrated
 *   (have evaluator1Id, no evaluatorId) are untouched.
 *
 * USAGE:
 *   node server/src/scripts/migrateEvaluatorId.js
 *
 * ENVIRONMENT:
 *   MONGO_URI or MONGODB_URI — MongoDB connection string (required)
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Get the directory of this file
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from the server root (two levels up from scripts)
dotenv.config({ path: path.join(__dirname, '../../.env') });

const COLLECTION = 'performanceevaluations';

/**
 * Run the evaluatorId → evaluator1Id migration.
 *
 * @param {string} [mongoUri] - Optional override for the MongoDB URI.
 *                              Defaults to process.env.MONGO_URI or process.env.MONGODB_URI.
 * @returns {Promise<{ matchedCount: number, modifiedCount: number, startedAt: Date, finishedAt: Date }>}
 */
export async function runMigration(mongoUri) {
  const uri = mongoUri || process.env.MONGO_URI || process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      'MongoDB URI is not set. Provide MONGO_URI or MONGODB_URI in the environment or pass it as an argument.'
    );
  }

  const startedAt = new Date();
  console.log(`[migrateEvaluatorId] Started at ${startedAt.toISOString()}`);

  // Check if already connected
  let needsDisconnect = false;
  if (mongoose.connection.readyState === 0) {
    // Not connected, need to connect
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    needsDisconnect = true;
    console.log('[migrateEvaluatorId] Connected to MongoDB');
  } else {
    console.log('[migrateEvaluatorId] Using existing MongoDB connection');
  }

  try {
    const db = mongoose.connection.db;

    const result = await db.collection(COLLECTION).updateMany(
      // Filter: only records that still have the legacy field
      { evaluatorId: { $exists: true } },
      // Aggregation pipeline update (requires MongoDB 4.2+):
      //   1. Copy evaluatorId → evaluator1Id, set evaluatorCount = 1
      //   2. Remove the old evaluatorId field
      [
        { $set: { evaluator1Id: '$evaluatorId', evaluatorCount: 1 } },
        { $unset: 'evaluatorId' },
      ]
    );

    const finishedAt = new Date();
    const durationMs = finishedAt - startedAt;

    console.log(`[migrateEvaluatorId] Records matched  : ${result.matchedCount}`);
    console.log(`[migrateEvaluatorId] Records modified : ${result.modifiedCount}`);
    console.log(`[migrateEvaluatorId] Finished at ${finishedAt.toISOString()} (${durationMs}ms)`);

    return {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      startedAt,
      finishedAt,
    };
  } finally {
    if (needsDisconnect) {
      await mongoose.disconnect();
      console.log('[migrateEvaluatorId] Disconnected from MongoDB');
    }
  }
}

// ─── Main execution block ─────────────────────────────────────────────────────
// Runs only when the script is invoked directly (not imported as a module).
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('migrateEvaluatorId.js') ||
    process.argv[1].endsWith('migrateEvaluatorId'));

if (isMain) {
  runMigration()
    .then(({ matchedCount, modifiedCount }) => {
      if (matchedCount === 0) {
        console.log('[migrateEvaluatorId] Nothing to migrate — all records are already up to date.');
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error(`[migrateEvaluatorId] Migration failed: ${err.message}`);
      process.exit(1);
    });
}
