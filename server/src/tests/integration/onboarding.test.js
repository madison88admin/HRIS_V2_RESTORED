import 'dotenv/config';
import mongoose from 'mongoose';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';

import onboardingRouter from '../../modules/onboarding/onboarding.routes.js';
import performanceRouter from '../../modules/performance/performance.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import User from '../../modules/auth/user.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import PreEmployment from '../../modules/preEmployment/preEmployment.model.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import TrainingRecord from '../../modules/training/training.model.js';
import { checkTrainingExpiry } from '../../jobs/trainingExpiryJob.js';
import { buildDefaultOnboardingChecklist, ONBOARDING_WORKFLOW_TEMPLATE } from '../../modules/onboarding/onboardingTemplate.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/onboarding', onboardingRouter);
app.use('/api/performance', performanceRouter);
app.use(globalErrorHandler);

let admin;
let hr;
let employee;

const makeToken = (payload) =>
  `Bearer ${jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' })}`;

const makeOnboardingEmail = (role) => {
  const seed = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${role}.onboarding.${seed}@test.local`;
};

const createUser = async ({ role, email, onboardingChecklist, onboardingStatus = 'pending' }) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive: true,
    isVerified: true,
    personalInfo: {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
    onboardingStatus,
    onboardingChecklist,
  });
};

const shouldRetryChecklistPatch = (response) => {
  if (!response) return false;
  if (response.status === 404) return true;
  if (response.status !== 500) return false;
  const message = response.body?.error || response.body?.message || '';
  return String(message).includes('VersionError');
};

const reseedEmployee = async () => {
  const nextEmail = makeOnboardingEmail('employee');
  await User.deleteMany({ email: nextEmail });
  employee = await createUser({
    role: 'employee',
    email: nextEmail,
    onboardingStatus: 'pending',
    onboardingChecklist: [
      {
        key: 'document-requirements',
        title: 'Document Requirements Checklist',
        ownerRole: 'hr',
        phase: 'pre-onboarding',
        status: 'pending',
        dueInDays: 1,
      },
      {
        key: 'gov-benefits-registration',
        title: 'Government Benefits Registration',
        ownerRole: 'hr',
        phase: 'pre-onboarding',
        status: 'pending',
        dueInDays: 2,
      },
    ],
  });
};

const waitForChecklistStatus = async ({
  userId,
  stepKey,
  expectedStatus = 'completed',
  attempts = 8,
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

describe('Onboarding API', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await PreEmployment.deleteMany({});
    await PerformanceEvaluation.deleteMany({});
    await Notification.deleteMany({});
    await TrainingRecord.deleteMany({});
    admin = await createUser({
      role: 'admin',
      email: makeOnboardingEmail('admin'),
      onboardingChecklist: [],
    });

    hr = await createUser({
      role: 'hr',
      email: makeOnboardingEmail('hr'),
      onboardingChecklist: [],
    });

    await reseedEmployee();
  });

  afterAll(async () => {
    await User.deleteMany({
      email: { $regex: /\.onboarding\.[^@]+@test\.local$/i },
    });
    await PreEmployment.deleteMany({});
    await PerformanceEvaluation.deleteMany({});
    await disconnectTestDatabase();
  });

  it('GET /api/onboarding returns paginated onboarding list for admin', async () => {
    let res = await request(app)
      .get('/api/onboarding')
      .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }));

    let found = (res.body.data || []).find((row) => row.email === employee.email);
    if (!found) {
      await reseedEmployee();
      res = await request(app)
        .get('/api/onboarding')
        .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }));
      found = (res.body.data || []).find((row) => row.email === employee.email);
    }

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body).toHaveProperty('total');
    expect(res.body).toHaveProperty('page');
    expect(res.body).toHaveProperty('totalPages');
    expect(found).toBeDefined();
    expect(found.checklistTotal).toBe(2);
    expect(found.checklistCompleted).toBe(0);
    expect(found.completionPercent).toBe(0);
  });

  it('GET /api/onboarding/summary returns aggregate counts for hr', async () => {
    const res = await request(app)
      .get('/api/onboarding/summary')
      .set('Authorization', makeToken({ id: hr._id.toString(), role: 'hr', email: hr.email }));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('total');
    expect(res.body.data).toHaveProperty('pending');
    expect(res.body.data).toHaveProperty('inProgress');
    expect(res.body.data).toHaveProperty('completed');
  });

  it('PATCH /api/onboarding/:employeeId/checklist/:key marks milestone complete and updates onboarding status', async () => {
    // Create and approve pre-employment so document-requirements can be marked complete
    await PreEmployment.create({
      userId: employee._id,
      overallStatus: 'approved',
      documentVerification: 'approved',
      backgroundCheck: 'approved',
      referenceCheck: 'approved',
    });

    let first = await request(app)
      .patch(`/api/onboarding/${employee._id}/checklist/document-requirements`)
      .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }))
      .send({ status: 'completed' });

    if (shouldRetryChecklistPatch(first)) {
      await reseedEmployee();
      await PreEmployment.create({
        userId: employee._id,
        overallStatus: 'approved',
        documentVerification: 'approved',
        backgroundCheck: 'approved',
        referenceCheck: 'approved',
      });
      first = await request(app)
        .patch(`/api/onboarding/${employee._id}/checklist/document-requirements`)
        .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }))
        .send({ status: 'completed' });
    }

    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);
    expect(first.body.data.onboardingStatus).toBe('in-progress');

    let second = await request(app)
      .patch(`/api/onboarding/${employee._id}/checklist/gov-benefits-registration`)
      .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }))
      .send({ status: 'completed' });

    if (shouldRetryChecklistPatch(second)) {
      await reseedEmployee();
      second = await request(app)
        .patch(`/api/onboarding/${employee._id}/checklist/gov-benefits-registration`)
        .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }))
        .send({ status: 'completed' });
    }

    expect(second.status).toBe(200);
    expect(second.body.success).toBe(true);
    expect(second.body.data.onboardingStatus).toBe('in-progress');
  });

  it('blocks pe-1st-month checklist completion until the 1st-month PE is acknowledged', async () => {
    const preOnboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'pre-onboarding')
      .map((item) => item.key);
    const onboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'onboarding')
      .map((item) => item.key);

    const autoCompleteKeys = [...preOnboardingKeys, ...onboardingKeys];
    const checklist = buildDefaultOnboardingChecklist({
      autoCompleteKeys,
      completedBy: admin._id,
    });

    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 40);

    const peEmployee = await User.create({
      email: makeOnboardingEmail('pe-gate'),
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      classification: 'Probationary',
      dateOfEmployment: pastDate,
      personalInfo: {
        firstName: 'PE',
        lastName: 'Gate',
        fullName: 'PE Gate',
      },
      onboardingStatus: 'in-progress',
      onboardingChecklist: checklist,
    });

    await PerformanceEvaluation.create({
      employeeId: peEmployee._id,
      evaluatorId: admin._id,
      evaluator1Id: admin._id,
      evaluatorCount: 1,
      evaluationType: '1st-month',
      periodFrom: pastDate,
      periodTo: new Date(),
      classification: 'Rank & File',
      status: 'completed',
      scores: {
        productivity: { supervisor: 20 },
        quality: { supervisor: 20 },
        mvvEmbrace: { supervisor: 10 },
        initiative: { supervisor: 10 },
        attendance: { supervisor: 18 },
        adherenceCRR: { supervisor: 12 },
        humanRelations: { supervisor: 10 },
      },
      totalScore: 100,
      overallRating: 'S',
      meetsStandard: true,
      disposition: 'next-pe',
    });

    const res = await request(app)
      .patch(`/api/onboarding/${peEmployee._id}/checklist/pe-1st-month`)
      .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }))
      .send({ status: 'completed' });

    expect(res.status).toBe(400);
    expect(res.body?.error || res.body?.message || '').toContain('until 1st-month PE is acknowledged');
  });

  it('returns 403 for employee role on onboarding visibility routes', async () => {
    const res = await request(app)
      .get('/api/onboarding')
      .set('Authorization', makeToken({ id: employee._id.toString(), role: 'employee', email: employee.email }));

    expect(res.status).toBe(403);
  });

  it('advances onboarding phase after completing all pre-onboarding steps', async () => {
    const preOnboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'pre-onboarding')
      .map((item) => item.key);

    const phaseEmployee = await createUser({
      role: 'employee',
      email: makeOnboardingEmail('phase'),
      onboardingStatus: 'pending',
      onboardingChecklist: buildDefaultOnboardingChecklist(),
    });

    await PreEmployment.create({
      userId: phaseEmployee._id,
      overallStatus: 'approved',
      items: [],
    });

    for (const key of preOnboardingKeys) {
      const res = await request(app)
        .patch(`/api/onboarding/${phaseEmployee._id}/step/${key}`)
        .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    }

    const updated = await User.findById(phaseEmployee._id).lean();
    expect(updated?.onboardingPhase).toBe('onboarding');
  });

  it('PE acknowledgement completes the matching onboarding checklist step', async () => {
    const preOnboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'pre-onboarding')
      .map((item) => item.key);
    const onboardingKeys = ONBOARDING_WORKFLOW_TEMPLATE
      .filter((item) => item.phase === 'onboarding')
      .map((item) => item.key);

    const autoCompleteKeys = [...preOnboardingKeys, ...onboardingKeys];
    const checklist = buildDefaultOnboardingChecklist({
      autoCompleteKeys,
      completedBy: admin._id,
    });

    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 40);

    const peEmployee = await User.create({
      email: makeOnboardingEmail('pe-sync'),
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      classification: 'Probationary',
      dateOfEmployment: pastDate,
      personalInfo: {
        firstName: 'PE',
        lastName: 'Sync',
        fullName: 'PE Sync',
      },
      onboardingStatus: 'in-progress',
      onboardingChecklist: checklist,
    });

    // Fixture must be in the real pre-acknowledgment state: Probationary PEs
    // acknowledge from under-review (HR must have rated adherenceCRR), which
    // transitions the PE to 'acknowledged' — the exact state the checklist gate
    // requires before completing the pe-1st-month step.
    const pe = await PerformanceEvaluation.create({
      employeeId: peEmployee._id,
      evaluatorId: admin._id,
      evaluator1Id: admin._id,
      evaluatorCount: 1,
      evaluationType: '1st-month',
      periodFrom: pastDate,
      periodTo: new Date(),
      classification: 'Probationary',
      status: 'under-review',
      scores: {
        kpi1: { supervisor: 20 },
        teamKpi: { supervisor: 10 },
        qualityOfWork: { supervisor: 20 },
        accuracy: { supervisor: 15 },
        customerSatisfaction: { supervisor: 15 },
        mvvEmbrace: { supervisor: 10 },
        adherenceCRR: { supervisor: 10, hr: 10 },
        humanRelations: { supervisor: 10 },
      },
      totalScore: 110,
      overallRating: 'S',
      meetsStandard: true,
      disposition: 'next-pe',
      remarks: 'Strong performance during probation period',
    });

    const acknowledgeRes = await request(app)
      .patch(`/api/performance/${pe._id}/acknowledge`)
      .set('Authorization', makeToken({ id: peEmployee._id.toString(), role: 'employee', email: peEmployee.email }));

    expect(acknowledgeRes.status).toBe(200);

    const peStep = await waitForChecklistStatus({
      userId: peEmployee._id,
      stepKey: 'pe-1st-month',
    });
    expect(peStep?.status).toBe('completed');
  });

  it('returns 403 for employee role on onboarding step completion route', async () => {
    const res = await request(app)
      .patch(`/api/onboarding/${employee._id}/step/equipment-issuance`)
      .set('Authorization', makeToken({ id: employee._id.toString(), role: 'employee', email: employee.email }));

    expect(res.status).toBe(403);
  });

  it('resolves PIP and creates pip_resolved notifications for employee and admins', async () => {
    await User.findByIdAndUpdate(employee._id, {
      pip: { active: true, triggeredAt: new Date(), peId: new mongoose.Types.ObjectId(), outcome: null, resolvedAt: null },
    });

    const res = await request(app)
      .patch(`/api/onboarding/${employee._id}/pip/resolve`)
      .set('Authorization', makeToken({ id: admin._id.toString(), role: 'admin', email: admin.email }))
      .send({ outcome: 'pass' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const employeeNotif = await Notification.findOne({ userId: employee._id, type: 'pip_resolved' }).lean();
    const adminNotif = await Notification.findOne({ userId: admin._id, type: 'pip_resolved' }).lean();

    expect(employeeNotif).toBeTruthy();
    expect(adminNotif).toBeTruthy();
    expect(employeeNotif.message).toContain('successfully completed');
    expect(adminNotif.message).toContain('has passed');
  });

  it('creates training_expiry_warning notifications when training expires in 7 days', async () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 7);

    await TrainingRecord.create({
      employeeId: employee._id,
      courseName: 'Fire Safety',
      provider: 'Safety Institute',
      expiresAt: futureDate,
      status: 'completed',
    });

    await checkTrainingExpiry();

    const trainingNotif = await Notification.findOne({
      userId: employee._id,
      type: 'training_expiry_warning',
    }).lean();

    expect(trainingNotif).toBeTruthy();
    expect(trainingNotif.title).toBe('Certification Expiring Soon');
  });
});
