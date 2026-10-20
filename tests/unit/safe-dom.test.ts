import { describe, expect, it } from 'vitest';
import { escapeHtml } from '../../src/lib/safe-dom';

describe('escapeHtml', () => {
  it('escapes angle brackets to prevent tag injection', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes ampersands', () => {
    expect(escapeHtml('Q&A')).toBe('Q&amp;A');
  });

  it('escapes double and single quotes so attribute injection is neutralised', () => {
    expect(escapeHtml(`"onmouseover='alert(1)'`)).toBe('&quot;onmouseover=&#39;alert(1)&#39;');
  });

  it('leaves plain text unchanged', () => {
    expect(escapeHtml('shipped a feature today')).toBe('shipped a feature today');
  });
});
