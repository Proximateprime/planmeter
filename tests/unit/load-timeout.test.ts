import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/api', () => ({ fetchUsageLogs: vi.fn(() => new Promise(() => {})) }));

import { LOAD_GIVE_UP_MS, fetchLogsWithTimeout } from '../../src/ui/data-loader';
import { LOAD_TIMED_OUT, friendlyLoadError } from '../../src/lib/load-error';

afterEach(() => vi.useRealTimers());

describe('loading the session data', () => {
  it('gives up with a plain message when the database never answers', async () => {
    vi.useFakeTimers();
    const p = fetchLogsWithTimeout();
    const caught = p.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(LOAD_GIVE_UP_MS + 1);
    const msg = await caught;
    expect(msg).toBe(LOAD_TIMED_OUT);
    expect(friendlyLoadError(msg)).toMatch(/taking too long/);
  });
});
