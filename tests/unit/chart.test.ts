// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderBarChart } from '../../src/ui/chart';

describe('renderBarChart', () => {
  it('reads out each bar for screen readers', () => {
    const svg = renderBarChart(
      [
        { label: 'Plan A', value: 12, lowSample: false },
        { label: 'Plan B', value: 3, lowSample: true },
      ],
      (v) => v.toFixed(1),
      'Files per dollar',
    );
    expect(svg.getAttribute('aria-label')).toBe('Files per dollar. Plan A: 12.0. Plan B: 3.0 (low sample)');
  });
});
