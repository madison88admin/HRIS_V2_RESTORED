/**
 * Bug Condition Exploration Test — Bug 4: Job Lost After Server Restart
 *
 * The fixed controller reads progress from MongoDB, so a job created before a
 * process restart remains available when process-local state is gone.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
  dropTestCollections,
} from '../helpers/testDb.js';
import ImportJob from '../../modules/bulk-import/importJob.model.js';
import { bulkImportProgressController } from '../../modules/bulk-import/bulk-import.controller.js';

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Bug 4 — Bulk Import Job Persistence: Bug Condition', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await dropTestCollections(['importjobs']);
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('BUGFIX: progress polling returns persisted job state after process-local state is gone', async () => {
    const jobId = 'bulk-import-restart-counterexample';
    const startTime = new Date('2026-06-10T00:00:00.000Z');

    await ImportJob.create({
      jobId,
      status: 'running',
      progress: 45,
      message: 'Processing batch 5...',
      bucket: 'a',
      startTime,
    });

    const req = { params: { jobId } };
    const res = createResponse();
    const next = (error) => {
      throw error;
    };

    await bulkImportProgressController(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      jobId,
      status: 'running',
      progress: 45,
      message: 'Processing batch 5...',
      results: null,
      error: null,
    });
    expect(new Date(res.body.startTime).toISOString()).toBe(startTime.toISOString());
  });
});
