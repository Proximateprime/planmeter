import { LIMIT_WINDOWS, PLANS, TASK_TYPES, planLabel, type PlanId } from '../config/plans';
import { generateExampleData } from '../lib/example-data';
import { WORK_MEASURES, workMeasureInSentence, type MetricBasis, type WorkMeasure } from '../lib/leaderboard';
import { formatLimitPct, formatTimeToLimit } from '../lib/time-to-limit';

const sessions = (n: number) => `${n} session${n === 1 ? '' : 's'}`;
import type { UsageLog } from '../lib/types';
import { computeHeadToHead } from '../lib/vs-stats';
import { parseVsState, serializeVsState } from '../lib/url-state';
import { currentRouteQuery, replaceRouteQuery } from './router';
import { errorCard, exampleBanner, fetchLogsWithTimeout, loadingCard, noSessionsCard } from './data-loader';
import { rebuildKeepingFocus } from './keep-focus';

/** "Other" lumps every unlisted plan together, so it can't stand for one plan here. */
const VS_PLANS = PLANS.filter((p) => p.id !== 'other');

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
    a: parsed.a && parsed.a !== 'other' ? parsed.a : 'claude_max_20x',
    b: parsed.b && parsed.b !== 'other' ? parsed.b : 'chatgpt_pro',
    measure: parsed.measure ?? 'files_changed',
    basis: 'perDollar',
  };

  function persistUrl(): void {
    if (!section.isConnected) return;
    replaceRouteQuery(serializeVsState({ a: state.a, b: state.b, measure: state.measure }), 'vs');
  }

  function setState(patch: Partial<VsLocalState>): void {
    Object.assign(state, patch);
    persistUrl();
    render();
  }

  // Only the newest load may change the page, so a slow failed try can't undo a later success.
  let loadGeneration = 0;
  function load(): void {
    const generation = ++loadGeneration;
    fetchLogsWithTimeout()
      .then((logs) => {
        if (generation === loadGeneration) setState({ logs, loadError: null });
      })
      .catch((err: unknown) => {
        if (generation === loadGeneration) setState({ logs: [], loadError: err instanceof Error ? err.message : String(err) });
      });
  }
  load();

  function sourceLogs(): UsageLog[] {
    return state.showExample ? generateExampleData(1500) : state.logs ?? [];
  }

  function render(): void {
    rebuildKeepingFocus(section, renderNow);
  }

  function renderNow(): void {
    section.innerHTML = '';

    const intro = document.createElement('div');
    intro.className = 'card';
    intro.innerHTML = `<h1 class="page-title">Head to head</h1><p class="muted">Pick two plans to compare by results. The URL updates so you can share this exact comparison.</p>`;
    section.appendChild(intro);

    if (state.showExample) {
      section.insertBefore(exampleBanner(() => setState({ showExample: false })), intro);
    }

    const picker = document.createElement('div');
    picker.className = 'card';
    picker.innerHTML = `
      <div class="inline-fields">
        <div class="field">
          <label for="vs-plan-a">Plan A</label>
          <select id="vs-plan-a">${VS_PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label for="vs-plan-b">Plan B</label>
          <select id="vs-plan-b">${VS_PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select>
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
      section.appendChild(loadingCard());
      return;
    }

    if (state.loadError && !state.showExample) {
      section.appendChild(
        errorCard(state.loadError, () => {
          // Show the loading card while it tries again.
          setState({ logs: null, loadError: null });
          load();
        }),
      );
      // A table of zero-session rows under the error would read as "no data", not an outage.
      return;
    }

    // Nobody has logged anything yet: a table of dashes says less than this does.
    if (!state.showExample && !state.loadError && sourceLogs().length === 0) {
      section.appendChild(
        noSessionsCard(
          'Once two plans each have 5 sessions, this page puts their work per dollar and how long their limits last side by side.',
          () => setState({ showExample: true }),
        ),
      );
      return;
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

    if (state.a === state.b) {
      const same = document.createElement('p');
      same.className = 'status-banner info';
      same.textContent = 'Both sides are the same plan. Pick a different Plan B to compare.';
      wrap.appendChild(same);
    } else if (!result.enoughData && result.message) {
      const msg = document.createElement('p');
      msg.className = 'status-banner info';
      msg.textContent = result.message;
      wrap.appendChild(msg);
    } else if (result.enoughData) {
      wrap.appendChild(verdictLine(result));
    }

    const sides = [result.a, result.b];
    const rows = [
      {
        label: 'Sessions counted',
        values: sides.map(
          (s) =>
            `${s.n}${s.nLogs !== s.n ? ` <span class="muted">(of ${s.nLogs} logged)</span>` : ''}${s.n < 5 ? ' <span class="badge low-sample">low sample</span>' : ''}`,
        ),
      },
      {
        label: 'Median work per $ (monthly)',
        values: sides.map((s) => formatNumber(s.medianWorkPerDollar)),
      },
      // One row per limit window, since a 5-hour window and a week can't share a median.
      ...LIMIT_WINDOWS.filter((w) => sides.some((s) => s.timeToLimitByWindow.some((t) => t.limitWindow === w.id))).map((w) => ({
        label: `Median time the limit lasted (${w.label.toLowerCase()})`,
        values: sides.map((s) => {
          const t = s.timeToLimitByWindow.find((x) => x.limitWindow === w.id);
          return t ? `${formatTimeToLimit(t.medianHours)} <span class="muted">(${sessions(t.n)})</span>` : '—';
        }),
      })),
      {
        label: "Didn't hit the limit",
        values: sides.map((s) => (s.nHitLimit + s.nDidNotHitLimit > 0 ? `${s.nDidNotHitLimit} of ${s.nHitLimit + s.nDidNotHitLimit}` : '—')),
      },
    ];

    rows[1].label = `Median ${workMeasureInSentence(state.measure)} per $ (monthly)`;
    const table = document.createElement('table');
    table.innerHTML = `
      <thead><tr><td><span class="visually-hidden">Measure</span></td><th scope="col">${planLabel(state.a)}</th><th scope="col">${planLabel(state.b)}</th></tr></thead>
      <tbody>
        ${rows.map((r) => `<tr><th scope="row">${r.label}</th><td>${r.values[0]}</td><td>${r.values[1]}</td></tr>`).join('')}
      </tbody>
    `;
    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    tableScroll.appendChild(table);
    wrap.appendChild(tableScroll);
    const countHint = document.createElement('p');
    countHint.className = 'hint';
    countHint.textContent =
      "Sessions counted leaves out sessions that didn't report this work measure, and outliers, the same way the leaderboard does.";
    wrap.appendChild(countHint);

    const taskTitle = document.createElement('h2');
    taskTitle.className = 'h3';
    taskTitle.textContent = '% of limit used per session, by task type';
    wrap.appendChild(taskTitle);
    const taskHint = document.createElement('p');
    taskHint.className = 'hint';
    taskHint.textContent =
      'Medians, compared within the same limit window. Lower leaves more room for other work. Rows both plans have come first.';
    wrap.appendChild(taskHint);

    const rowKey = (t: { taskType: string; limitWindow: string }) => `${t.taskType}|${t.limitWindow}`;
    const taskTypes = new Set<string>([...sides[0].byTaskType.map(rowKey), ...sides[1].byTaskType.map(rowKey)]);
    const taskLabel = (key: string) => {
      const [tt, w] = key.split('|');
      const t = TASK_TYPES.find((x) => x.id === tt)?.label ?? tt;
      const wl = LIMIT_WINDOWS.find((x) => x.id === w)?.label ?? w;
      return `${t} <span class="muted">· ${wl.toLowerCase()}</span>`;
    };
    if (taskTypes.size === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No task-type breakdown yet for either plan.';
      wrap.appendChild(p);
    } else {
      const findFor = (side: typeof sides[number], key: string) => side.byTaskType.find((t) => rowKey(t) === key);
      // Rows both plans have first (those are the comparisons), then in the usual task
      // and window order, so the same task's windows sit together.
      const taskOrder = (key: string) => {
        const [tt, w] = key.split('|');
        const both = findFor(sides[0], key) && findFor(sides[1], key) ? 0 : 1;
        const ti = TASK_TYPES.findIndex((x) => x.id === tt);
        const wi = LIMIT_WINDOWS.findIndex((x) => x.id === w);
        return both * 10000 + (ti < 0 ? 99 : ti) * 10 + (wi < 0 ? 9 : wi);
      };
      const orderedKeys = Array.from(taskTypes).sort((x, y) => taskOrder(x) - taskOrder(y));
      const taskTable = document.createElement('table');
      taskTable.innerHTML = `
        <thead><tr><th>Task type</th><th>${planLabel(state.a)}</th><th>${planLabel(state.b)}</th></tr></thead>
        <tbody>
          ${orderedKeys
            .map((tt) => {
              const aE = findFor(sides[0], tt);
              const bE = findFor(sides[1], tt);
              return `<tr><td>${taskLabel(tt)}</td><td>${aE ? `${formatLimitPct(aE.medianLimitPct)} <span class="muted">(${sessions(aE.n)})</span>` : '—'}</td><td>${bE ? `${formatLimitPct(bE.medianLimitPct)} <span class="muted">(${sessions(bE.n)})</span>` : '—'}</td></tr>`;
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

  /** The answer in one sentence: which plan gets more of this work per dollar, and by how much. */
  function verdictLine(result: ReturnType<typeof computeHeadToHead>): HTMLElement {
    const p = document.createElement('p');
    p.className = 'leader-answer';
    const a = result.a.medianWorkPerDollar;
    const b = result.b.medianWorkPerDollar;
    const measureLabel = workMeasureInSentence(state.measure);
    if (a === null || b === null) return p;
    const [winner, loser, hi, lo] = a >= b ? [state.a, state.b, a, b] : [state.b, state.a, b, a];
    const strong = document.createElement('strong');
    strong.textContent = planLabel(winner);
    if (hi <= 0) {
      p.append(`Too close to call: the median session on both plans logged no ${measureLabel}.`);
      return p;
    }
    if (lo <= 0) {
      // A median of 0 (most sessions merged no PR) is a real result, but a ratio to 0 has no size.
      p.append(strong, ` gets more ${measureLabel} per dollar. The median session on ${planLabel(loser)} logged none.`);
      return p;
    }
    const ratio = hi / lo;
    if (ratio < 1.1) {
      p.append(`Too close to call: both get about the same ${measureLabel} per dollar.`);
    } else {
      p.append(
        strong,
        ` gets about ${ratio.toLocaleString(undefined, { maximumFractionDigits: 1 })}× the ${measureLabel} per dollar of ${planLabel(loser)}, going by the medians.`,
      );
    }
    return p;
  }

  render();
  return section;
}
