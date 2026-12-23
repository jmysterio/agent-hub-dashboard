import { describe, expect, it } from 'vitest';
import { horizonCaption, horizonMood } from './horizonMood';

describe('horizon mood', () => {
  it('is a calm night when nothing needs you', () => {
    expect(horizonMood(0)).toBe('calm');
    expect(horizonCaption(0)).toBe('All clear');
  });
  it('is amber dusk when anything needs you, however many', () => {
    for (const n of [1, 2, 5, 99]) expect(horizonMood(n)).toBe('dusk');
    expect(horizonCaption(1)).toBe('1 item needs you');
    expect(horizonCaption(12)).toBe('12 items need you');
  });
  it('never goes amber for a negative or fractional bug upstream', () => {
    expect(horizonMood(-1)).toBe('calm');
  });
});
