const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_LABEL_CHARS = 24;

export interface BarDatum {
  label: string;
  value: number;
  lowSample: boolean;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/**
 * Builds a simple, accessible horizontal bar chart as inline SVG (no chart
 * library). `valueFormatter` controls the text shown at the end of each bar.
 */
export function renderBarChart(data: BarDatum[], valueFormatter: (v: number) => string, title: string): SVGSVGElement {
  const rowHeight = 32;
  const padding = 8;
  const labelWidth = 170;
  const chartWidth = 480;
  const width = labelWidth + chartWidth + 90;
  const height = Math.max(1, data.length) * rowHeight + padding * 2;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    // A screen reader hears the picture as one image, so give it the values too.
    'aria-label': [title, ...data.map((d) => `${d.label}: ${valueFormatter(d.value)}${d.lowSample ? ' (low sample)' : ''}`)].join('. '),
  });

  const titleNode = document.createElementNS(SVG_NS, 'title');
  titleNode.textContent = title;
  svg.appendChild(titleNode);

  const maxValue = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));

  data.forEach((d, i) => {
    const y = padding + i * rowHeight;
    const barMaxWidth = chartWidth;
    const barWidth = Math.max(2, (Math.abs(d.value) / maxValue) * barMaxWidth);

    const label = svgEl('text', {
      x: String(labelWidth - 8),
      y: String(y + rowHeight / 2 + 4),
      'text-anchor': 'end',
      'font-size': '12',
      fill: 'currentColor',
    });
    // Long names (a custom plan name can be 60 characters) would run off the left edge.
    const shortLabel = d.label.length > MAX_LABEL_CHARS ? `${d.label.slice(0, MAX_LABEL_CHARS - 1)}…` : d.label;
    label.textContent = shortLabel + (d.lowSample ? ' *' : '');
    svg.appendChild(label);

    const bar = svgEl('rect', {
      x: String(labelWidth),
      y: String(y + 4),
      width: String(barWidth),
      height: String(rowHeight - 10),
      rx: '3',
      // Colour goes in style, because var() isn't reliable in an SVG fill attribute.
      style: d.lowSample ? 'fill: currentColor; opacity: 0.45' : 'fill: var(--brand, #0e7c66); opacity: 0.9',
    });
    const barTitle = document.createElementNS(SVG_NS, 'title');
    barTitle.textContent = `${d.label}: ${valueFormatter(d.value)}${d.lowSample ? ' (low sample)' : ''}`;
    bar.appendChild(barTitle);
    svg.appendChild(bar);

    const valueText = svgEl('text', {
      x: String(labelWidth + barWidth + 8),
      y: String(y + rowHeight / 2 + 4),
      'font-size': '12',
      fill: 'currentColor',
    });
    valueText.textContent = valueFormatter(d.value);
    svg.appendChild(valueText);
  });

  return svg;
}
