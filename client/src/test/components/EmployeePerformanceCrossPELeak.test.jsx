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
  useAuthStore: () => ({ user: { id: 'E1', role: 'employee', email: 'e1@test.local' } }),
}));

vi.mock('../../store/uiStore', () => ({
  useUiStore: () => ({ setFormDirty: vi.fn() }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

import EmployeePerformance from '../../pages/employee/EmployeePerformance';

const makePE = (id, employeeId, evaluator1Id, over = {}) => ({
  _id: id,
  employeeId,
  evaluator1Id,
  evaluator2Id: null,
  evaluator3Id: null,
  evaluatorCount: 1,
  status: 'supervisor-rating',
  evaluationType: '1st-month',
  periodFrom: '2026-01-01',
  periodTo: '2026-06-30',
  scores: {
    kpi1: { self: 24, supervisor: null },
    teamKpi: { self: 10, supervisor: null },
    qualityOfWork: { self: 10, supervisor: null },
    accuracy: { self: 10, supervisor: null },
    customerSatisfaction: { self: 10, supervisor: null },
    mvvEmbrace: { self: 10, supervisor: null },
    humanRelations: { self: 10, supervisor: null },
  },
  factorComments: {},
  isLeadershipRole: false,
  ...over,
});

// PE-A: the evaluator (E1) is Evaluator 1 of another employee — supervisor form is editable.
const PE_A = makePE('PE-A', 'EMP2', 'E1');
// PE-B: the evaluator's OWN PE — they are the employee, NOT the evaluator.
const PE_B = makePE('PE-B', 'E1', 'E3');

const SUPERVISOR_GUIDELINES = 'Supervisor Rating Guidelines';
const RATIONALE_PLACEHOLDER = /Provide your rating rationale for/;

describe('EmployeePerformance — no form state survives across PEs', () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPatch.mockReset();
    mockApiPatch.mockResolvedValue({ data: { data: {} } });
    mockApiGet.mockImplementation((url) => {
      if (url === '/performance/my') return Promise.resolve({ data: { data: [PE_A, PE_B] } });
      if (url === '/performance/assigned') return Promise.resolve({ data: { data: [] } });
      if (url === '/performance/PE-A') return Promise.resolve({ data: { data: PE_A } });
      if (url === '/performance/PE-B') return Promise.resolve({ data: { data: PE_B } });
      return Promise.resolve({ data: { data: [] } });
    });
  });

  it('does not render or flush stale supervisor form state into a non-owned PE', async () => {
    render(<EmployeePerformance />);

    await waitFor(() => {
      expect(screen.getAllByText('View').length).toBeGreaterThanOrEqual(2);
    });
    const viewButtons = screen.getAllByText('View');

    // 1) Open PE-A as Evaluator 1 — the supervisor rating form is editable.
    fireEvent.click(viewButtons[0]);
    await waitFor(() => {
      // Rendered twice (responsive desktop/mobile split) — assert at least one.
      expect(screen.getAllByText(SUPERVISOR_GUIDELINES).length).toBeGreaterThanOrEqual(1);
    });

    // 2) Fill supervisor state on PE-A: type a distinctive marker comment.
    const rationale = screen.getAllByPlaceholderText(RATIONALE_PLACEHOLDER)[0];
    fireEvent.change(rationale, { target: { value: 'MARKER-LEAK-COMMENT for PE-A only' } });
    expect(rationale.value).toBe('MARKER-LEAK-COMMENT for PE-A only');

    // 3) Switch to PE-B (the user's own PE — not an evaluator role there).
    fireEvent.click(screen.getAllByText('View')[1]);
    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/performance/PE-B');
    });

    // PE-B shows the employee's own view, NOT the supervisor editor.
    expect(screen.getByText(/Your supervisor is completing their rating/i)).toBeInTheDocument();
    expect(screen.queryAllByText(SUPERVISOR_GUIDELINES)).toHaveLength(0);
    expect(screen.queryAllByPlaceholderText(RATIONALE_PLACEHOLDER)).toHaveLength(0);

    // 4) Close PE-B — with the resets, nothing may be flushed to PE-B.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByText(/Your supervisor is completing their rating/i)).not.toBeInTheDocument();
    });

    // 5) THE leak assertion: no supervisor draft or submit was ever sent for PE-B.
    const peBCalls = mockApiPatch.mock.calls.filter(([url]) => String(url).includes('PE-B'));
    expect(peBCalls).toHaveLength(0);
  });
});
