/**
 * migrate-legacy-employees.js
 * Madison 88 HRIS — Legacy Employee Migration
 *
 * PURPOSE: Create (Bucket A) or patch (Bucket B) User records for legacy employees.
 *          Idempotent. Supports --dry-run and --apply. Batched writes. Rate-limited emails.
 *
 * USAGE:
 *   # Dry-run Bucket A — see what would be created, no writes
 *   node scripts/migrate-legacy-employees.js --input ./migrations/audit-bucket-a-ready-create.csv --bucket a --dry-run
 *
 *   # Apply Bucket A — create User records + send invite emails
 *   node scripts/migrate-legacy-employees.js --input ./migrations/audit-bucket-a-ready-create.csv --bucket a --apply
 *
 *   # Dry-run Bucket B — see what would be patched
 *   node scripts/migrate-legacy-employees.js --input ./migrations/audit-bucket-b-needs-patch.csv --bucket b --dry-run
 *
 *   # Apply Bucket B — patch missing fields only
 *   node scripts/migrate-legacy-employees.js --input ./migrations/audit-bucket-b-needs-patch.csv --bucket b --apply
 *
 *   # Limit run to first N rows (useful for pilot)
 *   node scripts/migrate-legacy-employees.js --input ./migrations/audit-bucket-a-ready-create.csv --bucket a --apply --limit 10
 *
 * SAFETY RULES ENFORCED:
 *   - Never overwrites existing non-null fields
 *   - Stamps every processed User with migrationRunId (skip on re-run)
 *   - Does not write runtime JSON artifacts
 *   - Batch writes: 50 per batch with 500ms delay between batches
 *   - Email rate limit: 10/min via queue with 6s delay between sends
 *   - Skips terminated or offboarding users
 *   - Does NOT create PE records — first PE created by admin through normal UI
 */

'use strict';

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import csv from 'csv-parser';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { isDuplicateKeyError } from '../utils/db.js';

// ─── Args ─────────────────────────────────────────────────────────────────────
const args     = process.argv.slice(2);
const INPUT    = args[args.indexOf('--input') + 1];
const BUCKET   = (args[args.indexOf('--bucket') + 1] || '').toLowerCase();
const DRY_RUN  = args.includes('--dry-run');
const APPLY    = args.includes('--apply');
const LIMIT    = args.includes('--limit') ? parseInt(args[args.indexOf('--limit') + 1], 10) : Infinity;

if (!INPUT || !BUCKET || (!DRY_RUN && !APPLY)) {
  console.error([
    'Usage: node scripts/migrate-legacy-employees.js',
    '         --input <csv>',
    '         --bucket <a|b>',
    '         --dry-run | --apply',
    '         [--limit <n>]',
  ].join('\n'));
  process.exit(1);
}

if (!['a', 'b'].includes(BUCKET)) {
  console.error('--bucket must be "a" (create) or "b" (patch)');
  process.exit(1);
}

// ─── Config ───────────────────────────────────────────────────────────────────
const MONGO_URI         = process.env.MONGO_URI || 'mongodb://localhost:27017/madison88';
const FRONTEND_URL      = process.env.FRONTEND_URL || 'https://app.madison88.com';
const HR_EMAIL          = process.env.HR_EMAIL || 'hr@madison88.com';
const EMAIL_REGEX       = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BATCH_SIZE        = 50;
const EMAIL_DELAY_MS    = 6000;  // 10/min = 1 per 6s
const BATCH_DELAY_MS    = 500;

// The downloadable template ships with two example records. They must NEVER be
// imported as real users (they'd get accounts + invite emails), so any row whose
// companyEmail matches is skipped with a clear message.
const TEMPLATE_EXAMPLE_EMAILS = new Set([
  'jane.delacruz@madison88.com',
  'mark.santos@madison88.com',
]);

// ─── Migration Run ID ─────────────────────────────────────────────────────────
const MIGRATION_RUN_ID = `migration_${new Date().toISOString().replace(/[:.]/g, '-')}`;

// ─── Models ───────────────────────────────────────────────────────────────────
let User, Offboarding;
let PreEmployment;
let buildDefaultOnboardingChecklist, ONBOARDING_WORKFLOW_TEMPLATE;

async function loadModels() {
  try {
    const userModule = await import('../modules/auth/user.model.js');
    const offboardModule = await import('../modules/offboarding/offboarding.model.js');
    const preEmploymentModule = await import('../modules/preEmployment/preEmployment.model.js');
    const onboardingModule = await import('../modules/onboarding/onboardingTemplate.js');
    User        = userModule.default;
    Offboarding = offboardModule.default;
    PreEmployment = preEmploymentModule.default;
    buildDefaultOnboardingChecklist = onboardingModule.buildDefaultOnboardingChecklist;
    ONBOARDING_WORKFLOW_TEMPLATE = onboardingModule.ONBOARDING_WORKFLOW_TEMPLATE;
  } catch {
    const s = new mongoose.Schema({}, { strict: false });
    User        = mongoose.models.User        || mongoose.model('User', s);
    Offboarding = mongoose.models.Offboarding || mongoose.model('Offboarding', new mongoose.Schema({}, { strict: false }));
    PreEmployment = mongoose.models.PreEmployment || mongoose.model('PreEmployment', new mongoose.Schema({}, { strict: false }));
  }
}

