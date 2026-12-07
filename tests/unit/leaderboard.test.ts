import { describe, expect, it } from 'vitest';
import { computeLeaderboard, metricValue } from '../../src/lib/leaderboard';
import type { UsageLog } from '../../src/lib/types';

function makeLog(overrides: Partial<UsageLog> = {}): UsageLog {
  return {
    id: Math.random().toString(36),
    created_at: '2026-06-01T00:00:00Z',
    plan: 'claude_pro',
    plan_other: null,
    price_usd: 20,
    task_type: 'feature',
    files_changed: 10,
    agent_hours: null,
    prs: null,
    lines_changed: null,
    limit_window: 'monthly',
    limit_pct: 25,
    work_date: '2026-06-01',
    note: null,
    model: null,
    effort: null,
    harness: null,
    harness_other: null,
    parallel_sessions: null,
    hit_limit: null,
    time_to_limit_hours: null,
    retries_minutes: null,
    ...overrides,
  };
}

describe('computeLeaderboard', () => {
  it('groups by plan and computes n and median for the chosen measure/basis', () => {
    const logs = [
      makeLog({ files_changed: 10, limit_pct: 20, price_usd: 20 }),
      makeLog({ files_changed: 20, limit_pct: 20, price_usd: 20 }),
      makeLog({ files_changed: 30, limit_pct: 20, price_usd: 20 }),
    ];
    const result = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perPctLimit', excludeOutliers: true });
    expect(result).toHaveLength(1);
    expect(result[0].plan).toBe('claude_pro');
    expect(result[0].n).toBe(3);
    // values are 10/20=0.5, 20/20=1, 30/20=1.5 -> median 1
    expect(result[0].median).toBe(1);
  });

  it('excludes entries missing the chosen measure from n', () => {
    const logs = [makeLog({ files_changed: 10 }), makeLog({ files_changed: null, agent_hours: 2 })];
    const result = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perPctLimit', excludeOutliers: true });
    expect(result[0].n).toBe(1);
  });

  it('excludes price-0 entries from per-dollar stats', () => {
    const logs = [makeLog({ price_usd: 0, files_changed: 100 }), makeLog({ price_usd: 20, files_changed: 10 })];
    const result = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perDollar', excludeOutliers: true });
    expect(result[0].n).toBe(1);
  });

  it('marks a plan with fewer than 5 entries as low sample', () => {
    const logs = [makeLog(), makeLog(), makeLog()];
    const result = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perPctLimit', excludeOutliers: true });
    expect(result[0].lowSample).toBe(true);
  });

  it('ranks low-sample plans after plans with enough data, regardless of median', () => {
    const bigPlan = Array.from({ length: 6 }, () => makeLog({ plan: 'claude_pro', files_changed: 5, limit_pct: 50 }));
    const smallPlan = Array.from({ length: 2 }, () => makeLog({ plan: 'cursor_pro', files_changed: 500, limit_pct: 1 }));
    const result = computeLeaderboard([...bigPlan, ...smallPlan], {
      measure: 'files_changed',
      basis: 'perPctLimit',
      excludeOutliers: true,
    });
    expect(result[0].plan).toBe('claude_pro');
    expect(result[1].plan).toBe('cursor_pro');
  });

  it('flags and can exclude an outlier from the median when excludeOutliers is true', () => {
    const logs = [
      makeLog({ files_changed: 10, limit_pct: 10 }),
      makeLog({ files_changed: 20, limit_pct: 10 }),
      makeLog({ files_changed: 30, limit_pct: 10 }),
      makeLog({ files_changed: 40, limit_pct: 10 }),
      makeLog({ files_changed: 5000, limit_pct: 10 }),
    ];
    const withOutliers = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perPctLimit', excludeOutliers: false });
    const withoutOutliers = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perPctLimit', excludeOutliers: true });
    const outlierEntry = withOutliers[0].entries.find((e) => e.value === 500);
    expect(outlierEntry?.isOutlier).toBe(true);
    expect(withOutliers[0].median).toBe(3);
    expect(withoutOutliers[0].median).toBeLessThan(withOutliers[0].median!);
  });
});

describe('work per 1% of the limit', () => {
  it('puts different limit windows on the same monthly footing', () => {
    // 10 files for 1% of a monthly limit, and 10 files for 1% of a weekly limit.
    // A week's 1% is a smaller slice of the month, so the weekly entry did more per monthly 1%.
    const monthly = { ...makeLog({ files_changed: 10, limit_pct: 1 }), limit_window: 'monthly' as const };
    const weekly = { ...makeLog({ files_changed: 10, limit_pct: 1 }), limit_window: 'weekly' as const };
    expect(metricValue(monthly, 'files_changed', 'perPctLimit')).toBeCloseTo(10);
    expect(metricValue(weekly, 'files_changed', 'perPctLimit')).toBeCloseTo(10 * (30.44 / 7));
  });
});
