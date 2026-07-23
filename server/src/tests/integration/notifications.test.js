import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import notificationsRouter from '../../modules/notifications/notification.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/notifications', notificationsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.notifications.${RUN_ID}@test.local`;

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

describe('Notifications API', () => {
  let employee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.notifications\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Notification.deleteMany({});

    employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.notifications\\.${RUN_ID}@test\\.local$`, 'i') } });
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('GET /api/notifications returns latest notifications', async () => {
    await Notification.create({
      userId: employee._id,
      type: 'general',
      title: 'Welcome',
      message: 'Welcome to the system',
      link: '/employee',
      eventKey: `welcome-${RUN_ID}`,
    });

    const res = await request(app)
      .get('/api/notifications')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it('GET /api/notifications/unread-count returns count', async () => {
    await Notification.create({
      userId: employee._id,
      type: 'general',
      title: 'Unread',
      message: 'Unread message',
      link: '/employee',
      isRead: false,
      eventKey: `unread-${RUN_ID}`,
    });

    const res = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    expect(res.body.data?.count).toBeGreaterThan(0);
  });

  it('PATCH /api/notifications/:id/read marks notification as read', async () => {
    const notif = await Notification.create({
      userId: employee._id,
      type: 'general',
      title: 'Read Me',
      message: 'Please read',
      link: '/employee',
      isRead: false,
      eventKey: `read-${RUN_ID}`,
    });

    const res = await request(app)
      .patch(`/api/notifications/${notif._id}/read`)
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    const updated = await Notification.findById(notif._id).lean();
    expect(updated?.isRead).toBe(true);
  });

  it('PATCH /api/notifications/read-all marks all as read', async () => {
    await Notification.create({
      userId: employee._id,
      type: 'general',
      title: 'N1',
      message: 'First',
      link: '/employee',
      isRead: false,
      eventKey: `n1-${RUN_ID}`,
    });
    await Notification.create({
      userId: employee._id,
      type: 'general',
      title: 'N2',
      message: 'Second',
      link: '/employee',
      isRead: false,
      eventKey: `n2-${RUN_ID}`,
    });

    const res = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(200);
    const unread = await Notification.countDocuments({ userId: employee._id, isRead: false });
    expect(unread).toBe(0);
  });

  it('allows creation of supervisor rating reminder notifications', async () => {
    const notification = await Notification.create({
      userId: employee._id,
      type: 'supervisor_rating_reminder',
      title: 'Supervisor Rating Reminder',
      message: 'Please complete the supervisor rating for your evaluation.',
      link: '/admin/performance',
      eventKey: `supervisor-rating-reminder-${RUN_ID}`,
    });

    expect(notification).toBeDefined();
    expect(notification.type).toBe('supervisor_rating_reminder');
  });
});

