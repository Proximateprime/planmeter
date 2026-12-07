import { HARNESS_IDS, PLAN_BY_ID, PLANS, type PlanId } from '../config/plans';
import { validateUsageLogDraft, type UsageLogDraft } from './validate';
import type { UsageLogInsert } from './types';

/**
 * The fixed text format the PlanMeter agent skill prints (skills/planmeter/SKILL.md):
 *
 *   PLANMETER v1
 *   plan: claude_max_20x
 *   price_usd: 200
 *   ...
 *
 * One `key: value` per line. This module turns that block into the same draft the
 * log form uses, and runs checks on it before anything is saved.
 */
export const AGENT_ENTRY_HEADER = 'PLANMETER v1';

/** Keys the block may contain, mapped to the form draft field they fill. */
const KEY_TO_FIELD: Record<string, keyof UsageLogDraft> = {
  plan: 'plan',
  plan_other: 'planOther',
  price_usd: 'priceUsd',
  task_type: 'taskType',
  files_changed: 'filesChanged',
  agent_hours: 'agentHours',
  prs: 'prs',
  lines_changed: 'linesChanged',
  limit_window: 'limitWindow',
  limit_pct: 'limitPct',
  work_date: 'workDate',
  note: 'note',
  model: 'model',
  effort: 'effort',
  harness: 'harness',
  harness_other: 'harnessOther',
  parallel_sessions: 'parallelSessions',
  retries_minutes: 'retriesMinutes',
  time_to_limit_hours: 'timeToLimitValue',
  outcome: 'outcome',
  bug_type: 'bugType',
};

const KNOWN_KEYS = new Set([...Object.keys(KEY_TO_FIELD), 'hit_limit']);

export interface ParsedAgentEntry {
  /** True when a PLANMETER v1 header was found. */
  found: boolean;
  draft: UsageLogDraft;
  /** Block keys that were present (normalized). */
  keys: string[];
  /** Problems with the block itself: unknown keys, unreadable values. */
  issues: string[];
}

export function emptyDraft(workDate: string): UsageLogDraft {
  return {
    plan: '',
    planOther: '',
    priceUsd: '',
    taskType: '',
    filesChanged: '',
    agentHours: '',
    prs: '',
    linesChanged: '',
    limitWindow: '',
    limitPct: '',
    workDate,
    note: '',
    model: '',
    effort: '',
    harness: '',
    harnessOther: '',
    parallelSessions: '',
    limitOutcome: '',
    timeToLimitValue: '',
    timeToLimitUnit: 'hours',
    retriesMinutes: '',
    outcome: '',
    bugType: '',
  };
}

function squash(raw: string): string {
  return raw.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9+]/g, '');
}

/** Like squash, but keeps what's in brackets ("Claude Max (20x)") and drops a trailing "plan". */
function squashKeepingBrackets(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+(plan|subscription|tier)\s*$/, '')
    .replace(/[^a-z0-9+]/g, '');
}

/** Accepts a plan id ("claude_max_20x") or its label ("Claude Max 20x"), case-insensitive. */
export function resolvePlan(raw: string): PlanId | null {
  const value = raw.trim();
  if (value === '') return null;
  if ((PLAN_BY_ID as Record<string, unknown>)[value]) return value as PlanId;
  // Brackets can name the product ("ChatGPT Plus (Codex)") or the tier ("Claude Max (20x)"),
  // so try the name both without and with what's inside them.
  const targets = Array.from(new Set([squashKeepingBrackets(value), squash(value.replace(/\s+(plan|subscription|tier)\s*$/i, ''))]));
  const labelForms = (p: (typeof PLANS)[number]) => [squash(p.id), squash(p.label), squashKeepingBrackets(p.label)];
  for (const target of targets) {
    for (const p of PLANS) {
      if (labelForms(p).includes(target)) return p.id;
    }
  }
  // Without the vendor's name: "Copilot Pro" for "GitHub Copilot Pro", "Max 20x". Only
  // when exactly one plan fits, so "Pro" alone stays unmatched.
  for (const target of targets) {
    if (target.length < 5) continue;
    const fits = PLANS.filter((p) => p.id !== 'other' && labelForms(p).some((f) => f.endsWith(target)));
    if (fits.length === 1) return fits[0].id;
  }
  return null;
}

