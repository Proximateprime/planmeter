import { routeHref } from './router';

export function renderHero(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'hero';
  section.innerHTML = `
    <h1>What does your AI coding plan actually give you?</h1>
    <p>
      PlanMeter collects structured, comparable logs of real work delivered per AI coding
      subscription &mdash; files changed, PRs merged, agent hours, lines touched &mdash; measured
      against the % of your usage limit it cost. We report <strong>medians</strong>, flag
      outliers, and never write seed data: every number on this site came from someone who
      logged it.
    </p>
    <div class="cta-row">
      <a class="btn primary" href="${routeHref('log')}">Log your usage</a>
      <a class="btn" href="${routeHref('about')}">How this works</a>
    </div>
  `;
  return section;
}
