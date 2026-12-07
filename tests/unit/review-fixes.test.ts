import { describe, expect, it } from 'vitest';
import { checkAgentEntry, parseAgentEntry, parseDuration } from '../../src/lib/agent-entry';
import { friendlySaveError, isMissingOptionalColumn } from '../../src/lib/api';
import { csvEscapeCell } from '../../src/lib/csv';
import { computeLeaderboard } from '../../src/lib/leaderboard';
import { formatTimeToLimit } from '../../src/lib/time-to-limit';
import type { UsageLog } from '../../src/lib/types';
import {
  DEFAULT_COMPARE_VIEW_STATE,
  parseCompareState,
  parseVsState,
  serializeCompareState,
  serializeVsState,
} from '../../src/lib/url-state';
import { isRealDate, validateUsageLogDraft } from '../../src/lib/validate';
import { computeHeadToHead } from '../../src/lib/vs-stats';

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

const BLOCK = [
  'PLANMETER v1',
  'plan: claude_max_20x',
  'price_usd: 200',
  'task_type: feature',
  'files_changed: 4',
  'limit_pct: 12',
  'limit_window: 5h',
  'work_date: 2026-06-10',
];

describe('agent report units', () => {
  it('converts minutes to hours and hours to minutes instead of dropping the unit', () => {
    const parsed = parseAgentEntry([...BLOCK, 'agent_hours: 90 min', 'retries_minutes: 1h'].join('\n'), '2026-06-10');
    expect(parsed.draft.agentHours).toBe('1.5');
    expect(parsed.draft.retriesMinutes).toBe('60');
  });

  it('reads days for the time to the limit', () => {
    expect(parseDuration('2 days', 'hours')).toBe('48');
    expect(parseDuration('1.5h', 'hours')).toBe('1.5');
    expect(parseDuration('45', 'minutes')).toBe('45');
  });

  it('leaves an unreadable duration as text so the checks flag it', () => {
    expect(parseDuration('about an hour', 'hours')).toBe('about an hour');
    expect(parseDuration('1h 30m', 'hours')).toBe('1.5');
    expect(parseDuration('1 hour and 15 minutes', 'minutes')).toBe('75');
    expect(parseDuration('1:30', 'hours')).toBe('1.5');
    expect(parseDuration('1:30', 'minutes')).toBe('1:30');
    expect(parseDuration('-5 min', 'minutes')).toBe('-5 min');
    expect(parseDuration('2 weeks', 'hours')).toBe('2 weeks');
  });

  it("accepts the form's own window label", () => {
    const lines = BLOCK.map((l) => (l.startsWith('limit_window') ? 'limit_window: 5-hour window' : l));
    expect(parseAgentEntry(lines.join('\n'), '2026-06-10').draft.limitWindow).toBe('5h');
  });

  it("doesn't let chat after the block overwrite the note", () => {
    const text = [...BLOCK, 'note: added login page', '', 'Note: I also cleaned up the README.'].join('\n');
    expect(parseAgentEntry(text, '2026-06-10').draft.note).toBe('added login page');
  });

  it('flags an impossible date the database would refuse', () => {
    const lines = BLOCK.map((l) => (l.startsWith('work_date') ? 'work_date: 2025-02-30' : l));
    const checks = checkAgentEntry(parseAgentEntry(lines.join('\n'), '2026-06-10'), new Date('2026-06-10T12:00:00Z'));
    expect(checks.some((c) => c.level === 'fail' && c.message.startsWith('work_date'))).toBe(true);
  });
});

