import { describe, expect, it, vi } from 'vitest';

// A fake Supabase that, like the real one, returns at most 1,000 rows per request.
const SERVER_CAP = 1000;
let totalRows = 0;
const ranges: [number, number][] = [];
vi.mock('../../src/lib/supabase', () => ({
  getSupabaseClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        order: () => q,
        range: async (from: number, to: number) => {
          ranges.push([from, to]);
          const end = Math.min(to + 1, totalRows, from + SERVER_CAP);
          const data = [];
          for (let i = from; i < end; i++) data.push({ id: `row-${i}` });
          return { data, error: null };
        },
      };
      return q;
    },
  }),
}));

import { fetchUsageLogs, MAX_FETCH_ROWS } from '../../src/lib/api';

describe('fetchUsageLogs paging', () => {
  it('gets past the 1,000-row cap, without repeats', async () => {
    totalRows = 2500;
    ranges.length = 0;
    const rows = await fetchUsageLogs();
    expect(rows).toHaveLength(2500);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
    expect(ranges).toHaveLength(3);
  });

  it('makes one request for a small table', async () => {
    totalRows = 12;
    ranges.length = 0;
    expect(await fetchUsageLogs()).toHaveLength(12);
    expect(ranges).toHaveLength(1);
  });

  it('stops at the most it shows', async () => {
    totalRows = MAX_FETCH_ROWS + 3000;
    ranges.length = 0;
    expect(await fetchUsageLogs()).toHaveLength(MAX_FETCH_ROWS);
  });
});
