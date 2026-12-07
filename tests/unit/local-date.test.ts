import { describe, expect, it } from 'vitest';
import { todayLocalDateString } from '../../src/lib/local-date';

describe('todayLocalDateString', () => {
  it('returns a YYYY-MM-DD date', () => {
    expect(todayLocalDateString()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('uses the local calendar day, not the UTC one', () => {
    const d = new Date(2026, 11, 7, 23, 30); // 11:30 PM local on Dec 7
    expect(todayLocalDateString(d)).toBe('2026-12-07');
  });
});
