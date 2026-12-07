import { describe, expect, it } from 'vitest';
import { exportMySessions, formatSessionCost, parseMySessionsImport, summarizeMyUsage } from '../../src/lib/my-usage';
import type { MySession } from '../../src/lib/personal-log';
import type { UsageLogInsert } from '../../src/lib/types';

let counter = 0;
function session(overrides: Partial<UsageLogInsert> = {}): MySession {
  counter++;
  return {
    id: `s${counter}`,
    loggedAtMs: 1_000_000 + counter,
    entry: {
      plan: 'claude_max_20x',
      plan_other: null,
      price_usd: 200,
      task_type: 'feature',
      files_changed: 5,
      agent_hours: null,
      prs: null,
      lines_changed: null,
      limit_window: '5h',
      limit_pct: 20,
      work_date: '2026-12-01',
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
    },
  };
}

describe('summarizeMyUsage', () => {
  it('works out how many sessions like yours fit in a window', () => {
    const [s] = summarizeMyUsage([session({ limit_pct: 20 }), session({ limit_pct: 30 }), session({ limit_pct: 25 })]);
    expect(s.overall.medianPct).toBe(25);
    expect(s.overall.sessionsPerWindow).toBe(4);
    expect(s.overall.rough).toBe(false);
  });

  it('keeps plans and windows apart', () => {
    const result = summarizeMyUsage([
      session({ limit_window: '5h', limit_pct: 20 }),
      session({ limit_window: 'weekly', limit_pct: 2 }),
      session({ plan: 'chatgpt_pro', limit_window: '5h', limit_pct: 10 }),
    ]);
    expect(result).toHaveLength(3);
  });

  it('names the task type that eats the limit fastest', () => {
    const [s] = summarizeMyUsage(
      [
        session({ task_type: 'feature', limit_pct: 10 }),
        session({ task_type: 'feature', limit_pct: 10 }),
        session({ task_type: 'feature', limit_pct: 10 }),
        session({ task_type: 'bugfix', limit_pct: 30 }),
        session({ task_type: 'bugfix', limit_pct: 30 }),
        session({ task_type: 'bugfix', limit_pct: 30 }),
      ],
      { feature: 'Feature', bugfix: 'Bugfix' },
    );
    expect(s.byTask[0].label).toBe('Bugfix');
    expect(s.heaviestTask).toEqual({ label: 'Bugfix', timesLightest: 3 });
  });

  it("doesn't turn a task type with one or two sessions into advice", () => {
    const [s] = summarizeMyUsage(
      [
        session({ task_type: 'feature', limit_pct: 10 }),
        session({ task_type: 'feature', limit_pct: 10 }),
        session({ task_type: 'feature', limit_pct: 10 }),
        session({ task_type: 'bugfix', limit_pct: 30 }),
      ],
      { feature: 'Feature', bugfix: 'Bugfix' },
    );
    expect(s.heaviestTask).toBeNull();
  });

  it('groups models ignoring case, lightest first, and reports how often work got done', () => {
    const [s] = summarizeMyUsage([
      session({ model: 'Sonnet 4.5', limit_pct: 30, outcome: 'done' }),
      session({ model: 'sonnet 4.5', limit_pct: 30, outcome: 'failed' }),
      session({ model: 'Sonnet 5.5', limit_pct: 10, outcome: 'done' }),
    ]);
    expect(s.byModel.map((m) => m.label)).toEqual(['Sonnet 5.5', 'Sonnet 4.5']);
    expect(s.byModel[1].n).toBe(2);
    expect(s.doneRate).toBe(0.67);
  });

  it('marks one or two sessions as a rough guess', () => {
    const [s] = summarizeMyUsage([session()]);
    expect(s.overall.rough).toBe(true);
  });

  it('uses the plan name for "other" plans', () => {
    const [s] = summarizeMyUsage([session({ plan: 'other', plan_other: 'Amp' })]);
    expect(s.planName).toBe('Amp');
  });
});

