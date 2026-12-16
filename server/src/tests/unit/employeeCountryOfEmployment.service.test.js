import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import User from '../../modules/auth/user.model.js';
import { bulkUpdateCountryOfEmployment, updateOwnCountryOfEmployment } from '../../modules/employees/employees.service.js';

describe('updateOwnCountryOfEmployment service', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['Philippines', 'USA', 'Indonesia', 'China', 'Taiwan'])(
    'accepts the configured country %s and writes no unrelated fields',
    async (countryOfEmployment) => {
      const select = vi.fn().mockResolvedValue({
        _id: { toString: () => 'synthetic-user-id' },
        countryOfEmployment,
      });
      const updateSpy = vi.spyOn(User, 'findByIdAndUpdate').mockReturnValue({ select });

      const result = await updateOwnCountryOfEmployment('synthetic-user-id', countryOfEmployment);

      expect(updateSpy).toHaveBeenCalledWith(
        'synthetic-user-id',
        { $set: { countryOfEmployment } },
        { new: true, runValidators: true }
      );
      expect(select).toHaveBeenCalledWith('_id countryOfEmployment');
      expect(result).toEqual({ id: 'synthetic-user-id', countryOfEmployment });
    }
  );

  it('rejects unsupported countries without writing to the database', async () => {
    const updateSpy = vi.spyOn(User, 'findByIdAndUpdate');

    await expect(updateOwnCountryOfEmployment('synthetic-user-id', 'Singapore'))
      .rejects.toMatchObject({ status: 400 });

    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('bulk maps only selected employee records and reports already-mapped records', async () => {
    const firstId = new mongoose.Types.ObjectId();
    const secondId = new mongoose.Types.ObjectId();
    const findSpy = vi.spyOn(User, 'find').mockReturnValue({
      select: () => ({
        lean: () => Promise.resolve([
          { _id: firstId, countryOfEmployment: null },
          { _id: secondId, countryOfEmployment: 'China' },
        ]),
      }),
    });
    const updateSpy = vi.spyOn(User, 'updateMany').mockResolvedValue({ modifiedCount: 1 });

    const result = await bulkUpdateCountryOfEmployment(
      [firstId.toString(), secondId.toString()],
      'China'
    );

    expect(findSpy).toHaveBeenCalledWith({
      _id: { $in: [firstId.toString(), secondId.toString()] },
      $or: [{ role: 'employee' }, { isFormerEmployee: true }],
    });
    expect(updateSpy).toHaveBeenCalledWith(
      { _id: { $in: [firstId] } },
      { $set: { countryOfEmployment: 'China' } },
      { runValidators: true }
    );
    expect(result).toMatchObject({ selectedCount: 2, updatedCount: 1, unchangedCount: 1, countryOfEmployment: 'China' });
  });

  it('rejects invalid bulk selections before any database read or write', async () => {
    const findSpy = vi.spyOn(User, 'find');
    const updateSpy = vi.spyOn(User, 'updateMany');

    await expect(bulkUpdateCountryOfEmployment(['not-an-object-id'], 'Taiwan'))
      .rejects.toMatchObject({ status: 400 });
    await expect(bulkUpdateCountryOfEmployment(['507f1f77bcf86cd799439011'], 'Singapore'))
      .rejects.toMatchObject({ status: 400 });

    expect(findSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
