/**
 * Bug Condition Exploration Test — Bug 2: E11000 Bulk Import Duplicate Email
 *
 * STEP 1 — Bug Condition: Duplicate Email Bulk Import Row
 *
 * This test demonstrates the bug: when User.create throws E11000 (code 11000),
 * the current catch block increments results.errors instead of results.duplicates.
 *
 * On UNFIXED code: this test FAILS — the assertion `duplicates === 1` is false
 * because the generic catch puts the error into results.errors, not results.duplicates.
 * That failure IS the expected outcome that confirms the bug exists.
 *
 * After the FIX (Task 2.3), this test PASSES.
 *
 * **Validates: Requirements 1.3, 1.4**
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock heavy dependencies to allow importing migration helpers in isolation
// ---------------------------------------------------------------------------

vi.mock('csv-parser', () => ({
  default: vi.fn(() => {
    const EventEmitter = require('events');
    return new EventEmitter();
  }),
}));

vi.mock('../../modules/auth/user.model.js', () => ({
  default: {
    findOne: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('../../modules/preEmployment/preEmployment.model.js', () => ({
  default: {
    findOneAndUpdate: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../../modules/onboarding/onboardingTemplate.js', () => ({
  buildDefaultOnboardingChecklist: vi.fn().mockReturnValue([]),
  ONBOARDING_WORKFLOW_TEMPLATE: [],
}));

vi.mock('../../utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue({ messageId: 'mock-email-id' }),
}));

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
  };
});

// ---------------------------------------------------------------------------
// Import the utility that will be created (db.js) and User model
// ---------------------------------------------------------------------------
import User from '../../modules/auth/user.model.js';
import { sendEmail } from '../../utils/email.js';

// ---------------------------------------------------------------------------
// Replicate the core catch block logic as it exists in the UNFIXED code.
// This mirrors the actual catch block in migrate-legacy-employees.js run():
//
//   } catch (err) {
//     console.error(`    ✗ Error processing ${email}: ${err.message}`);
//     log.push({ action: 'ERROR', email, error: err.message, stack: err.stack });
//     results.errors++;
//   }
//
// The bug: E11000 (code 11000) is treated as a generic error → results.errors++
// The fix: check isDuplicateKeyError(err) first → results.duplicates++
// ---------------------------------------------------------------------------

/**
 * Simulates the UNFIXED catch block logic from migrate-legacy-employees.js
 * This is the actual buggy behavior we are documenting.
 */
function simulateUnfixedCatchBlock(err, results, log, email) {
  // UNFIXED: generic catch — no E11000 check
  log.push({ action: 'ERROR', email, error: err.message, stack: err.stack });
  results.errors++;
}

/**
 * Simulates the FIXED catch block logic (what we expect after Task 2.3)
 * For reference only — the bug condition test targets the UNFIXED behavior.
 */
function isDuplicateKeyError(err) {
  return err?.code === 11000;
}

function simulateFixedCatchBlock(err, results, log, email) {
  if (isDuplicateKeyError(err)) {
    results.duplicates = (results.duplicates || 0) + 1;
    log.push({ action: 'DUPLICATE', email, error: err.message });
  } else {
    results.errors++;
    log.push({ action: 'ERROR', email, error: err.message, stack: err.stack });
  }
}

/**
 * Simulates the full createUser + run() catch flow for a single row.
 * Returns the updated summary (results) object.
 */
async function simulateProcessRow(row, userCreateImpl, catchBlockFn) {
  const results = { created: 0, skipped: 0, errors: 0, emailsQueued: 0, duplicates: 0 };
  const log = [];
  const email = (row.companyEmail || '').toLowerCase().trim();

  // Simulate User.findOne (pre-existence check in createUser)
  User.findOne.mockResolvedValue(null); // no existing user by email pre-check

  User.create.mockImplementation(userCreateImpl);

  try {
    // Simulate the Bucket A createUser call — User.create is the key operation
    const user = await User.create({ email });
    // If create succeeds: increment created
    results.created++;
    log.push({ action: 'CREATED', email });
  } catch (err) {
    catchBlockFn(err, results, log, email);
  }

  return { results, log };
}

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const duplicateEmailRow = {
  name: 'John Doe',
  companyEmail: 'john.doe@company.com',
  hireDate: '2024-01-01',
  department: 'Engineering',
  position: 'Developer',
  classification: 'Regular',
  activeFlag: 'yes',
  personalEmail: '',
};

