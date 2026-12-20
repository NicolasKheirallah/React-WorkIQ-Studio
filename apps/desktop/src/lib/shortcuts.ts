/** The two app-wide shortcuts, each ⌘ or Ctrl plus one letter that can be changed. */
export const SHORTCUT_ACTIONS = [
  { id: 'palette', label: 'Open the command palette from anywhere.' },
  { id: 'sidebar', label: 'Collapse or expand the left menu.' },
] as const;

export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number]['id'];
export type Shortcuts = Record<ShortcutAction, string>;

export const DEFAULT_SHORTCUTS: Shortcuts = { palette: 'k', sidebar: 'b' };

/** Letters the system or browser already uses with ⌘/Ctrl. */
const RESERVED = 'acvxzqwtnrpfsol';

export function shortcutProblem(
  shortcuts: Shortcuts,
  action: ShortcutAction,
  key: string,
): string | null {
  const letter = key.toLowerCase();
  if (!/^[a-z]$/.test(letter)) return 'Use a single letter.';
  if (RESERVED.includes(letter)) return `${letter.toUpperCase()} is already used by the system.`;
  const taken = SHORTCUT_ACTIONS.some(
    (entry) => entry.id !== action && shortcuts[entry.id] === letter,
  );
  return taken ? `${letter.toUpperCase()} is used by another shortcut.` : null;
}

export const shortcutLabel = (letter: string) => `⌘ ${letter.toUpperCase()}`;
