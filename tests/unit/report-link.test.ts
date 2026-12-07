import { describe, expect, it } from 'vitest';
import { parseAgentEntry, reportFromQuery } from '../../src/lib/agent-entry';

describe('a report sent as a link', () => {
  it('becomes a block the paste checks read the same way', () => {
    const q = new URLSearchParams(
      'plan=claude_max_20x&price_usd=200&task_type=feature&files_changed=12&limit_pct=18&limit_window=5h&work_date=2026-12-06&note=Added%20a%20settings%20page',
    );
    const text = reportFromQuery(q)!;
    expect(text.split('\n')[0]).toBe('PLANMETER v1');
    const parsed = parseAgentEntry(text, '2026-12-07');
    expect(parsed.found).toBe(true);
    expect(parsed.draft).toMatchObject({ plan: 'claude_max_20x', priceUsd: '200', filesChanged: '12', limitWindow: '5h', note: 'Added a settings page' });
  });

  it('ignores links with no plan, unknown keys and line breaks in values', () => {
    expect(reportFromQuery(new URLSearchParams('a=1&b=2'))).toBeNull();
    expect(reportFromQuery(new URLSearchParams(''))).toBeNull();
    const text = reportFromQuery(new URLSearchParams('plan=claude_pro&evil=1&note=one%0Aplan:%20devin'))!;
    expect(text).not.toContain('evil');
    expect(text.split('\n')).toHaveLength(3);
    expect(parseAgentEntry(text, '2026-12-07').draft.plan).toBe('claude_pro');
  });
});
