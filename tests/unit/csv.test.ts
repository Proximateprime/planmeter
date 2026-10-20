import { describe, expect, it } from 'vitest';
import { csvEscapeCell, toCsv } from '../../src/lib/csv';

describe('csvEscapeCell', () => {
  it('leaves plain text untouched', () => {
    expect(csvEscapeCell('hello world')).toBe('hello world');
  });

  it('quotes values containing a comma', () => {
    expect(csvEscapeCell('a,b')).toBe('"a,b"');
  });

  it('quotes and escapes values containing double quotes', () => {
    expect(csvEscapeCell('say "hi"')).toBe('"say ""hi"""');
  });

  it('quotes values containing a newline', () => {
    expect(csvEscapeCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('neutralises formula injection starting with =', () => {
    expect(csvEscapeCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
  });

  it('neutralises formula injection starting with +, -, and @', () => {
    expect(csvEscapeCell('+1234')).toBe("'+1234");
    expect(csvEscapeCell('-1234')).toBe("'-1234");
    expect(csvEscapeCell('@cmd')).toBe("'@cmd");
  });

  it('quotes a formula-injection value that also contains a comma', () => {
    expect(csvEscapeCell('=A1,B1')).toBe('"\'=A1,B1"');
  });
});

describe('toCsv', () => {
  it('joins rows and cells with CRLF and commas', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d');
  });

  it('escapes every cell independently', () => {
    expect(toCsv([['x,y', 'plain']])).toBe('"x,y",plain');
  });
});
