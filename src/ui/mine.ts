import { LIMIT_WINDOWS, TASK_TYPES, planLabel } from '../config/plans';
import { generateExampleData } from '../lib/example-data';
import {
  MIN_PERSONAL_SAMPLE,
  exportMySessions,
  formatSessionCost,
  parseMySessionsImport,
  summarizeMyUsage,
  type PlanWindowSummary,
  type UsageGroup,
} from '../lib/my-usage';
import { getMySessions, importMySessions, removeMySession, type MySession } from '../lib/personal-log';
import { toCsv } from '../lib/csv';
import { USAGE_CSV_HEADER, downloadText, usageCsvRow } from '../lib/export-rows';
import { escapeHtml } from '../lib/safe-dom';
import { routeHref } from './router';
import { rebuildKeepingFocus } from './keep-focus';
import { exampleBanner } from './data-loader';
import { todayLocalDateString, formatShortDate } from '../lib/local-date';

const STORAGE_FAILED = "This browser wouldn't save the change. Its storage may be full or turned off (private browsing does this in some browsers).";
const TASK_LABELS: Record<string, string> = Object.fromEntries(TASK_TYPES.map((t) => [t.id, t.label]));
const windowLabel = (id: string) => (LIMIT_WINDOWS.find((w) => w.id === id)?.label ?? id).toLowerCase();
/** The window as a noun for "fit in one ...": "5-hour window", "weekly window". */
const windowNoun = (id: string) => {
  const label = windowLabel(id);
  return label.endsWith('window') ? label : `${label} window`;
};

function pctText(v: number | null): string {
  if (v === null) return '—';
  return `${v.toLocaleString(undefined, { maximumFractionDigits: v >= 10 ? 0 : v >= 1 ? 1 : 2 })}%`;
}

function fitText(g: UsageGroup): string {
  if (g.sessionsPerWindow === null) return '—';
  return `about ${g.sessionsPerWindow}`;
}

function exampleSessions(): MySession[] {
  // One person's log: two plans, each always measured against the same window, so
  // every card has enough sessions to show real estimates rather than rough guesses.
  return generateExampleData(600)
    .filter(
      (l) =>
        (l.plan === 'claude_max_20x' && l.limit_window === '5h') ||
        (l.plan === 'chatgpt_pro' && l.limit_window === 'weekly'),
    )
    .slice(0, 30)
    .map((l, i) => {
      const { id: _id, created_at: _created, ...entry } = l;
      return { id: `example-${i}`, loggedAtMs: Date.now() - i * 3600_000, entry };
    });
}

/**
 * "My usage": a personal dashboard from the sessions saved in this browser. Useful on day
 * one, before anyone else has logged anything.
 */
