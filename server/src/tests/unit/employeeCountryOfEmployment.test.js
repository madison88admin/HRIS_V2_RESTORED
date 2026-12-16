import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { updateOwnCountryOfEmployment, updateCountryOfEmployment } = vi.hoisted(() => ({
  updateOwnCountryOfEmployment: vi.fn(),
  updateCountryOfEmployment: vi.fn(),
}));

vi.mock('../../modules/employees/employees.service.js', async (importOriginal) => ({
  ...(await importOriginal()),
  updateOwnCountryOfEmployment: (...args) => updateOwnCountryOfEmployment(...args),
  updateCountryOfEmployment: (...args) => updateCountryOfEmployment(...args),
}));

vi.mock('../../middleware/activityLogger.js', () => ({
  logActivity: vi.fn().mockResolvedValue(undefined),
}));

import employeesRouter from '../../modules/employees/employees.routes.js';

process.env.JWT_SECRET = 'country-profile-test-secret';

const app = express();
app.use(express.json());
app.use('/api/employees', employeesRouter);

const employeeId = '64c000000000000000000001';
const tokenFor = (id = employeeId, role = 'employee') => jwt.sign(
  { id, role, email: 'synthetic.employee@example.test' },
  process.env.JWT_SECRET,
  { expiresIn: '5m' }
);

describe('self-service country of employment endpoint', () => {
  beforeEach(() => {
    updateOwnCountryOfEmployment.mockReset();
    updateCountryOfEmployment.mockReset();
    updateOwnCountryOfEmployment.mockImplementation(async (id, countryOfEmployment) => ({
      id,
      countryOfEmployment,
    }));
    updateCountryOfEmployment.mockImplementation(async (id, countryOfEmployment) => ({
      id,
      countryOfEmployment,
    }));
  });

  it('updates only the authenticated employee record', async () => {
    const response = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ countryOfEmployment: 'Taiwan' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ id: employeeId, countryOfEmployment: 'Taiwan' });
    expect(updateOwnCountryOfEmployment).toHaveBeenCalledWith(employeeId, 'Taiwan');
  });

  it('rejects payloads that try to update any other field', async () => {
    const response = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ countryOfEmployment: 'USA', role: 'admin' });

    expect(response.status).toBe(400);
    expect(updateOwnCountryOfEmployment).not.toHaveBeenCalled();
  });

  it('requires a valid signed-in user token', async () => {
    const response = await request(app)
      .patch('/api/employees/me/country-of-employment')
      .send({ countryOfEmployment: 'Indonesia' });

    expect(response.status).toBe(401);
    expect(updateOwnCountryOfEmployment).not.toHaveBeenCalled();
  });

  it('allows HR to map another employee by ID', async () => {
    const targetEmployeeId = '64c000000000000000000002';
    const response = await request(app)
      .patch(`/api/employees/${targetEmployeeId}/country-of-employment`)
      .set('Authorization', `Bearer ${tokenFor('64c000000000000000000003', 'hr')}`)
      .send({ countryOfEmployment: 'Indonesia' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ id: targetEmployeeId, countryOfEmployment: 'Indonesia' });
    expect(updateCountryOfEmployment).toHaveBeenCalledWith(targetEmployeeId, 'Indonesia');
  });

  it('blocks non-HR users from mapping another employee', async () => {
    const response = await request(app)
      .patch('/api/employees/64c000000000000000000002/country-of-employment')
      .set('Authorization', `Bearer ${tokenFor(employeeId, 'employee')}`)
      .send({ countryOfEmployment: 'USA' });

    expect(response.status).toBe(403);
    expect(updateCountryOfEmployment).not.toHaveBeenCalled();
  });
});
