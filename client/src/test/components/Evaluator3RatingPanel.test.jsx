import React, { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockApiPatch = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    patch: (...args) => mockApiPatch(...args),
  },
}));

import Evaluator3RatingPanel from '../../components/ui/Evaluator3RatingPanel';

const makePE = (overrides = {}) => ({
  _id: 'PE-E3',
  status: 'evaluator3-review',
  evaluatorCount: 3,
  isLeadershipRole: false,
  scores: {
    kpi1: { supervisor: 21 },
    teamKpi: { supervisor: 10 },
    qualityOfWork: { supervisor: 7 },
    accuracy: { supervisor: 7 },
    customerSatisfaction: { supervisor: 8 },
    mvvEmbrace: { supervisor: 8 },
    humanRelations: { supervisor: 8 },
    adherenceCRR: { hr: 7 },
  },
  evaluator2Scores: {
    kpi1: 24,
    teamKpi: 10,
    qualityOfWork: 7,
    accuracy: 7,
    customerSatisfaction: 8,
    mvvEmbrace: 8,
    humanRelations: 8,
  },
  evaluator2FactorComments: {},
  supervisorFactorComments: {},
  hrFactorComments: { adherenceCRR: 'HR adherence comment' },
  ...overrides,
});

describe('Evaluator3RatingPanel', () => {
  beforeEach(() => {
    mockApiPatch.mockReset();
    mockApiPatch.mockResolvedValue({ data: { data: {} } });
  });

  it('opens the override form with the resolved Evaluator 2 total of 79', () => {
    const panelRef = createRef();
    render(<Evaluator3RatingPanel ref={panelRef} pe={makePE()} />);

    act(() => panelRef.current.enterEditMode());

    expect(screen.getAllByText('Current Resolved Total').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('79').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Section A — Evaluator 3 Review').length).toBeGreaterThanOrEqual(1);
  });

  it('opens a Leadership override form with the resolved total of 95', () => {
    const panelRef = createRef();
    const pe = makePE();
    pe.isLeadershipRole = true;
    pe.scores.leadership = { supervisor: 14 };
    pe.evaluator2Scores.leadership = 16;

    render(<Evaluator3RatingPanel ref={panelRef} pe={pe} />);

    act(() => panelRef.current.enterEditMode());

    expect(screen.getAllByText('95').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Leadership').length).toBeGreaterThanOrEqual(1);
  });

  it('restores a saved E3 draft on top of the resolved E2 chain', () => {
    const panelRef = createRef();
    render(
      <Evaluator3RatingPanel
        ref={panelRef}
        pe={makePE({
          draftEvaluator3SavedAt: '2026-08-17T01:00:00.000Z',
          draftEvaluator3Scores: { kpi1: 27 },
          draftEvaluator3Comments: { kpi1: 'Saved override rationale' },
          draftEvaluator3OverallComment: 'Saved overall evaluator comment',
        })}
      />
    );

    act(() => panelRef.current.enterEditMode());

    expect(screen.getAllByText('82').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByDisplayValue('Saved override rationale').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByDisplayValue('Saved overall evaluator comment').length).toBeGreaterThanOrEqual(1);
  });

  it('routes the visible Override button through the supplied confirmation callback', () => {
    const onRequestOverrideConfirm = vi.fn();
    render(
      <Evaluator3RatingPanel
        pe={makePE()}
        onRequestOverrideConfirm={onRequestOverrideConfirm}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Override Scores' }));

    expect(onRequestOverrideConfirm).toHaveBeenCalledTimes(1);
  });
});
