import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const { mockGet, mockPatch, mockPost } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPatch: vi.fn(),
  mockPost: vi.fn(),
}));

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args) => mockGet(...args),
    patch: (...args) => mockPatch(...args),
    post: (...args) => mockPost(...args),
  },
}));

import Employees from '../../pages/admin/AdminEmployees';

const employee = {
  _id: 'synthetic-employee-id',
  email: 'woody@example.test',
  role: 'employee',
  status: 'active',
  personalInfo: { firstName: 'Synthetic', lastName: 'Employee' },
  employmentInfo: { department: 'Testing', position: 'Synthetic Role', classification: 'Regular' },
};

describe('Admin Employee Records country mapping', () => {
  beforeEach(() => {
    localStorage.clear();
    mockGet.mockReset().mockImplementation((url, options) => {
      if (url === '/employees') {
        if (options?.params?.search === 'no-match') {
          return Promise.resolve({ data: { data: { employees: [], pagination: {}, meta: { departments: [] } } } });
        }
        return Promise.resolve({ data: { data: { employees: [employee], pagination: {}, meta: { departments: [] } } } });
      }
      if (url === `/employees/${employee._id}`) {
        return Promise.resolve({ data: { data: employee } });
      }
      if (url === `/employees/${employee._id}/documents`) {
        return Promise.resolve({ data: { data: { documents: [] } } });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    mockPatch.mockReset().mockResolvedValue({
      data: { data: { countryOfEmployment: 'China' } },
    });
    mockPost.mockReset().mockResolvedValue({
      data: { data: { selectedCount: 1, updatedCount: 1, unchangedCount: 0 } },
    });
  });

  it('lets HR map an employee by record and persists only the country selection', async () => {
    render(<Employees />);
    fireEvent.click(await screen.findByRole('button', { name: 'View' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Employment Info' }));

    expect(await screen.findByText('Not mapped')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Set work location'), { target: { value: 'China' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save country' }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith(
        `/employees/${employee._id}/country-of-employment`,
        { countryOfEmployment: 'China' }
      );
    });
    expect(await screen.findByText('China', { selector: 'p' })).toBeInTheDocument();
  });

  it('bulk maps selected employees only after country selection and confirmation', async () => {
    render(<Employees />);

    fireEvent.click(await screen.findByRole('checkbox', { name: `Select ${employee.personalInfo.firstName} ${employee.personalInfo.lastName}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Map Country (1)' }));
    fireEvent.change(document.querySelector('select[name="bulk-country-of-employment"]'), { target: { value: 'Taiwan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review & Continue' }));

    expect(await screen.findByText(/Assign Taiwan as the Country of Employment for 1 selected employee/)).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Mapping' }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith('/employees/bulk/country-of-employment', {
        employeeIds: [employee._id],
        countryOfEmployment: 'Taiwan',
      });
    });
  });

  it('keeps selected employees selected when search results change', async () => {
    render(<Employees />);

    const checkbox = await screen.findByRole('checkbox', { name: 'Select Synthetic Employee' });
    fireEvent.click(checkbox);
    fireEvent.change(screen.getByPlaceholderText('Search name, email, department...'), {
      target: { value: 'no-match' },
    });

    expect(await screen.findByText('No employees found')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 selected across searches');
    expect(screen.getByRole('button', { name: 'Map Country (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear selection' })).toBeInTheDocument();
  });

  it('requires confirmation to archive and calls the protected archive route', async () => {
    render(<Employees />);

    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    expect(await screen.findByText(/PE records are preserved, and no email or notification is sent/)).toBeInTheDocument();
    expect(mockPatch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Archive' }));
    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith(`/employees/${employee._id}/archive`);
    });
  });

  it('can include archived employees and offers an unarchive confirmation', async () => {
    const archivedEmployee = { ...employee, isArchived: true };
    mockGet.mockImplementation((url, options) => {
      if (url === '/employees') {
        return Promise.resolve({
          data: { data: { employees: options?.params?.includeArchived ? [archivedEmployee] : [], pagination: {}, meta: { departments: [] } } },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    render(<Employees />);

    fireEvent.click(await screen.findByLabelText('Include archived'));
    const unarchive = await screen.findByRole('button', { name: 'Unarchive' });
    fireEvent.click(unarchive);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm Unarchive' }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith(`/employees/${employee._id}/unarchive`);
    });
  });
});
