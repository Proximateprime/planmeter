import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentRoute } from '../../src/ui/router';

// A bare stand-in for the browser's location, so this runs without a DOM library.
function at(hash: string): void {
  vi.stubGlobal('window', { location: { hash } });
}

afterEach(() => vi.unstubAllGlobals());

describe('currentRoute', () => {
  it('reads the page from the hash', () => {
    at('#/vs?a=x');
    expect(currentRoute()).toBe('vs');
  });
  it('treats a trailing slash and capitals as the same page', () => {
    at('#/log/');
    expect(currentRoute()).toBe('log');
    at('#/Limits');
    expect(currentRoute()).toBe('limits');
  });
  it('falls back to Compare for the root and unknown pages', () => {
    at('#/');
    expect(currentRoute()).toBe('compare');
    at('#/nope');
    expect(currentRoute()).toBe('compare');
  });
});
