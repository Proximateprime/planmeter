/**
 * Key for free-text model names, so the spellings people and agents use for one model
 * group together: "Opus 5.5", "Claude Opus 5.5" and "claude-opus-5-5" all read
 * "opus 5.5", and "xai/grok-4" reads "grok 4". Case, dashes, underscores and slashes
 * don't matter, a leading vendor name is dropped, a number split by a separator
 * ("5-5") reads as a version ("5.5"), and a trailing release date ("-20250514") is dropped.
 */
export function modelKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_\-/:]+/g, ' ')
    .replace(/^(?:(?:anthropic|claude|openai|xai|x ai|google|models?) )+(?=\S)/, '')
    .replace(/(\d) (?=\d(?!\d{7}))/g, '$1.')
    .replace(/ \d{8}$/, '')
    .trim();
}
