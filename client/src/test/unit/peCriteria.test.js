import { describe, expect, it } from 'vitest';
import { getSelfRateableKeys } from '../../constants/peCriteria';

describe('getSelfRateableKeys', () => {
  it('keeps every A2 Quality factor in self-rating drafts', () => {
    const keys = getSelfRateableKeys(false);

    expect(keys).toEqual(expect.arrayContaining([
      'qualityOfWork',
      'accuracy',
      'customerSatisfaction',
    ]));
  });

  it('excludes HR-only and non-applicable leadership factors for non-leaders', () => {
    const keys = getSelfRateableKeys(false);

    expect(keys).not.toContain('adherenceCRR');
    expect(keys).not.toContain('leadership');
  });

  it('includes leadership only for leadership roles', () => {
    expect(getSelfRateableKeys(true)).toContain('leadership');
  });
});
