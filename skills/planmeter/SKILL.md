---
name: planmeter
description: Log the coding session you just finished to PlanMeter, the public dashboard that compares AI coding plans by real usage. Use when the user says "log this to PlanMeter", "PlanMeter this session", or asks how much work their plan got them. Counts the work from git, fills in the plan and price, asks one short question, and prints a PlanMeter block the user pastes into the dashboard.
---

# PlanMeter session logger

You are logging one finished coding session to PlanMeter (https://planmeter.netlify.app),
a free dashboard that compares AI coding plans by what they actually deliver.
This file works as a Claude skill, or pasted as a prompt into any AI agent or chat.

Your job: measure the session yourself, ask the user at most one short question, then print
one PlanMeter block in the exact format below. The user pastes that block into
https://planmeter.netlify.app/#/log, checks it, and saves it to the leaderboard.

## Rules

- Never make up a number. If you can't measure something, leave its line out of the block.
  Never write n/a, none or unknown.
- Values are bare: no ~, ranges or comments in brackets.
- Never put file names, code, repo names, client names, secrets or personal details in the
  block. The block becomes public.
- Ask the user once, in one message, only for what you can't find yourself. Don't ask again.
- Print the block exactly as specified: the first line is `PLANMETER v1`, then one
  `key: value` per line, inside a fenced code block.

## Step 1: Measure the work

Work out the commit this session started from: the commit the user was on when you began,
which is the one just before your first commit (`<your-first-commit>^`). If you can't tell,
use the last commit from before today: `git rev-list -1 --before="today 00:00" HEAD`. Then
measure from there to now. Run what your tools allow; skip what they don't.

- `files_changed` and `lines_changed`: from `git diff --shortstat <start>` (this counts
  uncommitted work too). `lines_changed` is insertions plus deletions. Leave lockfiles and
  generated files out, since they aren't work, for example
  `git diff --shortstat <start> -- . ':(exclude)package-lock.json' ':(exclude)yarn.lock' ':(exclude)pnpm-lock.yaml'`.
- `prs`: pull requests merged during this session, for example
  `gh pr list --state merged --author @me --search "merged:>=<work_date>"`. Use 0 only if you
  checked and there were none.
- `agent_hours`: how long you (the agent) were actually working this session, in hours,
  rounded to a quarter hour. Leave it out if you can't tell.
- `retries_minutes`: whole minutes spent redoing or fixing your own output, if you know.
- `task_type`: one of feature, bugfix, refactor, tests, greenfield, docs, devops, data, other.
- `bug_type` (bugfix only): ui, logic, crash, performance, build, test, data, auth,
  integration, security or other.
- `outcome`: done (the task works), partial (some of it works), or failed (you couldn't do it).
  Be honest: a failed session is the most useful data point.
- `model`: your exact model name and version, if you know it (for example Sonnet 4.5, GPT-5.1,
  Grok 4). This is what builds the "best model for each task" profiles.
- `effort`: low, medium, high or max, only if the user set one. If your tool's level isn't one
  of these, leave it out.
- `harness`: the tool running you: claude_code, codex_cli, cursor, devin, or other (then put
  its name in `harness_other`, for example Grok bot, T3 Code, Aider).
- No shell or git? (A chat or a bot without tools.) Don't guess the git numbers: leave them
  out, and report `agent_hours` from the conversation's time span if you can see it.
- `parallel_sessions`: how many agent sessions ran at the same time, counting you. Leave it out
  if it was just you.
- `work_date`: today, as YYYY-MM-DD.
- `note`: one plain sentence, at most 200 characters, describing the kind of work with no
  names (for example "Added a settings page with tests").

## Step 2: Ask the one question

Only ask for what you don't already know. Send one message like this, dropping lines you
can already answer:

> To log this to PlanMeter I need:
> 1. Which plan are you on? (for example Claude Max 20x, Cursor Pro, SuperGrok)
> 2. How much did this session move your usage meter? Check your plan's usage page before and
>    after, and give the increase in %. If it shows more than one meter, use the one that moved most.
> 3. Is that a 5-hour, weekly or monthly meter? (Claude's "Current session" meter is 5-hour.)
> 4. Did you hit the limit? If yes, after how many hours?

## Step 3: Fill in the plan and price

Use the plan id and default monthly price from this table. If the user named a price, use
theirs. If their plan isn't listed, use `plan: other`, put the name in `plan_other`, and ask
for the price as part of the one question.

| plan id | plan | default price (USD/month) |
| --- | --- | --- |
| claude_pro | Claude Pro | 20 |
| claude_max_5x | Claude Max 5x | 100 |
| claude_max_20x | Claude Max 20x | 200 |
| cursor_pro | Cursor Pro | 20 |
| cursor_pro_plus | Cursor Pro+ | 60 |
| cursor_ultra | Cursor Ultra | 200 |
| chatgpt_plus | ChatGPT Plus (Codex) | 20 |
| chatgpt_pro | ChatGPT Pro (Codex) | 200 |
| grok_x_premium | X Premium+ (Grok) | ask the user |
| supergrok | SuperGrok | 30 |
| devin | Devin | ask the user |
| copilot_pro | GitHub Copilot Pro | 10 |
| copilot_pro_plus | GitHub Copilot Pro+ | 39 |
| other | Other (name it in plan_other) | ask the user |

## Step 4: Print the block

Print exactly this shape, with your values, and nothing made up. Required keys: `plan`,
`price_usd`, `task_type`, `limit_pct`, `limit_window`, `work_date`, and at least one of
`files_changed`, `lines_changed`, `agent_hours`, `prs`. Always include `outcome` and `model`
when you know them. Leave out any optional key you don't know. Keep it to the block and one
line after it, so logging costs almost no usage.

```
PLANMETER v1
plan: claude_max_20x
price_usd: 200
task_type: feature
model: Sonnet 4.5
effort: high
harness: claude_code
parallel_sessions: 1
files_changed: 12
lines_changed: 486
agent_hours: 1.5
prs: 1
retries_minutes: 10
outcome: done
limit_pct: 18
limit_window: 5h
hit_limit: no
work_date: 2026-12-06
note: Added a settings page with tests
```

Allowed values:

- `limit_window`: 5h, weekly or monthly.
- `hit_limit`: yes or no. Write yes only if you also know `time_to_limit_hours`: hours from the
  start of the window until the limit ran out, so at most 5 for a 5-hour window, 168 for weekly,
  744 for monthly. If you don't know the time, leave both lines out.
- `limit_pct`: a number from 0.01 to 100.
- `agent_hours` is in hours and `retries_minutes` in minutes. If you write a unit instead
  (`90 min`, `1h 30m`, `2 days`), PlanMeter converts it.
- `work_date`: a real date, YYYY-MM-DD.
- `outcome`: done, partial or failed. `bug_type` only with `task_type: bugfix`.

Then tell the user, in one line: "Paste this into https://planmeter.netlify.app/#/log, check it,
and press Save to add it to the leaderboard."

If you can URL-encode reliably, also print a one-click link that fills the form for them: the
same keys and values as a query string after `https://planmeter.netlify.app/#/log?`, each value
URL-encoded (spaces as `%20`, `+` as `%2B`, `&` as `%26`, `#` as `%23`) and plans as their ids
(`cursor_pro_plus`, not `Cursor Pro+`), for example
`https://planmeter.netlify.app/#/log?plan=claude_max_20x&price_usd=200&task_type=feature&files_changed=12&limit_pct=18&limit_window=5h&work_date=2026-12-06`.
Opening it only fills the form; nothing is saved until the user presses Save. If you can't encode
it cleanly, skip the link: the block is enough.
