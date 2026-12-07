import { beforeEach, describe, expect, it } from 'vitest';
import type { UsageLogInsert } from '../../src/lib/types';

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();

const { addMySession, clearMySessions, getMySessions, removeMySession } = await import('../../src/lib/personal-log');

function makeEntry(overrides: Partial<UsageLogInsert> = {}): UsageLogInsert {
  return {
    plan: 'claude_pro',
    plan_other: null,
    price_usd: 20,
    task_type: 'feature',
    files_changed: 5,
    agent_hours: null,
    prs: null,
    lines_changed: null,
    limit_window: 'monthly',
    limit_pct: 25,
    work_date: '2026-06-01',
    note: null,
    model: null,
    effort: null,
    harness: null,
    harness_other: null,
    parallel_sessions: null,
    hit_limit: null,
    time_to_limit_hours: null,
    retries_minutes: null,
    ...overrides,
  };
}

describe('personal-log (localStorage "My sessions")', () => {
  beforeEach(() => {
    clearMySessions();
  });

  it('starts empty', () => {
    expect(getMySessions()).toEqual([]);
  });

  it('adds a session and reads it back', () => {
    addMySession('id-1', makeEntry(), 1000);
    const sessions = getMySessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe('id-1');
    expect(sessions[0].entry.plan).toBe('claude_pro');
  });

  it('returns sessions newest-first', () => {
    addMySession('old', makeEntry(), 1000);
    addMySession('new', makeEntry(), 2000);
    expect(getMySessions().map((s) => s.id)).toEqual(['new', 'old']);
  });

  it('removes a session by id', () => {
    addMySession('id-1', makeEntry(), 1000);
    addMySession('id-2', makeEntry(), 2000);
    removeMySession('id-1');
    expect(getMySessions().map((s) => s.id)).toEqual(['id-2']);
  });

  it('clears all sessions', () => {
    addMySession('id-1', makeEntry(), 1000);
    clearMySessions();
    expect(getMySessions()).toEqual([]);
  });
});

describe('a damaged saved list', () => {
  it('skips broken entries instead of breaking the page', () => {
    localStorage.setItem(
      'planmeter_my_sessions_v1',
      JSON.stringify([null, 5, { id: 'x' }, { id: 'ok', loggedAtMs: 2000, entry: makeEntry() }]),
    );
    const list = getMySessions();
    expect(list.map((s) => s.id)).toEqual(['ok']);
  });
});

describe('personal-log when the browser refuses to store', () => {
  it('reports false instead of pretending the change was saved', () => {
    const storage = (globalThis as unknown as { localStorage: MemoryStorage }).localStorage;
    clearMySessions();
    const realSet = storage.setItem;
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      expect(addMySession('a', makeEntry(), 1)).toBe(false);
      expect(removeMySession('a')).toBe(false);
    } finally {
      storage.setItem = realSet;
    }
    expect(addMySession('b', makeEntry(), 2)).toBe(true);
    expect(getMySessions().map((s) => s.id)).toEqual(['b']);
  });
});
