import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';

import applicationsRouter from '../../modules/applications/applications.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Applicant from '../../modules/applications/applicant.model.js';
import PreEmployment from '../../modules/preEmployment/preEmployment.model.js';
import Job from '../../modules/jobs/job.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/applications', applicationsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.apps.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'applicant',
  isActive = true,
  isVerified = true,
  personalInfo = { firstName: 'Test', surname: 'User' },
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    personalInfo,
  });
};

const createJob = async (overrides = {}) => {
  return Job.create({
    title: 'Software Engineer',
    department: 'Engineering',
    status: 'active',
    slots: 3,
    ...overrides,
  });
};

describe('Applications API', () => {
  let applicantUser;
  let adminUser;
  let job;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.apps\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({});
    await Job.deleteMany({});
    await PreEmployment.deleteMany({});

    applicantUser = await createUser({ email: makeEmail('applicant'), role: 'applicant' });
    adminUser = await createUser({ email: makeEmail('admin'), role: 'admin' });
    job = await createJob();
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.apps\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({});
    await Job.deleteMany({});
    await PreEmployment.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/applications creates application with stage=applied', async () => {
    const res = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(applicantUser))
      .send({
        jobId: job._id.toString(),
        coverLetter: 'I would love to join the team.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.stage).toBe('applied');
    expect(res.body.data.userId).toBe(applicantUser._id.toString());
  });

  it('Employee cannot submit application', async () => {
    const employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
    const res = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(employee))
      .send({ jobId: job._id.toString() });

    expect(res.status).toBe(403);
  });

  it('Stage pipeline: applied -> screening -> interview -> offer', async () => {
    const createRes = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(applicantUser))
      .send({ jobId: job._id.toString() });

    const applicantId = createRes.body.data._id;

    const screening = await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'screening' });
    expect(screening.status).toBe(200);
    expect(screening.body.data.stage).toBe('screening');

    const interview = await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'interview' });
    expect(interview.status).toBe(200);
    expect(interview.body.data.stage).toBe('interview');

    const offer = await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'offer' });
    expect(offer.status).toBe(200);
    expect(offer.body.data.stage).toBe('offer');
  });

  it('Hire gate blocks when pre-employment is not approved', async () => {
    const createRes = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(applicantUser))
      .send({ jobId: job._id.toString() });

    const applicantId = createRes.body.data._id;

    await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'screening' });
    await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'interview' });
    await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'offer' });

    await PreEmployment.create({
      userId: applicantUser._id,
      overallStatus: 'submitted',
      items: [
        { key: 'id-picture', label: 'ID Picture', required: true, status: 'submitted' },
      ],
    });

    const res = await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'hired' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Pre-employment requirements not fully approved');
  });

  it('Hire succeeds when pre-employment is approved (via /hire endpoint)', async () => {
    const createRes = await request(app)
      .post('/api/applications')
      .set('Authorization', makeToken(applicantUser))
      .send({ jobId: job._id.toString() });

    const applicantId = createRes.body.data._id;

    await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'screening' });
    await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'interview' });
    await request(app)
      .patch(`/api/applications/${applicantId}/stage`)
      .set('Authorization', makeToken(adminUser))
      .send({ newStage: 'offer' });

    await PreEmployment.create({
      userId: applicantUser._id,
      overallStatus: 'approved',
      items: [
        { key: 'id-picture', label: 'ID Picture', required: true, status: 'approved', documentUrl: 'https://example.com/id.png' },
      ],
    });

    const hireRes = await request(app)
      .patch(`/api/applications/${applicantId}/hire`)
      .set('Authorization', makeToken(adminUser));

    expect(hireRes.status).toBe(200);
    expect(hireRes.body.success).toBe(true);

    const updatedApplicant = await Applicant.findById(applicantId).lean();
    expect(updatedApplicant.isEmployee).toBe(true);
    expect(updatedApplicant.stage).toBe('hired');

    const updatedUser = await User.findById(applicantUser._id).lean();
    expect(updatedUser.isActive).toBe(true);
    expect(updatedUser.role).toBe('employee');
    expect(Array.isArray(updatedUser.onboardingChecklist)).toBe(true);
    expect(updatedUser.onboardingChecklist.length).toBeGreaterThan(0);
  });
});

