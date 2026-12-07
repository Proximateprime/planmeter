import {
  BUG_TYPE_IDS,
  EFFORT_LEVEL_IDS,
  OUTCOME_IDS,
  LIMIT_WINDOW_IDS,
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
import { todayLocalDateString } from './local-date';
import { WINDOW_MAX_HOURS } from './time-to-limit';
import { windowsPerMonth } from './normalize';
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
 * % of a window the biggest made-up session uses on a $20 plan: most of a 5-hour window,
 * and the same share of a month's limit in the longer windows. Keeping that share the
 * same means the window a session happens to be logged against doesn't move its plan
 * up or down the made-up rankings.
 */
const EXAMPLE_FULL_SESSION_PCT: Record<LimitWindow, number> = {
  '5h': 90,
  weekly: (90 * windowsPerMonth('weekly')) / windowsPerMonth('5h'),
  monthly: (90 * windowsPerMonth('monthly')) / windowsPerMonth('5h'),
};

/** Price for a made-up session on a plan with no list price here (Devin, X Premium+). */
const EXAMPLE_PRICE_WHEN_UNLISTED = 50;

/**
 * Generates plausible, clearly-fake rows for the "preview with example data"
 * toggle. Never persisted — purely client-side so the compare view has
 * something to render for first-time visitors before real logs exist.
 */
type Vendor = 'claude' | 'cursor' | 'chatgpt' | 'grok' | 'devin' | 'copilot';

function planVendor(plan: PlanId): Vendor {
  if (plan.startsWith('claude')) return 'claude';
  if (plan.startsWith('cursor')) return 'cursor';
  if (plan.startsWith('chatgpt')) return 'chatgpt';
  if (plan === 'grok_x_premium' || plan === 'supergrok') return 'grok';
  if (plan === 'devin') return 'devin';
  return 'copilot';
}

const EXAMPLE_MODELS: Record<Vendor, string[]> = {
  claude: ['Opus', 'Sonnet', 'Haiku'],
  cursor: ['Composer', 'Sonnet', 'GPT-5.1'],
  chatgpt: ['GPT-5.1', 'Codex'],
  grok: ['Grok'],
  devin: ['Sonnet', 'GPT-5.1'],
  copilot: ['GPT-5.1', 'Sonnet'],
};

const EXAMPLE_HARNESSES: Record<Vendor, Harness[]> = {
  claude: ['claude_code', 'other'],
  cursor: ['cursor'],
  chatgpt: ['codex_cli'],
  grok: ['other'],
  devin: ['devin'],
  copilot: ['other'],
};

const EXAMPLE_HARNESS_OTHER: Partial<Record<Vendor, string>> = {
  claude: 'T3 Code',
  grok: 'Grok bot',
  copilot: 'VS Code',
};

export function generateExampleData(count = 40, seed = 42, today: string = todayLocalDateString()): UsageLog[] {
  // Sessions fall in the 60 days up to today, so date filters like "Last 30 days" and
  // the Limit changes page have something to show. (They used to end on Jan 1, 2026.)
  const [ty, tm, td] = today.split('-').map(Number);
  const rand = mulberry32(seed);
  // Separate stream for the outcome/bug fields so the original fields stay the same.
  const rand2 = mulberry32(seed + 1);
  // And one for the session size, so adding it left the other fields as they were.
  const rand3 = mulberry32(seed + 2);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const rows: UsageLog[] = [];

  for (let i = 0; i < count; i++) {
    const plan = pick(EXAMPLE_PLANS);
    const planInfo = PLAN_BY_ID[plan];
    let price = planInfo.defaultPriceUsd;
    if (price == null) {
      rand(); // was a random price per session; one made-up price per plan reads better
      price = EXAMPLE_PRICE_WHEN_UNLISTED;
    }
    const limitWindow: LimitWindow = pick(LIMIT_WINDOW_IDS);
    const taskType: TaskType = pick(TASK_TYPE_IDS);
    const daysAgo = Math.floor(rand() * 60);
    const workDate = new Date(Date.UTC(ty, tm - 1, td));
    workDate.setUTCDate(workDate.getUTCDate() - daysAgo);

    // One size per session drives all its numbers, so a bigger session changes more files,
    // takes longer and uses more of the limit, as real ones do. The rand() draws stay in
    // place so the other fields come out as before.
    const size = 0.05 + 0.95 * rand3();
    const jitter = () => 0.85 + rand3() * 0.3;
    const hasFiles = rand() < 0.7;
    rand();
    const hasHours = rand() < 0.6;
    rand();
    const hasPrs = rand() < 0.4;
    rand();
    const hasLines = rand() < 0.5;
    rand();
    let filesChanged = hasFiles ? Math.round(1 + size * 40 * jitter()) : null;
    const agentHours = hasHours ? Math.round((0.5 + size * 12 * jitter()) * 100) / 100 : null;
    const prs = hasPrs ? Math.round(size * 5 * jitter()) : null;
    const linesChanged = hasLines ? Math.round(10 + size * 2000 * jitter()) : null;
    if (filesChanged === null && agentHours === null && prs === null && linesChanged === null) {
      // Guarantee the at-least-one-work-measure constraint even on unlucky rolls.
      rand();
      filesChanged = Math.round(1 + size * 40 * jitter());
    }
    // A big session uses most of a $20 plan's 5-hour window, a bit of a week and a sliver
    // of a month. Pricier plans have more room, so the same session uses less of them.
    const sessionPct = size * EXAMPLE_FULL_SESSION_PCT[limitWindow] * jitter() * Math.sqrt(20 / price);
    rand();
    const limitPct = Math.min(100, Math.max(0.01, Math.round(sessionPct * 100) / 100));

    const hitLimit = rand() < 0.6;
    let harness: Harness | null = null;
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
      limit_pct: limitPct,
      work_date: workDate.toISOString().slice(0, 10),
      note: rand() < 0.3 ? 'Example note describing the session.' : null,
      // Models and tools that each plan actually offers, so the example doesn't show a Grok
      // model on a Claude plan. pick() still makes one draw, so other fields stay the same.
      model: rand() < 0.7 ? pick(EXAMPLE_MODELS[planVendor(plan)]) : null,
      effort: rand() < 0.5 ? pick(EFFORT_LEVEL_IDS as EffortLevel[]) : null,
      harness: (harness = rand() < 0.5 ? pick(EXAMPLE_HARNESSES[planVendor(plan)]) : null),
      harness_other: harness === 'other' ? EXAMPLE_HARNESS_OTHER[planVendor(plan)] ?? null : null,
      parallel_sessions: rand() < 0.3 ? Math.round(1 + rand() * 3) : null,
      hit_limit: hitLimit,
      // The limit can't outlast its own window: at most 5 hours, a week or a month.
      time_to_limit_hours: hitLimit ? Math.round((0.1 + 0.9 * rand()) * WINDOW_MAX_HOURS[limitWindow] * 10) / 10 : null,
      retries_minutes: rand() < 0.4 ? Math.round(rand() * 60) : null,
      outcome: rand2() < 0.8 ? (OUTCOME_IDS[Math.floor(rand2() * OUTCOME_IDS.length)] as Outcome) : null,
      bug_type: taskType === 'bugfix' ? (BUG_TYPE_IDS[Math.floor(rand2() * BUG_TYPE_IDS.length)] as BugType) : null,
    });
  }

  return rows;
}
