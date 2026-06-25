/**
 * add-evaluator-fields.js
 * Madison 88 HRIS — Evaluator Assignment Migration
 *
 * PURPOSE: Add isEvaluator and evaluatorAssignment fields to all User documents.
 *          Idempotent — safe to re-run.
 *
 * USAGE:
 *   node server/src/scripts/migrations/add-evaluator-fields.js
 *
 * SAFETY RULES:
 *   - Only sets fields on documents that don't have them yet
 *   - Uses $exists: false guard for idempotency
 *   - No data loss or modification of existing fields
 */

'use strict';

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from server directory
dotenv.config({ path: join(__dirname, '../../../.env') });

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/madison88';

async function runMigration() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected successfully');

    // Import User model
    const { default: User } = await import('../../modules/auth/user.model.js');

    console.log('Running migration: Add isEvaluator and evaluatorAssignment fields...');

    // Safe, idempotent: only sets fields on documents that don't have them yet
    const result = await User.updateMany(
      { isEvaluator: { $exists: false } },
      {
        $set: {
          isEvaluator: false,
          'evaluatorAssignment.slot1': null,
          'evaluatorAssignment.slot2': null,
          'evaluatorAssignment.slot3': null,
        },
      }
    );

    console.log(`Migration complete. Matched: ${result.matchedCount}, Modified: ${result.modifiedCount}`);

    // Verification query
    const totalUsers = await User.countDocuments();
    const withField = await User.countDocuments({ isEvaluator: { $exists: true } });
    console.log(`Verification — Total users: ${totalUsers}, Users with isEvaluator field: ${withField}`);

  } catch (error) {
    console.error('Migration failed:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
    console.log('Connection closed');
  }
}

runMigration();
