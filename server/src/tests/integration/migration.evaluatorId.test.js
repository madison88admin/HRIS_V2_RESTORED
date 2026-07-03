import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import {
  connectToTestDatabase,
  disconnectTestDatabase,
  dropTestCollections,
} from '../helpers/testDb.js';
import { runMigration } from '../../scripts/migrateEvaluatorId.js';
import PerformanceEvaluation from '../../modules/performance/performanceEvaluation.model.js';
import User from '../../modules/auth/user.model.js';

describe('Migration: migrateEvaluatorId', () => {
  beforeAll(async () => {
    await connectToTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('should copy evaluatorId to evaluator1Id, set evaluatorCount=1, and unset evaluatorId', async () => {
    // Create test users
    const employeeUser = await User.create({
      email: 'employee-migration@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Employee',
        lastName: 'Test',
        fullName: 'Employee Test',
      },
    });

    const supervisorUser = await User.create({
      email: 'supervisor-migration@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Supervisor',
        lastName: 'Test',
        fullName: 'Supervisor Test',
      },
    });

    // Create a legacy PE record with only evaluatorId (simulating pre-migration data)
    // We need to bypass Mongoose schema validation to insert legacy data
    const db = mongoose.connection.db;
    const legacyRecord = await db.collection('performanceevaluations').insertOne({
      employeeId: new mongoose.Types.ObjectId(employeeUser._id),
      evaluatorId: new mongoose.Types.ObjectId(supervisorUser._id), // Legacy field only
      evaluationType: 'annual',
      periodFrom: new Date('2026-01-01'),
      periodTo: new Date('2026-12-31'),
      status: 'draft',
      classification: 'Rank & File',
      totalScore: null,
      overallRating: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const legacyId = legacyRecord.insertedId;

    // Verify the legacy record exists and has the old structure
    const beforeMigration = await db
      .collection('performanceevaluations')
      .findOne({ _id: legacyId });

    expect(beforeMigration).toBeDefined();
    expect(beforeMigration.evaluatorId).toBeDefined();
    expect(beforeMigration.evaluatorId.toString()).toBe(supervisorUser._id.toString());
    expect(beforeMigration.evaluator1Id).toBeUndefined();
    expect(beforeMigration.evaluatorCount).toBeUndefined();

    // Run the migration
    const mongoUri = mongoose.connection.getClient().options.directConnection
      ? mongoose.connection.getClient().options.directConnection
      : mongoose.connection.getClient()._uri;

    const result = await runMigration(mongoUri);

    // Verify the migration results
    expect(result.matchedCount).toBeGreaterThanOrEqual(1);
    expect(result.modifiedCount).toBeGreaterThanOrEqual(1);
    expect(result.startedAt).toBeDefined();
    expect(result.finishedAt).toBeDefined();

    // Verify the record was migrated correctly
    const afterMigration = await db
      .collection('performanceevaluations')
      .findOne({ _id: legacyId });

    expect(afterMigration).toBeDefined();
    expect(afterMigration.evaluator1Id).toBeDefined();
    expect(afterMigration.evaluator1Id.toString()).toBe(supervisorUser._id.toString());
    expect(afterMigration.evaluatorCount).toBe(1);
    expect(afterMigration.evaluatorId).toBeUndefined(); // Old field should be unset
  });

  it('should be idempotent - no-op if record already has evaluator1Id and no evaluatorId', async () => {
    // Create a test user
    const employeeUser = await User.create({
      email: 'employee-idempotent@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Employee',
        lastName: 'Idempotent',
        fullName: 'Employee Idempotent',
      },
    });

    const evaluatorUser = await User.create({
      email: 'evaluator-idempotent@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Evaluator',
        lastName: 'Idempotent',
        fullName: 'Evaluator Idempotent',
      },
    });

    // Create a record already using the new schema (already migrated)
    const alreadyMigratedRecord = await PerformanceEvaluation.create({
      employeeId: employeeUser._id,
      evaluator1Id: evaluatorUser._id,
      evaluatorCount: 1,
      evaluationType: 'annual',
      periodFrom: new Date('2026-01-01'),
      periodTo: new Date('2026-12-31'),
      status: 'draft',
      classification: 'Rank & File',
    });

    const recordId = alreadyMigratedRecord._id;

    // Verify initial state
    let record = await PerformanceEvaluation.findById(recordId);
    expect(record.evaluator1Id).toBeDefined();
    expect(record.evaluatorCount).toBe(1);

    // Run migration
    const mongoUri = mongoose.connection.getClient().options.directConnection
      ? mongoose.connection.getClient().options.directConnection
      : mongoose.connection.getClient()._uri;

    const result = await runMigration(mongoUri);

    // Even though the record exists, it should not be in matchedCount
    // because it doesn't have the legacy 'evaluatorId' field
    // (the filter specifically looks for { evaluatorId: { $exists: true } })

    // Verify the record was NOT modified (no unexpected changes)
    record = await PerformanceEvaluation.findById(recordId);
    expect(record.evaluator1Id.toString()).toBe(evaluatorUser._id.toString());
    expect(record.evaluatorCount).toBe(1);
    // Ensure no evaluatorId field was added or modified
    expect(record.toObject()).not.toHaveProperty('evaluatorId');
  });

  it('should handle mixed legacy and migrated records', async () => {
    // Create users
    const employeeUser1 = await User.create({
      email: 'employee-mixed1@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Employee',
        lastName: 'Mixed1',
        fullName: 'Employee Mixed1',
      },
    });

    const employeeUser2 = await User.create({
      email: 'employee-mixed2@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Employee',
        lastName: 'Mixed2',
        fullName: 'Employee Mixed2',
      },
    });

    const supervisorUser1 = await User.create({
      email: 'supervisor-mixed1@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Supervisor',
        lastName: 'Mixed1',
        fullName: 'Supervisor Mixed1',
      },
    });

    const supervisorUser2 = await User.create({
      email: 'supervisor-mixed2@test.local',
      password: 'Password123!',
      role: 'employee',
      isActive: true,
      isVerified: true,
      personalInfo: {
        firstName: 'Supervisor',
        lastName: 'Mixed2',
        fullName: 'Supervisor Mixed2',
      },
    });

    const db = mongoose.connection.db;

    // Create legacy record with evaluatorId
    const legacyRecord = await db.collection('performanceevaluations').insertOne({
      employeeId: new mongoose.Types.ObjectId(employeeUser1._id),
      evaluatorId: new mongoose.Types.ObjectId(supervisorUser1._id),
      evaluationType: 'annual',
      periodFrom: new Date('2026-01-01'),
      periodTo: new Date('2026-12-31'),
      status: 'draft',
      classification: 'Rank & File',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Create already-migrated record
    const migratedRecord = await PerformanceEvaluation.create({
      employeeId: employeeUser2._id,
      evaluator1Id: supervisorUser2._id,
      evaluatorCount: 1,
      evaluationType: 'annual',
      periodFrom: new Date('2026-01-01'),
      periodTo: new Date('2026-12-31'),
      status: 'draft',
      classification: 'Rank & File',
    });

    // Run migration
    const mongoUri = mongoose.connection.getClient().options.directConnection
      ? mongoose.connection.getClient().options.directConnection
      : mongoose.connection.getClient()._uri;

    const result = await runMigration(mongoUri);

    // Should find and migrate only the legacy record
    expect(result.matchedCount).toBeGreaterThanOrEqual(1);
    expect(result.modifiedCount).toBeGreaterThanOrEqual(1);

    // Verify legacy record is migrated
    const legacyAfter = await db
      .collection('performanceevaluations')
      .findOne({ _id: legacyRecord.insertedId });

    expect(legacyAfter.evaluator1Id).toBeDefined();
    expect(legacyAfter.evaluator1Id.toString()).toBe(supervisorUser1._id.toString());
    expect(legacyAfter.evaluatorCount).toBe(1);
    expect(legacyAfter.evaluatorId).toBeUndefined();

    // Verify migrated record is unchanged
    const migratedAfter = await PerformanceEvaluation.findById(migratedRecord._id);
    expect(migratedAfter.evaluator1Id.toString()).toBe(supervisorUser2._id.toString());
    expect(migratedAfter.evaluatorCount).toBe(1);
    expect(migratedAfter.toObject()).not.toHaveProperty('evaluatorId');
  });
});
