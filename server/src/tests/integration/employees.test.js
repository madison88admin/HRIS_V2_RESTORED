import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import employeesRouter from '../../modules/employees/employees.routes.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { signToken } from '../../utils/jwt.js';
import User from '../../modules/auth/user.model.js';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());
app.use('/api/employees', employeesRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.employees.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'employee',
  isActive = true,
  isVerified = true,
  personalInfo,
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    personalInfo: personalInfo || {
      firstName: role,
      lastName: 'User',
      fullName: `${role} User`,
    },
  });
};

describe('Employees API', () => {
  let admin;
  let employee;
  let otherEmployee;

  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.employees\\.${RUN_ID}@test\\.local$`, 'i') } });

    admin = await createUser({ email: makeEmail('admin'), role: 'admin' });
    employee = await createUser({ email: makeEmail('employee'), role: 'employee' });
    otherEmployee = await createUser({ email: makeEmail('employee2'), role: 'employee' });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.employees\\.${RUN_ID}@test\\.local$`, 'i') } });
    await disconnectTestDatabase();
  });

  it('GET /api/employees is admin-only and returns employee list', async () => {
    const employeeRes = await request(app)
      .get('/api/employees')
      .set('Authorization', makeToken(employee));
    expect(employeeRes.status).toBe(403);

    const adminRes = await request(app)
      .get('/api/employees')
      .set('Authorization', makeToken(admin));
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.success).toBe(true);
    expect(Array.isArray(adminRes.body.data?.employees)).toBe(true);
  });

  it('GET /api/employees/:id allows self and admin, blocks other employee', async () => {
    const selfRes = await request(app)
      .get(`/api/employees/${employee._id}`)
      .set('Authorization', makeToken(employee));
    expect(selfRes.status).toBe(200);
    expect(selfRes.body.data?._id).toBe(employee._id.toString());

    const adminRes = await request(app)
      .get(`/api/employees/${employee._id}`)
      .set('Authorization', makeToken(admin));
    expect(adminRes.status).toBe(200);

    const blocked = await request(app)
      .get(`/api/employees/${employee._id}`)
      .set('Authorization', makeToken(otherEmployee));
    expect(blocked.status).toBe(403);
  });

  it('PATCH /api/employees/me/country-of-employment updates only the signed-in user country', async () => {
    const res = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .set('Authorization', makeToken(employee))
      .send({ countryOfEmployment: 'Taiwan' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: employee._id.toString(),
      countryOfEmployment: 'Taiwan',
    });

    const updated = await User.findById(employee._id).lean();
    expect(updated.countryOfEmployment).toBe('Taiwan');
    expect(updated.department).toBeUndefined();
    expect(updated.positionTitle).toBeUndefined();
  });

  it('PATCH /api/employees/me/country-of-employment rejects invalid countries and other fields', async () => {
    const invalidCountry = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .set('Authorization', makeToken(employee))
      .send({ countryOfEmployment: 'Singapore' });
    expect(invalidCountry.status).toBe(400);

    const extraField = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .set('Authorization', makeToken(employee))
      .send({ countryOfEmployment: 'USA', role: 'admin' });
    expect(extraField.status).toBe(400);

    const unchanged = await User.findById(employee._id).lean();
    expect(unchanged.countryOfEmployment).toBeUndefined();
    expect(unchanged.role).toBe('employee');
  });

  it('PATCH /api/employees/me/country-of-employment requires authentication', async () => {
    const res = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .send({ countryOfEmployment: 'Indonesia' });
    expect(res.status).toBe(401);
  });

  it('PATCH /api/employees/:id/status updates employee status (admin)', async () => {
    const res = await request(app)
      .patch(`/api/employees/${employee._id}/status`)
      .set('Authorization', makeToken(admin))
      .send({ status: 'inactive', reason: 'On leave' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.newStatus).toBe('inactive');

    const updated = await User.findById(employee._id).lean();
    expect(updated?.isActive).toBe(false);
    expect(updated?.terminatedAt).toBeFalsy();
  });

  it('IDP lifecycle: create, get, update goal', async () => {
    const createRes = await request(app)
      .post(`/api/employees/${employee._id}/idp`)
      .set('Authorization', makeToken(admin))
      .send({
        goals: [
          { goal: 'Improve communication', targetDate: '2026-12-31' },
        ],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data?.goals?.length).toBe(1);

    const getRes = await request(app)
      .get(`/api/employees/${employee._id}/idp`)
      .set('Authorization', makeToken(admin));
    expect(getRes.status).toBe(200);
    expect(getRes.body.data?.goals?.[0]?.goal).toBe('Improve communication');

    const updateRes = await request(app)
      .patch(`/api/employees/${employee._id}/idp/goal/0`)
      .set('Authorization', makeToken(admin))
      .send({ status: 'completed' });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data?.status).toBe('completed');
  });

  it('GET /api/employees/:id/documents returns documents for admin', async () => {
    const res = await request(app)
      .get(`/api/employees/${employee._id}/documents`)
      .set('Authorization', makeToken(admin));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data?.employeeId).toBe(employee._id.toString());
    expect(Array.isArray(res.body.data?.documents)).toBe(true);
  });
});