// ─── Email utility ────────────────────────────────────────────────────────────
// Reuses your existing sendEmail utility. Use ES module import for proper compatibility.
// Initialize email function early using an async IIFE
const { sendEmail } = await (async () => {
  try {
    const emailModule = await import('../utils/email.js');
    console.log('[EMAIL] Email module loaded successfully');
    return { sendEmail: emailModule.sendEmail };
  } catch {
    // Fallback stub so script can run in environments without email configured
    console.log('[EMAIL] Using stub - no email will be sent');
    return {
      sendEmail: async ({ to, subject }) => {
        console.log(`    [EMAIL STUB] Would send "${subject}" to ${to}`);
      }
    };
  }
})();

// ─── Helpers ──────────────────────────────────────────────────────────────────
function countCsvFields(line) {
  // Count comma-separated cells in one physical CSV line, respecting
  // double-quoted sections (commas and doubled "" inside quotes don't split).
  let count = 1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++; // escaped quote inside a quoted cell
        continue;
      }
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      count++;
    }
  }
  return { count, unclosed: inQuotes };
}

function buildRecordCounts(dataLines) {
  // Map each CSV record to its raw cell count, carrying quote state across
  // physical lines so a multi-line quoted cell (e.g. a name containing a newline)
  // is counted as ONE record and adds no phantom cells.
  const counts = [];
  let recordCount = 1;
  let inQuotes = false;
  for (const line of dataLines) {
    if (!inQuotes) {
      recordCount = 1; // starting a fresh record
    }
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          i++; // escaped quote inside a quoted cell
          continue;
        }
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        recordCount++;
      }
    }
    if (!inQuotes) {
      counts.push(recordCount); // record completed at end of this line
    }
  }
  return counts;
}

const ANCHOR_HEADERS = new Set(['name', 'companyemail', 'hiredate', 'classification']);
const REQUIRED_HEADERS_BY_BUCKET = {
  // Bucket A creates users — all of these must be map-able per row
  a: ['name', 'companyemail', 'hiredate', 'classification', 'department', 'position', 'activeflag'],
  // Bucket B finds users by email; every other column is optional per row
  b: ['companyemail'],
};
const OPTIONAL_HEADERS_TEXT = 'personalEmail, isEvaluator';

const REQUIRED_HEADERS_TEXT = (bucket) =>
  bucket === 'a'
    ? 'name, companyEmail, hireDate, classification, department, position, activeFlag'
    : 'companyEmail';

function readCSV(filePath) {
  const fileContents = fs.readFileSync(filePath, 'utf8');
  const lines = fileContents.split(/\r?\n/);

  const normalizeHeaderLine = (line) => line
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  // A line is a header candidate if it names several known columns, or at least
  // contains companyEmail (the one column every import — including a minimal
  // Bucket B file — must have).
  const isCandidateHeader = (headers) =>
    headers.includes('companyemail') ||
    headers.filter((h) => ANCHOR_HEADERS.has(h)).length >= 3;

  const headerLineIndex = lines.findIndex((line) => isCandidateHeader(normalizeHeaderLine(line)));

  if (headerLineIndex < 0) {
    throw new Error(
      `Could not find the header row in the file. The file must start with a row of column names including: ${REQUIRED_HEADERS_TEXT(BUCKET)} ` +
      `(optional: ${OPTIONAL_HEADERS_TEXT}). First line received: "${String(lines[0] ?? '').slice(0, 80)}"`
    );
  }

  // The header exists but is missing columns the import needs — fail fast with a
  // clear message instead of rejecting every row with misleading per-field errors.
  const headerTokens = normalizeHeaderLine(lines[headerLineIndex]);
  const missingRequired = REQUIRED_HEADERS_BY_BUCKET[BUCKET].filter((h) => !headerTokens.includes(h));
  if (missingRequired.length > 0) {
    throw new Error(
      `Header is missing required column(s): ${missingRequired.join(', ')}. ` +
      `Expected columns: ${REQUIRED_HEADERS_TEXT(BUCKET)} (optional: ${OPTIONAL_HEADERS_TEXT}). ` +
      `Found header: "${lines[headerLineIndex].slice(0, 120)}"`
    );
  }

  const csvText = lines.slice(headerLineIndex).join('\n');

  // Per-row column-count check: count the raw cells of each record so rows with
  // FEWER columns than the header can be flagged with a clear "missing column"
  // error instead of confusing shifted-field validation failures. (The parsed
  // row object alone cannot tell a missing column from an empty cell, so the
  // raw text must be inspected.)
  const headerFieldCount = countCsvFields(lines[headerLineIndex]).count;
  const recordCounts = buildRecordCounts(lines.slice(headerLineIndex + 1));

  return new Promise((resolve, reject) => {
    const rows = [];
    let rowIndex = 0;
    const readable = Readable.from([csvText]);

    readable
      .pipe(csv({ mapHeaders: ({ header }) => header.trim() }))
      .on('data', (row) => {
        const hasValue = Object.values(row).some((value) => String(value ?? '').trim() !== '');
        if (hasValue) {
          const recordCount = recordCounts[rowIndex] ?? headerFieldCount;
          if (recordCount < headerFieldCount) {
            row.__missingColumns = headerFieldCount - recordCount;
            row.__columnCount = recordCount;
            row.__headerColumnCount = headerFieldCount;
          } else if (recordCount > headerFieldCount) {
            // Extra cells land under synthetic keys (_3, _4, …) and are dropped by
            // the parser. Count only NON-empty extras so a trailing empty comma
            // (a final empty cell) doesn't trigger a noisy warning.
            const nonEmptyExtras = Object.entries(row)
              .filter(([key]) => /^_\d+$/.test(key))
              .filter(([, value]) => String(value ?? '').trim() !== '').length;
            if (nonEmptyExtras > 0) {
              row.__extraColumns = nonEmptyExtras;
              row.__columnCount = recordCount;
              row.__headerColumnCount = headerFieldCount;
            }
          }
          rows.push(row);
        }
        rowIndex++;
      })
      .on('end', () => resolve(rows))
      .on('error', reject);
  });
}

