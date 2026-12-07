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
model: Opus 5.5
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
      model: 'Opus 5.5',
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
