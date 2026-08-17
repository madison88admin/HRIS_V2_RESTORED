import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import EvaluationReferencePanel from '../../components/ui/EvaluationReferencePanel';

const makePE = ({ leadership = false } = {}) => ({
  _id: leadership ? 'PE-LEADER' : 'PE-STANDARD',
  evaluatorCount: 3,
  isLeadershipRole: leadership,
  scores: {
    kpi1: { supervisor: 21 },
    kpi2: { supervisor: 30 },
    kpi3: { supervisor: 30 },
    teamKpi: { supervisor: 10 },
    qualityOfWork: { supervisor: 7 },
    accuracy: { supervisor: 7 },
    customerSatisfaction: { supervisor: 8 },
    mvvEmbrace: { supervisor: 8 },
    humanRelations: { supervisor: 8 },
    adherenceCRR: { hr: 7 },
    ...(leadership ? { leadership: { supervisor: 14 } } : {}),
  },
  evaluator2Scores: {
    kpi1: 24,
    teamKpi: 10,
    qualityOfWork: 7,
    accuracy: 7,
    customerSatisfaction: 8,
    mvvEmbrace: 8,
    humanRelations: 8,
    ...(leadership ? { leadership: 16 } : {}),
  },
  evaluator2FactorComments: { kpi1: 'Evaluator 2 changed KPI 1' },
  hrFactorComments: { adherenceCRR: 'HR adherence comment' },
});

describe('EvaluationReferencePanel totals', () => {
  it.each([
    ['standard', false, '79'],
    ['leadership', true, '95'],
  ])('shows the resolved Evaluator 2 tally for a %s PE', (_label, leadership, expectedTotal) => {
    render(<EvaluationReferencePanel pe={makePE({ leadership })} mode="evaluator3" summaryOnly />);

    expect(screen.getByText('Evaluated Total Score')).toBeInTheDocument();
    expect(screen.getByText(expectedTotal)).toBeInTheDocument();
  });
});
