import { PLANS, planLabel, type PlanId } from '../config/plans';
import { fetchUsageLogs } from '../lib/api';
import { generateExampleData } from '../lib/example-data';
import { WORK_MEASURES, type MetricBasis, type WorkMeasure } from '../lib/leaderboard';
import { formatTimeToLimit } from '../lib/time-to-limit';
import type { UsageLog } from '../lib/types';
import { computeHeadToHead } from '../lib/vs-stats';
import { parseVsState, serializeVsState } from '../lib/url-state';
import { currentRouteQuery, replaceRouteQuery } from './router';
import { escapeHtml } from '../lib/safe-dom';
import { friendlyLoadError } from '../lib/load-error';

interface VsLocalState {
  logs: UsageLog[] | null;
  loadError: string | null;
  showExample: boolean;
  a: PlanId;
  b: PlanId;
  measure: WorkMeasure;
  basis: MetricBasis;
}

function formatNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const decimals = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return value.toLocaleString(undefined, { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}

export function renderVs(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';

  const parsed = parseVsState(currentRouteQuery());
  const state: VsLocalState = {
    logs: null,
    loadError: null,
    showExample: false,
    a: parsed.a ?? 'claude_max_20x',
    b: parsed.b ?? 'chatgpt_pro',
    measure: 'files_changed',
    basis: 'perDollar',
  };

  function persistUrl(): void {
    replaceRouteQuery(serializeVsState({ a: state.a, b: state.b }));
  }

  function setState(patch: Partial<VsLocalState>): void {
    Object.assign(state, patch);
    persistUrl();
    render();
  }

  fetchUsageLogs()
    .then((logs) => setState({ logs }))
    .catch((err: unknown) => setState({ logs: [], loadError: err instanceof Error ? err.message : String(err) }));

  function sourceLogs(): UsageLog[] {
    return state.showExample ? generateExampleData() : state.logs ?? [];
  }

  function render(): void {
    section.innerHTML = '';

    const intro = document.createElement('div');
    intro.className = 'card';
    intro.innerHTML = `<h2>Head to head</h2><p class="muted">Pick two plans to compare by results. The URL updates so you can share this exact comparison.</p>`;
    section.appendChild(intro);

    if (state.showExample) {
      const banner = document.createElement('div');
      banner.className = 'example-banner sticky-banner';
      banner.textContent = 'Example data. These numbers are made up.';
      section.insertBefore(banner, intro);
    }

    const picker = document.createElement('div');
    picker.className = 'card';
    picker.innerHTML = `
      <div class="inline-fields">
        <div class="field">
          <label for="vs-plan-a">Plan A</label>
          <select id="vs-plan-a">${PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label for="vs-plan-b">Plan B</label>
          <select id="vs-plan-b">${PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label for="vs-measure">Work measure</label>
          <select id="vs-measure">${WORK_MEASURES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
        </div>
      </div>
      <div class="checkbox-row">
        <input type="checkbox" id="vs-example" ${state.showExample ? 'checked' : ''} />
        <label for="vs-example">Show example data (fake, for layout only)</label>
      </div>
    `;
    picker.querySelector<HTMLSelectElement>('#vs-plan-a')!.value = state.a;
    picker.querySelector<HTMLSelectElement>('#vs-plan-b')!.value = state.b;
    picker.querySelector<HTMLSelectElement>('#vs-measure')!.value = state.measure;
    picker.querySelector('#vs-plan-a')!.addEventListener('change', (e) => setState({ a: (e.target as HTMLSelectElement).value as PlanId }));
    picker.querySelector('#vs-plan-b')!.addEventListener('change', (e) => setState({ b: (e.target as HTMLSelectElement).value as PlanId }));
    picker.querySelector('#vs-measure')!.addEventListener('change', (e) => setState({ measure: (e.target as HTMLSelectElement).value as WorkMeasure }));
    picker.querySelector('#vs-example')!.addEventListener('change', (e) => setState({ showExample: (e.target as HTMLInputElement).checked }));
    section.appendChild(picker);

    if (state.logs === null && !state.showExample) {
      const loading = document.createElement('div');
      loading.className = 'card';
      loading.setAttribute('role', 'status');
      loading.innerHTML = `<div class="skeleton-row"></div><div class="skeleton-row" style="width: 60%;"></div>`;
      section.appendChild(loading);
      return;
    }

    if (state.loadError && !state.showExample) {
      const errorBox = document.createElement('div');
      errorBox.className = 'card status-banner error';
      errorBox.innerHTML = `<p>${escapeHtml(friendlyLoadError(state.loadError))}</p><button class="btn primary" id="vs-retry" type="button">Retry</button>`;
      section.appendChild(errorBox);
      errorBox.querySelector('#vs-retry')!.addEventListener('click', () => {
        fetchUsageLogs()
          .then((logs) => setState({ logs, loadError: null }))
          .catch((err: unknown) => setState({ logs: [], loadError: err instanceof Error ? err.message : String(err) }));
      });
    }

    const result = computeHeadHead();
    section.appendChild(renderResultCard(result));
  }

  function computeHeadHead() {
    return computeHeadToHead(sourceLogs(), state.a, state.b, state.measure, state.basis);
  }

  function renderResultCard(result: ReturnType<typeof computeHeadToHead>): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card';

    if (!result.enoughData) {
      wrap.innerHTML = `<p class="status-banner info">${result.message}</p>`;
    }

    const sides = [result.a, result.b];
    const rows = [
      {
        label: 'Sample size',
        values: sides.map((s) => `n = ${s.n}${s.n < 5 ? ' <span class="badge low-sample">low sample</span>' : ''}`),
      },
      {
        label: 'Median work per $ (monthly)',
        values: sides.map((s) => formatNumber(s.medianWorkPerDollar)),
      },
      {
        label: 'Median time the limit lasted',
        values: sides.map((s) =>
          s.nTimeToLimit > 0 ? `${formatTimeToLimit(s.medianTimeToLimitHours)} (n=${s.nTimeToLimit})` : '—',
        ),
      },
      {
        label: "Didn't hit the limit",
        values: sides.map((s) => (s.nHitLimit + s.nDidNotHitLimit > 0 ? `${s.nDidNotHitLimit} of ${s.nHitLimit + s.nDidNotHitLimit}` : '—')),
      },
    ];

    const table = document.createElement('table');
    table.innerHTML = `
      <thead><tr><th></th><th>${planLabel(state.a)}</th><th>${planLabel(state.b)}</th></tr></thead>
      <tbody>
        ${rows.map((r) => `<tr><td>${r.label}</td><td>${r.values[0]}</td><td>${r.values[1]}</td></tr>`).join('')}
      </tbody>
    `;
    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    tableScroll.appendChild(table);
    wrap.appendChild(tableScroll);

    const taskTitle = document.createElement('h3');
    taskTitle.textContent = '% of limit used, by task type (median)';
    wrap.appendChild(taskTitle);

    const taskTypes = new Set<string>([...sides[0].byTaskType.map((t) => t.taskType), ...sides[1].byTaskType.map((t) => t.taskType)]);
    if (taskTypes.size === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No task-type breakdown yet for either plan.';
      wrap.appendChild(p);
    } else {
      const findFor = (side: typeof sides[number], tt: string) => side.byTaskType.find((t) => t.taskType === tt);
      const taskTable = document.createElement('table');
      taskTable.innerHTML = `
        <thead><tr><th>Task type</th><th>${planLabel(state.a)}</th><th>${planLabel(state.b)}</th></tr></thead>
        <tbody>
          ${Array.from(taskTypes)
            .map((tt) => {
              const aE = findFor(sides[0], tt);
              const bE = findFor(sides[1], tt);
              return `<tr><td>${tt}</td><td>${aE ? `${aE.medianLimitPct}% (n=${aE.n})` : '—'}</td><td>${bE ? `${bE.medianLimitPct}% (n=${bE.n})` : '—'}</td></tr>`;
            })
            .join('')}
        </tbody>
      `;
      const taskScroll = document.createElement('div');
      taskScroll.className = 'table-scroll';
      taskScroll.appendChild(taskTable);
      wrap.appendChild(taskScroll);
    }

    return wrap;
  }

  render();
  return section;
}
