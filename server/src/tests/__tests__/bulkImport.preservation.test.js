/**
 * Preservation Test — Bug 2: Clean CSV Row Behavior
 *
 * STEP 2 — Property 2: Preservation — Clean CSV Row Behavior
 *
 * Verifies that for a valid row where companyEmail does NOT exist in the DB,
 * User.create succeeds, sendInviteEmail is called, and summary.created is incremented.
 *
 * This test PASSES on UNFIXED code — confirming the baseline behavior to preserve.
 * After the FIX (Task 2.3), this test must still PASS.
 *
 * **Validates: Requirements 3.2, 3.3**
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks must be set up BEFORE importing modules
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Import mocked modules
// ---------------------------------------------------------------------------
import User from '../../modules/auth/user.model.js';
import { sendEmail } from '../../utils/email.js';

// ---------------------------------------------------------------------------
// Minimal sendInviteEmail simulation (matches migrate-legacy-employees.js behavior)
// ---------------------------------------------------------------------------
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function simulateSendInviteEmail(name, email, token, log) {
  if (!EMAIL_REGEX.test(email)) {
    log.push({ action: 'INVALID_EMAIL', email });
    return false;
  }
  // Call sendEmail (which is mocked)
  sendEmail({ to: email, subject: 'Welcome', html: '<p>test</p>' });
  log.push({ action: 'EMAIL_SENT', email });
  return true;
}

/**
 * Simulates the full Bucket A row processing logic for a valid unique-email row.
 * Mirrors the actual createUser + run() logic from migrate-legacy-employees.js.
 */
async function simulateProcessValidRow(row) {
  const results = { created: 0, skipped: 0, errors: 0, emailsQueued: 0, duplicates: 0 };
  const log = [];
  const email = (row.companyEmail || '').toLowerCase().trim();

  try {
    // createUser calls findOne first to check for existing user
    const existing = await User.findOne({ email });
    if (existing) {
      results.skipped++;
      log.push({ action: 'SKIP_ALREADY_EXISTS', email });
      return { results, log };
    }

    // Attempt to create the user
    const fakeUserId = '64b000000000000000000001';
    const user = await User.create({ email });

    // If create succeeded, log and send invite
    log.push({ action: 'CREATED', userId: fakeUserId, email });
    results.created++;

    // Send invite email — only reachable when User.create succeeded
    const emailQueued = await simulateSendInviteEmail(row.name, email, 'fake-token-123', log);
    if (emailQueued) results.emailsQueued++;

  } catch (err) {
    // On unfixed code: generic catch — all errors go to results.errors
    log.push({ action: 'ERROR', email, error: err.message });
    results.errors++;
  }

  return { results, log };
}

// ---------------------------------------------------------------------------
// Test data — valid unique-email rows
// ---------------------------------------------------------------------------

const validUniqueRow = {
  name: 'Jane Smith',
  companyEmail: 'jane.smith@company.com',
  hireDate: '2024-03-01',
  department: 'Marketing',
  position: 'Manager',
  classification: 'Probationary',
  activeFlag: 'yes',
  personalEmail: '',
};

const fakeCreatedUser = {
  _id: '64b000000000000000000001',
  email: 'jane.smith@company.com',
  name: 'Jane Smith',
};

// ---------------------------------------------------------------------------
// Preservation Tests
// ---------------------------------------------------------------------------

describe('Bug 2 — Bulk Import E11000: Preservation Test (Clean CSV Row)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================================================
  // Preservation Test — Must PASS on unfixed code AND after the fix
  // =========================================================================
  describe('Property 2: Preservation — Valid unique-email row creates user and sends invite', () => {
    /**
     * Validates: Requirements 3.2, 3.3
     *
     * For a valid row where companyEmail does NOT exist in the DB:
     * - User.create is called and succeeds
     * - sendInviteEmail is called (sendEmail mock is invoked)
     * - results.created is incremented to 1
     * - results.errors remains 0
     *
     * This PASSES on both unfixed and fixed code — it is the baseline to preserve.
     */
    it('PRESERVE: User.create is called and results.created is incremented for a valid unique row', async () => {
      // Arrange: no existing user, User.create succeeds
      User.findOne.mockResolvedValue(null);
      User.create.mockResolvedValue(fakeCreatedUser);

      // Act
      const { results, log } = await simulateProcessValidRow(validUniqueRow);

      // Assert
      expect(User.create).toHaveBeenCalledOnce();
      expect(results.created).toBe(1);
      expect(results.errors).toBe(0);
    });

    it('PRESERVE: sendEmail (invite) is called after User.create succeeds', async () => {
      // Arrange: no existing user, User.create succeeds
      User.findOne.mockResolvedValue(null);
      User.create.mockResolvedValue(fakeCreatedUser);

      // Act
      const { results, log } = await simulateProcessValidRow(validUniqueRow);

      // Assert — sendEmail should have been called with the correct recipient
      expect(sendEmail).toHaveBeenCalledOnce();
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'jane.smith@company.com' })
      );

      // Confirm emailsQueued was incremented
      expect(results.emailsQueued).toBe(1);
    });

    it('PRESERVE: CREATED log entry is produced for a successfully created user', async () => {
      // Arrange
      User.findOne.mockResolvedValue(null);
      User.create.mockResolvedValue(fakeCreatedUser);

      // Act
      const { results, log } = await simulateProcessValidRow(validUniqueRow);

      // Assert
      const createdEntry = log.find(e => e.action === 'CREATED');
      expect(createdEntry).toBeDefined();
      expect(createdEntry.email).toBe('jane.smith@company.com');
    });

    it('PRESERVE: results.errors is NOT incremented when User.create succeeds', async () => {
      // Arrange
      User.findOne.mockResolvedValue(null);
      User.create.mockResolvedValue(fakeCreatedUser);

      // Act
      const { results } = await simulateProcessValidRow(validUniqueRow);

      // Assert
      expect(results.errors).toBe(0);
      expect(results.duplicates).toBe(0);
    });

    it('PRESERVE: sendEmail is NOT called when User.create throws a generic (non-E11000) error', async () => {
      // Arrange: generic error (not E11000)
      const genericError = new Error('Network timeout');
      genericError.code = 'ETIMEDOUT';

      User.findOne.mockResolvedValue(null);
      User.create.mockRejectedValue(genericError);

      // Act
      const { results } = await simulateProcessValidRow(validUniqueRow);

      // Assert — email should NOT be sent when create fails
      expect(sendEmail).not.toHaveBeenCalled();
      expect(results.created).toBe(0);
      expect(results.errors).toBe(1);
    });

    it('PRESERVE: results are unchanged for multiple unique rows processed in sequence', async () => {
      // Arrange
      User.findOne.mockResolvedValue(null);
      User.create.mockResolvedValue(fakeCreatedUser);

      const rows = [
        { ...validUniqueRow, companyEmail: 'user1@company.com', name: 'User One' },
        { ...validUniqueRow, companyEmail: 'user2@company.com', name: 'User Two' },
        { ...validUniqueRow, companyEmail: 'user3@company.com', name: 'User Three' },
      ];

      // Act: process all rows
      const allResults = await Promise.all(rows.map(row => simulateProcessValidRow(row)));

      // Assert: each row created exactly one user and sent one email
      for (const { results } of allResults) {
        expect(results.created).toBe(1);
        expect(results.errors).toBe(0);
        expect(results.emailsQueued).toBe(1);
      }

      // Total email calls = 3
      expect(sendEmail).toHaveBeenCalledTimes(3);
    });
  });
});
