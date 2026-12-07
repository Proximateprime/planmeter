import {
  BUG_TYPE_IDS,
  EFFORT_LEVEL_IDS,
  OUTCOME_IDS,
  HARNESS_IDS,
  LIMIT_WINDOW_IDS,
  MODEL_SUGGESTIONS,
  PLAN_BY_ID,
  PLAN_IDS,
  TASK_TYPE_IDS,
  type BugType,
  type EffortLevel,
  type Outcome,
  type Harness,
  type LimitWindow,
  type PlanId,
  type TaskType,
} from '../config/plans';
import type { UsageLog } from './types';

/** Deterministic PRNG (mulberry32) so example data is stable across renders/tests. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXAMPLE_PLANS: PlanId[] = PLAN_IDS.filter((p) => p !== 'other');

/**
 * Generates plausible, clearly-fake rows for the "preview with example data"
 * toggle. Never persisted — purely client-side so the compare view has
 * something to render for first-time visitors before real logs exist.
 */
export function generateExampleData(count = 40, seed = 42): UsageLog[] {
  const rand = mulberry32(seed);
  // Separate stream for the outcome/bug fields so the original fields stay the same.
  const rand2 = mulberry32(seed + 1);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const rows: UsageLog[] = [];

  for (let i = 0; i < count; i++) {
    const plan = pick(EXAMPLE_PLANS);
    const planInfo = PLAN_BY_ID[plan];
    const price = planInfo.defaultPriceUsd ?? Math.round(20 + rand() * 180);
    const limitWindow: LimitWindow = pick(LIMIT_WINDOW_IDS);
    const taskType: TaskType = pick(TASK_TYPE_IDS);
    const daysAgo = Math.floor(rand() * 60);
    const workDate = new Date(Date.UTC(2026, 0, 1));
    workDate.setUTCDate(workDate.getUTCDate() - daysAgo);

    let filesChanged = rand() < 0.7 ? Math.round(1 + rand() * 40) : null;
    let agentHours = rand() < 0.6 ? Math.round((0.5 + rand() * 12) * 100) / 100 : null;
    let prs = rand() < 0.4 ? Math.round(rand() * 5) : null;
    let linesChanged = rand() < 0.5 ? Math.round(10 + rand() * 2000) : null;
    if (filesChanged === null && agentHours === null && prs === null && linesChanged === null) {
      // Guarantee the at-least-one-work-measure constraint even on unlucky rolls.
      filesChanged = Math.round(1 + rand() * 40);
    }

    const hitLimit = rand() < 0.6;
    rows.push({
      id: `example-${i}`,
      created_at: workDate.toISOString(),
      plan,
      plan_other: null,
      price_usd: price,
      task_type: taskType,
      files_changed: filesChanged,
      agent_hours: agentHours,
      prs: prs,
      lines_changed: linesChanged,
      limit_window: limitWindow,
      limit_pct: Math.round((5 + rand() * 95) * 100) / 100,
      work_date: workDate.toISOString().slice(0, 10),
      note: rand() < 0.3 ? 'Example note describing the session.' : null,
      model: rand() < 0.7 ? pick(MODEL_SUGGESTIONS) : null,
      effort: rand() < 0.5 ? pick(EFFORT_LEVEL_IDS as EffortLevel[]) : null,
      harness: rand() < 0.5 ? pick(HARNESS_IDS as Harness[]) : null,
      harness_other: null,
      parallel_sessions: rand() < 0.3 ? Math.round(1 + rand() * 3) : null,
      hit_limit: hitLimit,
      time_to_limit_hours: hitLimit ? Math.round((1 + rand() * 120) * 10) / 10 : null,
      retries_minutes: rand() < 0.4 ? Math.round(rand() * 60) : null,
      outcome: rand2() < 0.8 ? (OUTCOME_IDS[Math.floor(rand2() * OUTCOME_IDS.length)] as Outcome) : null,
      bug_type: taskType === 'bugfix' ? (BUG_TYPE_IDS[Math.floor(rand2() * BUG_TYPE_IDS.length)] as BugType) : null,
    });
  }

  return rows;
}
