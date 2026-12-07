// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { currentRoute } from '../../src/ui/router';

describe('currentRoute', () => {
  it('reads the page from the hash', () => {
    window.location.hash = '#/vs?a=x';
    expect(currentRoute()).toBe('vs');
  });
  it('treats a trailing slash and capitals as the same page', () => {
    window.location.hash = '#/log/';
    expect(currentRoute()).toBe('log');
    window.location.hash = '#/Limits';
    expect(currentRoute()).toBe('limits');
  });
  it('falls back to Compare for the root and unknown pages', () => {
    window.location.hash = '#/';
    expect(currentRoute()).toBe('compare');
    window.location.hash = '#/nope';
    expect(currentRoute()).toBe('compare');
  });
});