describe('validation matches the database', () => {
  const base = parseAgentEntry(BLOCK.join('\n'), '2026-06-10').draft;
  const now = new Date('2026-06-10T12:00:00Z');

  it('knows real dates', () => {
    expect(isRealDate('2024-02-29')).toBe(true);
    expect(isRealDate('2025-02-29')).toBe(false);
    expect(isRealDate('2025-13-01')).toBe(false);
    expect(isRealDate('2025-1-01')).toBe(false);
  });

  it('refuses a % so small the database would round it to 0', () => {
    const result = validateUsageLogDraft({ ...base, limitPct: '0.004' }, now);
    expect(result.errors.limitPct).toBeDefined();
    expect(validateUsageLogDraft({ ...base, limitPct: '0.01' }, now).valid).toBe(true);
  });

  it('caps days at the 2000-hour database limit', () => {
    const draft = { ...base, limitOutcome: 'hit' as const, timeToLimitUnit: 'days' as const };
    expect(validateUsageLogDraft({ ...draft, timeToLimitValue: '84' }, now).errors.timeToLimitValue).toBeDefined();
  });

  it("refuses a limit that outlasts its own window", () => {
    const hit = { ...base, limitOutcome: 'hit' as const, timeToLimitUnit: 'hours' as const };
    const fiveHour = { ...hit, limitWindow: '5h' };
    expect(validateUsageLogDraft({ ...fiveHour, timeToLimitValue: '5' }, now).valid).toBe(true);
    expect(validateUsageLogDraft({ ...fiveHour, timeToLimitValue: '6' }, now).errors.timeToLimitValue).toMatch(/5-hour window/);
    const weekly = { ...hit, limitWindow: 'weekly', timeToLimitUnit: 'days' as const };
    expect(validateUsageLogDraft({ ...weekly, timeToLimitValue: '7' }, now).valid).toBe(true);
    expect(validateUsageLogDraft({ ...weekly, timeToLimitValue: '8' }, now).errors.timeToLimitValue).toMatch(/weekly/);
    const monthly = { ...hit, limitWindow: 'monthly', timeToLimitUnit: 'days' as const };
    expect(validateUsageLogDraft({ ...monthly, timeToLimitValue: '31' }, now).valid).toBe(true);
    expect(validateUsageLogDraft({ ...monthly, timeToLimitValue: '32' }, now).errors.timeToLimitValue).toMatch(/monthly/);
  });
});

describe('leaderboard sample size', () => {
  it('counts only the entries the median uses when outliers are left out', () => {
    const logs = [10, 11, 12, 13, 14, 2000].map((f) => makeLog({ files_changed: f }));
    const [plan] = computeLeaderboard(logs, { measure: 'files_changed', basis: 'perDollar', excludeOutliers: true });
    expect(plan.entries).toHaveLength(6);
    expect(plan.n).toBe(5);
  });
});

describe('head to head', () => {
  it('counts only logs that have the chosen measure', () => {
    const logs = [
      ...Array.from({ length: 6 }, () => makeLog({ plan: 'claude_pro', price_usd: 0 })),
      ...Array.from({ length: 6 }, () => makeLog({ plan: 'cursor_pro' })),
    ];
    const result = computeHeadToHead(logs, 'claude_pro', 'cursor_pro', 'files_changed', 'perDollar');
    expect(result.a.n).toBe(0);
    expect(result.a.nLogs).toBe(6);
    expect(result.enoughData).toBe(false);
  });

  it('keeps 5-hour and weekly limits apart and rounds the median', () => {
    const logs = [
      makeLog({ limit_window: '5h', limit_pct: 10.1 }),
      makeLog({ limit_window: '5h', limit_pct: 10.2 }),
      makeLog({ limit_window: 'weekly', limit_pct: 40 }),
    ];
    const { a } = computeHeadToHead(logs, 'claude_pro', 'cursor_pro', 'files_changed', 'perDollar');
    const fiveHour = a.byTaskType.find((t) => t.limitWindow === '5h');
    const weekly = a.byTaskType.find((t) => t.limitWindow === 'weekly');
    expect(fiveHour?.medianLimitPct).toBe(10.15);
    expect(weekly?.medianLimitPct).toBe(40);
  });
});

describe('shareable links', () => {
  it('keeps the model filter', () => {
    const state = { ...DEFAULT_COMPARE_VIEW_STATE, filters: { ...DEFAULT_COMPARE_VIEW_STATE.filters, models: ['Sonnet 4.5', 'gpt,5'] } };
    expect(parseCompareState(serializeCompareState(state)).filters.models).toEqual(['Sonnet 4.5', 'gpt,5']);
  });

  it('saves a rolling range as the range, so it still means "the last 30 days" later', () => {
    const state = { ...DEFAULT_COMPARE_VIEW_STATE, datePreset: '30d' as const };
    const params = serializeCompareState(state);
    expect(params.get('range')).toBe('30d');
    expect(params.get('from')).toBeNull();
    const later = parseCompareState(params, new Date(2026, 6, 31, 12));
    expect(later.datePreset).toBe('30d');
    expect(later.filters.dateFrom).toBe('2026-07-02');
    expect(later.filters.dateTo).toBeNull();
  });

  it('marks fixed dates as a custom range', () => {
    const parsed = parseCompareState(new URLSearchParams('from=2026-01-01&to=2026-02-01'));
    expect(parsed.datePreset).toBe('custom');
  });

  it('keeps the head-to-head measure', () => {
    const params = serializeVsState({ a: 'claude_pro', b: 'cursor_pro', measure: 'prs' });
    expect(parseVsState(params).measure).toBe('prs');
  });
});

