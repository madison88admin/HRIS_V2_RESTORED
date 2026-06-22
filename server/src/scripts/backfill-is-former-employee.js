import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from server root (3 levels up from src/scripts/)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { connectDB } from '../config/db.js';
import User from '../modules/auth/user.model.js';

/**
 * Backfill isFormerEmployee field for existing users
 * 
 * This script adds isFormerEmployee: false to all user documents
 * that don't have this field yet. This ensures existing documents
 * have the field with the correct default value.
 */

async function backfillIsFormerEmployee() {
  try {
    console.log('Connecting to MongoDB...');
    await connectDB();
    console.log('Connected successfully');

    console.log('Backfilling isFormerEmployee field...');
    const result = await User.updateMany(
      { isFormerEmployee: { $exists: false } },
      { $set: { isFormerEmployee: false } }
    );

    console.log(`✓ Matched ${result.matchedCount} documents`);
    console.log(`✓ Updated ${result.modifiedCount} documents`);
    console.log('\nBackfill completed successfully');

    process.exit(0);
  } catch (error) {
    console.error('Backfill failed:', error);
    process.exit(1);
  }
}

backfillIsFormerEmployee();
