import type { UsageLogInsert } from './types';

/** Columns every PlanMeter CSV export starts with, one per stored field. */
export const USAGE_CSV_HEADER = [
  // The original export's columns, in their original order, so old spreadsheets still line up.
  'work_date',
  'plan',
  'plan_other',
  'price_usd',
  'model',
  'effort',
  'harness',
  'task_type',
  'files_changed',
  'lines_changed',
  'agent_hours',
  'prs',
  'limit_pct',
  'limit_window',
  'hit_limit',
  'time_to_limit_hours',
  'retries_minutes',
  // Added later.
  'harness_other',
  'parallel_sessions',
  'outcome',
  'bug_type',
];

const cell = (v: string | number | boolean | null | undefined): string => (v === null || v === undefined ? '' : String(v));

/** One entry as CSV cells, in USAGE_CSV_HEADER order (escaping happens in toCsv). */
export function usageCsvRow(e: UsageLogInsert): string[] {
  return [
    e.work_date,
    e.plan,
    cell(e.plan_other),
    cell(e.price_usd),
    cell(e.model),
    cell(e.effort),
    cell(e.harness),
    e.task_type,
    cell(e.files_changed),
    cell(e.lines_changed),
    cell(e.agent_hours),
    cell(e.prs),
    cell(e.limit_pct),
    e.limit_window,
    cell(e.hit_limit),
    cell(e.time_to_limit_hours),
    cell(e.retries_minutes),
    cell(e.harness_other),
    cell(e.parallel_sessions),
    cell(e.outcome),
    cell(e.bug_type),
  ];
}

/**
 * Starts a browser download of `text`. The URL is freed a moment later so the download isn't cut off.
 * A CSV starts with a byte-order mark, so Excel reads accents and dashes in notes as UTF-8
 * instead of garbling them. Google Sheets and Numbers ignore it.
 */
export function downloadText(filename: string, text: string, type: string): void {
  const body = type.startsWith('text/csv') ? `\uFEFF${text}` : text;
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
