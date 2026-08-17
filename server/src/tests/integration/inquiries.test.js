import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import inquiriesRouter from '../../modules/inquiries/inquiries.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Inquiry from '../../modules/inquiries/inquiry.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/inquiries', inquiriesRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.inquiries.${RUN_ID}@test.local`;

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

describe('Inquiries API', () => {
  let admin;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.inquiries\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Inquiry.deleteMany({});
    await Notification.deleteMany({});

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.inquiries\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Inquiry.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/inquiries creates a public inquiry', async () => {
    const res = await request(app)
      .post('/api/inquiries')
      .send({
        name: 'Test User',
        email: 'test@example.com',
        subject: 'Employment Inquiry',
        message: 'I would like to know more about positions.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.subject).toBe('Employment Inquiry');
  });

  it('POST /api/inquiries validates required fields', async () => {
    const res = await request(app)
      .post('/api/inquiries')
      .send({ name: 'Only Name' });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('required');
  });

  it('GET /api/inquiries lists inquiries for admin', async () => {
    await Inquiry.create({
      name: 'Sender',
      email: 'sender@test.local',
      subject: 'Help',
      message: 'Need assistance.',
      status: 'unread',
    });

    const res = await request(app)
      .get('/api/inquiries')
      .set('Authorization', makeToken(admin));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('PATCH /api/inquiries/:id updates inquiry status', async () => {
    const inquiry = await Inquiry.create({
      name: 'Sender',
      email: 'sender@test.local',
      subject: 'Status Update',
      message: 'Checking in.',
      status: 'unread',
    });

    const res = await request(app)
      .patch(`/api/inquiries/${inquiry._id}`)
      .set('Authorization', makeToken(admin))
      .send({ status: 'read' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.status).toBe('read');
  });

  it('admin routes are blocked without token', async () => {
    const res = await request(app)
      .get('/api/inquiries');

    expect(res.status).toBe(401);
  });
});

