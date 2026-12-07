import { describe, expect, it } from 'vitest';
import { formatShortDate } from '../../src/lib/local-date';
import { formatHoursMinutes, formatLimitPct } from '../../src/lib/time-to-limit';

describe('display formats', () => {
  it('shows dates as a short month and day, with the year only when it differs', () => {
    const now = new Date(2026, 11, 7, 12);
    expect(formatShortDate('2026-11-30', now)).toMatch(/Nov/);
    expect(formatShortDate('2026-11-30', now)).not.toMatch(/2026/);
    expect(formatShortDate('2025-11-30', now)).toMatch(/2025/);
    expect(formatShortDate('not a date', now)).toBe('not a date');
  });

  it('shows agent hours in hours and minutes', () => {
    expect(formatHoursMinutes(5.87)).toBe('5h 52m');
    expect(formatHoursMinutes(0.75)).toBe('45m');
    expect(formatHoursMinutes(3)).toBe('3h');
    expect(formatHoursMinutes(null)).toBe('—');
  });

  it('keeps small limit shares visible and trims long ones', () => {
    expect(formatLimitPct(56.62)).toBe('56.6%');
    expect(formatLimitPct(0.84)).toBe('0.84%');
    expect(formatLimitPct(0.04)).toBe('0.04%');
    expect(formatLimitPct(100)).toBe('100%');
  });
});