function sleep(ms) {
  return new Promise(res => setTimeout(res, ms));
}

function safeTrim(value) {
  return String(value ?? '').trim();
}

function splitFullName(fullName) {
  const normalized = safeTrim(fullName);
  if (!normalized) {
    return { firstName: '', lastName: '' };
  }

  const parts = normalized.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }

  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function toValidDate(value) {
  const text = safeTrim(value);
  if (!text) return null;
  // ISO format: YYYY-MM-DD
  const isoMatch = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(text);
  if (isoMatch) {
    const [, yearStr, monthStr, dayStr] = isoMatch;
    return buildDate(yearStr, monthStr, dayStr);
  }

  // Accept common Excel/locale date formats: MM/DD/YYYY or DD/MM/YYYY or separators like '/', '-', '.'
  const sepMatch = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(text);
  if (sepMatch) {
    const [, part1, part2, yearStr] = sepMatch;
    // Try MM/DD/YYYY first
    const tryA = buildDate(yearStr, part1, part2);
    if (tryA) return tryA;
    // Fallback try DD/MM/YYYY
    const tryB = buildDate(yearStr, part2, part1);
    if (tryB) return tryB;
  }

  return null;
}

function buildDate(yearStr, monthStr, dayStr) {
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (!Number.isInteger(month) || !Number.isInteger(day) || !Number.isInteger(year)) {
    return null;
  }

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return null;

  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
    return null;
  }

  return date;
}

function getNestedValue(obj, dotPath) {
  return dotPath.split('.').reduce((acc, k) => acc?.[k], obj);
}

function normalizeClassification(val) {
  const v = String(val || '').trim().toLowerCase();
  if (!v) return null;
  if (v === 'regular' || v === 'reg') return 'Regular';
  if (v === 'probationary' || v === 'probation' || v === 'prob') return 'Probationary';
  if (v === 'contractual' || v === 'contract') return 'Contractual';
  // "Fixed Term" is a distinct classification in the schema enum — do NOT fold it into Contractual
  if (v === 'fixed-term' || v === 'fixed term' || v === 'fixedterm') return 'Fixed Term';
  if (v === 'intern') return 'Intern';
  return null;
}

function normalizeYesNo(val) {
  const v = String(val ?? '').trim().toLowerCase();
  if (['yes', 'true', '1'].includes(v)) return true;
  if (['no', 'false', '0'].includes(v)) return false;
  return null; // blank or invalid
}

function normalizeIsEvaluator(val) {
  const v = String(val ?? '').trim().toLowerCase();
  if (['yes', 'true', '1'].includes(v)) return true;
  if (['no', 'false', '0', ''].includes(v)) return false;
  return null; // invalid value — will trigger a warning
}

// ─── Visual Debugging Helpers ──────────────────────────────────────────────────
const COLORS = {
  RESET:   '\x1b[0m',
  RED:     '\x1b[31m',
  GREEN:   '\x1b[32m',
  YELLOW:  '\x1b[33m',
  BLUE:    '\x1b[36m',
  BOLD:    '\x1b[1m',
  DIM:     '\x1b[2m',
};

/**
 * Format a validation error with visual highlighting
 * Shows: row #, column name, actual value, expected requirement
 */
function formatColumnError(column, value, reason) {
  const displayValue = value ? `"${String(value).slice(0, 30)}"` : '[EMPTY]';
  return `  ${COLORS.RED}✗${COLORS.RESET} ${COLORS.BOLD}${column}${COLORS.RESET}: ${displayValue} — ${reason}`;
}

/**
 * Create a detailed error report for a single row
 * Shows all failed validations with context
 */
function createRowErrorReport(rowNumber, row, issues) {
  return {
    rowNumber,
    rowName: safeTrim(row.name) || '[NO NAME]',
    rowEmail: safeTrim(row.companyEmail) || '[NO EMAIL]',
    issues: issues,
    displayText: `\n    ${COLORS.BOLD}Row #${rowNumber}: ${safeTrim(row.name) || '[NO NAME]'}${COLORS.RESET}\n` +
                 issues.map(issue => `      ${issue}`).join('\n')
  };
}

/**
 * Display a summary table of all errored rows
 */
