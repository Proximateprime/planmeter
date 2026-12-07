import { describe, expect, it } from 'vitest';
import { RECENT_DAYS as RECENT_DAYS_FOR_TEST, computeLimitTrend, weekStart } from '../../src/lib/limit-trend';
import type { UsageLog } from '../../src/lib/types';

const NOW = new Date('2026-12-06T12:00:00Z');

function log(workDate: string, lines: number, pct: number): UsageLog {
  return {
    id: `${workDate}-${lines}-${pct}`,
    created_at: `${workDate}T00:00:00Z`,
    plan: 'claude_max_5x',
    plan_other: null,
    price_usd: 100,
    task_type: 'feature',
    files_changed: null,
    agent_hours: null,
    prs: null,
    lines_changed: lines,
    limit_window: 'monthly',
    limit_pct: pct,
    work_date: workDate,
    note: null,
    model: null,
    effort: null,
    harness: null,
    harness_other: null,
    parallel_sessions: null,
    hit_limit: null,
    time_to_limit_hours: null,
    retries_minutes: null,
  };
}

const before = ['2026-10-20', '2026-10-25', '2026-11-01', '2026-11-05', '2026-11-10'].map((d) => log(d, 1000, 10)); // 100 lines per 1%
const recentSame = ['2026-11-25', '2026-11-28', '2026-12-01', '2026-12-03', '2026-12-05'].map((d) => log(d, 1000, 10));
const recentTighter = recentSame.map((l) => ({ ...l, limit_pct: 20 })); // 50 lines per 1%

describe('computeLimitTrend', () => {
  it('reads steady when the same work uses the same share of the limit', () => {
    const t = computeLimitTrend([...before, ...recentSame], 'claude_max_5x', 'lines_changed', NOW);
    expect(t.verdict).toBe('steady');
    expect(t.change).toBeCloseTo(0);
  });

  it('reads tighter when the same work uses twice the limit', () => {
    const t = computeLimitTrend([...before, ...recentTighter], 'claude_max_5x', 'lines_changed', NOW);
    expect(t.verdict).toBe('tighter');
    expect(t.change).toBeCloseTo(-0.5);
  });

  it('reads a median of 0 before as data, not as missing', () => {
    const noPrs = before.map((l) => ({ ...l, prs: 0 }));
    const somePrs = recentSame.map((l) => ({ ...l, prs: 1 }));
    const t = computeLimitTrend([...noPrs, ...somePrs], 'claude_max_5x', 'prs', NOW);
    expect(t.verdict).toBe('looser');
    expect(t.change).toBeNull();
  });

  it('decides on the whole percent shown, so -25% never reads as no change', () => {
    const t = computeLimitTrend([...before, ...recentSame.map((l) => ({ ...l, lines_changed: 751 }))], 'claude_max_5x', 'lines_changed', NOW);
    expect(Math.round(t.change! * 100)).toBe(-25);
    expect(t.verdict).toBe('tighter');
  });

  it('needs enough logs on both sides', () => {
    const t = computeLimitTrend([...before, ...recentSame.slice(0, 2)], 'claude_max_5x', 'lines_changed', NOW);
    expect(t.verdict).toBe('not_enough_data');
    expect(t.change).toBeNull();
  });

  it('ignores other plans and groups by week', () => {
    const t = computeLimitTrend([...before, { ...before[0], plan: 'claude_pro' }], 'claude_max_5x', 'lines_changed', NOW);
    expect(t.weeks.reduce((n, w) => n + w.n, 0)).toBe(5);
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // a Sunday rolls back to Monday
  });
});

describe('computeLimitTrend day counting', () => {
  it('counts the recent window from the local calendar day', () => {
    // 11 PM local on Dec 6. In UTC-5 the UTC day is already Dec 7, which used to push a
    // session from the first day of the recent window out of it.
    const lateEvening = new Date(2026, 11, 6, 23, 0);
    const localDay = (offset: number) => {
      const d = new Date(2026, 11, 6 - offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const edge = log(localDay(RECENT_DAYS_FOR_TEST - 1), 1000, 10);
    const t = computeLimitTrend([edge], 'claude_max_5x', 'lines_changed', lateEvening);
    expect(t.recent.n).toBe(1);
  });
});
