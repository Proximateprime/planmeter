import { isRealDate } from './validate';
import { PLAN_IDS, TASK_TYPE_IDS, LIMIT_WINDOW_IDS, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
import { DEFAULT_FILTERS, resolveDateRangePreset, type DateRangePreset, type LogFilters } from './filters';
import { WORK_MEASURE_IDS, type MetricBasis, type WorkMeasure } from './leaderboard';

export const ALL_COLUMN_IDS = [
  'date',
  'plan',
  'model',
  'task',
  'files',
  'lines',
  'hours',
  'prs',
  'limitPct',
  'window',
  'timeToLimit',
  'price',
  'metric',
  'note',
] as const;
export type ColumnId = (typeof ALL_COLUMN_IDS)[number];

export const DEFAULT_COLUMNS: ColumnId[] = [
  'date',
  'plan',
  'task',
  'files',
  'hours',
  'limitPct',
  'window',
  'price',
  'metric',
];

export interface CompareViewState {
  filters: LogFilters;
  /**
   * A rolling range ("last 30 days") is saved as the range, not as fixed dates, so a
   * reload or a shared link next week still means "the last 30 days".
   */
  datePreset?: DateRangePreset;
  measure: WorkMeasure;
  basis: MetricBasis;
  excludeOutliers: boolean;
  myPlansOnly: boolean;
  columns: ColumnId[];
}

export const DEFAULT_COMPARE_VIEW_STATE: CompareViewState = {
  filters: { ...DEFAULT_FILTERS },
  measure: 'files_changed',
  basis: 'perDollar',
  excludeOutliers: true,
  myPlansOnly: false,
  columns: [...DEFAULT_COLUMNS],
};

function csv(values: string[]): string {
  return values.join(',');
}

function parseCsv<T extends string>(raw: string | null, allowed: readonly T[]): T[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((v) => v.trim())
    .filter((v): v is T => (allowed as readonly string[]).includes(v))
    // A hand-edited link like cols=date,date shouldn't draw the same column twice.
    .filter((v, i, all) => all.indexOf(v) === i);
}

/** Serializes compare-view state into URL search params (for a shareable/bookmarkable URL). */
export function serializeCompareState(state: CompareViewState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.filters.plans.length) params.set('plans', csv(state.filters.plans));
  if (state.filters.taskTypes.length) params.set('tasks', csv(state.filters.taskTypes));
  if (state.filters.limitWindows.length) params.set('windows', csv(state.filters.limitWindows));
  const models = (state.filters.models ?? []).filter((m) => m.trim() !== '');
  if (models.length) params.set('models', models.map((m) => encodeURIComponent(m)).join(','));
  const rolling = state.datePreset === '7d' || state.datePreset === '30d' || state.datePreset === '90d';
  if (rolling) {
    params.set('range', state.datePreset as string);
  } else {
    if (state.filters.dateFrom) params.set('from', state.filters.dateFrom);
    if (state.filters.dateTo) params.set('to', state.filters.dateTo);
  }
  if (state.measure !== DEFAULT_COMPARE_VIEW_STATE.measure) params.set('measure', state.measure);
  if (state.basis !== DEFAULT_COMPARE_VIEW_STATE.basis) params.set('basis', state.basis);
  if (!state.excludeOutliers) params.set('outliers', '1');
  if (state.myPlansOnly) params.set('mine', '1');
  if (csv(state.columns) !== csv(DEFAULT_COLUMNS)) params.set('cols', csv(state.columns));
  return params;
}

/** Parses URL search params back into compare-view state, falling back to defaults for anything missing/invalid. */
export function parseCompareState(params: URLSearchParams, now: Date = new Date()): CompareViewState {
  const plans = parseCsv<PlanId>(params.get('plans'), PLAN_IDS);
  const taskTypes = parseCsv<TaskType>(params.get('tasks'), TASK_TYPE_IDS);
  const limitWindows = parseCsv<LimitWindow>(params.get('windows'), LIMIT_WINDOW_IDS);
  const isDate = (v: string | null) => (v !== null && isRealDate(v) ? v : null);
  let dateFrom = isDate(params.get('from'));
  let dateTo = isDate(params.get('to'));
  // Dates typed the wrong way round still mean the range between them.
  if (dateFrom && dateTo && dateFrom > dateTo) [dateFrom, dateTo] = [dateTo, dateFrom];
  const rangeRaw = params.get('range');
  let datePreset: DateRangePreset = dateFrom || dateTo ? 'custom' : 'all';
  if (rangeRaw === '7d' || rangeRaw === '30d' || rangeRaw === '90d') {
    datePreset = rangeRaw;
    const resolved = resolveDateRangePreset(rangeRaw, now);
    dateFrom = resolved.from;
    dateTo = resolved.to;
  }
  const models = (params.get('models') ?? '')
    .split(',')
    .map((m) => {
      try {
        return decodeURIComponent(m).trim();
      } catch {
        return '';
      }
    })
    .filter((m) => m !== '' && m.length <= 60);

  const measureRaw = params.get('measure');
  const measure = (WORK_MEASURE_IDS as readonly string[]).includes(measureRaw ?? '')
    ? (measureRaw as WorkMeasure)
    : DEFAULT_COMPARE_VIEW_STATE.measure;

  const basisRaw = params.get('basis');
  const basis: MetricBasis = basisRaw === 'perDollar' || basisRaw === 'perPctLimit' ? basisRaw : DEFAULT_COMPARE_VIEW_STATE.basis;

  const columnsRaw = parseCsv<ColumnId>(params.get('cols'), ALL_COLUMN_IDS);
  const columns = columnsRaw.length > 0 ? columnsRaw : [...DEFAULT_COLUMNS];

  return {
    filters: { plans, taskTypes, limitWindows, dateFrom, dateTo, models },
    datePreset,
    measure,
    basis,
    excludeOutliers: params.get('outliers') !== '1',
    myPlansOnly: params.get('mine') === '1',
    columns,
  };
}

export interface VsState {
  a: PlanId | null;
  b: PlanId | null;
  measure?: WorkMeasure;
}

export function parseVsState(params: URLSearchParams): VsState {
  const a = params.get('a');
  const b = params.get('b');
  return {
    a: a && (PLAN_IDS as readonly string[]).includes(a) ? (a as PlanId) : null,
    b: b && (PLAN_IDS as readonly string[]).includes(b) ? (b as PlanId) : null,
    measure: (WORK_MEASURE_IDS as readonly string[]).includes(params.get('measure') ?? '')
      ? (params.get('measure') as WorkMeasure)
      : undefined,
  };
}

export function serializeVsState(state: VsState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.a) params.set('a', state.a);
  if (state.b) params.set('b', state.b);
  if (state.measure && state.measure !== DEFAULT_COMPARE_VIEW_STATE.measure) params.set('measure', state.measure);
  return params;
}
