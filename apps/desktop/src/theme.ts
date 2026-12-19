import {
  createDarkTheme,
  createLightTheme,
  type BrandVariants,
  type Theme,
} from '@fluentui/react-components';

/**
 * Work IQ Studio identity: Fluent v9 components and token structure, with a
 * product-specific "petrol" brand ramp and faintly cool-tinted neutrals.
 *
 * Brand ramp — OKLCH hue 200 (between Fluent blue and success green, away from the
 * violet of generic AI tools), lightness stepped like Fluent's own ramps. Verified:
 *   white on brand 80 (button)       5.19:1     brand 60 (light text/icons)  ≥ 6:1 on white
 *   dark: white on brand 70 (button) 5.26:1     dark: brand 110 (text/icons) ≥ 4.5:1 on hover/selected greys
 * (the token-pair table in .unslopovich/qa/identity-round/ holds the measured ratios)
 * Brand colour means action, selection and measured evidence. Status colours stay
 * Fluent's red / orange / green.
 *
 * Neutrals — each Fluent grey background and stroke keeps its lightness (so the
 * documented contrast pairs hold) and gains a trace of hue 215 so surfaces read as
 * one material instead of default grey. Foreground greys are left untinted.
 */
export const brand: BrandVariants = {
  10: '#00181a',
  20: '#00282a',
  30: '#01383b',
  40: '#00494d',
  50: '#005c60',
  60: '#076b6f',
  70: '#047279',
  80: '#02797f',
  90: '#009298',
  100: '#1aa6ac',
  110: '#48b7bd',
  120: '#6ac9ce',
  130: '#8bd7da',
  140: '#ade3e6',
  150: '#cceeef',
  160: '#e0f5f6',
};

const typography: Partial<Theme> = {
  fontFamilyBase:
    "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  fontFamilyMonospace:
    "'Cascadia Code', 'Cascadia Mono', Consolas, 'Courier New', ui-monospace, 'SF Mono', Menlo, monospace",
};

// --- colour helpers (OKLab, enough to re-tint a hex without moving its lightness) ---

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hexToOklab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [
    number,
    number,
    number,
  ];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToHex(L: number, a: number, b: number): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, fromLinear(v))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

const TINT_HUE = (215 * Math.PI) / 180;

/** Re-tint a neutral hex towards the studio hue, keeping its OKLab lightness. */
export function tint(hex: string, chroma: number): string {
  const [L] = hexToOklab(hex);
  // Pure white stays clean; every other grey carries the same trace of hue.
  const c = L > 0.995 ? 0 : chroma;
  return oklabToHex(L, c * Math.cos(TINT_HUE), c * Math.sin(TINT_HUE));
}

const TINTED = /^colorNeutral(Background|Stroke)/;

function tintNeutrals(theme: Theme, chroma: number): Theme {
  const next: Record<string, unknown> = { ...theme };
  for (const [key, value] of Object.entries(theme)) {
    if (TINTED.test(key) && typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
      next[key] = tint(value, chroma);
    }
  }
  return next as unknown as Theme;
}

const light = createLightTheme(brand);
const dark = createDarkTheme(brand);

export const lightTheme: Theme = {
  ...tintNeutrals(light, 0.0045),
  ...typography,
  // brand 60 (not Fluent's 80) so brand text and icons keep AA on tinted, hover and selected surfaces.
  colorBrandForeground1: brand[60],
  colorBrandForeground2: brand[50],
  colorBrandForegroundLink: brand[60],
  colorCompoundBrandForeground1: brand[60],
};

export const darkTheme: Theme = {
  ...tintNeutrals(dark, 0.010),
  ...typography,
  // One step lighter than Fluent's default (100/110) so brand text and icons stay AA on hover and selected greys.
  colorBrandForeground1: brand[110],
  colorBrandForeground2: brand[120],
  colorBrandForegroundLink: brand[110],
  colorCompoundBrandForeground1: brand[110],
};

export type ThemePreference = 'system' | 'light' | 'dark';

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): 'light' | 'dark' {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
