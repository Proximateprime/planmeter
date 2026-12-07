import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, filterLogs, resolveDateRangePreset } from '../../src/lib/filters';
import type { UsageLog } from '../../src/lib/types';

function makeLog(overrides: Partial<UsageLog> = {}): UsageLog {
  return {
    id: 'id-1',
    created_at: '2026-06-01T00:00:00Z',
    plan: 'claude_pro',
    plan_other: null,
    price_usd: 20,
    task_type: 'feature',
    files_changed: 5,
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

describe('filterLogs', () => {
  it('returns all logs when filters are default (no constraints)', () => {
    const logs = [makeLog(), makeLog({ id: 'id-2', plan: 'cursor_pro' })];
    expect(filterLogs(logs, DEFAULT_FILTERS)).toHaveLength(2);
  });

  it('filters by plan multi-select', () => {
    const logs = [makeLog({ plan: 'claude_pro' }), makeLog({ plan: 'cursor_pro' }), makeLog({ plan: 'devin' })];
    const result = filterLogs(logs, { ...DEFAULT_FILTERS, plans: ['claude_pro', 'devin'] });
    expect(result.map((r) => r.plan).sort()).toEqual(['claude_pro', 'devin']);
  });

  it('filters by task type', () => {
    const logs = [makeLog({ task_type: 'bugfix' }), makeLog({ task_type: 'feature' })];
    const result = filterLogs(logs, { ...DEFAULT_FILTERS, taskTypes: ['bugfix'] });
    expect(result).toHaveLength(1);
    expect(result[0].task_type).toBe('bugfix');
  });

  it('filters by limit window', () => {
    const logs = [makeLog({ limit_window: '5h' }), makeLog({ limit_window: 'weekly' })];
    const result = filterLogs(logs, { ...DEFAULT_FILTERS, limitWindows: ['5h'] });
    expect(result).toHaveLength(1);
  });

  it('filters by date range (inclusive bounds)', () => {
    const logs = [
      makeLog({ id: 'a', work_date: '2026-05-01' }),
      makeLog({ id: 'b', work_date: '2026-06-01' }),
      makeLog({ id: 'c', work_date: '2026-07-01' }),
    ];
    const result = filterLogs(logs, { ...DEFAULT_FILTERS, dateFrom: '2026-06-01', dateTo: '2026-06-30' });
    expect(result.map((r) => r.id)).toEqual(['b']);
  });

  it('filters by model (case-insensitive exact match)', () => {
    const logs = [makeLog({ id: 'a', model: 'Opus 5.5' }), makeLog({ id: 'b', model: 'Sonnet' }), makeLog({ id: 'c', model: null })];
    const result = filterLogs(logs, { ...DEFAULT_FILTERS, models: ['opus 5.5'] });
    expect(result.map((r) => r.id)).toEqual(['a']);
  });

  it('empty models filter does not exclude anything', () => {
    const logs = [makeLog({ id: 'a', model: 'Opus 5.5' }), makeLog({ id: 'b', model: null })];
    expect(filterLogs(logs, { ...DEFAULT_FILTERS, models: [] })).toHaveLength(2);
  });

  it('combines multiple filters with AND semantics', () => {
    const logs = [
      makeLog({ id: 'a', plan: 'claude_pro', task_type: 'feature' }),
      makeLog({ id: 'b', plan: 'claude_pro', task_type: 'bugfix' }),
      makeLog({ id: 'c', plan: 'cursor_pro', task_type: 'feature' }),
    ];
    const result = filterLogs(logs, { ...DEFAULT_FILTERS, plans: ['claude_pro'], taskTypes: ['feature'] });
    expect(result.map((r) => r.id)).toEqual(['a']);
  });
});

describe('resolveDateRangePreset', () => {
  // Local noon, so the expected dates hold in every time zone.
  const now = new Date(2026, 5, 15, 12);

  it('returns null bounds for "all"', () => {
    expect(resolveDateRangePreset('all', now)).toEqual({ from: null, to: null });
  });

  it('returns a 7-day window for "7d" (today plus the 6 days before)', () => {
    expect(resolveDateRangePreset('7d', now)).toEqual({ from: '2026-06-09', to: '2026-06-15' });
  });

  it('returns a 30-day window for "30d"', () => {
    expect(resolveDateRangePreset('30d', now).from).toBe('2026-05-17');
  });
});
