import { LIMIT_WINDOWS, PLANS, TASK_TYPES, planLabel, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
import { fetchUsageLogs } from '../lib/api';
import { toCsv } from '../lib/csv';
import { generateExampleData } from '../lib/example-data';
import { DEFAULT_FILTERS, filterLogs, resolveDateRangePreset, type DateRangePreset, type LogFilters } from '../lib/filters';
import {
  WORK_MEASURES,
  computeLeaderboard,
  metricValue,
  type MetricBasis,
  type WorkMeasure,
} from '../lib/leaderboard';
import { escapeHtml } from '../lib/safe-dom';
import type { UsageLog } from '../lib/types';
import { renderBarChart } from './chart';
import { routeHref } from './router';

const PAGE_SIZE = 25;

type SortKey = 'metric' | 'date' | 'price' | 'limitPct';

interface CompareState {
  logs: UsageLog[] | null; // null = still loading
  loadError: string | null;
  showExample: boolean;
  filters: LogFilters;
  datePreset: DateRangePreset;
  measure: WorkMeasure;
  basis: MetricBasis;
  excludeOutliers: boolean;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  page: number;
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const decimals = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return value.toLocaleString(undefined, { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}

function metricLabel(measure: WorkMeasure, basis: MetricBasis): string {
  const measureLabel = WORK_MEASURES.find((m) => m.id === measure)!.label;
  return basis === 'perDollar' ? `${measureLabel} per $` : `${measureLabel} per 1% of limit`;
}

export function renderCompare(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'container';

  const state: CompareState = {
    logs: null,
    loadError: null,
    showExample: false,
    filters: { ...DEFAULT_FILTERS },
    datePreset: 'all',
    measure: 'files_changed',
    basis: 'perDollar',
    excludeOutliers: true,
    sortKey: 'metric',
    sortDir: 'desc',
    page: 1,
  };

  function setState(patch: Partial<CompareState>): void {
    Object.assign(state, patch);
    render();
  }

  fetchUsageLogs()
    .then((logs) => setState({ logs }))
    .catch((err: unknown) => setState({ logs: [], loadError: err instanceof Error ? err.message : String(err) }));

  function sourceLogs(): UsageLog[] {
    return state.showExample ? generateExampleData() : (state.logs ?? []);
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

    const header = [
      'work_date',
      'plan',
      'plan_other',
      'price_usd',
      'task_type',
      'files_changed',
      'lines_changed',
      'agent_hours',
      'prs',
      'limit_pct',
      'limit_window',
      `metric_${state.measure}_${state.basis}`,
      'is_outlier_for_selected_metric',
      'note',
    ];
    const rows = filtered.map((log) => {
      const metric = metricValue(log, state.measure, state.basis);
      return [
        log.work_date,
        log.plan,
        log.plan_other ?? '',
        String(log.price_usd),
        log.task_type,
        log.files_changed === null ? '' : String(log.files_changed),
        log.lines_changed === null ? '' : String(log.lines_changed),
        log.agent_hours === null ? '' : String(log.agent_hours),
        log.prs === null ? '' : String(log.prs),
        String(log.limit_pct),
        log.limit_window,
        metric === null ? '' : String(metric),
        outlierById.get(log.id) ? 'true' : 'false',
        log.note ?? '',
      ];
    });

    const csv = toCsv([header, ...rows]);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planmeter-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function renderFiltersPanel(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card';
    wrap.innerHTML = `
      <h2>Filters &amp; ranking</h2>
      <div class="filters-panel">
        <div class="field">
          <label for="filter-plans">Plans</label>
          <select id="filter-plans" multiple size="6">
            ${PLANS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}
          </select>
          <p class="hint">None selected = all plans.</p>
        </div>
        <div class="field">
          <label for="filter-tasktypes">Task type</label>
          <select id="filter-tasktypes" multiple size="6">
            ${TASK_TYPES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('')}
          </select>
          <p class="hint">None selected = all types.</p>
        </div>
        <div class="field">
          <label>Limit window</label>
          ${LIMIT_WINDOWS.map(
            (w) => `
            <div class="checkbox-row">
              <input type="checkbox" id="window-${w.id}" value="${w.id}" class="filter-window" />
              <label for="window-${w.id}">${w.label}</label>
            </div>`,
          ).join('')}
        </div>
        <div class="field">
          <label for="filter-daterange">Date range</label>
          <select id="filter-daterange">
            <option value="all">All time</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="custom">Custom…</option>
          </select>
        </div>
        <div class="field" id="custom-date-fields" hidden>
          <label for="filter-datefrom">From</label>
          <input type="date" id="filter-datefrom" />
          <label for="filter-dateto" style="margin-top:0.5rem;">To</label>
          <input type="date" id="filter-dateto" />
        </div>
        <div class="field">
          <label for="filter-measure">Rank by</label>
          <select id="filter-measure">
            ${WORK_MEASURES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="filter-basis">Normalise</label>
          <select id="filter-basis">
            <option value="perDollar">Per dollar (monthly-equivalent)</option>
            <option value="perPctLimit">Per 1% of limit used</option>
          </select>
        </div>
        <div class="field">
          <div class="checkbox-row">
            <input type="checkbox" id="filter-excludeoutliers" ${state.excludeOutliers ? 'checked' : ''} />
            <label for="filter-excludeoutliers">Exclude flagged outliers from medians</label>
          </div>
          <div class="checkbox-row" style="margin-top:0.5rem;">
            <input type="checkbox" id="filter-example" ${state.showExample ? 'checked' : ''} />
            <label for="filter-example">Preview with example data</label>
          </div>
        </div>
      </div>
    `;

    const plansSelect = wrap.querySelector<HTMLSelectElement>('#filter-plans')!;
    for (const opt of Array.from(plansSelect.options)) opt.selected = state.filters.plans.includes(opt.value as PlanId);
    plansSelect.addEventListener('change', () => {
      const plans = Array.from(plansSelect.selectedOptions).map((o) => o.value as PlanId);
      setState({ filters: { ...state.filters, plans }, page: 1 });
    });

    const taskSelect = wrap.querySelector<HTMLSelectElement>('#filter-tasktypes')!;
    for (const opt of Array.from(taskSelect.options)) opt.selected = state.filters.taskTypes.includes(opt.value as TaskType);
    taskSelect.addEventListener('change', () => {
      const taskTypes = Array.from(taskSelect.selectedOptions).map((o) => o.value as TaskType);
      setState({ filters: { ...state.filters, taskTypes }, page: 1 });
    });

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
    const customFields = wrap.querySelector<HTMLElement>('#custom-date-fields')!;
    customFields.hidden = state.datePreset !== 'custom';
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
    dateFromInput.addEventListener('change', () => {
      setState({ filters: { ...state.filters, dateFrom: dateFromInput.value || null }, page: 1 });
    });
    dateToInput.addEventListener('change', () => {
      setState({ filters: { ...state.filters, dateTo: dateToInput.value || null }, page: 1 });
    });

    const measureSelect = wrap.querySelector<HTMLSelectElement>('#filter-measure')!;
    measureSelect.value = state.measure;
    measureSelect.addEventListener('change', () => setState({ measure: measureSelect.value as WorkMeasure, page: 1 }));

    const basisSelect = wrap.querySelector<HTMLSelectElement>('#filter-basis')!;
    basisSelect.value = state.basis;
    basisSelect.addEventListener('change', () => setState({ basis: basisSelect.value as MetricBasis, page: 1 }));

    wrap.querySelector<HTMLInputElement>('#filter-excludeoutliers')!.addEventListener('change', (e) => {
      setState({ excludeOutliers: (e.target as HTMLInputElement).checked });
    });
    wrap.querySelector<HTMLInputElement>('#filter-example')!.addEventListener('change', (e) => {
      setState({ showExample: (e.target as HTMLInputElement).checked, page: 1 });
    });

    return wrap;
  }

  function renderEmptyState(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'card empty-state';
    wrap.innerHTML = `
      <h2>No entries yet</h2>
      <p>Be the first to log what your plan actually delivered. It takes under a minute.</p>
      <a class="btn primary" href="${routeHref('log')}">Log your usage</a>
    `;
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
    title.textContent = `Leaderboard — median ${metricLabel(state.measure, state.basis)}`;
    wrap.appendChild(title);

    if (state.basis === 'perDollar') {
      const note = document.createElement('p');
      note.className = 'hint';
      note.textContent =
        'Per-dollar figures assume you could fully use every reset of your plan\'s window all month (a ceiling, not a guarantee). Entries with $0 price are excluded.';
      wrap.appendChild(note);
    }

    if (withData.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No entries have this measure yet for the current filters.';
      wrap.appendChild(p);
      return wrap;
    }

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
            : `<tr><td colspan="6" class="muted">— low sample (n &lt; 5) —</td></tr>`;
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
        <thead><tr><th>Plan</th><th>n</th><th>Median</th><th>IQR (p25–p75)</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
    wrap.appendChild(tableScroll);
    return wrap;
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
        default:
          av = a.metric ?? -Infinity;
          bv = b.metric ?? -Infinity;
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
      setState({ sortKey: (e.target as HTMLSelectElement).value as SortKey }),
    );
    toolbar.querySelector<HTMLSelectElement>('#sort-dir')!.addEventListener('change', (e) =>
      setState({ sortDir: (e.target as HTMLSelectElement).value as 'asc' | 'desc' }),
    );
    toolbar.querySelector<HTMLButtonElement>('#export-csv-btn')!.addEventListener('click', exportCsv);

    const title = document.createElement('h2');
    title.textContent = `Entries (${filtered.length})`;

    const sorted = sortedFiltered(filtered);
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const page = Math.min(state.page, totalPages);
    const pageItems = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    const table = document.createElement('table');
    table.innerHTML = `
      <thead>
        <tr>
          <th>Date</th><th>Plan</th><th>Task</th><th>Files</th><th>Lines</th><th>Hours</th><th>PRs</th>
          <th>% limit</th><th>Window</th><th>Price</th><th>${escapeHtml(metricLabel(state.measure, state.basis))}</th><th>Note</th>
        </tr>
      </thead>
    `;
    const tbody = document.createElement('tbody');
    for (const log of pageItems) {
      const tr = document.createElement('tr');
      const cells: (string | Node)[] = [
        log.work_date,
        log.plan === 'other' && log.plan_other ? `Other: ${log.plan_other}` : planLabel(log.plan),
        log.task_type,
        log.files_changed === null ? '—' : String(log.files_changed),
        log.lines_changed === null ? '—' : String(log.lines_changed),
        log.agent_hours === null ? '—' : String(log.agent_hours),
        log.prs === null ? '—' : String(log.prs),
        `${log.limit_pct}%`,
        log.limit_window,
        `$${log.price_usd}`,
      ];
      for (const c of cells) {
        const td = document.createElement('td');
        td.textContent = typeof c === 'string' ? c : '';
        if (c instanceof Node) td.appendChild(c);
        tr.appendChild(td);
      }

      const metricTd = document.createElement('td');
      const metric = metricValue(log, state.measure, state.basis);
      metricTd.textContent = metric === null ? '—' : formatNumber(metric);
      if (outlierById.get(log.id)) {
        const badge = document.createElement('span');
        badge.className = 'badge outlier';
        badge.textContent = 'outlier';
        badge.style.marginLeft = '0.4rem';
        metricTd.appendChild(badge);
      }
      tr.appendChild(metricTd);

      const noteTd = document.createElement('td');
      noteTd.className = 'note-text';
      noteTd.textContent = log.note ?? '';
      if (log.note) noteTd.title = log.note;
      tr.appendChild(noteTd);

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

    const jsonNote = document.createElement('p');
    jsonNote.className = 'hint';
    jsonNote.innerHTML = `Prefer raw JSON? The same public, read-only data is available directly from the Supabase REST endpoint (<code>${escapeHtml(
      String(import.meta.env.VITE_SUPABASE_URL ?? ''),
    )}/rest/v1/usage_logs?select=*</code>) using the publishable anon key.`;
    wrap.appendChild(jsonNote);

    return wrap;
  }

  function render(): void {
    section.innerHTML = '';

    if (state.showExample) {
      const banner = document.createElement('div');
      banner.className = 'example-banner';
      banner.textContent = 'Example data — not real submissions. Shown for layout preview only.';
      section.appendChild(banner);
    }

    section.appendChild(renderFiltersPanel());

    if (state.logs === null && !state.showExample) {
      const loading = document.createElement('div');
      loading.className = 'card';
      loading.setAttribute('role', 'status');
      loading.textContent = 'Loading entries…';
      section.appendChild(loading);
      return;
    }

    if (state.loadError && !state.showExample) {
      const errorBox = document.createElement('div');
      errorBox.className = 'status-banner error';
      errorBox.textContent = `Couldn't load entries: ${state.loadError}`;
      section.appendChild(errorBox);
    }

    const filtered = filteredLogs();

    if (filtered.length === 0) {
      section.appendChild(renderEmptyState());
      return;
    }

    section.appendChild(renderLeaderboardCard(filtered));
    section.appendChild(renderEntriesCard(filtered));
  }

  render();
  return section;
}
