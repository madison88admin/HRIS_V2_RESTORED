import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import evaluatorRouter from '../../modules/evaluators/evaluator.routes.js';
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
app.use('/api/evaluators', evaluatorRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.leadership.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'employee',
  isEvaluator = false,
  isLeadershipRole = null,
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive: true,
    isVerified: true,
    positionTitle: 'Test Position',
    department: 'IT',
    isEvaluator,
    isLeadershipRole,
    personalInfo: { firstName: 'Test', lastName: 'User', fullName: 'Test User' },
  });
};

describe('PATCH /api/evaluators/:userId/leadership', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.leadership\\.${RUN_ID}@test\\.local$`, 'i') } });
    await disconnectTestDatabase();
  });

  it('rejects unauthenticated requests', async () => {
    const evaluator = await createUser({ email: makeEmail('unauth'), isEvaluator: true });
    const res = await request(app)
      .patch(`/api/evaluators/${evaluator._id}/leadership`)
      .send({ isLeadershipRole: false });
    expect(res.status).toBe(401);
  });

  it('rejects non-admin roles', async () => {
    const evaluator = await createUser({ email: makeEmail('employee'), role: 'employee', isEvaluator: true });
    const res = await request(app)
      .patch(`/api/evaluators/${evaluator._id}/leadership`)
      .set('Authorization', makeToken(evaluator))
      .send({ isLeadershipRole: false });
    expect([401, 403]).toContain(res.status);
  });

  it('returns 404 for an unknown user', async () => {
    const admin = await createUser({ email: makeEmail('admin2'), role: 'admin' });
    const res = await request(app)
      .patch('/api/evaluators/000000000000000000000000/leadership')
      .set('Authorization', makeToken(admin))
      .send({ isLeadershipRole: false });
    expect(res.status).toBe(404);
  });

  it('returns 409 for a user who is not an evaluator', async () => {
    const admin = await createUser({ email: makeEmail('admin3'), role: 'admin' });
    const nonEvaluator = await createUser({ email: makeEmail('non-eval') });
    const res = await request(app)
      .patch(`/api/evaluators/${nonEvaluator._id}/leadership`)
      .set('Authorization', makeToken(admin))
      .send({ isLeadershipRole: false });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/not marked as an evaluator/i);
  });

  it('pins leadership off (false)', async () => {
    const admin = await createUser({ email: makeEmail('admin4'), role: 'admin' });
    const evaluator = await createUser({ email: makeEmail('pin-false'), isEvaluator: true });
    const res = await request(app)
      .patch(`/api/evaluators/${evaluator._id}/leadership`)
      .set('Authorization', makeToken(admin))
      .send({ isLeadershipRole: false });
    expect(res.status).toBe(200);
    expect(res.body.isLeadershipRole).toBe(false);
    const fresh = await User.findById(evaluator._id);
    expect(fresh.isLeadershipRole).toBe(false);
  });

  it('pins leadership on (true)', async () => {
    const admin = await createUser({ email: makeEmail('admin5'), role: 'admin' });
    const evaluator = await createUser({ email: makeEmail('pin-true'), isEvaluator: true });
    const res = await request(app)
      .patch(`/api/evaluators/${evaluator._id}/leadership`)
      .set('Authorization', makeToken(admin))
      .send({ isLeadershipRole: true });
    expect(res.status).toBe(200);
    expect(res.body.isLeadershipRole).toBe(true);
  });

  it('resets to auto-detect (null)', async () => {
    const admin = await createUser({ email: makeEmail('admin6'), role: 'admin' });
    const evaluator = await createUser({ email: makeEmail('reset-null'), isEvaluator: true, isLeadershipRole: false });
    const res = await request(app)
      .patch(`/api/evaluators/${evaluator._id}/leadership`)
      .set('Authorization', makeToken(admin))
      .send({ isLeadershipRole: null });
    expect(res.status).toBe(200);
    expect(res.body.isLeadershipRole).toBe(null);
  });
});
