import { describe, expect, it } from 'vitest';
import { DEFAULT_SHORTCUTS, shortcutLabel, shortcutProblem } from './shortcuts';

describe('shortcuts', () => {
  it('accepts a free letter and refuses reserved, taken and non-letters', () => {
    expect(shortcutProblem(DEFAULT_SHORTCUTS, 'palette', 'J')).toBeNull();
    expect(shortcutProblem(DEFAULT_SHORTCUTS, 'palette', 'c')).toContain('system');
    expect(shortcutProblem(DEFAULT_SHORTCUTS, 'palette', 'b')).toContain('another');
    expect(shortcutProblem(DEFAULT_SHORTCUTS, 'palette', '1')).toContain('single letter');
    expect(shortcutLabel('k')).toBe('⌘ K');
  });
});
