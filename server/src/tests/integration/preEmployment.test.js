import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import preEmploymentRouter from '../../modules/preEmployment/preEmployment.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import PreEmployment from '../../modules/preEmployment/preEmployment.model.js';
import Notification from '../../modules/notifications/notification.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/pre-employment', preEmploymentRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.preemp.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const waitForApprovalNotifications = async (adminId, employeeId, attempts = 40) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const [adminNotification, employeeNotification] = await Promise.all([
      Notification.findOne({ userId: adminId, type: 'preemployment_approved' }).lean(),
      Notification.findOne({ userId: employeeId, type: 'preemployment_reviewed' }).lean(),
    ]);
    if (adminNotification && employeeNotification) {
      return { adminNotification, employeeNotification };
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return {
    adminNotification: await Notification.findOne({ userId: adminId, type: 'preemployment_approved' }).lean(),
    employeeNotification: await Notification.findOne({ userId: employeeId, type: 'preemployment_reviewed' }).lean(),
  };
};

const createUser = async ({
  email,
  role = 'applicant',
  isActive = true,
  isVerified = true,
  personalInfo = { firstName: 'Test', lastName: 'User' },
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

describe('Pre-employment API', () => {
  let applicant;
  let admin;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.preemp\\.${RUN_ID}@test\\.local$`, 'i') } });
    await PreEmployment.deleteMany({});
    await Notification.deleteMany({});

    applicant = await createUser({ email: makeEmail('applicant'), role: 'applicant' });
    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.preemp\\.${RUN_ID}@test\\.local$`, 'i') } });
    await PreEmployment.deleteMany({});
    await Notification.deleteMany({});
    await disconnectTestDatabase();
  });

  it('GET /api/pre-employment/my creates default checklist (15 items)', async () => {
    const res = await request(app)
      .get('/api/pre-employment/my')
      .set('Authorization', makeToken(applicant));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.items?.length).toBe(15);
    expect(res.body.data?.overallStatus).toBe('not-started');
  });

  it('legacy key migration maps resume -> employee-information-sheet', async () => {
    await PreEmployment.create({
      userId: applicant._id,
      overallStatus: 'in-progress',
      items: [
        {
          key: 'resume',
          label: 'Resume',
          required: true,
          status: 'submitted',
          documentUrl: 'https://example.com/resume.pdf',
          originalName: 'resume.pdf',
        },
      ],
    });

    const res = await request(app)
      .get('/api/pre-employment/my')
      .set('Authorization', makeToken(applicant));

    expect(res.status).toBe(200);
    const migrated = res.body.data.items.find((item) => item.key === 'employee-information-sheet');
    expect(migrated).toBeTruthy();
    expect(migrated.status).toBe('submitted');
  });

  it('PATCH /api/pre-employment/my/items/:itemKey requires documentUrl', async () => {
    const res = await request(app)
      .patch('/api/pre-employment/my/items/id-picture')
      .set('Authorization', makeToken(applicant))
      .send({ originalName: 'id.png' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('documentUrl is required');
  });

  it('PATCH /api/pre-employment/my/items/:itemKey submits item and updates status', async () => {
    const res = await request(app)
      .patch('/api/pre-employment/my/items/id-picture')
      .set('Authorization', makeToken(applicant))
      .send({ documentUrl: 'https://example.com/id.png', originalName: 'id.png' });

    expect(res.status).toBe(200);
    const item = res.body.data.items.find((entry) => entry.key === 'id-picture');
    expect(item.status).toBe('submitted');
    expect(res.body.data.overallStatus).toBe('in-progress');
  });

  it('Admin cannot approve item without documentUrl', async () => {
    const record = await PreEmployment.create({
      userId: applicant._id,
      overallStatus: 'in-progress',
      items: [
        { key: 'id-picture', label: 'ID Picture', required: true, status: 'pending' },
      ],
    });

    const res = await request(app)
      .patch(`/api/pre-employment/${record._id}/items/id-picture/review`)
      .set('Authorization', makeToken(admin))
      .send({ status: 'approved' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Cannot approve item without uploaded document');
  });

  it('Approving all items sets overallStatus=approved and fires notifications', async () => {
    const getRes = await request(app)
      .get('/api/pre-employment/my')
      .set('Authorization', makeToken(applicant));

    expect(getRes.status).toBe(200);

    const items = getRes.body.data.items;

    for (const item of items) {
      await request(app)
        .patch(`/api/pre-employment/my/items/${item.key}`)
        .set('Authorization', makeToken(applicant))
        .send({
          documentUrl: `https://example.com/${item.key}.pdf`,
          originalName: `${item.key}.pdf`,
        });
    }

    const record = await PreEmployment.findOne({ userId: applicant._id }).lean();
    expect(record).toBeTruthy();

    for (const item of items) {
      await request(app)
        .patch(`/api/pre-employment/${record._id}/items/${item.key}/review`)
        .set('Authorization', makeToken(admin))
        .send({ status: 'approved', adminNote: 'ok' });
    }

    const finalRecord = await PreEmployment.findOne({ userId: applicant._id }).lean();
    expect(finalRecord.overallStatus).toBe('approved');

    const { adminNotification: adminNotif, employeeNotification: employeeNotif } =
      await waitForApprovalNotifications(admin._id, applicant._id);

    expect(adminNotif).toBeTruthy();
    expect(employeeNotif).toBeTruthy();
  });

  it('Employee role cannot access applicant-only pre-employment routes', async () => {
    const employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
    const res = await request(app)
      .get('/api/pre-employment/my')
      .set('Authorization', makeToken(employee));

    expect(res.status).toBe(403);
  });
});

