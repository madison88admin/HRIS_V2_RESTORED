import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import authRouter from '../../modules/auth/auth.routes.js';
import applicationsRouter from '../../modules/applications/applications.routes.js';
import preEmploymentRouter from '../../modules/preEmployment/preEmployment.routes.js';
import onboardingRouter from '../../modules/onboarding/onboarding.routes.js';
import performanceRouter from '../../modules/performance/performance.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Job from '../../modules/jobs/job.model.js';
import Applicant from '../../modules/applications/applicant.model.js';
import PreEmployment from '../../modules/preEmployment/preEmployment.model.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import { ONBOARDING_WORKFLOW_TEMPLATE } from '../../modules/onboarding/onboardingTemplate.js';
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
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.e2e.${RUN_ID}@test.local`;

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
// HR-only (not rateable here) and leadership does not apply to this role.
const fullScores = {
  kpi1: 20,
  teamKpi: 20,
  qualityOfWork: 20,
  accuracy: 18,
  customerSatisfaction: 20,
  mvvEmbrace: 10,
  humanRelations: 10,
};

const fullFactorComments = Object.fromEntries(
  Object.keys(fullScores).map((factor) => [factor, 'Consistently meets expectations'])
);

const waitForChecklistStatus = async ({
  userId,
  stepKey,
  expectedStatus = 'completed',
  attempts = 10,
  delayMs = 200,
}) => {
  for (let i = 0; i < attempts; i += 1) {
    const refreshed = await User.findById(userId).lean();
    const step = refreshed?.onboardingChecklist?.find((item) => item.key === stepKey);
    if (step?.status === expectedStatus) {
      return step;
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return null;
};

describe('E2E: Hire to Regularization (happy path)', () => {
  let admin;
  let hrUser;
  let applicantUser;
  let job;

  const createdUserIds = new Set();

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.e2e\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({ email: { $regex: new RegExp(`\\.e2e\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Job.deleteMany({ title: { $regex: new RegExp(`E2E Job ${RUN_ID}`, 'i') } });
    await PreEmployment.deleteMany({});
    await PerformanceEvaluation.deleteMany({});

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
      personalInfo: { firstName: 'Alex', surname: 'Applicant', fullName: 'Alex Applicant' },
    });
    createdUserIds.add(applicantUser._id.toString());

    job = await Job.create({
      title: `E2E Job ${RUN_ID}`,
      department: 'Engineering',
      status: 'active',
      slots: 2,
      description: 'E2E test role',
      postedBy: admin._id,
    });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.e2e\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({ email: { $regex: new RegExp(`\\.e2e\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Job.deleteMany({ title: { $regex: new RegExp(`E2E Job ${RUN_ID}`, 'i') } });
    await PreEmployment.deleteMany({ userId: { $in: Array.from(createdUserIds) } });
    await PerformanceEvaluation.deleteMany({ employeeId: { $in: Array.from(createdUserIds) } });
    await disconnectTestDatabase();
  });

  it('completes hire → pre-onboarding → PE cycle → regularization', async () => {
    // 1) Applicant submits application
    const applyRes = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(applicantUser))
      .send({
        jobId: job._id.toString(),
        coverLetter: 'Cover letter content for E2E applicant',
        phone: '09171234567',
        resumeUrl: 'https://example.com/resume.pdf',
      });

    expect(applyRes.status).toBe(201);
    const applicantId = applyRes.body.data?._id;
    expect(applicantId).toBeTruthy();
    expect(applyRes.body.data?.stage).toBe('applied');

    // 2) Stage through screening → interview → offer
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

    // 3) Pre-employment submit all 15 docs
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

    // 4) Hire applicant
    const hireRes = await request(app)
      .patch(`/api/applications/${applicantId}/hire`)
      .set('Authorization', makeToken(admin))
      .send({});

    expect(hireRes.status).toBe(200);
    const hiredApplicant = await Applicant.findById(applicantId).lean();
    expect(hiredApplicant?.stage).toBe('hired');
    expect(hiredApplicant?.userId).toBeTruthy();

    const employeeId = hiredApplicant.userId.toString();
    createdUserIds.add(employeeId);

    // Ensure tenure gates are satisfied (set employment start in the past).
    // The hire endpoint stamps employmentInfo.hireDate, which takes precedence
    // in the tenure gate, so all hire-date fields must be backdated.
    const pastStart = new Date();
    pastStart.setDate(pastStart.getDate() - 200);
    await User.findByIdAndUpdate(employeeId, {
      dateOfEmployment: pastStart,
      hireDate: pastStart,
      'employmentInfo.hireDate': pastStart,
      'employmentInfo.startDate': pastStart,
      'employmentInfo.dateOfEmployment': pastStart,
    });

    // 5) Complete pre-onboarding steps
    const preOnboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'pre-onboarding')
      .map((item) => item.key);

    for (const key of preOnboardingKeys) {
      const stepRes = await request(app)
        .patch(`/api/onboarding/${employeeId}/step/${key}`)
        .set('Authorization', makeToken(admin));
      expect(stepRes.status).toBe(200);
    }

    const afterPre = await User.findById(employeeId).lean();
    expect(afterPre?.onboardingPhase).toBe('onboarding');

    // 6) Complete onboarding steps to reach post-onboarding phase
    const completeOnboardingStep = async (key) => {
      if (key === 'employee-intro-email') {
        const res = await request(app)
          .post(`/api/onboarding/${employeeId}/orientation-email`)
          .set('Authorization', makeToken(admin));
        expect(res.status).toBe(200);
        return;
      }

      if (key === 'pre-joining-feedback') {
        const res = await request(app)
          .post('/api/onboarding/feedback/pre-joining')
          .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: applicantUser.email }))
          .send({ rating: 5, responses: { summary: 'Great so far' } });
        expect(res.status).toBe(200);
        return;
      }

      if (key === 'survey-week-1') {
        const res = await request(app)
          .post('/api/onboarding/survey/week-1')
          .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: applicantUser.email }))
          .send({ rating: 5, responses: { week: 1 } });
        expect(res.status).toBe(200);
        const markRes = await request(app)
          .patch(`/api/onboarding/${employeeId}/step/survey-week-1`)
          .set('Authorization', makeToken(admin));
        expect(markRes.status).toBe(200);
        return;
      }

      if (key === 'dept-training-tracking') {
        const res = await request(app)
          .post(`/api/onboarding/${employeeId}/dept-training`)
          .set('Authorization', makeToken(admin))
          .send({ courseName: 'Orientation Training', provider: 'Madison 88' });
        expect(res.status).toBe(200);
        return;
      }

      if (key === 'atm-application') {
        const res = await request(app)
          .patch(`/api/onboarding/${employeeId}/atm-application`)
          .set('Authorization', makeToken(admin));
        expect(res.status).toBe(200);
        return;
      }

      if (key === 'business-introduction' || key === 'employee-handbook') {
        const item = key === 'business-introduction' ? 'businessIntroduction' : 'employeeHandbook';
        const res = await request(app)
          .patch(`/api/onboarding/${employeeId}/step/hr-orientation/sub-item`)
          .set('Authorization', makeToken(admin))
          .send({ item });
        expect(res.status).toBe(200);
        return;
      }

      const res = await request(app)
        .patch(`/api/onboarding/${employeeId}/step/${key}`)
        .set('Authorization', makeToken(admin));
      expect(res.status).toBe(200);
    };

    const onboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'onboarding')
      .map((item) => item.key);

    for (const key of onboardingKeys) {
      await completeOnboardingStep(key);
    }

    const afterOnboarding = await User.findById(employeeId).lean();
    expect(afterOnboarding?.onboardingPhase).toBe('post-onboarding');

    // 7) Run PE cycles (1st, 3rd, 5th)
    const runPeCycle = async (evaluationType, expectedChecklistKey) => {
      const periodFrom = new Date();
      periodFrom.setDate(periodFrom.getDate() - 30);
      const periodTo = new Date();

      const createRes = await request(app)
        .post('/api/performance')
        .set('Authorization', makeToken(admin))
        .send({
          employeeId,
          evaluatorId: admin._id.toString(),
          evaluationType,
          periodFrom,
          periodTo,
        });

      expect(createRes.status).toBe(201);
      const peId = createRes.body.data?._id;
      expect(peId).toBeTruthy();    const selfRes = await request(app)
      .patch(`/api/performance/${peId}/self-rating`)
      .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: applicantUser.email }))
      .send({
        scores: fullScores,
        employeeComment: 'I believe I have performed well this period.',
        factorComments: fullFactorComments,
      });
      expect(selfRes.status).toBe(200);

      const supRes = await request(app)
        .patch(`/api/performance/${peId}/supervisor-rating`)
        .set('Authorization', makeToken(admin))
        .send({
          scores: fullScores,
          sections: {
            strengths: 'Strong performance',
            progress: 'Steady improvement',
            mistakes: 'No significant issues',
            corrections: 'Continue current trajectory',
            overallComment: 'Solid performance overall',
          },
          supervisorFactorComments: fullFactorComments,
        });
      expect(supRes.status).toBe(200);
      expect(supRes.body.data?.status).toBe('under-review');

      // HR rates the HR-only adherenceCRR factor (required before acknowledgment)
      const hrRateRes = await request(app)
        .patch(`/api/performance/${peId}/supervisor-rating`)
        .set('Authorization', makeToken(hrUser))
        .send({ scores: { adherenceCRR: 12 } });
      expect(hrRateRes.status).toBe(200);

      const ackRes = await request(app)
        .patch(`/api/performance/${peId}/acknowledge`)
        .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: applicantUser.email }));
      expect(ackRes.status).toBe(200);

      // Non-regular employees pass through two acknowledgments: the first moves
      // under-review → acknowledged (which completes the onboarding checklist
      // step); the second moves acknowledged → completed and runs threshold
      // enforcement, which triggers regularization on the 5th-month milestone.
      if (evaluationType === '5th-month') {
        const finalAckRes = await request(app)
          .patch(`/api/performance/${peId}/acknowledge`)
          .set('Authorization', makeToken({ _id: employeeId, role: 'employee', email: applicantUser.email }));
        expect(finalAckRes.status).toBe(200);
      }

      const checklistStep = await waitForChecklistStatus({
        userId: employeeId,
        stepKey: expectedChecklistKey,
      });
      expect(checklistStep?.status).toBe('completed');
    };

    await runPeCycle('1st-month', 'pe-1st-month');
    await runPeCycle('3rd-month', 'pe-3rd-month');
    await runPeCycle('5th-month', 'pe-5th-month');

    const finalEmployee = await User.findById(employeeId).lean();
    expect(finalEmployee?.status).toBe('regular');
  }, 30000);
});

