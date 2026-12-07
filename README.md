# PlanMeter

Compare AI coding plans by what they actually deliver: work per dollar, and how long the usage
limit lasts. Built directly off real questions people were asking on X — "how much usage does
Devin give vs Claude Max 200", "does the $200 plan feel like 2x the $100 one" — instead of
guessing from pricing pages.

No accounts. No fake data in the database — the compare view only shows real submissions, with an
opt-in, clearly-labeled "example data" preview for layout purposes. Free while in early access.

## Agent skill (the fast way to log)

`skills/planmeter/SKILL.md` is a skill/prompt for any AI agent (Claude, a Grok bot, Codex,
Cursor, a plain chat). After a session the agent measures its own work from git, fills in the
plan and price, asks one short question, and prints a fixed `PLANMETER v1` report. Paste it on
**Log a session**: the paste box checks it and fills the form, and you press Save. The skill is
shown with Copy and Download buttons at `/#/skill`. See `skills/README.md`.

The paste box is forgiving about how the report was copied: markdown bold and code, a `#`
heading, a markdown table, a JSON object, common other key names (`Price`, `Task`, `Limit %`,
`Date`) and slash dates whose month is clear all read. Model names are grouped however they're
spelled, so "Sonnet 4.5", "Claude Sonnet 4.5" and "claude-sonnet-4-5" count as one model.

The agent can also print a link, `/#/log?plan=...&task_type=...`, with the same keys as a query
string. Opening it fills the form through the same checks as a paste and then clears the address
bar; nothing saves until Save is pressed.

The dashboard then does the rest:

- **Best model per task** (`/#/profiles`): from sessions that report an outcome, which model gets
  each task type (and each kind of bug) done. Ranking pulls small samples toward 50% so a few
  lucky runs don't win; ties go to the lower cost per session (share of limit × plan price). Downloadable as a
  `planmeter.profiles.v1` JSON file for a model picker such as T3 Code or a Grok bot.
- **Limit changes** (`/#/limits`): per plan, work per 1% of a month's limit over the last 14
  days vs the 60 days before. A drop of 25% or more reads as "tighter".

**Database:** `supabase/migrations/0004_outcome_bug_type.sql` adds the optional `outcome` and
`bug_type` columns (applied Dec 7, 2026). Entries save even on a database that doesn't have them yet.

## How it works

