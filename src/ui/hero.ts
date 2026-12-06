import { routeHref } from './router';

export function renderHero(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'hero';
  section.innerHTML = `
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
  `;
  return section;
}
