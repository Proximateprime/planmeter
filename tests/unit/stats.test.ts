import { describe, expect, it } from 'vitest';
import { iqr, mean, median, quantile, tukeyOutliersLogScale } from '../../src/lib/stats';

describe('median', () => {
  it('returns null for empty array', () => {
    expect(median([])).toBeNull();
  });

  it('computes median of an odd-length array', () => {
    expect(median([5, 1, 3])).toBe(3);
  });

  it('computes median of an even-length array as the average of the two middle values', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('does not mutate the input array', () => {
    const input = [3, 1, 2];
    median(input);
    expect(input).toEqual([3, 1, 2]);
  });
});

describe('quantile', () => {
  it('returns null for empty array', () => {
    expect(quantile([], 0.5)).toBeNull();
  });

  it('throws for q outside [0, 1]', () => {
    expect(() => quantile([1, 2, 3], 1.5)).toThrow();
  });

  it('p50 matches median for simple data', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });

  it('computes p25 and p75 with linear interpolation', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(quantile(values, 0.25)).toBeCloseTo(2.75, 5);
    expect(quantile(values, 0.75)).toBeCloseTo(6.25, 5);
  });
});

describe('iqr', () => {
  it('returns null for empty input', () => {
    expect(iqr([])).toBeNull();
  });

  it('computes q1, q3 and the interquartile range', () => {
    const result = iqr([1, 2, 3, 4, 5, 6, 7, 8])!;
    expect(result.q1).toBeCloseTo(2.75, 5);
    expect(result.q3).toBeCloseTo(6.25, 5);
    expect(result.iqr).toBeCloseTo(3.5, 5);
  });
});

describe('mean', () => {
  it('returns null for empty input', () => {
    expect(mean([])).toBeNull();
  });

  it('computes the arithmetic mean', () => {
    expect(mean([1, 2, 3])).toBe(2);
  });
});

describe('tukeyOutliersLogScale', () => {
  it('flags nothing when n < 4', () => {
    expect(tukeyOutliersLogScale([1, 2, 1000])).toEqual([false, false, false]);
  });

  it('flags an extreme high value among consistent data as an outlier', () => {
    const values = [10, 11, 12, 9, 10, 11, 5000];
    const flags = tukeyOutliersLogScale(values);
    expect(flags[flags.length - 1]).toBe(true);
    expect(flags.slice(0, -1).every((f) => f === false)).toBe(true);
  });

  it('flags nothing when all values are close together', () => {
    const values = [10, 11, 9, 10, 12, 11, 10];
    expect(tukeyOutliersLogScale(values)).toEqual(values.map(() => false));
  });

  it('returns an array the same length as the input', () => {
    const values = [1, 2, 3, 4, 5];
    expect(tukeyOutliersLogScale(values)).toHaveLength(values.length);
  });
});

describe('tukeyOutliersLogScale, second look', () => {
  it('flags nothing when most values are identical', () => {
    expect(tukeyOutliersLogScale([5, 5, 5, 5, 5, 6, 7])).toEqual([false, false, false, false, false, false, false]);
  });

  it('gives the same answer whatever the units', () => {
    const small = [0.01, 0.02, 0.03, 0.04, 0.3];
    expect(tukeyOutliersLogScale(small)).toEqual(tukeyOutliersLogScale(small.map((v) => v * 1000)));
  });

  it('never flags a zero', () => {
    expect(tukeyOutliersLogScale([0, 10, 11, 12, 10, 11])[0]).toBe(false);
  });
});
