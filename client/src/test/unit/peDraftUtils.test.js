import { describe, expect, it } from 'vitest';
import { hasMeaningfulDraftData, shouldRestoreDraft } from '../../utils/peDraftUtils';

describe('shouldRestoreDraft', () => {
  it('restores a draft while the evaluation is still in the matching active status', () => {
    const pe = { status: 'supervisor-rating' };

    const result = shouldRestoreDraft({
      pe,
      formType: 'supervisor-rating',
      draftSavedAt: '2026-07-08T13:24:00.000Z',
      finalSavedAt: '2026-07-08T12:00:00.000Z',
    });

    expect(result).toBe(true);
  });

  it('restores a supervisor-rating draft during under-review when HR is reviewing', () => {
    const pe = { status: 'under-review' };

    const result = shouldRestoreDraft({
      pe,
      formType: 'supervisor-rating',
      draftSavedAt: '2026-07-08T13:24:00.000Z',
      finalSavedAt: '2026-07-08T12:00:00.000Z',
    });

    expect(result).toBe(true);
  });

  it('does not restore a draft once the evaluation has moved past the active review stage', () => {
    const pe = { status: 'completed' };

    const result = shouldRestoreDraft({
      pe,
      formType: 'supervisor-rating',
      draftSavedAt: '2026-07-08T13:24:00.000Z',
      finalSavedAt: '2026-07-08T12:00:00.000Z',
    });

    expect(result).toBe(false);
  });
});

describe('hasMeaningfulDraftData', () => {
  it('rejects schema-default and legacy blank draft values', () => {
    expect(hasMeaningfulDraftData(
      { kpi1: null, leadership: 0 },
      { kpi1: '   ' },
      { overallComment: '' }
    )).toBe(false);
  });

  it('accepts a real score or comment', () => {
    expect(hasMeaningfulDraftData({ leadership: 16 })).toBe(true);
    expect(hasMeaningfulDraftData({ overallComment: 'Actual supervisor note' })).toBe(true);
  });
});
