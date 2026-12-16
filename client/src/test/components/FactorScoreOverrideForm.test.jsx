import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import FactorScoreOverrideForm from '../../components/ui/FactorScoreOverrideForm';
import { SCORING_FACTOR_KEYS } from '../../constants/peCriteria';

describe('FactorScoreOverrideForm HR score changes', () => {
  it('submits an HR-only factor change with its comment and recalculated total', async () => {
    const onSubmit = vi.fn();
    const priorScores = Object.fromEntries(SCORING_FACTOR_KEYS.map((key) => [key, 0]));
    priorScores.adherenceCRR = 10;
    const { container } = render(
      <FactorScoreOverrideForm
        pe={{ _id: 'synthetic-pe-id', status: 'deliberation', isLeadershipRole: false }}
        priorScores={priorScores}
        viewerIsHR
        onSubmit={onSubmit}
        formType="deliberation"
        peId="synthetic-pe-id"
      />
    );

    const alternateScore = container.querySelector('input[name="override-adherenceCRR"][value="9"]');
    expect(alternateScore).toBeTruthy();
    fireEvent.click(alternateScore);
    fireEvent.change(
      screen.getByPlaceholderText('Explain the score change for Adherence to Employee Handbook / CR&R...'),
      { target: { value: 'Reviewed HR record and corrected this factor.' } }
    );
    fireEvent.change(screen.getByPlaceholderText('Explain the reason for this override...'), {
      target: { value: 'Correcting the HR-only factor after review.' },
    });

    expect(screen.getByText('1', { exact: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit Override' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      scores: { adherenceCRR: 9 },
      comments: { adherenceCRR: 'Reviewed HR record and corrected this factor.' },
      overallComment: 'Correcting the HR-only factor after review.',
      totalScore: 9,
      priorTotal: 10,
    })));
  });
});