export function renderMine(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container mine';
  let showExample = false;
  type Notice = { text: string; kind: 'success' | 'error' | 'info'; undo?: MySession };
  let notice: Notice | null = null;

  function sessions(): MySession[] {
    return showExample ? exampleSessions() : getMySessions();
  }

  // One live region that outlives each rebuild, so screen readers hear a new
  // notice. A region that is re-created with its text already inside is skipped.
  const live = document.createElement('div');
  live.className = 'visually-hidden';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  let lastAnnounced: Notice | null = null;

  function render(): void {
    rebuildKeepingFocus(section, renderNow);
    if (notice !== lastAnnounced) {
      lastAnnounced = notice;
      live.textContent = '';
      const text = notice?.text;
      if (text) requestAnimationFrame(() => (live.textContent = text));
    }
  }

  function renderNow(): void {
    // Clear everything but the live region, which has to stay in the page between notices.
    for (const child of Array.from(section.children)) if (child !== live) child.remove();
    if (live.parentElement !== section) section.appendChild(live);
    const list = sessions();

    if (showExample) {
      section.appendChild(
        exampleBanner(() => {
          showExample = false;
          notice = null;
          render();
        }),
      );
    }

    const intro = document.createElement('div');
    intro.className = 'card mine-intro';
    intro.innerHTML = `
      <h1 class="page-title">My usage</h1>
      <p class="muted">
        Built only from the sessions you've saved in this browser. It shows how many sessions
        like yours fit in one window, and which kind of work eats your limit fastest, so you
        (or your agent) can plan around it. To see how your plan compares with others on value,
        open <a href="${routeHref('compare')}">Compare</a>.
      </p>
      <div class="cta-row">
        <a class="btn primary" href="${routeHref('log')}">Log a session</a>
        <button type="button" class="btn" id="mine-export" ${list.length === 0 || showExample ? 'disabled' : ''}>Download my sessions</button>
        <button type="button" class="btn" id="mine-csv" ${list.length === 0 || showExample ? 'disabled' : ''}>Spreadsheet (CSV)</button>
        <input type="file" id="mine-import-file" accept="application/json,.json" class="visually-hidden" />
        <label class="btn" for="mine-import-file">Load a saved .json file</label>
      </div>
      <div class="checkbox-row">
        <input type="checkbox" id="mine-example" ${showExample ? 'checked' : ''} />
        <label for="mine-example">Show example data (fake, for layout only)</label>
      </div>
      <div id="mine-notice"></div>
    `;
    section.appendChild(intro);

    if (notice) {
      const banner = document.createElement('div');
      banner.className = `status-banner ${notice.kind}`;
      banner.textContent = notice.text;
      const removed = notice.undo;
      if (removed) {
        const undo = document.createElement('button');
        undo.type = 'button';
        undo.className = 'btn btn-small';
        undo.textContent = 'Undo';
        undo.setAttribute('aria-label', 'Undo remove');
        undo.addEventListener('click', () => {
          notice = importMySessions([removed]) ? null : { text: STORAGE_FAILED, kind: 'error' };
          render();
        });
        banner.append(' ', undo);
      }
      intro.querySelector('#mine-notice')!.appendChild(banner);
    }

    intro.querySelector('#mine-example')!.addEventListener('change', (e) => {
      showExample = (e.target as HTMLInputElement).checked;
      notice = null;
      render();
    });
    intro.querySelector('#mine-export')!.addEventListener('click', () => {
      downloadText(`planmeter-my-sessions-${todayLocalDateString()}.json`, exportMySessions(getMySessions()), 'application/json');
    });
    intro.querySelector('#mine-csv')!.addEventListener('click', () => {
      const rows = getMySessions().map((s) => [...usageCsvRow(s.entry), s.entry.note ?? '']);
      downloadText(`planmeter-my-sessions-${todayLocalDateString()}.csv`, toCsv([[...USAGE_CSV_HEADER, 'note'], ...rows]), 'text/csv;charset=utf-8;');
    });
    const fileInput = intro.querySelector<HTMLInputElement>('#mine-import-file')!;
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 2_000_000) {
        notice = { text: 'That file is too big to be a PlanMeter export.', kind: 'error' };
        render();
        return;
      }
      file.text().then((text) => {
        const result = parseMySessionsImport(text, getMySessions());
        if (result.error) {
          notice = { text: result.error, kind: 'error' };
        } else {
          if (!importMySessions(result.sessions)) {
            notice = { text: STORAGE_FAILED, kind: 'error' };
            render();
            return;
          }
          const plural = (n: number) => `${n} session${n === 1 ? '' : 's'}`;
          const unreadable = result.unreadable > 0 ? ` ${plural(result.unreadable)} couldn't be read.` : '';
          if (result.sessions.length === 0) {
            notice = {
              text: result.duplicates > 0 ? `Nothing new: ${result.duplicates === 1 ? 'that session is' : `all ${result.duplicates} sessions are`} already in this browser.${unreadable}` : `Nothing loaded.${unreadable}`,
              kind: result.unreadable > 0 ? 'error' : 'info',
            };
          } else {
            const dupes = result.duplicates > 0 ? ` ${plural(result.duplicates)} ${result.duplicates === 1 ? 'was' : 'were'} already here.` : '';
            notice = { text: `Loaded ${plural(result.sessions.length)}.${dupes}${unreadable}`, kind: 'success' };
          }
          showExample = false;
        }
        render();
      }).catch(() => {
        notice = { text: "Couldn't read that file.", kind: 'error' };
        render();
      });
    });

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'card empty-state';
      empty.innerHTML = `
        <h2>Nothing logged from this browser yet</h2>
        <p>Log a few sessions (or paste your agent's reports) and this page fills in.</p>
        <ol class="get-started">
          <li><a href="${routeHref('skill')}">Give your agent the PlanMeter skill</a></li>
          <li>After a session, it prints a short report</li>
          <li><a href="${routeHref('log')}">Paste it on Log a session</a> and save</li>
        </ol>
      `;
      section.appendChild(empty);
      return;
    }

    const summaries = summarizeMyUsage(list, TASK_LABELS);
    for (const summary of summaries) {
      section.appendChild(renderSummaryCard(summary));
    }
    // Custom plans are grouped ignoring case; show the list with the same name as the cards.
    const otherNames = new Map(summaries.filter((s) => s.plan === 'other').map((s) => [s.planName.trim().toLowerCase(), s.planName]));
    section.appendChild(renderListCard(list, otherNames));
  }

  function groupTable(title: string, groups: UsageGroup[], note: string, rowHeader: string): string {
    if (groups.length === 0) return '';
    const rows = groups
      .map(
        (g) => `<tr>
          <td>${escapeHtml(g.label)}${g.rough ? ' <span class="badge low-sample">rough</span>' : ''}</td>
          <td class="num">${pctText(g.medianPct)}</td>
          <td class="num">${fitText(g)}</td>
          <td class="num">${g.n}</td>
        </tr>`,
      )
      .join('');
    return `
      <h3>${title}</h3>
      <p class="hint">${note}</p>
      <div class="table-scroll"><table>
        <thead><tr><th>${rowHeader}</th><th class="num">% per session</th><th class="num">Fit in a window</th><th class="num">Sessions</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
  }

  function renderSummaryCard(s: PlanWindowSummary): HTMLElement {
    const card = document.createElement('div');
    card.className = 'card mine-summary';
    const o = s.overall;
    const headline =
      o.sessionsPerWindow === null
        ? 'Not enough to estimate yet.'
        : `About <strong>${o.sessionsPerWindow}</strong> session${o.sessionsPerWindow === 1 ? '' : 's'} like yours fit${o.sessionsPerWindow === 1 ? 's' : ''} in one ${escapeHtml(windowNoun(s.limitWindow))}.`;
    const tips: string[] = [];
    if (s.heaviestTask && s.heaviestTask.timesLightest && s.heaviestTask.timesLightest >= 1.5) {
      tips.push(
        `Of the task types with ${MIN_PERSONAL_SAMPLE}+ sessions, ${escapeHtml(s.heaviestTask.label)} work uses about ${s.heaviestTask.timesLightest.toLocaleString(undefined, { maximumFractionDigits: 1 })}× what your lightest task type does. Save it for when the window has room.`,
      );
    }
    const lightestModel = s.byModel.find((m) => !m.rough && m.medianPct !== null);
    if (s.byModel.length >= 2 && lightestModel) {
      tips.push(`${escapeHtml(lightestModel.label)} is your lightest model on this plan (${pctText(lightestModel.medianPct)} a session).`);
    }
    if (s.doneRate !== null && s.nWithOutcome >= MIN_PERSONAL_SAMPLE) {
      tips.push(`${Math.round(s.doneRate * 100)}% of sessions with an outcome got done.`);
    }

    card.innerHTML = `
      <h2 class="eyebrow">${escapeHtml(s.planName)} · ${escapeHtml(windowLabel(s.limitWindow))}</h2>
      <div class="mine-stats">
        <div class="stat"><span class="stat-value">${pctText(o.medianPct)}</span><span class="stat-label">of the window per session (median)</span></div>
        <div class="stat"><span class="stat-value">${o.sessionsPerWindow ?? '—'}</span><span class="stat-label">session${o.sessionsPerWindow === 1 ? ' fits' : 's fit'} in a window</span></div>
        ${s.medianSessionCostUsd !== null ? `<div class="stat"><span class="stat-value">${formatSessionCost(s.medianSessionCostUsd)}</span><span class="stat-label">of your monthly price per session (median)</span></div>` : ''}
        <div class="stat"><span class="stat-value">${o.n}</span><span class="stat-label">session${o.n === 1 ? '' : 's'} logged</span></div>
      </div>
      <p class="mine-headline">${headline}${o.rough ? ` <span class="muted">A rough guess until you've logged ${MIN_PERSONAL_SAMPLE} sessions on this plan and window (you have ${o.n}).</span>` : ''}</p>
      ${tips.length ? `<ul class="mine-tips">${tips.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}
      ${groupTable('By kind of task', s.byTask, 'Heaviest first.', 'Task')}
      ${s.byModel.length ? groupTable('By model', s.byModel, 'Lightest first.', 'Model') : ''}
    `;
    return card;
  }

  function renderListCard(list: MySession[], otherNames: Map<string, string> = new Map()): HTMLElement {
    const card = document.createElement('div');
    card.className = 'card';
    // Newest work first, and the most recently saved first within a day.
    const sorted = [...list].sort((a, b) =>
      a.entry.work_date === b.entry.work_date ? b.loggedAtMs - a.loggedAtMs : a.entry.work_date < b.entry.work_date ? 1 : -1,
    );
    const rows = sorted
      .slice(0, 100)
      .map(
        (s) => `<tr>
          <td>${escapeHtml(formatShortDate(s.entry.work_date))}</td>
          <td>${escapeHtml(s.entry.plan === 'other' && s.entry.plan_other ? otherNames.get(s.entry.plan_other.trim().toLowerCase()) ?? s.entry.plan_other : planLabel(s.entry.plan))}</td>
          <td>${escapeHtml(TASK_LABELS[s.entry.task_type] ?? s.entry.task_type)}</td>
          <td>${escapeHtml(s.entry.model ?? '')}</td>
          <td class="num">${pctText(Number(s.entry.limit_pct))} <span class="muted">${escapeHtml(windowLabel(s.entry.limit_window))}</span></td>
          <td>${showExample ? '' : `<button class="btn btn-small" data-remove-id="${escapeHtml(s.id)}" type="button" aria-label="Remove the ${escapeHtml(TASK_LABELS[s.entry.task_type] ?? s.entry.task_type)} session from ${escapeHtml(formatShortDate(s.entry.work_date))}">Remove</button>`}</td>
        </tr>`,
      )
      .join('');
    card.innerHTML = `
      <h3>Every session (${list.length})</h3>
      <p class="hint">Stored only in this browser. Remove takes an entry off this list and this page; it stays in the shared comparison.</p>
      <div class="table-scroll"><table>
        <thead><tr><th>Date</th><th>Plan</th><th>Task</th><th>Model</th><th class="num">Used</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      ${list.length > 100 ? '<p class="hint">Showing the newest 100.</p>' : ''}
    `;
    for (const btn of Array.from(card.querySelectorAll<HTMLButtonElement>('[data-remove-id]'))) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.removeId!;
        const removed = getMySessions().find((x) => x.id === id);
        if (!removeMySession(id)) notice = { text: STORAGE_FAILED, kind: 'error' };
        else notice = removed ? { text: 'Removed one session.', kind: 'info', undo: removed } : null;
        render();
        section.querySelector<HTMLButtonElement>('#mine-notice button')?.focus();
      });
    }
    return card;
  }

  render();
  return section;
}

