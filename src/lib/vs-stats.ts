import { planLabel, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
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
  medianTimeToLimitHours: number | null;
  nTimeToLimit: number;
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

  const timeToLimitValues = planLogs
    .map((l) => l.time_to_limit_hours)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  return {
    plan,
    n: values.length,
    nLogs: planLogs.length,
    medianWorkPerDollar: median(values),
    byTaskType,
    medianTimeToLimitHours: median(timeToLimitValues),
    nTimeToLimit: timeToLimitValues.length,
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
