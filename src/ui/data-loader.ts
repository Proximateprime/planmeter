import { fetchUsageLogs } from '../lib/api';
import { friendlyLoadError } from '../lib/load-error';
import { escapeHtml } from '../lib/safe-dom';
import type { UsageLog } from '../lib/types';

/** Loading, error and example-data handling shared by the profiles and limits pages. */
export interface LoadedData {
  logs: UsageLog[] | null;
  error: string | null;
}

export function loadLogs(onChange: (data: LoadedData) => void): void {
  fetchUsageLogs()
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

export function exampleBanner(): HTMLElement {
  const banner = document.createElement('div');
  banner.className = 'example-banner sticky-banner';
  banner.textContent = 'Example data. These numbers are made up.';
  return banner;
}

/** For example data, measure "now" from the newest example entry so trends have something to show. */
export function nowFor(logs: UsageLog[], isExample: boolean): Date {
  if (!isExample || logs.length === 0) return new Date();
  const newest = logs.reduce((max, l) => (l.work_date > max ? l.work_date : max), logs[0].work_date);
  return new Date(`${newest}T12:00:00Z`);
}
