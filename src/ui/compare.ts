import { LIMIT_WINDOWS, PLANS, TASK_TYPES, planLabel, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
import { fetchUsageLogs } from '../lib/api';
import { toCsv } from '../lib/csv';
import { USAGE_CSV_HEADER, downloadText, usageCsvRow } from '../lib/export-rows';
import { generateExampleData } from '../lib/example-data';
import { DEFAULT_FILTERS, filterLogs, resolveDateRangePreset, type DateRangePreset, type LogFilters } from '../lib/filters';
import {
  MIN_SAMPLE_SIZE,
  WORK_MEASURES,
  computeLeaderboard,
  metricValue,
  type MetricBasis,
  type WorkMeasure,
} from '../lib/leaderboard';
import { getMySessions, type MySession } from '../lib/personal-log';
import { escapeHtml } from '../lib/safe-dom';
import { friendlyLoadError } from '../lib/load-error';
import { formatHoursMinutes, formatLimitPct, formatTimeToLimit } from '../lib/time-to-limit';
import type { UsageLog } from './../lib/types';
import {
  ALL_COLUMN_IDS,
  DEFAULT_COMPARE_VIEW_STATE,
  parseCompareState,
  serializeCompareState,
  type ColumnId,
} from '../lib/url-state';
import { renderBarChart } from './chart';
import { renderChipGroup } from './chips';
import { currentRouteQuery, replaceRouteQuery, routeHref } from './router';
import { rebuildKeepingFocus } from './keep-focus';
import { exampleBanner } from './data-loader';
import { formatShortDate, todayLocalDateString } from '../lib/local-date';
import { modelKey } from '../lib/model-key';

const PAGE_SIZE = 25;
/** Enough example rows that most plans pass the sample minimum, so the demo names a leader. */
const EXAMPLE_ROWS = 300;
const LOAD_TIMEOUT_MS = 10000;
const LOCAL_STATE_KEY = 'planmeter_compare_state_v1';

type SortKey = 'metric' | 'date' | 'price' | 'limitPct';

const COLUMN_LABELS: Record<ColumnId, string> = {
  date: 'Date',
  plan: 'Plan',
  model: 'Model',
  task: 'Task',
  files: 'Files',
  lines: 'Lines',
  hours: 'Hours',
  prs: 'PRs',
  limitPct: '% limit',
  window: 'Window',
  timeToLimit: 'Limit lasted',
  price: 'Price',
  metric: 'Metric',
  note: 'Note',
};

interface CompareState {
  logs: UsageLog[] | null; // null = still loading
  loadError: string | null;
  loadTimedOut: boolean;
  showExample: boolean;
  filters: LogFilters;
  datePreset: DateRangePreset;
  measure: WorkMeasure;
  basis: MetricBasis;
  excludeOutliers: boolean;
  myPlansOnly: boolean;
  columns: ColumnId[];
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  page: number;
  mySessionsVersion: number;
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const decimals = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return value.toLocaleString(undefined, { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}

function metricLabel(measure: WorkMeasure, basis: MetricBasis): string {
  const measureLabel = WORK_MEASURES.find((m) => m.id === measure)!.label;
  return basis === 'perDollar' ? `${measureLabel} per $` : `${measureLabel} per 1% of a month's limit`;
}

function loadLocalState(): Partial<CompareState> | null {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) return null;
    const parsed = parseCompareState(new URLSearchParams(JSON.parse(raw)));
    return parsed;
  } catch {
    return null;
  }
}

function saveLocalState(params: URLSearchParams): void {
  try {
    localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(params.toString()));
  } catch {
    // best-effort only
  }
}

