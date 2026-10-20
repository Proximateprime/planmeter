# PlanMeter

Measured, comparable logs of what AI coding subscriptions (Claude Pro/Max, Cursor, ChatGPT/Codex,
Grok, Devin, GitHub Copilot, etc.) actually deliver — structured self-reported data, median-based
comparisons, and automatic outlier flagging, instead of anecdotes.

No accounts. No seed/fake data in the database — the compare view only shows real submissions
(with an opt-in, clearly-labelled client-side "example data" preview for layout purposes).

## How it works

1. **Log usage** (`/#/log`): pick your plan, confirm its price, record what you produced (files
   changed, lines changed, agent hours, PRs merged — at least one), and what % of your plan's
   usage limit that cost, plus which window (5-hour / weekly / monthly) and the date.
2. **Compare** (`/#/`, the default landing view below the hero): filters by plan / task type /
   limit window / date range, a leaderboard of medians with outlier flags, an inline SVG bar
   chart, a paginated raw-entries table, and CSV export.
3. **About** (`/#/about`): the full methodology.

### Methodology summary

- **Median, not mean**, per plan per metric — work output is right-skewed (a few huge sessions
  shouldn't set everyone else's expectations), so the median stays representative. We also show
  the interquartile range (p25–p75).
- **Outliers** are flagged with Tukey fences (`< Q1 − 1.5×IQR` or `> Q3 + 1.5×IQR`), computed on
  a log scale (`ln(value + 1)`) because the underlying data is skewed. A plan needs at least 4
  entries for a metric before anything gets flagged. An "exclude flagged outliers" toggle
  (on by default) drops them from the median/IQR math; they're still visible (and marked) in the
  raw entries table.
- **Cross-window normalisation**: to compare "% of limit used" across 5-hour/weekly/monthly
  windows, we convert to a monthly-equivalent percentage by dividing by how many resets of that
  window fit in an average month (30.44 days). This is a **ceiling comparison** — it assumes you
  could fully exhaust every reset of a short window all month, which is optimistic. `work_per_dollar
  = work / (price × monthlyEquivalentPct / 100)`; entries with price $0 are excluded from
  per-dollar stats.
- **Low-sample plans** (n < 5 for the selected metric) get a "low sample" badge and are ranked
  below plans with enough data.
- See `src/lib/stats.ts`, `src/lib/normalize.ts`, and `src/lib/leaderboard.ts` for the exact pure
  functions (all unit tested), and `/#/about` for the full write-up shown in the app.

### Limitations

All data is self-reported on the honor system — there's no way to verify a submission against an
actual usage dashboard. Default prices are commonly-advertised list prices at build time; users
can and do override them. Treat this as directional, not authoritative.

### Privacy

No accounts, no tracking. We store exactly what the form submits (plan, price, task type, work
measures, % of limit + window, date, optional note). For abuse control, the database keeps a
**salted hash** of the submitter's IP (never the IP itself) for up to 2 days, used only to enforce
a rate limit of 5 submissions/hour and 20/day. That table is not exposed to the public API.

## Backend

Supabase table `public.usage_logs` — schema, constraints, RLS policies, and the rate-limiting
trigger all live in [`supabase/migrations/0001_usage_logs.sql`](./supabase/migrations/0001_usage_logs.sql)
(already applied; this app does not create or alter any Supabase objects). Summary:

- `anon` role can `SELECT *` (public read) and `INSERT` only the client-submittable columns
  (`plan, plan_other, price_usd, task_type, files_changed, agent_hours, prs, lines_changed,
  limit_window, limit_pct, work_date, note`) — no update/delete.
- A `before insert` trigger rate-limits to 5 inserts/hour and 20/day per (salted-hashed) IP,
  raising an error whose message is prefixed `rate_limited:`; the app shows a friendly message
  for that case instead of a raw Postgres error.
- A check constraint requires at least one of `files_changed` / `agent_hours` / `prs` /
  `lines_changed` to be non-null. All client-side validation in `src/lib/validate.ts` mirrors
  every constraint in the migration (enum values, numeric ranges, date bounds, text lengths).

The app never uses a service-role key — only the publishable anon key, via
`@supabase/supabase-js` v2.

## Tech stack

Vite + TypeScript (vanilla, no framework), `@supabase/supabase-js` v2, Vitest (unit tests),
Playwright + Chromium (e2e tests, Supabase mocked via `page.route` for determinism). No external
fonts or CDNs; inline SVG for the bar chart. Hash-based routing (`#/`, `#/log`, `#/about`).

## Running locally

```bash
npm install

# Dev server (reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from the environment)
npm run dev

# Production build using the env vars already in your shell (e.g. Netlify)
npm run build

# Production build sourcing the sibling ../.secrets/supabase.env file for local builds
npm run build:local

# Preview a production build
npm run preview
```

### Environment variables

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable anon key (never the service-role key) |

If these are missing at runtime, the app shows a clear "Configuration error" screen instead of
crashing (see `src/lib/supabase.ts` / `main.ts`).

## Testing

```bash
npm test            # Vitest — 90+ unit tests over stats/normalize/validate/csv/filters/leaderboard/etc.
npm run test:e2e     # Playwright — builds, serves via `vite preview`, and runs headless Chromium
npm run test:all     # both
```

`test:e2e` builds with a dummy-but-valid-looking Supabase config by default (see
`playwright.config.ts`) because every mocked spec intercepts `**/rest/v1/usage_logs**` via
`page.route` and never touches the real network. The one exception is
`tests/e2e/live.spec.ts`, which is skipped unless both `LIVE=1` and `BASE_URL` are set, e.g.:

```bash
LIVE=1 BASE_URL=https://your-deployed-site.netlify.app npx playwright test tests/e2e/live.spec.ts
```

That test loads the real deployment, asserts it fetched from the real Supabase REST endpoint with
no console errors, and checks that either the empty state or a real leaderboard renders. It never
inserts data.

## Deploying (Netlify)

1. Set the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the Netlify
   site settings.
2. Build command: `npm run build`. Publish directory: `dist`.
3. `netlify.toml` in this repo already configures the build command/publish dir, an SPA redirect
   (all routes → `index.html`, since routing is hash-based this mostly matters for direct links
   with a path), and security headers including a CSP whose `connect-src` allows
   `https://*.supabase.co`.
