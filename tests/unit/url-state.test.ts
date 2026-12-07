import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPARE_VIEW_STATE,
  parseCompareState,
  parseVsState,
  serializeCompareState,
  serializeVsState,
} from '../../src/lib/url-state';

describe('compare view URL state', () => {
  it('round-trips through serialize/parse', () => {
    const state = {
      ...DEFAULT_COMPARE_VIEW_STATE,
      filters: { plans: ['devin' as const], taskTypes: ['bugfix' as const], limitWindows: [], dateFrom: '2026-01-01', dateTo: null, models: [] },
      measure: 'agent_hours' as const,
      basis: 'perPctLimit' as const,
      excludeOutliers: false,
      myPlansOnly: true,
    };
    const params = serializeCompareState(state);
    const parsed = parseCompareState(params);
    expect(parsed.filters.plans).toEqual(['devin']);
    expect(parsed.filters.taskTypes).toEqual(['bugfix']);
    expect(parsed.filters.dateFrom).toBe('2026-01-01');
    expect(parsed.measure).toBe('agent_hours');
    expect(parsed.basis).toBe('perPctLimit');
    expect(parsed.excludeOutliers).toBe(false);
    expect(parsed.myPlansOnly).toBe(true);
  });

  it('falls back to defaults for empty params', () => {
    const parsed = parseCompareState(new URLSearchParams());
    expect(parsed.filters.plans).toEqual([]);
    expect(parsed.measure).toBe(DEFAULT_COMPARE_VIEW_STATE.measure);
    expect(parsed.excludeOutliers).toBe(true);
    expect(parsed.myPlansOnly).toBe(false);
  });

  it('ignores invalid plan/task ids rather than throwing', () => {
    const parsed = parseCompareState(new URLSearchParams('plans=not_a_plan,devin&tasks=nonsense'));
    expect(parsed.filters.plans).toEqual(['devin']);
    expect(parsed.filters.taskTypes).toEqual([]);
  });

  it('ignores an invalid measure/basis', () => {
    const parsed = parseCompareState(new URLSearchParams('measure=bogus&basis=bogus'));
    expect(parsed.measure).toBe(DEFAULT_COMPARE_VIEW_STATE.measure);
    expect(parsed.basis).toBe(DEFAULT_COMPARE_VIEW_STATE.basis);
  });

  it('round-trips a custom column selection', () => {
    const params = serializeCompareState({ ...DEFAULT_COMPARE_VIEW_STATE, columns: ['date', 'plan', 'model'] });
    expect(params.get('cols')).toBe('date,plan,model');
    const parsed = parseCompareState(params);
    expect(parsed.columns).toEqual(['date', 'plan', 'model']);
  });

  it('omits the cols param (and falls back to defaults) when columns match the default set', () => {
    const params = serializeCompareState(DEFAULT_COMPARE_VIEW_STATE);
    expect(params.has('cols')).toBe(false);
    expect(parseCompareState(params).columns).toEqual(DEFAULT_COMPARE_VIEW_STATE.columns);
  });

  it('drops unknown column ids and falls back to defaults if nothing valid remains', () => {
    const parsed = parseCompareState(new URLSearchParams('cols=bogus,alsobogus'));
    expect(parsed.columns).toEqual(DEFAULT_COMPARE_VIEW_STATE.columns);
  });

  it('drops repeated ids from a hand-edited link', () => {
    const parsed = parseCompareState(new URLSearchParams('cols=date,plan,date&plans=claude_pro,claude_pro'));
    expect(parsed.columns).toEqual(['date', 'plan']);
    expect(parsed.filters.plans).toEqual(['claude_pro']);
  });
});

describe('vs view URL state', () => {
  it('round-trips a and b plan ids', () => {
    const params = serializeVsState({ a: 'claude_max_20x', b: 'devin' });
    expect(params.get('a')).toBe('claude_max_20x');
    expect(params.get('b')).toBe('devin');
    const parsed = parseVsState(params);
    expect(parsed).toEqual({ a: 'claude_max_20x', b: 'devin' });
  });

  it('nulls out invalid or missing plan ids', () => {
    const parsed = parseVsState(new URLSearchParams('a=not_real&b='));
    expect(parsed).toEqual({ a: null, b: null });
  });
});

describe('reversed custom dates', () => {
  it('reads a From after the To as the range between them', () => {
    const state = parseCompareState(new URLSearchParams('from=2026-03-31&to=2026-03-01'));
    expect(state.filters.dateFrom).toBe('2026-03-01');
    expect(state.filters.dateTo).toBe('2026-03-31');
    expect(state.datePreset).toBe('custom');
  });
});

describe('shared links with impossible dates', () => {
  it('ignores a date that does not exist', () => {
    const state = parseCompareState(new URLSearchParams('from=2025-13-01&to=2025-02-30'));
    expect(state.filters.dateFrom).toBeNull();
    expect(state.filters.dateTo).toBeNull();
  });
});