export function renderCompare(): HTMLElement {
  const section = document.createElement('section');
  // Filter and chip changes rebuild the page; this region tells screen readers what changed.
  const live = document.createElement('div');
  live.className = 'visually-hidden';
  live.setAttribute('role', 'status');
  section.appendChild(live);
  const announce = (msg: string) => {
    if (live.textContent !== msg) live.textContent = msg;
  };
  section.className = 'container';

  const urlQuery = currentRouteQuery();
  const hasUrlState = urlQuery.toString().length > 0;
  const initialParsed = hasUrlState ? parseCompareState(urlQuery) : loadLocalState() ?? DEFAULT_COMPARE_VIEW_STATE;

  const state: CompareState = {
    logs: null,
    loadError: null,
    loadTimedOut: false,
    showExample: false,
    filters: { ...DEFAULT_FILTERS, ...initialParsed.filters },
    datePreset: initialParsed.datePreset ?? 'all',
    measure: initialParsed.measure ?? DEFAULT_COMPARE_VIEW_STATE.measure,
    basis: initialParsed.basis ?? DEFAULT_COMPARE_VIEW_STATE.basis,
    excludeOutliers: initialParsed.excludeOutliers ?? true,
    myPlansOnly: initialParsed.myPlansOnly ?? false,
    columns: initialParsed.columns ?? [...DEFAULT_COMPARE_VIEW_STATE.columns],
    sortKey: 'metric',
    sortDir: 'desc',
    page: 1,
    mySessionsVersion: 0,
  };

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  // On phones the filters start folded away, so the leaderboard is the first thing you see.
  let filtersOpenOnPhone = false;

  function persistUrlAndLocal(): void {
    const params = serializeCompareState({
      filters: state.filters,
      datePreset: state.datePreset,
      measure: state.measure,
      basis: state.basis,
      excludeOutliers: state.excludeOutliers,
      myPlansOnly: state.myPlansOnly,
      columns: state.columns,
    });
    // A late load finishing after the person left this page must not touch their URL or saved view.
    if (!section.isConnected) return;
    replaceRouteQuery(params, 'compare');
    saveLocalState(params);
  }

  function setState(patch: Partial<CompareState>): void {
    Object.assign(state, patch);
    persistUrlAndLocal();
    render();
  }

  let loadGeneration = 0;
  function startLoad(): void {
    // Each Retry starts a new load; an older request that finishes late is ignored.
    const generation = ++loadGeneration;
    state.logs = null;
    state.loadError = null;
    state.loadTimedOut = false;
    if (timeoutHandle) clearTimeout(timeoutHandle);
    timeoutHandle = setTimeout(() => {
      if (generation === loadGeneration && state.logs === null) setState({ loadTimedOut: true });
    }, LOAD_TIMEOUT_MS);

    fetchUsageLogs()
      .then((logs) => {
        if (generation !== loadGeneration) return;
        if (timeoutHandle) clearTimeout(timeoutHandle);
        setState({ logs, loadTimedOut: false });
      })
      .catch((err: unknown) => {
        if (generation !== loadGeneration) return;
        if (timeoutHandle) clearTimeout(timeoutHandle);
        setState({ logs: [], loadError: err instanceof Error ? err.message : String(err), loadTimedOut: false });
      });
  }

  startLoad();

  function sourceLogs(): UsageLog[] {
    let logs = state.showExample ? generateExampleData(EXAMPLE_ROWS) : state.logs ?? [];
    if (state.myPlansOnly) {
      const mine = getMySessions().map((s) => s.entry);
      const myPlans = new Set(mine.filter((e) => e.plan !== 'other').map((e) => e.plan));
      const myOtherNames = new Set(mine.filter((e) => e.plan === 'other').map((e) => (e.plan_other ?? '').trim().toLowerCase()));
      logs = logs.filter((l) => (l.plan === 'other' ? myOtherNames.has((l.plan_other ?? '').trim().toLowerCase()) : myPlans.has(l.plan)));
    }
    return logs;
  }

  function filteredLogs(): UsageLog[] {
    return filterLogs(sourceLogs(), state.filters);
  }

  function exportCsv(): void {
    const filtered = filteredLogs();
    const leaderboard = computeLeaderboard(filtered, {
      measure: state.measure,
      basis: state.basis,
      excludeOutliers: false,
    });
    const outlierById = new Map<string, boolean>();
    for (const plan of leaderboard) {
      for (const e of plan.entries) outlierById.set(e.log.id, e.isOutlier);
    }

    const header = [...USAGE_CSV_HEADER, `metric_${state.measure}_${state.basis}`, 'is_outlier_for_selected_metric', 'note'];
    const rows = filtered.map((log) => {
      const metric = metricValue(log, state.measure, state.basis);
      return [...usageCsvRow(log), metric === null ? '' : String(metric), outlierById.get(log.id) ? 'true' : 'false', log.note ?? ''];
    });
    // Example rows get their own file name and a first column saying so, so made-up
    // numbers can't pass for real ones once the file leaves the page.
    const fake = state.showExample;
    const table = fake ? [['example_data', ...header], ...rows.map((r) => ['made up', ...r])] : [header, ...rows];
    const name = `planmeter-${fake ? 'EXAMPLE' : 'export'}-${todayLocalDateString()}.csv`;
    downloadText(name, toCsv(table), 'text/csv;charset=utf-8;');
  }

  function distinctModels(): string[] {
    const logs = state.showExample ? generateExampleData(EXAMPLE_ROWS) : state.logs ?? [];
    // One chip per model, however it was spelled ("Sonnet 4.5" and "claude-sonnet-4-5" are the
    // same model), plus any model already selected, so a filter from a shared link can
    // always be cleared.
    const byKey = new Map<string, string>();
    for (const m of state.filters.models ?? []) byKey.set(modelKey(m), m.trim());
    for (const l of logs) {
      const m = (l.model ?? '').trim();
      if (m && !byKey.has(modelKey(m))) byKey.set(modelKey(m), m);
    }
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }

  function renderFiltersPanel(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card filters-card';

    const activeFilters =
      (state.filters.plans.length ? 1 : 0) +
      (state.filters.taskTypes.length ? 1 : 0) +
      ((state.filters.models ?? []).length ? 1 : 0) +
      (state.filters.limitWindows.length ? 1 : 0) +
      // Custom with no dates set filters nothing, so it isn't counted.
      (state.filters.dateFrom || state.filters.dateTo ? 1 : 0) +
      (state.myPlansOnly ? 1 : 0);
    const header = document.createElement('div');
    header.className = 'filters-head';
    header.innerHTML = `<h2>Filters &amp; ranking</h2>
      <button type="button" class="btn btn-small filters-toggle" id="filters-toggle" aria-controls="filters-panel" aria-expanded="${filtersOpenOnPhone}">
        ${filtersOpenOnPhone ? 'Hide' : 'Show'} filters${activeFilters ? ` (${activeFilters} on)` : ''}
      </button>`;
    header.querySelector('#filters-toggle')!.addEventListener('click', () => {
      filtersOpenOnPhone = !filtersOpenOnPhone;
      render();
    });
    wrap.appendChild(header);
    wrap.classList.toggle('collapsed', !filtersOpenOnPhone);

    const panel = document.createElement('div');
    panel.className = 'filters-panel';
    panel.id = 'filters-panel';

    // Plans chips
    const plansField = document.createElement('div');
    plansField.className = 'field field-wide';
    plansField.innerHTML = `<label>Plans</label>`;
    const plansChips = renderChipGroup(
      'plans',
      PLANS.map((p) => ({ id: p.id, label: p.label })),
      state.filters.plans,
      (selected) => setState({ filters: { ...state.filters, plans: selected as PlanId[] }, page: 1 }),
      'Plans',
    );
    plansField.appendChild(plansChips.el);
    const plansHint = document.createElement('p');
    plansHint.className = 'hint';
    plansHint.textContent = 'None selected = all plans.';
    plansField.appendChild(plansHint);
    panel.appendChild(plansField);

    // Task type chips
    const taskField = document.createElement('div');
    taskField.className = 'field field-wide';
    taskField.innerHTML = `<label>Task type</label>`;
    const taskChips = renderChipGroup(
      'tasks',
      TASK_TYPES.map((t) => ({ id: t.id, label: t.label })),
      state.filters.taskTypes,
      (selected) => setState({ filters: { ...state.filters, taskTypes: selected as TaskType[] }, page: 1 }),
      'Task type',
    );
    taskField.appendChild(taskChips.el);
    const taskHint = document.createElement('p');
    taskHint.className = 'hint';
    taskHint.textContent = 'None selected = all types.';
    taskField.appendChild(taskHint);
    panel.appendChild(taskField);

    // Model chips (only models actually observed)
    const models = distinctModels();
    if (models.length > 0) {
      const modelField = document.createElement('div');
      modelField.className = 'field field-wide';
      modelField.innerHTML = `<label>Model</label>`;
      const modelChips = renderChipGroup(
        'models',
        models.map((m) => ({ id: m, label: m })),
        state.filters.models ?? [],
        (selected) => setState({ filters: { ...state.filters, models: selected }, page: 1 }),
        'Model',
      );
      modelField.appendChild(modelChips.el);
      const modelHint = document.createElement('p');
      modelHint.className = 'hint';
      modelHint.textContent = 'None selected = all models.';
      modelField.appendChild(modelHint);
      panel.appendChild(modelField);
    }

    // Limit window
    const windowField = document.createElement('div');
    windowField.className = 'field';
    windowField.innerHTML = `<label>Limit window</label>`;
    // Screen readers announce the group's name with each box, so "Weekly" isn't heard alone.
    windowField.setAttribute('role', 'group');
    windowField.setAttribute('aria-label', 'Limit window');
    for (const w of LIMIT_WINDOWS) {
      const row = document.createElement('div');
      row.className = 'checkbox-row';
      row.innerHTML = `<input type="checkbox" id="window-${w.id}" value="${w.id}" class="filter-window" /><label for="window-${w.id}">${w.label}</label>`;
      windowField.appendChild(row);
    }
    panel.appendChild(windowField);

    // Date range
    const dateField = document.createElement('div');
    dateField.className = 'field';
    dateField.innerHTML = `
      <label for="filter-daterange">Date range</label>
      <select id="filter-daterange">
        <option value="all">All time</option>
        <option value="7d">Last 7 days</option>
        <option value="30d">Last 30 days</option>
        <option value="90d">Last 90 days</option>
        <option value="custom">Custom…</option>
      </select>
    `;
    panel.appendChild(dateField);

    const customDateField = document.createElement('div');
    customDateField.className = 'field';
    customDateField.id = 'custom-date-fields';
    customDateField.hidden = state.datePreset !== 'custom';
    customDateField.innerHTML = `
      <label for="filter-datefrom">From</label>
      <input type="date" id="filter-datefrom" />
      <label for="filter-dateto" style="margin-top:0.5rem;">To</label>
      <input type="date" id="filter-dateto" />
    `;
    panel.appendChild(customDateField);

    // Rank by / compare by
    const measureField = document.createElement('div');
    measureField.className = 'field';
    measureField.innerHTML = `
      <label for="filter-measure">Work measure</label>
      <select id="filter-measure">
        ${WORK_MEASURES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}
      </select>
    `;
    panel.appendChild(measureField);

    const basisField = document.createElement('div');
    basisField.className = 'field';
    basisField.innerHTML = `
      <label for="filter-basis">Divide by</label>
      <select id="filter-basis">
        <option value="perDollar">Plan price ($ per month)</option>
        <option value="perPctLimit">1% of a month's limit</option>
      </select>
    `;
    panel.appendChild(basisField);

    // Toggles
    const togglesField = document.createElement('div');
    togglesField.className = 'field field-wide';
    togglesField.innerHTML = `
      <div class="checkbox-row">
        <input type="checkbox" id="filter-excludeoutliers" ${state.excludeOutliers ? 'checked' : ''} />
        <label for="filter-excludeoutliers">Ignore outliers</label>
      </div>
      <div class="checkbox-row" style="margin-top:0.5rem;">
        <input type="checkbox" id="filter-myplans" ${state.myPlansOnly ? 'checked' : ''} />
        <label for="filter-myplans">My plans only <span class="muted">(ones you've logged in this browser)</span></label>
      </div>
      <div class="checkbox-row" style="margin-top:0.5rem;">
        <input type="checkbox" id="filter-example" ${state.showExample ? 'checked' : ''} />
        <label for="filter-example">Show example data (fake, for layout only)</label>
      </div>
    `;
    panel.appendChild(togglesField);

    // Column picker
    const columnsField = document.createElement('div');
    columnsField.className = 'field field-wide';
    columnsField.innerHTML = `<label>Columns to show</label>`;
    const columnsGroup = document.createElement('div');
    columnsGroup.className = 'chip-group';
    columnsGroup.setAttribute('role', 'group');
    columnsGroup.setAttribute('aria-label', 'Columns to show');
    for (const col of ALL_COLUMN_IDS) {
      const labelEl = document.createElement('label');
      labelEl.className = 'chip';
      labelEl.innerHTML = `<input type="checkbox" class="filter-column" value="${col}" ${
        state.columns.includes(col) ? 'checked' : ''
      } /><span>${COLUMN_LABELS[col]}</span>`;
      columnsGroup.appendChild(labelEl);
    }
    columnsField.appendChild(columnsGroup);
    panel.appendChild(columnsField);

    // The ranking controls decide what the whole page shows, so they come first.
    panel.prepend(measureField, basisField, dateField, customDateField);

    wrap.appendChild(panel);

    for (const cb of Array.from(wrap.querySelectorAll<HTMLInputElement>('.filter-column'))) {
      cb.addEventListener('change', () => {
        const checked = Array.from(wrap.querySelectorAll<HTMLInputElement>('.filter-column:checked')).map(
          (c) => c.value as ColumnId,
        );
        setState({ columns: checked.length > 0 ? checked : state.columns });
      });
    }

    for (const cb of Array.from(wrap.querySelectorAll<HTMLInputElement>('.filter-window'))) {
      cb.checked = state.filters.limitWindows.includes(cb.value as LimitWindow);
      cb.addEventListener('change', () => {
        const checked = Array.from(wrap.querySelectorAll<HTMLInputElement>('.filter-window:checked')).map(
          (c) => c.value as LimitWindow,
        );
        setState({ filters: { ...state.filters, limitWindows: checked }, page: 1 });
      });
    }

    const dateRangeSelect = wrap.querySelector<HTMLSelectElement>('#filter-daterange')!;
    dateRangeSelect.value = state.datePreset;
    const dateFromInput = wrap.querySelector<HTMLInputElement>('#filter-datefrom')!;
    const dateToInput = wrap.querySelector<HTMLInputElement>('#filter-dateto')!;
    dateFromInput.value = state.filters.dateFrom ?? '';
    dateToInput.value = state.filters.dateTo ?? '';

    dateRangeSelect.addEventListener('change', () => {
      const preset = dateRangeSelect.value as DateRangePreset;
      if (preset === 'custom') {
        setState({ datePreset: preset });
        return;
      }
      const { from, to } = resolveDateRangePreset(preset, new Date());
      setState({ datePreset: preset, filters: { ...state.filters, dateFrom: from, dateTo: to }, page: 1 });
    });
    // A From after the To would match nothing, so take the two dates in either order.
    const setCustomDates = () => {
      let from = dateFromInput.value || null;
      let to = dateToInput.value || null;
      if (from && to && from > to) [from, to] = [to, from];
      setState({ filters: { ...state.filters, dateFrom: from, dateTo: to }, page: 1 });
    };
    dateFromInput.addEventListener('change', setCustomDates);
    dateToInput.addEventListener('change', setCustomDates);

    const measureSelect = wrap.querySelector<HTMLSelectElement>('#filter-measure')!;
    measureSelect.value = state.measure;
    measureSelect.addEventListener('change', () => setState({ measure: measureSelect.value as WorkMeasure, page: 1 }));

    const basisSelect = wrap.querySelector<HTMLSelectElement>('#filter-basis')!;
    basisSelect.value = state.basis;
    basisSelect.addEventListener('change', () => setState({ basis: basisSelect.value as MetricBasis, page: 1 }));

    wrap.querySelector<HTMLInputElement>('#filter-excludeoutliers')!.addEventListener('change', (e) => {
      setState({ excludeOutliers: (e.target as HTMLInputElement).checked });
    });
    wrap.querySelector<HTMLInputElement>('#filter-myplans')!.addEventListener('change', (e) => {
      setState({ myPlansOnly: (e.target as HTMLInputElement).checked, page: 1 });
    });
    wrap.querySelector<HTMLInputElement>('#filter-example')!.addEventListener('change', (e) => {
      setState({ showExample: (e.target as HTMLInputElement).checked, page: 1 });
    });

    return wrap;
  }

  function renderLoadingState(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card';
    wrap.setAttribute('role', 'status');
    if (state.loadTimedOut) {
      wrap.innerHTML = `
        <p>This is taking longer than expected.</p>
        <button class="btn primary" id="retry-load-btn" type="button">Retry</button>
      `;
      wrap.querySelector('#retry-load-btn')!.addEventListener('click', () => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        startLoad();
        render();
      });
    } else {
      wrap.innerHTML = `
        <span class="visually-hidden">Loading sessions…</span>
        <div class="skeleton-row"></div>
        <div class="skeleton-row"></div>
        <div class="skeleton-row" style="width: 60%;"></div>
      `;
    }
    return wrap;
  }

  function renderErrorState(message: string): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card status-banner error';
    wrap.setAttribute('role', 'alert');
    wrap.innerHTML = `
      <p>${escapeHtml(friendlyLoadError(message))}</p>
      <button class="btn primary" id="retry-load-btn" type="button">Retry</button>
    `;
    wrap.querySelector('#retry-load-btn')!.addEventListener('click', () => {
      startLoad();
      render(); // show the loading skeleton straight away
    });
    return wrap;
  }

  function renderEmptyState(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card empty-state';
    wrap.innerHTML = `
      <h2>No sessions logged yet. Yours would be the first.</h2>
      <ol class="get-started">
        <li><a href="${routeHref('skill')}">Give your agent the PlanMeter skill</a> (one file)</li>
        <li>After a session, it prints a short report</li>
        <li>Paste it on Log a session and press Save</li>
      </ol>
      <div class="cta-row" style="justify-content:center;">
        <a class="btn primary" href="${routeHref('log')}">Log a session</a>
        <button class="btn" id="try-example-btn" type="button">Show example data (fake, for layout only)</button>
      </div>
    `;
    wrap.querySelector('#try-example-btn')!.addEventListener('click', () => setState({ showExample: true }));
    return wrap;
  }

  function renderNoMatchState(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card empty-state';
    const total = (state.showExample ? generateExampleData(EXAMPLE_ROWS) : state.logs ?? []).length;
    const why =
      state.myPlansOnly && getMySessions().length === 0
        ? "\"My plans only\" uses the plans of sessions saved in this browser, and none are saved yet."
        : `${total} session${total === 1 ? '' : 's'} logged in all. Loosen a filter to see them.`;
    wrap.innerHTML = `
      <h2>No sessions match these filters</h2>
      <p>${escapeHtml(why)}</p>
      <div class="cta-row" style="justify-content:center;">
        <button class="btn primary" id="clear-filters-btn" type="button">Clear all filters</button>
      </div>
    `;
    wrap.querySelector('#clear-filters-btn')!.addEventListener('click', () =>
      setState({ filters: { ...DEFAULT_FILTERS, models: [] }, datePreset: 'all', myPlansOnly: false, page: 1 }),
    );
    return wrap;
  }

  function renderLeaderboardCard(filtered: UsageLog[]): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card';

    const stats = computeLeaderboard(filtered, {
      measure: state.measure,
      basis: state.basis,
      excludeOutliers: state.excludeOutliers,
    });
    const withData = stats.filter((s) => s.median !== null);

    const title = document.createElement('h2');
    title.textContent = `Leaderboard: median ${metricLabel(state.measure, state.basis).replace(/^\S/, (c) => c.toLowerCase())}`;
    wrap.appendChild(title);

    if (state.basis === 'perDollar') {
      const note = document.createElement('p');
      note.className = 'hint';
      note.textContent =
        "Work-per-$ figures assume you could fully use every reset of your plan's window all month (a ceiling, not a guarantee). Entries with $0 price are excluded.";
      wrap.appendChild(note);
    }

    if (withData.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No entries have this measure yet for the current filters.';
      wrap.appendChild(p);
      return wrap;
    }

    // Say the answer in a sentence before the chart, so nobody has to read the chart to get it.
    wrap.appendChild(leaderAnswer(withData));

    const chartWrap = document.createElement('div');
    chartWrap.className = 'chart';
    chartWrap.appendChild(
      renderBarChart(
        withData.map((s) => ({ label: planLabel(s.plan), value: s.median!, lowSample: s.lowSample })),
        formatNumber,
        `Median ${metricLabel(state.measure, state.basis)} by plan`,
      ),
    );
    wrap.appendChild(chartWrap);

    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    let lastLowSample: boolean | null = null;
    const rowsHtml = withData
      .map((s) => {
        const divider =
          lastLowSample === null || lastLowSample === s.lowSample
            ? ''
            : `<tr><td colspan="4" class="muted">— low sample (n &lt; 5) —</td></tr>`;
        lastLowSample = s.lowSample;
        return `${divider}<tr>
          <td>${planLabel(s.plan)}</td>
          <td>${s.n}${s.lowSample ? ' <span class="badge low-sample">low sample</span>' : ''}</td>
          <td>${formatNumber(s.median!)}</td>
          <td>${s.iqr ? `${formatNumber(s.iqr.q1)}–${formatNumber(s.iqr.q3)}` : '—'}</td>
        </tr>`;
      })
      .join('');
    tableScroll.innerHTML = `
      <table>
        <thead><tr><th>Plan</th><th>Sessions</th><th>Median</th><th><abbr title="The middle half of sessions falls in this range (25th to 75th percentile)">Typical range</abbr></th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
    wrap.appendChild(tableScroll);

    const vsLink = document.createElement('p');
    vsLink.className = 'hint';
    const listed = withData.filter((s) => s.plan !== 'other');
    if (listed.length >= 2) {
      const params = new URLSearchParams({ a: listed[0].plan, b: listed[1].plan });
      vsLink.innerHTML = `<a href="${routeHref('vs', params)}">Compare two plans head to head &rarr;</a>`;
    } else {
      vsLink.innerHTML = `<a href="${routeHref('vs')}">Compare two plans head to head &rarr;</a>`;
    }
    wrap.appendChild(vsLink);

    return wrap;
  }

  function leaderAnswer(withData: ReturnType<typeof computeLeaderboard>): HTMLElement {
    const p = document.createElement('p');
    p.className = 'leader-answer';
    const ranked = withData.filter((s) => !s.lowSample);
    const label = metricLabel(state.measure, state.basis);
    // "Files changed" reads "files changed" mid-sentence; "PRs merged" keeps its capitals.
    const what = /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
    if (ranked.length === 0) {
      p.textContent = `Not enough sessions to name a leader yet: each plan needs ${MIN_SAMPLE_SIZE}. The figures below are early.`;
      return p;
    }
    const [first, second] = ranked;
    const lead = document.createElement('strong');
    lead.textContent = planLabel(first.plan);
    p.append(lead, ` leads on ${what}, with a median of ${formatNumber(first.median!)} over ${first.n} sessions.`);
    if (second) {
      const ratio = second.median! > 0 ? first.median! / second.median! : null;
      const gap = ratio !== null && ratio >= 1.05 ? `about ${ratio.toLocaleString(undefined, { maximumFractionDigits: 1 })}× ` : '';
      p.append(
        gap
          ? ` That's ${gap}the next plan, ${planLabel(second.plan)} (${formatNumber(second.median!)}).`
          : ratio === null
            ? ` Next is ${planLabel(second.plan)} (${formatNumber(second.median!)}).`
            : ` ${planLabel(second.plan)} is close behind (${formatNumber(second.median!)}).`,
      );
    }
    return p;
  }

  function sortedFiltered(filtered: UsageLog[]): UsageLog[] {
    const dirMul = state.sortDir === 'asc' ? 1 : -1;
    const withMetric = filtered.map((log) => ({ log, metric: metricValue(log, state.measure, state.basis) }));
    withMetric.sort((a, b) => {
      let av: number;
      let bv: number;
      switch (state.sortKey) {
        case 'date':
          av = new Date(a.log.work_date).getTime();
          bv = new Date(b.log.work_date).getTime();
          break;
        case 'price':
          av = a.log.price_usd;
          bv = b.log.price_usd;
          break;
        case 'limitPct':
          av = a.log.limit_pct;
          bv = b.log.limit_pct;
          break;
        default: {
          // Entries without this measure have no value to sort by: keep them at the end
          // either way. (-Infinity minus -Infinity is NaN, which scrambles the order.)
          if (a.metric === null || b.metric === null) {
            return a.metric === b.metric ? 0 : a.metric === null ? 1 : -1;
          }
          av = a.metric;
          bv = b.metric;
        }
      }
      return (av - bv) * dirMul;
    });
    return withMetric.map((w) => w.log);
  }

  function renderEntriesCard(filtered: UsageLog[]): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card';

    const stats = computeLeaderboard(filtered, { measure: state.measure, basis: state.basis, excludeOutliers: false });
    const outlierById = new Map<string, boolean>();
    for (const plan of stats) for (const e of plan.entries) outlierById.set(e.log.id, e.isOutlier);

    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';
    toolbar.innerHTML = `
      <div class="field" style="margin:0;">
        <label for="sort-key" class="visually-hidden">Sort by</label>
        <select id="sort-key">
          <option value="metric">Sort: metric value</option>
          <option value="date">Sort: date</option>
          <option value="price">Sort: price</option>
          <option value="limitPct">Sort: % of limit</option>
        </select>
      </div>
      <div class="field" style="margin:0;">
        <label for="sort-dir" class="visually-hidden">Sort order</label>
        <select id="sort-dir">
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </select>
      </div>
      <button class="btn" id="export-csv-btn" type="button">Export CSV</button>
    `;
    toolbar.querySelector<HTMLSelectElement>('#sort-key')!.value = state.sortKey;
    toolbar.querySelector<HTMLSelectElement>('#sort-dir')!.value = state.sortDir;
    toolbar.querySelector<HTMLSelectElement>('#sort-key')!.addEventListener('change', (e) =>
      setState({ sortKey: (e.target as HTMLSelectElement).value as SortKey, page: 1 }),
    );
    toolbar.querySelector<HTMLSelectElement>('#sort-dir')!.addEventListener('change', (e) =>
      setState({ sortDir: (e.target as HTMLSelectElement).value as 'asc' | 'desc', page: 1 }),
    );
    toolbar.querySelector<HTMLButtonElement>('#export-csv-btn')!.addEventListener('click', exportCsv);

    const title = document.createElement('h2');
    title.textContent = `Entries (${filtered.length})`;

    const sorted = sortedFiltered(filtered);
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const page = Math.min(state.page, totalPages);
    const pageItems = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const cols = state.columns;
    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    const table = document.createElement('table');
    table.innerHTML = `<thead><tr>${cols.map((c) => `<th>${escapeHtml(c === 'metric' ? metricLabel(state.measure, state.basis) : COLUMN_LABELS[c])}</th>`).join('')}</tr></thead>`;
    const tbody = document.createElement('tbody');
    for (const log of pageItems) {
      const tr = document.createElement('tr');
      for (const col of cols) {
        const td = document.createElement('td');
        switch (col) {
          case 'date':
            td.textContent = formatShortDate(log.work_date);
            break;
          case 'plan':
            td.textContent = log.plan === 'other' && log.plan_other ? `Other: ${log.plan_other}` : planLabel(log.plan);
            break;
          case 'model':
            td.textContent = log.model ?? '—';
            break;
          case 'task':
            td.textContent = TASK_TYPES.find((t) => t.id === log.task_type)?.label ?? log.task_type;
            break;
          case 'files':
            td.textContent = log.files_changed === null ? '—' : String(log.files_changed);
            break;
          case 'lines':
            td.textContent = log.lines_changed === null ? '—' : String(log.lines_changed);
            break;
          case 'hours':
            td.textContent = formatHoursMinutes(log.agent_hours === null ? null : Number(log.agent_hours));
            break;
          case 'prs':
            td.textContent = log.prs === null ? '—' : String(log.prs);
            break;
          case 'limitPct':
            td.textContent = formatLimitPct(log.limit_pct);
            break;
          case 'window':
            td.textContent = LIMIT_WINDOWS.find((w) => w.id === log.limit_window)?.label ?? log.limit_window;
            break;
          case 'timeToLimit':
            td.textContent = log.hit_limit === false ? "didn't hit it" : formatTimeToLimit(log.time_to_limit_hours);
            break;
          case 'price':
            td.textContent = `$${log.price_usd}`;
            break;
          case 'metric': {
            const metric = metricValue(log, state.measure, state.basis);
            td.textContent = metric === null ? '—' : formatNumber(metric);
            if (outlierById.get(log.id)) {
              const badge = document.createElement('span');
              badge.className = 'badge outlier';
              badge.textContent = 'outlier';
              badge.style.marginLeft = '0.4rem';
              td.appendChild(badge);
            }
            break;
          }
          case 'note':
            td.className = 'note-text';
            td.textContent = log.note ?? '';
            if (log.note) td.title = log.note;
            break;
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    tableScroll.appendChild(table);

    const pagination = document.createElement('div');
    pagination.className = 'pagination';
    pagination.innerHTML = `
      <button class="btn" id="prev-page" type="button" ${page <= 1 ? 'disabled' : ''}>Previous</button>
      <span>Page ${page} of ${totalPages}</span>
      <button class="btn" id="next-page" type="button" ${page >= totalPages ? 'disabled' : ''}>Next</button>
    `;
    pagination.querySelector('#prev-page')!.addEventListener('click', () => setState({ page: page - 1 }));
    pagination.querySelector('#next-page')!.addEventListener('click', () => setState({ page: page + 1 }));

    wrap.appendChild(toolbar);
    wrap.appendChild(title);
    wrap.appendChild(tableScroll);
    wrap.appendChild(pagination);

    if (!state.showExample) {
      const realDataNote = document.createElement('p');
      realDataNote.className = 'hint';
      realDataNote.textContent = 'Every number here was logged by a person. Nothing is made up.';
      wrap.appendChild(realDataNote);
    }

    const jsonNote = document.createElement('p');
    jsonNote.className = 'hint';
    jsonNote.innerHTML = `Prefer raw JSON? The same public, read-only data is available directly from the Supabase REST endpoint (<code>${escapeHtml(
      String(import.meta.env.VITE_SUPABASE_URL ?? ''),
    )}/rest/v1/usage_logs?select=*</code>) using the publishable anon key.`;
    wrap.appendChild(jsonNote);

    return wrap;
  }

  function renderMySessionsCard(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card my-sessions-teaser';
    const sessions: MySession[] = getMySessions();
    const title = document.createElement('h2');
    title.textContent = `My sessions (${sessions.length})`;
    wrap.appendChild(title);

    if (sessions.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = "You haven't logged any sessions from this browser yet. Once you have, My usage shows how many fit in your window.";
      wrap.appendChild(p);
      return wrap;
    }

    const recent = sessions
      .slice(0, 3)
      .map(
        (s) =>
          `<li>${escapeHtml(formatShortDate(s.entry.work_date))} · ${escapeHtml(s.entry.plan === 'other' && s.entry.plan_other ? s.entry.plan_other : planLabel(s.entry.plan))} · ${escapeHtml(
            TASK_TYPES.find((t) => t.id === s.entry.task_type)?.label ?? s.entry.task_type,
          )} · ${formatLimitPct(s.entry.limit_pct)}</li>`,
      )
      .join('');
    const body = document.createElement('div');
    body.innerHTML = `
      <ul class="recent-list">${recent}</ul>
      <a class="btn" href="${routeHref('mine')}">See my usage &rarr;</a>
    `;
    wrap.appendChild(body);
    return wrap;
  }

  function render(): void {
    rebuildKeepingFocus(section, renderNow);
  }

  function renderNow(): void {
    // The whole section is rebuilt on every change; keep the filter column's own scroll position.
    const filtersScroll = section.querySelector<HTMLElement>('.filters-card')?.scrollTop ?? 0;
    for (const child of Array.from(section.children)) if (child !== live) child.remove();

    if (state.showExample) {
      section.appendChild(exampleBanner(() => setState({ showExample: false, page: 1 })));
    }

    // Filters sit in a side column on wide screens so the results are visible straight away.
    // With nothing logged at all, a wall of filters only gets in the way of the
    // empty state's next step, so show the results column alone.
    const nothingToFilter =
      state.logs !== null && !state.loadError && !state.showExample && !state.myPlansOnly && state.logs.length === 0;
    const layout = document.createElement('div');
    layout.className = nothingToFilter ? 'compare-layout no-filters' : 'compare-layout';
    const results = document.createElement('div');
    results.className = 'compare-results';
    if (!nothingToFilter) layout.appendChild(renderFiltersPanel());
    layout.appendChild(results);
    section.appendChild(layout);
    const filtersCard = layout.querySelector<HTMLElement>('.filters-card');
    if (filtersCard) filtersCard.scrollTop = filtersScroll;

    if (state.logs === null && !state.showExample) {
      results.appendChild(renderLoadingState());
      return;
    }

    if (state.loadError && !state.showExample) {
      // Don't also claim "no sessions logged yet": we don't know that.
      results.appendChild(renderErrorState(state.loadError));
      results.appendChild(renderMySessionsCard());
      return;
    }

    const filtered = filteredLogs();

    if (filtered.length === 0) {
      const noneAtAll = sourceLogs().length === 0 && !state.myPlansOnly;
      announce(noneAtAll ? 'No sessions logged yet.' : 'No sessions match these filters.');
      results.appendChild(noneAtAll ? renderEmptyState() : renderNoMatchState());
      results.appendChild(renderMySessionsCard());
      return;
    }

    announce(`${filtered.length} session${filtered.length === 1 ? '' : 's'} match.`);
    results.appendChild(renderLeaderboardCard(filtered));
    results.appendChild(renderEntriesCard(filtered));
    results.appendChild(renderMySessionsCard());
  }

  render();
  return section;
}
