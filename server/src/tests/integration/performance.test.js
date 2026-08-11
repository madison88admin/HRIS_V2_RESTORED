import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import performanceRouter from '../../modules/performance/performance.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import Notification from '../../modules/notifications/notification.model.js';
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
const makeEmail = (label) => `${label}.performance.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
  classification = 'Probationary',
  employmentStatus = 'probationary',
  dateOfEmployment,
  positionTitle,
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    classification,
    employmentStatus,
    positionTitle,
    dateOfEmployment,
    personalInfo: {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  });
};

const makePeriod = (days = 30) => {
  const periodFrom = new Date();
  periodFrom.setDate(periodFrom.getDate() - days);
  const periodTo = new Date();
  return { periodFrom, periodTo };
};

// Score fixtures use the current scoring factor set. kpi2/kpi3 are
// future-period placeholders and are not rated in any stage.
const fullScores = {
  kpi1: 20,
  teamKpi: 10,
  qualityOfWork: 20,
  accuracy: 15,
  customerSatisfaction: 15,
  mvvEmbrace: 10,
  humanRelations: 10,
};

// For supervisor/evaluator ratings - excludes HR-only adherenceCRR
const supervisorScores = {
  kpi1: 20,
  teamKpi: 10,
  qualityOfWork: 20,
  accuracy: 15,
  customerSatisfaction: 15,
  mvvEmbrace: 10,
  humanRelations: 10,
};

// Self-rating requires a non-empty comment for every self-rated factor
const selfComments = {
  kpi1: 'Good KPI performance.',
  teamKpi: 'Strong team collaboration.',
  qualityOfWork: 'Quality work delivered.',
  accuracy: 'Accurate output.',
  customerSatisfaction: 'Positive customer feedback.',
  mvvEmbrace: 'Aligned with company values.',
  humanRelations: 'Good interpersonal skills.',
};

// Supervisor rating requires all five narrative sections to be non-empty
const validSections = {
  strengths: 'Strong output.',
  progress: 'Continued improvement.',
  mistakes: 'Minor issues to address.',
  corrections: 'Will continue coaching.',
  overallComment: 'Overall performance is satisfactory.',
};

describe('Performance Evaluation API', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.performance\\.${RUN_ID}@test\\.local$`, 'i') } });
    await PerformanceEvaluation.deleteMany({});
    await Notification.deleteMany({});
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.performance\\.${RUN_ID}@test\\.local$`, 'i') } });
    await PerformanceEvaluation.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('creates PE, completes self + supervisor rating, and acknowledges', async () => {
    const admin = await createUser({ email: makeEmail('admin'), role: 'admin', classification: 'Regular' });
    const evaluator = await createUser({ email: makeEmail('evaluator'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data?.status).toBe('self-rating');

    const peId = createRes.body.data._id;

    const selfRes = await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    expect(selfRes.status).toBe(200);
    expect(selfRes.body.data?.status).toBe('supervisor-rating');

    const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Exceeds expectations on KPIs.',
          teamKpi: 'Excellent team contributor.',
          qualityOfWork: 'High quality output.',
          accuracy: 'Very accurate work.',
          customerSatisfaction: 'Customer feedback positive.',
          mvvEmbrace: 'Lives company values.',
          humanRelations: 'Positive team presence.',
        },
      });

    expect(supervisorRes.status).toBe(200);
    expect(supervisorRes.body.data?.status).toBe('under-review');
    expect(supervisorRes.body.data?.totalScore).toBe(100);
    expect(supervisorRes.body.data?.overallRating).toBe('S');

    // HR rates adherenceCRR — required before the employee can acknowledge
    const hrReviewRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({ scores: { adherenceCRR: 10 } });
    expect(hrReviewRes.status).toBe(200);
    expect(hrReviewRes.body.data?.scores?.adherenceCRR?.hr).toBe(10);

    const evaluatorSelfRated = await Notification.find({
      userId: evaluator._id,
      type: 'pe_self_rated',
    }).lean();

    expect(evaluatorSelfRated.some((item) => item.eventKey === `pe_self_rated_${peId}_evaluator_${evaluator._id}`)).toBe(true);

    const acknowledgeRes = await request(app)
      .patch(`/api/performance/${peId}/acknowledge`)
      .set('Authorization', makeToken(employee));

    expect(acknowledgeRes.status).toBe(200);
    expect(acknowledgeRes.body.data?.status).toBe('acknowledged');
    expect(acknowledgeRes.body.data?.acknowledgedAt).toBeTruthy();
    expect(acknowledgeRes.body.data?.disposition).toBe('next-pe');
  });

  it('admin sets disposition to fail and triggers PIP', async () => {
    const admin = await createUser({ email: makeEmail('admin-fail'), role: 'admin', classification: 'Regular' });
    const evaluator = await createUser({ email: makeEmail('evaluator-fail'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee-fail'), role: 'employee', classification: 'Probationary' });

    // First, create and complete 1st-month evaluation
    const { periodFrom: p1From, periodTo: p1To } = makePeriod(30);
    const pe1Res = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom: p1From,
        periodTo: p1To,
      });

    const pe1Id = pe1Res.body.data._id;

    await request(app)
      .patch(`/api/performance/${pe1Id}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: {
          kpi1: 20,
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 18,
          customerSatisfaction: 18,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${pe1Id}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Strong performance',
          teamKpi: 'Good teamwork',
          qualityOfWork: 'High quality',
          accuracy: 'Accurate',
          customerSatisfaction: 'Positive',
          mvvEmbrace: 'Engaged',
          humanRelations: 'Collaborative',
        },
      });

    await request(app)
      .patch(`/api/performance/${pe1Id}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({ scores: { adherenceCRR: 10 } });

    await request(app)
      .patch(`/api/performance/${pe1Id}/acknowledge`)
      .set('Authorization', makeToken(employee));

    // Now create 3rd-month evaluation with low scores
    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '3rd-month',
        periodFrom,
        periodTo,
      });

    expect(createRes.status).toBe(201);

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: {
          kpi1: 10,
          teamKpi: 5,
          qualityOfWork: 10,
          accuracy: 5,
          customerSatisfaction: 5,
          mvvEmbrace: 0,
          humanRelations: 5,
        },
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: {
          kpi1: 10,
          teamKpi: 5,
          qualityOfWork: 10,
          accuracy: 5,
          customerSatisfaction: 5,
          mvvEmbrace: 0,
          humanRelations: 5,
        },
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Low output',
          teamKpi: 'Minimal teamwork',
          qualityOfWork: 'Poor quality',
          accuracy: 'Many errors',
          customerSatisfaction: 'Complaints',
          mvvEmbrace: 'Not engaged',
          humanRelations: 'Conflict',
        },
      });

    const dispositionRes = await request(app)
      .patch(`/api/performance/${peId}/disposition`)
      .set('Authorization', makeToken(admin))
      .send({ disposition: 'fail' });

    expect(dispositionRes.status).toBe(200);
    expect(dispositionRes.body.data?.disposition).toBe('fail');

    const updated = await User.findById(employee._id).lean();
    expect(updated?.pip?.active).toBe(true);
    expect(updated?.pip?.peId?.toString()).toBe(peId);
  });

  it('admin sets disposition to regularize and updates employee status', async () => {
    const admin = await createUser({ email: makeEmail('admin-reg'), role: 'admin', classification: 'Regular' });
    const evaluator = await createUser({ email: makeEmail('evaluator-reg'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee-reg'), role: 'employee', classification: 'Probationary' });

    // First, create and complete 1st-month evaluation
    const { periodFrom: p1From, periodTo: p1To } = makePeriod(30);
    const pe1Res = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom: p1From,
        periodTo: p1To,
      });

    const pe1Id = pe1Res.body.data._id;

    await request(app)
      .patch(`/api/performance/${pe1Id}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: {
          kpi1: 20,
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 18,
          customerSatisfaction: 18,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${pe1Id}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Strong performance',
          teamKpi: 'Good teamwork',
          qualityOfWork: 'High quality',
          accuracy: 'Accurate',
          customerSatisfaction: 'Positive',
          mvvEmbrace: 'Engaged',
          humanRelations: 'Collaborative',
        },
      });

    await request(app)
      .patch(`/api/performance/${pe1Id}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({ scores: { adherenceCRR: 10 } });

    await request(app)
      .patch(`/api/performance/${pe1Id}/acknowledge`)
      .set('Authorization', makeToken(employee));

    // Then, create and complete 3rd-month evaluation
    const { periodFrom: p3From, periodTo: p3To } = makePeriod(90);
    const pe3Res = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '3rd-month',
        periodFrom: p3From,
        periodTo: p3To,
      });

    const pe3Id = pe3Res.body.data._id;

    await request(app)
      .patch(`/api/performance/${pe3Id}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: {
          kpi1: 20,
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 18,
          customerSatisfaction: 18,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${pe3Id}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Excellent performance',
          teamKpi: 'Excellent teamwork',
          qualityOfWork: 'High quality',
          accuracy: 'Very accurate',
          customerSatisfaction: 'Positive feedback',
          mvvEmbrace: 'Fully engaged',
          humanRelations: 'Great collaboration',
        },
      });

    await request(app)
      .patch(`/api/performance/${pe3Id}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({ scores: { adherenceCRR: 10 } });

    await request(app)
      .patch(`/api/performance/${pe3Id}/acknowledge`)
      .set('Authorization', makeToken(employee));

    // Finally, create 5th-month evaluation with high scores
    const { periodFrom, periodTo } = makePeriod(150);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '5th-month',
        periodFrom,
        periodTo,
      });

    expect(createRes.status).toBe(201);

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: {
          kpi1: 20,
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 18,
          customerSatisfaction: 18,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Excellent KPI performance',
          teamKpi: 'Excellent teamwork',
          qualityOfWork: 'High quality work',
          accuracy: 'Accurate work',
          customerSatisfaction: 'Positive customer feedback',
          mvvEmbrace: 'Fully engaged with values',
          humanRelations: 'Great collaboration',
        },
      });

    const dispositionRes = await request(app)
      .patch(`/api/performance/${peId}/disposition`)
      .set('Authorization', makeToken(admin))
      .send({ disposition: 'regularize' });

    expect(dispositionRes.status).toBe(200);
    expect(dispositionRes.body.data?.disposition).toBe('regularize');

    const updated = await User.findById(employee._id).lean();
    expect(updated?.status).toBe('regular');
    expect(updated?.employmentInfo?.classification).toBe('Regular');
    expect(updated?.onboardingPhase).toBe('complete');
  });

  it('role guards: employee blocked on list + supervisor rating', async () => {
    const admin = await createUser({ email: makeEmail('admin-guard'), role: 'admin', classification: 'Regular' });
    const evaluator = await createUser({ email: makeEmail('evaluator-guard'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee-guard'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
      });

    const peId = createRes.body.data._id;

    const listRes = await request(app)
      .get('/api/performance')
      .set('Authorization', makeToken(employee));
    expect(listRes.status).toBe(403);

    const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(employee))
      .send({ scores: fullScores, sections: {} });
    expect(supervisorRes.status).toBe(403);
  });

  it('assigned HR evaluator cannot rate HR-only factors', async () => {
    const admin = await createUser({ email: makeEmail('admin-evaluator'), role: 'admin', classification: 'Regular' });
    const evaluator = await createUser({ email: makeEmail('evaluator-hr'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee-evaluator'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluatorId: evaluator._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: {
          kpi1: 18,
          teamKpi: 9,
          qualityOfWork: 10,
          accuracy: 10,
          customerSatisfaction: 10,
          mvvEmbrace: 9,
          humanRelations: 10,
        },
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: {
          kpi1: 18,
          teamKpi: 9,
          mvvEmbrace: 9,
          qualityOfWork: 10,
          accuracy: 20,
          customerSatisfaction: 20,
          humanRelations: 10,
          adherenceCRR: 12,
        },
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Strong KPI performance',
          teamKpi: 'Good teamwork',
          qualityOfWork: 'High quality output',
          accuracy: 'Very accurate',
          customerSatisfaction: 'Customer feedback positive',
          mvvEmbrace: 'Engaged with values',
          humanRelations: 'Collaborative',
        },
      });

    // The strict factor allow-list rejects HR-only factors from assigned evaluators
    expect(supervisorRes.status).toBe(400);
    expect(supervisorRes.body.message).toContain('do not apply: adherenceCRR');
  });

  // =========================================================================
  // Task 6.12: Integration tests for submitEvaluator2Rating and submitEvaluator3Rating
  // =========================================================================

  // Scenario 1: Success with valid scores (evaluatorCount=2)
  it('6.12.1: Evaluator2 submission succeeds with valid scores and transitions to under-review', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-1'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-1'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-1'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e2-1'), role: 'employee', classification: 'Probationary' });

    // Create PE with evaluatorCount=2 (evaluator1 + evaluator2)
    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 2,
      });

    expect(createRes.status).toBe(201);
    const peId = createRes.body.data._id;

    // Self-rating
    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    // Supervisor rating
    const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Exceeds expectations on KPIs.',
          teamKpi: 'Excellent team contributor.',
          qualityOfWork: 'High quality output.',
          accuracy: 'Very accurate work.',
          customerSatisfaction: 'Customer feedback positive.',
          mvvEmbrace: 'Lives company values.',
          humanRelations: 'Positive team presence.',
        },
      });

    expect(supervisorRes.status).toBe(200);
    expect(supervisorRes.body.data?.status).toBe('evaluator2-review');

    // Evaluator2 rating with valid scores and comments for changed factors
    const evaluator2Res = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: {
          kpi1: 19, // Changed from 20
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 15,
          customerSatisfaction: 15,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        comments: {
          kpi1: 'After review, slightly lower performance noted.',
        },
        overallComment: 'Overall rating adjusted after careful review.',
      });

    expect(evaluator2Res.status).toBe(200);
    expect(evaluator2Res.body.data?.status).toBe('under-review');
    expect(evaluator2Res.body.data?.evaluator2RatedAt).toBeTruthy();
    expect(evaluator2Res.body.data?.evaluator2RatedBy?.toString()).toBe(evaluator2._id.toString());
    expect(evaluator2Res.body.data?.evaluator2Scores?.kpi1).toBe(19);
    expect(evaluator2Res.body.data?.totalScore).toBe(99); // 19+10+20+15+15+10+10
  });

  // Scenario 2: Access control — wrong evaluator (403)
  it('6.12.2: Evaluator2 submission rejected (403) when submitted by non-assigned user', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-2'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-2'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-2'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const wrongUser = await createUser({ email: makeEmail('wronguser-e2-2'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee-e2-2'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 2,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Good', teamKpi: 'Good', qualityOfWork: 'Good', accuracy: 'Good',
          customerSatisfaction: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
        },
      });

    // Wrong user attempts to submit evaluator2 rating
    const wrongRes = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(wrongUser))
      .send({
        scores: supervisorScores,
        comments: {},
        overallComment: 'Overall rating aligned with the supervisor.',
      });

    expect(wrongRes.status).toBe(403);
    expect(wrongRes.body.message).toContain('Forbidden');
  });

  // Scenario 3: Status validation — reject wrong PE status (409)
  it('6.12.3: Evaluator2 submission rejected (409) when PE not in evaluator2-review status', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-3'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-3'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-3'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e2-3'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 2,
      });

    const peId = createRes.body.data._id;

    // Attempt evaluator2 rating while PE is still in self-rating status
    const earlyRes = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: supervisorScores,
        comments: {},
        overallComment: 'Overall rating aligned with the supervisor.',
      });

    expect(earlyRes.status).toBe(409);
    expect(earlyRes.body.message).toContain('not open for this PE');
  });

  // Scenario 4: Comment requirement — reject missing comment for changed factor (400)
  it('6.12.4: Evaluator2 submission rejected (400) when comment missing for changed factor', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-4'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-4'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-4'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e2-4'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 2,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Good', teamKpi: 'Good', qualityOfWork: 'Good', accuracy: 'Good',
          customerSatisfaction: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
        },
      });

    // Try to submit with changed score but missing/short comment
    const noCommentRes = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: {
          kpi1: 19, // Changed from 20
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 15,
          customerSatisfaction: 15,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        comments: {
          kpi1: 'Short', // Less than 10 characters
        },
        overallComment: 'Overall rating adjusted after careful review.',
      });

    expect(noCommentRes.status).toBe(400);
    expect(noCommentRes.body.message).toContain('Comment required');
  });

  // Scenario 5: Total score out of range (400)
  it('6.12.5: Evaluator2 submission rejected (400) when total score outside [0, 100]', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-5'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-5'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-5'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e2-5'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 2,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Good', teamKpi: 'Good', qualityOfWork: 'Good', accuracy: 'Good',
          customerSatisfaction: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
        },
      });

    // Submit scores that exceed 100 total
    const outOfRangeRes = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: {
          kpi1: 25, // Too high, will exceed 100
          teamKpi: 15,
          qualityOfWork: 25,
          accuracy: 25,
          customerSatisfaction: 25,
          mvvEmbrace: 15,
          humanRelations: 15,
        },
        comments: {
          kpi1: 'High performance noted, with strong leadership.',
          teamKpi: 'High performance noted, with strong leadership.',
          qualityOfWork: 'High performance noted, with strong leadership.',
          accuracy: 'High performance noted, with strong leadership.',
          customerSatisfaction: 'High performance noted, with strong leadership.',
          mvvEmbrace: 'High performance noted, with strong leadership.',
          humanRelations: 'High performance noted, with strong leadership.',
        },
        overallComment: 'Overall rating exceeds expectations in all areas.',
      });

    expect(outOfRangeRes.status).toBe(400);
    expect(outOfRangeRes.body.message).toContain('range');
  });

  // Scenario 6: Status transition with evaluatorCount=3
  it('6.12.6: Evaluator2 submission transitions to evaluator3-review when evaluatorCount=3', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-6'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-6'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-6'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const evaluator3 = await createUser({ email: makeEmail('evaluator3-e2-6'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e2-6'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluator3Id: evaluator3._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 3,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Good', teamKpi: 'Good', qualityOfWork: 'Good', accuracy: 'Good',
          customerSatisfaction: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
        },
      });

    expect(supervisorRes.body.data?.status).toBe('evaluator2-review');

    // Evaluator2 submission
    const evaluator2Res = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: supervisorScores,
        comments: {},
        overallComment: 'Overall rating aligned with the supervisor.',
      });

    expect(evaluator2Res.status).toBe(200);
    expect(evaluator2Res.body.data?.status).toBe('evaluator3-review');
    expect(evaluator2Res.body.data?.evaluator2RatedAt).toBeTruthy();
  });

  // Scenario 7: Evaluator3 success with valid scores and correct status transition
  it('6.12.7: Evaluator3 submission succeeds with valid scores and transitions to under-review', async () => {
    const admin = await createUser({ email: makeEmail('admin-e3-7'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e3-7'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e3-7'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const evaluator3 = await createUser({ email: makeEmail('evaluator3-e3-7'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e3-7'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluator3Id: evaluator3._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 3,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Good', teamKpi: 'Good', qualityOfWork: 'Good', accuracy: 'Good',
          customerSatisfaction: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
        },
      });

    await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: supervisorScores,
        comments: {},
        overallComment: 'Overall rating aligned with the supervisor.',
      });

    // Evaluator3 submission with some score changes
    const evaluator3Res = await request(app)
      .patch(`/api/performance/${peId}/evaluator3-rating`)
      .set('Authorization', makeToken(evaluator3))
      .send({
        scores: {
          kpi1: 19,
          teamKpi: 10,
          qualityOfWork: 20,
          accuracy: 15,
          customerSatisfaction: 15,
          mvvEmbrace: 10,
          humanRelations: 10,
        },
        comments: {
          kpi1: 'Upon further review, slight reduction in KPI performance.',
        },
        overallComment: 'Overall rating aligned after careful review.',
      });

    expect(evaluator3Res.status).toBe(200);
    expect(evaluator3Res.body.data?.status).toBe('under-review');
    expect(evaluator3Res.body.data?.evaluator3RatedAt).toBeTruthy();
    expect(evaluator3Res.body.data?.evaluator3RatedBy?.toString()).toBe(evaluator3._id.toString());
    expect(evaluator3Res.body.data?.evaluator3Scores?.kpi1).toBe(19);
  });

  // Scenario 8: Data persistence — verify all fields persisted correctly
  it('6.12.8: Evaluator2/3 scores and metadata correctly persisted on PE record', async () => {
    const admin = await createUser({ email: makeEmail('admin-e2-8'), role: 'admin', classification: 'Regular' });
    const evaluator1 = await createUser({ email: makeEmail('evaluator1-e2-8'), role: 'hr', classification: 'Regular' });
    const evaluator2 = await createUser({ email: makeEmail('evaluator2-e2-8'), role: 'hr', classification: 'Regular', positionTitle: 'Manager' });
    const employee = await createUser({ email: makeEmail('employee-e2-8'), role: 'employee', classification: 'Probationary' });

    const { periodFrom, periodTo } = makePeriod(30);
    const createRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        evaluator1Id: evaluator1._id.toString(),
        evaluator2Id: evaluator2._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
        evaluatorCount: 2,
      });

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({
        scores: fullScores,
        employeeComment: 'Self review submitted.',
        factorComments: selfComments,
      });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator1))
      .send({
        scores: supervisorScores,
        sections: validSections,
        supervisorFactorComments: {
          kpi1: 'Good', teamKpi: 'Good', qualityOfWork: 'Good', accuracy: 'Good',
          customerSatisfaction: 'Good', mvvEmbrace: 'Good', humanRelations: 'Good',
        },
      });

    const evaluator2Scores = {
      kpi1: 19,
      teamKpi: 9,
      qualityOfWork: 19,
      accuracy: 17,
      customerSatisfaction: 16,
      mvvEmbrace: 11,
      humanRelations: 9,
    };

    const evaluator2Comments = {
      kpi1: 'Performance review reveals slightly lower output.',
      teamKpi: 'Strong performance above expectations.',
      qualityOfWork: 'Quality slightly below target after review.',
      accuracy: 'Accuracy below target after review.',
      customerSatisfaction: 'Customer feedback indicates room for improvement.',
      mvvEmbrace: 'Values alignment slightly above expectations.',
      humanRelations: 'Collaboration slightly below expectations.',
    };

    const evaluator2Res = await request(app)
      .patch(`/api/performance/${peId}/evaluator2-rating`)
      .set('Authorization', makeToken(evaluator2))
      .send({
        scores: evaluator2Scores,
        comments: evaluator2Comments,
        overallComment: 'Overall rating adjusted after careful review.',
      });

    expect(evaluator2Res.status).toBe(200);

    // Fetch the PE record to verify all fields persisted
    const getRes = await request(app)
      .get(`/api/performance/${peId}`)
      .set('Authorization', makeToken(admin));

    expect(getRes.status).toBe(200);
    const pe = getRes.body.data;

    // Verify evaluator2 scores persisted
    expect(pe.evaluator2Scores).toBeDefined();
    expect(pe.evaluator2Scores.kpi1).toBe(19);
    expect(pe.evaluator2Scores.teamKpi).toBe(9);
    expect(pe.evaluator2Scores.qualityOfWork).toBe(19);

    // Verify evaluator2 factor comments persisted
    expect(pe.evaluator2FactorComments).toBeDefined();
    expect(pe.evaluator2FactorComments.kpi1).toContain('slightly lower');
    expect(pe.evaluator2FactorComments.teamKpi).toContain('above expectations');

    // Verify timestamps persisted
    expect(pe.evaluator2RatedAt).toBeTruthy();
    expect(pe.evaluator2RatedBy?.toString()).toBe(evaluator2._id.toString());

    // Verify status transition
    expect(pe.status).toBe('under-review');
    expect(pe.underReviewAt).toBeTruthy();
  });
});