1. **Log a session** (`/#/log`): plan, price, model, effort level, harness/tool, what got done
   (files/lines/agent hours/PRs — at least one), % of your plan's limit it cost, the window
   (5-hour / weekly / monthly), how long the limit lasted (or that you didn't hit it), and
   retry/fix-up minutes. Under a minute.
2. **Compare** (`/#/`): checkbox-chip filters (plan, task type, model, limit window, date range),
   a column picker, a "my plans only" toggle, a leaderboard of medians with outlier flags, an
   inline SVG bar chart, a paginated raw-entries table, and CSV export. Filters persist in the URL
   and in local storage.
3. **Head to head** (`/#/vs?a=<plan>&b=<plan>`): pick two plans, see medians side by side — work
   per $, % of limit by task type, median time-to-limit for each window — with sample sizes and a plain-English
   "not enough logs yet" line below n = 5. Shareable URL.
4. **My usage** (`/#/mine`): built only from the sessions you saved in this browser. It shows
   about how many sessions like yours fit in one limit window, which task types and models use
   the most, and every session you've logged. Download your sessions as a JSON file and load it
   in another browser. Remove takes an entry off your own list (with Undo); it stays in the
   shared comparison. Still no accounts.
5. **How it works** (`/#/about`): the full methodology. **Privacy** (`/#/privacy`): what's stored
   and who can see it.

### Methodology summary

- **Median, not mean**, per plan per metric — work output is right-skewed, so the median stays
  representative. The interquartile range (p25–p75) is shown alongside it.
- **Outliers** are flagged with Tukey fences (`< Q1 − 1.5×IQR` or `> Q3 + 1.5×IQR`), computed on a
  log scale (`ln(value)`, with a small minimum spread so near-identical entries don't flag the odd one out). A plan needs at least 4 entries for a metric before anything gets
  flagged. "Ignore outliers" (on by default) drops them from the median/IQR math; they're still
  visible (and marked) in the raw entries table.
- **Cross-window normalization**: to compare "% of limit used" across 5-hour/weekly/monthly
  windows, it converts to a monthly-equivalent percentage by dividing by how many resets of that
  window fit in an average month (30.44 days). This is a **ceiling comparison**. `work per $ =
  work / (price × monthlyEquivalentPct / 100)`; entries with price $0 are excluded from per-dollar
  stats.
- **Time-to-limit** is stored in hours (days × 24) and compared only within the same window. The
  form refuses a time longer than the window itself (5 hours, 7 days, 31 days).
- **Low-sample plans** (n < 5 for the selected metric) get a "low sample" badge and are ranked
  below plans with enough data; the head-to-head view refuses to show a verdict below that bar.
- See `src/lib/stats.ts`, `src/lib/normalize.ts`, `src/lib/leaderboard.ts`, `src/lib/time-to-limit.ts`,
  and `src/lib/vs-stats.ts` for the exact pure functions (all unit tested), and `/#/about` for the
  full write-up shown in the app.

### Limitations

All data is self-reported on the honor system — there's no way to verify a submission against an
actual usage dashboard. Default prices are commonly-advertised list prices at build time; users
can and do override them. Treat this as directional, not authoritative.

### Privacy

See `/#/privacy` in the app for the full plain-language write-up. Short version: no accounts; the
log form stores exactly what you submit; the database briefly keeps a salted hash of the
submitter's IP (never the IP itself; hashes over 2 days old are deleted at the next submission) to rate-limit abuse; the feedback form
is insert-only from the app's side, so only the app owner can read submissions; nothing is sold or
used for ads.

## Backend

Supabase tables, schema, RLS, and rate-limiting:

- [`supabase/migrations/0001_usage_logs.sql`](./supabase/migrations/0001_usage_logs.sql) — the
  base `public.usage_logs` table (already applied).
- [`supabase/migrations/0002_details.sql`](./supabase/migrations/0002_details.sql) — additive,
  idempotent columns for the model/effort/harness/parallel-sessions/time-to-limit/retries fields,
  plus a matching insert grant (applied).
- [`supabase/migrations/0003_app_feedback.sql`](./supabase/migrations/0003_app_feedback.sql) — a
  shared, insert-only `public.app_feedback` table (same file ships identically across PlanMeter /
  QuoteDrop / AgentConfig) with its own salted-IP rate limit (applied).
- [`supabase/migrations/0004_outcome_bug_type.sql`](./supabase/migrations/0004_outcome_bug_type.sql) —
  additive, idempotent `outcome` and `bug_type` columns for the Best model page, plus their
  insert grant (applied).
- [`supabase/migrations/0005_window_and_bug_type_checks.sql`](./supabase/migrations/0005_window_and_bug_type_checks.sql) —
  idempotent checks so the database refuses what the form refuses: a time to the limit longer
  than its window or without a hit limit, and a bug type on a non-bugfix session (applied).

`anon`/`authenticated` can `SELECT *` on `usage_logs` (public read) and `INSERT` only the
client-submittable columns; no update/delete. `app_feedback` is insert-only for anon/authenticated
— no select/update/delete, so the public app itself can never read feedback back. Both tables rate
-limit via a `before insert` trigger that raises an error prefixed `rate_limited:`, which the app
turns into a friendly message. The app never uses a service-role key — only the publishable anon
key, via `@supabase/supabase-js` v2.

## Tech stack

Vite + TypeScript (vanilla, no framework), `@supabase/supabase-js` v2, self-hosted IBM Plex
Sans/Mono via `@fontsource`, Vitest (unit tests), Playwright + Chromium (e2e tests, Supabase
mocked via `page.route` for determinism). Hash-based routing (`#/`, `#/log`, `#/mine`, `#/vs`,
`#/profiles`, `#/limits`, `#/skill`, `#/about`, `#/privacy`).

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
npm test            # Vitest — 144 unit tests
npm run test:e2e     # Playwright — builds, serves via `vite preview`, and runs headless Chromium
npm run test:all     # both
```

`test:e2e` builds with a dummy-but-valid-looking Supabase config by default (see
`playwright.config.ts`) because every mocked spec intercepts `**/rest/v1/usage_logs**` and
`**/rest/v1/app_feedback**` via `page.route` and never touches the real network. The one exception
is `tests/e2e/live.spec.ts`, which is skipped unless both `LIVE=1` and `BASE_URL` are set, e.g.:

```bash
LIVE=1 BASE_URL=https://your-deployed-site.netlify.app npx playwright test tests/e2e/live.spec.ts
```

That test loads the real deployment, asserts it fetched from the real Supabase REST endpoint with
no console errors, and checks that either the empty state or a real leaderboard renders. It never
inserts data. Set `LIVE_WRITE=1` in addition to also run the one test that writes (and expects you
to delete) a single real row.

## Screenshots

`screenshots/after/` has desktop + mobile shots of compare (empty), compare with example data (with
the banner), the log form, the head-to-head view, My sessions, and About, generated by
`node scripts/screenshots.mjs` against a locally built+served app with a mocked empty backend.

## Deploying (Netlify)

1. Set the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the Netlify
   site settings.
2. Build command: `npm run build`. Publish directory: `dist`.
3. `netlify.toml` configures the build command/publish dir, an SPA redirect, and security headers
   including a CSP whose `script-src` is `'self'` plus one pinned sha256 hash for Netlify's own
   injected HUD script (never `'unsafe-inline'`).

## License

Copyright (c) 2026 Proximateprime. All rights reserved. This is proprietary software: you may
not use, copy, modify or distribute it without written permission. See [LICENSE](LICENSE).
