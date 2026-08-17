import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import { signToken } from '../../utils/jwt.js';
import { verifyToken } from '../../middleware/auth.js';
import { globalErrorHandler } from '../../middleware/error.js';
import { logout } from '../../modules/auth/auth.service.js';
import TokenBlacklist from '../../modules/auth/tokenBlacklist.model.js';
import {
  connectToTestDatabase,
  dropTestCollections,
  disconnectTestDatabase,
} from '../helpers/testDb.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const app = express();
app.use(express.json());

app.get('/protected', verifyToken, (req, res) => {
  res.status(200).json({ success: true, data: { userId: req.user?.id || null } });
});

app.post('/auth/logout', verifyToken, async (req, res, next) => {
  try {
    const result = await logout(req.user?.id, req.headers.authorization);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

app.use(globalErrorHandler);

const fakeOid = () => new mongoose.Types.ObjectId().toString();

const makeToken = (payload = {}) =>
  signToken({
    id: fakeOid(),
    role: 'admin',
    email: 'admin@test.com',
    ...payload,
  });

const makeBearer = (token) => `Bearer ${token}`;

describe('Auth Token Blacklist', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await TokenBlacklist.deleteMany({});
  });

  afterAll(async () => {
    await dropTestCollections(['tokenblacklists']);
    await disconnectTestDatabase();
  });

  it('POST /auth/logout blacklists jti and subsequent protected request returns 401', async () => {
    const token = makeToken();
    const decoded = jwt.decode(token);

    expect(typeof decoded?.jti).toBe('string');

    const logoutRes = await request(app)
      .post('/auth/logout')
      .set('Authorization', makeBearer(token));

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.message).toBe('Logged out successfully');

    const blacklisted = await TokenBlacklist.findOne({ jti: decoded.jti }).lean();
    expect(blacklisted).toBeTruthy();

    const protectedRes = await request(app)
      .get('/protected')
      .set('Authorization', makeBearer(token));

    expect(protectedRes.status).toBe(401);
  });

  it('rejects a blacklisted token immediately when reused', async () => {
    const token = makeToken();

    await request(app)
      .post('/auth/logout')
      .set('Authorization', makeBearer(token));

    const reusedRes = await request(app)
      .get('/protected')
      .set('Authorization', makeBearer(token));

    expect(reusedRes.status).toBe(401);
    expect(reusedRes.body.message).toBe('Session expired. Please log in again.');
  });

  it('allows old token without jti (backward compatibility)', async () => {
    const legacyToken = jwt.sign(
      { id: fakeOid(), role: 'admin', email: 'legacy@test.com' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const res = await request(app)
      .get('/protected')
      .set('Authorization', makeBearer(legacyToken));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns 200 on logout when blacklist DB write fails (fail-safe)', async () => {
    const token = makeToken();
    const originalUpdateOne = TokenBlacklist.updateOne;

    TokenBlacklist.updateOne = async () => {
      throw new Error('Simulated blacklist write failure');
    };

    try {
      const res = await request(app)
        .post('/auth/logout')
        .set('Authorization', makeBearer(token));

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Logged out successfully');
    } finally {
      TokenBlacklist.updateOne = originalUpdateOne;
    }
  });
});
