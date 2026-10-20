import './ui/styles.css';
import { getSupabaseClient, ConfigError } from './lib/supabase';
import { renderAbout } from './ui/about';
import { renderCompare } from './ui/compare';
import { renderForm } from './ui/form';
import { renderHero } from './ui/hero';
import { currentRoute, onRouteChange, routeHref, type Route } from './ui/router';

const appRoot = document.getElementById('app')!;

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
    <div class="container bar">
      <a class="brand" href="${routeHref('compare')}">PlanMeter<small>measured AI plan usage logs</small></a>
      <nav class="main-nav" aria-label="Main">
        <a href="${routeHref('compare')}" data-route="compare">Compare</a>
        <a href="${routeHref('log')}" data-route="log">Log usage</a>
        <a href="${routeHref('about')}" data-route="about">About</a>
      </nav>
    </div>
  `;

  const main = document.createElement('main');

  const footer = document.createElement('footer');
  footer.className = 'site-footer';
  footer.innerHTML = `<div class="container">Not affiliated with any AI vendor. &middot; Self-reported data, no accounts.</div>`;

  return { header, main, footer };
}

function markActiveNav(header: HTMLElement, route: Route): void {
  for (const link of Array.from(header.querySelectorAll<HTMLAnchorElement>('[data-route]'))) {
    link.classList.toggle('active', link.dataset.route === route);
  }
}

function renderRoute(main: HTMLElement, route: Route): void {
  main.innerHTML = '';
  if (route === 'compare') {
    main.appendChild(renderHero());
    main.appendChild(renderCompare());
  } else if (route === 'log') {
    main.appendChild(renderForm());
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

  function update(): void {
    const route = currentRoute();
    markActiveNav(header, route);
    renderRoute(main, route);
  }

  onRouteChange(update);
  update();
}

boot();
