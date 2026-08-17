import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import authRouter from '../../modules/auth/auth.routes.js';
import applicationsRouter from '../../modules/applications/applications.routes.js';
import preEmploymentRouter from '../../modules/preEmployment/preEmployment.routes.js';
import onboardingRouter from '../../modules/onboarding/onboarding.routes.js';
import performanceRouter from '../../modules/performance/performance.routes.js';
import trainingRouter from '../../modules/training/training.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Job from '../../modules/jobs/job.model.js';
import Applicant from '../../modules/applications/applicant.model.js';
import PreEmployment from '../../modules/preEmployment/preEmployment.model.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import TrainingRecord from '../../modules/training/training.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/auth', authRouter);
app.use('/api/applications', applicationsRouter);
app.use('/api/pre-employment', preEmploymentRouter);
app.use('/api/onboarding', onboardingRouter);
app.use('/api/performance', performanceRouter);
app.use('/api/training', trainingRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.pip.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
  personalInfo,
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    personalInfo: personalInfo || {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  });
};

// Self/evaluator-rateable factors for a non-leadership employee. adherenceCRR is
// HR-only (rated separately below) and leadership does not apply to this role.
const lowScores = {
  kpi1: 0,
  teamKpi: 0,
  qualityOfWork: 0,
  accuracy: 0,
  customerSatisfaction: 0,
  mvvEmbrace: 0,
  humanRelations: 0,
};

const lowFactorComments = Object.fromEntries(
  Object.keys(lowScores).map((factor) => [factor, 'Needs significant improvement'])
);