const WINDOW_ALIASES: Record<string, string> = {
  '5h': '5h',
  '5hour': '5h',
  '5hours': '5h',
  fivehour: '5h',
  '5hr': '5h',
  '5hrs': '5h',
  session: '5h',
  currentsession: '5h',
  weekly: 'weekly',
  week: 'weekly',
  monthly: 'monthly',
  month: 'monthly',
};

/**
 * Commas in numbers: "1,250" is a thousands separator, "1,5" or "19,99" is a decimal
 * comma. Anything else is left alone so the checks flag it rather than guessing.
 */
function normalizeCommas(raw: string): string {
  return raw.replace(/\d[\d,]*(?:\.\d+)?/g, (num) => {
    if (!num.includes(',')) return num;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(num)) return num.replace(/,/g, '');
    if (/^\d+,\d{1,2}$/.test(num)) return num.replace(',', '.');
    return num;
  });
}

/** "n/a", "none", "unknown" and the like mean the agent couldn't measure it: treat as left out. */
const PLACEHOLDER_RE = /^(n\/?a|none|unknown|null|nil|tbd|not\s+(?:sure|known|applicable|logged|measured)|-+|—)\.?$/i;

/** Free-text keys whose value is kept as written; the rest get "~15%" and "12 (excl. lockfiles)" tidied. */
const TEXT_KEYS = new Set(['plan', 'plan_other', 'note', 'model', 'harness', 'harness_other']);

/** "~15%", "about 2 hrs", "486 (+420/-66)" and "2026-12-07 (today)" read as their plain value. */
function dropApproximation(raw: string): string {
  const v = raw.trim().replace(/^(?:~|≈|about\s+|approx\.?\s+|approximately\s+|roughly\s+|around\s+)\s*/i, '');
  // A bracket that names a unit or period ("90 (minutes)", "$200 (annual)") changes the number's
  // meaning, so it stays and the normal checks flag the value instead of reading it wrongly.
  const bracket = /\s*\(([^)]*)\)\s*$/.exec(v);
  // "200 (USD)": the site's own currency, so the bracket adds nothing.
  if (bracket && /^\s*(?:usd|us\$)\s*$/i.test(bracket[1])) return v.slice(0, bracket.index).trim();
  if (bracket && /\b(?:m|mins?|minutes?|h|hrs?|hours?|d|days?|weeks?|wk|months?|mo|years?|yr|annual|annually|yearly|usd|eur|gbp|cad|aud)\b|[€£]/i.test(bracket[1])) {
    return v.trim();
  }
  return v.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function stripNumber(raw: string): string {
  // Tolerate "18%", "$200", "1,250", "0,5", "200 USD" and "$200/mo" from agents.
  const withoutUnits = raw
    .trim()
    .replace(/\s*(\/\s*(mo|month)|per\s+month|a\s+month|monthly)\.?\s*$/i, '')
    .replace(/^(usd|us\$)\s*|\s*usd$/i, '');
  return normalizeCommas(withoutUnits.replace(/[%$\s]/g, ''));
}

type DurationUnit = 'minutes' | 'hours' | 'days';
const UNIT_PATTERNS: [RegExp, DurationUnit][] = [
  [/^(m|mins?|minutes?)$/i, 'minutes'],
  [/^(h|hrs?|hours?)$/i, 'hours'],
  [/^(d|days?)$/i, 'days'],
];
const MINUTES_PER: Record<DurationUnit, number> = { minutes: 1, hours: 60, days: 24 * 60 };

/**
 * Reads a duration like "90 min", "1.5h", "2 days", "1h 30m" or (for hours) "1:30" and
 * converts it to `target`. A bare number is taken as already being in `target`. Returns
 * the raw text when it can't be read, so the normal checks flag it instead of saving a
 * wrong number.
 */
