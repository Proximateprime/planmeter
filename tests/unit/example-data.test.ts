import { describe, expect, it } from 'vitest';
import { generateExampleData } from '../../src/lib/example-data';

describe('generateExampleData', () => {
  it('generates the requested number of rows', () => {
    expect(generateExampleData(10)).toHaveLength(10);
  });

  it('is deterministic for a given seed', () => {
    const a = generateExampleData(5, 7);
    const b = generateExampleData(5, 7);
    expect(a).toEqual(b);
  });

  it('every row satisfies the at-least-one-work-measure constraint', () => {
    const rows = generateExampleData(50, 1);
    for (const row of rows) {
      const hasMeasure = row.files_changed !== null || row.agent_hours !== null || row.prs !== null || row.lines_changed !== null;
      expect(hasMeasure).toBe(true);
    }
  });

  it('every row has a plan id other than "other"', () => {
    const rows = generateExampleData(20, 3);
    for (const row of rows) {
      expect(row.plan).not.toBe('other');
    }
  });
});
