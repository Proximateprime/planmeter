import { routeHref } from './router';

export function renderHero(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'hero';
  section.innerHTML = `
    <h1>How much work does your AI plan actually get you?</h1>
    <p>
      People log real sessions: the plan, the model, what got done, and how much of the limit it
      used. You compare plans by results, not by the pricing page &mdash; Devin vs Claude Max 20x,
      Cursor Ultra vs Claude Max 5x, whatever you're actually deciding between.
    </p>
    <div class="cta-row">
      <a class="btn primary" href="${routeHref('log')}">Log a session</a>
      <a class="btn" href="${routeHref('about')}">How the numbers work</a>
    </div>
  `;
  return section;
}
