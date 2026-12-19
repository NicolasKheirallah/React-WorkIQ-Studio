import { webDarkTheme, webLightTheme, type Theme } from '@fluentui/react-components';

/**
 * Work IQ Studio themes — first-party Fluent 2.
 *
 * The product is meant to read as if Microsoft shipped it, so colour, neutrals, radii and
 * elevation are the stock Fluent web themes (brand blue #0f6cbd, Fluent greys, 4px radius).
 * The only departure is the type stack: Segoe UI Variable first, with system fallbacks so
 * the browser preview and macOS builds stay legible, and Cascadia for code.
 *
 * What makes the studio recognisable is layout and information design (numbered evidence,
 * the marked passage, the ruled page header, client-observed timelines), not a custom palette.
 */
const typography: Partial<Theme> = {
  fontFamilyBase:
    "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  fontFamilyMonospace:
    "'Cascadia Code', 'Cascadia Mono', Consolas, 'Courier New', ui-monospace, 'SF Mono', Menlo, monospace",
};

export const lightTheme: Theme = { ...webLightTheme, ...typography };
export const darkTheme: Theme = { ...webDarkTheme, ...typography };

export type ThemePreference = 'system' | 'light' | 'dark';

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): 'light' | 'dark' {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
