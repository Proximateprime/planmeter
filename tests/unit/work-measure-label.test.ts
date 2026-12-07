import { describe, expect, it } from 'vitest';
import { workMeasureInSentence } from '../../src/lib/leaderboard';

describe('workMeasureInSentence', () => {
  it('lowercases an ordinary label but keeps acronyms', () => {
    expect(workMeasureInSentence('files_changed')).toBe('files changed');
    expect(workMeasureInSentence('prs')).toBe('PRs merged');
  });
  it('falls back for an unknown measure', () => {
    expect(workMeasureInSentence('nope', 'this work measure')).toBe('this work measure');
  });
});
