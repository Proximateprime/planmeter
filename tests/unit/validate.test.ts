import { todayLocalDateString } from '../../src/lib/local-date';
import { describe, expect, it } from 'vitest';
import {
  isHoneypotTriggered,
  isLocalRateLimited,
  isSubmittedTooFast,
  maxAllowedWorkDate,
  validateUsageLogDraft,
  type UsageLogDraft,
} from '../../src/lib/validate';

const NOW = new Date('2026-06-15T12:00:00Z');

function baseDraft(overrides: Partial<UsageLogDraft> = {}): UsageLogDraft {
  return {
    plan: 'claude_pro',
    planOther: '',
    priceUsd: '20',
    taskType: 'feature',
    filesChanged: '5',
    agentHours: '',
    prs: '',
    linesChanged: '',
    limitWindow: 'monthly',
    limitPct: '25',
    workDate: '2026-06-14',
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
    ...overrides,
  };
}

describe('validateUsageLogDraft', () => {
  it('accepts a well-formed draft', () => {
    const result = validateUsageLogDraft(baseDraft(), NOW);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual({});
    expect(result.value).not.toBeNull();
  });

  it('requires at least one work measure', () => {
    const result = validateUsageLogDraft(
      baseDraft({ filesChanged: '', agentHours: '', prs: '', linesChanged: '' }),
      NOW,
    );
    expect(result.valid).toBe(false);
    expect(result.errors.filesChanged).toBeTruthy();
  });

  it('accepts when only agent hours is provided as the work measure', () => {
    const result = validateUsageLogDraft(
      baseDraft({ filesChanged: '', agentHours: '2.5', prs: '', linesChanged: '' }),
      NOW,
    );
    expect(result.valid).toBe(true);
  });

  it('rejects a future work date', () => {
    const result = validateUsageLogDraft(baseDraft({ workDate: '2026-06-25' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.workDate).toBeTruthy();
  });

  it('rejects a work date before 2024-01-01', () => {
    const result = validateUsageLogDraft(baseDraft({ workDate: '2023-12-31' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.workDate).toBeTruthy();
  });

  it('allows today but not tomorrow in the local time zone', () => {
    const today = todayLocalDateString(NOW);
    expect(validateUsageLogDraft(baseDraft({ workDate: today }), NOW).valid).toBe(true);
    const next = new Date(`${today}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const tomorrow = next.toISOString().slice(0, 10);
    expect(validateUsageLogDraft(baseDraft({ workDate: tomorrow }), NOW).errors.workDate).toBe("Date can't be in the future.");
  });

  it('rejects limit_pct of 0', () => {
    const result = validateUsageLogDraft(baseDraft({ limitPct: '0' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.limitPct).toBeTruthy();
  });

  it('rejects limit_pct above 100', () => {
    const result = validateUsageLogDraft(baseDraft({ limitPct: '101' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.limitPct).toBeTruthy();
  });

  it('accepts limit_pct of exactly 100', () => {
    const result = validateUsageLogDraft(baseDraft({ limitPct: '100' }), NOW);
    expect(result.valid).toBe(true);
  });

  it('rejects a note over 500 characters', () => {
    const result = validateUsageLogDraft(baseDraft({ note: 'x'.repeat(501) }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.note).toBeTruthy();
  });

  it('accepts a note of exactly 500 characters', () => {
    const result = validateUsageLogDraft(baseDraft({ note: 'x'.repeat(500) }), NOW);
    expect(result.valid).toBe(true);
  });

  it('requires plan_other text when plan is "other"', () => {
    const result = validateUsageLogDraft(baseDraft({ plan: 'other', planOther: '' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.planOther).toBeTruthy();
  });

  it('accepts plan "other" when plan_other text is provided', () => {
    const result = validateUsageLogDraft(baseDraft({ plan: 'other', planOther: 'MyCustomTool' }), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.plan_other).toBe('MyCustomTool');
  });

  it('rejects plan_other text over 60 characters', () => {
    const result = validateUsageLogDraft(baseDraft({ plan: 'other', planOther: 'x'.repeat(61) }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.planOther).toBeTruthy();
  });

  it('rejects an unknown plan id', () => {
    const result = validateUsageLogDraft(baseDraft({ plan: 'not_a_real_plan' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.plan).toBeTruthy();
  });

  it('rejects price above 2000', () => {
    const result = validateUsageLogDraft(baseDraft({ priceUsd: '2001' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.priceUsd).toBeTruthy();
  });

  it('rejects negative price', () => {
    const result = validateUsageLogDraft(baseDraft({ priceUsd: '-1' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.priceUsd).toBeTruthy();
  });

  it('accepts price of 0 (excluded from per-dollar stats downstream, but still a valid log)', () => {
    const result = validateUsageLogDraft(baseDraft({ priceUsd: '0' }), NOW);
    expect(result.valid).toBe(true);
  });

  it('rejects files_changed above 5000', () => {
    const result = validateUsageLogDraft(baseDraft({ filesChanged: '5001' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.filesChanged).toBeTruthy();
  });

  it('rejects a non-integer files_changed', () => {
    const result = validateUsageLogDraft(baseDraft({ filesChanged: '5.5' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.filesChanged).toBeTruthy();
  });

  it('rejects agent_hours above 168', () => {
    const result = validateUsageLogDraft(baseDraft({ filesChanged: '', agentHours: '169' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.agentHours).toBeTruthy();
  });

  it('rejects prs above 200', () => {
    const result = validateUsageLogDraft(baseDraft({ filesChanged: '', prs: '201' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.prs).toBeTruthy();
  });

  it('rejects lines_changed above 500000', () => {
    const result = validateUsageLogDraft(baseDraft({ filesChanged: '', linesChanged: '500001' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.linesChanged).toBeTruthy();
  });

  it('rejects an unknown task type', () => {
    const result = validateUsageLogDraft(baseDraft({ taskType: 'invalid' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.taskType).toBeTruthy();
  });

  it('rejects an unknown limit window', () => {
    const result = validateUsageLogDraft(baseDraft({ limitWindow: 'daily' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.limitWindow).toBeTruthy();
  });

  it('accepts a draft with all optional detail fields empty', () => {
    const result = validateUsageLogDraft(baseDraft(), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.model).toBeNull();
    expect(result.value?.effort).toBeNull();
    expect(result.value?.harness).toBeNull();
    expect(result.value?.parallel_sessions).toBeNull();
    expect(result.value?.hit_limit).toBeNull();
    expect(result.value?.time_to_limit_hours).toBeNull();
    expect(result.value?.retries_minutes).toBeNull();
  });

  it('rejects a model name over 60 characters', () => {
    const result = validateUsageLogDraft(baseDraft({ model: 'x'.repeat(61) }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.model).toBeTruthy();
  });

  it('accepts and passes through a valid model name', () => {
    const result = validateUsageLogDraft(baseDraft({ model: 'Sonnet 4.5' }), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.model).toBe('Sonnet 4.5');
  });

  it('rejects an invalid effort level', () => {
    const result = validateUsageLogDraft(baseDraft({ effort: 'extreme' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.effort).toBeTruthy();
  });

  it('accepts a valid effort level', () => {
    const result = validateUsageLogDraft(baseDraft({ effort: 'max' }), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.effort).toBe('max');
  });

  it('rejects an invalid harness', () => {
    const result = validateUsageLogDraft(baseDraft({ harness: 'not_a_tool' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.harness).toBeTruthy();
  });

  it('rejects parallel_sessions outside 1-20', () => {
    expect(validateUsageLogDraft(baseDraft({ parallelSessions: '0' }), NOW).valid).toBe(false);
    expect(validateUsageLogDraft(baseDraft({ parallelSessions: '21' }), NOW).valid).toBe(false);
  });

  it('accepts a valid parallel_sessions count', () => {
    const result = validateUsageLogDraft(baseDraft({ parallelSessions: '3' }), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.parallel_sessions).toBe(3);
  });

  it('requires a time-to-limit amount when limitOutcome is "hit"', () => {
    const result = validateUsageLogDraft(baseDraft({ limitOutcome: 'hit', timeToLimitValue: '' }), NOW);
    expect(result.valid).toBe(false);
    expect(result.errors.timeToLimitValue).toBeTruthy();
  });

  it('normalizes a days-based time-to-limit to hours and sets hit_limit true', () => {
    const result = validateUsageLogDraft(
      baseDraft({ limitOutcome: 'hit', timeToLimitValue: '2', timeToLimitUnit: 'days' }),
      NOW,
    );
    expect(result.valid).toBe(true);
    expect(result.value?.hit_limit).toBe(true);
    expect(result.value?.time_to_limit_hours).toBe(48);
  });

  it('sets hit_limit false and no time-to-limit when the user says they did not hit the limit', () => {
    const result = validateUsageLogDraft(baseDraft({ limitOutcome: 'not_hit' }), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.hit_limit).toBe(false);
    expect(result.value?.time_to_limit_hours).toBeNull();
  });

  it('rejects retries_minutes outside 0-600', () => {
    expect(validateUsageLogDraft(baseDraft({ retriesMinutes: '-1' }), NOW).valid).toBe(false);
    expect(validateUsageLogDraft(baseDraft({ retriesMinutes: '601' }), NOW).valid).toBe(false);
  });

  it('accepts a valid retries_minutes value', () => {
    const result = validateUsageLogDraft(baseDraft({ retriesMinutes: '15' }), NOW);
    expect(result.valid).toBe(true);
    expect(result.value?.retries_minutes).toBe(15);
  });
});

describe('maxAllowedWorkDate', () => {
  it('is UTC today + 1 day', () => {
    expect(maxAllowedWorkDate(new Date('2026-01-31T23:00:00Z'))).toBe('2026-02-01');
  });
});

describe('honeypot and timing checks', () => {
  it('flags a filled honeypot field', () => {
    expect(isHoneypotTriggered('I am a bot')).toBe(true);
  });

  it('does not flag an empty honeypot field', () => {
    expect(isHoneypotTriggered('')).toBe(false);
  });

  it('does not flag a whitespace-only honeypot field', () => {
    expect(isHoneypotTriggered('   ')).toBe(false);
  });

  it('rejects submissions faster than the minimum time on form', () => {
    expect(isSubmittedTooFast(1000, 1500)).toBe(true);
  });

  it('accepts submissions after the minimum time on form', () => {
    expect(isSubmittedTooFast(1000, 5000)).toBe(false);
  });
});

describe('isLocalRateLimited', () => {
  it('allows submission when under the hourly cap', () => {
    const now = 1_000_000;
    const timestamps = [now - 1000, now - 2000];
    expect(isLocalRateLimited(timestamps, now)).toBe(false);
  });

  it('blocks submission at the hourly cap', () => {
    const now = 1_000_000;
    const timestamps = [now - 1, now - 2, now - 3, now - 4, now - 5];
    expect(isLocalRateLimited(timestamps, now)).toBe(true);
  });

  it('ignores timestamps older than an hour', () => {
    const now = 10_000_000;
    const timestamps = [now - 61 * 60 * 1000, now - 62 * 60 * 1000, now - 63 * 60 * 1000, now - 64 * 60 * 1000, now - 65 * 60 * 1000];
    expect(isLocalRateLimited(timestamps, now)).toBe(false);
  });
});

describe('harness_other, second look', () => {
  it('drops a tool name typed under Other once a listed tool is picked', () => {
    const r = validateUsageLogDraft(baseDraft({ harness: 'claude_code', harnessOther: 'Aider' }), NOW);
    expect(r.value?.harness_other).toBeNull();
  });

  it('keeps it with Other', () => {
    const r = validateUsageLogDraft(baseDraft({ harness: 'other', harnessOther: 'Aider' }), NOW);
    expect(r.value?.harness_other).toBe('Aider');
  });
});

describe('bug type', () => {
  it('is kept on a bugfix session', () => {
    const r = validateUsageLogDraft(baseDraft({ taskType: 'bugfix', bugType: 'ui' }), NOW);
    expect(r.value?.bug_type).toBe('ui');
  });

  it('is dropped when the task is no longer a bugfix, so the database does not refuse the save', () => {
    const r = validateUsageLogDraft(baseDraft({ taskType: 'feature', bugType: 'ui' }), NOW);
    expect(r.valid).toBe(true);
    expect(r.value && 'bug_type' in r.value).toBe(false);
  });
});