function displayErrorSummaryTable(errorReports) {
  if (errorReports.length === 0) return;
  
  console.log('\n\n' + COLORS.BOLD + '═══════════════════════════════════════════════════════════════' + COLORS.RESET);
  console.log(COLORS.BOLD + 'ERROR SUMMARY — ROWS WITH VALIDATION FAILURES' + COLORS.RESET);
  console.log(COLORS.BOLD + '═══════════════════════════════════════════════════════════════' + COLORS.RESET);
  
  // Table header
  const headerCols = ['Row', 'Name/Email', 'Failed Fields', 'Issue Count'];
  const colWidths = [6, 35, 30, 12];
  
  const headerRow = headerCols.map((col, i) => col.padEnd(colWidths[i])).join('│');
  console.log(`${COLORS.BLUE}${headerRow}${COLORS.RESET}`);
  console.log(COLORS.BLUE + '─'.repeat(85) + COLORS.RESET);
  
  // Table rows
  errorReports.forEach(report => {
    const failedFields = report.issues
      .map(issue => {
        // Extract field name from error message
        const match = issue.match(/✗ \*\*(\w+)\*\*/);
        return match ? match[1] : 'unknown';
      })
      .slice(0, 2) // Show first 2
      .join(', ');
    const moreCount = report.issues.length > 2 ? ` (+${report.issues.length - 2})` : '';
    
    const displayName = (report.rowName + ' / ' + report.rowEmail).slice(0, 33);
    const row = [
      `#${report.rowNumber}`.padEnd(6),
      displayName.padEnd(35),
      (failedFields + moreCount).padEnd(30),
      String(report.issues.length).padEnd(12)
    ].join('│');
    
    console.log(`${COLORS.RED}${row}${COLORS.RESET}`);
  });
  
  console.log(COLORS.BLUE + '─'.repeat(85) + COLORS.RESET);
  console.log(`${COLORS.BOLD}Total Errors: ${errorReports.length}${COLORS.RESET}\n`);
}

function validateBucketARow(row, rowNumber) {
  const issues = [];

  // A row with fewer cells than the header means a column is missing and every
  // later value has shifted left — surface that clearly instead of a cascade of
  // misleading per-field errors.
  if (row.__missingColumns > 0) {
    issues.push(formatColumnError('columns', `${row.__columnCount}/${row.__headerColumnCount} cells`, `${row.__missingColumns} column${row.__missingColumns > 1 ? 's' : ''} missing — later values will shift left; check the row for a missing cell`));
    return issues;
  }

  const name = safeTrim(row.name);
  const email = safeTrim(row.companyEmail);
  const hireDate = toValidDate(row.hireDate);
  const department = safeTrim(row.department);
  const position = safeTrim(row.position);
  const classification = normalizeClassification(row.classification);

  if (!name) {
    issues.push(formatColumnError('name', row.name, 'Required — employee full name'));
  }
  if (!email) {
    issues.push(formatColumnError('companyEmail', row.companyEmail, 'Required — must be valid email format'));
  } else if (!EMAIL_REGEX.test(email)) {
    issues.push(formatColumnError('companyEmail', email, 'Invalid format — must be valid email (user@domain.com)'));
  }
  if (!hireDate) {
    issues.push(formatColumnError('hireDate', row.hireDate, 'Invalid date — use YYYY-MM-DD or MM/DD/YYYY format'));
  }
  if (!department) {
    issues.push(formatColumnError('department', row.department, 'Required — department name missing'));
  }
  if (!position) {
    issues.push(formatColumnError('position', row.position, 'Required — job position missing'));
  }
  if (!classification) {
    issues.push(formatColumnError('classification', row.classification, 'Invalid — must be Regular, Probationary, Contractual, Fixed Term, or Intern'));
  }
  const isEvaluatorRaw = safeTrim(row.isEvaluator ?? '');
  if (isEvaluatorRaw !== '' && normalizeIsEvaluator(isEvaluatorRaw) === null) {
    issues.push(formatColumnError('isEvaluator', row.isEvaluator, 'Invalid — must be yes, no, true, false, 1, or 0 (or leave blank)'));
  }
  const activeFlagRaw = safeTrim(row.activeFlag ?? '');
  if (activeFlagRaw === '') {
    issues.push(formatColumnError('activeFlag', row.activeFlag, 'Required — use yes or no (blank would silently create an inactive account)'));
  } else if (normalizeYesNo(activeFlagRaw) === null) {
    issues.push(formatColumnError('activeFlag', row.activeFlag, 'Invalid — must be yes, no, true, false, 1, or 0'));
  }

  // Additional validation: check for any completely blank/empty columns in required fields
  const requiredFields = ['name', 'companyEmail', 'hireDate', 'department', 'position', 'classification'];
  requiredFields.forEach(field => {
    const value = row[field];
    if (value === null || value === undefined || String(value).trim() === '') {
      issues.push(formatColumnError(field, value, 'Required field cannot be null or blank'));
    }
  });

  return issues;
}

function getExistingUserId(row) {
  return safeTrim(row.existingUserId || row._id || row.id);
}

