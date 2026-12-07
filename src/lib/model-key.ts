/**
 * Key for free-text model names, so the spellings people and agents use for one model
 * group together: "Sonnet 4.5", "Claude Sonnet 4.5" and "claude-sonnet-4-5" all read
 * "sonnet 4.5", and "xai/grok-4" reads "grok 4". Case, dashes, underscores and slashes
 * don't matter, a leading vendor name is dropped, a number split by a separator
 * ("5-5") reads as a version ("5.5"), and a trailing release date ("-20250514", "-2025-05-14" or "-0709") is dropped.
 */
const VENDOR = /^(?:(?:anthropic|claude|openai|xai|x ai|google|models?) )+/;
/** Words that don't name a model on their own, so "Claude Code" isn't read as "code". */
const NOT_A_MODEL = new Set(['code', 'chat', 'cli', 'app', 'desktop', 'web', 'api']);

export function modelKey(raw: string): string {
  let key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_\-/:.]+/g, ' ')
    .trim();
  // Keep the vendor when dropping it would leave only a version ("Claude 3") or a
  // product word ("Claude Code"), or "Claude 3" and "OpenAI 3" would look alike.
  const rest = key.replace(VENDOR, '');
  if (rest !== key && /[a-z]/.test(rest) && !NOT_A_MODEL.has(rest)) key = rest;
  return key
    .replace(/ (?:\d{8}|20\d\d \d\d \d\d)$/, '') // 20250514 or 2025-05-14
    .replace(/ (?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?= |$)/g, '') // grok-4-0709, gpt-4-1106-preview
    .replace(/(\d) (?=\d)/g, '$1.')
    .trim();
}
