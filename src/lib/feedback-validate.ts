export interface FeedbackDraft {
  message: string;
  email: string;
  name: string;
  website: string; // honeypot
}

export interface FeedbackFieldErrors {
  message?: string;
  email?: string;
  name?: string;
}

export interface FeedbackValidationResult {
  valid: boolean;
  errors: FeedbackFieldErrors;
  value: { message: string; email: string | null; name: string | null } | null;
}

const MAX_MESSAGE_LENGTH = 2000;
const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 100;

export function validateFeedbackDraft(draft: FeedbackDraft): FeedbackValidationResult {
  const errors: FeedbackFieldErrors = {};
  const message = draft.message.trim();
  const email = draft.email.trim();
  const name = draft.name.trim();

  if (message.length === 0) {
    errors.message = 'Tell me what you need.';
  } else if (message.length > MAX_MESSAGE_LENGTH) {
    errors.message = `Keep it under ${MAX_MESSAGE_LENGTH} characters.`;
  }

  if (email.length > MAX_EMAIL_LENGTH) {
    errors.email = 'That email is too long.';
  } else if (email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'That email looks off.';
  }

  if (name.length > MAX_NAME_LENGTH) {
    errors.name = `Keep it under ${MAX_NAME_LENGTH} characters.`;
  }

  const valid = Object.keys(errors).length === 0;
  if (!valid) return { valid, errors, value: null };

  return {
    valid: true,
    errors: {},
    value: { message, email: email || null, name: name || null },
  };
}

/** Honeypot field: if it has any value, the submission is treated as a bot. */
export function isFeedbackHoneypotTriggered(honeypotValue: string): boolean {
  return honeypotValue.trim().length > 0;
}
