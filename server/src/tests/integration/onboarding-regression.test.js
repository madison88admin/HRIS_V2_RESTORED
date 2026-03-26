import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';

import onboardingRouter from '../../modules/onboarding/onboarding.routes.js';
import employeeRouter from '../../modules/employees/employees.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import User from '../../modules/auth/user.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/onboarding', onboardingRouter);
app.use('/api/employees', employeeRouter);
app.use(globalErrorHandler);

const authHeader = (user) => `Bearer ${jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' })}`;

const makeEmail = (role) => `${role}.reg.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@test.local`;

const createUser = (role) => User.create({
  email: makeEmail(role),
  password: 'Password123!',
  role,
  isActive: true,
  isVerified: true,
  personalInfo: { firstName: role, lastName: 'User', fullName: `${role} User` },
  onboardingChecklist: [],
});

describe('Onboarding/Employee route regression smoke', () => {
  let admin;
  let employee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    admin = await createUser('admin');
    employee = await createUser('employee');
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: /\.reg\./i } });
    await disconnectTestDatabase();
  });

  it('GET /api/onboarding/summary is accessible for admin', async () => {
    const res = await request(app)
      .get('/api/onboarding/summary')
      .set('Authorization', authHeader(admin));

    expect([200, 304]).toContain(res.status);
  });

  it('PATCH /api/onboarding/confirm-attendance forbids employee confirming another employee', async () => {
    const res = await request(app)
      .patch('/api/onboarding/confirm-attendance')
      .set('Authorization', authHeader(employee))
      .send({ employeeId: admin._id.toString() });

    expect(res.status).toBe(403);
  });

  it('GET /api/employees/:id/idp does not get shadowed by /:id route', async () => {
    const res = await request(app)
      .get(`/api/employees/${employee._id.toString()}/idp`)
      .set('Authorization', authHeader(admin));

    expect([200, 404]).toContain(res.status);
  });
});
