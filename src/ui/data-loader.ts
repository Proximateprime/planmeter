import { fetchUsageLogs } from '../lib/api';
import { LOAD_TIMED_OUT, friendlyLoadError } from '../lib/load-error';
import { escapeHtml } from '../lib/safe-dom';
import type { UsageLog } from '../lib/types';
import { routeHref } from './router';

/** Loading, error and example-data handling shared by the profiles and limits pages. */
export interface LoadedData {
  logs: UsageLog[] | null;
  error: string | null;
}

/** How long a page waits for the session data before offering Retry. */
export const LOAD_GIVE_UP_MS = 15000;

/** Fetches the sessions, giving up after LOAD_GIVE_UP_MS so a hung request can't spin forever. */
export function fetchLogsWithTimeout(): Promise<UsageLog[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(LOAD_TIMED_OUT)), LOAD_GIVE_UP_MS);
    fetchUsageLogs().then(
      (logs) => {
        clearTimeout(timer);
        resolve(logs);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function loadLogs(onChange: (data: LoadedData) => void): void {
  fetchLogsWithTimeout()
    .then((logs) => onChange({ logs, error: null }))
    .catch((err: unknown) => onChange({ logs: [], error: err instanceof Error ? err.message : String(err) }));
}

export function loadingCard(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'status');
  card.innerHTML = `<span class="visually-hidden">Loading sessions…</span><div class="skeleton-row"></div><div class="skeleton-row" style="width: 60%;"></div>`;
  return card;
}

export function errorCard(error: string, retry: () => void): HTMLElement {
  const card = document.createElement('div');
  card.className = 'card status-banner error';
  // Announced when it replaces the loading card, as Compare's error is.
  card.setAttribute('role', 'alert');
  card.innerHTML = `<p>${escapeHtml(friendlyLoadError(error))}</p><button class="btn primary" type="button">Retry</button>`;
  const button = card.querySelector('button')!;
  button.addEventListener('click', () => {
    // Show that something is happening; the page re-renders when the load finishes.
    button.disabled = true;
    button.textContent = 'Trying again…';
    retry();
  });
  return card;
}

/**
 * The sticky "this is made up" banner. It carries its own off switch, because on phones the
 * page's example checkbox can be folded away or far above.
 */
export function exampleBanner(onHide: () => void): HTMLElement {
  const banner = document.createElement('div');
  banner.className = 'example-banner sticky-banner';
  const text = document.createElement('span');
  text.textContent = 'Example data. These numbers are made up.';
  const hide = document.createElement('button');
  hide.type = 'button';
  hide.className = 'btn btn-small example-hide';
  hide.textContent = 'Hide example data';
  hide.addEventListener('click', () => {
    const page = banner.parentElement;
    onHide();
    // The banner (and this button) just went away. Put focus on the way to bring the
    // example back, so keyboard and screen reader users aren't dropped at the top.
    if (page) focusFirstVisible(page, ['#try-example-btn', 'input[type="checkbox"][id$="example"]', '#filters-toggle', 'h1']);
  });
  banner.append(text, hide);
  return banner;
}

/** For example data, measure "now" from the newest example entry so trends have something to show. */
export function nowFor(logs: UsageLog[], isExample: boolean): Date {
  if (!isExample || logs.length === 0) return new Date();
  const newest = logs.reduce((max, l) => (l.work_date > max ? l.work_date : max), logs[0].work_date);
  // Local noon, so the local calendar day is that date in every time zone.
  const [y, m, d] = newest.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/**
 * Shown when nobody has logged a session yet: what this page will show, how to get
 * there, and a way to see it filled in with example data now.
 */
export function noSessionsCard(whatItShows: string, onExample: () => void): HTMLElement {
  const card = document.createElement('div');
  card.className = 'card empty-state';
  card.innerHTML = `
    <h2>No sessions logged yet</h2>
    <p class="muted">${escapeHtml(whatItShows)}</p>
    <ol class="get-started">
      <li><a href="${routeHref('skill')}">Give your agent the PlanMeter skill</a> (one file)</li>
      <li>After a session, it prints a short report</li>
      <li>Paste it on Log a session and press Save</li>
    </ol>
    <div class="cta-row" style="justify-content:center;">
      <a class="btn primary" href="${routeHref('log')}">Log a session</a>
      <button class="btn" type="button">Show example data (fake, for layout only)</button>
    </div>
  `;
  card.querySelector('button')!.addEventListener('click', onExample);
  return card;
}

/** Focuses the first of these that can actually take focus (shown, not folded away). */
function focusFirstVisible(root: HTMLElement, selectors: string[]): void {
  for (const sel of selectors) {
    const el = root.querySelector<HTMLElement>(sel);
    if (!el || el.closest('[hidden]')) continue;
    if (sel === 'h1' && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus();
    if (document.activeElement === el) return;
  }
}
