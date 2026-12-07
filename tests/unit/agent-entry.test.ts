import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANS } from '../../src/config/plans';
import { checkAgentEntry, formatAgentEntry, parseAgentEntry, resolvePlan } from '../../src/lib/agent-entry';
import { validateUsageLogDraft } from '../../src/lib/validate';

const NOW = new Date('2026-12-06T15:00:00Z');
const TODAY = '2026-12-06';
const SKILL = readFileSync(new URL('../../skills/planmeter/SKILL.md', import.meta.url), 'utf8');

const SAMPLE = `Here's your PlanMeter report:

\`\`\`
PLANMETER v1
plan: Claude Max 20x
price_usd: $200
task_type: bugfix
bug_type: auth
outcome: fixed
model: Sonnet 4.5
harness: other
harness_other: Grok bot
files_changed: 3
lines_changed: 1,240
agent_hours: 1.5h
limit_pct: 18%
limit_window: 5-hour
hit_limit: no
work_date: 2026-12-06
note: Fixed a sign-in redirect
\`\`\`

Paste this into PlanMeter.`;

describe('parseAgentEntry', () => {
  it('reads a block wrapped in chat text and a code fence, tolerating units and labels', () => {
    const parsed = parseAgentEntry(SAMPLE, TODAY);
    expect(parsed.found).toBe(true);
    expect(parsed.issues).toEqual([]);
    expect(parsed.draft).toMatchObject({
      plan: 'claude_max_20x',
      priceUsd: '200',
      taskType: 'bugfix',
      bugType: 'auth',
      outcome: 'done',
      model: 'Sonnet 4.5',
      harness: 'other',
      harnessOther: 'Grok bot',
      filesChanged: '3',
      linesChanged: '1240',
      agentHours: '1.5',
      limitPct: '18',
      limitWindow: '5h',
      limitOutcome: 'not_hit',
      workDate: '2026-12-06',
      note: 'Fixed a sign-in redirect',
    });
    const result = validateUsageLogDraft(parsed.draft, NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.outcome).toBe('done');
    expect(result.value?.bug_type).toBe('auth');
  });

  it('reports a missing header', () => {
    const parsed = parseAgentEntry('plan: claude_pro', TODAY);
    expect(parsed.found).toBe(false);
    expect(checkAgentEntry(parsed, NOW)[0].level).toBe('fail');
  });

  it('logs an unlisted plan as other with its name', () => {
    const parsed = parseAgentEntry('PLANMETER v1\nplan: Windsurf Pro', TODAY);
    expect(parsed.draft.plan).toBe('other');
    expect(parsed.draft.planOther).toBe('Windsurf Pro');
  });

  it('flags unknown keys and a time to the limit implies hitting it', () => {
    const parsed = parseAgentEntry('PLANMETER v1\nplan: claude_pro\nmood: great\ntime_to_limit_hours: 3', TODAY);
    expect(parsed.issues.some((i) => i.includes('mood'))).toBe(true);
    expect(parsed.draft.limitOutcome).toBe('hit');
  });
});

describe('checkAgentEntry', () => {
  it('passes a clean report', () => {
    const checks = checkAgentEntry(parseAgentEntry(SAMPLE, TODAY), NOW);
    expect(checks.filter((c) => c.level === 'fail')).toEqual([]);
    expect(checks.some((c) => c.message.startsWith('Every required field'))).toBe(true);
  });

  it('fails missing required fields and warns on implausible numbers', () => {
    const text = 'PLANMETER v1\nplan: claude_pro\nprice_usd: 20\ntask_type: feature\nfiles_changed: 50\nlines_changed: 10\nlimit_pct: 100\nlimit_window: 5h\nhit_limit: no\ntime_to_limit_hours: 9';
    const checks = checkAgentEntry(parseAgentEntry(text, TODAY), NOW);
    const msgs = checks.map((c) => `${c.level}:${c.message}`);
    expect(msgs.some((m) => m.startsWith('warn:Fewer lines'))).toBe(true);
    expect(msgs.some((m) => m.startsWith('warn:Used 100%'))).toBe(true);
    expect(msgs.some((m) => m.startsWith('warn:No outcome'))).toBe(true);
  });

  it('reads "$200 (USD)" as 200 but keeps another currency for the checks', () => {
    const usd = parseAgentEntry(SAMPLE.replace('price_usd: $200', 'price_usd: $200 (USD)'), TODAY);
    expect(usd.draft.priceUsd).toBe('200');
    expect(checkAgentEntry(usd, NOW).filter((c) => c.level === 'fail')).toEqual([]);
    const eur = parseAgentEntry(SAMPLE.replace('price_usd: $200', 'price_usd: 200 (EUR)'), TODAY);
    expect(checkAgentEntry(eur, NOW).some((c) => c.level === 'fail' && c.message.startsWith('price_usd'))).toBe(true);
  });

  it('rejects a bad outcome value', () => {
    const text = SAMPLE.replace('outcome: fixed', 'outcome: maybe');
    const checks = checkAgentEntry(parseAgentEntry(text, TODAY), NOW);
    expect(checks.some((c) => c.level === 'fail' && c.message.startsWith('outcome'))).toBe(true);
  });
});

