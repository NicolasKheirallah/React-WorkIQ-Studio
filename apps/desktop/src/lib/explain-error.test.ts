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

  it('explains how Work IQ is billed when a licence is refused', () => {
    const [found] = explainError('403 Forbidden: User does not have valid license');
    expect(found!.code).toBe('licence');
    expect(found!.fix).toContain('spending policy');
  });

  it('explains a multitenant sign-in refusal and a policy refusal', () => {
    const codes = (text: string) => explainError(text).map((entry) => entry.code);
    expect(codes('400 AuthenticationError: "Error authenticating with resource"')).toEqual([
      'home-tenant',
    ]);
    expect(codes('The call was denied by tenant policy.')).toEqual(['policy']);
    expect(codes('Policy blocked this operation')).toEqual(['policy']);
    expect(codes('AADSTS53003: Access has been blocked by Conditional Access policies.')).toEqual([
      'AADSTS53003',
    ]);
    // Studio's own 403 message only mentions policy as one thing to check.
    expect(
      codes(
        'The account is not allowed to use this MCP endpoint. Check consent, permissions and tenant policy.',
      ),
    ).toEqual([]);
  });

  it('lists each code once and returns nothing for unknown text', () => {
    expect(explainError('AADSTS65001 … AADSTS65001').length).toBe(1);
    expect(explainError('something else went wrong')).toEqual([]);
  });
});