function validateBucketBRow(row) {
  const issues = [];

  // Same column-count guard as Bucket A — a shifted row must not be silently patched.
  if (row.__missingColumns > 0) {
    issues.push(formatColumnError('columns', `${row.__columnCount}/${row.__headerColumnCount} cells`, `${row.__missingColumns} column${row.__missingColumns > 1 ? 's' : ''} missing — later values will shift left; check the row for a missing cell`));
    return issues;
  }

  const email = safeTrim(row.companyEmail);

  if (!email) {
    issues.push(formatColumnError('companyEmail', row.companyEmail, 'Required — must have company email to find existing user'));
  } else if (!EMAIL_REGEX.test(email)) {
    issues.push(formatColumnError('companyEmail', email, 'Invalid format — must be valid email (user@domain.com)'));
  }

  // Validate only the fields that are actually provided (non-blank cells).
  // An empty cell means "do not update this field" — it must NOT be an error.
  const providedFields = ['name', 'hireDate', 'department', 'position', 'classification', 'personalEmail', 'activeFlag', 'isEvaluator'];
  providedFields.forEach(field => {
    const value = row[field];
    const isBlank = value === null || value === undefined || String(value).trim() === '';
    // Whitespace-only cells are treated as a (broken) input — flag them so the
    // user doesn't silently get an empty-string patch applied.
    if (value !== null && value !== undefined && value !== '' && String(value).trim() === '') {
      issues.push(formatColumnError(field, value, 'Looks blank but contains spaces — clear the cell entirely if not updating'));
      return;
    }
    if (isBlank) return;

    // Value-level checks for provided fields (mirrors Bucket A validation)
    if (field === 'hireDate' && !toValidDate(value)) {
      issues.push(formatColumnError('hireDate', value, 'Invalid date — use YYYY-MM-DD or MM/DD/YYYY format'));
    }
    if (field === 'classification' && !normalizeClassification(value)) {
      issues.push(formatColumnError('classification', value, 'Invalid — must be Regular, Probationary, Contractual, Fixed Term, or Intern'));
    }
    if (field === 'isEvaluator' && normalizeIsEvaluator(value) === null) {
      issues.push(formatColumnError('isEvaluator', value, 'Invalid — must be yes, no, true, false, 1, or 0'));
    }
    if (field === 'activeFlag' && normalizeYesNo(value) === null) {
      issues.push(formatColumnError('activeFlag', value, 'Invalid — must be yes, no, true, false, 1, or 0'));
    }
  });

  return issues;
}

function generateInviteToken() {
  return crypto.randomUUID();
}

function generateTemporaryPassword() {
  return `${crypto.randomBytes(16).toString('hex')}A1!`;
}

function inviteExpiry() {
  return new Date(Date.now() + 72 * 60 * 60 * 1000); // 72 hours
}

// ─── Core: create a new User (Bucket A) ──────────────────────────────────────
async function createUser(row, log) {
  const classification = normalizeClassification(row.classification || row.status);
  const employmentStatus = classification ? classification.toLowerCase() : null;
  const email          = safeTrim(row.companyEmail).toLowerCase();
  const personalEmail  = safeTrim(row.personalEmail).toLowerCase();
  const token          = generateInviteToken();
  const loginEmail     = email;
  const expiry         = inviteExpiry();
  const hireDate       = toValidDate(row.hireDate);
  const temporaryPassword = generateTemporaryPassword();
  const { firstName, lastName } = splitFullName(row.name);

  // For Bucket A imports, keep top-level status aligned with the schema enum.
  // The employee table still shows Active via isActive: true.
  const statusMap = {
    Regular: 'regular',
    Probationary: 'probationary',
    Contractual: 'contractual',
    'Fixed Term': 'fixed-term',
    Intern: 'intern',
  };
  const topLevelStatus = statusMap[classification] || 'probationary';

  // Seed onboardingChecklist for imported users so onboarding-based gates behave predictably.
  let onboardingChecklist = [];
  if (classification === 'Regular' && buildDefaultOnboardingChecklist && ONBOARDING_WORKFLOW_TEMPLATE) {
    const allKeys = ONBOARDING_WORKFLOW_TEMPLATE.map(i => i.key);
    onboardingChecklist = buildDefaultOnboardingChecklist({ autoCompleteKeys: allKeys, completedBy: null });
  }

  const existingByEmail = await User.findOne({ email }).select('_id email').lean();
  if (existingByEmail) {
    log.push({ action: 'SKIP_ALREADY_EXISTS', userId: existingByEmail._id.toString(), email });
    console.log(`    → User already exists: ${email} (${existingByEmail._id})`);
    return { skipped: true, email };
  }

  const activeFlagValue = String(row.activeFlag || '').trim().toLowerCase();
  const isActiveValue = activeFlagValue === 'yes';
  const importStatus = isActiveValue ? 'active' : 'inactive';

  const userData = {
    name:         safeTrim(row.name),
    email,
    password:     temporaryPassword,
    role:         'employee',
    isActive:     isActiveValue,
    isVerified:   true,
    terminatedAt: null,
    status:       importStatus,
    classification,
    personalInfo: {
      firstName,
      lastName,
    },
    contactInfo: {
      companyEmail: email,
      ...(personalEmail ? { personalEmail } : {}),
    },
    dateOfEmployment: hireDate,
    employmentInfo: {
      status: employmentStatus,
      hireDate,
      classification,
      position: safeTrim(row.position),
    },
    // onboarding fields depend on classification
    onboardingStatus: classification === 'Regular' ? 'completed' : 'in-progress',
    onboardingPhase: classification === 'Regular' ? 'complete' : 'onboarding',
    onboardingChecklist: onboardingChecklist,
    pip:             { active: false },
    department:  safeTrim(row.department),
    // Legacy field kept for compatibility: also store as positionTitle
    positionTitle: safeTrim(row.position),
    // Invite token (reuses password-reset pattern)
    resetPasswordToken:   token,
    resetPasswordExpires: expiry,
    // Evaluator assignment
    isEvaluator: normalizeIsEvaluator(row.isEvaluator) === true,
    // Migration tracking
    migrationRunId: MIGRATION_RUN_ID,
    migrationCreatedAt: new Date(),
  };

  if (DRY_RUN) {
    log.push({ action: 'DRY_RUN_CREATE', email, data: userData });
    console.log(`    [DRY-RUN] Would CREATE user: ${email}`);
    return { dryRun: true, email };
  }

  // Write User — token generation and email send are inside this try-success path.
  let user;
  try {
    user = await User.create(userData);

    // Legacy import shortcut: auto-approve pre-employment so the employee can enter PE flow.
    // Best-effort only — a failure here must NOT turn a successfully created user into
    // a counted error, or block the invite email from being sent.
    try {
      await PreEmployment.findOneAndUpdate(
        { userId: user._id },
        { $set: { overallStatus: 'approved' } },
        { upsert: true, new: true, runValidators: false }
      );
      console.log(`    ✓ PreEmployment approved for: ${email}`);
    } catch (preErr) {
      console.warn(`    ⚠ PreEmployment auto-approve failed for ${email} (user still created): ${preErr.message}`);
    }

    log.push({ action: 'CREATED', userId: user._id.toString(), email, classification });
    console.log(`    ✓ Created user: ${email} — Classification: ${classification}`);

    // Send invite email — only reachable when User.create succeeded above
    const emailQueued = await sendInviteEmail(row.name, email, token, log, null);

    return { userId: user._id, email, emailQueued };
  } catch (err) {
    // Important: this function MUST never call sendInviteEmail on failure.
    // Re-throw so the outer per-row catch can classify (duplicates/errors).
    throw err;
  }

}


