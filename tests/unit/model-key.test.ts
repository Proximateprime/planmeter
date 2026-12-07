import { describe, expect, it } from 'vitest';
import { modelKey } from '../../src/lib/model-key';
import { filterLogs, DEFAULT_FILTERS } from '../../src/lib/filters';
import { generateExampleData } from '../../src/lib/example-data';

describe('modelKey', () => {
  it.each([
    ['Sonnet 4.5', 'sonnet 4.5'],
    ['Claude Sonnet 4.5', 'sonnet 4.5'],
    ['claude-sonnet-4-5', 'sonnet 4.5'],
    ['claude-sonnet-4-20250514', 'sonnet 4'],
    ['xai/grok-4', 'grok 4'],
    ['Grok 4', 'grok 4'],
    ['GPT-5.1', 'gpt 5.1'],
    ['openai/gpt-5.1', 'gpt 5.1'],
    ['gpt-5.1-codex', 'gpt 5.1 codex'],
    ['gpt-4o', 'gpt 4o'],
    ['  Sonnet  ', 'sonnet'],
    ['Claude', 'claude'],
  ])('%s reads %s', (raw, key) => {
    expect(modelKey(raw)).toBe(key);
  });
});

describe('model filter', () => {
  it('matches a model however it was spelled', () => {
    const [base] = generateExampleData(1);
    const logs = [
      { ...base, id: 'a', model: 'Sonnet 4.5' },
      { ...base, id: 'b', model: 'claude-sonnet-4-5' },
      { ...base, id: 'c', model: 'GPT-5.1' },
    ];
    const hit = filterLogs(logs, { ...DEFAULT_FILTERS, models: ['Claude Sonnet 4.5'] });
    expect(hit.map((l) => l.id)).toEqual(['a', 'b']);
  });
});
