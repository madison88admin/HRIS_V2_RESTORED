import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';
import ImportJob from './importJob.model.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const bulkImportController = async (req, res, next) => {
  try {
    const { bucket } = req.body;
    const csvFile = req.file;

    if (!csvFile) {
      return res.status(400).json({ error: 'CSV or XLSX file is required' });
    }

    if (!['a', 'b'].includes(bucket)) {
      return res.status(400).json({ error: 'Bucket must be "a" (create) or "b" (patch)' });
    }

    let inputPath = csvFile.path;
    const cleanupPaths = [csvFile.path];
    const ext = path.extname(csvFile.originalname).toLowerCase();

    if (ext === '.xlsx') {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(csvFile.path);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return res.status(400).json({ error: 'Uploaded XLSX file contains no worksheet' });
      }

      const rows = [];
      const formatExcelDate = (date) => {
        if (!(date instanceof Date)) return String(date);
        const month = String(date.getUTCMonth() + 1).padStart(2, '0');
        const day = String(date.getUTCDate()).padStart(2, '0');
        const year = String(date.getUTCFullYear());
        return `${year}-${month}-${day}`;
      };

      const formatExcelSerialDate = (serial) => {
        const epoch = Date.UTC(1899, 11, 31);
        const msPerDay = 24 * 60 * 60 * 1000;
        const serialDate = Number(serial);
        if (!Number.isFinite(serialDate)) return String(serial);
        const offset = serialDate >= 60 ? serialDate - 1 : serialDate;
        return formatExcelDate(new Date(epoch + offset * msPerDay));
      };

      // Convert EVERY sheet row to CSV. The migration script's readCSV()
      // locates the header row itself (it already does this for direct CSV
      // uploads), so template title/subtitle rows are handled there and no
      // data rows are ever dropped — the old skip of rows 1-3 silently
      // discarded the first two data rows of plain (non-template) XLSX files.
      sheet.eachRow((row) => {
        const values = [];
        for (let colNum = 1; colNum <= 9; colNum++) {
          const cell = row.getCell(colNum);
          let value = cell.value;
          
          if (colNum === 4 && typeof value === 'number') {
            value = formatExcelSerialDate(value);
          } else if (value instanceof Date) {
            value = formatExcelDate(value);
          } else if (value && typeof value === 'object') {
            if (value.text !== undefined) {
              value = value.text;
            } else if (value.result !== undefined) {
              value = String(value.result);
            } else if (Array.isArray(value.richText)) {
              value = value.richText.map((part) => part.text).join('');
            } else {
              value = String(value);
            }
          } else if (value === null || value === undefined) {
            value = '';
          } else {
            value = String(value);
          }
          
          // Escape CSV special characters
          if (value.includes('"') || value.includes(',') || value.includes('\n')) {
            value = `"${value.replace(/"/g, '""')}"`;
          }
          values.push(value);
        }
        const hasValue = values.some((value) => value !== '');
        if (hasValue) {
          rows.push(values.join(','));
        }
      });

      inputPath = path.join(path.dirname(csvFile.path), `${path.basename(csvFile.path, ext)}.csv`);
      fs.writeFileSync(inputPath, rows.join('\n'), 'utf8');
      cleanupPaths.push(inputPath);
    }

    const jobId = `bulk-import-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    await ImportJob.create({
      jobId,
      status: 'starting',
      progress: 0,
      message: 'Initializing import...',
      startTime: new Date(),
      bucket,
    });

    processBulkImport(jobId, bucket, inputPath, req.body.dryRun === 'true', cleanupPaths);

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

    const job = await ImportJob.findOne({ jobId }).lean();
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

async function processBulkImport(jobId, bucket, csvPath, isDryRun, cleanupPaths = [csvPath]) {
  try {
    await updateImportJob(jobId, {
      status: 'running',
      message: 'Starting migration script...',
    });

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

    child.stdout.on('data', async (data) => {
      stdout += data.toString();
      const progressPatch = getProgressPatchFromOutput(stdout);
      if (progressPatch) {
        await updateImportJob(jobId, progressPatch);
      }
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
      console.error(`Migration stderr: ${data}`);
    });

    child.on('close', async (code) => {
      if (code === 0) {
        await updateImportJob(jobId, {
          status: 'completed',
          progress: 100,
          message: 'Migration completed successfully',
          results: parseMigrationSummary(stdout),
          error: null,
        });
      } else {
        await updateImportJob(jobId, {
          status: 'failed',
          error: `Migration failed with exit code ${code}. Stderr: ${stderr}`,
        });
        console.error(`Migration failed: ${stderr}`);
      }

      // Clean up uploaded file(s)
      try {
        cleanupPaths.forEach((filePath) => {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        });
      } catch (err) {
        console.warn('Failed to clean up uploaded file:', err);
      }
    });

    child.on('error', async (error) => {
      await updateImportJob(jobId, {
        status: 'failed',
        error: `Failed to start migration: ${error.message}`,
      });
      console.error('Child process error:', error);
    });

  } catch (error) {
    await updateImportJob(jobId, {
      status: 'failed',
      error: `Processing error: ${error.message}`,
    });
    console.error('Process bulk import error:', error);
  }
}

async function updateImportJob(jobId, patch) {
  return ImportJob.findOneAndUpdate({ jobId }, { $set: patch }, { new: true });
}

function getProgressPatchFromOutput(stdout) {
  // Parse progress from script output
  const lines = stdout.split('\n');
  const lastLine = lines[lines.length - 1];

  if (lastLine.includes('Batch')) {
    const match = lastLine.match(/Batch (\d+) .*rows (\d+)–(\d+)/);
    if (match) {
      const batchNum = parseInt(match[1]);
      return {
        progress: Math.min(20 + (batchNum * 5), 90),
        message: `Processing batch ${batchNum}...`,
      };
    }
  } else if (lastLine.includes('✓ Created user') || lastLine.includes('✓ Patched user')) {
    return { message: 'Creating/updating user accounts...' };
  } else if (lastLine.includes('✉  Invite sent')) {
    return { message: 'Sending invite emails...' };
  } else if (lastLine.includes('Migration complete')) {
    return {
      progress: 95,
      message: 'Finalizing...',
    };
  }

  return null;
}

function parseMigrationSummary(stdout) {
  const summary = {
    created: 0,
    patched: 0,
    skipped: 0,
    emailsQueued: 0,
    duplicates: 0,
    errors: 0,
    errorItems: [],
    warnings: 0,
    warningItems: [],
  };

  const createdMatch = stdout.match(/Created\s+:\s+(\d+)/);
  const patchedMatch = stdout.match(/Patched\s+:\s+(\d+)/);
  const skippedMatch = stdout.match(/Skipped\s+:\s+(\d+)/);
  const emailsMatch = stdout.match(/Emails\s+:\s+(\d+)/);
  const duplicatesMatch = stdout.match(/Duplicates\s+:\s+(\d+)/);
  const errorsMatch = stdout.match(/Errors\s+:\s+(\d+)/);

  if (createdMatch) summary.created = parseInt(createdMatch[1], 10) || 0;
  if (patchedMatch) summary.patched = parseInt(patchedMatch[1], 10) || 0;
  if (skippedMatch) summary.skipped = parseInt(skippedMatch[1], 10) || 0;
  if (emailsMatch) summary.emailsQueued = parseInt(emailsMatch[1], 10) || 0;
  if (duplicatesMatch) summary.duplicates = parseInt(duplicatesMatch[1], 10) || 0;
  if (errorsMatch) summary.errors = parseInt(errorsMatch[1], 10) || 0;

  // Extract error details from output
  const lines = stdout.split('\n');
  let batchStart = 1;
  let rowIndex = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    // Update batch start row when we see a batch header
    const batchMatch = line.match(/Batch \d+ \(rows (\d+)–(\d+)\)/);
    if (batchMatch) {
      batchStart = parseInt(batchMatch[1], 10);
      rowIndex = 0;
    }
    
    // Count rows being processed
    if (line.includes('Processing:')) {
      rowIndex++;
    }
    
    // Capture error lines (marked with ✗)
    if (line.includes('✗')) {
      // The migration script colors its terminal output — strip ANSI escape
      // sequences so the Results panel shows clean text, not raw codes.
      const errorMsg = line
        .replace(/.*✗\s*/, '')
        .replace(/\x1b\[[0-9;]*m/g, '')
        .trim();
      if (errorMsg) {
        summary.errorItems.push({
          row: batchStart + rowIndex - 1,
          message: errorMsg,
        });
      }
    }

    // Capture extra-column warnings (marked with ⚠ Row N: X of Y columns …)
    const warningMatch = line.match(/Row (\d+): (\d+) of (\d+) columns — (\d+) extra/);
    if (warningMatch) {
      summary.warningItems.push({
        row: parseInt(warningMatch[1], 10),
        message: `Row has ${warningMatch[2]} of ${warningMatch[3]} columns — ${warningMatch[4]} extra column${warningMatch[4] > 1 ? 's' : ''} ignored; only the first ${warningMatch[3]} columns are imported`,
      });
      summary.warnings++;
    }
  }

  return summary;
}