export function parseDuration(raw: string, target: DurationUnit): string {
  const cleaned = normalizeCommas(raw.trim());
  const toTarget = (minutes: number) => String(Math.round((minutes / MINUTES_PER[target]) * 100) / 100); // DB keeps 2 decimals

  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) return cleaned;

  // h:mm, only where the target is hours (in minutes fields "1:30" could mean m:ss).
  const clock = /^(\d+):([0-5]\d)$/.exec(cleaned);
  if (clock && target === 'hours') return toTarget(Number(clock[1]) * 60 + Number(clock[2]));

  // One or more "<number> <unit>" parts: "90 min", "1h 30m", "1 hour and 15 minutes".
  const parts = cleaned.replace(/\band\b/gi, ' ').match(/\d+(?:\.\d+)?\s*[a-z]+\.?/gi);
  if (!parts || parts.join('').replace(/\s+/g, '') !== cleaned.replace(/\band\b/gi, '').replace(/\s+/g, '')) {
    return cleaned;
  }
  let minutes = 0;
  for (const part of parts) {
    const m = /^(\d+(?:\.\d+)?)\s*([a-z]+)\.?$/i.exec(part)!;
    const unit = UNIT_PATTERNS.find(([re]) => re.test(m[2]))?.[1];
    if (!unit) return cleaned;
    minutes += Number(m[1]) * MINUTES_PER[unit];
  }
  return toTarget(minutes);
}

const DURATION_TARGET: Partial<Record<keyof UsageLogDraft, DurationUnit>> = {
  agentHours: 'hours',
  retriesMinutes: 'minutes',
  timeToLimitValue: 'hours',
};

/** Block keys are always lowercase snake_case; anything else after a gap is chat. */
const BLOCK_KEY_RE = /^[a-z_%]+$/;

/** Finds the PLANMETER v1 block in pasted text (fences and surrounding chat are ignored). */
/** Other words for a task type, so "Bug fix" or "documentation" still reads. */
const TASK_TYPE_ALIASES: Record<string, string> = {
  bug_fix: 'bugfix',
  bug: 'bugfix',
  fix: 'bugfix',
  test: 'tests',
  testing: 'tests',
  documentation: 'docs',
  doc: 'docs',
  refactoring: 'refactor',
  new_feature: 'feature',
  features: 'feature',
  new_project: 'greenfield',
  scaffold: 'greenfield',
  ops: 'devops',
  infra: 'devops',
  ci: 'devops',
};

/** Other names for the listed tools. */
const HARNESS_ALIASES: Record<string, string> = {
  claudecode: 'claude_code',
  claude: 'claude_code',
  codex: 'codex_cli',
  codexcli: 'codex_cli',
  openai_codex: 'codex_cli',
  cursor_agent: 'cursor',
  cursor_cli: 'cursor',
  devin_ai: 'devin',
};

/** Other names agents and people use for a block key. */
const KEY_ALIASES: Record<string, string> = {
  price: 'price_usd',
  price_usd_month: 'price_usd',
  monthly_price: 'price_usd',
  task: 'task_type',
  files: 'files_changed',
  lines: 'lines_changed',
  hours: 'agent_hours',
  pull_requests: 'prs',
  prs_merged: 'prs',
  limit_percent: 'limit_pct',
  limit_used: 'limit_pct',
  percent_of_limit: 'limit_pct',
  'limit_%': 'limit_pct',
  '%_of_limit': 'limit_pct',
  window: 'limit_window',
  date: 'work_date',
  hit_the_limit: 'hit_limit',
  time_to_limit: 'time_to_limit_hours',
  retries: 'retries_minutes',
};

/** Reads an alias map without picking up Object.prototype names like "constructor". */
function alias(map: Record<string, string>, key: string): string {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : key;
}

/**
 * Undoes the markdown a chat app or agent wraps around the block when it's copied raw:
 * **bold**, `code`, # headings and table rows ("| plan | claude_pro |"). Returns null
 * for a line that is only table furniture (the header row or the |---| row).
 */
