import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory job tracking (in production, use Redis or database)
const activeJobs = new Map();

export const bulkImportController = async (req, res, next) => {
  try {
    const { bucket } = req.body;
    const csvFile = req.file;

    if (!csvFile) {
      return res.status(400).json({ error: 'CSV file is required' });
    }

    if (!['a', 'b'].includes(bucket)) {
      return res.status(400).json({ error: 'Bucket must be "a" (create) or "b" (patch)' });
    }

    // Generate unique job ID
    const jobId = `bulk-import-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Store job info
    activeJobs.set(jobId, {
      status: 'starting',
      progress: 0,
      message: 'Initializing import...',
      startTime: new Date(),
      bucket,
      csvPath: csvFile.path,
    });

    // Start background processing
    processBulkImport(jobId, bucket, csvFile.path, req.body.dryRun === 'true');

    res.json({
      success: true,
      jobId,
      message: 'Bulk import started. Check progress with the job ID.',
    });

  } catch (error) {
    next(error);
  }
};

export const bulkImportProgressController = async (req, res, next) => {
  try {
    const { jobId } = req.params;

    const job = activeJobs.get(jobId);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    res.json({
      jobId,
      status: job.status,
      progress: job.progress,
      message: job.message,
      results: job.results,
      error: job.error,
      startTime: job.startTime,
    });

  } catch (error) {
    next(error);
  }
};

async function processBulkImport(jobId, bucket, csvPath, isDryRun) {
  const job = activeJobs.get(jobId);
  if (!job) return;

  try {
    job.status = 'running';
    job.message = 'Starting migration script...';

    // Path to migration script
    const scriptPath = path.resolve(__dirname, '../../scripts/migrate-legacy-employees.js');

    // Prepare arguments
    const args = [
      scriptPath,
      // The migration script parses flags as: --input <csv>, --bucket <a|b>, etc.
      '--input', csvPath,
      '--bucket', bucket,
    ];

    if (isDryRun) {
      args.push('--dry-run');
    } else {
      args.push('--apply');
    }

    // Spawn the migration script
    const child = spawn('node', args, {
      cwd: path.resolve(__dirname, '../../'),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => {
      stdout += data.toString();
      // Update progress based on output
      updateProgressFromOutput(job, stdout);
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
      console.error(`Migration stderr: ${data}`);
    });

    child.on('close', (code) => {
      if (code === 0) {
        job.status = 'completed';
        job.progress = 100;
        job.message = 'Migration completed successfully';
        job.results = parseMigrationSummary(stdout);
      } else {
        job.status = 'failed';
        job.error = `Migration failed with exit code ${code}. Stderr: ${stderr}`;
        console.error(`Migration failed: ${stderr}`);
      }

      // Clean up uploaded file
      try {
        fs.unlinkSync(csvPath);
      } catch (err) {
        console.warn('Failed to clean up uploaded file:', err);
      }

      // Clean up job after some time
      setTimeout(() => {
        activeJobs.delete(jobId);
      }, 3600000); // Keep for 1 hour
    });

    child.on('error', (error) => {
      job.status = 'failed';
      job.error = `Failed to start migration: ${error.message}`;
      console.error('Child process error:', error);
    });

  } catch (error) {
    job.status = 'failed';
    job.error = `Processing error: ${error.message}`;
    console.error('Process bulk import error:', error);
  }
}

function updateProgressFromOutput(job, stdout) {
  // Parse progress from script output
  const lines = stdout.split('\n');
  const lastLine = lines[lines.length - 1];

  if (lastLine.includes('Batch')) {
    const match = lastLine.match(/Batch (\d+) .*rows (\d+)–(\d+)/);
    if (match) {
      const batchNum = parseInt(match[1]);
      job.progress = Math.min(20 + (batchNum * 5), 90); // Rough progress estimate
      job.message = `Processing batch ${batchNum}...`;
    }
  } else if (lastLine.includes('✓ Created user') || lastLine.includes('✓ Patched user')) {
    job.message = 'Creating/updating user accounts...';
  } else if (lastLine.includes('✉  Invite sent')) {
    job.message = 'Sending invite emails...';
  } else if (lastLine.includes('Migration complete')) {
    job.progress = 95;
    job.message = 'Finalizing...';
  }
}

function parseMigrationSummary(stdout) {
  const summary = {
    created: 0,
    patched: 0,
    skipped: 0,
    emailsQueued: 0,
    errors: 0,
  };

  const createdMatch = stdout.match(/Created\s+:\s+(\d+)/);
  const patchedMatch = stdout.match(/Patched\s+:\s+(\d+)/);
  const skippedMatch = stdout.match(/Skipped\s+:\s+(\d+)/);
  const emailsMatch = stdout.match(/Emails\s+:\s+(\d+)/);
  const errorsMatch = stdout.match(/Errors\s+:\s+(\d+)/);

  if (createdMatch) summary.created = parseInt(createdMatch[1], 10) || 0;
  if (patchedMatch) summary.patched = parseInt(patchedMatch[1], 10) || 0;
  if (skippedMatch) summary.skipped = parseInt(skippedMatch[1], 10) || 0;
  if (emailsMatch) summary.emailsQueued = parseInt(emailsMatch[1], 10) || 0;
  if (errorsMatch) summary.errors = parseInt(errorsMatch[1], 10) || 0;

  return summary;
}