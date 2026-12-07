import type { BugType, TaskType } from '../config/plans';
import { monthlyEquivalentPct } from './normalize';
import { median } from './stats';
import { modelKey } from './model-key';

export { modelKey };
import type { UsageLog } from './types';

/**
 * "Which model for which task" profiles, built from entries that report an
 * outcome (the agent skill does). Kept deliberately simple for a first version:
 * success rate plus how much of the limit a session costs.
 */

export const MIN_PROFILE_SAMPLE = 3;

const OUTCOME_SCORE: Record<string, number> = { done: 1, partial: 0.5, failed: 0 };

/**
 * Ranking pulls each model's success rate toward a neutral 50% by this many imaginary
 * sessions, so 3 lucky runs don't outrank 50 mostly good ones. The shown success rate is
 * still the plain one.
 */
export const RANKING_PRIOR_SESSIONS = 3;
const RANKING_PRIOR_RATE = 0.5;


export interface ProfileCandidate {
  model: string;
  n: number;
  /** Mean outcome score: done = 1, partial = 0.5, failed = 0. */
  successRate: number;
  /** Success rate pulled toward 50% for small samples; what the ranking uses. */
  rankingScore: number;
  failed: number;
  /** Sessions logged as done. */
  done: number;
  /**
   * Median monthly-equivalent % of the plan limit one session used. Each session is a % of
   * its own plan's limit, so this only compares fairly between models used on the same plan.
   */
  medianMonthlyLimitPct: number | null;
  /**
   * Median dollar share of the plan's monthly price one session used (price × that %).
   * Unlike the %, this compares across plans, so ties are broken on it. Null without prices.
   */
  medianSessionCostUsd: number | null;
}

export interface TaskProfile {
  taskType: TaskType;
  bugType: BugType | null;
  /** Best candidate with at least MIN_PROFILE_SAMPLE entries, or null. */
  recommended: ProfileCandidate | null;
  candidates: ProfileCandidate[];
}

/** Entries usable for profiles: they name a model and report an outcome. */
export function profileEntries(logs: UsageLog[]): UsageLog[] {
  return logs.filter((l) => l.model && l.model.trim() !== '' && l.outcome && Object.prototype.hasOwnProperty.call(OUTCOME_SCORE, l.outcome));
}

export function computeTaskProfiles(logs: UsageLog[], splitBugTypes = true): TaskProfile[] {
  const groups = new Map<string, { taskType: TaskType; bugType: BugType | null; byModel: Map<string, UsageLog[]> }>();
  for (const log of profileEntries(logs)) {
    const bugType = splitBugTypes && log.task_type === 'bugfix' ? log.bug_type ?? null : null;
    const gKey = `${log.task_type}|${bugType ?? ''}`;
    let g = groups.get(gKey);
    if (!g) {
      g = { taskType: log.task_type, bugType, byModel: new Map() };
      groups.set(gKey, g);
    }
    const mKey = modelKey(log.model!);
    const list = g.byModel.get(mKey) ?? [];
    list.push(log);
    g.byModel.set(mKey, list);
  }

  const profiles: TaskProfile[] = [];
  for (const g of groups.values()) {
    const candidates: ProfileCandidate[] = [];
    for (const entries of g.byModel.values()) {
      const scores = entries.map((e) => OUTCOME_SCORE[e.outcome!]);
      const total = scores.reduce((a, b) => a + b, 0);
      candidates.push({
        model: mostCommonSpelling(entries.map((e) => e.model!.trim())),
        n: entries.length,
        successRate: total / scores.length,
        rankingScore: (total + RANKING_PRIOR_SESSIONS * RANKING_PRIOR_RATE) / (scores.length + RANKING_PRIOR_SESSIONS),
        failed: entries.filter((e) => e.outcome === 'failed').length,
        done: entries.filter((e) => e.outcome === 'done').length,
        medianMonthlyLimitPct: median(entries.map((e) => monthlyEquivalentPct(e.limit_pct, e.limit_window))),
        medianSessionCostUsd: median(
          entries
            .filter((e) => e.price_usd !== null && Number(e.price_usd) > 0)
            .map((e) => (Number(e.price_usd) * monthlyEquivalentPct(e.limit_pct, e.limit_window)) / 100),
        ),
      });
    }
    candidates.sort(compareCandidates);
    // Never recommend a model that hasn't got this task done even once.
    const recommended = candidates.find((c) => c.n >= MIN_PROFILE_SAMPLE && c.done > 0) ?? null;
    profiles.push({ taskType: g.taskType, bugType: g.bugType, recommended, candidates });
  }
  profiles.sort((a, b) => a.taskType.localeCompare(b.taskType) || (a.bugType ?? '').localeCompare(b.bugType ?? ''));
  return profiles;
}

/** Enough data first, then higher (sample-adjusted) success, then cheaper per session, then more data. */
function compareCandidates(a: ProfileCandidate, b: ProfileCandidate): number {
  const aOk = a.n >= MIN_PROFILE_SAMPLE ? 1 : 0;
  const bOk = b.n >= MIN_PROFILE_SAMPLE ? 1 : 0;
  if (aOk !== bOk) return bOk - aOk;
  if (b.rankingScore !== a.rankingScore) return b.rankingScore - a.rankingScore;
  const aCost = a.medianSessionCostUsd ?? Infinity;
  const bCost = b.medianSessionCostUsd ?? Infinity;
  if (aCost !== bCost) return aCost - bCost;
  return b.n - a.n;
}

function mostCommonSpelling(names: string[]): string {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

export const PICKER_SCHEMA = 'planmeter.profiles.v1';

/**
 * A small JSON document a model picker (or an agent) can read to choose a model
 * per task type. Self-reported, so it carries sample sizes for the reader to weigh.
 */
export function buildPickerExport(logs: UsageLog[], now: Date = new Date(), isExample = false) {
  const profiles = computeTaskProfiles(logs);
  return {
    schema: PICKER_SCHEMA,
    generated_at: now.toISOString(),
    // Made-up layout data must never pass for real numbers in a picker that reads this file.
    ...(isExample ? { example_data: true } : {}),
    source: 'https://planmeter.netlify.app/#/profiles',
    min_sample: MIN_PROFILE_SAMPLE,
    notes:
      (isExample ? 'EXAMPLE DATA: made up for layout, not real sessions. Do not use to pick models. ' : '') +
      'Self-reported by PlanMeter users. success_rate: done=1, partial=0.5, failed=0. ' +
      `ranking_score: success_rate pulled toward 0.5 by ${RANKING_PRIOR_SESSIONS} imaginary sessions, so small samples rank lower; candidates are sorted by it. ` +
      'median_monthly_limit_pct: share of a month of plan limit one session used, on whatever plan each session was on, so compare it only between models on the same plan. ' +
      'median_session_cost_usd: that share times the plan price, comparable across plans (lower is cheaper); ties in ranking_score are broken by it.',
    tasks: profiles.map((p) => ({
      task_type: p.taskType,
      bug_type: p.bugType,
      recommended_model: p.recommended?.model ?? null,
      candidates: p.candidates.map((c) => ({
        model: c.model,
        n: c.n,
        success_rate: round(c.successRate, 3),
        ranking_score: round(c.rankingScore, 3),
        failed: c.failed,
        median_monthly_limit_pct: c.medianMonthlyLimitPct === null ? null : round(c.medianMonthlyLimitPct, 4),
        median_session_cost_usd: c.medianSessionCostUsd === null ? null : round(c.medianSessionCostUsd, 4),
      })),
    })),
  };
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
