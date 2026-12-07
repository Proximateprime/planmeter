import { afterEach, describe, expect, it } from 'vitest';
import { parseAgentEntry } from '../../src/lib/agent-entry';
import { modelKey } from '../../src/lib/model-key';
import { todayLocalDateString } from '../../src/lib/local-date';
import { nowFor } from '../../src/ui/data-loader';
import type { UsageLog } from '../../src/lib/types';

const TODAY = '2026-12-07';

describe('paste parser, second look', () => {
  it('reads a JSON report that follows a chat line naming the header', () => {
    const r = parseAgentEntry('PlanMeter v1 report as JSON:\n```json\n{"plan":"claude_pro","limit_pct":5}\n```', TODAY);
    expect(r.draft.plan).toBe('claude_pro');
    expect(r.draft.limitPct).toBe('5');
  });

  it('stops at a closing fence inside a quote', () => {
    const r = parseAgentEntry('> ```\n> PLANMETER v1\n> plan: claude_pro\n> limit_pct: 5\n> ```\n> note: hi there', TODAY);
    expect(r.draft.limitPct).toBe('5');
    expect(r.draft.note).toBe('');
  });

  it('keeps reading aliased keys after a blank line', () => {
    const r = parseAgentEntry('PLANMETER v1\nplan: claude_pro\n\nprice: 20\nlimit_pct: 5', TODAY);
    expect(r.draft.priceUsd).toBe('20');
    expect(r.draft.limitPct).toBe('5');
  });

  it('still stops at chat after a blank line', () => {
    const r = parseAgentEntry('PLANMETER v1\nplan: claude_pro\nlimit_pct: 5\n\nNote: I also tidied the README.', TODAY);
    expect(r.draft.note).toBe('');
  });

  it('keeps markdown inside a note but takes it off keys and wrapped values', () => {
    const r = parseAgentEntry('PLANMETER v1\n**plan:** `claude_pro`\n*limit_pct*: 5\nnote: ran `npm test`, **all** pass*', TODAY);
    expect(r.draft.plan).toBe('claude_pro');
    expect(r.draft.limitPct).toBe('5');
    expect(r.draft.note).toBe('ran `npm test`, **all** pass*');
  });

  it('ignores Object.prototype names as keys and task types', () => {
    const r = parseAgentEntry('PLANMETER v1\nplan: claude_pro\nconstructor: x\ntask_type: constructor', TODAY);
    expect(r.issues.join(' ')).not.toMatch(/native code/);
    expect(r.draft.taskType).toBe('constructor');
  });

  it('finds the JSON object after braces in chat, and reads camelCase keys', () => {
    const r = parseAgentEntry('I edited {config} today.\n{"plan":"claude_pro","limitPct":5,"taskType":"bugfix"}', TODAY);
    expect(r.found).toBe(true);
    expect(r.draft.limitPct).toBe('5');
    expect(r.draft.taskType).toBe('bugfix');
  });
});

describe('modelKey, second look', () => {
  it('drops short and dashed release dates', () => {
    expect(modelKey('grok-4-0709')).toBe('grok 4');
    expect(modelKey('o3-mini-2025-01-31')).toBe('o3 mini');
    expect(modelKey('gpt-4-1106-preview')).toBe('gpt 4 preview');
  });

  it('keeps the vendor when only a version or a product word would be left', () => {
    expect(modelKey('Claude 4')).toBe('claude 4');
    expect(modelKey('OpenAI 4')).toBe('openai 4');
    expect(modelKey('Claude Code')).toBe('claude code');
    expect(modelKey('Claude Sonnet 4.5')).toBe(modelKey('claude-sonnet-4-5'));
  });
});

describe('nowFor in far-east time zones', () => {
  const original = process.env.TZ;
  afterEach(() => {
    process.env.TZ = original;
  });

  it('lands on the newest example date in Auckland', () => {
    process.env.TZ = 'Pacific/Auckland';
    const logs = [{ work_date: '2026-12-06' }, { work_date: '2026-11-20' }] as UsageLog[];
    expect(todayLocalDateString(nowFor(logs, true))).toBe('2026-12-06');
  });
});

describe('harness names in a pasted report', () => {
  it('reads common spellings of listed tools', () => {
    expect(parseAgentEntry('PLANMETER v1\nplan: claude_pro\nharness: Claude Code', TODAY).draft.harness).toBe('claude_code');
    expect(parseAgentEntry('PLANMETER v1\nplan: claude_pro\nharness: codex', TODAY).draft.harness).toBe('codex_cli');
  });

  it('logs an unlisted tool as Other with its name', () => {
    const r = parseAgentEntry('PLANMETER v1\nplan: supergrok\nharness: T3 Code', TODAY);
    expect(r.draft.harness).toBe('other');
    expect(r.draft.harnessOther).toBe('T3 Code');
  });

  it('keeps an explicit harness_other', () => {
    const r = parseAgentEntry('PLANMETER v1\nplan: supergrok\nharness_other: Grok bot\nharness: T3 Code', TODAY);
    expect(r.draft.harnessOther).toBe('Grok bot');
  });
});
