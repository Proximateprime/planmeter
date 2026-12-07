import { describe, expect, it } from 'vitest';
import { filterToMyPlans } from '../../src/lib/filters';

describe('My plans only', () => {
  const logs = [
    { id: 1, plan: 'claude_pro' as const, plan_other: null },
    { id: 2, plan: 'devin' as const, plan_other: null },
    { id: 3, plan: 'other' as const, plan_other: 'Windsurf' },
    { id: 4, plan: 'other' as const, plan_other: ' my team plan ' },
  ];
  it('keeps listed plans by id and custom plans by name, ignoring case', () => {
    const mine = [{ plan: 'claude_pro' as const }, { plan: 'other' as const, plan_other: 'My Team Plan' }];
    expect(filterToMyPlans(logs, mine).map((l) => l.id)).toEqual([1, 4]);
  });
  it('keeps no Other rows when none of mine are Other', () => {
    expect(filterToMyPlans(logs, [{ plan: 'devin' as const }]).map((l) => l.id)).toEqual([2]);
  });
});
