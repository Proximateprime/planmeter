import { describe, expect, it } from 'vitest';
import { buildPickerExport, computeTaskProfiles, profileEntries } from '../../src/lib/profiles';
import type { UsageLog } from '../../src/lib/types';

function log(over: Partial<UsageLog>): UsageLog {
  return {
    id: Math.random().toString(36),
    created_at: '2026-12-01T00:00:00Z',
    plan: 'claude_max_20x',
    plan_other: null,
    price_usd: 200,
    task_type: 'bugfix',
    files_changed: 3,
    agent_hours: null,
    prs: null,
    lines_changed: null,
    limit_window: '5h',
    limit_pct: 20,
    work_date: '2026-12-01',
    note: null,
    model: 'Sonnet 4.5',
    effort: null,
    harness: null,
    harness_other: null,
    parallel_sessions: null,
    hit_limit: null,
    time_to_limit_hours: null,
    retries_minutes: null,
    outcome: 'done',
    bug_type: 'auth',
    ...over,
  };
}

describe('computeTaskProfiles', () => {
  const logs = [
    ...[1, 2, 3].map(() => log({ model: 'Sonnet 4.5' })),
    ...[1, 2, 3].map(() => log({ model: 'grok 4', outcome: 'failed' })),
    log({ model: 'GPT-5.1' }), // too few to recommend
    log({ model: 'Sonnet 4.5', outcome: null }), // no outcome: ignored
    log({ model: null }), // no model: ignored
  ];

  it('recommends the model that gets the task done, needing enough samples', () => {
    const [p] = computeTaskProfiles(logs);
    expect(p.taskType).toBe('bugfix');
    expect(p.bugType).toBe('auth');
    expect(p.recommended?.model).toBe('Sonnet 4.5');
    expect(p.recommended?.n).toBe(3);
    expect(p.candidates.map((c) => c.model)).toEqual(['Sonnet 4.5', 'grok 4', 'GPT-5.1']);
  });

  it('groups model names regardless of case and spacing', () => {
    const [p] = computeTaskProfiles([log({ model: 'Grok 4' }), log({ model: 'grok  4' }), log({ model: 'GROK 4' })]);
    expect(p.candidates).toHaveLength(1);
    expect(p.candidates[0].n).toBe(3);
  });

  it('breaks a success tie by which uses less of the limit', () => {
    const tie = [
      ...[1, 2, 3].map(() => log({ model: 'A', limit_pct: 50 })),
      ...[1, 2, 3].map(() => log({ model: 'B', limit_pct: 10 })),
    ];
    expect(computeTaskProfiles(tie)[0].recommended?.model).toBe('B');
  });

  it('compares cost across plans by price, not by raw % of different limits', () => {
    // 10% of a $200 plan's 5-hour window costs more than 6% of a $20 plan's.
    const tie = [
      ...[1, 2, 3].map(() => log({ model: 'A', plan: 'claude_max_20x', price_usd: 200, limit_pct: 10 })),
      ...[1, 2, 3].map(() => log({ model: 'B', plan: 'claude_pro', price_usd: 20, limit_pct: 6 })),
    ];
    const p = computeTaskProfiles(tie)[0];
    expect(p.recommended?.model).toBe('B');
    const a = p.candidates.find((c) => c.model === 'A')!;
    const b = p.candidates.find((c) => c.model === 'B')!;
    expect(b.medianSessionCostUsd!).toBeLessThan(a.medianSessionCostUsd!);
    const tie2 = [
      ...[1, 2, 3].map(() => log({ model: 'A', plan: 'claude_max_20x', price_usd: 200, limit_pct: 1 })),
      ...[1, 2, 3].map(() => log({ model: 'B', plan: 'claude_pro', price_usd: 20, limit_pct: 6 })),
    ];
    // 1% of $200 is $2 of plan; 6% of $20 is $1.20, so B still wins although its % is higher.
    expect(computeTaskProfiles(tie2)[0].recommended?.model).toBe('B');
  });

  it('does not let a few lucky sessions outrank many good ones', () => {
    const logsSmall = [
      ...[1, 2, 3].map(() => log({ model: 'Lucky' })),
      ...Array.from({ length: 20 }, (_, i) => log({ model: 'Steady', outcome: i === 0 ? 'failed' : 'done' })),
    ];
    const [p] = computeTaskProfiles(logsSmall);
    expect(p.candidates.find((c) => c.model === 'Lucky')!.successRate).toBe(1);
    expect(p.recommended?.model).toBe('Steady');
  });

  it('exports a picker document', () => {
    const doc = buildPickerExport(logs, new Date('2026-12-06T00:00:00Z'));
    expect(doc.schema).toBe('planmeter.profiles.v1');
    expect(doc.tasks[0]).toMatchObject({ task_type: 'bugfix', bug_type: 'auth', recommended_model: 'Sonnet 4.5' });
    expect(doc.tasks[0].candidates[1]).toMatchObject({ model: 'grok 4', success_rate: 0, failed: 3 });
  });

  it('marks an export of example data as made up', () => {
    const real = buildPickerExport(logs, new Date('2026-12-06T00:00:00Z'));
    const fake = buildPickerExport(logs, new Date('2026-12-06T00:00:00Z'), true);
    expect('example_data' in real).toBe(false);
    expect(fake).toMatchObject({ example_data: true });
    expect(fake.notes).toMatch(/^EXAMPLE DATA/);
  });
});

describe('profileEntries', () => {
  it('ignores an outcome that only matches a built-in object name', () => {
    const odd = log({ outcome: 'toString' as UsageLog['outcome'] });
    expect(profileEntries([odd, log({})])).toHaveLength(1);
  });
});

describe('recommendations, second look', () => {
  it("doesn't recommend a model that failed every session", () => {
    const logs = [1, 2, 3].map(() => log({ model: 'Model X', outcome: 'failed' }));
    const [p] = computeTaskProfiles(logs);
    expect(p.recommended).toBeNull();
    expect(buildPickerExport(logs).tasks.every((x) => x.recommended_model === null)).toBe(true);
  });
});

describe('recommendation needs a done session', () => {
  it('does not recommend a model whose sessions were all partial', () => {
    const logs = [1, 2, 3].map(() => log({ model: 'Grok 4', outcome: 'partial' }));
    const [p] = computeTaskProfiles(logs);
    expect(p.recommended).toBeNull();
    expect(p.candidates[0]).toMatchObject({ model: 'Grok 4', done: 0 });
  });

  it('counts done sessions on each candidate', () => {
    const logs = [log({ outcome: 'done' }), log({ outcome: 'partial' }), log({ outcome: 'done' })];
    const [p] = computeTaskProfiles(logs);
    expect(p.recommended).toMatchObject({ done: 2, n: 3 });
  });
});
