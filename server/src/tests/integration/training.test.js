import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import trainingRouter from '../../modules/training/training.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import TrainingRecord from '../../modules/training/training.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/training', trainingRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.training.${RUN_ID}@test.local`;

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

describe('Training API', () => {
  let admin;
  let employee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.training\\.${RUN_ID}@test\\.local$`, 'i') } });
    await TrainingRecord.deleteMany({});
    await Notification.deleteMany({});

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.training\\.${RUN_ID}@test\\.local$`, 'i') } });
    await TrainingRecord.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/training creates a training record for employee', async () => {
    const res = await request(app)
      .post('/api/training')
      .set('Authorization', makeToken(admin))
      .send({
        employeeId: employee._id.toString(),
        courseName: 'Safety Training',
        provider: 'Safety Institute',
        status: 'in-progress',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.courseName).toBe('Safety Training');
    expect(res.body.data?.employeeId).toBe(employee._id.toString());
  });

  it('GET /api/training/my returns employee training records', async () => {
    await TrainingRecord.create({
      employeeId: employee._id,
      courseName: 'Fire Safety',
      provider: 'Safety Institute',
      status: 'in-progress',
    });

    const res = await request(app)
      .get('/api/training/my')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it('PATCH /api/training/:id/complete marks training completed', async () => {
    const record = await TrainingRecord.create({
      employeeId: employee._id,
      courseName: 'Compliance 101',
      provider: 'Internal',
      status: 'in-progress',
    });

    const res = await request(app)
      .patch(`/api/training/${record._id}/complete`)
      .set('Authorization', makeToken(admin))
      .send({ certUrl: 'https://example.com/cert.pdf' });

    expect(res.status).toBe(200);
    expect(res.body.data?.status).toBe('completed');
    expect(res.body.data?.completedAt).toBeTruthy();
    expect(res.body.data?.certUrl).toBe('https://example.com/cert.pdf');
  });

  it('GET /api/training/expiring returns upcoming expirations for admin', async () => {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 15);

    await TrainingRecord.create({
      employeeId: employee._id,
      courseName: 'Equipment Safety',
      provider: 'Internal',
      status: 'in-progress',
      expiresAt,
    });

    const res = await request(app)
      .get('/api/training/expiring')
      .set('Authorization', makeToken(admin));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it('admin routes are blocked for employee role', async () => {
    const res = await request(app)
      .get('/api/training')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(403);
  });
});

