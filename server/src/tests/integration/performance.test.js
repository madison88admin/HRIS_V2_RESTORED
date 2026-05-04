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
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    classification,
    employmentStatus,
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

const fullScores = {
  productivity: 20,
  quality: 20,
  mvvEmbrace: 10,
  initiative: 10,
  attendance: 18,
  adherenceCRR: 12,
  humanRelations: 10,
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
        factorComments: { productivity: 'Good output.' },
      });

    expect(selfRes.status).toBe(200);
    expect(selfRes.body.data?.status).toBe('supervisor-rating');

    const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({
        scores: fullScores,
        sections: {
          strengths: 'Strong output.',
          progress: 'Continued improvement.',
          mistakes: '',
          corrections: '',
        },
      });

    expect(supervisorRes.status).toBe(200);
    expect(supervisorRes.body.data?.status).toBe('completed');
    expect(supervisorRes.body.data?.totalScore).toBe(100);
    expect(supervisorRes.body.data?.overallRating).toBe('S');
    expect(supervisorRes.body.data?.disposition).toBe('next-pe');

    const evaluatorSelfRated = await Notification.find({
      userId: evaluator._id,
      type: 'pe_self_rated',
    }).lean();

    const completedNotifications = await Notification.find({
      type: 'pe_completed',
      userId: employee._id,
    }).lean();

    expect(evaluatorSelfRated.some((item) => item.eventKey === `pe_self_rated_${peId}_evaluator_${evaluator._id}`)).toBe(true);
    expect(completedNotifications.some((item) => item.eventKey === `pe_completed_${peId}_employee`)).toBe(true);

    const acknowledgeRes = await request(app)
      .patch(`/api/performance/${peId}/acknowledge`)
      .set('Authorization', makeToken(employee));

    expect(acknowledgeRes.status).toBe(200);
    expect(acknowledgeRes.body.data?.status).toBe('acknowledged');
    expect(acknowledgeRes.body.data?.acknowledgedAt).toBeTruthy();
  });

  it('admin sets disposition to fail and triggers PIP', async () => {
    const admin = await createUser({ email: makeEmail('admin-fail'), role: 'admin', classification: 'Regular' });
    const evaluator = await createUser({ email: makeEmail('evaluator-fail'), role: 'hr', classification: 'Regular' });
    const employee = await createUser({ email: makeEmail('employee-fail'), role: 'employee', classification: 'Probationary' });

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

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({ scores: fullScores });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({
        scores: {
          productivity: 10,
          quality: 10,
          mvvEmbrace: 0,
          initiative: 5,
          attendance: 4,
          adherenceCRR: 1,
          humanRelations: 5,
        },
        sections: { strengths: '', progress: '', mistakes: 'Low output', corrections: 'Coaching' },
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

    const peId = createRes.body.data._id;

    await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken(employee))
      .send({ scores: fullScores });

    await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({
        scores: fullScores,
        sections: {
          strengths: 'Great performance.',
          progress: 'Consistent delivery.',
          mistakes: '',
          corrections: '',
        },
      });

    const dispositionRes = await request(app)
      .patch(`/api/performance/${peId}/disposition`)
      .set('Authorization', makeToken(admin))
      .send({ disposition: 'regularize' });

    expect(dispositionRes.status).toBe(200);
    expect(dispositionRes.body.data?.disposition).toBe('regularize');

    const updated = await User.findById(employee._id).lean();
    expect(updated?.employmentStatus).toBe('regular');
    expect(updated?.classification).toBe('Regular');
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
          kpi2: 18,
          teamKpi: 9,
          mvvEmbrace: 9,
          attendance: 18,
          adherenceCRR: 12,
          humanRelations: 10,
          quality: 10,
        },
        employeeComment: 'Self review submitted.',
        factorComments: {
          kpi1: 'Strong KPI performance',
          kpi2: 'Met expectations',
          teamKpi: 'Solid team contribution',
          mvvEmbrace: 'Aligned with values',
          humanRelations: 'Good collaboration',
          quality: 'High quality output',
        },
      });

    const supervisorRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(evaluator))
      .send({
        scores: {
          kpi1: 18,
          kpi2: 18,
          teamKpi: 9,
          mvvEmbrace: 9,
          attendance: 18,
          adherenceCRR: 12,
          humanRelations: 10,
          quality: 10,
        },
        sections: { strengths: 'Strong work', progress: 'Good', mistakes: '', corrections: '' },
        supervisorFactorComments: {
          kpi1: 'Good output',
          kpi2: 'Strong performance',
          teamKpi: 'Good teamwork',
          mvvEmbrace: 'Engaged',
          adherenceCRR: 'Follows rules',
          humanRelations: 'Collaborative',
          quality: 'Consistent',
        },
      });

    expect(supervisorRes.status).toBe(403);
    expect(supervisorRes.body.error).toBe('Attendance & Punctuality can only be rated by HR');
  });
});
