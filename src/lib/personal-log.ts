import type { UsageLogInsert } from './types';

const STORAGE_KEY = 'planmeter_my_sessions_v1';

export interface MySession {
  id: string;
  loggedAtMs: number;
  entry: UsageLogInsert;
}

function readRaw(): MySession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // One damaged entry (an edit in dev tools, an old format) shouldn't break every page
    // that reads this list, so keep only entries with the shape the pages rely on.
    return parsed.filter(
      (s): s is MySession =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as MySession).id === 'string' &&
        Number.isFinite((s as MySession).loggedAtMs) &&
        typeof (s as MySession).entry === 'object' &&
        (s as MySession).entry !== null,
    );
  } catch {
    return [];
  }
}

function writeRaw(sessions: MySession[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // localStorage unavailable (private mode, quota) — personal log is best-effort only.
  }
}

/** Returns the user's own logged sessions, newest first. No accounts — this is local-only. */
export function getMySessions(): MySession[] {
  return readRaw().sort((a, b) => b.loggedAtMs - a.loggedAtMs);
}

/** Records a session the user just submitted, keyed by the row id the server assigned (if known). */
export function addMySession(id: string, entry: UsageLogInsert, loggedAtMs: number): void {
  const sessions = readRaw();
  sessions.push({ id, loggedAtMs, entry });
  writeRaw(sessions);
}

export function removeMySession(id: string): void {
  writeRaw(readRaw().filter((s) => s.id !== id));
}

export function clearMySessions(): void {
  writeRaw([]);
}

/** Adds sessions read from an export file (the caller has already dropped duplicates). */
export function importMySessions(sessions: MySession[]): void {
  writeRaw([...readRaw(), ...sessions]);
}
