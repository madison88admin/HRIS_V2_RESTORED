import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockApiGet = vi.fn();
const mockApiPatch = vi.fn().mockResolvedValue({ data: { data: {} } });

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args) => mockApiGet(...args),
    patch: (...args) => mockApiPatch(...args),
  },
}));

vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({ user: { id: 'EMP1', role: 'employee', email: 'emp@test.local' } }),
}));

vi.mock('../../store/uiStore', () => ({
  useUiStore: () => ({ setFormDirty: vi.fn() }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

import EmployeePerformance from '../../pages/employee/EmployeePerformance';

const makePE = (id) => ({
  _id: id,
  employeeId: 'EMP1',
  evaluator1Id: 'E1',
  evaluator2Id: null,
  evaluator3Id: null,
  evaluatorCount: 1,
  status: 'acknowledged',
  evaluationType: '1st-month',
  periodFrom: '2026-01-01',
  periodTo: '2026-06-30',
  scores: {
    kpi1: { self: 24, supervisor: 24 },
    teamKpi: { self: 10, supervisor: 10 },
    qualityOfWork: { self: 10, supervisor: 10 },
    accuracy: { self: 10, supervisor: 10 },
    customerSatisfaction: { self: 10, supervisor: 10 },
    mvvEmbrace: { self: 10, supervisor: 10 },
    humanRelations: { self: 10, supervisor: 10 },
  },
  factorComments: {},
  isLeadershipRole: false,
  totalScore: 88,
  overallRating: 'B',
});

const PE_A = makePE('PE-A');
const PE_B = makePE('PE-B');

const ACK_PLACEHOLDER = 'Share your feedback on the evaluation process and results...';

describe('EmployeePerformance — acknowledgment comment reset across PEs', () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPatch.mockReset();
    mockApiGet.mockImplementation((url) => {
      if (url === '/performance/my') return Promise.resolve({ data: { data: [PE_A, PE_B] } });
      if (url === '/performance/assigned') return Promise.resolve({ data: { data: [] } });
      if (url === '/performance/PE-A') return Promise.resolve({ data: { data: PE_A } });
      if (url === '/performance/PE-B') return Promise.resolve({ data: { data: PE_B } });
      return Promise.resolve({ data: { data: [] } });
    });
  });

  it('resets the acknowledgment comment when a different PE is opened', async () => {
    render(<EmployeePerformance />);

    // List renders both PEs with a "View" action each.
    await waitFor(() => {
      expect(screen.getAllByText('View').length).toBeGreaterThanOrEqual(2);
    });
    const viewButtons = screen.getAllByText('View');

    // Open PE-A and open its acknowledgment modal.
    fireEvent.click(viewButtons[0]);
    await waitFor(() => {
      expect(screen.getByText('Acknowledge Evaluation')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Acknowledge$/ }));
    const textarea = await screen.findByPlaceholderText(ACK_PLACEHOLDER);
    expect(textarea.value).toBe('');

    // Type a comment for PE-A's acknowledgment.
    fireEvent.change(textarea, { target: { value: 'Stale comment typed for PE-A' } });
    expect(textarea.value).toBe('Stale comment typed for PE-A');

    // Open PE-B directly (handleOpenDetail runs its per-PE resets).
    fireEvent.click(screen.getAllByText('View')[1]);
    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/performance/PE-B');
    });

    // The acknowledgment modal is still mounted; its comment must be empty
    // after the reset — a stale PE-A comment can never pre-fill PE-B.
    await waitFor(() => {
      expect(textarea.value).toBe('');
    });
  });
});