// ─── Core: patch existing User (Bucket B) ────────────────────────────────────
async function patchUser(row, existingUserId, log) {
  const email = safeTrim(row.companyEmail).toLowerCase();
  const user   = await User.findOne({ email }).lean();

  if (!user) {
    log.push({ action: 'SKIP_NOT_FOUND', email });
    console.log(`    ✗ User not found for email ${email} — skipping`);
    return null;
  }

  // Already processed by THIS run (idempotency guard).
  // Run IDs are unique per invocation, so only stamp equality skips — a user
  // created/patched by an earlier run must remain patchable in a later run.
  if (user.migrationRunId === MIGRATION_RUN_ID) {
    log.push({ action: 'SKIP_ALREADY_MIGRATED', userId: user._id.toString(), email, migrationRunId: user.migrationRunId });
    console.log(`    → Already migrated (${user.migrationRunId}): ${email}`);
    return null;
  }

  // Build patch — overwrite specified fields regardless of current values
  const patch = {};
  const fieldsWritten = [];

  // Always overwrite these fields if provided in CSV
  if (row.name) {
    const { firstName, lastName } = splitFullName(row.name);
    patch.name = safeTrim(row.name);
    patch['personalInfo.firstName'] = firstName;
    patch['personalInfo.lastName'] = lastName;
    fieldsWritten.push('name', 'personalInfo.firstName', 'personalInfo.lastName');
  }

  if (row.hireDate) {
    const hireDate = toValidDate(row.hireDate);
    if (hireDate) {
      patch.dateOfEmployment = hireDate;
      patch['employmentInfo.hireDate'] = hireDate;
      fieldsWritten.push('dateOfEmployment', 'employmentInfo.hireDate');
    }
  }

  if (row.classification || row.status) {
    const classification = normalizeClassification(row.classification || row.status);
    if (classification) {
      patch.classification = classification;
      patch['employmentInfo.classification'] = classification;
      fieldsWritten.push('classification', 'employmentInfo.classification');
    }
  }

  if (row.department) {
    patch.department = safeTrim(row.department);
    fieldsWritten.push('department');
  }

  if (row.position) {
    patch.positionTitle = safeTrim(row.position);
    patch['employmentInfo.position'] = safeTrim(row.position);
    fieldsWritten.push('positionTitle', 'employmentInfo.position');
  }

  if (row.personalEmail) {
    patch['contactInfo.personalEmail'] = safeTrim(row.personalEmail).toLowerCase();
    fieldsWritten.push('contactInfo.personalEmail');
  }

  if (row.activeFlag !== undefined && row.activeFlag !== '') {
    const activeFlagValue = String(row.activeFlag).trim().toLowerCase();
    const isActiveValue = activeFlagValue === 'yes';
    patch.isActive = isActiveValue;
    fieldsWritten.push('isActive');
  }

  // Handle isEvaluator - overwrite if provided
  const parsedIsEvaluator = normalizeIsEvaluator(row.isEvaluator);
  if (parsedIsEvaluator !== null) {
    patch.isEvaluator = parsedIsEvaluator;
    fieldsWritten.push('isEvaluator');
  }

  // Always stamp migration run ID
  patch.migrationRunId    = MIGRATION_RUN_ID;
  patch.migrationPatchedAt = new Date();

  if (fieldsWritten.length === 0) {
    // No fields to update, only migration stamps
    log.push({ action: 'SKIP_NO_FIELDS', userId: user._id.toString(), email });
    console.log(`    → No fields to update: ${email}`);
    return null;
  }

  if (DRY_RUN) {
    log.push({ action: 'DRY_RUN_PATCH', userId: user._id.toString(), email, fieldsWritten, patch });
    console.log(`    [DRY-RUN] Would PATCH user: ${email} — fields: ${fieldsWritten.join(', ')}`);
    return { dryRun: true, email };
  }

  await User.updateOne({ email }, { $set: patch });
  log.push({ action: 'PATCHED', userId: user._id.toString(), email, fieldsWritten });
  console.log(`    ✓ Patched user: ${email} — fields: ${fieldsWritten.join(', ')}`);

  return { userId: user._id, email };
}

