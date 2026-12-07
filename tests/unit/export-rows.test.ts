import { describe, expect, it } from 'vitest';
import { toCsv } from '../../src/lib/csv';
import { USAGE_CSV_HEADER, usageCsvRow } from '../../src/lib/export-rows';
import type { UsageLogInsert } from '../../src/lib/types';

const entry: UsageLogInsert = {
  plan: 'other',
  plan_other: 'Amp, beta',
  price_usd: 0,
  task_type: 'bugfix',
  files_changed: 2,
  agent_hours: null,
  prs: null,
  lines_changed: 40,
  limit_window: '5h',
  limit_pct: 12.5,
  work_date: '2026-12-01',
  note: null,
  model: '=cmd',
  effort: null,
  harness: 'other',
  harness_other: 'Zed',
  parallel_sessions: 2,
  hit_limit: false,
  time_to_limit_hours: null,
  retries_minutes: 0,
  outcome: 'done',
  bug_type: 'auth',
};

describe('usage CSV rows', () => {
  it('has one cell per header column, including outcome and bug type', () => {
    const row = usageCsvRow(entry);
    expect(row).toHaveLength(USAGE_CSV_HEADER.length);
    const byCol = Object.fromEntries(USAGE_CSV_HEADER.map((h, i) => [h, row[i]]));
    expect(byCol).toMatchObject({ outcome: 'done', bug_type: 'auth', harness_other: 'Zed', parallel_sessions: '2', price_usd: '0', retries_minutes: '0', hit_limit: 'false', agent_hours: '' });
  });

  it('stays safe for spreadsheets', () => {
    const csv = toCsv([usageCsvRow(entry)]);
    expect(csv).toContain('"Amp, beta"');
    expect(csv).toContain("'=cmd");
  });
});

describe('usage CSV column order', () => {
  it('keeps the original columns first, in their original order', () => {
    expect(USAGE_CSV_HEADER.slice(0, 8)).toEqual(['work_date', 'plan', 'plan_other', 'price_usd', 'model', 'effort', 'harness', 'task_type']);
    expect(USAGE_CSV_HEADER.slice(-4)).toEqual(['harness_other', 'parallel_sessions', 'outcome', 'bug_type']);
  });
});
