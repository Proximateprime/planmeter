import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatTimeToLimit } from '../../src/lib/time-to-limit';

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('short times to the limit', () => {
  it('shows minutes under six minutes instead of 0h', () => {
    expect(formatTimeToLimit(0.04)).toBe('2m');
    expect(formatTimeToLimit(0.001)).toBe('1m');
    expect(formatTimeToLimit(0.5)).toBe('0.5h');
  });
});

describe('copy that points people the right way', () => {
  it('the footer button is called Feedback, as the privacy page says', () => {
    expect(src('src/main.ts')).toContain('>Feedback</button>');
    expect(src('src/ui/privacy.ts')).toContain('"Feedback" at the bottom of every page');
  });
  it('compare uses the same control name as the other pages', () => {
    expect(src('src/ui/compare.ts')).toContain('<label for="filter-measure">Work measure</label>');
  });
});

describe('usage meter tips', () => {
  it('has a tip for Claude and ChatGPT plans only, never a guess for others', async () => {
    const { USAGE_METER_TIPS } = await import('../../src/config/plans');
    expect(USAGE_METER_TIPS.claude_max_20x).toContain('Settings, then Usage');
    expect(USAGE_METER_TIPS.chatgpt_plus).toContain('/status');
    expect(USAGE_METER_TIPS.cursor_pro).toBeUndefined();
  });
});