describe('round trip and the skill file', () => {
  it('formats a saved entry back into a block that parses to the same row', () => {
    const first = validateUsageLogDraft(parseAgentEntry(SAMPLE, TODAY).draft, NOW).value!;
    const again = validateUsageLogDraft(parseAgentEntry(formatAgentEntry(first), TODAY).draft, NOW).value!;
    expect(again).toEqual(first);
  });

  it("the skill's own example block passes every hard check", () => {
    const parsed = parseAgentEntry(SKILL, TODAY);
    expect(parsed.found).toBe(true);
    expect(parsed.issues).toEqual([]);
    expect(checkAgentEntry(parsed, NOW).filter((c) => c.level === 'fail')).toEqual([]);
  });

  it('the skill lists every plan id the site knows, with matching default prices', () => {
    for (const p of PLANS) {
      const price = p.defaultPriceUsd === null ? 'ask the user' : String(p.defaultPriceUsd);
      expect(SKILL).toMatch(new RegExp(`\\| ${p.id} \\| [^|]+ \\| ${price} \\|`));
    }
  });

  it('resolves plan ids and labels', () => {
    expect(resolvePlan('cursor_pro_plus')).toBe('cursor_pro_plus');
    expect(resolvePlan('Cursor Pro+')).toBe('cursor_pro_plus');
    expect(resolvePlan('chatgpt pro')).toBe('chatgpt_pro');
    expect(resolvePlan('nope')).toBeNull();
  });

  it("doesn't take built-in object names for plans", () => {
    expect(resolvePlan('constructor')).toBeNull();
    expect(resolvePlan('toString')).toBeNull();
    expect(resolvePlan('__proto__')).toBeNull();
  });
});

describe('reports copied with markdown or in other shapes', () => {
  const TODAY = '2026-12-07';

  it('reads a block with **bold** keys and `code` values', () => {
    const p = parseAgentEntry(
      '**PLANMETER v1**\n**plan:** Claude Max 20x\n**price_usd:** $200\n**task_type:** Bug fix\n**files_changed:** 3\n**limit_pct:** 12%\n**limit_window:** 5 hours\n**work_date:** 2026-12-07\n**model:** `Sonnet 4.5`',
      TODAY,
    );
    expect(p.found).toBe(true);
    expect(p.draft).toMatchObject({ plan: 'claude_max_20x', priceUsd: '200', taskType: 'bugfix', filesChanged: '3', limitPct: '12', limitWindow: '5h', model: 'Sonnet 4.5' });
    expect(p.issues).toEqual([]);
  });

  it('reads a markdown table and skips its header rows', () => {
    const p = parseAgentEntry(
      '## PLANMETER v1\n| key | value |\n|---|---|\n| plan | supergrok |\n| price_usd | 30 |\n| task_type | docs |\n| agent_hours | 1h 15m |\n| limit_pct | 4 |\n| limit_window | monthly |\n| work_date | 2026-12-07 |',
      TODAY,
    );
    expect(p.draft).toMatchObject({ plan: 'supergrok', priceUsd: '30', taskType: 'docs', agentHours: '1.25', limitPct: '4', limitWindow: 'monthly' });
    expect(p.issues).toEqual([]);
  });

  it('reads a JSON report', () => {
    const p = parseAgentEntry(
      'Here you go:\n```json\n{"plan":"claude_max_5x","price_usd":100,"task_type":"refactor","files_changed":7,"limit_pct":15,"limit_window":"5h","work_date":"2026-12-07","hit_limit":false}\n```',
      TODAY,
    );
    expect(p.found).toBe(true);
    expect(p.draft).toMatchObject({ plan: 'claude_max_5x', filesChanged: '7', limitWindow: '5h', limitOutcome: 'not_hit' });
  });

  it('reads common other names for keys', () => {
    const p = parseAgentEntry('PLANMETER v1\nPlan: claude_pro\nPrice: 20\nTask: feature\nFiles: 4\nLimit %: 30\nWindow: weekly\nDate: 2026-12-06', TODAY);
    expect(p.draft).toMatchObject({ priceUsd: '20', taskType: 'feature', filesChanged: '4', limitPct: '30', limitWindow: 'weekly', workDate: '2026-12-06' });
    expect(p.issues).toEqual([]);
  });

  it('reads a slash date only when the month is clear', () => {
    const at = (d: string) => parseAgentEntry(`PLANMETER v1\nwork_date: ${d}`, TODAY).draft.workDate;
    expect(at('12/05/2026')).toBe('12/05/2026'); // May 12 or December 5: left for the person
    expect(at('11/25/2026')).toBe('2026-11-25');
    expect(at('25/11/2026')).toBe('2026-11-25');
    expect(at('2026/11/25')).toBe('2026-11-25');
  });

  it('keeps underscores and single stars inside a note', () => {
    const p = parseAgentEntry('PLANMETER v1\n*plan*: claude_pro\nnote: Fixed the __init__ bug in a *small* module', TODAY);
    expect(p.draft.plan).toBe('claude_pro');
    expect(p.draft.note).toBe('Fixed the __init__ bug in a *small* module');
  });
});

