import { BUG_TYPES, TASK_TYPES } from '../config/plans';
import { generateExampleData } from '../lib/example-data';
import { buildPickerExport, computeTaskProfiles, MIN_PROFILE_SAMPLE, profileEntries, type TaskProfile } from '../lib/profiles';
import { escapeHtml } from '../lib/safe-dom';
import { errorCard, exampleBanner, loadingCard, loadLogs, noSessionsCard, type LoadedData } from './data-loader';
import { routeHref } from './router';
import { rebuildKeepingFocus } from './keep-focus';

const taskLabel = (id: string) => TASK_TYPES.find((t) => t.id === id)?.label ?? id;
const bugLabel = (id: string | null) => (id ? BUG_TYPES.find((b) => b.id === id)?.label ?? id : '');

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

/** Which model gets each kind of task done, from entries that report an outcome. */
export function renderProfiles(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';
  let data: LoadedData = { logs: null, error: null };
  let showExample = false;

  // Only the newest load may change the page, so a slow failed try can't undo a later success.
  let loadGeneration = 0;
  const load = () => {
    const generation = ++loadGeneration;
    loadLogs((d) => {
      if (generation !== loadGeneration) return;
      data = d;
      render();
    });
  };
  // Retry shows the loading card while it tries again.
  const reload = () => {
    data = { logs: null, error: null };
    render();
    load();
  };
  load();

  function render(): void {
    rebuildKeepingFocus(section, renderNow);
  }

  function renderNow(): void {
    section.innerHTML = '';
    if (showExample)
      section.appendChild(
        exampleBanner(() => {
          showExample = false;
          render();
        }),
      );

    const intro = document.createElement('div');
    intro.className = 'card';
    intro.innerHTML = `
      <h1 class="page-title">Best model for each task</h1>
      <p class="muted">
        Built from sessions that say whether the job got done. The
        <a href="${routeHref('skill')}">agent skill</a> reports that for you. A model needs
        ${MIN_PROFILE_SAMPLE} sessions on a task before it can be recommended, and the ranking
        favours models with more sessions, so a few lucky runs don't beat many good ones. Ties
        go to the one that costs less per session, counted as its share of the plan's price.
      </p>
      <div class="checkbox-row">
        <input type="checkbox" id="profiles-example" ${showExample ? 'checked' : ''} />
        <label for="profiles-example">Show example data (fake, for layout only)</label>
      </div>
    `;
    intro.querySelector('#profiles-example')!.addEventListener('change', (e) => {
      showExample = (e.target as HTMLInputElement).checked;
      render();
    });
    section.appendChild(intro);

    if (!showExample && data.logs === null) {
      section.appendChild(loadingCard());
      return;
    }
    if (!showExample && data.error) {
      section.appendChild(errorCard(data.error, reload));
      // "No sessions with an outcome yet" under the error would read as no data, not an outage.
      return;
    }

    // Enough example rows that most task types reach a recommendation, so the layout reads.
    const logs = showExample ? generateExampleData(2000) : data.logs ?? [];
    if (!showExample && !data.error && logs.length === 0) {
      section.appendChild(
        noSessionsCard(
          `Once a model has ${MIN_PROFILE_SAMPLE} sessions on a kind of task that say whether the job got done, this page recommends it for that task.`,
          () => {
            showExample = true;
            render();
          },
        ),
      );
      return;
    }
    const profiles = computeTaskProfiles(logs);

    const card = document.createElement('div');
    card.className = 'card';
    if (profiles.length === 0) {
      card.innerHTML = `<p class="muted">No sessions with an outcome yet. Log one with the agent skill and it shows up here.</p>`;
      section.appendChild(card);
      return;
    }
    card.appendChild(profilesTable(profiles));
    section.appendChild(card);

    const exportCard = document.createElement('div');
    exportCard.className = 'card';
    exportCard.innerHTML = `
      <h2 class="h3">Use this in a model picker</h2>
      <p class="muted">
        Download these profiles as JSON for a model picker or an agent (for example T3 Code or a
        Grok bot) to choose a model per task. ${showExample ? 'This one is the made-up example data, marked as such inside the file.' : `Based on ${profileEntries(logs).length} sessions with an outcome.`}
      </p>
      <div class="cta-row">
        <a class="btn primary" id="profiles-download" download="${showExample ? 'planmeter-profiles-EXAMPLE.json' : 'planmeter-profiles.json'}">${showExample ? 'Download example JSON' : 'Download profiles JSON'}</a>
      </div>
    `;
    const json = JSON.stringify(buildPickerExport(logs, new Date(), showExample), null, 2);
    exportCard.querySelector<HTMLAnchorElement>('#profiles-download')!.href = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
    section.appendChild(exportCard);
  }

  function profilesTable(profiles: TaskProfile[]): HTMLElement {
    const rows = profiles
      .map((p) => {
        const task = `${taskLabel(p.taskType)}${p.bugType ? ` <span class="muted">(${escapeHtml(bugLabel(p.bugType))})</span>` : ''}`;
        const rec = p.recommended
          ? `<strong>${escapeHtml(p.recommended.model)}</strong> <span class="muted">${p.recommended.done} of ${p.recommended.n} sessions done</span>`
          : p.candidates.some((c) => c.n >= MIN_PROFILE_SAMPLE) && !p.candidates.some((c) => c.done > 0)
            ? '<span class="muted">No model has got this done yet</span>'
            : '<span class="muted">Not enough logs yet</span>';
        const others = p.candidates
          .filter((c) => c !== p.recommended)
          .slice(0, 3)
          .map((c) => `${escapeHtml(c.model)} ${pct(c.successRate)} <span class="muted">(${c.n} session${c.n === 1 ? '' : 's'}${c.n < MIN_PROFILE_SAMPLE ? ', too few to rank' : ''})</span>`)
          .join('<br>');
        return `<tr><td>${task}</td><td>${rec}</td><td>${others || '<span class="muted">None</span>'}</td></tr>`;
      })
      .join('');
    const wrap = document.createElement('div');
    wrap.className = 'table-scroll';
    wrap.innerHTML = `
      <table>
        <thead><tr><th>Task</th><th>Recommended</th><th>Others tried</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
    return wrap;
  }

  render();
  return section;
}
