import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBarChart } from '../../src/ui/chart';

// Just enough of document.createElementNS for the chart builder, without a DOM library.
function fakeNode() {
  const attrs: Record<string, string> = {};
  return {
    textContent: '',
    children: [] as unknown[],
    setAttribute(k: string, v: string) {
      attrs[k] = v;
    },
    getAttribute(k: string) {
      return attrs[k] ?? null;
    },
    appendChild(c: unknown) {
      this.children.push(c);
      return c;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('renderBarChart', () => {
  it('reads out each bar for screen readers', () => {
    vi.stubGlobal('document', { createElementNS: () => fakeNode() });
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
