import type { Page, Route } from '@playwright/test';

export interface MockLog {
  id: string;
  created_at: string;
  plan: string;
  plan_other: string | null;
  price_usd: number;
  task_type: string;
  files_changed: number | null;
  agent_hours: number | null;
  prs: number | null;
  lines_changed: number | null;
  limit_window: string;
  limit_pct: number;
  work_date: string;
  note: string | null;
  model?: string | null;
  effort?: string | null;
  harness?: string | null;
  harness_other?: string | null;
  parallel_sessions?: number | null;
  hit_limit?: boolean | null;
  time_to_limit_hours?: number | null;
  retries_minutes?: number | null;
}

export function makeLog(overrides: Partial<MockLog> = {}): MockLog {
  return {
    id: `log-${Math.random().toString(36).slice(2)}`,
    created_at: '2026-06-01T00:00:00Z',
    plan: 'claude_pro',
    plan_other: null,
    price_usd: 20,
    task_type: 'feature',
    files_changed: 10,
    agent_hours: null,
    prs: null,
    lines_changed: null,
    limit_window: 'monthly',
    limit_pct: 20,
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

/** Rows designed to trigger a Tukey-fence outlier flag under the default
 * measure (files_changed) + basis (per dollar) + no filters applied. */
export const OUTLIER_ROWS: MockLog[] = [
  makeLog({ id: 'row-1', files_changed: 10 }),
  makeLog({ id: 'row-2', files_changed: 11 }),
  makeLog({ id: 'row-3', files_changed: 9 }),
  makeLog({ id: 'row-4', files_changed: 10 }),
  makeLog({ id: 'row-5', files_changed: 2000 }),
];

export async function mockUsageLogsGet(page: Page, rows: MockLog[]): Promise<void> {
  await page.route('**/rest/v1/usage_logs**', async (route: Route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(rows),
    });
  });
}

/** Mocks a GET that hangs forever (never resolves) — used to exercise the 10s loading timeout. */
export async function mockUsageLogsGetHangs(page: Page): Promise<void> {
  await page.route('**/rest/v1/usage_logs**', async (route: Route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    // Never fulfill/abort: simulates a request that never completes.
    await new Promise(() => {});
  });
}

export interface CapturedInsert {
  body: Record<string, unknown>;
}

export async function mockUsageLogsInsert(
  page: Page,
  options: { rateLimited?: boolean } = {},
): Promise<{ inserts: CapturedInsert[] }> {
  const inserts: CapturedInsert[] = [];
  await page.route('**/rest/v1/usage_logs**', async (route: Route) => {
    const request = route.request();
    if (request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const body = request.postDataJSON();
    inserts.push({ body });

    if (options.rateLimited) {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'P0001',
          message: 'rate_limited: too many submissions, try again later',
          details: null,
          hint: null,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: `mock-${inserts.length}` }),
    });
  });
  return { inserts };
}

export async function mockAppFeedbackInsert(
  page: Page,
  options: { fail?: boolean } = {},
): Promise<{ inserts: CapturedInsert[] }> {
  const inserts: CapturedInsert[] = [];
  await page.route('**/rest/v1/app_feedback**', async (route: Route) => {
    const request = route.request();
    if (request.method() !== 'POST') {
      await route.fallback();
      return;
    }
    const body = request.postDataJSON();
    inserts.push({ body });

    if (options.fail) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'XX000', message: 'internal error', details: null, hint: null }),
      });
      return;
    }

    await route.fulfill({ status: 201, contentType: 'application/json', body: '' });
  });
  return { inserts };
}
