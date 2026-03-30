import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import announcementsRouter from '../../modules/announcements/announcements.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Announcement from '../../modules/announcements/announcement.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/announcements', announcementsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.announcements.${RUN_ID}@test.local`;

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

describe('Announcements API', () => {
  let admin;
  let employee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.announcements\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Announcement.deleteMany({});
    await Notification.deleteMany({});

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.announcements\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Announcement.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('POST /api/announcements creates an announcement (admin)', async () => {
    const res = await request(app)
      .post('/api/announcements')
      .set('Authorization', makeToken(admin))
      .send({
        title: 'Policy Update',
        body: 'Please review the updated policy.',
        priority: 'high',
        targetAudience: 'all',
        isActive: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.title).toBe('Policy Update');
  });

  it('GET /api/announcements/published returns active announcements for employees', async () => {
    await Announcement.create({
      title: 'Welcome',
      body: 'Welcome aboard',
      isActive: true,
      createdBy: admin._id,
      createdByEmail: admin.email,
    });

    const res = await request(app)
      .get('/api/announcements/published')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('PATCH /api/announcements/:id/read marks announcement as read', async () => {
    const announcement = await Announcement.create({
      title: 'Reminder',
      body: 'Submit your forms.',
      isActive: true,
      createdBy: admin._id,
      createdByEmail: admin.email,
    });

    const res = await request(app)
      .patch(`/api/announcements/${announcement._id}/read`)
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('GET /api/announcements returns admin list for admin role', async () => {
    await Announcement.create({
      title: 'Admin note',
      body: 'For admins',
      isActive: true,
      createdBy: admin._id,
      createdByEmail: admin.email,
    });

    const res = await request(app)
      .get('/api/announcements')
      .set('Authorization', makeToken(admin));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('employee role cannot access admin-only announcement details', async () => {
    const announcement = await Announcement.create({
      title: 'Private',
      body: 'Admin only',
      isActive: true,
      createdBy: admin._id,
      createdByEmail: admin.email,
    });

    const res = await request(app)
      .get(`/api/announcements/${announcement._id}`)
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(403);
  });
});
