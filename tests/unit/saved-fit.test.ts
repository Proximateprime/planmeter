import { describe, expect, it } from 'vitest';
import { fitSentence } from '../../src/ui/form';

describe('the line shown after a save', () => {
  it('says how many sessions like it fit in the window', () => {
    expect(fitSentence(18, '5h')).toBe('This session used 18% of your 5-hour window, so about 5 like it fit in one.');
    expect(fitSentence(0.5, 'weekly')).toContain('about 200 like it');
  });
  it('handles a session that used most or all of the window', () => {
    expect(fitSentence(60, 'monthly')).toContain('less than one more');
    expect(fitSentence(100, '5h')).toBe('This session used your whole 5-hour window.');
  });
});