describe('E2E: PIP failure → termination path', () => {
  let admin;
  let hrUser;
  let applicantUser;
  let job;

  const createdUserIds = new Set();

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.pip\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({ email: { $regex: new RegExp(`\\.pip\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Job.deleteMany({ title: { $regex: new RegExp(`PIP Job ${RUN_ID}`, 'i') } });
    await PreEmployment.deleteMany({});
    await PerformanceEvaluation.deleteMany({});
    await TrainingRecord.deleteMany({});

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
    createdUserIds.add(admin._id.toString());

    // A separate HR user rates the HR-only adherenceCRR factor — the assigned
    // supervisor (admin) cannot rate it.
    hrUser = await createUser({ email: makeEmail('hr'), role: 'admin' });
    createdUserIds.add(hrUser._id.toString());

    applicantUser = await createUser({
      email: makeEmail('applicant'),
      role: 'applicant',
      isActive: true,
      isVerified: true,
      personalInfo: { firstName: 'Pat', surname: 'Probation', fullName: 'Pat Probation' },
    });
    createdUserIds.add(applicantUser._id.toString());

    job = await Job.create({
      title: `PIP Job ${RUN_ID}`,
      department: 'Operations',
      status: 'active',
      slots: 1,
      description: 'PIP termination flow job',
      postedBy: admin._id,
    });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.pip\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({ email: { $regex: new RegExp(`\\.pip\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Job.deleteMany({ title: { $regex: new RegExp(`PIP Job ${RUN_ID}`, 'i') } });
    await PreEmployment.deleteMany({ userId: { $in: Array.from(createdUserIds) } });
    await PerformanceEvaluation.deleteMany({ employeeId: { $in: Array.from(createdUserIds) } });
    await TrainingRecord.deleteMany({ employeeId: { $in: Array.from(createdUserIds) } });
    await disconnectTestDatabase();
  });

  it('terminates employee after failed PIP and blocks access/flows', async () => {
    // 1) Applicant submits application
    const applyRes = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(applicantUser))
      .send({
        jobId: job._id.toString(),
        coverLetter: 'Cover letter content for PIP flow',
        phone: '09990001122',
        resumeUrl: 'https://example.com/resume.pdf',
      });

    expect(applyRes.status).toBe(201);
    const applicantId = applyRes.body.data?._id;
    expect(applicantId).toBeTruthy();

    const stageTo = async (newStage) => {
      const res = await request(app)
        .patch(`/api/applications/${applicantId}/stage`)
        .set('Authorization', makeToken(admin))
        .send({ newStage });
      expect(res.status).toBe(200);
      expect(res.body.data?.stage).toBe(newStage);
    };

    await stageTo('screening');
    await stageTo('interview');
    await stageTo('offer');

    // 2) Approve pre-employment docs (all 15)
    const myChecklistRes = await request(app)
      .get('/api/pre-employment/my')
      .set('Authorization', makeToken(applicantUser));

    expect(myChecklistRes.status).toBe(200);
    const items = myChecklistRes.body.data?.items || [];
    expect(items.length).toBe(15);

    for (const item of items) {
      const submitRes = await request(app)
        .patch(`/api/pre-employment/my/items/${item.key}`)
        .set('Authorization', makeToken(applicantUser))
        .send({
          documentUrl: `https://example.com/${item.key}.pdf`,
          originalName: `${item.key}.pdf`,
        });
      expect(submitRes.status).toBe(200);
    }

    const preEmploymentRecord = await PreEmployment.findOne({
      userId: applicantUser._id,
    }).lean();
    expect(preEmploymentRecord).toBeTruthy();

    for (const item of items) {
      const reviewRes = await request(app)
        .patch(`/api/pre-employment/${preEmploymentRecord._id}/items/${item.key}/review`)
        .set('Authorization', makeToken(admin))
        .send({ status: 'approved', adminNote: 'ok' });
      expect(reviewRes.status).toBe(200);
    }

    const finalPreEmp = await PreEmployment.findById(preEmploymentRecord._id).lean();
    expect(finalPreEmp?.overallStatus).toBe('approved');

    // 3) Hire applicant
    const hireRes = await request(app)
      .patch(`/api/applications/${applicantId}/hire`)
      .set('Authorization', makeToken(admin))
      .send({});

    expect(hireRes.status).toBe(200);
    const hiredApplicant = await Applicant.findById(applicantId).lean();
    const employeeId = hiredApplicant?.userId?.toString();
    expect(employeeId).toBeTruthy();
    createdUserIds.add(employeeId);

    // 4) Create 1st-month PE — the evaluation period must start on or after the
    //    employee's hire date (the hire just happened, so derive the period from
    //    the recorded dateOfEmployment instead of backdating it 30 days).
    const hiredEmployeeRecord = await User.findById(employeeId).lean();
    const hireDate = new Date(
      hiredEmployeeRecord?.dateOfEmployment
      || hiredEmployeeRecord?.employmentInfo?.hireDate
      || new Date(),
    );
    const periodFrom = new Date(hireDate.getFullYear(), hireDate.getMonth(), hireDate.getDate());
    const periodTo = new Date(periodFrom);
    periodTo.setDate(periodTo.getDate() + 30);

    const createPeRes = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId,
        evaluatorId: admin._id.toString(),
        evaluationType: '1st-month',
        periodFrom,
        periodTo,
      });

    expect(createPeRes.status).toBe(201);
    const peId = createPeRes.body.data?._id;
    expect(peId).toBeTruthy();

    // 5) Self-rating + supervisor rating (fail)
    const employeeUser = await User.findById(employeeId).lean();

    const selfRes = await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: employeeUser.email }))
      .send({
        scores: lowScores,
        employeeComment: 'I recognize I need to improve significantly.',
        factorComments: lowFactorComments,
      });
    expect(selfRes.status).toBe(200);

    const supRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(admin))
      .send({
        scores: lowScores,
        sections: {
          strengths: 'No strengths observed this period',
          progress: 'None',
          mistakes: 'Multiple issues',
          corrections: 'Immediate improvement required',
          overallComment: 'Performance is failing',
        },
        supervisorFactorComments: lowFactorComments,
      });
    expect(supRes.status).toBe(200);

    // 5a) HR rates the HR-only adherenceCRR factor (required before the
    //     employee can acknowledge). Disposition is not set here — it is
    //     derived at acknowledgment, which is what triggers the PIP.
    const hrRateRes = await request(app)
      .patch(`/api/performance/${peId}/supervisor-rating`)
      .set('Authorization', makeToken(hrUser))
      .send({ scores: { adherenceCRR: 0 } });
    expect(hrRateRes.status).toBe(200);

    // 6) Acknowledge PE → PIP triggered
    const ackRes = await request(app)
      .patch(`/api/performance/${peId}/acknowledge`)
      .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: employeeUser.email }));
    expect(ackRes.status).toBe(200);

    const withPip = await User.findById(employeeId).lean();
    expect(withPip?.pip?.active).toBe(true);
    expect(withPip?.pip?.peId?.toString()).toBe(peId);

    // 7) Resolve PIP with outcome=fail
    const resolveRes = await request(app)
      .patch(`/api/onboarding/${employeeId}/pip/resolve`)
      .set('Authorization', makeToken(admin))
      .send({ outcome: 'fail' });

    expect(resolveRes.status).toBe(200);

    const terminated = await User.findById(employeeId).lean();
    expect(terminated?.isActive).toBe(false);
    expect(terminated?.terminatedAt).toBeTruthy();

    // 8) Login blocked — deactivated accounts get 403 from the auth service
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: employeeUser.email, password: 'Password123!' });
    expect(loginRes.status).toBe(403);

    // 9) Training assignment blocked
    const trainingRes = await request(app)
      .post('/api/training')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId,
        courseName: 'Safety Training',
        provider: 'Internal',
      });
    expect(trainingRes.status).toBe(400);

    // 10) PE creation blocked for terminated employee
    const peBlocked = await request(app)
      .post('/api/performance')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId,
        evaluatorId: admin._id.toString(),
        evaluationType: '3rd-month',
        periodFrom,
        periodTo,
      });
    expect(peBlocked.status).toBe(400);
  }, 30000);
});