describe('small fixes', () => {
  it('neutralises formulas hidden behind leading spaces', () => {
    expect(csvEscapeCell(' =1+1')).toBe("' =1+1");
    expect(csvEscapeCell('\t=1+1').startsWith("'")).toBe(true);
  });

  it('rounds before choosing hours or days', () => {
    expect(formatTimeToLimit(23.96)).toBe('1d');
    expect(formatTimeToLimit(3.5)).toBe('3.5h');
    expect(formatTimeToLimit(47.99)).toBe('2d');
  });

  it('turns database errors into plain sentences', () => {
    expect(friendlySaveError('new row for relation "usage_logs" violates check constraint "x"')).toMatch(/outside what PlanMeter accepts/);
    expect(friendlySaveError('TypeError: Failed to fetch')).toMatch(/Check your connection/);
    expect(
      friendlySaveError('new row for relation "usage_logs" violates check constraint "usage_logs_time_to_limit_within_window"'),
    ).toMatch(/longer than the limit window/);
  });

  it('spots a database without the outcome columns yet', () => {
    expect(isMissingOptionalColumn("Could not find the 'outcome' column of 'usage_logs' in the schema cache")).toBe(true);
    expect(isMissingOptionalColumn('violates check constraint')).toBe(false);
  });
});

describe('second review pass: paste box', () => {
  const withLines = (...extra: string[]) => [...BLOCK, ...extra].join('\n');
  const swap = (key: string, value: string) => BLOCK.map((l) => (l.startsWith(`${key}:`) ? `${key}: ${value}` : l));

  it('reads a decimal comma as a decimal, not 10x the number', () => {
    const d = parseAgentEntry([...swap('limit_pct', '0,5'), 'agent_hours: 1,5'].join('\n').replace('price_usd: 200', 'price_usd: 19,99'), '2026-06-10').draft;
    expect(d.limitPct).toBe('0.5');
    expect(d.agentHours).toBe('1.5');
    expect(d.priceUsd).toBe('19.99');
    expect(parseAgentEntry(withLines('lines_changed: 1,250'), '2026-06-10').draft.linesChanged).toBe('1250');
  });

  it('matches a plan written without its vendor name, and warns about unlisted plans', () => {
    expect(parseAgentEntry(swap('plan', 'Copilot Pro').join('\n'), '2026-06-10').draft.plan).toBe('copilot_pro');
    const unknown = parseAgentEntry(swap('plan', 'Claude Max').join('\n'), '2026-06-10');
    expect(unknown.draft.plan).toBe('other');
    expect(unknown.issues.join(' ')).toContain("isn't one of the listed plans");
  });

  it('uses the last plan line for the custom plan name too', () => {
    const d = parseAgentEntry(withLines('plan: Windsurf Pro', 'plan: Zed Pro'), '2026-06-10').draft;
    expect(d.planOther).toBe('Zed Pro');
    const back = parseAgentEntry(withLines('plan: Windsurf Pro', 'plan: claude_pro'), '2026-06-10').draft;
    expect(back.plan).toBe('claude_pro');
    expect(back.planOther).toBe('');
  });

  it('skips a chat line that only mentions the header', () => {
    const text = ['PlanMeter v1 report below:', '```', ...BLOCK, '```'].join('\n');
    const parsed = parseAgentEntry(text, '2026-06-10');
    expect(parsed.draft.plan).toBe('claude_max_20x');
    expect(parsed.draft.limitPct).toBe('12');
  });

  it('stops at chat after a blank line, so a later "note:" can\'t overwrite the report', () => {
    const parsed = parseAgentEntry(withLines('note: from the block', '', 'Logged! Let me know.', 'note: I also cleaned up'), '2026-06-10');
    expect(parsed.draft.note).toBe('from the block');
    expect(parsed.issues).toEqual([]);
  });

  it('warns that bug_type is dropped on a non-bugfix session', () => {
    const checks = checkAgentEntry(parseAgentEntry(withLines('bug_type: ui'), '2026-06-10'), new Date('2026-06-10T12:00:00'));
    expect(checks.some((c) => c.message.includes('only kept for bugfix'))).toBe(true);
  });
});
