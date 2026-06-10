/**
 * Preservation Test — Bug 4: Job Progress Polling Response Shape
 *
 * Verifies that normally completed jobs still return the same public progress
 * payload after replacing in-memory storage with MongoDB-backed state.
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

describe('Bug 4 — Bulk Import Job Persistence: Preservation', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await dropTestCollections(['importjobs']);
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('PRESERVE: completed job polling returns the existing response shape', async () => {
    const jobId = 'bulk-import-completed-shape';
    const startTime = new Date('2026-06-10T01:00:00.000Z');
    const results = {
      created: 2,
      patched: 0,
      skipped: 1,
      emailsQueued: 2,
      duplicates: 0,
      errors: 0,
      errorItems: [],
    };

    await ImportJob.create({
      jobId,
      status: 'completed',
      progress: 100,
      message: 'Migration completed successfully',
      bucket: 'b',
      startTime,
      results,
    });

    const req = { params: { jobId } };
    const res = createResponse();
    const next = (error) => {
      throw error;
    };

    await bulkImportProgressController(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual([
      'error',
      'jobId',
      'message',
      'progress',
      'results',
      'startTime',
      'status',
    ]);
    expect(res.body).toMatchObject({
      jobId,
      status: 'completed',
      progress: 100,
      message: 'Migration completed successfully',
      results,
      error: null,
    });
    expect(new Date(res.body.startTime).toISOString()).toBe(startTime.toISOString());
  });
});
