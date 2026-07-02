import 'dotenv/config';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';

import adminsRouter from '../../modules/admins/admins.routes.js';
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
app.use('/api/admins', adminsRouter);
app.use(globalErrorHandler);

const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeEmail = (label) => `${label}.admins.${RUN_ID}@test.local`;

const makeToken = (user) =>
  `Bearer ${signToken({ id: user._id.toString(), role: user.role, email: user.email })}`;

const createUser = async ({
  email,
  role = 'employee',
  positionTitle = '',
  department = '',
  isActive = true,
  isVerified = true,
  personalInfo = {},
} = {}) => {
  return User.create({
    email,
    password: 'Password123!',
    role,
    isActive,
    isVerified,
    positionTitle,
    department,
    personalInfo: {
      firstName: personalInfo.firstName || 'Test',
      lastName: personalInfo.lastName || 'User',
      fullName: personalInfo.fullName || 'Test User',
      ...personalInfo,
    },
  });
};

describe('GET /admins/evaluators', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.admins\\.${RUN_ID}@test\\.local$`, 'i') } });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: new RegExp(`\\.admins\\.${RUN_ID}@test\\.local$`, 'i') } });
    await disconnectTestDatabase();
  });

  describe('Without role parameter (default behavior)', () => {
    it('should return all active users with required fields', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
        positionTitle: 'System Administrator',
        department: 'IT',
      });

      const employee1 = await createUser({
        email: makeEmail('emp1'),
        role: 'employee',
        positionTitle: 'Developer',
        department: 'Engineering',
        personalInfo: { firstName: 'John', lastName: 'Doe', fullName: 'John Doe' },
      });

      const employee2 = await createUser({
        email: makeEmail('emp2'),
        role: 'employee',
        positionTitle: 'Manager',
        department: 'Operations',
        personalInfo: { firstName: 'Jane', lastName: 'Smith', fullName: 'Jane Smith' },
      });

      const res = await request(app)
        .get('/api/admins/evaluators')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const data = res.body.data;
      expect(data.length).toBeGreaterThanOrEqual(3);

      // Check that required fields are present
      data.forEach((user) => {
        expect(user).toHaveProperty('_id');
        expect(user).toHaveProperty('personalInfo');
        expect(typeof user.personalInfo).toBe('object');
        expect(user).toHaveProperty('positionTitle');
        expect(user).toHaveProperty('department');
        expect(user).toHaveProperty('role');
      });

      // Verify our test users are in the results
      const adminInResults = data.find(u => u._id.toString() === admin._id.toString());
      expect(adminInResults).toBeDefined();

      const emp1InResults = data.find(u => u._id.toString() === employee1._id.toString());
      expect(emp1InResults).toBeDefined();
    });

    it('should not return inactive users', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      await createUser({
        email: makeEmail('inactive'),
        role: 'employee',
        isActive: false,
      });

      const res = await request(app)
        .get('/api/admins/evaluators')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const inactiveUser = res.body.data.find(u => u.email === makeEmail('inactive'));
      expect(inactiveUser).toBeUndefined();
    });
  });

  describe('With ?role=evaluator2 parameter', () => {
    it('should filter users with supervisor in positionTitle', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      const supervisor = await createUser({
        email: makeEmail('supervisor'),
        role: 'employee',
        positionTitle: 'Supervisor',
        department: 'Sales',
        personalInfo: { firstName: 'Bob', lastName: 'Johnson', fullName: 'Bob Johnson' },
      });

      const regularEmployee = await createUser({
        email: makeEmail('regular'),
        role: 'employee',
        positionTitle: 'Developer',
        department: 'Engineering',
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const supervisorInResults = res.body.data.find(
        u => u._id.toString() === supervisor._id.toString()
      );
      expect(supervisorInResults).toBeDefined();
      expect(supervisorInResults.positionTitle).toBe('Supervisor');

      const regularInResults = res.body.data.find(
        u => u._id.toString() === regularEmployee._id.toString()
      );
      expect(regularInResults).toBeUndefined();
    });

    it('should filter users with manager in positionTitle (case-insensitive)', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      const seniorManager = await createUser({
        email: makeEmail('sen-mgr'),
        role: 'employee',
        positionTitle: 'Senior Manager',
        department: 'Operations',
        personalInfo: { firstName: 'Alice', lastName: 'Williams', fullName: 'Alice Williams' },
      });

      const capitalManager = await createUser({
        email: makeEmail('cap-mgr'),
        role: 'employee',
        positionTitle: 'MANAGER',
        department: 'Finance',
        personalInfo: { firstName: 'Charlie', lastName: 'Brown', fullName: 'Charlie Brown' },
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);

      const seniorMgrInResults = res.body.data.find(
        u => u._id.toString() === seniorManager._id.toString()
      );
      expect(seniorMgrInResults).toBeDefined();
      expect(seniorMgrInResults.positionTitle).toBe('Senior Manager');

      const capitalMgrInResults = res.body.data.find(
        u => u._id.toString() === capitalManager._id.toString()
      );
      expect(capitalMgrInResults).toBeDefined();
      expect(capitalMgrInResults.positionTitle).toBe('MANAGER');
    });

    it('should filter users with admin in positionTitle', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      const adminUser = await createUser({
        email: makeEmail('admin-emp'),
        role: 'employee',
        positionTitle: 'Department Admin',
        department: 'HR',
        personalInfo: { firstName: 'David', lastName: 'Lee', fullName: 'David Lee' },
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);

      const adminInResults = res.body.data.find(
        u => u._id.toString() === adminUser._id.toString()
      );
      expect(adminInResults).toBeDefined();
      expect(adminInResults.positionTitle).toBe('Department Admin');
    });

    it('should perform partial match for manager/supervisor/admin in positionTitle', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      const userWithManager = await createUser({
        email: makeEmail('with-mgr'),
        role: 'employee',
        positionTitle: 'IT Project Manager',
        department: 'IT',
      });

      const userWithSupervisor = await createUser({
        email: makeEmail('with-super'),
        role: 'employee',
        positionTitle: 'Quality Supervisor Lead',
        department: 'QA',
      });

      const userWithAdmin = await createUser({
        email: makeEmail('with-admin'),
        role: 'employee',
        positionTitle: 'Admin Coordinator',
        department: 'Admin',
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);

      expect(res.body.data.some(u => u._id.toString() === userWithManager._id.toString())).toBe(true);
      expect(res.body.data.some(u => u._id.toString() === userWithSupervisor._id.toString())).toBe(true);
      expect(res.body.data.some(u => u._id.toString() === userWithAdmin._id.toString())).toBe(true);
    });

    it('should not return users without manager/supervisor/admin in positionTitle', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      const developer = await createUser({
        email: makeEmail('dev'),
        role: 'employee',
        positionTitle: 'Software Developer',
        department: 'Engineering',
      });

      const analyst = await createUser({
        email: makeEmail('analyst'),
        role: 'employee',
        positionTitle: 'Data Analyst',
        department: 'Analytics',
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);

      expect(res.body.data.some(u => u._id.toString() === developer._id.toString())).toBe(false);
      expect(res.body.data.some(u => u._id.toString() === analyst._id.toString())).toBe(false);
    });

    it('should return empty array when no users match the criteria', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      // Create only non-matching employees
      await createUser({
        email: makeEmail('emp1'),
        role: 'employee',
        positionTitle: 'Developer',
      });

      await createUser({
        email: makeEmail('emp2'),
        role: 'employee',
        positionTitle: 'Analyst',
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Filter out system users and check if our test users are included
      const testEmails = [makeEmail('emp1'), makeEmail('emp2')];
      const testUsers = res.body.data.filter(u => testEmails.includes(u.email));
      expect(testUsers.length).toBe(0);
    });

    it('should not return inactive users even if they match the criteria', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      const inactiveManager = await createUser({
        email: makeEmail('inactive-mgr'),
        role: 'employee',
        positionTitle: 'Manager',
        isActive: false,
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);

      const inactiveInResults = res.body.data.find(
        u => u._id.toString() === inactiveManager._id.toString()
      );
      expect(inactiveInResults).toBeUndefined();
    });

    it('should include required fields in response for role=evaluator2', async () => {
      const admin = await createUser({
        email: makeEmail('admin'),
        role: 'admin',
      });

      await createUser({
        email: makeEmail('manager'),
        role: 'employee',
        positionTitle: 'Manager',
        department: 'Sales',
        personalInfo: { firstName: 'Eve', lastName: 'Taylor', fullName: 'Eve Taylor' },
      });

      const res = await request(app)
        .get('/api/admins/evaluators?role=evaluator2')
        .set('Authorization', makeToken(admin));

      expect(res.status).toBe(200);

      res.body.data.forEach((user) => {
        expect(user).toHaveProperty('_id');
        expect(user).toHaveProperty('personalInfo');
        expect(typeof user.personalInfo).toBe('object');
        expect(user).toHaveProperty('positionTitle');
        expect(user).toHaveProperty('department');
        expect(user).toHaveProperty('role');
      });
    });
  });

  describe('Authentication and Authorization', () => {
    it('should reject requests without authentication', async () => {
      const res = await request(app).get('/api/admins/evaluators');

      expect(res.status).toBe(401);
    });

    it('should require admin, hr, or super-admin role', async () => {
      const employee = await createUser({
        email: makeEmail('employee'),
        role: 'employee',
      });

      const res = await request(app)
        .get('/api/admins/evaluators')
        .set('Authorization', makeToken(employee));

      expect(res.status).toBe(403);
    });

    it('should allow hr role users to access the endpoint', async () => {
      const hr = await createUser({
        email: makeEmail('hr'),
        role: 'hr',
      });

      const res = await request(app)
        .get('/api/admins/evaluators')
        .set('Authorization', makeToken(hr));

      expect(res.status).toBe(200);
    });

    it('should allow super-admin role users to access the endpoint', async () => {
      const superAdmin = await createUser({
        email: makeEmail('super-admin'),
        role: 'super-admin',
      });

      const res = await request(app)
        .get('/api/admins/evaluators')
        .set('Authorization', makeToken(superAdmin));

      expect(res.status).toBe(200);
    });
  });
});
