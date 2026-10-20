import { describe, expect, it } from 'vitest';
import { isFeedbackHoneypotTriggered, validateFeedbackDraft } from '../../src/lib/feedback-validate';

function baseDraft(overrides: Partial<Parameters<typeof validateFeedbackDraft>[0]> = {}) {
  return { message: 'I need a model filter.', email: '', name: '', website: '', ...overrides };
}

describe('validateFeedbackDraft', () => {
  it('accepts a message-only draft', () => {
    const result = validateFeedbackDraft(baseDraft());
    expect(result.valid).toBe(true);
    expect(result.value).toEqual({ message: 'I need a model filter.', email: null, name: null });
  });

  it('rejects an empty message', () => {
    const result = validateFeedbackDraft(baseDraft({ message: '   ' }));
    expect(result.valid).toBe(false);
    expect(result.errors.message).toBeTruthy();
  });

  it('rejects a message over 2000 characters', () => {
    const result = validateFeedbackDraft(baseDraft({ message: 'x'.repeat(2001) }));
    expect(result.valid).toBe(false);
    expect(result.errors.message).toBeTruthy();
  });

  it('accepts a message of exactly 2000 characters', () => {
    const result = validateFeedbackDraft(baseDraft({ message: 'x'.repeat(2000) }));
    expect(result.valid).toBe(true);
  });

  it('accepts a valid optional email', () => {
    const result = validateFeedbackDraft(baseDraft({ email: 'mark@example.com' }));
    expect(result.valid).toBe(true);
    expect(result.value?.email).toBe('mark@example.com');
  });

  it('rejects a malformed email', () => {
    const result = validateFeedbackDraft(baseDraft({ email: 'not-an-email' }));
    expect(result.valid).toBe(false);
    expect(result.errors.email).toBeTruthy();
  });

  it('rejects a name over 100 characters', () => {
    const result = validateFeedbackDraft(baseDraft({ name: 'x'.repeat(101) }));
    expect(result.valid).toBe(false);
    expect(result.errors.name).toBeTruthy();
  });

  it('treats whitespace-only optional fields as absent', () => {
    const result = validateFeedbackDraft(baseDraft({ email: '   ', name: '  ' }));
    expect(result.valid).toBe(true);
    expect(result.value?.email).toBeNull();
    expect(result.value?.name).toBeNull();
  });
});

describe('isFeedbackHoneypotTriggered', () => {
  it('flags a filled honeypot', () => {
    expect(isFeedbackHoneypotTriggered('bot-filled')).toBe(true);
  });

  it('does not flag an empty honeypot', () => {
    expect(isFeedbackHoneypotTriggered('')).toBe(false);
  });
});
