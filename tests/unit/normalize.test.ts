import { describe, expect, it } from 'vitest';
import { monthlyEquivalentPct, windowsPerMonth, workPerDollar, workPerPctLimit } from '../../src/lib/normalize';

describe('windowsPerMonth', () => {
  it('is 1 for monthly', () => {
    expect(windowsPerMonth('monthly')).toBe(1);
  });

  it('is ~4.35 for weekly', () => {
    expect(windowsPerMonth('weekly')).toBeCloseTo(30.44 / 7, 5);
  });

  it('is ~146.1 for 5h', () => {
    expect(windowsPerMonth('5h')).toBeCloseTo((30.44 * 24) / 5, 5);
  });
});

describe('monthlyEquivalentPct', () => {
  it('passes through unchanged for monthly window', () => {
    expect(monthlyEquivalentPct(50, 'monthly')).toBe(50);
  });

  it('divides by windows-per-month for weekly window', () => {
    expect(monthlyEquivalentPct(50, 'weekly')).toBeCloseTo(50 / (30.44 / 7), 5);
  });

  it('divides by windows-per-month for 5h window', () => {
    expect(monthlyEquivalentPct(50, '5h')).toBeCloseTo(50 / ((30.44 * 24) / 5), 5);
  });
});

describe('workPerDollar', () => {
  it('returns null when price is 0', () => {
    expect(workPerDollar(100, 0, 50, 'monthly')).toBeNull();
  });

  it('returns null when price is negative', () => {
    expect(workPerDollar(100, -5, 50, 'monthly')).toBeNull();
  });

  it('computes work / (price * monthlyFraction) for a monthly window', () => {
    // 50% of a $20/month plan -> monthlyFraction = 0.5 -> effective cost $10
    expect(workPerDollar(100, 20, 50, 'monthly')).toBeCloseTo(100 / 10, 5);
  });

  it('gives a higher per-dollar value for the same work done with a smaller fraction of a weekly window', () => {
    const weekly = workPerDollar(100, 20, 50, 'weekly')!;
    const monthly = workPerDollar(100, 20, 50, 'monthly')!;
    expect(weekly).toBeGreaterThan(monthly);
  });
});

describe('workPerPctLimit', () => {
  it('returns null when limit_pct is 0', () => {
    expect(workPerPctLimit(10, 0)).toBeNull();
  });

  it('divides work by limit_pct', () => {
    expect(workPerPctLimit(50, 25)).toBe(2);
  });
});
