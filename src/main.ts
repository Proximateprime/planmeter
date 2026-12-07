import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './ui/styles.css';
import { getSupabaseClient, ConfigError } from './lib/supabase';
import { renderAbout } from './ui/about';
import { renderCompare } from './ui/compare';
import { openFeedbackDialog } from './ui/feedback';
import { renderForm } from './ui/form';
import { renderHero } from './ui/hero';
import { renderPrivacy } from './ui/privacy';
import { currentRoute, onRouteChange, routeHref, type Route } from './ui/router';
import { renderVs } from './ui/vs';
import { renderSkill } from './ui/skill';
import { renderProfiles } from './ui/profiles';
import { renderLimits } from './ui/limits';
import { renderMine } from './ui/mine';

const appRoot = document.getElementById('app')!;

const LOGO_SVG = `
<svg width="28" height="28" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M6 38 A18 18 0 0 1 42 38" fill="none" stroke="#E3E5E0" stroke-width="5" stroke-linecap="round" />
  <path d="M6 38 A18 18 0 0 1 30.5 21.2" fill="none" stroke="#0E7C66" stroke-width="5" stroke-linecap="round" />
  <line x1="24" y1="38" x2="14" y2="27" stroke="#111827" stroke-width="2.5" stroke-linecap="round" />
  <circle cx="24" cy="38" r="3" fill="#111827" />
  <line x1="8" y1="34" x2="11.2" y2="33.2" stroke="#111827" stroke-width="2" stroke-linecap="round" />
  <line x1="24" y1="20" x2="24" y2="23.4" stroke="#111827" stroke-width="2" stroke-linecap="round" />
  <line x1="40" y1="34" x2="36.8" y2="33.2" stroke="#111827" stroke-width="2" stroke-linecap="round" />
</svg>`;

const ROUTE_TITLES: Record<Route, string> = {
  compare: 'PlanMeter · Compare AI coding plans by real usage',
  log: 'Log a session · PlanMeter',
  about: 'How it works · PlanMeter',
  vs: 'Head to head · PlanMeter',
  privacy: 'Privacy · PlanMeter',
  skill: 'Agent skill · PlanMeter',
  profiles: 'Which model for which task · PlanMeter',
  limits: 'Limit changes · PlanMeter',
  mine: 'My usage · PlanMeter',
};

function renderConfigError(message: string): void {
  appRoot.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'container';
  wrap.style.paddingTop = '3rem';
  const card = document.createElement('div');
  card.className = 'card status-banner error';
  card.setAttribute('role', 'alert');
  card.innerHTML = `<h2 style="margin-top:0;">Configuration error</h2><p>${message}</p>`;
  wrap.appendChild(card);
  appRoot.appendChild(wrap);
}

function buildShell(): { header: HTMLElement; main: HTMLElement; footer: HTMLElement } {
  const header = document.createElement('header');
  header.className = 'site-header';
  header.innerHTML = `
    <a class="skip-link" href="#main-content">Skip to content</a>
    <div class="container bar">
      <a class="brand" href="${routeHref('compare')}">${LOGO_SVG}<span class="brand-word"><span class="ink">Plan</span><span class="brand-ink">Meter</span></span></a>
      <nav class="main-nav" aria-label="Main">
        <a href="${routeHref('compare')}" data-route="compare">Compare</a>
        <a href="${routeHref('mine')}" data-route="mine">My usage</a>
        <a href="${routeHref('vs')}" data-route="vs">Head to head</a>
        <a href="${routeHref('profiles')}" data-route="profiles">Best model</a>
        <a href="${routeHref('limits')}" data-route="limits">Limit changes</a>
        <a href="${routeHref('skill')}" data-route="skill">Agent skill</a>
        <a href="${routeHref('about')}" data-route="about">How it works</a>
      </nav>
      <a class="btn primary nav-cta" href="${routeHref('log')}" data-route="log">Log a session</a>
    </div>
  `;

  const main = document.createElement('main');
  main.id = 'main-content';
  main.tabIndex = -1;

  const footer = document.createElement('footer');
  footer.className = 'site-footer';
  footer.innerHTML = `
    <div class="container footer-inner">
      <p>Free while in early access.</p>
      <p>Not affiliated with Anthropic, OpenAI, Cursor, Cognition, xAI or GitHub. Self-reported data.</p>
      <nav class="footer-nav" aria-label="Footer">
        <a href="${routeHref('privacy')}">Privacy</a>
        <button type="button" id="feedback-link" class="link-btn">What else do you need?</button>
      </nav>
    </div>
  `;
  footer.querySelector('#feedback-link')!.addEventListener('click', () => openFeedbackDialog());
  // The app routes on the URL hash, so the skip link moves focus itself instead of changing it.
  header.querySelector('.skip-link')!.addEventListener('click', (e) => {
    e.preventDefault();
    main.focus();
  });

  return { header, main, footer };
}

function markActiveNav(header: HTMLElement, route: Route): void {
  for (const link of Array.from(header.querySelectorAll<HTMLAnchorElement>('[data-route]'))) {
    const active = link.dataset.route === route;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  // On phones the page links are one row you swipe. Bring the current page's link
  // into view, so you can see where you are (sideways only, never the page itself).
  const nav = header.querySelector<HTMLElement>('nav.main-nav');
  const current = nav?.querySelector<HTMLElement>('a.active');
  if (nav && current && nav.scrollWidth > nav.clientWidth) {
    const left = current.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + current.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = Math.max(0, left - (nav.clientWidth - current.offsetWidth) / 2);
    }
  }
}

function renderRoute(main: HTMLElement, route: Route): void {
  main.innerHTML = '';
  document.title = ROUTE_TITLES[route];
  if (route === 'compare') {
    main.appendChild(renderHero());
    main.appendChild(renderCompare());
  } else if (route === 'log') {
    main.appendChild(renderForm());
  } else if (route === 'vs') {
    main.appendChild(renderVs());
  } else if (route === 'skill') {
    main.appendChild(renderSkill());
  } else if (route === 'profiles') {
    main.appendChild(renderProfiles());
  } else if (route === 'limits') {
    main.appendChild(renderLimits());
  } else if (route === 'mine') {
    main.appendChild(renderMine());
  } else if (route === 'privacy') {
    main.appendChild(renderPrivacy());
  } else {
    main.appendChild(renderAbout());
  }
}

function boot(): void {
  try {
    getSupabaseClient();
  } catch (err) {
    if (err instanceof ConfigError) {
      renderConfigError(err.message);
      return;
    }
    throw err;
  }

  const { header, main, footer } = buildShell();
  appRoot.innerHTML = '';
  appRoot.appendChild(header);
  appRoot.appendChild(main);
  appRoot.appendChild(footer);

  let shownRoute: Route | null = null;
  function update(): void {
    const route = currentRoute();
    markActiveNav(header, route);
    renderRoute(main, route);
    // A new page starts at the top, and screen readers hear that the page changed.
    if (shownRoute !== null && shownRoute !== route) {
      window.scrollTo({ top: 0 });
      main.focus({ preventScroll: true });
    }
    shownRoute = route;
  }

  onRouteChange(update);
  update();
}

boot();
