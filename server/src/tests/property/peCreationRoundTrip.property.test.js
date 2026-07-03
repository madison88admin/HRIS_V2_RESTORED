import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fc from 'fast-check';
import request from 'supertest';
import app from '../../server.js';
import { connectDB, closeDB } from '../../config/db.js';
import User from '../../modules/employees/employee.model.js';
import PerformanceEvaluation from '../../modules/performance/performance.model.js';
import { createTestUser, makeEmail, makeToken, makePeriod } from '../helpers/testHelpers.js';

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
    await connectDB();
    admin = await createTestUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createTestUser({ email: makeEmail('employee'), role: 'employee', classification: 'Regular' });
    
    // Create 5 evaluators for property-based selection
    for (let i = 0; i < 5; i++) {
      const ev = await createTestUser({ 
        email: makeEmail(`evaluator${i}`), 
        role: 'employee',
        classification: 'Regular',
        positionTitle: i < 2 ? 'Manager' : 'Developer'
      });
      evaluators.push(ev);
    }
  });

  afterAll(async () => {
    await closeDB();
  });

  it('should create and retrieve PE with exact field matching for 1–3 evaluators', async () => {
    // Property-based test: generate 1-3 distinct evaluators and verify round-trip
    const result = await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 3 }).chain(count => 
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
            evaluationPeriod: { periodFrom, periodTo },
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
          expect(String(retrievedPE.employeeId)).toBe(String(employee._id));
          expect(retrievedPE.evaluationType).toBe(createPayload.evaluationType);
          expect(retrievedPE.evaluatorCount).toBe(evaluatorCount);
          expect(String(retrievedPE.evaluator1Id)).toBe(String(selectedEvaluators[0]._id));
          
          if (evaluatorCount >= 2) {
            expect(String(retrievedPE.evaluator2Id)).toBe(String(selectedEvaluators[1]._id));
          } else {
            expect(retrievedPE.evaluator2Id).toBeFalsy();
          }
          
          if (evaluatorCount >= 3) {
            expect(String(retrievedPE.evaluator3Id)).toBe(String(selectedEvaluators[2]._id));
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

    expect(result).toBe(true);
  });

  it('should preserve evaluator IDs across round-trip for each count', async () => {
    // Targeted test: verify 1, 2, 3 evaluator counts separately
    const testCases = [1, 2, 3];

    for (const count of testCases) {
      const selectedEvaluators = evaluators.slice(0, count);
      const { periodFrom, periodTo } = makePeriod(30);

      const createPayload = {
        employeeId: employee._id,
        evaluationType: 'annual',
        evaluationPeriod: { periodFrom, periodTo },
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
      expect(String(retrieved.evaluator1Id)).toBe(String(selectedEvaluators[0]._id));
      if (count >= 2) {
        expect(String(retrieved.evaluator2Id)).toBe(String(selectedEvaluators[1]._id));
      }
      if (count >= 3) {
        expect(String(retrieved.evaluator3Id)).toBe(String(selectedEvaluators[2]._id));
      }

      await PerformanceEvaluation.deleteOne({ _id: createdPE._id });
    }
  });
});
