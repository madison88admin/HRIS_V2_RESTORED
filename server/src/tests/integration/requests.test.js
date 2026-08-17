import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import requestsRouter from '../../modules/requests/requests.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import RequestModel from '../../modules/requests/request.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/requests', requestsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.requests.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    personalInfo: {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  });
};

describe('Requests API', () => {
  let admin;
  let employee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.requests\\.${RUN_ID}@test\\.local$`, 'i') } });
    await RequestModel.deleteMany({});
    await Notification.deleteMany({});

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.requests\\.${RUN_ID}@test\\.local$`, 'i') } });
    await RequestModel.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/requests creates a request for an active employee', async () => {
    const res = await request(app)
      .post('/api/requests')
      .set('Authorization', makeToken(employee))
      .send({
        type: 'meeting',
        subject: 'Schedule 1:1',
        message: 'Requesting a meeting with HR.',
        priority: 'normal',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.type).toBe('meeting');
    expect(res.body.data?.status).toBe('pending');
  });

  it('POST /api/requests validates required fields', async () => {
    const res = await request(app)
      .post('/api/requests')
      .set('Authorization', makeToken(employee))
      .send({
        type: 'meeting',
        subject: '',
        message: '',
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('required');
  });

  it('GET /api/requests/my returns employee requests', async () => {
    await RequestModel.create({
      userId: employee._id,
      type: 'incident',
      subject: 'Incident report',
      message: 'Report an incident.',
      priority: 'urgent',
    });

    const res = await request(app)
      .get('/api/requests/my')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it('GET /api/requests is admin-only', async () => {
    const employeeRes = await request(app)
      .get('/api/requests')
      .set('Authorization', makeToken(employee));
    expect(employeeRes.status).toBe(403);

    const adminRes = await request(app)
      .get('/api/requests')
      .set('Authorization', makeToken(admin));
    expect(adminRes.status).toBe(200);
  });

  it('PATCH /api/requests/:id updates request status', async () => {
    const created = await RequestModel.create({
      userId: employee._id,
      type: 'talent',
      subject: 'Training budget',
      message: 'Requesting training budget approval.',
      priority: 'normal',
    });

    const res = await request(app)
      .patch(`/api/requests/${created._id}`)
      .set('Authorization', makeToken(admin))
      .send({ status: 'approved', adminNote: 'Approved for Q2' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.status).toBe('approved');
    expect(res.body.data?.adminNote).toBe('Approved for Q2');
  });
});

