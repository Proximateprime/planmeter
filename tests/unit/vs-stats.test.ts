import { describe, expect, it } from 'vitest';
import { computeHeadToHead } from '../../src/lib/vs-stats';
import type { UsageLog } from '../../src/lib/types';

function makeLog(overrides: Partial<UsageLog> = {}): UsageLog {
  return {
    id: Math.random().toString(36),
    created_at: '2026-06-01T00:00:00Z',
    plan: 'claude_max_20x',
    plan_other: null,
    price_usd: 200,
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

describe('computeHeadToHead', () => {
  it('reports not-enough-data when either plan has fewer than 5 logs', () => {
    const logs = [makeLog({ plan: 'devin' }), makeLog({ plan: 'claude_max_20x' })];
    const result = computeHeadToHead(logs, 'claude_max_20x', 'devin', 'files_changed', 'perDollar');
    expect(result.enoughData).toBe(false);
    expect(result.message).toContain('Not enough logs yet');
    expect(result.message).toContain('Devin has 1');
    expect(result.message).toContain('Claude Max 20x has 1');
  });

  it('reports enough data once both plans reach 5 logs', () => {
    const logsA = Array.from({ length: 5 }, () => makeLog({ plan: 'claude_max_20x' }));
    const logsB = Array.from({ length: 5 }, () => makeLog({ plan: 'devin' }));
    const result = computeHeadToHead([...logsA, ...logsB], 'claude_max_20x', 'devin', 'files_changed', 'perDollar');
    expect(result.enoughData).toBe(true);
    expect(result.message).toBeNull();
    expect(result.a.n).toBe(5);
    expect(result.b.n).toBe(5);
  });

  it('computes median time-to-limit per plan from hit entries only', () => {
    const logs = [
      makeLog({ plan: 'devin', hit_limit: true, time_to_limit_hours: 10 }),
      makeLog({ plan: 'devin', hit_limit: true, time_to_limit_hours: 20 }),
      makeLog({ plan: 'devin', hit_limit: false, time_to_limit_hours: null }),
    ];
    const result = computeHeadToHead(logs, 'claude_max_20x', 'devin', 'files_changed', 'perDollar');
    expect(result.b.timeToLimitByWindow).toEqual([{ limitWindow: 'monthly', medianHours: 15, n: 2 }]);
    expect(result.b.nHitLimit).toBe(2);
    expect(result.b.nDidNotHitLimit).toBe(1);
  });

  it('keeps time-to-limit medians apart by limit window', () => {
    const logs = [
      makeLog({ plan: 'devin', limit_window: '5h', hit_limit: true, time_to_limit_hours: 3 }),
      makeLog({ plan: 'devin', limit_window: '5h', hit_limit: true, time_to_limit_hours: 4 }),
      makeLog({ plan: 'devin', limit_window: 'weekly', hit_limit: true, time_to_limit_hours: 100 }),
    ];
    const result = computeHeadToHead(logs, 'claude_max_20x', 'devin', 'files_changed', 'perDollar');
    expect(result.b.timeToLimitByWindow).toEqual([
      { limitWindow: '5h', medianHours: 3.5, n: 2 },
      { limitWindow: 'weekly', medianHours: 100, n: 1 },
    ]);
    expect(result.a.timeToLimitByWindow).toEqual([]);
  });

  it('breaks down median % of limit by task type', () => {
    const logs = [
      makeLog({ plan: 'devin', task_type: 'bugfix', limit_pct: 10 }),
      makeLog({ plan: 'devin', task_type: 'bugfix', limit_pct: 20 }),
      makeLog({ plan: 'devin', task_type: 'feature', limit_pct: 50 }),
    ];
    const result = computeHeadToHead(logs, 'claude_max_20x', 'devin', 'files_changed', 'perDollar');
    const bugfix = result.b.byTaskType.find((t) => t.taskType === 'bugfix');
    const feature = result.b.byTaskType.find((t) => t.taskType === 'feature');
    expect(bugfix?.medianLimitPct).toBe(15);
    expect(bugfix?.n).toBe(2);
    expect(feature?.medianLimitPct).toBe(50);
  });
});

describe('head to head leaves out outliers like the leaderboard', () => {
  it('drops one extreme session from the median', () => {
    const base = (files: number) =>
      ({
        id: Math.random().toString(36), created_at: '2026-12-01T00:00:00Z', plan: 'claude_pro', plan_other: null, price_usd: 20,
        task_type: 'feature', files_changed: files, agent_hours: null, prs: null, lines_changed: null, limit_window: 'monthly',
        limit_pct: 10, work_date: '2026-12-01', note: null, model: null, effort: null, harness: null, harness_other: null,
        parallel_sessions: null, hit_limit: null, time_to_limit_hours: null, retries_minutes: null, outcome: null, bug_type: null,
      }) as UsageLog;
    const logs = [10, 11, 12, 10, 11, 9, 5000].map(base);
    const r = computeHeadToHead(logs, 'claude_pro', 'claude_max_5x', 'files_changed', 'perDollar');
    expect(r.a.n).toBe(6);
    expect(r.a.nLogs).toBe(7);
  });
});