describe('second review fixes', () => {
  it('keeps the tier when it is in brackets, and ignores a trailing "plan"', () => {
    expect(resolvePlan('Claude Max (20x)')).toBe('claude_max_20x');
    expect(resolvePlan('Claude Max (5x)')).toBe('claude_max_5x');
    expect(resolvePlan('Claude Pro plan')).toBe('claude_pro');
    expect(resolvePlan('Max 5x plan')).toBe('claude_max_5x');
    expect(resolvePlan('ChatGPT Plus (Codex)')).toBe('chatgpt_plus');
    expect(resolvePlan('ChatGPT Pro')).toBe('chatgpt_pro');
    expect(resolvePlan('Pro')).toBeNull();
  });

  it('treats a built-in object name as an unknown value, not a crash', () => {
    const block = (extra: string) =>
      `PLANMETER v1\nplan: claude_pro\nprice_usd: 20\ntask_type: feature\nfiles_changed: 3\nlimit_pct: 10\nlimit_window: weekly\nwork_date: ${TODAY}\n${extra}`;
    for (const extra of ['outcome: constructor', 'limit_window: toString']) {
      const parsed = parseAgentEntry(block(extra), TODAY);
      expect(() => checkAgentEntry(parsed, NOW)).not.toThrow();
      expect(validateUsageLogDraft(parsed.draft, NOW).valid).toBe(false);
    }
  });

  it('warns when the limit was not hit but a time to the limit is given', () => {
    const text = `PLANMETER v1\nplan: claude_pro\nprice_usd: 20\ntask_type: feature\nfiles_changed: 3\nlimit_pct: 10\nlimit_window: weekly\nhit_limit: no\ntime_to_limit_hours: 3\nwork_date: ${TODAY}`;
    const checks = checkAgentEntry(parseAgentEntry(text, TODAY), NOW);
    expect(checks.some((c) => c.level === 'warn' && /wasn't hit but gives a time/.test(c.message))).toBe(true);
  });
});

describe('price with units', () => {
  it.each(['200 USD', '$200/mo', '$200 / month', 'USD 200', '$200 per month', '200 USD/month'])('reads %s as 200', (price) => {
    const text = `PLANMETER v1\nplan: claude_max_20x\nprice_usd: ${price}\ntask_type: feature\nfiles_changed: 3\nlimit_pct: 10\nlimit_window: 5h\nwork_date: ${TODAY}`;
    expect(parseAgentEntry(text, TODAY).draft.priceUsd).toBe('200');
  });
});

describe('month-name dates and a missing price', () => {
  const base = (date: string) =>
    `PLANMETER v1\nplan: claude_pro\nprice_usd: 20\ntask_type: feature\nfiles_changed: 3\nlimit_pct: 10\nlimit_window: weekly\nwork_date: ${date}`;

  it.each(['Dec 6, 2026', 'December 6 2026', '6 Dec 2026', 'Dec. 6th, 2026', 'dec 06 2026'])('reads %s as 2026-12-06', (date) => {
    expect(parseAgentEntry(base(date), TODAY).draft.workDate).toBe('2026-12-06');
  });

  it('does not read a made-up month name as a date', () => {
    expect(parseAgentEntry(base('Decimal 6 2026'), TODAY).draft.workDate).not.toBe('2026-12-06');
  });

  it('fills the plan list price when no price is given, with a warning', () => {
    const text = `PLANMETER v1\nplan: supergrok\ntask_type: docs\nfiles_changed: 2\nlimit_pct: 4\nlimit_window: monthly\nwork_date: ${TODAY}`;
    const parsed = parseAgentEntry(text, TODAY);
    expect(parsed.draft.priceUsd).toBe('30');
    const checks = checkAgentEntry(parsed, NOW);
    expect(checks.some((c) => c.level === 'fail')).toBe(false);
    expect(checks.some((c) => c.level === 'warn' && c.message.includes('list price ($30)'))).toBe(true);
  });

  it('keeps a price the agent gave', () => {
    const text = `PLANMETER v1\nplan: supergrok\nprice_usd: 25\ntask_type: docs\nfiles_changed: 2\nlimit_pct: 4\nlimit_window: monthly\nwork_date: ${TODAY}`;
    expect(parseAgentEntry(text, TODAY).draft.priceUsd).toBe('25');
  });
});

describe('what agents really write', () => {
  const head = `PLANMETER v1\nplan: claude_pro\nprice_usd: 20\nfiles_changed: 3\nlimit_window: 5h\nwork_date: ${TODAY}\n`;

  it('treats n/a, none and unknown as left out', () => {
    const p = parseAgentEntry(`${head}task_type: docs\nlimit_pct: 10\nprs: n/a\nbug_type: none\nmodel: unknown\nharness: N/A\ntime_to_limit_hours: n/a`, TODAY);
    expect(p.draft).toMatchObject({ prs: '', bugType: '', model: '', harness: '', timeToLimitValue: '', limitOutcome: '' });
    expect(checkAgentEntry(p, NOW).some((c) => c.level === 'fail')).toBe(false);
  });

  it('reads approximations and bracketed asides as the plain value', () => {
    const p = parseAgentEntry(
      `PLANMETER v1\nplan: claude_pro\nprice_usd: 20\ntask_type: feature\nfiles_changed: 12 (excluding lockfiles)\nlines_changed: 486 (+420/-66)\nagent_hours: ~2 hrs\nlimit_pct: ~15%\nlimit_window: weekly (resets Monday)\nwork_date: ${TODAY} (today)`,
      TODAY,
    );
    expect(p.draft).toMatchObject({ filesChanged: '12', linesChanged: '486', agentHours: '2', limitPct: '15', limitWindow: 'weekly', workDate: TODAY });
    expect(p.issues).toContain('Read limit pct "~15%" as "15%". Check it\'s right.');
  });

  it.each(['5-hr', '5 hrs', 'session', 'Current session'])('reads limit_window %s as 5h', (w) => {
    expect(parseAgentEntry(`PLANMETER v1\nlimit_window: ${w}`, TODAY).draft.limitWindow).toBe('5h');
  });

  it.each([
    ['completed', 'done'],
    ['Done ✅', 'done'],
    ['partially done', 'partial'],
    ['partial success', 'partial'],
  ])('reads outcome %s as %s', (raw, want) => {
    expect(parseAgentEntry(`PLANMETER v1\noutcome: ${raw}`, TODAY).draft.outcome).toBe(want);
  });

  it('reads bug_type "logic bug" as logic', () => {
    expect(parseAgentEntry('PLANMETER v1\ntask_type: bugfix\nbug_type: logic bug', TODAY).draft.bugType).toBe('logic');
  });

  it('keeps free text as written', () => {
    const p = parseAgentEntry('PLANMETER v1\nnote: Added a parser (with tests)\nmodel: ~Sonnet', TODAY);
    expect(p.draft.note).toBe('Added a parser (with tests)');
    expect(p.draft.model).toBe('~Sonnet');
  });
});

describe('brackets that change the meaning', () => {
  it.each([
    ['agent_hours', '90 (minutes)'],
    ['time_to_limit_hours', '2 (days)'],
    ['price_usd', '$200 (annual)'],
  ])('keeps %s "%s" so the checks flag it', (key, raw) => {
    const p = parseAgentEntry(`PLANMETER v1\nplan: claude_pro\n${key}: ${raw}`, TODAY);
    const field = { agent_hours: 'agentHours', time_to_limit_hours: 'timeToLimitValue', price_usd: 'priceUsd' }[key] as 'agentHours';
    expect(p.draft[field]).not.toMatch(/^\d+(\.\d+)?$/);
  });

  it('reads harness "other (Grok bot)" with the tool name', () => {
    const p = parseAgentEntry('PLANMETER v1\nharness: other (Grok bot)', TODAY);
    expect(p.draft).toMatchObject({ harness: 'other', harnessOther: 'Grok bot' });
  });

  it('still drops a plain aside', () => {
    expect(parseAgentEntry('PLANMETER v1\nfiles_changed: 12 (excluding lockfiles)', TODAY).draft.filesChanged).toBe('12');
  });
});
