import { LIMIT_WINDOW_IDS, planLabel, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
import { MIN_SAMPLE_SIZE, metricValue, type MetricBasis, type WorkMeasure } from './leaderboard';
import { median, tukeyOutliersLogScale } from './stats';
import type { UsageLog } from './types';

export interface TaskTypeMedian {
  taskType: TaskType;
  /** % of a 5-hour window and % of a week aren't comparable, so each window gets its own row. */
  limitWindow: LimitWindow;
  medianLimitPct: number | null;
  n: number;
}

export interface HeadToHeadSide {
  plan: PlanId;
  /** Entries that have the chosen work measure (what the median is built from). */
  n: number;
  /** Every entry for the plan, with or without the chosen measure. */
  nLogs: number;
  medianWorkPerDollar: number | null;
  byTaskType: TaskTypeMedian[];
  /**
   * How long the limit lasted, per window. A 5-hour window can't last days, so mixing
   * windows into one median would compare a plan's 5-hour sessions with another's weeks.
   */
  timeToLimitByWindow: { limitWindow: LimitWindow; medianHours: number | null; n: number }[];
  nHitLimit: number;
  nDidNotHitLimit: number;
}

export interface HeadToHead {
  a: HeadToHeadSide;
  b: HeadToHeadSide;
  enoughData: boolean;
  message: string | null;
}

function sideStats(logs: UsageLog[], plan: PlanId, measure: WorkMeasure, basis: MetricBasis): HeadToHeadSide {
  const planLogs = logs.filter((l) => l.plan === plan);
  const allValues = planLogs.map((l) => metricValue(l, measure, basis)).filter((v): v is number => v !== null);
  // Leave out outliers, as the leaderboard does by default, so both pages agree.
  const outliers = tukeyOutliersLogScale(allValues);
  const values = allValues.filter((_, i) => !outliers[i]);

  const byTaskTypeMap = new Map<string, { taskType: TaskType; limitWindow: LimitWindow; pcts: number[] }>();
  for (const log of planLogs) {
    const key = `${log.task_type}|${log.limit_window}`;
    const entry = byTaskTypeMap.get(key);
    if (entry) entry.pcts.push(Number(log.limit_pct));
    else byTaskTypeMap.set(key, { taskType: log.task_type, limitWindow: log.limit_window, pcts: [Number(log.limit_pct)] });
  }
  const byTaskType: TaskTypeMedian[] = Array.from(byTaskTypeMap.values()).map(({ taskType, limitWindow, pcts }) => {
    const m = median(pcts);
    return {
      taskType,
      limitWindow,
      // Round to 2 decimals, the precision the database keeps (avoids 10.149999999999999).
      medianLimitPct: m === null ? null : Math.round(m * 100) / 100,
      n: pcts.length,
    };
  });

  const timeToLimitByWindow = LIMIT_WINDOW_IDS.map((limitWindow) => {
    const hours = planLogs
      .filter((l) => l.limit_window === limitWindow)
      .map((l) => l.time_to_limit_hours)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    return { limitWindow, medianHours: median(hours), n: hours.length };
  }).filter((w) => w.n > 0);

  return {
    plan,
    n: values.length,
    nLogs: planLogs.length,
    medianWorkPerDollar: median(values),
    byTaskType,
    timeToLimitByWindow,
    nHitLimit: planLogs.filter((l) => l.hit_limit === true).length,
    nDidNotHitLimit: planLogs.filter((l) => l.hit_limit === false).length,
  };
}

export function computeHeadToHead(
  logs: UsageLog[],
  planA: PlanId,
  planB: PlanId,
  measure: WorkMeasure,
  basis: MetricBasis,
): HeadToHead {
  const a = sideStats(logs, planA, measure, basis);
  const b = sideStats(logs, planB, measure, basis);
  const enoughData = a.n >= MIN_SAMPLE_SIZE && b.n >= MIN_SAMPLE_SIZE;

  const message = enoughData
    ? null
    : `Not enough logs yet to compare. Need ${MIN_SAMPLE_SIZE} per plan with this work measure; ${planLabel(planA)} has ${a.n}, ${planLabel(planB)} has ${b.n}.`;

  return { a, b, enoughData, message };
}
