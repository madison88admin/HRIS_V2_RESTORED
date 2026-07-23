import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import authRouter from '../../modules/auth/auth.routes.js';
import logsRouter from '../../modules/logs/logs.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import User from '../../modules/auth/user.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/auth', authRouter);
app.use('/api/logs', logsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.auth.${RUN_ID}@test.local`;

const createUser = async ({
  email,
  password = 'Password123!',
  role = 'employee',
  isVerified = true,
  isActive = true,
  personalInfo = { firstName: 'Test', lastName: 'User' },
} = {}) => {
  return User.create({
    email,
    password,
    role,
    isVerified,
    isActive,
    personalInfo,
  });
};

const loginAndGetToken = async (email, password = 'Password123!') => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password });
  expect(res.status).toBe(200);
  expect(res.body.token).toBeTruthy();
  return res.body.token;
};

describe('Auth API (core flows)', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.auth\\.${RUN_ID}@`, 'i') } });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.auth\\.${RUN_ID}@`, 'i') } });
    await disconnectTestDatabase();
  });

  it('POST /api/auth/register creates an applicant and returns token', async () => {
    const email = makeEmail('applicant');
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        firstName: 'Jane',
        lastName: 'Doe',
        email,
        password: 'Password123!',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.user?.email).toBe(email);
    expect(res.body.data?.user?.role).toBe('applicant');
    expect(res.body.data?.user?.isActive).toBe(true);
    expect(res.body.data?.user?.isVerified).toBe(true);
    expect(res.body.data?.token).toBeTruthy();
  });

  it('POST /api/auth/signup creates employee with inactive + unverified status', async () => {
    const email = makeEmail('employee');
    const res = await request(app)
      .post('/api/auth/signup')
      .send({
        email,
        password: 'Password123!',
        role: 'employee',
        personalInfo: { firstName: 'Test', lastName: 'Employee' },
      });

    expect(res.status).toBe(201);
    expect(res.body.user?.email).toBe(email);
    expect(res.body.user?.role).toBe('employee');
    expect(res.body.user?.isActive).toBe(false);
    expect(res.body.user?.isVerified).toBe(false);
    expect(res.body.token).toBeTruthy();
  });

  it('POST /api/auth/login succeeds for active + verified user', async () => {
    const email = makeEmail('active');
    await createUser({ email, isActive: true, isVerified: true, role: 'admin' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user?.email).toBe(email);
    expect(res.body.user?.role).toBe('admin');
  });

  it('POST /api/auth/login accepts madison88 Outlook alias for company email', async () => {
    process.env.COMPANY_EMAIL_DOMAIN = 'madison88.com';
    const companyEmail = `alias.auth.${RUN_ID}@madison88.com`;
    const outlookAlias = `alias.auth.${RUN_ID}.madison88@outlook.com`;
    await createUser({ email: companyEmail, isActive: true, isVerified: true, role: 'employee' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: outlookAlias, password: 'Password123!' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user?.email).toBe(companyEmail);
  });

  it('POST /api/auth/login blocks employee when isActive=false', async () => {
    const email = makeEmail('inactive');
    await createUser({ email, isActive: false, isVerified: true, role: 'employee' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('pending approval');
  });

  it('POST /api/auth/login blocks employee when isVerified=false', async () => {
    const email = makeEmail('unverified');
    await createUser({ email, isActive: true, isVerified: false, role: 'employee' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('pending approval');
  });

  it('GET /api/auth/me returns user profile for valid token', async () => {
    const email = makeEmail('me');
    await createUser({ email, isActive: true, isVerified: true, role: 'employee' });
    const token = await loginAndGetToken(email);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body?.email).toBe(email);
  });

  it('Role guard: employee gets 403 on /api/logs, admin gets 200', async () => {
    const employeeEmail = makeEmail('employee-logs');
    const adminEmail = makeEmail('admin-logs');
    await createUser({ email: employeeEmail, role: 'employee', isActive: true, isVerified: true });
    await createUser({ email: adminEmail, role: 'admin', isActive: true, isVerified: true });

    const employeeToken = await loginAndGetToken(employeeEmail);
    const adminToken = await loginAndGetToken(adminEmail);

    const employeeRes = await request(app)
      .get('/api/logs')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(employeeRes.status).toBe(403);

    const adminRes = await request(app)
      .get('/api/logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
  });

  it('Password reset flow (change-password) updates credentials', async () => {
    const email = makeEmail('password');
    await createUser({ email, password: 'OldPass123!', role: 'employee', isActive: true, isVerified: true });

    const token = await loginAndGetToken(email, 'OldPass123!');

    const changeRes = await request(app)
      .patch('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'OldPass123!', newPassword: 'NewPass123!' });

    expect(changeRes.status).toBe(200);
    expect(changeRes.body.success).toBe(true);

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'OldPass123!' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'NewPass123!' });
    expect(newLogin.status).toBe(200);
  });

  it('Verify email flow (simulated): login fails before verify, succeeds after', async () => {
    const email = makeEmail('verify');
    const user = await createUser({ email, isActive: false, isVerified: false, role: 'employee' });

    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });
    expect(blocked.status).toBe(401);

    await User.findByIdAndUpdate(user._id, { isVerified: true, isActive: true });

    const unblocked = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });
    expect(unblocked.status).toBe(200);
  });
});

