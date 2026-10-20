export type Route = 'compare' | 'log' | 'about' | 'vs' | 'privacy';

export function currentRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '');
  const path = hash.split('?')[0];
  if (path === '/log') return 'log';
  if (path === '/about') return 'about';
  if (path === '/vs') return 'vs';
  if (path === '/privacy') return 'privacy';
  return 'compare';
}

/** The query-string portion of the current hash route (e.g. for /#/vs?a=x&b=y), as URLSearchParams. */
export function currentRouteQuery(): URLSearchParams {
  const hash = window.location.hash.replace(/^#/, '');
  const qIndex = hash.indexOf('?');
  return new URLSearchParams(qIndex === -1 ? '' : hash.slice(qIndex + 1));
}

export function routeHref(route: Route, query?: URLSearchParams): string {
  const path = route === 'log' ? '/log' : route === 'about' ? '/about' : route === 'vs' ? '/vs' : route === 'privacy' ? '/privacy' : '/';
  const qs = query && query.toString() ? `?${query.toString()}` : '';
  return `#${path}${qs}`;
}

export function onRouteChange(cb: () => void): void {
  window.addEventListener('hashchange', cb);
}

export function navigate(route: Route, query?: URLSearchParams): void {
  window.location.hash = routeHref(route, query);
}

/** Replaces the current URL's query string without pushing a new history entry or re-rendering. */
export function replaceRouteQuery(query: URLSearchParams): void {
  const route = currentRoute();
  const path = route === 'log' ? '/log' : route === 'about' ? '/about' : route === 'vs' ? '/vs' : route === 'privacy' ? '/privacy' : '/';
  const qs = query.toString() ? `?${query.toString()}` : '';
  const newHash = `#${path}${qs}`;
  history.replaceState(null, '', newHash);
}