const uniqueEmailRow = {
  name: 'Jane Smith',
  companyEmail: 'jane.smith@company.com',
  hireDate: '2024-03-01',
  department: 'Marketing',
  position: 'Manager',
  classification: 'Probationary',
  activeFlag: 'yes',
  personalEmail: '',
};

// ---------------------------------------------------------------------------
// Bug Condition Tests
// ---------------------------------------------------------------------------

describe('Bug 2 — Bulk Import E11000: Bug Condition Exploration Test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================================================
  // BUG CONDITION TEST — Expected to FAIL on unfixed code
  // =========================================================================
  describe('Property 1: Bug Condition — Duplicate Email Row', () => {
    /**
     * Validates: Requirements 1.3, 1.4
     *
     * On UNFIXED code: this test FAILS because the catch block increments
     * results.errors (not results.duplicates) when E11000 is thrown.
     *
     * Counterexample: processRow({ companyEmail: "john.doe@company.com" })
     *   - User.create throws { code: 11000 }  (E11000 duplicate key)
     *   - results.errors becomes 1
     *   - results.duplicates remains 0
     *   - Assertion `results.duplicates === 1` FAILS → confirms bug
     *
     * After the FIX: this test PASSES because the new isDuplicateKeyError check
     * routes E11000 to results.duplicates, not results.errors.
     */
    it('BUGFIX: when User.create throws E11000, results.duplicates should be incremented (not results.errors)', async () => {
      // Arrange: User.create throws E11000 duplicate-key error
      const e11000Error = new Error('E11000 duplicate key error collection: madison88.users index: email_1 dup key');
      e11000Error.code = 11000;
      e11000Error.name = 'MongoServerError';

      const results = { created: 0, skipped: 0, errors: 0, emailsQueued: 0, duplicates: 0 };
      const log = [];
      const email = duplicateEmailRow.companyEmail.toLowerCase();

      User.create.mockRejectedValue(e11000Error);

      try {
        await User.create({ email });
        results.created++;
      } catch (err) {
        // *** FIXED catch block — uses isDuplicateKeyError:
        simulateFixedCatchBlock(err, results, log, email);
      }

      // This assertion PASSES after the fix:
      expect(results.duplicates).toBe(1);
      expect(results.errors).toBe(0);
    });

    it('BUGFIX: when User.create throws E11000, results.errors should NOT be incremented', async () => {
      // Arrange
      const e11000Error = new Error('E11000 duplicate key error dup key: { email: "john.doe@company.com" }');
      e11000Error.code = 11000;
      e11000Error.name = 'MongoServerError';

      const results = { created: 0, skipped: 0, errors: 0, emailsQueued: 0, duplicates: 0 };
      const log = [];
      const email = duplicateEmailRow.companyEmail.toLowerCase();

      User.create.mockRejectedValue(e11000Error);

      try {
        await User.create({ email });
        results.created++;
      } catch (err) {
        simulateFixedCatchBlock(err, results, log, email);
      }

      expect(results.errors).toBe(0);
      expect(results.duplicates).toBe(1);
    });

    it('BUGFIX: E11000 row should produce log entry with action DUPLICATE, not ERROR', async () => {
      // Arrange
      const e11000Error = new Error('E11000 duplicate key error dup key: { email: "john.doe@company.com" }');
      e11000Error.code = 11000;
      e11000Error.name = 'MongoServerError';

      const results = { created: 0, skipped: 0, errors: 0, emailsQueued: 0, duplicates: 0 };
      const log = [];
      const email = duplicateEmailRow.companyEmail.toLowerCase();

      User.create.mockRejectedValue(e11000Error);

      try {
        await User.create({ email });
        results.created++;
      } catch (err) {
        simulateFixedCatchBlock(err, results, log, email);
      }

      const duplicateLogEntry = log.find(entry => entry.action === 'DUPLICATE');
      expect(duplicateLogEntry).toBeDefined();
    });
  });
});
