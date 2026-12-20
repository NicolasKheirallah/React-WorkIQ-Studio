import { describe, expect, it } from 'vitest';
import { appendTerm, kqlWarnings } from './kql';

describe('kqlWarnings', () => {
  it('accepts the documented examples', () => {
    for (const filter of [
      'path:"https://contoso.sharepoint.com/sites/HR1/" OR path:"https://contoso.sharepoint.com/sites/HR2"',
      'LastModifiedTime>= 2024-07-22 AND LastModifiedTime<= 2025-01-08',
      '(FileType:"pdf" OR FileType:"docx") AND NOT Author:"Megan Bowen"',
      '',
    ]) {
      expect(kqlWarnings(filter, 'sharePoint'), filter).toEqual([]);
    }
  });

  it.each([
    ['Path:"https://x', 'quote'],
    ['(FileType:"pdf"', 'parentheses'],
    ['FileType:"pdf" AND', 'operator'],
    ['FileType:"pdf" and Title:"x"', 'capital'],
    ['FileType: AND Title:"x"', 'no value'],
    ['Path:“https://x”', 'curly'],
    ['Owner:"Megan"', 'Owner'],
  ])('warns about %s', (filter, expected) => {
    expect(kqlWarnings(filter, 'sharePoint').join(' ')).toContain(expected);
  });

  it('allows connector properties for connector content', () => {
    expect(kqlWarnings('Label_Title:"Corporate VPN"', 'externalItem')).toEqual([]);
  });
});

describe('appendTerm', () => {
  it('quotes the value, drops quotes inside it and joins with AND', () => {
    expect(appendTerm('', 'Title', 'a "b"')).toBe('Title:"a b"');
    expect(appendTerm('A:"1" OR B:"2"', 'FileType', 'pdf')).toBe(
      '(A:"1" OR B:"2") AND FileType:"pdf"',
    );
  });
});
