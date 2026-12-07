/** The error message a load gives up with when the data service doesn't answer in time. */
export const LOAD_TIMED_OUT = 'load timed out';

/**
 * Turns a raw fetch/Supabase error into a sentence a visitor can act on.
 * Network failures ("Failed to fetch", "NetworkError", "Load failed") mean the
 * data service couldn't be reached at all, which is not the visitor's fault.
 */
export function friendlyLoadError(raw: string): string {
  const msg = raw.trim();
  if (msg === LOAD_TIMED_OUT) {
    return 'The session data is taking too long to load. Try again in a minute.';
  }
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return "Couldn't reach the session data right now. Check your connection, or try again in a minute.";
  }
  return `Couldn't load sessions: ${msg || 'unknown error'}`;
}
