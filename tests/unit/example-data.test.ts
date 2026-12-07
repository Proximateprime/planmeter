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

describe('example data dates and limits', () => {
  it('dates the sessions in the 60 days up to today', () => {
    const rows = generateExampleData(200, 42, '2026-12-07');
    const dates = rows.map((r) => r.work_date).sort();
    expect(dates[dates.length - 1] <= '2026-12-07').toBe(true);
    expect(dates[0] >= '2026-10-09').toBe(true);
  });

  it('keeps every % of limit in range', () => {
    for (const row of generateExampleData(500)) {
      expect(row.limit_pct).toBeGreaterThanOrEqual(0.01);
      expect(row.limit_pct).toBeLessThanOrEqual(100);
    }
  });

  it('only uses models and tools a plan actually offers', () => {
    for (const row of generateExampleData(500)) {
      if (row.plan.startsWith('claude') && row.model) expect(['Opus', 'Sonnet', 'Haiku']).toContain(row.model);
      if (row.plan === 'supergrok' && row.model) expect(row.model).toBe('Grok');
      if (row.plan.startsWith('chatgpt') && row.harness) expect(row.harness).toBe('codex_cli');
    }
  });
});
