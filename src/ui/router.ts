export type Route = 'compare' | 'log' | 'about';

export function currentRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '/log') return 'log';
  if (hash === '/about') return 'about';
  return 'compare';
}

export function routeHref(route: Route): string {
  if (route === 'log') return '#/log';
  if (route === 'about') return '#/about';
  return '#/';
}

export function onRouteChange(cb: () => void): void {
  window.addEventListener('hashchange', cb);
}

export function navigate(route: Route): void {
  window.location.hash = routeHref(route);
}
