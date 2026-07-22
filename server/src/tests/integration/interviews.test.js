import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import interviewsRouter from '../../modules/interviews/interviews.routes.js';
import applicationsRouter from '../../modules/applications/applications.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Applicant from '../../modules/applications/applicant.model.js';
import InterviewSchedule from '../../modules/interviews/interviewSchedule.model.js';
import Job from '../../modules/jobs/job.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/interviews', interviewsRouter);
app.use('/api/applications', applicationsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.interviews.${RUN_ID}@test.local`;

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
    title: 'QA Analyst',
    department: 'Quality',
    status: 'active',
    slots: 2,
    ...overrides,
  });
};

describe('Interviews API', () => {
  let applicantUser;
  let adminUser;
  let job;
  const adminToken = () => makeToken(adminUser);

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.interviews\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({});
    await InterviewSchedule.deleteMany({});
    await Job.deleteMany({});

    applicantUser = await createUser({ email: makeEmail('applicant'), role: 'applicant' });
    adminUser = await createUser({ email: makeEmail('admin'), role: 'admin' });
    job = await createJob();
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.interviews\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Applicant.deleteMany({});
    await InterviewSchedule.deleteMany({});
    await Job.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/interviews blocks scheduling when applicant is not at interview stage', async () => {
    await Applicant.create({
      jobId: job._id,
      fullName: 'Applicant One',
      email: applicantUser.email,
      phone: '',
      stage: 'screening',
      userId: applicantUser._id,
    });

    const res = await request(app)
      .post('/api/interviews')
      .set('Authorization', adminToken())
      .send({
        applicantEmail: applicantUser.email,
        scheduledAt: new Date().toISOString(),
        receiverName: 'Applicant One',
        adminId: adminUser._id.toString(),
        jobId: job._id.toString(),
      });

    expect(res.status).toBe(400);
    expect(res.body?.error || res.body?.message).toContain('Interview stage');
  });

  it('POST /api/interviews schedules interview for interview-stage applicant', async () => {
    await Applicant.create({
      jobId: job._id,
      fullName: 'Applicant Two',
      email: applicantUser.email,
      phone: '',
      stage: 'interview',
      userId: applicantUser._id,
    });

    const res = await request(app)
      .post('/api/interviews')
      .set('Authorization', adminToken())
      .send({
        applicantEmail: applicantUser.email,
        scheduledAt: new Date().toISOString(),
        receiverName: 'Applicant Two',
        adminId: adminUser._id.toString(),
        jobId: job._id.toString(),
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('scheduled');
    expect(res.body.data.applicantEmail).toBe(applicantUser.email.toLowerCase());
  });

  it('GET /api/interviews/my returns interviews for applicant user', async () => {
    const applicant = await Applicant.create({
      jobId: job._id,
      fullName: 'Applicant Three',
      email: applicantUser.email,
      phone: '',
      stage: 'interview',
      userId: applicantUser._id,
    });

    await InterviewSchedule.create({
      applicantId: applicant._id,
      applicantEmail: applicant.email,
      receiverName: applicant.fullName,
      jobId: job._id,
      adminId: adminUser._id,
      scheduledAt: new Date(),
      timezone: 'Asia/Manila',
      status: 'scheduled',
    });

    const res = await request(app)
      .get('/api/interviews/my')
      .set('Authorization', makeToken(applicantUser));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(1);
  });
});

