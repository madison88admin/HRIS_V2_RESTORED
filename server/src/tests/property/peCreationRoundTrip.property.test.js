import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';
import express from 'express';

import performanceRouter from '../../modules/performance/performance.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/performance', performanceRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.perrt.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

// The GET endpoint populates evaluator refs, so the id may be a populated
// user object ({ _id, ... }) rather than a plain string.
const resolvedId = (ref) => String(ref?._id ?? ref);

const makePeriod = (daysAgo = 30) => {
  const periodFrom = new Date();
  periodFrom.setDate(periodFrom.getDate() - daysAgo);
  const periodTo = new Date();
  return { periodFrom, periodTo };
};

const createTestUser = async ({
  email,
  role = 'employee',
  classification = 'Probationary',
  positionTitle,
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive: true,
    isVerified: true,
    classification,
    positionTitle,
    personalInfo: {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  });
};

/**
 * Property 1: PE Creation Round-Trip
 * Validates: Requirements 1.1, 1.2, 1.6
 *
 * Test: Generate 1–3 distinct evaluator IDs; create PE; retrieve;
 * assert fields match submitted values exactly
 */
describe('Property 1: PE Creation Round-Trip', () => {
  let admin;
  let employee;
  let evaluators = [];

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    evaluators = [];
    await User.deleteMany({ email: { $regex: new RegExp(`\\.perrt\\.${RUN_ID}@test\\.local$`, 'i') } });
    await PerformanceEvaluation.deleteMany({});

    admin = await createTestUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createTestUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' });

    // Create 5 evaluators for property-based selection
    for (let i = 0; i < 5; i++) {
      const ev = await createTestUser({
        email: makeEmail(`evaluator${i}`),
        role: 'employee',
        classification: 'Regular',
        positionTitle: i < 2 ? 'Manager' : 'Developer',
      });
      evaluators.push(ev);
    }
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.perrt\\.${RUN_ID}@test\\.local$`, 'i') } });
    await PerformanceEvaluation.deleteMany({});
    await disconnectTestDatabase();
  });

  it('should create and retrieve PE with exact field matching for 1–3 evaluators', async () => {
    // Property-based test: generate 1-3 distinct evaluators and verify round-trip
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 3 }).chain((count) =>
          fc.tuple(
            fc.constant(count),
            fc.shuffledSubarray(evaluators.slice(0, Math.min(count + 1, evaluators.length)), {
              minLength: count,
              maxLength: count,
            })
          )
        ),
        async ([evaluatorCount, selectedEvaluators]) => {
          const { periodFrom, periodTo } = makePeriod(30);

          const createPayload = {
            employeeId: employee._id,
            evaluationType: '1st-month',
            periodFrom,
            periodTo,
            evaluatorCount,
            evaluator1Id: selectedEvaluators[0]._id,
            evaluator2Id: evaluatorCount >= 2 ? selectedEvaluators[1]._id : undefined,
            evaluator3Id: evaluatorCount >= 3 ? selectedEvaluators[2]._id : undefined,
          };

          // Create PE
          const createRes = await request(app)
            .post('/api/performance')
            .set('Authorization', makeToken(admin))
            .send(createPayload);

          expect(createRes.status).toBe(201);
          expect(createRes.body.data).toBeDefined();
          const createdPE = createRes.body.data;
          const peId = createdPE._id;

          // Retrieve PE
          const getRes = await request(app)
            .get(`/api/performance/${peId}`)
            .set('Authorization', makeToken(admin));

          expect(getRes.status).toBe(200);
          const retrievedPE = getRes.body.data;

          // Assert fields match exactly
          expect(String(retrievedPE.employeeId?._id ?? retrievedPE.employeeId)).toBe(String(employee._id));
          expect(retrievedPE.evaluationType).toBe(createPayload.evaluationType);
          expect(retrievedPE.evaluatorCount).toBe(evaluatorCount);
          expect(resolvedId(retrievedPE.evaluator1Id)).toBe(String(selectedEvaluators[0]._id));

          if (evaluatorCount >= 2) {
            expect(resolvedId(retrievedPE.evaluator2Id)).toBe(String(selectedEvaluators[1]._id));
          } else {
            expect(retrievedPE.evaluator2Id).toBeFalsy();
          }

          if (evaluatorCount >= 3) {
            expect(resolvedId(retrievedPE.evaluator3Id)).toBe(String(selectedEvaluators[2]._id));
          } else {
            expect(retrievedPE.evaluator3Id).toBeFalsy();
          }

          // Verify status starts at 'draft' or 'self-rating'
          expect(['draft', 'self-rating']).toContain(retrievedPE.status);

          // Clean up
          await PerformanceEvaluation.deleteOne({ _id: peId });
        }
      ),
      { numRuns: 10 } // 10 iterations for property-based testing
    );
  });

  it('should preserve evaluator IDs across round-trip for each count', async () => {
    // Targeted test: verify 1, 2, 3 evaluator counts separately
    const testCases = [1, 2, 3];

    for (const count of testCases) {
      const selectedEvaluators = evaluators.slice(0, count);
      const { periodFrom, periodTo } = makePeriod(30);

      const createPayload = {
        employeeId: employee._id,
        evaluationType: '3rd-month',
        periodFrom,
        periodTo,
        evaluatorCount: count,
        evaluator1Id: selectedEvaluators[0]._id,
        evaluator2Id: count >= 2 ? selectedEvaluators[1]._id : undefined,
        evaluator3Id: count >= 3 ? selectedEvaluators[2]._id : undefined,
      };

      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send(createPayload);

      expect(createRes.status).toBe(201);
      const createdPE = createRes.body.data;

      // Retrieve and verify
      const getRes = await request(app)
        .get(`/api/performance/${createdPE._id}`)
        .set('Authorization', makeToken(admin));

      const retrieved = getRes.body.data;

      // Verify counts match
      expect(retrieved.evaluatorCount).toBe(count);

      // Verify each evaluator ID is preserved
      expect(resolvedId(retrieved.evaluator1Id)).toBe(String(selectedEvaluators[0]._id));
      if (count >= 2) {
        expect(resolvedId(retrieved.evaluator2Id)).toBe(String(selectedEvaluators[1]._id));
      }
      if (count >= 3) {
        expect(resolvedId(retrieved.evaluator3Id)).toBe(String(selectedEvaluators[2]._id));
      }

      await PerformanceEvaluation.deleteOne({ _id: createdPE._id });
    }
  });
});
