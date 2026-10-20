import { describe, expect, it } from 'vitest';
import { formatTimeToLimit, timeToLimitHours } from '../../src/lib/time-to-limit';

describe('timeToLimitHours', () => {
  it('passes hours through unchanged', () => {
    expect(timeToLimitHours(5, 'hours')).toBe(5);
  });

  it('converts days to hours', () => {
    expect(timeToLimitHours(2, 'days')).toBe(48);
  });

  it('handles fractional days', () => {
    expect(timeToLimitHours(1.5, 'days')).toBe(36);
  });

  it('handles zero', () => {
    expect(timeToLimitHours(0, 'hours')).toBe(0);
    expect(timeToLimitHours(0, 'days')).toBe(0);
  });
});

describe('formatTimeToLimit', () => {
  it('returns an em dash for null', () => {
    expect(formatTimeToLimit(null)).toBe('—');
  });

  it('formats sub-24h values in hours', () => {
    expect(formatTimeToLimit(9)).toBe('9h');
    expect(formatTimeToLimit(9.5)).toBe('9.5h');
  });

  it('formats 24h+ values in days', () => {
    expect(formatTimeToLimit(48)).toBe('2d');
    expect(formatTimeToLimit(36)).toBe('1.5d');
  });
});
