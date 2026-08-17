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

const makePE = (over = {}) => ({
  _id: 'PE-A',
  employeeId: 'EMP2',
  evaluator1Id: 'E1',
  evaluator2Id: 'E2',
  evaluator3Id: 'E3',
  evaluatorCount: 3,
  status: 'supervisor-rating',
  evaluationType: '1st-month',
  periodFrom: '2026-01-01',
  periodTo: '2026-06-30',
  scores: {
    kpi1: { self: 24, supervisor: 21 },
    teamKpi: { self: 10, supervisor: 10 },
    qualityOfWork: { self: 10, supervisor: 7 },
    accuracy: { self: 10, supervisor: 7 },
    customerSatisfaction: { self: 10, supervisor: 8 },
    mvvEmbrace: { self: 10, supervisor: 8 },
    humanRelations: { self: 10, supervisor: 8 },
  },
  factorComments: {},
  isLeadershipRole: false,
  ...over,
});

// Mount the page and open PE-A's supervisor editor (the logged-in user is Evaluator 1).
const openSupervisorEditor = async (pe) => {
  mockApiGet.mockImplementation((url) => {
    if (url === '/performance/my') return Promise.resolve({ data: { data: [pe] } });
    if (url === '/performance/assigned') return Promise.resolve({ data: { data: [] } });
    if (url === '/performance/PE-A') return Promise.resolve({ data: { data: pe } });
    return Promise.resolve({ data: { data: [] } });
  });

  render(<EmployeePerformance />);

  await waitFor(() => {
    expect(screen.getAllByText('View').length).toBeGreaterThanOrEqual(1);
  });
  fireEvent.click(screen.getAllByText('View')[0]);

  await waitFor(() => {
    expect(screen.getAllByText(/Evaluator 2: \d+ pts/).length).toBeGreaterThanOrEqual(1);
  });
};

describe('Supervisor editor — E2/E3 reference badges read the server (top-level) shape', () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPatch.mockReset();
    mockApiPatch.mockResolvedValue({ data: { data: {} } });
  });

  it('shows E2/E3 badges from top-level evaluator2Scores/evaluator3Scores when the nested shape is absent', async () => {
    // The server shape: E2/E3 stored top-level; scores[key].evaluator2/3 do not exist.
    const pe = makePE({
      evaluator2Scores: { kpi1: 24, teamKpi: 10, qualityOfWork: 7, accuracy: 7, customerSatisfaction: 8, mvvEmbrace: 8, humanRelations: 8 },
      evaluator3Scores: { kpi1: 27 },
    });

    await openSupervisorEditor(pe);

    // Badges render from the top-level values (not the supervisor's 21, not missing).
    expect(screen.getAllByText('Evaluator 2: 24 pts').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Evaluator 3: 27 pts').length).toBeGreaterThanOrEqual(1);
    // The old bug fell back to (or dropped to) the supervisor's 21 — assert that never happens.
    expect(screen.queryAllByText('Evaluator 2: 21 pts')).toHaveLength(0);
  });

  it('prefers the top-level score when both top-level and legacy nested records exist', async () => {
    const pe = makePE({
      scores: {
        kpi1: { self: 24, supervisor: 21, evaluator2: 19, evaluator3: 18 },
        teamKpi: { self: 10, supervisor: 10 },
        qualityOfWork: { self: 10, supervisor: 7 },
        accuracy: { self: 10, supervisor: 7 },
        customerSatisfaction: { self: 10, supervisor: 8 },
        mvvEmbrace: { self: 10, supervisor: 8 },
        humanRelations: { self: 10, supervisor: 8 },
      },
      evaluator2Scores: { kpi1: 24 },
      evaluator3Scores: { kpi1: 27 },
    });

    await openSupervisorEditor(pe);

    expect(screen.getAllByText('Evaluator 2: 24 pts').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Evaluator 3: 27 pts').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryAllByText('Evaluator 2: 19 pts')).toHaveLength(0);
    expect(screen.queryAllByText('Evaluator 3: 18 pts')).toHaveLength(0);
  });

  it('still reads E2/E3 badges from legacy nested scores[key].evaluator2/evaluator3 records', async () => {
    // Legacy shape: only nested scores[key].evaluator2/evaluator3 exist; top-level is absent.
    const pe = makePE({
      scores: {
        kpi1: { self: 24, supervisor: 21, evaluator2: 24, evaluator3: 27 },
        teamKpi: { self: 10, supervisor: 10 },
        qualityOfWork: { self: 10, supervisor: 7 },
        accuracy: { self: 10, supervisor: 7 },
        customerSatisfaction: { self: 10, supervisor: 8 },
        mvvEmbrace: { self: 10, supervisor: 8 },
        humanRelations: { self: 10, supervisor: 8 },
      },
      evaluator2Scores: null,
      evaluator3Scores: null,
    });

    await openSupervisorEditor(pe);

    expect(screen.getAllByText('Evaluator 2: 24 pts').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Evaluator 3: 27 pts').length).toBeGreaterThanOrEqual(1);
  });
});
