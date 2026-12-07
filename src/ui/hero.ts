import { routeHref } from './router';

/** Decorative fuel-gauge drawing: how much of a plan's limit a session burned. */
const GAUGE_SVG = `
<svg class="hero-gauge" viewBox="0 0 320 200" aria-hidden="true" focusable="false">
  <path d="M30 170 A130 130 0 0 1 290 170" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="26" stroke-linecap="round"/>
  <path class="gauge-fill" d="M30 170 A130 130 0 0 1 290 170" fill="none" stroke="#7ee2c4" stroke-width="26" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>
  <g stroke="rgba(255,255,255,0.45)" stroke-width="2">
    <line x1="160" y1="22" x2="160" y2="36"/>
    <line x1="56" y1="66" x2="66" y2="76"/>
    <line x1="264" y1="66" x2="254" y2="76"/>
  </g>
  <g class="gauge-needle">
    <line x1="160" y1="170" x2="160" y2="62" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>
    <circle cx="160" cy="170" r="13" fill="#ffffff"/>
  </g>
  <text x="30" y="198" class="gauge-label">0%</text>
  <text x="290" y="198" text-anchor="end" class="gauge-label">limit</text>
</svg>`;

export function renderHero(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'hero container';
  section.innerHTML = `
    <div class="hero-copy">
      <h1>How much work does your AI plan actually get you?</h1>
      <p>
        Hand the PlanMeter skill to your agent (Claude, a Grok bot, Codex, anything). After a session
        it measures its own work and prints a short report. Paste it here, and the dashboard does
        the rest: plan comparisons, the best model for each kind of task, and whether a plan's
        limits have quietly changed.
      </p>
      <div class="cta-row">
        <a class="btn primary" href="${routeHref('skill')}">Get the agent skill</a>
        <a class="btn" href="${routeHref('log')}">Paste a report</a>
        <a class="btn" href="${routeHref('about')}">How the numbers work</a>
      </div>
    </div>
    ${GAUGE_SVG}
  `;
  return section;
}
