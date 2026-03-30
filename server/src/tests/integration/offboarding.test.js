import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import offboardingRouter from '../../modules/offboarding/offboarding.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Offboarding from '../../modules/offboarding/offboarding.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/offboarding', offboardingRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.offboarding.${RUN_ID}@test.local`;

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

const waitForNotifications = async ({
  query,
  minCount = 1,
  attempts = 20,
  delayMs = 50,
} = {}) => {
  for (let index = 0; index < attempts; index += 1) {
    const notifications = await Notification.find(query).lean();
    if (notifications.length >= minCount) {
      return notifications;
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return Notification.find(query).lean();
};

describe('Offboarding API', () => {
  let admin;
  let employee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.offboarding\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Offboarding.deleteMany({});
    await Notification.deleteMany({});

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.offboarding\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Offboarding.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/offboarding initiates offboarding for employee', async () => {
    const res = await request(app)
      .post('/api/offboarding')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        reason: 'resignation',
        notes: 'Voluntary exit.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.status).toBe('initiated');
    expect(res.body.data?.assets?.length).toBeGreaterThan(0);
    expect(res.body.data?.clearances?.length).toBeGreaterThan(0);

    const notifications = await waitForNotifications({
      query: { type: 'offboarding_initiated' },
    });
    expect(notifications.length).toBeGreaterThan(0);
    notifications.forEach((entry) => {
      expect(entry.eventKey).toBe(`offboarding_initiated_${res.body.data._id}_${entry.userId.toString()}`);
    });
  });

  it('PATCH exit interview updates status to in-progress', async () => {
    const offboarding = await Offboarding.create({
      employeeId: employee._id,
      initiatedBy: admin._id,
      exitInterview: { reason: 'resignation' },
    });

    const res = await request(app)
      .patch(`/api/offboarding/${offboarding._id}/exit-interview`)
      .set('Authorization', makeToken(admin))
      .send({ conducted: true, notes: 'Completed interview.' });

    expect(res.status).toBe(200);
    expect(res.body.data?.exitInterview?.conducted).toBe(true);
    expect(res.body.data?.status).toBe('in-progress');
  });

  it('PATCH asset return updates asset status', async () => {
    const offboarding = await Offboarding.create({
      employeeId: employee._id,
      initiatedBy: admin._id,
      exitInterview: { reason: 'resignation' },
    });

    const assetId = offboarding.assets[0]._id.toString();

    const res = await request(app)
      .patch(`/api/offboarding/${offboarding._id}/asset`)
      .set('Authorization', makeToken(admin))
      .send({ assetId, returned: true, notes: 'Returned laptop.' });

    expect(res.status).toBe(200);
    const updatedAsset = res.body.data?.assets?.find((asset) => asset._id === assetId);
    expect(updatedAsset?.returned).toBe(true);
  });

  it('PATCH system-access updates access flags', async () => {
    const offboarding = await Offboarding.create({
      employeeId: employee._id,
      initiatedBy: admin._id,
      exitInterview: { reason: 'resignation' },
    });

    const res = await request(app)
      .patch(`/api/offboarding/${offboarding._id}/system-access`)
      .set('Authorization', makeToken(admin))
      .send({ emailDisabled: true, systemsRevoked: true, notes: 'Accounts disabled.' });

    expect(res.status).toBe(200);
    expect(res.body.data?.systemAccess?.emailDisabled).toBe(true);
    expect(res.body.data?.systemAccess?.systemsRevoked).toBe(true);
  });

  it('PATCH clearance updates department clearance status', async () => {
    const offboarding = await Offboarding.create({
      employeeId: employee._id,
      initiatedBy: admin._id,
      exitInterview: { reason: 'resignation' },
    });

    const clearanceId = offboarding.clearances[0]._id.toString();

    const res = await request(app)
      .patch(`/api/offboarding/${offboarding._id}/clearance`)
      .set('Authorization', makeToken(admin))
      .send({ clearanceId, cleared: true, notes: 'IT clearance done.' });

    expect(res.status).toBe(200);
    const updated = res.body.data?.clearances?.find((entry) => entry._id === clearanceId);
    expect(updated?.cleared).toBe(true);
  });

  it('prevents duplicate offboarding creation for the same employee', async () => {
    await Offboarding.create({
      employeeId: employee._id,
      initiatedBy: admin._id,
      exitInterview: { reason: 'resignation' },
    });

    const res = await request(app)
      .post('/api/offboarding')
      .set('Authorization', makeToken(admin))
      .send({ employeeId: employee._id.toString(), reason: 'resignation' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('active offboarding');
  });

  it('employee role is blocked from admin-only routes', async () => {
    const res = await request(app)
      .get('/api/offboarding')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(403);
  });
});
