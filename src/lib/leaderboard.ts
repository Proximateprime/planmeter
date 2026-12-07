import type { PlanId } from '../config/plans';
import { monthlyEquivalentPct, workPerDollar, workPerPctLimit } from './normalize';
import { iqr, median, tukeyOutliersLogScale, type Iqr } from './stats';
import type { UsageLog } from './types';

export type WorkMeasure = 'files_changed' | 'agent_hours' | 'prs' | 'lines_changed';

/**
 * A work measure's name for use mid-sentence: "Files changed" becomes "files changed",
 * but "PRs merged" keeps its capitals.
 */
export function workMeasureInSentence(id: string, fallback = 'work'): string {
  const label = WORK_MEASURES.find((m) => m.id === id)?.label ?? fallback;
  return label.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase());
}

export const WORK_MEASURES: { id: WorkMeasure; label: string }[] = [
  { id: 'files_changed', label: 'Files changed' },
  { id: 'agent_hours', label: 'Agent hours' },
  { id: 'prs', label: 'PRs merged' },
  { id: 'lines_changed', label: 'Lines changed' },
];

export const WORK_MEASURE_IDS = WORK_MEASURES.map((m) => m.id) as WorkMeasure[];

export type MetricBasis = 'perDollar' | 'perPctLimit';

export const MIN_SAMPLE_SIZE = 5;

/** The raw work value for a measure on one log, or null if not reported. */
export function measureValue(log: UsageLog, measure: WorkMeasure): number | null {
  return log[measure];
}

/**
 * The normalized metric value for one log, or null if undefined/excluded (e.g. price 0).
 * perDollar: work per dollar of a month's subscription.
 * perPctLimit: work per 1% of a month's worth of limit. 1% of a 5-hour window is a far
 * smaller slice than 1% of a monthly limit, so the window's % is first turned into its
 * monthly equivalent; otherwise plans with different windows can't be compared.
 */
export function metricValue(log: UsageLog, measure: WorkMeasure, basis: MetricBasis): number | null {
  const work = measureValue(log, measure);
  if (work === null) return null;
  if (basis === 'perDollar') return workPerDollar(work, log.price_usd, log.limit_pct, log.limit_window);
  return workPerPctLimit(work, monthlyEquivalentPct(log.limit_pct, log.limit_window));
}

export interface EntryMetric {
  log: UsageLog;
  value: number;
  isOutlier: boolean;
}

export interface PlanStats {
  plan: PlanId;
  n: number;
  median: number | null;
  iqr: Iqr | null;
  lowSample: boolean;
  entries: EntryMetric[];
}

export interface LeaderboardOptions {
  measure: WorkMeasure;
  basis: MetricBasis;
  excludeOutliers: boolean;
}

/**
 * Groups logs by plan and computes median/IQR/outlier-flagged stats for the
 * chosen metric. Entries missing that measure (or excluded because price=0
 * for per-dollar) simply don't contribute to that plan's n. Results are
 * sorted: plans with n >= MIN_SAMPLE_SIZE first (by median desc), then
 * low-sample plans (also by median desc).
 */
export function computeLeaderboard(logs: UsageLog[], options: LeaderboardOptions): PlanStats[] {
  const byPlan = new Map<PlanId, UsageLog[]>();
  for (const log of logs) {
    const list = byPlan.get(log.plan);
    if (list) list.push(log);
    else byPlan.set(log.plan, [log]);
  }

  const stats: PlanStats[] = [];
  for (const [plan, planLogs] of byPlan) {
    const withValues = planLogs
      .map((log) => ({ log, value: metricValue(log, options.measure, options.basis) }))
      .filter((e): e is { log: UsageLog; value: number } => e.value !== null);

    const values = withValues.map((e) => e.value);
    const outlierFlags = tukeyOutliersLogScale(values);
    const entries: EntryMetric[] = withValues.map((e, i) => ({
      log: e.log,
      value: e.value,
      isOutlier: outlierFlags[i],
    }));

    const valuesForStats = options.excludeOutliers ? entries.filter((e) => !e.isOutlier).map((e) => e.value) : values;

    stats.push({
      plan,
      // n is the number of entries the median is actually built from.
      n: valuesForStats.length,
      median: median(valuesForStats),
      iqr: iqr(valuesForStats),
      lowSample: valuesForStats.length < MIN_SAMPLE_SIZE,
      entries,
    });
  }

  stats.sort((a, b) => {
    if (a.lowSample !== b.lowSample) return a.lowSample ? 1 : -1;
    const am = a.median ?? -Infinity;
    const bm = b.median ?? -Infinity;
    return bm - am;
  });

  return stats;
}
