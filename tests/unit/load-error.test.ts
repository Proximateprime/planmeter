import { describe, expect, it } from 'vitest';
import { friendlyLoadError } from '../../src/lib/load-error';

describe('friendlyLoadError', () => {
  it('turns browser network failures into a plain sentence', () => {
    for (const raw of ['TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']) {
      expect(friendlyLoadError(raw)).toMatch(/^Couldn't reach the session data/);
    }
  });
  it('keeps other errors, prefixed', () => {
    expect(friendlyLoadError('internal error')).toBe("Couldn't load sessions: internal error");
  });
  it('handles an empty message', () => {
    expect(friendlyLoadError('  ')).toBe("Couldn't load sessions: unknown error");
  });
});
