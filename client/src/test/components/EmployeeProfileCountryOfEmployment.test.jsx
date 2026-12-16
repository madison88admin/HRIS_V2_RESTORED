import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockGet = vi.fn();
const mockPatch = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args) => mockGet(...args),
    patch: (...args) => mockPatch(...args),
  },
}));

vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({ user: { id: 'synthetic-employee-id', role: 'employee' } }),
}));

vi.mock('../../hooks/useToast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import EmployeeProfile from '../../pages/employee/EmployeeProfile';

const syntheticProfile = {
  _id: 'synthetic-employee-id',
  email: 'synthetic.employee@example.test',
  role: 'employee',
  isActive: true,
  countryOfEmployment: 'Philippines',
  personalInfo: { firstName: 'Synthetic', lastName: 'Employee' },
  employmentInfo: {
    department: 'Testing',
    position: 'Synthetic Role',
    classification: 'Regular',
    hireDate: '2024-01-01',
  },
};

describe('EmployeeProfile country of employment editor', () => {
  beforeEach(() => {
    mockGet.mockReset().mockResolvedValue({ data: { data: syntheticProfile } });
    mockPatch.mockReset().mockResolvedValue({
      data: { data: { countryOfEmployment: 'Taiwan' } },
    });
  });

  it('lets an employee choose a country and persists it through the self-service endpoint', async () => {
    render(<EmployeeProfile />);

    await screen.findByText('Synthetic Employee');
    fireEvent.click(screen.getByRole('button', { name: 'Edit country' }));

    fireEvent.change(screen.getByLabelText('Country of Employment'), {
      target: { value: 'Taiwan' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save country' }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith('/employees/me/country-of-employment', {
        countryOfEmployment: 'Taiwan',
      });
    });
    expect(await screen.findByText('Taiwan')).toBeInTheDocument();
  });
});
