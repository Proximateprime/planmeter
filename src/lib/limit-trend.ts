import type { PlanId } from '../config/plans';
import { measureValue, type WorkMeasure } from './leaderboard';
import { monthlyEquivalentPct } from './normalize';
import { median } from './stats';
import type { UsageLog } from './types';
import { todayLocalDateString } from './local-date';

/**
 * Has a plan's limit changed? If the same amount of work starts eating more of
 * the limit, the plan got tighter. Compares the last RECENT_DAYS with the
 * BASELINE_DAYS before that, using work per 1% of a month's limit.
 */
export const RECENT_DAYS = 14;
export const BASELINE_DAYS = 60;
export const MIN_TREND_SAMPLE = 5;
/** A change smaller than this (either way) reads as steady. */
export const CHANGE_THRESHOLD = 0.25;

export type TrendVerdict = 'tighter' | 'looser' | 'steady' | 'not_enough_data';

export interface WeekPoint {
  /** Monday of the week, YYYY-MM-DD (UTC). */
  weekStart: string;
  n: number;
  medianWorkPerPct: number | null;
}

export interface LimitTrend {
  plan: PlanId;
  weeks: WeekPoint[];
  recent: { n: number; median: number | null };
  baseline: { n: number; median: number | null };
  /** recent / baseline - 1, or null without enough data. Negative = more limit per unit of work. */
  change: number | null;
  verdict: TrendVerdict;
}

/** Work per 1% of a month's worth of limit, for one entry. */
export function workPerMonthlyPct(log: UsageLog, measure: WorkMeasure): number | null {
  const work = measureValue(log, measure);
  if (work === null) return null;
  const pct = monthlyEquivalentPct(log.limit_pct, log.limit_window);
  if (!(pct > 0)) return null;
  return work / pct;
}

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
}

export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

export function computeLimitTrend(logs: UsageLog[], plan: PlanId, measure: WorkMeasure, now: Date = new Date()): LimitTrend {
  // Count days in the visitor's own calendar, like work_date is, not UTC's: in the
  // evening in the Americas the UTC day has already turned over.
  const today = dayNumber(todayLocalDateString(now));
  const points: { day: number; week: string; value: number }[] = [];
  for (const log of logs) {
    if (log.plan !== plan) continue;
    const value = workPerMonthlyPct(log, measure);
    if (value === null) continue;
    points.push({ day: dayNumber(log.work_date), week: weekStart(log.work_date), value });
  }

  const byWeek = new Map<string, number[]>();
  for (const p of points) {
    const list = byWeek.get(p.week) ?? [];
    list.push(p.value);
    byWeek.set(p.week, list);
  }
  const weeks = [...byWeek.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([w, values]) => ({ weekStart: w, n: values.length, medianWorkPerPct: median(values) }));

  const recentValues = points.filter((p) => today - p.day < RECENT_DAYS).map((p) => p.value);
  const baselineValues = points
    .filter((p) => today - p.day >= RECENT_DAYS && today - p.day < RECENT_DAYS + BASELINE_DAYS)
    .map((p) => p.value);
  const recent = { n: recentValues.length, median: median(recentValues) };
  const baseline = { n: baselineValues.length, median: median(baselineValues) };

  let change: number | null = null;
  let verdict: TrendVerdict = 'not_enough_data';
  if (recent.n >= MIN_TREND_SAMPLE && baseline.n >= MIN_TREND_SAMPLE && recent.median !== null && baseline.median !== null) {
    if (baseline.median === 0) {
      // A median of 0 (most sessions merged no PR) is data, not a gap; a % change from 0 has no size.
      verdict = recent.median > 0 ? 'looser' : 'steady';
    } else {
      change = recent.median / baseline.median - 1;
      // Decide on the whole percent the page shows, so "-25%" never sits next to "No clear change".
      const pct = Math.round(change * 100);
      const cut = Math.round(CHANGE_THRESHOLD * 100);
      verdict = pct <= -cut ? 'tighter' : pct >= cut ? 'looser' : 'steady';
    }
  }
  return { plan, weeks, recent, baseline, change, verdict };
}

export const VERDICT_TEXT: Record<TrendVerdict, string> = {
  tighter: 'Looks tighter: the same work now uses more of the limit.',
  looser: 'Looks looser: the same work now uses less of the limit.',
  steady: 'No clear change.',
  not_enough_data: `Not enough logs yet (needs ${MIN_TREND_SAMPLE} in the last ${RECENT_DAYS} days and ${MIN_TREND_SAMPLE} before that).`,
};
