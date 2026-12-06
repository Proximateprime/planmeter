/**
 * Turns a raw fetch/Supabase error into a sentence a visitor can act on.
 * Network failures ("Failed to fetch", "NetworkError", "Load failed") mean the
 * data service couldn't be reached at all, which is not the visitor's fault.
 */
export function friendlyLoadError(raw: string): string {
  const msg = raw.trim();
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return "Couldn't reach the session data right now. Check your connection, or try again in a minute.";
  }
  return `Couldn't load sessions: ${msg || 'unknown error'}`;
}
