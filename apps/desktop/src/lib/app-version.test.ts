import { describe, expect, it } from 'vitest';
import { appVersionLabel } from './app-version';

describe('appVersionLabel', () => {
  it('derives the displayed alpha label from the supplied manifest version', () => {
    expect(appVersionLabel('0.1.0')).toBe('0.1.0 alpha');
    expect(appVersionLabel('1.2.3')).toBe('1.2.3 alpha');
  });
});