function unwrapMarkdown(raw: string): string | null {
  let line = raw.trim();
  const cells = /^\|(.*)\|$/.exec(line);
  if (cells) {
    const parts = cells[1].split('|').map((c) => c.trim());
    if (parts.every((c) => /^:?-{2,}:?$/.test(c))) return null;
    if (parts.length >= 2) {
      const [k, ...rest] = parts;
      if (/^(key|field|name)$/i.test(k.replace(/[*`]/g, ''))) return null;
      line = `${k}: ${rest.join(' | ')}`;
    }
  }
  line = line.replace(/^#{1,6}\s+/, '');
  const wholeCode = /^`([^`]+)`$/.exec(line);
  if (wholeCode) line = wholeCode[1].trim();
  // Markdown is taken off the key ("**plan**:", "`plan`:", "*plan*:", "__plan__:",
  // "**plan:**") and off a value wrapped as a whole, but left inside a value, so a
  // note like "ran `npm test`, **all** pass" is kept as the agent wrote it.
  const kv = /^([*_`]*[A-Za-z_%][A-Za-z_ %]*?[*_`]*\s*[:=][*`]*)(.*)$/.exec(line);
  if (!kv) return line.replace(/\*\*|`/g, '').replace(/^\*(?=\S)|(?<=\S)\*$/g, '').trim();
  const key = kv[1]
    .replace(/\*\*|`/g, '')
    .replace(/^(?:\*|__)/, '')
    .replace(/(?:\*|__)(\s*[:=])/, '$1')
    .replace(/([:=])\*$/, '$1');
  let value = kv[2].trim();
  const wrapped = /^(\*\*|`)(.+)\1$/.exec(value);
  if (wrapped) value = wrapped[2].trim();
  return `${key} ${value}`.trim();
}

/** 12/07/2026 or 2026/12/07 as YYYY-MM-DD, when which part is the month is clear. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Dec 6, 2026", "December 6 2026" and "6 Dec 2026" name their month, so they can't be misread. */
function monthNameDate(v: string): string | null {
  const t = v.replace(/,/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const mdy = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)? (\d{4})$/.exec(t);
  const dmy = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.? (\d{4})$/.exec(t);
  const m = mdy ? { name: mdy[1], day: mdy[2], year: mdy[3] } : dmy ? { name: dmy[2], day: dmy[1], year: dmy[3] } : null;
  if (!m) return null;
  const { name, day, year } = m;
  const month = MONTHS.indexOf(name.slice(0, 3)) + 1;
  // Only real month names: "Decimal" or "Mayday" must not pass as Dec or May.
  const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  if (month === 0 || !(name.length === 3 || full[month - 1].startsWith(name) || (name === 'sept' && month === 9))) return null;
  return `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function normalizeSlashDate(raw: string): string {
  const v = raw.trim();
  const named = monthNameDate(v);
  if (named) return named;
  const ymd = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(v);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(v);
  if (!dmy) return v;
  const [a, b] = [Number(dmy[1]), Number(dmy[2])];
  // 07/12/2026 is July 12 in the US and 7 December elsewhere, so leave it for the
  // person to fix rather than guess. 12/25/2026 or 25/12/2026 can only be one date.
  let month: number;
  let day: number;
  if (a > 12 && b <= 12) [day, month] = [a, b];
  else if (b > 12 && a <= 12) [month, day] = [a, b];
  else if (a === b) [month, day] = [a, b];
  else return v;
  return `${dmy[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Some agents print the report as JSON. Turns {"plan": "claude_pro", ...} into the
 * block's own lines, or returns null when the text holds no such object.
 */
function jsonAsBlock(text: string): string | null {
  for (const candidate of jsonCandidates(text)) {
    let obj: unknown;
    try {
      obj = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
    // limitPct, taskType and workDate read as limit_pct, task_type and work_date.
    const entries = Object.entries(obj as Record<string, unknown>).map(
      ([k, v]) => [k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(), v] as const,
    );
    if (!entries.some(([k, v]) => k === 'plan' && typeof v === 'string')) continue;
    return blockFromEntries(entries);
  }
  return null;
}

/** The contents of ```json fences first, then every balanced {...} in the text. */
function jsonCandidates(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/gi)) out.push(m[1].trim());
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;
    let depth = 0;
    let inString = false;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inString) {
        if (c === '\\') j++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        out.push(text.slice(i, j + 1));
        break;
      }
    }
  }
  return out;
}

function blockFromEntries(entries: (readonly [string, unknown])[]): string {
  const lines = entries
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
    .map(([k, v]) => `${k}: ${typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v).replace(/\n/g, ' ')}`);
  return [AGENT_ENTRY_HEADER, ...lines].join('\n');
}

export function parseAgentEntry(text: string, today: string): ParsedAgentEntry {
  const draft = emptyDraft(today);
  const keys: string[] = [];
  const issues: string[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const headerText = (l: string) => (unwrapMarkdown(l.replace(/^[>\s]+/, '')) ?? '').toUpperCase();
  const HEADER = AGENT_ENTRY_HEADER.toUpperCase();
  // Prefer a line that is just the header; "PlanMeter v1 report below:" is chat about it.
  let start = lines.findIndex((l) => /^PLANMETER V1:?\s*$/.test(headerText(l)));
  if (start === -1) start = lines.findIndex((l) => headerText(l).startsWith(HEADER));
  if (start === -1) {
    const asBlock = jsonAsBlock(text);
    return asBlock ? parseAgentEntry(asBlock, today) : { found: false, draft, keys, issues };
  }

  let sawGap = false;
  let unlistedPlan: string | null = null;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].replace(/^[>\s]+/, '').startsWith('```')) break;
    const unwrapped = unwrapMarkdown(lines[i].trim().replace(/^>\s?/, '').replace(/^[-*+]\s+/, ''));
    if (unwrapped === null) continue; // a table's header or |---| row
    const line = unwrapped;
    if (line === '') {
      if (keys.length > 0) sawGap = true;
      continue;
    }
    if (line.toUpperCase().startsWith(HEADER)) break; // a second block starts
    const match = /^([A-Za-z_ %]+?)\s*[:=]\s*(.*)$/.exec(line);
    if (!match && sawGap) break; // chat after the block, like "Logged! Let me know."
    if (!match) {
      issues.push(`Couldn't read the line "${line.slice(0, 60)}".`);
      continue;
    }
    // After a blank line, a line that isn't in the block's own key format is the
    // agent's chat ("Note: I also..."), not part of the report.
    const keyAsWritten = match[1].trim();
    if (sawGap && !(BLOCK_KEY_RE.test(keyAsWritten) && KNOWN_KEYS.has(alias(KEY_ALIASES, keyAsWritten)))) break;
    const rawKey = match[1].trim().toLowerCase().replace(/\s+/g, '_');
    const key = alias(KEY_ALIASES, rawKey);
    if (!KNOWN_KEYS.has(key)) {
      issues.push(`Ignored an unknown line: ${key}.`);
      continue;
    }
    if (PLACEHOLDER_RE.test(match[2].trim())) continue; // "prs: n/a" means not measured
    const tidied = TEXT_KEYS.has(key) ? match[2].trim() : dropApproximation(match[2]);
    if (tidied !== match[2].trim() && tidied !== '') {
      issues.push(`Read ${key.replace(/_/g, ' ')} "${match[2].trim().slice(0, 40)}" as "${tidied}". Check it's right.`);
    }
    const value = key === 'work_date' ? normalizeSlashDate(tidied) : tidied;
    if (keys.includes(key)) {
      issues.push(`"${key}" was listed twice; used the last one.`);
    } else {
      keys.push(key);
    }

    if (key === 'hit_limit') {
      const v = value.toLowerCase();
      if (['yes', 'y', 'true'].includes(v)) draft.limitOutcome = 'hit';
      else if (['no', 'n', 'false'].includes(v)) draft.limitOutcome = 'not_hit';
      else issues.push('hit_limit should be yes or no.');
      continue;
    }

    if (key === 'plan') {
      const plan = resolvePlan(value);
      const explicitOther = keys.includes('plan_other');
      if (plan) {
        draft.plan = plan;
        if (!explicitOther) draft.planOther = '';
      } else {
        // An unlisted plan name: log it as "other" with that name.
        draft.plan = 'other';
        if (!explicitOther) draft.planOther = value.slice(0, 60);
        unlistedPlan = value.slice(0, 60);
      }
      continue;
    }
    if (key === 'plan_other') {
      draft.planOther = value.slice(0, 60);
      continue;
    }

    if (key === 'limit_window') {
      const squashed = value.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(window|limit)$/, '');
      draft.limitWindow = Object.prototype.hasOwnProperty.call(WINDOW_ALIASES, squashed) ? WINDOW_ALIASES[squashed] : value;
      continue;
    }

    if (key === 'outcome') {
      const v = value.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim();
      const map: Record<string, string> = {
        done: 'done', fixed: 'done', yes: 'done', success: 'done', complete: 'done', completed: 'done', succeeded: 'done', worked: 'done',
        partial: 'partial', partly: 'partial', partially: 'partial', partially_done: 'partial', partial_success: 'partial', partly_done: 'partial',
        failed: 'failed', fail: 'failed', no: 'failed', not_fixed: 'failed', not_done: 'failed',
      };
      draft.outcome = alias(map, v.replace(/\s+/g, '_'));
      continue;
    }

    if (key === 'harness') {
      // "other (Grok bot)": Other, with the name from the bracket.
      const otherNamed = /^other\s*[(:\-–]\s*(.+?)\)?$/i.exec(value);
      if (otherNamed) {
        draft.harness = 'other';
        if (!keys.includes('harness_other')) draft.harnessOther = otherNamed[1].trim().slice(0, 60);
        continue;
      }
      const id = alias(HARNESS_ALIASES, value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
      if ((HARNESS_IDS as string[]).includes(id) || id === '') {
        draft.harness = id;
      } else {
        // A tool the form doesn't list (T3 Code, a Grok bot, Aider): Other, with its name.
        draft.harness = 'other';
        if (!keys.includes('harness_other')) draft.harnessOther = value.slice(0, 60);
      }
      continue;
    }

    const field = KEY_TO_FIELD[key];
    const numeric = ['priceUsd', 'filesChanged', 'agentHours', 'prs', 'linesChanged', 'limitPct', 'parallelSessions', 'retriesMinutes', 'timeToLimitValue'];
    const lowered = ['taskType', 'effort', 'harness', 'outcome', 'bugType'];
    let parsed = value;
    const durationTarget = DURATION_TARGET[field];
    if (durationTarget) parsed = parseDuration(value, durationTarget);
    else if (numeric.includes(field)) parsed = stripNumber(value);
    else if (lowered.includes(field)) parsed = value.toLowerCase().replace(/[\s-]+/g, '_');
    if (field === 'taskType') parsed = alias(TASK_TYPE_ALIASES, parsed);
    if (field === 'bugType') parsed = parsed.replace(/_bugs?$/, '');
    (draft[field] as string) = parsed;
  }

  // "PlanMeter v1 report as JSON:" followed by a ```json block reads nothing above.
  if (keys.length === 0) {
    const asBlock = jsonAsBlock(text);
    if (asBlock) return parseAgentEntry(asBlock, today);
  }

  if (draft.plan === 'other' && unlistedPlan) {
    issues.push(`"${unlistedPlan}" isn't one of the listed plans, so it will be logged under Other. Pick the plan on the form if it's listed.`);
  }
  // No price listed: use the plan's list price, as picking the plan on the form does.
  const listPrice = draft.plan ? PLAN_BY_ID[draft.plan as PlanId]?.defaultPriceUsd : null;
  if (draft.priceUsd.trim() === '' && listPrice != null) {
    draft.priceUsd = String(listPrice);
    issues.push(`No price was listed, so the plan's list price ($${listPrice}) is used. Change it if you pay something else.`);
  }
  // A time to the limit implies they hit it.
  if (draft.timeToLimitValue !== '' && draft.limitOutcome === '') draft.limitOutcome = 'hit';
  // Missing effort means "not logged", which the form shows as blank.
  return { found: true, draft, keys, issues };
}

export type CheckLevel = 'pass' | 'warn' | 'fail';

export interface EntryCheck {
  level: CheckLevel;
  message: string;
}


/**
 * Tests an agent's entry before it is saved: hard failures (the same rules the
 * form and database enforce) and plausibility warnings that a person should look at.
 */
export function checkAgentEntry(parsed: ParsedAgentEntry, now: Date = new Date()): EntryCheck[] {
  const checks: EntryCheck[] = [];
  if (!parsed.found) {
    return [{ level: 'fail', message: `No PlanMeter block found. It should start with a line that says ${AGENT_ENTRY_HEADER}.` }];
  }
  checks.push({ level: 'pass', message: 'PlanMeter block recognized.' });
  for (const issue of parsed.issues) checks.push({ level: 'warn', message: issue });

  const result = validateUsageLogDraft(parsed.draft, now);
  const errorCount = Object.keys(result.errors).length;
  if (errorCount === 0) {
    checks.push({ level: 'pass', message: 'Every required field is filled in and in range.' });
  } else {
    for (const [field, message] of Object.entries(result.errors)) {
      checks.push({ level: 'fail', message: `${fieldName(field)}: ${message}` });
    }
  }

  const d = parsed.draft;
  const num = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const files = num(d.filesChanged);
  const lines = num(d.linesChanged);
  const hours = num(d.agentHours);
  const pct = num(d.limitPct);
  const price = num(d.priceUsd);
  const ttl = num(d.timeToLimitValue);

  if (files !== null && lines !== null && files > 0 && lines < files) {
    checks.push({ level: 'warn', message: 'Fewer lines changed than files changed. Check the git numbers.' });
  }
  if (lines !== null && hours !== null && hours > 0 && lines / hours > 5000) {
    checks.push({ level: 'warn', message: 'Over 5,000 lines per agent hour. Generated or vendored files may be counted.' });
  }
  if (pct !== null && pct >= 100 && d.limitOutcome === 'not_hit') {
    checks.push({ level: 'warn', message: 'Used 100% of the limit but says the limit wasn\'t hit.' });
  }
  if (ttl !== null && d.limitOutcome === 'not_hit') {
    checks.push({ level: 'warn', message: "Says the limit wasn't hit but gives a time to the limit. The time won't be saved unless you pick \"I hit the limit\"." });
  }
  const plan = PLAN_BY_ID[d.plan as PlanId];
  if (plan?.defaultPriceUsd != null && price !== null && price > 0) {
    const diff = Math.abs(price - plan.defaultPriceUsd) / plan.defaultPriceUsd;
    if (diff > 0.5) {
      checks.push({ level: 'warn', message: `Price differs from the usual $${plan.defaultPriceUsd} for ${plan.label}. Fine if that's what you pay.` });
    }
  }
  if (d.taskType === 'bugfix' && (d.bugType ?? '') === '') {
    checks.push({ level: 'warn', message: 'Bugfix with no bug_type, so it won\'t count toward bug profiles.' });
  }
  if ((d.bugType ?? '') !== '' && d.taskType !== 'bugfix') {
    checks.push({ level: 'warn', message: 'bug_type is only kept for bugfix sessions, so it will be dropped.' });
  }
  if ((d.outcome ?? '') === '') {
    checks.push({ level: 'warn', message: 'No outcome listed, so it won\'t count toward which model gets things done.' });
  }
  if (d.model.trim() === '') {
    checks.push({ level: 'warn', message: 'No model listed, so this entry won\'t show in model filters.' });
  }
  return checks;
}

function fieldName(field: string): string {
  const entry = Object.entries(KEY_TO_FIELD).find(([, f]) => f === field);
  if (entry) return entry[0];
  if (field === 'limitOutcome') return 'hit_limit';
  return field;
}

/** Prints a saved entry back in the agent block format (used for examples and round-trip tests). */
export function formatAgentEntry(row: UsageLogInsert): string {
  const out: string[] = [AGENT_ENTRY_HEADER];
  const add = (key: string, value: string | number | null | undefined) => {
    if (value === null || value === undefined || value === '') return;
    out.push(`${key}: ${value}`);
  };
  add('plan', row.plan);
  add('plan_other', row.plan_other);
  add('price_usd', row.price_usd);
  add('task_type', row.task_type);
  add('model', row.model);
  add('effort', row.effort);
  add('harness', row.harness);
  add('harness_other', row.harness_other);
  add('parallel_sessions', row.parallel_sessions);
  add('files_changed', row.files_changed);
  add('lines_changed', row.lines_changed);
  add('agent_hours', row.agent_hours);
  add('prs', row.prs);
  add('retries_minutes', row.retries_minutes);
  add('limit_pct', row.limit_pct);
  add('limit_window', row.limit_window);
  if (row.hit_limit !== null) add('hit_limit', row.hit_limit ? 'yes' : 'no');
  add('time_to_limit_hours', row.time_to_limit_hours);
  add('outcome', row.outcome);
  add('bug_type', row.bug_type);
  add('work_date', row.work_date);
  add('note', row.note);
  return out.join('\n');
}

/**
 * A report sent as a link (`#/log?plan=claude_pro&task_type=feature&...`), turned back into
 * a PLANMETER block so it goes through exactly the same checks as a pasted one. Returns null
 * when the link carries no report. Unknown keys are left out.
 */
export function reportFromQuery(params: URLSearchParams): string | null {
  const lines: string[] = [];
  for (const [rawKey, rawValue] of params) {
    const key = alias(KEY_ALIASES, rawKey.trim().toLowerCase());
    if (!KNOWN_KEYS.has(key)) continue;
    const value = rawValue.replace(/[\r\n]+/g, ' ').trim();
    if (value === '') continue;
    lines.push(`${key}: ${value}`);
  }
  if (!lines.some((l) => l.startsWith('plan: '))) return null;
  return [AGENT_ENTRY_HEADER, ...lines].join('\n');
}
