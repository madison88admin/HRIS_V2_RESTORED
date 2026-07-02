/**
 * Backfill missing closingDate for active jobs.
 *
 * Usage:
 *   node server/src/scripts/backfillJobClosingDates.js
 *   node server/src/scripts/backfillJobClosingDates.js --days=7
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import Job from '../../modules/jobs/job.model.js';
import { connectDB, disconnectDB } from '../../config/db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../.env') });

function getDaysArg() {
  const arg = process.argv.find((entry) => entry.startsWith('--days='));
  if (!arg) return 7;

  const value = Number(arg.split('=')[1]);
  if (!Number.isFinite(value) || value < 1) return 7;
  return Math.floor(value);
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

async function run() {
  const days = getDaysArg();

  try {
    await connectDB();

    const jobs = await Job.find({
      status: 'active',
      $or: [{ closingDate: { $exists: false } }, { closingDate: null }],
    }).select('_id title createdAt closingDate status');

    if (jobs.length === 0) {
      console.log('No active jobs need closingDate backfill.');
      await disconnectDB();
      process.exit(0);
    }

    const operations = jobs.map((job) => ({
      updateOne: {
        filter: { _id: job._id },
        update: {
          $set: {
            closingDate: addDays(job.createdAt || new Date(), days),
          },
        },
      },
    }));

    const result = await Job.bulkWrite(operations);

    console.log(`Backfill complete. Updated ${result.modifiedCount} active job(s).`);
    console.log(`Each closingDate was set to createdAt + ${days} day(s).`);

    await disconnectDB();
    process.exit(0);
  } catch (error) {
    console.error(`Backfill failed: ${error.message}`);
    try {
      await disconnectDB();
    } catch {
      // no-op
    }
    process.exit(1);
  }
}

run();
