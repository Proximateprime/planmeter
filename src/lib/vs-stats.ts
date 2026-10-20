import { planLabel, type PlanId, type TaskType } from '../config/plans';
import { MIN_SAMPLE_SIZE, metricValue, type MetricBasis, type WorkMeasure } from './leaderboard';
import { median } from './stats';
import type { UsageLog } from './types';

export interface TaskTypeMedian {
  taskType: TaskType;
  medianLimitPct: number | null;
  n: number;
}

export interface HeadToHeadSide {
  plan: PlanId;
  n: number;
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
  const values = planLogs.map((l) => metricValue(l, measure, basis)).filter((v): v is number => v !== null);

  const byTaskTypeMap = new Map<TaskType, number[]>();
  for (const log of planLogs) {
    const list = byTaskTypeMap.get(log.task_type);
    if (list) list.push(log.limit_pct);
    else byTaskTypeMap.set(log.task_type, [log.limit_pct]);
  }
  const byTaskType: TaskTypeMedian[] = Array.from(byTaskTypeMap.entries()).map(([taskType, pcts]) => ({
    taskType,
    medianLimitPct: median(pcts),
    n: pcts.length,
  }));

  const timeToLimitValues = planLogs
    .map((l) => l.time_to_limit_hours)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  return {
    plan,
    n: planLogs.length,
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
    : `Not enough logs yet to compare. Need ${MIN_SAMPLE_SIZE} per plan; ${planLabel(planA)} has ${a.n}, ${planLabel(planB)} has ${b.n}.`;

  return { a, b, enoughData, message };
}