describe('export and import', () => {
  it('round-trips and skips sessions already here', () => {
    const a = session();
    const b = session();
    const file = exportMySessions([a, b]);
    const result = parseMySessionsImport(file, [a]);
    expect(result.error).toBeNull();
    expect(result.sessions.map((s) => s.id)).toEqual([b.id]);
    expect(result.skipped).toBe(1);
  });

  it('refuses a file that is not an export', () => {
    expect(parseMySessionsImport('{"hello":1}', []).error).toMatch(/isn't a PlanMeter export/);
    expect(parseMySessionsImport('not json', []).error).toMatch(/isn't a PlanMeter export/);
  });

  it('skips malformed rows inside a real export', () => {
    const file = JSON.stringify({ format: 'planmeter.my-sessions.v1', sessions: [{ id: 'x' }, session()] });
    const result = parseMySessionsImport(file, []);
    expect(result.sessions).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });
});

describe('my usage edge cases', () => {
  it('keeps two custom plans apart by name', () => {
    const out = summarizeMyUsage([
      session({ plan: 'other', plan_other: 'Amp', limit_pct: 10 }),
      session({ plan: 'other', plan_other: 'amp ', limit_pct: 12 }),
      session({ plan: 'other', plan_other: 'Windsurf', limit_pct: 50 }),
    ]);
    expect(out.map((s) => [s.planName, s.overall.n])).toEqual([
      ['Amp', 2],
      ['Windsurf', 1],
    ]);
  });

  it('skips imported rows with impossible values', () => {
    const bad = [
      session({ limit_pct: 0 }),
      session({ limit_pct: 250 }),
      session({ model: 42 as unknown as string }),
    ];
    const good = session();
    const result = parseMySessionsImport(exportMySessions([...bad, good]), []);
    expect(result.sessions.map((s) => s.id)).toEqual([good.id]);
    expect(result.skipped).toBe(3);
  });
});

describe('import checks the known lists', () => {
  it('skips unknown plans, tasks, windows and future timestamps', () => {
    const rows = [
      session({ plan: 'foo' as never }),
      session({ task_type: 'cooking' as never }),
      session({ limit_window: 'daily' as never }),
      { ...session(), loggedAtMs: Date.now() + 10 * 86_400_000 },
    ];
    const ok = session();
    const result = parseMySessionsImport(exportMySessions([...rows, ok]), []);
    expect(result.sessions.map((s) => s.id)).toEqual([ok.id]);
    expect(result.skipped).toBe(4);
  });
});

describe('import checks, second look', () => {
  const file = (entries: unknown[]) =>
    JSON.stringify({ format: 'planmeter.my-sessions.v1', sessions: entries.map((entry, i) => ({ id: `x${i}`, loggedAtMs: 1, entry })) });

  it('skips sessions with an unknown outcome, a bad date or a non-number measure', () => {
    const good = session().entry;
    const result = parseMySessionsImport(
      file([good, { ...good, outcome: 'yes' }, { ...good, work_date: '2026-02-30' }, { ...good, price_usd: {} }]),
      [],
    );
    expect(result.sessions).toHaveLength(1);
    expect(result.skipped).toBe(3);
  });

  it('names a blank custom plan by its plan label', () => {
    const [s] = summarizeMyUsage([session({ plan: 'other', plan_other: '   ' })]);
    expect(s.planName.trim()).not.toBe('');
  });
});

describe('cost per session and import counts', () => {
  it('gives the median dollar cost of one session', async () => {
    const { monthlyEquivalentPct } = await import('../../src/lib/normalize');
    const [s] = summarizeMyUsage([session({ limit_window: 'weekly', limit_pct: 10 }), session({ limit_window: 'weekly', limit_pct: 10 })]);
    expect(s.medianSessionCostUsd).toBeCloseTo((200 * monthlyEquivalentPct(10, 'weekly')) / 100, 2);
  });

  it('has no cost when no session has a price', () => {
    const [s] = summarizeMyUsage([session({ price_usd: 0 })]);
    expect(s.medianSessionCostUsd).toBeNull();
  });

  it('counts sessions already here apart from unreadable ones', () => {
    const a = session();
    const file = JSON.parse(exportMySessions([a]));
    file.sessions.push({ id: 'broken' });
    const result = parseMySessionsImport(JSON.stringify(file), [a]);
    expect(result).toMatchObject({ duplicates: 1, unreadable: 1, skipped: 2 });
    expect(result.sessions).toHaveLength(0);
  });
});

describe('formatSessionCost', () => {
  it('shows cents, and says "under $0.01" instead of $0.00 for a tiny share', () => {
    expect(formatSessionCost(0.42)).toBe('$0.42');
    expect(formatSessionCost(0.0027)).toBe('under $0.01');
    expect(formatSessionCost(0.005)).toBe('$0.01');
  });
});
