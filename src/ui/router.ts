export type Route = 'compare' | 'log' | 'about' | 'vs' | 'privacy' | 'skill' | 'profiles' | 'limits' | 'mine';

const ROUTE_PATHS: Record<Route, string> = {
  compare: '/',
  log: '/log',
  about: '/about',
  vs: '/vs',
  privacy: '/privacy',
  skill: '/skill',
  profiles: '/profiles',
  limits: '/limits',
  mine: '/mine',
};

export function currentRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '');
  // "#/log/" and "#/Log" are the same page as "#/log": shared links pick these up.
  const path = hash.split('?')[0].replace(/(.)\/+$/, '$1').toLowerCase();
  const match = (Object.entries(ROUTE_PATHS) as [Route, string][]).find(([, p]) => p === path && p !== '/');
  return match ? match[0] : 'compare';
}

/** The query-string portion of the current hash route (e.g. for /#/vs?a=x&b=y), as URLSearchParams. */
export function currentRouteQuery(): URLSearchParams {
  const hash = window.location.hash.replace(/^#/, '');
  const qIndex = hash.indexOf('?');
  return new URLSearchParams(qIndex === -1 ? '' : hash.slice(qIndex + 1));
}

export function routeHref(route: Route, query?: URLSearchParams): string {
  const path = ROUTE_PATHS[route];
  const qs = query && query.toString() ? `?${query.toString()}` : '';
  return `#${path}${qs}`;
}

export function onRouteChange(cb: () => void): void {
  window.addEventListener('hashchange', cb);
}

export function navigate(route: Route, query?: URLSearchParams): void {
  window.location.hash = routeHref(route, query);
}

/**
 * Replaces the current URL's query string without pushing a new history entry or re-rendering.
 * `forRoute` is the page asking. If the person has already moved to another page (a slow
 * load finishing late, say), nothing changes, so one page can't overwrite another's link.
 */
export function replaceRouteQuery(query: URLSearchParams, forRoute?: Route): void {
  const route = currentRoute();
  if (forRoute && forRoute !== route) return;
  const path = ROUTE_PATHS[route];
  const qs = query.toString() ? `?${query.toString()}` : '';
  const newHash = `#${path}${qs}`;
  history.replaceState(null, '', newHash);
}