// ─── Send invite email (rate-limited, fire-and-forget) ────────────────────────
async function sendInviteEmail(name, email, token, log, rowNumber) {
  if (!EMAIL_REGEX.test(email)) {
    log.push({ action: 'INVALID_EMAIL', rowNumber, email });
    console.warn(`    ⚠ [row ${rowNumber}] Invalid companyEmail "${email}" — skipping invite email`);
    return false;
  }

  const resetLink = `${FRONTEND_URL}/reset-password?token=${token}`;
  const subject   = 'Welcome to Madison 88 — Set your password';
  const html      = `
    <p>Hi ${name},</p>
    <p>Your Madison 88 account is ready. Click the link below to set your password.</p>
    <p><strong>This link expires in 72 hours.</strong></p>
    <p><a href="${resetLink}">${resetLink}</a></p>
    <p>If you have any questions, contact HR at <a href="mailto:${HR_EMAIL}">${HR_EMAIL}</a>.</p>
    <p>— Madison 88 HR Team</p>
  `;

  if (DRY_RUN) {
    console.log(`    [DRY-RUN] Would send invite email to: ${email}`);
    return false;
  }

  try {
    await sendEmail({ to: email, subject, html });
    log.push({ action: 'EMAIL_SENT', email });
    console.log(`    ?  Invite sent: ${email}`);

    // Rate limit: wait before next send
    await sleep(EMAIL_DELAY_MS);
    return true;
  } catch (err) {
    log.push({ action: 'EMAIL_FAILED', email, error: err.message });
    console.warn(`    ? Email failed (${email}): ${err.message} � will need manual resend`);
    return false;
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function run() {
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log(`║  Madison 88 — Legacy Employee Migration              ║`);
  console.log(`║  Bucket: ${BUCKET.toUpperCase()}  |  Mode: ${DRY_RUN ? 'DRY-RUN (no writes)' : 'APPLY (writes ON)'}`.padEnd(53) + '║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  if (APPLY && !DRY_RUN) {
    console.log('⚠  APPLY mode — this will write to the database.\n');
  }

  await mongoose.connect(MONGO_URI);
  console.log('✓ Connected to MongoDB\n');
  await loadModels();

  let rows = await readCSV(INPUT);
  if (LIMIT < rows.length) {
    console.log(`⚠  --limit ${LIMIT} applied — processing first ${LIMIT} rows only\n`);
    rows = rows.slice(0, LIMIT);
  }
  console.log(`✓ Read ${rows.length} rows from: ${INPUT}\n`);

  const log = [];
  const results = { created: 0, patched: 0, skipped: 0, emailsQueued: 0, errors: 0, duplicates: 0, conflicts: 0, updated: 0, conflictDetails: [], warnings: 0 };
  const errorReports = []; // Track all validation errors for summary display

  // Process in batches
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    console.log(`\n── Batch ${Math.floor(i / BATCH_SIZE) + 1} (rows ${i + 1}–${Math.min(i + BATCH_SIZE, rows.length)}) ──`);

    for (const [rowOffset, row] of batch.entries()) {
      const rowNumber = i + rowOffset + 1;
      const email = safeTrim(row.companyEmail).toLowerCase();
      console.log(`\n  Processing: ${row.name} <${email}>`);

      if (TEMPLATE_EXAMPLE_EMAILS.has(email)) {
        log.push({ action: 'SKIP_TEMPLATE_EXAMPLE', email });
        console.log(`    → Skipped template example row: ${email} — delete the example rows from the template before importing`);
        results.skipped++;
        continue;
      }

      // Extra columns don't corrupt the mapped fields (they're simply dropped),
      // so warn — never block — and let the row import normally.
      if (row.__extraColumns > 0) {
        console.log(`    ⚠ Row ${rowNumber}: ${row.__columnCount} of ${row.__headerColumnCount} columns — ${row.__extraColumns} extra column${row.__extraColumns > 1 ? 's' : ''} ignored (only the first ${row.__headerColumnCount} columns are imported)`);
        results.warnings++;
      }

      try {
        if (BUCKET === 'a') {
          const rowIssues = validateBucketARow(row, rowNumber);
          if (rowIssues.length > 0) {
            const errorReport = createRowErrorReport(rowNumber, row, rowIssues);
            errorReports.push(errorReport);
            log.push({ action: 'VALIDATION_ERROR', email, error: rowIssues.join('; '), row, rowNumber });
            console.log(errorReport.displayText);
            results.errors++;
            continue;
          }
          // ── Bucket A: create new User ──
          // Pre-insert existence check for conflict detection
          const existing = await User.findOne({ email }).select('role').lean();
          if (existing) {
            if (['admin', 'super-admin', 'hr'].includes(existing.role)) {
              // Flag as conflict — do NOT modify privileged accounts
              log.push({
                action: 'CONFLICT',
                email,
                reason: 'Existing privileged account — promote from Admin Console instead'
              });
              console.log(`    → Conflict: existing privileged account (${existing.role}): ${email}`);
              results.conflicts++;
              results.conflictDetails.push({ email, reason: 'Existing privileged account — promote from Admin Console instead' });
              continue;
            }
            if (existing.role === 'employee') {
              // Update existing employee record with imported data.
              // Use dotted paths so the employmentInfo subdocument is MERGED, never
              // wholesale-replaced (a plain $set of the subdocument would silently
              // wipe employmentInfo.hireDate/department that the row doesn't re-supply).
              const classification = normalizeClassification(row.classification || row.status);
              const hireDate = toValidDate(row.hireDate);
              const updateData = {
                department: safeTrim(row.department),
                positionTitle: safeTrim(row.position),
                classification,
                'employmentInfo.department': safeTrim(row.department),
                'employmentInfo.position': safeTrim(row.position),
                'employmentInfo.classification': classification,
              };
              if (hireDate) {
                updateData.dateOfEmployment = hireDate;
                updateData['employmentInfo.hireDate'] = hireDate;
              }
              // isEvaluator only when actually provided — blank must not demote an existing evaluator
              if (safeTrim(row.isEvaluator ?? '') !== '') {
                updateData.isEvaluator = normalizeIsEvaluator(row.isEvaluator) === true;
              }
              await User.updateOne({ email }, { $set: updateData });
              log.push({ action: 'UPDATED', email });
              console.log(`    → Updated existing employee: ${email}`);
              results.updated++;
              continue;
            }
          }
          const result = await createUser(row, log);
          if (result) {
            if (result.skipped) {
              results.skipped++;
              continue;
            }

            results.created++;
            if (!result.dryRun && result.emailQueued) {
              results.emailsQueued++;
            }
          }
        } else {
          const rowIssues = validateBucketBRow(row);
          if (rowIssues.length > 0) {
            const errorReport = createRowErrorReport(rowNumber, row, rowIssues);
            errorReports.push(errorReport);
            log.push({ action: 'VALIDATION_ERROR', email, error: rowIssues.join('; '), row, rowNumber });
            console.log(errorReport.displayText);
            results.errors++;
            continue;
          }
          // ── Bucket B: patch existing User ──
          const result = await patchUser(row, null, log);
          if (result) results.patched++;
          else results.skipped++;
        }
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          log.push({ action: 'DUPLICATE', email, error: err.message });
          console.log(`    → Duplicate email skipped: ${email}`);
          results.duplicates++;
        } else {
          console.error(`    ✗ Error processing ${email}: ${err.message}`);
          log.push({ action: 'ERROR', email, error: err.message, stack: err.stack });
          results.errors++;
        }
      }
    }

    // Delay between batches
    if (i + BATCH_SIZE < rows.length) {
      console.log(`\n  Batch complete. Waiting ${BATCH_DELAY_MS}ms before next batch...`);
      await sleep(BATCH_DELAY_MS);
    }
  }

  // Display error summary table at the end
  displayErrorSummaryTable(errorReports);

  // ── Summary ──
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║  MIGRATION SUMMARY                                   ║');
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log(`║  Mode       : ${DRY_RUN ? 'DRY-RUN (no writes made)' : 'APPLY'}`.padEnd(54) + '║');
  console.log(`║  Run ID     : ${MIGRATION_RUN_ID.slice(0, 38)}`.padEnd(54) + '║');
  if (BUCKET === 'a') {
  console.log(`║  Created    : ${String(results.created).padEnd(38)}║`);
  console.log(`║  Updated    : ${String(results.updated).padEnd(38)}║`);
  console.log(`║  Conflicts  : ${String(results.conflicts).padEnd(38)}║`);
  console.log(`║  Emails     : ${String(results.emailsQueued).padEnd(38)}║`);
  } else {
  console.log(`║  Patched    : ${String(results.patched).padEnd(38)}║`);
  }
  console.log(`║  Skipped    : ${String(results.skipped).padEnd(38)}║`);
  console.log(`║  Warnings   : ${String(results.warnings).padEnd(38)}║`);
  console.log(`║  Errors     : ${String(results.errors).padEnd(38)}║`);
  console.log('╠══════════════════════════════════════════════════════╣');
  if (results.errors > 0) {
  console.log('║  ⚠  Errors occurred — review detailed log above      ║');
  } else if (DRY_RUN) {
  console.log('║  Dry-run complete. Re-run with --apply to write.     ║');
  } else {
  console.log('║  ✓ Migration complete. Verify accounts before rollout║');
  }
  console.log('╚══════════════════════════════════════════════════════╝\n');

  await mongoose.disconnect();
}

run().catch(err => {
  console.error('\n✗ Migration failed:', err.message);
  mongoose.disconnect();
  process.exit(1);
});

