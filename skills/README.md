# PlanMeter skill bank

Skills you can hand to an AI agent (Claude, a Grok bot, Codex, Cursor, or any chat). The agent
does a small, fixed job and prints a short structured report; the PlanMeter dashboard does the
heavy lifting, so the agent spends very little of your usage.

| Skill | What it does |
| --- | --- |
| [planmeter](planmeter/SKILL.md) | After a coding session, measures the work from git, fills in your plan and price, asks one question, and prints a `PLANMETER v1` report to paste into https://planmeter.netlify.app/#/log. |

## Using a skill

- **Claude Code / Claude:** save the file as `SKILL.md` in a folder named after the skill inside
  your skills folder (for example `~/.claude/skills/planmeter/SKILL.md`).
- **Grok bot or any other agent:** paste the file into its instructions or the chat once, then
  say "log this to PlanMeter" at the end of a session.

## The report format

Every PlanMeter report starts with `PLANMETER v1` and has one `key: value` per line. The
dashboard's paste box checks it (required fields, value ranges and a few sanity checks) before
anything is saved. The parser lives in `src/lib/agent-entry.ts`, and a unit test checks that the
skill's own example and plan table stay in step with the site.
