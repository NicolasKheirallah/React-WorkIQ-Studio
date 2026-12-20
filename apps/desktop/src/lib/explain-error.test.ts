import { describe, expect, it } from 'vitest';
import { explainError } from './explain-error';

describe('explainError', () => {
  it('recognises a Microsoft sign-in code inside a longer message', () => {
    const [found] = explainError(
      'interaction failed: AADSTS50011: The redirect URI does not match.',
    );
    expect(found).toMatchObject({ code: 'AADSTS50011' });
    expect(found!.fix).toContain('http://localhost');
  });

  it('explains a licence refusal without claiming which licence is needed', () => {
    const [found] = explainError('403 Forbidden: User does not have valid license');
    expect(found!.code).toBe('licence');
    expect(found!.fix).toContain('conflict');
  });

  it('lists each code once and returns nothing for unknown text', () => {
    expect(explainError('AADSTS65001 … AADSTS65001').length).toBe(1);
    expect(explainError('something else went wrong')).toEqual([]);
  });
});
