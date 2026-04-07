/**
 * One-time job status repair based on hired applicants.
 *
 * Usage:
 *   node server/src/scripts/syncJobFillAndStatus.js
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import Applicant from '../../modules/applications/applicant.model.js';
import Job from '../../modules/jobs/job.model.js';
import { connectDB, disconnectDB } from '../../config/db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../.env') });

async function run() {
  try {
    await connectDB();

    const jobs = await Job.find({}).select('_id title status slots').lean();

    if (jobs.length === 0) {
      console.log('No jobs found. Nothing to sync.');
      await disconnectDB();
      process.exit(0);
    }

    const hiredByJob = await Applicant.aggregate([
      {
        $match: {
          $or: [{ stage: 'hired' }, { status: 'hired' }],
        },
      },
      {
        $group: {
          _id: '$jobId',
          hiredCount: { $sum: 1 },
        },
      },
    ]);

    const hiredMap = new Map(
      hiredByJob.map((entry) => [String(entry._id), Number(entry.hiredCount) || 0])
    );

    let updatedCount = 0;
    let autoClosedCount = 0;

    for (const job of jobs) {
      const totalSlots = Number(job.slots) || 0;
      const hiredCount = hiredMap.get(String(job._id)) || 0;
      const shouldClose = totalSlots > 0 && hiredCount >= totalSlots;

      const update = {
        slotsFilled: hiredCount,
      };

      if (shouldClose && job.status !== 'closed') {
        update.status = 'closed';
        update.closedAt = new Date();
        autoClosedCount += 1;
      }

      await Job.findByIdAndUpdate(job._id, update, { new: false });
      updatedCount += 1;

      if (job.title === 'Senior Developer') {
        console.log(
          `[Senior Developer] hiredCount=${hiredCount}, slots=${totalSlots}, shouldClose=${shouldClose}`
        );
      }
    }

    console.log(`Synced ${updatedCount} job(s).`);
    console.log(`Auto-closed ${autoClosedCount} job(s) that reached capacity.`);

    await disconnectDB();
    process.exit(0);
  } catch (error) {
    console.error(`syncJobFillAndStatus failed: ${error.message}`);
    try {
      await disconnectDB();
    } catch {
      // no-op
    }
    process.exit(1);
  }
}

run();
